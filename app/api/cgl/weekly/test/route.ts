import { configuredWeeklyTest, sendCglWeeklyTest } from "@/lib/cgl-weekly-server";

export const runtime = "nodejs";
export const maxDuration = 45;
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const config = configuredWeeklyTest(request.headers.get("authorization"));
  if (!config) return Response.json({status:"unavailable"},{status:404,headers});
  try {
    const result = await sendCglWeeklyTest(config);
    return Response.json(result,{status:result.status==="accepted" ? 200 : result.status.startsWith("no_") ? 409 : 502,headers});
  } catch {
    return Response.json({status:"unconfirmed"},{status:503,headers});
  }
}
