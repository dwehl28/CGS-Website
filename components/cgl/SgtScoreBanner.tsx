"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { buildSgtBanner, SGT_BANNER_ROTATION_MS, type SgtBannerOptions } from "@/lib/cgl-sgt-banner";
import { sgtRow } from "@/lib/cgl-sgt-live";
import { useSgtLiveFeed } from "./useSgtLiveFeed";
import s from "./SgtScoreBanner.module.css";

const labels = { live: "IN PLAY", completed: "COMPLETED", cached: "LAST KNOWN" };

export default function SgtScoreBanner({ options }: { options: SgtBannerOptions }) {
  const { data, observedClock, lastCheckedAt, feedMessage } = useSgtLiveFeed(options.tour === "all" ? "" : options.tour, options.tournament ?? "", true);
  const now = Math.max(observedClock ?? 0, lastCheckedAt?.getTime() ?? 0);
  const banner = buildSgtBanner(sgtRow(data.sgt), options, now, Boolean(feedMessage));
  const [slide, setSlide] = useState(0);
  const pageCount = banner.pages.length;
  const pageIndex = slide % Math.max(1, pageCount);
  const page = banner.pages[pageIndex];
  useEffect(() => {
    if (pageCount < 2) return;
    const timer = window.setInterval(() => setSlide((previous) => (previous + 1) % pageCount), SGT_BANNER_ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [pageCount]);

  return (
    <main className={s.canvas} data-sgt-stream="" data-edge={options.edge} aria-label="SGT scoreboard banner">
      <div className={s.banner} data-status={page?.status ?? "waiting"}>
        <header className={s.identity}>
          <Image src="/cgs-logo.png" width={84} height={84} alt="CGS" className={s.logo} preload />
          <div className={s.identityText}>
            <p className={s.kicker}>SGT SCOREBOARD</p>
            <h1 title={banner.title}>{banner.title}</h1>
            <p className={s.status}>
              <span className={s.dot} aria-hidden="true" />{page ? labels[page.status] : "SGT FEED"}
              {pageCount > 1 && <span className={s.slide}>{pageIndex + 1}/{pageCount}</span>}
            </p>
          </div>
        </header>
        {page ? (
          <ul key={page.rows.map(({ key }) => key).join("|")} className={s.scores} aria-label={labels[page.status]}>
            {page.rows.map((row) => (
              <li key={row.key} className={s.card}>
                <div className={s.player}>
                  <small title={row.round}>{row.round}</small>
                  <strong title={row.name}>{row.name}</strong>
                  <span>{row.progress}</span>
                </div>
                <div className={s.scoring}>
                  <b key={row.score}>{row.score}</b><span>{row.unit}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.empty}>
            {banner.delayed ? "SGT feed delayed. Reconnecting automatically."
              : data.status === "loading" ? "Connecting to SGT..."
                : banner.tournamentMissing ? "This tournament is not in the synced SGT feed yet."
                  : "Waiting for live or completed SGT scores."}
          </p>
        )}
        {page && banner.delayed && <span className={s.delayed}>SGT FEED DELAYED</span>}
      </div>
    </main>
  );
}
