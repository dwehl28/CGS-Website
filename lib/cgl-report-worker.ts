
import { checkPeriod, notificationTime, revision, type Candidate, type Outcome } from "./cgl-performance-queue";
import type { RoundReport } from "./cgl-performance";

export type Job={
  id:string; tour:string; player_ref:string; logical_round:string; kind:"original"|"correction"|"resend";
  edition:string; revision:string; payload:RoundReport; state:string; reason:string|null; attempts:number;
  recipient_hash:string|null; authorised_by:string|null; backfill?:boolean; due:string; updated_at:string;
};
export type JobHeader=Omit<Job,"payload">;
export type Store={
  list():Promise<JobHeader[]>;
  insert(rows:Partial<Job>[]):Promise<void>;
  change(job:JobHeader,patch:Partial<Job>):Promise<Job|null>;
};
export type Permission={hash:string;email:string; entered:string;consent:string;username?:string};
const key=(tour:string,ref:string,round:string)=>[tour,ref,round].join("/");
const identity=(c:Candidate)=>key(c.report.parts[0].tour,c.report.parts[0].ref,c.logical);

export async function runReports(input:{
  now:number; starts:Map<string,string>; sources:Candidate[]; store:Store;
  permission:(c:Candidate)=>Promise<Permission|string>;
  dispatch:(job:Job,address:string,username?:string)=>Promise<Outcome>;
  current:(c:Candidate)=>Promise<Candidate|null>;
  budget?:number;
}) {
  const {store,now,starts}=input;
  const at=new Date(now).toISOString();
  const candidates=new Map<string,Candidate|null>();
  for(const c of input.sources)candidates.set(identity(c),candidates.has(identity(c))?null:c);
  const old=await store.list();
  const originals=new Set(old.filter(j=>j.kind==="original").map(j=>key(j.tour,j.player_ref,j.logical_round)));
  const fresh:Partial<Job>[]=[];
  for(const [k,c] of candidates){
    if(!c || originals.has(k))continue;
    const {tour,ref}=c.report.parts[0], start=starts.get(tour);
    if(!start)continue;
    const baseline=c.report.parts.some(p=>Date.parse(notificationTime(p)??"")<Date.parse(start));
    fresh.push({tour,player_ref:ref,logical_round:c.logical,payload:c.report,revision:revision(c.report),
      state:baseline?"baseline":"ready",reason:baseline?"Already played before activation":null,due:at});
  }
  if(fresh.length)await store.insert(fresh);
  const jobs=fresh.length?await store.list():old;
  const counts={created:fresh.length,held:0,accepted:0,unknown:0,changed:0};
  let remaining=input.budget??8;
  for(const j of jobs.toSorted((a,b)=>a.due.localeCompare(b.due))) {
    if(!starts.has(j.tour))continue;
    const k=key(j.tour,j.player_ref,j.logical_round), c=candidates.get(k);
    if(j.state==="sending" && now-Date.parse(j.updated_at)>5*60_000) {
      await store.change(j,{state:"unknown",reason:"Interrupted dispatch: check provider"});continue;
    }
    if(["accepted","delivered"].includes(j.state)) {
      const reason=!c?"Source withdrawn or under review":revision(c.report)!==j.revision &&
        !jobs.some(other=>other.kind==="correction" && other.revision===revision(c.report) &&
          key(other.tour,other.player_ref,other.logical_round)===k && ["accepted","delivered"].includes(other.state))?"Correction required":null;
      if(reason!==j.reason){await store.change(j,{reason});counts.changed++;}
      continue;
    }
    if(!["ready","held","retry"].includes(j.state)||Date.parse(j.due)>now||!starts.has(j.tour)||remaining<=0)continue;
    const hold=async(reason:string)=>{
      counts.held++;
      if(["Reports disabled by player","Suppressed","Before reporting period","Played before entry"].includes(reason)){
        await store.change(j,{state:"suppressed",reason});return;
      }
      if(j.reason!==reason||j.state!=="held")await store.change(j,{state:"held",reason});
      else await store.change(j,{due:new Date(now+600_000).toISOString()});
    };
    if(!c){await hold("Missing, incomplete or conflicting card");continue;}
    if(!c.report.parts.every(p=>notificationTime(p)&&p.card)){await hold("Verify card and completion");continue;}
    let access;
    try {access=await input.permission(c);}
    catch {await hold("Recipient check unavailable");continue;}
    if(typeof access==="string"){await hold(access);continue;}
    const issue=checkPeriod(c.report.parts,starts.get(j.tour)!,access.entered,access.consent,now,!!j.authorised_by && j.backfill===true);
    if(issue){await hold(issue);continue;}
    if(j.recipient_hash && j.recipient_hash!==access.hash){await hold("Recipient changed");continue;}
    if((j.kind!=="original" || j.backfill) && j.revision!==revision(c.report)){await hold("Changed since approval");continue;}
    const claim=await store.change(j,{state:"sending",attempts:j.attempts+1,payload:c.report,revision:revision(c.report),
      reason:null,recipient_hash:access.hash});
    if(!claim)continue;
    remaining--;
    // No provider call until both result and permission are re-read after claiming.
    let live,check;
    try {
      live=await input.current(c);
      check=live && await input.permission(live);
    } catch {
      await store.change(claim,{state:"held",reason:"Pre-send check unavailable",due:new Date(now+120000).toISOString()});
      continue;
    }
    if(!live || revision(live.report)!==claim.revision || !check || typeof check==="string" ||
      check.hash!==access.hash || check.consent!==access.consent || check.entered!==access.entered ||
      checkPeriod(live.report.parts,starts.get(j.tour)!,check.entered,check.consent,now,!!j.authorised_by && j.backfill===true)){
      await store.change(claim,{state:"held",reason:"Source or consent changed during dispatch"});continue;
    }
    let outcome:Outcome;
    try {outcome=await input.dispatch(claim,check.email,check.username);}
    catch {outcome={state:"unknown",reason:"Check provider before retry"};}
    await store.change(claim,outcome);
    if(outcome.state==="accepted"||outcome.state==="unknown")counts[outcome.state]++;
  }
  return counts;
}
