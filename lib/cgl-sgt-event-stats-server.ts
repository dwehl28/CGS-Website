import "server-only";
import { unstable_cache } from "next/cache";
import { parseSgtPublicCtp, parseSgtPublicDistanceStats, type SgtPublicEventStats } from "./cgl-sgt-event-stats";
import { CGL_SUMMER_SWING_ROUND_IDS } from "./cgl-summer-swing";

const source = "https://simulatorgolftour.com";

async function fetchSgtEventView(id: string, view: "ctp" | "stats", subview = "net") {
  const response = await fetch(`${source}/sgt-api/leaderboard/${id}/${view}/${subview}`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(7_500),
    headers: { Referer: `${source}/tournament/${id}`, "X-Requested-With": "XMLHttpRequest" },
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) throw new Error("SGT event view unavailable");
  const html = await response.text();
  if (html.length > (view === "ctp" ? 1_000_000 : 300_000)) throw new Error("Unexpected SGT event view");
  return html;
}

const getCtp = unstable_cache(async (id: string) => {
  const leaders = await parseSgtPublicCtp(await fetchSgtEventView(id, "ctp"),
    (round, hole) => fetchSgtEventView(id, "ctp", `${round}-${hole}`));
  if (!leaders) throw new Error("Unrecognised SGT CTP view");
  return leaders;
}, ["cgl-sgt-public-ctp-shots-v3"], { revalidate: 60 });

const getDistances = unstable_cache(async (id: string) => {
  const stats = parseSgtPublicDistanceStats(await fetchSgtEventView(id, "stats"));
  if (!stats.drivingDistance && !stats.feetPuttsMade) throw new Error("Unrecognised SGT statistics view");
  return stats;
}, ["cgl-sgt-public-distances-v1"], { revalidate: 60 });

export async function getSgtPublicEventStats(id: string): Promise<SgtPublicEventStats | null> {
  if (!CGL_SUMMER_SWING_ROUND_IDS.includes(id)) return null;
  const [closest, stats] = await Promise.all([getCtp(id).catch(() => null), getDistances(id).catch(() => null)]);
  if (closest === null && stats === null) return null;
  return { closest, drivingDistance: stats?.drivingDistance ?? null, feetPuttsMade: stats?.feetPuttsMade ?? null };
}

export async function getSummerCoursePins(): Promise<SgtPublicEventStats | null> {
  // Share the individual course caches. A failed read isn't a course with zero shots.
  const results = await Promise.all(CGL_SUMMER_SWING_ROUND_IDS.map(async (tournament) => {
    const leaders = await getCtp(tournament).catch(() => null);
    return leaders ? [{ tournament, leaders }] : [];
  }));
  const coursePins = results.flat();
  return coursePins.length ? { coursePins, closest: null, drivingDistance: null, feetPuttsMade: null } : null;
}
