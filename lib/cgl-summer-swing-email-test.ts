import "server-only";
import { createHash } from "node:crypto";
import { getCglRoundEmailConfig, isCglRoundEmailJobAuthorized } from "./cgl-round-email-delivery";
import { isCglReminderAddress } from "./cgl-round-email";
import { renderSummerSwingRecap, type SummerSwingRecapResult } from "./cgl-summer-swing-email";
import { CGL_SUMMER_SWING_BONUS_ID, CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_TOUR_ID } from "./cgl-summer-swing";
import { formatSgtToPar, sgtCardProgress, sgtEventHoleCount, sgtNumber, sgtPlayerName, sgtPlayerRef, sgtRows, sgtScore } from "./cgl-sgt-live";
import { getSharedSgtSnapshot } from "./cgl-sgt-snapshot";

const profileRefPattern = /^p_[A-Za-z0-9_-]{24}$/;
const closeDate = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Brisbane", weekday: "long", day: "numeric", month: "long", year: "numeric",
});

export function getSummerSwingEmailTestConfig(authorization: string | null, env = process.env, now = Date.now()) {
  if (env.VERCEL_ENV !== "production" || !env.CGL_ROUND_EMAIL_TEST_GRANT) return null;
  try {
    const grant = JSON.parse(env.CGL_ROUND_EMAIL_TEST_GRANT) as Record<string, unknown>;
    const { secret, to, playerRef, expiresAt } = grant;
    if (typeof secret !== "string" || !isCglRoundEmailJobAuthorized(authorization, secret)
      || typeof to !== "string" || !isCglReminderAddress(to)
      || typeof playerRef !== "string" || !profileRefPattern.test(playerRef)
      || typeof expiresAt !== "string") return null;
    const expires = Date.parse(expiresAt);
    // The provider's idempotency key lasts 24 hours. No grant can outlive it.
    if (!Number.isFinite(expires) || expires <= now || expires - now > 2 * 60 * 60_000) return null;
    const { apiKey, sender, replyTo } = getCglRoundEmailConfig(env);
    if (!apiKey.startsWith("re_") || !isCglReminderAddress(sender) || (replyTo && !isCglReminderAddress(replyTo))) return null;
    const sendId = createHash("sha256").update(secret).digest("hex").slice(0, 32);
    return { to, playerRef, apiKey, sender, replyTo, sendId };
  } catch {
    return null;
  }
}

export function getSummerSwingEmailTestMessage(sgt: { tours: unknown; tournaments: unknown }, playerRef: string) {
  const tour = sgtRows(sgt.tours).find((item) => String(item.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  if (!tour) return null;
  const events = sgtRows(sgt.tournaments).filter((event) => String(event.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
  const personalResults: SummerSwingRecapResult[] = [];
  const names = new Set<string>();
  for (const [index, eventId] of [...CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_BONUS_ID].entries()) {
    const event = events.find((candidate) => String(candidate.sgt_tournament_id) === eventId);
    if (!event || typeof event.course_name !== "string") continue;
    const cards = sgtRows(event.scorecards);
    const expected = sgtEventHoleCount(event, cards, sgtRows(event.registrations));
    const verified = cards.filter((card) => sgtPlayerRef(card) === playerRef && sgtCardProgress(card, expected).completed);
    if (verified.length !== 1) continue;
    const card = verified[0];
    const gross = sgtScore(card, "gross"), nett = sgtScore(card, "net");
    if (gross === null || nett === null) continue;
    const grossToPar = sgtNumber(card.toPar_gross), nettToPar = sgtNumber(card.toPar_net);
    names.add(sgtPlayerName(card));
    personalResults.push({
      course: event.course_name, label: eventId === CGL_SUMMER_SWING_BONUS_ID ? "Bonus round" : `Round ${index + 1}`,
      gross, nett, grossToPar: formatSgtToPar(grossToPar), nettToPar: formatSgtToPar(nettToPar),
    });
  }
  if (!personalResults.length || names.size !== 1 || names.has("Player")) return null;
  const roundOne = events.find((event) => String(event.sgt_tournament_id) === CGL_SUMMER_SWING_EVENT_IDS[0]);
  const closing = Date.parse(`${tour.end_date}T12:00:00+10:00`);
  return renderSummerSwingRecap({
    name: [...names][0], closingDay: Number.isFinite(closing) ? closeDate.format(closing) : null,
    roundOneCardCount: roundOne ? sgtRows(roundOne.scorecards).length : null,
    profileRef: playerRef, personalResults, test: true,
  });
}

export async function sendSummerSwingEmailTest(
  config: NonNullable<ReturnType<typeof getSummerSwingEmailTestConfig>>,
  send: typeof fetch = fetch,
  getSnapshot = getSharedSgtSnapshot,
) {
  const { sgt } = await getSnapshot();
  const message = getSummerSwingEmailTestMessage(sgt, config.playerRef);
  if (!message) return { status: "no_verified_results" as const };
  return submitCglOneRecipientEmail(config, message, send);
}

export async function submitCglOneRecipientEmail(
  config: NonNullable<ReturnType<typeof getSummerSwingEmailTestConfig>>,
  message: { subject: string; text: string; html: string },
  send: typeof fetch = fetch,
) {
  const response = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json",
      "Idempotency-Key": `cgl-recap-test/${config.sendId}`,
    },
    body: JSON.stringify({
      from: `Crossodog Golf League <${config.sender}>`, to: [config.to],
      reply_to: config.replyTo || undefined, ...message,
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return { status: "provider_rejected" as const, providerStatus: response.status };
  const body = await response.json() as { id?: unknown };
  return typeof body.id === "string" && /^[a-f0-9-]{36}$/i.test(body.id)
    ? { status: "accepted" as const, id: body.id } : { status: "unconfirmed" as const };
}
