import { getSgtPublicEventStats, getSummerCourseShots } from "@/lib/cgl-sgt-event-stats-server";
import { CGL_SUMMER_SWING_ROUND_IDS, CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function GET(request: Request) {
  if(process.env.NODE_ENV==="development" && process.env.CGL_FIXTURE_PREVIEW==="1")return Response.json({});
  const query = new URL(request.url).searchParams;
  const id = query.get("tournament") ?? "";
  const series = !id && query.get("tour") === CGL_SUMMER_SWING_TOUR_ID;
  if (!series && !CGL_SUMMER_SWING_ROUND_IDS.includes(id))
    return Response.json({ message: "Unknown Summer Swing tournament." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const result = await (series ? getSummerCourseShots() : getSgtPublicEventStats(id));
  if (!result)
    return Response.json({ closest: null, drivingDistance: null, feetPuttsMade: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(result, { headers: {
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Vercel-CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
  } });
}
