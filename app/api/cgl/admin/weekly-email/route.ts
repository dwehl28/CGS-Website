import { CglApiError, cglApiFailure, getCglAdminActor, readCglBody, verifyCglOrigin } from "@/lib/cgl-platform";
import { configuredWeeklyTest, manualWeeklyDelivery, queueCglWeeklyRetry, sendCglWeeklyTest, weeklyPreview, writeCglWeeklySettings } from "@/lib/cgl-weekly-server";
import { weeklyOptions } from "@/lib/cgl-weekly";

export const dynamic = "force-dynamic";
export const maxDuration = 90;
const headers = { "Cache-Control": "no-store" };

async function weeklyAdmin(request: Request) {
  const actor = await getCglAdminActor(request);
  if (actor.role === "results_admin") throw new CglApiError("League administrator access is required.",403);
  return actor;
}

export async function GET(request: Request) {
  try {
    await weeklyAdmin(request);
    const { searchParams } = new URL(request.url);
    const competition = searchParams.get("competition");
    if (competition && competition !== "summer-swing") return Response.json({status:"unavailable"},{status:404,headers});
    const preview = await weeklyPreview(searchParams.get("week") ?? undefined,searchParams.get("player") ?? undefined);
    return Response.json(preview ?? {status:"unavailable"},{status:preview ? 200 : 404,headers});
  } catch (error) { return cglApiFailure(error); }
}

export async function POST(request: Request) {
  try {
    verifyCglOrigin(request);
    const actor = await weeklyAdmin(request), value = await readCglBody(request);
    if (value.action === "review_one_off" || value.action === "send_one_off") {
      if (actor.role !== "super_admin") throw new CglApiError("Super administrator access is required.",403);
      if (value.action === "review_one_off") return Response.json(await manualWeeklyDelivery(),{headers});
      if (value.approved !== true || typeof value.week !== "string" || typeof value.expires !== "number" ||
        !Number.isSafeInteger(value.expires) || typeof value.token !== "string")
        throw new CglApiError("Review and approve the exact current audience first.",409);
      return Response.json(await manualWeeklyDelivery({week:value.week,expires:value.expires,token:value.token}),{headers});
    }
    if (value.action === "test") {
      const config = actor.role === "super_admin" ? configuredWeeklyTest() : null;
      if (!config || value.player !== config.playerRef) throw new CglApiError("No current test approval for this selection.",409);
      const result = await sendCglWeeklyTest(config);
      return Response.json(result,{status:result.status === "accepted" ? 200 : 502,headers});
    }
    if (value.action === "retry") {
      if (actor.role !== "super_admin" || process.env.CGL_WEEKLY_ENABLED !== "true" || process.env.VERCEL_ENV !== "production" ||
        typeof value.week !== "string" || typeof value.player !== "string" || !await queueCglWeeklyRetry(value.week,value.player))
        throw new CglApiError("This delivery is not eligible for an automatic retry.",409);
      return Response.json({status:"queued"},{headers});
    }
    const enable = value.enabled === true;
    if (enable && (actor.role !== "super_admin" || process.env.CGL_WEEKLY_ENABLED !== "true" || process.env.VERCEL_ENV !== "production"))
      throw new CglApiError("Production sending approval is not installed.",409);
    await writeCglWeeklySettings(actor.id,weeklyOptions({...value,sendAt:"12:00"}),enable);
    return Response.json({status:"saved"},{headers});
  } catch (error) { return cglApiFailure(error); }
}
