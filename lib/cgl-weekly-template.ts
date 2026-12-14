import { isCglSetupId } from "./cgl-round-email";
import { CGL_WEEKLY_REQUIRED, weeklyDay, weeklyFreshness, weeklyTimestamp, type WeeklyCard, type WeeklyPlayerReport } from "./cgl-weekly";
import { CGL_SUMMER_SWING_COMPETITION_STATS, CGL_SUMMER_SWING_PATH, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { siteConfig, socialLinks } from "./site-content";

const site = "https://crossodoggolf.com";
const official = "https://simulatorgolftour.com";
const logo = `${site}/cgl/cgl-logo-official.jpg`;
const instagram = socialLinks.find((link) => link.label === "Instagram")?.href;
const font = "Arial,Helvetica,sans-serif";
const rows = 'role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"';
const e = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);
const href = (path: string) => `${site}${path}`;
const roundHref = (event: string) => href(`/cgl/live?tour=${CGL_SUMMER_SWING_TOUR_ID}&tournament=${encodeURIComponent(event)}#live-board`);
const allPrizes = [
  ["nett", "Overall Nett Championship", "Odyssey TRTL putter"],
  ["scratch", "Scratch Championship", "Lexus golf polo"],
  ["drive", "King of the Tee", "Titleist Pro V1 balls and tees"],
  ["putt", "Putting Master", "PuttView system"],
  ["pin", "Pin Hunter", "A round at Kooralbyn"],
] as const;

const rankText = (rank: WeeklyPlayerReport["net"], completed: number) => !rank.current ? "Not yet ranked" :
  `#${rank.current.position}${completed < CGL_WEEKLY_REQUIRED ? " provisional" : ""} · ${rank.current.value}${rank.move ? ` · ${rank.move > 0 ? "up" : "down"} ${Math.abs(rank.move)}` : ""}`;
const wrapText = (items: (string | false | null | undefined)[]) => items.filter((item) => item !== false && item != null).join("\n");

export const CGL_WEEKLY_DEFAULT_BRAND = {
  title: "Crossodog Golf League", shortTitle: "CGL", partner: "", ink: "#0b1d38", accent: "#c4ec53", paper: "#eff2f5", tint: "#e8edf3",
};
export const CGL_WEEKLY_SUMMER_BRAND = {
  title: "Summer Swing Series", shortTitle: "Summer Swing", partner: "Competition partner: The Tee Lounge",
  ink: "#123729", accent: "#efc650", paper: "#f1eee3", tint: "#e9eee1",
};

export function renderCglWeekly(report: WeeklyPlayerReport, { test = false, brand = CGL_WEEKLY_SUMMER_BRAND } = {}) {
  const { snapshot: s, player, completed, needed, courses, available, personal, intro, newCards, weekKnown, stats, bands, spotlight, verified, daysLeft } = report;
  const show = (section: typeof s.options.hidden[number]) => !s.options.hidden.includes(section);
  const period = `${weeklyDay(s.issue.start)} to ${weeklyDay(s.issue.end)}`;
  const week = String(s.issue.week).padStart(2, "0");
  const subject = `${test ? "[Test] " : ""}The CGL Weekly | ${brand.shortTitle} - Week ${s.issue.week}`;
  const preheader = completed ? "Your scorecards, qualification progress, prize race and next courses." :
    "Your series entry, first-round checklist and places to play.";
  const profile = href(`/cgl/players/sgt/${encodeURIComponent(player.ref)}`);
  const venues = href(`${CGL_SUMMER_SWING_PATH}#summer-hosts`);
  const target = href(CGL_SUMMER_SWING_COMPETITION_STATS);
  const news = [
    `${s.players.length} registered`, `${report.activePlayers} with a completed standard round`, `${report.standardCards} completed standard scorecards`,
  ];
  const setup = isCglSetupId(verified?.setupId) ? verified.setupId : null;
  const handicap = verified?.handicap ?? "Unverified";
  const handicapHint = verified?.handicap ? verified.handicapStatus ?? "Unverified" : "No verified value shown";
  const qualification = needed ? `${needed} more standard ${needed === 1 ? "round" : "rounds"} to reach the minimum.` : "Four-round minimum met. Official eligibility still follows SGT and event rules.";
  const next = available === 0 ? "Follow the official results." : completed === 0 ? "Book your first Summer Swing round." :
    needed ? "Play your next standard round." : "Improve your best four scores.";
  const highlightedCards = newCards.length ? newCards : personal;
  const resultsHeading = newCards.length ? (newCards.every((card) => card.completedAt) ? "Your week in review" : "Newly recorded since last issue") : "Scorecards on file";
  const recapNote = newCards.length && newCards.some((card) => !card.completedAt) ? "New to the snapshot, not a confirmed date played." :
    !newCards.length && weekKnown ? "No new scorecards could be confirmed this week. Cumulative results are shown below." :
    !newCards.length ? "SGT has not supplied play dates or a previous weekly snapshot for comparison. These are cumulative results." : "";
  const leagueNote = "Official SGT series rankings are shown only when published. A rank before four standard rounds is provisional.";
  const prizeText = allPrizes.map(([key, label, prize]) => {
    if (key === "nett" || key === "scratch") return { label, prize, value: rankText(key === "nett" ? report.net : report.gross, completed) };
    const race = s.prizes.find((stat) => stat.key === key);
    const best = race?.leaders[0], mine = race?.leaders.find((entry) => entry.playerRef === player.ref);
    return { label, prize, value: best
      ? `${s.prizeCourse} leader: ${best.name}, ${best.value}${best.detail ? ` (${best.detail})` : ""}.${mine ? ` Your published round result: ${mine.value}.` : ""}`
      : "No verified round leader in this snapshot." };
  });
  const podium = (table: typeof s.net) => table.slice(0, 3).map((row) => {
    const meetsMinimum = row.playerRef && s.cards.filter((card) => card.player === row.playerRef && card.round !== null).length >= CGL_WEEKLY_REQUIRED;
    return `#${row.position} ${row.name} · ${row.value}${meetsMinimum ? "" : " (provisional)"}`;
  });
  const source = `${weeklyFreshness(s.synced,Date.parse(s.captured)) === "cached" ? "Using last confirmed SGT data from" : "SGT checked"} ${weeklyTimestamp(s.synced)}. Edition compiled ${weeklyTimestamp(s.captured)}.`;
  const courseText = (course: typeof courses[number]) => `Round ${course.round} · ${course.course} · ${course.status}${course.card ? ` · ${report.score(course.card, "net")} nett` : ""} · ${weeklyDay(course.from)} to ${weeklyDay(course.to)}`;
  const cardLabel = (card: WeeklyCard) => card.round === null ? "Bonus round" : `Round ${String(card.round).padStart(2, "0")}`;
  const cardDetails = (card: WeeklyCard) => [
    card.completedAt ? `Recorded complete ${weeklyTimestamp(card.completedAt)}` : "",
    card.nettRank ? `Round nett #${card.nettRank}` : "",
    card.grossRank ? `Round scratch #${card.grossRank}` : "",
  ].filter(Boolean).join(" · ");
  const split = bands.map((value, i) => `${["Eagle or better","Birdie","Par","Bogey","Double or worse"][i]} ${value}`);

  const text = wrapText([
    "THE CGL WEEKLY", `${brand.title} | WEEK ${week} | ${period}`, test && "Single-recipient test",
    brand.partner, "", `Hi ${report.name},`, intro, "",
    `SGT username: ${player.name}`, setup ? `GSPro / SGT setup number: ${setup}` : `Find your setup number: ${official}/login`,
    `Handicap: ${handicap}${verified?.handicap ? ` (${handicapHint})` : ""}`, verified?.venue && `Preferred facility: ${verified.venue}`, "Keep this email handy for your next simulator session.",
    `Your profile: ${profile}`, "",
    "CHAMPIONSHIP AT A GLANCE",
    `${completed} of ${courses.length} standard rounds completed. ${qualification}`,
    `Nett championship: ${rankText(report.net, completed)}. Scratch championship: ${rankText(report.gross, completed)}.`, "",
    ...(highlightedCards.length ? [resultsHeading.toUpperCase(), recapNote, ...highlightedCards.flatMap((card) => [
      `${cardLabel(card)} / ${card.course}: ${report.score(card, "net")} nett | ${report.score(card, "gross")} gross`, cardDetails(card), roundHref(card.tournament),
    ]), ""] : []),
    ...(show("performance") && stats.length ? ["YOUR GAME IN NUMBERS", ...stats.map((stat) => `${stat.label}: ${stat.value} (${stat.scope})`), completed ? split.join(" · ") : "", ""] : []),
    ...(show("prizes") ? ["THE PRIZE RACE", "Round leaders are reference results, not series prize positions.", ...prizeText.map((prize) => `${prize.label} | ${prize.prize} | ${prize.value}`), ""] : []),
    ...(show("league") ? ["AROUND THE LEAGUE", news.join(" · "), s.options.announcement, leagueNote,
      ...(s.net.length ? ["SGT nett top three", ...podium(s.net)] : []),
      ...(s.gross.length ? ["SGT scratch top three", ...podium(s.gross)] : []),
      ...(!s.net.length && !s.gross.length ? ["Series rankings not yet published by SGT."] : []), ""] : []),
    ...(show("facility") && spotlight ? [`FACILITY SPOTLIGHT | ${spotlight.name} · ${spotlight.place}`, `Booking: ${spotlight.url}`, ""] : []),
    ...(show("courses") ? ["YOUR STANDARD ROUNDS", "Play in any order. The bonus event is separate.", ...courses.flatMap((course) => [courseText(course), roundHref(course.tournament)]), ""] : []),
    "WHAT'S NEXT", next, `${available} remaining available. ${daysLeft} days to the closing date.`,
    `Scheduled close: ${weeklyDay(s.closes)} (Brisbane). Check SGT for the exact closing time.`,
    `Competition stats: ${target}`, `Find a simulator: ${venues}`, "", source,
    "Crossodog Golf League | Your Game. Your League.", `Event hub: ${href(CGL_SUMMER_SWING_PATH)}`,
    instagram && `Instagram: ${instagram}`,
    `Competition entrant update. Replies and preferences: ${siteConfig.email}.`,
  ]);

  const table = (body: string) => `<table ${rows}>${body}</table>`;
  const section = (n: string, heading: string, body: string) => `<tr><td class="pad" bgcolor="#ffffff" style="padding:22px 28px;border-top:1px solid #d7e1d8;color:#172e25">
<div style="font:700 11px/1.4 ${font};letter-spacing:2px;color:#456553">${n} / THE CGL WEEKLY</div>
<h2 style="margin:4px 0 12px;color:${brand.ink};font:700 25px/1.12 ${font};letter-spacing:-.4px">${e(heading)}</h2>${body}</td></tr>`;
  const p = (value: string) => `<p style="margin:8px 0;line-height:1.5">${e(value)}</p>`;
  const link = (label: string, url: string) => `<a href="${e(url)}" style="color:#174f38;text-decoration:underline;font-weight:bold">${e(label)}</a>`;
  const button = (label: string, url: string) => `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:12px 0"><tr><td bgcolor="${brand.accent}" style="mso-padding-alt:11px 15px"><a href="${e(url)}" style="display:inline-block;padding:11px 15px;color:#122a20;font-weight:bold;text-decoration:none">${e(label)} &rarr;</a></td></tr></table>`;
  const tile = (value: string, label: string, hint = "") => `<td width="50%" bgcolor="${brand.tint}" style="vertical-align:top;padding:12px;border:2px solid #fff;color:${brand.ink}">
<div style="font:700 11px/1.4 ${font};letter-spacing:.9px;text-transform:uppercase">${e(label)}</div><div style="font:700 24px/1.15 ${font};margin:4px 0">${e(value)}</div>
${hint ? `<div style="font-size:12px;color:#3d5849">${e(hint)}</div>` : ""}</td>`;
  const progress = `<table ${rows} aria-hidden="true"><tr>${courses.map((_, i) =>
    `<td width="16%" height="10" bgcolor="${i < completed ? brand.ink : "#cad6c9"}" style="border-right:3px solid #fff;font-size:0;line-height:0">&nbsp;</td>`).join("")}</tr></table>`;
  const tiles = stats.map((stat, i) => i % 2 === 0 ? `<tr>${tile(stat.value, stat.label, stat.scope)}${stats[i + 1] ? tile(stats[i+1].value, stats[i+1].label, stats[i+1].scope) : '<td width="50%"></td>'}</tr>` : "").join("");
  const splitPaint = ["#14533e","#36775a","#91a78b","#c09c43","#7b4c38"];
  const splitTotal = bands.reduce((sum, count) => sum + count, 0);
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light"><title>${e(subject)}</title>
<style>@media screen and (max-width:480px){.pad{padding-left:16px!important;padding-right:16px!important}.mast{font-size:40px!important}.mini{font-size:12px!important}}</style></head>
<body style="margin:0;background:${brand.paper};font:15px/1.5 ${font};color:#172e25">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${e(preheader)}</div>
<table ${rows} bgcolor="${brand.paper}"><tr><td align="center" style="padding:12px 6px">
<!--[if mso]><table role="presentation" width="624" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table ${rows} style="max-width:624px;text-align:left">
<tr><td class="pad" bgcolor="${brand.ink}" style="padding:24px 28px;color:#fff;border-bottom:5px solid ${brand.accent}">
<table ${rows}><tr><td><img src="${logo}" alt="Crossodog Golf League" width="104" style="width:104px;height:auto;background:#fff;display:block;border:0"></td><td align="right" style="color:${brand.accent};font:700 12px/1.4 ${font};letter-spacing:1px">WEEK ${week}${test ? "<br>TEST EDITION" : ""}</td></tr></table>
<h1 class="mast" style="font:800 51px/.98 ${font};letter-spacing:-2.5px;margin:22px 0 7px;color:#fff">The CGL Weekly</h1>
<div style="font-size:20px;font-weight:bold;color:${brand.accent}">${e(brand.title)}</div>
<div style="margin:4px 0;color:#e9f1e8;font-size:13px">${e(period)} &middot; Brisbane${brand.partner ? `<br>${e(brand.partner)}` : ""}</div>
</td></tr>
${section("01", `Hi ${report.name},`, p(intro) + table(`<tr>${tile(player.name, "SGT username")}${tile(handicap, "Handicap", handicapHint)}</tr><tr>${tile(setup ?? "Find in SGT", "GSPro / SGT setup number", setup ? "Keep this email handy at the simulator" : "My Profile > Connect to GSPro")}${tile(verified?.venue ?? "See host venues", "Simulator facility")}</tr>`) + button("View my player profile", profile) + (!setup ? link("Open SGT to retrieve your number", `${official}/login`) : ""))}
${section("02", "Championship at a glance", `<div style="font:800 42px/1.1 ${font};letter-spacing:-1.5px;color:${brand.ink}">${completed} / ${courses.length}</div><strong>Standard rounds complete</strong>` + p(qualification) + progress +
table(`<tr>${tile(rankText(report.net, completed), "Overall nett")}${tile(rankText(report.gross, completed), "Overall scratch")}</tr>`) + p(`${courses.length - completed} standard rounds remaining. Your best four count; bonus rounds are separate.`))}
${highlightedCards.length ? section("03", resultsHeading, (recapNote ? p(recapNote) : "") + highlightedCards.map((card) =>
  `<div style="padding-top:12px;margin-top:9px;border-top:1px solid #cedbce"><div style="font:700 11px/1.5 ${font};letter-spacing:1px;color:#456553;text-transform:uppercase">${e(cardLabel(card))}</div>
<div style="font:bold 19px/1.22 ${font};margin:2px 0 6px">${link(card.course, roundHref(card.tournament))}</div>` +
table(`<tr>${tile(report.score(card, "net"), "Nett")}${tile(report.score(card, "gross"), "Gross")}</tr>`) + (cardDetails(card) ? p(cardDetails(card)) : "") + "</div>").join("")) : ""}
${show("performance") && stats.length ? section("04", "Your game in numbers", table(tiles) + (splitTotal > 0 ?
  `<p style="margin:12px 0 4px"><strong>Gross scoring mix</strong> &middot; ${splitTotal} standard holes</p>
<table ${rows} aria-hidden="true"><tr>${bands.map((value,i) => value ? `<td width="${Math.round(value*100/splitTotal)}%" height="10" bgcolor="${splitPaint[i]}" style="font-size:0;line-height:0">&nbsp;</td>` : "").join("")}</tr></table><p style="font-size:12px;margin:4px 0">${e(split.join(" · "))}</p>` : "")) : ""}
${show("prizes") ? section("05", "The prize race", p("Round leaders are reference results, not series prize positions.") + table(prizeText.map((line) =>
  `<tr><td style="padding:9px 0;border-bottom:1px solid #e1e8de"><strong>${e(line.label)}</strong><span style="color:#456553"> &middot; ${e(line.prize)}</span><br>${e(line.value)}</td></tr>`).join("")) + button("View standings and prize stats", target)) : ""}
${show("league") ? section("06", "Around the league", p(news.join(" · ")) + (s.options.announcement ? p(s.options.announcement) : "") +
  (s.net.length ? `<strong>SGT nett top three</strong>${podium(s.net).map(p).join("")}` : "") +
  (s.gross.length ? `<strong>SGT scratch top three</strong>${podium(s.gross).map(p).join("")}` : "") +
  p(!s.net.length && !s.gross.length ? "Series rankings are not yet published by SGT." : leagueNote)) : ""}
${show("facility") && spotlight ? section("07", "Facility spotlight",
  `<table ${rows} bgcolor="${brand.tint}"><tr><td width="105" style="padding:12px"><img src="${href(`/cgl/summer-swing-${spotlight.artwork}.webp`)}" alt="${e(spotlight.name)}" width="104" style="width:104px;height:auto;display:block;border:0"></td>
<td style="padding:12px;color:${brand.ink}"><strong>${e(spotlight.name)}</strong><br>${e(spotlight.place)}<br>${link("Book directly", spotlight.url)}</td></tr></table>`) : ""}
${show("courses") ? section("08", "Your standard rounds", p("Play in any order. Bonus rounds do not count toward the minimum.") + table(courses.map((course) =>
  `<tr><td style="padding:8px 0;border-bottom:1px solid #e1e8de"><span style="font-weight:bold">R${course.round}</span> &nbsp;${link(course.course, roundHref(course.tournament))}<br><span class="mini" style="color:#456553;font-size:13px">${e(course.status)}${course.card ? ` · ${e(report.score(course.card, "net"))} nett` : ""} · ${e(weeklyDay(course.from))} to ${e(weeklyDay(course.to))}</span></td></tr>`).join(""))) : ""}
${section("09", "What's next?", `<strong style="font-size:19px">${e(next)}</strong>` + p(`${available} remaining available · ${daysLeft} days to the closing date`) +
p(`Scheduled close: ${weeklyDay(s.closes)} (Brisbane). SGT lists the exact event closing time.`) + (available ? button("Find a simulator facility", venues) : link("Follow the official results", target)))}
<tr><td class="pad" bgcolor="#edf1e9" style="padding:20px 28px;color:#385345;font-size:13px">
<img src="${logo}" width="88" alt="Crossodog Golf League" style="width:88px;height:auto;background:#fff;display:block;border:0">
<p><strong>Your Game. Your League.</strong><br>${e(source)}</p>
${link("CGL website", site)} &middot; ${link("Summer Swing", href(CGL_SUMMER_SWING_PATH))}${instagram ? ` &middot; ${link("Instagram", instagram)}` : ""} &middot; ${link("Contact CGL", `mailto:${siteConfig.email}`)}
<p>Competition entrant update, not a marketing subscription. Contact CGL to manage your competition email preferences.</p>
</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { subject, preheader, html, text };
}
