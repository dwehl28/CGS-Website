import type { Metadata } from "next";
import CglSgtLive from "@/components/cgl/CglSgtLive";
import { CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = {
  title: "Live tournament centre",
  alternates: { canonical: "/cgl/live" },
  description:
    "Follow live CGL positions, round progress, scorecards and player statistics from the official CGSBunker Simulator Golf Tour feed.",
};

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
  return <CglSgtLive key={`${tour}:${tournament}:${showSeries}`} initialTourId={tour}
    initialTournamentId={tournament} initialView={showSeries ? "tour" : "leaderboard"} initialClock={now} />;
}
