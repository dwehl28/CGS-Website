import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CglSgtPlayerStats } from "@/components/cgl/CglSgtPlayerExperience";
import { sgtPlayerPerformance } from "@/lib/cgl-sgt-player";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

type Props = { params: Promise<{ ref: string }> };
const loadProfile = cache(async (ref: string) => {
  if (!/^p_[A-Za-z0-9_-]{24}$/.test(ref)) return { profile: null, unavailable: false };
  const snapshot = await getSharedSgtSnapshot().catch(() => null);
  return { profile: snapshot ? sgtPlayerPerformance(snapshot.sgt, ref) : null, unavailable: !snapshot };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ref } = await params;
  const { profile } = await loadProfile(ref);
  return {
    title: profile ? `${profile.player.name} | SGT results and performance` : "SGT player profile",
    alternates: profile ? { canonical: `/cgl/players/sgt/${ref}` } : undefined,
    robots: { index: false, follow: true },
  };
}

export default async function CglSgtProfile({ params }: Props) {
  const { ref } = await params;
  const { profile, unavailable } = await loadProfile(ref);
  if (unavailable) return <section><h1>SGT player profile</h1><p role="status">SGT records are temporarily unavailable. Please refresh shortly.</p></section>;
  if (!profile) notFound();
  return <CglSgtPlayerStats profile={profile} />;
}
