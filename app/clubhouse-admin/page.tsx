import type { Metadata } from "next";
import AdminShell, { AdminAccessState, AdminQuickLink } from "@/components/admin/AdminShell";
import ClubhouseAdminLogin from "@/components/ClubhouseAdminLogin";
import { logoutAdminAction } from "@/app/clubhouse-admin/actions";
import { hasAdminSecretConfigured, isAdminAuthenticated } from "@/lib/admin-auth";

export const metadata: Metadata = {
  title: "CGL administration",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ClubhouseAdminPage() {
  if (!hasAdminSecretConfigured()) {
    return <AdminAccessState eyebrow="Admin setup needed" title="CGL administration"
      description="Configure the existing admin secret to enable access." />;
  }
  if (!(await isAdminAuthenticated())) {
    return (
      <AdminAccessState eyebrow="Private access" title="CGL administration"
        description="Sign in to manage the league, SGT broadcasts and player enquiries.">
        <ClubhouseAdminLogin />
      </AdminAccessState>
    );
  }

  return (
    <AdminShell eyebrow="Crossodog Golf League" title="League control"
      description="Choose a workspace to manage CGL."
      actions={<form action={logoutAdminAction}><button type="submit" className="btn-secondary">Sign out</button></form>}>
      <div className="grid gap-4 md:grid-cols-3">
        <AdminQuickLink href="/clubhouse-admin/cgl" label="League administration"
          detail="Members, Season 1, event verification, standings, emails and SGT sync." />
        <AdminQuickLink href="/clubhouse-admin/sgt-stream" label="SGT stream assets"
          detail="Choose a tournament and copy its live scoreboard banner for OBS." />
        <AdminQuickLink href="/clubhouse-admin/inbox" label="Player support"
          detail="Review membership enquiries, score reports and contact messages." />
      </div>
    </AdminShell>
  );
}
