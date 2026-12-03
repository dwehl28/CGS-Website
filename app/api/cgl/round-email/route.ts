import { getCglRoundEmailConfig, isCglRoundEmailJobAuthorized, runCglRoundEmailDelivery } from "@/lib/cgl-round-email-delivery";

export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const config = getCglRoundEmailConfig();
  if (!isCglRoundEmailJobAuthorized(request.headers.get("authorization"), config.jobSecret))
    return Response.json({ error: "Not authorised." }, { status: 403, headers });
  if (!config.enabled) return Response.json({ status: "disabled" }, { headers });
  try {
    return Response.json({ status: "ready", ...await runCglRoundEmailDelivery(config) }, { headers });
  } catch {
    console.error("[CGL round email] Scheduled batch failed. Check database and provider readiness.");
    return Response.json({ error: "Round email delivery needs review." }, { status: 503, headers });
  }
}
