export const CGL_ROUND_EMAIL_SCHEDULE = "Sunday at 6:00 pm Brisbane time";
const site = "https://crossodoggolf.com";
const sgt = "https://simulatorgolftour.com";
const dateTime = new Intl.DateTimeFormat("en-AU", {
  weekday: "short", day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane", timeZoneName: "short",
});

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

export function renderCglRoundEmail(data: CglRoundEmail) {
  const qualifier = data.phase === "qualification";
  const subject = `You're entered: ${data.round_name.replace(/[\r\n]+/g, " ")} | CGL`;
  const greeting = `Hi ${data.display_name.trim() || "golfer"},`;
  const intro = `Your SGT entry for ${data.round_name} is confirmed. Here's what you need before play opens.`;
  const facts = [
    ["Opens", dateTime.format(new Date(data.opens_at))],
    ["Score submission deadline", dateTime.format(new Date(data.closes_at))],
    ["Format", qualifier ? "18 holes on one course (individual stroke play)" : "Two 9-hole courses (18 holes total)"],
    ["SGT username", data.sgt_username],
    ["Handicap", data.locked_handicap != null && data.division
      ? `${data.locked_handicap} (locked season handicap, Grade ${data.division})`
      : data.handicap != null ? `${data.handicap} (verified SGT handicap)` : "Not yet verified"],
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
  const links = [
    ...data.event_ids.filter((id) => /^\d+$/.test(id)).map((id, index) => [
      data.event_ids.length === 1 ? "Open SGT event" : `Open SGT event ${index + 1}`, `${sgt}/tournament/${id}`,
    ]),
    ["CGL season calendar", `${site}/cgl/calendar`],
    ...(!qualifier ? [["CGL standings", `${site}/cgl/leaderboard`]] : []),
    ["SGT / GSPro getting started", "https://www.simulatorgolftour.com/docs"],
    ["CGL rules and handicaps", `${site}/cgl/rules`],
  ];
  const setup = "Need to link your simulator? Sign in to SGT and open Connect to GSPro on your profile. Keep your GSPro UID private.";
  const recorded = qualifier ? "Qualifying scores count toward eligibility, not championship standings." : "Play both approved nines and submit before the deadline.";
  const footer = "Crossodog Golf League | This round notice was sent because your SGT entry was confirmed.";
  const list = (items: string[][]) => items.map(([name, value]) =>
    `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;font-weight:bold">${escapeHtml(name)}</td><td style="padding:6px 0;vertical-align:top">${escapeHtml(value)}</td></tr>`,
  ).join("");
  const text = [
    greeting, "", intro, "", ...facts.map((r) => r.join(": ")), "",
    "Courses", ...courses.map((r) => r.filter(Boolean).join(": ")), "",
    ...(conditions.length ? ["Round settings", ...conditions.map((r) => r.join(": ")), ""] : []),
    recorded, setup, "", ...links.map((r) => r.join(": ")), "", footer,
  ].join("\n");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<body style="margin:0;background:#eff4eb;color:#091d37;font-family:Arial,sans-serif;line-height:1.55">
<div style="max-width:620px;margin:0 auto;background:#fff">
<div style="background:#091d37;border-bottom:5px solid #a9e82a;padding:24px;color:#fff">
<img src="${site}/cgl/cgl-logo-official.jpg" width="140" alt="Crossodog Golf League" style="display:block;max-width:100%;height:auto">
<p style="margin-bottom:0;color:#c1ef65;font-size:14px;font-weight:bold">${escapeHtml(data.season_name)} | ENTRY CONFIRMED</p>
<h1 style="margin:4px 0 0;font-size:29px;line-height:1.2">${escapeHtml(data.round_name)}</h1></div>
<div style="padding:24px"><p>${escapeHtml(greeting)}</p><p>${escapeHtml(intro)}</p>
<table style="width:100%;border-collapse:collapse;font-size:15px">${list(facts)}</table>
<h2 style="font-size:20px;margin-bottom:4px">Courses</h2><table style="width:100%;font-size:15px">${list(courses)}</table>
${conditions.length ? `<h2 style="font-size:20px;margin-bottom:4px">Round settings</h2><table style="width:100%;font-size:15px">${list(conditions)}</table>` : ""}
<p>${escapeHtml(recorded)}</p><p>${escapeHtml(setup)}</p>
${links.map(([label, url], index) => `<p><a style="${index ? "color:#12426d" : "display:inline-block;padding:10px 16px;background:#a9e82a;color:#091d37;text-decoration:none;font-weight:bold"}" href="${escapeHtml(url)}">${escapeHtml(label)}</a></p>`).join("")}
<p style="padding-top:12px;border-top:1px solid #c9d3cb;font-size:13px;color:#486075">${escapeHtml(footer)}</p></div></div></body></html>`;
  return { subject, text, html };
}

export const CGL_ROUND_EMAIL_EXAMPLE: CglRoundEmail = {
  week_id: "example", season_name: "Hidden Gems Tour", round_name: "Qualification 1 (sample)",
  phase: "qualification", opens_at: "2027-02-08T00:00:00+10:00", closes_at: "2027-02-14T23:59:59+10:00",
  courses: [{ name: "Example Golf Club", segment: "full_18", tee: "Regular", par: 72 }],
  conditions: { wind: "Calm", greenSpeed: 10, attempts: 1 },
  settings: { pins: "Medium", gimmies: "6 ft" }, event_ids: [],
  display_name: "Sample Golfer", sgt_username: "ExampleSGT", handicap: 8.4, locked_handicap: null, division: null,
};
