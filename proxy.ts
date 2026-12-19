// Old OBS sources can keep polling long after an event. Stop them before
// route handlers run, without touching CGL, support or account endpoints.
export function proxy() {
  return new Response(null, {
    status: 410,
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}

export const config = {
  matcher: [
    "/api/admin/top-dog/:path*",
    "/api/top-dog/:path*",
    "/api/par3-showdown",
    "/api/par3-registration",
    "/api/brackets/:path*",
    "/api/ambrose/:path*",
    "/api/scoreboard/:path*",
    "/api/scorecard-photo",
    "/api/play/ambrose-entry",
    "/api/play/ambrose-team",
    "/api/play/admin-login",
    "/api/play/me",
    "/api/play/profile-photo",
    "/api/payments/create-intent",
    "/api/membership",
    "/api/event-interest",
    "/scoreboard/:slug/stream",
    "/scoreboard/:slug/banner",
    "/scoreboard/:slug/tv",
    "/stream/top-dog/:path*",
    "/stream/par3-showdown",
    "/stream/brackets/:path*",
    "/stream/ambrose/:path*",
  ],
};
