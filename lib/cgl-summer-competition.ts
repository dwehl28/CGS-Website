import {
  buildSgtTournamentLeaderboard, formatSgtStatValue, formatSgtToPar, sgtExtractRows, sgtRows, sgtRow,
  sgtFirst, sgtNumber, sgtPlayerName, sgtPlayerRef, type SgtLeaderboardEntry,
  type SgtRow, type SgtScoreMode, type SgtStatCategory,
} from "./cgl-sgt-live";
import type { CourseShots, SgtPublicEventStats, SgtPublicStatLeader } from "./cgl-sgt-event-stats";
import { SUMMER_COUNTING_ROUNDS, summerVerifiedCard, type aggregateSummerSeries } from "./cgl-summer-series";
import { CGL_SUMMER_SWING_TOUR_ID, CGL_SUMMER_SWING_ROUND_IDS } from "./cgl-summer-swing";

type Leader = { name: string; playerRef: string | null; value: string; position: number; key: string; detail?: string; metricValue?: number };
export type CompetitionMetric = {
  key: "nett" | "scratch" | "pin" | "drive" | "putt";
  title: string; metric: string; scope: string; leaders: Leader[]; empty: string;
  coverage?: "preview" | "shots";
};

export function officialLeaders(tour: SgtRow | undefined, mode: SgtScoreMode): Leader[] {
  return sgtExtractRows(mode === "net" ? tour?.standings_net : tour?.standings_gross, ["standings", "results", "rows"])
    .flatMap((row, index) => {
      const position = sgtNumber(sgtFirst(row, ["position", "pos", "rank"]));
      if (position === null || position < 1) return [];
      const points = sgtNumber(sgtFirst(row, ["points", "pts", "total_points"]));
      return [{ name: sgtPlayerName(row), playerRef: sgtPlayerRef(row), value: points === null ? "Rank " + position : `${points.toLocaleString("en-AU")} pts`, position, key: `series-${index}`, metricValue: points ?? undefined }];
    }).sort((a, b) => a.position - b.position);
}

function roundLeaders(board: SgtLeaderboardEntry[]): Leader[] {
  let position = 0;
  let lastScore: number | null = null;
  return board.filter((entry) => entry.status === "finished" && entry.toPar !== null).map((entry, index) => {
    if (entry.toPar !== lastScore) position = index + 1;
    lastScore = entry.toPar;
    return { name: entry.name, playerRef: entry.playerRef, value: formatSgtToPar(entry.toPar), position, key: entry.key };
  });
}

export function statisticLeaders(category: SgtStatCategory | undefined): Leader[] {
  if (!category) return [];
  let rank = 0;
  let previous: number | null = null;
  return category.entries.map((entry, index) => {
    if (entry.value !== previous) rank = index + 1;
    previous = entry.value;
    return { name: entry.name, playerRef: entry.playerRef, value: formatSgtStatValue(entry.value, category), position: rank, key: `${category.key}-${entry.playerRef ?? index}-${index}`, metricValue: entry.value };
  });
}

type Mark = { name: string; playerRef: string | null; value: number; detail: string; key: string };

function uniqueByPlayer(rows: SgtRow[]) {
  const byPlayer = new Map<string, SgtRow | null>();
  for (const row of rows) {
    const ref = sgtPlayerRef(row);
    if (ref) byPlayer.set(ref, byPlayer.has(ref) ? null : row);
  }
  return byPlayer;
}

function rankMarks(marks: Mark[], kind: "pin" | "drive" | "putt"): Leader[] {
  const closest = kind === "pin";
  // Never collapse CTP shots. Only compare personal bests by stable SGT identity.
  const best = new Map<string, Mark>();
  if (!closest) for (const mark of marks) {
    if (mark.playerRef && mark.value > (best.get(mark.playerRef)?.value ?? -1)) best.set(mark.playerRef, mark);
  }
  const entries = (closest ? marks : [...best.values()]).toSorted((a,b) =>
    (closest ? a.value - b.value : b.value - a.value) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  let position = 0;
  return entries.map((entry, i) => {
    if (entry.value !== entries[i-1]?.value) position = i+1;
    return { ...entry, position, metricValue: entry.value, value: formatSgtStatValue(entry.value,
      { precision: 2, signed: false, unit: kind === "drive" ? " yd" : " ft" }) };
  });
}

// Individual event results, never SGT's changing tour averages or a top-three preview.
export function summerSeriesPrizes(events: SgtRow[], courseNames: ReadonlyMap<string,string> = new Map(),
  coursePins: CourseShots[] = [], courseDrives: CourseShots[] = []): CompetitionMetric[] {
  const pins: Mark[] = [], drives: Mark[] = [], putts: Mark[] = [];
  let pinCourses = 0, driveCourses = 0, puttingCourses = 0;
  const single = courseNames.size === 1;
  for (const [id, course] of courseNames) {
    const event = events.find(e => String(e.sgt_tournament_id) === id && String(e.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
    const cards = sgtRows(event?.scorecards);
    const refs = new Map<string, Set<string>>();
    for (const row of [...cards, ...sgtRows(event?.registrations)]) {
      const ref = sgtPlayerRef(row);
      if (!ref) continue;
      const name = sgtPlayerName(row).toLowerCase();
      const owners = refs.get(name) ?? new Set<string>();
      owners.add(ref);
      refs.set(name, owners);
    }
    // SGT's public shot tables only contain handles. A link is safe only
    // when this event identifies exactly one player for the handle.
    for (const [kind, records] of [["pin",coursePins], ["drive",courseDrives]] as const) {
      const report = records.find(r => r.tournament === id);
      if (!report) continue;
      if (kind === "pin") pinCourses++; else driveCourses++;
      report.leaders.forEach((shot, i) => {
        const owners = refs.get(shot.name.toLowerCase());
        const playerRef = owners?.size === 1 ? [...owners][0] : null;
        (kind === "pin" ? pins : drives).push({name:shot.name, playerRef, value:shot.value,
          detail: (single ? "" : course + " · ") + "Hole " + shot.hole, key:kind+"-"+id+"-"+i});
      });
    }
    if (!event || event.stableford === true || Number(event.number_rounds ?? 1) !== 1) continue;
    const rows = sgtRows(sgtRow(event.stats).feetPuttsMade);
    if (!rows.length) continue;
    puttingCourses++;
    const byPlayer = uniqueByPlayer(cards);
    for (const [playerRef,row] of uniqueByPlayer(rows)) {
      if (!row || Number(row.numrounds ?? 1) !== 1) continue;
      const card = byPlayer.get(playerRef);
      const value = sgtNumber(row.putts_feet_per_round ?? row.puttsftperRND);
      if (!card || value === null || value < 0 || !summerVerifiedCard(card,18)) continue;
      putts.push({ name:sgtPlayerName(card), playerRef, value, detail:single ? "" : course, key:"putt-"+id+"-"+playerRef });
    }
  }
  const coverage = (n:number) => single ? [...courseNames.values()][0] : n + "/" + courseNames.size + " courses reporting";
  return [
    { key:"pin", title:"Pin Hunter", metric:"Closest to the pin", coverage:"shots",
      scope:pins.length + (pins.length === 1 ? " shot · " : " shots · ") + coverage(pinCourses),
      leaders:rankMarks(pins,"pin"), empty:pinCourses ? "No qualifying shots recorded." : "Waiting for SGT pin shots." },
    { key:"drive", title:"King of the Tee", metric:"Longest single drive", scope:coverage(driveCourses),
      leaders:rankMarks(drives,"drive"), empty:"Waiting for SGT Long Drive results." },
    { key:"putt", title:"Putting Master", metric:single ? "Putts holed · completed round" : "Putts holed · best single round",
      scope:coverage(puttingCourses), leaders:rankMarks(putts,"putt"), empty:"Waiting for putting totals from completed rounds." },
  ];
}

export function buildSummerCompetitionMetrics({
  tour, event, course, series, roundStats, publicStats, overall, courseNames, events,
}: { tour: SgtRow | undefined; event: SgtRow | undefined; course: string; series: boolean; roundStats: SgtStatCategory[]; publicStats?: SgtPublicEventStats | null;
  courseNames?: ReadonlyMap<string, string>; events?: SgtRow[];
  overall?: { net: ReturnType<typeof aggregateSummerSeries>; gross: ReturnType<typeof aggregateSummerSeries> } }): CompetitionMetric[] {
  const cards = sgtExtractRows(event?.scorecards, ["scorecards", "results", "rows"]);
  const registrations = sgtExtractRows(event?.registrations, ["registrations", "results", "rows"]);
  const board = (mode: SgtScoreMode) => roundLeaders(buildSgtTournamentLeaderboard(cards, mode, false, { event, registrations }));
  const scoring = (mode: SgtScoreMode, key: "nett" | "scratch", title: string, metric: string): CompetitionMetric => {
    if (series && overall) return { key, title, metric, scope: "Best four scores to par", empty: "Waiting for completed round scores.",
      leaders: overall[mode].map((row) => ({ name: row.name, playerRef: row.playerRef, value: formatSgtToPar(row.total), position: row.position,
        key: row.playerRef, metricValue: row.total, detail: row.qualified ? undefined : `${row.completed}/${SUMMER_COUNTING_ROUNDS} rounds` })) };
    const official = series ? officialLeaders(tour, mode) : [];
    return { key, title, metric, leaders: official.length ? official : board(mode),
      scope: official.length ? "Official SGT series standings" : `${course} | Completed cards only`,
      empty: series ? "Awaiting official series ranks or completed round scores." : "Waiting for completed round scores." };
  };
  if (series && overall) {
    return [
      scoring("net", "nett", "Overall Championship", "Handicap / Nett"),
      scoring("gross", "scratch", "Scratch Championship", "Scratch / Gross"),
      ...summerSeriesPrizes(events ?? [], courseNames, publicStats?.coursePins, publicStats?.courseDrives),
    ];
  }
  const id = String(event?.sgt_tournament_id);
  if (!series && event && String(event.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID && CGL_SUMMER_SWING_ROUND_IDS.includes(id)) {
    return [scoring("net","nett","Nett leaderboard","Handicap / Nett"),
      scoring("gross","scratch","Gross leaderboard","Scratch / Gross"),
      ...summerSeriesPrizes([event],new Map([[id,course]]),
        publicStats?.closest ? [{tournament:id,leaders:publicStats.closest}] : [],
        publicStats?.longDrives ? [{tournament:id,leaders:publicStats.longDrives}] : [])];
  }
  const pin = roundStats.find((category) => category.key === "closestToPin");
  const drive = roundStats.find((category) => category.key === "drivingDistance");
  const putting = roundStats.find((category) => category.key === "feetPuttsMade");
  const linked = new Map<string, Set<string>>();
  for (const row of [...registrations, ...cards]) {
    const ref = sgtPlayerRef(row);
    if (!ref) continue;
    const name = sgtPlayerName(row).toLowerCase();
    const refs = linked.get(name) ?? new Set<string>();
    refs.add(ref);
    linked.set(name, refs);
  }
  const fromSgtPage = <T extends SgtPublicStatLeader>(rows: T[], unit: " ft" | " yd", detail?: (r: T) => string): Leader[] => {
    let rank = 0;
    let prior: number | null = null;
    return rows.map((row, index) => {
      if (row.value !== prior) rank = index + 1;
      prior = row.value;
      const refs = linked.get(row.name.toLowerCase());
      return { name: row.name, playerRef: refs?.size === 1 ? [...refs][0] : null, value: formatSgtStatValue(row.value, { precision: 2, signed: false, unit }), position: rank, key: `official-${index}`, detail: detail?.(row), metricValue: row.value };
    });
  };
  const officialPin = publicStats?.closest;
  const statsDrive = publicStats?.drivingDistance;
  const statsPutting = publicStats?.feetPuttsMade;
  const distanceBoard = (summary: SgtPublicStatLeader[] | null | undefined, category: SgtStatCategory | undefined, unit: " ft" | " yd"): Pick<CompetitionMetric, "leaders" | "coverage"> => {
    const full = statisticLeaders(category);
    if (!summary) return { leaders: full };
    const head = fromSgtPage(summary, unit);
    // The public Statistics tab returns a preview. Expand it only if the API agrees on the published leaders and their measurements.
    const matching = head.length > 0 && head.every((row, index) => row.playerRef && row.playerRef === full[index]?.playerRef &&
      row.metricValue !== undefined && full[index].metricValue !== undefined && Math.abs(row.metricValue - full[index].metricValue!) <= 0.011);
    return matching && full.every((row) => row.playerRef) && new Set(full.map((row) => row.playerRef)).size === full.length ?
      { leaders: full } : { leaders: head, coverage: "preview" };
  };
  return [
    scoring("net", "nett", series ? "Overall Championship" : "Nett leaderboard", "Handicap / Nett"),
    scoring("gross", "scratch", series ? "Scratch Championship" : "Gross leaderboard", "Scratch / Gross"),
    { key: "pin", title: "Pin Hunter", metric: "Closest to the pin", scope: `${course} | ${officialPin ? "Recorded shots" : "SGT round statistic"}`,
      leaders: officialPin ? fromSgtPage(officialPin.toSorted((a, b) => a.value - b.value), " ft", (row) => `Hole ${row.hole}`) : statisticLeaders(pin),
      coverage: officialPin ? "shots" : undefined, empty: officialPin?.length === 0 ? "SGT has not recorded a qualifying shot yet." : "Waiting for verified closest-to-pin results." },
    { key: "drive", title: "King of the Tee", metric: "Driving distance", scope: `${course} | SGT round statistic`, ...distanceBoard(statsDrive, drive, " yd"), empty: "Waiting for SGT driving distance results." },
    { key: "putt", title: "Putting Master", metric: "Putts made distance", scope: `${course} | SGT per-round distance`, ...distanceBoard(statsPutting, putting, " ft"), empty: "Waiting for SGT putts made distance. Not a series total." },
  ];
}
