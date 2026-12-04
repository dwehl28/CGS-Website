import {
  getCglSgtPublicSnapshot,
  verifyCglOrigin,
} from "@/lib/cgl-platform";
import { CglSgtError, runCglSgtLiveSync } from "@/lib/cgl-sgt";
import { expireSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    verifyCglOrigin(request);
  } catch {
    return Response.json(
      {
        status: "forbidden",
        message: "Live refreshes must be requested from the CGS website.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let pulse: Record<string, unknown>;
  try {
    pulse = await runCglSgtLiveSync({ actor: "public-live-pulse" });
    if (pulse.status !== "skipped") expireSharedSgtSnapshot();
  } catch (error) {
    pulse = {
      status: "delayed",
      message: "SGT could not refresh just now. Last confirmed data is still available.",
    };
    if (error instanceof CglSgtError && error.code !== "sgt_live_sync_store_failed") expireSharedSgtSnapshot();
  }

  try {
    return Response.json(
      { ...(await getCglSgtPublicSnapshot()), pulse },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        status: "error",
        message: "The live tournament feed could not be loaded.",
        pulse,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
