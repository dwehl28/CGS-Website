"use client";

import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  CircleGauge,
  Clock3,
  Flag,
  Gauge,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  UsersRound,
} from "lucide-react";
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  buildSgtStatCategories,
  buildSgtTournamentLeaderboard,
  formatSgtStatValue,
  formatSgtToPar,
  sgtExtractRows,
  sgtFirst,
  sgtNumber,
  sgtPlayerName,
  sgtPlayerRef,
  sgtProfileHref,
  sgtCardRound,
  sgtCardProgress,
  sgtEventHoleCount,
  sgtRows,
  sgtScore,
  sgtScorecardHoles,
  type SgtRow,
  type SgtScoreMode,
} from "@/lib/cgl-sgt-live";
import { date, row, str, type CglSnapshot } from "./cgl-ui";
import {
  CGL_SUMMER_SWING_NAME,
  CGL_SUMMER_SWING_PATH,
  CGL_SUMMER_SWING_TOUR_ID,
  cglBrisbaneDay,
  cglSgtEventIsCurrent,
  cglSummerSwingPhase,
} from "@/lib/cgl-summer-swing";
import s from "./CglSgtLive.module.css";

type LiveView = "leaderboard" | "scorecards" | "statistics" | "tour";

function standingsFor(tour: SgtRow, mode: SgtScoreMode) {
  return sgtExtractRows(
    mode === "net" ? tour.standings_net : tour.standings_gross,
    ["standings", "results", "rows"],
  );
}

function tourName(tour: SgtRow | undefined) {
  return String(tour?.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID
    ? CGL_SUMMER_SWING_NAME : str(tour?.name);
}

function relativeTime(value: unknown, observedAt: number) {
  if (typeof value !== "string") return "not yet confirmed";
  const milliseconds = observedAt - Date.parse(value);
  if (!Number.isFinite(milliseconds)) return "not yet confirmed";
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 20) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function eventDate(tournament: SgtRow) {
  const start = date(tournament.start_date);
  const end = date(tournament.end_date);
  if (start === end) return start;
  return `${start} – ${end}`;
}

function formatTotal(value: number | null) {
  return value === null
    ? "—"
    : value.toLocaleString("en-AU", { maximumFractionDigits: 1 });
}

function scoreMarker(gross: number | null, par: number | null) {
  if (gross === null || par === null) return "";
  const difference = gross - par;
  if (difference <= -2) return s.eagle;
  if (difference === -1) return s.birdie;
  if (difference === 1) return s.bogey;
  if (difference >= 2) return s.doubleBogey;
  return s.par;
}

function useSgtLiveFeed(tourId: string, tournamentId: string) {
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
      const response = await fetch(
        pulse ? "/api/cgl/sgt/live" : "/api/cgl/live",
        {
          method: pulse ? "POST" : "GET",
          cache: pulse ? "no-store" : "default",
          signal: AbortSignal.timeout(pulse ? 28_000 : 12_000),
          headers:
            !pulse && etag.current
              ? { "If-None-Match": etag.current }
              : undefined,
        },
      );
      if (response.status === 304) {
        setLastCheckedAt(new Date());
        failures.current = 0;
        retryAt.current = 0;
        setFeedMessage("");
        return;
      }
      const value = (await response.json()) as CglSnapshot;
      if (!response.ok && value.status !== "ready")
        throw new Error(str(value.message, "Live data is temporarily unavailable."));
      setLastCheckedAt(new Date());
      const nextEtag = response.headers.get("etag");
      if (nextEtag) etag.current = nextEtag;
      const pulseState = row(value.pulse);
      const delayed = pulseState.status === "delayed" || pulseState.status === "partial";
      failures.current = delayed ? failures.current + 1 : 0;
      retryAt.current = delayed ? Date.now() + Math.min(120_000, 15_000 * 2 ** failures.current) : 0;
      setFeedMessage(
        delayed
          ? str(
              pulseState.message,
              "SGT is delayed. Showing the last confirmed results.",
            )
          : "",
      );
      startTransition(() => setData((previous) => {
        const prior = Date.parse(str(previous.updated_at, ""));
        return Number.isFinite(prior) && Date.parse(str(value.updated_at, "")) < prior ? previous : value;
      }));
    } catch (error) {
      failures.current += 1;
      retryAt.current = Date.now() + Math.min(120_000, 15_000 * 2 ** failures.current);
      setFeedMessage(
        error instanceof Error
          ? error.message
          : "Live data is temporarily unavailable. Retrying automatically.",
      );
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  const beginLiveFeed = useEffectEvent(async () => {
    await requestFeed(false);
  });
  const pollLiveFeed = useEffectEvent((pulse: boolean) => requestFeed(pulse));

  useEffect(() => {
    let tick = 0;
    void beginLiveFeed();
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setObservedClock(Date.now());
      tick += 1;
      void pollLiveFeed(tick % 3 === 0);
    }, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setObservedClock(Date.now());
        void pollLiveFeed(false);
      }
    };
    const handleOnline = () => { retryAt.current = 0; void pollLiveFeed(false); };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  return {
    data,
    refreshing,
    lastCheckedAt,
    observedClock,
    feedMessage,
    refresh: () => requestFeed(true, true),
  };
}

export default function CglSgtLive({
  initialTourId, initialTournamentId, initialView, initialClock, initialPlayerRef = "",
}: {
  initialTourId: string; initialTournamentId: string; initialView: LiveView; initialClock: number; initialPlayerRef?: string;
}) {
  const [tourId, setTourId] = useState(initialTourId);
  const [tournamentId, setTournamentId] = useState(initialTournamentId);
  const { data, refreshing, lastCheckedAt, observedClock, feedMessage, refresh } =
    useSgtLiveFeed(tourId, tournamentId);
  const sgt = row(data.sgt);
  const connection = row(sgt.connection);
  const observedAt = Math.max(observedClock ?? initialClock, lastCheckedAt?.getTime() ?? initialClock);
  const today = cglBrisbaneDay(observedAt);
  const isCurrentTournament = (event: SgtRow) => cglSgtEventIsCurrent(event, today);
  const tours = sgtRows(sgt.tours).toSorted(
    (a, b) =>
      Number(b.active === true) - Number(a.active === true) ||
      str(b.start_date, "").localeCompare(str(a.start_date, "")),
  );
  const tournaments = sgtRows(sgt.tournaments).toSorted(
    (a, b) =>
      Number(isCurrentTournament(b)) - Number(isCurrentTournament(a)) ||
      str(b.start_date, "").localeCompare(str(a.start_date, "")),
  );
  const [mode, setMode] = useState<SgtScoreMode>("net");
  const [view, setView] = useState<LiveView>(initialView);
  const [cardKey, setCardKey] = useState(initialPlayerRef);
  const [roundNumber, setRoundNumber] = useState(0);
  const [statKey, setStatKey] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim().toLowerCase());

  const preferredTourId = String(
    tournaments.find(isCurrentTournament)?.sgt_tour_id ??
      tournaments[0]?.sgt_tour_id ??
      "",
  );
  const selectedTour = tourId ? tours.find((tour) => String(tour.sgt_tour_id) === tourId)
    : tours.find((tour) => String(tour.sgt_tour_id) === preferredTourId) ?? tours[0];
  const summer = String(selectedTour?.sgt_tour_id ?? tourId) === CGL_SUMMER_SWING_TOUR_ID;
  const summerPhase = summer ? cglSummerSwingPhase(observedAt, selectedTour) : null;
  const tourTournaments = tournaments.filter(
    (tournament) =>
      String(tournament.sgt_tour_id) === String(selectedTour?.sgt_tour_id ?? tourId),
  );
  const selectedTournament = tournamentId
    ? tourTournaments.find(
      (tournament) =>
        String(tournament.sgt_tournament_id) === tournamentId,
    ) : tourTournaments[0];
  const roundInPlay = isCurrentTournament(selectedTournament ?? {});
  const contextInPlay = view === "tour" ? tourTournaments.some(isCurrentTournament) : roundInPlay;
  const scorecards = selectedTournament
    ? sgtExtractRows(selectedTournament.scorecards, [
        "scorecards",
        "results",
        "rows",
      ])
    : [];
  const registrations = selectedTournament
    ? sgtExtractRows(selectedTournament.registrations, [
        "registrations",
        "results",
        "rows",
      ])
    : [];
  const leaderboard = buildSgtTournamentLeaderboard(
    scorecards,
    mode,
    selectedTournament?.stableford === true,
    { event: selectedTournament, registrations, inPlay: roundInPlay },
  );
  const standings = selectedTour ? standingsFor(selectedTour, mode) : [];
  const tournamentStats = buildSgtStatCategories(selectedTournament?.stats);
  const tourStats = buildSgtStatCategories(selectedTour?.stats);
  const statCategories = tournamentId ? tournamentStats : tourStats;
  const selectedStat =
    statCategories.find((category) => category.key === statKey) ??
    statCategories[0];
  const cardEntries = leaderboard.filter((entry) => entry.cards.length > 0);
  const selectedPlayer = cardEntries.find((entry) => entry.key === cardKey) ?? cardEntries[0];
  const playerCards = selectedPlayer?.cards ?? [];
  const selectedCard =
    playerCards.find(
      (card) =>
        sgtCardRound(card) === roundNumber,
    ) ?? playerCards.at(-1);
  const holes = selectedCard ? sgtScorecardHoles(selectedCard) : [];
  const selectedCardProgress = selectedCard ? sgtCardProgress(selectedCard, sgtEventHoleCount(selectedTournament ?? {}, scorecards, registrations)) : null;
  const filteredLeaderboard = leaderboard.filter(
    (entry) => !deferredSearch || entry.name.toLowerCase().includes(deferredSearch),
  );
  const filteredStandings = standings.filter(
    (entry) =>
      !deferredSearch || sgtPlayerName(entry).toLowerCase().includes(deferredSearch),
  );
  const livePlayers = leaderboard.filter((entry) => entry.status === "live");
  const finishedPlayers = leaderboard.filter(
    (entry) => entry.status === "finished",
  );
  const fieldSize = Math.max(registrations.length, leaderboard.length);
  const leader = leaderboard.find((entry) => entry.toPar !== null || entry.total !== null);
  const sourceUpdatedAt = str(
    (view === "tour" ? selectedTour?.synced_at : selectedTournament?.synced_at) ?? connection.source_updated_at,
    "",
  );
  const sourceAge =
    Number.isFinite(Date.parse(sourceUpdatedAt)) && Number.isFinite(observedAt)
    ? Math.max(0, observedAt - Date.parse(sourceUpdatedAt))
    : Number.POSITIVE_INFINITY;
  const connected = ["connected", "syncing"].includes(
    str(connection.status, ""),
  );
  const health = !contextInPlay ? "archived" : !connected || sourceAge > 5 * 60_000
    ? "delayed"
    : sourceAge > 90_000
      ? "updating"
      : "live";
  const chooseRound = (id: string) => {
    setTournamentId(id);
    setCardKey("");
    setRoundNumber(0);
    setView(id ? "leaderboard" : "tour");
  };

  if (data.status === "loading")
    return (
      <section className={`${s.loading} ${summer ? s.summerPage : ""}`}>
        <p className={s.overline}>CGL live centre &middot; Official SGT results</p>
        <h1>{summer ? "Summer Swing leaderboards" : "Live tournament centre"}</h1>
        <p role="status"><RefreshCw size={18} aria-hidden="true" />{feedMessage ? "SGT results are temporarily unavailable. Retrying automatically." : "Loading official SGT results…"}</p>
        {summer ? <Link href={CGL_SUMMER_SWING_PATH}>Back to Summer Swing <ArrowUpRight size={15} aria-hidden="true" /></Link> : null}
      </section>
    );

  return (
    <div className={`${s.page} ${summer ? s.summerPage : ""}`}>
      <section className={s.hero}>
        <div className={s.heroCopy}>
          <div className={`${s.liveBadge} ${s[health]}`}>
            <span />
            {health === "archived" ? "Official results · not in live play" : health === "live"
              ? "Live tournament feed"
              : health === "updating"
                ? "Updating official results"
                : "Results feed delayed"}
          </div>
          <p className={s.overline}>CGL tournament centre · Powered by official SGT data</p>
          {summer ? <h1>Summer Swing<span> leaderboards.</span></h1> : <h1>
            Follow every shot.
            <span> Know the whole story.</span>
          </h1>}
          {summer ? <p>Follow all six Summer Swing events. Switch between the series table, individual rounds and SGT performance statistics.</p> : <p>
            Live positions, round progress, complete scorecards and the full
            performance picture from the CGSBunker Simulator Golf Tour club.
          </p>}
          <div className={s.heroActions}>
            <a href="#live-board" className={s.primary}>
              {view === "tour" ? "View series standings" : "View round positions"} <ArrowUpRight size={15} />
            </a>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
            >
              <RefreshCw size={14} className={refreshing ? s.spinning : ""} />
              {refreshing ? "Checking SGT…" : "Refresh now"}
            </button>
            {summer && <Link href={CGL_SUMMER_SWING_PATH} className={s.summerHubLink}>Event hub <ArrowUpRight size={15} /></Link>}
          </div>
        </div>
        <div className={s.heroScore} aria-label="Current tournament summary">
          <div className={s.heroScoreTop}>
            <span>{summerPhase === "upcoming" ? "Opens soon" : summerPhase === "closed" ? "Series complete" : view === "tour" ? "Series standings" : isCurrentTournament(selectedTournament ?? {}) ? "Round in play" : "Tournament"}</span>
            <small>Official feed</small>
          </div>
          <strong>{view === "tour" ? standings.length || "—" : leader ? formatSgtToPar(leader.toPar) : "—"}</strong>
          <p>
            {view === "tour" ? standings.length ? "Competitors on the SGT table" : "Awaiting official series standings" : leader
              ? `${leader.tied ? "Joint leaders" : "Leader"}: ${leader.name}`
              : "Waiting for the first scorecard"}
          </p>
          {view !== "tour" && <div>
            <span><Activity size={13} /> {livePlayers.length} playing</span>
            <span><CheckCircle2 size={13} /> {finishedPlayers.length} finished</span>
          </div>}
        </div>
      </section>

      <section className={s.freshness} aria-live="polite">
        <div>
          <CircleGauge size={18} />
          <span>
            <strong>Official SGT data</strong>
            Source updated {relativeTime(sourceUpdatedAt, observedAt)}
          </span>
        </div>
        <div>
          Browser checked {lastCheckedAt ? relativeTime(lastCheckedAt.toISOString(), observedAt) : "on opening"}
          <span>{contextInPlay ? "Auto-checks during play" : "From the latest synced snapshot"}</span>
        </div>
      </section>

      {feedMessage || health === "delayed" ? (
        <section className={s.delayNotice} role="status">
          <Clock3 size={18} />
          <div>
            <strong>Showing the last confirmed SGT results</strong>
            <p>
              {feedMessage ||
                "The official connection needs attention. Results remain available while automatic refresh retries."}
            </p>
          </div>
        </section>
      ) : null}

      {!tours.length ? (
        <section className={s.empty}>
          <span>SGT / CGSBUNKER</span>
          <h2>The live feed is ready for its first tournament.</h2>
          <p>
            Once the secure club connection is refreshed, tours, live positions,
            scorecards and statistics will appear here automatically.
          </p>
          <Link href="/cgl/trial">View the existing trial hub</Link>
        </section>
      ) : (
        <>
          <section className={s.eventSelector} aria-label="Choose live event">
            <div className={s.selectorIntro}>
              <span>Now following</span>
              <strong>{view === "tour" || summer ? tourName(selectedTour) : str(selectedTournament?.name, "Choose a tournament")}</strong>
            </div>
            <label>
              Tour
              <select
                value={String(selectedTour?.sgt_tour_id ?? "")}
                onChange={(event) => {
                  setTourId(event.target.value);
                  setTournamentId("");
                  setCardKey("");
                  setRoundNumber(0);
                }}
              >
                {!selectedTour && <option value="" disabled>Choose a synced tour</option>}
                {tours.map((tour) => (
                  <option key={String(tour.sgt_tour_id)} value={String(tour.sgt_tour_id)}>
                    {tourName(tour)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tournament
              <select
                value={view === "tour" ? "" : String(selectedTournament?.sgt_tournament_id ?? "")}
                onChange={(event) => chooseRound(event.target.value)}
              >
                {(view === "tour" || !selectedTournament) && <option value="" disabled>Choose a round</option>}
                {tourTournaments.map((tournament) => (
                  <option
                    key={String(tournament.sgt_tournament_id)}
                    value={String(tournament.sgt_tournament_id)}
                  >
                    {isCurrentTournament(tournament) ? "LIVE · " : ""}
                    {str(tournament.name)}
                  </option>
                ))}
              </select>
            </label>
            <div className={s.scoreMode} role="group" aria-label="Scoring method">
              <button
                type="button"
                aria-pressed={mode === "net"}
                onClick={() => setMode("net")}
              >
                Nett
              </button>
              <button
                type="button"
                aria-pressed={mode === "gross"}
                onClick={() => setMode("gross")}
              >
                Gross
              </button>
            </div>
          </section>

          {tourTournaments.length > 1 && <nav className={s.roundNav} aria-label="Series round navigation">
            <button type="button" aria-pressed={view === "tour"} onClick={() => chooseRound("")}>Series</button>
            {tourTournaments.toSorted((a, b) => Number(a.sgt_tournament_id) - Number(b.sgt_tournament_id)).map((event, index) => <button
              key={String(event.sgt_tournament_id)} type="button" aria-pressed={view !== "tour" && event.sgt_tournament_id === selectedTournament?.sgt_tournament_id}
              onClick={() => chooseRound(String(event.sgt_tournament_id))}><span>R{index + 1}</span> {str(event.course_name, str(event.name))}</button>)}
          </nav>}

          {tourId && !selectedTour && <p className={s.noData}>The selected tour is not available from SGT yet. Select another tour or refresh.</p>}
          {tournamentId && selectedTour && !selectedTournament && view !== "tour" && <p className={s.noData}>This round is not available from SGT yet. Select another round or refresh.</p>}
          {view !== "tour" && <section className={s.eventHeader}>
            <div className={s.eventTitle}>
              <span>{str(selectedTournament?.start_date, "") > today ? "Upcoming" : roundInPlay ? "In play" : "SGT results"}</span>
              <h2>{str(selectedTournament?.name, "Tournament details")}</h2>
              <p>{tourName(selectedTour)}</p>
            </div>
            <div className={s.eventFacts}>
              <div><MapPin size={17} /><span>Course<strong>{str(selectedTournament?.course_name, "In SGT")}</strong></span></div>
              <div><CalendarDays size={17} /><span>Playing window<strong>{eventDate(selectedTournament ?? {})}</strong></span></div>
              <div><Flag size={17} /><span>Format<strong>{str(selectedTournament?.gameplay, selectedTournament?.stableford ? "Stableford" : "Stroke play")}</strong></span></div>
              <div><UsersRound size={17} /><span>Field<strong>{fieldSize || "Awaiting entries"}</strong></span></div>
            </div>
          </section>}

          {view !== "tour" && <section className={s.pulseGrid} aria-label="Tournament pulse">
            <article>
              <span>Current leader</span>
              <strong>{leader?.name ?? "Awaiting scores"}</strong>
              <em>{leader ? formatSgtToPar(leader.toPar) : "—"}</em>
            </article>
            <article>
              <span>On course</span>
              <strong>{livePlayers.length}</strong>
              <em>{roundInPlay ? "SGT reports in progress" : "Not in live play"}</em>
            </article>
            <article>
              <span>Cards in</span>
              <strong>{finishedPlayers.length}</strong>
              <em>of {fieldSize || "—"} players</em>
            </article>
            <article>
              <span>Statistics</span>
              <strong>{statCategories.length}</strong>
              <em>Supported categories</em>
            </article>
          </section>}

          <section id="live-board" className={s.liveBoard}>
            <div className={s.viewTabs} role="tablist" aria-label="Tournament live data">
              {[
                ["leaderboard", Trophy, roundInPlay ? "Live positions" : "Round results"],
                ["scorecards", Flag, "Scorecards"],
                ["statistics", BarChart3, "Player stats"],
                ["tour", Gauge, summer ? "Series standings" : "Tour standings"],
              ].map(([item, Icon, label]) => {
                const ViewIcon = Icon as typeof Trophy;
                return (
                  <button
                    key={String(item)}
                    type="button"
                    role="tab"
                    aria-selected={view === item}
                    onClick={() => setView(item as LiveView)}
                  >
                    <ViewIcon size={15} /> {String(label)}
                  </button>
                );
              })}
            </div>

            {(view === "leaderboard" || view === "tour") ? (
              <label className={s.search}>
                <Search size={16} />
                <span className={s.srOnly}>Search player</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Find a player"
                />
              </label>
            ) : null}

            {view === "leaderboard" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>{roundInPlay ? "Live tournament leaderboard" : "SGT tournament leaderboard"}</span>
                    <h2>{mode === "net" ? "Nett positions" : "Gross positions"}</h2>
                  </div>
                  <strong>{filteredLeaderboard.length} players</strong>
                </header>
                {filteredLeaderboard.length ? (
                  <div className={s.tableWrap}>
                    <table className={s.leaderboardTable}>
                      <thead>
                        <tr>
                          <th>Pos</th>
                          <th>Player / team</th>
                          <th>Score</th>
                          <th>Total</th>
                          <th>Thru</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLeaderboard.map((entry) => (
                          <tr key={entry.key} data-live={entry.status === "live"}>
                            <td>{entry.total === null && entry.toPar === null ? "—" : `${entry.tied ? "T" : ""}${entry.position}`}</td>
                            <td>
                              {entry.playerRef ? <Link href={sgtProfileHref(entry.playerRef)}><strong>{entry.name}</strong></Link> : <strong>{entry.name}</strong>}
                              {entry.cards.length > 0 && <button type="button" className={s.inspectCard} onClick={() => { setCardKey(entry.key); setRoundNumber(0); setView("scorecards"); }}>Scorecard <ArrowUpRight size={12} aria-hidden="true" /></button>}
                            </td>
                            <td className={s.toPar}>{formatSgtToPar(entry.toPar)}</td>
                            <td>{formatTotal(entry.total)}</td>
                            <td>{entry.status === "live" ? `R${entry.currentRound} · ${entry.thru}` : entry.thru}</td>
                            <td><span className={`${s.rowStatus} ${s[entry.status]}`}>{entry.status === "live" ? "Playing" : entry.status === "finished" ? "Finished" : entry.status === "incomplete" ? "Incomplete" : "Waiting"}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={s.noData}>No scorecards match this view yet.</p>
                )}
              </div>
            ) : null}

            {view === "scorecards" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>Official tournament card</span>
                    <h2>{selectedPlayer?.name || "Scorecards"}</h2>
                    {selectedCardProgress && <strong>{selectedCardProgress.completed ? "Completed SGT card" : `Incomplete · ${selectedCardProgress.played} scored holes`}</strong>}
                  </div>
                  <div className={s.cardSelectors}>
                    <label>
                      Player
                      <select
                        value={selectedPlayer?.key ?? ""}
                        onChange={(event) => {
                          setCardKey(event.target.value);
                          setRoundNumber(0);
                        }}
                      >
                        {cardEntries.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}{cardEntries.some((other) => other.key !== entry.key && other.name === entry.name) ? ` (${entry.key.slice(-4)})` : ""}</option>)}
                      </select>
                    </label>
                    {playerCards.length > 1 ? (
                      <label>
                        Round
                        <select
                          value={String(sgtCardRound(selectedCard ?? {}))}
                          onChange={(event) => setRoundNumber(Number(event.target.value))}
                        >
                          {playerCards.map((card) => {
                            const round = sgtCardRound(card);
                            return <option key={round} value={round}>Round {round}</option>;
                          })}
                        </select>
                      </label>
                    ) : null}
                  </div>
                </header>
                {selectedCard && holes.length ? (
                  <>
                    <div className={s.cardTotals}>
                      <span>Gross<strong>{formatTotal(sgtScore(selectedCard, "gross"))}</strong></span>
                      <span className={s.netTotal}>Nett<strong>{formatTotal(sgtScore(selectedCard, "net"))}</strong></span>
                      <span>Handicap<strong>{formatTotal(sgtNumber(sgtFirst(selectedCard, ["hcp_index", "handicap", "hcp", "playing_handicap"])))}</strong></span>
                      <span>Player profile<strong>{selectedPlayer?.playerRef ? <Link href={sgtProfileHref(selectedPlayer.playerRef)}>Open</Link> : "—"}</strong></span>
                    </div>
                    <div className={s.holes}>
                      {holes.map((hole) => (
                        <article key={hole.hole} data-played={hole.gross !== null || hole.net !== null}>
                          <header><span>Hole {hole.hole}</span><small>Par {hole.par ?? "—"}</small></header>
                          <div className={s.holeScores}>
                            <div className={scoreMarker(hole.gross, hole.par)}><span>Gross</span><strong>{hole.gross ?? "—"}</strong></div>
                            <div className={s.netScore}><span>Nett</span><strong>{hole.net ?? "—"}</strong></div>
                          </div>
                          <footer>SI {hole.strokeIndex ?? "—"}</footer>
                        </article>
                      ))}
                    </div>
                    <div className={s.scoreLegend}>
                      <span><i className={s.eagle} /> Eagle or better</span>
                      <span><i className={s.birdie} /> Birdie</span>
                      <span><i className={s.bogey} /> Bogey</span>
                      <span><i className={s.doubleBogey} /> Double or worse</span>
                    </div>
                  </>
                ) : (
                  <p className={s.noData}>No scorecard has been posted for this tournament yet.</p>
                )}
              </div>
            ) : null}

            {view === "statistics" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>{tournamentId ? str(selectedTournament?.course_name, "Event statistics") : "Tour statistics"}</span>
                    <h2>Supported SGT statistics</h2>
                  </div>
                  <strong>{statCategories.length} categories</strong>
                </header>
                {selectedStat ? (
                  <>
                    <div className={s.statPicker} aria-label="Statistic category">
                      {statCategories.map((category) => (
                        <button
                          key={category.key}
                          type="button"
                          aria-pressed={selectedStat.key === category.key}
                          onClick={() => setStatKey(category.key)}
                        >
                          {category.shortLabel}
                        </button>
                      ))}
                    </div>
                    <div className={s.statFeature}>
                      <div>
                        <span>Category leader</span>
                        <h3>{selectedStat.entries[0]?.name}</h3>
                        <p>{selectedStat.description}</p>
                      </div>
                      <strong>{selectedStat.entries[0] ? formatSgtStatValue(selectedStat.entries[0].value, selectedStat) : "—"}</strong>
                    </div>
                    <div className={s.statRows}>
                      {selectedStat.entries.map((entry, index) => (
                        <article key={`${selectedStat.key}-${entry.playerRef ?? index}`}>
                          <span>{index + 1}</span>
                          {entry.playerRef ? <Link href={sgtProfileHref(entry.playerRef)}>{entry.name}</Link> : <strong>{entry.name}</strong>}
                          <strong>{formatSgtStatValue(entry.value, selectedStat)}</strong>
                          <small>{entry.average === null ? "" : `Field avg ${formatSgtStatValue(entry.average, selectedStat)}`}</small>
                        </article>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className={s.noData}>SGT statistics will appear after eligible rounds are recorded.</p>
                )}
              </div>
            ) : null}

            {view === "tour" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>{summer ? "Summer Swing / Official SGT table" : "Season-long table"}</span>
                    <h2>{summer ? mode === "net" ? "Overall championship" : "Scratch championship" : mode === "net" ? "Nett tour standings" : "Gross tour standings"}</h2>
                  </div>
                  <strong>{filteredStandings.length} competitors</strong>
                </header>
                {filteredStandings.length ? (
                  <div className={s.tableWrap}>
                    <table className={s.tourTable}>
                      <thead><tr><th scope="col">Pos</th><th scope="col">Player / team</th><th scope="col">Events</th><th scope="col">Points</th><th scope="col" className={s.tourDetail}>Top 5</th><th scope="col" className={s.tourDetail}>HCP</th></tr></thead>
                      <tbody>
                        {filteredStandings.map((entry, index) => (
                          <tr key={`${sgtPlayerName(entry)}-${index}`}>
                            <td>{String(sgtFirst(entry, ["position", "pos", "rank"], index + 1))}</td>
                            <td>{sgtPlayerRef(entry) ? <Link href={sgtProfileHref(sgtPlayerRef(entry)!)}><strong>{sgtPlayerName(entry)}</strong></Link> : <strong>{sgtPlayerName(entry)}</strong>}</td>
                            <td>{String(sgtFirst(entry, ["events", "played", "rounds", "p"], "—"))}</td>
                            <td className={s.toPar}>{String(sgtFirst(entry, ["points", "pts", "total_points"], "—"))}</td>
                            <td className={s.tourDetail}>{String(sgtFirst(entry, ["top5", "top_5"], "—"))}</td>
                            <td className={s.tourDetail}>{String(sgtFirst(entry, ["hcp", "handicap"], "—"))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className={s.noData}>SGT has not published tour standings yet.</p>}
              </div>
            ) : null}
          </section>
        </>
      )}

      <section className={s.trustBar}>
        <ShieldCheck size={21} />
        <div>
          <strong>Official results, protected connection</strong>
          <p>
            CGL displays read-only data from the CGSBunker SGT club. The API key
            stays server-side, and the last confirmed result remains visible if
            either service briefly disconnects.
          </p>
        </div>
        <a
          href={str(connection.source_url, "https://simulatorgolftour.com/club/CGSBunker")}
          target="_blank"
          rel="noreferrer"
        >
          Open CGSBunker on SGT <ArrowUpRight size={13} />
        </a>
      </section>
    </div>
  );
}
