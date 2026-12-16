# The CGL Weekly

The Summer Swing pilot shares the same SGT snapshots, scoring and competition
statistics as the public site. The newsletter does not modify competition
formats, qualification, scoring, memberships, or Sunday Season 1 reminders.

## Report and data audit

Clubhouse Admin > CGL > Communications > The CGL Weekly has desktop, mobile and
plain-text previews, recipient matching, per-player completeness issues,
editorial settings, and a delivery ledger. Previews never emit the private
setup number. The source tables stay private; no email addresses or setup
numbers are stored in edition snapshots.

| Field | Authoritative source and behaviour |
| --- | --- |
| Username and GSPro number | Active SGT tour roster, joined by its numeric player identity to event registration. On its own the public player ref is not a setup ID. Use the explicit `user_game_id` only when it matches the CGL member's recorded setup ID and the confirmed account email matches the unique entrant email. If the source number is missing, an audited verified link can corroborate the member's number. Conflicts block delivery; absent evidence redacts the number and raises a completeness item. Use the existing CGL Members SGT link verification and audit trail rather than a second identity store. |
| Handicap | The SGT roster exposes separate `hcp_index` and `custom_hcp` values. A scorecard exposes the index recorded on that card. The local CGL handicap record retains its own status and check date. Never treat these as interchangeable or infer the applied playing handicap from gross minus nett. |
| CGS_Butters test | Read-only inspection confirmed one SGT identity, matching SGT and confirmed CGL email, and a match between the roster setup number and stored member number. A separate link-request row does not exist, explaining the earlier omission. Two cards retained: Windaroo Lakes 69 nett / 93 gross, and DPC Pebble 63 nett / 83 gross. No verified facility was found. |
| Overall scoring | CGL totals up to four of each player's lowest completed eligible scores to par independently for gross and nett. DPC Pebble (88190) is Round 7 and counts. Live positions compare only those totals, with ties sharing a position. Positions are provisional below four completed rounds, the minimum for prize eligibility. Duplicate identity/round combinations, disputed cards and cards that do not reconcile are excluded. SGT provides the results, not the CGL aggregate. |
| Scorecard timing | Explicit offset-bearing SGT play/completion timestamps are preferred. Neither inspected CGS_Butters result supplied one. The regular SGT sync retains first observation of validated scorecards by stable pseudonymous player/event/card identity in the private event cache. Old results are not assigned fabricated play dates. Week 1 is cumulative. |
| Performance | CGL calculates standard-course scoring averages and scoring distribution from hole totals, explicitly keeping that sample separate from SGT tour metrics. Where SGT supplies a consistent field average and a unique stat board, compare against that source. Do not average already-averaged percentages or imply that proximity, sand save or strokes-gained data exists when absent. |
| Prize race | Distance comparisons use verified round metrics and published previews. The full board is used where it matches the published leading marks and has distinct linked players. A round's driving-distance field is not automatically substituted for longest drive or an independently verified season average; putting distance per round is not a series total. Pin Hunter cannot be ranked personally from a leaders-only feed. Keep distance prize references separate from overall nett and gross standings. |
| Close | The stored tour end date is 24 Jan 2027. The event rows carry a timezone-less `2027-01-24 00:00:00`, not a verifiable Brisbane deadline. Exact offset-bearing timestamps are accepted only if they agree with the date and event window. Otherwise show the date and flag the exact time in admin. |
| Hosts | The four confirmed host listings, approved logos and booking links are available. The facility rotates with an override. An approved photograph or service description must be supplied before adding it, and no player is assigned a venue without a matching record. |

## Preview and single test

Run `node scripts/preview-cgl-weekly.cjs <existing-absolute-directory>` for
HTML and plain-text examples from the public Summer Swing data. This operation
does not access emails, private IDs or send anything. Open the standard HTML and
`cgl-weekly-mobile.html` side by side to review the 390px rendering.

For the approved live-delivery test, use a staged deployment with the verified
sender and a short-lived sensitive `CGL_WEEKLY_TEST_GRANT`. Fields are
`secret`, `to`, `playerRef` and `expiresAt`. The one-recipient endpoint
`POST /api/cgl/weekly/test` accepts the bearer secret and verifies the destination
against the SGT entrant record. A super admin can instead trigger the approved
test from Communications. No request can override the grant's recipient or
profile. The provider idempotency key is stable for that grant. Clear the
setting after verification. An accepted response is not evidence of inbox
delivery.

If reviewing in Resend's template dashboard, leave the subject unprefixed
because the dashboard adds its own `[TEST]`. The application test route adds
one prefix itself; production editions add none.

## One-off edition

A super administrator can use **Send the latest edition once** to inspect the
current audience, then explicitly approve the matching cohort. The server binds
that approval to the week, recipient refs and verified addresses without
returning the addresses. A durable claim and Resend idempotency key prevent
repeat delivery. Unknown provider outcomes stay in the ledger for review.
One-off delivery requires the schema and production sender but does not turn on
weekly sending or bypass opt-outs. Keep the existing migration unapplied until
production rollout is approved.

## Production activation

1. Approve the template, selected participants, official stats, mobile/client
   review and desired Monday time. The proposed default is **08:00 Brisbane**
   and the pilot can be set to **12:00** if that remains the approved time.
2. Apply `20261214052940_cgl_weekly_newsletter.sql` only after approval. It
   creates private immutable weekly editions and a send ledger. It does not
   start sending, seed recipients, schedule cron jobs, or change the entry
   reminder. The one-off path only needs this migration.
3. Use an independent `CGL_WEEKLY_JOB_SECRET` in production and a matching
   `cgl_weekly_job_secret` in Vault. Keep `CGL_WEEKLY_ENABLED` false until
   ready. Even with the flag on, a super admin has to approve that competition
   in Communications. Install `supabase/optional/cgl_weekly_schedule.sql`
   only for an approved recurring launch and check the Supabase scheduler is UTC.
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
