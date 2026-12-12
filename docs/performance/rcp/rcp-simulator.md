# RCP simulator — PROVISIONAL / NOT QUALIFIED

This branch is an isolated experimental EFB for Black Square Starship simulation. It must not be merged into main or used for real aircraft.

## Online on GitHub (no local installation)

Open https://codespaces.new/alanmfernandess/starship-efb-site/tree/research/rcp-simulator and create a Codespace on this branch (2 cores suffice). The devcontainer starts Node 22 and the isolated server with SimBrief test enabled. Open the forwarded port 8765 in the Ports tab (Open in Browser); keep it Private. Sign in to GitHub if prompted. Enter the Pilot ID and click SIMBRIEF UPLINK. No production deployment or access to the private book. Stop/delete the Codespace when finished to avoid compute usage; quotas/billing are account-dependent. The forwarding URL belongs to that Codespace, not a permanent Pages deployment.

## Local option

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
