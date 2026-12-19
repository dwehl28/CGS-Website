"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CGL_WEEKLY_SECTIONS, weeklyOptions, type WeeklyOptions } from "@/lib/cgl-weekly";
import { CGL_SUMMER_SWING_HOSTS } from "@/lib/cgl-summer-swing";
import { date, row, rows, str, type CglRow } from "./cgl-ui";
import s from "./Cgl2027.module.css";

export default function CglWeeklyAdmin({ token }: { token: string }) {
  const [selection, setSelection] = useState({ player: "", week: "" });
  const [data, setData] = useState<CglRow>({});
  const [options, setOptions] = useState<WeeklyOptions>(weeklyOptions(null));
  const [enabled, setEnabled] = useState(false);
  const [width, setWidth] = useState(624);
  const [version, refresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [sendPlan, setSendPlan] = useState<CglRow>({});
  const [approveBatch, setApproveBatch] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({competition:"summer-swing"});
    if (selection.player) query.set("player",selection.player);
    if (selection.week) query.set("week",selection.week);
    void fetch(`/api/cgl/admin/weekly-email?${query}`,{
      cache:"no-store", signal:controller.signal,
      headers:token ? {Authorization:`Bearer ${token}`} : {},
    }).then(async (response) => {
      if (!response.ok) throw new Error(response.status === 404 ? "No verified report exists for this edition." : "The preview is unavailable.");
      const next = row(await response.json());
      if (controller.signal.aborted) return;
      setData(next);
      setOptions(weeklyOptions(row(next.settings).options));
      setEnabled(row(next.settings).enabled === true);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setData({});
        setNotice(error instanceof Error ? error.message : "The weekly preview is unavailable.");
      }
    });
    return () => controller.abort();
  }, [selection, token, version]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/cgl/admin/weekly-email",{
        method:"POST",headers:{"Content-Type":"application/json", ...(token ? {Authorization:`Bearer ${token}`} : {})},
        body:JSON.stringify({...options,enabled}),
      });
      if (!response.ok) throw new Error("Settings could not be saved. Check the database installation and sending approval.");
      setNotice("Saved. Published historical editions were not changed.");
      refresh((value) => value + 1);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Settings could not be saved.");
    } finally { setSaving(false); }
  }

  async function sendTest() {
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/cgl/admin/weekly-email",{
        method:"POST", headers:{"Content-Type":"application/json",...(token ? {Authorization:`Bearer ${token}`} : {})},
        body:JSON.stringify({ action:"test", player:data.selected }),
      });
      setNotice(response.ok ? "The provider accepted the single test. Inbox delivery is not yet confirmed." : "Test sending was not confirmed. Check the approval and provider log before retrying.");
    } catch { setNotice("Test sending was not confirmed. Check the provider log before retrying."); }
    finally {setSaving(false);}
  }

  async function retry(player: string) {
    setSaving(true);
    try {
      const response = await fetch("/api/cgl/admin/weekly-email",{
        method:"POST",headers:{"Content-Type":"application/json",...(token ? {Authorization:`Bearer ${token}`} : {})},
        body:JSON.stringify({action:"retry",player,week:row(data.issue).start}),
      });
      setNotice(response.ok ? "Queued within the current issue's window. No new duplicate send was created." : "This delivery is not eligible for an automatic retry.");
      if (response.ok) refresh((value) => value + 1);
    } catch { setNotice("The retry was not confirmed."); }
    finally {setSaving(false);}
  }

  async function oneOff(send: boolean) {
    if (send && !approveBatch) return;
    setSaving(true);
    setNotice("");
    setApproveBatch(false);
    try {
      const post = async (payload: CglRow) => {
        const response = await fetch("/api/cgl/admin/weekly-email", {
          method:"POST", headers:{"Content-Type":"application/json",...(token ? {Authorization:`Bearer ${token}`} : {})},
          body:JSON.stringify(payload),
        });
        if (!response.ok) throw new Error("The one-off delivery could not be confirmed.");
        return row(await response.json());
      };
      if (!send) {
        const plan = await post({action:"review_one_off"});
        setSendPlan(plan.status === "review" ? plan : {});
        setNotice(plan.status === "review" ? "Review the recipient totals and preview before sending." :
          plan.status === "not_configured" ? "One-off sending requires the production sender and delivery ledger." : "No current audience is ready.");
        return;
      }
      let accepted = 0, failed = 0;
      const limit = Math.ceil(Number(sendPlan.pending) / 8);
      for (let n = 0; n < limit; n++) {
        const outcome = await post({action:"send_one_off",approved:true,week:sendPlan.week,expires:sendPlan.expires,token:sendPlan.token});
        if (outcome.status === "complete") break;
        if (outcome.status !== "processed") throw new Error(`Stopped after ${accepted} accepted. The current audience or edition changed; review it again.`);
        accepted += Number(outcome.sent);
        failed += Number(outcome.failed);
        setNotice(`${accepted} accepted by Resend so far. ${failed} need review.`);
        if (outcome.remaining === 0) break;
      }
      setNotice(`One-off send: ${accepted} accepted by Resend; ${failed} need review. Automatic sending was not changed.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Delivery was not confirmed. Check the ledger before retrying.");
    } finally {
      if (send) { setSendPlan({}); refresh((value) => value + 1); }
      setSaving(false);
    }
  }

  const draft = row(data.draft), players = rows(data.players), settings = row(data.settings);
  const issue = row(data.issue), audience = row(data.audience), completeness = row(data.completeness);
  return <section className={`${s.panel} ${s.weeklyControls}`} aria-label="The CGL Weekly">
    <h3>The CGL Weekly</h3>
    <p><strong>{data.status === "enabled" ? "Automatic sending is enabled." : "Automatic sending is off."}</strong>{" "}
      {settings.installed === false ? "Preview only. The newsletter migration is not installed in this environment." : ""}
      {data.archived === true ? " You are viewing a frozen edition." : ""}</p>
    {notice && <p role="status">{notice}</p>}
    {players.length > 0 ? <>
      <label>Competition <select aria-label="Competition"><option value="summer-swing">Summer Swing pilot</option></select></label>{" "}
      <label>Reporting week <select value={selection.week} onChange={(event) => {setNotice("");setSelection({player:selection.player,week:event.target.value});}}>
        <option value="">Latest completed week</option>
        {(Array.isArray(data.weeks) ? data.weeks : []).map((week) => <option key={String(week)} value={String(week)}>{date(String(week))}</option>)}
      </select></label>{" "}
      <label>Player <select value={selection.player || str(data.selected,"")} onChange={(event) => {setNotice("");setSelection({...selection,player:event.target.value});}}>
        {players.map((player) => <option key={str(player.ref)} value={str(player.ref)}>{str(player.name)}{player.hasCard ? "" : " (no standard scorecard)"}</option>)}
      </select></label>
      <p>Week {str(issue.week)} · SGT source checked {date(data.synced,true)} (Brisbane).
        {" "}Private setup numbers are not shown in this preview.</p>
      <p>{audience.matched === undefined ? "Recipient coverage cannot be verified." : `${str(audience.matched)} of ${str(audience.registered)} registered SGT entrants match a usable contact.`}</p>
      <details open>
        <summary>Data completeness for the selected player</summary>
        <p><strong>{completeness.blocked ? "Delivery blocked for this player" : "Review before delivery"}</strong>
          {" | "}{completeness.setupReady ? "GSPro setup number verified (not shown)" : "GSPro setup number not cleared"}
          {" | "}{completeness.hasPerformance ? "Completed scorecards available" : "No completed scorecard yet"}</p>
        {Array.isArray(completeness.issues) && <ul>
          {completeness.issues.map((item) => <li key={String(item)}>{String(item)}</li>)}
        </ul>}
        <p>Use CGL Members and the existing SGT verification workflow to resolve account or handicap issues. Optional missing stats do not block delivery.</p>
      </details>
      <details>
        <summary>Review recipient matches and delivery</summary>
        <ul>{players.map((player) => <li key={str(player.ref)}>{str(player.name)}: {player.matched ? "matched" : "not in eligible contact roster"}</li>)}</ul>
        {rows(data.delivery).length > 0 && <ul>{rows(data.delivery).map((item) => <li key={str(item.player_ref)}>
          {str(players.find((p) => p.ref === item.player_ref)?.name,"Player")}: {str(item.state)} · {str(item.attempts)} attempts{item.failure_code ? ` · ${str(item.failure_code)}` : ""}
          {data.status === "enabled" && item.state === "failed" && Number(item.attempts) < 3 &&
            /^resend_(400|401|403|422|429)$/.test(str(item.failure_code)) && <button type="button" disabled={saving} onClick={()=>void retry(str(item.player_ref))}>Queue retry</button>}
        </li>)}</ul>}
      </details>
      {draft.html ? <>
        <p><strong>Subject:</strong> {str(draft.subject)}</p>
        <button type="button" aria-pressed={width===624} onClick={() => setWidth(624)}>Desktop preview</button>{" "}
        <button type="button" aria-pressed={width===390} onClick={() => setWidth(390)}>Mobile preview</button>
        {data.testReady === true && !selection.week && <button type="button" disabled={saving || completeness.blocked === true} onClick={() => void sendTest()}>Send to approved test inbox</button>}
        <iframe title="The CGL Weekly email preview" srcDoc={str(draft.html)} sandbox="" width={width} height="640" style={{display:"block",maxWidth:"100%",marginTop:12,border:0}} />
        <details><summary>Plain-text email</summary><pre style={{whiteSpace:"pre-wrap"}}>{str(draft.text)}</pre></details>
      </> : <p>Select a matched player to preview the edition.</p>}
      <details>
        <summary>Send the latest edition once</summary>
        <p>One-off delivery uses the existing ledger. It never enables the Monday schedule or resends a previously attempted recipient.</p>
        <button type="button" disabled={saving} onClick={()=>void oneOff(false)}>Review one-off audience</button>
        {sendPlan.status === "review" && <>
          <p>{str(sendPlan.pending)} ready to send; {str(sendPlan.excluded)} excluded; {Number(sendPlan.eligible) - Number(sendPlan.pending)} already attempted for the edition starting {date(sendPlan.week)}.</p>
          <label><input type="checkbox" checked={approveBatch} onChange={(event)=>setApproveBatch(event.target.checked)} /> Send this edition to the reviewed recipients only</label>
          <button type="button" disabled={saving || !approveBatch || Number(sendPlan.pending) === 0} onClick={()=>void oneOff(true)}>Send once</button>
        </>}
      </details>
      <details>
        <summary>Manage the next issue</summary>
        <form onSubmit={save}>
          <p><label>Monday send time (Brisbane) <input type="time" min="00:00" max="22:55" step="300" value={options.sendAt}
            onChange={(event) => setOptions({...options,sendAt:event.target.value})}/></label></p>
          <p><label>Facility spotlight <select value={options.facility} onChange={(event) => setOptions({...options,facility:event.target.value})}>
            <option value="rotate">Rotate confirmed host venues</option><option value="omit">Omit this section</option>
            {CGL_SUMMER_SWING_HOSTS.map((host) => <option key={host.id} value={host.id}>{host.name}</option>)}
          </select></label></p>
          <p><label>League announcement <textarea rows={2} maxLength={480} value={options.announcement} onChange={(event) => setOptions({...options,announcement:event.target.value})}/></label></p>
          <fieldset><legend>Include in new issues</legend>{CGL_WEEKLY_SECTIONS.map((key) => <label key={key} style={{display:"block"}}>
            <input type="checkbox" checked={!options.hidden.includes(key)} onChange={(event) => setOptions({...options,
              hidden:event.target.checked ? options.hidden.filter((item)=>item!==key) : [...options.hidden,key]})}/> {key}
          </label>)}</fieldset>
          <p><label><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}/> Approve automatic delivery for this competition</label></p>
          <p>Automatic delivery also requires a separate production approval. Controlled tests use the approved test inbox only.</p>
          <button type="submit" disabled={saving || settings.installed !== true}>{saving ? "Saving..." : "Save newsletter settings"}</button>
        </form>
      </details>
    </> : <p>Loading the latest verified Summer Swing edition.</p>}
  </section>;
}
