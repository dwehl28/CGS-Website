import {
  buildSgtStatCategories, buildSgtTournamentLeaderboard, sgtCardProgress, sgtCardRound,
  sgtEventHoleCount, sgtNumber, sgtPlayerName, sgtPlayerRef, sgtRows, sgtScore, sgtToPar,
  type SgtRow,
} from "./cgl-sgt-live";

type PublicSgt = { tours: SgtRow[]; tournaments: SgtRow[] };

export function sgtPlayerDirectory(snapshot: PublicSgt, tourId = "") {
  const players = new Map<string, { ref: string; name: string }>();
  const inScope = (row: SgtRow) => !tourId || String(row.sgt_tour_id) === tourId;
  const add = (row: SgtRow) => {
    const ref = sgtPlayerRef(row);
    const name = sgtPlayerName(row);
    if (ref && name !== "Player") players.set(ref, { ref, name });
  };
  for (const event of snapshot.tournaments.filter(inScope)) {
    sgtRows(event.scorecards).forEach(add);
    sgtRows(event.registrations).forEach(add);
  }
  for (const tour of snapshot.tours.filter(inScope).toSorted((a, b) => String(a.start_date ?? "").localeCompare(String(b.start_date ?? "")))) {
    sgtRows(tour.members).forEach(add);
  }
  return [...players.values()].toSorted((a, b) => a.name.localeCompare(b.name) || a.ref.localeCompare(b.ref));
}

export function sgtPlayerPerformance(snapshot: PublicSgt, ref: string) {
  const player = sgtPlayerDirectory(snapshot).find((row) => row.ref === ref);
  if (!player) return null;
  const matches = (row: SgtRow) => sgtPlayerRef(row) === ref;
  const rankings = snapshot.tours.toSorted((a, b) => String(b.end_date ?? "").localeCompare(String(a.end_date ?? ""))).flatMap((tour) => {
    const net = sgtRows(tour.standings_net).find(matches);
    const gross = sgtRows(tour.standings_gross).find(matches);
    if (!net && !gross) return [];
    return [{ tour, net, gross }];
  });
  const toursById = new Map(snapshot.tours.map((tour) => [String(tour.sgt_tour_id), tour]));
  const events = snapshot.tournaments.toSorted((a, b) => String(b.end_date ?? "").localeCompare(String(a.end_date ?? ""))).flatMap((event) => {
    const cards = sgtRows(event.scorecards);
    if (!cards.some(matches)) return [];
    const registrations = sgtRows(event.registrations);
    const expected = sgtEventHoleCount(event, cards, registrations);
    const options = { event, registrations };
    const board = buildSgtTournamentLeaderboard(cards, "net", event.stableford === true, options);
    const entry = board.find((row) => row.playerRef === ref);
    if (!entry) return [];
    const rounds = entry.cards.map((card) => {
      const progress = sgtCardProgress(card, expected);
      return { round: sgtCardRound(card), handicap: sgtNumber(card.hcp_index), gross: sgtScore(card, "gross"), net: sgtScore(card, "net"),
        grossToPar: sgtToPar(card, "gross"), netToPar: sgtToPar(card, "net"), ...progress };
    });
    return [{ event, tour: toursById.get(String(event.sgt_tour_id)), rounds,
      stats: buildSgtStatCategories(event.stats).flatMap((category) => {
        const values = category.entries.filter((row) => row.playerRef === ref);
        return values.length === 1 ? [{ category, entry: values[0] }] : [];
      }),
    }];
  });
  const completed = events.flatMap(({ rounds }) => rounds.filter((round) => round.completed).toReversed());
  const handicap = completed[0]?.handicap ?? null;
  const tourStats = snapshot.tours.toSorted((a, b) => String(b.end_date ?? "").localeCompare(String(a.end_date ?? ""))).flatMap((tour) => {
    const categories = buildSgtStatCategories(tour.stats).flatMap((category) => {
      const values = category.entries.filter((row) => row.playerRef === ref);
      return values.length === 1 ? [{ category, entry: values[0] }] : [];
    });
    return categories.length ? [{ tour, categories }] : [];
  });
  return { player, handicap, roundsCompleted: completed.length, rankings, events, tourStats };
}
