
"use client";
import {useEffect,useState} from "react";
import {RoundSummary} from "./CglPerformance";
import type {RoundReport} from "@/lib/cgl-performance";
import {CGL_SUMMER_SWING_TOUR_ID} from "@/lib/cgl-summer-swing";
import {CGL_QUALIFIER_SGT_TOUR} from "@/lib/cgl-season-one";
import s from "./Performance.module.css";

type Preference={id:string;tour:string;enabled:boolean;history:{id:string;payload:RoundReport;kind:string}[]};
export default function ReportHistory({token=""}:{token?:string}){
  const [contacts,list]=useState<Preference[]>([]);
  const [notice,say]=useState("Checking report access…");
  const [update,set]=useState<{id:string;enabled:boolean}>();
  useEffect(()=>{
    const controller=new AbortController();
    const grant=token?"":window.location.hash.slice(1);
    void fetch("/api/cgl/reports/preferences",{method:"POST",cache:"no-store",signal:controller.signal,
      headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({grant,...update})})
      .then(async r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
        if(controller.signal.aborted)return;
        list(data.contacts);say(data.contacts.length?(update?"Saved.":""):"No verified competition contact yet. Ask CGL to verify your entry.");
      }).catch(()=>{if(!controller.signal.aborted){list([]);say("Request a fresh private link from CGL or sign in to My Clubhouse.");}});
    return ()=>controller.abort();
  },[update,token]);
  return <section className={s.box}><header><span>My clubhouse</span><h2>Round reports</h2></header><div className={s.body}>
    <p>Manage your individual scorecard emails here. Turning them off does not change The CGL Weekly or marketing preferences.</p>
    {notice&&<p role="status">{notice} <a href="/contact">Contact CGL</a></p>}
    {contacts.map(c=><section key={c.id}><h3>{c.tour===CGL_SUMMER_SWING_TOUR_ID?"Summer Swing":c.tour===CGL_QUALIFIER_SGT_TOUR?"Qualifiers":"Championship"}</h3>
      <label style={{display:"block"}}><input type="checkbox" checked={c.enabled} onChange={e=>set({id:c.id,enabled:e.target.checked})}/> Email me my report after each completed round</label>
      {c.history.map(j=><details className={s.line} key={j.id}><summary>{j.payload.course} · {j.payload.total.net} nett · {j.kind}</summary><RoundSummary report={j.payload}/></details>)}
    </section>)}
  </div></section>;
}
