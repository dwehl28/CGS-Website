import {
  buildSgtStatCategories, formatSgtStatValue, formatSgtToPar, sgtCardProgress, sgtEventHoleCount,
  sgtFirst, sgtNumber, sgtPlayerName, sgtPlayerRef, sgtRows, sgtScore, type SgtRow,
} from "./cgl-sgt-live";
import { buildSummerCompetitionMetrics, officialLeaders, type CompetitionMetric } from "./cgl-summer-competition";
import { aggregateSummerSeries, SUMMER_COUNTING_ROUNDS, summerCardNeedsReview, summerVerifiedCard } from "./cgl-summer-series";
import type { SgtPublicEventStats } from "./cgl-sgt-event-stats";
import {
  CGL_SUMMER_SWING_BONUS_ID, CGL_SUMMER_SWING_HOSTS,
  CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID, cglBrisbaneDay, cglSgtEventIsCurrent,
} from "./cgl-summer-swing";

export const CGL_WEEKLY_COMPETITION = "summer-swing";
export const CGL_WEEKLY_TIMEZONE = "Australia/Brisbane";
export const CGL_WEEKLY_REQUIRED = SUMMER_COUNTING_ROUNDS;
const dayMs = 86_400_000;
const weekMs = 7 * dayMs;
const dateFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: CGL_WEEKLY_TIMEZONE });
const timeFormat = new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: CGL_WEEKLY_TIMEZONE });

export const CGL_WEEKLY_SECTIONS = ["performance", "prizes", "league", "facility", "courses"] as const;
export type WeeklySection = typeof CGL_WEEKLY_SECTIONS[number];
export type WeeklyOptions = { sendAt: string; hidden: WeeklySection[]; facility: string; announcement: string };
export type WeeklyIssue = { week: number; start: string; end: string; cutoff: string };

export const weeklyDay = (iso: string) => dateFormat.format(Date.parse(`${iso}T12:00:00+10:00`));
export function weeklyInstant(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/i.test(value) && day(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value.replace(" ", "T"))) ? new Date(value.replace(" ", "T")).toISOString() : null;
}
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
  holes?: { hole: number; par: number; gross: number; net: number }[];
  handicapIndex?: number | null; playingHandicap?: number | null;
};
type Course = { tournament: string; course: string; round: number; bonus?: boolean; from: string; to: string; closesAt?: string | null; availability: "Available" | "Upcoming" | "Closed"; };
type WeeklyStat = { key?: string; label: string; value: string; scope?: string; field?: string; position?: number; sample?: number; numeric?: number; unit?: string; precision?: number };
type WeeklyPlayer = { ref: string; name: string; stats: WeeklyStat[]; active: string[]; review: string[] };
type Standing = ReturnType<typeof officialLeaders>[number];
type WeeklyEvent = { tournament: string; course: string; round: number | null; net: Standing[]; gross: Standing[]; prizes: CompetitionMetric[]; measures?: ReturnType<typeof buildSgtStatCategories> };
export type WeeklySnapshot = {
  issue: WeeklyIssue; captured: string; synced: string; closes: string; courses: Course[];
  players: WeeklyPlayer[]; cards: WeeklyCard[]; net: Standing[]; gross: Standing[];
  prizes: ReturnType<typeof buildSummerCompetitionMetrics>; prizeCourse: string; options: WeeklyOptions;
  events?: WeeklyEvent[]; closesAt?: string | null; observations?: Record<string, string>;
};

export const weeklyFreshness = (synced: string, at: number) => {
  const age = at - Date.parse(synced);
  return !Number.isFinite(age) || age < -60_000 || age > 24 * 60 * 60_000 ? "unavailable" : age > 4 * 60 * 60_000 ? "cached" : "current";
};

const understoodStats = [
  { keys: ["drivingAccuracy"], label: "Fairways hit" },
  { keys: ["girAccuracy", "greenAccuracy"], label: "Greens in regulation" },
  { keys: ["puttsPerRound"], label: "Putts per round" },
  { keys: ["feetPuttsMade"], label: "Putting distance per round" },
  { keys: ["girProx"], label: "GIR proximity" },
  { keys: ["scrambling"], label: "Scrambling" },
  { keys: ["sandSave"], label: "Sand saves" },
];

const validHandicap = (value: number | null) => value !== null && value >= -20 && value <= 54 ? value : null;
export const weeklyCardKey = (card: Pick<WeeklyCard, "cardRef" | "player" | "tournament">) => card.cardRef ? [card.player, card.tournament, card.cardRef].join(":") : null;

function rankWeeklyEvent(cards: WeeklyCard[], roster: Map<string, WeeklyPlayer>, mode: "net" | "gross"): Standing[] {
  const toPar = (card: WeeklyCard) => (mode === "net" ? card.nettToPar : card.grossToPar) ?? 0;
  let rank = 0, last: number | undefined;
  return cards.toSorted((a, b) => toPar(a) - toPar(b) || a.player.localeCompare(b.player)).map((card, index) => {
    const value = toPar(card);
    if (value !== last) rank = index + 1;
    last = value;
    return { key: card.player, name: roster.get(card.player)?.name ?? "Player", playerRef: card.player,
      position: rank, value: formatSgtToPar(value), metricValue: value };
  });
}

export function buildWeeklySnapshot(
  feed: { tours: unknown; tournaments: unknown }, now: number, options: WeeklyOptions,
  requested?: string, roundPrizeStats?: SgtPublicEventStats | Record<string, SgtPublicEventStats | null> | null,
  extra?: { closesAt?: unknown; eventCloses?: Record<string, unknown>; observations?: Record<string, string> },
): WeeklySnapshot | null {
  const tour = sgtRows(feed.tours).find((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const issue = tour && weeklyIssue(tour, now, options, requested);
  const closes = day(tour?.end_date);
  if (!tour || !issue || !closes) return null;
  const events = sgtRows(feed.tournaments).filter((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const chosen = CGL_SUMMER_SWING_ROUND_IDS.map((id) => events.find((row) => String(row.sgt_tournament_id) === id));
  const sources = [tour, ...chosen.filter(Boolean)].map((row) => String(row?.synced_at ?? ""));
  if (sources.some((time) => weeklyFreshness(time, now) === "unavailable")) return null;
  const synced = sources.toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];
  const roster = new Map<string, WeeklyPlayer>();
  const categories = buildSgtStatCategories(tour.stats);
  function addPlayer(row: SgtRow) {
    const ref = sgtPlayerRef(row), name = sgtPlayerName(row);
    if (!ref || name === "Player" || roster.has(ref)) return;
    roster.set(ref, { ref, name, stats: [], active: [], review: [] });
  }
  sgtRows(tour.members).forEach(addPlayer);
  chosen.forEach((event) => sgtRows(event?.registrations).forEach(addPlayer));
  const cards: WeeklyCard[] = [], courses: Course[] = [], boards: WeeklyEvent[] = [];
  let prizes: WeeklySnapshot["prizes"] = [], prizeCourse = "";
  const today = cglBrisbaneDay(now);
  for (const [i, event] of chosen.entries()) {
    if (!event) continue;
    const tournament = String(event.sgt_tournament_id), course = typeof event.course_name === "string" ? event.course_name.trim() : "";
    const from = day(event.start_date), to = day(event.end_date);
    if (!from || !to || !course || event.stableford === true) continue;
    const round = tournament === CGL_SUMMER_SWING_BONUS_ID ? null : i + 1;
    const instant = weeklyInstant(extra?.eventCloses?.[tournament]);
    const closesAt = instant && cglBrisbaneDay(Date.parse(instant)) === to ? instant : null;
    courses.push({ tournament, course, round: i + 1, bonus: round === null, from, to, closesAt,
      availability: today < from ? "Upcoming" : cglSgtEventIsCurrent(event, today) && (!closesAt || Date.parse(closesAt) > now) ? "Available" : "Closed" });
    const scored = sgtRows(event.scorecards);
    const expected = sgtEventHoleCount(event, scored, sgtRows(event.registrations));
    const publicStats = roundPrizeStats && ("closest" in roundPrizeStats ? i === 0 ? roundPrizeStats as SgtPublicEventStats : undefined : roundPrizeStats[tournament]);
    const measures = buildSgtStatCategories(event.stats);
    const roundPrizes = buildSummerCompetitionMetrics({ tour, event, course, series: false,
      roundStats: measures, publicStats }).filter((item) => ["pin", "drive", "putt"].includes(item.key));
    if (i === 0) {
      prizeCourse = course;
      prizes = roundPrizes;
    }
    const roundCards: WeeklyCard[] = [];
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
      const review = entries.length > 1 || entries.some(summerCardNeedsReview);
      if (review || eligible.length !== 1) {
        if (review) record?.review.push(tournament);
        else if (entries.some((card) => sgtCardProgress(card, expected).played > 0)) record?.active.push(tournament);
        continue;
      }
      const card = eligible[0], totals = summerVerifiedCard(card, expected);
      if (!totals) { record?.review.push(tournament); continue; }
      const { gross: grossScore, nett: nettScore, holes: counted, grossToPar, nettToPar } = totals;
      const bands: WeeklyCard["bands"] = [0,0,0,0,0];
      for (const hole of counted) {
        const delta = hole.gross - hole.par;
        bands[delta <= -2 ? 0 : delta === -1 ? 1 : delta === 0 ? 2 : delta === 1 ? 3 : 4]++;
      }
      const time = weeklyInstant(sgtFirst(card, ["completed_at", "completedAt", "played_at", "playedAt"]));
      roundCards.push({ cardRef: typeof card.card_ref === "string" && /^c_[A-Za-z0-9_-]{24}$/.test(card.card_ref) ? card.card_ref : null,
        player, tournament, course, round, completedAt: time, gross: grossScore, nett: nettScore,
        grossToPar, nettToPar,
        nettRank: null, grossRank: null, bands, holes: counted,
        handicapIndex: validHandicap(sgtNumber(card.hcp_index)),
        playingHandicap: validHandicap(sgtNumber(sgtFirst(card, ["playing_handicap", "playingHandicap"]))) });
    }
    const net = rankWeeklyEvent(roundCards, roster, "net"), gross = rankWeeklyEvent(roundCards, roster, "gross");
    const netRanks = new Map(net.map((entry) => [entry.playerRef, entry.position])), grossRanks = new Map(gross.map((entry) => [entry.playerRef, entry.position]));
    for (const card of roundCards) cards.push({ ...card, nettRank: netRanks.get(card.player) ?? null, grossRank: grossRanks.get(card.player) ?? null });
    boards.push({ tournament, course, round, net, gross, prizes: roundPrizes,
      measures: measures.filter((category) => ["drivingDistance", "feetPuttsMade", "closestToPin"].includes(category.key)) });
  }
  if (courses.length !== CGL_SUMMER_SWING_ROUND_IDS.length || !roster.size) return null;
  for (const { keys, label } of understoodStats) {
    const category = categories.find((item) => keys.includes(item.key));
    if (!category) continue;
    const counts = new Map<string, number>();
    for (const entry of category.entries) if (entry.playerRef) counts.set(entry.playerRef, (counts.get(entry.playerRef) ?? 0) + 1);
    const comparable = category.entries.every((entry) => entry.playerRef && counts.get(entry.playerRef) === 1);
    const averages = new Set(category.entries.map((entry) => entry.average).filter((n): n is number => n !== null));
    const field = averages.size === 1 ? [...averages][0] : undefined;
    for (const entry of category.entries) {
      if (!entry.playerRef || counts.get(entry.playerRef) !== 1 || !cards.some((card) => card.player === entry.playerRef)) continue;
      roster.get(entry.playerRef)?.stats.push({ key: keys[0], label, value: formatSgtStatValue(entry.value, category), numeric: entry.value,
        unit: category.unit, precision: category.precision, scope: "SGT tour stats; may include bonus play",
        ...(field !== undefined && field >= 0 && (category.unit !== "%" || field <= 100) ? { field: formatSgtStatValue(field, category) } : {}),
        ...(comparable ? { position: 1 + category.entries.findIndex((item) => item.value === entry.value), sample: category.entries.length } : {}) });
    }
  }
  const tourClose = weeklyInstant(extra?.closesAt);
  const sameClose = courses.every((course) => course.closesAt === courses[0].closesAt) ? courses[0].closesAt : null;
  const closesAt = tourClose && cglBrisbaneDay(Date.parse(tourClose)) === closes && courses.every((course) => !course.closesAt || course.closesAt === tourClose)
    ? tourClose : sameClose && cglBrisbaneDay(Date.parse(sameClose)) === closes ? sameClose : null;
  return { issue, captured: new Date(now).toISOString(), synced, closes, courses, players: [...roster.values()], cards,
    net: officialLeaders(tour, "net"), gross: officialLeaders(tour, "gross"), prizes, prizeCourse, options, events: boards, closesAt,
    observations: Object.fromEntries(cards.flatMap((card) => {
      const key = weeklyCardKey(card), time = key && weeklyInstant(extra?.observations?.[key]);
      return key && time && Date.parse(time) <= now ? [[key, time]] : [];
    })) };
}

export type WeeklyPrivateDetails = {
  name?: string; setupId?: string; handicap?: string; handicapStatus?: string; handicapLabel?: string; handicapAt?: string;
  tourCustomHandicap?: number; tourHandicapIndex?: number; venue?: string;
};

const ord = new Intl.PluralRules("en-AU", { type: "ordinal" });
const suffix: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "st", two: "nd", few: "rd" };
export const weeklyOrdinal = (position: number) => position + (suffix[ord.select(position)] ?? "th");
function sportingResult(card: WeeklyCard, event?: WeeklyEvent) {
  const par = card.nettToPar, position = card.nettRank;
  const score = par === null ? card.nett + " nett" : par === 0 ? "an even-par nett " + card.nett :
    (par < 0 ? "a " + Math.abs(par) + "-under nett " : "a " + par + "-over nett ") + card.nett;
  const tied = event?.net.filter((row) => row.position === position).length;
  return "You posted " + score + " at " + card.course +
    (position && position <= 3 ? ", " + (tied && tied > 1 ? "tied for " : "") + weeklyOrdinal(position) + " on " + (card.round === null ? "the bonus board" : "the round nett board") : "") + ".";
}

export function weeklyPlayerReport(snapshot: WeeklySnapshot, ref: string, previous?: WeeklySnapshot | null, verified?: WeeklyPrivateDetails) {
  const player = snapshot.players.find((item) => item.ref === ref);
  if (!player) return null;
  const baseline = previous && previous.issue.end === shiftDay(snapshot.issue.start, -1) ? previous : null;
  const personal = snapshot.cards.filter((card) => card.player === ref);
  const standard = personal.filter((card) => card.round !== null);
  const completed = new Set(personal.map((card) => card.tournament)).size;
  const standardCompleted = standard.length;
  const overall = (mode: "net" | "gross") => aggregateSummerSeries(snapshot.players, snapshot.cards, mode);
  const overallNet = overall("net"), overallGross = overall("gross");
  const needed = Math.max(0, CGL_WEEKLY_REQUIRED - completed);
  const before = new Set(baseline?.cards.map(weeklyCardKey).filter(Boolean));
  const isWeekly = (card: WeeklyCard) => {
    if (card.completedAt) {
      const playedDay = cglBrisbaneDay(Date.parse(card.completedAt));
      return playedDay >= snapshot.issue.start && playedDay <= snapshot.issue.end;
    }
    const key = weeklyCardKey(card);
    const observed = key && weeklyInstant(snapshot.observations?.[key]);
    if (key && observed && snapshot.issue.week > 1) {
      const observedDay = cglBrisbaneDay(Date.parse(observed));
      if (baseline) return !before.has(key) && Date.parse(observed) > Date.parse(baseline.captured);
      return observedDay >= snapshot.issue.start && observedDay <= snapshot.issue.end;
    }
    return Boolean(baseline && key && !before.has(key));
  };
  const newCards = personal.filter(isWeekly);
  const rank = (key: "net" | "gross") => {
    const current = snapshot[key].find((row) => row.playerRef === ref) ?? null;
    const prior = baseline?.[key].find((row) => row.playerRef === ref);
    return { current, move: current && prior ? prior.position - current.position : null };
  };
  const mean = (key: "gross" | "nett") => (standard.reduce((sum, card) => sum + card[key], 0) / standard.length).toLocaleString("en-AU", { maximumFractionDigits: 1 });
  const bands = standard.reduce<number[]>((acc, card) => acc.map((value, index) => value + card.bands[index]), [0,0,0,0,0]);
  const averageToPar = (mode: "grossToPar" | "nettToPar") => {
    const values = standard.flatMap((card) => card[mode] === null ? [] : [card[mode]]);
    return values.length && values.length === standard.length ? formatSgtToPar(Math.round(values.reduce((sum, n) => sum + n, 0) / values.length * 10) / 10) : null;
  };
  const stats: (WeeklyStat & { change?: string })[] = [
    ...(standard.length ? [
      { label: "Average nett", value: mean("nett"), scope: [averageToPar("nettToPar"), standardCompleted + " standard " + (standardCompleted === 1 ? "round" : "rounds")].filter(Boolean).join(" | ") },
      { label: "Average gross", value: mean("gross"), scope: [averageToPar("grossToPar"), standardCompleted + " standard " + (standardCompleted === 1 ? "round" : "rounds")].filter(Boolean).join(" | ") },
      { label: "Best nett", value: String(Math.min(...standard.map((card) => card.nett))), scope: "Standard rounds only" },
      { label: "Best gross", value: String(Math.min(...standard.map((card) => card.gross))), scope: "Standard rounds only" },
    ] : []),
    ...player.stats.map((stat) => {
      const prior = stat.key && baseline?.players.find((row) => row.ref === ref)?.stats.find((item) => item.key === stat.key);
      const change = prior && stat.scope === prior.scope && stat.value !== prior.value ? "Last issue: " + prior.value : undefined;
      return { ...stat, scope: stat.scope ?? "SGT tour stats", change };
    }),
  ];
  const courses = snapshot.courses.map((course) => {
    const card = personal.find((entry) => entry.tournament === course.tournament);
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
  const order = (left: WeeklyCard, right: WeeklyCard) => (left.nettRank ?? Infinity) - (right.nettRank ?? Infinity) ||
    (left.nettToPar ?? Infinity) - (right.nettToPar ?? Infinity);
  const highlight = standard.toSorted(order)[0] ?? personal.toSorted(order)[0];
  const bonus = personal.filter((card) => card.round === null).toSorted(order)[0];
  const event = (card: WeeklyCard) => snapshot.events?.find((entry) => entry.tournament === card.tournament);
  const preferredVenue = CGL_SUMMER_SWING_HOSTS.find((host) => host.name === verified?.venue);
  const playingNext = courses.filter((course) => course.status === "Available" || course.status === "In progress");
  const reviewCount = courses.filter((course) => course.status === "Under review").length;
  const qualification = needed ? needed + " more " + (needed === 1 ? "round" : "rounds") + " to meet the four-round minimum." : "Four-round minimum met.";
  const next = playingNext.length === 0 ? (reviewCount ? "CGL is checking the rounds marked Under review." : "No rounds are available to play right now.") :
    needed && playingNext.length >= needed ? "Complete any " + needed + " of your " + playingNext.length + " available rounds to meet the four-round minimum." :
    needed ? "Play your remaining available rounds. " + qualification :
    "You have met the four-round minimum. Your remaining courses give you a chance to improve your best four results.";
  const intro = highlight ? [sportingResult(highlight, event(highlight)), bonus && bonus !== highlight && (bonus.nettRank ?? Infinity) <= 3 ? sportingResult(bonus, event(bonus)) : "", qualification].filter(Boolean).join(" ") :
    "Your Summer Swing campaign is ready to tee off. Choose any available course for your first round.";
  const numberedCards = personal.filter((card) => card.holes?.length);
  const lastCard = numberedCards.filter((card) => card.completedAt || (weeklyCardKey(card) && snapshot.observations?.[weeklyCardKey(card)!])).toSorted((a, b) => {
    const time = (card: WeeklyCard) => Date.parse(card.completedAt ?? snapshot.observations?.[weeklyCardKey(card) ?? ""] ?? "");
    return time(b) - time(a);
  })[0] ?? (highlight?.holes?.length ? highlight : numberedCards[0]);
  const bestRank = (key: "nettRank" | "grossRank") => personal.filter((card) => card[key]).sort((a, b) => a[key]! - b[key]!)[0]?.[key] ?? null;
  const standardBoards = snapshot.events?.filter((row) => row.round !== null && row.net.length).toSorted((a, b) => b.net.length - a.net.length) ?? [];
  const bonusBoard = snapshot.events?.find((item) => item.round === null && item.net.length);
  const preferredRound = (highlight && event(highlight)) ?? standardBoards[0] ?? bonusBoard;
  const ranked = (mode: "net" | "gross") => rank(mode);
  const registered = snapshot.players.length;
  const league = { registered, bonus: snapshot.cards.length - competitionCards.length,
    qualified: overallNet.filter((entry) => entry.qualified).length,
    holes: snapshot.cards.reduce((sum, card) => sum + card.bands.reduce((total, n) => total + n, 0), 0),
    newlyRecorded: baseline ? snapshot.cards.filter(isWeekly).length : null, mostPlayed: standardBoards[0] };
  const roundPrize = (key: "drive" | "pin" | "putt") => {
    const boards = snapshot.events ?? [];
    const round = boards.find((row) => row.tournament === highlight?.tournament && row.prizes.some((race) => race.key === key && race.leaders.length)) ??
      boards.find((row) => row.prizes.some((race) => race.key === key && race.leaders.some((entry) => entry.playerRef === ref))) ??
      boards.find((row) => row.prizes.some((race) => race.key === key && race.leaders.length));
    const race = round?.prizes.find((item) => item.key === key) ?? snapshot.prizes.find((item) => item.key === key);
    const leaders = race?.leaders ?? [];
    const matches = leaders.filter((entry) => entry.playerRef === ref);
    const mine = matches.length === 1 ? matches[0] : null, leader = leaders[0];
    const gap = mine?.metricValue !== undefined && leader?.metricValue !== undefined && mine.metricValue !== leader.metricValue ?
      formatSgtStatValue(Math.abs(mine.metricValue - leader.metricValue), { unit: key === "drive" ? " yd" : " ft", precision: 2, signed: false }) : null;
    const category = round?.measures?.find((stat) => stat.key === ({ drive: "drivingDistance", putt: "feetPuttsMade", pin: "closestToPin" }[key]));
    const entries = category?.entries.filter((item) => item.playerRef === ref) ?? [];
    const measured = category && entries.length === 1 ? formatSgtStatValue(entries[0].value, category) : null;
    return { course: round?.course ?? snapshot.prizeCourse, leaders, mine, leader, gap, measured };
  };
  return {
    snapshot, player, name: verified?.name || player.name, verified, personal, completed, needed, courses, available, intro, daysLeft, spotlight,
    newCards, stats, bands, net: ranked("net"), gross: ranked("gross"), qualification, next, playingNext, preferredVenue, highlight, event, lastCard,
    overallNet, overallGross, standardCompleted,
    bestNetRank: bestRank("nettRank"), bestGrossRank: bestRank("grossRank"), preferredRound, bonusBoard, league, roundPrize,
    activePlayers: new Set(snapshot.cards.map((card) => card.player)).size, standardCards: competitionCards.length,
    weekKnown: Boolean(baseline) || personal.some((card) => card.completedAt !== null) || newCards.length > 0,
    score: (card: WeeklyCard, mode: "net" | "gross") => {
      const value = mode === "net" ? card.nettToPar : card.grossToPar;
      return `${mode === "net" ? card.nett : card.gross}${value === null ? "" : ` (${formatSgtToPar(value)})`}`;
    },
  };
}

export type WeeklyPlayerReport = NonNullable<ReturnType<typeof weeklyPlayerReport>>;
