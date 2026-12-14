# The CGL Weekly

The Summer Swing pilot shares the same SGT snapshots, scoring and competition
statistics as the public site. The newsletter does not modify competition
formats, qualification, scoring, memberships, or Sunday Season 1 reminders.

## Report and data

Clubhouse Admin > CGL > Communications > The CGL Weekly has desktop and mobile
previews, the plain-text version, week and player selectors, matched contact
coverage, the delivery ledger and settings for the next issue. Both preview and
delivery use the same renderer. Administrative previews omit private setup
numbers. A saved edition remains unchanged when editorial settings are updated.

| Item | Source and limits |
| --- | --- |
| Identity | The stable public SGT player reference joins roster, scorecards, ranks and snapshots. SGT contact matching uses its numeric user identity, not player names. The raw UID or email is not copied into historical snapshots. |
| Player setup and handicap | A matching verified CGL link and confirmed account email are required before including a GSPro setup number. The linked number must match the official roster value. The verified CGL handicap and status are independent of playing handicaps on scorecards. |
| Scorecards | Imported SGT totals must reconcile to completed holes. Bonus rounds are labelled separately and do not count toward four standard rounds. Incomplete, conflicting or disputed cards are omitted. When dates are missing, the first issue uses cumulative scorecards. Subsequent editions can distinguish scorecards newly observed since the prior snapshot, not claim play dates. |
| Championship | Only official SGT series ranks and points are shown. No rank, movement, championship points or eligibility are fabricated when unavailable. A published rank is provisional below four standard rounds. |
| Player stats | Gross/nett scoring and scoring mix use the player's completed standard cards. Fairways, GIR and putts per round are displayed only where SGT publishes a matched series figure, without averaging player percentages or claiming a weekly measure. |
| Prize race | Series nett and scratch use official SGT standings. The three distance cards show scoped Windaroo Lakes reference results from the same official view as the website, not series ranks or calculated prize eligibility. |
| Facilities | The newsletter uses the event's existing host list and approved logos. The next spotlight can rotate, be selected or be omitted. Preferred venues are shown only if that player has a recognised facility recorded. |
| Dates and freshness | The edition represents the previous completed Brisbane Monday-to-Sunday week. The worker freezes one data set during the scheduled send window, includes its source timestamp, marks cached data, and blocks if SGT data is absent or older than 24 hours. SGT's published closing date is used; no exact closing time is inferred. |

## Preview and single test

Run `node scripts/preview-cgl-weekly.cjs <existing-absolute-directory>` for
HTML and plain-text examples from the public Summer Swing data. This operation
does not access emails, private IDs or send anything.

For the approved live-delivery test, use a staged deployment with the verified
sender and a short-lived sensitive `CGL_WEEKLY_TEST_GRANT`. Fields are
`secret`, `to`, `playerRef` and `expiresAt`. The one-recipient endpoint
`POST /api/cgl/weekly/test` accepts the bearer secret and verifies the destination
against the SGT entrant record. A super admin can instead trigger the approved
test from Communications. No request can override the grant's recipient or
profile. The provider idempotency key is stable for that grant. Clear the
setting after verification. An accepted response is not evidence of inbox
delivery.

## Production activation

1. Approve the template, selected participants, official stats, mobile/client
   review and desired Monday time. The proposed default is **08:00 Brisbane**
   and the pilot can be set to **12:00** if that remains the approved time.
2. Apply `20261214052940_cgl_weekly_newsletter.sql` only after approval. It
   creates private immutable weekly editions and a send ledger. It does not
   start sending, seed recipients, import the wrong rounds, or change the entry
   reminder. Check the existing Supabase scheduler is UTC.
3. Use an independent `CGL_WEEKLY_JOB_SECRET` in production and a matching
   `cgl_weekly_job_secret` in Vault. Keep `CGL_WEEKLY_ENABLED` false until
   ready. Even with the flag on, a super admin has to approve that competition
   in Communications.
4. Check the first send and statistics in Communications. The job claims
   at most eight recipients per run, retries temporary provider failures up
   to three attempts within the 55-minute window and never backfills a missed
   issue. The last issue can follow the closing week; no future issue is sent.
   Check provider logs before attempting any manual delivery outside the window;
   never remove accepted rows to requeue an edition.

The first issue cannot show week-over-week movement, an actual date played
or series prize ranks that SGT has not published. Mail clients can interpret
colour and image policy differently. The template uses tables, inline styles
and a plain-text alternative. Outlook and device inbox behaviour still deserve
a review of the actual test message before player delivery.
