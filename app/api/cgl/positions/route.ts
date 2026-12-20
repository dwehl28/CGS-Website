
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";
export async function GET(){
  if(process.env.NEXT_PUBLIC_CGL_REPORTS!=="true")return new Response(null,{status:404});
  const {data,error}=await getSupabaseAdmin().from("cgl_position_history").select("captured,positions")
    .eq("tour",CGL_SUMMER_SWING_TOUR_ID).lte("captured",new Date(Date.now()-86400000).toISOString()).order("captured",{ascending:false}).limit(1).maybeSingle();
  return Response.json(error?null:data,{headers:{"Cache-Control":"public, s-maxage=300"}});
}
