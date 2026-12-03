import type { Metadata } from "next";
import { connection } from "next/server";
import CglShell from "@/components/cgl/CglShell";
import { getCglSquareOperationalReadiness } from "@/lib/cgl-square";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = {
  title: { default: "CGL — Crossodog Golf League", template: "%s | CGL" },
  description:
    "Crossodog Golf League: GSPro simulator competitions, player statistics, A/B Grade championships and CGS rewards.",
  robots: { index: true, follow: true },
};

export default async function CglLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const [{ featured }, readiness] = await Promise.all([
    getCglSummerSwingContext(),
    getCglSquareOperationalReadiness().catch(() => null),
  ]);
  return (
    <CglShell oneOffSalesOpen={readiness?.oneOffActionsEnabled === true} featuredSummerSwing={featured}>
      {children}
    </CglShell>
  );
}
