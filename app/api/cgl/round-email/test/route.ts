import { getSummerSwingEmailTestConfig, sendSummerSwingEmailTest } from "@/lib/cgl-summer-swing-email-test";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const config = getSummerSwingEmailTestConfig(request.headers.get("authorization"));
  if (!config) return Response.json({ status: "unavailable" }, { status: 404, headers });
  try {
    const result = await sendSummerSwingEmailTest(config);
    return Response.json(result, { status: result.status === "accepted" ? 200 : 502, headers });
  } catch {
    return Response.json({ status: "unconfirmed" }, { status: 503, headers });
  }
}
