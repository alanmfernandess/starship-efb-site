# F6 WAYPOINTS / HISTORY release record

Published 15 December 2026 (BRT).

- GitHub PR [#14](https://github.com/alanmfernandess/starship-efb-site/pull/14) merged at runtime commit `cf003cee29984b1771f28b7d6461b0f810172281`. GitHub Pages workflow [49669257398](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49669257398) completed successfully. The public EFB loaded; WAYPOINTS and HISTORY opened with F6 recording OFF.
- Supabase project Starship EFB Uplink. The four approved migrations were applied and the resulting migration records were reconciled to the exact versioned files: `20261215182822_f6_waypoints_v1.sql`, `20261215191719_f6_history_v1.sql`, `20261215211343_f6_history_phase_v2.sql`, `20261215214853_f6_history_list_v1.sql`. Postflight confirmed four F6 RPCs, RLS on all three F6 tables, and unchanged legacy performance/maintenance functions and reset base.
- Edge Function `simbrief-uplink` is active at v22 with JWT verification enabled. Source SHA256 `fd09feec216f0e6ea2b63a79b55cf2b2790b07f26b1a5890195d8cefea641e3d`.
- The owner explicitly authorized release without a pre-release production backup. No production backup or real restore was performed. This remains a recovery limitation for subsequent production changes.
- Browser verification confirmed the public UI and an Edge response. The available SimBrief profile returned `STARSHIP PROFILE REQUIRED`, so a valid Starship OFP import and persisted flight-history write were not verified against production. No physical PWA test or empirical flight-accuracy validation was performed.
- CI candidate [49657433370](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49657433370): 251/251 unit tests and 10/10 jobs succeeded. No new performance factors were authorized or applied.

## Recovery and rollback guidance

- Before future production schema changes, make and verify a private recovery point where feasible. Do not restore production for testing.
- If rollback is needed, suspend the V1/V2 history RPCs together and preserve journals and waypoint archives. Disable the read-only list RPC if needed. Revert the frontend to a compatible known publication. Do not restore V1 over V2 phase evidence or drop data.
- Preserve existing factor, F5/AMM, reset, and authentication semantics.
- Automated Chromium checks cover six viewport sizes and terminal inputs. They do not certify an installed iOS/Android PWA. Physical acceptance requires an isolated test flight/book, with no resets or test writes to real historical records.
- Factor qualification still requires actual simulator flight evidence. This release is observational and introduces no new factors.
