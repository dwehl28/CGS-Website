import { timingSafeEqual } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isCglReminderAddress, isCglSetupId, renderCglRoundEmail, type CglRoundEmail } from "@/lib/cgl-round-email";

type ClaimedEmail = Omit<CglRoundEmail, "sgt_setup_id"> & {
  member_id: string;
  claim_id: string;
  attempts: number;
  email: string;
};

export function getCglRoundEmailConfig(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = env.CGL_ROUND_EMAIL_RESEND_KEY?.trim() ?? "";
  const sender = env.CGL_ROUND_EMAIL_FROM?.trim() ?? "";
  const replyTo = env.CGL_ROUND_EMAIL_REPLY_TO?.trim();
  const jobSecret = env.CGL_ROUND_EMAIL_JOB_SECRET?.trim() ?? "";
  const configured = apiKey.startsWith("re_") && isCglReminderAddress(sender)
    && (!replyTo || isCglReminderAddress(replyTo)) && jobSecret.length >= 32;
  const enabled = configured && env.VERCEL_ENV === "production" && env.CGL_ROUND_EMAIL_ENABLED === "true";
  return { configured, enabled, apiKey, sender, replyTo, jobSecret };
}

export function isCglRoundEmailJobAuthorized(authorization: string | null, secret: string) {
  if (secret.length < 32 || !authorization?.startsWith("Bearer ")) return false;
  const expected = Buffer.from(secret);
  const actual = Buffer.from(authorization.slice(7));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

type Outcome =
  | { state: "sent"; provider_id: string; sent_at: string; failure_code: null }
  | { state: "retry" | "failed"; failure_code: string; next_attempt_at: string };

export async function deliverCglRoundEmail(
  entry: ClaimedEmail,
  config: ReturnType<typeof getCglRoundEmailConfig>,
  send: typeof fetch = fetch,
  setupId: string | null = null,
): Promise<Outcome> {
  const failure = (code: string, retryable: boolean): Outcome => ({
    state: retryable && entry.attempts < 3 ? "retry" : "failed",
    failure_code: code, next_attempt_at: new Date(Date.now() + 4 * 60_000).toISOString(),
  });
  if (!config.enabled) return failure("disabled", false);
  if (!isCglReminderAddress(entry.email)) return failure("invalid_recipient", false);
  const message = renderCglRoundEmail({ ...entry, settings: entry.settings ?? {}, sgt_setup_id: setupId });
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `cgl-round-reminder/${entry.week_id}/${entry.member_id}`,
      },
      body: JSON.stringify({
        from: `Crossodog Golf League <${config.sender}>`,
        to: [entry.email],
        reply_to: config.replyTo || undefined,
        ...message,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const gateway = response.status >= 500 || response.status === 429;
      return failure(`resend_${response.status}`, gateway);
    }
    const result = await response.json() as { id?: unknown };
    if (typeof result.id !== "string" || !result.id) return failure("missing_provider_id", true);
    return { state: "sent", provider_id: result.id, sent_at: new Date().toISOString(), failure_code: null };
  } catch {
    return failure("provider_unreachable", true);
  }
}

export async function getVerifiedCglSetupId(
  db: ReturnType<typeof getSupabaseAdmin>,
  entry: Pick<ClaimedEmail, "week_id" | "member_id" | "claim_id" | "email">,
): Promise<string | null> {
  try {
    const { data, error } = await db.rpc("cgl_round_email_setup_candidate", {
      p_week_id: entry.week_id, p_member_id: entry.member_id, p_claim_id: entry.claim_id, p_email: entry.email,
    }).abortSignal(AbortSignal.timeout(4000));
    const candidate = Array.isArray(data) && data.length === 1 ? data[0] : null;
    if (error || typeof candidate?.account_id !== "string" || !isCglSetupId(candidate.sgt_setup_id)) return null;
    const auth = await Promise.race([
      db.auth.admin.getUserById(candidate.account_id),
      wait(4000, null, { ref: false }),
    ]);
    if (!auth) return null;
    const user = auth.data?.user;
    if (auth.error || !user || user.id !== candidate.account_id || !user.email_confirmed_at
      || user.email?.trim().toLowerCase() !== entry.email.trim().toLowerCase()) return null;
    return candidate.sgt_setup_id;
  } catch {
    return null;
  }
}

export async function runCglRoundEmailDelivery(config: ReturnType<typeof getCglRoundEmailConfig>) {
  const summary = { sent: 0, retry: 0, failed: 0 };
  if (!config.enabled) return summary;
  const db = getSupabaseAdmin();
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const { data, error } = await db.rpc("cgl_claim_round_emails", { p_limit: 5 });
    if (error) throw new Error("Could not claim the scheduled round email batch.");
    const batch = (data ?? []) as ClaimedEmail[];
    if (!batch.length) break;
    const setupIds = await Promise.all(batch.map((entry) => getVerifiedCglSetupId(db, entry)));
    await Promise.all(batch.map(async (entry, index) => {
      if (index) await wait(index * 600);
      const outcome = await deliverCglRoundEmail(entry, config, fetch, setupIds[index]);
      const result = await db.from("cgl_round_email_deliveries").update(outcome)
        .eq("week_id", entry.week_id).eq("member_id", entry.member_id)
        .eq("claim_id", entry.claim_id).eq("state", "sending");
      if (result.error) throw new Error("Could not record a round email outcome.");
      summary[outcome.state]++;
    }));
    // Keep batches below the provider's request burst limit, including at the boundary.
    await wait(600);
  }
  return summary;
}

export async function getCglRoundEmailStatus() {
  const { configured, enabled } = getCglRoundEmailConfig();
  try {
    const { data, error } = await getSupabaseAdmin().rpc("cgl_round_email_summary");
    return { configured, enabled, installed: !error, rounds: data ?? [] };
  } catch {
    return { configured, enabled, installed: false, rounds: [] };
  }
}
