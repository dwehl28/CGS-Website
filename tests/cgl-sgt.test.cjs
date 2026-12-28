const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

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
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    sourcePath,
  );
  return loaded.exports;
}

const summerSwing = compileModule("lib/cgl-summer-swing.ts");
const { sharePublicLoad } = compileModule("lib/cgl-public-load.ts");
const live = compileModule("lib/cgl-sgt-live.ts");
const series = compileModule("lib/cgl-summer-series.ts", { "./cgl-sgt-live": live, "./cgl-summer-swing": summerSwing });
const publicSgt = compileModule("lib/cgl-sgt-public.ts", { "server-only": {}, "./cgl-sgt-live": live });
const observations = compileModule("lib/cgl-weekly-observation.ts", {
  "./cgl-sgt-live": live, "./cgl-summer-swing": summerSwing,
});
const sgt = compileModule("lib/cgl-sgt.ts", {
  "server-only": {},
  "@/lib/cgl-sgt-live": live,
  "@/lib/cgl-summer-series": series,
  "@/lib/cgl-summer-swing": summerSwing,
  "@/lib/cgl-sgt-public": publicSgt,
  "@/lib/cgl-weekly-observation": observations,
  "@/lib/supabase-admin": {
    getSupabaseAdmin: () => {
      throw new Error("Database access is not expected in this unit test");
    },
  },
});

const profiles = compileModule("lib/cgl-sgt-player.ts", { "./cgl-sgt-live": live });
const banner = compileModule("lib/cgl-sgt-banner.ts", { "./cgl-sgt-live": live, "./cgl-summer-swing": summerSwing });
const competition = compileModule("lib/cgl-summer-competition.ts", { "./cgl-sgt-live": live, "./cgl-summer-series": series, "./cgl-summer-swing": summerSwing });
const eventStats = compileModule("lib/cgl-sgt-event-stats.ts");

test("SGT backoff and score response regressions retain the previous card until recovery", () => {
  const now=Date.parse("2026-12-10T00:00:00Z");
  assert.equal(Date.parse(sgt.sgtRetryAt("180",now)),now+180000);
  assert.equal(Date.parse(sgt.sgtRetryAt(null,now)),now+120000);
  assert.equal(Date.parse(sgt.sgtRetryAt(new Date(now+300000).toUTCString(),now)),now+300000);
  const card={user_id:11, tournamentScorecardId:9,total_gross:4,total_net:3,holes:[{hole:1,par:4,gross:4,net:3}]};
  const prev={scorecards:[card]};
  const warnings=[];
  for(const bad of [[],{registrations:[]},{error:"offline"},[card,card],[{...card,user_id:12}],
    [{...card,holes:[]}],[{...card,holes:[{hole:1,par:4,gross:4}]}]]){
    assert.equal(sgt.checkedSgtCards(bad,prev,warnings,1),null);
  }
  assert.equal(warnings.length,7);
  assert.deepEqual(sgt.checkedSgtCards({data:[card]},prev,warnings,1),prev.scorecards);
  const withdrawal={...card,holes:[],status:"withdrawn"};
  assert.deepEqual(sgt.checkedSgtCards([withdrawal],prev,warnings,1),[withdrawal]);
});

test("a restarted Summer Swing card can replace a partial ID only with one verified finish for that player and round", () => {
  const id = 86497;
  const card = (key, count) => ({
    tournamentId: id, tournamentScorecardId: key, round: 1, user_id: 17,
    total_gross: count * 4, total_net: count * 3,
    holes: Array.from({length: count}, (_, i) => ({hole:i+1, par:4, gross:4, net:3})),
  });
  const partial = card(10,4), final = card(11,18);
  const other = {...card(12,18), user_id:18};
  const prior = {sgt_tour_id:4357, number_holes:null, scorecards:[partial, other]};
  const check = (row, prev = prior) => sgt.checkedSgtCards([row,other],prev,[],id);
  assert.deepEqual(check(final),[final,other]);
  for (const invalid of [card(11,17), {...final, total_net:55}, {...final, user_id:19},
      {...final, round:2}, {...final, tournamentId:86500}, {...final, Kicked:1},
      {...final, status:"disputed"}, {...final, tournamentScorecardId:null}]) {
    assert.equal(check(invalid),null);
  }
  assert.equal(check(final,{...prior,sgt_tour_id:4152}),null);
  assert.equal(check(final,{...prior,scorecards:[card(10,18),other]}),null);
  assert.equal(sgt.checkedSgtCards([final,other,card(13,18)],prior,[],id),null);
  assert.equal(sgt.checkedSgtCards([final,{...other,total_net:null}],prior,[],id),null);
});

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

const broadcastNow = Date.parse("2026-12-07T02:00:00Z");
function broadcastEvent(overrides = {}) {
  return {
    sgt_tour_id: 4357, sgt_tournament_id: 86496, name: "Round 1 - Local Talent", course_name: "Windaroo Lakes",
    status: "In Progress", start_date: "2026-12-07", end_date: "2027-01-24",
    synced_at: "2026-12-07T01:59:00Z", number_holes: 9, number_rounds: 2,
    registrations: [{ user_id: 11, user_name: "Shared Name", status: "In Progress" }],
    scorecards: [scorecard(11, 1, 9, 10), scorecard(11, 2, 2, 3)],
    ...overrides,
  };
}

test("the banner shows an active card and earlier completed round independently", () => {
  const feed = { connection: { status: "connected" }, tournaments: [broadcastEvent()] };
  const output = banner.buildSgtBanner(feed, banner.sgtBannerOptions({}), broadcastNow);
  assert.deepEqual(output.pages.map((page) => page.status), ["live", "completed"]);
  assert.equal(output.pages[0].rows[0].progress, "Thru 2/9");
  assert.match(output.pages[0].rows[0].round, /Windaroo Lakes \/ R2/);
  assert.equal(output.pages[0].rows[0].score, "-2");
  assert.equal(output.pages[1].rows[0].score, "-9");
  assert.notEqual(output.pages[0].rows[0].key, output.pages[1].rows[0].key);
  const gross = banner.buildSgtBanner(feed, banner.sgtBannerOptions({ mode: "gross" }), broadcastNow);
  assert.equal(gross.pages[0].rows[0].score, "E");
});

test("the banner never advertises stale, archived or unconfirmed records as live", () => {
  const options = banner.sgtBannerOptions({});
  for (const tournament of [broadcastEvent({ synced_at: "2026-12-07T00:00:00Z" }), broadcastEvent({ synced_at: null })]) {
    const stale = banner.buildSgtBanner({ connection: { status: "connected" }, tournaments: [tournament] }, options, broadcastNow);
    assert.equal(stale.delayed, true);
    assert.deepEqual(stale.pages.map((page) => page.status), ["completed", "cached"]);
  }
  const disconnected = banner.buildSgtBanner({ connection: { status: "connected" }, tournaments: [broadcastEvent()] }, options, broadcastNow, true);
  assert.equal(disconnected.pages.some((page) => page.status === "live"), false);
  const old = broadcastEvent({ start_date: "2026-11-07", end_date: "2026-11-24" });
  const currentButUnconfirmed = broadcastEvent({ registrations: [] });
  for (const event of [old, currentButUnconfirmed]) {
    assert.deepEqual(banner.buildSgtBanner({ tournaments: [event] }, options, broadcastNow).pages.map((page) => page.status), ["completed"]);
  }
});

test("the banner paginates every verified card, keeps same-name players apart and honours tour and score mode", () => {
  const players = Array.from({ length: 8 }, (_, index) => scorecard(index + 1, 1, 9, 10));
  const stroke = broadcastEvent({ scorecards: players });
  const stableford = broadcastEvent({ sgt_tour_id: 12, sgt_tournament_id: 125, stableford: true, scorecards: [
    { ...scorecard(91, 1, 9, 10), points: 17 }, scorecard(92, 1, 9, 10),
  ] });
  const feed = { tournaments: [stroke, stableford] };
  const options = banner.sgtBannerOptions({ tour: ["invalid"], edge: "invalid" });
  const pages = banner.buildSgtBanner(feed, options, broadcastNow).pages;
  assert.deepEqual(pages.map((page) => page.rows.length), [3, 3, 2]);
  assert.equal(new Set(pages.flatMap((page) => page.rows.map((row) => row.key))).size, players.length);
  assert.equal(banner.sgtBannerHref(options), "/stream/sgt/banner?tour=4357&mode=net&edge=bottom");
  const all = banner.buildSgtBanner(feed, banner.sgtBannerOptions({ tour: "all", mode: "gross", edge: "top" }), broadcastNow);
  const points = all.pages.flatMap((page) => page.rows).filter((row) => row.unit === "PTS");
  assert.deepEqual(points.map((row) => row.score), ["17"]);
});

test("single-tournament banner links keep scores and freshness scoped to the selected event", () => {
  const selected = broadcastEvent();
  const other = broadcastEvent({
    sgt_tournament_id: 86497, name: "Round 2 - Your Highness", course_name: "Royal Queensland",
    synced_at: null, scorecards: [scorecard(92, 1, 9, 10, "Other tournament player")],
  });
  const feed = { connection: { status: "connected" }, tournaments: [selected, other] };
  const options = banner.sgtBannerOptions({ tournament: "86496" });
  assert.equal(banner.sgtBannerHref(options), "/stream/sgt/banner?tour=all&mode=net&edge=bottom&tournament=86496");
  const result = banner.buildSgtBanner(feed, options, broadcastNow);
  assert.equal(result.title, "Round 1 / Windaroo Lakes");
  assert.equal(result.delayed, false);
  assert.equal(result.tournamentMissing, false);
  assert.deepEqual(result.pages.map((page) => page.rows.map((row) => row.name)), [["Shared Name"], ["Shared Name"]]);
  const missing = banner.buildSgtBanner(feed, banner.sgtBannerOptions({ tournament: "99999" }), broadcastNow);
  assert.equal(missing.tournamentMissing, true);
  assert.deepEqual(missing.pages, []);
  assert.equal(banner.sgtBannerOptions({ tournament: ["86496", "86497"] }).tournament, undefined);
});

test("the tournament picker lists current, upcoming, other and past events once across tours", () => {
  const events = [
    broadcastEvent({ sgt_tour_id: 4200, sgt_tournament_id: 1, name: "Other current" }),
    broadcastEvent({ sgt_tournament_id: 2, name: "Future", start_date: "2026-12-12" }),
    broadcastEvent({ sgt_tournament_id: 3, name: "Undated", status: "Scheduled", start_date: null }),
    broadcastEvent({ sgt_tournament_id: 4, name: "Past", end_date: "2026-12-06" }),
    broadcastEvent({ sgt_tournament_id: 4, name: "Repeated past", end_date: "2026-12-06" }),
    broadcastEvent({ sgt_tournament_id: null }),
  ];
  const options = banner.sgtBannerTournamentGroups(events, [{ sgt_tour_id: 4200, name: "Other tour" }], broadcastNow);
  assert.deepEqual(options.map((group) => [group.label, group.options.map(({ id }) => id)]), [
    ["Current tournaments", ["1"]],
    ["Upcoming tournaments", ["2"]],
    ["Other synced tournaments", ["3"]],
    ["Past tournaments", ["4"]],
  ]);
  assert.match(options[0].options[0].label, /Other current.*Other tour/);
});

test("Summer Swing competition stats show verified round distances without inventing series standings", () => {
  const event = broadcastEvent({ number_rounds: 1, scorecards: [
    { ...scorecard(11, 1, 9, 10, "Nett leader"), toPar_net: -7, toPar_gross: 1 },
    { ...scorecard(12, 1, 9, 10, "Scratch leader"), toPar_net: -5, toPar_gross: -1 },
    { ...scorecard(13, 1, 4, 5, "Incomplete"), toPar_net: -10, toPar_gross: -10 },
  ], registrations: [] });
  const data = { event, series: true, tour: {}, course: "Windaroo Lakes", roundStats: live.buildSgtStatCategories({
    drivingDistance: [{ user_name: "Nett leader", longest_drive: 310 }],
    feetPuttsMade: [{ user_name: "Scratch leader", putts_feet_per_round: 83 }],
  }) };
  const stats = competition.buildSummerCompetitionMetrics(data);
  assert.equal(stats[0].leaders[0].name, "Nett leader");
  assert.equal(stats[1].leaders[0].name, "Scratch leader");
  assert.equal(stats[0].leaders.length, 2);
  assert.match(stats[0].scope, /Completed cards only/);
  assert.equal(stats[2].leaders.length, 0);
  assert.equal(stats[3].leaders[0].value, "283.46 m");
  assert.equal(stats[4].leaders[0].value, "25.3 m");
  const tour = { standings_net: [{ position: 1, points: 15, user_name: "Official leader" }] };
  const official = competition.buildSummerCompetitionMetrics({ ...data, tour });
  assert.equal(official[0].leaders[0].name, "Official leader");
  assert.equal(official[0].leaders[0].value, "15 pts");
  assert.match(official[0].scope, /Official SGT series/);
  assert.equal(competition.buildSummerCompetitionMetrics({ ...data, tour, series: false })[0].leaders[0].name, "Nett leader");
  const publicStats = { closest: [{ name: "PinHunter", value: 19.86, hole: 11, round: 1 }], drivingDistance: [{ name: "VisitSGT", value: 307.46 }], feetPuttsMade: null };
  const aligned = competition.buildSummerCompetitionMetrics({ ...data, publicStats });
  assert.equal(aligned[2].leaders[0].detail, "Hole 11");
  assert.equal(aligned[2].leaders[0].value, "6.05 m");
  assert.equal(aligned[2].coverage, "shots");
  assert.equal(aligned[3].leaders[0].value, "281.14 m");
  assert.equal(aligned[3].coverage, "preview");
  assert.equal(aligned[4].leaders[0].value, "25.3 m");
});

test("expand the distance preview only when the published values match a uniquely identified full field", () => {
  const registrations = ["Leader", "Runner", "Third", "Fourth"].map((user_name, index) => ({ user_name, player_ref: "p_" + String(index + 1).repeat(24) }));
  const distances = [307.46, 302.37, 271.12, 250];
  const event = { registrations };
  const publicStats = { closest: null, drivingDistance: distances.slice(0, 3).map((value, index) => ({ value, name: registrations[index].user_name })), feetPuttsMade: null };
  const build = (results) => competition.buildSummerCompetitionMetrics({
    course: "Windaroo Lakes", event, series: false, roundStats: live.buildSgtStatCategories({ drivingDistance: results }), publicStats,
  }).find((row) => row.key === "drive");
  const rows = registrations.map((player, index) => ({ ...player, longest_drive: distances[index] }));
  const full = build(rows);
  assert.equal(full.coverage, undefined);
  assert.deepEqual(full.leaders.map((leader) => leader.name), ["Leader", "Runner", "Third", "Fourth"]);
  const partial = build(rows.map((row, index) => index === 3 ? { ...row, player_ref: rows[2].player_ref } : row));
  assert.equal(partial.coverage, "preview");
  assert.equal(partial.leaders.length, 3);
});

test("competition stats preview highlights tied leaders and exposes a uniquely labelled result list per card", () => {
  const View = compileModule("components/cgl/CglSummerCompetitionStats.tsx", {
    "next/link": ({ href, children }) => createElement("a", { href }, children),
    "@/lib/cgl-sgt-live": live,
    "@/lib/cgl-summer-competition": competition,
    "./CglSgtLive.module.css": {},
  }).default;
  const leader = (name, position, value) => ({ name, key: name, playerRef: null, position, value });
  const metrics = [
    { key: "nett", title: "Overall Championship", metric: "Handicap / Nett", scope: "Across all rounds", leaders: [
      leader("First golfer", 1, "-4"), leader("Another leader", 1, "-4"), leader("Third golfer", 3, "-2"), leader("Extended list entry", 4, "-1"),
    ] },
    { key: "drive", title: "King of the Tee", metric: "Driving distance", scope: "Windaroo Lakes", coverage: "preview", leaders: [leader("Longest", 1, "281 m")] },
    { key: "pin", title: "Pin Hunter", metric: "Closest to the pin", scope: "Windaroo Lakes", coverage: "shots", leaders: [leader("Nearest", 1, "95 cm")] },
    { key: "putt", title: "Putting Master", metric: "Putts made distance", scope: "Windaroo Lakes", leaders: [], empty: "Pending putting stats" },
  ];
  const html = renderToStaticMarkup(createElement(View, { metrics, roundStats: [], course: "Windaroo Lakes", tournament: "86496" }));
  assert.match(html, /View all results for Overall Championship \(4\)/);
  assert.match(html, /View recorded results for King of the Tee \(1\)/);
  assert.match(html, /View all shots for Pin Hunter \(1\)/);
  assert.equal([...html.matchAll(/aria-label="Tied for position 1"/g)].length, 2);
  assert.doesNotMatch(html, /Extended list entry|results for Putting Master/);
  assert.match(html, /Pending putting stats/);
});

test("SGT distances use metric presentation without changing scores or short distances to zero", () => {
  const format = (value, unit) => live.formatSgtStatValue(value, { unit, precision: 2, signed: false });
  assert.equal(format(110.4, " ft"), "33.65 m");
  assert.equal(format(2.5, "ft"), "76 cm");
  assert.equal(format(9, "in"), "23 cm");
  assert.equal(format(0, "in"), "0 cm");
  assert.equal(format(0.005, "in"), "<1 cm");
  assert.equal(format(8, "%"), "8.00%");
  assert.equal(format(8, " pts"), "8.00 pts");
});

test("Summer Swing offers every synced course in stable order without picking a weekly event", () => {
  const courses = summerSwing.summerSwingCourses([
    { sgt_tour_id: 4357, sgt_tournament_id: 88190 },
    { sgt_tour_id: 4357, sgt_tournament_id: 86499 },
    { sgt_tour_id: 4357, sgt_tournament_id: 86499 },
    { sgt_tour_id: 999, sgt_tournament_id: 86497 },
    { sgt_tour_id: 4357, sgt_tournament_id: 123 },
  ]);
  assert.deepEqual(courses.map(({ id, number }) => [id, number]), [["86499", 3], ["88190", 7]]);
});

test("all-course summary counts verified cards, not just counting scores, and never uses a round as the tour", () => {
  const ref = "p_" + "a".repeat(24);
  const makeCard = (change) => ({
    player_ref: ref, player_name: "Player one", activeHole: 19,
    total_gross: 72, total_net: 72 + change, toPar_gross: 0, toPar_net: change,
    ...Object.fromEntries(Array.from({ length: 18 }, (_, i) => i + 1)
      .flatMap(h => [[`hole${h}_gross`, 4], [`hole${h}_net`, h === 1 ? 4 + change : 4], [`h${h}_Par`, 4]])),
  });
  const events = summerSwing.CGL_SUMMER_SWING_ROUND_IDS.map((id, index) => ({
    sgt_tournament_id: id, sgt_tour_id: 4357, number_holes: 18,
    scorecards: index === 0 ? [] : [{ ...makeCard(index === 6 ? -2 : -1), kicked: index === 1 }],
  })).reverse();
  const summary = series.summerSeriesSnapshot([...events, events[0]]);
  assert.equal(summary.cards, 5);
  assert.equal(summary.qualified, 1);
  assert.equal(summary.net.length, 1);
  assert.equal(summary.net[0].total, -5);
  assert.equal(summary.gross[0].total, 0);
  assert.equal(summary.courseTotals.get("88190"), 1);
  assert.equal(summary.net[0].counting[0].id, "88190");
  assert.equal(summary.gross[0].counting.some(({ id }) => id === "88190"), false);
  const metrics = competition.buildSummerCompetitionMetrics({
    series: true, overall: summary, course: "Windaroo Lakes", roundStats: [],
    publicStats: { closest: [{ name: "One course", value: 1, hole: 5 }] },
    tour: { stats: { feetPuttsMade: [{ user_name: "Tour player", putts_feet_per_round: 30 }] } },
  });
  assert.deepEqual(metrics.map(({ key }) => key), ["nett", "scratch", "pin", "drive", "putt"]);
  assert.equal(metrics[0].leaders[0].value, "-5");
  assert.equal(metrics[4].leaders.length, 0, "no fallback to a tour average");
  assert.doesNotMatch(JSON.stringify(metrics), /Windaroo|One course/);
  const View = compileModule("components/cgl/CglSummerStandings.tsx", {
    "next/link": ({ href, children }) => createElement("a", { href }, children),
    "@/lib/cgl-sgt-live": live, "@/lib/cgl-summer-series": series, "@/lib/cgl-summer-swing": summerSwing,
    "./CglSgtLive.module.css": {},
  }).default;
  const render = (mode) => renderToStaticMarkup(createElement(View, { mode, rows: summary[mode], courses: new Map() }));
  const html = render("net");
  assert.match(html, /tournament=88190&amp;view=scorecards&amp;player=p_a{24}#live-board/);
  assert.equal([...html.matchAll(/view=scorecards/g)].length, 4);
  assert.doesNotMatch(render("gross"), /tournament=88190/);
});

test("series pin results compare all shots and identify missing courses without merging names", () => {
  const report = (tournament, value) => ({ tournament, leaders: [{ name: "Same name", hole: 4, round: 1, value }] });
  const metrics = competition.buildSummerCompetitionMetrics({
    series: true, overall: { net: [], gross: [] }, roundStats: [],
    courseNames: new Map([["86496", "Windaroo Lakes"], ["86497", "Royal Queensland"], ["88190", "DPC Pebble"]]),
    publicStats: { coursePins: [report("86496", 8), report("88190", 2), report("unrelated", 1)] },
  });
  const pin = metrics.find((item) => item.key === "pin");
  assert.match(pin.scope, /2\/3 courses reporting/);
  assert.equal(pin.coverage, "shots");
  assert.equal(pin.leaders.length, 2);
  assert.equal(pin.leaders[0].value, "61 cm");
  assert.match(pin.leaders[0].detail, /DPC Pebble/);
  assert.equal(pin.leaders[0].playerRef, null);
});

const ctpFlight = (id, html) => `<div data-flight-view="${id}">${html}</div>`;
const ctpHole = (hole, shots, count = shots.length) =>
  `<div class='col hole-section'><div>HOLE ${hole}<span>FIELD AVG <span>10 FT</span> · ${count} SHOTS</span></div>
    <div class='hole-leader-list'>${shots.map(([name, value]) =>
      `<div class='leader-row hole-leader-row' data-player-name='${name}'><div class='hole-leader-value text-end'>${value}</div></div>`
    ).join("")}</div></div>`;
const ctpTable = (rows) => `<h5>ROUND 1</h5><p>HOLE 5</p>` + ctpFlight("all",
  `<table><thead><tr><th>DTP (ft)</th></tr></thead>${rows.map(([name, value], i) =>
    `<tr data-player-name='${name}' data-shot-i='${i}'><td class='position'>${i + 1}</td><td class='p-2 total'>${value}</td></tr>`
  ).join("")}</table>`);

test("Pin Hunter ranks all shots including two on the same hole, not summaries or hidden grade copies", async () => {
  const summary = "<h3>ROUND 1</h3><div class='hole-round-best'>CLOSEST <span>Nearest</span><span>·</span><span>3.24 FT</span><span>·</span>HOLE 7</div>";
  const a = ["Nearest", 3.24], b = ["Second", 6.94];
  const gradeA = ctpFlight(1, summary + ctpHole(7, [a]));
  const gradeB = ctpFlight(2, summary + ctpHole(7, [b]));
  const all = ctpFlight("all", summary + ctpHole(5, [["Second", 19.04]]) + ctpHole(7, [a, b]));
  const shots = await eventStats.parseSgtPublicCtp(gradeB + all + gradeA, () => assert.fail("all rows are inline"));
  assert.deepEqual(shots.map((r) => [r.name, r.value, r.hole]), [
    ["Nearest", 3.24, 7], ["Second", 6.94, 7], ["Second", 19.04, 5],
  ]);
  assert.equal(await eventStats.parseSgtPublicCtp(gradeA + gradeB), null);
  assert.equal(await eventStats.parseSgtPublicCtp(summary), null);
  assert.deepEqual(await eventStats.parseSgtPublicCtp(ctpFlight("all", "<p>No shots recorded yet.</p>") + gradeA), []);
  const course = competition.buildSummerCompetitionMetrics({
    series: false, course: "DPC Pebble", roundStats: [], publicStats: { closest: shots },
  }).find((entry) => entry.key === "pin");
  assert.deepEqual(course.leaders.map((r) => [r.detail, r.value]), [
    ["Hole 7", "99 cm"], ["Hole 7", "2.12 m"], ["Hole 5", "5.8 m"],
  ]);
  const seriesPin = competition.summerSeriesPrizes([{ key: "closestToPin", entries: [] }],
    new Map([["one", "First"], ["two", "Second"]]), [
      { tournament: "one", leaders: shots },
      { tournament: "two", leaders: [{ ...shots[0], value: 4.91 }, { ...shots[0], value: 5.11 }] },
    ])[0];
  assert.equal(seriesPin.leaders.length, 5);
  assert.equal(seriesPin.leaders[3].position, 4);
  assert.equal(seriesPin.leaders[3].detail, "First · Hole 7");
});

test("Pin Hunter replaces a five-shot preview with the full ALL table and validates the count, hole and unit", async () => {
  const rows = Array.from({ length: 6 }, (_, i) => ["Player" + i, i + 1]);
  const page = "<h3>ROUND 1</h3>" + ctpHole(5, rows.slice(0, 5), 6);
  const table = ctpTable(rows);
  const data = await eventStats.parseSgtPublicCtp(page, async (round, hole) => {
    assert.deepEqual([round, hole], [1, 5]);
    return table + ctpFlight(2, ctpTable(rows));
  });
  assert.deepEqual(data.map((s) => s.value), [1, 2, 3, 4, 5, 6]);
  for (const invalid of [ctpTable(rows.slice(0, 5)), table.replace("HOLE 5", "HOLE 7"),
    table.replace("ROUND 1", "ROUND 2"), table.replace("DTP (ft)", "DTP (yd)"), "<p>Sign in</p>"])
    assert.equal(await eventStats.parseSgtPublicCtp(page, async () => invalid), null);
});

test("Long Drive expands the ALL table in yards, skips other flights and ranks the longest individual shot", async () => {
  const rows = Array.from({length:6},(_,i)=>["Driver"+i,325.84-i]);
  const html = "<h3>ROUND 1</h3>"+ctpHole(5,rows.slice(0,5),6).replace("10 FT","273 YDS").replace("6 SHOTS","6 DRIVES");
  const full = ctpTable(rows).replace("DTP (ft)","DISTANCE (yds)");
  const shots=await eventStats.parseSgtLongDrives(ctpFlight("all",html)+ctpFlight("a",html),async()=>full);
  assert.deepEqual(shots.map(s=>s.value),rows.map(r=>r[1]));
  assert.equal(await eventStats.parseSgtLongDrives(html,async()=>ctpTable(rows)),null);
  assert.equal(await eventStats.parseSgtLongDrives(html,async()=>full.replace("HOLE 5","HOLE 6")),null);
  assert.equal(await eventStats.parseSgtLongDrives(html.replace("YDS","FT"),async()=>full),null);
});

test("Pin Hunter keeps true ties across players and rounds, validates distances and rejects malformed shots", async () => {
  const round = ctpHole(11, [["First", "4 FT 9 IN"], ["Second", 4.75]]);
  const html = "<h3>ROUND 1</h3>" + round + "<h3>ROUND 2</h3>" + round + ctpHole(3, [["Another", "6 IN"]]);
  const distinct = await eventStats.parseSgtPublicCtp(html);
  assert.deepEqual(distinct.map((row) => row.value), [0.5, 4.75, 4.75, 4.75, 4.75]);
  const pin = competition.summerSeriesPrizes([], new Map([["one", "First"]]), [{ tournament: "one", leaders: distinct }])[0];
  assert.deepEqual(pin.leaders.map((row) => row.position), [1, 2, 2, 2, 2]);
  assert.equal(new Set(pin.leaders.map((row) => row.key)).size, 5);
  assert.deepEqual(await eventStats.parseSgtPublicCtp("<p>No shots recorded yet.</p>"), []);
  for (const invalid of [html.replace("4 FT 9 IN", "3 YDS"), html.replace("4 FT 9 IN", "4 FT 13 IN"),
    html.replace("HOLE 11", "HOLE 99"), html.replace("10 FT", "10 YDS"), "<p>Sign in to SGT</p>"])
    assert.equal(await eventStats.parseSgtPublicCtp(invalid), null);
});

test("read the official website's distance preview without treating the Long Drive view as driving distance", () => {
  const html = "<div data-view-all-subtype='drivingDistance'><a class='stat-leader-name'>Fixture_Golfer</a><div class='stat-leader-value'>307.46<span> YDS</span></div><a class='stat-runner-name'>Other_Golfer</a><span class='stat-runner-value'>203.84 YDS</span></div><div data-view-all-subtype='feetPuttsMade'><a class='stat-leader-name'>Putting_Master</a><div class='stat-leader-value'>88.01<span> FT</span></div></div>";
  assert.deepEqual(eventStats.parseSgtPublicDistanceStats(html), {
    drivingDistance: [{ name: "Fixture_Golfer", value: 307.46 }, { name: "Other_Golfer", value: 203.84 }],
    feetPuttsMade: [{ name: "Putting_Master", value: 88.01 }],
  });
  const wrong = eventStats.parseSgtPublicDistanceStats(html.replace("drivingDistance", "longDrive").replace("FT", "YDS"));
  assert.deepEqual(wrong, { drivingDistance: null, feetPuttsMade: null });
});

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

test("unchanged SGT arrays and reordered JSON objects are omitted but actual score changes survive", () => {
  const old = { stats: { drive: 280, putt: 10 }, scorecards: [{ player: 7, score: 71 }], synced_at: "old" };
  const same = { stats: { putt: 10, drive: 280 }, scorecards: [{ score: 71, player: 7 }], updated_at: "new", synced_at: "new" };
  assert.deepEqual(sgt.changedSgtFields(old, same), {});
  const changed = [{ player: 7, score: 70 }];
  assert.deepEqual(sgt.changedSgtFields(old, { ...same, scorecards: changed }), { scorecards: changed });
  assert.deepEqual(sgt.changedSgtFields(old, { scorecards: [] }), { scorecards: [] });
  assert.deepEqual(sgt.changedSgtFields(old, { stats: { drive: 0 } }), { stats: { drive: 0 } });
});

test("concurrent public viewers share one load, then retry after a bounded cooldown", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  const load = sharePublicLoad(async () => {
    calls++;
    if (calls === 2) throw new Error("offline");
    return calls;
  }, 15000, 5000);
  const results = await Promise.all(Array.from({length:100}, () => load()));
  assert.ok(results.every(value => value === 1));
  assert.equal(await load(), 1);
  now += 15001;
  await assert.rejects(load(), /offline/);
  await assert.rejects(load(), /offline/);
  assert.equal(calls, 2);
  now += 5001;
  assert.equal(await load(), 3);
});

test("public live refresh shares an SGT lease attempt, respects origin, and keeps the snapshot on failure", async () => {
  for (const status of ["completed", "skipped", "failed"]) {
    let calls = 0, expired = 0;
    const { POST } = compileModule("app/api/cgl/sgt/live/route.ts", {
      "@/lib/cgl-platform": { verifyCglOrigin(req) { if (!req.allowed) throw new Error("bad origin"); } },
      "@/lib/cgl-public-load": { sharePublicLoad },
      "@/lib/cgl-sgt": { runCglSgtLiveSync: async () => {
        calls++;
        if (status === "failed") throw new Error("temporary failure");
        return { status };
      } },
      "@/lib/cgl-sgt-snapshot": {
        expireSharedSgtSnapshot() { expired++; },
        getSharedSgtSnapshot: async () => ({status:"ready",sgt:{tournaments:[]}}),
      },
    });
    assert.equal((await POST({})).status,403);
    assert.equal(calls,0);
    const responses = await Promise.all(Array.from({length:20}, () => POST({allowed:true})));
    assert.equal(calls,1);
    assert.equal(expired,status === "completed" ? 1 : 0);
    for (const response of responses) {
      const body = await response.json();
      assert.equal(body.status,"ready");
      assert.equal(body.pulse.status,status === "failed" ? "delayed" : status);
    }
  }
});

test("retired CGS endpoints stop before database access without blocking any CGL flows", async () => {
  const { config, proxy } = compileModule("proxy.ts");
  const matches = url => config.matcher.some(pattern => {
    const prefix = pattern.replace(/\/:path\*$/, "").replace(":slug", "[^/]+");
    return new RegExp("^" + prefix + (pattern.endsWith(":path*") ? "(?:/.*)?" : "") + "$").test(url);
  });
  for (const path of ["/api/scoreboard/test", "/api/top-dog/season", "/api/admin/top-dog/stream",
    "/api/par3-registration","/api/par3-showdown","/stream/top-dog/test/banner","/api/play/ambrose-entry","/api/scorecard-photo",
    "/scoreboard/test/stream", "/scoreboard/test/banner", "/scoreboard/test/tv"]) {
    assert.equal(matches(path),true,path);
  }
  assert.equal(proxy().status,410);
  for (const path of ["/cgl","/cgl/season-1","/account/setup","/clubhouse-admin/cgl","/api/contact",
    "/api/play/account", "/api/cgl/live","/api/cgl/sgt/live","/api/cgl/square-webhook","/api/cgl/checkout",
    "/api/cgl/guest-checkout","/stream/sgt/banner","/clubhouse-admin/sgt-stream"]) {
    assert.equal(matches(path),false,path);
  }
  const redirects = await compileModule("next.config.ts").default.redirects();
  assert.ok(redirects.some(rule=>rule.source === "/cgs/:path*" && rule.destination === "/cgl"));
  assert.ok(!redirects.some(rule=>rule.source === "/scoreboard/:path*"));
  assert.ok(redirects.every(rule=>!rule.source.startsWith("/cgl") && !rule.source.startsWith("/api/cgl")));
});

test("the customer live pulse is same-origin protected and keeps cached results", () => {
  const route = fs.readFileSync(
    path.resolve(__dirname, "..", "app/api/cgl/sgt/live/route.ts"),
    "utf8",
  );
  const component = fs.readFileSync(
    path.resolve(__dirname, "..", "components/cgl/useSgtLiveFeed.ts"),
    "utf8",
  );
  assert.match(route, /verifyCglOrigin\(request\)/);
  assert.match(route, /status: 403/);
  assert.match(route, /await getSharedSgtSnapshot\(\)/);
  assert.doesNotMatch(route, /getCglSgtPublicSnapshot/);
  assert.match(route, /Last confirmed data is still available/);
  assert.match(component, /15_000/);
  assert.match(component, /tick % 3 === 0/);
  assert.match(component, /If-None-Match/);
});
