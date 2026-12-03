"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminAuthenticated } from "@/lib/admin-auth";
import { normalizeString } from "@/lib/form-utils";
import {
  createPar3Player,
  generatePar3Knockout,
  generatePar3PoolFixtures,
  allocatePar3Pools,
  recordPar3KnockoutWinner,
  resetPar3KnockoutMatch,
  startPar3KnockoutMatch,
  updatePar3PoolCount,
  updatePar3TournamentFormat,
  updatePar3EventSettings,
  updatePar3CtpDistance,
  updatePar3CtpQualifiers,
  updatePar3Player,
  updatePar3PoolMatch,
  type Par3PlayerInput,
} from "@/lib/par3-showdown";
import type {
  Par3Phase,
  Par3TeeCategory,
} from "@/lib/par3-showdown-types";

const phases: Par3Phase[] = [
  "registrations",
  "pools",
  "ctp",
  "knockout",
  "complete",
];
const teeCategories: Par3TeeCategory[] = [
  "championship",
  "ladies",
  "junior",
];

function parseNumber(value: FormDataEntryValue | null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalNumber(value: FormDataEntryValue | null) {
  const normalized = normalizeString(value, 10);
  return normalized ? parseNumber(normalized) : null;
}

function parsePlayerInput(formData: FormData): Par3PlayerInput {
  const teeCategory = normalizeString(formData.get("tee_category"), 30);

  return {
    eventId: parseNumber(formData.get("event_id")) ?? 0,
    name: normalizeString(formData.get("name"), 100),
    phone: normalizeString(formData.get("phone"), 40),
    teeCategory: teeCategories.includes(teeCategory as Par3TeeCategory)
      ? (teeCategory as Par3TeeCategory)
      : "championship",
    poolNumber: parseOptionalNumber(formData.get("pool_number")),
    poolRankOverride: parseOptionalNumber(formData.get("pool_rank_override")),
    displayOrder: parseNumber(formData.get("display_order")) ?? 99,
    consent: formData.get("consent") === "on",
    isWithdrawn: formData.get("is_withdrawn") === "on",
  };
}

function revalidatePar3() {
  revalidatePath("/cgs");
  revalidatePath("/clubhouse-admin");
  revalidatePath("/clubhouse-admin/par3");
  revalidatePath("/clubhouse-admin/par3/print");
  revalidatePath("/api/par3-showdown");
  revalidatePath("/stream/par3-showdown");
}

export async function updatePar3CtpWinnerAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const playerId = parseOptionalNumber(formData.get("player_id"));
  const rankedPlayerIds = Array.from({ length: 64 }, (_, index) => index + 1).map((rank) =>
    parseOptionalNumber(formData.get(`qualifier_${rank}`))
  );
  while (rankedPlayerIds.length && rankedPlayerIds.at(-1) === null) rankedPlayerIds.pop();
  const qualifierIds = playerId !== null ? [playerId] : rankedPlayerIds;

  if (!eventId) {
    redirect(noticeUrl("ctp-failed", "ctp-playoff"));
  }

  try {
    await updatePar3CtpQualifiers(eventId, qualifierIds);
  } catch (error) {
    console.error("Update Par 3 CTP winner error:", error);
    redirect(noticeUrl("ctp-failed", "ctp-playoff"));
  }

  revalidatePar3();
  redirect(noticeUrl(qualifierIds.some((id) => id !== null) ? "ctp-saved" : "ctp-reset", "ctp-playoff"));
}

export async function updatePar3PoolCountAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const poolCount = parseNumber(formData.get("pool_count"));

  if (!eventId || poolCount === null || !Number.isInteger(poolCount) || poolCount < 1 || poolCount > 16) {
    redirect(noticeUrl("pool-format-failed", "entrants"));
  }

  try {
    await updatePar3PoolCount(eventId, poolCount);
  } catch (error) {
    console.error("Update Par 3 pool count error:", error);
    redirect(noticeUrl("pool-format-failed", "entrants"));
  }

  revalidatePar3();
  redirect(noticeUrl("pool-format-saved", "entrants"));
}

export async function updatePar3TournamentFormatAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const finalsSize = parseNumber(formData.get("finals_size"));
  const finalsFormatValue = normalizeString(formData.get("finals_format"), 40);
  const finalsFormat = finalsFormatValue || undefined;
  const rawSizes = normalizeString(formData.get("pool_sizes"), 200);
  let poolSizes: unknown;
  try {
    poolSizes = JSON.parse(rawSizes);
  } catch {
    redirect(noticeUrl("pool-format-failed", "entrants"));
  }
  if (!eventId || !Number.isInteger(eventId) || !Array.isArray(poolSizes) ||
      poolSizes.some((size) => typeof size !== "number" || !Number.isInteger(size)) ||
      finalsSize === null || !Number.isInteger(finalsSize) ||
      (finalsFormat !== undefined && finalsFormat !== "standard" && finalsFormat !== "pool_winners_ctp_bye")) {
    redirect(noticeUrl("pool-format-failed", "entrants"));
  }
  try {
    await updatePar3TournamentFormat(eventId, { poolSizes: poolSizes as number[], finalsSize, ...(finalsFormat ? { finalsFormat } : {}) });
  } catch (error) {
    console.error("Update Par 3 tournament format error:", error);
    redirect(noticeUrl("pool-format-failed", "entrants", error instanceof Error ? error.message : ""));
  }
  revalidatePar3();
  redirect(noticeUrl("pool-format-saved", "entrants"));
}

export async function allocatePar3PoolsAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const method = normalizeString(formData.get("method"), 20);
  if (!eventId || !Number.isInteger(eventId) || (method !== "seeded" && method !== "random")) {
    redirect(noticeUrl("pool-allocation-failed", "entrants"));
  }
  try {
    await allocatePar3Pools(eventId, method);
  } catch (error) {
    console.error("Allocate Par 3 pools error:", error);
    redirect(noticeUrl("pool-allocation-failed", "entrants", error instanceof Error ? error.message : ""));
  }
  revalidatePar3();
  redirect(noticeUrl("pool-allocation-saved", "entrants"));
}

function noticeUrl(notice: string, anchor = "", detail = "") {
  const query = new URLSearchParams({ notice });
  if (detail) query.set("detail", detail.slice(0, 240));
  return `/clubhouse-admin/par3?${query}${anchor ? `#${anchor}` : ""}`;
}

export async function updatePar3EventAction(formData: FormData) {
  await requireAdminAuthenticated();

  const eventId = parseNumber(formData.get("event_id"));
  const phaseValue = normalizeString(formData.get("current_phase"), 30);
  const currentPhase = phases.includes(phaseValue as Par3Phase)
    ? (phaseValue as Par3Phase)
    : "registrations";

  if (!eventId) {
    redirect(noticeUrl("settings-failed"));
  }

  try {
    await updatePar3EventSettings(eventId, {
      statusLabel:
        normalizeString(formData.get("status_label"), 80) ||
        "Registrations open",
      publicMessage: normalizeString(formData.get("public_message"), 300),
      currentPhase,
      youtubeUrl: normalizeString(formData.get("youtube_url"), 400),
      isLive: formData.get("is_live") === "on",
      registrationsOpen: formData.get("registrations_open") === "on",
    });
  } catch (error) {
    console.error("Update Par 3 event error:", error);
    redirect(noticeUrl("settings-failed"));
  }

  revalidatePar3();
  redirect(noticeUrl("settings-saved"));
}

export async function createPar3PlayerAction(formData: FormData) {
  await requireAdminAuthenticated();
  const input = parsePlayerInput(formData);

  if (!input.eventId || !input.name || !input.phone || !input.consent) {
    redirect(noticeUrl("player-check", "entrants"));
  }

  try {
    await createPar3Player(input);
  } catch (error) {
    console.error("Create Par 3 player error:", error);
    redirect(noticeUrl("player-failed", "entrants"));
  }

  revalidatePar3();
  redirect(noticeUrl("player-added", "entrants"));
}

export async function updatePar3PlayerAction(formData: FormData) {
  await requireAdminAuthenticated();
  const playerId = parseNumber(formData.get("player_id"));
  const input = parsePlayerInput(formData);

  if (!playerId || !input.eventId || !input.name) {
    redirect(noticeUrl("player-failed", "entrants"));
  }

  try {
    await updatePar3Player(playerId, input);
  } catch (error) {
    console.error("Update Par 3 player error:", error);
    redirect(noticeUrl("player-failed", "entrants"));
  }

  revalidatePar3();
  redirect(noticeUrl("player-saved", `player-${playerId}`));
}

export async function generatePar3PoolFixturesAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));

  if (!eventId) {
    redirect(noticeUrl("fixtures-failed", "pool-play"));
  }

  try {
    await generatePar3PoolFixtures(eventId);
  } catch (error) {
    console.error("Generate Par 3 fixtures error:", error);
    redirect(noticeUrl("fixtures-failed", "pool-play"));
  }

  revalidatePar3();
  redirect(noticeUrl("fixtures-created", "pool-play"));
}

export async function updatePar3PoolMatchAction(formData: FormData) {
  await requireAdminAuthenticated();
  const matchId = parseNumber(formData.get("match_id"));
  const winnerId = parseOptionalNumber(formData.get("winner_id"));
  const bayNumber = parseOptionalNumber(formData.get("bay_number"));
  const requestedStatus = normalizeString(formData.get("match_status"), 20);
  const matchStatus =
    requestedStatus === "scheduled" || requestedStatus === "live"
      ? requestedStatus
      : null;

  if (!matchId) {
    redirect(noticeUrl("result-failed", "pool-play"));
  }

  try {
    await updatePar3PoolMatch(matchId, winnerId, bayNumber, matchStatus);
  } catch (error) {
    console.error("Update Par 3 pool match error:", error);
    redirect(noticeUrl("result-failed", "pool-play"));
  }

  revalidatePar3();
  redirect(noticeUrl("result-saved", `match-${matchId}`));
}

export async function updatePar3CtpDistanceAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const playerId = parseNumber(formData.get("player_id"));
  const distanceCm = parseOptionalNumber(formData.get("distance_cm"));

  if (!eventId || !playerId) {
    redirect(noticeUrl("ctp-distance-failed", "ctp-playoff"));
  }

  try {
    await updatePar3CtpDistance(eventId, playerId, distanceCm);
  } catch (error) {
    console.error("Update Par 3 CTP distance error:", error);
    redirect(noticeUrl("ctp-distance-failed", "ctp-playoff"));
  }

  revalidatePar3();
  redirect(noticeUrl("ctp-distance-saved", "ctp-playoff"));
}

export async function generatePar3KnockoutAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));

  if (!eventId) {
    redirect(noticeUrl("knockout-failed", "finals"));
  }

  try {
    await generatePar3Knockout(eventId);
  } catch (error) {
    console.error("Generate Par 3 knockout error:", error);
    redirect(noticeUrl("knockout-failed", "finals"));
  }

  revalidatePar3();
  redirect(noticeUrl("knockout-created", "finals"));
}

export async function recordPar3KnockoutWinnerAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const matchId = parseNumber(formData.get("match_id"));
  const winnerSide = parseNumber(formData.get("winner_side"));

  if (
    eventId === null ||
    eventId <= 0 ||
    matchId === null ||
    (winnerSide !== 1 && winnerSide !== 2)
  ) {
    redirect(noticeUrl("final-result-failed", "finals"));
  }

  try {
    await recordPar3KnockoutWinner(eventId, matchId, winnerSide as 1 | 2);
  } catch (error) {
    console.error("Record Par 3 finals winner error:", error);
    redirect(noticeUrl("final-result-failed", "finals"));
  }

  revalidatePar3();
  redirect(noticeUrl("final-result-saved", "finals"));
}

export async function startPar3KnockoutMatchAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const matchId = parseNumber(formData.get("match_id"));

  if (eventId === null || eventId <= 0 || matchId === null) {
    redirect(noticeUrl("final-live-failed", "finals"));
  }

  try {
    await startPar3KnockoutMatch(eventId, matchId);
  } catch (error) {
    console.error("Start Par 3 finals match error:", error);
    redirect(noticeUrl("final-live-failed", "finals"));
  }

  revalidatePar3();
  redirect(noticeUrl("final-live", "finals"));
}

export async function resetPar3KnockoutMatchAction(formData: FormData) {
  await requireAdminAuthenticated();
  const eventId = parseNumber(formData.get("event_id"));
  const matchId = parseNumber(formData.get("match_id"));

  if (eventId === null || eventId <= 0 || matchId === null) {
    redirect(noticeUrl("final-reset-failed", "finals"));
  }

  try {
    await resetPar3KnockoutMatch(eventId, matchId);
  } catch (error) {
    console.error("Reset Par 3 finals match error:", error);
    redirect(noticeUrl("final-reset-failed", "finals"));
  }

  revalidatePar3();
  redirect(noticeUrl("final-reset", "finals"));
}
