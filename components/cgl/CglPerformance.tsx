
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, Flag, Pause, Play, Printer, Share2, Star, Target, Users } from "lucide-react";
import { cardLink, compareCards, projectSummer, rivalFor, seasonScenario, seriesCards, totals, type Card, type RoundReport } from "@/lib/cgl-performance";
import { formatSgtToPar as par, sgtRows, type SgtRow, type SgtScoreMode } from "@/lib/cgl-sgt-live";
import { summerSeriesSnapshot } from "@/lib/cgl-summer-series";
import { cglSgtEventIsCurrent, summerSwingCourses } from "@/lib/cgl-summer-swing";
import s from "./Performance.module.css";

const storageKey="cgl-favourites-v1";
function subscribe(fn:()=>void) {
  window.addEventListener("storage",fn);
  window.addEventListener("cgl-star",fn);
  return ()=>{window.removeEventListener("storage",fn);window.removeEventListener("cgl-star",fn);};
}
export function useStars(){
  const raw=useSyncExternalStore(subscribe,()=>{try{return localStorage.getItem(storageKey)||"";}catch{return "";}},()=>"");
  return raw.split(",").filter(v=>/^p_[\w-]{24}$/.test(v));
}
function StarButton({card,stars}:{card:Card;stars:string[]}){
  const active=stars.includes(card.ref);
  const [error,setError]=useState(false);
  return <><button type="button" aria-pressed={active} onClick={()=>{
    try{
      localStorage.setItem(storageKey,(active?stars.filter(v=>v!==card.ref):[card.ref,...stars]).join(","));
      window.dispatchEvent(new Event("cgl-star"));
    }catch{setError(true);}
  }}><Star size={16}/>{active?"Unpin":"Pin player"}</button>{error&&<small>Allow browser storage to pin a player.</small>}</>;
}
const label=(mode:SgtScoreMode)=>mode==="net"?"Nett":"Gross";
function Mode({value,change}:{value:SgtScoreMode;change:(m:SgtScoreMode)=>void}){
  return <div className={s.actions}>{(["net","gross"] as const).map(m=><button type="button" key={m} aria-pressed={value===m} onClick={()=>change(m)}>{label(m)}</button>)}</div>;
}

function Replay({a,b,mode,preview}:{a:Card;b:Card;mode:SgtScoreMode;preview:boolean}){
  const trace=compareCards(a,b,mode);
  const [index,setIndex]=useState(trace.length-1);
  const [playing,setPlaying]=useState(false);
  const [share,setShare]=useState("");
  const current=trace[index];
  useEffect(()=>{
    if(!playing)return;
    const timer=setTimeout(()=>{if(index>=trace.length-2)setPlaying(false);setIndex(i=>Math.min(i+1,trace.length-1));},950);
    return ()=>clearTimeout(timer);
  },[index,playing,trace.length]);
  if(!current)return <p>No comparable scorecards available.</p>;
  const max=Math.max(1,...trace.map(t=>Math.abs(t.diff)));
  const shared=compareCards(a,b,mode);
  const end=shared.at(-1)!;
  const winner=current.diff===0?"Level":`${current.diff<0?a.name:b.name} leads by ${Math.abs(current.diff)}`;
  return <>
    <div className={s.duel}>{[a,b].map(c=><div key={c.ref}><span>{c.name}</span>
      <strong>{totals(c.holes.slice(0,index+1))[mode]}</strong>
      <span>Out {totals(c.holes.slice(0,Math.min(9,index+1)))[mode]} / In {index<9?"–":totals(c.holes.slice(9,index+1))[mode]}</span></div>)}</div>
    <div className={s.chart}>
      <b aria-live="polite">Through {current.hole} · {winner}</b>
      <p>Hole {current.hole}: {current.a} vs {current.b} · {current.change?"Lead changed":"Stroke difference"}</p>
      <div className={s.bars}>{trace.map((h,i)=><button key={h.hole} aria-label={`Hole ${h.hole}, ${h.a} vs ${h.b}, cumulative difference ${h.diff}`}
        aria-current={index===i} onClick={()=>{setPlaying(false);setIndex(i);}}>
        <i style={{height:Math.max(3,42*Math.abs(h.diff)/max)+"%",top:h.diff<0?undefined:"50%",bottom:h.diff<0?"50%":undefined,background:h.diff<0?"#b7ed01":h.diff?"#73dafd":"white"}}/><span>{h.hole}</span></button>)}</div>
      <p>{a.name} ahead above centre · {b.name} below. Final margin: {Math.abs(end.diff)}. Stroke comparison, not match play.</p>
    </div>
    <div className={s.actions}>
      <button aria-label="Previous hole" disabled={!index} onClick={()=>{setPlaying(false);setIndex(index-1);}}><ArrowLeft size={18}/></button>
      <button onClick={()=>{if(index===trace.length-1)setIndex(0);setPlaying(!playing);}}>{playing?<Pause size={16}/>:<Play size={16}/>}{playing?"Pause":"Replay"}</button>
      <button aria-label="Next hole" disabled={index===trace.length-1} onClick={()=>{setPlaying(false);setIndex(index+1);}}><ArrowRight size={18}/></button>
      {!preview&&<button onClick={()=>{
        const url=new URL("/cgl/live",window.location.origin);
        url.search=new URLSearchParams({tour:a.tour,tournament:a.event,player:a.ref,compare:b.ref,mode}).toString();
        setShare(url.href+"#live-board");
      }}><Share2 size={16}/>Share</button>}
    </div>
    {share&&<input aria-label="Public comparison link" readOnly value={share} onFocus={e=>e.target.select()}/>}
  </>;
}

export function RoundSummary({report,preview=false}:{report:RoundReport;preview?:boolean}){
  return <article className={s.box}>
    <header><span>{report.competition} / {report.label}</span><h2>{report.course}</h2><b>{report.player}</b></header>
    <div className={s.body}>
      <div className={s.numbers}>{[report.front,report.back,report.total].map((v,i)=><div key={i}>
        {["Out","In","Total"][i]}<strong>{v.net} nett</strong>{v.gross} gross</div>)}</div>
      <table className={s.card}><tbody>{[0,9].map(i=><tr key={i}><th>{i?"In":"Out"}</th>
        {report.parts.flatMap(p=>p.holes).slice(i,i+9).map((h,k)=><td key={k}><small>{i+k+1}</small><b>{h.net}</b>{h.gross}</td>)}</tr>)}</tbody></table>
      <p>Hole / nett / gross · Par {report.total.par} · Provisional</p>
      {report.insights.map(line=><p key={line}>{line}</p>)}
      <div className={s.actions}>{!preview&&report.parts.map((p,i)=><a key={i} href={cardLink(p)}>Scorecard {report.parts.length>1?i+1:""}</a>)}
        <button onClick={()=>window.print()}><Printer size={16}/>Print result</button></div>
    </div>
  </article>;
}

type Panel="Compare players"|"What do I need?"|"My performance"|"";
export function SeasonOutlook({standings}:{standings:SgtRow[]}){
  const [player,select]=useState(0),[rival,challenge]=useState(-1),[value,setValue]=useState("0"),[week,pick]=useState(0);
  const field=standings.filter(r=>Array.isArray(r.weekly)&&r.division&&r.sgt_username&&!r.pending);
  const me=field[player]??field[0];
  if(!me)return null;
  const peers=field.filter(r=>r!==me&&r.season_id===me.season_id&&r.division===me.division);
  const other=peers[rival]??peers[0];
  const results=sgtRows(me.weekly).map(r=>({week:Number(r.week),points:r.points==null?null:Number(r.points)}));
  const remaining=Array.from({length:10},(_,i)=>i+1).filter(n=>!results.some(r=>r.week===n));
  const target=remaining.includes(week)?week:remaining[0];
  const points=/^\d{1,5}(\.\d{1,2})?$/.test(value)?Number(value):null;
  const scenario=target&&points!==null?seasonScenario(results,target,points):null;
  const base=target?seasonScenario(results,target,0).before.counted.slice(0,7).reduce((a,r)=>a+(r.points??0),0):0;
  const display=(rows:SgtRow[])=>rows.map((r,i)=><option key={i} value={i}>{String(r.sgt_username)} · Grade {String(r.division)}</option>);
  return <section className={s.box}><header><span>Championship · best eight of ten</span><h2>What points do I need?</h2></header>
    <div className={s.body}>
      <div className={s.row}><label>Player<select value={field.indexOf(me)} onChange={e=>{select(+e.target.value);challenge(-1);}}>{display(field)}</select></label>
        {other&&<label>Grade rival<select value={peers.indexOf(other)} onChange={e=>challenge(+e.target.value)}>{display(peers)}</select></label>}</div>
      {target?<div className={s.row}><label>Unscored week<select value={target} onChange={e=>pick(+e.target.value)}>{remaining.map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Hypothetical points<input type="number" min="0" step="any" value={value} onChange={e=>setValue(e.target.value)}/></label></div>:<p>All weeks recorded.</p>}
      {scenario?<div className={s.scenario} aria-live="polite"><span>Projected points · Grade {String(me.division)}</span>
        <h3>{scenario.after.total} pts · Position {1+peers.filter(r=>Number(r.total_points)>scenario.after.total).length}</h3>
        <p>Currently {scenario.before.total}. Dropped weeks: {scenario.after.discarded.filter(r=>!scenario.after.missingWeeks.includes(r.week)).map(r=>r.week+" ("+r.points+" pts)").join(", ")||"None"}.</p>
        {other&&<p>{String(other.sgt_username)}: {Number(other.total_points)} pts. {scenario.before.total>Number(other.total_points)?"Already ahead.":"To draw level, reach "+Math.max(0,Number(other.total_points)-base)+" pts this week. More puts you ahead."}</p>}
      </div>:target?<p>Enter non-negative points.</p>:null}
      <p>Scenario only. Other published totals stay fixed. Tied totals share a place here, before official countback. An unscored week may be closed.</p>
    </div></section>;
}

export function PlayerTools({events,today,initial="",player="",other="",event="",startingMode="net",preview=false}:{
  events:SgtRow[];today:string;initial?:Panel;player?:string;other?:string;event?:string;startingMode?:SgtScoreMode;preview?:boolean;
}){
  const [panel,setPanel]=useState<Panel>(initial);
  const [mode,setMode]=useState(startingMode), [person,choose]=useState(player), [opponent,challenge]=useState(other);
  const [course,pick]=useState(event),[shot,setShot]=useState("0");
  const stars=useStars();
  const cards=seriesCards(events), board=summerSeriesSnapshot(events)[mode];
  const people=[...new Map(cards.map(c=>[c.ref,c])).values()];
  const me=people.find(c=>c.ref===(person||stars[0]))??people.find(c=>c.event===event)??people[0];
  if(!me || (person && !people.some(c=>c.ref===person)))return <p>No completed cards for this selection yet.</p>;
  const mine=cards.filter(c=>c.ref===me.ref);
  const chosen=mine.find(c=>c.event===course)??mine[0];
  const comparing=panel==="Compare players",predict=panel==="What do I need?";
  const rivals=people.filter(c=>c.ref!==me.ref&&(!comparing||cards.some(other=>other.ref===c.ref&&other.event===chosen.event)));
  const suggested=rivalFor(chosen,cards,mode);
  const rival=rivals.find(c=>c.ref===opponent)??suggested??rivals[0];
  const match=cards.find(c=>c.ref===rival?.ref&&c.event===chosen.event);
  const available=summerSwingCourses(events).filter(({id,event:e})=>!mine.some(c=>c.event===id)&&cglSgtEventIsCurrent(e,today));
  const next=available.find(a=>a.id===course)??available[0];
  const projection=next && shot.trim() && /^-?\d{1,2}$/.test(shot) ? projectSummer(cards,me.ref,next.id,Number(shot),mode,rival?.ref):null;
  const own=board.find(r=>r.playerRef===me.ref);
  const pins=board.filter(r=>stars.includes(r.playerRef));
  const best=mine.toSorted((a,b)=>totals(a.holes)[mode]-totals(a.holes).par-totals(b.holes)[mode]+totals(b.holes).par)[0];
  const history=mine.flatMap(a=>{const b=cards.find(c=>c.event===a.event&&c.ref===rival?.ref);
    return b&&compareCards(a,b,mode).length?[totals(a.holes)[mode]-totals(b.holes)[mode]]:[];});
  const options=(list:Card[])=>list.map(c=><option key={c.ref} value={c.ref}>{c.name}{people.filter(p=>p.name===c.name).length>1?" · "+c.ref.slice(-4):""}</option>);
  return <section className={s.box} aria-label="Performance tools">
    <div className={s.tabs}>{(["My performance","Compare players","What do I need?"] as const).map((tab,i)=>{
      const Icon=[ChartNoAxesCombined,Users,Target][i];
      return <button key={tab} aria-expanded={panel===tab} onClick={()=>setPanel(panel===tab?"":tab)}><Icon size={19}/>{i===0?"My stats":tab}</button>;
    })}</div>
    {!!pins.length&&<div className={s.pinned}>{pins.map(p=><button key={p.playerRef} onClick={()=>{choose(p.playerRef);setPanel("My performance");}}>
      <Star size={15}/> {"#"}{p.position} {p.name} · {par(p.total)} {label(mode)}</button>)}</div>}
    {panel&&<div className={s.body}>
      <div className={s.row}><label>Player<select value={me.ref} onChange={e=>{choose(e.target.value);challenge("");}}>{options(people)}</select></label>
        <StarButton card={me} stars={stars}/><Mode value={mode} change={setMode}/></div>
      {(predict||comparing)&&<div className={s.row}>
        {(!predict||next)&&<label>{predict?"Next course":"Course"}<select value={predict?next?.id:chosen.event} onChange={e=>{pick(e.target.value);challenge("");}}>
          {predict?available.map(a=><option key={a.id} value={a.id}>{String(a.event.course_name||a.event.name)}</option>):mine.map(c=><option key={c.event} value={c.event}>{c.course}</option>)}
        </select></label>}
        {!!rival&&<label>Rival<select value={rival.ref} onChange={e=>challenge(e.target.value)}>{options(rivals)}</select></label>}
      </div>}
      {comparing&&(match?<><Replay key={[chosen.event,me.ref,match.ref,mode].join()} a={chosen} b={match} mode={mode} preview={preview}/>
        <p>Head to head · {history.length} shared courses: {history.filter(v=>v<0).length} lower, {history.filter(v=>v===0).length} tied, {history.filter(v=>v>0).length} higher.</p></>:<p>No other complete card for this course yet.</p>)}
      {predict&&(next?<><label>Next {label(mode).toLowerCase()} score to par (0 = even)<input type="number" min="-99" max="99" step="1" value={shot} onChange={e=>setShot(e.target.value)}/></label>
        {projection?<div className={s.scenario} aria-live="polite"><span>Projected · {projection.row.qualified?"Four rounds reached":"Not yet qualified"}</span>
          <h3>{"#"}{projection.row.position} · {par(projection.row.total)}{" "}{label(mode)}</h3>
          <p>From {par(projection.current.total)}. {projection.replaced?`Replaces ${par(projection.replaced.value)} on ${mine.find(c=>c.event===projection.replaced?.id)?.course}.`:projection.counts?"This score counts.":"Your best four stay unchanged."}</p>
          {projection.target&&<p>{projection.needed===null?"Already ahead of "+projection.target.name+" on your counting four.":`Shoot ${par(projection.needed)} to tie ${projection.target.name}, ${par(projection.needed-1)} to pass.`}</p>}
        </div>:<p>Enter a whole number relative to par.</p>}
        <p>Scenario only. Everyone else’s current score stays fixed. Your lowest four scores count, with equal totals sharing a position.</p>
      </>:<p>No unplayed courses currently open.</p>)}
      {!predict&&!comparing&&<>
        <div className={s.numbers}><div>Overall<strong>{"#"}{own?.position}</strong>{par(own?.total??null)} {label(mode)}</div>
        <div>Played<strong>{mine.length}</strong>{own?.qualified?"Qualified":"Need "+(4-mine.length)+" more"}</div>
        <div>Best<strong>{par(totals(best.holes)[mode]-totals(best.holes).par)}</strong>{best.course}</div></div>
        {mine.map(c=>{
          const score=totals(c.holes), field=cards.filter(v=>v.event===c.event), delta=score[mode]-score.par;
          const mean=field.reduce((sum,v)=>sum+totals(v.holes)[mode]-totals(v.holes).par,0)/field.length;
          return <div key={c.event} className={s.line}><b>{c.course} · {par(delta)}</b> {own?.counting.some(r=>r.id===c.event)?"Counts":"Dropped"}
            <p>{field.length>1?`Field mean ${mean>0?"+":""}${mean.toFixed(1)} to par (${field.length} cards) · ${Math.abs(mean-delta).toFixed(1)} ${delta<=mean?"below":"above"} average.`:"No comparison yet."}</p>
            {!preview&&<a href={cardLink(c)}>Open scorecard</a>}</div>;
        })}
        {suggested&&<button onClick={()=>{challenge(suggested.ref);pick(chosen.event);setPanel("Compare players");}}><Flag size={16}/>Compare with {suggested.name}</button>}
        <p>Open courses left: {available.map(a=>String(a.event.course_name||a.event.name)).join(", ")||"None"}</p>
      </>}
    </div>}
  </section>;
}
