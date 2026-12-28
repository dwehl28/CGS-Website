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
  useDeferredValue,
  useEffect,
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
import { buildSummerCompetitionMetrics } from "@/lib/cgl-summer-competition";
import { summerSeriesSnapshot } from "@/lib/cgl-summer-series";
import CglSummerStandings from "./CglSummerStandings";
import { PlayerTools } from "./CglPerformance";
import { feedStatus } from "@/lib/cgl-performance";
import CglSummerCompetitionStats from "./CglSummerCompetitionStats";
import { date, row, str } from "./cgl-ui";
import { useSgtLiveFeed } from "./useSgtLiveFeed";
import { useSgtPublicEventStats } from "./useSgtPublicEventStats";
import {
  CGL_SUMMER_SWING_NAME,
  CGL_SUMMER_SWING_PATH,
  CGL_SUMMER_SWING_TOUR_ID,
  CGL_SUMMER_SWING_ROUND_IDS,
  CGL_SUMMER_SWING_BONUS_ID,
  cglBrisbaneDay,
  cglSgtEventIsCurrent,
  cglSummerSwingPhase,
  summerSwingCourses,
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

export default function CglSgtLive({
  initialTourId, initialTournamentId, initialView, initialClock, initialPlayerRef = "", opponent="",initialMode="net",initialRound=0,
}: {
  initialTourId: string; initialTournamentId: string; initialView: LiveView; initialClock: number; initialPlayerRef?: string;
  opponent?:string; initialMode?:SgtScoreMode; initialRound?:number;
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
  const [mode, setMode] = useState<SgtScoreMode>(initialMode);
  const [qualified,setQualified]=useState(false);
  const [prior,setPrior]=useState<{captured:string;positions:Record<SgtScoreMode,Record<string,number>>}>();
  const [view, setView] = useState<LiveView>(initialView);
  const [cardKey, setCardKey] = useState(initialPlayerRef);
  const [roundNumber, setRoundNumber] = useState(initialRound);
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
  const seriesView = summer && view === "tour";
  useEffect(()=>{
    if(!seriesView || process.env.NEXT_PUBLIC_CGL_REPORTS!=="true")return;
    const stop=new AbortController();
    void fetch("/api/cgl/positions",{signal:stop.signal}).then(r=>r.ok?r.json():null)
      .then(value=>{if(value?.positions)setPrior(value);}).catch(()=>{});
    return ()=>stop.abort();
  },[seriesView]);
  const courses = summer ? summerSwingCourses(tourTournaments) : [];
  const courseNames = new Map(courses.map(({ id, number, event }) =>
    [id, str(event.course_name, str(event.name, `Round ${number}`))]));
  const selectedTournament = summer
    ? seriesView ? undefined : courses.find(({ id }) => id === tournamentId)?.event
    : tournamentId ? tourTournaments.find((event) => String(event.sgt_tournament_id) === tournamentId) : tourTournaments[0];
  const competitionId = summer && selectedTournament ? tournamentId : "";
  const publicEventStats = useSgtPublicEventStats(competitionId, seriesView);
  const contentReady = data.status === "ready" && tours.length > 0;
  useEffect(() => {
    const anchor = window.location.hash;
    if (contentReady && ["#competition-stats", "#live-board", "#summer-rounds"].includes(anchor))
      document.getElementById(anchor.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, [contentReady]);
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
  const stableford = selectedTournament?.stableford === true;
  const roundScore = (entry: (typeof leaderboard)[number]) => stableford ? formatTotal(entry.total) : formatSgtToPar(entry.toPar);
  const standings = selectedTour ? standingsFor(selectedTour, mode) : [];
  const series = summer ? summerSeriesSnapshot(tourTournaments) : undefined;
  const seriesRows = series?.[mode].filter((entry) => (!qualified||entry.qualified) && (!deferredSearch || entry.name.toLowerCase().includes(deferredSearch)));
  const tournamentStats = buildSgtStatCategories(selectedTournament?.stats);
  const tourStats = buildSgtStatCategories(selectedTour?.stats);
  const statCategories = tournamentId ? tournamentStats : tourStats;
  const selectedStat =
    statCategories.find((category) => category.key === statKey) ??
    statCategories[0];
  const cardEntries = leaderboard.filter((entry) => entry.cards.length > 0);
  const selectedPlayer = cardKey ? cardEntries.find((entry) => entry.key === cardKey) : cardEntries[0];
  const playerCards = selectedPlayer?.cards ?? [];
  const selectedCard =
    playerCards.find(
      (card) =>
        sgtCardRound(card) === roundNumber,
    ) ?? (roundNumber ? undefined : playerCards.at(-1));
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
  const scoped=seriesView?CGL_SUMMER_SWING_ROUND_IDS.map(id=>tourTournaments.find(e=>String(e.sgt_tournament_id)===id)??{}):
    [view==="tour"?selectedTour??{}:selectedTournament??{}];
  const check=feedStatus(scoped,observedAt,Number(connection.sync_interval_minutes),contextInPlay);
  const checkedAt=check.fetched;
  const health=!contextInPlay?"archived":check.delayed?"delayed":check.recent?"live":"updating";
  const recentPlay=check.recent;
  function inspect(ref:string,n=0){
    setCardKey(ref);setRoundNumber(n);setView("scorecards");
    if(!/^p_[\w-]{24}$/.test(ref)||!selectedTournament)return;
    const params=new URLSearchParams({tour:String(selectedTournament.sgt_tour_id),tournament:String(selectedTournament.sgt_tournament_id),player:ref,view:"scorecards"});
    if(n)params.set("round",String(n));
    window.history.replaceState(null,"","?"+params+"#live-board");
  }
  const course = str(selectedTournament?.course_name, str(selectedTournament?.name, "Selected round"));
  const competitionMetrics = summer ? buildSummerCompetitionMetrics({
    tour: selectedTour, event: selectedTournament, course, series: seriesView, overall: seriesView ? series : undefined,
    roundStats: tournamentStats, publicStats: publicEventStats, courseNames, events: tourTournaments,
  }) : [];
  const chooseRound = (id: string, tour = String(selectedTour?.sgt_tour_id ?? tourId)) => {
    if (tour === CGL_SUMMER_SWING_TOUR_ID || summer) {
      const params = new URLSearchParams({ tour });
      if (id) params.set("tournament", id);
      else if (tour === CGL_SUMMER_SWING_TOUR_ID) params.set("view", "tour");
      window.history.replaceState(null, "", `?${params}#live-board`);
    }
    setTournamentId(id);
    setSearch("");
    setCardKey("");
    setRoundNumber(0);
    setView(id ? "leaderboard" : "tour");
  };
  const openBoard = (id: string) => {
    chooseRound(id);
    requestAnimationFrame(() => document.getElementById("live-board")?.scrollIntoView({ behavior: "instant" }));
  };

  if (data.status === "loading")
    return (
      <section className={`${s.loading} ${summer ? s.summerPage : ""}`}>
        <p className={s.overline}>CGL live centre &middot; Official SGT results</p>
        <h1>{summer ? "Summer Swing leaderboards" : "Live tournament centre"}</h1>
        <p role="status"><RefreshCw size={18} aria-hidden="true" />{feedMessage ? "SGT results are temporarily unavailable. Retrying automatically." : "Loading official SGT results…"}</p>
        {summer ? <>
          <Link href={CGL_SUMMER_SWING_PATH}>Back to Summer Swing <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </> : null}
      </section>
    );

  return (
    <div className={`${s.page} ${summer ? s.summerPage : ""}`}>
      <section className={s.hero}>
        <div className={s.heroCopy}>
          <div className={`${s.liveBadge} ${s[health]}`}>
            <span />
            {check.label}
          </div>
          <p className={s.overline}>CGL tournament centre · Powered by official SGT data</p>
          {summer ? <h1>Summer Swing<span> {seriesView ? "Overall standings" : "Round results"}</span></h1> : <h1>
            Follow every shot.
            <span> Know the whole story.</span>
          </h1>}
          {summer ? <p>Play any of the seven courses, in any order. Your best four scores to par count, including the bonus round at DPC Pebble.</p> : <p>
            Live positions, round progress, complete scorecards and the full
            performance picture from the CGSBunker Simulator Golf Tour club.
          </p>}
          <div className={s.heroActions}>
            {summer ? <>
              <a href="#live-board" className={s.primary} onClick={seriesView ? undefined : (event) => { event.preventDefault(); openBoard(""); }}>
                Overall standings <ArrowUpRight size={15} />
              </a>
              <a href="#competition-stats">{seriesView ? "Competition stats" : "Course stats"} <ArrowUpRight size={15} /></a>
              <a href="#summer-rounds">Explore courses <ArrowUpRight size={15} /></a>
            </> : <a href="#live-board" className={s.primary}>
              {view === "tour" ? "View series standings" : "View round positions"} <ArrowUpRight size={15} />
            </a>}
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
        {seriesView && series ? <div className={s.heroScore} aria-label="Summer Swing series summary">
          <div className={s.heroScoreTop}>
            <span>All courses</span>
            <small>{summerPhase === "closed" ? "Series complete" : summerPhase === "upcoming" ? "Opens soon" : "Best four"}</small>
          </div>
          <strong>{series.cards}</strong>
          <p>Completed scorecards across the series</p>
          <div>
            <span><UsersRound size={15} /> {series.net.length} players with scores</span>
            <span><CheckCircle2 size={15} /> {series.qualified} qualified</span>
          </div>
        </div> : <div className={s.heroScore} aria-label="Current tournament summary">
          <div className={s.heroScoreTop}>
            <span>{summerPhase === "upcoming" ? "Opens soon" : summerPhase === "closed" ? "Series complete" : summer ? course : view === "tour" ? "Tour standings" : roundInPlay ? "Round open" : "Tournament"}</span>
            <small>Official feed</small>
          </div>
          <strong>{summer ? finishedPlayers.length : view === "tour" ? standings.length || "—" : leader ? roundScore(leader) : "—"}</strong>
          <p>
            {summer ? `Completed ${finishedPlayers.length === 1 ? "scorecard" : "scorecards"}` : view === "tour" ? standings.length ? "Competitors on the SGT table" : "Awaiting official series standings" : leader
              ? `${leader.tied ? "Joint leaders" : "Leader"}: ${leader.name}`
              : "Waiting for the first scorecard"}
          </p>
          {(summer || view !== "tour") && <div>
            <span><Activity size={13} /> {recentPlay ? `${livePlayers.length} on course` : livePlayers.length ? `${livePlayers.length} last seen playing` : "No live cards shown"}</span>
            <span>{summer ? <UsersRound size={13} /> : <CheckCircle2 size={13} />} {summer ? `${fieldSize} in field` : `${finishedPlayers.length} finished`}</span>
          </div>}
        </div>}
      </section>

      <section className={s.freshness} aria-live="polite">
        <div>
          <CircleGauge size={18} />
          <span>
            <strong>Official SGT data</strong>
            {seriesView ? "Oldest round check" : "Last score check"} {relativeTime(Number.isFinite(checkedAt) ? new Date(checkedAt).toISOString() : "", observedAt)}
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
                "A recent score check is unavailable. These results are from the last confirmed snapshot."}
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
                  chooseRound("", event.target.value);
                  if (event.target.value !== CGL_SUMMER_SWING_TOUR_ID) setView("leaderboard");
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
              {summer ? "Results" : "Tournament"}
              <select
                value={view === "tour" ? "" : String(selectedTournament?.sgt_tournament_id ?? "")}
                onChange={(event) => chooseRound(event.target.value)}
              >
                {summer ? <option value="">Overall standings · Best four</option>
                  : (view === "tour" || !selectedTournament) && <option value="" disabled>Choose a round</option>}
                {(summer ? courses.map(({ event }) => event) : tourTournaments).map((tournament) => (
                  <option
                    key={String(tournament.sgt_tournament_id)}
                    value={String(tournament.sgt_tournament_id)}
                  >
                    {isCurrentTournament(tournament) ? "OPEN · " : ""}
                    {str(tournament.course_name, str(tournament.name))}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {!summer && tourTournaments.length > 1 && <nav className={s.roundNav} aria-label="Series round navigation">
            <button type="button" aria-pressed={view === "tour"} onClick={() => chooseRound("")}>Series</button>
            {tourTournaments.toSorted((a, b) => Number(a.sgt_tournament_id) - Number(b.sgt_tournament_id)).map((event, index) => <button
              key={String(event.sgt_tournament_id)} type="button" aria-pressed={view !== "tour" && event.sgt_tournament_id === selectedTournament?.sgt_tournament_id}
              onClick={() => chooseRound(String(event.sgt_tournament_id))}><span>R{index + 1}</span> {str(event.course_name, str(event.name))}</button>)}
          </nav>}

          {summer && (seriesView || selectedTournament) && <CglSummerCompetitionStats
            key={competitionId} metrics={competitionMetrics} roundStats={tournamentStats} course={course}
            tournament={competitionId} series={seriesView} />}

          {tourId && !selectedTour && <p className={s.noData}>The selected tour is not available from SGT yet. Select another tour or refresh.</p>}
          {tournamentId && selectedTour && !selectedTournament && view !== "tour" && <p className={s.noData}>This round is not available from SGT yet. Select another round or refresh.</p>}
          {view !== "tour" && <section className={s.eventHeader}>
            <div className={s.eventTitle}>
              <span>{str(selectedTournament?.start_date, "") > today ? "Upcoming" : roundInPlay ? "Round open" : "SGT results"}</span>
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

          {view !== "tour" && !summer && <section className={s.pulseGrid} aria-label="Tournament pulse">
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

          {summer && series && <nav className={s.coursePicker} id="summer-rounds" aria-label="Summer Swing courses">
              <header>
                <h2>Play in any order</h2>
                <p>Choose a course for its scores, closest to the pin, driving and putting stats.</p>
              </header>
              <div>
                <button type="button" aria-pressed={seriesView} onClick={() => openBoard("")}>
                  <span><Trophy size={16} aria-hidden="true" /> Best four</span>
                  <strong>Overall</strong>
                  <small>{series.net.length} players</small>
                </button>
                {courses.map(({ id, number }) => {
                  const count = series.courseTotals.get(id) ?? 0;
                  return <button key={id} type="button" aria-pressed={!seriesView && id === tournamentId}
                    onClick={() => openBoard(id)}>
                    <span>R{number}{id === CGL_SUMMER_SWING_BONUS_ID && " · Bonus"}</span>
                    <strong>{courseNames.get(id)}</strong>
                    <small>{count} {count === 1 ? "card" : "cards"}</small>
                  </button>;
                })}
              </div>
          </nav>}
          <section id="live-board" className={s.liveBoard}>
            <div className={s.freshness} role="status"><strong>{view==="tour"?"Overall standings":course} · {check.final?"Final":"Provisional"}</strong>
              <span>{check.label}{Number.isFinite(checkedAt)?" · "+date(new Date(checkedAt).toISOString(),true):""}</span></div>
            {summer && view!=="scorecards" && <PlayerTools key={tournamentId} events={tourTournaments} today={today} event={tournamentId}
              player={initialPlayerRef} other={opponent} startingMode={mode} initial={opponent?"Compare players":""}/>}
            {summer && <div className={s.boardLinks}>
              <a href="#summer-rounds">Choose a course <ArrowUpRight size={15} /></a>
              <a href="#competition-stats">{seriesView ? "Competition stats" : `${course} prize stats`} <ArrowUpRight size={15} /></a>
            </div>}
            {!seriesView && <div className={s.viewTabs} role="tablist" aria-label="Tournament live data">
              {[
                ["leaderboard", Trophy, "Round leaderboard"],
                ["scorecards", Flag, "Scorecards"],
                ["statistics", BarChart3, summer ? "More player stats" : "Player stats"],
                ["tour", Gauge, summer ? "Overall standings" : "Tour standings"],
              ].map(([item, Icon, label]) => {
                const ViewIcon = Icon as typeof Trophy;
                return (
                  <button
                    key={String(item)}
                    type="button"
                    role="tab"
                    aria-selected={view === item}
                    onClick={() => summer && item === "tour" ? openBoard("") : setView(item as LiveView)}
                  >
                    <ViewIcon size={15} /> {String(label)}
                  </button>
                );
              })}
            </div>}

            {(view === "leaderboard" || view === "tour") ? (
              <div className={s.boardTools}>
                {seriesView&&<label><input type="checkbox" checked={qualified} onChange={e=>setQualified(e.target.checked)}/> Qualified only (overall ranks)</label>}
                {!(view === "leaderboard" && stableford) && <div className={s.scoreMode} role="group" aria-label="Scoring method">
                  <button type="button" aria-pressed={mode === "net"} onClick={() => setMode("net")}>Nett</button>
                  <button type="button" aria-pressed={mode === "gross"} onClick={() => setMode("gross")}>Gross</button>
                </div>}
                <label className={s.search}>
                <Search size={16} />
                <span className={s.srOnly}>Search player</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Find a player"
                />
                </label>
              </div>
            ) : null}

            {view === "leaderboard" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>{course} / SGT round scores</span>
                    <h2>{stableford ? "Stableford positions" : mode === "net" ? "Nett positions" : "Gross positions"}</h2>
                  </div>
                  <div className={s.boardSummary}><b>{finishedPlayers.length} completed</b><span>{recentPlay ? `${livePlayers.length} on course` : livePlayers.length ? `${livePlayers.length} last seen playing` : "No live cards shown"}</span></div>
                </header>
                {filteredLeaderboard.length ? (
                  <div className={s.tableWrap}>
                    <table className={s.leaderboardTable}>
                      <thead>
                        <tr>
                          <th scope="col">Pos</th>
                          <th scope="col">Player / team</th>
                          <th scope="col">{stableford ? "Points" : "To par"}</th>
                          <th scope="col">Round status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLeaderboard.map((entry) => (
                          <tr key={entry.key} data-live={entry.status === "live" && recentPlay} data-leader={entry.position === 1 && (entry.total !== null || entry.toPar !== null)}>
                            <td>{entry.total === null && entry.toPar === null ? "—" : `${entry.tied ? "T" : ""}${entry.position}`}</td>
                            <th scope="row">
                              {entry.playerRef ? <Link href={sgtProfileHref(entry.playerRef)}><strong>{entry.name}</strong></Link> : <strong>{entry.name}</strong>}
                              {entry.cards.length > 0 && <button type="button" className={s.inspectCard} onClick={() => inspect(entry.key)}>Scorecard <ArrowUpRight size={12} aria-hidden="true" /></button>}
                            </th>
                            <td><strong className={s.roundScore}>{roundScore(entry)}</strong>{!stableford && entry.total !== null && <small className={s.rowDetail}>{formatTotal(entry.total)} strokes</small>}</td>
                            <td>
                              <span className={`${s.rowStatus} ${s[entry.status === "live" && !recentPlay ? "incomplete" : entry.status]}`}>{entry.status === "live" ? recentPlay ? "On course" : "Last known" : entry.status === "finished" ? "Complete" : entry.status === "incomplete" ? "Incomplete" : "Waiting"}</span>
                              {entry.holesPlayed > 0 && <small className={s.rowDetail}>{entry.status === "finished" ? `${entry.holesPlayed} holes` : `Thru ${entry.thru}`}</small>}
                            </td>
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
                    <span>{summer ? course : "Official tournament card"}</span>
                    <h2>{selectedPlayer?.name || "Scorecards"}</h2>
                    {selectedCardProgress && <strong>{selectedCardProgress.completed ? "Completed SGT card" : `Incomplete · ${selectedCardProgress.played} scored holes`}</strong>}
                  </div>
                  <div className={s.cardSelectors}>
                    <label>
                      Player
                      <select
                        value={selectedPlayer?.key ?? ""}
                        onChange={(event) => {
                          inspect(event.target.value);
                        }}
                      >
                        {!selectedPlayer && <option value="" disabled>Choose a player</option>}
                        {cardEntries.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}{cardEntries.some((other) => other.key !== entry.key && other.name === entry.name) ? ` (${entry.key.slice(-4)})` : ""}</option>)}
                      </select>
                    </label>
                    {playerCards.length > 1 ? (
                      <label>
                        Round
                        <select
                          value={String(sgtCardRound(selectedCard ?? {}))}
                          onChange={(event) => inspect(selectedPlayer?.key??"",Number(event.target.value))}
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
                  <p className={s.noData}>{cardKey ? "This player's scorecard is unavailable for this course." : "No scorecard has been posted for this tournament yet."}</p>
                )}
              </div>
            ) : null}

            {view === "statistics" ? (
              <div className={s.panel} role="tabpanel">
                <header className={s.panelHeader}>
                  <div>
                    <span>{statCategories === tournamentStats ? course : "Tour statistics"}</span>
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
              <div className={s.panel} role={seriesView ? undefined : "tabpanel"}>
                <header className={s.panelHeader}>
                  <div>
                    <span>{summer ? "Summer Swing / Overall standings" : "Season-long table"}</span>
                    <h2>{summer ? mode === "net" ? "Nett · Best four" : "Gross · Best four" : mode === "net" ? "Nett tour standings" : "Gross tour standings"}</h2>
                  </div>
                  <strong>{summer ? seriesRows?.length ?? 0 : filteredStandings.length} competitors</strong>
                </header>
                {summer ? <CglSummerStandings prior={prior} rows={seriesRows ?? []} mode={mode} courses={courseNames} /> : filteredStandings.length ? (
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
                ) : <div className={s.noData}>
                  <div>
                    <p>{standings.length ? "No competitors match this search." : "SGT has not published series standings yet."}</p>
                    {summer && !standings.length && selectedTournament && <button type="button" className={s.inspectCard}
                      onClick={() => chooseRound(String(selectedTournament.sgt_tournament_id))}>View {course} round scores <ArrowUpRight size={15} aria-hidden="true" /></button>}
                  </div>
                </div>}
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
