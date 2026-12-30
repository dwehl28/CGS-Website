import { cglApiFailure, runCglCreditExpiry } from "@/lib/cgl-platform";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return Response.json(await runCglCreditExpiry(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return cglApiFailure(error);
  }
}
