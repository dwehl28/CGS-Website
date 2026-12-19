/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS preview compiles the TS modules below. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const Module = require("node:module");
const ts = require("typescript");
/* eslint-enable @typescript-eslint/no-require-imports */

const output = process.argv[2];
if (!output || !path.isAbsolute(output) || !fs.existsSync(output)) throw new Error("Pass an existing absolute output directory.");
const compiled = new Map();
function lib(name) {
  if (compiled.has(name)) return compiled.get(name);
  const filename = path.resolve(__dirname,"../lib",name+".ts");
  const file = new Module(filename, module);
  file.filename = filename;
  file.require = (requested) => requested.startsWith("./") ? lib(requested.slice(2)) : module.require(requested);
  file._compile(ts.transpileModule(fs.readFileSync(filename,"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText,filename);
  compiled.set(name,file.exports);
  return file.exports;
}
const origin = "https://crossodoggolf.com";
async function read(url) {
  const response = await fetch(new URL(url,origin),{signal:AbortSignal.timeout(15_000)});
  if (!response.ok) throw new Error(`Public competition data unavailable (${response.status}).`);
  return response.json();
}
async function generate() {
  const {buildWeeklySnapshot,weeklyOptions,weeklyPlayerReport} = lib("cgl-weekly");
  const {renderCglWeekly} = lib("cgl-weekly-template");
  const {sgt} = await read("/api/cgl/live");
  const {CGL_SUMMER_SWING_ROUND_IDS} = lib("cgl-summer-swing");
  const prizes = Object.fromEntries(await Promise.all(CGL_SUMMER_SWING_ROUND_IDS.filter((id)=>sgt.tournaments.some(
    (event)=>String(event.sgt_tournament_id)===id && event.scorecards?.length
  )).map(async (id)=>[id,await read("/api/cgl/sgt/event-stats?tournament="+id).catch(()=>null)])));
  const snapshot = buildWeeklySnapshot(sgt,Date.now(),weeklyOptions(null),undefined,prizes);
  if (!snapshot) throw new Error("A reliable, current Summer Swing edition could not be built.");
  const live = lib("cgl-summer-series").summerSeriesSnapshot(sgt.tournaments);
  for (const mode of ["net","gross"]) {
    const rows = new Map(live[mode].map(row=>[row.playerRef,row]));
    for (const player of snapshot.players) {
      const report = weeklyPlayerReport(snapshot,player.ref);
      const entry = report.series[mode], board = rows.get(player.ref);
      assert.equal(entry?.position,board?.position);
      assert.equal(entry?.total,board?.total);
      assert.deepEqual(report.results.filter(result=>result[mode]).map(result=>result.card.tournament).sort(),
        (board?.counting ?? []).map(card=>card.id).sort());
      rows.delete(player.ref);
    }
    assert.equal(rows.size,0,"Live results missing from the weekly snapshot");
  }
  console.log("Verified both weekly standings against the live board:",live.net.length,"players,",live.cards,"cards.");
  const featured = snapshot.players.find((p)=>p.name==="CGS_Butters");
  const nobodyPlayed = snapshot.players.find(p=>!snapshot.cards.some(c=>c.player===p.ref) && !p.active.length && !p.review.length);
  if (!featured || !nobodyPlayed) throw new Error("Both approved preview circumstances must be available.");
  for (const [label,player] of [["butters",featured],["first-round",nobodyPlayed]]) {
    const report = weeklyPlayerReport(snapshot,player.ref);
    const rendered = renderCglWeekly(report,{test:true,redactSetup:true});
    fs.writeFileSync(path.join(output,`cgl-weekly-${label}.html`),rendered.html);
    fs.writeFileSync(path.join(output,`cgl-weekly-${label}.txt`),rendered.text);
    if (label === "butters") {
      fs.writeFileSync(path.join(output,"cgl-weekly-mobile.html"),
        '<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The CGL Weekly | Mobile preview</title><body style="margin:0;background:#dce6dd"><iframe title="Mobile email preview, 390 pixels" src="cgl-weekly-butters.html" style="width:min(100vw,390px);height:100vh;margin:auto;display:block;border:0" sandbox></iframe></body></html>');
    }
    console.log(JSON.stringify({preview:label,player:player.name,week:snapshot.issue.week,
      completedRounds:report.completed,
      nettPlace:report.series.net?.position ?? null, grossPlace:report.series.gross?.position ?? null,
      nettCounting:report.series.net?.counting ?? [], grossCounting:report.series.gross?.counting ?? [],
      synced:snapshot.synced,bytes:Buffer.byteLength(rendered.html)}));
  }
}
if (process.argv[3] === "--serve") {
  http.createServer((request,response) => {
    const pathname = new URL(request.url,"http://localhost").pathname;
    const allowed = /^\/cgl-weekly-(?:butters|first-round|mobile)\.(html|txt)$/.exec(pathname);
    if (!allowed) { response.writeHead(404).end(); return; }
    try { response.writeHead(200,{"Content-Type":`text/${allowed[1] === "html" ? "html" : "plain"}; charset=utf-8`,"Cache-Control":"no-store"}).end(fs.readFileSync(path.join(output,pathname.slice(1)))); }
    catch { response.writeHead(404).end(); }
  }).listen(7727,"127.0.0.1",()=>console.log("Weekly previews ready on http://localhost:7727"));
} else {
  generate().catch((error)=>{console.error(error.message);process.exitCode=1;});
}
