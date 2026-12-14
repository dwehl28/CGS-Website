import {
  buildSgtStatCategories, formatSgtStatValue, formatSgtToPar, sgtCardProgress, sgtEventHoleCount,
  sgtNumber, sgtPlayerName, sgtPlayerRef, sgtRows, sgtScore, type SgtRow,
} from "./cgl-sgt-live";
import { buildSummerCompetitionMetrics, officialLeaders } from "./cgl-summer-competition";
import type { SgtPublicEventStats } from "./cgl-sgt-event-stats";
import {
  CGL_SUMMER_SWING_BONUS_ID, CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_HOSTS,
  CGL_SUMMER_SWING_TOUR_ID, cglBrisbaneDay, cglSgtEventIsCurrent,
} from "./cgl-summer-swing";

export const CGL_WEEKLY_COMPETITION = "summer-swing";
export const CGL_WEEKLY_TIMEZONE = "Australia/Brisbane";
export const CGL_WEEKLY_REQUIRED = 4;
const dayMs = 86_400_000;
const weekMs = 7 * dayMs;
const dateFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: CGL_WEEKLY_TIMEZONE });
const timeFormat = new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: CGL_WEEKLY_TIMEZONE });

export const CGL_WEEKLY_SECTIONS = ["performance", "prizes", "league", "facility", "courses"] as const;
export type WeeklySection = typeof CGL_WEEKLY_SECTIONS[number];
export type WeeklyOptions = { sendAt: string; hidden: WeeklySection[]; facility: string; announcement: string };
export type WeeklyIssue = { week: number; start: string; end: string; cutoff: string };

export const weeklyDay = (iso: string) => dateFormat.format(Date.parse(`${iso}T12:00:00+10:00`));
export const weeklyTimestamp = (iso: string) => `${timeFormat.format(Date.parse(iso))} AEST`;
function day(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(value) ? value : null;
}
function shiftDay(iso: string, days: number) { return new Date(Date.parse(iso) + days * dayMs).toISOString().slice(0, 10); }
function monday(iso: string) {
  const weekday = new Date(iso).getUTCDay();
  return shiftDay(iso, -((weekday + 6) % 7));
}

export function weeklyOptions(input: unknown): WeeklyOptions {
  const data = input && typeof input === "object" ? input as Record<string, unknown> : {};
  return {
    sendAt: typeof data.sendAt === "string" && /^(?:[01]\d|2[0-2]):[0-5][05]$/.test(data.sendAt) ? data.sendAt : "08:00",
    hidden: Array.isArray(data.hidden) ? CGL_WEEKLY_SECTIONS.filter((key) => (data.hidden as unknown[]).includes(key)) : [],
    facility: data.facility === "omit" || CGL_SUMMER_SWING_HOSTS.some((host) => host.id === data.facility) ? String(data.facility) : "rotate",
    announcement: typeof data.announcement === "string" ? data.announcement.trim().slice(0, 480) : "",
  };
}

export function weeklyIssue(tour: SgtRow, now: number, options = weeklyOptions(null), requested?: string): WeeklyIssue | null {
  const opens = day(tour.start_date), closes = day(tour.end_date);
  if (!opens || !closes || !Number.isFinite(now) || opens > closes) return null;
  const currentMonday = monday(cglBrisbaneDay(now));
  const firstMonday = monday(opens);
  const start = requested ? day(requested) : shiftDay(currentMonday, -7);
  if (!start || start !== monday(start) || start < firstMonday || start > closes || start >= currentMonday) return null;
  const end = shiftDay(start, 6);
  return { week: (Date.parse(start) - Date.parse(firstMonday)) / weekMs + 1, start, end,
    cutoff: new Date(`${shiftDay(start, 7)}T${options.sendAt}:00+10:00`).toISOString() };
}

export function withinWeeklySendWindow(issue: WeeklyIssue, now: number) {
  const offset = now - Date.parse(issue.cutoff);
  return offset >= 0 && offset < 55 * 60_000;
}

export type WeeklyCard = {
  cardRef: string | null; player: string; tournament: string; course: string; round: number | null;
  completedAt: string | null; gross: number; nett: number; grossToPar: number | null; nettToPar: number | null;
  grossRank: number | null; nettRank: number | null; bands: [number, number, number, number, number];
};
type Course = { tournament: string; course: string; round: number; from: string; to: string; availability: "Available" | "Upcoming" | "Closed"; };
type WeeklyPlayer = { ref: string; name: string; stats: { label: string; value: string }[]; active: string[]; review: string[] };
type Standing = ReturnType<typeof officialLeaders>[number];
export type WeeklySnapshot = {
  issue: WeeklyIssue; captured: string; synced: string; closes: string; courses: Course[];
  players: WeeklyPlayer[]; cards: WeeklyCard[]; net: Standing[]; gross: Standing[];
  prizes: ReturnType<typeof buildSummerCompetitionMetrics>; prizeCourse: string; options: WeeklyOptions;
};

export const weeklyFreshness = (synced: string, at: number) => {
  const age = at - Date.parse(synced);
  return !Number.isFinite(age) || age < -60_000 || age > 24 * 60 * 60_000 ? "unavailable" : age > 4 * 60 * 60_000 ? "cached" : "current";
};

const understoodStats = [
  { keys: ["drivingAccuracy"], label: "Fairways hit" },
  { keys: ["girAccuracy", "greenAccuracy"], label: "Greens in regulation" },
  { keys: ["puttsPerRound"], label: "Putts per round" },
];

export function buildWeeklySnapshot(
  feed: { tours: unknown; tournaments: unknown }, now: number, options: WeeklyOptions,
  requested?: string, roundPrizeStats?: SgtPublicEventStats | null,
): WeeklySnapshot | null {
  const tour = sgtRows(feed.tours).find((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const issue = tour && weeklyIssue(tour, now, options, requested);
  const closes = day(tour?.end_date);
  if (!tour || !issue || !closes) return null;
  const events = sgtRows(feed.tournaments).filter((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const chosen = [...CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_BONUS_ID].map((id) => events.find((row) => String(row.sgt_tournament_id) === id));
  const sources = [tour, ...chosen.filter(Boolean)].map((row) => String(row?.synced_at ?? ""));
  if (sources.some((time) => weeklyFreshness(time, now) === "unavailable")) return null;
  const synced = sources.toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];
  const roster = new Map<string, WeeklyPlayer>();
  const categories = buildSgtStatCategories(tour.stats);
  function addPlayer(row: SgtRow) {
    const ref = sgtPlayerRef(row), name = sgtPlayerName(row);
    if (!ref || name === "Player" || roster.has(ref)) return;
    const stats = understoodStats.flatMap(({ keys, label }) => {
      const category = categories.find((item) => keys.includes(item.key));
      const entries = category?.entries.filter((entry) => entry.playerRef === ref) ?? [];
      return category && entries.length === 1 && entries[0].value >= 0 &&
        (category.unit !== "%" || entries[0].value <= 100)
        ? [{ label, value: formatSgtStatValue(entries[0].value, category) }] : [];
    });
    roster.set(ref, { ref, name, stats, active: [], review: [] });
  }
  sgtRows(tour.members).forEach(addPlayer);
  chosen.forEach((event) => sgtRows(event?.registrations).forEach(addPlayer));
  const cards: WeeklyCard[] = [], courses: Course[] = [];
  let prizes: WeeklySnapshot["prizes"] = [], prizeCourse = "";
  const today = cglBrisbaneDay(now);
  for (const [i, event] of chosen.entries()) {
    if (!event) continue;
    const tournament = String(event.sgt_tournament_id), course = typeof event.course_name === "string" ? event.course_name.trim() : "";
    const from = day(event.start_date), to = day(event.end_date);
    if (!from || !to || !course || event.stableford === true) continue;
    const round = tournament === CGL_SUMMER_SWING_BONUS_ID ? null : i + 1;
    if (round) courses.push({ tournament, course, round, from, to,
      availability: today < from ? "Upcoming" : cglSgtEventIsCurrent(event, today) ? "Available" : "Closed" });
    const scored = sgtRows(event.scorecards);
    const expected = sgtEventHoleCount(event, scored, sgtRows(event.registrations));
    const metric = buildSummerCompetitionMetrics({ tour, event, course, series: false,
      roundStats: i === 0 ? buildSgtStatCategories(event.stats) : [],
      publicStats: i === 0 ? roundPrizeStats : undefined });
    if (i === 0) {
      prizeCourse = course;
      prizes = metric.filter((item) => ["pin", "drive", "putt"].includes(item.key));
    }
    const net = new Map(metric[0].leaders.map((entry) => [entry.playerRef, entry.position]));
    const gross = new Map(metric[1].leaders.map((entry) => [entry.playerRef, entry.position]));
    const byPlayer = new Map<string, SgtRow[]>();
    for (const card of scored) {
      const player = sgtPlayerRef(card);
      if (!player) continue;
      addPlayer(card);
      byPlayer.set(player, [...(byPlayer.get(player) ?? []), card]);
    }
    for (const [player, entries] of byPlayer) {
      const record = roster.get(player);
      const eligible = entries.filter((card) => sgtCardProgress(card, expected).completed);
      const review = entries.length > 1 || entries.some((card) =>
        /^(true|1|yes)$/i.test(String(card.Kicked ?? card.kicked ?? "")) || /disputed|review/i.test(String(card.status ?? "")));
      if (review || eligible.length !== 1) {
        if (review) record?.review.push(tournament);
        else if (entries.some((card) => sgtCardProgress(card, expected).played > 0)) record?.active.push(tournament);
        continue;
      }
      const card = eligible[0], grossScore = sgtScore(card, "gross"), nettScore = sgtScore(card, "net");
      const holes = sgtCardProgress(card, expected).holes;
      const counted = holes.filter((hole) => hole.gross !== null);
      if (grossScore === null || nettScore === null || counted.some((hole) => hole.net === null) ||
        counted.reduce((total,hole) => total + (hole.net ?? 0), 0) !== nettScore) { record?.review.push(tournament); continue; }
      const bands: WeeklyCard["bands"] = [0,0,0,0,0];
      for (const hole of counted) {
        const delta = hole.gross! - hole.par!;
        bands[delta <= -2 ? 0 : delta === -1 ? 1 : delta === 0 ? 2 : delta === 1 ? 3 : 4]++;
      }
      const time = typeof card.completed_at === "string" && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(card.completed_at) && Number.isFinite(Date.parse(card.completed_at))
        ? card.completed_at : null;
      cards.push({ cardRef: typeof card.card_ref === "string" && /^c_[A-Za-z0-9_-]{24}$/.test(card.card_ref) ? card.card_ref : null,
        player, tournament, course, round, completedAt: time, gross: grossScore, nett: nettScore,
        grossToPar: sgtNumber(card.toPar_gross), nettToPar: sgtNumber(card.toPar_net),
        nettRank: net.get(player) ?? null, grossRank: gross.get(player) ?? null, bands });
    }
  }
  if (courses.length !== CGL_SUMMER_SWING_EVENT_IDS.length || !roster.size) return null;
  return { issue, captured: new Date(now).toISOString(), synced, closes, courses, players: [...roster.values()], cards,
    net: officialLeaders(tour, "net"), gross: officialLeaders(tour, "gross"), prizes, prizeCourse, options };
}

export type WeeklyPrivateDetails = { name?: string; setupId?: string; handicap?: string; handicapStatus?: string; venue?: string };

export function weeklyPlayerReport(snapshot: WeeklySnapshot, ref: string, previous?: WeeklySnapshot | null, verified?: WeeklyPrivateDetails) {
  const player = snapshot.players.find((item) => item.ref === ref);
  if (!player) return null;
  const baseline = previous && previous.issue.end === shiftDay(snapshot.issue.start, -1) ? previous : null;
  const personal = snapshot.cards.filter((card) => card.player === ref);
  const standard = personal.filter((card) => card.round !== null);
  const completed = new Set(standard.map((card) => card.tournament)).size;
  const needed = Math.max(0, CGL_WEEKLY_REQUIRED - completed);
  const before = new Set(baseline?.cards.map((card) => card.cardRef).filter(Boolean));
  const isWeekly = (card: WeeklyCard) => {
    if (card.completedAt) {
      const playedDay = cglBrisbaneDay(Date.parse(card.completedAt));
      return playedDay >= snapshot.issue.start && playedDay <= snapshot.issue.end;
    }
    return Boolean(baseline && card.cardRef && !before.has(card.cardRef));
  };
  const newCards = personal.filter(isWeekly);
  const rank = (key: "net" | "gross") => {
    const current = snapshot[key].find((row) => row.playerRef === ref) ?? null;
    const prior = baseline?.[key].find((row) => row.playerRef === ref);
    return { current, move: current && prior ? prior.position - current.position : null };
  };
  const mean = (key: "gross" | "nett") => (standard.reduce((sum, card) => sum + card[key], 0) / standard.length).toLocaleString("en-AU", { maximumFractionDigits: 1 });
  const bands = standard.reduce<number[]>((acc, card) => acc.map((value, index) => value + card.bands[index]), [0,0,0,0,0]);
  const stats = [
    ...(standard.length ? [
      { label: "Average nett", value: mean("nett"), scope: `${completed} standard ${completed === 1 ? "round" : "rounds"}` },
      { label: "Average gross", value: mean("gross"), scope: "Standard rounds only" },
      { label: "Best nett", value: String(Math.min(...standard.map((card) => card.nett))), scope: "Standard rounds only" },
    ] : []),
    ...player.stats.map((stat) => ({...stat, scope: "SGT tour statistics"})),
  ].slice(0, 6);
  const courses = snapshot.courses.map((course) => {
    const card = standard.find((entry) => entry.tournament === course.tournament);
    const status = player.review.includes(course.tournament) ? "Under review" : card ? "Completed" :
      course.availability === "Available" && player.active.includes(course.tournament) ? "In progress" : course.availability;
    return {...course, card, status};
  });
  const daysLeft = Math.max(0, (Date.parse(snapshot.closes) - Date.parse(cglBrisbaneDay(Date.parse(snapshot.captured)))) / dayMs);
  const available = courses.filter((course) => course.status === "Available" || course.status === "In progress").length;
  const spotlight = snapshot.options.facility === "omit" ? undefined : snapshot.options.facility === "rotate"
    ? CGL_SUMMER_SWING_HOSTS[(snapshot.issue.week - 1) % CGL_SUMMER_SWING_HOSTS.length]
    : CGL_SUMMER_SWING_HOSTS.find((host) => host.id === snapshot.options.facility);
  const competitionCards = snapshot.cards.filter((card) => card.round !== null);
  const intro = completed === 0 ? "Your Summer Swing campaign starts with your first standard scorecard. Play the courses in any order." :
    completed === courses.length ? "You've completed every standard round. Keep an eye on the official series standings." :
    needed === 0 ? "You've met the four-round minimum. Your remaining rounds are a chance to improve your best four." :
    needed === 1 ? "One more standard round gets you to the championship's four-round minimum." :
    `You've posted ${completed} standard ${completed === 1 ? "scorecard" : "scorecards"}. ${needed} more to meet the qualification minimum.`;
  return {
    snapshot, player, name: verified?.name || player.name, verified, personal, completed, needed, courses, available, intro, daysLeft, spotlight,
    newCards, stats, bands, net: rank("net"), gross: rank("gross"),
    activePlayers: new Set(competitionCards.map((card) => card.player)).size, standardCards: competitionCards.length,
    weekKnown: Boolean(baseline) || personal.some((card) => card.completedAt !== null),
    score: (card: WeeklyCard, mode: "net" | "gross") => {
      const value = mode === "net" ? card.nettToPar : card.grossToPar;
      return `${mode === "net" ? card.nett : card.gross}${value === null ? "" : ` (${formatSgtToPar(value)})`}`;
    },
  };
}

export type WeeklyPlayerReport = NonNullable<ReturnType<typeof weeklyPlayerReport>>;
