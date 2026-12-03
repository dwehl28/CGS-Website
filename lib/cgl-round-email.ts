export const CGL_ROUND_EMAIL_SCHEDULE = "Sunday at 6:00 pm Brisbane time";
const site = "https://crossodoggolf.com";
const sgt = "https://simulatorgolftour.com";
const setupGuide = "https://gspro.gitbook.io/gspro-knowledge-base/tournaments-main-menu/sgt-account";
const brisbane = "Australia/Brisbane";
const dateTime = new Intl.DateTimeFormat("en-AU", {
  weekday: "short", day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: brisbane, timeZoneName: "short",
});
const shortDate = new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: brisbane });
const shortTime = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: brisbane, timeZoneName: "short" });

type Course = { name?: string; segment?: string; tee?: string; yards?: number; par?: number };
type Detail = string | number | boolean | null | undefined;
export type CglRoundEmail = {
  week_id: string;
  season_name: string;
  round_name: string;
  phase: "qualification" | "championship";
  opens_at: string;
  closes_at: string;
  courses: Course[];
  conditions: Record<string, Detail>;
  settings: Record<string, Detail>;
  event_ids: string[];
  display_name: string;
  sgt_username: string;
  sgt_setup_id?: string | null;
  handicap: number | null;
  locked_handicap: number | null;
  division: string | null;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function isCglReminderAddress(value: string) {
  return value.length <= 254 && /^[^\s<>@,;]+@[^\s<>@,;]+\.[a-z]{2,}$/i.test(value)
    && !/(?:\.(?:invalid|local|test|example)|@example\.(?:com|net|org))$/i.test(value);
}

export function isCglSetupId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{8,30}$/.test(value);
}

export function renderCglRoundEmail(data: CglRoundEmail) {
  const qualifier = data.phase === "qualification";
  const setupId = isCglSetupId(data.sgt_setup_id) ? data.sgt_setup_id : null;
  const subject = `You're entered: ${data.round_name.replace(/[\r\n]+/g, " ")} | CGL`;
  const greeting = `Hi ${data.display_name.trim() || "golfer"},`;
  const intro = `Your SGT entry for ${data.round_name} is confirmed.`;
  const format = qualifier ? "18 holes / Individual stroke play" : "18 holes / Two 9-hole courses";
  const handicap = data.locked_handicap != null && data.division
    ? `${data.locked_handicap} (locked season handicap, Grade ${data.division})`
    : data.handicap != null ? `${data.handicap} (verified SGT handicap)` : "Not yet verified";
  const facts = [
    ["Opens", dateTime.format(new Date(data.opens_at))],
    ["Score submission deadline", dateTime.format(new Date(data.closes_at))],
    ["Format", format],
    ["SGT username", data.sgt_username],
    ...(setupId ? [["SGT ID", setupId]] : []),
    ["Handicap", handicap],
  ];
  const courses = data.courses.map((course, index) => [
    course.name || `Course ${index + 1}`,
    [
      ({ full_18: "Holes 1-18", front_9: "Front 9", back_9: "Back 9" } as Record<string, string>)[course.segment ?? ""],
      course.tee && `${course.tee} tees`, course.yards && `${course.yards} yd`, course.par && `Par ${course.par}`,
    ].filter(Boolean).join(" | "),
  ]);
  const conditions = [
    ["Wind", data.conditions.wind],
    ["Green speed", data.conditions.greenSpeed ? `Stimp ${data.conditions.greenSpeed}` : null],
    ["Green firmness", data.conditions.greenFirmness],
    ["Fairway firmness", data.conditions.fairwayFirmness],
    ["Pins", data.settings.pins ?? data.conditions.pins],
    ["Putting", data.settings.putting ?? data.conditions.putting],
    ["Gimmies", data.settings.gimmies ?? data.conditions.gimmies],
    ["Weather", data.conditions.weather],
    ["Mulligans", data.conditions.mulligans === false ? "Disabled" : null],
    ["Attempts", data.conditions.attempts],
  ].flatMap(([label, value]) => typeof value === "string" || typeof value === "number" ? [[String(label), String(value)]] : []);
  const events = data.event_ids.filter((id) => /^\d+$/.test(id)).map((id, index, ids) => [
    ids.length === 1 ? "Open SGT event" : `Open SGT event ${index + 1}`, `${sgt}/tournament/${id}`,
  ]);
  const links = [
    ["CGL season calendar", `${site}/cgl/calendar`],
    ...(!qualifier ? [["CGL standings", `${site}/cgl/leaderboard`]] : []),
    ["GSPro setup guide", setupGuide],
    ["CGL rules and handicaps", `${site}/cgl/rules`],
  ];
  const setup = setupId
    ? "Enter your exact username and SGT ID in GSPro's player settings. Keep your SGT ID private; do not forward this email."
    : "To get your SGT ID, sign in to SGT and choose My Profile > Connect to GSPro.";
  if (!setupId) links.unshift(["Sign in to get your SGT ID", `${sgt}/login`]);
  const recorded = qualifier ? "Qualifying scores count toward eligibility, not championship standings." : "Play both approved nines and submit before the deadline.";
  const footer = "Crossodog Golf League / Sent to confirmed SGT entrants.";
  const e = escapeHtml;
  const eyebrow = "font:700 11px/1.45 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;";
  const link = ([label, url]: string[]) =>
    `<a href="${e(url)}" style="color:#144569;font-weight:bold;text-decoration:underline">${e(label)}</a>`;
  const button = ([label, url]: string[]) =>
    `<a href="${e(url)}" style="display:inline-block;background:#b1ed38;color:#091d37;border-radius:4px;padding:11px 17px;text-decoration:none;font-size:14px;font-weight:bold">${e(label)} &nbsp;&rarr;</a>`;
  const timeTile = (label: string, timestamp: string, background: string) => {
    const date = new Date(timestamp);
    return `<td width="50%" bgcolor="${background}" style="padding:12px;vertical-align:top">
      <div style="${eyebrow}color:#344d43">${label}</div>
      <div style="font-size:19px;line-height:1.3;font-weight:bold;margin:3px 0">${e(shortDate.format(date))}</div>
      <div style="font-size:13px;color:#3a5367">${e(shortTime.format(date))}</div></td>`;
  };
  const text = [
    greeting, "", intro, "", ...facts.map((r) => r.join(": ")), "",
    "Courses", ...courses.map((r) => r.filter(Boolean).join(": ")), "",
    ...(conditions.length ? ["Round settings", ...conditions.map((r) => r.join(": ")), ""] : []),
    recorded, setup, "", ...[...events, ...links].map((r) => r.join(": ")), "", footer,
  ].join("\n");
  const settingsRows = conditions.map(([label, value], index) => {
    if (index % 2) return "";
    const cell = (key: string, detail: string) => `<td width="50%" style="padding:9px 10px;vertical-align:top;border-bottom:1px solid #dce6dc">
      <div style="${eyebrow}color:#3a5367">${e(key)}</div><strong style="font-size:14px">${e(detail)}</strong></td>`;
    const next = conditions[index + 1];
    return `<tr>${cell(label, value)}${next ? cell(next[0], next[1]) : '<td width="50%"></td>'}</tr>`;
  }).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${e(subject)}</title></head>
<body style="margin:0;background:#eaf0ea;color:#091d37;font:15px/1.5 Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Entry confirmed. Here are your play window, course settings and sim booth details.</div>
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" bgcolor="#eaf0ea">
<tr><td align="center" style="padding:16px 8px">
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="max-width:600px;background:#ffffff;text-align:left">
<tr><td bgcolor="#091d37" style="padding:20px;border-bottom:5px solid #b1ed38;color:#fff;background-color:#091d37;background-image:linear-gradient(115deg,#091d37 20%,#123f41 100%)">
  <img src="${site}/cgl/cgl-logo-official.jpg" width="112" alt="Crossodog Golf League" style="display:block;height:auto;border:0;background:#fff">
  <p style="${eyebrow}margin:16px 0 3px;color:#c5f376">Entry confirmed &nbsp;/&nbsp; ${e(data.season_name)}</p>
  <h1 style="margin:0;font-size:34px;line-height:1.1;letter-spacing:-1px">${e(data.round_name)}</h1>
  <p style="margin:6px 0 0;font-weight:bold;color:#dee9f3">${e(format)}</p>
</td></tr>
<tr><td style="padding:16px 16px 0">
  <table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr>
    ${timeTile("Opens", data.opens_at, "#eff4f6")}${timeTile("Submit by", data.closes_at, "#eaf6d6")}
  </tr></table>
  <p style="margin:12px 0 16px">${e(greeting)} you&rsquo;re in. Here&rsquo;s everything you need at the booth.</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#102b44" style="color:#fff">
  <tr><td style="padding:15px 16px;border-left:4px solid #b1ed38">
    <h2 style="${eyebrow}margin:0 0 10px;color:#c5f376">Sim booth setup</h2>
    <div style="${eyebrow}color:#c5d7e6">SGT username</div>
    <div style="font-size:18px;font-weight:bold;overflow-wrap:anywhere;word-break:break-word">${e(data.sgt_username)}</div>
    ${setupId ? `<div style="${eyebrow}margin-top:9px;color:#c5d7e6">SGT ID</div>
    <div style="color:#dcffa2;font:bold 16px/1.5 Consolas,'Courier New',monospace;overflow-wrap:anywhere;word-break:break-all">${e(setupId)}</div>` : ""}
    <p style="margin:9px 0 0;font-size:13px;color:#e1ecf5">${e(setup)}</p>
    ${setupId ? "" : `<p style="margin:10px 0 0">${button(links[0])}</p>`}
  </td></tr></table>
  <p style="margin:10px 0 0;color:#36536b;font-size:13px"><strong>Handicap:</strong> ${e(handicap)}</p>
  <h2 style="margin:17px 0 7px;font-size:21px">${qualifier ? "Your course" : "Your courses"}</h2>
  ${courses.map(([name, detail], index) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f0f4f6" style="margin-bottom:8px">
    <tr><td style="padding:12px 14px;border-left:3px solid #274564">
      <p style="${eyebrow}margin:0;color:#3a5367">Course ${String(index + 1).padStart(2, "0")}</p>
      <p style="font-size:17px;font-weight:bold;margin:2px 0">${e(name)}</p>
      <p style="font-size:13px;color:#36536b;margin:1px 0">${e(detail)}</p>
      ${events[index] ? `<p style="margin:10px 0 0">${button(events[index])}</p>` : ""}
    </td></tr></table>`).join("")}
  ${events.slice(courses.length).map((event) => `<p>${button(event)}</p>`).join("")}
  ${settingsRows ? `<h2 style="margin:16px 0 4px;font-size:21px">Playing conditions</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f5f8f3">${settingsRows}</table>` : ""}
  <p style="color:#36536b;font-size:13px;margin:12px 0">${e(recorded)}</p>
</td></tr>
<tr><td bgcolor="#ecf3eb" style="padding:14px 16px;border-top:1px solid #d8e3d7;font-size:13px">
  <p style="margin:0 0 6px;line-height:1.9">${(setupId ? links : links.slice(1)).map(link).join(" &nbsp;&middot;&nbsp; ")}</p>
  <p style="margin:0;color:#40596a">${e(footer)}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export const CGL_ROUND_EMAIL_EXAMPLE: CglRoundEmail = {
  week_id: "example", season_name: "Hidden Gems Tour", round_name: "Qualification 1",
  phase: "qualification", opens_at: "2027-02-08T00:00:00+10:00", closes_at: "2027-02-14T23:59:59+10:00",
  courses: [{ name: "Example Golf Club", segment: "full_18", tee: "Regular", par: 72 }],
  conditions: { wind: "Calm", greenSpeed: 10, attempts: 1 },
  settings: { pins: "Medium", gimmies: "6 ft" }, event_ids: ["85268"],
  display_name: "Sample Golfer", sgt_username: "ExampleSGT", sgt_setup_id: "00000000000000000",
  handicap: 8.4, locked_handicap: null, division: null,
};
