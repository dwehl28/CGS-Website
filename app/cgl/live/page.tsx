import CglSgtLive from "@/components/cgl/CglSgtLive";
import { CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Live tournament centre",
  path: "/cgl/live",
  description:
    "Follow live CGL positions, round progress, scorecards and player statistics from the official CGSBunker Simulator Golf Tour feed.",
});

function id(value: string | string[] | undefined) {
  return typeof value === "string" && /^\d{1,12}$/.test(value) ? value : "";
}

export default async function CglLivePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [query, { featured, now }] = await Promise.all([searchParams, getCglSummerSwingContext()]);
  const tour = id(query.tour) || (featured ? CGL_SUMMER_SWING_TOUR_ID : "");
  const tournament = id(query.tournament);
  const showSeries = query.view === "tour" || (!tournament && tour === CGL_SUMMER_SWING_TOUR_ID);
  const playerRef = typeof query.player === "string" && /^p_[A-Za-z0-9_-]{24}$/.test(query.player) ? query.player : "";
  return <>{process.env.NODE_ENV==="development"&&process.env.CGL_FIXTURE_PREVIEW==="1"&&<div style={{background:"#c6f203",color:"#05234a",textAlign:"center"}}>Local fixture data only</div>}<CglSgtLive key={`${tour}:${tournament}:${showSeries}:${playerRef}`} initialTourId={tour} initialPlayerRef={playerRef}
    opponent={typeof query.compare==="string" && /^p_[\w-]{24}$/.test(query.compare)?query.compare:""}
    initialMode={query.mode==="gross"?"gross":"net"} initialRound={Number(id(query.round))}
    initialTournamentId={tournament} initialView={showSeries ? "tour" : query.view === "scorecards" ? "scorecards" : "leaderboard"} initialClock={now} /></>;
}
