import { notFound } from "next/navigation";
import type { Metadata } from "next";
import CglPublicExperience from "@/components/cgl/CglPublicExperience";
import CglSummerSwing from "@/components/cgl/CglSummerSwing";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

const sections = [
  "memberships",
  "calendar",
  "competition",
  "annual",
  "prizes",
  "rules",
  "archive",
  "faq",
  "how-it-works",
];
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  if (!sections.includes(section)) return {};
  return { title: section.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase()), alternates: { canonical: `/cgl/${section}` } };
}

export default async function CglInformationPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  if (section === "competition") {
    const { now, schedule, featured } = await getCglSummerSwingContext();
    if (featured) return <CglSummerSwing now={now} schedule={schedule} />;
  }
  return <CglPublicExperience section={section} />;
}
