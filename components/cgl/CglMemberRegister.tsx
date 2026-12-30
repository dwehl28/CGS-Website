"use client";

import { useState, type FormEvent } from "react";
import { CGL_SEASON_ONE_CREDITS } from "@/lib/cgl-season-one";
import { date, memberRoster, membershipDirectory, row, rows, str, type CglRow, type CglSnapshot } from "./cgl-ui";
import s from "./Cgl2027.module.css";
import a from "./CglOperations.module.css";

type Member = ReturnType<typeof memberRoster>[number];
type Props = {
  data: CglSnapshot;
  credits: boolean;
  busy: boolean;
  send: (action: string, payload: CglRow) => Promise<boolean>;
  select: (id: string) => void;
  exportCsv: (items: CglRow[], name: string) => void;
};

function Adjustment({ member, busy, send }: Pick<Props, "busy" | "send"> & { member: Member }) {
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState(1);
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState("");
  const delta = direction * Number(amount);
  const valid = Number.isSafeInteger(delta) && delta !== 0 && Math.abs(delta) <= 100000;
  const after = member.credits + delta;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid || after < 0 || reason.trim().length < 5) return;
    if (!window.confirm(`Change ${member.name}'s balance from ${member.credits} to ${after} credits?\n${reason.trim()}`)) return;
    const ok = await send("adjust_credits", {
      memberId: member.id, amount: delta, reason: reason.trim(), requestKey: key,
    });
    if (ok) {
      setKey(crypto.randomUUID());
      setAmount("");
      setReason("");
      setMessage("Adjustment saved.");
    } else {
      setMessage("Not confirmed. Refresh the balance before making a different adjustment.");
    }
  }
  return <form onSubmit={submit} className={a.adjust}>
    <label className={s.field}>Action
      <select value={direction} disabled={busy} onChange={e => setDirection(Number(e.target.value))}>
        <option value={1}>Add credits</option><option value={-1}>Deduct credits</option>
      </select>
    </label>
    <label className={s.field}>Credits
      <input type="number" min={1} max={100000} step={1} required value={amount} disabled={busy}
        onChange={e => { setAmount(e.target.value); setMessage(""); }} />
    </label>
    <label className={s.field}>Reason for the ledger
      <input required minLength={5} maxLength={1000} value={reason} disabled={busy}
        onChange={e => setReason(e.target.value)} />
    </label>
    <button className={s.primary} disabled={busy || !valid || after < 0 || reason.trim().length < 5}>
      {busy ? "Saving..." : "Review change"}
    </button>
    <span role="status">{message || (valid && (after < 0 ? "Not enough available credits." :
      `Balance: ${member.credits} to ${after} credits`))}</span>
  </form>;
}

export default function CglMemberRegister({ data, credits, busy, send, select, exportCsv }: Props) {
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState("");
  const people = memberRoster(data);
  const directory = membershipDirectory(data);
  const agreements = directory.filter(entry => entry.member_id === opened);
  const matches = people.filter(item => [item.name, item.email, item.membership, item.sgt, item.status]
    .some(label => label.toLowerCase().includes(query.trim().toLowerCase())));
  const names = new Map(people.map(item => [item.id, item.name]));
  const history = (credits ? rows(data.credit_transactions) : [])
    .filter(item => names.has(str(item.member_id)))
    .sort((x,y) => Date.parse(str(y.created_at)) - Date.parse(str(x.created_at)))
    .map(item => ({ member_id: item.member_id, player: names.get(str(item.member_id)), date: date(item.created_at,true),
      action: str(item.kind), amount: str(item.amount), reason: str(item.reason) }));
  const transactions = history.filter(item => item.member_id === opened);
  const settings = row(row(data.settings_map).rewards);
  return <section className={s.vertical} aria-label={credits ? "Credit balances" : "Members"}>
    {credits && <div className={a.rules}>
      <div><strong>{people.reduce((sum,item) => sum + item.credits, 0)} available</strong>
        <span>{people.reduce((sum,item) => sum + item.expiring, 0)} expire within 30 days</span></div>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead><tr><th>Round prizes</th><th>Nett</th><th>Gross</th><th>CTP</th></tr></thead>
          <tbody>{(["full","casual"] as const).map(type => {
            const amounts = CGL_SEASON_ONE_CREDITS[type];
            return <tr key={type}><th>{type === "full" ? "Full" : "Casual"}</th>
              <td>{amounts.net}</td><td>{amounts.gross}</td><td>{amounts.ctp}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p>Publishing verified championship results awards one prize per player, in order: nett, gross, then CTP.
        Qualifiers do not earn credits. Credits expire after {str(settings.credit_expiry_months,"18")} months.</p>
      {row(row(data.settings_map).points).approved !== true &&
        <p className={s.notice}>The championship points table is not approved yet. This blocks final publication, not manual credits.</p>}
    </div>}
    <div className={a.toolbar}>
      <label className={s.field}>Find a member
        <input type="search" value={query} placeholder="Name, email, SGT or plan" onChange={e => setQuery(e.target.value)} />
      </label>
      <button type="button" className={s.smallButton} disabled={!people.length}
        onClick={() => exportCsv(people, credits ? "balances" : "members")}>Export {credits ? "balances" : "members"}</button>
      <button type="button" className={s.smallButton} disabled={!(credits ? history : directory).length}
        onClick={() => exportCsv(credits ? history : directory, credits ? "ledger" : "memberships")}>
        Export {credits ? "ledger" : "plan history"}
      </button>
    </div>
    <div className={a.roster}>
      {!matches.length && <p>{people.length ? "No members match your search." : "No members yet."}</p>}
      {matches.map(person => <div key={person.id}>
        <button type="button" className={a.person} aria-expanded={opened === person.id}
          onClick={() => setOpened(opened === person.id ? "" : person.id)}>
          <span><b>{person.name}</b><small>{person.email}</small></span>
          <span><b>{person.membership}</b><small>{person.status}</small></span>
          <span><b>{person.credits} credits</b><small>{credits ? person.credits ? "Next expiry: " + person.next_expiry : "No expiry" : "SGT: " + person.sgt}</small></span>
          <span>{opened === person.id ? "Close" : credits ? "Adjust / history" : "Details"}</span>
        </button>
        {opened === person.id && <div className={a.detail}>
          {credits ? <>
            <Adjustment member={person} send={send} busy={busy} />
            <h3>Credit history</h3>
            {transactions.length === 0 && <p>No credit activity yet.</p>}
            {transactions.map((item,i) => <p key={i}><strong>{item.amount} &middot; {item.action}</strong> | {item.date} | {item.reason}</p>)}
          </> : <>
            {agreements.map(item => <p key={item.id}>
              <strong>{item.membership} &middot; {item.status}</strong>
              {item.plan_price !== "-" && " | " + item.plan_price}
              {item.season !== str(null) && " | " + item.season}
              {item.paid_through !== "-" && " | Paid through " + item.paid_through}
              {item.next_billing !== "-" && " | Next billing " + item.next_billing}
            </p>)}
            <p>Entered SGT: {agreements[0]?.submitted_SGT} | Verified SGT: {agreements[0]?.verified_SGT}</p>
            <button type="button" className={s.smallButton} onClick={() => select(person.id)}>Edit player details</button>
          </>}
        </div>}
      </div>)}
    </div>
  </section>;
}
