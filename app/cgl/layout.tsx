import type { Metadata } from "next";
import CglShell from "@/components/cgl/CglShell";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = {
  title: { default: "CGL — Crossodog Golf League", template: "%s | CGL" },
  description:
    "Crossodog Golf League: GSPro simulator competitions, player statistics, A/B Grade championships and CGS rewards.",
  robots: { index: true, follow: true },
};

export default async function CglLayout({ children }: { children: React.ReactNode }) {
  const { featured } = await getCglSummerSwingContext();
  return (
    <CglShell featuredSummerSwing={featured}>
      {children}
    </CglShell>
  );
}
