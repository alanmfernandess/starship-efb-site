# RCP simulator — PROVISIONAL / NOT QUALIFIED

This branch is a loopback-only experimental EFB for Black Square Starship simulation. It must not be merged into main or used for real aircraft.

Requires Node.js 22 (22.12+). From a separate checkout of this branch:

```sh
node scripts/rcp-simulator.mjs
```

Open http://127.0.0.1:8765/data-card/ in a browser on the same computer. Click SIMBRIEF UPLINK (no pilot ID for synthetic NDEMO), F2 CRZ, then RCP. Compare modes and toggle engine anti-ice. MNOP is default on each new OFP. An ineligible RCP case cannot be selected; if an active selection becomes ineligible, its card blanks explicitly without switching to MNOP.

For a local JSON OFP (only file you intentionally select, no transmission):
```sh
node scripts/rcp-simulator.mjs --ofp /path/to/ofp.json
```

For explicitly opted-in SimBrief test uplink (no database, direct request to SimBrief only):
```sh
node scripts/rcp-simulator.mjs --simbrief
```
Enter Pilot ID in the EFB then click uplink. Existing STAR and 72-hour checks apply. The local server does not persist OFPs or pilot ID. Keep any private OFP out of Git. Stop with Ctrl+C.

F5/F6 disabled; no private factors or sync, no SW/PWA, no production endpoint, CSP same-origin. F1/F3 retain their baseline calculations (F3 forecast remains MNOP); RCP block fuel is explicitly not evaluated, no automatic recommendation or cross-regime factor. Dataset/policy and qualification gates untouched. Browser test uses synthetic data only. No production deploy.

Verify with:
```sh
node --test test/rcp-uplink-candidate.test.mjs test/rcp-simulator.test.mjs
```
Browser acceptance: install pinned Playwright as existing regression workflow, then `node docs/performance/rcp/rcp-simulator-browser.mjs`.
