# CGL player experience: SGT source and verification

## What the club feed supports

| Data | Observed SGT field | Display rule |
| --- | --- | --- |
| Identity | Roster/registration `user_id`; scorecard `playerId` | Confirmed to agree in the completed test-tour records. Public links use opaque, club-scoped references. Raw account IDs, email addresses and simulator setup IDs stay private. |
| Official series standings | `position`, `points`, `events`, separate gross and net standings | Use published ranks and points rather than calculating a replacement. Some rows are handle-only. Attach those to a profile only when a single SGT ID owns that handle in the same tour. |
| Handicap | Scorecard `hcp_index`; roster/standings may also provide handicap | Label the handicap on the latest completed card, not a current verified GA/SGT index. Existing CGL handicap approval is unchanged. |
| Per-round scoring | `round`, `activeHole`, `total_gross`, `total_net`, `toPar_gross`, `toPar_net`, per-hole par, nett/gross scores and stroke index | Show incomplete cards explicitly. A completed card must have a full set of unique scored holes for its format. Short rounds without explicit event length require corroborating SGT completion evidence from the event. Gross totals must reconcile when supplied. |
| Drives and accuracy | `longest_drive` / `long_drive`, `fir_percent` / `fairwayspcthit`, `gir_percent` / `GIR` | Despite the field name, the Round 1 `drivingDistance` entries match SGT's **Driving Distance** Statistics tab, not its separate **Long Drive** results. FIR and GIR are provider percentages. |
| Putting | `putts_feet_per_round` / `puttsftperRND`, `putts_per_round` / `puttsperRND`, `putts_per_gir` / `puttsPerGIR` | Label made-putt distance **per round** in feet. Does not imply total distance for the event. |
| Other observed statistics | `scoring_avg` / `average_score`, `sand_save_percent` / `sandpcthit`, `scramble_percent` / `scramblepcthit`, `girProx`, birdies, eagles, bogeys, doubles, `putts1`, `putts3` | Show only named, interpretable fields with values. Compare with `tourAverage` only where supplied. Event stats are event aggregates, not round-level shot stats. |

Competition-wide driving and putting totals and unverified pin aggregates are not inferred from round results. This does not change prize categories or scoring rules. Use tour 3982, tournament 80736 (full and incomplete cards), and 80737 (completed 9-hole cards) for further scorecard tests without creating sample results.

The Summer Swing **Competition stats** section treats Overall (Nett), Scratch (Gross), Pin Hunter, King of the Tee and Putting Master as distinct prize categories. If official series rankings are not yet published, the Nett and Gross cards show completed results for the named round, never a fabricated series ranking. Pin Hunter uses SGT's public CTP round-leader result, including the hole. Driving Distance and Putts Made Distance use the matching SGT event Statistics view, with the Club API figures as fallback. Those three cards can load even when the main Club API score cache is delayed. Only validated names, distances and hole numbers are returned from the public event views; provider HTML is never rendered on the CGL site. Round 1's December 8 review saw seven completed SGT scorecards; an open event does not mean those seven players are still on course.

## Refresh and operations

- Existing authenticated schedules, SGT Vault credentials and shared database lease remain in place. A public browser reads the shared 15-second snapshot. A bounded live pulse can ask the server to refresh only inside the SGT-confirmed playing window. Short edge caching, content ETags, timeouts and browser backoff avoid repeated provider calls.
- Failed or structurally invalid sections retain the last confirmed data. A partial sync does not advance the timestamp for the whole affected record. The event and player views use the same validated, projected cache. No new database table or credential is required.
- To keep public IDs stable when rotating the sync secret, provision a persistent server-only `CGL_SGT_PROFILE_SECRET` with the same current value used for the profile HMAC before rotation. Otherwise the existing `CGL_SGT_SYNC_SECRET`, or service-role key when that is absent, is the fallback. Never replace these references with simulator setup IDs.
- The official Summer Swing series is SGT tour 4357, 7 December 2026 to 24 January 2027 in Brisbane. Round 4 is SGT event 86500, Pebble Creek Championship Course. Earlier promotional copy is not authoritative. Update older promotional source artwork separately; the site has not altered it or changed SGT.
- Swingers Golf Studio details and logo use the studio's [official site](https://www.swingersgolfstudio.com.au/) and linked [booking page](https://albaplay.com/en/venue/swingers-golf-studio). The venue handles event access and booking conditions.

## SGT scoreboard in OBS

Open **Clubhouse Admin > SGT Stream Assets**. Select an individual tournament or a whole tour, Nett or Gross, and screen placement. Current tournaments are listed first. Newly created SGT tournaments appear after a successful sync and page refresh. Copy the URL into a **1920 x 1080** OBS Browser Source. The banner leaves the rest of the scene transparent; OBS does not need an admin session. Existing tour-wide URLs still work.

The source rotates through all eligible cards three at a time, every eight seconds. It shows in-play cards only when SGT confirms play and the event data is fresh. Completed cards are per round, not cumulative series standings. Stale active scores are labelled **Last Known**; an unfinished card from a closed event is not a completed result. No additional SGT credentials or schedules are needed.

If the API connection needs attention, open **CGL League Admin > SGT live sync**, enter the **SGT club administrator** username and password (not the CGS site login), and select **Connect & sync now**. The site exchanges the login for a new key and performs an initial sync. Check that **Last successful sync** advances and automatic refresh remains enabled. Do not send the SGT password or API key in chat.
