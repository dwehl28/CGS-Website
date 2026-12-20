
import { cglApiFailure,CglApiError,getCglAdminActor,getCglSgtPublicSnapshot,readCglBody,verifyCglOrigin } from "@/lib/cgl-platform";
import { sgtPlayerDirectory } from "@/lib/cgl-sgt-player";
import { tours } from "@/lib/cgl-report-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { checked,entrant,ledger,preferenceUrl,reportFeed,secret } from "@/lib/cgl-report-server";
import { revision } from "@/lib/cgl-performance-queue";
import { renderRoundReport } from "@/lib/cgl-performance-email";
import type { Job } from "@/lib/cgl-report-worker";

const json=(data:unknown)=>Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){
  try {
    const actor=await getCglAdminActor(request);
    if(actor.role!=="super_admin")throw new CglApiError("Super administrator required.",403);
    const client=getSupabaseAdmin();
    const jobs=checked(await client.from("cgl_round_reports").select("*").order("updated_at",{ascending:false}).limit(500))??[];
    const interests=checked(await client.from("cgl_report_interest").select("*").limit(200))??[];
    const audit=checked(await client.from("cgl_report_log").select("entity,changed_at,detail").order("id",{ascending:false}).limit(30));
    const feed=(await getCglSgtPublicSnapshot()).sgt;
    const audience=tours.flatMap(tour=>sgtPlayerDirectory(feed,tour).map(p=>({...p,tour})));
    return json({jobs,interests,audit,audience,capture:process.env.CGL_REPORT_CAPTURE==="true",mode:process.env.CGL_REPORT_DELIVERY==="true"?process.env.CGL_REPORT_MODE:"off"});
  }catch(e){return cglApiFailure(e);}
}
export async function POST(request:Request){
  try{
    verifyCglOrigin(request);
    const actor=await getCglAdminActor(request), body=await readCglBody(request);
    if(actor.role!=="super_admin"||body.confirm!==true||secret().length<32)throw new CglApiError("Super administrator approval and report setup required.",403);
    const client=getSupabaseAdmin(),now=new Date().toISOString();
    if(body.action==="link"){
      const tour=String(body.tour), ref=String(body.ref), entered=String(body.entered);
      const owner=await entrant(tour,ref);
      if(!owner||owner.name!==body.name||!(Date.parse(entered)<=Date.now())||!/(Z|[+-]\d\d:\d\d)$/.test(entered))
        throw new CglApiError("Verify exact SGT registration, unique contact and dated entry first.",409);
      const prior=checked(await client.from("cgl_report_contacts").select("*").eq("tour",tour).eq("player_ref",ref).maybeSingle());
      if(prior && prior.recipient_hash!==owner.hash)throw new CglApiError("Resolve the changed contact before issuing another link.",409);
      const record=checked(await client.from("cgl_report_contacts").upsert({tour,player_ref:ref,member_id:owner.member?.id??null,
        verified_at:now,entered_at:entered,verified_by:actor.id,recipient_hash:owner.hash},{onConflict:"tour,player_ref"}).select("*").single());
      return json({link:preferenceUrl(record)});
    }
    const job:Job|null=checked(await client.from("cgl_round_reports").select("*").eq("id",String(body.id)).maybeSingle());
    if(!job)throw new CglApiError("Report not found.",404);
    if(job.updated_at!==body.version)throw new CglApiError("This job changed. Refresh before approving.",409);
    if(body.action==="reconcile" && job.state==="unknown" && typeof body.receipt==="string" && /^[\da-f-]{36}$/i.test(body.receipt)){
      checked(await client.from("cgl_round_reports").update({provider_id:body.receipt,state:"accepted",authorised_by:actor.id,updated_at:now,reason:null})
        .eq("id",job.id).eq("state","unknown").select("id").single());
      return json({status:"reconciled"});
    }
    if(body.action==="retry" && job.state==="failed" && job.reason?.startsWith("Rejected ") ||
      body.action==="backfill" && job.state==="baseline"){
      if(!await ledger.change(job,{state:"ready",due:now,authorised_by:actor.id,backfill:body.action==="backfill"||job.backfill,reason:null}))throw new CglApiError("Refresh the queue.",409);
      return json({status:"queued"});
    }
    const matches=(await reportFeed()).roundList.filter(c=>c.logical===job.logical_round && c.report.parts[0].tour===job.tour && c.report.parts[0].ref===job.player_ref);
    if(matches.length!==1)throw new CglApiError("No unambiguous current result.",409);
    const payload=matches[0].report, rev=revision(payload);
    if(body.action==="preview")return json({...renderRoundReport(payload,"#preferences"),revision:rev});
    if(!["delivered","accepted"].includes(job.state)||body.revision!==rev||job.kind!=="original"||
      !(body.action==="correction" && rev!==job.revision || body.action==="resend" && rev===job.revision))
      throw new CglApiError("Preview the latest result and verify the requested action.",409);
    await ledger.insert([{tour:job.tour,player_ref:job.player_ref,logical_round:job.logical_round,kind:body.action,edition:rev,
      revision:rev,payload,recipient_hash:job.recipient_hash,state:"ready",authorised_by:actor.id}]);
    return json({status:"queued"});
  }catch(e){return cglApiFailure(e);}
}
