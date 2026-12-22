
import { createHash,createHmac,timingSafeEqual } from "node:crypto";
import { type Card, eventCards, roundReport, seriesCards, type RoundReport } from "./cgl-performance";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_NAME, CGL_SUMMER_SWING_TOUR_ID, cglBrisbaneDay, cglSgtEventIsCurrent } from "./cgl-summer-swing";
import { CGL_CHAMPIONSHIP_SGT_TOUR, CGL_QUALIFIER_SGT_TOUR } from "./cgl-season-one";
import { sgtRow, type SgtRow } from "./cgl-sgt-live";

export function recipientHash(email:string,key:string) {
  if(key.length<32) throw Error("Report secret not configured");
  return createHmac("sha256",key).update("recipient:"+email.trim().toLowerCase()).digest("hex");
}
export function grant(contact:string,verified:string,secret:string,expires:number) {
  if(secret.length<32) throw Error("Report secret not configured");
  const code=createHmac("sha256",secret).update(`preferences:${contact}:${verified}:${expires}`).digest("base64url");
  return `${contact}.${expires}.${code}`;
}
export function validGrant(token:string,contact:string,verified:string,secret:string,now:number) {
  const expires=Number(token.split(".")[1]);
  if(!Number.isSafeInteger(expires)||expires<=now||secret.length<32)return false;
  const expected=Buffer.from(grant(contact,verified,secret,expires)), supplied=Buffer.from(token);
  return supplied.length===expected.length && timingSafeEqual(supplied,expected);
}
export function revision(report:RoundReport) {
  return createHash("sha256").update(JSON.stringify(report.parts.map(p=>[p.event,p.round,p.card,p.handicap,
    p.holes.map(h=>[h.hole,h.par,h.gross,h.net])]))).digest("hex");
}
export type Candidate={logical:string;report:RoundReport; week?:SgtRow};
// A validated Summer Swing card can be notified when first completed. This
// timestamp is never a play time, nor evidence of championship eligibility.
export function notificationTime(card:Card) {
  if (card.played) return card.played;
  if (card.tour!==CGL_SUMMER_SWING_TOUR_ID || !CGL_SUMMER_SWING_ROUND_IDS.includes(card.event) ||
      card.holes.length!==18 || card.holes.some((hole,index)=>hole.hole!==index+1) ||
      !card.completionObservedAt || !Number.isFinite(Date.parse(card.completionObservedAt))) return null;
  return card.completionObservedAt;
}

export function candidates(events:SgtRow[],weeks:SgtRow[],at:string,observations:SgtRow={}) {
  const series=seriesCards(events);
  const output:Candidate[]=[];
  for(const card of series) {
    const observed=observations[[card.ref,card.event,card.card].join(":")];
    if(typeof observed==="string" && /(Z|[+-]\d\d:\d\d)$/.test(observed) && Date.parse(observed)<=Date.parse(at)) {
      card.completionObservedAt=new Date(observed).toISOString();
    }
    const played=new Set(series.filter(c=>c.ref===card.ref).map(c=>c.event));
    const courses=events.filter(e=>CGL_SUMMER_SWING_ROUND_IDS.includes(String(e.sgt_tournament_id)) &&
      String(e.sgt_tour_id)===card.tour && !played.has(String(e.sgt_tournament_id)) && cglSgtEventIsCurrent(e,cglBrisbaneDay(Date.parse(at))));
    const dates=new Set(courses.map(c=>c.end_date));
    const deadline=dates.size===1 && /^\d{4}-\d\d-\d\d$/.test(String(courses[0]?.end_date))?
      "Play by "+new Date(String(courses[0].end_date)).toLocaleDateString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"long"})+" (Brisbane).":undefined;
    output.push({logical:card.event,report:roundReport([card],series,CGL_SUMMER_SWING_NAME,
      "Round "+(CGL_SUMMER_SWING_ROUND_IDS.indexOf(card.event)+1),at,{courses:courses.map(e=>String(e.course_name||e.name)),deadline})});
  }
  for(const week of weeks) {
    const config=sgtRow(week.config), qualifier=week.phase==="qualification";
    const tour=qualifier?CGL_QUALIFIER_SGT_TOUR:CGL_CHAMPIONSHIP_SGT_TOUR;
    if(config.event_approved!==true || week.status==="draft" || !["qualification","championship"].includes(String(week.phase)) ||
      (week.sgt_tour_id && String(week.sgt_tour_id)!==tour))continue;
    const ids=[String(week.sgt_tournament_id)];
    if(!qualifier)ids.push(String(config.sgt_tournament_b_id||week.sgt_tournament_id));
    const fields=ids.map((id,i)=>{
      const event=events.find(e=>String(e.sgt_tournament_id)===id && String(e.sgt_tour_id)===tour);
      const course=sgtRow(config[i?"course_b":"course_a"]);
      if(!event || !course.sgtCourseId)return [];
      return eventCards({...event, course_name:course.name || event.course_name},qualifier?18:9, i && ids[0]===id?2:1);
    });
    for(const first of fields[0]) {
      const parts=fields.flatMap(list=>list.filter(c=>c.ref===first.ref));
      if(parts.length!==ids.length || new Set(parts.map(c=>c.event+":"+c.card)).size!==parts.length)continue;
      output.push({logical:String(week.id),week,report:roundReport(parts,fields[0],"CGL Season 1",String(week.name),at,
        {progress:qualifier?"Qualification only. No championship points. See My Clubhouse for verified holes.":"Grade points and credits await official review."})});
    }
  }
  return output;
}

export function checkPeriod(parts:Card[],start:string,entered:string,consent:string,now:number,backfill=false) {
  const cutoff=Date.parse(start), entry=Date.parse(entered), opted=Date.parse(consent);
  if(![cutoff,entry,opted].every(Number.isFinite))return "Missing entry or consent";
  for(const c of parts) {
    const observed=notificationTime(c);
    if(!/^c_[\w-]{24}$/.test(c.card)||!observed||!(Date.parse(observed)<=now))return "Verify card and completion";
    const time=Date.parse(observed);
    if(time<entry)return "Played before entry";
    if(!backfill && (time<cutoff || time<opted))return "Before reporting period";
  }
  return null;
}

export type Outcome={state:"accepted"|"retry"|"unknown"|"failed";reason:string|null;provider_id?:string;due?:string};
export async function submitReport(id:string,attempt:number,body:object,key:string,send:typeof fetch):Promise<Outcome> {
  try{
    const response=await send("https://api.resend.com/emails",{method:"POST",signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bearer "+key,"Idempotency-Key":"cgl-performance/"+id,"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(response.ok){
      const result=await response.json();
      if(typeof result.id==="string" && result.id)return {state:"accepted",provider_id:result.id,reason:null};
    }
    if(response.status===429 && attempt<4) {
      const retry=response.headers.get("retry-after");
      const at=Number(retry)>0 ? Date.now()+Number(retry)*1000 : Date.parse(retry??"")||0;
      return {state:"retry",reason:"Rate limited",due:new Date(Math.max(at,Date.now()+60_000*2**attempt)).toISOString()};
    }
    if(response.status>=400 && response.status<500 && ![408,409].includes(response.status))
      return {state:"failed",reason:"Rejected "+response.status};
  }catch { /* A connection loss does not prove the request was rejected. */ }
  return {state:"unknown",reason:"Reconcile provider acceptance before retry"};
}
