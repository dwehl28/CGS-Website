"use client";

import { useEffect, useState } from "react";
import type { CourseShots, SgtPublicEventStats } from "@/lib/cgl-sgt-event-stats";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";

function refreshCourses(previous?: CourseShots[], incoming?: CourseShots[]) {
  // A failed request is different from a successful empty course report.
  return [...new Map([...(previous ?? []), ...(incoming ?? [])].map(row=>[row.tournament,row])).values()];
}

export function useSgtPublicEventStats(tournament: string, series = false) {
  const query = series ? `tour=${CGL_SUMMER_SWING_TOUR_ID}` :
    CGL_SUMMER_SWING_ROUND_IDS.includes(tournament) ? `tournament=${tournament}` : "";
  const [last, setLast] = useState<{ query: string; stats: SgtPublicEventStats } | null>(null);
  useEffect(() => {
    if (!query) return;
    let active = true;
    let pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const response = await fetch(`/api/cgl/sgt/event-stats?${query}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]),
        });
        if (!response.ok) return;
        const stats = await response.json() as SgtPublicEventStats;
        if (active) setLast((previous) => {
          const cached = previous?.query === query ? previous.stats : null;
          return { query, stats: {
            coursePins: refreshCourses(cached?.coursePins,stats.coursePins),
            courseDrives: refreshCourses(cached?.courseDrives,stats.courseDrives),
            longDrives: stats.longDrives ?? cached?.longDrives ?? null,
            closest: stats.closest ?? cached?.closest ?? null,
            drivingDistance: stats.drivingDistance ?? cached?.drivingDistance ?? null,
            feetPuttsMade: stats.feetPuttsMade ?? cached?.feetPuttsMade ?? null,
          } };
        });
      } catch {
        // Preserve confirmed values until the public SGT view responds again.
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [query]);
  return last?.query === query ? last.stats : null;
}
