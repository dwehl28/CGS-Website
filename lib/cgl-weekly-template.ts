import { formatSgtToPar } from "./cgl-sgt-live";
import { isCglSetupId } from "./cgl-round-email";
import { SUMMER_COUNTING_ROUNDS } from "./cgl-summer-series";
import { weeklyDay, weeklyOrdinal, weeklyTimestamp, type WeeklyCard, type WeeklyPlayerReport } from "./cgl-weekly";
import { CGL_SUMMER_SWING_COMPETITION_STATS, CGL_SUMMER_SWING_HOSTS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { siteConfig } from "./site-content";

const site = "https://crossodoggolf.com";
const logo = site + "/cgl/cgl-logo-official.jpg";
const font = "Arial,Helvetica,sans-serif";
const attrs = 'width="100%" cellspacing="0" cellpadding="0" border="0"';
const e = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);
const target = site + CGL_SUMMER_SWING_COMPETITION_STATS;
const eventLink = (id: string) => site + "/cgl/live?tour=" + CGL_SUMMER_SWING_TOUR_ID + "&tournament=" + encodeURIComponent(id) + "#live-board";
const shortDate = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Brisbane" });
const shortDay = (iso: string) => shortDate.format(Date.parse(iso + "T12:00:00+10:00"));
const lineBreak = " | ";
const signupHelp = "mailto:" + siteConfig.email + "?subject=CGL%20Weekly%20email%20preferences";
const textLines = (items: (string | undefined | false | null)[]) => items.filter((item) => typeof item === "string").join("\n");
const number = (value: number) => value.toLocaleString("en-AU", { maximumFractionDigits: 1 });
const labelCard = (card: WeeklyCard) => card.round === null ? "Round 7 (DPC Pebble)" : "Round " + card.round;
const rankText = (position: number | null, count?: number) => position ? weeklyOrdinal(position) + (count ? " of " + count : "") : "";
const scoringLabels = ["Eagle or better", "Birdies", "Pars", "Bogeys", "Double or worse"];

export const CGL_WEEKLY_DEFAULT_BRAND = {
  title: "Crossodog Golf League", shortTitle: "CGL", partner: "", ink: "#0b1d38", accent: "#c4ec53", paper: "#eff2f5", tint: "#e8edf3",
};
export const CGL_WEEKLY_SUMMER_BRAND = {
  title: "Summer Swing Series", shortTitle: "Summer Swing", partner: "In partnership with The Tee Lounge",
  ink: "#123729", accent: "#efc650", paper: "#f1eee3", tint: "#e9eee1",
};

export function renderCglWeekly(report: WeeklyPlayerReport, { test = false, providerTest = false, redactSetup = false, brand = CGL_WEEKLY_SUMMER_BRAND } = {}) {
  const { snapshot: s, player, completed, needed, courses, personal, newCards, stats, bands, spotlight, verified } = report;
  const show = (key: typeof s.options.hidden[number]) => !s.options.hidden.includes(key);
  const week = String(s.issue.week).padStart(2, "0");
  const period = shortDay(s.issue.start) + " to " + weeklyDay(s.issue.end);
  // Resend's dashboard adds its own [TEST]; direct sends need exactly one prefix here.
  const subject = (test && !providerTest ? "[Test] " : "") + "The CGL Weekly | " + brand.shortTitle + " - Week " + s.issue.week;
  const preheader = report.highlight ? report.score(report.highlight, "net") + " nett at " + report.highlight.course + ". Your standings, scores and next rounds." :
    "Your Summer Swing entry, remaining courses and places to play.";
  const profile = site + "/cgl/players/sgt/" + encodeURIComponent(player.ref);
  const setup = !redactSetup && isCglSetupId(verified?.setupId) ? verified.setupId : null;
  const setupNote = redactSetup ? "GSPro connection number is hidden in this review copy." :
    "GSPro connection number not verified for this email. Contact CGL if you need help connecting.";
  const handicap = verified?.handicap ? verified.handicap + " (" + (verified.handicapStatus ?? "unverified") + ")" : null;
  const playing = report.highlight && (report.highlight.playingHandicap != null ? "Playing handicap: " + report.highlight.playingHandicap :
    report.highlight.handicapIndex != null ? "SGT index on card: " + report.highlight.handicapIndex : null);
  const credentials = [
    ["SGT username", player.name],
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
    report.league.registered + " registered", report.activePlayers + " active players", (report.standardCards + report.league.bonus) + " completed cards", report.league.holes + " holes posted", report.league.qualified + " met the four-round minimum",
    report.league.newlyRecorded !== null && report.league.newlyRecorded + " new cards",
  ].filter(Boolean).join("  /  ");
  const source = "Standings current as at " + weeklyTimestamp(s.synced) + ".";
  const qualification = report.qualification + " Your best four count, including DPC Pebble.";
  const standingsRule = "Live positions are based on score to par, not rounds played. Four completed rounds are still needed to qualify for prizes.";
  const overall = (mode: "net" | "gross") => mode === "net" ? report.overallNet : report.overallGross;
  const champion = (mode: "net" | "gross") => {
    const row = overall(mode).find((entry) => entry.playerRef === player.ref);
    return row ? weeklyOrdinal(row.position) + " | " + formatSgtToPar(row.total) + (row.qualified ? "" : " (provisional)") : null;
  };
  const progress = [
    ["Rounds complete", completed + " / " + courses.length],
    [champion("net") ? "Overall nett" : "Best round nett", champion("net") ?? rankText(report.bestNetRank)],
    [champion("gross") ? "Overall gross" : "Best round scratch", champion("gross") ?? rankText(report.bestGrossRank)],
  ].filter((pair) => pair[1]);
  const boards: { label: string; rows: { position: number; playerRef: string | null; name: string; progress?: string; value: string }[] }[] =
    (["net", "gross"] as const).flatMap((mode) => {
    const name = mode === "net" ? "Nett" : "Gross";
    const standings = overall(mode);
    if (!standings.length) return [];
    return [{ label: "CGL overall | " + name, rows: standings.map((row) => ({
      position: row.position, playerRef: row.playerRef, name: row.name,
      progress: row.qualified ? undefined : row.completed + "/" + SUMMER_COUNTING_ROUNDS + " rounds to date",
      value: formatSgtToPar(row.total),
    })) }];
  });
  if (!report.overallNet.some((entry) => entry.qualified)) {
    for (const board of [report.preferredRound,report.bonusBoard]) {
      if (!board?.net.length || boards.some((item) => item.label === board.course + " | round nett")) continue;
      boards.push({ label: board.course + " | round nett", rows: board.net.map((row) => ({
        position:row.position, playerRef:row.playerRef, name:row.name, value:row.value,
      })) });
    }
  }
  const leaders = (board: typeof boards[number]) => {
    const top = board.rows.slice(0, 5);
    const mine = board.rows.find((row) => row.playerRef === player.ref);
    return mine && !top.includes(mine) ? [...top, mine] : top;
  };
  const fieldRound = (mode: "net" | "gross") => s.cards.filter((card) => card.round !== null && (mode === "net" ? card.nettToPar : card.grossToPar) !== null)
    .toSorted((a,b) => (mode === "net" ? a.nettToPar! - b.nettToPar! : a.grossToPar! - b.grossToPar!))[0];
  const leaderLabel = (mode: "net" | "gross") => {
    const rows = overall(mode);
    const leader = rows[0];
    const mine = rows.find((entry) => entry.playerRef === player.ref);
    return leader ? (rows[1]?.position === 1 ? "Live lead is tied" : "Live score leader: " + leader.name) + " | " + formatSgtToPar(leader.total) +
      (mine && mine.total > leader.total ? " | " + (mine.total - leader.total) + " strokes behind" : "") : "";
  };
  const highlights = [
    report.league.mostPlayed && "Most played: " + report.league.mostPlayed.course + " (" + report.league.mostPlayed.net.length + " completed cards).",
    ...(["net", "gross"] as const).flatMap((mode) => {
      const card = fieldRound(mode);
      const name = card && s.players.find((item) => item.ref === card.player)?.name;
      return card && name ? ["Low " + (mode === "net" ? "nett" : "gross") + " standard round: " + name + ", " + report.score(card, mode) + " at " + card.course + "."] : [];
    }),
  ].filter(Boolean).join(" ");
  const prizeText = [
    { title: "Overall Nett Championship", award: "1st: Odyssey TRTL putter (A$650) | 2nd: A$180 CGL voucher | 3rd: A$150 participating simulator credit", detail: champion("net") ?? qualification,
      leader: leaderLabel("net"), top: "" },
    { title: "Scratch Championship", award: "Lexus golf polo", detail: champion("gross") ?? (report.bestGrossRank ? "Best round scratch finish: " + weeklyOrdinal(report.bestGrossRank) + "." : ""),
      leader: leaderLabel("gross"), top: "" },
    ...([
      ["drive","King of the Tee","Titleist Pro V1 balls and tees","SGT driving distance"],
      ["putt","Putting Master","PuttView system","distance of putts made in the round"],
      ["pin","Pin Hunter","A round at Kooralbyn","closest to the pin"],
    ] as const).map(([key,title,award,metric]) => {
      const race = report.roundPrize(key);
      const detail = race.mine ? "You: " + race.mine.value + " | " + weeklyOrdinal(race.mine.position) + " on this board" +
        (race.gap ? " | " + race.gap + " to the leader" : race.mine.position === 1 ? " | leading mark" : "") :
        race.measured ? "Your SGT round measurement: " + race.measured + " (no verified position on the published board)." : "";
      return { title, award, detail, leader: race.leader ? race.course + " | " + metric + " | " + race.leader.name + ", " + race.leader.value +
        (race.leader.detail ? " (" + race.leader.detail + ")" : "") : "", top: race.leaders.slice(1,3).map((row) => weeklyOrdinal(row.position) + " " + row.name + " " + row.value).join(" | ") };
    }),
  ];
  const cardMeta = (card: WeeklyCard) => {
    const field = report.event(card);
    return [
      card.nettRank && rankText(card.nettRank, field?.net.length) + " nett", card.grossRank && rankText(card.grossRank, field?.gross.length) + " scratch",
      card.playingHandicap != null ? "Playing handicap " + card.playingHandicap : card.handicapIndex != null ? "SGT index on card " + card.handicapIndex : "",
      card.bands[0] > 0 && card.bands[0] + " eagle or better",
      card.bands[1] + (card.bands[1] === 1 ? " birdie" : " birdies"), card.bands[2] + (card.bands[2] === 1 ? " par" : " pars"),
      card.bands[3] + (card.bands[3] === 1 ? " bogey" : " bogeys"),
    ].filter(Boolean).join(lineBreak);
  };
  const statsMeta = (stat: typeof stats[number]) => [stat.scope, stat.field && "Field avg " + stat.field,
    stat.position && stat.sample && weeklyOrdinal(stat.position) + " of " + stat.sample + " on SGT stat board", stat.change].filter(Boolean).join(lineBreak);
  const totalHoles = bands.reduce((sum, count) => sum + count, 0);
  const split = totalHoles ? bands.map((value, index) => scoringLabels[index] + " " + value).join(lineBreak) +
    " | " + number(100 * (bands[0] + bands[1] + bands[2]) / totalHoles) + "% par or better" : "";
  const latest = report.lastCard;
  const scoreRows = latest?.holes?.length ? [latest.holes.filter((hole) => hole.hole <= 9), latest.holes.filter((hole) => hole.hole > 9)].filter((row) => row.length) : [];
  const cardTitle = latest ? latest.course + " | " + (latest.completedAt ? "Completed " + weeklyTimestamp(latest.completedAt) : "Featured scorecard") : "";
  const next = (completed === courses.length ? "All seven courses complete. Your best four results count." : report.next) +
    (report.playingNext.length ? " Available: " + report.playingNext.map((course) => course.course).join(", ") + "." : "");

  const text = textLines([
    "THE CGL WEEKLY", brand.title + " | Edition " + week + " | " + period, test && "Single-recipient test", brand.partner, "",
    "Hi " + report.name + ",", report.intro, "",
    "YOUR PLAYER DETAILS", ...credentials.map(([label,value]) => label + ": " + value),
    !setup && setupNote,
    verified?.handicapAt && handicap && "CGL handicap checked " + weeklyTimestamp(verified.handicapAt), playing, "Player profile: " + profile, "",
    "CHAMPIONSHIP PROGRESS", ...progress.map(([label,value]) => label + ": " + value), qualification, "",
    ...(!personal.length ? [] : ["YOUR SUMMER SWING RESULTS SO FAR",
      s.issue.week > 1 && report.weekKnown && (newCards.length ? newCards.length + " results recorded since your last update." : "No new results recorded this edition."),
      ...[...personal].sort((a,b) => (a.round ?? 99) - (b.round ?? 99)).map((card) => labelCard(card) + " | " + card.course + ": " + report.score(card,"net") + " nett | " + report.score(card,"gross") + " gross | " + cardMeta(card)),
      ...scoreRows.flatMap((holes, index) => [index === 0 ? cardTitle : "", "Hole: " + holes.map((hole) => hole.hole).join(" "),
        ...(["par", "gross", "net"] as const).map((key) => key + ": " + holes.map((hole) => hole[key]).join(" ") + " | " + holes.reduce((sum,hole) => sum + hole[key],0))]), ""]),
    ...(show("performance") && stats.length ? ["YOUR GAME IN NUMBERS", ...stats.map((stat) => stat.label + ": " + stat.value + " | " + statsMeta(stat)), split, ""] : []),
    ...(show("prizes") ? ["THE PERSONAL PRIZE RACE", "Live positions are not final prize results. Distance results shown are round references, not series prize positions.",
      ...prizeText.map((prize) => [prize.title, prize.award, prize.detail, prize.leader, prize.top].filter(Boolean).join(lineBreak)), ""] : []),
    ...(show("league") ? ["AROUND THE LEAGUE", news, highlights, s.options.announcement, standingsRule,
      ...boards.flatMap((board) => [board.label, ...leaders(board).map((entry) => [weeklyOrdinal(entry.position), entry.name, entry.value, entry.progress].filter(Boolean).join(" | "))]),
      "Complete live leaderboard: " + target, ""] : []),
    ...(show("facility") ? [spotlight && "FACILITY SPOTLIGHT | " + spotlight.name + " | " + spotlight.place,
      "Book your simulator directly with a participating host.", ...CGL_SUMMER_SWING_HOSTS.map((host) => host.name + " | " + host.place + " | " + host.url), ""] : []),
    ...(show("courses") ? ["YOUR SUMMER SWING CHECKLIST", "Play in any order.",
      ...courses.map((course) => course.course + " | " + course.status + (course.card ? " | " + report.score(course.card,"net") + " nett" : "") + courseWindow(course)), ""] : []),
    "YOUR NEXT MOVE", next, "Competition closes: " + deadline, countdown,
    report.preferredVenue && "Book at " + report.preferredVenue.name + ": " + report.preferredVenue.url,
    "", source, "Crossodog Golf League | Your Game. Your League.", "Contact CGL: " + siteConfig.email, "Email preferences and opt-out: " + signupHelp,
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
  const sectionResults = (cards: WeeklyCard[], title: string) => cards.length ? `<h3 style="font-size:16px;margin:13px 0 5px">${e(title)}</h3>` +
    table(row(cell("Course",true),cell("Nett",true,"right"),cell("Gross",true,"right")) + cards.map((card) => row(
      cell(link(card.course,eventLink(card.tournament)) + "<br>" + note(labelCard(card) + " | " + cardMeta(card))),
      cell("<strong>" + e(report.score(card,"net")) + "</strong>",false,"right"),cell(e(report.score(card,"gross")),false,"right"),
    )).join(""), false) : "";
  const scoreTable = scoreRows.map((holes) => `<table ${attrs} class="holes" style="font-size:12px;text-align:center;margin:6px 0">` +
    row(cell("Hole",true), ...holes.map((hole) => cell(String(hole.hole),true,"center")), cell(holes[0].hole <= 9 ? "Out" : "In",true,"center")) +
    (["par","gross","net"] as const).map((key) => row(cell({par:"Par",gross:"Gross",net:"Nett"}[key]), ...holes.map((hole) => cell(String(hole[key]),false,"center")),
      cell(String(holes.reduce((sum,hole) => sum + hole[key],0)),false,"center"))).join("") + "</table>").join("");
  const progressBar = table(row(...courses.map((_,index) => `<td width="${100 / courses.length}%" height="8" bgcolor="${index < completed ? brand.ink : "#bbccbf"}" style="border-right:3px solid ${brand.tint};font-size:0;line-height:0">&nbsp;</td>`)));
  const venues = CGL_SUMMER_SWING_HOSTS.map((host) => row(cell(link(host.name,host.url)),cell(e(host.place) + (host.address ? "<br>" + note(host.address) : "")))).join("");
  const beforeScores = s.issue.week > 1 && report.weekKnown ? p(newCards.length ? newCards.length + " results newly recorded in this edition." : "No new results recorded this edition.") : "";
  const hot = report.highlight;
  const hotTies = hot && report.event(hot)?.net.filter((entry) => entry.position === hot.nettRank).length;
  const bandColours = ["#92b97d","#bcdb94","#f5efd7","#ebc650","#c1936a"];
  const statsBar = totalHoles ? table(row(...bands.flatMap((value,index) => value ? [`<td height="9" width="${Math.round(100 * value / totalHoles)}%" bgcolor="${bandColours[index]}" style="font-size:0;line-height:0">&nbsp;</td>`] : []))) : "";
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(subject)}</title>
<style>@media screen and (max-width:480px){.pad{padding-left:14px!important;padding-right:14px!important}.mast{font-size:37px!important}.holes td,.holes th{padding:5px 2px!important}}</style></head>
<body style="margin:0;background:${brand.paper};font:15px/1.48 ${font};color:#192f25">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${e(preheader)}</div>
<table role="presentation" ${attrs} bgcolor="${brand.paper}"><tr><td align="center" style="padding:8px 4px">
<!--[if mso]><table role="presentation" width="624" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" ${attrs} style="max-width:624px;text-align:left">
<tr><td class="pad" bgcolor="${brand.ink}" style="padding:22px 26px 26px;border-bottom:5px solid ${brand.accent};color:#fff">
${table(row(`<td><img src="${logo}" width="107" alt="Crossodog Golf League" style="width:107px;max-width:100%;height:auto;display:block;background:#fff;border:0"></td><td align="right">${cap("Edition " + week,brand.accent)}${note(period)}${test ? "<br>" + note("Test edition") : ""}</td>`))}
<h1 class="mast" style="font-size:51px;line-height:.98;letter-spacing:-2px;margin:22px 0 6px;color:#fff">The CGL Weekly</h1><strong style="color:${brand.accent};font-size:19px">${e(brand.title)}</strong>${brand.partner ? "<br>" + note(brand.partner) : ""}
</td></tr>
${section("The clubhouse opener","Hi " + report.name + ",",p(report.intro))}
${section("The sim-ready strip","Your player details",table(credentials.map(([label,value]) => row(cell(e(label)),cell(`<strong style="font-size:${label === "GSPro connection number" ? 20 : 15}px;overflow-wrap:anywhere">${e(value)}</strong>`,false,"right"))).join("")) +
  (setup ? "" : p(setupNote)) +
  (verified?.handicapAt && handicap ? note("CGL handicap checked " + weeklyTimestamp(verified.handicapAt)) : "") + button("Explore your player profile",profile), "paper")}
${hot ? section(hot.round === null ? "Round 7 spotlight" : "The score to remember", hot.course,
  `<div style="font-size:42px;font-weight:bold;color:${brand.accent};line-height:1.05">${e(report.score(hot,"net"))} nett</div>` +
  p([hot.nettRank ? (hotTies && hotTies > 1 ? "Tied " : "") + rankText(hot.nettRank, report.event(hot)?.net.length) + " on the round nett board" : "", playing].filter(Boolean).join(lineBreak)), "dark") : ""}
${section("The chase for four","Championship progress",progressBar + table(row(...progress.map(([label,value]) =>
  '<td style="padding:11px 6px 0 0;vertical-align:top">' + cap(label,"#405f4e") + '<strong style="font-size:18px">' + e(value) + '</strong></td>'))) + p(qualification),"paper")}
${personal.length ? section("The scorebook","Your Summer Swing results so far",beforeScores + sectionResults([...personal].sort((a,b) => (a.round ?? 7) - (b.round ?? 7)),"Completed rounds") + (scoreTable ? '<h3 style="margin:17px 0 4px;font-size:15px">' + e(cardTitle) + '</h3>' + scoreTable +
    note("Whole round | " + report.score(latest!,"net") + " nett | " + report.score(latest!,"gross") + " gross") : "")) : ""}
${show("performance") && stats.length ? section("The numbers lab","Your game in numbers",table(stats.map((stat) => row(
  '<td style="vertical-align:top;padding:7px 2px;border-bottom:1px solid #507363"><strong>' + e(stat.label) + '</strong><br>' + note(statsMeta(stat)) + '</td>',
  '<td align="right" style="padding:7px 2px;border-bottom:1px solid #507363;color:' + brand.accent + ';font-size:21px;font-weight:bold">' + e(stat.value) + '</td>'
)).join("")) + (statsBar ? p(split) + statsBar : ""), "dark") : ""}
${show("prizes") ? section("The hardware","The personal prize race",note("Live positions are not final prize results. Distance results are round references, not series prize positions.") + table(prizeText.map((prize) =>
  row(cell(`<strong>${e(prize.title)}</strong><br>${note(prize.award)}${[prize.detail, prize.leader, prize.top].filter(Boolean).map((value) => "<br>" + e(value)).join("")}`))).join(""))) : ""}
${show("league") ? section("The wire","Around the league",p(news) + (highlights ? p(highlights) : "") + (s.options.announcement ? p(s.options.announcement) : "") +
  p(standingsRule) + boards.map((board) => '<h3 style="font-size:16px;margin:16px 0 4px">' + e(board.label) + '</h3>' + table(
    row(cell("Pos",true),cell("Player",true),cell("To par",true,"right")) +
    leaders(board).map((entry) => row(cell(weeklyOrdinal(entry.position)),cell((entry.playerRef === player.ref ? "<strong>" + e(entry.name) + " (you)</strong>" : e(entry.name)) +
      (entry.progress ? "<br>" + note(entry.progress) : "")),
      cell(e(entry.value),false,"right"))).join(""),false)).join("") + button("View full leaderboard",target), "paper") : ""}
${show("facility") ? section("Where to play","Your host facilities",(spotlight ? table(row(
  `<td width="120" style="padding:5px 10px 5px 0"><img src="${site}/cgl/summer-swing-${spotlight.artwork}.webp" width="112" alt="${e(spotlight.name)} logo" style="width:112px;max-width:100%;height:auto;display:block;border:0"></td>`,
  `<td>${cap("This week's spotlight","#405f4e")}<strong>${e(spotlight.name)}</strong><br>${e(spotlight.place)}${spotlight.address ? "<br>" + note(spotlight.address) : ""}</td>`
)) : "") + p("Book your simulator directly with a participating host.") + table(venues,false)) : ""}
${show("courses") ? section("Seven courses. Your order.","Your Summer Swing checklist",p("Play the available courses in any order.") +
  table(row(cell("Course",true),cell("Status",true),cell("Nett",true,"right")) + courses.map((course) =>
    row(cell(e(course.course) + (course.bonus ? "<br>" + note("Round 7") : "") + (courseWindow(course) ? "<br>" + note(courseWindow(course).slice(3)) : "")),
      cell(course.status === "Completed" ? "<strong>Completed</strong>" : e(course.status)),cell(course.card ? e(report.score(course.card,"net")) : "&ndash;",false,"right"))).join(""),false)) : ""}
${section("The finish line","Your next move",p(next) + '<strong style="font-size:19px;color:' + brand.accent + '">Competition closes: ' + e(deadline) + '</strong>' +
  (countdown ? "<br>" + note(countdown) : "") + (report.playingNext.length && (report.preferredVenue ?? (show("facility") ? spotlight : undefined)) ?
    button(report.preferredVenue ? "Book at " + report.preferredVenue.name : "Book your next simulator session",(report.preferredVenue ?? spotlight)!.url) : ""), "dark")}
<tr><td class="pad" bgcolor="${brand.paper}" style="padding:16px 26px;color:#385345;font-size:13px"><strong>Crossodog Golf League | Your Game. Your League.</strong>
${p(source)}${link("Contact CGL","mailto:" + siteConfig.email)} &middot; ${link("Email preferences or opt-out",signupHelp)}</td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { subject, preheader, html, text };
}
