import { reportFeed } from "@/lib/cgl-report-server";
import { trialMessage } from "@/lib/cgl-report-trial";
import { getSummerSwingEmailTestConfig, submitCglOneRecipientEmail } from "@/lib/cgl-summer-swing-email-test";
import { getWeeklyContacts, weeklyPrivateDetails } from "@/lib/cgl-weekly-server";
import { sgtRow } from "@/lib/cgl-sgt-live";

export const maxDuration = 60;
const json = (status:string,code:number) =>
  Response.json({status},{status:code,headers:{"Cache-Control":"private, no-store"}});

// An individual, explicitly requested copy, separate from recurring consent
// and delivery. No caller-supplied address, card, content or recipient list.
export async function POST(request:Request) {
  const stored = process.env.CGL_REPORT_TRIAL_GRANT;
  const auth = request.headers.get("authorization");
  const config = getSummerSwingEmailTestConfig(auth,{...process.env,CGL_ROUND_EMAIL_TEST_GRANT:stored});
  if (!stored || !config) return json("unavailable",404);
  const grant = sgtRow(JSON.parse(stored));
  const action = request.headers.get("X-CGL-Trial");
  if (action !== "check" && action !== "send") return json("invalid_action",400);
  try {
    const [feed,audience] = await Promise.all([reportFeed(),getWeeklyContacts()]);
    const contacts = audience.contacts.filter(c => c.ref === config.playerRef && c.email === config.to);
    if (contacts.length !== 1) return json("unverified_recipient",409);
    const contact = contacts[0], details = await weeklyPrivateDetails(contact);
    if (details.suppress || !details.confirmedMember) return json("unverified_recipient",409);
    const message = trialMessage(grant,contact.ref,contact.username,feed,Date.now());
    if (!message) return json("unverified_card",409);
    if (action === "check") return json("verified",200);
    if (Date.parse(String(grant.expiresAt)) <= Date.now()) return json("expired",403);
    // Reusing a grant reuses the provider idempotency key, even across processes.
    const result = await submitCglOneRecipientEmail(config,message);
    return Response.json(result,{status:result.status === "accepted" ? 200 : 502,headers:{"Cache-Control":"no-store"}});
  } catch {
    return json("unconfirmed_check_provider_before_retry",503);
  }
}
