import Link from "next/link";
import { ArrowUpRight, CircleDot, Flag, Gauge, Target, Trophy } from "lucide-react";
import { sgtProfileHref, formatSgtStatValue, type SgtStatCategory } from "@/lib/cgl-sgt-live";
import type { CompetitionMetric } from "@/lib/cgl-summer-competition";
import s from "./CglSgtLive.module.css";

const icons = { nett: Trophy, scratch: Gauge, pin: Target, drive: Flag, putt: CircleDot };

export default function CglSummerCompetitionStats({ metrics, roundStats, course, onShowRound }: {
  metrics: CompetitionMetric[];
  roundStats: SgtStatCategory[];
  course: string;
  onShowRound: () => void;
}) {
  const extra = roundStats.filter(({ key }) => key === "drivingDistance" || key === "feetPuttsMade");
  return <section id="competition-stats" className={s.competitionStats} aria-labelledby="competition-stats-title">
    <header className={s.competitionHeader}>
      <div><p>Summer Swing / The prize race</p><h2 id="competition-stats-title">Competition stats</h2></div>
      <a href="#live-board" onClick={onShowRound}>See round leaderboard <ArrowUpRight size={16} aria-hidden="true" /></a>
    </header>
    <p className={s.competitionIntro}>Follow the five prize categories. Round leaders are provisional, not series winners. The best four of six rounds count towards the championship; four completed rounds are required to qualify.</p>
    <div className={s.competitionGrid}>
      {metrics.map((item) => {
        const Icon = icons[item.key];
        return <article className={s.competitionCard} key={item.key} data-scoring={item.key === "nett" || item.key === "scratch"}>
          <p className={s.metricTag}><Icon size={17} aria-hidden="true" />{item.metric}</p>
          <h3>{item.title}</h3><p className={s.metricScope}>{item.scope}</p>
          {item.leaders.length ? <ol className={s.prizeLeaders}>
            {item.leaders.slice(0, 3).map((leader) => <li key={leader.key}>
              <span>{leader.position}</span>
              {leader.playerRef ? <Link href={sgtProfileHref(leader.playerRef)}>{leader.name}</Link> : <span>{leader.name}</span>}
              <b>{leader.value}</b>
            </li>)}
          </ol> : <p className={s.prizePending}>{item.empty}</p>}
        </article>;
      })}
    </div>
    {extra.length > 0 && <details className={s.competitionExtra}>
      <summary>More recorded stats <span>{course} / not used as prize substitutes</span></summary>
      <div className={s.competitionExtraGrid}>{extra.map((category) => <article key={category.key}>
        <h3>{category.label}</h3>
        <ol className={s.prizeLeaders}>{category.entries.slice(0, 3).map((entry, index) => <li key={entry.playerRef ?? index}>
          <span>{index + 1}</span>
          {entry.playerRef ? <Link href={sgtProfileHref(entry.playerRef)}>{entry.name}</Link> : <span>{entry.name}</span>}
          <b>{formatSgtStatValue(entry.value, category)}</b>
        </li>)}</ol>
      </article>)}</div>
    </details>}
  </section>;
}
