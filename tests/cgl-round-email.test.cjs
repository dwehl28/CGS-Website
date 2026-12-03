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
const delivery = compile("lib/cgl-round-email-delivery.ts", {
  "@/lib/cgl-round-email":template,
  "@/lib/supabase-admin":{ getSupabaseAdmin: () => { throw new Error("Test must not connect to a database"); } },
});

test("reminder uses Brisbane dates, real event links and no GSPro UID", () => {
  const qualifier = { ...template.CGL_ROUND_EMAIL_EXAMPLE, round_name: "Qualification 1",
    display_name: "<img src=x>", event_ids:["54321","https://example.com"], sgt_id:"9876543212345" };
  const { subject, text, html } = template.renderCglRoundEmail(qualifier);
  assert.equal(subject,"You're entered: Qualification 1 | CGL");
  assert.match(text,/Opens: Mon, 8 Feb 2027.*AEST/);
  assert.match(text,/deadline: Sun, 14 Feb 2027.*11:59 pm AEST/);
  assert.match(text,/Holes 1-18/);
  assert.match(text,/Gimmies: 6 ft/);
  assert.match(text,/SGT username: ExampleSGT/);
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
  const rateLimit = async () => new Response(null,{status:429});
  assert.equal((await delivery.deliverCglRoundEmail(entry,live,rateLimit)).state,"retry");
  assert.equal((await delivery.deliverCglRoundEmail({...entry,attempts:3},live,rateLimit)).state,"failed");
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
  assert.deepEqual(await claim("2027-02-07T08:02Z"),[]);
  const retry = await claim("2027-02-07T08:05Z");
  assert.equal(retry[0].attempts,2);
  assert.notEqual(first[0].claim_id,retry[0].claim_id);
  await db.query("update cgl_round_email_deliveries set state='sent', sent_at='2027-02-07T08:05Z',provider_id='test' where claim_id=$1",[retry[0].claim_id]);
  assert.deepEqual(await claim("2027-02-07T08:10Z"),[]);
  assert.deepEqual(await claim("2027-02-07T10:00Z"),[]);
  const [{ table_access, claim_access }] = (await db.query(`select
    has_table_privilege('anon','cgl_round_email_deliveries','select') as table_access,
    has_function_privilege('authenticated','cgl_claim_round_emails(integer,timestamptz)','execute') as claim_access`)).rows;
  assert.equal(table_access,false);
  assert.equal(claim_access,false);
});
