import { getSgtPublicEventStats } from "@/lib/cgl-sgt-event-stats-server";
import { CGL_SUMMER_SWING_ROUND_IDS } from "@/lib/cgl-summer-swing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("tournament") ?? "";
  if (!CGL_SUMMER_SWING_ROUND_IDS.includes(id))
    return Response.json({ message: "Unknown Summer Swing tournament." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const result = await getSgtPublicEventStats(id);
  if (!result)
    return Response.json({ closest: null, drivingDistance: null, feetPuttsMade: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(result, { headers: {
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Vercel-CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
  } });
}
