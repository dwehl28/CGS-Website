import type { Metadata } from "next";

import AccountControls from "@/components/account/AccountControls";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Account settings",
  description:
    "Manage your existing Crossodog Golf account and privacy settings.",
  path: "/play",
});

export const dynamic = "force-dynamic";

export default function PlayPage() {
  return (
    <main className="min-h-screen overflow-x-hidden text-white">
      <section className="cgs-app-shell page-shell max-w-7xl">
        <AccountControls />
      </section>
    </main>
  );
}
