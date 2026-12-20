import Link from "next/link";
import { formatSgtToPar, sgtProfileHref, type SgtScoreMode } from "@/lib/cgl-sgt-live";
import { SUMMER_COUNTING_ROUNDS, type summerSeriesSnapshot } from "@/lib/cgl-summer-series";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";
import s from "./CglSgtLive.module.css";

type Standings = ReturnType<typeof summerSeriesSnapshot>["net"];

export default function CglSummerStandings({ rows, mode, courses,prior }: {
  prior?:{captured:string;positions:Record<SgtScoreMode,Record<string,number>>};
  rows: Standings;
  mode: SgtScoreMode;
  courses: Map<string, string>;
}) {
  const method = mode === "net" ? "Nett" : "Gross";
  return <>
    <p className={s.seriesNote}>
      Your four lowest {method.toLowerCase()} scores to par count, in any order. Complete four rounds to qualify for prizes.
      Select a score to see its card.
      {prior&&" Movement since "+new Date(prior.captured).toLocaleString("en-AU",{timeZone:"Australia/Brisbane"})+" AEST."}
    </p>
    {rows.length ? <div className={s.tableWrap}>
      <table className={s.seriesTable} aria-label={method + " overall standings"}>
        <thead><tr>
          <th scope="col">Pos</th>
          <th scope="col"><div className={s.seriesPlayer}><span>Player</span><span>Best four</span></div></th>
          <th scope="col">To par</th>
        </tr></thead>
        <tbody>{rows.map((entry) => (
          <tr key={entry.playerRef} data-leader={entry.position === 1}>
            <td>{entry.position}{prior && prior.positions[mode][entry.playerRef] && <small style={{display:"block"}}>{((n)=>n===0?"=":n>0?"↑"+n:"↓"+(-n))(prior.positions[mode][entry.playerRef]-entry.position)}</small>}</td>
            <th scope="row">
              <div className={s.seriesPlayer}>
                <div>
                  <Link href={sgtProfileHref(entry.playerRef)}>{entry.name}</Link>
                  <small>{entry.qualified ? `${entry.completed} played · Qualified` :
                    `${entry.completed} played · ${SUMMER_COUNTING_ROUNDS - entry.completed} to qualify`}</small>
                </div>
                <div className={s.countingCards}>
                  {entry.counting.map(({ id, value }) => {
                    const round = CGL_SUMMER_SWING_ROUND_IDS.indexOf(id) + 1;
                    const score = formatSgtToPar(value);
                    const course = courses.get(id) || `Round ${round}`;
                    return <Link key={id} prefetch={false} title={course}
                      aria-label={`${entry.name}, ${course}, ${method} ${score} to par. Open scorecard`}
                      href={`/cgl/live?tour=${CGL_SUMMER_SWING_TOUR_ID}&tournament=${id}&view=scorecards&player=${entry.playerRef}#live-board`}>
                      <span>R{round}</span>{score}
                    </Link>;
                  })}
                </div>
              </div>
            </th>
            <td className={s.toPar}>{formatSgtToPar(entry.total)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div> : <p className={s.noData}>No completed scores match this view.</p>}
  </>;
}
