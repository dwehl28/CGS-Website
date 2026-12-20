import { sgtCardProgress, sgtEventHoleCount, sgtNumber, sgtPlayerName, sgtPlayerRef, sgtRows, sgtScore, type SgtRow, type SgtScoreMode } from "./cgl-sgt-live";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";

export const SUMMER_COUNTING_ROUNDS = 4;
export const summerCardNeedsReview = (card: SgtRow) =>
  /^(true|1|yes)$/i.test(String(card.Kicked ?? card.kicked ?? "")) ||
  card.replay === true || card.test === true || /disputed|review|replay|test|void|in progress/i.test(String(card.status ?? ""));

export function summerVerifiedCard(card: SgtRow, expected: number) {
  if (summerCardNeedsReview(card)) return null;
  const progress = sgtCardProgress(card, expected);
  const gross = sgtScore(card, "gross"), nett = sgtScore(card, "net");
  if (!progress.completed || gross === null || nett === null) return null;
  const holes = progress.holes.flatMap((hole) => hole.gross !== null && hole.net !== null && hole.par !== null ?
    [{ hole: hole.hole, gross: hole.gross, net: hole.net, par: hole.par }] : []);
  const par = holes.reduce((sum, hole) => sum + hole.par, 0);
  if (holes.length !== expected || holes.reduce((sum, hole) => sum + hole.net, 0) !== nett) return null;
  const grossToPar = gross - par, nettToPar = nett - par;
  if ([sgtNumber(card.toPar_gross), sgtNumber(card.toPar_net)].some((value, index) =>
    value !== null && value !== (index ? nettToPar : grossToPar))) return null;
  return { gross, nett, grossToPar, nettToPar, holes };
}

type EntryCard = { player: string; tournament: string; nettToPar: number | null; grossToPar: number | null };
type Entrant = { ref: string; name: string };
export function aggregateSummerSeries(players: Entrant[], cards: EntryCard[], mode: SgtScoreMode) {
  const active = new Map<string, Map<string, { value: number | null }>>();
  for (const card of cards) {
    if (!CGL_SUMMER_SWING_ROUND_IDS.includes(card.tournament)) continue;
    const results = active.get(card.player) ?? new Map<string, { value: number | null }>();
    const value = mode === "net" ? card.nettToPar : card.grossToPar;
    results.set(card.tournament, { value: results.has(card.tournament) ? null : value });
    active.set(card.player, results);
  }
  const fields = [...new Map(players.map((player) => [player.ref, player])).values()].flatMap((player) => {
    const results = [...(active.get(player.ref) ?? [])].flatMap(([id,{value}]) => value !== null && Number.isFinite(value) ? [{ id, value }] : []);
    if (!results.length) return [];
    const counting = results.toSorted((a,b) => a.value - b.value || a.id.localeCompare(b.id)).slice(0, SUMMER_COUNTING_ROUNDS);
    return [{ playerRef: player.ref, name: player.name, completed: results.length, counting, qualified: results.length >= SUMMER_COUNTING_ROUNDS,
      total: counting.reduce((sum, card) => sum + card.value, 0) }];
  });
  // Qualification is separate from live position; equal scores share a position even across different round counts.
  fields.sort((a,b) => a.total - b.total || a.name.localeCompare(b.name) || a.playerRef.localeCompare(b.playerRef));
  let position = 0;
  return fields.map((entry, index) => {
    if (index === 0 || fields[index - 1].total !== entry.total) position = index + 1;
    return { ...entry, position };
  });
}

function summerFeedCards(events: SgtRow[]) {
  const cards: EntryCard[] = [], roster = new Map<string, Entrant>();
  const uniqueEvents = new Set<string>();
  for (const event of events) {
    const tournament = String(event.sgt_tournament_id);
    if (!CGL_SUMMER_SWING_ROUND_IDS.includes(tournament) || uniqueEvents.has(tournament) ||
      String(event.sgt_tour_id) !== CGL_SUMMER_SWING_TOUR_ID || event.stableford === true) continue;
    uniqueEvents.add(tournament);
    const source = sgtRows(event.scorecards), counts = new Map<string, number>();
    const expected = sgtEventHoleCount(event, source, sgtRows(event.registrations));
    for (const card of source) {
      const ref = sgtPlayerRef(card);
      if (ref) counts.set(ref, (counts.get(ref) ?? 0) + 1);
    }
    for (const card of source) {
      const ref = sgtPlayerRef(card);
      if (!ref || counts.get(ref) !== 1) continue;
      const score = summerVerifiedCard(card,expected);
      if (!score) continue;
      roster.set(ref, {ref, name: sgtPlayerName(card)});
      cards.push({ player:ref,tournament,nettToPar:score.nettToPar,grossToPar:score.grossToPar });
    }
  }
  return { players: [...roster.values()], cards };
}

export function summerSeriesFromFeed(events: SgtRow[], mode: SgtScoreMode) {
  const { players, cards } = summerFeedCards(events);
  return aggregateSummerSeries(players, cards, mode);
}

export function summerSeriesSnapshot(events: SgtRow[]) {
  const { players, cards } = summerFeedCards(events);
  const totals = new Map<string, number>();
  for (const card of cards) totals.set(card.tournament, (totals.get(card.tournament) ?? 0) + 1);
  const net = aggregateSummerSeries(players, cards, "net");
  return {
    net,
    gross: aggregateSummerSeries(players, cards, "gross"),
    cards: cards.length,
    qualified: net.filter((row) => row.qualified).length,
    courseTotals: totals,
  };
}
