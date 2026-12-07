import type { Metadata } from "next";
import SgtScoreBanner from "@/components/cgl/SgtScoreBanner";
import { sgtBannerOptions } from "@/lib/cgl-sgt-banner";

export const metadata: Metadata = {
  title: "SGT Scoreboard Banner",
  robots: { index: false, follow: false },
};

export default async function SgtScoreBannerPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SgtScoreBanner options={sgtBannerOptions(await searchParams)} initialClock={Date.now()} />;
}
