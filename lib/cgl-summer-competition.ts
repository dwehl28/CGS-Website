import {
  buildSgtTournamentLeaderboard, formatSgtStatValue, formatSgtToPar, sgtExtractRows,
  sgtFirst, sgtNumber, sgtPlayerName, sgtPlayerRef, type SgtLeaderboardEntry,
  type SgtRow, type SgtScoreMode, type SgtStatCategory,
} from "./cgl-sgt-live";

type Leader = { name: string; playerRef: string | null; value: string; position: number; key: string };
export type CompetitionMetric = {
  key: "nett" | "scratch" | "pin" | "drive" | "putt";
  title: string; metric: string; scope: string; leaders: Leader[]; empty: string;
};

function officialLeaders(tour: SgtRow | undefined, mode: SgtScoreMode): Leader[] {
  return sgtExtractRows(mode === "net" ? tour?.standings_net : tour?.standings_gross, ["standings", "results", "rows"])
    .flatMap((row, index) => {
      const position = sgtNumber(sgtFirst(row, ["position", "pos", "rank"]));
      if (position === null || position < 1) return [];
      const points = sgtNumber(sgtFirst(row, ["points", "pts", "total_points"]));
      return [{ name: sgtPlayerName(row), playerRef: sgtPlayerRef(row), value: points === null ? "Rank " + position : `${points.toLocaleString("en-AU")} pts`, position, key: `series-${index}` }];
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

export function buildSummerCompetitionMetrics({
  tour, event, course, series, roundStats,
}: { tour: SgtRow | undefined; event: SgtRow | undefined; course: string; series: boolean; roundStats: SgtStatCategory[] }): CompetitionMetric[] {
  const cards = sgtExtractRows(event?.scorecards, ["scorecards", "results", "rows"]);
  const registrations = sgtExtractRows(event?.registrations, ["registrations", "results", "rows"]);
  const board = (mode: SgtScoreMode) => roundLeaders(buildSgtTournamentLeaderboard(cards, mode, false, { event, registrations }));
  const scoring = (mode: SgtScoreMode, key: "nett" | "scratch", title: string, metric: string): CompetitionMetric => {
    const official = series ? officialLeaders(tour, mode) : [];
    return { key, title, metric, leaders: official.length ? official : board(mode),
      scope: official.length ? "Official SGT series standings" : `${course} | Completed cards only`,
      empty: series ? "Awaiting official series ranks or completed round scores." : "Waiting for completed round scores." };
  };
  const pin = roundStats.find((category) => category.key === "closestToPin");
  let rank = 0;
  let previous: number | null = null;
  const pinLeaders = (pin?.entries ?? []).filter((entry) => entry.value >= 0).map((entry, index) => {
    if (entry.value !== previous) rank = index + 1;
    previous = entry.value;
    return { name: entry.name, playerRef: entry.playerRef, value: formatSgtStatValue(entry.value, pin!), position: rank, key: `pin-${index}` };
  });
  return [
    scoring("net", "nett", "Overall Championship", "Handicap / Nett"),
    scoring("gross", "scratch", "Scratch Championship", "Scratch / Gross"),
    { key: "pin", title: "Pin Hunter", metric: "Closest to the pin", scope: course, leaders: pinLeaders, empty: "No verified closest-to-pin results in the SGT feed." },
    { key: "drive", title: "King of the Tee", metric: "Average drive distance", scope: "Prize metric", leaders: [], empty: "SGT reports longest drive, not average drive distance." },
    { key: "putt", title: "Putting Master", metric: "Total putting distance", scope: "Prize metric", leaders: [], empty: "SGT reports feet made per round, not the full competition total." },
  ];
}
