"use client";

import { useEffect, useState } from "react";
import type { SgtPublicEventStats } from "@/lib/cgl-sgt-event-stats";
import { CGL_SUMMER_SWING_EVENT_IDS } from "@/lib/cgl-summer-swing";

export function useSgtPublicEventStats(tournament: string) {
  const [last, setLast] = useState<{ tournament: string; stats: SgtPublicEventStats } | null>(null);
  useEffect(() => {
    if (!CGL_SUMMER_SWING_EVENT_IDS.includes(tournament)) return;
    let active = true;
    let pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const response = await fetch(`/api/cgl/sgt/event-stats?tournament=${tournament}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (!response.ok) return;
        const stats = await response.json() as SgtPublicEventStats;
        if (active) setLast((previous) => {
          const cached = previous?.tournament === tournament ? previous.stats : null;
          return { tournament, stats: {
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
  }, [tournament]);
  return last?.tournament === tournament ? last.stats : null;
}
