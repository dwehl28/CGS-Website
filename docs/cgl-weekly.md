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
| Username and GSPro number | Use the active SGT tour username for the registered recipient, independent of CGL login or display name. For guests, require exactly one matching active identity in both the private club and tour rosters, agreeing on provider ID, handle, recipient email and explicit `user_game_id`. Never infer a number from a username or player ref. For accounts keep confirmed email and matching CGL number checks, or audited verified link if the source number is missing. Conflicting identities block delivery. Missing proof withholds the number; review copies redact it. |
| Handicap | The SGT roster exposes separate `hcp_index` and `custom_hcp` values. A scorecard exposes the index recorded on that card. The local CGL handicap record retains its own status and check date. Never treat these as interchangeable or infer the applied playing handicap from gross minus nett. |
| CGS_Butters test | Read-only inspection confirmed one SGT identity, matching SGT and confirmed CGL email, and a match between the roster setup number and stored member number. A separate link-request row does not exist, explaining the earlier omission. Two cards retained: Windaroo Lakes 69 nett / 93 gross, and DPC Pebble 63 nett / 83 gross. No verified facility was found. |
| Overall scoring | CGL totals up to four of each player's lowest completed eligible scores to par independently for gross and nett. DPC Pebble (88190) is Round 7 and counts. Live positions compare only those totals, with ties sharing a position. Positions are provisional below four completed rounds, the minimum for prize eligibility. Duplicate identity/round combinations, disputed cards and cards that do not reconcile are excluded. SGT provides the results, not the CGL aggregate. |
| Scorecard timing | Explicit offset-bearing SGT play/completion timestamps are preferred. Neither inspected CGS_Butters result supplied one. The regular SGT sync retains first observation of validated scorecards by stable pseudonymous player/event/card identity in the private event cache. Old results are not assigned fabricated play dates. Week 1 is cumulative. |
| Performance | CGL averages and best scores are relative to par on the counting cards for each mode. Scoring distribution uses the gross counting cards. SGT tour metrics and field averages have their own labels and sample sizes. |
| Prize race | The Weekly and live centre use the same seven Summer Swing courses, including the bonus, independently of the best-four scoring cut. Pin Hunter ranks every CTP shot, including multiple players on the same hole. King of the Tee retains each player's longest individual SGT Long Drive. Putting Master retains the greatest distance of putts holed in one verified 18-hole round, never the sum or average across rounds. Only link a shot to a player when the event identifies a unique SGT ID. Show reporting coverage, and keep the original scope of archived editions. |
| Close | The stored tour end date is 24 Jan 2027. The event rows carry a timezone-less `2027-01-24 00:00:00`, not a verifiable Brisbane deadline. Exact offset-bearing timestamps are accepted only if they agree with the date and event window. Otherwise show the date and flag the exact time in admin. |
| Hosts | The four confirmed host listings, approved logos and booking links are available. The facility rotates with an override. An approved photograph or service description must be supplied before adding it, and no player is assigned a venue without a matching record. |

## Preview and single test

The email opens with the player's two overall positions and totals to par.
The HTML and plain-text scorebook use the live board's selected tournament
IDs to mark each completed score **Counts** or **Dropped** separately for
nett and gross. A bonus card can count on one board and drop on the other.
Unfinished and disputed rounds stay off the totals. Each course links to
that player's scorecard. The reporting week limits the activity summary,
not which cards qualify for the series standings.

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
   review and desired Monday time. The approved time is **12:00 Brisbane**.
   The scheduler checks at noon and every two minutes until 12:54 to drain a
   single edition. Enabling after noon skips that day. A different approved
   time requires updating the scheduler and competition settings together.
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

The first issue cannot show week-over-week movement. Only show dates and
prize marks supported by the source results. Mail clients can interpret
colour and image policy differently. The template uses tables, inline styles
and a plain-text alternative. Outlook and device inbox behaviour still deserve
a review of the actual test message before player delivery.
