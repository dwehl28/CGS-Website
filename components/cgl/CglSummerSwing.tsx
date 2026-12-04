import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Flag, MapPin } from "lucide-react";
import layout from "@/components/PublicLayout.module.css";
import {
  CGL_SUMMER_SWING_NAME,
  CGL_SUMMER_SWING_STANDINGS,
  CGL_SUMMER_SWING_VERIFIED_WINDOW,
  cglSummerSwingPhase,
  cglSummerSwingRoundLink,
  type SummerSwingSchedule,
} from "@/lib/cgl-summer-swing";
import { sgtExtractRows, sgtFirst, sgtPlayerName } from "@/lib/cgl-sgt-live";
import s from "./CglSummerSwing.module.css";

const club = "https://simulatorgolftour.com/club/CGSBunker";
const hosts = [
  { name: "The Tee Lounge", place: "Logan", artwork: "tee-lounge", width: 237, height: 94, url: "https://www.theteeloungegolf.com/" },
  { name: "Birdies Redland Bay", place: "Redland Bay", artwork: "birdies", width: 223, height: 94, url: "https://birdiesbayside.com.au/" },
  { name: "The Birdie Cage", place: "Nerang", artwork: "birdie-cage", width: 273, height: 103, url: "https://thebirdiecage.com.au/booking-portal/" },
];
const steps = [
  ["Confirm your entry", "Ask your host how to enter the official SGT events."],
  ["Book a simulator", "Book a bay directly with a participating venue."],
  ["Play four or more", "Play up to six solo rounds in any order. Your best four count."],
  ["Follow the scores", "Check the series table, scorecards and stats in the live centre."],
];
const prizes = [
  ["Runner-up", "A$180 CGL voucher"],
  ["Third place", "A$150 credit at your choice of participating simulator"],
  ["Scratch Champion", "Lexus golf polo"],
  ["King of the Tee", "Titleist Pro V1 balls and tees"],
  ["Putting Master", "PuttView system"],
  ["Pin Hunter", "A round at Kooralbyn"],
];
const coursePhotography = {
  "barnbougle dunes": {
    name: "Barnbougle Dunes",
    image: "/cgl/summer-course-barnbougle-dunes.webp",
    landscape: true,
    photographer: "Johnorchard",
    source: "https://commons.wikimedia.org/wiki/File:Barnbougle1018.jpg",
    licence: "4.0",
  },
  "kapalua - plantation course": {
    name: "Kapalua Plantation Course",
    image: "/cgl/summer-course-kapalua-plantation.webp",
    landscape: false,
    photographer: "David Hilgart",
    source: "https://www.flickr.com/photos/35708975@N04/4143435009",
    licence: "2.0",
  },
} as const;

function coursePhoto(name: string | null) {
  const key = name?.trim().toLowerCase();
  return key && Object.hasOwn(coursePhotography, key)
    ? coursePhotography[key as keyof typeof coursePhotography]
    : null;
}

const dates = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });

function displayDate(date: string | null | undefined, fallback: string) {
  return dates.format(Date.parse(date || "") || Date.parse(fallback));
}

export default function CglSummerSwing({ schedule, now }: { schedule: SummerSwingSchedule; now: number }) {
  const start = displayDate(schedule.tour?.start_date, CGL_SUMMER_SWING_VERIFIED_WINDOW.start_date);
  const end = displayDate(schedule.tour?.end_date, CGL_SUMMER_SWING_VERIFIED_WINDOW.end_date);
  const phase = cglSummerSwingPhase(now, schedule.tour);
  const status = phase === "closed" ? "Series complete" : phase === "open" ? "Series in play" : "Opening soon";
  const standings = sgtExtractRows(schedule.tour?.standings_net, ["standings", "results", "rows"]).slice(0, 5);
  const gallery = schedule.rounds.map((round) => ({ round, photo: coursePhoto(round.course_name) }));
  const photoCredits = [...new Set(gallery.flatMap(({ photo }) => photo ? [photo] : []))];

  return (
    <div className={s.page} data-cgl-layout="editorial">
      <section className={s.hero} aria-labelledby="summer-title">
        <Image src="/cgl/cgl-hidden-gems-hero.webp" alt="" fill sizes="100vw" preload className={s.heroImage} />
        <div className={`${layout.wide} ${s.heroInner}`}>
          <p className={s.heroPartner}>The Tee Lounge <b>&times;</b> Crossodog Golf Society</p>
          <div className={s.heroTitle}>
            <p className={s.heroStatus}><i />{status} <span>{start} &ndash; {end} &middot; AEST</span></p>
            <h1 id="summer-title" aria-label={`${CGL_SUMMER_SWING_NAME} Series`}>Summer <em>Swing</em><span>Series</span></h1>
            <p className={s.lede}>Six courses. Four scores. One summer champion.</p>
            <div className={s.actions}>
              <Link href={CGL_SUMMER_SWING_STANDINGS} className={s.primary}>View leaderboards <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href={phase === "closed" ? "#summer-courses" : "#summer-format"} className={s.heroLink}>
                {phase === "closed" ? "Explore the courses" : "How to play"} <ArrowDown size={17} aria-hidden="true" />
              </a>
            </div>
          </div>
          <p className={s.heroFoot}><Flag size={16} aria-hidden="true" /> A multi-venue solo series on GSPro</p>
        </div>
      </section>

      <div className={`${layout.wide} ${s.facts}`} aria-label="Competition at a glance">
        <div><strong>06</strong><span>Individual rounds</span></div>
        <div><strong>04</strong><span>Best scores count</span></div>
        <div><strong>03</strong><span>Host venues</span></div>
        <div><strong>05</strong><span>Championship categories</span></div>
      </div>

      <section id="summer-courses" className={`${layout.wide} ${s.section}`}>
        <div className={layout.intro}>
          <div><p className={s.eyebrow}>01 / The courses</p><h2>Six destinations.<br />Your four best count.</h2></div>
          <p className={layout.reading}>Every course is available from day one. Play them in any order, then open the official round for leaderboards, scorecards and stats.</p>
        </div>
        {gallery.length ? (
          <>
            <ol className={s.gallery}>
              {gallery.map(({ round, photo }, index) => (
                <li key={round.sgt_tournament_id}>
                  <Link className={`${s.round}${photo ? ` ${s.roundWithPhoto}` : ""}${photo && !photo.landscape ? ` ${s.roundPortrait}` : ""}`} href={cglSummerSwingRoundLink(round.sgt_tournament_id)}>
                    {photo ? <span className={s.roundVisual}>
                      <Image src={photo.image} alt="" fill sizes="(max-width: 500px) 92vw, (max-width: 880px) 46vw, 850px" />
                    </span> : <span className={s.roundNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>}
                    <span className={s.roundLabel}>{round.name.replace(/^Round\s+\d+\s*-\s*/i, "") || "Summer Swing"}</span>
                    <span className={s.roundName}><small>Round {index + 1}</small><strong>{round.course_name || "Course to be confirmed in SGT"}</strong></span>
                    <ArrowUpRight className={s.roundArrow} size={23} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
            {photoCredits.length ? <details className={s.photoCredits}>
              <summary>Course photography credits</summary>
              <ul>{photoCredits.map((photo) => <li key={photo.image}>
                {photo.name}: <a href={photo.source}>{photo.photographer}</a>, <a href={`https://creativecommons.org/licenses/by-sa/${photo.licence}/`}>CC BY-SA {photo.licence}</a>. Resized and cropped for display.
              </li>)}</ul>
            </details> : null}
          </>
        ) : <div className={s.empty}><p>The official course list is temporarily unavailable.</p><a href={club}>Check the SGT club <ArrowUpRight size={16} aria-hidden="true" /></a></div>}
      </section>

      <section id="summer-format" className={`${s.section} ${s.format}`}>
        <div className={`${layout.wide} ${s.split}`}>
          <div><p className={s.eyebrow}>02 / How to play</p><h2>Play on<br />your terms.</h2><p>Individual stroke play. All handicaps welcome. Complete at least four rounds to qualify.</p></div>
          <ol className={s.steps}>
            {steps.map(([title, text], index) => <li key={title}><b>{String(index + 1).padStart(2, "0")}</b><div><strong>{title}</strong><p>{text}</p></div></li>)}
          </ol>
        </div>
      </section>

      <section id="summer-hosts" className={`${s.section} ${s.hosts}`}>
        <div className={layout.wide}>
          <div className={layout.intro}>
            <div><p className={s.eyebrow}>03 / Host facilities</p><h2>Three venues.<br />One leaderboard.</h2></div>
            <p>Created with The Tee Lounge. Choose where you play and compete across all three participating facilities.</p>
          </div>
          <ul className={s.hostGrid}>
            {hosts.map((host) => <li key={host.name}>
              <Image src={`/cgl/summer-swing-${host.artwork}.webp`} width={host.width} height={host.height} alt="" className={s.hostLogo} />
              <h3>{host.name}</h3><p><MapPin size={16} aria-hidden="true" />{host.place}</p>
              <a href={host.url} aria-label={`Book with ${host.name}`}>Book with venue <ArrowUpRight size={17} aria-hidden="true" /></a>
            </li>)}
          </ul>
          <p className={s.finePrint}>Simulator bookings and applicable venue charges are managed independently by each host facility.</p>
        </div>
      </section>

      <section className={`${layout.wide} ${s.section}`} aria-labelledby="summer-prizes">
        <div className={layout.intro}>
          <div><p className={s.eyebrow}>04 / The prize table</p><h2 id="summer-prizes">More ways to win.</h2></div>
          <p>Chase the overall podium, go for scratch honours or make your mark from tee to green.</p>
        </div>
        <div className={s.prizeFeature}>
          <div><p className={s.eyebrow}>Overall champion</p><h3>Odyssey<br />TRTL putter</h3><p>Valued at <strong>A$650</strong></p></div>
          <Image src="/cgl/summer-swing-putter.webp" width={490} height={289} sizes="(max-width: 700px) 90vw, (max-width: 1600px) 55vw, 845px" alt="Green and white Odyssey TRTL putter from the Summer Swing prize artwork" />
        </div>
        <dl className={s.prizeList}>{prizes.map(([title, prize]) => <div key={title}><dt>{title}</dt><dd>{prize}</dd></div>)}</dl>
        <p className={s.finePrint}>Prizes and redemption are subject to event terms. <a href="/cgl/summer-swing-prizes.png">View original prize poster <ArrowUpRight size={15} aria-hidden="true" /></a></p>
      </section>

      <section className={`${s.section} ${s.results}`} aria-labelledby="summer-results">
        <div className={`${layout.wide} ${s.split}`}>
          <div><p className={s.eyebrow}>05 / Official standings</p><h2 id="summer-results">See who&apos;s<br />setting the pace.</h2><p>Follow the handicap and scratch championships, plus closest to the pin, average driving distance and total putting distance.</p>
            <Link href={CGL_SUMMER_SWING_STANDINGS} className={s.resultLink}>Open the live centre <ArrowRight size={18} aria-hidden="true" /></Link>
          </div>
          <div className={s.resultsTable}>
            <h3>Overall championship <span>SGT</span></h3>
            {standings.length ? <table>
              <thead><tr><th scope="col">Pos</th><th scope="col">Player / team</th><th scope="col">Points</th></tr></thead>
              <tbody>{standings.map((entry, i) => <tr key={`${sgtPlayerName(entry)}-${i}`}><td>{String(sgtFirst(entry, ["position", "pos", "rank"], i + 1))}</td><td>{sgtPlayerName(entry)}</td><td>{String(sgtFirst(entry, ["points", "pts", "total_points"], "-"))}</td></tr>)}</tbody>
            </table> : <p>{phase === "upcoming" ? "Standings will appear once SGT publishes results." : "No series standings are available from SGT yet."}</p>}
          </div>
        </div>
      </section>

      <section className={`${s.section} ${s.close}`} aria-labelledby="summer-next">
        <div className={`${layout.wide} ${s.split}`}>
          <div><p className={s.eyebrow}>Next on the tee / February 2027</p><h2 id="summer-next">Season 1.<br />Hidden Gems Tour.</h2></div>
          <div><p>Qualifying from 8 February. Explore how to enter the inaugural CGL championship.</p><div className={s.actions}>
            <Link href="/cgl/memberships" className={s.primary}>View memberships <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link href="/cgl/season-1" className={s.heroLink}>Explore Season 1 <ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div></div>
        </div>
      </section>
    </div>
  );
}
