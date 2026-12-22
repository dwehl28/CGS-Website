
import { isCglRoundEmailJobAuthorized } from "@/lib/cgl-round-email-delivery";
import { reportRun } from "@/lib/cgl-report-server";

export const maxDuration=60;
export async function POST(request:Request){
  if(!isCglRoundEmailJobAuthorized(request.headers.get("authorization"),process.env.CGL_REPORT_JOB_SECRET??""))
    return new Response(null,{status:403});
  try{return Response.json(await reportRun(request.headers.get("x-cgl-check")==="1"),{headers:{"Cache-Control":"no-store"}});}
  catch{return Response.json({state:"check report queue and sync"},{status:503});}
}
