import {
  cglApiFailure,
  cglCsv,
  CglApiError,
  executeCglAdminAction,
  getCglAdminActor,
  getCglAdminSnapshot,
  isCglSquareEnvironmentRecord,
  readCglBody,
  verifyCglOrigin,
  type CglData,
} from "@/lib/cgl-platform";
import { getCglSquareOperationalReadiness } from "@/lib/cgl-square";
import { getCglRoundEmailStatus } from "@/lib/cgl-round-email-delivery";
import { CGL_SUMMER_SWING_RECAP_SEND_AT, getSummerSwingRecapAudience, renderSummerSwingRecap } from "@/lib/cgl-summer-swing-email";
import { CGL_SUMMER_SWING_CLUB, CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_TOUR_ID } from "@/lib/cgl-summer-swing";

const recapDate = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Brisbane", weekday: "long", day: "numeric", month: "long", year: "numeric",
});

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const actor = await getCglAdminActor(request),
      snapshot = await getCglAdminSnapshot(actor);
    const exportName = new URL(request.url).searchParams.get("export");
    if (exportName) {
      if (
        actor.role === "results_admin" ||
        ![
          "payments",
          "credit_transactions",
          "orders",
          "gifts",
          "prizes",
          "audit_events",
        ].includes(exportName)
      )
        throw new CglApiError(
          "This report requires league administrator access.",
          403,
        );
      return new Response(
        cglCsv((snapshot as unknown as Record<string, CglData[]>)[exportName]),
        {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="cgl-${exportName}.csv"`,
            "Cache-Control": "no-store",
          },
        },
      );
    }
    if (!("billing" in snapshot))
      return Response.json(snapshot, {
        headers: { "Cache-Control": "no-store" },
      });
    const [readiness, roundEmail] = await Promise.all([
      getCglSquareOperationalReadiness(),
      getCglRoundEmailStatus(),
    ]);
    const environment = readiness.environment;
    const provider = snapshot as { sgt_tours?: CglData[]; sgt_tournaments?: CglData[] };
    const summerTour = (provider.sgt_tours ?? []).find((tour) =>
      tour.club_slug === CGL_SUMMER_SWING_CLUB && String(tour.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
    const summerEvents = (provider.sgt_tournaments ?? []).filter((event) =>
      event.club_slug === CGL_SUMMER_SWING_CLUB && String(event.sgt_tour_id) === CGL_SUMMER_SWING_TOUR_ID);
    const audience = getSummerSwingRecapAudience(summerTour, summerEvents);
    const roundOne = summerEvents.find((event) => String(event.sgt_tournament_id) === CGL_SUMMER_SWING_EVENT_IDS[0]);
    const end = Date.parse(`${summerTour?.end_date}T12:00:00+10:00`);
    const recap = renderSummerSwingRecap({
      name: "Example Player",
      closingDay: Number.isFinite(end) ? recapDate.format(end) : null,
      roundOneCardCount: Array.isArray(roundOne?.scorecards) ? roundOne.scorecards.length : null,
    });
    return Response.json({
      ...snapshot,
      round_email: roundEmail,
      summer_swing_recap: {
        registered: audience.registered, matched: audience.recipients.length,
        requested_at: CGL_SUMMER_SWING_RECAP_SEND_AT,
        window_passed: Date.now() >= Date.parse(CGL_SUMMER_SWING_RECAP_SEND_AT),
        draft: recap,
      },
      billing: {
        ...snapshot.billing,
        environment,
        livePaymentsEnabled: readiness.livePaymentsEnabled,
        recurringEnabled: readiness.recurringEnabled,
        memberships: (environment === "sandbox"
          ? snapshot.billing.memberships
          : snapshot.memberships
        ).filter((record) => isCglSquareEnvironmentRecord(record, environment)),
        payments: (environment === "sandbox"
          ? snapshot.billing.payments
          : snapshot.payments
        ).filter((record) => isCglSquareEnvironmentRecord(record, environment)),
        checkouts: snapshot.billing.checkouts.filter((record) =>
          isCglSquareEnvironmentRecord(record, environment),
        ),
        events: snapshot.billing.events.filter((record) =>
          isCglSquareEnvironmentRecord(record, environment),
        ),
        invoices: snapshot.billing.invoices.filter((record) =>
          isCglSquareEnvironmentRecord(record, environment),
        ),
        seasonEntitlements: snapshot.billing.seasonEntitlements.filter((record) =>
          isCglSquareEnvironmentRecord(record, environment),
        ),
        readiness,
      },
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return cglApiFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    verifyCglOrigin(request);
    const actor = await getCglAdminActor(request);
    return Response.json(
      {
        status: "completed",
        result: await executeCglAdminAction(actor, await readCglBody(request)),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return cglApiFailure(error);
  }
}
