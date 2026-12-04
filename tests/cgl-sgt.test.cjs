const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

function compileModule(relative, overrides = {}) {
  const sourcePath = path.resolve(__dirname, "..", relative);
  const loaded = new Module(sourcePath, module);
  loaded.filename = sourcePath;
  loaded.paths = module.paths;
  loaded.require = (name) =>
    Object.hasOwn(overrides, name) ? overrides[name] : module.require(name);
  loaded._compile(
    ts.transpileModule(fs.readFileSync(sourcePath, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText,
    sourcePath,
  );
  return loaded.exports;
}

const summerSwing = compileModule("lib/cgl-summer-swing.ts");
const sgt = compileModule("lib/cgl-sgt.ts", {
  "server-only": {},
  "@/lib/cgl-summer-swing": summerSwing,
  "@/lib/supabase-admin": {
    getSupabaseAdmin: () => {
      throw new Error("Database access is not expected in this unit test");
    },
  },
});

const live = compileModule("lib/cgl-sgt-live.ts");
const publicSgt = compileModule("lib/cgl-sgt-public.ts", { "server-only": {}, "./cgl-sgt-live": live });
const profiles = compileModule("lib/cgl-sgt-player.ts", { "./cgl-sgt-live": live });

test("Summer Swing follows the official Brisbane playing window and expires before Season 1", () => {
  const tour = { sgt_tour_id:4357, start_date:"2026-12-07", end_date:"2027-01-24" };
  const clock = (time) => Date.parse(time);
  assert.equal(summerSwing.cglBrisbaneDay(clock("2026-12-06T14:00:00Z")),"2026-12-07");
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2026-12-02T13:59:59Z"),tour),false);
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2026-12-03T05:00:00Z"),tour),true);
  assert.equal(summerSwing.cglSummerSwingPhase(clock("2026-12-06T13:59:59Z"),tour),"upcoming");
  assert.equal(summerSwing.cglSummerSwingPhase(clock("2026-12-06T14:00:00Z"),tour),"open");
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2027-01-24T13:59:59Z"),tour),true);
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2027-01-24T14:00:00Z"),tour),false);
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2027-01-24T14:00:00Z"),{...tour,end_date:"2027-01-26"}),true);
  assert.equal(summerSwing.shouldFeatureCglSummerSwing(clock("2027-02-07T14:00:00Z"),{...tour,end_date:"2027-03-01"}),false);
  assert.equal(summerSwing.cglSummerSwingRoundLink(86500),"/cgl/live?tour=4357&tournament=86500#live-board");
});

test("Summer Swing live refresh prioritises all six rounds without treating a future SGT round as live", () => {
  const tour = { sgt_tour_id:4357, start_date:"2026-12-07", end_date:"2027-01-24" };
  const rounds = [
    { sgt_tour_id:3982, sgt_tournament_id:80736 },
    { sgt_tour_id:4152, sgt_tournament_id:85260 },
    ...[86496,86497,86499,86500,86501,86502].map((sgt_tournament_id) => ({
      ...tour, sgt_tournament_id, status:"In Progress",
    })),
  ];
  assert.equal(summerSwing.cglSgtEventIsCurrent(rounds[2],"2026-12-06"),false);
  assert.equal(summerSwing.cglSgtEventIsCurrent(rounds[2],"2026-12-07"),true);
  assert.equal(summerSwing.cglSgtEventIsCurrent(rounds[2],"2027-01-25"),false);
  assert.equal(summerSwing.cglSgtEventIsCurrent({...rounds[2],status:"Completed"},"2026-12-07"),false);
  assert.equal(summerSwing.cglSgtEventIsCurrent({...rounds[2],status:"Scheduled"},"2026-12-07"),false);
  assert.equal(summerSwing.cglSgtEventIsCurrent({status:"In Progress"},"2026-12-07"),false);
  const sorted = summerSwing.prioritiseCglSummerSwing(rounds,[tour],Date.parse("2026-12-15T02:00Z"));
  assert.deepEqual(sorted.slice(0,6).map(r=>r.sgt_tournament_id),[86496,86497,86499,86500,86501,86502]);
  assert.deepEqual(summerSwing.prioritiseCglSummerSwing(rounds,[tour],Date.parse("2027-01-27T02:00Z")),rounds);
});

test("public SGT snapshots remove credentials, contact details and provider IDs recursively", () => {
  const safe = sgt.sanitizeSgtPublic({
    name: "Fixture Golfer",
    gross: 72,
    net: 68,
    email: "private@example.invalid",
    apiKey: "PRIVATE-KEY",
    user_id: "PRIVATE-USER-ID",
    nested: {
      playerId: 12345,
      team_id: 88,
      driving_distance: 286,
      holes: [{ scorecard_id: 777, hole: 1, score: 4 }],
    },
  });
  const json = JSON.stringify(safe);
  assert.equal(json.includes("private@example.invalid"), false);
  assert.equal(json.includes("PRIVATE-KEY"), false);
  assert.equal(json.includes("PRIVATE-USER-ID"), false);
  assert.equal(json.includes("12345"), false);
  assert.equal(json.includes("777"), false);
  assert.equal(json.includes("Fixture Golfer"), true);
  assert.equal(json.includes("driving_distance"), true);
  assert.equal(json.includes('"score":4'), true);
});

test("the SGT migration keeps provider data private and the rotating key in Vault", () => {
  const migration = fs.readFileSync(
    path.resolve(
      __dirname,
      "..",
      "supabase/migrations/20261112115633_cgl_sgt_club_api_sync.sql",
    ),
    "utf8",
  );
  for (const table of [
    "cgl_sgt_connections",
    "cgl_sgt_tours",
    "cgl_sgt_tournaments",
    "cgl_sgt_sync_runs",
  ]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(migration, new RegExp(`revoke all on public\\.${table} from public, anon, authenticated`));
  }
  assert.match(migration, /vault\.create_secret/);
  assert.match(migration, /vault\.update_secret/);
  assert.match(migration, /vault\.decrypted_secrets/);
  assert.match(migration, /p_reason text/);
  assert.match(migration, /cgl-sgt-sync-every-30-minutes/);
  assert.equal(/password/i.test(migration), false);
});

test("the scheduled sync endpoint fails closed around a dedicated long secret", () => {
  const route = fs.readFileSync(
    path.resolve(__dirname, "..", "app/api/cgl/sgt/sync/route.ts"),
    "utf8",
  );
  assert.match(route, /CGL_SGT_SYNC_SECRET/);
  assert.match(route, /expected\.length >= 32/);
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /status: 403/);
  assert.match(route, /Cache-Control": "no-store/);
});

test("the SGT admin form reads credentials directly from its inputs", () => {
  const component = fs.readFileSync(
    path.resolve(
      __dirname,
      "..",
      "components/cgl/CglAdminCentre.tsx",
    ),
    "utf8",
  );
  assert.match(component, /ref=\{sgtUsernameRef\}/);
  assert.match(component, /ref=\{sgtPasswordRef\}/);
  assert.match(component, /username: sgtUsernameRef\.current\?\.value/);
  assert.match(component, /password: sgtPasswordRef\.current\?\.value/);
});

test("the public live parser reads SGT flat gross, nett, par and stroke-index fields", () => {
  const card = {
    user_name: "Fixture Golfer",
    total_gross: 47,
    total_net: 41,
  };
  for (let hole = 1; hole <= 12; hole += 1) {
    card[`h${hole}_Par`] = hole % 3 === 0 ? 5 : 4;
    card[`h${hole}_index`] = hole;
    card[`hole${hole}_gross`] = hole === 1 ? 3 : 4;
    card[`hole${hole}_net`] = hole === 1 ? 2 : 4;
  }
  card.h13_Par = 4;
  card.hole13_gross = 0;
  card.hole13_net = 0;
  const holes = live.sgtScorecardHoles(card);
  assert.equal(holes.length, 12);
  assert.deepEqual(holes[0], {
    hole: 1,
    par: 4,
    gross: 3,
    net: 2,
    strokeIndex: 1,
  });
  assert.equal(live.sgtScore(card, "gross"), 47);
  assert.equal(live.sgtScore(card, "net"), 41);
});

function scorecard(playerId, round, count, activeHole, name = "Shared Name") {
  return {
    ...(playerId ? { playerId } : {}), player_name: name, round, activeHole,
    hcp_index: 9.2, total_gross: count * 4, total_net: count * 3, toPar_net: -count, toPar_gross: 0,
    holes: Array.from({length: count}, (_, index) => ({hole: index + 1, par: 4, gross: 4, net: 3})),
  };
}

test("rounds follow a stable SGT player when their name changes and never merge equal display names", () => {
  const registrations = [{user_id: 11, user_name: "Shared Name", status: "In Progress"}, {user_id: 12, user_name: "Shared Name", status: "Completed"}];
  const board = live.buildSgtTournamentLeaderboard(
    [scorecard(11, 1, 9, 10, "Old Name"), scorecard(11, 2, 2, 3), scorecard(12, 1, 9, 10)], "net", false,
    { event: { number_holes: "9 Holes" }, registrations, inPlay: true },
  );
  assert.equal(board.length, 2);
  assert.equal(board[0].total, 33);
  assert.equal(board[0].status, "live");
  assert.equal(board[0].currentRound, 2);
  assert.equal(board[0].thru, "2");
  assert.equal(board[1].status, "finished");
  assert.equal(live.buildSgtTournamentLeaderboard([scorecard(null, 1, 2, 3), scorecard(null, 2, 2, 3)], "net").length, 2);
});

test("completeness requires unique scored holes, a known format and a reconciled total", () => {
  const card = scorecard(12, 1, 9, 10);
  const registrations = [{user_id: 12, status: "Completed"}];
  assert.equal(live.sgtEventHoleCount({}, [card], registrations), 9);
  assert.equal(live.sgtEventHoleCount({}, [card], []), 18);
  assert.equal(live.sgtCardProgress(card, 18).completed, false);
  assert.equal(live.sgtCardProgress({...card, activeHole: 19}, 18).completed, false);
  assert.equal(live.sgtCardProgress({...card, total_gross: 42}, 9).completed, false);
  const duplicate = {...card, holes: [...card.holes.slice(0, 8), card.holes[7]]};
  assert.equal(live.sgtCardProgress(duplicate, 9).completed, false);
  assert.equal(live.sgtCardProgress({...card, Kicked: 1}, 9).completed, false);
  assert.equal(live.buildSgtTournamentLeaderboard([card], "net", false, {event: {number_holes: 9, number_rounds: 2}, registrations})[0].status, "incomplete");
  assert.equal(live.buildSgtTournamentLeaderboard([card, {...card, activeHole: 6}], "net", false, {registrations})[0].cards.length, 0);
  assert.equal(live.sgtScorecardHoles({h1_Par: 3, hole1_gross: 1, hole1_net: 0, hole2_gross: 0, hole2_net: 0})[0].net, 0);
});

test("public profiles use private SGT IDs without exposing setup IDs or joining ambiguous statistics", () => {
  const identity = publicSgt.sgtPublicIdentity("test-secret-only", "CGSBunker");
  const members = [{user_id: 11, user_name: "Shared Name", user_game_id: "9999999099", user_email: "private@example.invalid"}, {user_id: 12, user_name: "Shared Name"}];
  const p = publicSgt.createSgtPublicProjector(members, identity, sgt.sanitizeSgtPublic);
  const cards = p.rows([scorecard(11, 1, 9, 10), scorecard(12, 1, 9, 10)], false, true);
  const roster = p.rows(members);
  assert.notEqual(cards[0].player_ref, cards[1].player_ref);
  assert.equal(cards[0].player_ref, roster[0].player_ref);
  assert.equal(p.rows([{user_name: "Shared Name"}], true)[0].player_ref, undefined);
  assert.equal(p.rows([{user_name: "Shared Name", user_id: 11, playerId: 12}], true)[0].player_ref, undefined);
  assert.doesNotMatch(JSON.stringify(roster), /9999999099|private@|user_id/);
  assert.equal(profiles.sgtPlayerDirectory({tours: [{sgt_tour_id: 1, members: roster}], tournaments: []}, "1").length, 2);
  const profile = profiles.sgtPlayerPerformance({tours: [], tournaments: [{number_holes: 9, scorecards: cards}]}, cards[0].player_ref);
  assert.equal(profile.roundsCompleted, 1);
  assert.equal(profile.events[0].rounds.length, 1);
});

test("validate provider collections before treating an empty response as the authoritative snapshot", () => {
  assert.equal(sgt.isValidSgtCollection({scorecards: []}), true);
  assert.equal(sgt.isValidSgtCollection([{playerId: 12}]), true);
  assert.equal(sgt.isValidSgtCollection({success: false, scorecards: []}), false);
  assert.equal(sgt.isValidSgtCollection({scorecards: [false]}), false);
  assert.equal(sgt.isValidSgtCollection({message: "temporarily unavailable"}), false);
});

test("the live statistics parser maps real SGT category fields", () => {
  const categories = live.buildSgtStatCategories({
    drivingAccuracy: [
      { user_name: "Alice", fir_percent: 75 },
      { user_name: "Bob", fir_percent: 62.5 },
    ],
    drivingDistance: [
      { user_name: "Bob", longest_drive: 286 },
      { user_name: "Alice", longest_drive: 272 },
    ],
    puttsFtPerRND: [{ user_name: "Alice", puttsftperRND: "21.2" }],
    averageDrivingDistance: [{ user_name: "Alice", distance: 280 }],
    totalPuttingDistance: [{ user_name: "Alice", distance: 200 }],
  });
  const fairways = categories.find((category) => category.key === "drivingAccuracy");
  const distance = categories.find((category) => category.key === "drivingDistance");
  assert.equal(fairways.entries[0].name, "Alice");
  assert.equal(live.formatSgtStatValue(fairways.entries[0].value, fairways), "75.0%");
  assert.equal(distance.entries[0].name, "Bob");
  assert.equal(distance.entries[0].value, 286);
  assert.equal(categories.find((category) => category.key === "puttsFtPerRND").label, "Putting distance made per round");
  assert.equal(categories.some((category) => /averageDriving|totalPutting/.test(category.key)), false);
});

test("the focused public live refresh is throttled and service-role only", () => {
  const migration = fs.readFileSync(
    path.resolve(
      __dirname,
      "..",
      "supabase/migrations/20261120130555_cgl_sgt_live_pulse.sql",
    ),
    "utf8",
  );
  assert.match(migration, /live_sync_interval_seconds integer not null default 45/);
  assert.match(migration, /between 30 and 300/);
  assert.match(migration, /security invoker/);
  assert.match(migration, /revoke all on function public\.cgl_sgt_claim_live_sync\(text,uuid\)/);
  assert.match(migration, /grant execute on function public\.cgl_sgt_claim_live_sync\(text,uuid\)\s+to service_role/);
});

test("the customer live pulse is same-origin protected and keeps cached results", () => {
  const route = fs.readFileSync(
    path.resolve(__dirname, "..", "app/api/cgl/sgt/live/route.ts"),
    "utf8",
  );
  const component = fs.readFileSync(
    path.resolve(__dirname, "..", "components/cgl/CglSgtLive.tsx"),
    "utf8",
  );
  assert.match(route, /verifyCglOrigin\(request\)/);
  assert.match(route, /status: 403/);
  assert.match(route, /getCglSgtPublicSnapshot/);
  assert.match(route, /Last confirmed data is still available/);
  assert.match(component, /15_000/);
  assert.match(component, /tick % 3 === 0/);
  assert.match(component, /If-None-Match/);
});
