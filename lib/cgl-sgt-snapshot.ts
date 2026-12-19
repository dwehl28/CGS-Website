import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getCglSgtPublicSnapshot } from "./cgl-platform";
import { sharePublicLoad } from "./cgl-public-load";

const SGT_PUBLIC_TAG = "cgl-sgt-public-feed-v1";

export const getSharedSgtSnapshot = cache(unstable_cache(
  sharePublicLoad(getCglSgtPublicSnapshot, 0),
  [SGT_PUBLIC_TAG],
  { revalidate: 15, tags: [SGT_PUBLIC_TAG] },
));

export function expireSharedSgtSnapshot() {
  revalidateTag(SGT_PUBLIC_TAG, { expire: 0 });
}
