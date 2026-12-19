import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Flag, MapPin } from "lucide-react";
import layout from "@/components/PublicLayout.module.css";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";
import { CGL_CHAMPIONSHIP_SGT_URL } from "@/lib/cgl-season-one";
import {
  CGL_SUMMER_SWING_NAME,
  CGL_SUMMER_SWING_STANDINGS,
  CGL_SUMMER_SWING_COMPETITION_STATS,
  CGL_SUMMER_SWING_BONUS_ID,
  CGL_SUMMER_SWING_ROUND_IDS,
  CGL_SUMMER_SWING_HOSTS,
  CGL_SUMMER_SWING_VERIFIED_WINDOW,
  CGL_SUMMER_SWING_TOUR_ID,
  cglBrisbaneDay,
  cglSgtEventIsCurrent,
  cglSummerSwingPhase,
  cglSummerSwingRoundLink,
  summerSwingCourses,
  type SummerSwingSchedule,
} from "@/lib/cgl-summer-swing";
import { CglSgtSearchForm, CglSummerSwingTopFive } from "./CglSgtPlayerExperience";
import s from "./CglSummerSwing.module.css";

const club = "https://simulatorgolftour.com/club/CGSBunker";
const hosts = CGL_SUMMER_SWING_HOSTS;
const steps = [
  ["Confirm your entry", "Ask your host how to enter the official SGT events."],
  ["Book a simulator", "Book a bay directly with a participating venue."],
  ["Play four or more", "Play up to seven solo rounds in any order, including DPC Pebble. Your best four count."],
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

async function courseGallery(schedule: SummerSwingSchedule) {
  const scheduled = summerSwingCourses(schedule.rounds);
  if (scheduled.length === CGL_SUMMER_SWING_ROUND_IDS.length) return scheduled;

  // Use the same cached feed as the top five if the lightweight schedule is incomplete.
  const snapshot = await getSharedSgtSnapshot().catch(() => null);
  const text = (value: unknown) => typeof value === "string" ? value : null;
  const fallback = summerSwingCourses(snapshot?.sgt.tournaments ?? []).map(({ id, event }) => ({
    sgt_tournament_id: Number(id), sgt_tour_id: Number(CGL_SUMMER_SWING_TOUR_ID),
    name: text(event.name) ?? "Summer Swing", course_name: text(event.course_name),
    start_date: text(event.start_date), end_date: text(event.end_date), status: text(event.status),
  }));
  return summerSwingCourses([...schedule.rounds, ...fallback]);
}

export default async function CglSummerSwing({ schedule, now }: { schedule: SummerSwingSchedule; now: number }) {
  const start = displayDate(schedule.tour?.start_date, CGL_SUMMER_SWING_VERIFIED_WINDOW.start_date);
  const end = displayDate(schedule.tour?.end_date, CGL_SUMMER_SWING_VERIFIED_WINDOW.end_date);
  const phase = cglSummerSwingPhase(now, schedule.tour);
  const courses = await courseGallery(schedule);
  const inPlay = courses.some(({ event }) => cglSgtEventIsCurrent(event, cglBrisbaneDay(now)));
  const status = phase === "closed" ? "Playing window closed" : phase === "upcoming" ? "Opening soon" : inPlay ? "Series in play" : "Check SGT for status";
  const officialFourth = courses.find(({ number }) => number === 4)?.event;
  const gallery = courses.map(({ event: round, number }) =>
    ({ round, number, photo: coursePhoto(round.course_name) }));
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
            <p className={s.lede}>Play any course, in any order. Your best four scores count.</p>
            <div className={s.actions}>
              <Link href={CGL_SUMMER_SWING_STANDINGS} className={s.primary}>Overall standings <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href={CGL_SUMMER_SWING_COMPETITION_STATS} className={s.heroLink}>Competition stats <ArrowUpRight size={16} aria-hidden="true" /></Link>
              <a href="#summer-results" className={s.heroLink}>Find my result</a>
              <a href={phase === "closed" ? "#summer-courses" : "#summer-format"} className={s.heroLink}>
                {phase === "closed" ? "Explore the courses" : "How to play"} <ArrowDown size={17} aria-hidden="true" />
              </a>
            </div>
          </div>
          <p className={s.heroFoot}><Flag size={16} aria-hidden="true" /> A multi-venue solo series on GSPro</p>
        </div>
      </section>

      <div className={`${layout.wide} ${s.facts}`} aria-label="Competition at a glance">
        <div><strong>07</strong><span>Individual rounds</span></div>
        <div><strong>04</strong><span>Best scores count</span></div>
        <div><strong>{String(hosts.length).padStart(2, "0")}</strong><span>Host venues</span></div>
        <div><strong>05</strong><span>Championship categories</span></div>
      </div>

      <section className={`${s.results} ${s.playerResults}`} aria-labelledby="summer-results">
        <div className={`${layout.wide} ${s.split}`}>
          <div><p className={s.eyebrow}>Player centre / Official SGT data</p><h2 id="summer-results">Find your result.</h2><p>See your overall position, the four scores that count and your individual SGT scorecards.</p>
            <CglSgtSearchForm tour={CGL_SUMMER_SWING_TOUR_ID} />
          </div>
          <Suspense fallback={<p role="status">Checking official standings...</p>}><CglSummerSwingTopFive /></Suspense>
        </div>
      </section>

      <section id="summer-courses" className={`${layout.wide} ${s.section}`}>
        <div className={layout.intro}>
          <div><p className={s.eyebrow}>01 / The courses</p><h2>Seven destinations.<br />Your four best count.</h2></div>
          <p className={layout.reading}>Play any time during the series. The round numbers identify courses, not weeks. DPC Pebble counts just like the other six. Choose a course for its leaderboard, scorecards and stats.</p>
        </div>
        {officialFourth?.course_name ? <p className={s.scheduleNote}><strong>Official SGT draw:</strong> Round 4 is {officialFourth.course_name}. The series closes {end} (Brisbane time). Use the SGT listing if earlier promotional artwork differs.</p> : null}
        {gallery.length ? (
          <>
            <ol className={s.gallery}>
              {gallery.map(({ round, photo, number }) => {
                const bonus = String(round.sgt_tournament_id) === CGL_SUMMER_SWING_BONUS_ID;
                return (
                <li key={round.sgt_tournament_id}>
                  <Link className={`${s.round}${photo ? ` ${s.roundWithPhoto}` : ""}${photo && !photo.landscape ? ` ${s.roundPortrait}` : ""}`} href={cglSummerSwingRoundLink(round.sgt_tournament_id)}>
                    {photo ? <span className={s.roundVisual}>
                      <Image src={photo.image} alt="" fill sizes="(max-width: 500px) 92vw, (max-width: 880px) 46vw, 850px" />
                    </span> : <span className={s.roundNumber} aria-hidden="true">{String(number).padStart(2, "0")}</span>}
                    <span className={s.roundLabel}>{round.name.replace(/^(?:Round\s+\d+|Bonus Round)\s*-\s*/i, "") || "Summer Swing"}</span>
                    <span className={s.roundName}><small>{bonus ? "Round 7 | Counts toward the series" : `Round ${number}`}</small><strong>{round.course_name || "Course to be confirmed in SGT"}</strong></span>
                    <ArrowUpRight className={s.roundArrow} size={23} aria-hidden="true" />
                  </Link>
                </li>
                );
              })}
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
            <div><p className={s.eyebrow}>03 / Host facilities</p><h2>Four venues.<br />One leaderboard.</h2></div>
            <p>Created with The Tee Lounge. Choose where you play and compete across all four participating facilities.</p>
          </div>
          <ul className={s.hostGrid}>
            {hosts.map((host) => <li key={host.name}>
              <Image src={`/cgl/summer-swing-${host.artwork}.webp`} width={host.width} height={host.height} alt="" className={s.hostLogo} />
              <h3>{host.name}</h3><p><MapPin size={16} aria-hidden="true" />{host.place}</p>
              {host.address && <small>{host.address}. Ask the studio about event access before booking.</small>}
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
        <Link href={CGL_SUMMER_SWING_COMPETITION_STATS} className={s.resultLink}>See competition stats <ArrowUpRight size={15} aria-hidden="true" /></Link>
        <p className={s.finePrint}>Prizes and redemption are subject to event terms. <a href="/cgl/summer-swing-prizes.png">View original prize poster <ArrowUpRight size={15} aria-hidden="true" /></a></p>
      </section>

      <section className={`${s.section} ${s.close}`} aria-labelledby="summer-next">
        <div className={`${layout.wide} ${s.split}`}>
          <div><p className={s.eyebrow}>Next on the tee / February 2027</p><h2 id="summer-next">Season 1.<br />Hidden Gems Tour.</h2></div>
          <div><p>Season 1 is now listed on SGT. Qualifying starts 8 February 2027, with championship play from 1 March.</p><div className={s.actions}>
            <Link href="/cgl/memberships" className={s.primary}>View memberships <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link href="/cgl/season-1" className={s.heroLink}>Explore Season 1 <ArrowUpRight size={17} aria-hidden="true" /></Link>
            <a href={CGL_CHAMPIONSHIP_SGT_URL} className={s.heroLink} target="_blank" rel="noreferrer">View tour on SGT <ArrowUpRight size={17} aria-hidden="true" /></a>
          </div></div>
        </div>
      </section>
    </div>
  );
}
