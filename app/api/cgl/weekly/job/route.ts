import { isCglRoundEmailJobAuthorized } from "@/lib/cgl-round-email-delivery";
import { runCglWeeklyDelivery } from "@/lib/cgl-weekly-server";

export const runtime = "nodejs";
export const maxDuration = 90;
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!isCglRoundEmailJobAuthorized(request.headers.get("authorization"), process.env.CGL_WEEKLY_JOB_SECRET ?? ""))
    return Response.json({status:"unavailable"},{status:404,headers});
  if (process.env.VERCEL_ENV !== "production" || process.env.CGL_WEEKLY_ENABLED !== "true")
    return Response.json({status:"disabled"},{headers});
  try {
    return Response.json(await runCglWeeklyDelivery(),{headers});
  } catch {
    console.error("[CGL Weekly] Batch needs review.");
    return Response.json({status:"unavailable"},{status:503,headers});
  }
}
