import type { Metadata } from "next";
import CglPublicExperience from "@/components/cgl/CglPublicExperience";
import CglSummerSwing from "@/components/cgl/CglSummerSwing";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = { alternates: { canonical: "/cgl" } };

export default async function CglHomePage() {
  const { now, schedule, featured } = await getCglSummerSwingContext();
  return featured ? <CglSummerSwing schedule={schedule} now={now} /> : <CglPublicExperience initialClock={now} />;
}
