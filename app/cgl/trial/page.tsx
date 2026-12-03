import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CglSgtViewer from "@/components/cgl/CglSgtViewer";
import CglTrialPlayers from "@/components/cgl/CglTrialPlayers";
import { getCglTrialRoster } from "@/lib/cgl-roster";
import { CGL_SUMMER_SWING_PATH } from "@/lib/cgl-summer-swing";
import { getCglSummerSwingContext } from "@/lib/cgl-summer-swing-server";

export const metadata: Metadata = { title: "Trial league" };

export default async function CglTrialPage() {
  if ((await getCglSummerSwingContext()).featured) redirect(CGL_SUMMER_SWING_PATH);
  const roster = await getCglTrialRoster();
  const scorecards = roster.players.flatMap((player) =>
    player.scorecardUrl
      ? [{ username: player.username, url: player.scorecardUrl }]
      : [],
  );
  return (
    <>
      <CglSgtViewer scorecards={scorecards} />
      <CglTrialPlayers roster={roster} />
    </>
  );
}
