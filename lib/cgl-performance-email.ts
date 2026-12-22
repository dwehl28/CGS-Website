
import { cardLink, type RoundReport } from "./cgl-performance";
import { formatSgtToPar, sgtProfileHref } from "./cgl-sgt-live";

const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const stamp=(at:string)=>new Date(at).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"medium",timeStyle:"short"})+" AEST";

export function renderRoundReport(report:RoundReport, preferences:string|null, origin="https://crossodoggolf.com", kind="original", sgtUsername?:string) {
  const {parts,course,total,front,back,coaching}=report;
  const insights=report.insights.filter(line=>!coaching || !/^Hole \d+ cost /.test(line));
  const nett=`${total.net} (${formatSgtToPar(total.nettToPar)})`;
  const gross=`${total.gross} (${formatSgtToPar(total.grossToPar)})`;
  const title=kind==="correction"?"Corrected round report":kind==="resend"?"Round report copy":"Your round report";
  const subject=`${kind==="original"?"Your CGL round report":title} | ${course} | Nett ${nett}`.replace(/[\r\n]/g," ");
  const intro=`Hi ${report.player}, here’s how you went.`;
  const status=`Provisional · ${stamp(report.at)}. Awards and credits subject to review.`;
  const links=[...parts.map((part,i)=>[parts.length===1?"View scorecard":`View card ${i+1}`,origin+cardLink(part)]),
    ["Performance centre",origin+sgtProfileHref(parts[0].ref)],...(preferences?[["Manage round reports",preferences]]:[]),["Get help",origin+"/contact"]];
  const splits=[["Nine","Par","Gross","Nett"],...[front,back,total].map((r,i)=>[i===2?"Total":parts.length===2?["A","B"][i]:["Out","In"][i],String(r.par),String(r.gross),String(r.net)])];
  const times=parts.flatMap(c=>[c.played?`${c.course} · ${stamp(c.played)}`:"",c.handicap!==null?`Playing handicap: ${c.handicap}`:""].filter(Boolean));
  if (sgtUsername) times.unshift("SGT username: "+sgtUsername);
  if (!preferences) times.push("One-off report requested for this scorecard. No subscription was created.");
  const text=[title,report.competition,report.label,course,intro,...times,`Nett ${nett} | Gross ${gross} | Par ${total.par}`,
    ...splits.map(s=>s.join(" / ")),...(coaching?[coaching.heading,coaching.focus,coaching.evidence,coaching.drill,coaching.goal]:[]),
    ...insights,status,...links.map(l=>l.join(": "))].join("\n\n");
  const html=`<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="background:#edf1f5;margin:0;color:#05234a;font:16px/1.45 Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">Gross ${gross} · Out ${front.net}, in ${back.net} nett · Your highlights and next target.</div>
<table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#fff;overflow-wrap:anywhere">
<tr><td style="padding:20px 22px 14px"><img src="${origin}/cgl/cgl-logo-official.jpg" alt="CGL" width="108" style="display:block"><b style="font-size:13px;letter-spacing:1px">CROSSODOG GOLF LEAGUE</b></td></tr>
<tr><td bgcolor="#06244b" style="padding:24px;color:#fff;border-bottom:6px solid #b9eb00">
<strong style="color:#cbff29;font-size:14px;letter-spacing:1px">${esc(title.toUpperCase())}</strong>
<h1 style="font-size:30px;line-height:1.1;margin:10px 0">${esc(course)}</h1>${esc(report.competition)} · ${esc(report.label)}
<table role="presentation" width="100%" style="color:white;margin-top:20px;table-layout:fixed"><tr><td>Nett<br><strong style="font-size:27px;color:#caff22">${nett}</strong></td><td>Gross<br><strong style="font-size:24px">${gross}</strong></td></tr></table></td></tr>
<tr><td style="padding:20px 22px"><strong>${esc(intro)}</strong>${times.map(t=>`<p style="font-size:14px">${esc(t)}</p>`).join("")}
<table width="100%" cellspacing="0" style="background:#f1f5fa;text-align:center">${splits.map((r,i)=>`<tr>${r.map((v,j)=>`<td style="padding:9px 3px;font-weight:${i===0||i===3||j===3?700:400};background:${j===3?"#ddfa84":"#f1f5fa"}">${v}</td>`).join("")}</tr>`).join("")}</table>
${coaching?`<div style="margin-top:20px;background:#06244b;color:#fff;border-left:5px solid #b9eb00;padding:18px">
<strong style="font-size:14px;letter-spacing:1px;color:#caff22">${esc(coaching.heading.toUpperCase())}</strong>
<h2 style="font-size:21px;color:#fff;margin:6px 0">${esc(coaching.focus)}</h2>
<p style="margin:6px 0">${esc(coaching.evidence)}</p>
<p style="margin:12px 0"><b>Try this:</b> ${esc(coaching.drill)}</p>
<strong style="color:#caff22">${esc(coaching.goal)}</strong></div>`:""}
<h2 style="font-size:21px;margin:20px 0 8px">Inside the round</h2>
${insights.map(s=>`<p style="margin:0;padding:10px 0;border-bottom:1px solid #d4dee8">${esc(s)}</p>`).join("")}
<p style="font-size:14px;color:#334e68">${esc(status)}</p>
${preferences?'<p style="font-size:14px;color:#334e68">Sent for your completed CGL round. You can stop round reports below without changing The CGL Weekly.</p>':""}
${links.map(([label,url],i)=>`<a href="${esc(url)}" style="display:block;text-align:center;margin:8px 0;padding:11px 4px;font-weight:bold;${i===0?"background:#bbed09;color:#04234a":i<links.length-2?"background:#05234a;color:#fff":"color:#05234a"}">${label}</a>`).join("")}</td></tr></table></body></html>`;
  return {html,text,subject};
}
