import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, Flag, MapPin, Trophy } from "lucide-react";
import CglSeasonLaunchPromo from "./CglSeasonLaunchPromo";
import {
  CGL_SUMMER_SWING_NAME,
  CGL_SUMMER_SWING_STANDINGS,
  cglSummerSwingPhase,
  cglSummerSwingRoundLink,
  type SummerSwingSchedule,
} from "@/lib/cgl-summer-swing";
import s from "./CglSummerSwing.module.css";

const club = "https://simulatorgolftour.com/club/CGSBunker";
const hosts = [
  { name: "The Tee Lounge", place: "Logan", url: "https://www.theteeloungegolf.com/" },
  { name: "Birdies Redland Bay", place: "Redland Bay", url: "https://birdiesbayside.com.au/" },
  { name: "The Birdie Cage", place: "Nerang", url: "https://thebirdiecage.com.au/booking-portal/" },
];
const categories = ["Overall (handicap)", "Scratch", "Closest to the pin", "Average driving distance", "Total putting distance"];
const dates = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });

function formatWindow(start: string | null | undefined, end: string | null | undefined) {
  return start && end && Number.isFinite(Date.parse(start)) && Number.isFinite(Date.parse(end))
    ? `${dates.format(Date.parse(start))} - ${dates.format(Date.parse(end))}`
    : null;
}

export default function CglSummerSwing({ schedule, now }: { schedule: SummerSwingSchedule; now: number }) {
  const window = formatWindow(schedule.tour?.start_date, schedule.tour?.end_date);
  const phase = cglSummerSwingPhase(now, schedule.tour);
  const status = phase === "closed" ? "Series complete" : !window ? "SGT schedule pending" : phase === "open" ? "Series in play" : "Opening soon";

  return (
    <div className={s.page}>
      <section className={s.hero} aria-labelledby="summer-title">
        <Image src="/cgl/cgl-hidden-gems-hero.webp" alt="" fill sizes="100vw" preload className={s.heroImage} />
        <div className={s.heroContent}>
          <p className={s.eyebrow}>The Tee Lounge x Crossodog Golf Society</p>
          <h1 id="summer-title" aria-label={CGL_SUMMER_SWING_NAME}>Summer <em>Swing</em><span>Series</span></h1>
          <p className={s.tagline}>Your summer. Your schedule.</p>
          <p className={s.lede}>Six solo rounds across three host venues. Play in any order and let your best four count.</p>
          <div className={s.actions}>
            <Link href={CGL_SUMMER_SWING_STANDINGS} className={s.primary}>Series leaderboards <ArrowRight size={18} aria-hidden="true" /></Link>
            <a href={phase === "closed" ? "#summer-courses" : "#summer-hosts"} className={s.secondary}>
              {phase === "closed" ? "View the courses" : "Find a host venue"}
            </a>
          </div>
        </div>
        <div className={s.heroRail}>
          <aside className={s.eventPass} aria-label="Summer Swing playing window">
            <span className={s.passStatus}>{status}</span>
            <CalendarDays size={25} aria-hidden="true" />
            <p className={s.passDate}>{window ?? "Check SGT"}</p>
            <p>{window ? "Official playing window from SGT" : "The synced schedule is temporarily unavailable."}</p>
            <a href={club}>Open the SGT club <ArrowUpRight size={15} aria-hidden="true" /></a>
          </aside>
          <CglSeasonLaunchPromo now={now} />
        </div>
      </section>
      <div className={s.factStrip} aria-label="Competition format">
        <div><strong>06</strong><span>Individual rounds</span></div>
        <div><strong>04</strong><span>Best scores count</span></div>
        <div><strong>03</strong><span>Host venues</span></div>
        <div><strong>05</strong><span>Championship categories</span></div>
      </div>
      <section id="summer-courses" className={s.section}>
        <div className={s.sectionHeading}>
          <div><p className={s.eyebrow}>01 / The course list</p><h2>Build your best four.</h2></div>
          <p>Official pairings from SGT. Choose a course to see the round leaderboard, scorecards and stats.</p>
        </div>
        {schedule.rounds.length ? (
          <ol className={s.roundGrid}>
            {schedule.rounds.map((round, index) => (
              <li key={round.sgt_tournament_id}>
                <Link className={s.roundCard} href={cglSummerSwingRoundLink(round.sgt_tournament_id)}>
                  <span className={s.roundNumber}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={s.roundCopy}>
                    <small>{round.name.replace(/^Round\s+\d+\s*-\s*/i, "")}</small>
                    <strong>{round.course_name || "Course to be confirmed in SGT"}</strong>
                  </span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        ) : <p className={s.fallback}>Courses will appear once the SGT schedule is available. <a href={club}>Check the club in SGT</a>.</p>}
      </section>
      <section id="summer-hosts" className={s.section}>
        <div className={s.sectionHeading}>
          <div><p className={s.eyebrow}>02 / Book and play</p><h2>Pick your home bay.</h2></div>
          <p>Book directly with a venue and ask how to enter Summer Swing. Venue rates and access rules may vary.</p>
        </div>
        <div className={s.hostGrid}>
          {hosts.map((host) => (
            <a href={host.url} key={host.name} className={s.hostCard}>
              <MapPin size={20} aria-hidden="true" />
              <div><strong>{host.name}</strong><span>{host.place}</span></div>
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ))}
        </div>
        <ol className={s.steps}>
          <li><b>01</b><span><strong>Confirm entry</strong>Check your SGT registration with your host.</span></li>
          <li><b>02</b><span><strong>Book a bay</strong>Arrange the session directly with the venue.</span></li>
          <li><b>03</b><span><strong>Play four or more</strong>Play the SGT events in any order during the series.</span></li>
          <li><b>04</b><span><strong>Track the results</strong>Follow the official leaderboards as scores come in.</span></li>
        </ol>
      </section>
      <section className={`${s.section} ${s.prizeSection}`} aria-labelledby="summer-prizes">
        <div>
          <p className={s.eyebrow}>03 / Play for the prizes</p>
          <h2 id="summer-prizes">More ways<br />to win.</h2>
          <p>The overall champion takes home an Odyssey TRTL putter valued at $650. There are five championship categories to follow.</p>
          <ul className={s.categories}>{categories.map((label) => <li key={label}><Trophy size={16} aria-hidden="true" />{label}</li>)}</ul>
          <p className={s.terms}>Prizes and redemption are subject to the event terms.</p>
        </div>
        <a href="/cgl/summer-swing-prizes.png" className={s.poster} aria-label="Open the full Summer Swing prize poster">
          <Image src="/cgl/summer-swing-prizes.png" width={1122} height={1402} sizes="(max-width: 720px) 90vw, 380px" alt="Summer Swing prize poster with overall, scratch, driving, putting and closest-to-pin awards" />
        </a>
      </section>
      <aside className={s.seasonLink}>
        <Flag size={24} aria-hidden="true" /><span><strong>Next on the tee</strong> Season 1: Hidden Gems Tour</span>
        <Link href="/cgl/season-1">Explore Season 1 <ArrowRight size={16} aria-hidden="true" /></Link>
      </aside>
    </div>
  );
}
