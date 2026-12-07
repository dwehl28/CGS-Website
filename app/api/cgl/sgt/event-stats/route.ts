import { unstable_cache } from "next/cache";
import { parseSgtPublicCtp, parseSgtPublicDistanceStats, type SgtPublicEventStats } from "@/lib/cgl-sgt-event-stats";
import { CGL_SUMMER_SWING_EVENT_IDS } from "@/lib/cgl-summer-swing";

export const dynamic = "force-dynamic";

const source = "https://simulatorgolftour.com";

async function fetchSgtEventView(id: string, view: "ctp" | "stats") {
  const response = await fetch(`${source}/sgt-api/leaderboard/${id}/${view}/net`, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7_500),
    headers: { Referer: `${source}/tournament/${id}`, "X-Requested-With": "XMLHttpRequest" },
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html"))
    throw new Error("SGT event view unavailable");
  const html = await response.text();
  if (html.length > 300_000) throw new Error("Unexpected SGT event view");
  return html;
}

const getCtp = unstable_cache(async (id: string) => {
  const leaders = parseSgtPublicCtp(await fetchSgtEventView(id, "ctp"));
  if (!leaders) throw new Error("Unrecognised SGT CTP view");
  return leaders;
}, ["cgl-sgt-public-ctp-v1"], { revalidate: 60 });

const getDistances = unstable_cache(async (id: string) => {
  const stats = parseSgtPublicDistanceStats(await fetchSgtEventView(id, "stats"));
  if (!stats.drivingDistance && !stats.feetPuttsMade) throw new Error("Unrecognised SGT statistics view");
  return stats;
}, ["cgl-sgt-public-distances-v1"], { revalidate: 60 });

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("tournament") ?? "";
  if (!CGL_SUMMER_SWING_EVENT_IDS.includes(id))
    return Response.json({ message: "Unknown Summer Swing tournament." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const [closest, stats] = await Promise.all([getCtp(id).catch(() => null), getDistances(id).catch(() => null)]);
  const result: SgtPublicEventStats = {
    closest,
    drivingDistance: stats?.drivingDistance ?? null,
    feetPuttsMade: stats?.feetPuttsMade ?? null,
  };
  if (closest === null && stats === null)
    return Response.json(result, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(result, { headers: {
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Vercel-CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
  } });
}
