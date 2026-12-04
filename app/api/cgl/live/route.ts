import { createHash } from "node:crypto";
import { getSharedSgtSnapshot } from "@/lib/cgl-sgt-snapshot";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const snapshot = await getSharedSgtSnapshot();
    const etag = `W/"${createHash("sha256").update(JSON.stringify(snapshot.sgt)).digest("base64url")}"`;
    const headers = {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Vercel-CDN-Cache-Control": "public, s-maxage=10, stale-while-revalidate=15",
      ETag: etag,
      "X-CGL-Feed-Version": String(
        snapshot.sgt.connection?.source_updated_at ?? "not-synced",
      ),
    };
    if (request.headers.get("if-none-match")?.split(",").some((value) => [etag, "*"].includes(value.trim())))
      return new Response(null, { status: 304, headers });
    return Response.json(snapshot, { headers });
  } catch {
    return Response.json(
      {
        status: "error",
        message: "Live tournament data could not be loaded. Please retry.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
