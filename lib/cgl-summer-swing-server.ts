import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { connection } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { sharePublicLoad } from "./cgl-public-load";
import {
  CGL_SUMMER_SWING_CLUB,
  CGL_SUMMER_SWING_TOUR_ID,
  couldFeatureCglSummerSwing,
  shouldFeatureCglSummerSwing,
  type SummerSwingSchedule,
} from "@/lib/cgl-summer-swing";

const emptySchedule: SummerSwingSchedule = { tour: null, rounds: [] };

const readSchedule = unstable_cache(
  sharePublicLoad(async (): Promise<SummerSwingSchedule> => {
    const db = getSupabaseAdmin();
    const tourId = Number(CGL_SUMMER_SWING_TOUR_ID);
    const [tour, rounds] = await Promise.all([
      db.from("cgl_sgt_tours").select("start_date,end_date,synced_at")
        .eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", tourId)
        .abortSignal(AbortSignal.timeout(3000)).maybeSingle(),
      db.from("cgl_sgt_tournaments").select("sgt_tournament_id,sgt_tour_id,name,course_name,status,start_date,end_date")
        .eq("club_slug", CGL_SUMMER_SWING_CLUB).eq("sgt_tour_id", tourId)
        .order("sgt_tournament_id").abortSignal(AbortSignal.timeout(3000)),
    ]);
    if (tour.error || rounds.error) throw new Error("Schedule unavailable");
    return { tour: tour.data ?? null, rounds: rounds.data ?? [] };
  }, 0, 30_000),
  ["cgl-summer-schedule-v1", CGL_SUMMER_SWING_CLUB, CGL_SUMMER_SWING_TOUR_ID],
  { revalidate: 300 },
);

const loadSummerSwing = cache(async (): Promise<SummerSwingSchedule> => {
  try {
    return await readSchedule();
  } catch {
    return emptySchedule;
  }
});

export const getCglRequestTime = cache(async () => {
  await connection();
  return Date.now();
});

export const getCglSummerSwingContext = cache(async () => {
  const now = await getCglRequestTime();
  const schedule = couldFeatureCglSummerSwing(now) ? await loadSummerSwing() : emptySchedule;
  return { now, schedule, featured: shouldFeatureCglSummerSwing(now, schedule.tour) };
});

export async function getCglSummerSwingPageData() {
  const [now, schedule] = await Promise.all([getCglRequestTime(), loadSummerSwing()]);
  return { now, schedule };
}
