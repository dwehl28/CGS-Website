"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const adminLinks = [
  { href: "/clubhouse-admin", label: "Dashboard" },
  { href: "/clubhouse-admin/cgl", label: "CGL League" },
  { href: "/clubhouse-admin/sgt-stream", label: "SGT Stream Assets" },
  { href: "/clubhouse-admin/top-dog/live", label: "Top Dog Live" },
  { href: "/clubhouse-admin/par3", label: "Par 3" },
  { href: "/clubhouse-admin/inbox", label: "Inbox" },
  { href: "/clubhouse-admin/scoreboard", label: "Scoreboards" },
  { href: "/clubhouse-admin/scorecards", label: "Scorecards" },
  { href: "/clubhouse-admin/fantasy-points", label: "Fantasy Points" },
  { href: "/clubhouse-admin/round-stats", label: "Round Stats" },
  { href: "/clubhouse-admin/ambrose", label: "Ambrose App" },
  { href: "/clubhouse-admin/brackets", label: "Double Elim" },
];

export default function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap gap-2">
      {adminLinks.map((link) => {
        const isActive =
          pathname === link.href ||
          (link.href !== "/clubhouse-admin" && pathname.startsWith(link.href));

        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              isActive
                ? "bg-[var(--accent-soft)] text-white"
                : "border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/8"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
