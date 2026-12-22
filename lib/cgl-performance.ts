
import { sgtCardRound, sgtPlayerName, sgtPlayerRef, sgtRows, sgtRow, formatSgtToPar, type SgtRow, type SgtScoreMode } from "./cgl-sgt-live";
import { aggregateSummerSeries, summerVerifiedCard, SUMMER_COUNTING_ROUNDS } from "./cgl-summer-series";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID, summerSwingCourses } from "./cgl-summer-swing";
import { bestEightOfTen, type WeeklyPoints } from "./cgl-engine";
import { roundCoach } from "./cgl-round-coach";

export type Hole = {hole:number; gross:number; net:number; par:number};
export type Card = {
  ref:string; card:string; name:string; event:string; course:string; tour:string; round:number;
  holes:Hole[]; played:string|null; handicap:number|null;
  completionObservedAt?:string;
};

export function feedStatus(events:SgtRow[], now:number, cadence:number, current:boolean) {
  const checks = events.map(event => sgtRow(event.score_check));
  const fetched = Math.min(...events.map((event,i) => Date.parse(String(checks[i].fetched ?? event.synced_at))));
  const age = now - fetched;
  const lastKnown = !Number.isFinite(fetched) || age < -60_000 || checks.some(check=>check.state==="failed");
  const delayed = age > (Math.max(1,cadence || 30)+2)*60_000;
  const unchanged = checks.length > 0 && checks.every(check=>check.state==="unchanged");
  const final = events.length>0 && events.every(event=>/^(final|official)$/i.test(String(event.status)));
  return { fetched, final, recent:current && !lastKnown && age <= 90_000,
    label: lastKnown ? "Last known scores" : !current ? "Saved scores" : delayed ? "Refresh overdue" :
      unchanged ? "Checked · no score changes" : "Scores checked",
    delayed:current && (lastKnown || delayed) };
}

function instant(value:unknown) {
  return typeof value==="string" && /(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}
export function eventCards(event:SgtRow, expected=18, round=1): Card[] {
  if (event.stableford === true) return [];
  const source = sgtRows(event.scorecards).filter(card=>sgtCardRound(card)===round);
  const counts = new Map<string,number>();
  for (const card of source) {
    const ref=sgtPlayerRef(card);
    if (ref) counts.set(ref,(counts.get(ref)??0)+1);
  }
  return source.flatMap(card=>{
    const ref=sgtPlayerRef(card);
    if (!ref || counts.get(ref)!==1 || card.replay===true || card.test===true || /replay|test|void|in progress/i.test(String(card.status))) return [];
    const score=summerVerifiedCard(card,expected);
    if (!score || score.holes.some(h=>!Number.isInteger(h.par))) return [];
    return [{ref,card:String(card.card_ref??""), name:sgtPlayerName(card),event:String(event.sgt_tournament_id),
      course:String(event.course_name||event.name), tour:String(event.sgt_tour_id),round,
      played:instant(card.completed_at??card.completedAt??card.played_at??card.playedAt),
      handicap:typeof card.playing_handicap==="number" ? card.playing_handicap:null,
      holes:score.holes.toSorted((a,b)=>a.hole-b.hole)}];
  });
}
export function totals(holes:Hole[]) {
  const sum=(k:"net"|"gross"|"par")=>holes.reduce((s,h)=>s+h[k],0);
  const gross=sum("gross"), net=sum("net"), par=sum("par");
  return {gross,net,par,nettToPar:net-par,grossToPar:gross-par};
}
export function seriesCards(events:SgtRow[]) {
  return summerSwingCourses(events).flatMap(({event})=>eventCards(event));
}
export function cardLink(c:Card) {
  return `/cgl/live?tour=${c.tour}&tournament=${c.event}&view=scorecards&player=${c.ref}&round=${c.round}#live-board`;
}
export function compareCards(a:Card,b:Card,mode:SgtScoreMode) {
  if (a.ref===b.ref || a.event!==b.event || a.tour!==b.tour || a.round!==b.round || a.holes.length!==b.holes.length ||
    a.holes.some((h,i)=>h.par!==b.holes[i].par || h.hole!==b.holes[i].hole)) return [];
  let diff=0,lastLeader=0;
  return a.holes.map((h,i)=>{
    diff+=h[mode]-b.holes[i][mode];
    const change=!!diff && !!lastLeader && lastLeader!==Math.sign(diff);
    if(diff) lastLeader=Math.sign(diff);
    return {hole:h.hole,a:h[mode],b:b.holes[i][mode],diff,change};
  });
}
export function rivalFor(card:Card,field:Card[],mode:SgtScoreMode="net") {
  return field.flatMap(other=>{
    const trace=compareCards(card,other,mode);
    if(!trace.length) return [];
    return [{other,margin:Math.abs(trace.at(-1)!.diff),spread:trace.reduce((s,h)=>s+Math.abs(h.a-h.b),0)}];
  }).sort((a,b)=>a.margin-b.margin || a.spread-b.spread || a.other.ref.localeCompare(b.other.ref))[0]?.other;
}
export function projectSummer(cards:Card[],ref:string,event:string,score:number,mode:SgtScoreMode,rival?:string) {
  if (!Number.isInteger(score) || !CGL_SUMMER_SWING_ROUND_IDS.includes(event) ||
    cards.some(c=>c.tour!==CGL_SUMMER_SWING_TOUR_ID || c.ref===ref && c.event===event)) return null;
  const players=cards.map(c=>({ref:c.ref,name:c.name}));
  const entries=cards.map(c=>({player:c.ref,tournament:c.event,...totals(c.holes)}));
  const before=aggregateSummerSeries(players,entries,mode);
  const current=before.find(p=>p.playerRef===ref);
  if(!current) return null;
  const after=aggregateSummerSeries(players,[...entries,{player:ref,tournament:event,nettToPar:score,grossToPar:score}],mode);
  const row=after.find(p=>p.playerRef===ref)!;
  const replaced=current.counting.find(c=>!row.counting.some(r=>r.id===c.id));
  const target=before.find(p=>p.playerRef===rival && p.playerRef!==ref);
  const base=current.counting.slice(0,SUMMER_COUNTING_ROUNDS-1).reduce((s,c)=>s+c.value,0);
  return {current,row,replaced,counts:row.counting.some(c=>c.id===event),target,
    needed:target && (!current.qualified || target.total<=current.total) ? target.total-base : null};
}
export function seasonScenario(results:WeeklyPoints[],week:number,points:number) {
  const before=bestEightOfTen(results);
  const after=bestEightOfTen([...results.filter(r=>r.week!==week),{week,points}]);
  return {before,after,gain:after.total-before.total};
}
export function roundReport(parts:Card[], field:Card[], competition:string, label:string, at:string,
  options:{progress?:string; courses?:string[]; deadline?:string}={}) {
  const card=parts[0], holes=parts.flatMap(c=>c.holes);
  const total=totals(holes), front=totals(holes.slice(0,9)), back=totals(holes.slice(9));
  const vsPar=holes.map((h,i)=>({n:i+1,delta:h.gross-h.par}));
  const best=vsPar.toSorted((a,b)=>a.delta-b.delta)[0], worst=vsPar.toSorted((a,b)=>b.delta-a.delta)[0];
  const pars=vsPar.filter(h=>!h.delta).length, under=vsPar.filter(h=>h.delta<0).length;
  const doubles=vsPar.filter(h=>h.delta>=2).length;
  const summer=card.tour===CGL_SUMMER_SWING_TOUR_ID;
  const peers=field.filter(c=>c.tour===card.tour && c.event===card.event && c.round===card.round);
  const rival=parts.length===1 ? rivalFor(card,peers):undefined;
  const series=summer ? (["net","gross"] as const).map(mode=>{
    const rows=aggregateSummerSeries(field.map(c=>({ref:c.ref,name:c.name})),field.map(c=>({player:c.ref,tournament:c.event,...totals(c.holes)})),mode);
    const row=rows.find(p=>p.playerRef===card.ref)!;
    const tie=rows.filter(p=>p.total===row.total).length>1;
    return `${mode==="net"?"Nett":"Gross"}: ${tie?"T":""}${row.position} of ${rows.length} (${formatSgtToPar(row.total)}). This card ${row.counting.some(r=>r.id===card.event)?"counts":"drops out"}. ${row.qualified?"Four rounds complete.":`${SUMMER_COUNTING_ROUNDS-row.completed} more to qualify.`}`;
  }):[];
  const insights=[
    `${under} under par, ${pars} pars and ${doubles} doubles or worse (gross).`,
    `Best hole: ${best.n} (${formatSgtToPar(best.delta)} gross).`,
    worst.delta>0 ? `Hole ${worst.n} cost ${worst.delta} over par. Next time, aim to trim one shot from your toughest hole.` : "Every hole at par or better. Try to repeat that on your next card.",
    rival?`Rival watch: ${rival.name} shot ${totals(rival.holes).net} nett here. You matched on ${compareCards(card,rival,"net").filter(h=>h.a===h.b).length} holes.`:"",
    ...series, options.progress,options.courses?.length?`Still open: ${options.courses.join(", ")}.`:"", options.deadline,
  ].filter((s):s is string=>!!s);
  const coaching=parts.length===1 ? roundCoach(card,peers) : null;
  return {parts,competition,label,at,total,front,back,insights,coaching,course:parts.map(c=>c.course).join(" / "),player:card.name};
}
export type RoundReport=ReturnType<typeof roundReport>;
