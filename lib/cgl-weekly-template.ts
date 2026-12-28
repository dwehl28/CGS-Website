import { formatSgtToPar } from "./cgl-sgt-live";
import { isCglSetupId } from "./cgl-round-email";
import { SUMMER_COUNTING_ROUNDS } from "./cgl-summer-series";
import { weeklyDay, weeklyOrdinal, weeklyTimestamp, type WeeklyCard, type WeeklyPlayerReport } from "./cgl-weekly";
import { weeklyNumbers, weeklyNumbersText } from "./cgl-weekly-numbers";
import { CGL_SUMMER_SWING_STANDINGS, CGL_SUMMER_SWING_HOSTS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { siteConfig } from "./site-content";

const site = "https://crossodoggolf.com";
const logo = site + "/cgl/cgl-logo-official.jpg";
const font = "Arial,Helvetica,sans-serif";
const attrs = 'width="100%" cellspacing="0" cellpadding="0" border="0"';
const e = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);
const target = site + CGL_SUMMER_SWING_STANDINGS;
const scorecardLink = (id: string, ref: string) => site + "/cgl/live?tour=" + CGL_SUMMER_SWING_TOUR_ID +
  "&tournament=" + encodeURIComponent(id) + "&view=scorecards&player=" + encodeURIComponent(ref) + "#live-board";
const shortDate = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Brisbane" });
const shortDay = (iso: string) => shortDate.format(Date.parse(iso + "T12:00:00+10:00"));
const lineBreak = " | ";
const signupHelp = "mailto:" + siteConfig.email + "?subject=CGL%20Weekly%20email%20preferences";
const textLines = (items: (string | undefined | false | null)[]) => items.filter((item) => typeof item === "string").join("\n");
const labelCard = (card: WeeklyCard) => card.round === null ? "Round 7 (bonus)" : "Round " + card.round;
const modes = ["net", "gross"] as const;
type Mode = typeof modes[number];
const modeName = { net: "Nett", gross: "Gross" };

export const CGL_WEEKLY_DEFAULT_BRAND = {
  title: "Crossodog Golf League", shortTitle: "CGL", partner: "", ink: "#0b1d38", accent: "#c4ec53", paper: "#eff2f5", tint: "#e8edf3",
};
export const CGL_WEEKLY_SUMMER_BRAND = {
  title: "Summer Swing Series", shortTitle: "Summer Swing", partner: "In partnership with The Tee Lounge",
  ink: "#123729", accent: "#efc650", paper: "#f1eee3", tint: "#e9eee1",
};

export function renderCglWeekly(report: WeeklyPlayerReport, { test = false, providerTest = false, redactSetup = false, brand = CGL_WEEKLY_SUMMER_BRAND } = {}) {
  const { snapshot: s, player, completed, needed, courses, results, series, newCards, spotlight, verified } = report;
  const show = (key: typeof s.options.hidden[number]) => !s.options.hidden.includes(key);
  const week = String(s.issue.week).padStart(2, "0");
  const period = shortDay(s.issue.start) + " to " + weeklyDay(s.issue.end);
  // Resend's dashboard adds its own [TEST]; direct sends need exactly one prefix here.
  const subject = (test && !providerTest ? "[Test] " : "") + "The CGL Weekly " + week + " | " + brand.shortTitle + " - " +
    (completed ? "Your overall Nett and Gross standings" : "Your series checklist");
  const place = (mode: Mode) => {
    const entry = series[mode];
    return entry ? (entry.tied ? "Tied " : "") + weeklyOrdinal(entry.position) : "Unranked";
  };
  const total = (mode: Mode) => {
    const entry = series[mode];
    return entry ? formatSgtToPar(entry.total) : "";
  };
  const champion = (mode: Mode) => {
    const entry = series[mode];
    return entry ? place(mode) + " | " + total(mode) + (entry.qualified ? "" : " (provisional)") : "Unranked";
  };
  const preheader = completed
    ? modes.map((mode) => modeName[mode] + ": " + champion(mode)).join(" / ") + ". See which rounds count towards your best four."
    : "Choose any available course for your first round. Your four lowest scores to par count.";
  const profile = site + "/cgl/players/sgt/" + encodeURIComponent(player.ref);
  const setup = !redactSetup && isCglSetupId(verified?.setupId) ? verified.setupId : null;
  const setupNote = redactSetup ? "GSPro connection number is hidden in this review copy." :
    "We couldn't verify your connection number for this email. In SGT, open My Profile > Connect to GSPro.";
  const handicap = verified?.handicap ? verified.handicap + " (" + (verified.handicapStatus ?? "unverified") + ")" : null;
  const credentials = [
    ["SGT username", verified?.sgtUsername || player.name],
    ["GSPro connection number", setup],
    [verified?.handicapLabel ?? "CGL handicap", handicap],
    ["SGT tour custom handicap", verified?.tourCustomHandicap != null ? String(verified.tourCustomHandicap) : null],
    ["SGT tour handicap index", verified?.tourHandicapIndex != null ? String(verified.tourHandicapIndex) : null],
    ["Preferred facility", verified?.venue],
  ].filter((pair): pair is [string, string] => typeof pair[1] === "string" && !!pair[1]);
  const deadline = s.closesAt ? weeklyTimestamp(s.closesAt) : weeklyDay(s.closes) + " (Brisbane)";
  const countdown = s.closesAt && Date.parse(s.closesAt) - Date.parse(s.captured) < 86_400_000 && Date.parse(s.closesAt) > Date.parse(s.captured)
    ? Math.ceil((Date.parse(s.closesAt) - Date.parse(s.captured)) / 3_600_000) + " hours from this edition"
    : report.daysLeft > 0 ? report.daysLeft + " calendar days from this edition" : "";
  const courseWindow = (course: typeof courses[number]) => {
    const opens = course.from !== courses[0]?.from ? "Opens " + shortDay(course.from) : "";
    const closes = course.to !== s.closes || (course.closesAt && course.closesAt !== s.closesAt)
      ? "Closes " + (course.closesAt ? weeklyTimestamp(course.closesAt) : shortDay(course.to)) : "";
    const dates = [opens,closes].filter(Boolean).join(" | ");
    return dates ? " | " + dates : "";
  };
  const news = [
    report.league.registered + " registered", report.activePlayers + " active players", s.cards.length + " completed cards", report.league.holes + " holes posted", report.league.qualified + " met the four-round minimum",
    report.league.newlyRecorded !== null && report.league.newlyRecorded + " new cards",
  ].filter(Boolean).join("  /  ");
  const source = "Standings current as at " + weeklyTimestamp(s.synced) + ".";
  const qualification = completed + " of " + courses.length + " rounds complete. " + report.qualification;
  const standingsRule = "Live positions are based on score to par, not rounds played. Four completed rounds are needed to qualify for prizes.";
  const selectionRule = "Your four lowest scores to par count separately for Nett and Gross. The bonus round at DPC Pebble is eligible for both.";
  const selectionNote = completed > SUMMER_COUNTING_ROUNDS
    ? "Dropped scores stay on your record but do not add to that total."
    : completed ? "All your completed rounds count so far." : "Play your first round to appear on the leaderboard.";
  const remaining = courses.filter((course) => !course.card);
  const activity = s.issue.week > 1 && report.weekKnown ? (newCards.length
    ? newCards.length + (newCards.length === 1 ? " result" : " results") + " recorded since your last update."
    : "No new results recorded this edition.") : "";
  const overall = (mode: Mode) => mode === "net" ? report.overallNet : report.overallGross;
  const boards = modes.flatMap((mode) => {
    const name = modeName[mode];
    const standings = overall(mode);
    if (!standings.length) return [];
    return [{ label: "CGL overall | " + name, rows: standings.map((row) => ({
      position: row.position, playerRef: row.playerRef, name: row.name,
      progress: row.qualified ? undefined : row.completed + "/" + SUMMER_COUNTING_ROUNDS + " rounds to date",
      value: formatSgtToPar(row.total),
    })) }];
  });
  const leaders = (board: typeof boards[number]) => {
    const top = board.rows.slice(0, 5);
    const mine = board.rows.find((row) => row.playerRef === player.ref);
    return mine && !top.includes(mine) ? [...top, mine] : top;
  };
  const leaderLabel = (mode: Mode) => {
    const rows = overall(mode);
    const leader = rows[0];
    const mine = series[mode];
    return leader ? (rows[1]?.position === 1 ? "Live lead is tied" : "Live score leader: " + leader.name) + " | " + formatSgtToPar(leader.total) +
      (mine && mine.total > leader.total ? " | " + (mine.total - leader.total) + " strokes behind" : "") : "";
  };
  const prizeNote = "Positions are provisional until the competition closes. " +
    (s.prizeRules === "summer-personal-bests" ?
      "All seven courses count, including the bonus round. King of the Tee is your longest single drive. Putting Master is your greatest total distance of putts holed in one completed round. " : "") +
    "Pin Hunter ranks individual shots by distance, including shots on the same hole.";
  const prizeText = [
    { title: "Overall Nett Championship", award: "1st: Odyssey TRTL putter (A$650) | 2nd: A$180 CGL voucher | 3rd: A$150 participating simulator credit", detail: champion("net"),
      leader: leaderLabel("net"), top: "" },
    { title: "Scratch Championship", award: "Lexus golf polo", detail: champion("gross"),
      leader: leaderLabel("gross"), top: "" },
    ...([
      ["drive","King of the Tee","Titleist Pro V1 balls and tees"],
      ["putt","Putting Master","PuttView system"],
      ["pin","Pin Hunter","A round at Kooralbyn"],
    ] as const).map(([key,title,award]) => {
      const race = report.prize(key);
      const detail = race.mine ? "You: " + race.mine.value + (race.mine.detail ? " (" + race.mine.detail + ")" : "") + " | " + weeklyOrdinal(race.mine.position) + " on this board" +
        (race.gap ? " | " + race.gap + " to the leader" : race.mine.position === 1 ? " | leading mark" : "") :
        race.measured ? "Your SGT round measurement: " + race.measured + " (no verified position on the published board)." : "";
      return { title, award, detail, leader: race.leader ? race.scope + " | " + race.metric + " | " + race.leader.name + ", " + race.leader.value +
        (race.leader.detail ? " (" + race.leader.detail + ")" : "") : "", top: race.leaders.slice(1,3).map((row) =>
          weeklyOrdinal(row.position) + " " + row.name + " " + row.value + (row.detail ? " (" + row.detail + ")" : "")).join(" | ") };
    }),
  ];
  const cardMeta = (card: WeeklyCard) => [
    labelCard(card),
    card.playingHandicap != null ? "Playing handicap " + card.playingHandicap : card.handicapIndex != null ? "SGT index " + card.handicapIndex : "",
  ].filter(Boolean).join(lineBreak);
  const status = (result: typeof results[number], mode: Mode) => result[mode] ? "Counts" : "Dropped";
  const numbers = show("performance") ? weeklyNumbers(report) : null;
  const next = completed === courses.length ? "All seven courses complete. Your best four results count." : report.next;

  const text = textLines([
    "THE CGL WEEKLY", brand.title + " | Edition " + week + " | " + period, test && "Single-recipient test", brand.partner, "",
    "Hi " + report.name + ",", "",
    "YOUR OVERALL STANDINGS", ...modes.map((mode) => "Overall " + modeName[mode].toLowerCase() + ": " + champion(mode)),
    "Totals are relative to par. " + qualification, source, "",
    "YOUR BEST FOUR", selectionRule, selectionNote, activity,
    ...results.map((result) => [cardMeta(result.card), result.card.course,
      ...modes.map((mode) => modeName[mode] + " " + report.score(result.card,mode) + " - " + status(result,mode)),
    ].join(lineBreak) + "\nScorecard: " + scorecardLink(result.card.tournament, player.ref)),
    "View overall standings: " + target, "",
    "YOUR PLAYER DETAILS", ...credentials.map(([label,value]) => label + ": " + value),
    !setup && setupNote,
    verified?.handicapAt && handicap && "CGL handicap checked " + weeklyTimestamp(verified.handicapAt), "Player profile: " + profile, "",
    numbers && weeklyNumbersText(numbers),
    ...(show("prizes") ? ["THE PERSONAL PRIZE RACE", prizeNote,
      ...prizeText.map((prize) => [prize.title, prize.award, prize.detail, prize.leader, prize.top].filter(Boolean).join(lineBreak)), ""] : []),
    ...(show("league") ? ["AROUND THE LEAGUE", news, s.options.announcement, standingsRule,
      ...boards.flatMap((board) => [board.label, ...leaders(board).map((entry) => [weeklyOrdinal(entry.position), entry.name, entry.value, entry.progress].filter(Boolean).join(" | "))]),
      "Complete live leaderboard: " + target, ""] : []),
    ...(show("facility") ? [spotlight && "FACILITY SPOTLIGHT | " + spotlight.name + " | " + spotlight.place,
      "Book your simulator directly with a participating host.", ...CGL_SUMMER_SWING_HOSTS.map((host) => host.name + " | " + host.place + " | " + host.url), ""] : []),
    ...(show("courses") && remaining.length ? ["REMAINING COURSES", "Play available courses in any order.",
      ...remaining.map((course) => course.course + (course.bonus ? " (bonus)" : "") + " | " + course.status + courseWindow(course)), ""] : []),
    "YOUR NEXT MOVE", next, "Competition closes: " + deadline, countdown,
    report.preferredVenue && "Book at " + report.preferredVenue.name + ": " + report.preferredVenue.url,
    "", "Crossodog Golf League | Your Game. Your League.", "Contact CGL: " + siteConfig.email, "Email preferences and opt-out: " + signupHelp,
  ]);

  const table = (body: string, decorative = true) => `<table ${decorative ? 'role="presentation" ' : ""}${attrs}>${body}</table>`;
  const link = (label: string, url: string) => `<a href="${e(url)}" style="color:#174f38;font-weight:bold;text-decoration:underline">${e(label)}</a>`;
  const button = (label: string, url: string) => `<p style="margin:15px 0 4px"><a href="${e(url)}" style="display:inline-block;background:${brand.accent};color:#17291f;padding:10px 14px;font-weight:bold;text-decoration:none">${e(label)} &rarr;</a></p>`;
  const p = (value: string) => `<p style="margin:7px 0 10px">${e(value)}</p>`;
  const note = (value: string) => `<span style="font-size:12px;line-height:1.4">${e(value)}</span>`;
  const cap = (value: string, color: string) => `<div style="font:700 11px/1.4 ${font};letter-spacing:1.4px;text-transform:uppercase;color:${color}">${e(value)}</div>`;
  const section = (tag: string, title: string, body: string, theme: "paper" | "dark" | "neutral" = "neutral") => {
    const dark = theme === "dark", bg = dark ? brand.ink : theme === "paper" ? brand.tint : "#ffffff";
    return `<tr><td class="pad" bgcolor="${bg}" style="padding:21px 26px;border-top:1px solid #d5e2d6;color:${dark ? "#f4f6ed" : "#192f25"}">${cap(tag,dark ? brand.accent : "#405f4e")}<h2 style="font-size:25px;letter-spacing:-.5px;line-height:1.13;margin:4px 0 11px;color:${dark ? "#ffffff" : brand.ink}">${e(title)}</h2>${body}</td></tr>`;
  };
  const cell = (body: string, header = false, align = "left") => `<${header ? 'th scope="col"' : "td"} align="${align}" style="padding:7px 5px;border-bottom:1px solid #d4e1d4;vertical-align:top">${body}</${header ? "th" : "td"}>`;
  const row = (...cols: string[]) => "<tr>" + cols.join("") + "</tr>";
  const standingTiles = table(row(...modes.map((mode) => {
    const entry = series[mode];
    return `<td width="50%" style="vertical-align:top;padding:5px 4px 9px 0">
      ${cap("Overall " + modeName[mode],brand.accent)}
      <strong class="place" style="display:block;font-size:${entry ? 32 : 23}px;line-height:1.25;color:#fff">${e(place(mode))}</strong>
      ${entry ? '<strong style="font-size:19px;color:' + brand.accent + '">' + (entry.total === 0 ? "Even par" : e(total(mode)) + " to par") + '</strong>' : ""}
    </td>`;
  })));
  const resultCell = (result: typeof results[number], mode: Mode) => {
    const badge = result[mode] ? "background:" + brand.ink + ";color:#fff" : "background:#e9edf0;color:#364350";
    return cell('<strong style="white-space:nowrap">' + e(report.score(result.card,mode)) + '</strong><br>' +
      '<span style="display:inline-block;font-size:12px;font-weight:bold;padding:2px 6px;margin-top:3px;' + badge + '">' +
      status(result,mode) + '</span>',false,"right");
  };
  const resultTable = results.length ? table(
    row(cell("Course",true), ...modes.map((mode) => cell(modeName[mode],true,"right"))) +
    results.map((result) => row(
      cell(link(result.card.course,scorecardLink(result.card.tournament,player.ref)) + "<br>" + note(cardMeta(result.card))),
      ...modes.map((mode) => resultCell(result,mode)),
    )).join(""), false) : "";
  const venues = CGL_SUMMER_SWING_HOSTS.map((host) => row(cell(link(host.name,host.url)),cell(e(host.place) + (host.address ? "<br>" + note(host.address) : "")))).join("");
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(subject)}</title>
<style>@media screen and (max-width:480px){.pad{padding-left:14px!important;padding-right:14px!important}.mast{font-size:37px!important}.place{font-size:23px!important}}</style></head>
<body style="margin:0;background:${brand.paper};font:15px/1.48 ${font};color:#192f25">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${e(preheader)}</div>
<table role="presentation" ${attrs} bgcolor="${brand.paper}"><tr><td align="center" style="padding:8px 4px">
<!--[if mso]><table role="presentation" width="624" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" ${attrs} style="max-width:624px;text-align:left">
<tr><td class="pad" bgcolor="${brand.ink}" style="padding:22px 26px 26px;border-bottom:5px solid ${brand.accent};color:#fff">
${table(row(`<td><img src="${logo}" width="107" alt="Crossodog Golf League" style="width:107px;max-width:100%;height:auto;display:block;background:#fff;border:0"></td><td align="right">${cap("Edition " + week,brand.accent)}${note(period)}${test ? "<br>" + note("Test edition") : ""}</td>`))}
<h1 class="mast" style="font-size:51px;line-height:.98;letter-spacing:-2px;margin:22px 0 6px;color:#fff">The CGL Weekly</h1><strong style="color:${brand.accent};font-size:19px">${e(brand.title)}</strong>${brand.partner ? "<br>" + note(brand.partner) : ""}
</td></tr>
${section("Your overall standings", "Hi " + report.name + ",", standingTiles +
  p(qualification + (completed && needed ? " Both positions are provisional." : "")) + note(source), "dark")}
${section("Summer Swing results","Your best four",p(selectionRule) + p(selectionNote) + (activity ? p(activity) : "") +
  resultTable + (results.length ? note("Select a course to open your scorecard.") : "") + button("View overall standings",target))}
${section("The sim-ready strip","Your player details",table(credentials.map(([label,value]) => row(cell(e(label)),cell(`<strong style="font-size:${label === "GSPro connection number" ? 20 : 15}px;overflow-wrap:anywhere">${e(value)}</strong>`,false,"right"))).join("")) +
  (setup ? "" : p(setupNote)) +
  (verified?.handicapAt && handicap ? note("CGL handicap checked " + weeklyTimestamp(verified.handicapAt)) : "") + button("Explore your player profile",profile), "paper")}
${numbers ? section("The numbers lab","Your game in numbers",numbersHtml(numbers, brand), "dark") : ""}
${show("prizes") ? section("The hardware","The personal prize race",note(prizeNote) + table(prizeText.map((prize) =>
  row(cell(`<strong>${e(prize.title)}</strong><br>${note(prize.award)}${[prize.detail, prize.leader, prize.top].filter(Boolean).map((value) => "<br>" + e(value)).join("")}`))).join(""))) : ""}
${show("league") ? section("The wire","Around the league",p(news) + (s.options.announcement ? p(s.options.announcement) : "") +
  p(standingsRule) + boards.map((board) => '<h3 style="font-size:16px;margin:16px 0 4px">' + e(board.label) + '</h3>' + table(
    row(cell("Pos",true),cell("Player",true),cell("To par",true,"right")) +
    leaders(board).map((entry) => row(cell(weeklyOrdinal(entry.position)),cell((entry.playerRef === player.ref ? "<strong>" + e(entry.name) + " (you)</strong>" : e(entry.name)) +
      (entry.progress ? "<br>" + note(entry.progress) : "")),
      cell(e(entry.value),false,"right"))).join(""),false)).join("") + button("View full leaderboard",target), "paper") : ""}
${show("facility") ? section("Where to play","Your host facilities",(spotlight ? table(row(
  `<td width="120" style="padding:5px 10px 5px 0"><img src="${site}/cgl/summer-swing-${spotlight.artwork}.webp" width="112" alt="${e(spotlight.name)} logo" style="width:112px;max-width:100%;height:auto;display:block;border:0"></td>`,
  `<td>${cap("This week's spotlight","#405f4e")}<strong>${e(spotlight.name)}</strong><br>${e(spotlight.place)}${spotlight.address ? "<br>" + note(spotlight.address) : ""}</td>`
)) : "") + p("Book your simulator directly with a participating host.") + table(venues,false)) : ""}
${show("courses") && remaining.length ? section("Play in any order","Remaining courses",
  table(row(cell("Course",true),cell("Status",true,"right")) + remaining.map((course) =>
    row(cell(e(course.course) + (course.bonus ? "<br>" + note("Round 7 (bonus)") : "") + (courseWindow(course) ? "<br>" + note(courseWindow(course).slice(3)) : "")),
      cell(e(course.status),false,"right"))).join(""),false)) : ""}
${section("The finish line","Your next move",p(next) + '<strong style="font-size:19px;color:' + brand.accent + '">Competition closes: ' + e(deadline) + '</strong>' +
  (countdown ? "<br>" + note(countdown) : "") + (report.playingNext.length && (report.preferredVenue ?? (show("facility") ? spotlight : undefined)) ?
    button(report.preferredVenue ? "Book at " + report.preferredVenue.name : "Book your next simulator session",(report.preferredVenue ?? spotlight)!.url) : ""), "dark")}
<tr><td class="pad" bgcolor="${brand.paper}" style="padding:16px 26px;color:#385345;font-size:13px"><strong>Crossodog Golf League | Your Game. Your League.</strong>
<br>${link("Contact CGL","mailto:" + siteConfig.email)} &middot; ${link("Email preferences or opt-out",signupHelp)}</td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { subject, preheader, html, text };
}

function numbersHtml(data: ReturnType<typeof weeklyNumbers>, { ink, tint, accent }: typeof CGL_WEEKLY_DEFAULT_BRAND) {
  const { scores, comparisons, scoring } = data;
  const heading = (title: string) =>
    `<h3 style="margin:22px 0 10px;color:${accent};font:bold 21px/1.25 ${font}">${title}</h3>`;
  const copy = (text: string) => `<p style="margin:8px 0 0;font:16px/1.45 ${font}">${e(text).replace(/(\d) (cm|m)\b/g, "$1&nbsp;$2")}</p>`;
  const panel = (body: string) => `<table role="presentation" ${attrs}><tr><td bgcolor="#ffffff" style="padding:14px;color:${ink};font:16px/1.45 ${font}">${body}</td></tr></table>`;
  const rule = "border-bottom:1px solid #d4e1d4";
  const scoreTable = scores.length ? heading("Scores to par") + panel(
    `<table ${attrs} style="color:${ink};font:16px/1.4 ${font}"><thead><tr>
      ${["Score","Average","Best"].map((label,i) => `<th scope="col" width="${i === 1 ? 38 : 31}%" align="${i ? "right" : "left"}" style="padding:0 0 7px;font-size:15px;${rule}">${label}</th>`).join("")}
    </tr></thead><tbody>${scores.map(score => `<tr>
      <th scope="row" align="left" style="padding:8px 0;${rule}">${score.label}</th>
      ${[score.average,score.best].map(n => `<td align="right" style="padding:8px 0;font-size:22px;font-weight:bold;${rule}">${e(n)}</td>`).join("")}
    </tr>`).join("")}</tbody></table>` + copy(data.basis) + copy(data.definition)
  ) : copy(data.empty);

  const valueCell = (label: string, value: string, primary: boolean) =>
    `<td width="50%" align="${primary ? "left" : "right"}" style="vertical-align:top;color:${ink};font:15px/1.4 ${font}">
      ${label}<br><strong style="font-size:${primary ? 27 : 22}px;line-height:34px;white-space:nowrap">${e(value).replace(" ", "&nbsp;")}</strong>
    </td>`;
  const comparisonPanels = comparisons.length ? heading("How you compare") + copy(data.scope) +
    comparisons.map(stat => `<table role="presentation" ${attrs}><tr><td style="padding-top:14px">
      ${panel(`<h4 style="margin:0 0 10px;color:${ink};font:bold 19px/1.3 ${font}">${e(stat.title)}</h4>
        <table role="presentation" ${attrs}><tr>${valueCell("You",stat.value,true)}${stat.field ? valueCell("Field average",stat.field,false) : ""}</tr></table>` +
        (stat.meaning ? copy(stat.meaning) : "") + (stat.explanation ? copy(stat.explanation) : "") +
        (stat.change ? copy(stat.change) : ""))}
      ${stat.rank ? `<table role="presentation" ${attrs} bgcolor="${tint}" style="color:${ink};font:16px/1.4 ${font}"><tr>
        <td style="padding:9px 0 9px 14px;white-space:nowrap">Your rank</td>
        <td align="right" style="padding:9px 14px 9px 8px;font-size:17px"><strong>${e(stat.rank)}</strong></td>
      </tr></table>` : ""}
    </td></tr></table>`).join("") : "";

  const holeTable = scoring ? heading("How you scored") + panel(
    `<strong style="font-size:25px;line-height:1.25">${e(scoring.headline)}</strong>` + copy(scoring.detail) +
    `<table ${attrs} style="color:${ink};font:16px/1.4 ${font}"><thead><tr>
      <th scope="col" align="left" style="padding:14px 0 5px;font-size:15px;${rule}">Result</th>
      <th scope="col" align="right" style="padding:14px 0 5px;font-size:15px;${rule}">Holes</th>
    </tr></thead><tbody>${scoring.rows.map(({ label, count, width }) => `<tr>
      <th scope="row" align="left" style="padding:10px 10px 10px 0;font-weight:normal">${label}
        <table role="presentation" ${attrs} aria-hidden="true"><tr><td height="5" style="font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td bgcolor="${tint}" height="6" style="font-size:0;line-height:0">${width ?
          `<table role="presentation" width="${width}%" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="${ink}" height="6" style="font-size:0;line-height:0">&nbsp;</td></tr></table>`
          : "&nbsp;"}</td></tr></table>
      </th>
      <td align="right" style="vertical-align:top;padding-top:8px;font-size:19px;font-weight:bold">${count}</td>
    </tr>`).join("")}</tbody></table>`
  ) : "";
  return scoreTable + comparisonPanels + holeTable;
}
