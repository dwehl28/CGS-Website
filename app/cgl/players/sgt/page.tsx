import type { Metadata } from "next";
import { CglSgtPlayerResults } from "@/components/cgl/CglSgtPlayerExperience";
import { sgtPlayerDirectory } from "@/lib/cgl-sgt-player";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

export const metadata: Metadata = {
  title: "SGT player search",
  alternates: { canonical: "/cgl/players/sgt" },
  robots: { index: false, follow: true },
};

export default async function CglSgtDirectory({ searchParams }: { searchParams: Promise<{ q?: string; tour?: string }> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 64) : "";
  const tour = typeof params.tour === "string" && /^\d{1,12}$/.test(params.tour) ? params.tour : "";
  const snapshot = await getSharedSgtSnapshot().catch(() => null);
  const players = snapshot ? sgtPlayerDirectory(snapshot.sgt, tour).filter((player) => player.name.toLowerCase().includes(query.toLowerCase())) : [];
  return <CglSgtPlayerResults players={players} query={query} tour={tour} unavailable={!snapshot} />;
}
