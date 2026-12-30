const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const MEMBER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SEASON = "33333333-3333-4333-8333-333333333333";
const WEEK = "44444444-4444-4444-8444-444444444444";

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
      },
    }).outputText,
    sourcePath,
  );
  return loaded.exports;
}
const engine = compileModule("lib/cgl-engine.ts");
const seasonOne = compileModule("lib/cgl-season-one.ts");
test("Season 1 lists only unique championship events, without publishing inverted SGT dates", () => {
  const event = { sgt_tour_id: 4152, sgt_tournament_id: "85260", name: "Round 1", course_name: "Coral Cove", start_date: "2027-03-01", end_date: "2027-03-07" };
  const rounds = seasonOne.seasonOneSgtRounds([
    { ...event, sgt_tour_id: 4265, sgt_tournament_id: "85268" },
    { ...event, sgt_tour_id: 4357, sgt_tournament_id: "86496" },
    { ...event, sgt_tour_id: "4152", sgt_tournament_id: 85263, name: "Round 4", start_date: "2027-03-15", end_date: "2027-03-04" },
    { ...event, synced_at:"2026-12-17T06:00:05.109+00:00" }, event,
  ]);
  assert.equal(seasonOne.CGL_CHAMPIONSHIP_SGT_URL,"https://simulatorgolftour.com/tour/4152");
  assert.deepEqual(rounds.map(r => r.id), ["85260", "85263"]);
  assert.deepEqual(rounds[0].dates, {opens:"2027-03-01",closes:"2027-03-07"});
  assert.equal(rounds[0].syncedAt, Date.parse("2026-12-17T06:00:05.109Z"));
  assert.equal(rounds[1].syncedAt, null);
  assert.equal(rounds[1].dates, null);
});
const sgtLive = compileModule("lib/cgl-sgt-live.ts");
const sgtPublic = compileModule("lib/cgl-sgt-public.ts", { "server-only": {}, "./cgl-sgt-live": sgtLive });

test("a qualifier imports a synced full card only for the enrolled, verified SGT player", async () => {
  const earlier = new Date(Date.now()-72*3600000).toISOString();
  const played = new Date(Date.now()-24*3600000).toISOString();
  const later = new Date(Date.now()+72*3600000).toISOString();
  const playerId = "9811223344";
  const holes = Array.from({length:18},(_,i)=>({hole:i+1,par:4,gross:5}));
  const synced = {scorecard_id:"official-card",player_id:playerId,course_id:"build-1",completed_at:played,holes};
  const week = {id:WEEK,season_id:SEASON,week_number:1,phase:"qualification",status:"published",sgt_tournament_id:"103",opens_at:earlier,closes_at:later,
    config:{event_approved:true,course_a:{segment:"full_18",par:72,sgtCourseId:"build-1"}}};
  const tables = {
    cgl_weeks:[week],cgl_members:[{id:MEMBER,sgt_id:playerId,sgt_verified_at:earlier,eligibility:"active"}],
    cgl_seasons:[{id:SEASON,status:"active",starts_at:earlier,ends_at:later,config:{regulation:seasonOne.CGL_SEASON_ONE_RULES,schedule_approved:true,entry_opens_at:earlier}}],
    cgl_plans:[{code:"annual",full_member:true}],cgl_memberships:[{member_id:MEMBER,plan_code:"annual",state:"active",starts_at:earlier,paid_through:later}],
    cgl_sgt_tournaments:[{sgt_tournament_id:103,scorecards:[synced]}],cgl_event_enrolments:[],
  };
  const {platform,calls} = platformHarness(tables);
  const submit = () => platform.executeCglAdminAction({id:MEMBER,role:"super_admin"},{action:"import_qualifier_scorecard",weekId:WEEK,memberId:MEMBER,scorecardId:"official-card",playedAt:played,path:"new",approved:true,reason:"Verified qualifier eligibility"});
  await assert.rejects(submit(),/confirmed enrolment/);
  tables.cgl_event_enrolments.push({week_id:WEEK,member_id:MEMBER,sgt_player_id:playerId,confirmed_at:earlier,state:"confirmed",event_ids:["103"]});
  synced.holes = holes.slice(0,9);
  await assert.rejects(submit(),/complete, matching 18-hole/);
  synced.holes=holes;
  synced.player_id = "0000000000";
  await assert.rejects(submit(),/unique SGT player ID/);
  synced.player_id=playerId;
  await submit();
  assert.equal(calls.rpc.length,1);
  assert.equal(calls.rpc[0][0],"cgl_record_qualifying_card");
  assert.equal(calls.rpc[0][1].p_record.holes,18);
  assert.equal(calls.rpc[0][1].p_record.gross,90);
  assert.equal(calls.rpc[0][1].p_record.week_id,WEEK);
});

test("member progress advances by 18 verified holes and an 18-hole target does not assign a grade", async () => {
  const tables = {
    cgl_members:[{id:MEMBER,sgt_id:"9811223344",sgt_verified_at:"2026-01-01",handicap_status:"qualifying"}],
    cgl_seasons:[{id:SEASON,status:"active",config:{regulation:seasonOne.CGL_SEASON_ONE_RULES}}],
    cgl_qualifying_cards:[],
  };
  const {platform} = platformHarness(tables);
  const identity = {id:MEMBER,email:"isolated@example.test",displayName:"Isolated",appMetadata:{}};
  for (const total of [0,18,36,54]) {
    const data = await platform.getCglMemberSnapshot(identity);
    assert.equal(data.qualification_progress.holes,total);
    assert.equal(data.qualification_progress.target,54);
    assert.equal(data.qualification_progress.handicap_verified,false);
    assert.deepEqual(data.divisions,[]);
    tables.cgl_qualifying_cards.push({season_id:SEASON,member_id:MEMBER,sgt_player_id:"9811223344",path:"new",holes:18,scorecard_id:`card-${total}`});
  }
  tables.cgl_qualifying_cards.splice(1);
  tables.cgl_qualifying_cards[0].path="established";
  tables.cgl_members[0].handicap_status="verified";
  const data=await platform.getCglMemberSnapshot(identity);
  assert.equal(data.qualification_progress.target,18);
  assert.equal(data.qualification_progress.holes,18);
  assert.deepEqual(data.divisions,[]);
});

test("Season 1 requires verified qualification and SGT enrolment without a full-member Season Pass", async () => {
  const before = new Date(Date.now()-72*3600000).toISOString();
  const yesterday = new Date(Date.now()-24*3600000).toISOString();
  const future = new Date(Date.now()+72*3600000).toISOString();
  const week = {id:WEEK, season_id:SEASON, week_number:13, opens_at:before, closes_at:future, phase:"championship", status:"published", sgt_tournament_id:"10", config:{sgt_tournament_b_id:"20"}};
  const tables = {
    cgl_seasons:[{id:SEASON,status:"active",starts_at:before,ends_at:future,config:{regulation:seasonOne.CGL_SEASON_ONE_RULES,schedule_approved:true,entry_opens_at:before,calendar_ends_at:yesterday}}],
    cgl_members:[{id:MEMBER,sgt_id:"123456789",sgt_verified_at:before,handicap_status:"verified",eligibility:"active"}],
    cgl_memberships:[{member_id:MEMBER,plan_code:"annual",starts_at:yesterday,paid_through:future,state:"active"}],
    cgl_plans:[{code:"annual",full_member:true}],
    cgl_division_assignments:[{member_id:MEMBER,season_id:SEASON,division:"A",locked_at:yesterday}],
    cgl_qualifying_cards:[{season_id:SEASON,member_id:MEMBER,sgt_player_id:"123456789",path:"established",played_at:before,holes:9}],
    cgl_event_enrolments:[],
  };
  const {platform} = platformHarness(tables);
  assert.equal((await platform.getCglEligibility(MEMBER,week)).eligible,false);
  tables.cgl_qualifying_cards.push({...tables.cgl_qualifying_cards[0]});
  assert.match((await platform.getCglEligibility(MEMBER,week)).reason,/enrolment/);
  tables.cgl_event_enrolments.push({week_id:WEEK,member_id:MEMBER,sgt_player_id:"123456789",confirmed_at:yesterday,event_ids:["10"],state:"confirmed"});
  assert.equal((await platform.getCglEligibility(MEMBER,week)).eligible,false);
  tables.cgl_event_enrolments[0].event_ids.push("20");
  assert.equal((await platform.getCglEligibility(MEMBER,week)).eligible,true);
  assert.equal((await platform.getCglEligibility(MEMBER,{...week,closes_at:yesterday})).eligible,false);
  assert.equal((await platform.getCglEligibility(MEMBER,week,before)).eligible,false);
  tables.cgl_qualifying_cards.forEach((card) => { card.path="new"; });
  assert.equal((await platform.getCglEligibility(MEMBER,week)).eligible,false);
});

function platformHarness(tables = {}, options = {}) {
  const calls = { rpc: [], auth: [], reads: [], sgt: [], square: [] };
  class TestSgtError extends Error {
    constructor(message, status = 503, code = "sgt_unavailable") {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  const database = {
    from(table) {
      const filters = [];
      let selected = "*",
        offset = 0,
        limit = 1000,
        order = "id";
      const query = {
        select(columns) {
          selected = columns;
          return query;
        },
        range(start, end) {
          offset = start;
          limit = end - start + 1;
          return query;
        },
        order(column) {
          order = column;
          return query;
        },
        eq(column, value) {
          filters.push([column, value]);
          return query;
        },
        is(column, value) {
          filters.push([column, value]);
          return query;
        },
        then(resolve, reject) {
          calls.reads.push({ table, selected, filters });
          let data = [...(tables[table] ?? [])]
            .filter((row) =>
              filters.every(([column, value]) => row[column] === value),
            )
            .sort((a, b) => String(a[order]).localeCompare(String(b[order])))
            .slice(offset, offset + limit);
          if (selected !== "*")
            data = data.map((row) =>
              Object.fromEntries(
                selected.split(",").map((column) => [column, row[column]]),
              ),
            );
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    async rpc(name, args) {
      calls.rpc.push([name, args]);
      return { data: options.rpcResult ?? { processed: true }, error: null };
    },
    auth: {
      async getUser(token) {
        calls.auth.push(token);
        const user = options.users?.[token];
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: { message: "Invalid session" } };
      },
    },
  };
  const platform = compileModule("lib/cgl-platform.ts", {
    "server-only": {},
    "@/lib/cgl-engine": engine,
    "@/lib/cgl-season-one": seasonOne,
    "@/lib/cgl-sgt-live": sgtLive,
    "@/lib/cgl-sgt-public": sgtPublic,
    "@/lib/supabase-admin": { getSupabaseAdmin: () => database },
    "@/lib/cgl-sgt": {
      CglSgtError: TestSgtError,
      sanitizeSgtPublic: (value) => value,
      connectCglSgt: async (input) => {
        calls.sgt.push(["connect", input]);
        return { connected: true };
      },
      runCglSgtSync: async (input) => {
        calls.sgt.push(["sync", input]);
        return { status: "completed" };
      },
      setCglSgtSyncEnabled: async (input) => {
        calls.sgt.push(["enabled", input]);
        return { enabled: input.enabled };
      },
    },
    "@/lib/cgl-square": {
      auditCglSquareCatalogMappings: async (plans) => {
        calls.square.push(["audit", plans]);
        return {
          environment: "production",
          timezone: "Australia/Brisbane",
          mappings: plans.map((plan) => ({
            code: plan.code,
            amountCents: plan.amountCents,
            currency: "AUD",
            cadence: {
              annual: "ANNUAL",
              monthly: "MONTHLY",
              weekly: "WEEKLY",
            }[plan.code],
          })),
        };
      },
      verifyCglSquareConnection: async () => {
        calls.square.push(["verify"]);
        return {
          environment: "production",
          merchantId: "merchant",
          locationId: "location",
          timezone: "Australia/Brisbane",
        };
      },
    },
    "@/lib/admin-auth": {
      isAdminAuthenticated: async () => options.cookieAdmin === true,
      isValidAdminAppAccessToken: (token) => token === "legacy-token",
    },
  });
  return { platform, calls };
}

test("invalid annual/cancellation policy settings cannot reach the database", async () => {
  const { platform, calls } = platformHarness();
  for (const record of [
    {
      key: "annual_formula",
      value: { approved: true, method: "best_seasons", counted_seasons: 0 },
    },
    { key: "cancellation_policy", value: { approved: true, mode: "invalid" } },
    { key: "legal", value: { approved: true } },
  ]) {
    await assert.rejects(
      platform.executeCglAdminAction(
        { id: "test-admin", role: "super_admin" },
        {
          action: "save_settings",
          record,
          reason: "Validate proposed configuration before saving",
        },
      ),
    );
  }
  assert.equal(calls.rpc.length, 0);
});

function request(token, extraHeaders = {}) {
  return new Request("https://example.test/api/cgl/member", {
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
  });
}
function user(extras = {}) {
  return {
    id: MEMBER,
    email: "member@example.invalid",
    user_metadata: {},
    app_metadata: {},
    ...extras,
  };
}
function season() {
  return {
    id: SEASON,
    name: "Isolated test season",
    status: "active",
    starts_at: "2027-03-01T00:00:00Z",
    ends_at: "2027-05-31T00:00:00Z",
  };
}
function week(number = 4, extras = {}) {
  return {
    id: WEEK,
    season_id: SEASON,
    week_number: number,
    championship_week: number - 3,
    phase: "championship",
    status: "open",
    opens_at: "2027-03-22T00:00:00Z",
    closes_at: "2027-05-31T00:00:00Z",
    results_published: false,
    ...extras,
  };
}
function membership(extras = {}) {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    member_id: MEMBER,
    plan_code: "weekly",
    state: "active",
    starts_at: "2027-03-01T00:00:00Z",
    paid_through: "2027-06-01T00:00:00Z",
    failed_at: null,
    ...extras,
  };
}
function eligibilityTables(member = {}, memberMembership = {}) {
  return {
    cgl_members: [
      {
        id: MEMBER,
        handicap_status: "verified",
        eligibility: "active",
        ...member,
      },
    ],
    cgl_memberships: [membership(memberMembership)],
    cgl_seasons: [season()],
    cgl_plans: [{ code: "weekly", full_member: true }],
    cgl_season_entries: [],
  };
}
async function withAdminSecret(secret, run, configuredCredentials = false) {
  const keys = ["CGS_ADMIN_SECRET", "CGS_ADMIN_USERNAME", "CGS_ADMIN_PASSWORD"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    if (secret == null) delete process.env.CGS_ADMIN_SECRET;
    else process.env.CGS_ADMIN_SECRET = secret;
    if (configuredCredentials) {
      process.env.CGS_ADMIN_USERNAME = "fixture-league-operator";
      process.env.CGS_ADMIN_PASSWORD = "test-only-long-administrator-password";
    } else {
      delete process.env.CGS_ADMIN_USERNAME;
      delete process.env.CGS_ADMIN_PASSWORD;
    }
    await run();
  } finally {
    for (const key of keys)
      if (saved[key] == null) delete process.env[key];
      else process.env[key] = saved[key];
  }
}

test("member API requires a verified Auth user and refuses the legacy admin app token as a member identity", async () => {
  const { platform, calls } = platformHarness();
  await assert.rejects(platform.getCglMemberIdentity(request()), {
    status: 401,
  });
  await assert.rejects(platform.getCglMemberIdentity(request("legacy-token")), {
    status: 401,
  });
  assert.deepEqual(calls.auth, ["legacy-token"]);
});

test("a member cannot obtain an administrator role by editing user metadata", async () => {
  const { platform } = platformHarness(
    {},
    {
      users: {
        injected: user({
          user_metadata: { cgl_role: "super_admin", role: "admin" },
        }),
      },
    },
  );
  await assert.rejects(platform.getCglAdminActor(request("injected")), {
    status: 403,
  });
});

test("CGL administrator roles are accepted only from verified app metadata", async () => {
  for (const role of ["super_admin", "league_admin", "results_admin"]) {
    const { platform } = platformHarness(
      {},
      { users: { trusted: user({ app_metadata: { cgl_role: role } }) } },
    );
    assert.deepEqual(await platform.getCglAdminActor(request("trusted")), {
      id: MEMBER,
      role,
    });
  }
});

test("existing Clubhouse Admin sessions and app tokens require an explicit non-default CGS session secret", async () => {
  const { platform } = platformHarness({}, { cookieAdmin: true });
  await withAdminSecret(null, async () => {
    await assert.rejects(platform.getCglAdminActor(), { status: 403 });
    await assert.rejects(platform.getCglAdminActor(request("legacy-token")), {
      status: 401,
    });
  });
  await withAdminSecret("existing-site-secret", async () => {
    assert.equal((await platform.getCglAdminActor()).role, "super_admin");
    assert.equal(
      (await platform.getCglAdminActor(request("legacy-token"))).role,
      "super_admin",
    );
  });
});

test("a valid Clubhouse Admin session remains usable when the browser also has an ordinary member token", async () => {
  const { platform } = platformHarness(
    {},
    { cookieAdmin: true, users: { member: user() } },
  );
  await withAdminSecret("existing-site-secret", async () => {
    assert.deepEqual(await platform.getCglAdminActor(request("member")), {
      id: "legacy-configured-admin",
      role: "super_admin",
    });
  });
});

test("member commands bind account ownership to the verified identity rather than a supplied member ID", async () => {
  const { platform, calls } = platformHarness();
  const identity = {
    id: MEMBER,
    email: "member@example.invalid",
    emailConfirmed: true,
    displayName: "Fixture member",
    appMetadata: {},
  };
  await platform.executeCglMemberAction(identity, {
    action: "join",
    member_id: OTHER,
    email: "forged@example.invalid",
    displayName: "Forged",
  });
  assert.equal(calls.rpc[0][0], "cgl_claim_or_join_account");
  assert.equal(calls.rpc[0][1].p_account_id, MEMBER);
  assert.equal(calls.rpc[0][1].p_email, identity.email);
  assert.equal(calls.rpc[0][1].p_display_name, identity.displayName);
});

test("payment details use confirmed account email, never a submitted or trial SGT identity for ownership", async () => {
  const { platform, calls } = platformHarness();
  const identity = { id: MEMBER, email: "buyer@example.invalid", emailConfirmed: true,
    appMetadata: { cgl: {sgt_username:"Conflicting",sgt_id:"12345678"} } };
  const input = {action:"save_membership_details", member_id:OTHER, email:"other@example.invalid",
    displayName:" Alex Golf ",sgtUsername:" Other Golfer ",sgt_id:"87654321",sgt_verified_at:"2026-01-01"};
  await assert.rejects(platform.executeCglMemberAction({...identity,emailConfirmed:false},input),{status:403});
  assert.equal(calls.rpc.length,0);
  for(const handle of [input.sgtUsername,"",undefined]){
    await platform.executeCglMemberAction(identity,{...input,sgtUsername:handle});
    const [name,params]=calls.rpc.at(-1);
    assert.equal(name,"cgl_claim_or_join_account");
    assert.equal(params.p_account_id,MEMBER);
    assert.equal(params.p_email,identity.email);
    assert.equal(params.p_sgt_username,null);
    assert.equal(params.p_sgt_id,null);
    assert.equal(params.p_metadata.membership_contact.name,"Alex Golf");
    assert.equal(params.p_metadata.membership_contact.sgt_username,handle?.trim()||null);
  }
});

test("member SGT links preserve long numeric IDs as strings and reject unsafe links or numeric truncation", async () => {
  const { platform, calls } = platformHarness();
  const identity = {
    id: MEMBER,
    email: "member@example.invalid",
    displayName: "Fixture",
    appMetadata: {},
  };
  const body = {
    action: "link_sgt",
    sgtUsername: "FixtureGolfer",
    sgtId: "90000000000000001",
  };
  await platform.executeCglMemberAction(identity, body);
  assert.equal(calls.rpc[0][1].p_payload.sgt_id, "90000000000000001");
  await assert.rejects(
    platform.executeCglMemberAction(identity, {
      ...body,
      sgtId: 90000000000000001,
    }),
  );
  await assert.rejects(
    platform.executeCglMemberAction(identity, {
      ...body,
      sgtUsername: "https://evil.example",
    }),
  );
});

test("results administrators cannot change billing, settings, members or credits", async () => {
  const { platform, calls } = platformHarness();
  const actor = { id: MEMBER, role: "results_admin" };
  for (const action of [
    "save_plan",
    "save_settings",
    "update_member",
    "adjust_credits",
    "allocate_gift",
  ]) {
    await assert.rejects(
      platform.executeCglAdminAction(actor, {
        action,
        reason: "Isolated role test",
        record: {},
      }),
      { status: 403 },
    );
  }
  assert.equal(calls.rpc.length, 0);
});

test("SGT controls preserve role boundaries and pass audited server-only actions", async () => {
  const results = platformHarness();
  await results.platform.executeCglAdminAction(
    { id: MEMBER, role: "results_admin" },
    { action: "sync_sgt", reason: "Refresh official club data for review" },
  );
  assert.equal(results.calls.sgt[0][0], "sync");
  await assert.rejects(
    results.platform.executeCglAdminAction(
      { id: MEMBER, role: "results_admin" },
      {
        action: "connect_sgt",
        username: "club-admin",
        password: "private-password",
        reason: "Attempt a restricted SGT connection",
      },
    ),
    { status: 403 },
  );

  const owner = platformHarness();
  await owner.platform.executeCglAdminAction(
    { id: MEMBER, role: "super_admin" },
    {
      action: "connect_sgt",
      username: "club-admin",
      password: "private-password",
      reason: "Connect the official CGSBunker club account",
    },
  );
  assert.deepEqual(owner.calls.sgt[0], [
    "connect",
    {
      username: "club-admin",
      password: "private-password",
      actor: MEMBER,
      reason: "Connect the official CGSBunker club account",
    },
  ]);
});

test("Square connection verification is read-only and restricted to billing administrators", async () => {
  const owner = platformHarness();
  const result = await owner.platform.executeCglAdminAction(
    { id: MEMBER, role: "super_admin" },
    {
      action: "verify_square_connection",
      reason: "Verify the production Square connection without creating a payment",
    },
  );
  assert.deepEqual(owner.calls.square, [["verify"]]);
  assert.match(result.message, /Australia\/Brisbane/);
  assert.match(result.message, /No payment was created/);

  const restricted = platformHarness();
  await assert.rejects(
    restricted.platform.executeCglAdminAction(
      { id: MEMBER, role: "results_admin" },
      {
        action: "verify_square_connection",
        reason: "Attempt restricted production Square verification",
      },
    ),
    { status: 403 },
  );
  assert.equal(restricted.calls.square.length, 0);
});

test("Square catalogue audit checks mapped recurring prices without exposing provider IDs", async () => {
  const plans = [
    { code: "annual", price_cents: 24900, active: true, config: { square_plan_variation_id: "annual-variation" } },
    { code: "monthly", price_cents: 2995, active: true, config: { square_plan_variation_id: "monthly-variation" } },
    { code: "weekly", price_cents: 895, active: true, config: { square_plan_variation_id: "weekly-variation" } },
  ];
  const owner = platformHarness({ cgl_plans: plans });
  const result = await owner.platform.executeCglAdminAction(
    { id: MEMBER, role: "super_admin" },
    {
      action: "audit_square_catalog",
      reason: "Verify exact mapped AUD prices and billing cadence",
    },
  );
  assert.equal(owner.calls.square[0][0], "audit");
  assert.deepEqual(owner.calls.square[0][1], [
    { code: "annual", amountCents: 24900, variationId: "annual-variation" },
    { code: "monthly", amountCents: 2995, variationId: "monthly-variation" },
    { code: "weekly", amountCents: 895, variationId: "weekly-variation" },
  ]);
  assert.deepEqual(result.mappings.map((mapping) => mapping.amountCents), [24900, 2995, 895]);
  assert.equal(JSON.stringify(result).includes("variation"), false);

  const incomplete = platformHarness({ cgl_plans: plans.slice(0, 2) });
  await assert.rejects(
    incomplete.platform.executeCglAdminAction(
      { id: MEMBER, role: "super_admin" },
      {
        action: "audit_square_catalog",
        reason: "Reject incomplete provider mappings",
      },
    ),
    { status: 409 },
  );
  assert.equal(incomplete.calls.square.length, 0);
});

test("CGL mutations reject cross-origin requests and oversized or invalid JSON", async () => {
  const { platform } = platformHarness();
  assert.throws(
    () =>
      platform.verifyCglOrigin(
        request(null, { origin: "https://evil.example" }),
      ),
    { status: 403 },
  );
  assert.throws(
    () =>
      platform.verifyCglOrigin(
        request(null, { "sec-fetch-site": "cross-site" }),
      ),
    { status: 403 },
  );
  assert.doesNotThrow(() =>
    platform.verifyCglOrigin(request(null, { origin: "https://example.test" })),
  );
  await assert.rejects(
    platform.readCglBody(
      new Request("https://example.test", { method: "POST", body: "[]" }),
    ),
    /valid JSON object/,
  );
  await assert.rejects(
    platform.readCglBody(
      new Request("https://example.test", {
        method: "POST",
        body: "{}",
        headers: { "content-length": "1000001" },
      }),
    ),
    { status: 413 },
  );
});

test("public snapshots omit draft/unpublished results, account identities, contact details and arbitrary source metadata", async () => {
  const tables = {
    cgl_seasons: [season(), { ...season(), id: OTHER, status: "draft" }],
    cgl_weeks: [
      week(4, { results_published: true }),
      week(5, { id: OTHER, results_published: false }),
    ],
    cgl_members: [
      {
        id: MEMBER,
        sgt_username: "FixtureGolfer",
        handicap: 6.2,
        email: "private@example.invalid",
        sgt_id: "90000000000000001",
        private_notes: "PRIVATE-ADMIN-NOTE",
      },
    ],
    cgl_results: [
      {
        id: "published-result",
        member_id: MEMBER,
        week_id: WEEK,
        state: "verified",
        net: 70,
        gross: 76,
        division: "A",
        handicap: 6.2,
        holes: [{ strokeIndex: 1, net: 3, gross: 4 }],
        stats: {
          ctp_metres: 0.5,
          putts: 31,
          email: "source-private@example.invalid",
          sgt_id: "90000000000000001",
          admin_note: "PRIVATE-SOURCE-NOTE",
          customer: { card: "PRIVATE-CARD" },
        },
      },
      {
        id: "hidden-result",
        member_id: MEMBER,
        week_id: OTHER,
        state: "verified",
        net: 68,
        gross: 74,
        division: "A",
        stats: {},
      },
    ],
  };
  const { platform } = platformHarness(tables);
  const snapshot = await platform.getCglPublicSnapshot();
  assert.equal(snapshot.results.length, 1);
  assert.equal(snapshot.results[0].sgt_username, "FixtureGolfer");
  assert.equal(snapshot.results[0].stats.ctp_metres, 0.5);
  assert.equal(snapshot.seasons.length, 1);
  const json = JSON.stringify(snapshot);
  for (const privateValue of [
    MEMBER,
    "private@example.invalid",
    "source-private@example.invalid",
    "90000000000000001",
    "PRIVATE-ADMIN-NOTE",
    "PRIVATE-SOURCE-NOTE",
    "PRIVATE-CARD",
    "hidden-result",
  ])
    assert.equal(
      json.includes(privateValue),
      false,
      `Public snapshot leaked ${privateValue}`,
    );
});

test("member snapshots expose only the signed-in account's balances and history and omit private admin notes", async () => {
  const tables = {
    cgl_members: [
      {
        id: MEMBER,
        sgt_username: "FixtureGolfer",
        email: "member@example.invalid",
        private_notes: "ADMIN-ONLY",
      },
      {
        id: OTHER,
        sgt_username: "OtherGolfer",
        email: "other-private@example.invalid",
      },
    ],
    cgl_credit_lots: [
      {
        id: "own-lot",
        member_id: MEMBER,
        remaining_amount: 20,
        expires_at: "2099-01-01",
      },
      {
        id: "other-lot",
        member_id: OTHER,
        remaining_amount: 999,
        expires_at: "2099-01-01",
      },
    ],
    cgl_payments: [
      { id: "own-payment", member_id: MEMBER },
      { id: "other-payment", member_id: OTHER },
    ],
  };
  const { platform } = platformHarness(tables);
  const snapshot = await platform.getCglMemberSnapshot({
    id: MEMBER,
    email: "member@example.invalid",
    displayName: "Fixture",
    appMetadata: {},
  });
  assert.equal(snapshot.credits.available, 20);
  assert.equal(snapshot.payments.length, 1);
  const json = JSON.stringify(snapshot);
  for (const privateValue of [
    "other-private@example.invalid",
    "other-lot",
    "other-payment",
    "ADMIN-ONLY",
  ])
    assert.equal(json.includes(privateValue), false);
});

test("a failed first payment never grants grace entry without a prior confirmed membership start", async () => {
  const { platform } = platformHarness(
    eligibilityTables(
      {},
      {
        starts_at: null,
        paid_through: null,
        state: "past_due",
        failed_at: "2027-03-25T00:00:00Z",
      },
    ),
  );
  const eligibility = await platform.getCglEligibility(
    MEMBER,
    week(4),
    "2027-03-26T00:00:00Z",
  );
  assert.equal(eligibility.eligible, false);
});

test("failed-payment grace uses the actual season week, even when four fixture windows were published together", async () => {
  const { platform } = platformHarness(
    eligibilityTables(
      {},
      {
        state: "past_due",
        failed_at: "2027-03-25T00:00:00Z",
        paid_through: "2027-03-22T00:00:00Z",
      },
    ),
  );
  assert.equal(
    (await platform.getCglEligibility(MEMBER, week(4), "2027-03-26T00:00:00Z"))
      .eligible,
    true,
  );
  assert.equal(
    (await platform.getCglEligibility(MEMBER, week(5), "2027-03-26T00:00:00Z"))
      .eligible,
    false,
  );
  assert.equal(
    (await platform.getCglEligibility(MEMBER, week(7), "2027-03-26T00:00:00Z"))
      .eligible,
    false,
  );
});

test("a later payment failure does not invalidate a historically paid result submitted for verification", async () => {
  const { platform } = platformHarness(
    eligibilityTables(
      {},
      {
        state: "past_due",
        failed_at: "2027-03-25T00:00:00Z",
        paid_through: "2027-03-29T00:00:00Z",
      },
    ),
  );
  assert.equal(
    (await platform.getCglEligibility(MEMBER, week(4), "2027-03-23T00:00:00Z"))
      .eligible,
    true,
  );
});

test("suspended members are blocked server-side while accepted qualifying play does not invent a handicap", async () => {
  const suspended = platformHarness(
    eligibilityTables({ eligibility: "suspended" }),
  );
  assert.equal(
    (
      await suspended.platform.getCglEligibility(
        MEMBER,
        week(4),
        "2027-03-23T00:00:00Z",
      )
    ).eligible,
    false,
  );
  const qualifying = platformHarness(
    eligibilityTables({ handicap_status: "qualifying" }),
  );
  assert.equal(
    (
      await qualifying.platform.getCglEligibility(
        MEMBER,
        week(4),
        "2027-03-23T00:00:00Z",
      )
    ).eligible,
    false,
  );
  assert.equal(
    (
      await qualifying.platform.getCglEligibility(
        MEMBER,
        week(3, {
          phase: "qualification",
          championship_week: null,
          opens_at: "2027-03-15T00:00:00Z",
        }),
        "2027-03-20T00:00:00Z",
      )
    ).eligible,
    true,
  );
});

test("daily credit job fails closed and runs only credit expiry, never billing", async () => {
  const prior = process.env.CRON_SECRET;
  const { platform, calls } = platformHarness();
  try {
    delete process.env.CRON_SECRET;
    await assert.rejects(platform.runCglCreditExpiry(request()), {status:403});
    process.env.CRON_SECRET = "isolated-scheduler-credential-for-testing-only";
    await assert.rejects(platform.runCglCreditExpiry(request("incorrect")), {status:403});
    assert.equal(calls.rpc.length, 0);
    await platform.runCglCreditExpiry(request(process.env.CRON_SECRET));
    assert.deepEqual(calls.rpc, [["cgl_expire_credits", {}]]);
  } finally {
    if (prior === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prior;
  }
});

test("admin roster excludes only confirmed Square test profiles, never mixed, real or verified players", async () => {
  const ids = ["annual","monthly","weekly","casual","mixed","verified","real","credits","score"];
  const tables = {
    cgl_members: ids.map(id => ({id, display_name:"CGL Square Sandbox "+id, email:id+"@example.com",
      sgt_id:id==="verified"?"123456789":null})),
    cgl_memberships: [
      ...ids.filter(id => id !== "real").map(member_id => ({member_id, metadata:{environment:"sandbox"}})),
      {member_id:"mixed", metadata:{environment:"production"}},
    ],
    cgl_credit_lots:[{member_id:"credits",remaining_amount:1,expires_at:"2099-01-01"}],
    cgl_results:[{member_id:"score"}],
  };
  const { platform } = platformHarness(tables);
  for (const role of ["super_admin","results_admin"]) {
    const result = await platform.getCglAdminSnapshot({id:"staff",role});
    assert.deepEqual(result.members.map(item => item.id).sort(), ids.slice(4).sort());
    if (role === "super_admin") {
      assert.equal(result.overview.registered_players,5);
      assert.equal(result.billing.memberships.length,8);
    } else {
      assert.equal(result.members[0].email, undefined);
      assert.equal(result.credit_lots, undefined);
    }
  }
});

test("scheduler refuses missing or wrong secrets without invoking expiry RPCs", async () => {
  const saved = process.env.CGL_JOB_SECRET;
  try {
    process.env.CGL_JOB_SECRET =
      "test-only-scheduler-secret-at-least-32-characters";
    const { platform, calls } = platformHarness();
    await assert.rejects(platform.runCglScheduledJobs(request()), {
      status: 403,
    });
    await assert.rejects(
      platform.runCglScheduledJobs(request("wrong-secret")),
      { status: 403 },
    );
    assert.equal(calls.rpc.length, 0);
  } finally {
    if (saved == null) delete process.env.CGL_JOB_SECRET;
    else process.env.CGL_JOB_SECRET = saved;
  }
});

test("CSV exports neutralise formula injection and preserve quoted cells", () => {
  const { platform } = platformHarness();
  const csv = platform.cglCsv([
    {
      username: '=HYPERLINK("https://evil.example")',
      value: 'Quoted "text"',
      newline: "first\nsecond",
    },
  ]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /Quoted ""text""/);
  assert.match(csv, /first\nsecond/);
});

test("Sandbox full and casual payments cannot qualify a member for real league entry", async () => {
  const full = eligibilityTables({}, { metadata: { environment: "sandbox" } });
  const fullApi = platformHarness(full).platform;
  assert.equal((await fullApi.getCglEligibility(MEMBER, week(4), "2027-03-23T00:00:00Z")).eligible, false);
  const casual = eligibilityTables({}, { plan_code: "casual_registration", metadata: { environment: "sandbox" } });
  casual.cgl_season_entries = [{ id: "test-pass", member_id: MEMBER, season_id: SEASON, state: "active", paid_at: "2027-03-01", source: "square_sandbox" }];
  assert.equal((await platformHarness(casual).platform.getCglEligibility(MEMBER, week(4), "2027-03-23T00:00:00Z")).eligible, false);
});

test("Square billing records are classified by their explicit environment only", () => {
  const { platform } = platformHarness();
  assert.equal(platform.isCglSquareEnvironmentRecord({ metadata: { environment: "sandbox" } }, "sandbox"), true);
  assert.equal(platform.isCglSquareEnvironmentRecord({ external_id: "square:production:payment" }, "production"), true);
  assert.equal(platform.isCglSquareEnvironmentRecord({ metadata: { environment: "production" } }, "sandbox"), false);
  assert.equal(platform.isCglSquareEnvironmentRecord({ id: "manual-payment" }, "production"), false);
});

test("a member sees owned Sandbox billing in a separate test history, without granting gifts or exposing another account", async () => {
  const tables = eligibilityTables({}, { metadata: { environment: "sandbox" }, starts_at: "2026-01-01", paid_through: "2099-01-01" });
  tables.cgl_payments = [
    { id: "test-payment", member_id: MEMBER, metadata: { environment: "sandbox" }, state: "completed", amount_cents: 895 },
    { id: "real-payment", member_id: MEMBER, state: "completed", amount_cents: 895 },
    { id: "other-private-payment", member_id: OTHER, metadata: { environment: "sandbox" } },
  ];
  const api = platformHarness(tables).platform;
  const value = await api.getCglMemberSnapshot({ id: MEMBER, email: "member@example.invalid", displayName: "Member", appMetadata: {} });
  assert.equal(value.memberships.length, 0);
  assert.deepEqual(value.payments.map(p => p.id), ["real-payment"]);
  assert.deepEqual(value.billing.payments.map(p => p.id), ["test-payment"]);
  assert.equal(value.billing.livePaymentsEnabled, false);
  assert.equal(JSON.stringify(value).includes("other-private-payment"), false);
  await assert.rejects(api.executeCglMemberAction({ id: MEMBER }, { action: "quote_cancellation", membershipId: tables.cgl_memberships[0].id }), { code: "policy_pending" });
});

test("Sandbox money and memberships are excluded from real revenue and subscriber totals", async () => {
  const tables = eligibilityTables({}, { metadata: { environment: "sandbox" }, starts_at: "2026-01-01", paid_through: "2099-01-01" });
  const now = new Date().toISOString();
  tables.cgl_payments = [
    { id: "test", amount_cents: 24900, fee_cents: 0, state: "completed", paid_at: now, metadata: { environment: "sandbox" } },
    { id: "real", amount_cents: 10000, fee_cents: 200, state: "completed", paid_at: now },
  ];
  const value = await platformHarness(tables).platform.getCglAdminSnapshot({ id: "admin", role: "super_admin" });
  assert.equal(value.overview.annual_revenue_cents, 10000);
  assert.equal(value.overview.processing_fees_cents, 200);
  assert.equal(value.overview.active_subscribers, 0);
});
