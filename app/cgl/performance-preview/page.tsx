
import { notFound } from "next/navigation";
import {PlayerTools,RoundSummary,SeasonOutlook} from "@/components/cgl/CglPerformance";
import ReportAdmin from "@/components/cgl/CglReportAdmin";
import s from "@/components/cgl/Performance.module.css";
import {renderRoundReport} from "@/lib/cgl-performance-email";
import {candidates} from "@/lib/cgl-performance-queue";
import {cardLink} from "@/lib/cgl-performance";
import type {Job} from "@/lib/cgl-report-worker";

export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false},title:"Performance preview"};
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string}>}){
  if(process.env.NODE_ENV!=="development"||process.env.CGL_FIXTURE_PREVIEW!=="1")notFound();
  const {fixtureEvents,at,ref}=await import("@/tests/fixtures/cgl-performance");
  const {tab="Board"}=await searchParams;
  const [a,b]=candidates(fixtureEvents.slice(2,3),[],at);
  const sample=candidates(fixtureEvents,[],at).find(c=>c.logical===a.logical&&c.report.parts[0].ref===ref(0))!;
  const card=sample.report.parts[0];
  const report=renderRoundReport(sample.report,"#demo","http://127.0.0.1:3217");
  const jobs:Job[]=[b,sample].map((c,i)=>({id:String(i),tour:card.tour,player_ref:c.report.parts[0].ref,logical_round:c.logical,kind:"original",edition:"original",
    revision:"mock",payload:c.report,state:i?"accepted":"held",reason:i?null:"Verify entry time",due:at,updated_at:at,attempts:i,authorised_by:null,recipient_hash:null}));
  const data={weeks:[{phase:"championship",name:"Demo round",id:"w",results_published:true}],
    members:[{id:"a",sgt_username:"Rivers"},{id:"b",sgt_username:"Sandy"}],
    calculations:[{week_id:"w",published_at:at,rows:[{playerId:"a",position:1,points:500,division:"A"},{playerId:"b",position:2,points:300,division:"A"}]}]};
  const initial=tab==="Compare"?"Compare players":tab==="Predict"?"What do I need?":tab==="Player"?"My performance":"";
  return <div className={s.preview}><div className={s.inner}>
    <div className={s.hero}><span>Local preview / No outbound mail</span><h1>Performance centre</h1>
    Sample field · Barnbougle regression cards and synthetic results</div>
    <nav className={s.nav}>{["Board","Compare","Predict","Player","Admin","Email","Text"].map(t=>
      <a key={t} aria-current={t===tab} href={"?tab="+t}>{t}</a>)}</nav>
    {tab==="Admin"?<ReportAdmin demo={{jobs}} data={data}/>:tab==="Email"?<iframe className={s.frame} title="Example email" srcDoc={report.html.replaceAll('<a href=', '<a target="_top" href=').replace(/\/cgl\/players\/p_[\w-]+/, "/cgl/performance-preview?tab=Player")} sandbox="allow-top-navigation-by-user-activation"/>:
      tab==="Text"?<pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{report.text}</pre>:
      <><PlayerTools key={tab} initial={initial} events={fixtureEvents} today={at.slice(0,10)} event={card.event} player={ref(0)} other={ref(1)} preview/>
      {tab==="Predict"&&<SeasonOutlook standings={data.calculations[0].rows.map((p,i)=>({...p,sgt_username:data.members[i].sgt_username,total_points:p.points,weekly:[{week:1,points:p.points}]}))}/>}
      {tab==="Board"&&<div className={s.actions}><a href={cardLink(card).replace("view=scorecards","view=leaderboard")}>Open course leaderboard</a><a href={cardLink(card)}>Open mobile scorecard</a></div>}
      {(tab==="Player"||tab==="Board")&&<RoundSummary preview report={sample.report}/>}</>}
  </div></div>;
}
