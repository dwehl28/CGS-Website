
import "server-only";
import { getSupabaseAdmin as db } from "./supabase-admin";
import { CglApiError, getCglEligibility, getCglSgtPublicSnapshot } from "./cgl-platform";
import { CGL_SEASON_ONE_RULES,CGL_CHAMPIONSHIP_SGT_TOUR,CGL_QUALIFIER_SGT_TOUR } from "./cgl-season-one";
import { CGL_SUMMER_SWING_CLUB as club,CGL_SUMMER_SWING_TOUR_ID as summer,cglBrisbaneDay } from "./cgl-summer-swing";
import { sgtPlayerName,sgtProviderUserId,sgtRows,sgtRow,type SgtRow } from "./cgl-sgt-live";
import { sgtPublicIdentity } from "./cgl-sgt-public";
import { summerSeriesSnapshot } from "./cgl-summer-series";
import { getCglRoundEmailConfig } from "./cgl-round-email-delivery";
import { isCglReminderAddress } from "./cgl-round-email";
import { candidates, grant, notificationTime, recipientHash, submitReport, type Candidate } from "./cgl-performance-queue";
import { renderRoundReport } from "./cgl-performance-email";
import { runReports, type Store, type JobHeader } from "./cgl-report-worker";
import { matchesClubOwner, serviceEnabled, serviceEntry, serviceAccess } from "./cgl-report-service";

export const secret=()=>process.env.CGL_REPORT_SECRET?.trim()||"";
export const tours=[summer,CGL_CHAMPIONSHIP_SGT_TOUR,CGL_QUALIFIER_SGT_TOUR];
export const checked=<T>(result:{data:T;error:unknown})=>{
  if(result.error)throw new CglApiError("Report data unavailable. Check installation and sync.",503);
  return result.data;
};
export const ledger:Store={
  async list(){
    const all:JobHeader[]=[];
    for(let start=0;start<50000;start+=500){
      const page=checked(await db().from("cgl_round_reports").select("id,tour,player_ref,logical_round,kind,edition,revision,state,reason,attempts,recipient_hash,authorised_by,backfill,due,updated_at").order("id").range(start,start+499))??[];
      all.push(...page);
      if(page.length<500)return all;
    }
    throw Error("Report queue needs partitioning");
  },
  async insert(rows){
    checked(await db().from("cgl_round_reports").upsert(rows,{onConflict:"tour,player_ref,logical_round,kind,edition",ignoreDuplicates:true}));
  },
  async change(j,patch){
    return checked(await db().from("cgl_round_reports").update({...patch,updated_at:new Date().toISOString()})
      .eq("id",j.id).eq("state",j.state).eq("updated_at",j.updated_at).eq("revision",j.revision).select("*").maybeSingle());
  }
};

export async function reportFeed() {
  const [snapshot,seasons,weeks,observed]=await Promise.all([getCglSgtPublicSnapshot(),db().from("cgl_seasons").select("id,config,status,format"),
    db().from("cgl_weeks").select("*"),
    db().from("cgl_sgt_tournaments").select("completed:raw->cgl_weekly_first_observed").eq("club_slug",club).eq("sgt_tour_id",summer)]);
  const ids=new Set(checked(seasons)?.filter(s=>s.config?.regulation===CGL_SEASON_ONE_RULES && s.status!=="draft" && s.format==="world_tour").map(s=>s.id));
  const events=snapshot.sgt.tournaments;
  if(snapshot.sgt.connection?.club_slug!==club)throw new CglApiError("Competition club not confirmed.",409);
  const observations=Object.assign({},...(checked(observed)??[]).map(row=>sgtRow(row.completed)));
  const roundList=candidates(events,(checked(weeks)??[]).filter(w=>ids.has(w.season_id)),new Date().toISOString(),observations);
  return {roundList,events};
}
const norm=(value:unknown)=>String(value??"").trim().toLowerCase();
const toRef=(id:string,kind:"card"|"player"="player")=>sgtPublicIdentity(process.env.CGL_SGT_PROFILE_SECRET||process.env.CGL_SGT_SYNC_SECRET||process.env.SUPABASE_SERVICE_ROLE_KEY,club)(id,kind);

export async function entrant(tour:string,ref:string) {
  if(!tours.includes(tour)||!/^p_[\w-]{24}$/.test(ref))return null;
  const row=checked(await db().from("cgl_sgt_tours").select("members,team_tour").eq("club_slug",club).eq("sgt_tour_id",tour).maybeSingle());
  const roster=sgtRows(row?.members);
  const matches=roster.filter(m=>toRef(sgtProviderUserId(m)||"")===ref);
  if(row?.team_tour || matches.length!==1)return null;
  const m=matches[0], email=norm(m.user_email), name=sgtPlayerName(m), id=sgtProviderUserId(m);
  if(!id||!isCglReminderAddress(email)||name==="Player"||!["1","true"].includes(String(m.user_active)) ||
    roster.some(r=>r!==m && (norm(r.user_email)===email||norm(sgtPlayerName(r))===norm(name))))return null;
  const owners=checked(await db().from("cgl_members").select("id,email,sgt_username,sgt_id,sgt_verified_at,eligibility,metadata,account_id")
    .ilike("email",email.replace(/[\\%_]/g,c=>"\\"+c)).limit(2))??[];
  const member=owners[0];
  if(owners.length>1 || (member && (norm(member.email)!==email||member.eligibility==="suspended"||
    member.metadata?.competition_email_opt_out===true||norm(member.sgt_username)!==norm(name) ||
    (member.sgt_verified_at && m.user_game_id && String(m.user_game_id)!==String(member.sgt_id)))))return null;
  if(tour!==summer && (!member?.sgt_verified_at || !member.sgt_id || String(member.sgt_id)!==String(m.user_game_id)))return null;
  return {id,email,name,member,hash:recipientHash(email,secret())};
}

async function permission({report,week}:Candidate) {
  const {tour,ref}=report.parts[0];
  const service=!week && serviceEnabled(tour,process.env.CGL_REPORT_MODE);
  const readContact=async()=>checked(await db().from("cgl_report_contacts").select("*").eq("tour",tour).eq("player_ref",ref).maybeSingle());
  let contact=await readContact();
  if(contact?.disabled_at)return "Reports disabled by player";
  if(!service && !contact?.opted_at)return "Awaiting verified opt-in";
  const owner=await entrant(tour,ref);
  if(!owner||contact && (owner.hash!==contact.recipient_hash||contact.member_id && owner.member?.id!==contact.member_id))return "Verify recipient or suppression";
  if(process.env.CGL_REPORT_MODE==="internal" && owner.email!==norm(process.env.CGL_REPORT_ALLOWLIST))return "Outside internal allowlist";
  if(checked(await db().from("cgl_report_suppressions").select("reason").eq("recipient_hash",owner.hash).maybeSingle()))return "Suppressed";
  const events=checked(await db().from("cgl_sgt_tournaments").select("sgt_tournament_id,registrations,scorecards,raw,start_date,end_date,synced_at")
    .eq("club_slug",club).eq("sgt_tour_id",tour).in("sgt_tournament_id",report.parts.map(c=>c.event)))??[];
  let registration:string|null=null;
  for(const [i,c] of report.parts.entries()){
    const e=events.find(ev=>String(ev.sgt_tournament_id)===c.event);
    const fetched=Date.parse(e?.raw?.cgl_scores?.fetched);
    const time=week?c.played:notificationTime(c);
    if(!time || !e || e.raw?.cgl_scores?.state==="failed" || !e.start_date || !e.end_date ||
      (cglBrisbaneDay(Date.now())<=e.end_date && !(Math.abs(Date.now()-fetched)<65*60000)) ||
      cglBrisbaneDay(Date.parse(time))<e.start_date || cglBrisbaneDay(Date.parse(time))>e.end_date)return "Confirm event dates and score sync";
    const regs=sgtRows(e.registrations).filter(r=>sgtProviderUserId(r)===owner.id);
    if(regs.length!==1 || /withdraw|cancel|disqual|suspend|kicked|dispute|^dq$/i.test(String(regs[0].status)))return "Check event registration";
    if(service){
      registration=serviceEntry(c,e,owner,id=>toRef(id,"card"));
      if(!registration || report.parts.length!==1)return "Check completed SGT entry and current scorecard";
      const roster=checked(await db().from("cgl_sgt_connections").select("members").eq("club_slug",club).single());
      const match=matchesClubOwner(roster?.members,owner);
      if(match==="conflict" || match==="absent" && (!owner.member?.sgt_verified_at || !owner.member.sgt_id ||
        String(regs[0].gameUserId)!==String(owner.member.sgt_id)))return "Confirm SGT contact";
    }
    if(!week)continue;
    const raw=sgtRows(e.scorecards).find(r=>sgtProviderUserId(r)===owner.id && Number(r.round??1)===c.round);
    const config=sgtRow(sgtRow(week.config)[i?"course_b":"course_a"]);
    if(String(raw?.courseId??raw?.course_id??raw?.courseid)!==String(config.sgtCourseId) ||
      c.holes.some((h,n)=>h.hole!==n+1+(config.segment==="back_9"?9:0)))return "Verify mapped course and holes";
    const access=await getCglEligibility(owner.member.id,week,time);
    if(!access.eligible)return "Recheck eligibility at play";
  }
  if(week){
    const disputes=checked(await db().from("cgl_event_disputes").select("id").eq("week_id",week.id).eq("state","open"));
    if(disputes?.length)return "Disputed round";
    const records=checked(await db().from("cgl_results").select("state,gross,net").eq("week_id",week.id).eq("member_id",owner.member.id));
    if(records?.some(r=>r.state!=="verified"||Number(r.net)!==report.total.net||Number(r.gross)!==report.total.gross))return "Review result revisions";
  }
  if(!contact && service && registration){
    checked(await db().from("cgl_report_contacts").upsert({tour,player_ref:ref,member_id:owner.member?.id??null,
      entered_at:registration,verified_by:"sgt:completed-entry",recipient_hash:owner.hash,service_enabled:true},
      {onConflict:"tour,player_ref",ignoreDuplicates:true}));
    contact=await readContact();
  }
  const consent=serviceAccess(contact,service);
  if(!contact || !consent || contact.recipient_hash!==owner.hash)return "Check report preference or recipient";
  return {hash:owner.hash,email:owner.email,username:owner.name,entered:registration??contact.entered_at,consent};
}

export async function reportRun(checkOnly=false){
  const mode=process.env.CGL_REPORT_MODE;
  const enabled=(process.env.CGL_REPORT_TOURS??"").split(",").filter(t=>tours.includes(t) && (mode!=="summer_service" || serviceEnabled(t,mode)));
  if(!enabled.length || secret().length<32 || process.env.CGL_REPORT_CAPTURE!=="true")return {state:"disabled"};
  const {events,roundList}=await reportFeed();
  const at=new Date();
  const liveFrom=Date.parse(process.env.CGL_REPORT_LIVE_FROM??"");
  const starts=new Map<string,string>();
  for(const tour of enabled){
    checked(await db().from("cgl_report_baselines").upsert({tour},{onConflict:"tour",ignoreDuplicates:true}));
    const baseline=checked(await db().from("cgl_report_baselines").select("*").eq("tour",tour).single());
    starts.set(tour,Number.isFinite(liveFrom)?new Date(Math.max(liveFrom,Date.parse(baseline.started_at))).toISOString():baseline.started_at);
  }
  if(starts.has(summer)){
    const {gross,net}=summerSeriesSnapshot(events);
    const positions=(rows:typeof net)=>Object.fromEntries(rows.map(r=>[r.playerRef,r.position]));
    const bucket=new Date(Math.floor(+at/3600000)*3600000).toISOString();
    checked(await db().from("cgl_position_history").upsert({tour:summer,bucket,captured:at.toISOString(),positions:{gross:positions(gross),net:positions(net)}},
      {onConflict:"tour,bucket",ignoreDuplicates:true}));
  }
  const config=getCglRoundEmailConfig();
  // Summer service uses Resend team suppressions as well as local blocks.
  // Other delivery modes still require their signed webhook configuration.
  const service=serviceEnabled(summer,mode) && process.env.CGL_REPORT_SUPPRESSIONS==="resend_team";
  const deliver=process.env.VERCEL_ENV==="production" && (service || ["internal","eligible"].includes(mode??"") &&
    process.env.CGL_REPORT_WEBHOOK_SECRET?.startsWith("whsec_")) &&
    process.env.CGL_REPORT_DELIVERY==="true" && Number.isFinite(liveFrom) && liveFrom<=+at &&
    config.apiKey.startsWith("re_") && isCglReminderAddress(config.sender) && (!config.replyTo||isCglReminderAddress(config.replyTo));
  const counts=await runReports({now:+at,starts,sources:roundList,store:ledger,budget:deliver&&!checkOnly?3:0,permission,
    async current(c){
      const fresh=(await reportFeed()).roundList.filter(r=>r.logical===c.logical && r.report.parts[0].tour===c.report.parts[0].tour && r.report.parts[0].ref===c.report.parts[0].ref);
      return fresh.length===1?fresh[0]:null;
    },
    async dispatch(job,email,username){
      const contact=checked(await db().from("cgl_report_contacts").select("*").eq("tour",job.tour).eq("player_ref",job.player_ref).single());
      if(!serviceAccess(contact,serviceEnabled(job.tour,mode))||contact.recipient_hash!==job.recipient_hash)return {state:"failed",reason:"Preference changed"};
      const message=renderRoundReport(job.payload,preferenceUrl(contact),undefined,job.kind,username);
      return submitReport(job.id,job.attempts,{...message,from:`Crossodog Golf League <${config.sender}>`,reply_to:config.replyTo||undefined,to:[email]},config.apiKey,fetch);
    }});
  if(!checkOnly)return {...counts,delivery:!!deliver};
  const review=[];
  for(const job of (await ledger.list()).filter(j=>j.state==="ready" && j.backfill && starts.has(j.tour)).slice(0,12)){
    const matches=roundList.filter(c=>c.logical===job.logical_round && c.report.parts[0].ref===job.player_ref && c.report.parts[0].tour===job.tour);
    const access=matches.length===1?await permission(matches[0]):"Verify match";
    review.push({id:job.id,status:typeof access==="string"?access:"verified"});
  }
  return {...counts,delivery:!!deliver,review};
}

export function preferenceUrl(contact:SgtRow) {
  return "https://crossodoggolf.com/cgl/reports#"+grant(String(contact.id),String(contact.verified_at),secret(),Date.now()+7*86400000);
}
