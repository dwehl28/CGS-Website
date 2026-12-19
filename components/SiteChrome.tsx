"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import Link from "next/link";

type SiteChromeProps = {
  children: ReactNode;
};

function isStreamAssetPath(pathname: string) {
  return (
    /^\/scoreboard\/[^/]+\/(?:stream|banner|tv)\/?$/.test(pathname) ||
    /^\/stream\/ambrose\/[^/]+\/leaderboard\/?$/.test(pathname) ||
    /^\/stream\/ambrose\/[^/]+\/player\/[^/]+\/?$/.test(pathname) ||
    /^\/stream\/brackets\/[^/]+\/?$/.test(pathname) ||
    /^\/stream\/par3-showdown\/?$/.test(pathname) ||
    /^\/stream\/sgt\/banner\/?$/.test(pathname) ||
    /^\/stream\/top-dog\/[^/]+\/[^/]+\/?$/.test(pathname)
  );
}

export default function SiteChrome({ children }: SiteChromeProps) {
  const pathname = usePathname();
  const isStreamAsset = isStreamAssetPath(pathname);

  if (isStreamAsset) {
    return <div className="site-shell stream-shell">{children}</div>;
  }

  if (pathname.startsWith("/clubhouse-admin")) {
    return <div className="site-shell admin-shell">{children}</div>;
  }

  if (pathname === "/cgl" || pathname.startsWith("/cgl/")) {
    return <>{children}</>;
  }

  return (
    <div className="site-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <nav className="page-shell flex flex-wrap items-center gap-5 py-5 font-semibold text-white" aria-label="League navigation">
        <Link className="mr-auto" href="/cgl">Crossodog Golf League</Link>
        <Link href="/cgl/live">Live results</Link>
        <Link href="/cgl/memberships">Memberships</Link>
        <Link href="/cgl/dashboard">My clubhouse</Link>
      </nav>
      <div id="main-content">{children}</div>
      <footer className="page-shell flex flex-wrap gap-5 py-6 text-white">
        <Link href="/contact">Contact CGL</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/cgl/terms">Membership policies</Link>
        <Link href="/clubhouse-admin" prefetch={false}>Admin</Link>
      </footer>
    </div>
  );
}
