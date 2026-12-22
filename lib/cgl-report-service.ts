import { sgtCardRound, sgtPlayerName, sgtProviderUserId, sgtRows, type SgtRow } from "./cgl-sgt-live";
import { summerVerifiedCard } from "./cgl-summer-series";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import type { Card } from "./cgl-performance";

const norm = (v:unknown) => String(v??"").trim().toLowerCase();

export function serviceEnabled(tour:string, mode:string|undefined) {
  return mode==="summer_service" && tour===CGL_SUMMER_SWING_TOUR_ID;
}

export function serviceAccess(contact:SgtRow|null, service:boolean) {
  if(!contact || contact.disabled_at) return null;
  if(contact.opted_at) return String(contact.opted_at);
  // Never manufacture an opt-in: a service report uses the registration date.
  return service && contact.service_enabled===true ? String(contact.entered_at) : null;
}

export function matchesClubOwner(members:unknown, owner:{id:string;name:string;email:string}) {
  const rows=sgtRows(members).filter(m=>sgtProviderUserId(m)===owner.id || norm(m.user_email)===owner.email ||
    norm(sgtPlayerName(m))===norm(owner.name));
  if(!rows.length) return "absent";
  const m=rows[0];
  return rows.length===1 && sgtProviderUserId(m)===owner.id && norm(m.user_email)===owner.email &&
    norm(sgtPlayerName(m))===norm(owner.name) && ["true","1"].includes(String(m.user_active)) ? "verified" : "conflict";
}

// Verify the raw SGT row too: an older cached public snapshot may look complete
// while the source has already been corrected, withdrawn or replaced.
export function serviceEntry(card:Card, event:SgtRow, owner:{id:string;name:string},
  cardRef:(source:string)=>string|null) {
  if(card.tour!==CGL_SUMMER_SWING_TOUR_ID || !CGL_SUMMER_SWING_ROUND_IDS.includes(card.event) ||
    String(event.sgt_tournament_id)!==card.event || norm(owner.name)!==norm(card.name) ||
    card.holes.length!==18 || !card.completionObservedAt) return null;
  const regs=sgtRows(event.registrations).filter(r=>sgtProviderUserId(r)===owner.id);
  const rows=sgtRows(event.scorecards).filter(r=>sgtProviderUserId(r)===owner.id);
  if(regs.length!==1 || rows.length!==1 || !/^(completed|finished)$/i.test(String(regs[0].status)) ||
    norm(sgtPlayerName(regs[0]))!==norm(owner.name)) return null;
  const row=rows[0], score=summerVerifiedCard(row,18);
  if(!score || card.round!==sgtCardRound(row) || norm(sgtPlayerName(row))!==norm(owner.name) ||
    /^(true|1)$/i.test(String(row.Kicked)) || row.replay===true || row.test===true ||
    cardRef(String(row.tournamentScorecardId??row.scorecard_id??""))!==card.card ||
    card.holes.some((h,i)=>h.hole!==i+1 || !score.holes.some(p=>p.hole===h.hole && p.gross===h.gross && p.net===h.net && p.par===h.par))) return null;
  const date=String(regs[0].registration_date);
  const entry=/^\d{4}-\d\d-\d\d$/.test(date) ? date+"T00:00:00+10:00" : date;
  if(!/(Z|[+-]\d\d:\d\d)$/.test(entry) || !(Date.parse(entry)<=Date.parse(card.completionObservedAt))) return null;
  return new Date(entry).toISOString();
}
