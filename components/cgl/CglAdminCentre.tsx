"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import ClubhouseAdminLogin from "@/components/ClubhouseAdminLogin";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { CGL_ROUND_EMAIL_EXAMPLE, CGL_ROUND_EMAIL_SCHEDULE, renderCglRoundEmail } from "@/lib/cgl-round-email";
import { financialScenario, CGL_DEFAULT_PLANS } from "@/lib/cgl-engine";
import { CGL_CASH_PRIZE_CENTS, CGL_QUALIFIER_SGT_EVENTS, CGL_QUALIFIER_SGT_LISTED_SETTINGS, CGL_SEASON_ONE_RULES } from "@/lib/cgl-season-one";
import { CglHeading, CglEmpty } from "./CglPublicExperience";
import CglWeeklyAdmin from "./CglWeeklyAdmin";
import CglMemberRegister from "./CglMemberRegister";
import a from "./CglOperations.module.css";
import ReportAdmin from "./CglReportAdmin";
import {
  aud,
  date,
  memberRoster,
  num,
  row,
  rows,
  str,
  type CglRow,
  type CglSnapshot,
} from "./cgl-ui";
import s from "./Cgl2027.module.css";

type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "datetime"
    | "select"
    | "json"
    | "checkbox"
    | "hidden"
    | "textarea";
  options?: { value: string; label: string }[];
  required?: boolean;
  initial?: string | number | boolean;
  help?: string;
};
type Send = (action: string, payload: CglRow) => Promise<boolean>;
const options = (values: string[]) =>
  values.map((value) => ({ value, label: value.replaceAll("_", " ") }));
function toLocalInput(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
    return "";
  return new Date(Date.parse(value) + 10 * 3600000).toISOString().slice(0, 19);
}
function OperationForm({
  title,
  description,
  action,
  fields,
  send,
  record,
  busy,
  label = "Save",
  envelope = true,
  settingKey,
}: {
  title: string;
  description?: string;
  action: string;
  fields: Field[];
  send: Send;
  record?: CglRow;
  busy: boolean;
  label?: string;
  envelope?: boolean;
  settingKey?: string;
}) {
  const [error, setError] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const task = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (task.current?.open) task.current.scrollIntoView({block:"nearest"});
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const f = new FormData(event.currentTarget);
      const payload: CglRow = {};
      for (const field of fields) {
        const value = f.get(field.key);
        if (field.type === "checkbox") payload[field.key] = value === "on";
        else if (field.type === "number")
          payload[field.key] = value === "" ? undefined : Number(value);
        else if (field.type === "json")
          payload[field.key] = JSON.parse(String(value || "{}"));
        else if (field.type === "datetime")
          payload[field.key] = value
            ? new Date(`${String(value).length === 16 ? `${value}:00` : value}+10:00`).toISOString()
            : null;
        else payload[field.key] = value === "" ? undefined : value;
      }
      if (record?.id) payload.id = record.id;
      if (record?.code) payload.code = record.code;
      const completed = await send(
        action,
        envelope
          ? {
              record: settingKey
                ? { key: settingKey, value: { ...record, ...payload } }
                : payload,
              reason: f.get("reason"),
            }
          : {
              ...payload,
              reason: f.get("reason"),
              requestKey,
            },
      );
      if (completed) setRequestKey(crypto.randomUUID());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please check the form.");
    }
  }
  return (
    <details ref={task} className={a.task} open={Boolean(record?.id || record?.code || fields.some(field => field.key === "id" && field.initial)) || undefined}>
      <summary>{title}</summary>
      <form className={s.panel} onSubmit={submit}>
      {description ? <p style={{ marginBottom: 20 }}>{description}</p> : null}
      <div className={s.formGrid}>
        {fields.map((field) => {
          const value = record?.[field.key] ?? field.initial ?? "";
          if (field.type === "hidden") return <input key={field.key} name={field.key} type="hidden" value={String(value)} />;
          return (
            <label
              key={field.key}
              className={`${s.field} ${field.type === "json" || field.type === "textarea" ? s.full : ""}`}
            >
              {field.label}
              {field.type === "select" ? (
                <select
                  name={field.key}
                  required={field.required}
                  defaultValue={String(value)}
                >
                  <option value="">Select…</option>
                  {field.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "checkbox" ? (
                <input
                  type="checkbox"
                  name={field.key}
                  defaultChecked={!!value}
                  style={{ minHeight: 20, width: 20 }}
                />
              ) : field.type === "json" || field.type === "textarea" ? (
                <textarea
                  name={field.key}
                  required={field.required}
                  rows={field.type === "json" ? 5 : 3}
                  className={field.type === "json" ? s.jsonInput : undefined}
                  defaultValue={
                    field.type === "json"
                      ? typeof value === "string"
                        ? value
                        : JSON.stringify(value, null, 2)
                      : String(value)
                  }
                  spellCheck={false}
                />
              ) : (
                <input
                  name={field.key}
                  type={
                    field.type === "datetime"
                      ? "datetime-local"
                      : (field.type ?? "text")
                  }
                  required={field.required}
                  defaultValue={
                    field.type === "datetime"
                      ? toLocalInput(value)
                      : String(value)
                  }
                  step={field.type === "number" ? "any" : field.type === "datetime" ? 1 : undefined}
                />
              )}{" "}
              {field.help ? <small>{field.help}</small> : null}
            </label>
          );
        })}
        <label className={`${s.field} ${s.full}`}>
          Reason for this change
          <input
            name="reason"
            required
            minLength={5}
            maxLength={1000}
            placeholder="Record the decision for the audit log"
          />
        </label>
      </div>
      {error ? (
        <div role="alert" className={`${s.notice} ${s.error}`}>
          {error}
        </div>
      ) : null}
      <div className={s.actions}>
        <button disabled={busy} className={s.primary}>
          {busy ? "Saving…" : label}
          <ArrowRight size={13} />
        </button>
      </div>
      </form>
    </details>
  );
}
function RecordList({
  items,
  columns,
  onSelect,
}: {
  items: CglRow[];
  columns: string[];
  onSelect?: (r: CglRow) => void;
}) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(200);
  const filtered = items.filter((r) =>
    columns.some((c) =>
      str(r[c], "").toLowerCase().includes(search.toLowerCase()),
    ),
  );
  return (
    <>
      {items.length > 4 && <label className={s.field} style={{ maxWidth: 380, marginBottom: 17 }}>
        Search records
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a record"
        />
      </label>}
      {filtered.length ? (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th scope="col" key={c}>
                    {c.replaceAll("_", " ")}
                  </th>
                ))}
                {onSelect ? <th scope="col">Manage</th> : null}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((r, i) => (
                <tr key={str(r.id ?? r.code, String(i))}>
                  {columns.map((c) => (
                    <td key={c}>{typeof r[c] === "boolean" ? r[c] ? "Yes" : "No" : c.endsWith("_at") && r[c] ? date(r[c], true) : str(r[c])}</td>
                  ))}
                  {onSelect ? (
                    <td>
                      <button
                        className={s.smallButton}
                        onClick={() => onSelect(r)}
                      >
                        Open
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > limit && <button type="button" className={s.smallButton}
            onClick={() => setLimit(limit + 200)}>Show more records</button>}
        </div>
      ) : (
        <p className={s.fine}>{items.length ? "No matches." : "No records yet."}</p>
      )}
    </>
  );
}

function PublishBlock({
  weeks,
  send,
  busy,
}: {
  weeks: CglRow[];
  send: Send;
  busy: boolean;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await send("publish_block", {
      weekIds: data.getAll("week"),
      reason: data.get("reason"),
    });
  }
  return (
    <form className={s.panel} onSubmit={submit}>
      <h3>Release a block of rounds</h3>
      <p>
        Select the fixtures to publish together. Their configured opening times
        and deadlines still apply.
      </p>
      <div className={s.vertical} style={{ marginTop: 18 }}>
        {weeks
          .filter((w) => w.status !== "locked" && !w.results_published)
          .map((w) => (
            <label
              key={str(w.id)}
              style={{ display: "flex", gap: 10, fontSize: "0.9375rem" }}
            >
              <input type="checkbox" name="week" value={str(w.id)} />
              {str(w.name)} · {str(w.status)}
            </label>
          ))}
        <label className={s.field}>
          Reason
          <input name="reason" required minLength={5} />
        </label>
        <button className={s.primary} disabled={busy || !weeks.length}>
          Publish selected fixtures
          <ArrowRight size={13} />
        </button>
      </div>
    </form>
  );
}
function exportCsv(items: CglRow[], name: string) {
  const columns = [...new Set(items.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    let value = typeof v === "object" ? JSON.stringify(v) : str(v, "");
    if (/^[=+\-@]/.test(value)) value = `'${value}`;
    return `"${value.replaceAll('"', '""')}"`;
  };
  const blob = new Blob(
    [
      [
        columns.map(cell).join(","),
        ...items.map((r) => columns.map((c) => cell(r[c])).join(",")),
      ].join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cgl-${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
const groups = [
  ["Overview"],
  ["Members"],
  ["Hidden Gems", "Fixtures", "SGT sync"],
  ["Results"],
  ["Credits", "Rewards shop", "Prizes", "Gifts"],
  ["Finance", "Messages", "Settings", "Audit log"],
];
const guidance: Record<string, string> = {
  Members: "See current plans and balances. Open a player for past purchases or handicap changes.",
  "Hidden Gems": "Choose a round to check its SGT link, enrol players or review scores.",
  Fixtures: "Edit play windows or publish verified rounds. Times are Brisbane local time.",
  "SGT sync": "Check the last update or refresh the official club data.",
  Results: "Import scores, verify each result and calculate points before publishing.",
  Credits: "Check balances or open a player to add or deduct credits and see their history.",
  "Rewards shop": "Set prices in credits, manage stock and fill player orders.",
  Prizes: "Check winners and record fulfilment. Weekly credits are issued with final results.",
  Gifts: "Manage seasonal gifts, allocations and pickup.",
  Finance: "Check confirmed payments and troubleshoot Square.",
  Messages: "Review scheduled emails or send a private clubhouse notice.",
  Settings: "Change pricing, policies or competition rules only when needed.",
  "Audit log": "Find out who changed a record and why.",
};


function SeasonOneOperations({ data, busy, send }: { data: CglSnapshot; busy: boolean; send: Send }) {
  const season = rows(data.seasons).find((item) => row(item.config).regulation === CGL_SEASON_ONE_RULES);
  const [chosen, setChosen] = useState("");
  const [showConfirmed, setShowConfirmed] = useState(false);
  const fixtures = rows(data.weeks).filter((item) => item.season_id === season?.id).sort((a,b) => num(a.week_number)-num(b.week_number));
  const week = fixtures.find((item) => item.id === chosen) ?? fixtures[0];
  const config = row(season?.config), event = row(week?.config);
  const readOnly = data.role === "results_admin";
  const queue = rows(data.enrolment_queue).filter((item) => item.week_id===week?.id);
  const disputes = rows(data.event_disputes).filter((item) => item.week_id===week?.id);
  const review = rows(data.event_reviews).find((item) => item.week_id===week?.id);
  const hidden = (key: string, value: unknown): Field => ({ key, label: key, type: "hidden", initial: str(value, "") });
  const field = (key: string, label: string, initial?: unknown): Field => ({ key, label, initial: str(initial,""), required: true });
  const pick = (key: string, label: string, values: Field["options"], initial?: unknown): Field => ({ ...field(key,label,initial),type:"select",options:values });
  const check = (label: string): Field => ({ key:"approved",label,type:"checkbox" });
  const time = (key: string, label: string, initial?: unknown): Field => ({ ...field(key,label,initial),type:"datetime" });
  const memberOptions = rows(data.members).map((item) => ({value:str(item.id),label:str(item.sgt_username ?? item.display_name)}));
  const events = rows(data.sgt_tournaments).map((item) => ({value:str(item.sgt_tournament_id),label:`${str(item.name)} (${str(item.sgt_tournament_id)})`}));
  const qualifier = week?.phase === "qualification";
  const candidateEvent = qualifier ? str(week?.sgt_tournament_id ?? CGL_QUALIFIER_SGT_EVENTS[num(week?.week_number)-1], "") : "";
  const shared = row(config.qualifier_play_settings);
  const dateLine = (value: unknown) => toLocalInput(value).replace("T"," ") || "Not set";
  if (!season) return readOnly ? <CglEmpty title="Season 1 has not been prepared" /> : <OperationForm
    title="Prepare the Hidden Gems Tour" description="Create one draft season and its 13 proposed fixtures. Existing records are never overwritten. This does not open entries or create SGT events."
    action="seed_season_one" envelope={false} busy={busy} send={send} fields={[]} label="Create or complete the draft" />;
  return <div className={s.vertical}>
    <article className={s.panel}>
      <h3>Hidden Gems Tour · Season 1</h3>
      <p>{config.schedule_approved === true ? "Schedule approved" : "Schedule not approved"} &middot; {str(season.status)} &middot; Submissions close {dateLine(season.ends_at)} AEST</p>
    </article>
    {!readOnly && config.schedule_approved !== true && <OperationForm title="Approve the season schedule" description="Check dates under Fixtures first. This does not publish rounds or enable payments."
      action="approve_season_one_schedule" busy={busy} send={send} envelope={false} fields={[hidden("seasonId",season.id),
        time("entryOpensAt","Entry opens (Brisbane)",config.entry_opens_at),time("calendarEndsAt","Calendar ends (Brisbane)",config.calendar_ends_at),check("I approve the Season 1 schedule")]} />}
    <article className={s.panel}>
      <label className={s.field}>Select a round<select value={str(week?.id,"")} onChange={(e)=>setChosen(e.target.value)}>
        {fixtures.map((item) => <option key={str(item.id)} value={str(item.id)}>{str(item.name)} · {str(item.status)}</option>)}
      </select></label>
      {week && <p>{str(week.course_name)}{qualifier ? " · Holes 1–18" : ` / ${str(week.second_course_name)}`} · {dateLine(week.opens_at)} to {dateLine(week.closes_at)} AEST. {event.event_approved === true ? "SGT verification recorded." : "Awaiting SGT verification."}</p>}
      {candidateEvent && <a className={s.textLink} href={`https://simulatorgolftour.com/tournament/${candidateEvent}`} target="_blank" rel="noreferrer">Check SGT event {candidateEvent}</a>}
    </article>
    {!readOnly && qualifier && !config.qualifier_play_settings && <OperationForm title="Set shared qualifier conditions" description="Use the same supported standard/medium pins and approved handicap-eligible putting and gimmies in all three SGT events."
      action="approve_qualifier_settings" busy={busy} send={send} envelope={false} fields={[hidden("seasonId",season.id),field("pins","Supported pin setting",shared.pins ?? CGL_QUALIFIER_SGT_LISTED_SETTINGS.pins),field("putting","Approved putting setting",shared.putting ?? CGL_QUALIFIER_SGT_LISTED_SETTINGS.putting),field("gimmies","Approved gimmie setting",shared.gimmies ?? CGL_QUALIFIER_SGT_LISTED_SETTINGS.gimmies),check("Approve the shared settings")]} />}
    {!readOnly && week?.status === "draft" && event.event_approved !== true && qualifier && <OperationForm key={`verify-qualifier-${str(week.id)}`} title="Verify the 18-hole SGT qualifier"
      description="Check the official GSPro course ID and build, supported regular-equivalent tees, holes 1–18, the Brisbane window, matching conditions and one valid attempt. No event is changed at SGT."
      busy={busy} send={send} action="verify_season_one_event" envelope={false} fields={[hidden("weekId",week.id),pick("eventA","Synced SGT event",events.filter((item)=>item.value===candidateEvent),candidateEvent),
        field("courseA","Official GSPro course ID",row(event.course_a).sgtCourseId),field("courseVersion","Course build version",row(event.course_a).version),field("teeA","Actual regular-equivalent tee",row(event.course_a).tee ?? CGL_QUALIFIER_SGT_LISTED_SETTINGS.tee),
        {...field("yards","Selected tee yardage (target 6,000–6,300)",row(event.course_a).yards),type:"number"},
        {key:"teeException",label:"I documented why the verified tee is outside the target yardage",type:"checkbox"},
        {key:"handicapCounting",label:"I checked this event contributes to the eligible SGT handicap record",type:"checkbox"},check("I verified the complete event setup in SGT and GSPro")]} />}
    {!readOnly && week?.status === "draft" && event.event_approved !== true && !qualifier && <OperationForm key={`verify-${str(week.id)}`} title="Verify SGT fixture mapping" description="Confirm the actual GSPro builds, selected nines, tees, official par/stroke indexes, conditions, dates and one-attempt rule in SGT. For one event covering both nines, leave Event B blank. Existing working SGT sync remains read-only."
      busy={busy} send={send} action="verify_season_one_event" envelope={false} fields={[hidden("weekId",week.id),
        pick("eventA","Synced SGT event A",events,week.sgt_tournament_id),{...pick("eventB","Synced SGT event B (if separate)",events,event.sgt_tournament_b_id),required:false},
        ...(["A","B"] as const).flatMap((side) => { const course=row(event[`course_${side.toLowerCase()}`]); return [
          field(`course${side}`,`Course ${side} build ID`,course.sgtCourseId),pick(`nine${side}`,`Course ${side} holes`,options(["front_9","back_9"]),course.segment),field(`tee${side}`,`Course ${side} actual tee box`,course.tee),
        ]; }), ...(week.phase === "championship" ? [field("ctpHole","Designated par-three CTP hole (e.g. B:12)",event.ctp_hole)] : []),check("I verified the event and conditions in SGT/GSPro")]} />}
    {!readOnly && qualifier && rows(data.members).some(item => !item.account_id && item.sgt_username && !item.sgt_verified_at) && <OperationForm title="Verify a guest's SGT identity" description="For previous guest purchases only. Confirm ownership and match the unique player ID on the official SGT profile to the submitted username. Do not ask for the golfer's password."
      busy={busy} send={send} action="verify_guest_sgt" envelope={false} fields={[
        pick("memberId","Guest participant",rows(data.members).filter((item)=>!item.account_id && item.sgt_username && !item.sgt_verified_at).map((item)=>({value:str(item.id),label:str(item.sgt_username)}))),
        field("username","Submitted SGT username"),field("playerId","Unique SGT player ID"),field("sourceUrl","Official SGT profile URL"),check("I checked the official ID and confirmed ownership")]} />}
    {!readOnly && qualifier && event.event_approved === true && week?.status!=="draft" && <OperationForm key={`import-qual-${str(week?.id)}`} title="Import a completed qualifier scorecard" description="Sync SGT first. Enter the official scorecard ID and completion time. CGL will match the unique player ID, confirmed enrolment and all 18 hole scores."
      busy={busy} send={send} action="import_qualifier_scorecard" envelope={false} fields={[hidden("weekId",week?.id),pick("memberId","Player",memberOptions),
        pick("path","Qualification path",options(["established","new"])),field("scorecardId","Official SGT scorecard ID"),time("playedAt","Official completion (Brisbane)"),check("I verified eligibility and the official SGT scorecard")]} />}
    {!readOnly && qualifier && rows(data.qualifying_cards).some(card => card.week_id === week?.id) && <article className={s.panel}>
      <h3>Verified qualifier completions</h3>
      <RecordList items={rows(data.qualifying_cards).filter((card) => card.week_id === week?.id).map((card) => ({...card,
        player:memberOptions.find((member)=>member.value===card.member_id)?.label, score_status:"Verified"}))}
        columns={["player","scorecard_id","holes","gross","played_at","path","score_status"]} />
    </article>}
    {!readOnly && qualifier && <OperationForm title="Record a verified external SGT round" description="For approved rounds outside Q1–Q3, including late entrants. Established handicap: 18 holes. New handicap: 54 holes."
      busy={busy} send={send} action="record_qualifying_card" envelope={false} fields={[hidden("seasonId",season.id),pick("memberId","Player",memberOptions),
        pick("path","Qualification path",options(["established","new"])),field("scorecardId","Unique SGT scorecard ID"),{...field("holes","Completed holes: 9 or 18"),type:"number"},
        field("eventId","External SGT event ID"),time("playedAt","Completion (Brisbane)"),field("sourceUrl","Official SGT scorecard URL"),check("I reviewed the external SGT card and confirmed its holes are eligible")]} />}
    {!readOnly && <OperationForm title="Verify the eligible SGT handicap" description="Use the current accepted handicap from the official SGT record, not a handicap estimated from the number of holes. After approval, assign and lock the grade in Members."
      busy={busy} send={send} action="verify_qualifier_handicap" envelope={false} fields={[hidden("seasonId",season.id),pick("memberId","Player",memberOptions),
        field("playerId","Verified SGT player ID"),{...field("handicap","Accepted SGT handicap"),type:"number"},field("sourceUrl","Official SGT handicap reference"),check("I confirmed this is the accepted handicap for the linked SGT identity")]} />}
    {!readOnly && week && event.event_approved === true && <article className={s.panel}>
      <h3>SGT enrolment queue</h3>
      <p>Complete enrolment in SGT, check the unique player ID in each event, then record the result here. Website-account holders receive an inbox notice; contact guest entrants directly.</p>
      <div className={s.actions}>{[week.sgt_tournament_id,event.sgt_tournament_b_id].filter((id) => /^\d+$/.test(str(id,""))).map((id) =>
        <a className={s.smallButton} key={str(id)} href={`https://simulatorgolftour.com/tournament/${str(id)}`} target="_blank" rel="noreferrer">Open SGT event {str(id)}</a>)}</div>
      <label><input type="checkbox" checked={showConfirmed} onChange={(e)=>setShowConfirmed(e.target.checked)} /> Include confirmed players</label>
      <RecordList items={queue.filter((item)=>showConfirmed || item.state!=="confirmed")} columns={["player","sgt_player_id","division","state","reason"]} />
      {queue.length > 0 && <OperationForm key={`enrol-${str(week.id)}`} title="Record enrolment progress" busy={busy} send={send} action="save_event_enrolment" envelope={false}
        fields={[hidden("weekId",week.id),pick("memberId","Player",queue.filter((item) => item.sgt_player_id).map((item) => ({value:str(item.member_id),label:`${str(item.player)} · ${str(item.sgt_player_id)}`}))),
          pick("state","SGT progress",options(["in_progress","confirmed","failed"])),check("I checked this ID in all required SGT events (required to confirm)")]} />}
    </article>}
    {week?.phase === "championship" && week.status !== "draft" && <div className={s.vertical}>
      <article className={s.panel}><h3>Results review</h3><p>{review ? `Review ends ${dateLine(review.review_until)} AEST.` : "Review has not opened."} Use Results to verify and calculate, then open review here. Final publication waits for 48 hours and any recorded disputes.</p>
        {disputes.length > 0 && <RecordList items={disputes} columns={["id","details","state","created_at","resolution_target_at","resolved_at"]} />}</article>
      {(["open_review","log_dispute","resolve_dispute","extend_dispute"] as const).filter((action)=>action==="open_review" ? !review : review && (action==="log_dispute" || disputes.some(d => d.state==="open"))).map((action) => <OperationForm
        key={`${str(week.id)}-${action}`} title={{open_review:"Publish provisional results for review",log_dispute:"Log a scoring dispute",resolve_dispute:"Resolve a scoring dispute",extend_dispute:"Extend the resolution target by seven days"}[action]}
        busy={busy} send={send} action={action} envelope={false} fields={[hidden("weekId",week.id),...(["resolve_dispute","extend_dispute"].includes(action) ? [pick("disputeId","Open dispute",disputes.filter((item)=>item.state==="open").map((item)=>({value:str(item.id),label:str(item.details)})))] : [])]} />)}
    </div>}

  </div>;
}

function SgtLiveSync({
  data,
  send,
  busy,
}: {
  data: CglSnapshot;
  send: Send;
  busy: boolean;
}) {
  const connection = rows(data.sgt_connections)[0] ?? {};
  const tours = rows(data.sgt_tours);
  const tournaments = rows(data.sgt_tournaments);
  const runs = rows(data.sgt_sync_runs).sort((a, b) =>
    str(b.started_at, "").localeCompare(str(a.started_at, "")),
  );
  const connected = connection.status === "connected";
  const enabled = connection.sync_enabled === true;
  const canConfigure = data.role !== "results_admin";
  const [formError, setFormError] = useState("");
  const sgtUsernameRef = useRef<HTMLInputElement>(null);
  const sgtPasswordRef = useRef<HTMLInputElement>(null);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const form = event.currentTarget;
    const values = new FormData(form);
    const completed = await send("connect_sgt", {
      username: sgtUsernameRef.current?.value ?? "",
      password: sgtPasswordRef.current?.value ?? "",
      reason: values.get("reason"),
    });
    if (completed) form.reset();
  }

  return (
    <div className={s.vertical}>
      <div className={s.miniStats}>
        <article className={s.metric}>
          <span>Club connection</span>
          <strong>{connected ? "Live" : str(connection.status, "Not connected")}</strong>
          <small>CGSBunker · official SGT Club API</small>
        </article>
        <article className={s.metric}>
          <span>Last successful sync</span>
          <strong>{connection.last_success_at ? date(connection.last_success_at, true) : "Not yet"}</strong>
          <small>{enabled ? "Automatic refresh every 30 minutes" : "Automatic refresh paused"}</small>
        </article>
        <article className={s.metric}>
          <span>Tracked tours</span>
          <strong>{tours.length}</strong>
          <small>{tournaments.length} tournaments cached</small>
        </article>
        <article className={s.metric}>
          <span>API key renewal</span>
          <strong>{connection.api_key_expires_at ? date(connection.api_key_expires_at, true) : "Awaiting connection"}</strong>
          <small>The key is encrypted and never sent to the browser</small>
        </article>
      </div>

      {canConfigure ? (
        <details className={a.task} open={!connected || undefined}><summary>{connected ? "Renew the SGT connection" : "Connect CGSBunker"}</summary>
        <form className={s.panel} onSubmit={connect}>
          <p>
            Enter the SGT club administrator login once. The password is sent
            directly to SGT to create a rotating key and is never saved by CGS.
          </p>
          <div className={s.formGrid}>
            <label className={s.field}>
              SGT administrator username
              <input
                ref={sgtUsernameRef}
                name="username"
                required
                autoComplete="username"
              />
            </label>
            <label className={s.field}>
              SGT administrator password
              <input
                ref={sgtPasswordRef}
                name="password"
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
              />
            </label>
            <label className={`${s.field} ${s.full}`}>
              Reason for this connection
              <textarea
                rows={3}
                name="reason"
                required
                minLength={5}
                maxLength={1000}
                defaultValue="Connect the official CGSBunker Club API and run the first sync"
              />
            </label>
          </div>
          {formError ? <div className={`${s.notice} ${s.error}`}>{formError}</div> : null}
          <div className={s.actions}>
            <button className={s.primary} disabled={busy}>
              {busy ? "Connecting…" : connected ? "Renew connection" : "Connect & sync now"}
              <ArrowRight size={13} />
            </button>
          </div>
        </form></details>
      ) : null}

      <article className={s.panel}>
        <h3>Automatic data refresh</h3>
        <p>
          A manual sync refreshes the same protected cache used by the public
          Live SGT page. If SGT is briefly unavailable, the last successful data
          remains on screen.
        </p>
        {connection.last_error ? (
          <div className={`${s.notice} ${s.error}`}>{str(connection.last_error)}</div>
        ) : null}
        <div className={s.actions}>
          <button
            type="button"
            className={s.primary}
            disabled={busy || !connected || !enabled}
            onClick={() =>
              void send("sync_sgt", {
                reason: "Refresh the official SGT club data from the admin control centre",
              })
            }
          >
            <RefreshCw size={13} />
            Sync now
          </button>
          {canConfigure ? (
            <button
              type="button"
              className={s.secondary}
              disabled={busy || (!connected && !connection.api_key_expires_at)}
              onClick={() =>
                void send("set_sgt_sync", {
                  enabled: !enabled,
                  reason: enabled
                    ? "Pause automatic SGT refresh from the admin control centre"
                    : "Resume automatic SGT refresh from the admin control centre",
                })
              }
            >
              {enabled ? "Pause automatic sync" : "Resume automatic sync"}
            </button>
          ) : null}
          <Link className={s.textLink} href="/cgl/live" target="_blank">
            Open public Live SGT page
            <ArrowRight size={13} />
          </Link>
        </div>
      </article>

      <div className={s.grid2}>
        <article className={s.panel}>
          <h3>Official tours</h3>
          <RecordList
            items={tours}
            columns={["name", "start_date", "end_date", "synced_at"]}
          />
        </article>
        <article className={s.panel}>
          <h3>Tournaments</h3>
          <RecordList
            items={tournaments}
            columns={["name", "course_name", "status", "synced_at"]}
          />
        </article>
      </div>
      <article className={s.panel}>
        <h3>Recent sync history</h3>
        <RecordList
          items={runs.slice(0, 30)}
          columns={["started_at", "trigger", "state", "error"]}
        />
      </article>
    </div>
  );
}

function Finance({
  data,
  send,
  busy,
}: {
  data: CglSnapshot;
  send: Send;
  busy: boolean;
}) {
  const stored = row(row(data.settings_map).financial);
  const configured = (key: string, fallback: number) =>
    typeof stored[key] === "number" &&
    Number.isSafeInteger(stored[key]) &&
    num(stored[key]) >= 0
      ? num(stored[key])
      : fallback;
  const [input, setInput] = useState({
    annualMembers: configured(
      "annualMembers",
      configured("annual_members", 10),
    ),
    monthlyMembers: configured(
      "monthlyMembers",
      configured("monthly_members", 6),
    ),
    weeklyMembers: configured("weeklyMembers", configured("weekly_members", 4)),
    casualRegistrations: configured("casualRegistrations", 0),
    casualSeasonEntries: configured("casualSeasonEntries", 0),
    retentionMonths: configured("retentionMonths", 12),
    retentionWeeks: configured("retentionWeeks", 52),
    sgtCostCents: configured("sgtCostCents", 150000),
    cashPrizesCents: configured("cashPrizesCents", 120000),
    creditExposureCents: configured("creditExposureCents", 160000),
    merchandiseCostCents: configured("merchandiseCostCents", 72000),
    contingencyCents: configured("contingencyCents", 30000),
    feeBasisPoints: configured("feeBasisPoints", 0),
    fixedFeeCents: configured("fixedFeeCents", 0),
    profitGoalCents: configured("profitGoalCents", 100000),
  });
  const prices = Object.fromEntries(
    CGL_DEFAULT_PLANS.map((plan) => [
      plan.id,
      rows(data.plans).find((item) => item.code === plan.id)?.price_cents ??
        plan.priceCents,
    ]),
  );
  const forecast = financialScenario({ ...input, prices });
  const payments = rows(data.payments);
  const testBilling = row(data.billing);
  const billingIsTest = str(testBilling.environment, "sandbox") !== "production";
  const overview = row(data.overview);
  const actual = num(overview.annual_revenue_cents);
  const labels: Record<string, string> = {
    annualMembers: "Annual members",
    monthlyMembers: "Monthly members",
    weeklyMembers: "Weekly members",
    casualRegistrations: "Casual registrations",
    casualSeasonEntries: "Casual season entries",
    retentionMonths: "Monthly retention (months)",
    retentionWeeks: "Weekly retention (weeks)",
    sgtCostCents: "SGT annual cost (cents)",
    cashPrizesCents: "Annual cash prizes (cents)",
    creditExposureCents: "Credit redemption exposure (cents)",
    merchandiseCostCents: "Merchandise cost (cents)",
    contingencyCents: "Contingency (cents)",
    feeBasisPoints: "Square fee (basis points)",
    fixedFeeCents: "Fixed fee per payment (cents)",
    profitGoalCents: "Surplus goal (cents)",
  };
  return (
    <div className={s.vertical}>
      <div className={s.miniStats}>
        <article className={s.metric}>
          <span>Annual paid revenue</span>
          <strong>{aud(actual)}</strong>
          <small>Confirmed records, accounting for refunds</small>
        </article>
        <article className={s.metric}><span>Credits outstanding</span><strong>{str(overview.credits_outstanding,"0")}</strong></article>
        <article className={s.metric}><span>Processing fees</span><strong>{aud(overview.processing_fees_cents)}</strong></article>
      </div>
      <div className={s.actions}><button className={s.smallButton} onClick={() => exportCsv(payments,"payments")}><Download size={13} /> Export payments</button></div>
      <details className={a.task}><summary>Forecast and break-even calculator</summary>
      <div className={s.miniStats}>
        <article className={s.metric}><span>Forecast revenue</span><strong>{aud(forecast.forecastRevenueCents)}</strong></article>
        <article className={s.metric}><span>Forecast surplus</span><strong>{aud(forecast.forecastSurplusCents)}</strong></article>
        <article className={s.metric}><span>Gap to surplus target</span><strong>{aud(forecast.targetGapCents)}</strong></article>
        {[
          ["Credits issued", str(overview.credits_issued, "0")],
          ["Credits redeemed", str(overview.credits_redeemed, "0")],
          ["Credits expired", str(overview.credits_expired, "0")],
          ["Credits outstanding", str(overview.credits_outstanding, "0")],
          [
            "Maximum redemption exposure",
            aud(overview.maximum_redemption_value_cents),
          ],
          [
            "Actual merchandise cost",
            aud(overview.actual_merchandise_cost_cents),
          ],
          ["Recorded processing fees", aud(overview.processing_fees_cents)],
        ].map(([label, value]) => (
          <article className={s.metric} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <div className={s.notice}>
        Planning scenario only. Enter the applicable Square rates; zero means
        fees have not been configured. Issued credits remain a potential
        redemption obligation. Actual merchandise costs and prize fulfilment
        must be recorded separately.
      </div>
      <article className={s.panel}>
        <h3>Scenario & break-even planning</h3>
        <div className={s.formGrid}>
          {Object.entries(input).map(([key, value]) => (
            <label className={s.field} key={key}>
              {labels[key]}
              <input
                type="number"
                min={0}
                step={1}
                value={value}
                onChange={(e) =>
                  setInput({
                    ...input,
                    [key]: Math.max(0, Math.floor(Number(e.target.value))),
                  })
                }
              />
            </label>
          ))}
        </div>
        <p style={{ marginTop: 20 }}>
          Forecast fees {aud(forecast.estimatedFeesCents)} · Total budgeted
          costs {aud(forecast.budgetedCostsCents)} · Break-even revenue at these
          costs {aud(forecast.budgetedCostsCents)}.
        </p>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={busy}
            onClick={() =>
              void send("save_settings", {
                record: { key: "financial", value: input },
                reason:
                  "Save the financial planning scenario from the admin finance tool",
              })
            }
          >
            Save planning assumptions
          </button>

        </div>
      </article>
      </details>
      <RecordList
        items={payments.map(payment => ({...payment, player: rows(data.members).find(person => person.id === payment.member_id)?.display_name, amount: aud(payment.amount_cents)}))}
        columns={["created_at", "player", "kind", "amount", "state"]}
      />
      <article className={s.panel}>
        <h3>{billingIsTest ? "Square Sandbox — test billing" : "Square production — live billing"}</h3>
        <p className={s.muted}>
          {billingIsTest
            ? "Test payments are excluded from real revenue, competition entry and gifts."
            : "Confirmed production payments are included in live revenue and eligible access."}
          {" "}Failed or unmatched notifications remain visible for reconciliation.
          {!billingIsTest && testBilling.recurringEnabled === true ? " Recurring memberships are enabled." : ""}
        </p>
        <div className={s.actions}>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={() =>
              void send("verify_square_connection", {
                reason:
                  "Verify the configured Square seller and active AUD location without creating a payment",
              })
            }
          >
            <ShieldCheck size={13} />
            Verify Square connection
          </button>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={() =>
              void send("audit_square_catalog", {
                reason:
                  "Read-only verification of the mapped Square recurring products, AUD prices and billing cadence",
              })
            }
          >
            <ShieldCheck size={13} />
            Audit Square plan prices
          </button>
        </div>
        <details className={a.task}><summary>Square records and webhook recovery</summary>
        <h4>{billingIsTest ? "Test memberships" : "Square memberships"}</h4>
        <RecordList items={rows(testBilling.memberships)} columns={["member_id", "plan_code", "state", "paid_through", "next_billing_at"]} />
        <h4>{billingIsTest ? "Test payment history" : "Square payment history"}</h4>
        <RecordList items={rows(testBilling.payments)} columns={["created_at", "member_id", "kind", "amount_cents", "state", "external_id"]} />
        <h4>Webhook recovery queue</h4>
        <RecordList items={rows(testBilling.events).filter(event => !["reconciled", "ignored"].includes(str(event.state)))} columns={["event_id", "event_type", "state", "attempts", "next_attempt_at", "review_reason"]} />
        </details>
      </article>
    </div>
  );
}

function RoundEmailPanel({ status }: { status: CglRow }) {
  const example = renderCglRoundEmail(CGL_ROUND_EMAIL_EXAMPLE);
  const guestExample = renderCglRoundEmail({ ...CGL_ROUND_EMAIL_EXAMPLE, sgt_setup_id: null });
  return (
    <section className={s.notice} aria-label="Automatic round emails">
      <h3>Automatic round emails</h3>
      <p>
        <strong>{CGL_ROUND_EMAIL_SCHEDULE}.</strong> One private reminder per
        upcoming published round, for players with confirmed SGT entries.
        The setup card includes the SGT ID only when the verified account email
        and linked ID match. Guests can look up their ID directly in SGT.
      </p>
      <p>{!status.installed
        ? "Email delivery is not available in this environment."
        : status.enabled ? "Live sending is on."
          : status.configured ? "Sender configured; live sending is off."
            : "Live sending is off. Connect a verified sender to activate it."}</p>
      {rows(status.rounds).length > 0 && <ul>
        {rows(status.rounds).map((item) => (
          <li key={str(item.week_id)}>{str(item.round_name)}: {num(item.sent)} accepted by sender,{" "}
            {num(item.pending)} pending, {num(item.needs_attention)} need review.</li>
        ))}
      </ul>}
      <details>
        <summary>Preview a verified player email (sample data only)</summary>
        <p><strong>Subject:</strong> {example.subject}</p>
        <iframe title="Preview of a CGL round reminder" srcDoc={example.html} sandbox="" width="100%" height="460" />
      </details>
      <details>
        <summary>Preview a guest email (sample data only)</summary>
        <iframe title="Preview of a guest CGL round reminder" srcDoc={guestExample.html} sandbox="" width="100%" height="460" />
      </details>
    </section>
  );
}

function SummerSwingRecapPanel({ recap }: { recap: CglRow }) {
  const draft = row(recap.draft);
  if (!draft.html) return null;
  const scheduled = date(recap.requested_at, true);
  return <section className={s.notice} aria-label="Summer Swing Week 1 email">
    <h3>Summer Swing / Week 1 recap</h3>
    <p><strong>Draft only. Not queued.</strong> {recap.window_passed ? "The requested send time has passed." : "Requested send:"} {scheduled} (Brisbane).</p>
    <p>{num(recap.matched)} of {num(recap.registered)} SGT entrants have a unique usable email and SGT name. The preview uses a sample name; no player email or private setup ID is shown here.</p>
    <details>
      <summary>Preview the personalised recap</summary>
      <p><strong>Subject:</strong> {str(draft.subject)}</p>
      <iframe title="Summer Swing Week 1 email preview" srcDoc={str(draft.html)} sandbox="" width="100%" height="520" />
    </details>
  </section>;
}

export default function CglAdminCentre() {
  const [data, setData] = useState<CglSnapshot>({ status: "loading" });
  const [tab, setTab] = useState("Overview");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<CglRow>({});
  const billing = row(data.billing);
  const billingIsTest = str(billing.environment, "sandbox") !== "production";
  const load = useCallback(async (accessToken?: string) => {
    try {
      const response = await fetch("/api/cgl/admin", {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        cache: "no-store",
      });
      const result = await response.json();
      setData({ ...result, httpStatus: response.status });
    } catch {
      setData({
        status: "error",
        message: "The CGL admin service could not be reached.",
      });
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const client = getSupabaseBrowserClient();
    if (client)
      client.auth.getSession().then(({ data: auth }) => {
        if (active) {
          const t = auth.session?.access_token ?? "";
          setToken(t);
          void load(t);
        }
      });
    else void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [load]);
  const send: Send = async (action, payload) => {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const response = await fetch("/api/cgl/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action, ...payload }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          str(result.error ?? result.message, "The change could not be saved."),
        );
      const actionResult = row(result.result);
      setMessage(
        str(
          result.message ?? actionResult.message,
          "Saved. The change has been recorded in the CGL audit log.",
        ),
      );
      await load(token);
      return true;
    } catch (e) {
      setFailed(true);
      setMessage(
        e instanceof Error ? e.message : "The change could not be saved.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const list = (key: string) => rows(data[key]);
  const config = row(data.settings_map);
  const hiddenGems = list("seasons").find(item => row(item.config).regulation === CGL_SEASON_ONE_RULES);
  const fixtures = list("weeks").filter(item => hiddenGems && item.season_id === hiddenGems.id);
  const nav = data.role === "results_admin" ? [["Overview"], ["Hidden Gems"], ["Results"]] : groups;
  const subnav = nav.find(group => group.includes(tab)) ?? [];
  function navigate(next: string) {
    setTab(next);
    setSelected({});
    setMessage("");
  }
  const roster = tab === "Overview" && data.role !== "results_admin" ? memberRoster(data) : [];
  const pointRules = row(config.points);
  const playerNames = new Map(list("members").map(member => [member.id, member.display_name ?? member.sgt_username]));
  const linkRequests = list("sgt_link_requests").filter(item => !["verified", "rejected"].includes(str(item.state)));
  const seasonOptions = list("seasons").map((r) => ({
    value: str(r.id),
    label: str(r.name),
  }));
  const memberOptions = list("members").map((r) => ({
    value: str(r.id),
    label: str(r.sgt_username ?? r.display_name ?? r.email),
  }));
  const weekOptions = list("weeks").map((r) => ({
    value: str(r.id),
    label: str(r.name),
  }));
  const idField = (
    key: string,
    label: string,
    values: { value: string; label: string }[],
  ): Field => ({ key, label, type: "select", options: values, required: true });
  const reasonRecord = (r: CglRow) => setSelected(r);
  const notice = message ? (
    <div
      className={`${s.notice} ${failed ? s.error : s.success}`}
      role={failed ? "alert" : "status"}
    >
      {message}
    </div>
  ) : null;
  if (data.status === "loading")
    return (
      <div className={s.page}>
        <CglEmpty title="Checking CGL administrator access…">
          Your permissions are verified on the server.
        </CglEmpty>
      </div>
    );
  if (data.httpStatus === 401 || data.httpStatus === 403)
    return (
      <div className={s.page}>
        <CglHeading
          label="Private CGS operations"
          title="CGL league administration"
        >
          Sign in with your existing CGS admin access or an authorised CGL role.
        </CglHeading>
        <div className={`${s.panel} ${s.login}`}>
          <ShieldCheck size={27} />
          <h2 style={{ marginTop: 20 }}>Administrator access required</h2>
          <p>
            Member contact details, payments and league controls are private.
          </p>
          <ClubhouseAdminLogin />
          <div className={s.actions}>
            <Link className={s.textLink} href="/cgl/dashboard">
              Sign in with a CGS member account
            </Link>
          </div>
        </div>
      </div>
    );
  return (
    <div className={`${s.page} ${s.adminPage}`}>
      <div className={s.sectionHead}>
        <CglHeading label="CGL administration" title={tab}>
          {guidance[tab] ?? "Check the season and jump to the work that needs attention."}
        </CglHeading>
        <button className={s.smallButton} onClick={() => void load(token)}>
          <RefreshCw size={13} />
          Refresh
        </button>
      </div>
      <div className={s.actions} style={{ margin: "0 0 25px" }}>
        <Link className={s.textLink} href="/clubhouse-admin">
          <ArrowLeft size={13} />
          CGS operations
        </Link>
        <Link className={s.textLink} href="/cgl">
          Public clubhouse
          <ArrowRight size={13} />
        </Link>
        {data.role !== "results_admin" && data.status === "ready" && <span className={s.badge}>{billingIsTest
          ? "Square Sandbox"
          : billing.livePaymentsEnabled === true ? "Square production" : "Checkout paused"}</span>}
      </div>
      {data.status !== "ready" ? (
        <div className={s.notice} role="status">
          {str(
            data.message,
            "CGL database setup is required before these controls can save records. No existing CGS data has been changed.",
          )}
        </div>
      ) : null}
      {notice}
      <div className={s.adminLayout}>
        <nav className={s.adminNav + " " + a.primaryNav} aria-label="CGL administration">
          {nav.map(group => (
            <button key={group[0]} aria-current={group.includes(tab) ? "page" : undefined}
              onClick={() => navigate(group[0])}>{group[0] === "Finance" ? "Operations" : group[0]}</button>
          ))}
        </nav>
        <div className={s.adminContent}>
          {subnav.length > 1 && <nav className={a.subnav} aria-label="Related tasks">
            {subnav.map(item => <button type="button" key={item} aria-current={item === tab ? "page" : undefined}
              onClick={() => navigate(item)}>{item}</button>)}
          </nav>}
          {tab === "Hidden Gems" ? <SeasonOneOperations data={data} busy={busy} send={send} /> : null}
          {tab === "Overview" && data.role === "results_admin" ? (
            <article className={s.panel}>
              <h2>Results administration</h2>
              <p>
                Review imported scoring evidence, resolve data mismatches and
                calculate provisional results. Publishing rewards and membership
                operations require a league administrator.
              </p>
              <div className={s.actions}>
                <button
                  className={s.primary}
                  onClick={() => navigate("Results")}
                >
                  Review results
                  <ArrowRight size={13} />
                </button>
              </div>
            </article>
          ) : null}
          {tab === "Overview" && data.role !== "results_admin" && data.status === "ready" && (
            <div className={s.vertical}>
              <div className={a.summary}>
                {[
                  ["Members", roster.length, "Members"],
                  ["Scores to review", list("results").filter(r => ["pending","review"].includes(str(r.state))).length, "Results"],
                  ["Credits available", row(data.overview).credits_outstanding ?? 0, "Credits"],
                  ["Orders to fill", list("orders").filter(o => o.state === "pending").length, "Rewards shop"],
                ].map(([title, value, target]) => (
                  <button type="button" key={str(title)} onClick={() => navigate(str(target))}>
                    <strong>{str(value)}</strong>{str(title)} <ArrowRight size={15} />
                  </button>
                ))}
              </div>
              <article className={s.panel}>
                <h2>Hidden Gems Tour</h2>
                <p>{row(hiddenGems?.config).schedule_approved === true ? "Schedule approved" : "Schedule not approved"}
                  {" | "}{fixtures.filter(item => row(item.config).event_approved === true).length} of {fixtures.length} SGT events verified</p>
                <div className={s.actions}>
                  <button className={s.primary} onClick={() => navigate("Hidden Gems")}>Manage rounds</button>
                  <button className={s.smallButton} onClick={() => navigate("SGT sync")}>SGT sync</button>
                </div>
              </article>
              <h3>Memberships</h3>
              <RecordList items={roster} columns={["name","membership","status","credits"]} />
              <div className={s.actions}><button className={s.smallButton} onClick={() => navigate("Members")}>Manage members</button>
                <button className={s.smallButton} onClick={() => navigate("Messages")}>Emails and notices</button></div>
            </div>
          )}
          {tab === "SGT sync" ? <SgtLiveSync data={data} send={send} busy={busy} /> : null}
          {(tab === "Members" || tab === "Credits") && data.role !== "results_admin" && <div className={s.vertical}>
            <CglMemberRegister key={tab} data={data} credits={tab === "Credits"} busy={busy} send={send} exportCsv={exportCsv}
              select={id => setSelected(list("members").find(person => person.id === id) ?? {})} />
            {tab === "Credits" && <div className={s.actions}>
              <button className={s.smallButton} onClick={() => navigate("Rewards shop")}>Set up rewards</button>
              <button className={s.smallButton} onClick={() => navigate("Results")}>Review round points</button>
            </div>}
            {tab === "Members" && <>
              {linkRequests.length > 0 && <>
              <h3>SGT connection requests</h3>
              <RecordList
                items={linkRequests.map(link => ({...link, player:playerNames.get(link.member_id)}))}
                columns={["player","sgt_username", "sgt_id", "state"]}
                onSelect={(r) => setSelected({ ...r, _sgt: true })}
              />
              {!!selected._sgt && <OperationForm
                key={`sgt-${selected._sgt ? str(selected.id) : "new"}`}
                title="Verify an SGT identity"
                description="Compare the requested username and long ID with the official SGT profile. This does not verify a handicap automatically."
                action="verify_sgt"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "id",
                    label: "Link request ID", type: "hidden",
                    initial: selected._sgt ? str(selected.id, "") : "",
                    required: true,
                  },
                  {
                    key: "state",
                    label: "Decision",
                    type: "select",
                    options: options(["verified", "rejected"]),
                    required: true,
                  },
                ]}
              />}</>}
              {!!selected.id && !selected._sgt && <OperationForm
                key={`member-${str(selected.id, "")}`}
                title={
                  selected.id
                    ? `Manage ${str(selected.sgt_username ?? selected.display_name)}`
                    : "Member eligibility & handicap"
                }
                description="Select a player above. Verified handicap and eligibility changes require an explanation."
                action="update_member"
                send={send}
                record={selected}
                busy={busy}
                fields={[
                  { key: "id", label: "Member ID", type: "hidden" },
                  {
                    key: "handicap",
                    label: "Verified handicap",
                    type: "number",
                  },
                  {
                    key: "handicap_status",
                    label: "Handicap status",
                    type: "select",
                    options: options(["unverified", "qualifying", "verified"]),
                  },
                  {
                    key: "qualifying_holes",
                    label: "Eligible qualifying holes",
                    type: "number",
                  },
                  {
                    key: "eligibility",
                    label: "League eligibility",
                    type: "select",
                    options: options(["active", "suspended"]),
                  },
                  {
                    key: "handicap_verified_at",
                    label: "Handicap verified at (Brisbane)",
                    type: "datetime",
                  },
                  {
                    key: "private_notes",
                    label: "Internal notes",
                    type: "textarea",
                  },
                ]}
              />}
              <OperationForm
                title="Assign or override a division"
                description="The division locks for a championship. Every override needs a recorded reason."
                action="assign_division"
                envelope={false}
                send={send}
                busy={busy}
                fields={[
                  idField("memberId", "Player", memberOptions),
                  idField("seasonId", "Season", seasonOptions),
                  {
                    key: "division",
                    label: "Division",
                    type: "select",
                    options: options(["A", "B"]),
                  },
                ]}
              />
            </>}
          </div>}
          {tab === "Fixtures" ? (
            <div className={s.vertical}>
              <OperationForm
                title="Generate a complete season fixture"
                description="Creates 13 draft weeks: three qualification and ten championship. Set exact 13-week season dates first. Existing fixtures are preserved."
                action="generate_fixtures"
                envelope={false}
                busy={busy}
                send={send}
                fields={[idField("seasonId", "Season", seasonOptions)]}
              />
              <details className={a.task}><summary>Publish rounds</summary><PublishBlock weeks={list("weeks")} busy={busy} send={send} /></details>
              <RecordList
                items={list("seasons")}
                columns={["name", "year", "format", "starts_at", "status"]}
                onSelect={(r) => setSelected({ ...r, _season: true })}
              />
              <OperationForm
                key={`season-${selected._season ? str(selected.id) : "new"}`}
                title={selected._season ? "Edit season" : "Create a season"}
                action={selected._season ? "save_season" : "create_season"}
                record={selected._season ? selected : undefined}
                busy={busy}
                send={send}
                fields={[
                  { key: "name", label: "Season name", required: true },
                  { key: "slug", label: "URL label", required: true },
                  {
                    key: "year",
                    label: "Year",
                    type: "number",
                    initial: 2027,
                    required: true,
                  },
                  {
                    key: "season_number",
                    label: "Season number (1–4)",
                    type: "number",
                    initial: 1,
                    required: true,
                  },
                  {
                    key: "format",
                    label: "Scoring format",
                    type: "select",
                    options: options([
                      "aggregate",
                      "redemption",
                      "world_tour",
                      "elements",
                    ]),
                    required: true,
                  },
                  {
                    key: "status",
                    label: "Season status",
                    type: "select",
                    initial: "draft",
                    options: options([
                      "draft",
                      "registration",
                      "published",
                      "active",
                      "closed",
                      "archived",
                    ]),
                  },
                  {
                    key: "starts_at",
                    label: "Starts (Brisbane)",
                    type: "datetime",
                    required: true,
                  },
                  {
                    key: "qualification_ends_at",
                    label: "Qualification ends (Brisbane)",
                    type: "datetime",
                    required: true,
                  },
                  {
                    key: "ends_at",
                    label: "Final submission deadline / season access end (Brisbane)",
                    type: "datetime",
                    required: true,
                  },
                ]}
              />
              <h3 style={{ fontSize: 23, fontWeight: 800 }}>Fixtures</h3>
              <RecordList
                items={list("weeks")}
                columns={["name", "phase", "opens_at", "closes_at", "status"]}
                onSelect={(r) => setSelected({ ...r, _fixture: true })}
              />
              <OperationForm
                key={`week-${selected._fixture ? str(selected.id) : "new"}`}
                title={
                  selected._fixture
                    ? "Edit fixture / extend deadline"
                    : "Create fixture"
                }
                action="save_week"
                record={selected._fixture ? selected : undefined}
                busy={busy}
                send={send}
                fields={[
                  idField("season_id", "Season", seasonOptions),
                  {
                    key: "week_number",
                    label: "Season week (1–13)",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "championship_week",
                    label: "Championship week (1–10, blank for qualifying)",
                    type: "number",
                  },
                  { key: "name", label: "Event name", required: true },
                  {
                    key: "phase",
                    label: "Phase",
                    type: "select",
                    options: options(["qualification", "championship"]),
                    required: true,
                  },
                  {
                    key: "status",
                    label: "Publishing status",
                    type: "select",
                    options: options([
                      "draft",
                      "published",
                      "closed",
                      "locked",
                    ]),
                    initial: "draft",
                  },
                  {
                    key: "opens_at",
                    label: "Opens (Brisbane)",
                    type: "datetime",
                    required: true,
                  },
                  {
                    key: "closes_at",
                    label: "Closes (Brisbane)",
                    type: "datetime",
                    required: true,
                  },
                  { key: "course_name", label: "First course" },
                  { key: "second_course_name", label: "Second course" },
                  { key: "sgt_tournament_id", label: "SGT tournament ID" },
                  { key: "sgt_tour_id", label: "SGT tour ID" },
                  {
                    key: "conditions",
                    label: "Conditions / settings",
                    type: "json",
                    initial: "{}",
                  },
                ]}
              />
            </div>
          ) : null}
          {tab === "Results" ? (
            <div className={s.vertical}>
              {data.role !== "results_admin" && Array.isArray(pointRules.table) && (
                <details className={a.task}>
                  <summary>Championship points &middot; {pointRules.approved ? "Approved" : "Review before final publication"}</summary>
                  <div className={s.panel}>
                    <p>{str(pointRules.version)} | {str(pointRules.source)}</p>
                    <p>{pointRules.table.map((points,index) => (index + 1) + ": " + str(points)).join("  /  ")}</p>
                    {!pointRules.approved && <button type="button" disabled={busy} className={s.primary} onClick={() => {
                      if (window.confirm("Approve this placement table for CGL championship results? This will not publish any scores.")) {
                        void send("save_settings", {record: {key: "points", value: {...pointRules, approved:true}}, reason:"Reviewed championship points table for publication"});
                      }
                    }}>Approve placement table</button>}
                  </div>
                </details>
              )}
              <h3>Round scores</h3>
              <RecordList
                items={list("results")}
                columns={[
                  "sgt_username",
                  "gross",
                  "net",
                  "state",
                  "external_id",
                ]}
                onSelect={reasonRecord}
              />
              <OperationForm
                title="Import official SGT results"
                description="Use the documented JSON import format from the CGL operations guide. Each record needs its source identity and verified scoring evidence. Reimporting the same source does not duplicate awards."
                action="import_results"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  idField("weekId", "Fixture", weekOptions),
                  {
                    key: "sourceUrl",
                    label: "Official SGT source URL",
                    required: true,
                  },
                  {
                    key: "rows",
                    label: "Result records (JSON array)",
                    type: "json",
                    initial: "[]",
                    required: true,
                  },
                  {
                    key: "correction",
                    label: "Authorised correction of a verified source",
                    type: "checkbox",
                  },
                ]}
              />
              {!!selected.id && <OperationForm
                key={`review-${str(selected.id, "")}`}
                title="Review a result"
                action="review_result"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "id",
                    label: "Result ID", type:"hidden",
                    initial: str(selected.id, ""),
                    required: true,
                  },
                  {
                    key: "state",
                    label: "Review decision",
                    type: "select",
                    options: options(["verified", "excluded", "pending"]),
                    required: true,
                  },
                ]}
              />}
              <div className={s.vertical}>
                {[
                  ["recalculate", "Recalculate points"],
                  ["publish_results", "Verify & publish results"],
                  ["unpublish_results", "Unpublish results"],
                ]
                  .filter(
                    ([action]) =>
                      data.role !== "results_admin" ||
                      action !== "publish_results",
                  )
                  .map(([action, title]) => (
                    <OperationForm
                      key={action}
                      title={title}
                      action={action}
                      envelope={false}
                      busy={busy}
                      send={send}
                      fields={[idField("weekId", "Fixture", weekOptions)]}
                    />
                  ))}
              </div>
              <RecordList
                items={list("imports")}
                columns={["created_at", "source_url", "state", "error"]}
              />
            </div>
          ) : null}
          {tab === "Prizes" ? (
            <div className={s.vertical}>
    {hiddenGems && <>
      {!row(hiddenGems.config).prize_cents && <OperationForm title="Approve the A$1,000 seasonal cash schedule" description={`A Grade: ${aud(CGL_CASH_PRIZE_CENTS.seasonal.A.champion)} / ${aud(CGL_CASH_PRIZE_CENTS.seasonal.A.runner_up)}. B Grade: ${aud(CGL_CASH_PRIZE_CENTS.seasonal.B.champion)} / ${aud(CGL_CASH_PRIZE_CENTS.seasonal.B.runner_up)}. Approval affects only this season.`}
        busy={busy} send={send} action="approve_season_one_prizes" envelope={false} fields={[{key:"seasonId", label:"Season", type:"hidden", initial:str(hiddenGems.id)},{key:"approved",type:"checkbox",label:"Approve these Season 1 amounts"}]} />}
      {!!row(hiddenGems.config).prize_cents && fixtures.filter(f => f.phase === "championship" && f.results_published).length === 10 && <OperationForm title="Prepare final cash prizes" description="All ten championship rounds must be final. Use Prizes to verify and approve recipients, then mark awarded only after the manual bank transfer. Do not enter bank details here."
        busy={busy} send={send} action="prepare_season_one_cash_prizes" envelope={false} fields={[{key:"seasonId", label:"Season", type:"hidden", initial:str(hiddenGems.id)},{key:"approved",type:"checkbox",label:"I have confirmed the final season standings"}]} />}
    </>}
              {list("prizes").some(prize => prize.kind === "credits" && ["awarded","claimed"].includes(str(prize.state))) && <OperationForm
                title="Reverse an awarded credit prize"
                description="Records an authorised reversal against remaining credits. A spent balance cannot be forced negative. Recalculate and republish corrected results after review."
                action="reverse_prize"
                envelope={false}
                busy={busy}
                send={send}
                fields={[idField("id","Award",list("prizes").filter(p => ["awarded","claimed"].includes(str(p.state)) && p.kind === "credits").map(p => ({value:str(p.id), label:str(playerNames.get(p.member_id)) + " | " + str(p.category) + " | " + str(p.amount)})))]}
              />}
              <OperationForm
                title="Create a championship or manual prize"
                description="Record the proposed award, then review and approve it. Cash values use cents; credit values use credits. Physical prizes need a claim deadline."
                action="save_prize"
                busy={busy}
                send={send}
                fields={[
                  idField("member_id", "Player", memberOptions),
                  idField("season_id", "Season", seasonOptions),
                  { key: "category", label: "Award category", required: true },
                  {
                    key: "kind",
                    label: "Prize type",
                    type: "select",
                    options: options(["credits", "cash", "physical"]),
                    required: true,
                  },
                  {
                    key: "amount",
                    label: "Amount / quantity",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "source_key",
                    label: "Unique award reference",
                    required: true,
                    help: "At least 12 characters. Reuse the same reference when retrying the same award.",
                  },
                  {
                    key: "claim_deadline",
                    label: "Physical prize claim deadline (Brisbane)",
                    type: "datetime",
                  },
                ]}
              />
              <RecordList
                items={list("prizes").map(prize => ({...prize, player:playerNames.get(prize.member_id)}))}
                columns={["category", "player", "kind", "amount", "state"]}
                onSelect={reasonRecord}
              />
              {!!selected.id && <OperationForm
                key={`prize-${str(selected.id, "")}`}
                title="Review / approve a prize"
                description="An approved credit prize is issued once. Cash and physical prizes require tracked fulfilment."
                action="review_prize"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "id",
                    label: "Prize ID", type:"hidden",
                    initial: str(selected.id, ""),
                    required: true,
                  },
                  {
                    key: "state",
                    label: "Prize status",
                    type: "select",
                    options: options([
                      "verified",
                      "approved",
                      "awarded",
                      "claimed",
                    ]),
                    required: true,
                  },
                ]}
              />}
            </div>
          ) : null}
          {tab === "Rewards shop" && <div className={s.vertical}>
              <h3>Rewards catalogue</h3>
              {!list("catalogue").length && <p>Add an item with a credit price, stock and pickup or dispatch. Make it available when members can redeem it.</p>}
              <RecordList
                items={list("catalogue")}
                columns={["name", "credit_price", "stock", "active"]}
                onSelect={(r) => setSelected({ ...r, _catalogue: true })}
              />
              <OperationForm
                key={`catalogue-${selected._catalogue ? str(selected.id) : "new"}`}
                title={selected._catalogue ? "Edit reward" : "Add reward"}
                action="save_catalogue"
                record={selected._catalogue ? selected : undefined}
                busy={busy}
                send={send}
                fields={[
                  { key: "name", label: "Reward name", required: true },
                  {
                    key: "description",
                    label: "Description",
                    type: "textarea",
                  },
                  {
                    key: "credit_price",
                    label: "Credit price",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "retail_cents",
                    label: "Retail price (cents)",
                    type: "number",
                  },
                  {
                    key: "cost_cents",
                    label: "CGS unit purchase cost (cents)",
                    type: "number",
                  },
                  {
                    key: "stock",
                    label: "Available stock",
                    type: "number",
                    initial: 0,
                  },
                  {
                    key: "active",
                    label: "Available for redemption",
                    type: "checkbox",
                  },
                  {
                    key: "fulfilment_method",
                    label: "Fulfilment",
                    type: "select",
                    options: options(["pickup", "dispatch", "digital"]),
                    initial: "pickup",
                  },
                  {
                    key: "available_from",
                    label: "Available from (Brisbane)",
                    type: "datetime",
                  },
                  {
                    key: "available_until",
                    label: "Available until (Brisbane)",
                    type: "datetime",
                  },
                ]}
              />
              <h3 style={{ fontSize: 23, fontWeight: 800 }}>Orders</h3>
              <RecordList
                items={list("orders").map(order => ({...order, player:playerNames.get(order.member_id), reward:list("catalogue").find(item => item.id === order.catalogue_id)?.name}))}
                columns={[
                  "player",
                  "reward",
                  "credits_spent",
                  "state",
                ]}
                onSelect={(r) => setSelected({ ...r, _order: true })}
              />
              {!!selected._order && <OperationForm
                key={`order-${str(selected.id, "")}`}
                title="Fulfil a reward order"
                action="fulfil_order"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "id",
                    label: "Order ID", type:"hidden",
                    initial: selected._order ? str(selected.id, "") : "",
                    required: true,
                  },
                  {
                    key: "state",
                    label: "Fulfilment status",
                    type: "select",
                    options: options(["ready", "dispatched", "collected"]),
                    required: true,
                  },
                ]}
              />}
            </div>}
          {tab === "Gifts" ? (
            <div className={s.vertical}>
              <RecordList
                items={list("gift_items")}
                columns={["name", "season_id", "unit_cost_cents", "stock"]}
                onSelect={reasonRecord}
              />
              <OperationForm
                key={`giftitem-${str(selected.id, "")}`}
                title="Seasonal gift catalogue"
                action="save_gift_item"
                record={selected._gift ? undefined : selected}
                busy={busy}
                send={send}
                fields={[
                  idField("season_id", "Season", seasonOptions),
                  { key: "name", label: "Gift name", required: true },
                  {
                    key: "unit_cost_cents",
                    label: "Unit cost (cents)",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "stock",
                    label: "Available stock",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "active",
                    label: "Active",
                    type: "checkbox",
                    initial: true,
                  },
                ]}
              />
              <OperationForm
                title="Review & allocate a member gift"
                description="Eligibility is checked against the membership, payment history and season. Duplicate allocations are blocked."
                action="allocate_gift"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  idField("memberId", "Player", memberOptions),
                  idField(
                    "giftItemId",
                    "Gift",
                    list("gift_items").map((r) => ({
                      value: str(r.id),
                      label: str(r.name),
                    })),
                  ),
                ]}
              />
              <RecordList
                items={list("gifts").map(gift => ({...gift, player:playerNames.get(gift.member_id),gift:list("gift_items").find(item => item.id === gift.gift_item_id)?.name}))}
                columns={["player", "gift", "state", "created_at"]}
                onSelect={(r) => setSelected({ ...r, _gift: true })}
              />
              {!!selected._gift && <OperationForm
                key={`gift-${str(selected.id, "")}`}
                title="Gift pickup / dispatch"
                action="fulfil_gift"
                envelope={false}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "id",
                    label: "Gift allocation ID", type:"hidden",
                    initial: selected._gift ? str(selected.id, "") : "",
                    required: true,
                  },
                  {
                    key: "state",
                    label: "Fulfilment status",
                    type: "select",
                    options: options(["ready", "dispatched", "collected"]),
                    required: true,
                  },
                ]}
              />}
            </div>
          ) : null}
          {tab === "Finance" ? (
            <Finance data={data} send={send} busy={busy} />
          ) : null}
          {tab === "Messages" ? (
            <div className={s.vertical}>
              <details className={a.task}><summary>Monday weekly email</summary><CglWeeklyAdmin token={token} /></details>
              {data.role==="super_admin" && (process.env.NEXT_PUBLIC_CGL_REPORTS==="true" || process.env.NEXT_PUBLIC_CGL_ROUND_SERVICE==="true") &&
                <details className={a.task}><summary>Post-round reports</summary><ReportAdmin token={token} data={data}/></details>}
              <details className={a.task}><summary>Round reminders</summary><RoundEmailPanel status={row(data.round_email)} /></details>
              <details className={a.task}><summary>Archive: Summer Swing recap</summary><SummerSwingRecapPanel recap={row(data.summer_swing_recap)} /></details>
              <OperationForm
                title="Publish a member notification"
                description="Preview the text here before adding it to a player's private clubhouse."
                action="notification"
                busy={busy}
                send={send}
                fields={[
                  idField("member_id", "Player", memberOptions),
                  { key: "title", label: "Subject", required: true },
                  {
                    key: "body",
                    label: "Message",
                    type: "textarea",
                    required: true,
                  },
                  {
                    key: "source_key",
                    label: "Unique notification reference",
                    required: true,
                    help: "Use a unique reference of at least 12 characters to prevent duplicate notices.",
                  },
                  {
                    key: "kind",
                    label: "Notice type",
                    type: "select",
                    options: options([
                      "welcome",
                      "payment",
                      "cancellation",
                      "season",
                      "qualifying",
                      "results",
                      "credits",
                      "expiry",
                      "prize",
                      "gift",
                    ]),
                    required: true,
                  },
                ]}
              />

            </div>
          ) : null}
          {tab === "Settings" ? (
            <div className={s.vertical}>
              <OperationForm
                title="Cancellation policy"
                settingKey="cancellation_policy"
                record={row(config.cancellation_policy)}
                action="save_settings"
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "mode",
                    label: "When cancellation takes effect",
                    type: "select",
                    options: options([
                      "season_boundary",
                      "paid_term",
                      "immediate",
                    ]),
                    required: true,
                  },
                  {
                    key: "approved",
                    label:
                      "CGS owner has confirmed this operating policy",
                    type: "checkbox",
                  },
                ]}
              />
              <OperationForm
                title="Annual championship formula"
                settingKey="annual_formula"
                record={row(config.annual_formula)}
                action="save_settings"
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "method",
                    label: "Method",
                    type: "select",
                    options: options(["pending", "sum", "best_seasons"]),
                    required: true,
                  },
                  {
                    key: "counted_seasons",
                    label: "Counted seasons for best-seasons method",
                    type: "number",
                    initial: 4,
                  },
                  {
                    key: "approved",
                    label: "CGS has approved this annual formula",
                    type: "checkbox",
                  },
                ]}
              />
              <OperationForm
                title="Division configuration"
                settingKey="divisions"
                record={row(config.divisions)}
                action="save_settings"
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "c_grade_enabled",
                    label:
                      "Explicitly activate future C Grade after participation review",
                    type: "checkbox",
                  },
                ]}
              />
              <OperationForm
                title="Membership terms approval"
                description="Record the reviewed document version. An approval here does not itself enable Square checkout or production billing."
                settingKey="legal"
                record={row(config.legal)}
                action="save_settings"
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "version",
                    label: "Approved terms version / document reference",
                    type: "textarea",
                    required: true,
                  },
                  {
                    key: "approved",
                    label:
                      "Final terms approved by CGS after the required review",
                    type: "checkbox",
                  },
                ]}
              />
              <RecordList
                items={list("plans").map(plan => ({...plan, price:aud(plan.price_cents)}))}
                columns={[
                  "code",
                  "name",
                  "price",
                  "billing_interval",
                  "active",
                ]}
                onSelect={reasonRecord}
              />
              <OperationForm
                key={`plan-${str(selected.code, "")}`}
                title="Membership pricing"
                action="save_plan"
                record={selected.code ? selected : undefined}
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "code",
                    label: "Plan",
                    type: "select",
                    options: options([
                      "annual",
                      "monthly",
                      "weekly",
                      "casual_registration",
                      "casual_season",
                    ]),
                    required: true,
                  },
                  { key: "name", label: "Display name", required: true },
                  {
                    key: "price_cents",
                    label: "AUD price (cents)",
                    type: "number",
                    required: true,
                  },
                  {
                    key: "billing_interval",
                    label: "Billing interval",
                    type: "select",
                    options: options(["annual", "monthly", "weekly", "once"]),
                    required: true,
                  },
                  {
                    key: "full_member",
                    label: "Full membership",
                    type: "checkbox",
                  },
                  {
                    key: "auto_renew",
                    label: "Automatic renewal",
                    type: "checkbox",
                  },
                  {
                    key: "active",
                    label: "Plan active",
                    type: "checkbox",
                    initial: true,
                  },
                  {
                    key: "config",
                    label: "Square variation / billing configuration",
                    type: "json",
                    initial: "{}",
                  },
                ]}
              />
              <details className={a.task}><summary>Advanced settings</summary>
              <OperationForm
                key={`settings-${selected._setting ? str(selected.key) : "new"}`}
                title="League settings"
                description="Version and review rule changes before using them in a published competition. Approved customer terms are an independent requirement before production checkout can be enabled."
                action="save_settings"
                record={
                  selected._setting
                    ? { key: selected.key, value: selected.value }
                    : undefined
                }
                busy={busy}
                send={send}
                fields={[
                  {
                    key: "key",
                    label: "Configuration",
                    type: "select",
                    options: options([
                      "points",
                      "divisions",
                      "rewards",
                      "prizes",
                      "gifts",
                      "cancellation_policy",
                      "annual_formula",
                      "legal",
                      "sgt",
                      "financial",
                    ]),
                    required: true,
                  },
                  {
                    key: "value",
                    label: "Configuration values (JSON)",
                    type: "json",
                    initial: "{}",
                    required: true,
                  },
                ]}
              />
              <RecordList
                items={list("settings")}
                columns={["key", "updated_at"]}
                onSelect={(r) => setSelected({ ...r, _setting: true })}
              />
              {selected._setting ? (
                <pre className={s.json}>
                  {JSON.stringify(selected.value, null, 2)}
                </pre>
              ) : null}

              </details>
            </div>
          ) : null}
          {tab === "Audit log" ? (
            <>
              <div className={s.actions} style={{ margin: "0 0 20px" }}>
                <button
                  className={s.smallButton}
                  onClick={() => exportCsv(list("audit_events"), "audit")}
                >
                  <Download size={13} />
                  Export audit log
                </button>
              </div>
              <RecordList
                items={list("audit_events")}
                columns={["created_at", "actor", "action", "reason"]}
              />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
