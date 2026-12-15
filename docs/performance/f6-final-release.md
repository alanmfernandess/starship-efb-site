# F6 final release checklist (simulation)
 
No production changes authorized. Deploy only with explicit owner authorization after review.
 
- Candidate migrations, in order: 20261215182822_f6_waypoints_v1.sql; 20261215191719_f6_history_v1.sql; 20261215211343_f6_history_phase_v2.sql; 20261215214853_f6_history_list_v1.sql. Reconcile the actual remote migration ledger and catalog preflight before applying individually; never indiscriminately push or repair the ledger.
- SimBrief Edge candidate must expose the validated normalized F6 routes and preserve original authentication, OFP units and existing fields. Coordinate backend migration/Edge before Pages publication; no backend or frontend changes are authorized yet.
- Synthetic logical backup/restore rehearsal covers the three F6 tables while book/device/legacy data remain present. It is not a production backup nor recovery of an entire private book. Before any authorized production DDL, confirm an access-controlled, encrypted recovery point for the full private database and a viable restore plan. Do not export private production data to GitHub, chat or CI.
- For rollback, suspend the V1/V2 history RPCs together; preserve journal and archive. Revert frontend to known compatible publication only; do not restore unguarded V1 over V2 phase evidence or drop data. If necessary suspend the read-only list RPC. Preserve existing factor, F5/AMM and reset semantics.
- Automated Chromium checks six viewport sizes and terminal inputs; cannot certify actual iOS/Android installed PWA. Physical acceptance: install/reopen, reload, OFF/ON, waypoint AFOB and history review, network interruption/recovery and cache version change using an isolated test flight/book; no resets or test writes to real historical records.
- Future physical accuracy and factor qualification depend on actual simulator flight evidence. No new factors are authorized; this is an observational release.
