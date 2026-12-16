import { isCglReminderAddress } from "./cgl-round-email";
import { CGL_SUMMER_SWING_COMPETITION_STATS, CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_PATH, CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";

export const CGL_SUMMER_SWING_RECAP_SEND_AT = "2026-12-14T12:00:00+10:00";

export type SummerSwingRecapResult = {
  course: string; label: string; gross: number; nett: number; grossToPar: string; nettToPar: string;
};

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] => Array.isArray(value)
  ? value.filter((item): item is Row => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
const id = (value: unknown) => /^(?:[1-9]\d{0,14})$/.test(String(value)) ? String(value) : "";

export function getSummerSwingRecapAudience(tour: Row | undefined, events: Row[]) {
  if (String(tour?.sgt_tour_id) !== CGL_SUMMER_SWING_TOUR_ID) return { registered: 0, recipients: [] };
  const registeredIds = new Set(events
    .filter((event) => String(event.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID && CGL_SUMMER_SWING_ROUND_IDS.includes(String(event.sgt_tournament_id)))
    .flatMap((event) => rows(event.registrations).map((record) => id(record.user_id))).filter(Boolean));
  const candidates = rows(tour?.members).flatMap((member) => {
    const playerId = id(member.user_id);
    if (!registeredIds.has(playerId) || ![true, 1, "1", "true"].some((flag) => flag === member.user_active)) return [];
    const email = typeof member.user_email === "string" ? member.user_email.toLowerCase().trim() : "";
    const name = typeof member.user_name === "string" ? member.user_name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80) : "";
    return [{ playerId, email, name }];
  });
  const duplicate = (key: "playerId" | "email") => {
    const seen = new Set<string>();
    return new Set(candidates.flatMap((candidate) => {
      if (seen.has(candidate[key])) return [candidate[key]];
      seen.add(candidate[key]);
      return [];
    }));
  };
  const duplicateIds = duplicate("playerId");
  const duplicateEmails = duplicate("email");
  return {
    registered: registeredIds.size,
    recipients: candidates.filter(({ playerId, email, name }) =>
      !!name && isCglReminderAddress(email) && !duplicateIds.has(playerId) && !duplicateEmails.has(email)),
  };
}

const site = "https://crossodoggolf.com";
const seriesLink = `${site}${CGL_SUMMER_SWING_COMPETITION_STATS}`;
const roundLink = `${site}/cgl/live?tour=${CGL_SUMMER_SWING_TOUR_ID}&tournament=${CGL_SUMMER_SWING_EVENT_IDS[0]}#competition-stats`;
const hubLink = `${site}${CGL_SUMMER_SWING_PATH}`;
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]!);

export function renderSummerSwingRecap({ name, closingDay, roundOneCardCount, personalResults = [], profileRef, test = false }: {
  name: string; closingDay: string | null; roundOneCardCount: number | null;
  personalResults?: SummerSwingRecapResult[]; profileRef?: string; test?: boolean;
}) {
  const greeting = `Hi ${name.replace(/[\r\n]+/g, " ").trim() || "golfer"},`;
  const subject = `${test ? "[Test] " : ""}Summer Swing | Your Week 1 recap`;
  const intro = "Thanks for being part of the Tee Lounge x CGS Summer Swing. Week 1 is in the books, but the series is still open.";
  const results = roundOneCardCount !== null
    ? `Windaroo Lakes has ${roundOneCardCount} ${roundOneCardCount === 1 ? "scorecard" : "scorecards"} in SGT so far. View the nett and scratch standings and the current prize leaders for closest to the pin, driving distance and putts made distance.`
    : "View the nett and scratch standings and the current prize leaders for closest to the pin, driving distance and putts made distance.";
  const format = "Play the seven rounds, including DPC Pebble, in any order across participating host venues. Your best four scores count; you need at least four rounds to qualify.";
  const deadline = closingDay ? `Play by ${closingDay} (Brisbane time). Check SGT for the event's closing time.` : "Check SGT for the official closing date and time.";
  const setup = "Need your number for the sim? Sign in to SGT and go to My Profile > Connect to GSPro.";
  const profile = profileRef && /^p_[A-Za-z0-9_-]{24}$/.test(profileRef) ? `${site}/cgl/players/sgt/${profileRef}` : null;
  const resultLine = (r: SummerSwingRecapResult) => `${r.nett} nett (${r.nettToPar}) | ${r.gross} gross (${r.grossToPar})`;
  const text = [
    greeting, "", intro, "",
    ...(personalResults.length ? ["Your completed SGT scorecards", ...personalResults.map((r) => `${r.label} / ${r.course}: ${resultLine(r)}`), ""] : []),
    ...(profile ? [`Your player profile: ${profile}`, ""] : []),
    results, `Series standings and prize stats: ${seriesLink}`,
    `Windaroo Lakes Round 1: ${roundLink}`, "", format, deadline, `Courses and venues: ${hubLink}`,
    "", setup, "https://simulatorgolftour.com/login", "", "Crossodog Golf League | Summer Swing entrant update",
  ].join("\n");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#eef2ec;color:#102b22;font:16px/1.55 Arial,sans-serif">
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="max-width:600px;margin:auto;background:#fff">
<tr><td style="background:#0b3024;color:#fff;padding:24px;border-bottom:4px solid #efca55">
<img src="${site}/cgl/cgl-logo-official.jpg" width="108" alt="Crossodog Golf League" style="display:block;height:auto;background:#fff">
<p style="margin:16px 0 4px;color:#f5d76f;font-size:13px;letter-spacing:2px;font-weight:bold">TEE LOUNGE &times; CGS${test ? " &middot; TEST EMAIL" : ""}</p>
<h1 style="font-size:34px;line-height:1.1;margin:0">Summer Swing<br>Week 1 recap</h1></td></tr>
<tr><td style="padding:20px 24px"><strong>${escapeHtml(greeting)}</strong><p>${intro}</p>
${personalResults.length ? `<p><strong>Your completed SGT scorecards</strong></p>
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" bgcolor="#edf4e7">${personalResults.map((r) => `<tr><td style="padding:12px 14px;border-bottom:1px solid #cfddcf"><div style="font-size:12px;color:#315e47;letter-spacing:1px;text-transform:uppercase">${escapeHtml(r.label)}</div><strong>${escapeHtml(r.course)}</strong><br><b>${r.nett} nett (${escapeHtml(r.nettToPar)})</b> &middot; ${r.gross} gross (${escapeHtml(r.grossToPar)})</td></tr>`).join("")}</table>` : ""}
${profile ? `<p><a href="${profile}" style="color:#194f36;font-weight:bold">View your CGL player profile</a></p>` : ""}
<p>${results}</p><a href="${seriesLink}" style="display:inline-block;padding:12px 16px;background:#efca55;color:#102b22;font-weight:bold;text-decoration:none">View standings &amp; prize stats</a>
<p><a href="${roundLink}" style="color:#194f36">Open Windaroo Lakes Round 1</a></p>
<div style="padding:16px;background:#edf4e7"><strong>Seven rounds. Best four count.</strong><p style="margin:4px 0">${format}</p><p style="margin:4px 0">${escapeHtml(deadline)}</p>
<a href="${hubLink}" style="color:#194f36">See courses and venues</a></div>
<p>${escapeHtml(setup)} <a href="https://simulatorgolftour.com/login" style="color:#194f36">Open SGT</a></p>
<p style="color:#476051;font-size:13px">Crossodog Golf League | Summer Swing entrant update</p></td></tr>
</table></body></html>`;
  return { subject, text, html };
}
