const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");

function compile(file, mocks) {
  const filename = resolve(__dirname, "..", file);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (name) => Object.hasOwn(mocks,name) ? mocks[name] : module.require(name);
  loaded._compile(ts.transpileModule(readFileSync(filename,"utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,filename);
  return loaded.exports;
}
const template = compile("lib/cgl-round-email.ts",{});
const swingSchedule = compile("lib/cgl-summer-swing.ts", {});
const summer = compile("lib/cgl-summer-swing-email.ts", {
  "./cgl-round-email": template,
  "./cgl-summer-swing": swingSchedule,
});
const delivery = compile("lib/cgl-round-email-delivery.ts", {
  "@/lib/cgl-round-email":template,
  "@/lib/supabase-admin":{ getSupabaseAdmin: () => { throw new Error("Test must not connect to a database"); } },
});
const mailTest = compile("lib/cgl-summer-swing-email-test.ts", {
  "server-only": {},
  "./cgl-round-email":template,
  "./cgl-round-email-delivery":delivery,
  "./cgl-summer-swing-email":summer,
  "./cgl-summer-swing":swingSchedule,
  "./cgl-sgt-live":compile("lib/cgl-sgt-live.ts", {}),
  "./cgl-sgt-snapshot":{getSharedSgtSnapshot: () => { throw new Error("Test must not connect to a database"); }},
});

test("a recap test is limited to one approved production inbox and matched completed cards, independent of batch sending", async () => {
  const now = Date.parse("2026-12-14T02:00:00Z"), ref = "p_abcdefghijklmnopqrstuvwx";
  const grant = { secret: "example-dedicated-test-token-dont-use", to: "test@club.invalid.au",
    playerRef: ref, expiresAt: "2026-12-14T03:00:00Z" };
  const env = { VERCEL_ENV: "production", CGL_ROUND_EMAIL_TEST_GRANT:JSON.stringify(grant),
    CGL_ROUND_EMAIL_RESEND_KEY: "re_fixture_key", CGL_ROUND_EMAIL_FROM: "rounds@updates.club.invalid.au" };
  const authorization = `Bearer ${grant.secret}`;
  assert.equal(mailTest.getSummerSwingEmailTestConfig(null,env,now),null);
  assert.equal(mailTest.getSummerSwingEmailTestConfig(authorization,{...env,VERCEL_ENV:"preview"},now),null);
  assert.equal(mailTest.getSummerSwingEmailTestConfig(authorization,env,Date.parse(grant.expiresAt)),null);
  assert.equal(mailTest.getSummerSwingEmailTestConfig(authorization,env,now-2*60*60_000),null);
  assert.equal(delivery.getCglRoundEmailConfig(env).enabled,false);
  const config = mailTest.getSummerSwingEmailTestConfig(authorization,env,now);
  assert.equal(config.to,grant.to);
  const holes = Object.fromEntries(Array.from({length:18}, (_, i) => i + 1)
    .flatMap(n => [[`hole${n}_gross`,4],[`hole${n}_net`,3],[`h${n}_Par`,4]]));
  const scorecard = {...holes,player_ref:ref,player_name:"Fixture_Butters",activeHole:19,
    total_gross:72,total_net:54,toPar_gross:0,toPar_net:-18};
  const event = (id, course_name, scorecards) => ({sgt_tour_id:4357,sgt_tournament_id:id,course_name,number_holes:18,scorecards});
  const sgt = {tours:[{sgt_tour_id:4357,end_date:"2027-01-24"}],tournaments:[
    event(86496,"Fixture Lakes",[scorecard,{...scorecard,player_ref:"p_123456789123456789123456",total_net:12}]),
    event(86497,"Unfinished course",[{...scorecard,activeHole:16}]),
    event(88190,"Fixture Bonus",[scorecard])]};
  const keys = [];
  const checkedSend = async (_url,input) => {
    keys.push(input.headers["Idempotency-Key"]);
    const body = JSON.parse(input.body);
    assert.deepEqual(body.to,[grant.to]);
    assert.equal(body.cc,undefined);
    assert.equal(body.bcc,undefined);
    assert.match(body.subject,/^\[Test\]/);
    assert.match(body.text,/Hi Fixture_Butters/);
    assert.match(body.text,/Round 1 \/ Fixture Lakes: 54 nett \(-18\)/);
    assert.match(body.text,/Bonus round \/ Fixture Bonus/);
    assert.doesNotMatch(body.text,/Unfinished course|12 nett|SGT ID:/);
    return Response.json({id:"00000000-0000-0000-0000-000000000001"});
  };
  assert.equal((await mailTest.sendSummerSwingEmailTest(config,checkedSend,async()=>({sgt}))).status,"accepted");
  assert.equal((await mailTest.sendSummerSwingEmailTest(config,checkedSend,async()=>({sgt}))).status,"accepted");
  assert.equal(keys[0],keys[1]);
  assert.equal(mailTest.getSummerSwingEmailTestMessage(sgt,"p_000000000000000000000000"),null);
});

test("Summer Swing recap uses only active registered SGT accounts with unique private contact details", () => {
  const entry = (user_id, user_email, user_name = "Fixture player", user_active = "1") => ({ user_id, user_email, user_name, user_active });
  const tour = { sgt_tour_id: 4357, members: [
    entry(1, "one@club.invalid.au", "Fixture golfer"),
    entry(2, " Shared@club.invalid.au "),
    entry(3, "shared@club.invalid.au"),
    entry(4, "inactive@club.invalid.au", "Inactive", 0),
    entry(5, "unregistered@club.invalid.au"),
    entry(6, "placeholder@example.com"),
    entry(7, "bonus@club.invalid.au"),
  ] };
  const audience = summer.getSummerSwingRecapAudience(tour, [
    { sgt_tour_id: 4357, sgt_tournament_id: 86496, registrations: [1, 2, 3, 4, 6].map((user_id) => ({ user_id })) },
    { sgt_tour_id: 4357, sgt_tournament_id: 88190, registrations: [{ user_id: 7 }] },
  ]);
  assert.equal(audience.registered, 6);
  assert.deepEqual(audience.recipients, [{ playerId: "1", email: "one@club.invalid.au", name: "Fixture golfer" },
    { playerId: "7", email: "bonus@club.invalid.au", name: "Fixture player" }]);
});

test("Summer Swing preview personalises safely and distinguishes a week recap from final results", () => {
  const recap = summer.renderSummerSwingRecap({ name: "<Fixture>", closingDay: "Sunday 24 January 2027", roundOneCardCount: 15 });
  assert.match(recap.html, /Hi &lt;Fixture&gt;/);
  assert.match(recap.text, /series is still open/);
  assert.match(recap.text, /15 scorecards in SGT so far/);
  assert.match(recap.text, /tournament=86496#competition-stats/);
  assert.match(recap.text, /Sunday 24 January 2027 \(Brisbane time\)/);
  assert.doesNotMatch(recap.text, /SGT ID:/);
  assert.equal(new Date(summer.CGL_SUMMER_SWING_RECAP_SEND_AT).toISOString(), "2026-12-14T02:00:00.000Z");
});

test("reminder displays only the explicit setup ID, with Brisbane times and real event links", () => {
  const qualifier = { ...template.CGL_ROUND_EMAIL_EXAMPLE, round_name: "Qualification 1",
    display_name: "<img src=x>", event_ids:["54321","https://example.com"], sgt_id:"9876543212345" };
  const { subject, text, html } = template.renderCglRoundEmail(qualifier);
  assert.equal(subject,"You're entered: Qualification 1 | CGL");
  assert.match(text,/Opens: Mon, 8 Feb 2027.*AEST/);
  assert.match(text,/deadline: Sun, 14 Feb 2027.*11:59 pm AEST/);
  assert.match(text,/Holes 1-18/);
  assert.match(text,/Gimmies: 6 ft/);
  assert.match(text,/SGT username: ExampleSGT/);
  assert.match(text,/SGT ID: 00000000000000000/);
  assert.match(html,/Sim booth setup[\s\S]*00000000000000000/);
  assert.match(text,/do not forward this email/);
  assert.match(text,/Handicap: 8.4 \(verified SGT handicap\)/);
  assert.match(text,/simulatorgolftour\.com\/tournament\/54321/);
  assert.doesNotMatch(text,/9876543212345|example\.com|cgl\/leaderboard|cgl\/rounds\//);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>/);
  const championship = template.renderCglRoundEmail({
    ...qualifier,phase:"championship",locked_handicap:8.2,division:"A",event_ids:["111","222"],
    courses:[{name:"First Club",segment:"front_9"},{name:"Second Club",segment:"back_9"}],
  });
  assert.match(championship.text,/8.2 \(locked season handicap, Grade A\)/);
  assert.match(championship.text,/First Club: Front 9/);
  assert.match(championship.text,/Second Club: Back 9/);
  assert.match(championship.text,/cgl\/leaderboard/);
  assert.match(championship.text,/SGT event 2: .*\/222/);
  for (const id of [null,"<script>bad</script>"]) {
    const guest = template.renderCglRoundEmail({ ...qualifier, sgt_setup_id:id });
    assert.doesNotMatch(guest.text,/^SGT ID:|00000000000000000|9876543212345/m);
    assert.match(guest.html,/Sign in to get your SGT ID[\s\S]*Your course/);
  }
});

test("only a configured production job can send, with private recipients and a stable idempotency key", async () => {
  const env = {
    CGL_ROUND_EMAIL_RESEND_KEY:"re_test_only",
    CGL_ROUND_EMAIL_FROM:"rounds@updates.crossodoggolf.com",
    CGL_ROUND_EMAIL_ENABLED:"true",
    CGL_ROUND_EMAIL_JOB_SECRET:"local-only-not-a-real-secret-0123456789",
  };
  const preview = delivery.getCglRoundEmailConfig({ ...env, VERCEL_ENV:"preview" });
  const live = delivery.getCglRoundEmailConfig({ ...env, VERCEL_ENV:"production" });
  assert.equal(preview.enabled,false);
  assert.equal(live.enabled,true);
  assert.equal(delivery.getCglRoundEmailConfig({...env, VERCEL_ENV:"production", CGL_ROUND_EMAIL_FROM:""}).enabled,false);
  assert.equal(delivery.isCglRoundEmailJobAuthorized(null,live.jobSecret),false);
  assert.equal(delivery.isCglRoundEmailJobAuthorized(`Bearer ${live.jobSecret}x`,live.jobSecret),false);
  assert.equal(delivery.isCglRoundEmailJobAuthorized(`Bearer ${live.jobSecret}`,live.jobSecret),true);
  const entry = { ...template.CGL_ROUND_EMAIL_EXAMPLE, attempts:1, member_id:"one-player", email:"golfer@club.example.au" };
  const send = async () => { throw new Error("disabled delivery must not call fetch"); };
  assert.equal((await delivery.deliverCglRoundEmail(entry,preview,send)).failure_code,"disabled");
  assert.equal((await delivery.deliverCglRoundEmail({...entry,email:"test@example.com"},live,send)).failure_code,"invalid_recipient");
  const call = async (url,input) => {
    assert.equal(url,"https://api.resend.com/emails");
    assert.equal(input.headers["Idempotency-Key"],"cgl-round-reminder/example/one-player");
    const payload = JSON.parse(input.body);
    assert.deepEqual(payload.to,["golfer@club.example.au"]);
    assert.ok(!payload.cc && !payload.bcc);
    return Response.json({id:"test-send"});
  };
  assert.equal((await delivery.deliverCglRoundEmail(entry,live,call)).state,"sent");
  await delivery.deliverCglRoundEmail(entry,live,async (_url,input) => {
    const payload = JSON.parse(input.body);
    assert.doesNotMatch(payload.text,/SGT ID: 00000000000000000/);
    assert.match(payload.html,/Sign in to get your SGT ID/);
    return Response.json({ id:"test-send" });
  });
  await delivery.deliverCglRoundEmail(entry,live,async (_url,input) => {
    const payload = JSON.parse(input.body);
    assert.match(payload.text,/SGT ID: 99999999999999999/);
    assert.doesNotMatch(payload.subject,/99999999999999999/);
    return Response.json({ id:"test-send" });
  },"99999999999999999");
  const rateLimit = async () => new Response(null,{status:429});
  assert.equal((await delivery.deliverCglRoundEmail(entry,live,rateLimit)).state,"retry");
  assert.equal((await delivery.deliverCglRoundEmail({...entry,attempts:3},live,rateLimit)).state,"failed");
});

test("setup ID needs exactly one linked candidate and the same confirmed account email", async () => {
  const entry = { week_id:"week", member_id:"member", claim_id:"claim", email:"golfer@club.example.au" };
  const candidate = { account_id:"account", sgt_setup_id:"98765432123456789" };
  const match = { id:"account", email:"Golfer@club.example.au", email_confirmed_at:"2026-11-20T10:00Z" };
  async function check(data, user, authError = null) {
    const db = {
      rpc: (name, params) => {
        assert.equal(name,"cgl_round_email_setup_candidate");
        assert.equal(params.p_claim_id,entry.claim_id);
        assert.equal(params.p_email,entry.email);
        return { abortSignal:async () => ({data,error:null}) };
      },
      auth: { admin: { getUserById:async (id) => {
        assert.equal(id,candidate.account_id);
        return { data:{user},error:authError };
      } } },
    };
    return delivery.getVerifiedCglSetupId(db,entry);
  }
  assert.equal(await check([candidate],match),candidate.sgt_setup_id);
  assert.equal(await check([candidate],{...match,email_confirmed_at:null}),null);
  assert.equal(await check([candidate],{...match,email:"unmatched@club.example.au"}),null);
  assert.equal(await check([candidate],{...match,id:"different-account"}),null);
  assert.equal(await check([candidate],match,new Error("Unavailable")),null);
  assert.equal(await check([],match),null);
  assert.equal(await check([candidate,candidate],match),null);
});

test("scheduled endpoint rejects unauthorised calls and never starts a disabled worker", async () => {
  const secret = "local-only-not-a-real-secret-0123456789";
  let enabled = false;
  let calls = 0;
  const { POST } = compile("app/api/cgl/round-email/route.ts", {
    "@/lib/cgl-round-email-delivery": {
      getCglRoundEmailConfig: () => ({ jobSecret:secret,enabled }),
      isCglRoundEmailJobAuthorized: delivery.isCglRoundEmailJobAuthorized,
      runCglRoundEmailDelivery: async () => { calls++; return { sent:1,retry:0,failed:0 }; },
    },
  });
  const request = (token) => new Request("https://crossodoggolf.com/api/cgl/round-email", {
    method:"POST", headers:{authorization:`Bearer ${token}`}, body:'{"recipient":"mail@example.invalid"}',
  });
  assert.equal((await POST(request("wrong"))).status,403);
  assert.deepEqual(await (await POST(request(secret))).json(),{status:"disabled"});
  assert.equal(calls,0);
  enabled = true;
  assert.deepEqual(await (await POST(request(secret))).json(),{status:"ready",sent:1,retry:0,failed:0});
  assert.equal(calls,1);
});

test("Sunday claim selects only upcoming published, confirmed entrants and honours leases and the sent ledger", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);");
  await db.exec(`create schema cron; create schema net; create schema vault;
    create table cron.job(name text, schedule text, command text);
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    create table net.requests(url text,headers jsonb);
    create function cron.schedule(name text,schedule text,command text) returns bigint language sql as
      $$insert into cron.job values($1,$2,$3) returning 1::bigint$$;
    create function net.http_post(url text,headers jsonb,timeout_milliseconds integer) returns bigint language sql as
      $$insert into net.requests values($1,$2) returning 1::bigint$$;`);
  for (const migration of [
    "20261106202122_cgl_2027_platform_foundation.sql", "20261106202134_cgl_square_sandbox_billing.sql",
    "20261124074223_cgl_season_one_operations.sql", "20261124114437_cgl_full_length_qualifiers.sql",
    "20261203063634_cgl_round_email_reminders.sql",
  ]) await db.exec(readFileSync(resolve(__dirname,"../supabase/migrations",migration),"utf8"));
  const [job] = (await db.query("select * from cron.job")).rows;
  assert.equal(job.schedule,"*/5 8-9 * * 0");
  await db.exec(job.command);
  assert.equal((await db.query("select * from net.requests")).rows.length,0);
  await db.exec("insert into vault.decrypted_secrets values('cgl_round_email_job_secret',repeat('a',32))");
  await db.exec(job.command);
  const [request] = (await db.query("select * from net.requests")).rows;
  assert.equal(request.url,"https://crossodoggolf.com/api/cgl/round-email");
  assert.equal(request.headers.Authorization,"Bearer "+"a".repeat(32));
  await db.exec("alter table cgl_members drop constraint cgl_members_id_fkey; alter table cgl_members add column account_id uuid;");
  await db.exec(readFileSync(resolve(__dirname,"../supabase/migrations/20261203065126_cgl_round_email_verified_setup_id.sql"),"utf8"));
  const seasonId = randomUUID();
  await db.query(`insert into cgl_seasons(id,slug,name,year,season_number,format,status,config)
    values($1,'test-season','Email competition',2027,1,'aggregate','published','{"schedule_approved":true}')`,[seasonId]);
  const addWeek = async (weekNumber, status, opens, closes) => {
    const id = randomUUID();
    await db.query(`insert into cgl_weeks(id,season_id,week_number,name,phase,status,opens_at,closes_at,sgt_tournament_id,course_name,config)
      values($1,$2,$3,'Qualifier','qualification',$4,$5,$6,$7,'Test course','{"event_approved":true,"course_a":{"segment":"full_18"}}')`,
    [id,seasonId,weekNumber,status,opens,closes,String(54320+weekNumber)]);
    return id;
  };
  const weekId = await addWeek(1,"published","2027-02-07T14:00Z","2027-02-14T13:59Z");
  const draft = await addWeek(2,"draft","2027-02-08T14:00Z","2027-02-15T13:59Z");
  const nextWeek = await addWeek(3,"published","2027-02-14T14:00Z","2027-02-21T13:59Z");
  async function addEntrant(n, { state = "confirmed", eligibility = "active", event = "54321", domain = "testing.fixture.au", week = weekId, env = "production" } = {}) {
    const id = randomUUID();
    const playerId = String(10000000+n);
    await db.query(`insert into cgl_members(id,email,display_name,sgt_username,sgt_id,sgt_verified_at,eligibility,metadata)
      values($1,$2,'Golfer',$3,$4,'2027-02-06T03:00Z',$5,jsonb_build_object('environment',$6::text))`,[id,`player${n}@${domain}`,`golfer-${n}`,playerId,eligibility,env]);
    await db.query(`insert into cgl_event_enrolments(week_id,member_id,sgt_player_id,event_ids,state,evidence,reviewed_by,confirmed_at)
      values($1,$2,$3,array[$4],$5,'test fixture','operator','2027-02-06T03:00Z')`,[week,id,playerId,event,state]);
    return id;
  }
  const player = await addEntrant(1); // Guest: no account_id.
  await addEntrant(2,{state:"in_progress"});
  await addEntrant(3,{eligibility:"suspended"});
  await addEntrant(4,{event:"99999"});
  await addEntrant(5,{domain:"example.test"});
  await addEntrant(6,{week:draft,event:"54322"});
  await addEntrant(7,{week:nextWeek,event:"54323"});
  await addEntrant(8,{env:"sandbox"});
  const claim = async (time) => (await db.query("select cgl_claim_round_emails(5,$1) as entry",[time])).rows.map((r) => r.entry);
  assert.deepEqual(await claim("2027-02-07T07:59Z"),[]);
  assert.deepEqual(await claim("2027-02-06T08:00Z"),[]);
  const first = await claim("2027-02-07T08:00Z");
  assert.equal(first.length,1);
  assert.equal(first[0].member_id,player);
  assert.equal(first[0].sgt_username,"golfer-1");
  assert.equal(first[0].sgt_player_id,undefined);
  assert.equal(first[0].courses[0].name,"Test course");
  const lookup = async (claim = first[0].claim_id, email = first[0].email) =>
    (await db.query("select * from cgl_round_email_setup_candidate($1,$2,$3,$4)",[weekId,player,claim,email])).rows;
  await db.query("update cgl_round_email_deliveries set next_attempt_at=now()+interval '1 minute' where claim_id=$1",[first[0].claim_id]);
  assert.deepEqual(await lookup(),[]);
  const accountId = randomUUID();
  await db.query("update cgl_members set account_id=$1 where id=$2",[accountId,player]);
  assert.deepEqual(await lookup(),[]);
  await db.query(`insert into cgl_sgt_link_requests(member_id,sgt_username,sgt_id,state)
    values($1,'golfer-1','10000001','verified')`,[player]);
  assert.deepEqual(await lookup(),[{account_id:accountId,sgt_setup_id:"10000001"}]);
  assert.deepEqual(await lookup(randomUUID()),[]);
  assert.deepEqual(await lookup(first[0].claim_id,"different@testing.fixture.au"),[]);
  await db.query("update cgl_round_email_deliveries set next_attempt_at=now()-interval '1 minute' where claim_id=$1",[first[0].claim_id]);
  assert.deepEqual(await lookup(),[]);
  await db.query("update cgl_round_email_deliveries set next_attempt_at='2027-02-07T08:03Z' where claim_id=$1",[first[0].claim_id]);
  assert.deepEqual(await claim("2027-02-07T08:02Z"),[]);
  const retry = await claim("2027-02-07T08:05Z");
  assert.equal(retry[0].attempts,2);
  assert.notEqual(first[0].claim_id,retry[0].claim_id);
  await db.query("update cgl_round_email_deliveries set state='sent', sent_at='2027-02-07T08:05Z',provider_id='test' where claim_id=$1",[retry[0].claim_id]);
  assert.deepEqual(await lookup(retry[0].claim_id),[]);
  assert.deepEqual(await claim("2027-02-07T08:10Z"),[]);
  assert.deepEqual(await claim("2027-02-07T10:00Z"),[]);
  const [{ table_access, claim_access, setup_access }] = (await db.query(`select
    has_table_privilege('anon','cgl_round_email_deliveries','select') as table_access,
    has_function_privilege('authenticated','cgl_claim_round_emails(integer,timestamptz)','execute') as claim_access,
    has_function_privilege('authenticated','cgl_round_email_setup_candidate(uuid,uuid,uuid,text)','execute') as setup_access`)).rows;
  assert.equal(table_access,false);
  assert.equal(claim_access,false);
  assert.equal(setup_access,false);
});
