import {
  buildSgtTournamentLeaderboard, formatSgtStatValue, formatSgtToPar, sgtExtractRows,
  sgtFirst, sgtNumber, sgtPlayerName, sgtPlayerRef, type SgtLeaderboardEntry,
  type SgtRow, type SgtScoreMode, type SgtStatCategory,
} from "./cgl-sgt-live";
import type { SgtPublicEventStats, SgtPublicStatLeader } from "./cgl-sgt-event-stats";
import { SUMMER_COUNTING_ROUNDS, type aggregateSummerSeries } from "./cgl-summer-series";

type Leader = { name: string; playerRef: string | null; value: string; position: number; key: string; detail?: string; metricValue?: number };
export type CompetitionMetric = {
  key: "nett" | "scratch" | "pin" | "drive" | "putt";
  title: string; metric: string; scope: string; leaders: Leader[]; empty: string;
  coverage?: "preview" | "round-leaders";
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

export function buildSummerCompetitionMetrics({
  tour, event, course, series, roundStats, publicStats, overall,
}: { tour: SgtRow | undefined; event: SgtRow | undefined; course: string; series: boolean; roundStats: SgtStatCategory[]; publicStats?: SgtPublicEventStats | null;
  overall?: { net: ReturnType<typeof aggregateSummerSeries>; gross: ReturnType<typeof aggregateSummerSeries> } }): CompetitionMetric[] {
  const cards = sgtExtractRows(event?.scorecards, ["scorecards", "results", "rows"]);
  const registrations = sgtExtractRows(event?.registrations, ["registrations", "results", "rows"]);
  const board = (mode: SgtScoreMode) => roundLeaders(buildSgtTournamentLeaderboard(cards, mode, false, { event, registrations }));
  const scoring = (mode: SgtScoreMode, key: "nett" | "scratch", title: string, metric: string): CompetitionMetric => {
    if (series && overall) return { key, title, metric, scope: "Live score positions | Four rounds to qualify", empty: "Waiting for completed round scores.",
      leaders: overall[mode].map((row) => ({ name: row.name, playerRef: row.playerRef, value: formatSgtToPar(row.total), position: row.position,
        key: row.playerRef, metricValue: row.total, detail: row.qualified ? undefined : `${row.completed}/${SUMMER_COUNTING_ROUNDS} rounds` })) };
    const official = series ? officialLeaders(tour, mode) : [];
    return { key, title, metric, leaders: official.length ? official : board(mode),
      scope: official.length ? "Official SGT series standings" : `${course} | Completed cards only`,
      empty: series ? "Awaiting official series ranks or completed round scores." : "Waiting for completed round scores." };
  };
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
    scoring("net", "nett", "Overall Championship", "Handicap / Nett"),
    scoring("gross", "scratch", "Scratch Championship", "Scratch / Gross"),
    { key: "pin", title: "Pin Hunter", metric: "Closest to the pin", scope: `${course} | SGT round leader`, leaders: officialPin ? fromSgtPage(officialPin, " ft", (row) => `Hole ${row.hole}`) : statisticLeaders(pin), coverage: officialPin ? "round-leaders" : undefined, empty: officialPin?.length === 0 ? "SGT has not recorded a qualifying shot yet." : "Waiting for verified closest-to-pin results." },
    { key: "drive", title: "King of the Tee", metric: "Driving distance", scope: `${course} | SGT round statistic`, ...distanceBoard(statsDrive, drive, " yd"), empty: "Waiting for SGT driving distance results." },
    { key: "putt", title: "Putting Master", metric: "Putts made distance", scope: `${course} | SGT per-round distance`, ...distanceBoard(statsPutting, putting, " ft"), empty: "Waiting for SGT putts made distance. Not a series total." },
  ];
}
