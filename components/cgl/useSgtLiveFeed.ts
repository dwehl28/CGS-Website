"use client";

import { startTransition, useEffect, useEffectEvent, useRef, useState } from "react";
import { sgtRows } from "@/lib/cgl-sgt-live";
import { cglBrisbaneDay, cglSgtEventIsCurrent } from "@/lib/cgl-summer-swing";
import { row, str, type CglSnapshot } from "./cgl-ui";

export function useSgtLiveFeed(tourId: string, tournamentId: string, keepPollingWhenHidden = false) {
  const [data, setData] = useState<CglSnapshot>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [observedClock, setObservedClock] = useState<number | null>(null);
  const [feedMessage, setFeedMessage] = useState("");
  const inFlight = useRef(false);
  const etag = useRef("");
  const failures = useRef(0);
  const retryAt = useRef(0);

  async function requestFeed(wantPulse = false, manual = false) {
    if (inFlight.current) return;
    if (!manual && (!navigator.onLine || Date.now() < retryAt.current)) return;
    const snapshot = row(data.sgt);
    const pulse = wantPulse && row(snapshot.connection).live_sync_enabled === true && sgtRows(snapshot.tournaments).some((event) =>
      (!tourId || String(event.sgt_tour_id) === tourId) && (!tournamentId || String(event.sgt_tournament_id) === tournamentId) && cglSgtEventIsCurrent(event, cglBrisbaneDay(Date.now())));
    inFlight.current = true;
    if (manual) setRefreshing(true);
    try {
      const response = await fetch(pulse ? "/api/cgl/sgt/live" : "/api/cgl/live", {
        method: pulse ? "POST" : "GET",
        cache: pulse ? "no-store" : "default",
        signal: AbortSignal.timeout(pulse ? 28_000 : 12_000),
        headers: !pulse && etag.current ? { "If-None-Match": etag.current } : undefined,
      });
      if (response.status === 304) {
        setLastCheckedAt(new Date());
        failures.current = 0;
        retryAt.current = 0;
        setFeedMessage("");
        return;
      }
      const value = (await response.json()) as CglSnapshot;
      if (!response.ok || value.status !== "ready")
        throw new Error(str(value.message, "Live data is temporarily unavailable."));
      setLastCheckedAt(new Date());
      const nextEtag = response.headers.get("etag");
      if (nextEtag) etag.current = nextEtag;
      const pulseState = row(value.pulse);
      const delayed = pulseState.status === "delayed" || pulseState.status === "partial";
      failures.current = delayed ? failures.current + 1 : 0;
      retryAt.current = delayed ? Date.now() + Math.min(120_000, 15_000 * 2 ** failures.current) : 0;
      setFeedMessage(pulseState.status === "delayed" ? "SGT refresh delayed. Showing the last confirmed results." : "");
      startTransition(() => setData((previous) => {
        const prior = Date.parse(str(previous.updated_at, ""));
        return Number.isFinite(prior) && Date.parse(str(value.updated_at, "")) < prior ? previous : value;
      }));
    } catch (error) {
      failures.current += 1;
      retryAt.current = Date.now() + Math.min(120_000, 15_000 * 2 ** failures.current);
      setFeedMessage(error instanceof Error ? error.message : "Live data is temporarily unavailable. Retrying automatically.");
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  const poll = useEffectEvent((pulse: boolean) => requestFeed(pulse));
  useEffect(() => {
    let tick = 0;
    void poll(false);
    const interval = window.setInterval(() => {
      if (!keepPollingWhenHidden && document.visibilityState !== "visible") return;
      setObservedClock(Date.now());
      tick += 1;
      void poll(tick % 3 === 0);
    }, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setObservedClock(Date.now());
        void poll(false);
      }
    };
    const handleOnline = () => { retryAt.current = 0; void poll(false); };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, [keepPollingWhenHidden]);

  return { data, refreshing, lastCheckedAt, observedClock, feedMessage, refresh: () => requestFeed(true, true) };
}
