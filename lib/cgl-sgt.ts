import "server-only";

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { cglBrisbaneDay, cglSgtEventIsCurrent, CGL_SUMMER_SWING_CLUB, CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID, prioritiseCglSummerSwing } from "@/lib/cgl-summer-swing";
import { sgtPublicIdentity } from "@/lib/cgl-sgt-public";
import { sgtCardProgress, sgtProviderUserId } from "@/lib/cgl-sgt-live";
import { summerVerifiedCard } from "@/lib/cgl-summer-series";
import { observeWeeklyCards } from "@/lib/cgl-weekly-observation";

type JsonRecord = Record<string, unknown>;
type SyncTrigger = "connect" | "manual" | "schedule" | "recovery" | "live";

function withWeeklyObservations(club: string, tour: unknown, tournament: number, raw: unknown, previous: unknown, cards: unknown, now: string) {
  const packed = asRecord(raw);
  if (club !== CGL_SUMMER_SWING_CLUB || String(tour) !== CGL_SUMMER_SWING_TOUR_ID) return packed;
  const identity = sgtPublicIdentity(process.env.CGL_SGT_PROFILE_SECRET || process.env.CGL_SGT_SYNC_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY, club);
  return { ...packed, cgl_weekly_first_observed: observeWeeklyCards(String(tournament), cards,
    asRecord(asRecord(previous).cgl_weekly_first_observed), now, identity) };
}

const SGT_API_ROOT = "https://simulatorgolftour.com/sgt-api/club-admin";
export const CGL_SGT_CLUB_SLUG =
  process.env.CGL_SGT_CLUB_SLUG?.trim() || "CGSBunker";
const SGT_REQUEST_TIMEOUT_MS = 12_000;
// Refresh on the previous scheduled run rather than relying on the final
// 30-minute window. A delayed cron run must not allow the rotating key to lapse.
const SGT_REFRESH_WINDOW_MS = 75 * 60 * 1000;
const SGT_MAX_TOURS = 100;
const SGT_MAX_TOURNAMENTS = 300;
const SGT_MAX_ROWS = 2_000;

export class CglSgtError extends Error {
  constructor(
    message: string,
    public status = 503,
    public code = "sgt_unavailable",
    public providerStatus?: number,
    public retryAt?: string,
  ) {
    super(message);
  }
}

const clubSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);
const credentialSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(6).max(500),
});
const keyResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    key: z.string().min(32).max(500),
    expires: z.coerce.number().int().positive().max(172_800),
  }),
  z.object({
    success: z.literal(false),
    error: z.string().max(500).optional(),
  }),
]);

function database() {
  try {
    return getSupabaseAdmin();
  } catch {
    throw new CglSgtError(
      "The CGL database connection is unavailable.",
      503,
      "setup_required",
    );
  }
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asRows(value: unknown, maximum = SGT_MAX_ROWS): JsonRecord[] {
  return Array.isArray(value)
    ? value
        .filter(
          (item): item is JsonRecord =>
            !!item && typeof item === "object" && !Array.isArray(item),
        )
        .slice(0, maximum)
    : [];
}

function payloadRows(
  value: unknown,
  keys: string[],
  maximum = SGT_MAX_ROWS,
) {
  const direct = asRows(value, maximum);
  if (direct.length) return direct;
  const record = asRecord(value);
  for (const key of keys) {
    const nested = asRows(record[key], maximum);
    if (nested.length) return nested;
  }
  return [];
}

function payloadJson(value: unknown, fallback: unknown = {}) {
  return value && typeof value === "object" ? value : fallback;
}

const collectionKeys = ["tours", "tournaments", "members", "players", "standings", "registrations", "scorecards", "results", "data", "rows"];
export function isValidSgtCollection(value: unknown) {
  const record = asRecord(value);
  if (record.success === false || record.error) return false;
  const lists = Array.isArray(value) ? [value] : collectionKeys.flatMap((key) => Array.isArray(record[key]) ? [record[key] as unknown[]] : []);
  return lists.length > 0 && lists.every((list) => list.every((item) => !!item && typeof item === "object" && !Array.isArray(item)));
}

function validProviderShape(path: string, value: unknown) {
  if (path.endsWith("/stats") || path.endsWith("/teams")) {
    if (!value || Array.isArray(value) || typeof value !== "object") return false;
    const record = asRecord(value);
    return record.success !== false && !record.error && !record.message &&
      Object.values(record).every((entry) => entry === null || typeof entry === "object");
  }
  return isValidSgtCollection(value);
}

function firstValue(record: JsonRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function textValue(record: JsonRecord, keys: string[], fallback = "") {
  const value = firstValue(record, keys);
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : fallback;
}

function numberValue(record: JsonRecord, keys: string[]) {
  const value = Number(firstValue(record, keys));
  return Number.isFinite(value) ? value : null;
}

function integerValue(record: JsonRecord, keys: string[]) {
  const value = numberValue(record, keys);
  return value !== null && Number.isSafeInteger(value) ? value : null;
}

function booleanValue(record: JsonRecord, keys: string[]) {
  const value = firstValue(record, keys);
  return value === true || value === 1 || value === "1" || value === "true";
}

function dateValue(record: JsonRecord, keys: string[]) {
  const value = textValue(record, keys);
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : null;
}

function providerMessage(status: number) {
  if (status === 401 || status === 403)
    return "The SGT connection needs to be renewed by an administrator.";
  if (status === 404)
    return "SGT could not find one of the configured club resources.";
  if (status === 429)
    return "SGT is receiving too many requests. Automatic sync will retry.";
  return "SGT did not complete the data request. Automatic sync will retry.";
}

async function parseProviderResponse(response: Response) {
  const raw = await response.text();
  if (!response.ok) {
    throw new CglSgtError(
      providerMessage(response.status),
      response.status === 401 || response.status === 403 ? 409 : 502,
      response.status === 401 || response.status === 403
        ? "sgt_authorisation_required"
        : "sgt_provider_error",
      response.status,
      response.status === 429 || response.status === 503 ? sgtRetryAt(response.headers.get("retry-after")) : undefined,
    );
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new CglSgtError(
      "SGT returned data in an unexpected format. Automatic sync will retry.",
      502,
      "sgt_invalid_response",
    );
  }
}

export function sgtRetryAt(header: string | null, now = Date.now()) {
  const target = header && /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header ?? "");
  return new Date(Math.max(now + 60_000, Number.isFinite(target) && target < 8.64e15 ? target : now + 120_000)).toISOString();
}

// A wrong envelope, truncated response or regressed card must not remove a result.
// Deliberate withdrawals can still arrive as explicit status changes.
export function checkedSgtCards(payload: unknown, previous: JsonRecord, warnings: string[], id: number) {
  if (payload === null) return null;
  const keys = ["scorecards","results","data","rows"];
  const recognised = isValidSgtCollection(payload) && (Array.isArray(payload) ||
    keys.some(k => Array.isArray(asRecord(payload)[k])));
  const incoming = payloadRows(payload, keys, SGT_MAX_ROWS + 1);
  const old = asRows(previous.scorecards);
  const key = (card: JsonRecord) => String(card.tournamentScorecardId ?? card.scorecard_id ?? "");
  const index = new Map(incoming.map(card => [key(card),card]));
  const identified = incoming.map(key).filter(Boolean);
  // SGT can replace an unfinished attempt with a new scorecard ID after a restart.
  // Accept only a unique, reconciled final card for the same Summer Swing entry.
  function replacedAttempt(card: JsonRecord) {
    if (String(previous.sgt_tour_id) !== CGL_SUMMER_SWING_TOUR_ID ||
        !CGL_SUMMER_SWING_ROUND_IDS.includes(String(id)) || Number(previous.number_holes ?? 18) !== 18 ||
        sgtCardProgress(card, 18).played >= 18) return false;
    const player = sgtProviderUserId(card);
    if (!player) return false;
    const samePlayer = (row: JsonRecord) => sgtProviderUserId(row) === player;
    const matches = incoming.filter(samePlayer);
    if (matches.length !== 1 || old.filter(samePlayer).length !== 1) return false;
    const replacement = matches[0];
    const sameEvent = (row: JsonRecord) => String(row.tournamentId ?? row.tournament_id) === String(id) &&
      String(row.round ?? row.round_number) === "1";
    return sameEvent(card) && sameEvent(replacement) && /^[1-9]\d*$/.test(key(replacement)) &&
      !old.some(row => key(row) === key(replacement)) && Boolean(summerVerifiedCard(replacement, 18));
  }
  const invalid = !recognised || new Set(identified).size !== identified.length ||
    incoming.length > SGT_MAX_ROWS || incoming.length < old.length ||
    incoming.some(card => !Object.keys(card).length || Number(card.tournamentId ?? card.tournament_id ?? id) !== id) ||
    old.some(card => {
      if (!key(card)) return false;
      const next = index.get(key(card));
      if (!next) return !replacedAttempt(card);
      if (sgtProviderUserId(card) !== sgtProviderUserId(next)) return true;
      if (/withdraw|kicked|disqual|disput|review|^dq$|^wd$/i.test(String(next.status))) return false;
      const expected = Number(previous.number_holes) || 18;
      const before = sgtCardProgress(card, expected), after = sgtCardProgress(next, expected);
      if (before.played > after.played || (before.completed && !after.completed)) return true;
      if (before.holes.some(h => h.net !== null && after.holes.find(n => n.hole === h.hole)?.net == null)) return true;
      const supplied = (value: unknown) => value !== undefined && value !== null && value !== "";
      return ["total_gross","total_net", ...Object.keys(card).filter(k => /^hole\d+_(gross|net)$/i.test(k))]
        .some(k => supplied(card[k]) && !supplied(next[k])) ||
        (Array.isArray(card.holes) && (!Array.isArray(next.holes) || next.holes.length < card.holes.length));
    });
  if (!invalid) return incoming;
  warnings.push(`Tournament ${id} scorecards incomplete. Prior results retained for review.`);
  return null;
}

function scoreCheck(old: JsonRecord, cards: JsonRecord[] | null, now: string, source: JsonRecord) {
  const prior = asRecord(asRecord(old.raw).cgl_scores);
  const sourceTime = String(source.updated_at ?? source.updatedAt ?? "");
  return {
    attempted: now, fetched: cards === null ? prior.fetched ?? old.synced_at ?? null : now,
    state: cards === null ? "failed" : isDeepStrictEqual(cards, old.scorecards) ? "unchanged" : "updated",
    source: cards !== null && /(Z|[+-]\d\d:\d\d)$/.test(sourceTime) && Number.isFinite(Date.parse(sourceTime)) ? sourceTime : prior.source ?? null,
  };
}

async function sgtFormPost(
  clubSlug: string,
  path: string,
  values: Record<string, string>,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SGT_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${SGT_API_ROOT}/${encodeURIComponent(clubSlug)}${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(values),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    return await parseProviderResponse(response);
  } catch (error) {
    if (error instanceof CglSgtError) throw error;
    throw new CglSgtError(
      "SGT could not be reached. The connection was not assumed to be complete.",
      503,
      "sgt_unreachable",
    );
  } finally {
    clearTimeout(timer);
  }
}

async function sgtGet(
  clubSlug: string,
  path: string,
  apiKey: string,
  params: Record<string, string | number | undefined> = {},
) {
  const url = new URL(
    `${SGT_API_ROOT}/${encodeURIComponent(clubSlug)}${path}`,
  );
  url.searchParams.set("api-key", apiKey);
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.set(key, String(value));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SGT_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    return await parseProviderResponse(response);
  } catch (error) {
    if (error instanceof CglSgtError) throw error;
    throw new CglSgtError(
      "SGT could not be reached. Cached CGL data remains available.",
      503,
      "sgt_unreachable",
    );
  } finally {
    clearTimeout(timer);
  }
}

async function safeSgtGet(
  warnings: string[],
  label: string,
  clubSlug: string,
  path: string,
  apiKey: string,
  params?: Record<string, string | number | undefined>,
) {
  try {
    const value = await sgtGet(clubSlug, path, apiKey, params);
    if (!validProviderShape(path, value)) {
      warnings.push(`${label} returned an unrecognised payload. The prior snapshot was kept.`);
      return null;
    }
    return value;
  } catch (error) {
    if (
      error instanceof CglSgtError &&
      (error.code === "sgt_authorisation_required" || error.retryAt)
    )
      throw error;
    warnings.push(`${label} could not be refreshed.`);
    return null;
  }
}

async function mapLimited<T, R>(
  values: T[],
  limit: number,
  work: (value: T) => Promise<R>,
) {
  const output: R[] = [];
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, Math.max(values.length, 1)) },
    async () => {
      while (next < values.length) {
        const index = next++;
        output[index] = await work(values[index]);
      }
    },
  );
  await Promise.all(workers);
  return output;
}

async function storeApiKey(
  clubSlug: string,
  apiKey: string,
  expiresInSeconds: number,
  actor: string,
  reason: string,
) {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  const { error } = await database().rpc("cgl_sgt_store_api_key", {
    p_club_slug: clubSlug,
    p_api_key: apiKey,
    p_expires_at: expiresAt,
    p_actor: actor,
    p_reason: reason,
  });
  if (error)
    throw new CglSgtError(
      "The SGT key could not be stored securely.",
      503,
      "sgt_secret_store_failed",
    );
  return expiresAt;
}

async function loadConnection(clubSlug: string) {
  const { data, error } = await database()
    .from("cgl_sgt_connections")
    .select("*")
    .eq("club_slug", clubSlug)
    .maybeSingle();
  if (error || !data)
    throw new CglSgtError(
      "The SGT club connection has not been configured.",
      503,
      "setup_required",
    );
  return data as JsonRecord;
}

async function loadApiKey(clubSlug: string) {
  const { data, error } = await database().rpc("cgl_sgt_get_api_key", {
    p_club_slug: clubSlug,
  });
  if (error || typeof data !== "string" || data.length < 32)
    throw new CglSgtError(
      "Connect the CGSBunker SGT account before automatic sync can run.",
      409,
      "sgt_not_connected",
    );
  return data;
}

async function refreshApiKey(
  clubSlug: string,
  actor: string,
  reason: string,
) {
  const currentKey = await loadApiKey(clubSlug);
  const response = keyResponseSchema.parse(
    await sgtFormPost(clubSlug, "/apikey/refresh", {
      "api-key": currentKey,
    }),
  );
  if (!response.success)
    throw new CglSgtError(
      "SGT did not renew the API connection.",
      409,
      "sgt_authorisation_required",
    );
  await storeApiKey(
    clubSlug,
    response.key,
    response.expires,
    actor,
    reason,
  );
  return response.key;
}

async function validApiKey(
  clubSlug: string,
  connection: JsonRecord,
  actor: string,
) {
  const expiresAt = Date.parse(String(connection.api_key_expires_at ?? ""));
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now())
    throw new CglSgtError(
      "The SGT connection expired and needs administrator renewal.",
      409,
      "sgt_authorisation_required",
    );
  if (expiresAt - Date.now() <= SGT_REFRESH_WINDOW_MS)
    return refreshApiKey(
      clubSlug,
      actor,
      "Automatic renewal before the SGT key expired",
    );
  return loadApiKey(clubSlug);
}

function tournamentRows(payload: unknown) {
  return payloadRows(
    payload,
    ["results", "tournaments", "data", "rows"],
    SGT_MAX_TOURNAMENTS,
  );
}

function tourRow(clubSlug: string, tour: JsonRecord, details: JsonRecord) {
  const id = integerValue(tour, ["tourId", "tour_id", "id"]);
  if (id === null) return null;
  return {
    sgt_tour_id: id,
    club_slug: clubSlug,
    name: textValue(tour, ["name", "tourname", "tour_name"], `SGT Tour ${id}`),
    start_date: dateValue(tour, ["start_date", "startdate", "startDate"]),
    end_date: dateValue(tour, ["end_date", "enddate", "endDate"]),
    team_tour: booleanValue(tour, ["teamTour", "team_tour", "tourtype"]),
    active: booleanValue(tour, ["active", "is_active"]),
    admin_username: textValue(tour, ["admin_uid", "admin_username"]) || null,
    past_due: booleanValue(tour, ["pastDue", "past_due"]),
    members: details.members ?? [],
    teams: details.teams ?? {},
    standings_gross: details.standingsGross ?? [],
    standings_net: details.standingsNet ?? [],
    stats: details.stats ?? {},
    raw: tour,
    synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function tournamentRow(
  clubSlug: string,
  tourId: number,
  tournament: JsonRecord,
  details: JsonRecord,
) {
  const id = integerValue(tournament, [
    "tournamentId",
    "tournament_id",
    "tourneyId",
    "id",
  ]);
  if (id === null) return null;
  return {
    sgt_tournament_id: id,
    sgt_tour_id: tourId,
    club_slug: clubSlug,
    name: textValue(
      tournament,
      ["name", "tourneyname", "tournamentName", "tournament_name"],
      `SGT Tournament ${id}`,
    ),
    status: textValue(tournament, ["status", "state"]) || null,
    start_date: dateValue(tournament, ["startdate", "start_date", "startDate"]),
    end_date: dateValue(tournament, ["enddate", "end_date", "endDate"]),
    registration_start_date: dateValue(tournament, [
      "regstartdate",
      "registration_start_date",
    ]),
    registration_end_date: dateValue(tournament, [
      "regenddate",
      "registration_end_date",
    ]),
    course_name:
      textValue(tournament, ["courseName", "course_name", "course1_name"]) ||
      null,
    number_rounds: integerValue(tournament, ["numberrounds", "number_rounds"]),
    number_holes:
      textValue(tournament, ["numberholes", "number_holes"]) || null,
    gameplay: textValue(tournament, ["gameplay", "format"]) || null,
    stableford: booleanValue(tournament, ["stableford"]),
    registrations: details.registrations ?? [],
    scorecards: details.scorecards ?? [],
    stats: details.stats ?? {},
    raw: tournament,
    synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function candidateMembers(value: unknown) {
  const direct = asRows(value);
  if (direct.length) return direct;
  const teams = asRecord(value);
  return Object.values(teams).flatMap((team) => asRows(team));
}

async function syncLinkedCglMembers(memberSets: unknown[], actor: string) {
  const candidates = memberSets.flatMap(candidateMembers);
  const byName = new Map<string, JsonRecord>();
  for (const candidate of candidates) {
    const name = textValue(candidate, ["user_name", "username", "player_name"]);
    if (name) byName.set(name.toLowerCase(), candidate);
  }
  if (!byName.size) return 0;
  const { data: members, error } = await database()
    .from("cgl_members")
    .select("id,sgt_username,handicap,handicap_status,sgt_verified_at");
  if (error) return 0;
  let updated = 0;
  for (const member of (members ?? []) as JsonRecord[]) {
    const username = textValue(member, ["sgt_username"]);
    const source = byName.get(username.toLowerCase());
    if (!source) continue;
    const handicap = numberValue(source, [
      "SGT_Combo_HCP",
      "SGTcombo_hcp",
      "combo_hcp",
      "hcp_index",
      "custom_hcp",
    ]);
    if (handicap === null || handicap < -20 || handicap > 54) continue;
    const changed =
      Number(member.handicap) !== handicap ||
      member.handicap_status !== "verified" ||
      !member.sgt_verified_at;
    if (!changed) continue;
    const now = new Date().toISOString();
    const { error: updateError } = await database()
      .from("cgl_members")
      .update({
        handicap,
        handicap_status: "verified",
        handicap_verified_at: now,
        sgt_verified_at: member.sgt_verified_at ?? now,
        updated_at: now,
      })
      .eq("id", member.id);
    if (!updateError) {
      updated += 1;
      await database().from("cgl_audit_events").insert({
        actor,
        action: "sgt_handicap_sync",
        entity: "member",
        entity_id: String(member.id),
        reason: "Updated the linked member from the official SGT Club API",
        before_data: {
          handicap: member.handicap,
          handicap_status: member.handicap_status,
        },
        after_data: { handicap, handicap_status: "verified" },
      });
    }
  }
  return updated;
}

// Object key order can change when JSON goes through Postgres. Array order,
// including the order of holes and standings, is still significant.
export function changedSgtFields(previous: JsonRecord, incoming: JsonRecord) {
  return Object.fromEntries(Object.entries(incoming).filter(([key, value]) =>
    key !== "updated_at" && key !== "synced_at" && !isDeepStrictEqual(previous[key], value),
  ));
}

async function upsertRows(
  table: "cgl_sgt_tours" | "cgl_sgt_tournaments",
  clubSlug: string,
  values: JsonRecord[],
  previous: Map<number, JsonRecord>,
) {
  const key = table === "cgl_sgt_tours" ? "sgt_tour_id" : "sgt_tournament_id";
  const changed: JsonRecord[] = [];
  const checked: number[] = [];
  for (const value of values) {
    const id = Number(value[key]);
    const old = previous.get(id);
    if (!old || Object.keys(changedSgtFields(old, value)).length) {
      changed.push(value);
    } else if (old.synced_at !== value.synced_at) {
      // Partial fetches retain the old synced_at and must not advance freshness.
      checked.push(id);
    }
  }
  const fail = () => new CglSgtError("SGT snapshot could not be saved.", 503, "sgt_snapshot_store_failed");
  if (changed.length) {
    const { error } = await database().from(table).upsert(changed);
    if (error) throw fail();
  }
  if (checked.length) {
    const now = new Date().toISOString();
    const { error } = await database().from(table).update({ synced_at: now, updated_at: now })
      .eq("club_slug", clubSlug).in(key, checked);
    if (error) throw fail();
  }
}

async function performSync(
  clubSlug: string,
  apiKey: string,
  actor: string,
) {
  const warnings: string[] = [];
  const [memberPayload, tourPayload] = await Promise.all([
    safeSgtGet(
      warnings,
      "Club members",
      clubSlug,
      "/members/list",
      apiKey,
    ),
    sgtGet(clubSlug, "/tours/list", apiKey),
  ]);
  if (!isValidSgtCollection(tourPayload)) throw new CglSgtError("SGT returned an unrecognised tour list. Cached data was preserved.", 502, "sgt_invalid_tour_list");
  const [previousTours, previousEvents] = await Promise.all([
    database().from("cgl_sgt_tours").select("*").eq("club_slug", clubSlug),
    database().from("cgl_sgt_tournaments").select("*").eq("club_slug", clubSlug),
  ]);
  if (previousTours.error || previousEvents.error) throw new CglSgtError("Could not read the prior SGT snapshot. No results were replaced.", 503, "sgt_snapshot_read_failed");
  const oldTours = new Map((previousTours.data ?? []).map((row) => [Number(row.sgt_tour_id), row]));
  const oldEvents = new Map((previousEvents.data ?? []).map((row) => [Number(row.sgt_tournament_id), row]));
  const memberRecord = asRecord(memberPayload);
  const clubMembers = payloadRows(memberPayload, ["members", "data", "results"]);
  const inviteLinks = asRecord(memberRecord.links);
  const tours = payloadRows(
    tourPayload,
    ["tours", "data", "results"],
    SGT_MAX_TOURS,
  );
  const tourSnapshots: JsonRecord[] = [];
  const tournamentSnapshots: JsonRecord[] = [];
  const linkedMemberSets: unknown[] = [clubMembers];

  await mapLimited(tours, 3, async (tour) => {
    const tourId = integerValue(tour, ["tourId", "tour_id", "id"]);
    if (tourId === null) {
      warnings.push("One SGT tour was skipped because it had no ID.");
      return;
    }
    const teamTour = booleanValue(tour, ["teamTour", "team_tour", "tourtype"]);
    const [tournamentsPayload, gross, net, stats, roster] = await Promise.all([
      safeSgtGet(
        warnings,
        `Tour ${tourId} tournaments`,
        clubSlug,
        "/tournaments/list",
        apiKey,
        { tourId },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} gross standings`,
        clubSlug,
        "/tours/standings",
        apiKey,
        { tourId, grossOrNet: "gross" },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} net standings`,
        clubSlug,
        "/tours/standings",
        apiKey,
        { tourId, grossOrNet: "net" },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} statistics`,
        clubSlug,
        "/tours/stats",
        apiKey,
        { tourId },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} roster`,
        clubSlug,
        teamTour ? "/tours/teams" : "/tours/members",
        apiKey,
        { tourId },
      ),
    ]);
    linkedMemberSets.push(roster);
    const oldTour = oldTours.get(tourId);
    const snapshot = tourRow(clubSlug, tour, {
      members: teamTour
        ? []
        : roster === null ? oldTour?.members : payloadRows(roster, ["members", "players", "data", "results"]),
      teams: teamTour ? roster === null ? oldTour?.teams : asRecord(asRecord(roster).teams ?? roster) : {},
      standingsGross: gross === null ? oldTour?.standings_gross : payloadRows(gross, ["standings", "results", "data", "rows"]),
      standingsNet: net === null ? oldTour?.standings_net : payloadRows(net, ["standings", "results", "data", "rows"]),
      stats: stats === null ? oldTour?.stats : payloadJson(stats),
    });
    if (snapshot && (oldTour || (gross !== null && net !== null && stats !== null && roster !== null))) {
      if (oldTour && (gross === null || net === null || stats === null || roster === null)) snapshot.synced_at = oldTour.synced_at;
      tourSnapshots.push(snapshot);
    } else return;
    const tournaments = tournamentRows(tournamentsPayload);
    await mapLimited(tournaments, 4, async (tournament) => {
      const tournamentId = integerValue(tournament, [
        "tournamentId",
        "tournament_id",
        "tourneyId",
        "id",
      ]);
      if (tournamentId === null) {
        warnings.push(`One tournament in tour ${tourId} had no ID.`);
        return;
      }
      const [registrations, cardPayload, tournamentStats] = await Promise.all([
        safeSgtGet(
          warnings,
          `Tournament ${tournamentId} registrations`,
          clubSlug,
          "/registrations/view",
          apiKey,
          { tournamentId },
        ),
        safeSgtGet(
          warnings,
          `Tournament ${tournamentId} scorecards`,
          clubSlug,
          "/tournaments/scorecards",
          apiKey,
          { tournamentId },
        ),
        safeSgtGet(
          warnings,
          `Tournament ${tournamentId} statistics`,
          clubSlug,
          "/tournaments/stats",
          apiKey,
          { tournamentId },
        ),
      ]);
      const oldEvent = oldEvents.get(tournamentId);
      const scorecards = checkedSgtCards(cardPayload, oldEvent ?? {}, warnings, tournamentId);
      linkedMemberSets.push(registrations, scorecards);
      const row = tournamentRow(clubSlug, tourId, tournament, {
        registrations: registrations === null ? oldEvent?.registrations : payloadRows(registrations, ["registrations", "results", "data", "rows"]),
        scorecards: scorecards === null ? oldEvent?.scorecards : payloadRows(scorecards, ["scorecards", "results", "data", "rows"]),
        stats: tournamentStats === null ? oldEvent?.stats : payloadJson(tournamentStats),
      });
      if (row && (oldEvent || (registrations !== null && scorecards !== null && tournamentStats !== null))) {
        if (oldEvent && (registrations === null || scorecards === null || tournamentStats === null)) row.synced_at = oldEvent.synced_at;
        row.raw = { ...withWeeklyObservations(clubSlug, tourId, tournamentId, row.raw, oldEvent?.raw,
          scorecards ?? [], String(row.updated_at)), cgl_scores: scoreCheck(oldEvent ?? {},scorecards,String(row.updated_at),tournament) };
        tournamentSnapshots.push(row);
      }
    });
  });

  await upsertRows("cgl_sgt_tours", clubSlug, tourSnapshots, oldTours);
  await upsertRows("cgl_sgt_tournaments", clubSlug, tournamentSnapshots, oldEvents);
  const linkedMembersUpdated = await syncLinkedCglMembers(linkedMemberSets, actor);
  return {
    warnings,
    clubMembers: memberPayload === null ? undefined : clubMembers,
    inviteLinks: memberPayload === null ? undefined : inviteLinks,
    counts: {
      members: clubMembers.length,
      tours: tourSnapshots.length,
      tournaments: tournamentSnapshots.length,
      linkedMembersUpdated,
    },
  };
}

async function performLiveSync(
  clubSlug: string,
  apiKey: string,
) {
  const warnings: string[] = [];
  const now = Date.now();
  const today = cglBrisbaneDay(now);
  const [{ data: storedTours, error: toursError }, { data: storedTournaments, error: tournamentsError }] =
    await Promise.all([
      database()
        .from("cgl_sgt_tours")
        .select("sgt_tour_id,active,start_date,end_date")
        .eq("club_slug", clubSlug)
        .order("active", { ascending: false })
        .order("start_date", { ascending: false }),
      database()
        .from("cgl_sgt_tournaments")
        .select("sgt_tournament_id,sgt_tour_id,status,start_date,end_date,number_holes,raw,scorecards,stats,registrations,synced_at")
        .eq("club_slug", clubSlug)
        .lte("start_date", today)
        .gte("end_date", today)
        .order("start_date", { ascending: false }),
    ]);
  if (toursError || tournamentsError)
    throw new CglSgtError(
      "The current SGT event could not be prepared for refresh.",
      503,
      "sgt_snapshot_read_failed",
    );

  const tournaments = ((storedTournaments ?? []) as JsonRecord[]).filter(
    (tournament) => cglSgtEventIsCurrent(tournament, today),
  );
  const liveTournaments = prioritiseCglSummerSwing(
    tournaments,
    (storedTours ?? []) as JsonRecord[],
    now,
  ).slice(0, tournaments.some((event) => String(event.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID) ? CGL_SUMMER_SWING_ROUND_IDS.length : 6);
  const currentTourIds = new Set(
    liveTournaments
      .map((tournament) => integerValue(tournament, ["sgt_tour_id"]))
      .filter((value): value is number => value !== null),
  );
  const liveTours = prioritiseCglSummerSwing(
    ((storedTours ?? []) as JsonRecord[]).filter(
      (tour) =>
        currentTourIds.has(integerValue(tour, ["sgt_tour_id"]) ?? -1),
    ),
    (storedTours ?? []) as JsonRecord[],
    now,
  ).slice(0, 6);

  let toursUpdated = 0;
  let tournamentsUpdated = 0;
  const currentStandings = new Map<number, JsonRecord>();
  if (liveTours.length) {
    const { data, error } = await database().from("cgl_sgt_tours")
      .select("sgt_tour_id,standings_gross,standings_net,stats")
      .eq("club_slug", clubSlug).in("sgt_tour_id", liveTours.map(tour => tour.sgt_tour_id));
    if (error) throw new CglSgtError("Could not check current SGT standings.", 503, "sgt_snapshot_read_failed");
    for (const tour of data ?? []) currentStandings.set(Number(tour.sgt_tour_id), tour);
  }
  await mapLimited(liveTours, 3, async (tour) => {
    const tourId = integerValue(tour, ["sgt_tour_id"]);
    if (tourId === null) return;
    const [gross, net, stats] = await Promise.all([
      safeSgtGet(
        warnings,
        `Tour ${tourId} gross standings`,
        clubSlug,
        "/tours/standings",
        apiKey,
        { tourId, grossOrNet: "gross" },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} net standings`,
        clubSlug,
        "/tours/standings",
        apiKey,
        { tourId, grossOrNet: "net" },
      ),
      safeSgtGet(
        warnings,
        `Tour ${tourId} statistics`,
        clubSlug,
        "/tours/stats",
        apiKey,
        { tourId },
      ),
    ]);
    const patch: JsonRecord = {
      updated_at: new Date().toISOString(),
    };
    if (gross !== null && net !== null && stats !== null) patch.synced_at = patch.updated_at;
    if (gross !== null)
      patch.standings_gross = payloadRows(gross, ["standings", "results", "data", "rows"]);
    if (net !== null)
      patch.standings_net = payloadRows(net, ["standings", "results", "data", "rows"]);
    if (stats !== null) patch.stats = payloadJson(stats);
    if (gross === null && net === null && stats === null) return;
    const changes = changedSgtFields(currentStandings.get(tourId) ?? {}, patch);
    if (!patch.synced_at && !Object.keys(changes).length) return;
    const { error } = await database()
      .from("cgl_sgt_tours")
      .update({ ...changes, updated_at: patch.updated_at, synced_at: patch.synced_at })
      .eq("club_slug", clubSlug)
      .eq("sgt_tour_id", tourId);
    if (error)
      throw new CglSgtError(
        "Live SGT tour data was received but could not be saved.",
        503,
        "sgt_snapshot_store_failed",
      );
    toursUpdated += 1;
  });

  await mapLimited(liveTournaments, 3, async (tournament) => {
    const tournamentId = integerValue(tournament, ["sgt_tournament_id"]);
    if (tournamentId === null) return;
    const [cardPayload, stats, registrations] = await Promise.all([
      safeSgtGet(
        warnings,
        `Tournament ${tournamentId} scorecards`,
        clubSlug,
        "/tournaments/scorecards",
        apiKey,
        { tournamentId },
      ),
      safeSgtGet(
        warnings,
        `Tournament ${tournamentId} statistics`,
        clubSlug,
        "/tournaments/stats",
        apiKey,
        { tournamentId },
      ),
      safeSgtGet(warnings, `Tournament ${tournamentId} registrations`, clubSlug, "/registrations/view", apiKey, { tournamentId }),
    ]);
    const scorecards = checkedSgtCards(cardPayload, tournament, warnings, tournamentId);
    const patch: JsonRecord = {
      updated_at: new Date().toISOString(),
    };
    if (scorecards !== null && stats !== null && registrations !== null) patch.synced_at = patch.updated_at;
    if (scorecards !== null) {
      patch.scorecards = payloadRows(scorecards, ["scorecards", "results", "data", "rows"]);
      if (clubSlug === CGL_SUMMER_SWING_CLUB && String(tournament.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID) {
        patch.raw = withWeeklyObservations(clubSlug, tournament.sgt_tour_id, tournamentId, tournament.raw, tournament.raw, patch.scorecards, String(patch.updated_at));
      }
    }
    patch.raw = { ...asRecord(patch.raw ?? tournament.raw), cgl_scores: scoreCheck(tournament,scorecards,String(patch.updated_at),{}) };
    if (stats !== null) patch.stats = payloadJson(stats);
    if (registrations !== null) patch.registrations = payloadRows(registrations, ["registrations", "results", "data", "rows"]);
    const changes = changedSgtFields(tournament, patch);
    if (!patch.synced_at && !Object.keys(changes).length) return;
    const { error } = await database()
      .from("cgl_sgt_tournaments")
      .update({ ...changes, updated_at: patch.updated_at, synced_at: patch.synced_at })
      .eq("club_slug", clubSlug)
      .eq("sgt_tournament_id", tournamentId);
    if (error)
      throw new CglSgtError(
        "Live SGT tournament data was received but could not be saved.",
        503,
        "sgt_snapshot_store_failed",
      );
    tournamentsUpdated += 1;
  });

  return {
    warnings,
    counts: {
      tours: toursUpdated,
      tournaments: tournamentsUpdated,
    },
  };
}

async function beginSyncRun(
  clubSlug: string,
  trigger: SyncTrigger,
  actor: string,
) {
  const { data, error } = await database()
    .from("cgl_sgt_sync_runs")
    .insert({ club_slug: clubSlug, trigger, actor, state: "running" })
    .select("id")
    .single();
  if (error || !data)
    throw new CglSgtError(
      "The SGT sync audit record could not be started.",
      503,
      "sgt_sync_store_failed",
    );
  return String(data.id);
}

async function finishSync(
  clubSlug: string,
  leaseToken: string,
  runId: string,
  result: {
    state: "completed" | "partial" | "failed";
    counts?: JsonRecord;
    warnings?: string[];
    error?: string;
    clubMembers?: JsonRecord[];
    inviteLinks?: JsonRecord;
    retryAt?: string;
  },
) {
  const now = new Date().toISOString();
  await database()
    .from("cgl_sgt_sync_runs")
    .update({
      state: result.state,
      counts: result.counts ?? {},
      warnings: result.warnings ?? [],
      error: result.error ?? null,
      completed_at: now,
    })
    .eq("id", runId);
  await database()
    .from("cgl_sgt_connections")
    .update({
      status: result.state === "completed" ? "connected" : result.state === "partial" ? "stale" : "error",
      last_sync_at: now,
      ...(result.state === "completed" ? { last_success_at: now } : {}),
      last_error:
        result.error ??
        (result.warnings?.length
          ? `${result.warnings.length} SGT section(s) will retry automatically.`
          : null),
      ...(result.clubMembers ? { members: result.clubMembers } : {}),
      ...(result.inviteLinks ? { invite_links: result.inviteLinks } : {}),
      lease_token: null,
      lease_until: result.retryAt ?? null,
      updated_at: now,
    })
    .eq("club_slug", clubSlug)
    .eq("lease_token", leaseToken);
}

async function finishLiveSync(
  clubSlug: string,
  leaseToken: string,
  runId: string,
  result: {
    state: "completed" | "partial" | "failed";
    counts?: JsonRecord;
    warnings?: string[];
    error?: string;
    retryAt?: string;
  },
) {
  const now = new Date().toISOString();
  await database()
    .from("cgl_sgt_sync_runs")
    .update({
      state: result.state,
      counts: result.counts ?? {},
      warnings: result.warnings ?? [],
      error: result.error ?? null,
      completed_at: now,
    })
    .eq("id", runId);
  await database()
    .from("cgl_sgt_connections")
    .update({
      status: result.state === "completed" ? "connected" : result.state === "partial" ? "stale" : "error",
      last_live_sync_at: now,
      ...(result.state === "completed" ? { last_live_success_at: now } : {}),
      last_error:
        result.error ??
        (result.warnings?.length
          ? `${result.warnings.length} live SGT section(s) will retry.`
          : null),
      lease_token: null,
      lease_until: result.retryAt ?? null,
      updated_at: now,
    })
    .eq("club_slug", clubSlug)
    .eq("lease_token", leaseToken);
}

export async function connectCglSgt(input: {
  username: unknown;
  password: unknown;
  actor: string;
  reason: string;
  clubSlug?: string;
}) {
  const clubSlug = clubSlugSchema.parse(input.clubSlug ?? CGL_SGT_CLUB_SLUG);
  const credentials = credentialSchema.parse({
    username: input.username,
    password: input.password,
  });
  const response = keyResponseSchema.parse(
    await sgtFormPost(clubSlug, "/apikey/create", credentials),
  );
  if (!response.success)
    throw new CglSgtError(
      "SGT did not approve the club administrator credentials.",
      409,
      "sgt_authorisation_required",
    );
  const expiresAt = await storeApiKey(
    clubSlug,
    response.key,
    response.expires,
    input.actor,
    input.reason,
  );
  await database()
    .from("cgl_settings")
    .update({
      value: {
        mode: "official_club_api",
        club_slug: clubSlug,
        club_id: 1125,
        api_configured: true,
        sync_interval_minutes: 30,
        read_only: true,
      },
      updated_at: new Date().toISOString(),
      updated_by: input.actor,
    })
    .eq("key", "sgt");
  const sync = await runCglSgtSync({
    force: true,
    trigger: "connect",
    actor: input.actor,
    clubSlug,
  });
  return { connected: true, clubSlug, expiresAt, sync };
}

export async function runCglSgtSync(input: {
  force?: boolean;
  trigger?: SyncTrigger;
  actor?: string;
  clubSlug?: string;
}) {
  const clubSlug = clubSlugSchema.parse(input.clubSlug ?? CGL_SGT_CLUB_SLUG);
  const trigger = input.trigger ?? "manual";
  const actor = input.actor?.trim().slice(0, 200) || "sgt-sync";
  const leaseToken = randomUUID();
  const { data: claimed, error: claimError } = await database().rpc(
    "cgl_sgt_claim_sync",
    {
      p_club_slug: clubSlug,
      p_lease_token: leaseToken,
      p_force: input.force === true,
    },
  );
  if (claimError)
    throw new CglSgtError(
      "The SGT sync lock could not be acquired.",
      503,
      "sgt_sync_store_failed",
    );
  if (claimed !== true)
    return {
      status: "skipped",
      message: "SGT is already syncing or the next automatic sync is not due.",
    };
  const runId = await beginSyncRun(clubSlug, trigger, actor);
  try {
    let connection = await loadConnection(clubSlug);
    let apiKey = await validApiKey(clubSlug, connection, actor);
    let snapshot;
    try {
      snapshot = await performSync(clubSlug, apiKey, actor);
    } catch (error) {
      if (
        !(error instanceof CglSgtError) ||
        error.code !== "sgt_authorisation_required"
      )
        throw error;
      apiKey = await refreshApiKey(
        clubSlug,
        actor,
        "Recovered an authorised SGT sync after provider rejection",
      );
      connection = await loadConnection(clubSlug);
      void connection;
      snapshot = await performSync(clubSlug, apiKey, actor);
    }
    const state = snapshot.warnings.length ? "partial" : "completed";
    await finishSync(clubSlug, leaseToken, runId, {
      state,
      counts: snapshot.counts,
      warnings: snapshot.warnings,
      clubMembers: snapshot.clubMembers,
      inviteLinks: snapshot.inviteLinks,
    });
    return {
      status: state,
      counts: snapshot.counts,
      warnings: snapshot.warnings,
    };
  } catch (error) {
    const safeError =
      error instanceof CglSgtError
        ? error
        : new CglSgtError("SGT sync failed. Cached data remains available.");
    await finishSync(clubSlug, leaseToken, runId, {
      state: "failed",
      retryAt: safeError.retryAt,
      error: safeError.message,
    });
    throw safeError;
  }
}

export async function runCglSgtLiveSync(input: {
  actor?: string;
  clubSlug?: string;
} = {}) {
  const clubSlug = clubSlugSchema.parse(input.clubSlug ?? CGL_SGT_CLUB_SLUG);
  const actor = input.actor?.trim().slice(0, 200) || "public-live-pulse";
  const leaseToken = randomUUID();
  const { data: claimed, error: claimError } = await database().rpc(
    "cgl_sgt_claim_live_sync",
    {
      p_club_slug: clubSlug,
      p_lease_token: leaseToken,
    },
  );
  if (claimError)
    throw new CglSgtError(
      "The live SGT refresh lock could not be acquired.",
      503,
      "sgt_live_sync_store_failed",
    );
  if (claimed !== true)
    return {
      status: "skipped",
      message: "The live feed is already current or another refresh is running.",
    };

  const runId = await beginSyncRun(clubSlug, "live", actor);
  try {
    const connection = await loadConnection(clubSlug);
    const apiKey = await validApiKey(clubSlug, connection, actor);
    const snapshot = await performLiveSync(clubSlug, apiKey);
    const state = snapshot.warnings.length ? "partial" : "completed";
    await finishLiveSync(clubSlug, leaseToken, runId, {
      state,
      counts: snapshot.counts,
      warnings: snapshot.warnings,
    });
    return {
      status: state,
      counts: snapshot.counts,
      warnings: snapshot.warnings,
    };
  } catch (error) {
    const safeError =
      error instanceof CglSgtError
        ? error
        : new CglSgtError(
            "The live SGT refresh failed. Last confirmed data remains available.",
          );
    await finishLiveSync(clubSlug, leaseToken, runId, {
      state: "failed",
      retryAt: safeError.retryAt,
      error: safeError.message,
    });
    throw safeError;
  }
}

export async function setCglSgtSyncEnabled(input: {
  enabled: boolean;
  actor: string;
  reason: string;
  clubSlug?: string;
}) {
  const clubSlug = clubSlugSchema.parse(input.clubSlug ?? CGL_SGT_CLUB_SLUG);
  const connection = await loadConnection(clubSlug);
  const { error } = await database()
    .from("cgl_sgt_connections")
    .update({
      sync_enabled: input.enabled,
      status: input.enabled
        ? connection.api_key_secret_id
          ? "connected"
          : "disconnected"
        : "disconnected",
      updated_at: new Date().toISOString(),
    })
    .eq("club_slug", clubSlug);
  if (error)
    throw new CglSgtError("The automatic SGT sync setting was not saved.");
  await database().from("cgl_audit_events").insert({
    actor: input.actor,
    action: input.enabled ? "sgt_sync_enabled" : "sgt_sync_paused",
    entity: "sgt_connection",
    entity_id: clubSlug,
    reason: input.reason,
    before_data: { sync_enabled: connection.sync_enabled },
    after_data: { sync_enabled: input.enabled },
  });
  return { clubSlug, enabled: input.enabled };
}

const PRIVATE_KEY = /(?:email|api.?key|secret|password|token|phone|address|game.?id|user.?id|player.?id|registration.?id|scorecard.?id|team.?id|opponent.?id)/i;

export function sanitizeSgtPublic(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (Array.isArray(value))
    return value.slice(0, SGT_MAX_ROWS).map((item) => sanitizeSgtPublic(item, depth + 1));
  if (!value || typeof value !== "object")
    return typeof value === "string" && value.length > 1_000
      ? value.slice(0, 1_000)
      : value;
  return Object.fromEntries(
    Object.entries(value as JsonRecord)
      .filter(([key]) => !PRIVATE_KEY.test(key))
      .map(([key, item]) => [key, sanitizeSgtPublic(item, depth + 1)]),
  );
}
