import type { Metadata } from "next";
import CglPublicExperience from "@/components/cgl/CglPublicExperience";
import { getCglRequestTime } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = { title: "Season 1: Hidden Gems Tour", alternates: { canonical: "/cgl/season-1" } };

export default async function CglSeasonOnePage() {
  const now = await getCglRequestTime();
  return <CglPublicExperience initialClock={now} />;
}
