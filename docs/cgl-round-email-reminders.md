# CGL weekly round emails

CGL sends an individual entry reminder on Sundays at **6:00 pm Brisbane time**
(08:00 UTC). Only a released, approved round that opens in the coming week
qualifies. The current SGT event IDs and verified player identity must match a
confirmed entry. This includes guests with no website login. Draft rounds,
suspended players, sandbox records and reserved test addresses are excluded.

The email includes the approved courses and settings, the opening and closing
times in Brisbane, the SGT username, and the verified or locked season handicap
when available. It links to the real SGT event(s), the CGL calendar, the setup
guide and, for championship rounds, the CGL standings. A sim booth setup card
contains the exact linked SGT ID only when the entrant submitted and verified
that ID and the recipient matches the confirmed email of their CGL account.
Guests and entrants who cannot be matched get a link to sign in to SGT and
retrieve their own number. The full ID is private: treat those emails as
confidential and do not forward them. No SGT password is ever included.

Preview the verified-player and guest versions in **Clubhouse Admin > CGL >
Communications**. The samples use fictional data and send nothing. The same panel shows provider acceptance
and any recent attempts that need review. Acceptance is not inbox delivery.

## Activation

1. In Resend, verify a dedicated sending domain such as
   `updates.crossodoggolf.com` using the [verified-domain guide](https://resend.com/docs/dashboard/domains/introduction).
   Leave existing email, auth and payment settings in place. Create a
   domain-scoped sending key. Do not share it in chat or logs.
2. Apply both round email migrations to the intended Supabase project after
   review. It adds a private delivery ledger and uses the existing
   Supabase Cron and Vault installation. Confirm the new job
   `cgl-round-email-sunday-aest` is present and the scheduler is in UTC.
3. In Vercel production, set `CGL_ROUND_EMAIL_RESEND_KEY`,
   `CGL_ROUND_EMAIL_FROM` (plain email on the verified domain),
   optionally `CGL_ROUND_EMAIL_REPLY_TO` (a monitored mailbox), and a new
   random `CGL_ROUND_EMAIL_JOB_SECRET` of at least 32 characters. Add that same
   dedicated secret to Supabase Vault as `cgl_round_email_job_secret`.
   Keep `CGL_ROUND_EMAIL_ENABLED=false` while preparing the release.
4. Verify the sender with a single test email to a controlled inbox from the
   email provider. Check the CGL template in Communications and confirm the
   first published round, its SGT entrants and timing. When ready, set
   `CGL_ROUND_EMAIL_ENABLED=true` in Vercel production and redeploy. No purchase,
   payment, or confirmation-email setting is changed.

## Operations

- The production endpoint requires the dedicated Vault secret. Previews and
  disabled releases cannot send to players, even if invoked manually.
- Supabase Cron starts at 6 pm AEST and checks every five minutes until
  8 pm for remaining batches and temporary failures, always before opening.
  A missed Sunday window is not silently replayed later.
- A database key and provider idempotency key protect each player/round pair
  from duplicates. Temporary failures get up to three attempts within the
  window. Do not delete delivery rows to retry. Review any failures in
  Communications and check the provider's delivery log first.
- To pause, disable the feature in production and redeploy, or pause the
  named job in Supabase Cron. Existing in-app notices are unaffected.

## Summer Swing Week 1 recap

The **Communications** preview is separate from the recurring season reminder.
It shows an example greeting, latest imported Windaroo Lakes scorecard count,
official closing date and links to the series and round prize stats. The match
count uses active Summer Swing roster records joined to standard-round
registrations by SGT user ID. Missing or ambiguous names or addresses are
excluded; no contact details are included in the recap preview.

The requested time was **14 December 2026, 12:00 pm Brisbane (02:00 UTC)**.
The preview does not send or schedule mail. Confirm the sender, test delivery
to a controlled inbox, and review the intended recipient list before queuing
this competition-only update. Do not enable the Sunday job to send the recap;
it serves a separate audience and schedule. If noon has passed, agree a new send
time rather than replaying the missed window.

For a single end-to-end test, the production-only `POST /api/cgl/round-email/test`
requires a temporary sensitive `CGL_ROUND_EMAIL_TEST_GRANT` containing
`secret`, `to`, `playerRef` (public SGT profile reference) and `expiresAt`
(ISO timestamp, at most two hours ahead). Use the test secret as a bearer token.
The route accepts no recipient or player overrides in its request, uses
completed SGT scorecards (with the bonus round labelled), and deduplicates
provider submissions for the same grant. Remove the grant after verifying the
single delivery. This does not enable either recurring email schedule.
