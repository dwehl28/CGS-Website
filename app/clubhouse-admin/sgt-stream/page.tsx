import type { Metadata } from "next";
import Link from "next/link";
import AdminShell, { AdminAccessState } from "@/components/admin/AdminShell";
import SgtBannerControls from "@/components/admin/SgtBannerControls";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { sgtBannerTourName } from "@/lib/cgl-sgt-banner";
import { sgtRows } from "@/lib/cgl-sgt-live";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";
import { CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";

export const metadata: Metadata = {
  title: "SGT Stream Assets",
  robots: { index: false, follow: false },
};

export default async function SgtStreamAdminPage() {
  if (!(await isAdminAuthenticated())) {
    return <AdminAccessState eyebrow="Private route" title="SGT stream assets" description="Sign in to Clubhouse Admin to set up the OBS scoreboard.">
      <Link className="btn-primary" href="/clubhouse-admin">Go to Clubhouse Admin</Link>
    </AdminAccessState>;
  }

  const snapshot = await getSharedSgtSnapshot().catch(() => null);
  const tours = sgtRows(snapshot?.sgt.tours);
  const ids = [CGL_SUMMER_SWING_TOUR_ID, ...tours.map((tour) => String(tour.sgt_tour_id)).filter((id) => /^\d{1,12}$/.test(id))];
  const options = [...new Set(ids)].map((id) => ({ id, name: sgtBannerTourName(id, tours) }));
  return <AdminShell eyebrow="Live production / Simulator Golf Tour" title="SGT stream assets" description="Put the official SGT scores on stream without typing them in. The banner rotates through players in progress and completed round scores.">
    {!snapshot && <p className="mb-5 text-sm text-zinc-300">The SGT tour list is unavailable right now. You can still set up Summer Swing or all club tours.</p>}
    <SgtBannerControls tours={options} />
  </AdminShell>;
}
