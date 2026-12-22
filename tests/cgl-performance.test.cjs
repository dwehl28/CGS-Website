
const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), ts=require("typescript"), Module=require("node:module");
const {PGlite}=require("@electric-sql/pglite");
const cache=new Map();
function load(file){
  const name=path.resolve(file+".ts");
  if(cache.has(name))return cache.get(name);
  const mod=new Module(name,module);mod.filename=name;mod.paths=module.paths;
  mod.require=s=>s.startsWith(".")?load(path.resolve(path.dirname(name),s)):require(s);
  mod._compile(ts.transpileModule(fs.readFileSync(name,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,name);
  cache.set(name,mod.exports);return mod.exports;
}
const {at,fixtureEvents:events,ref}=load("tests/fixtures/cgl-performance");
const {compareCards,seriesCards,projectSummer,seasonScenario,feedStatus}=load("lib/cgl-performance");
const {candidates,grant,validGrant,submitReport,checkPeriod}=load("lib/cgl-performance-queue");
const {runReports}=load("lib/cgl-report-worker");
const {renderRoundReport}=load("lib/cgl-performance-email");
const {CGL_CHAMPIONSHIP_SGT_TOUR:tour}=load("lib/cgl-season-one");
const {calculateDivisionPoints,selectWeeklyAwards}=load("lib/cgl-engine");
const cards=seriesCards(events);
const sources=candidates(events,[],at).filter(c=>c.report.parts[0].ref===ref(0));
const sample=sources[2],id=sample.logical;
const now=Date.parse(at), start="2026-12-07T00:00:00Z";
if(process.argv.includes("--examples")){
  const dir=path.resolve("output/cgl-performance");
  fs.mkdirSync(dir,{recursive:true});
  const origin="http://127.0.0.1:3217";
  const logo="data:image/jpeg;base64,"+fs.readFileSync("public/cgl/cgl-logo-official.jpg").toString("base64");
  for(const c of candidates(events,[],at).filter(c=>c.logical===id).slice(0,2)){
    const mail=renderRoundReport(c.report,"#demo",origin);
    const file=path.join(dir,c.report.player.replace(/\W/g,"_"));
    const notice="Fixture preview only. Times and standings are illustrative.";
    fs.writeFileSync(file+".html",mail.html.replace(origin+"/cgl/cgl-logo-official.jpg",logo).replace("<table role=", "<p style='text-align:center'>"+notice+"</p><table role=")
      .replace(/\/cgl\/players\/p_[\w-]+/,"/cgl/performance-preview?tab=Player"));
    fs.writeFileSync(file+".txt",notice+"\n"+mail.subject+"\n\n"+mail.text);
  }
}
function worker(){
 const records=new Map(),inbox=[];
 const store={list:async()=>[...records.values()],insert:async rows=>{
   for(const row of rows){
     if(!records.has(row.logical_round)) records.set(row.logical_round,{id:row.logical_round,kind:"original",attempts:0,...row});
   }
 },change:async (j,patch)=>{
   if(records.get(j.id)!==j)return null;
   const updated={...j,...patch,updated_at:at};records.set(j.id,updated);return updated;
 }};
 const options={now,starts:new Map([[sample.report.parts[0].tour,start]]),sources:[sample],store,
   current:async c=>c,permission:async()=>({hash:"only",email:"report@example.invalid",entered:start,consent:start}),
   dispatch:async (job,to)=>{
    inbox.push({to,...renderRoundReport(job.payload,"#preferences","http://localhost:3217")});
    return {state:"accepted",provider_id:"mock"};
   }};
 return {records,options,inbox};
}
test("Barnbougle totals, two nine splits, and stroke replay",()=>{
 const a=sample.report,b=cards.find(c=>c.event===id&&c.ref===ref(1));
 assert.deepEqual([a.total.par,a.total.gross,a.total.net,a.total.nettToPar,a.front.gross,a.back.gross,a.front.net,a.back.net],[71,93,80,9,48,45,40,40]);
 const trace=compareCards(a.parts[0],b,"net");
 assert.deepEqual([13,15,17,18].map(i=>trace[i-1].diff),[5,0,-1,0]);
 assert.equal(compareCards(a.parts[0],b,"gross")[17].diff,-7);
 assert.equal(compareCards(a.parts[0],cards[0],"net").length,0);
});
test("four counting cards rank by par, independent modes, replacement, qualification and tie",()=>{
 const project=(src,i,n,m="net")=>projectSummer(src,ref(0),String(events[i].sgt_tournament_id),n,m,ref(1));
 const next=project(cards,3,-3);
 assert.deepEqual([next.current.total,next.current.qualified,next.row.total,next.row.qualified,next.target.total,next.needed],[1,false,-2,true,-2,-3]);
 assert.equal(project(cards,3,-4).row.total,-3);
 const four=[...cards,{...cards[0],event:String(events[3].sgt_tournament_id)}];
 four[four.length-1].holes=cards[0].holes.map((h,i)=>({...h,net:h.par-Number(i<3)}));
 assert.equal(project(four,4,0).row.total,-11);
 assert.equal(project(four,4,0).replaced.value,9);
 assert.equal(project(four,4,10).row.total,-2);
 assert.notEqual(project(cards,3,-3,"gross").row.total,-2);
});
test("no browser, two workers, restart, repeated import, changed revision and new round",async()=>{
 const {options,records,inbox}=worker();
 await runReports({...options,sources:[]});assert.equal(records.size,0);
 await Promise.all([runReports(options),runReports(options)]);
 await runReports({...options});assert.equal(inbox.length,1);assert.equal(inbox[0].to,"report@example.invalid");
 assert.match(inbox[0].html,/player=p_/);assert.match(inbox[0].text,/80 \(\+9\)/);
 const corrected=structuredClone(sample);corrected.report.parts[0].holes[0].net++;
 await runReports({...options,sources:[corrected,sources[0]]});
 assert.equal(inbox.length,2);assert.equal(records.get(id).reason,"Correction required");
 assert.equal(records.get(id).payload.parts[0].holes[0].net,7);
});
test("Summer Swing completion without a finish timestamp uses the exact completed card, not a sync or a partial round",async()=>{
 const event=structuredClone(events[2]), raw=event.scorecards[0];
 delete raw.completed_at;
 const key=[raw.player_ref,id,raw.card_ref].join(":");
 const detect=(time=at)=>candidates([event],[],at,{[key]:time}).filter(c=>c.report.parts[0].ref===raw.player_ref);
 const last=raw.holes.pop();
 assert.equal(detect().length,0);
 raw.holes.push(last);
 const [complete]=detect();
 const part=complete.report.parts[0];
 assert.equal(part.played,null);
 assert.equal(part.completionObservedAt,at);
 assert.equal(checkPeriod([part],start,start,start,now),null);
 assert.equal(checkPeriod([{...part,tour}],start,start,start,now),"Verify card and completion");
 const before=worker();
 await runReports({...before.options,sources:detect("2026-12-06T00:00:00Z")});
 assert.equal(before.records.get(id).state,"baseline");
 const {options,records,inbox}=worker();
 await runReports({...options,sources:detect("2026-12-20T00:00:00Z")});
 assert.equal(records.get(id).state,"held");
 assert.equal(inbox.length,0);
 await runReports({...options,sources:[complete]});
 await runReports({...options,sources:[complete]});
 assert.equal(inbox.length,1);
 assert.equal(records.get(id).state,"accepted");
});

test("service reports require the active owner, completed registration and the exact 18-hole SGT result",()=>{
 const {serviceAccess,serviceEnabled,serviceEntry,matchesClubOwner}=load("lib/cgl-report-service");
 const card={...sample.report.parts[0],completionObservedAt:at};
 const owner={id:"123",name:card.name,email:"test@example.invalid"};
 const row={user_id:123,user_name:owner.name,user_active:1,user_email:owner.email};
 assert.equal(matchesClubOwner([row],owner),"verified");
 for(const rows of [[row,row],[{...row,user_email:"wrong@example.invalid"}],[{...row,user_active:0}]]){
   assert.equal(matchesClubOwner(rows,owner),"conflict");
 }
 const reg={...row,status:"Completed",registration_date:"2026-12-08"};
 const score={...events[2].scorecards[0],playerId:123,tournamentScorecardId:99};
 const check=(s=score,r=reg)=>serviceEntry(card,{sgt_tournament_id:id,registrations:[r],scorecards:[s]},owner,v=>v==="99"?card.card:null);
 assert.equal(check(),"2026-12-07T14:00:00.000Z");
 assert.equal(check(score,{...reg,status:"Playing"}),null);
 assert.equal(check(score,{...reg,registration_date:"2026-12-20"}),null);
 for(const changes of [{playerId:7},{tournamentScorecardId:43},{Kicked:1},{holes:score.holes.slice(0,17)},{total_net:77}]){
   assert.equal(check({...score,...changes}),null);
 }
 assert.equal(serviceEnabled(card.tour,"summer_service"),true);
 assert.equal(serviceEnabled(tour,"summer_service"),false);
 const contact={service_enabled:true,entered_at:start};
 assert.equal(serviceAccess(contact,true),start);
 assert.equal(serviceAccess(contact,false),null);
 assert.equal(serviceAccess({...contact,disabled_at:at},true),null);
});

test("coaching matches other holes only, excludes other events and does not invent peer data",()=>{
 const {roundCoach}=load("lib/cgl-round-coach");
 const card=sample.report.parts[0], coach=roundCoach(card,cards);
 assert.equal(coach.heading,"AI coaching");
 assert.match(coach.evidence,/averaged/);
 const small=roundCoach(card,cards.filter(p=>p.event!==id));
 assert.equal(small.heading,"Practice plan");
 assert.doesNotMatch(small.evidence,/averaged/);
 const msg=renderRoundReport(sample.report,"#test");
 assert.ok(msg.text.includes(coach.goal) && msg.html.includes(coach.drill));
 assert.equal(roundCoach({...card,holes:card.holes.slice(0,17)},cards),null);
});

test("only approved historical cards send and a modified backfill cannot be substituted",async()=>{
 const {options,records,inbox}=worker();
 const initial={...options,starts:new Map([[sample.report.parts[0].tour,at]]),sources:[sample,sources[0]]};
 await runReports(initial);
 const j=records.get(id);
 records.set(id,{...j,state:"ready",backfill:true,authorised_by:"operator"});
 const changed=structuredClone(sample);
 changed.report.parts[0].holes[0].gross++;
 await runReports({...initial,sources:[changed,sources[0]]});
 assert.equal(inbox.length,0);
 assert.equal(records.get(id).reason,"Changed since approval");
 await runReports(initial);await runReports(initial);
 assert.equal(inbox.length,1);
 assert.equal(records.get(sources[0].logical).state,"baseline");
});

test("one-off report matches the approved player, card, totals and completed registration only",()=>{
 const {trialMessage}=load("lib/cgl-report-trial");
 const card=sample.report.parts[0];
 const grant={playerRef:card.ref,username:card.name,cardRef:card.card,event:id,gross:93,nett:80};
 const event={...events[2],registrations:[{player_ref:card.ref,status:"Completed"}]};
 const check=(changes={},source=event)=>trialMessage({...grant,...changes},card.ref,card.name,{events:[source],roundList:[sample]},now);
 const msg=check();
 assert.ok(msg.text.includes("SGT username: "+card.name));
 assert.match(msg.html,/One-off report/);
 assert.doesNotMatch(msg.text,/Manage round reports/);
 for(const different of [{playerRef:ref(1)},{username:"Not me"},{cardRef:"c_"+"z".repeat(24)},{gross:80},{nett:93},{event:"1"}])
   assert.equal(check(different),null);
 assert.equal(check({},{...event,registrations:[]}),null);
 assert.equal(check({},{...event,score_check:{state:"failed",fetched:at}}),null);
});

test("post-acceptance timeout cannot auto-retry; explicit rate limit backs off",async()=>{
 const {options,records,inbox}=worker();
 options.dispatch=async j=>submitReport(j.id,1,{},"mock",async()=>{inbox.push("accepted");throw Error("lost response");});
 await runReports(options);await runReports(options);
 assert.equal(inbox.length,1);assert.equal(records.get(id).state,"unknown");
 assert.equal((await submitReport("a",1,{},"mock",async()=>new Response("",{status:429}))).state,"retry");
});
test("baseline, timing, late verification, cancellation, opt-out and changed address",async()=>{
 const {options,inbox,records}=worker();
 const permitted=options.permission;
 for(const denial of ["cancelled","unlinked","suppressed"]){
   await runReports({...options,permission:async()=>denial});
 }
 assert.equal(inbox.length,0);
 await runReports(options);assert.equal(inbox.length,1);
 assert.equal(checkPeriod(sample.report.parts,at,start,start,now),"Before reporting period");
 assert.equal(checkPeriod(sample.report.parts,start,at,start,now),"Played before entry");
 const other=worker();let i=0;
 await runReports({...other.options,permission:async()=>({...await permitted(),hash:String(++i)})});
 assert.equal(other.inbox.length,0);assert.equal(records.get(id).state,"accepted");
 const held=worker();await runReports({...held.options,starts:new Map([[sample.report.parts[0].tour,at]])});
 assert.equal(held.records.get(id).state,"baseline");
});
test("one approved pair, out of order; no partial, withdrawn, disputed or duplicate card",()=>{
 const half=i=>{
   const c=events[2].scorecards[0],holes=c.holes.slice(i*9,i*9+9);
   return {...events[2],sgt_tour_id:tour,sgt_tournament_id:String(i+1),scorecards:[{...c,holes,toPar_net:null,toPar_gross:null,total_gross:i?45:48,total_net:40}]};
 };
 const week={id:"week",phase:"championship",sgt_tournament_id:"1",config:{event_approved:true,course_a:{sgtCourseId:"a"},course_b:{sgtCourseId:"b"},sgt_tournament_b_id:"2"}};
 assert.equal(candidates([half(0)],[week],at).length,0);
 assert.equal(candidates([half(1),half(0)],[week],at)[0].report.total.net,80);
 for(const status of ["withdrawn","disputed","review","incomplete"]){
   const invalid=half(1);invalid.scorecards[0].status=status;
   assert.equal(candidates([invalid,half(0)],[week],at).length,0);
 }
 const dupe=half(0);dupe.scorecards.push(dupe.scorecards[0]);
 assert.equal(candidates([half(1),dupe],[week],at).length,0);
});
test("scoped expiring grants and honest freshness",()=>{
 const key="x".repeat(32),token=grant("a",at,key,now+100);
 assert.equal(validGrant(token,"b",at,key,now),false);
 assert.equal(validGrant(token,"a",at,key,now+101),false);
 assert.ok(validGrant(token,"a",at,key,now));
 assert.match(feedStatus(events,now,30,true).label,/no score changes/);
 assert.equal(feedStatus(events,now+600000,30,true).delayed,false);
 assert.equal(feedStatus(events,now+3600000,30,true).delayed,true);
 assert.match(feedStatus([{score_check:{state:"failed"}}],now,30,true).label,/Last known/);
});
test("100 synthetic entrants, grades, missed rounds, ties and credit priority",()=>{
 const results=Array.from({length:100},(_,i)=>({playerId:String(i),membership:i%2?"casual":"full",division:i<50?"A":"B",eligible:i!==99,verified:true,gross:80+i,net:70+i,ctpMetres:101-i}));
 const score=calculateDivisionPoints(results);
 assert.equal(score.rows.length,99);
 const change=seasonScenario(Array.from({length:9},(_,i)=>({week:i+1,points:i+1})),10,12);
 assert.equal(change.after.total,54);assert.equal(change.gain,10);
 const awards=selectWeeklyAwards(results,{verified:true,published:true,weekId:"fixture"});
 assert.equal(new Set(awards.awards.map(a=>a.playerId)).size,3);
 assert.equal(awards.awards.reduce((s,a)=>s+a.credits,0),40);
 const tie=results.map(r=>({...r,net:70}));
 assert.ok(selectWeeklyAwards(tie,{verified:true,published:true,weekId:"fixture"}).manualReview);
});
test("additive migration: RLS, durable unique original, atomic race and revision audit",async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role;create table cgl_members(id uuid primary key);create table cgl_sgt_tournaments(club_slug text,sgt_tour_id bigint,sgt_tournament_id bigint,raw jsonb,scorecards jsonb);");
 await db.exec(fs.readFileSync("supabase/migrations/20261220190000_cgl_performance.sql","utf8"));
 await db.exec(fs.readFileSync("supabase/migrations/20261222021500_cgl_round_service.sql","utf8"));
 await db.exec(`
   create schema net; create schema cron; create schema vault;
   create table scheduler(spec text,task text);
   create function cron.schedule(text,text,text) returns void language sql as 'insert into scheduler values ($2,$3)';
   create table vault.decrypted_secrets (name text,decrypted_secret text);
   insert into vault.decrypted_secrets values ('cgl_report_job_secret',repeat('x',32));
   create function net.http_post(url text, headers jsonb, timeout_milliseconds integer) returns int language sql as 'select 1';
   alter table cgl_sgt_tournaments add end_date date;
   insert into cgl_report_baselines(tour) values ('4357');
 `);
 await db.exec(fs.readFileSync("supabase/optional/cgl_summer_report_schedule.sql","utf8"));
 const task=(await db.query("select * from scheduler")).rows[0].task;
 assert.equal((await db.query(task)).rows.length,0);
 await db.exec("insert into cgl_score_revisions(club,tour,tournament,card) values ('CGSBunker','4357','1','{}')");
 assert.equal((await db.query(task)).rows.length,1);
 await db.exec("delete from cgl_score_revisions; alter table cgl_sgt_tournaments drop column end_date");
 await db.exec("insert into cgl_report_baselines(tour) values('1');insert into cgl_sgt_tournaments values ('fixture',1,1,'{}','[{}]'),('test',2,2,'{}','[{}]');update cgl_sgt_tournaments set scorecards=scorecards;");
 assert.equal((await db.query("select * from cgl_score_revisions")).rows.length,1);
 const insert="insert into cgl_round_reports(tour,player_ref,logical_round,revision,payload,state) values('T','p','a','v','{}','ready')";
 await db.exec(insert);await assert.rejects(db.exec(insert));
 const claim=()=>db.query("update cgl_round_reports set state='sending' where state='ready' returning id");
 const claims=await Promise.all([claim(),claim()]);assert.equal(claims.flatMap(c=>c.rows).length,1);
 assert.equal((await db.query("select * from cgl_report_log")).rows.length,2);
 await db.exec("set role authenticated");await assert.rejects(db.query("select * from cgl_round_reports"));
 }finally{await db.close();}
});

test("weekly scheduler compiles in Postgres and the job runs only in the authorised Brisbane slot",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
   create schema net; create schema cron; create schema vault;
   create table scheduler(spec text,task text);
   create function cron.schedule(text,text,text) returns void language sql as 'insert into scheduler values ($2,$3)';
   create table vault.decrypted_secrets (name text,decrypted_secret text);
   insert into vault.decrypted_secrets values ('cgl_weekly_job_secret',repeat('x',32));
   create function net.http_post(url text, headers jsonb, timeout_milliseconds integer) returns int language sql as 'select 1';
   create table cgl_weekly_config (competition text,enabled boolean,settings jsonb,updated_at timestamptz);
   insert into cgl_weekly_config values ('summer-swing',true,'{"sendAt":"12:00"}','2026-12-21T01:00:00Z');
 `);
 await db.exec(fs.readFileSync("supabase/optional/cgl_weekly_schedule.sql","utf8"));
 const rows=(await db.query("select * from scheduler")).rows;
 assert.equal(rows.length,1);
 assert.equal(rows[0].spec,"*/2 2 * * 1");
 const run=async t=>(await db.query(rows[0].task.replaceAll("now()","timestamptz '2026-12-21T"+t+":00Z'"))).rows.length;
 assert.equal(await run("02:00"),1);assert.equal(await run("02:54"),1);
 assert.equal(await run("01:59"),0);assert.equal(await run("02:55"),0);
 await db.exec("update cgl_weekly_config set updated_at='2026-12-21T02:05:00Z'");
 assert.equal(await run("02:06"),0);
 await db.exec("update cgl_weekly_config set enabled=false,updated_at='2026-12-21T01:05:00Z'");
 assert.equal(await run("02:06"),0);
 }finally{await db.close();}
});
