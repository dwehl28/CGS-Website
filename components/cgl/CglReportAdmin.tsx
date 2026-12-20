
"use client";
import { useState,useEffect,useRef } from "react";
import { Download } from "lucide-react";
import { sgtRows,sgtRow,type SgtRow } from "@/lib/cgl-sgt-live";
import type { Job } from "@/lib/cgl-report-worker";
import { renderRoundReport } from "@/lib/cgl-performance-email";
import { CGL_SUMMER_SWING_CLUB } from "@/lib/cgl-summer-swing";
import s from "./Performance.module.css";

type Release={title:string;rows:{player:string;value:string}[];next:string};
function Studio({items}:{items:Release[]}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [selection,pick]=useState(0), [size,resize]=useState("1080x1350"), [type,set]=useState("Leaderboard");
  const [width,height]=size.split("x").map(Number);
  const source=items[selection]??items[0];
  const [ready,mark]=useState("");
  const key=[size,type,JSON.stringify(source)].join(":");
  const caption=source&&[source.title,...source.rows.slice(0,5).map(r=>r.player+" · "+r.value),source.next,"Follow the results at crossodoggolf.com/cgl"].filter(Boolean).join("\n");
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if(!ctx||!source)return;
    const logo=new Image();
    logo.onload=()=>{
      const w=width,h=height,u=Math.min(w,h)/1080;
      const bg=ctx.createLinearGradient(0,0,w,h);
      bg.addColorStop(0,"#021932");bg.addColorStop(1,"#095481");
      ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#bdea00";ctx.fillRect(0,0,w,18*u);
      ctx.drawImage(logo,w*.07,h*.065,240*u,240*u*logo.naturalHeight/logo.naturalWidth);
      const text=(str:string,x:number,y:number,font:number,fill:string,limit:number)=>{
        ctx.fillStyle=fill;ctx.font=`900 ${font*u}px Arial, sans-serif`;ctx.fillText(str,x,y,limit);
      };
      text("CROSSODOG GOLF LEAGUE",w*.39,h*.14,32,"white",w*.53);
      text(source.title,w*.07,h*.275,62,"#c3f211",w*.86);
      text(type.toUpperCase(),w*.07,h*.345,34,"white",w*.84);
      if(type==="Next round")text(source.next,w*.07,h*.56,54,"white",w*.86);
      else source.rows.slice(0,type==="Winner"?1:5).forEach((row,i)=>{
        const y=h*(.46+i*.092);
        ctx.fillStyle=i===0?"#bdea00":"#062443";ctx.fillRect(w*.06,y-h*.055,w*.88,h*.08);
        text(row.player,w*.09,y,42,i?"white":"#062443",w*.52);
        text(row.value,w*.64,y,40,i?"#cbff21":"#062443",w*.27);
      });
      text("CROSSODOGGOLF.COM/CGL",w*.07,h*.95,30,"#fff",w*.86);
      mark(key);
    };
    logo.src="/cgl/cgl-logo-official.jpg";
    return ()=>{logo.onload=null;};
  },[key,source,type,width,height]);
  if(!source)return <p>Graphics unlock after a result is published and disputes are closed.</p>;
  return <div className={s.body}><h3>Content studio · drafts only</h3><div className={s.row}>
    <label>Approved result<select value={selection} onChange={e=>{pick(+e.target.value);set("Leaderboard");}}>{items.map((v,i)=><option key={i} value={i}>{v.title}</option>)}</select></label>
    <label>Graphic<select value={type} onChange={e=>set(e.target.value)}><option>Leaderboard</option>{source.rows.filter(r=>r.value.startsWith("#1 ")).length===1 &&source.rows[0].value.startsWith("#1 ")&&<option>Winner</option>}{source.next&&<option>Next round</option>}</select></label>
    <label>Size<select value={size} onChange={e=>resize(e.target.value)}><option>1080x1350</option><option>1080x1920</option><option>1920x1080</option></select></label></div>
    <canvas ref={canvas} width={width} height={height} style={{maxWidth:"100%",maxHeight:430,width:"auto",height:"auto",justifySelf:"start"}} aria-label="Result graphic preview"/>
    <button disabled={ready!==key} onClick={()=>{const link=document.createElement("a");link.href=canvas.current!.toDataURL("image/png");link.download="CGL-"+type+"-"+size+".png";link.click();}}><Download size={16}/> Download PNG</button>
    <label>Social caption<textarea readOnly rows={6} value={caption}/></label>
    {source.next&&<label>Reminder draft<textarea readOnly value={source.next+" Check your event details in My Clubhouse: https://crossodoggolf.com/cgl/dashboard"}/></label>}
  </div>;
}

function operations(data:SgtRow){
  const name=(id:unknown)=>String(sgtRows(data.members).find(m=>m.id===id)?.sgt_username||"Check player link");
  const disputes=sgtRows(data.event_disputes).filter(d=>d.state==="open");
  const weeks=sgtRows(data.weeks);
  const notes=[
    ...disputes.map(d=>"Open dispute · "+weeks.find(w=>w.id===d.week_id)?.name),
    ...sgtRows(data.sgt_connections).filter(c=>c.last_error||!c.sync_enabled).map(c=>"SGT · "+(c.last_error||"Sync paused")),
    ...sgtRows(data.sgt_link_requests).filter(r=>r.state==="pending").map(r=>"Unmatched · "+r.sgt_username),
    ...sgtRows(data.members).filter(m=>m.handicap_status==="provisional").map(m=>"Handicap review · "+m.sgt_username),
    ...sgtRows(data.payments).filter(p=>p.state==="failed").map(p=>"Payment review · "+name(p.member_id)),
    ...sgtRows(data.results).filter(r=>["disputed","incomplete","pending"].includes(String(r.state))).map(r=>String(r.state)+" · "+name(r.member_id)),
  ];
  const items:Release[]=[];
  for(const w of weeks.filter(w=>w.phase==="championship")){
    const calc=sgtRows(data.calculations).filter(c=>c.week_id===w.id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];
    if(!calc)continue;
    const blocked=disputes.some(d=>d.week_id===w.id)||calc.manual_review;
    const review=sgtRows(data.event_reviews).find(r=>r.week_id===w.id);
    const held=blocked||!w.results_published||!calc.published_at||!!(review&&Date.parse(String(review.review_until))>Date.now());
    if(blocked)notes.push(String(w.name)+" · awards held for review");
    for(const a of sgtRows(calc.awards)){
      const r=sgtRows(data.results).find(r=>r.week_id===w.id&&r.member_id===a.playerId&&r.state==="verified");
      notes.push(`${w.name} · ${held?"Review only":"Published"} · ${name(a.playerId)} · ${a.membership} / ${a.category} · ${a.credits} credits · ${a.category==="ctp"?String(sgtRow(r?.stats).ctp_metres)+" m":r?.[String(a.category)]??"Check evidence"}`);
    }
    if(held)continue;
    for(const grade of ["A","B"]){
      const field=sgtRows(calc.rows).filter(r=>r.division===grade&&r.position!=null&&r.points!=null).sort((a,b)=>Number(a.position)-Number(b.position));
      if(!field.length)continue;
      const next=weeks.find(n=>n.season_id===w.season_id&&n.phase===w.phase&&n.status!=="draft"&&Number(n.week_number)===Number(w.week_number)+1);
      items.push({title:`${w.name} · ${grade} Grade`,rows:field.map(r=>({player:name(r.playerId),value:`#${r.position} · ${r.points} pts`})),
        next:next?"Up next: "+next.name:""});
    }
  }
  return {notes,items};
}

type Audience={tour:string;ref:string;name:string};
type Queue={jobs:Job[]; audience?:Audience[]; interests?:SgtRow[];audit?:SgtRow[];mode?:string};
export default function ReportAdmin({token="",data={},demo}:{token?:string;data?:SgtRow;demo?:Queue}){
  const [queue,put]=useState<Queue>(demo??{jobs:[]});
  const [version,reload]=useState(0),[filter,search]=useState(""),[state,select]=useState("");
  const [notice,say]=useState(""),[target,pick]=useState(""),[entered,date]=useState("");
  const [preview,open]=useState<{html:string;revision:string;id:string}>();
  const url="/api/cgl/admin/reports";
  useEffect(()=>{
    if(demo)return;
    const ctrl=new AbortController();
    void fetch(url,{signal:ctrl.signal,headers:token?{Authorization:"Bearer "+token}:{},cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error();put(await r.json());
    }).catch(()=>{if(!ctrl.signal.aborted)say("Queue unavailable. Check permissions and migration.");});
    return ()=>ctrl.abort();
  },[demo,version,token]);
  const {notes,items}=operations(data);
  const unresolved=(j:Job)=>!!j.reason||!["accepted","baseline","delivered"].includes(j.state);
  const showing=queue.jobs.filter(j=>(!state||j.state===state)&&[j.tour,j.logical_round,j.payload.label,j.payload.course,j.payload.player].join(" ").toLowerCase().includes(filter.toLowerCase()))
    .sort((a,b)=>Number(unresolved(b))-Number(unresolved(a)));
  async function action(action:string,j?:Job){
    const owner=queue.audience?.find(a=>a.tour+":"+a.ref===target);
    if(demo){if(j)open({html:renderRoundReport(j.payload,"#","").html,id:j.id,revision:""});return;}
    if(action!=="preview"&&!window.confirm(action==="link"?"I verified this entrant, their competition email and original entry time. Create a private seven-day link?":
      `Approve ${action} for ${j?.payload.player}, ${j?.payload.course}? Only this report will be affected.`))return;
    const receipt=action==="reconcile"?window.prompt("Confirmed accepted Resend ID from provider logs"):null;
    if(action==="reconcile"&&!receipt)return;
    try{
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
        body:JSON.stringify({action,id:j?.id,version:j?.updated_at,confirm:true,revision:preview?.revision,receipt,...owner,entered:entered+":00+10:00"})});
      const value=await r.json();
      if(!r.ok)throw Error(value.error||"Action blocked. Check ownership and eligibility.");
      if(value.html&&j)open({...value,id:j.id});
      else{say(value.link||value.status);open(undefined);reload(v=>v+1);}
    }catch(e){say(e instanceof Error?e.message:"Action unavailable");}
  }
  return <section className={s.box}><header><span>{demo?"Fixture preview":CGL_SUMMER_SWING_CLUB} · Delivery {queue.mode||"off"}</span><h2>Round reports</h2></header>
    <div className={s.body}>
      <h3>Needs attention</h3>
      {notes.length>0&&<details><summary>Operations and prize evidence ({notes.length})</summary>{notes.map((n,i)=><p key={i}>{n}</p>)}</details>}
      <div className={s.row}><label>Tour, round, course or player<input type="search" value={filter} onChange={e=>search(e.target.value)}/></label>
        <label>Delivery state<select value={state} onChange={e=>select(e.target.value)}><option value="">All states</option>
          {[...new Set(queue.jobs.map(j=>j.state))].map(v=><option key={v}>{v}</option>)}</select></label>
        {!demo&&<button onClick={()=>reload(v=>v+1)}>Refresh</button>}</div>
      <p role="status">{notice||showing.length+" reports · "+showing.filter(unresolved).length+" to review"}</p>
      {showing.map(j=><div className={s.line} key={j.id}>
        <b>{j.payload.player} · {j.payload.course}</b><p>{j.payload.label} · {j.kind} · {j.state} · {j.attempts} attempts {j.reason&&" / "+j.reason}</p>
        <div className={s.actions}>
          <button onClick={()=>action("preview",j)}>Preview report</button>
          {!demo&&j.state==="failed"&&j.reason?.startsWith("Rejected ")&&<button onClick={()=>action("retry",j)}>Retry rejection</button>}
          {!demo&&j.state==="unknown"&&<button onClick={()=>action("reconcile",j)}>Record acceptance</button>}
          {!demo&&preview?.id===j.id&&j.state==="baseline"&&<button onClick={()=>action("backfill",j)}>Approve individual backfill</button>}
          {!demo&&preview?.id===j.id&&j.kind==="original"&&["accepted","delivered"].includes(j.state)&&<button onClick={()=>action(j.revision!==preview.revision?"correction":"resend",j)}>{j.revision!==preview.revision?"Approve correction":"Resend copy"}</button>}
        </div>
        {preview?.id===j.id&&<iframe title="Round report preview" className={s.frame} srcDoc={preview.html} sandbox=""/>}
      </div>)}
      {!demo&&<details><summary>Verify contact and issue private link</summary>
        <p>Share only with the independently verified participant, not the payer. A new link invalidates the prior one.</p>
        <label>Competition entrant<select value={target} onChange={e=>pick(e.target.value)}><option value="">Choose exact SGT identity</option>
          {queue.audience?.map(a=><option key={a.tour+a.ref} value={a.tour+":"+a.ref}>{a.tour} / {a.name} · {a.ref.slice(-5)}</option>)}</select></label>
        <label>Confirmed competition entry (Brisbane)<input type="datetime-local" value={entered} onChange={e=>date(e.target.value)}/></label>
        <button disabled={!target||!entered} onClick={()=>action("link")}>Verify and create link</button>
        {queue.interests?.map(r=><p key={String(r.checkout_id)}>Requested at checkout: {String(r.checkout_id)}</p>)}</details>}
      {!!queue.audit?.length&&<details><summary>Recent activity</summary>{queue.audit.map((r,i)=><p key={i}>{String(r.changed_at)} · {String(sgtRow(r.detail).state??"Preference")} · {String(sgtRow(r.detail).player_ref)}</p>)}</details>}
    </div>
    <Studio items={items}/>
  </section>;
}
