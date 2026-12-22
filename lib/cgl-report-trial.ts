import { renderRoundReport } from "./cgl-performance-email";
import { type Candidate } from "./cgl-performance-queue";
import { sgtPlayerRef, sgtRow, sgtRows, type SgtRow } from "./cgl-sgt-live";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";

// All targeting comes from a server-side, time-limited grant, never request data.
export function trialMessage(
  grant: SgtRow, playerRef: string, username: string,
  {events,roundList}: { events:SgtRow[]; roundList:Candidate[] }, now:number,
) {
  if (grant.username !== username || grant.playerRef !== playerRef ||
      !CGL_SUMMER_SWING_ROUND_IDS.includes(String(grant.event)) ||
      !/^c_[\w-]{24}$/.test(String(grant.cardRef))) return null;
  const matching = events.filter(e => String(e.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID &&
    String(e.sgt_tournament_id) === grant.event);
  if (matching.length !== 1) return null;
  const event = matching[0], check = sgtRow(event.score_check);
  const age = now - Date.parse(String(check.fetched));
  if (check.state === "failed" || !(age >= -60_000 && age <= 65*60_000)) return null;
  const registrations = sgtRows(event.registrations).filter(r => sgtPlayerRef(r) === playerRef);
  if (registrations.length !== 1 || !/^(completed|finished)$/i.test(String(registrations[0].status))) return null;
  const candidates = roundList.filter(c => !c.week && c.logical === grant.event && c.report.parts[0]?.ref === playerRef);
  if (candidates.length !== 1) return null;
  const {report} = candidates[0], card = report.parts[0];
  if (report.parts.length !== 1 || card.tour !== CGL_SUMMER_SWING_TOUR_ID ||
      card.event !== grant.event || card.card !== grant.cardRef || card.holes.length !== 18 ||
      card.holes.some((h,i) => h.hole !== i+1) || report.total.gross !== grant.gross ||
      report.total.net !== grant.nett || card.name !== username) return null;
  return renderRoundReport(report,null,undefined,"original",username);
}
