import type { Metadata } from "next";
import CglPublicExperience from "@/components/cgl/CglPublicExperience";
import { getCglRequestTime } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = { title: "Season 1: Hidden Gems Tour" };

export default async function CglSeasonOnePage() {
  const now = await getCglRequestTime();
  return <CglPublicExperience initialClock={now} />;
}
