# F6 WAYPOINTS / HISTORY release record

Published 15 December 2026 (BRT).

- GitHub PR [#14](https://github.com/alanmfernandess/starship-efb-site/pull/14) merged at runtime commit `cf003cee29984b1771f28b7d6461b0f810172281`. GitHub Pages workflow [49669257398](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49669257398) completed successfully. The public EFB loaded; WAYPOINTS and HISTORY opened with F6 recording OFF.
- Supabase project Starship EFB Uplink. The four approved migrations were applied and the resulting migration records were reconciled to the exact versioned files: `20261215182822_f6_waypoints_v1.sql`, `20261215191719_f6_history_v1.sql`, `20261215211343_f6_history_phase_v2.sql`, `20261215214853_f6_history_list_v1.sql`. Postflight confirmed four F6 RPCs, RLS on all three F6 tables, and unchanged legacy performance/maintenance functions and reset base.
- Edge Function `simbrief-uplink` is active at v22 with JWT verification enabled. Source SHA256 `fd09feec216f0e6ea2b63a79b55cf2b2790b07f26b1a5890195d8cefea641e3d`.
- The owner explicitly authorized release without a pre-release production backup. No production backup or real restore was performed. This remains a recovery limitation for subsequent production changes.
- Browser verification confirmed the public UI and an Edge response. The available SimBrief profile returned `STARSHIP PROFILE REQUIRED`, so a valid Starship OFP import and persisted flight-history write were not verified against production. No physical PWA test or empirical flight-accuracy validation was performed.
- CI candidate [49657433370](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49657433370): 251/251 unit tests and 10/10 jobs succeeded. No new performance factors were authorized or applied.

## Post-release acceptance — 16 December 2026 (BRT)

- Starting documentation commit `61281ad7bd16733c47f4d35580ed7054508ec51b`; GitHub Actions run 49669257398 independently reconfirmed completed/success for runtime `cf003cee29984b1771f28b7d6461b0f810172281`. No new deployment or CI run.
- Direct public-page access was unavailable in this session (web access failure and execution environment DNS failure); no new browser inspection or Edge invocation. This is an access limitation, not evidence of a production outage.
- Reviewed `test/f6-owner-ofp.test.mjs`: sanitized historical SBGL–SBGR/SBKP route fixture (22 main and 14 alternate fixes), not a current live OFP. Source review confirms the POST uplink fetches SimBrief by Pilot ID and requires ICAO STAR. No current valid STAR OFP or authorized test profile was available.
- Next acceptance gate: generate a fresh STAR OFP and import with F5/F6 recording OFF. Verify successful uplink, main/alternate route separation and identity, model-derived EFOB and explicit domain limitations, initially empty AFOB and HISTORY access. Do not write test flight records to the real book or apply factors. Physical PWA and empirical flight accuracy remain unverified.
- Documentation only; no production data, schema, Edge, runtime, models, factors or AGENTS.md changed. No production backup/restore performed; recovery remains deferred until the owner can use the system, without blocking read-only functional acceptance.

## Recovery and rollback guidance

- Before future production schema changes, make and verify a private recovery point where feasible. Do not restore production for testing.
- If rollback is needed, suspend the V1/V2 history RPCs together and preserve journals and waypoint archives. Disable the read-only list RPC if needed. Revert the frontend to a compatible known publication. Do not restore V1 over V2 phase evidence or drop data.
- Preserve existing factor, F5/AMM, reset, and authentication semantics.
- Automated Chromium checks cover six viewport sizes and terminal inputs. They do not certify an installed iOS/Android PWA. Physical acceptance requires an isolated test flight/book, with no resets or test writes to real historical records.
- Factor qualification still requires actual simulator flight evidence. This release is observational and introduces no new factors.
