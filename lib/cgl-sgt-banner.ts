import {
  buildSgtTournamentLeaderboard, formatSgtToPar, sgtCardProgress, sgtCardRound,
  sgtEventHoleCount, sgtFirst, sgtNumber, sgtRow, sgtRows, sgtScore, sgtToPar,
  type SgtRow, type SgtScoreMode,
} from "./cgl-sgt-live";
import { CGL_SUMMER_SWING_NAME, CGL_SUMMER_SWING_TOUR_ID, cglBrisbaneDay, cglSgtEventIsCurrent } from "./cgl-summer-swing";

export const SGT_BANNER_PATH = "/stream/sgt/banner";
export const SGT_BANNER_ADMIN_PATH = "/clubhouse-admin/sgt-stream";
export const SGT_BANNER_ROTATION_MS = 8_000;
const cardsPerPage = 3;
const maxLiveAge = 5 * 60_000;

export type SgtBannerOptions = { tour: string; tournament?: string; mode: SgtScoreMode; edge: "top" | "bottom" };
export type SgtBannerTournamentGroup = { label: string; options: { id: string; label: string }[] };
type BannerStatus = "live" | "completed" | "cached";
type BannerScore = { key: string; name: string; round: string; progress: string; score: string; unit: string };

function sgtId(value: unknown) {
  const id = typeof value === "number" || typeof value === "string" ? String(value) : "";
  return /^\d{1,12}$/.test(id) ? id : "";
}

export function sgtBannerOptions(query: Record<string, unknown>): SgtBannerOptions {
  const tournament = sgtId(query.tournament);
  return {
    tour: query.tour === "all" ? "all" : sgtId(query.tour) || (tournament ? "all" : CGL_SUMMER_SWING_TOUR_ID),
    ...(tournament ? { tournament } : {}),
    mode: query.mode === "gross" ? "gross" : "net",
    edge: query.edge === "top" ? "top" : "bottom",
  };
}

export function sgtBannerHref(options: SgtBannerOptions) {
  const query = new URLSearchParams({ tour: options.tour, mode: options.mode, edge: options.edge });
  if (options.tournament) query.set("tournament", options.tournament);
  return `${SGT_BANNER_PATH}?${query}`;
}

export function sgtBannerTourName(tour: string, tours: SgtRow[]) {
  if (tour === "all") return "CGSBunker";
  if (tour === CGL_SUMMER_SWING_TOUR_ID) return CGL_SUMMER_SWING_NAME;
  const name = tours.find((item) => String(item.sgt_tour_id) === tour)?.name;
  return typeof name === "string" && name.trim() ? name : "SGT tournament scores";
}

function eventLabel(event: SgtRow) {
  const name = String(event.name ?? "").trim();
  const course = String(event.course_name ?? "").trim();
  const round = name.match(/^round\s+\d+/i)?.[0];
  return round && course ? `${round} / ${course}` : course || name || "SGT tournament";
}

export function sgtBannerTournamentGroups(tournaments: SgtRow[], tours: SgtRow[], now = Date.now()): SgtBannerTournamentGroup[] {
  const today = cglBrisbaneDay(now);
  const groups: SgtBannerTournamentGroup[] = [
    { label: "Current tournaments", options: [] },
    { label: "Upcoming tournaments", options: [] },
    { label: "Other synced tournaments", options: [] },
    { label: "Past tournaments", options: [] },
  ];
  const seen = new Set<string>();
  const byDate = (event: SgtRow) => String(event.start_date ?? "");
  const ordered = tournaments.toSorted((a, b) => byDate(a).localeCompare(byDate(b)) || eventLabel(a).localeCompare(eventLabel(b), "en-AU", { numeric: true }));
  for (const event of ordered) {
    const id = sgtId(event.sgt_tournament_id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const start = byDate(event);
    const end = String(event.end_date ?? "");
    const finished = /^(?:completed|finished|closed|cancelled|canceled)$/i.test(String(event.status ?? "").trim());
    const bucket = cglSgtEventIsCurrent(event, today) ? 0 : finished || (end && today > end) ? 3 : start && start > today ? 1 : 2;
    const name = String(event.name ?? "").trim();
    const course = String(event.course_name ?? "").trim();
    const tourId = sgtId(event.sgt_tour_id);
    const tourName = tourId ? sgtBannerTourName(tourId, tours) : "";
    const label = [...new Set([name || course || `Tournament ${id}`, course, tourName].filter(Boolean))].join(" | ");
    groups[bucket].options.push({ id, label });
  }
  groups[3].options.reverse();
  return groups.filter((group) => group.options.length);
}

export function buildSgtBanner(snapshot: SgtRow, options: SgtBannerOptions, now: number, interrupted = false) {
  const tours = sgtRows(snapshot.tours);
  const events = sgtRows(snapshot.tournaments).filter((event) =>
    (options.tour === "all" || String(event.sgt_tour_id) === options.tour) &&
    (!options.tournament || String(event.sgt_tournament_id) === options.tournament));
  const groups: Record<BannerStatus, BannerScore[]> = { live: [], completed: [], cached: [] };
  const today = cglBrisbaneDay(now);
  const connection = sgtRow(snapshot.connection);
  const connected = connection.status === "connected" || connection.status === "syncing";
  let delayed = interrupted;

  for (const event of events) {
    const inPlay = cglSgtEventIsCurrent(event, today);
    const elapsed = now - Date.parse(String(event.synced_at ?? ""));
    const fresh = connected && !interrupted && Number.isFinite(elapsed) && elapsed <= maxLiveAge;
    if (inPlay && !fresh) delayed = true;
    const cards = sgtRows(event.scorecards);
    const registrations = sgtRows(event.registrations);
    const expected = sgtEventHoleCount(event, cards, registrations);
    const stableford = event.stableford === true;
    const leaderboard = buildSgtTournamentLeaderboard(cards, options.mode, stableford, { event, registrations, inPlay });
    const label = eventLabel(event);
    for (const entry of leaderboard) {
      for (const card of entry.cards) {
        const progress = sgtCardProgress(card, expected);
        const active = entry.status === "live" && card === entry.cards.at(-1);
        if (!progress.completed && !active) continue;
        const round = sgtCardRound(card);
        const toPar = stableford ? null : sgtToPar(card, options.mode);
        const total = stableford ? sgtNumber(sgtFirst(card, ["stableford_points", "points"])) : sgtScore(card, options.mode);
        if (toPar === null && total === null) continue;
        const status = progress.completed ? "completed" : fresh ? "live" : "cached";
        groups[status].push({
          key: `${event.sgt_tournament_id}:${entry.key}:${round}`,
          name: entry.name,
          round: (sgtNumber(event.number_rounds) ?? entry.cards.length) > 1 ? `${label} / R${round}` : label,
          progress: progress.completed ? `${expected} holes` : `Thru ${progress.played}/${expected}`,
          score: toPar !== null ? formatSgtToPar(toPar) : String(total),
          unit: stableford ? "PTS" : toPar === null ? `${options.mode === "net" ? "NETT" : "GROSS"} STROKES` : `${options.mode === "net" ? "NETT" : "GROSS"} TO PAR`,
        });
      }
    }
  }

  const pages = Object.entries(groups).flatMap(([status, scores]) => Array.from({ length: Math.ceil(scores.length / cardsPerPage) }, (_, index) => ({
    status: status as BannerStatus, rows: scores.slice(index * cardsPerPage, (index + 1) * cardsPerPage),
  })));

  const title = options.tournament
    ? events[0] ? eventLabel(events[0]) : "SGT tournament scores"
    : sgtBannerTourName(options.tour, tours);
  return { title, delayed, pages, tournamentMissing: Boolean(options.tournament && !events.length) };
}
