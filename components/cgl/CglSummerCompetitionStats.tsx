"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, CircleDot, Flag, Gauge, Search, Target, Trophy, X } from "lucide-react";
import { sgtProfileHref, type SgtStatCategory } from "@/lib/cgl-sgt-live";
import { statisticLeaders, type CompetitionMetric } from "@/lib/cgl-summer-competition";
import s from "./CglSgtLive.module.css";

type StatBoard = Omit<CompetitionMetric, "key"> & {
  key: CompetitionMetric["key"] | "drivingAccuracy" | "greenAccuracy";
};
type Leader = StatBoard["leaders"][number];

const icons = { nett: Trophy, scratch: Gauge, pin: Target, drive: Flag, putt: CircleDot, drivingAccuracy: Flag, greenAccuracy: Target };
const scoring = (board: StatBoard) => board.key === "nett" || board.key === "scratch";
const positionCounts = (leaders: Leader[]) => {
  const counts = new Map<number, number>();
  for (const leader of leaders) counts.set(leader.position, (counts.get(leader.position) ?? 0) + 1);
  return counts;
};

function Rank({ position, tied }: { position: number; tied: boolean }) {
  return <span className={s.metricRank} data-first={position === 1} aria-label={`${tied ? "Tied for position" : "Position"} ${position}`}>
    {tied ? `T${position}` : position}
  </span>;
}

function Player({ leader }: { leader: Leader }) {
  return <>{leader.playerRef ? <Link href={sgtProfileHref(leader.playerRef)}>{leader.name}</Link> : leader.name}
    {leader.detail && <small className={s.metricDetail}>{leader.detail}</small>}</>;
}

function StatCard({ board, onOpen }: { board: StatBoard; onOpen: (key: StatBoard["key"]) => void }) {
  const Icon = icons[board.key];
  const counts = positionCounts(board.leaders);
  const action = board.coverage === "shots" ? "View all shots" : board.coverage === "preview" ? "View recorded results" : "View all results";

  return <article className={s.competitionCard} data-scoring={scoring(board)}>
    <header className={s.metricCardHeader}>
      <div><p className={s.metricTag}>{board.metric}</p><h3>{board.title}</h3></div>
      <span className={s.metricIcon}><Icon size={22} aria-hidden="true" /></span>
    </header>
    <p className={s.metricScope}>{board.scope}</p>
    {board.leaders.length ? <>
      <ol className={s.prizeLeaders} aria-label={`${board.title} leaders`}>
        {board.leaders.slice(0, 3).map((leader) => <li key={leader.key} data-leader={leader.position === 1}>
          <Rank position={leader.position} tied={(counts.get(leader.position) ?? 0) > 1} />
          <div className={s.metricPlayer}><Player leader={leader} /></div>
          <strong className={s.metricValue}>{leader.value}</strong>
        </li>)}
      </ol>
      <button type="button" className={s.metricAction} aria-haspopup="dialog" aria-label={`${action} for ${board.title} (${board.leaders.length})`} onClick={() => onOpen(board.key)}>
        <span>{action}</span><span className={s.metricCount}>{board.leaders.length}</span><ArrowRight size={17} aria-hidden="true" />
      </button>
    </> : <p className={s.prizePending}>{board.empty}</p>}
  </article>;
}

export default function CglSummerCompetitionStats({ metrics, roundStats, course, tournament, series }: {
  metrics: CompetitionMetric[];
  roundStats: SgtStatCategory[];
  course: string;
  tournament: string;
  series: boolean;
}) {
  const [selected, setSelected] = useState<StatBoard["key"] | null>(null);
  const [search, setSearch] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogHeading = useId();
  const extra: StatBoard[] = roundStats.flatMap((category) => category.key === "drivingAccuracy" || category.key === "greenAccuracy" ? [{
    key: category.key, title: category.label, metric: category.key === "drivingAccuracy" ? "Fairways hit" : "Greens hit",
    scope: `${course} | SGT round statistic`, leaders: statisticLeaders(category), empty: "Waiting for recorded results.",
  }] : []);
  const active = [...metrics, ...extra].find((board) => board.key === selected);
  const hasActive = Boolean(active);
  const shots = active?.coverage === "shots";
  const query = search.trim().toLowerCase();
  const visibleLeaders = active?.leaders.filter((leader) => leader.name.toLowerCase().includes(query) ||
    (shots && leader.detail?.toLowerCase().includes(query))) ?? [];
  const counts = positionCounts(active?.leaders ?? []);
  const sgtUrl = /^[0-9]{1,12}$/.test(tournament) ? `https://simulatorgolftour.com/tournament/${tournament}` : null;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (hasActive && !element.open) element.showModal();
    if (!hasActive && element.open) element.close();
  }, [hasActive]);

  const openList = (key: StatBoard["key"]) => { setSearch(""); setSelected(key); };

  return <section id="competition-stats" className={s.competitionStats} aria-labelledby="competition-stats-title">
    <header className={s.competitionHeader}>
      <div><p>Summer Swing / {series ? "All courses" : course}</p><h2 id="competition-stats-title">{series ? "Competition stats" : "Course stats"}</h2></div>
      <div className={s.competitionLinks}>
        <a href="#live-board">{series ? "Full best-four standings" : "Round leaderboard"} <ArrowUpRight size={16} aria-hidden="true" /></a>
        {sgtUrl && <a href={sgtUrl} target="_blank" rel="noopener noreferrer">Open official SGT results <ArrowUpRight size={16} aria-hidden="true" /></a>}
      </div>
    </header>
    <p className={s.competitionIntro}>{series ? <>
      <strong>Seven courses. Any order.</strong> Your best four scores count for Nett and Gross.
      Every course, including the bonus round, counts for the three skill prizes. Positions are provisional until four rounds are complete.
    </> : <>
      Results for <strong>{course}</strong> only. Round leads are provisional. Distances use metres and centimetres.
    </>}</p>
    <div className={s.competitionGrid}>
      {metrics.map((board) => <StatCard key={board.key} board={board} onOpen={openList} />)}
    </div>
    {series && <a className={s.courseLink} href="#summer-rounds">Explore all rounds and prize stats <ArrowRight size={17} aria-hidden="true" /></a>}
    {extra.length > 0 && <details className={s.competitionExtra}>
      <summary>More recorded stats <span>{course} / not used for prizes</span></summary>
      <div className={s.competitionExtraGrid}>{extra.map((board) => <StatCard key={board.key} board={board} onOpen={openList} />)}</div>
    </details>}

    <dialog ref={dialog} className={s.metricDialog} aria-labelledby={dialogHeading} onClose={() => setSelected(null)}>
      {active && <div className={s.metricDialogBody}>
        <header className={s.metricDialogHeader}>
          <div><p className={s.metricTag}>{active.metric}</p><h3 id={dialogHeading}>{active.title}</h3><p>{active.scope}</p></div>
          <button type="button" className={s.metricClose} aria-label="Close results" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true" /></button>
        </header>
        <div className={s.metricListTools}>
          {shots && <p className={s.metricCoverage}>Every recorded shot ranks by distance, including multiple shots on the same hole.</p>}
          {active.key === "drive" && <p className={s.metricCoverage}>Each golfer keeps their longest recorded drive. Average distance does not count.</p>}
          {active.key === "putt" && <p className={s.metricCoverage}>Add the distance of every putt holed in a completed 18-hole round. Only your best round counts.</p>}
          {active.coverage === "preview" && <p className={s.metricCoverage}>
            CGL has the verified SGT preview for this stat, not the full field.{" "}
            {sgtUrl && <a href={sgtUrl} target="_blank" rel="noopener noreferrer">See the official SGT event <ArrowUpRight size={14} aria-hidden="true" /></a>}
          </p>}
          {(active.leaders.length > 3 || search) && <label className={s.metricSearch}>
            <Search size={19} aria-hidden="true" />
            <input type="search" aria-label={shots ? "Find a shot by player, course or hole" : "Find a player in these results"} placeholder={shots ? "Player, course or hole" : "Find a player"} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>}
          <p className={s.metricResultCount} role="status">{query ? `${visibleLeaders.length} of ` : ""}{active.leaders.length} {shots ? "shot" : "result"}{active.leaders.length === 1 ? "" : "s"}</p>
        </div>
        {visibleLeaders.length ? <div className={s.metricTableWrap}>
          <table className={s.metricTable} aria-label={`${active.title} results`}>
            <thead><tr><th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Result</th></tr></thead>
            <tbody>{visibleLeaders.map((leader) => <tr key={leader.key} data-leader={leader.position === 1}>
              <td><Rank position={leader.position} tied={(counts.get(leader.position) ?? 0) > 1} /></td>
              <th scope="row"><Player leader={leader} /></th>
              <td className={s.metricValue}>{leader.value}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={s.metricNoMatches}>{query ? (shots ? "No shots match that search." : "No players match that search.") : active.empty}</p>}
      </div>}
    </dialog>
  </section>;
}
