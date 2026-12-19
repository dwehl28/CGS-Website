import { cglApiFailure, getCglPublicSnapshot } from "@/lib/cgl-platform";
import { sharePublicLoad } from "@/lib/cgl-public-load";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

export const dynamic = "force-dynamic";
const loadLeague = sharePublicLoad(() => getCglPublicSnapshot(getSharedSgtSnapshot), 15_000);

export async function GET() {
  try {
    return Response.json(await loadLeague(), {
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Vercel-CDN-Cache-Control": "public, s-maxage=15",
      },
    });
  } catch (error) {
    return cglApiFailure(error);
  }
}
