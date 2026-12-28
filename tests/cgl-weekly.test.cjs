const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");

const compiled = new Map();
function lib(name) {
  if (compiled.has(name)) return compiled.get(name);
  const file = path.resolve(__dirname,"../lib",name + ".ts");
  const loaded = new Module(file,module);
  loaded.filename = file;
  loaded.require = (requested) => requested.startsWith("./") ? lib(requested.slice(2)) : module.require(requested);
  loaded._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText,file);
  compiled.set(name,loaded.exports);
  return loaded.exports;
}
const weekly = lib("cgl-weekly"), template = lib("cgl-weekly-template");
const summer = lib("cgl-summer-swing"), series = lib("cgl-summer-series"), identityChecks = lib("cgl-weekly-identity"), observation = lib("cgl-weekly-observation");
const ref = "p_aaaaaaaaaaaaaaaaaaaaaaaa", other = "p_bbbbbbbbbbbbbbbbbbbbbbbb";
const now = Date.parse("2026-12-13T22:05:00Z");
const options = weekly.weeklyOptions({announcement:"<Season update>",sendAt:"08:00"});
const identity = (player_ref,user_name) => ({player_ref,user_name});
function fixture(n=0,bonus=false) {
  const synced_at = "2026-12-13T22:00:00Z";
  const roster = [identity(ref,"Fixture_Butters"),identity(other,"Future player")];
  const tour = {sgt_tour_id:4357,start_date:"2026-12-07",end_date:"2027-01-24",synced_at,members:roster};
  const card = (player,card_ref) => ({
    player_ref:player,player_name:player===ref?"Fixture_Butters":"Future player",card_ref,activeHole:19,
    total_gross:72,total_net:54,toPar_gross:0,toPar_net:-18,
    ...Object.fromEntries(Array.from({length:18},(_,i)=>i+1).flatMap(h=>[[`hole${h}_gross`,4],[`hole${h}_net`,3],[`h${h}_Par`,4]])),
  });
  const tournaments = [...summer.CGL_SUMMER_SWING_EVENT_IDS,summer.CGL_SUMMER_SWING_BONUS_ID].map((id,i) => ({
    sgt_tournament_id:Number(id),sgt_tour_id:4357,synced_at,start_date:tour.start_date,end_date:tour.end_date,
    course_name:`Fixture Course ${i+1}`,status:"In Progress",number_holes:18,registrations:roster,
    scorecards:(i<n || (bonus && i===6))?[card(ref,`c_${String(i).padStart(24,"0")}`)]:[],
  }));
  return {tours:[tour],tournaments,card};
}

test("weekly report advances through zero, one, three, four and six standard courses and counts DPC Pebble as round seven", () => {
  for(const n of [0,1,3,4,6]) {
    const feed = fixture(n,true);
    const snap = weekly.buildWeeklySnapshot(feed,now,options);
    const report = weekly.weeklyPlayerReport(snap,ref);
    assert.equal(report.completed,n+1);
    assert.equal(report.personal.length,n+1);
    assert.equal(report.needed,Math.max(0,4-n-1));
    assert.equal(report.courses.filter(c=>c.status==="Completed").length,n+1);
    assert.equal(report.newCards.length,0);
    assert.equal(report.net.move,null);
    assert.deepEqual(series.summerSeriesFromFeed(feed.tournaments,"net"),report.overallNet);
    assert.deepEqual(series.summerSeriesFromFeed(feed.tournaments,"gross"),report.overallGross);
    const email = template.renderCglWeekly(report,{test:true});
    assert.match(email.subject,/^\[Test\] The CGL Weekly/);
    assert.match(email.text,/Round 7/);
    assert.match(email.text,/DPC Pebble is eligible for both/);
    // All scores tie. Exactly the same four tournament IDs must win the cut as on the website.
    const count = Math.min(n+1,4);
    for(const mode of ["net","gross"]) {
      const selected = report.results.filter(row=>row[mode]).map(row=>row.card.tournament);
      assert.deepEqual(selected,series.summerSeriesFromFeed(feed.tournaments,mode)[0].counting.map(card=>card.id));
    }
    assert.equal((email.html.match(/>Counts</g)??[]).length,2*count);
    assert.equal((email.html.match(/>Dropped</g)??[]).length,2*(n+1-count));
    assert.doesNotMatch(email.html+email.text,/Featured scorecard|The score to remember|round nett board|\| round nett|Round 7 spotlight/);
    assert.match(email.text,/CGL overall \| Nett/);
    assert.match(email.text,/CGL overall \| Gross/);
    assert.match(email.text,/Live positions are based on score to par, not rounds played/);
    assert.match(email.text,/Overall nett: 1st \| -\d+/);
    assert.equal(email.text.includes("(provisional)"), n + 1 < 4);
    assert.doesNotMatch(email.text,/Series rankings not yet published/);
    assert.doesNotMatch(email.html,/<Season update>/);
    assert.match(email.html,/&lt;Season update&gt;/);
    assert.ok(Buffer.byteLength(email.html)<65_536);
  }
});

test("weekly positions and dropped scores use independent best fours across all weeks, including the bonus", () => {
  const feed = fixture(4,true);
  const score = (card,nett,gross) => {
    for (const [mode,delta] of [["net",nett],["gross",gross]]) {
      card["total_"+mode] = 72+delta;
      card["toPar_"+mode] = delta;
      for(let h=1;h<=18;h++) card["hole"+h+"_"+mode] = 4+Math.trunc(delta/18)+(h<=Math.abs(delta%18)?Math.sign(delta):0);
    }
    return card;
  };
  const rounds = feed.tournaments.filter(event=>event.scorecards.length);
  rounds.forEach((event,i)=>score(event.scorecards[0],[-2,-1,6,3,-8][i],[1,4,7,9,11][i]));
  rounds[0].scorecards[0].completed_at="2026-12-08T09:00:00+10:00";
  rounds[0].scorecards.push(score(feed.card(other,null),-9,22));
  feed.tours[0].members[1].user_name="Fixture_Butters";
  feed.tours[0].standings_net=[{...identity(ref,"Fixture_Butters"),position:17,points:30}];
  const snap=weekly.buildWeeklySnapshot(feed,now,weekly.weeklyOptions({hidden:["league","prizes","courses"]}));
  snap.issue={...snap.issue,week:2,start:"2026-12-14",end:"2026-12-20"};
  const report=weekly.weeklyPlayerReport(snap,ref);
  const email=template.renderCglWeekly(report);
  assert.deepEqual(report.results.map(r=>[r.net,r.gross]),[[true,true],[true,true],[false,true],[true,true],[true,false]]);
  assert.equal(report.newCards.length,0);
  assert.match(email.preheader,/Nett: 2nd \| -8 .*Gross: 1st \| \+21/);
  assert.match(email.text,/Overall nett: 2nd \| -8\nOverall gross: 1st \| \+21/);
  assert.match(email.text,/Fixture Course 3 \| Nett 78 \(\+6\) - Dropped \| Gross 79 \(\+7\) - Counts/);
  assert.match(email.text,/Round 7 \(bonus\) \| Fixture Course 7 \| Nett 64 \(-8\) - Counts \| Gross 83 \(\+11\) - Dropped/);
  assert.match(email.text,/Nett: Average −2 +Best −8/);
  assert.match(email.text,/Gross: Average \+5\.3 +Best \+1/);
  assert.match(email.text,/Based on 4 counting rounds for nett and gross/);
  assert.match(email.text,/51 of 72 holes/);
  assert.ok(email.html.indexOf("Overall Nett") < email.html.indexOf("Fixture Course 1"));
  assert.match(email.html,/Fixture Course 7[^]*?64 \(-8\)[^]*?>Counts<[^]*?83 \(\+11\)[^]*?>Dropped</);
  assert.ok(email.html.includes("tournament=88190&amp;view=scorecards&amp;player="+ref+"#live-board"));
  assert.ok(email.text.includes(summer.CGL_SUMMER_SWING_STANDINGS));
  assert.doesNotMatch(email.text,/17th|provisional|30 pts/);
  const tie=weekly.weeklyPlayerReport({...snap,cards:snap.cards.map(c=>c.player===other?{...c,nettToPar:-8}:c)},ref);
  assert.match(template.renderCglWeekly(tie).text,/Overall nett: Tied 1st \| -8/);
});

test("zero-score and unsupported data omit unverifiable credentials; incomplete and disputed cards do not count", () => {
  const feed=fixture(0);
  feed.tournaments[0].scorecards=[{...feed.card(ref,null),activeHole:7}];
  feed.tournaments[1].scorecards=[{...feed.card(ref,null),status:"disputed"}];
  const snap=weekly.buildWeeklySnapshot(feed,now,options);
  const report=weekly.weeklyPlayerReport(snap,ref,null,{handicap:"7.2",handicapStatus:"provisional",setupId:"bogus"});
  assert.equal(report.completed,0);
  assert.equal(report.courses[0].status,"In progress");
  assert.equal(report.courses[1].status,"Under review");
  const email=template.renderCglWeekly(report);
  assert.match(email.text,/7\.2 \(provisional\)/);
  assert.match(email.text,/first round/);
  assert.match(email.text,/Overall nett: Unranked\nOverall gross: Unranked/);
  const inlineOnly = email.html.replace(/<style>[^]*?<\/style>/g, "");
  assert.equal((inlineOnly.match(/class="place" style="[^"]*font-size:23px;[^"]*">Unranked<\/strong>/g) ?? []).length, 2);
  assert.match(email.text,/In progress/);
  assert.match(email.text,/Under review/);
  assert.doesNotMatch(email.html+email.text,/Dropped|>Counts<|view=scorecards/);
  assert.match(email.text,/YOUR GAME IN NUMBERS\n\nYour scores will appear/);
  assert.doesNotMatch(email.text,/How you compare|How you scored|Scores to par|bogus|YOUR WEEK IN REVIEW/);
});

const edition02 = () => require("./fixtures/cgl-weekly-edition-02.cjs")(weekly, summer);
function numbersOnly(report, opts) {
  const {html,text} = template.renderCglWeekly(report,opts);
  const section = html.slice(html.indexOf("The numbers lab"),html.indexOf("The hardware"));
  const plain = text.slice(text.indexOf("YOUR GAME IN NUMBERS"),text.indexOf("THE PERSONAL PRIZE RACE"));
  assert.ok(section && plain);
  assert.doesNotMatch(section+plain, /undefined|NaN|on SGT stat board|Field avg |\||<script|<svg|<canvas/);
  const visible = section.replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/\s+/g," ");
  return {section,plain,visible};
}

test("Edition 02: weekly send and admin preview share the five SGT comparisons, score table and hole counts", () => {
  const report = edition02();
  assert.equal(report.snapshot.issue.week,2);
  assert.ok(report.results.some(r=>r.card.round===null && r.net && r.gross));
  const sent = numbersOnly(report);
  assert.deepEqual(numbersOnly(report,{test:true,redactSetup:true}),sent);
  const {section,plain,visible} = sent;
  assert.match(visible,/Scores to par Score Average Best Nett \+0\.3 −9 Gross \+18 \+11 Based on 3 counting rounds for nett and gross\./);
  assert.match(plain,/Nett: Average \+0\.3 +Best −9\nGross: Average \+18 +Best \+11/);
  assert.equal((section.match(/<h4 /g)??[]).length,5);
  assert.equal((section.match(/SGT tour stats/g)??[]).length,1);
  assert.equal((section.match(/scope="row"/g)??[]).length,7);
  const checks = [
    ["Fairways hit","53.9%","37.7%","16.2 percentage points above average","4th of 25"],
    ["Greens in regulation","8.3%","25.8%","17.5 percentage points below average","16th of 25"],
    ["Putts per round","26.0","31.5","You averaged 5.5 fewer putts per round than the field.","1st of 25"],
    ["Distance to the pin","6.58 m","7.83 m","1.25 m closer to the pin on average","7th of 22"],
    ["Sand saves","33.3%","26.9%","6.4 percentage points above average","12th of 24"],
  ];
  for(const [title,you,field,meaning,rank] of checks) {
    assert.ok(plain.includes(`${title}\nYou: ${you}\nField average: ${field}\n`));
    assert.ok(visible.includes(`${title} You ${you} Field average ${field} `));
    assert.ok(plain.includes(meaning) && visible.includes(meaning));
    assert.ok(plain.includes("Your rank: "+rank) && visible.includes("Your rank "+rank));
  }
  for(const content of [plain.replace(/:/g,"").replace(/\s+/g," "),visible]) {
    assert.match(content,/How you scored 37% par or better 20 of 54 holes .*Eagle or better 0 Birdie 2 Par 18 Bogey 18 Double bogey or worse 16/);
  }
  const msg=template.renderCglWeekly(report);
  assert.equal((msg.html.match(/class="place" style="[^"]*font-size:32px;/g) ?? []).length, 2);
  assert.ok(Buffer.byteLength(msg.html)<65_536);
  report.snapshot.options.hidden.push("performance");
  const hidden=template.renderCglWeekly(report);
  assert.doesNotMatch(hidden.html+hidden.text,/Your game in numbers/i);
  for(const [format,start,end] of [["html","The numbers lab","The hardware"],["text","YOUR GAME IN NUMBERS","THE PERSONAL PRIZE RACE"]]) {
    assert.equal(msg[format].slice(msg[format].indexOf(end)),hidden[format].slice(hidden[format].indexOf(end)));
    assert.ok(msg[format].indexOf(start)<msg[format].indexOf(end));
  }
});

test("comparison direction and units follow displayed precision, not rank or prize rules", () => {
  const report=edition02();
  report.stats=report.stats.map(stat=>({...stat,value:stat.field,field:stat.value}));
  const {plain}=numbersOnly(report);
  for(const meaning of ["16.2 percentage points below","17.5 percentage points above",
    "5.5 more putts per round","1.25 m farther from the pin","6.4 percentage points below"]) {
    assert.ok(plain.includes(meaning));
  }
  assert.match(plain,/5\.5 more putts per round than the field\.\nYour rank: 1st of 25/);
  report.stats=[
    {key:"sandSave",label:"Sand saves",value:"0.0%",field:"1.0%"},
    {key:"puttsPerRound",label:"Putts per round",value:"26.0",field:"27.0"},
    {key:"girProx",label:"GIR proximity",value:"99 cm",field:"1 m"},
    {key:"feetPuttsMade",label:"Putting distance per round",value:"12.4 m",field:"12.1 m"},
    {key:"scrambling",label:"Scrambling",value:"60.0%",field:"60.0%"},
  ];
  const units=numbersOnly(report).plain;
  assert.match(units,/1 percentage point below/);
  assert.match(units,/1 fewer putt per round/);
  assert.match(units,/1 cm closer/);
  assert.match(units,/30 cm more in putts per round/);
  assert.match(units,/Scrambling[^]*matched the field average/);
});

test("stat ties are based on the full board before rounding; unavailable data is not zero", () => {
  const feed=fixture(1);
  feed.tours[0].stats={
    puttsPerRound:[{player_ref:ref,putts_per_round:26.04,tourAverage:26.01},{player_ref:other,putts_per_round:26.04}],
    drivingAccuracy:[{player_ref:ref,fir_percent:0,tourAverage:0},{player_ref:other,fir_percent:0.01}],
  };
  const report=weekly.weeklyPlayerReport(weekly.buildWeeklySnapshot(feed,now,options),ref);
  const tied=numbersOnly(report).plain;
  assert.match(tied,/You: 26.0\nField average: 26.0\nYou matched the field average\.\nYour rank: Tied 1st of 2/);
  assert.match(tied,/You: 0.0%\nField average: 0.0%\nYou matched the field average\.\nYour rank: 2nd of 2/);
  report.stats=[
    {key:"puttsPerRound",label:"Putts per round",value:"0.0",position:3},
    {key:"girProx",label:"GIR proximity",value:"0 cm",sample:17},
    {key:"sandSave",label:"Sand saves",value:"0.0%",field:"0.0%",position:11234,tied:true,sample:24567},
    {label:"Invalid",value:"NaN",field:"100%"},
    {label:"Missing",value:undefined,position:1},
  ];
  const partial=numbersOnly(report);
  assert.match(partial.plain,/You: 0\.0\nYour rank: 3rd\n/);
  assert.match(partial.plain,/You: 0 cm/);
  assert.match(partial.visible,/Your rank Tied 11234th of 24567/);
  assert.equal(partial.plain.match(/Your rank/g).length,2);
  assert.equal(partial.plain.match(/Field average/g).length,1);
  assert.doesNotMatch(partial.plain,/Invalid|Missing|of 17|1st/);
});

test("one round, even par, unequal samples and short cards; inconsistent categories are never summarised", () => {
  const snap=weekly.buildWeeklySnapshot(fixture(1),now,options);
  const show=()=>numbersOnly(weekly.weeklyPlayerReport(snap,ref)).plain;
  assert.match(show(),/Gross: Average E +Best E\nBased on 1 counting round for nett and gross\./);
  const card=snap.cards[0];
  card.holes=card.holes.slice(0,9);
  card.bands=[0,0,9,0,0];
  card.gross=36;
  card.nett=27;
  card.nettToPar=-9;
  assert.match(show(),/100% par or better\n9 of 9 holes/);
  snap.cards.push({...card,tournament:summer.CGL_SUMMER_SWING_BONUS_ID,round:null,grossToPar:null});
  assert.match(show(),/Based on 2 counting rounds for nett and 1 counting round for gross/);
  assert.match(show(),/9 of 9 holes/);
  for (const bad of [[0,1,8,0,0],[0,0,8,0,0],[0,0,0,0,0]]) {
    card.bands=bad;
    assert.doesNotMatch(show(),/How you scored|par or better/);
  }
  card.bands=[0,0,9,0,0];
  card.holes=undefined;
  assert.doesNotMatch(show(),/How you scored/);
});

test("first edition does not fabricate history; comparisons and new observations require an adjacent snapshot", () => {
  const feed=fixture(2);
  feed.tours[0].standings_net=[{...identity(ref,"Fixture_Butters"),position:3,points:8}];
  const original=weekly.buildWeeklySnapshot(feed,now,options);
  const current={...original,issue:{...original.issue,week:2,start:"2026-12-14",end:"2026-12-20"}};
  const earlier={...current,issue:{...current.issue,week:1,start:"2026-12-07",end:"2026-12-13"},cards:current.cards.slice(0,1),
    net:[{...current.net[0],position:5}]};
  const report=weekly.weeklyPlayerReport(current,ref,earlier);
  assert.equal(report.net.move,2);
  assert.equal(report.newCards.length,1);
  assert.match(template.renderCglWeekly(report).text,/1 result recorded since your last update/);
  const stale={...earlier,issue:{...earlier.issue,end:"2026-11-28"}};
  assert.equal(weekly.weeklyPlayerReport(current,ref,stale).net.move,null);
  const unchanged=weekly.weeklyPlayerReport(current,ref,{...earlier,cards:current.cards});
  assert.match(template.renderCglWeekly(unchanged).text,/No new results recorded/);
});

test("weekly and live prizes keep best single drives and completed putting totals across all courses, including the bonus", () => {
  const source={closest:[{name:"Fixture_Butters",value:4.91,hole:5,round:1}],feetPuttsMade:null,drivingDistance:null};
  const feed=fixture(1,true);
  feed.tours[0].stats={drivingDistance:[{...identity(ref,"Fixture_Butters"),longest_drive:250}]};
  feed.tournaments[0].stats={drivingDistance:[{...identity(ref,"Fixture_Butters"),longest_drive:150}]};
  const prizes={[summer.CGL_SUMMER_SWING_EVENT_IDS[0]]:source,[summer.CGL_SUMMER_SWING_BONUS_ID]:{
    ...source,closest:[{name:"Fixture_Butters",value:3,hole:7,round:1}]}};
  const report=weekly.weeklyPlayerReport(weekly.buildWeeklySnapshot(feed,now,options,undefined,prizes),ref);
  const email=template.renderCglWeekly(report);
  assert.equal(report.prize("drive").mine,null, "no driving average if the shot table is unavailable");
  assert.equal(report.prize("pin").mine.metricValue,3);
  assert.match(email.text,/2 shots .*2\/7 courses reporting \| Closest to the pin \| Fixture_Butters, 91 cm \(Fixture Course 7 .*Hole 7\)/);
  assert.match(email.text,/2nd Fixture_Butters 1\.5 m \(Fixture Course 1 .*Hole 5\)/);
  assert.doesNotMatch(email.text,/SGT series statistic \| Driving distance/);
  assert.match(email.text,/Pin Hunter ranks individual shots by distance/);
  assert.match(email.text,/King of the Tee is your longest single drive/);
  const archived = weekly.weeklyPlayerReport({...report.snapshot, prizeRules:undefined},ref);
  assert.doesNotMatch(template.renderCglWeekly(archived).text,/King of the Tee is your longest single drive/);
  assert.equal(report.net.current,null);

  const [first,unfinished,,,,,bonus]=feed.tournaments;
  const drive=(name,value)=>({name,value,hole:9,round:1});
  prizes[first.sgt_tournament_id].longDrives=[drive("Fixture_Butters",300),drive("Fixture_Butters",280),drive("Future player",300)];
  prizes[bonus.sgt_tournament_id].longDrives=[drive("Fixture_Butters",264)];
  const putting=value=>({feetPuttsMade:[{...identity(ref,"Fixture_Butters"),putts_feet_per_round:value,numrounds:1}]});
  first.stats=putting(80);bonus.stats=putting(130.50);unfinished.stats=putting(200);
  unfinished.scorecards=[feed.card(ref,"incomplete")];delete unfinished.scorecards[0].hole18_gross;
  const compute=()=>weekly.weeklyPlayerReport(weekly.buildWeeklySnapshot(feed,now,options,undefined,prizes),ref);
  const verified=compute();
  assert.equal(verified.prize("putt").mine.value,"39.78 m");
  assert.equal(verified.prize("putt").mine.detail,"Fixture Course 7");
  assert.equal(verified.prize("drive").mine.metricValue,300);
  assert.deepEqual(verified.prize("drive").leaders.map(r=>r.position),[1,1]);
  assert.match(template.renderCglWeekly(verified).text,/39.78 m \(Fixture Course 7\)/);
  bonus.scorecards.push({...bonus.scorecards[0]});
  assert.equal(compute().prize("putt").mine.metricValue,80);
  first.registrations=[...first.registrations,identity(other,"Fixture_Butters")];
  assert.equal(compute().prize("drive").mine.metricValue,264,"ambiguous handles must not merge");
});

test("reporting window is the completed Brisbane week; stale or absent data blocks an edition", () => {
  const feed=fixture(0);
  const issue=weekly.weeklyIssue(feed.tours[0],now,options);
  assert.deepEqual(issue,{week:1,start:"2026-12-07",end:"2026-12-13",cutoff:"2026-12-13T22:00:00.000Z"});
  assert.equal(weekly.withinWeeklySendWindow(issue,now),true);
  assert.equal(weekly.withinWeeklySendWindow(issue,now+60*60_000),false);
  assert.equal(weekly.weeklyIssue(feed.tours[0],Date.parse("2027-02-01T00:00:00Z"),options),null);
  assert.equal(weekly.buildWeeklySnapshot(feed,now+25*60*60_000,options),null);
  assert.equal(weekly.buildWeeklySnapshot({tours:[],tournaments:[]},now,options),null);
  assert.equal(weekly.weeklyOptions({sendAt:"9am",hidden:["league","hack"],facility:"unknown"}).sendAt,"12:00");
});

test("Monday Brisbane noon covers only the preceding week, excludes late catch-up and ends after the final edition",()=>{
  const tour=fixture().tours[0];
  const noon=Date.parse("2026-12-21T02:00:00Z");
  const issue=weekly.weeklyIssue(tour,noon);
  assert.deepEqual(issue,{week:2,start:"2026-12-14",end:"2026-12-20",cutoff:"2026-12-21T02:00:00.000Z"});
  for(const [minutes,expected] of [[-1,false],[0,true],[54,true],[55,false],[1440,false]])
    assert.equal(weekly.withinWeeklySendWindow(issue,noon+minutes*60000),expected);
  assert.equal(weekly.weeklyIssue(tour,Date.parse("2027-01-25T02:00:00Z")).end,"2027-01-24");
  assert.equal(weekly.weeklyIssue(tour,Date.parse("2027-02-01T02:00:00Z")),null);
});


test("overall position uses total to par only; round count controls eligibility separately", () => {
  const third="p_cccccccccccccccccccccccc";
  const fourth="p_dddddddddddddddddddddddd", unplayed="p_eeeeeeeeeeeeeeeeeeeeeeee";
  const names=[{ref,name:"Same name"},{ref:other,name:"Same name"},{ref:third,name:"Partial"},{ref:fourth,name:"One card"},{ref:unplayed,name:"No cards"}];
  const make=(owner,net,gross)=>net.map((nettToPar,i)=>({player:owner,tournament:summer.CGL_SUMMER_SWING_ROUND_IDS[i===4?6:i],nettToPar,grossToPar:gross[i]}));
  const cards=[...make(ref,[-2,-1,6,3,-8],[1,4,5,9,11]),...make(other,[-2,-1,6,3,-8],[4,5,6,7,8]),...make(third,[-9,-16],[1,0]),...make(fourth,[-8],[20])];
  const net=series.aggregateSummerSeries(names,cards,"net");
  const gross=series.aggregateSummerSeries(names,cards,"gross");
  assert.deepEqual(net.map(row=>[row.playerRef,row.position,row.qualified]),[[third,1,false],[fourth,2,false],[ref,2,true],[other,2,true]]);
  assert.deepEqual(gross.map(row=>[row.playerRef,row.position]),[[third,1],[ref,2],[fourth,3],[other,4]]);
  assert.equal(net.find(row=>row.playerRef===ref).total,-8);
  assert.equal(gross.find(row=>row.playerRef===ref).total,19);
  assert.ok(net.find(row=>row.playerRef===ref).counting.some(card=>card.id===summer.CGL_SUMMER_SWING_BONUS_ID));
  assert.ok(!gross.find(row=>row.playerRef===ref).counting.some(card=>card.id===summer.CGL_SUMMER_SWING_BONUS_ID));
  assert.equal(series.aggregateSummerSeries(names,[...cards,cards[0]],"net").find(row=>row.playerRef===ref).completed,4);
  const metrics=lib("cgl-summer-competition").buildSummerCompetitionMetrics({series:true,course:"Fixture",roundStats:[],overall:{net,gross}});
  assert.equal(metrics[0].leaders[0].position,1);
  assert.equal(metrics[0].leaders[0].detail,"2/4 rounds");
  assert.equal(metrics[1].leaders[1].detail,undefined);
});

test("guests see the private roster handle; only one matching active tour and club owner can see a GSPro number",()=>{
  const guest={email:"guest@example.net",playerId:"531",name:"Guest_Golf"};
  const row={user_name:guest.name,user_email:guest.email,user_id:531,user_active:1,user_game_id:"12345678901234567"};
  const proof=(club,tour=[row])=>identityChecks.weeklyGuestSetupEvidence(tour,club,guest);
  assert.equal(proof([{...row,user_email:"Guest@example.net"}]),row.user_game_id);
  for(const mismatch of [{user_id:532},{user_email:"other@example.net"},{user_name:"Other"},{user_active:0},
    {user_game_id:"12345678901234568"},{user_game_id:12345678901234567},{user_game_id:null}]){
    assert.equal(proof([{...row,...mismatch}]),null);
  }
  assert.equal(proof([]),null);
  assert.equal(proof([row,{...row,user_id:532}]),null);
  assert.equal(proof([row],[row,{...row,user_id:532}]),null);
  const snap=weekly.buildWeeklySnapshot(fixture(0),now,options);
  const guestReport=weekly.weeklyPlayerReport(snap,other,null,{sgtUsername:guest.name,setupId:proof([row])});
  const mail=template.renderCglWeekly(guestReport);
  assert.match(mail.text,/SGT username: Guest_Golf/);
  assert.match(mail.html,/SGT username[^]*?Guest_Golf/);
  assert.ok(mail.text.includes(row.user_game_id)&&mail.html.includes(row.user_game_id));
  const preview=template.renderCglWeekly(guestReport,{redactSetup:true});
  assert.ok(![preview.text,preview.html,mail.preheader,mail.subject].some(part=>part.includes(row.user_game_id)));
  assert.match(preview.text,/SGT username: Guest_Golf/);
});

test("setup ownership needs exact authorised evidence; no display-name or public profile ID fallback", () => {
  const proof={recipient:"player@example.net",rosterEmail:"Player@example.net",accountEmail:"player@example.net",confirmed:true,
    rosterId:"0123456789",memberId:"0123456789",auditedLink:false};
  assert.equal(identityChecks.weeklySetupEvidence(proof),"0123456789");
  for (const change of [{conflicting:true},{confirmed:false},{memberId:"9876543210"},{accountEmail:"other@example.net"},{rosterEmail:"other@example.net"},{rosterId:ref}])
    assert.equal(identityChecks.weeklySetupEvidence({...proof,...change}),null);
  assert.equal(identityChecks.weeklySetupEvidence({...proof,rosterId:null,auditedLink:true}),"0123456789");
  const snap=weekly.buildWeeklySnapshot(fixture(1),now,options);
  const mine=template.renderCglWeekly(weekly.weeklyPlayerReport(snap,ref,null,{setupId:"0123456789",tourCustomHandicap:24}),{test:true,providerTest:true});
  assert.doesNotMatch(mine.subject,/test/i);
  assert.match(mine.text,/GSPro connection number: 0123456789/);
  assert.doesNotMatch(template.renderCglWeekly(weekly.weeklyPlayerReport(snap,other)).text,/0123456789/);
});

test("explicit deadlines convert to Brisbane; a date-only or timezone-less close never becomes midnight", () => {
  const feed=fixture(1);
  const snaps=(current)=>weekly.buildWeeklySnapshot(feed,now,options,undefined,null,current);
  assert.equal(snaps({closesAt:"2027-01-24 00:00:00"}).closesAt,null);
  assert.equal(snaps({closesAt:"2027-01-24T12:00:00Z"}).closesAt,"2027-01-24T12:00:00.000Z");
  assert.equal(snaps({closesAt:"2027-01-24T23:00:00Z"}).closesAt,null);
  assert.match(template.renderCglWeekly(weekly.weeklyPlayerReport(snaps({closesAt:"2027-01-24T12:00:00Z"}),ref)).text,/10:00 pm AEST/);
});

test("SGT sync preserves the first seen completed snapshot, skips in-progress or duplicate entries", () => {
  const feed=fixture(1), complete={...feed.tournaments[0].scorecards[0],playerId:1,tournamentScorecardId:2};
  const hash=(id,kind)=>kind==="card" && id==="2" ? "c_aaaaaaaaaaaaaaaaaaaaaaaa" : id==="1" ? ref : null;
  const event=summer.CGL_SUMMER_SWING_EVENT_IDS[0];
  const first="2026-12-14T03:00:00.000Z", later="2026-12-15T03:00:00.000Z";
  const result=observation.observeWeeklyCards(event,[complete],{},first,hash);
  assert.deepEqual(Object.values(result),[first]);
  assert.deepEqual(observation.observeWeeklyCards(event,[complete],result,later,hash),result);
  assert.deepEqual(observation.observeWeeklyCards(event,[{...complete,activeHole:7}],{},first,hash),{});
  assert.deepEqual(observation.observeWeeklyCards(event,[complete,complete],{},first,hash),{});
});

test("weekly snapshot and claim schema deny browsers, preserve editions, and do not resend accepted mail",async()=>{
  const database=new PGlite();
  try {
    await database.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await database.exec(fs.readFileSync(path.resolve(__dirname,"../supabase/migrations/20261214052940_cgl_weekly_newsletter.sql"),"utf8"));
    const rights=await database.query("select has_table_privilege('anon','cgl_weekly_snapshots','select') as public, has_table_privilege('service_role','cgl_weekly_snapshots','update') as mutable");
    assert.deepEqual(rights.rows[0],{public:false,mutable:false});
    await database.exec("insert into cgl_weekly_config values ('summer-swing',true,'{}'); insert into cgl_weekly_snapshots values ('summer-swing','2026-12-07',now(),now(),'{}');");
    const claim=()=>database.query("select * from cgl_claim_weekly_deliveries('summer-swing','2026-12-07',array[$1])",[ref]);
    assert.equal((await claim()).rows.length,1);
    assert.equal((await claim()).rows.length,0);
    await database.exec("update cgl_weekly_deliveries set state='sent',accepted_at=now(),provider_id='fixture';");
    await database.exec("update cgl_weekly_deliveries set next_attempt_at=now()-interval '5 minutes';");
    assert.equal((await claim()).rows.length,0);
  } finally {await database.close();}
});
