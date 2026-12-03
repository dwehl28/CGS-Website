import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/", destination: "/cgl", permanent: false }];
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
