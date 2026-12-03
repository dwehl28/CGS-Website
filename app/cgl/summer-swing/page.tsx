import type { Metadata } from "next";
import CglSummerSwing from "@/components/cgl/CglSummerSwing";
import { CGL_SUMMER_SWING_NAME, CGL_SUMMER_SWING_PATH } from "@/lib/cgl-summer-swing";
import { getCglSummerSwingPageData } from "@/lib/cgl-summer-swing-server";

const title = `${CGL_SUMMER_SWING_NAME} Series`;
const description = "Six simulator courses, three host venues and one summer champion. Follow Summer Swing standings, find a venue and explore the official prizes.";
const image = { url: "/cgl/summer-swing-prizes.png", width: 1122, height: 1402, alt: "Summer Swing Series official prize artwork" };
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: CGL_SUMMER_SWING_PATH },
  openGraph: { type: "website", url: CGL_SUMMER_SWING_PATH, title, description, images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image.url] },
};

export default async function SummerSwingPage() {
  const { now, schedule } = await getCglSummerSwingPageData();
  return <CglSummerSwing now={now} schedule={schedule} />;
}
