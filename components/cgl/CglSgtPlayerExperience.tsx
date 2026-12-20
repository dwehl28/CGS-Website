import Link from "next/link";
import { PlayerTools } from "./CglPerformance";
import { cglBrisbaneDay } from "@/lib/cgl-summer-swing";
import { ArrowRight, Flag, Search, Trophy } from "lucide-react";
import { formatSgtStatValue, formatSgtToPar, sgtNumber, sgtProfileHref, type SgtRow } from "@/lib/cgl-sgt-live";
import { summerSeriesFromFeed } from "@/lib/cgl-summer-series";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";
import type { sgtPlayerPerformance } from "@/lib/cgl-sgt-player";
import { CGL_SUMMER_SWING_NAME, CGL_SUMMER_SWING_STANDINGS, CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";
import s from "./CglSgtPlayerExperience.module.css";

const dash = "\u2014";
const date = new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "UTC" });
function dateLabel(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? date.format(Date.parse(value)) : null;
}
function tourName(tour?: SgtRow) {
  return String(tour?.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID ? `${CGL_SUMMER_SWING_NAME} Series` : String(tour?.name ?? "SGT tournament");
}

export function CglSgtSearchForm({ query = "", tour = "" }: { query?: string; tour?: string }) {
  return <form className={s.search} action="/cgl/players/sgt" method="get" role="search" aria-label="Find an SGT player">
    <label><span>Player name or SGT username</span><span><Search size={17} aria-hidden="true" /><input type="search" name="q" defaultValue={query} maxLength={64} placeholder="Search players" /></span></label>
    {tour && <input type="hidden" name="tour" value={tour} />}
    <button type="submit">Find player <ArrowRight size={16} aria-hidden="true" /></button>
  </form>;
}

export async function CglSummerSwingTopFive() {
  const snapshot = await getSharedSgtSnapshot().catch(() => null);
  const events = snapshot?.sgt.tournaments ?? [];
  const tables = (["net","gross"] as const).map((mode) =>
    ({ label: mode === "net" ? "Nett" : "Gross", rows: summerSeriesFromFeed(events, mode).slice(0,5) }));
  return <div className={s.topFive}>
    <h3><Trophy size={19} aria-hidden="true" /> Summer Swing <small>Overall standings</small></h3>
    {tables[0].rows.length ? <>
      <p>Your four lowest scores to par count across all seven courses. Positions are provisional until you finish four rounds.</p>
      {tables.map(({label,rows}) => <table key={label} aria-label={label + " overall standings"}>
        <thead><tr><th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Rounds</th><th scope="col">{label} to par</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.playerRef}>
          <td>{row.position}</td><td><Link href={sgtProfileHref(row.playerRef)}>{row.name}</Link></td><td>{row.completed}</td>
          <td>{formatSgtToPar(row.total)}</td></tr>)}</tbody></table>)}
    </> : <p>{snapshot ? "Overall standings will appear as completed SGT scorecards arrive." : "SGT standings are temporarily unavailable."}</p>}
    <Link href={CGL_SUMMER_SWING_STANDINGS}>Full series leaderboard <ArrowRight size={15} aria-hidden="true" /></Link>
  </div>;
}

export function CglSgtPlayerResults({ players, query, tour, unavailable }: {
  players: { ref: string; name: string }[];
  query: string;
  tour: string;
  unavailable: boolean;
}) {
  const names = new Map<string, number>();
  for (const player of players) names.set(player.name.toLowerCase(), (names.get(player.name.toLowerCase()) ?? 0) + 1);
  return <div className={s.page}>
    <header className={s.intro}><p>Official Simulator Golf Tour</p><h1>Find a player.</h1><p>Search the {tour === CGL_SUMMER_SWING_TOUR_ID ? "Summer Swing field" : "CGSBunker player records"} to open rankings, scorecards and performance.</p></header>
    <CglSgtSearchForm query={query} tour={tour} />
    <section aria-label="Players matching your search" className={s.section}>
      {unavailable ? <p role="status">SGT player records could not be loaded. Try the search again shortly.</p> : players.length ? <ul className={s.playerList}>
        {players.slice(0, 100).map((player) => <li key={player.ref}><Link href={sgtProfileHref(player.ref)}><strong>{player.name}</strong>{(names.get(player.name.toLowerCase()) ?? 0) > 1 && <span>Profile ending {player.ref.slice(-4)}</span>}<ArrowRight size={17} aria-hidden="true" /></Link></li>)}
      </ul> : <p>{query ? "No SGT players match that search." : "No SGT player records are available for this selection yet."}</p>}
      {players.length > 100 && <p>Showing the first 100 results. Enter a name to narrow your search.</p>}
      {tour && <Link className={s.inlineLink} href={query ? `/cgl/players/sgt?q=${encodeURIComponent(query)}` : "/cgl/players/sgt"}>Search all club tours <ArrowRight size={16} aria-hidden="true" /></Link>}
    </section>
  </div>;
}

type Performance = NonNullable<ReturnType<typeof sgtPlayerPerformance>>;

function RoundChart({ profile }: { profile: Performance }) {
  const recent = profile.events.filter(({ event }) => event.stableford !== true).flatMap(({ event, rounds }) => rounds.filter((round) => round.completed && round.grossToPar !== null && round.netToPar !== null)
    .toReversed().map((round) => ({ event, ...round }))).slice(0, 8).reverse();
  if (!recent.length) return null;
  const max = Math.max(1, ...recent.flatMap((round) => [Math.abs(round.grossToPar!), Math.abs(round.netToPar!)]));
  return <section className={s.section} aria-labelledby="sgt-comparison">
    <h2 id="sgt-comparison">Nett vs gross</h2><p>Up to eight recent completed stroke-play cards, relative to par. Left is under par; right is over par.</p>
    <ul className={s.chart}>
      {recent.map((round) => <li key={`${round.event.sgt_tournament_id}:${round.round}`}>
        <h3>{String(round.event.course_name ?? round.event.name)} <small>R{round.round}</small></h3>
        {([['Nett', round.netToPar!], ['Gross', round.grossToPar!]] as const).map(([label, value]) => <div key={label} className={s.barRow} data-mode={label}>
          <span>{label}</span><span className={s.barTrack} aria-hidden="true"><i style={{ inlineSize: `${Math.abs(value) / max * 50}%`, insetInlineStart: `${value < 0 ? 50 - Math.abs(value) / max * 50 : 50}%` }} /></span><strong>{formatSgtToPar(value)}</strong>
        </div>)}
      </li>)}
    </ul>
  </section>;
}

export async function CglSgtPlayerStats({ profile }: { profile: Performance }) {
  const latestRank = profile.rankings[0];
  const feed=(await getSharedSgtSnapshot()).sgt;
  return <article className={s.page}>
    <header className={s.intro}><p>Official SGT player</p><h1>{profile.player.name}</h1><p>Results and performance from synced CGSBunker tournaments. A completed SGT card is not a separate CGL competition approval.</p><Link className={s.inlineLink} href="/cgl/players/sgt">Find another player <ArrowRight size={16} aria-hidden="true" /></Link></header>
    <dl className={s.highlights}>
      <div><dt>Published nett rank{latestRank ? ` · ${tourName(latestRank.tour)}` : ""}</dt><dd>{sgtNumber(latestRank?.net?.position) ?? dash}</dd></div>
      <div><dt>Handicap on latest completed card</dt><dd>{profile.handicap ?? dash}</dd></div>
      <div><dt>Completed SGT rounds on record</dt><dd>{profile.roundsCompleted}</dd></div>
    </dl>
    {profile.rankings.length > 0 && <section className={s.section} aria-labelledby="sgt-ranks"><h2 id="sgt-ranks">Published rankings</h2><div className={s.scroll}><table>
      <thead><tr><th scope="col">Tour</th><th scope="col">Nett</th><th scope="col">Gross</th><th scope="col">Nett points</th></tr></thead><tbody>
        {profile.rankings.map(({ tour, net, gross }) => <tr key={String(tour.sgt_tour_id)}><th scope="row"><Link href={`/cgl/live?tour=${tour.sgt_tour_id}&view=tour#live-board`}>{tourName(tour)}</Link></th><td>{sgtNumber(net?.position) ?? dash}</td><td>{sgtNumber(gross?.position) ?? dash}</td><td>{sgtNumber(net?.points) ?? dash}</td></tr>)}
      </tbody></table></div></section>}
    {profile.events.some(r=>String(r.event.sgt_tour_id)===CGL_SUMMER_SWING_TOUR_ID) &&
      <PlayerTools events={feed.tournaments.filter(e=>String(e.sgt_tour_id)===CGL_SUMMER_SWING_TOUR_ID)}
        today={cglBrisbaneDay(Date.now())} player={profile.player.ref} initial="My performance"/>}
    <RoundChart profile={profile} />
    <section className={s.section} aria-labelledby="sgt-history"><h2 id="sgt-history">Round history</h2>
      {!profile.events.length && <p>SGT has not posted any scorecards for this player yet.</p>}
      {profile.events.map(({ event, tour, rounds, stats }) => <div key={String(event.sgt_tournament_id)} className={s.event}>
        <h3>{String(event.course_name ?? event.name)}</h3><p>{tourName(tour)}{dateLabel(event.end_date) ? ` · Event closes ${dateLabel(event.end_date)}` : ""}</p>
        {rounds.length === 0 && <p>No unambiguous scorecard is available for this event.</p>}
        {rounds.toReversed().map((card) => <details key={card.round} className={s.card}>
          <summary><Flag size={16} aria-hidden="true" /> <strong>Round {card.round}</strong> <span>{card.completed ? "Completed SGT card" : `${card.played} holes recorded · incomplete`}</span><b>{card.completed ? `Nett ${card.net ?? dash} / Gross ${card.gross ?? dash}` : "View card"}</b></summary>
          <div className={s.scroll}><table><thead><tr><th scope="col">Hole</th><th scope="col">Par</th><th scope="col">Gross</th><th scope="col">Nett</th></tr></thead><tbody>
            {[...new Map(card.holes.map((hole) => [hole.hole, hole])).values()].map((hole) => <tr key={hole.hole}><th scope="row">{hole.hole}</th><td>{hole.par || dash}</td><td>{hole.gross ?? dash}</td><td>{hole.net ?? dash}</td></tr>)}
          </tbody></table></div>
        </details>)}
        {stats.length > 0 && <details className={s.card}><summary>SGT event statistics <span>Across this event, not individual rounds</span></summary><dl className={s.metrics}>
          {stats.map(({ category, entry }) => <div key={category.key}><dt>{category.label}</dt><dd>{formatSgtStatValue(entry.value, category)}</dd></div>)}
        </dl></details>}
      </div>)}
    </section>
    {profile.tourStats.length > 0 && <section className={s.section} aria-labelledby="sgt-stats"><h2 id="sgt-stats">Tour performance</h2><p>Compared with the SGT field average where supplied.</p>
      {profile.tourStats.map(({ tour, categories }) => <details key={String(tour.sgt_tour_id)} className={s.card}><summary>{tourName(tour)}</summary><div className={s.scroll}><table><thead><tr><th scope="col">Statistic</th><th scope="col">Player</th><th scope="col">Field average</th></tr></thead><tbody>
        {categories.map(({ category, entry }) => <tr key={category.key}><th scope="row">{category.label}</th><td>{formatSgtStatValue(entry.value, category)}</td><td>{entry.average === null ? dash : formatSgtStatValue(entry.average, category)}</td></tr>)}
      </tbody></table></div></details>)}
    </section>}
  </article>;
}
