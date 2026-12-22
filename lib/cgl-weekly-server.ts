import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { getSupabaseAdmin } from "./supabase-admin";
import { getSharedSgtSnapshot } from "./cgl-sgt-snapshot";
import { sgtPublicIdentity } from "./cgl-sgt-public";
import { getSgtPublicEventStats } from "./cgl-sgt-event-stats-server";
import { CGL_SUMMER_SWING_CLUB, CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_HOSTS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { isCglReminderAddress } from "./cgl-round-email";
import { sgtNumber, sgtProviderUserId, sgtRow, sgtRows } from "./cgl-sgt-live";
import { weeklyEmail, weeklyGuestSetupEvidence, weeklySetupEvidence, weeklySetupId } from "./cgl-weekly-identity";
import { getCglRoundEmailConfig } from "./cgl-round-email-delivery";
import { getSummerSwingRecapAudience } from "./cgl-summer-swing-email";
import {
  buildWeeklySnapshot, CGL_WEEKLY_COMPETITION, weeklyInstant, weeklyFreshness, weeklyIssue, weeklyOptions, weeklyPlayerReport,
  withinWeeklySendWindow, type WeeklyOptions, type WeeklyPrivateDetails, type WeeklySnapshot,
} from "./cgl-weekly";
import { renderCglWeekly } from "./cgl-weekly-template";
import { getSummerSwingEmailTestConfig, submitCglOneRecipientEmail } from "./cgl-summer-swing-email-test";

const db = getSupabaseAdmin;
const readOnly = { enabled: false, options: weeklyOptions(null), installed: false };
const normalize = weeklyEmail;
const refPattern = /^p_[A-Za-z0-9_-]{24}$/;
const retryableRejections = ["resend_400","resend_401","resend_403","resend_422","resend_429"];

export function configuredWeeklyTest(authorization?: string | null) {
  const stored = process.env.CGL_WEEKLY_TEST_GRANT;
  if (!stored) return null;
  try {
    const grant = JSON.parse(stored) as { secret?: unknown };
    // With no explicit bearer, callers must already be authorised league super admins.
    const token = authorization === undefined && typeof grant.secret === "string" ? `Bearer ${grant.secret}` : authorization;
    return getSummerSwingEmailTestConfig(token ?? null, {...process.env,CGL_ROUND_EMAIL_TEST_GRANT:stored});
  } catch { return null; }
}

function isSnapshot(value: unknown): value is WeeklySnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as WeeklySnapshot;
  return !!candidate.issue && typeof candidate.captured === "string" &&
    Array.isArray(candidate.players) && Array.isArray(candidate.cards) && candidate.courses?.length === CGL_SUMMER_SWING_ROUND_IDS.length;
}

export async function getCglWeeklySettings() {
  const result = await db().from("cgl_weekly_config").select("enabled,settings").eq("competition", CGL_WEEKLY_COMPETITION).maybeSingle();
  if (result.error || !result.data) return result.error ? readOnly : {...readOnly, installed: true};
  return { enabled: result.data.enabled === true, options: weeklyOptions(result.data.settings), installed: true };
}

export async function writeCglWeeklySettings(actor: string, options: WeeklyOptions, enabled: boolean) {
  const result = await db().from("cgl_weekly_config").upsert({ competition: CGL_WEEKLY_COMPETITION,
    settings: options, enabled, updated_by: actor, updated_at: new Date().toISOString() });
  if (result.error) throw new Error("Weekly email settings were not saved.");
}

async function readWeeklySnapshot(week: string) {
  const result = await db().from("cgl_weekly_snapshots").select("payload")
    .eq("competition", CGL_WEEKLY_COMPETITION).eq("week_start", week).maybeSingle();
  return isSnapshot(result.data?.payload) ? result.data.payload : null;
}

async function findWeeklyBaseline(week: string) {
  const start = Date.parse(week);
  if (!Number.isFinite(start)) return null;
  return readWeeklySnapshot(new Date(start - 7 * 86_400_000).toISOString().slice(0,10));
}

export async function getCglWeeklyEdition(options: WeeklyOptions, requested?: string, now = Date.now()) {
  if (requested && !/^\d{4}-\d{2}-\d{2}$/.test(requested)) return null;
  if (requested) {
    const stored = await readWeeklySnapshot(requested);
    if (stored) return { snapshot: stored, archived: true, previous: await findWeeklyBaseline(stored.issue.start) };
  }
  const feed = (await getSharedSgtSnapshot()).sgt;
  const tour = feed.tours.find((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const issue = tour && weeklyIssue(tour, now, options);
  if (!issue || (requested && requested !== issue.start)) return null;
  const existing = await readWeeklySnapshot(issue.start);
  if (existing) return { snapshot: existing, archived: true, previous: await findWeeklyBaseline(issue.start) };
  const configuredEvents = CGL_SUMMER_SWING_ROUND_IDS;
  const populated = configuredEvents.filter((id) => feed.tournaments.some((event) => String(event.sgt_tournament_id) === id && sgtRows(event.scorecards).length));
  const [prizes, previous, rawTour, rawEvents] = await Promise.all([
    Promise.all(populated.map(async (id) => [id, await getSgtPublicEventStats(id)] as const)),
    findWeeklyBaseline(issue.start),
    db().from("cgl_sgt_tours").select("raw").eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", CGL_SUMMER_SWING_TOUR_ID).maybeSingle(),
    db().from("cgl_sgt_tournaments").select("sgt_tournament_id,raw").eq("club_slug", CGL_SUMMER_SWING_CLUB).in("sgt_tournament_id", configuredEvents),
  ]);
  const deadline = (raw: unknown) => {
    const row = sgtRow(raw);
    const instants = [...new Set(["closes_at", "closesAt", "end_date", "endDate", "enddate"].map((key) => weeklyInstant(row[key])).filter(Boolean))];
    return instants.length === 1 ? instants[0] : null;
  };
  const snapshot = buildWeeklySnapshot(feed, now, options, requested, Object.fromEntries(prizes), {
    closesAt: deadline(rawTour.data?.raw),
    eventCloses: Object.fromEntries((rawEvents.data ?? []).map((row) => [String(row.sgt_tournament_id), deadline(row.raw)])),
    observations: Object.assign({}, ...(rawEvents.data ?? []).map((row) => sgtRow(sgtRow(row.raw).cgl_weekly_first_observed))),
  });
  return snapshot ? { snapshot, archived: false, previous } : null;
}

type WeeklyContact = {
  ref: string; email: string; username: string; rosterEmail: string; setupId: string | null;
  setupConflict: boolean; guestSetupVerified: boolean; tourCustomHandicap?: number; tourHandicapIndex?: number;
};
type WeeklyPrivateResolution = { verified?: WeeklyPrivateDetails; confirmedMember?: boolean; suppress: boolean; issues: string[] };

const sourceHandicap = (value: unknown) => {
  const n = sgtNumber(value);
  return n !== null && n >= -20 && n <= 54 ? n : undefined;
};

export async function getWeeklyContacts(): Promise<{ registered: number; contacts: WeeklyContact[] }> {
  const client = db();
  const [tour, events, club] = await Promise.all([
    client.from("cgl_sgt_tours").select("sgt_tour_id,members").eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", CGL_SUMMER_SWING_TOUR_ID).maybeSingle(),
    client.from("cgl_sgt_tournaments").select("sgt_tour_id,sgt_tournament_id,registrations").eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", CGL_SUMMER_SWING_TOUR_ID),
    client.from("cgl_sgt_connections").select("members").eq("club_slug", CGL_SUMMER_SWING_CLUB).maybeSingle(),
  ]);
  if (tour.error || events.error || !tour.data) throw new Error("Weekly recipient data unavailable.");
  const members = sgtRows(tour.data.members), clubMembers = sgtRows(club.data?.members);
  const roster = new Map(members.map((entry) => [sgtProviderUserId(entry), entry]));
  const owners = new Map<string, Set<string>>();
  for (const row of [...members, ...clubMembers]) {
    const id = weeklySetupId(row.user_game_id), player = sgtProviderUserId(row);
    if (!id) continue;
    const players = owners.get(id) ?? new Set<string>();
    players.add(player ?? "unknown");
    owners.set(id, players);
  }
  const audience = getSummerSwingRecapAudience(tour.data, events.data ?? []);
  const identity = sgtPublicIdentity(process.env.CGL_SGT_PROFILE_SECRET || process.env.CGL_SGT_SYNC_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY, CGL_SUMMER_SWING_CLUB);
  return { registered: audience.registered, contacts: audience.recipients.flatMap((player) => {
    const ref = identity(player.playerId), record = roster.get(player.playerId);
    if (!ref || !record) return [];
    const clubRows = clubMembers.filter((row) => sgtProviderUserId(row) === player.playerId);
    const candidates = [...new Set([record, ...clubRows].map((row) => weeklySetupId(row.user_game_id)).filter((id): id is string => !!id))];
    const setupId = candidates.length === 1 ? candidates[0] : null;
    return [{ ref, email: player.email, username: player.name, rosterEmail: normalize(record.user_email), setupId,
      guestSetupVerified: !!setupId && !club.error && weeklyGuestSetupEvidence(members,clubMembers,player) === setupId,
      setupConflict: candidates.length > 1 || !!(setupId && owners.get(setupId)?.size !== 1),
      tourCustomHandicap: sourceHandicap(record.custom_hcp), tourHandicapIndex: sourceHandicap(record.hcp_index) }];
  }) };
}

export async function weeklyPrivateDetails(contact: WeeklyContact): Promise<WeeklyPrivateResolution> {
  const client = db();
  const result = await client.from("cgl_members").select("id,account_id,email,display_name,sgt_id,sgt_username,sgt_verified_at,handicap,handicap_status,handicap_verified_at,eligibility,metadata")
    .ilike("email", contact.email.replace(/[\\%_]/g, (char) => "\\" + char)).limit(3);
  if (result.error) throw new Error("Weekly membership preference check unavailable.");
  const linked = (result.data ?? []).filter((member) => normalize(member.email) === contact.email);
  if (linked.some((member) => member.eligibility === "suspended" || member.metadata?.competition_email_opt_out === true)) return { suppress: true, issues: ["Delivery suppressed by member preference or status"] };
  const matches = linked.filter((member) => normalize(member.sgt_username) === normalize(contact.username));
  if (linked.length > 1 || linked.some((member) => member.sgt_verified_at && !!member.sgt_username && normalize(member.sgt_username) !== normalize(contact.username)) || contact.setupConflict) {
    return { suppress: true, issues: ["Conflicting identity: confirm the SGT and CGL records before sending"] };
  }
  const member = matches[0];
  if (member?.sgt_verified_at && contact.setupId && weeklySetupId(member.sgt_id) && member.sgt_id !== contact.setupId) {
    return { suppress: true, issues: ["Conflicting setup numbers: verify the player in CGL Members before sending"] };
  }
  const verified: WeeklyPrivateDetails = { sgtUsername: contact.username, tourCustomHandicap: contact.tourCustomHandicap, tourHandicapIndex: contact.tourHandicapIndex };
  const issues: string[] = [];
  if (!member?.account_id) {
    const consistent = !linked.length || (member && (!member.sgt_id || weeklySetupId(member.sgt_id) === contact.setupId));
    if (consistent && contact.guestSetupVerified && contact.setupId) verified.setupId = contact.setupId;
    else issues.push("GSPro number needs verified ownership");
    return { suppress: false, verified, issues };
  }
  const account = await Promise.race([client.auth.admin.getUserById(member.account_id), wait(3_000, null, { ref: false })]);
  const confirmed = !!account?.data.user?.email_confirmed_at && !account.error;
  if (!confirmed || normalize(account.data.user?.email) !== contact.email) {
    return { suppress: false, verified, issues: [account?.error || !account ? "Account verification check unavailable" : "CGL account email not confirmed for this recipient", "GSPro number withheld"] };
  }
  if (typeof member.display_name === "string") verified.name = member.display_name.trim().slice(0, 80);
  const status = String(member.handicap_status ?? "");
  if (sourceHandicap(member.handicap) !== undefined && ["verified", "provisional", "unverified"].includes(status)) {
    verified.handicap = String(member.handicap);
    verified.handicapLabel = "CGL handicap record";
    verified.handicapStatus = status;
    verified.handicapAt = weeklyInstant(member.handicap_verified_at) ?? undefined;
    if (status !== "verified") issues.push("CGL handicap not verified");
  } else issues.push("No current CGL handicap value");
  verified.venue = CGL_SUMMER_SWING_HOSTS.find((host) => host.id === member.metadata?.preferred_facility)?.name;
  if (!verified.venue) issues.push("No confirmed preferred facility");
  let auditedLink = false;
  if (!contact.setupId && member.sgt_verified_at && weeklySetupId(member.sgt_id)) {
    const links = await client.from("cgl_sgt_link_requests").select("sgt_username").eq("member_id", member.id)
      .eq("state", "verified").eq("sgt_id", member.sgt_id).limit(3);
    if (links.error) issues.push("Verified link lookup unavailable");
    auditedLink = !links.error && !!links.data?.some((record) => normalize(record.sgt_username) === normalize(contact.username));
  }
  verified.setupId = weeklySetupEvidence({ recipient: contact.email, rosterEmail: contact.rosterEmail, accountEmail: account.data.user?.email,
    confirmed, rosterId: contact.setupId, memberId: member.sgt_id, auditedLink }) ?? undefined;
  if (!verified.setupId) issues.push(contact.setupId ? "GSPro number needs verified ownership" : "GSPro number missing from source");
  return { suppress: false, verified, confirmedMember: !!member.sgt_verified_at && !!verified.setupId, issues };
}

export async function weeklyPreview(requested?: string, ref?: string) {
  const settings = await getCglWeeklySettings();
  const [edition, audience, history] = await Promise.all([
    getCglWeeklyEdition(settings.options, requested),
    getWeeklyContacts().catch(() => null),
    db().from("cgl_weekly_snapshots").select("week_start,captured_at,source_synced_at")
      .eq("competition", CGL_WEEKLY_COMPETITION).order("week_start", { ascending: false }).limit(24),
  ]);
  if (!edition) return null;
  const { snapshot, previous, archived } = edition;
  const registered = new Set(audience?.contacts.map((c) => c.ref) ?? []);
  const players = snapshot.players
    .map((player) => ({ ref: player.ref, name: player.name, hasCard: snapshot.cards.some((c) => c.player === player.ref && c.round !== null), matched: registered.has(player.ref) }))
    .sort((a,b) => a.name.localeCompare(b.name));
  const selected = ref ? players.find((player) => player.ref === ref) : players.find((player) => player.name === "CGS_Butters") ?? players[0];
  const contact = selected && audience?.contacts.find((item) => item.ref === selected.ref);
  const privateData = contact ? await weeklyPrivateDetails(contact).catch(() => ({ suppress: false, issues: ["Private account check unavailable"] } as WeeklyPrivateResolution)) : null;
  const details = privateData?.verified;
  const safeDetails = details && { name: details.name, sgtUsername: details.sgtUsername, handicap: details.handicap, handicapStatus: details.handicapStatus,
    handicapLabel: details.handicapLabel, handicapAt: details.handicapAt, venue: details.venue,
    tourCustomHandicap: details.tourCustomHandicap, tourHandicapIndex: details.tourHandicapIndex };
  const report = selected ? weeklyPlayerReport(archived ? snapshot : {...snapshot, options:settings.options}, selected.ref, previous, archived || privateData?.suppress ? undefined : safeDetails) : null;
  const issues = [
    ...(privateData?.issues ?? [audience ? "No unique eligible SGT email match" : "SGT recipient lookup failed"]),
    ...(!snapshot.closesAt ? ["Closing time has no verified timezone; only the date will be printed"] : []),
    ...(!snapshot.net.length || !snapshot.gross.length ? ["No separate SGT series standings; CGL uses validated best-four round totals"] : []),
    ...(report?.player.review.length ? ["One or more scorecards need review; not counted"] : []),
    ...(report?.personal.length && !report.stats.some((item) => item.key) ? ["No matched SGT tour statistics for this player"] : []),
    ...(report?.personal.length && !(["drive","putt","pin"] as const).every((key) => report.prize(key).mine) ? ["Not all prize categories have a matched personal result"] : []),
  ];
  const delivery = await db().from("cgl_weekly_deliveries").select("player_ref,state,attempts,failure_code,accepted_at")
    .eq("competition", CGL_WEEKLY_COMPETITION).eq("week_start", snapshot.issue.start).limit(300);
  return { settings, weeks: [...new Set([snapshot.issue.start, ...(history.data ?? []).map((record) => String(record.week_start))])],
    issue: snapshot.issue, synced: snapshot.synced, archived, players, selected: selected?.ref ?? null,
    audience: audience ? { registered: audience.registered, matched: registered.size } : null,
    status: process.env.CGL_WEEKLY_ENABLED === "true" && settings.enabled ? "enabled" : "off",
    delivery: delivery.data ?? [], completeness: { issues, setupReady: !!details?.setupId, blocked: !!privateData?.suppress || !contact,
      hasPerformance: !!report?.personal.length, auditAvailable: !!privateData }, testReady: Boolean(configuredWeeklyTest()),
    draft: report ? renderCglWeekly(report, {test: true, redactSetup: !!details?.setupId}) : null };
}

export async function sendCglWeeklyTest(config: NonNullable<ReturnType<typeof configuredWeeklyTest>>) {
  const settings = await getCglWeeklySettings();
  const [edition, contacts] = await Promise.all([getCglWeeklyEdition(settings.options), getWeeklyContacts()]);
  const contact = contacts.contacts.find((record) => record.ref === config.playerRef && record.email === config.to.toLowerCase());
  if (!edition || !contact) return {status:"no_verified_recipient_or_snapshot"};
  const details = await weeklyPrivateDetails(contact);
  const report = !details.suppress && weeklyPlayerReport(edition.snapshot,config.playerRef,edition.previous,details.verified);
  if (!report) return {status:"no_verified_report"};
  return submitCglOneRecipientEmail(config,emailFields(renderCglWeekly(report,{test:true})));
}

export async function queueCglWeeklyRetry(week: string, player: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !refPattern.test(player)) return false;
  const snapshot = await readWeeklySnapshot(week);
  if (!snapshot || !withinWeeklySendWindow(snapshot.issue,now)) return false;
  // Only explicit rejections can be queued manually, not ambiguous outcomes.
  const result = await db().from("cgl_weekly_deliveries").update({state:"retry",next_attempt_at:new Date(now).toISOString()})
    .eq("competition",CGL_WEEKLY_COMPETITION).eq("week_start",week).eq("player_ref",player)
    .eq("state","failed").lt("attempts",3).in("failure_code",retryableRejections)
    .is("accepted_at",null).is("provider_id",null).select("state").maybeSingle();
  return !result.error && result.data?.state === "retry";
}

async function prepareManualAudience(snapshot: WeeklySnapshot) {
  const audience = await getWeeklyContacts();
  const players = new Set(snapshot.players.map((player) => player.ref));
  const eligible = new Map<string, WeeklyContact>();
  const matched = audience.contacts.filter((contact) => players.has(contact.ref));
  for (let i = 0; i < matched.length; i += 8) {
    const batch = matched.slice(i, i + 8);
    await Promise.all(batch.map(async (contact) => {
      const result = await weeklyPrivateDetails(contact);
      if (!result.suppress) eligible.set(contact.ref, contact);
    }));
  }
  return { eligible, registered: audience.registered };
}

function manualToken(week: string, entries: Map<string, WeeklyContact>, expires: number) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || secret.length < 32) throw new Error("Server-side one-off approval signing is unavailable.");
  const addressBook = [...entries.values()].map((item) => [item.ref,item.email]).sort(([a],[b]) => a.localeCompare(b));
  return createHmac("sha256", secret).update(JSON.stringify(["cgl-weekly-manual-v1",week,expires,addressBook])).digest("hex");
}

export async function manualWeeklyDelivery(approval?: { week: string; expires: number; token: string }, now = Date.now()) {
  const config = getCglRoundEmailConfig(), settings = await getCglWeeklySettings();
  if (process.env.VERCEL_ENV !== "production" || !settings.installed ||
    !config.apiKey.startsWith("re_") || !isCglReminderAddress(config.sender) || (config.replyTo && !isCglReminderAddress(config.replyTo)))
    return { status: "not_configured" };
  const edition = await getCglWeeklyEdition(settings.options, undefined, now);
  if (!edition || weeklyFreshness(edition.snapshot.synced, now) === "unavailable") return { status: "unavailable" };
  const snapshot = edition.snapshot, week = snapshot.issue.start, client = db();
  const { eligible, registered } = await prepareManualAudience(snapshot);
  if (!eligible.size) return { status: "no_recipients" };
  const previous = await client.from("cgl_weekly_deliveries").select("player_ref,state").eq("competition", CGL_WEEKLY_COMPETITION).eq("week_start", week);
  if (previous.error) throw new Error("The delivery ledger could not be reviewed.");
  const attempted = new Set((previous.data ?? []).map((row) => String(row.player_ref)));
  const pending = [...eligible.keys()].filter((ref) => !attempted.has(ref)).sort();
  const counts = { registered, eligible: eligible.size, excluded: Math.max(0, registered - eligible.size), pending: pending.length };
  if (!approval) {
    const expires = now + 20 * 60_000;
    return { status:"review", week, expires, token:manualToken(week,eligible,expires), ...counts };
  }
  if (approval.week !== week || approval.expires < now || approval.expires > now + 20 * 60_000 || !/^[0-9a-f]{64}$/.test(approval.token) ||
    !timingSafeEqual(Buffer.from(approval.token),Buffer.from(manualToken(week,eligible,approval.expires))))
    return { status:"approval_changed" };
  if (!pending.length) return { status:"complete", ...counts };
  if (!edition.archived) {
    const written = await client.from("cgl_weekly_snapshots").upsert({ competition:CGL_WEEKLY_COMPETITION, week_start:week,
      captured_at:snapshot.captured, source_synced_at:snapshot.synced, payload:snapshot },
      { onConflict:"competition,week_start", ignoreDuplicates:true });
    if (written.error) throw new Error("Could not freeze the approved edition.");
  }
  const stored = await readWeeklySnapshot(week);
  if (!stored) return {status:"unavailable"};
  const claims = pending.slice(0,8).map((ref) => ({competition:CGL_WEEKLY_COMPETITION,week_start:week,player_ref:ref,
    state:"sending",attempts:1,claim_id:randomUUID(),next_attempt_at:new Date(now + 4 * 60_000).toISOString()}));
  const claimed = await client.from("cgl_weekly_deliveries").upsert(claims,
    {onConflict:"competition,week_start,player_ref",ignoreDuplicates:true}).select("player_ref,claim_id,attempts");
  if (claimed.error) throw new Error("Could not reserve the approved recipients.");
  const sent = await deliverWeeklyBatch(stored, edition.previous, eligible, claimed.data ?? [], config, false);
  return { ...sent, status:"processed", remaining:Math.max(0,pending.length - claims.length) };
}

export async function runCglWeeklyDelivery(now = Date.now()) {
  const config = getCglRoundEmailConfig();
  const settings = await getCglWeeklySettings();
  if (!settings.installed || !settings.enabled || !config.apiKey.startsWith("re_") ||
    !isCglReminderAddress(config.sender) || (config.replyTo && !isCglReminderAddress(config.replyTo))) return { status: "disabled" };
  const { sgt } = await getSharedSgtSnapshot();
  const tour = sgt.tours.find((row) => String(row.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const issue = tour && weeklyIssue(tour, now, settings.options);
  if (!issue || !withinWeeklySendWindow(issue, now)) return { status: "outside_window" };
  const edition = await getCglWeeklyEdition(settings.options, issue.start, now);
  if (!edition) return { status: "unavailable" };
  const client = db();
  if (!edition.archived) {
    const inserted = await client.from("cgl_weekly_snapshots").upsert({
      competition: CGL_WEEKLY_COMPETITION, week_start: issue.start, captured_at: edition.snapshot.captured,
      source_synced_at: edition.snapshot.synced, payload: edition.snapshot,
    }, { onConflict:"competition,week_start", ignoreDuplicates:true });
    if (inserted.error) throw new Error("Could not freeze the weekly snapshot.");
  }
  const snapshot = await readWeeklySnapshot(issue.start);
  if (!snapshot) return { status: "unavailable" };
  const currentPlayers = new Set(snapshot.players.map((player) => player.ref));
  const { contacts } = await getWeeklyContacts();
  const recipients = new Map(contacts.filter((c) => currentPlayers.has(c.ref)).map((c) => [c.ref,c]));
  const claim = await client.rpc("cgl_claim_weekly_deliveries", {
    p_competition: CGL_WEEKLY_COMPETITION,p_week: issue.start,p_refs: [...recipients.keys()],p_limit: 8,
  });
  if (claim.error) throw new Error("Could not claim weekly deliveries.");
  return deliverWeeklyBatch(snapshot, edition.previous, recipients, claim.data ?? [], config, true);
}

type WeeklyClaim = {player_ref:string;claim_id:string;attempts:number};
async function deliverWeeklyBatch(snapshot: WeeklySnapshot, previous: WeeklySnapshot | null, recipients: Map<string, WeeklyContact>,
  batch: WeeklyClaim[], config: ReturnType<typeof getCglRoundEmailConfig>, automatic: boolean) {
  const client = db(), issue = snapshot.issue;
  const summary = {status: "ready", sent:0, retry:0, failed:0};
  for (const entry of batch) {
    const contact = recipients.get(entry.player_ref);
    if (!contact || !refPattern.test(entry.player_ref)) continue;
    let outcome: Record<string, unknown> = {state:"failed",failure_code:"invalid_entry"};
    const failure = (code: string, transient: boolean) => ({
      state: automatic && transient && entry.attempts < 3 ? "retry" : "failed", failure_code: code,
      next_attempt_at: new Date(Date.now()+4*60_000).toISOString(),
    });
    try {
      const privateData = await weeklyPrivateDetails(contact);
      const report = privateData.suppress ? null : weeklyPlayerReport(snapshot, contact.ref, previous, privateData.verified);
      if (report) {
        const response = await fetch("https://api.resend.com/emails", {
          method:"POST", signal: AbortSignal.timeout(6_000),
          headers:{ Authorization:`Bearer ${config.apiKey}`,"Content-Type":"application/json",
            "Idempotency-Key":`cgl-weekly/${CGL_WEEKLY_COMPETITION}/${issue.start}/${contact.ref}` },
          body:JSON.stringify({from:`Crossodog Golf League <${config.sender}>`,to:[contact.email],
            reply_to:config.replyTo, ...emailFields(renderCglWeekly(report))}),
        });
        if (!response.ok) outcome = failure(`resend_${response.status}`,response.status===429||response.status>=500);
        else {
          const provider = await response.json() as {id?: unknown};
          outcome = typeof provider.id === "string" && provider.id
            ? { state:"sent", provider_id:provider.id, accepted_at:new Date().toISOString(),failure_code:null }
            : failure("provider_unconfirmed",true);
        }
        await wait(550);
      } else outcome = failure(privateData.suppress ? "opted_out" : "no_report",false);
    } catch { outcome = failure("source_or_provider_unavailable",true); }
    const update = await client.from("cgl_weekly_deliveries").update(outcome)
      .eq("competition",CGL_WEEKLY_COMPETITION).eq("week_start",issue.start)
      .eq("player_ref",entry.player_ref).eq("claim_id",entry.claim_id).eq("state","sending");
    if (update.error) throw new Error("Could not record weekly delivery.");
    summary[outcome.state as "sent"|"retry"|"failed"]++;
  }
  return summary;
}

export function emailFields(message: ReturnType<typeof renderCglWeekly>) {
  return { subject:message.subject, text:message.text, html:message.html };
}
