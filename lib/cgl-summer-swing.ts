export const CGL_SUMMER_SWING_TOUR_ID = "4357";
export const CGL_SUMMER_SWING_NAME = "Tee Lounge x CGS Summer Swing";
export const CGL_SUMMER_SWING_PATH = "/cgl/summer-swing";
export const CGL_SUMMER_SWING_STANDINGS = "/cgl/live?tour=4357&view=tour#live-board";
export const CGL_SUMMER_SWING_COMPETITION_STATS = "/cgl/live?tour=4357&view=tour#competition-stats";
export const CGL_SUMMER_SWING_CLUB = "CGSBunker";
export const CGL_SUMMER_SWING_EVENT_IDS = ["86496", "86497", "86499", "86500", "86501", "86502"];
export const CGL_SUMMER_SWING_BONUS_ID = "88190";
export const CGL_SUMMER_SWING_ROUND_IDS = [...CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_BONUS_ID];
export const CGL_SUMMER_SWING_HOSTS = [
  { id: "tee-lounge", name: "The Tee Lounge", place: "Logan", address: "", artwork: "tee-lounge", width: 237, height: 94, url: "https://www.theteeloungegolf.com/" },
  { id: "birdies", name: "Birdies Redland Bay", place: "Redland Bay", address: "", artwork: "birdies", width: 223, height: 94, url: "https://birdiesbayside.com.au/" },
  { id: "birdie-cage", name: "The Birdie Cage", place: "Nerang", address: "", artwork: "birdie-cage", width: 273, height: 103, url: "https://thebirdiecage.com.au/booking-portal/" },
  { id: "swingers", name: "Swingers Golf Studio", place: "Bokarina, Sunshine Coast", address: "The Sports Hub, Level 1, 26 Main Drive", artwork: "swingers", width: 400, height: 170, url: "https://albaplay.com/en/venue/swingers-golf-studio" },
] as const;

export function summerSwingPrizeEvent<T extends { [key: string]: unknown }>(events: T[], preferredId = ""): T | undefined {
  const officialEvents = CGL_SUMMER_SWING_ROUND_IDS.map((id) => events.find((event) => String(event.sgt_tournament_id) === id));
  return officialEvents.find((event) => event && String(event.sgt_tournament_id) === preferredId) ??
    officialEvents.find((event) => event && Array.isArray(event.scorecards) && event.scorecards.length > 0) ??
    officialEvents.find(Boolean);
}

const featureFrom = "2026-12-03";
const seasonOneStart = "2027-02-08";
export const CGL_SUMMER_SWING_VERIFIED_WINDOW = { start_date: "2026-12-07", end_date: "2027-01-24" };
type Dates = { start_date?: unknown; end_date?: unknown };
export type SummerSwingTournament = {
  sgt_tournament_id: number;
  sgt_tour_id: number;
  name: string;
  course_name: string | null;
  status?: string | null;
  start_date: string | null;
  end_date: string | null;
};
export type SummerSwingSchedule = {
  tour: { start_date: string | null; end_date: string | null; synced_at: string | null; standings_net?: unknown } | null;
  rounds: SummerSwingTournament[];
};

const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit",
});

export function cglBrisbaneDay(timestamp: number) {
  if (!Number.isFinite(timestamp)) return "";
  return localDay.format(timestamp);
}

function dateOnly(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
}

export function cglSummerSwingPhase(timestamp: number, tour?: Dates | null) {
  const today = cglBrisbaneDay(timestamp);
  const start = dateOnly(tour?.start_date) ?? CGL_SUMMER_SWING_VERIFIED_WINDOW.start_date;
  const end = dateOnly(tour?.end_date) ?? CGL_SUMMER_SWING_VERIFIED_WINDOW.end_date;
  if (!today || today < start) return "upcoming";
  return today <= end ? "open" : "closed";
}

export function couldFeatureCglSummerSwing(timestamp: number) {
  const today = cglBrisbaneDay(timestamp);
  return today >= featureFrom && today < seasonOneStart;
}

export function shouldFeatureCglSummerSwing(timestamp: number, tour?: Dates | null) {
  return couldFeatureCglSummerSwing(timestamp) && cglSummerSwingPhase(timestamp, tour) !== "closed";
}

export function cglSummerSwingRoundLink(tournamentId: number) {
  return `/cgl/live?tour=${CGL_SUMMER_SWING_TOUR_ID}&tournament=${tournamentId}#live-board`;
}

export function cglSgtEventIsCurrent(event: Dates & { status?: unknown }, today: string) {
  const start = dateOnly(event.start_date), end = dateOnly(event.end_date);
  if ((start && today < start) || (end && today > end)) return false;
  return Boolean(start && end && today) && /^(?:in progress|active|live|open)$/i.test(String(event.status ?? "").trim());
}

export function prioritiseCglSummerSwing<T extends Dates & { sgt_tour_id?: unknown }>(
  rounds: T[],
  tours: T[],
  now: number,
) {
  const tour = tours.find((item) => String(item.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  return tour && shouldFeatureCglSummerSwing(now, tour)
    ? rounds.toSorted((a, b) =>
        Number(String(b.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID) -
        Number(String(a.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID),
      )
    : rounds;
}
