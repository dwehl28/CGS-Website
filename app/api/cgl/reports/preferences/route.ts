
import { cglApiFailure,CglApiError,getCglMemberIdentity,readCglBody,verifyCglOrigin } from "@/lib/cgl-platform";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { checked,secret,entrant } from "@/lib/cgl-report-server";
import { validGrant,recipientHash } from "@/lib/cgl-performance-queue";
import { serviceAccess,serviceEnabled } from "@/lib/cgl-report-service";

export async function POST(request:Request){
  try{
    verifyCglOrigin(request);
    const body=await readCglBody(request), client=getSupabaseAdmin();
    const deny=()=>new CglApiError("Sign in or request a fresh preferences link from CGL.",403);
    const token=typeof body.grant==="string"?body.grant:"";
    const query=client.from("cgl_report_contacts").select("*");
    const identity=token?null:await getCglMemberIdentity(request);
    if(!token&&!identity?.memberId)throw deny();
    const contacts=checked(await (token?query.eq("id",token.split(".")[0]):query.eq("member_id",identity!.memberId)))??[];
    const available=contacts.filter(c=>token?validGrant(token,c.id,c.verified_at,secret(),Date.now()):
      c.recipient_hash===recipientHash(identity!.email,secret()));
    if(token&&!available.length)throw deny();
    const result=[];
    for(const c of available){
      if(body.id===c.id && typeof body.enabled==="boolean"){
        if(body.enabled && (await entrant(c.tour,c.player_ref))?.hash!==c.recipient_hash)throw deny();
        const stamp=new Date().toISOString();
        const saved=checked(await client.from("cgl_report_contacts").update(body.enabled?{opted_at:stamp,disabled_at:null}:{disabled_at:stamp})
          .eq("id",c.id).eq("verified_at",c.verified_at).select("*").single());
        Object.assign(c,saved);
      }
      const history=checked(await client.from("cgl_round_reports").select("id,state,payload,kind,created_at").eq("player_ref",c.player_ref)
        .eq("tour",c.tour).eq("recipient_hash",c.recipient_hash).in("state",["accepted","delivered"]).order("created_at",{ascending:false}).limit(40));
      result.push({id:c.id,tour:c.tour,enabled:!!serviceAccess(c,serviceEnabled(c.tour,process.env.CGL_REPORT_MODE)),history});
    }
    return Response.json({contacts:result},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return cglApiFailure(e);}
}
