import type { Metadata } from "next";
import CglSummerSwing from "@/components/cgl/CglSummerSwing";
import { CGL_SUMMER_SWING_NAME } from "@/lib/cgl-summer-swing";
import { getCglSummerSwingPageData } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = {
  title: CGL_SUMMER_SWING_NAME,
  description: "Follow Summer Swing series standings, six simulator rounds, host venues and prizes from The Tee Lounge and Crossodog Golf Society.",
};

export default async function SummerSwingPage() {
  const { now, schedule } = await getCglSummerSwingPageData();
  return <CglSummerSwing now={now} schedule={schedule} />;
}
