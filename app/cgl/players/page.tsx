import type { Metadata } from "next";
import Link from "next/link";
import { CglSgtSearchForm } from "@/components/cgl/CglSgtPlayerExperience";

import CglPublicExperience from "@/components/cgl/CglPublicExperience";

export const metadata: Metadata = {
  title: "Players",
  alternates: { canonical: "/cgl/players" },
  description:
    "Browse approved Crossodog Golf League player profiles, divisions and published championship positions.",
};

export default function CglPlayersPage() {
  return <>
    <aside aria-label="Official SGT player search">
      <p>Open official SGT scorecards, rankings and stats, even without a CGL account.</p>
      <CglSgtSearchForm />
      <p><Link href="/cgl/players/sgt">Browse the SGT player directory</Link></p>
    </aside>
    <CglPublicExperience section="players" />
  </>;
}
