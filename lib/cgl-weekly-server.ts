import "server-only";
import { setTimeout as wait } from "node:timers/promises";
import { getSupabaseAdmin } from "./supabase-admin";
import { getSharedSgtSnapshot } from "./cgl-sgt-snapshot";
import { sgtPublicIdentity } from "./cgl-sgt-public";
import { getSgtPublicEventStats } from "./cgl-sgt-event-stats-server";
import { CGL_SUMMER_SWING_CLUB, CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_HOSTS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { isCglReminderAddress, isCglSetupId } from "./cgl-round-email";
import { getCglRoundEmailConfig } from "./cgl-round-email-delivery";
import { getSummerSwingRecapAudience } from "./cgl-summer-swing-email";
import {
  buildWeeklySnapshot, CGL_WEEKLY_COMPETITION, weeklyIssue, weeklyOptions, weeklyPlayerReport,
  withinWeeklySendWindow, type WeeklyOptions, type WeeklyPrivateDetails, type WeeklySnapshot,
} from "./cgl-weekly";
import { renderCglWeekly } from "./cgl-weekly-template";
import { getSummerSwingEmailTestConfig, submitCglOneRecipientEmail } from "./cgl-summer-swing-email-test";

const db = getSupabaseAdmin;
const readOnly = { enabled: false, options: weeklyOptions(null), installed: false };
const normalize = (input: unknown) => typeof input === "string" ? input.trim().toLowerCase() : "";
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
    Array.isArray(candidate.players) && Array.isArray(candidate.cards) && candidate.courses?.length === 6;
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
  const [prizes, previous] = await Promise.all([
    getSgtPublicEventStats(CGL_SUMMER_SWING_EVENT_IDS[0]), findWeeklyBaseline(issue.start),
  ]);
  const snapshot = buildWeeklySnapshot(feed, now, options, requested, prizes);
  return snapshot ? { snapshot, archived: false, previous } : null;
}

type WeeklyContact = { ref: string; email: string; username: string; setupId: string | null };

export async function getWeeklyContacts(): Promise<{ registered: number; contacts: WeeklyContact[] }> {
  const client = db();
  const [tour, events] = await Promise.all([
    client.from("cgl_sgt_tours").select("sgt_tour_id,members").eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", CGL_SUMMER_SWING_TOUR_ID).maybeSingle(),
    client.from("cgl_sgt_tournaments").select("sgt_tour_id,sgt_tournament_id,registrations").eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", CGL_SUMMER_SWING_TOUR_ID),
  ]);
  if (tour.error || events.error || !tour.data) throw new Error("Weekly recipient data unavailable.");
  const members = Array.isArray(tour.data.members) ? tour.data.members : [];
  const roster = new Map(members.map((entry) => [String(entry?.user_id), entry]));
  const audience = getSummerSwingRecapAudience(tour.data, events.data ?? []);
  const identity = sgtPublicIdentity(process.env.CGL_SGT_PROFILE_SECRET || process.env.CGL_SGT_SYNC_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY, CGL_SUMMER_SWING_CLUB);
  return { registered: audience.registered, contacts: audience.recipients.flatMap((player) => {
    const ref = identity(player.playerId);
    const rawSetupId: unknown = roster.get(player.playerId)?.user_game_id;
    const setupId = typeof rawSetupId === "number" && Number.isSafeInteger(rawSetupId) ? String(rawSetupId) : rawSetupId;
    return ref ? [{ ref, email: player.email, username: player.name, setupId: isCglSetupId(setupId) ? setupId : null }] : [];
  }) };
}

export async function weeklyPrivateDetails(contact: WeeklyContact): Promise<{ verified?: WeeklyPrivateDetails; suppress: boolean }> {
  const client = db();
  const result = await client.from("cgl_members").select("id,account_id,email,display_name,sgt_id,sgt_username,sgt_verified_at,handicap,handicap_status,eligibility,metadata")
    .ilike("email", contact.email.replace(/[\\%_]/g, "\\$&")).limit(3);
  if (result.error) throw new Error("Weekly membership preference check unavailable.");
  const linked = (result.data ?? []).filter((member) => normalize(member.email) === contact.email);
  if (linked.some((member) => member.eligibility === "suspended" || member.metadata?.competition_email_opt_out === true)) return { suppress: true };
  const matches = linked.filter((member) => normalize(member.sgt_username) === normalize(contact.username) && member.sgt_verified_at);
  if (matches.length !== 1 || !matches[0].account_id) return { suppress: false };
  const member = matches[0];
  const account = await Promise.race([client.auth.admin.getUserById(member.account_id), wait(3_000, null, { ref: false })]);
  if (!account?.data.user?.email_confirmed_at || account.error || normalize(account.data.user.email) !== contact.email) return { suppress: false };
  const verified: WeeklyPrivateDetails = {};
  if (typeof member.display_name === "string") verified.name = member.display_name.trim().slice(0, 80);
  const status = String(member.handicap_status ?? "");
  if (member.handicap != null && ["verified", "provisional", "unverified"].includes(status)) {
    verified.handicap = String(member.handicap);
    verified.handicapStatus = status;
  }
  verified.venue = CGL_SUMMER_SWING_HOSTS.find((host) => host.id === member.metadata?.preferred_facility)?.name;
  if (contact.setupId && member.sgt_id === contact.setupId) {
    const links = await client.from("cgl_sgt_link_requests").select("sgt_username").eq("member_id", member.id)
      .eq("state", "verified").eq("sgt_id", contact.setupId).limit(3);
    if (!links.error && links.data?.some((record) => normalize(record.sgt_username) === normalize(contact.username))) {
      verified.setupId = contact.setupId;
    }
  }
  return { suppress: false, verified };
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
  const report = selected ? weeklyPlayerReport(archived ? snapshot : {...snapshot, options:settings.options}, selected.ref, previous) : null;
  const delivery = await db().from("cgl_weekly_deliveries").select("player_ref,state,attempts,failure_code,accepted_at")
    .eq("competition", CGL_WEEKLY_COMPETITION).eq("week_start", snapshot.issue.start).limit(300);
  return { settings, weeks: [...new Set([snapshot.issue.start, ...(history.data ?? []).map((record) => String(record.week_start))])],
    issue: snapshot.issue, synced: snapshot.synced, archived, players, selected: selected?.ref ?? null,
    audience: audience ? { registered: audience.registered, matched: registered.size } : null,
    status: process.env.CGL_WEEKLY_ENABLED === "true" && settings.enabled ? "enabled" : "off",
    delivery: delivery.data ?? [], testReady: Boolean(configuredWeeklyTest()), draft: report ? renderCglWeekly(report, {test: true}) : null };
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
  const summary = {status: "ready", sent:0, retry:0, failed:0};
  const batch = (claim.data ?? []) as {player_ref:string;claim_id:string;attempts:number}[];
  for (const entry of batch) {
    const contact = recipients.get(entry.player_ref);
    if (!contact || !refPattern.test(entry.player_ref)) continue;
    let outcome: Record<string, unknown> = {state:"failed",failure_code:"invalid_entry"};
    const failure = (code: string, transient: boolean) => ({
      state: transient && entry.attempts < 3 ? "retry" : "failed", failure_code: code,
      next_attempt_at: new Date(Date.now()+4*60_000).toISOString(),
    });
    try {
      const privateData = await weeklyPrivateDetails(contact);
      const report = privateData.suppress ? null : weeklyPlayerReport(snapshot, contact.ref, edition.previous, privateData.verified);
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
