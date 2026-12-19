import { verifyCglOrigin } from "@/lib/cgl-platform";
import { runCglSgtLiveSync } from "@/lib/cgl-sgt";
import { sharePublicLoad } from "@/lib/cgl-public-load";
import { expireSharedSgtSnapshot, getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

export const dynamic = "force-dynamic";

const refresh = sharePublicLoad(async () => {
  const pulse = await runCglSgtLiveSync({ actor: "public-live-pulse" });
  if (pulse.status !== "skipped") expireSharedSgtSnapshot();
  return pulse;
}, 15_000, 30_000);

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
    pulse = await refresh();
  } catch {
    pulse = {
      status: "delayed",
      message: "SGT could not refresh just now. Last confirmed data is still available.",
    };
  }

  try {
    return Response.json(
      { ...(await getSharedSgtSnapshot()), pulse },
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
