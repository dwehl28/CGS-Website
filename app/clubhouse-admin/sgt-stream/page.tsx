import type { Metadata } from "next";
import Link from "next/link";
import AdminShell, { AdminAccessState } from "@/components/admin/AdminShell";
import SgtBannerControls from "@/components/admin/SgtBannerControls";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { sgtBannerTournamentGroups, sgtBannerTourName } from "@/lib/cgl-sgt-banner";
import { sgtRow, sgtRows } from "@/lib/cgl-sgt-live";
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
  const tournamentGroups = sgtBannerTournamentGroups(sgtRows(snapshot?.sgt.tournaments), tours);
  const connection = sgtRow(snapshot?.sgt.connection);
  const syncState = !snapshot ? "Unavailable"
    : connection.sync_enabled === false ? "Paused"
      : connection.status === "connected" ? "Connected"
        : connection.status === "syncing" ? "Syncing" : "Needs attention";
  const lastSuccess = Date.parse(String(connection.source_updated_at ?? ""));
  const lastSync = Number.isFinite(lastSuccess)
    ? new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Brisbane" }).format(lastSuccess)
    : null;
  const ids = [CGL_SUMMER_SWING_TOUR_ID, ...tours.map((tour) => String(tour.sgt_tour_id)).filter((id) => /^\d{1,12}$/.test(id))];
  const options = [...new Set(ids)].map((id) => ({ id, name: sgtBannerTourName(id, tours) }));
  return <AdminShell eyebrow="Live production / Simulator Golf Tour" title="SGT stream assets" description="Put the official SGT scores on stream without typing them in. The banner rotates through players in progress and completed round scores.">
    <section aria-label="SGT API connection" className="panel mb-5 flex flex-wrap items-center justify-between gap-4 rounded-[1.35rem] p-5">
      <div>
        <p className="font-semibold">SGT API: {syncState}</p>
        {lastSync && <p className="mt-1 text-sm text-zinc-300">Last confirmed data: {lastSync} Brisbane time.</p>}
        {syncState === "Needs attention" && <p className="mt-1 text-sm text-zinc-300">Open CGL League Admin, select SGT live sync and reconnect with your SGT club administrator login. Cached tournaments can still be selected below.</p>}
        {syncState === "Paused" && <p className="mt-1 text-sm text-zinc-300">Automatic refresh is paused. You can resume it under SGT live sync.</p>}
        {syncState === "Unavailable" && <p className="mt-1 text-sm text-zinc-300">The tournament list could not be loaded. Try refreshing this page shortly.</p>}
      </div>
      <Link className="btn-secondary" href="/clubhouse-admin/cgl">Manage SGT connection</Link>
    </section>
    <SgtBannerControls tours={options} tournamentGroups={tournamentGroups} />
  </AdminShell>;
}
