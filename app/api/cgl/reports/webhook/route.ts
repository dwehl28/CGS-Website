
import { createHmac,timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { checked,secret } from "@/lib/cgl-report-server";
import { recipientHash } from "@/lib/cgl-performance-queue";

export async function POST(request:Request) {
  const key=process.env.CGL_REPORT_WEBHOOK_SECRET, raw=await request.text();
  const id=request.headers.get("svix-id"), time=request.headers.get("svix-timestamp");
  if(!key?.startsWith("whsec_") || key.length<24 || !id || !time || !/^\d+$/.test(time) || Math.abs(Date.now()-Number(time)*1000)>300000)
    return new Response(null,{status:403});
  const signature=createHmac("sha256",Buffer.from(key.slice(6),"base64")).update([id,time,raw].join(".")).digest();
  if(!request.headers.get("svix-signature")?.split(" ").some(part=>{
    const value=Buffer.from(part.slice(3),"base64");
    return part.startsWith("v1,")&&value.length===signature.length&&timingSafeEqual(signature,value);
  }))return new Response(null,{status:403});
  const {type,data}=JSON.parse(raw);
  if(["email.bounced","email.complained","email.suppressed","email.delivered"].includes(type)&&typeof data?.email_id==="string"){
    const state=type.slice(6), client=getSupabaseAdmin();
    if(state!=="delivered" && Array.isArray(data.to)){
      for(const email of data.to) if(typeof email==="string")
        checked(await client.from("cgl_report_suppressions").upsert({recipient_hash:recipientHash(email,secret()),reason:state}));
    }
    checked(await client.from("cgl_round_reports").update({state,updated_at:new Date().toISOString()}).eq("provider_id",data.email_id)
      .in("state",state==="delivered"?["accepted"]:["accepted","delivered"]));
  }
  return new Response(null,{status:204});
}
