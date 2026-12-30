import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { sharePublicLoad } from "@/lib/cgl-public-load";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const planCodes = ["annual", "monthly", "weekly", "casual_registration", "casual_season"] as const;

// Only the anonymous catalogue is shared. Payment quotes and purchases stay uncached.
const readCatalogue = sharePublicLoad(async () => {
    const db = getSupabaseAdmin();
    const [plans, seasons] = await Promise.all([
      db.from("cgl_plans").select("code,name,price_cents,billing_interval,auto_renew")
        .eq("active", true).in("code", planCodes),
      db.from("cgl_seasons").select("id,name,status,ends_at,config")
        .in("status", ["registration","published","active"]),
    ]);
    if (plans.error || !plans.data?.length) throw new Error("Memberships unavailable");
    const now = Date.now();
    const open = (seasons.error ? [] : seasons.data ?? []).flatMap(({id,name,ends_at,config}) => {
      if (ends_at && !(Date.parse(ends_at) > now)) return [];
      const opens = config?.entry_opens_at;
      if (config?.regulation === "hidden-gems-2027-v1" && (config.schedule_approved !== true || !opens)) return [];
      if (opens && !(Date.parse(opens) <= now)) return [];
      return [{id,name}];
    });
    return {status:"ready",plans:plans.data,seasons:open,seasonError:Boolean(seasons.error)};
}, 0, 3_000);

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const catalogue = await readCatalogue();
    return Response.json(catalogue, {
      headers: catalogue.seasonError ? headers : {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Vercel-CDN-Cache-Control": "public, s-maxage=30",
      },
    });
  } catch {
    return Response.json({status:"error",message:"Membership pricing is temporarily unavailable. Please retry."}, {status:503,headers});
  }
}

// Old Square returns use /status. New purchases must start with a CGS session.
export async function POST() {
  return Response.json(
    { error: "Sign in or create a CGS account to purchase a membership. Reopen the Join page to continue.", signIn: "/cgl/join" },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}
