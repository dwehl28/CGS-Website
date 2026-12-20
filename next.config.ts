import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.CGL_FIXTURE_PREVIEW === "1" ? { distDir: ".next/round-report-preview", devIndicators: false as const } : {}),
  async redirects() {
    return [
      { source: "/", destination: "/cgl", permanent: false },
      ...["about", "cgs", "events", "merch", "media", "sports", "competitions", "scorecard", "stats"].map(
        (section) => ({ source: `/${section}/:path*`, destination: "/cgl", permanent: false }),
      ),
      { source: "/scoreboard", destination: "/cgl", permanent: false },
      { source: "/scoreboard/:slug", destination: "/cgl", permanent: false },
      { source: "/membership", destination: "/cgl/memberships", permanent: false },
      { source: "/checkout/:path*", destination: "/cgl/memberships", permanent: false },
      { source: "/players/:path*", destination: "/cgl/players", permanent: false },
      ...["top-dog", "par3", "scoreboard", "scorecards", "fantasy-points", "round-stats", "ambrose", "brackets"].map(
        (section) => ({ source: `/clubhouse-admin/${section}/:path*`, destination: "/clubhouse-admin", permanent: false }),
      ),
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
  images: {
    localPatterns: [
      { pathname: "/**", search: "" },
      { pathname: "/par3/par3-course-draw.png", search: "?v=20261105" },
    ],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "dcwmkzwbhspqcawixrao.supabase.co",
        pathname: "/storage/v1/object/public/cgs-player-photos/**",
      },
    ],
  },
};

export default nextConfig;
