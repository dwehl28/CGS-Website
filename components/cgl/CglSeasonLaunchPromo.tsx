import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CGL_CHAMPIONSHIP_SGT_URL, CGL_SEASON_ONE_PLAN, formatCglPlanDate } from "@/lib/cgl-season-one";
import s from "./CglSeasonLaunchPromo.module.css";

export default function CglSeasonLaunchPromo({ now }: { now: number }) {
  const opening = CGL_SEASON_ONE_PLAN.qualificationStartDate;
  if (now >= Date.parse(`${opening}T00:00:00+10:00`)) return null;

  return (
    <aside className={s.promo} aria-label="CGL Season 1 launch">
      <div className={s.masthead}>
        <Image src="/cgl/cgl-logo-official.jpg" width={96} height={41} alt="Crossodog Golf League" />
        <span>Now listed<br />on SGT</span>
      </div>
      <h2>CGL Season 1</h2>
      <p>Hidden Gems Tour. Qualifying from <strong>{formatCglPlanDate(opening, true)}</strong>.</p>
      <div className={s.links}>
        <Link className={s.membership} href="/cgl/memberships">View memberships <ArrowRight size={16} aria-hidden="true" /></Link>
        <Link className={s.calendar} href="/cgl/calendar">Season dates</Link>
        <a className={s.calendar} href={CGL_CHAMPIONSHIP_SGT_URL} target="_blank" rel="noreferrer">View SGT tour</a>
      </div>
    </aside>
  );
}
