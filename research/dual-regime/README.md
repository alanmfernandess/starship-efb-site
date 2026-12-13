# Dual-Regime Performance Calibration — isolated candidate

Authorized by owner 2026-12-12. Base 929b472673347191cff395a15c1aadc035386891. Simulation only.

## Implemented offline
- Independent aircraft/regime key, explicit actual regime confirmation, stable 1600 RPM samples, RCP nominal chart evaluation at measured start/mid/end weight, same numerical quadrature as existing MNOP sample methodology without changing MNOP.
- RCP engine anti-ice Note 2 reference; ON observations are not eligible to suggest an OFF factor and use zero applied factor. No accumulation, unsupported cells or extrapolation.
- Independent RCP suggestion with eight qualified distinct flights (five training / three holdout minimum), same conservative thresholds as existing MNOP, subject to validation. Legacy MNOP samples remain readable as MNOP by basis. No automatic application.

## F6 runtime candidate
- The branch now includes independent sample-regime and history-regime controls, explicit confirmation of actual regime, independent factor revisions and reset scope, and a compact browser reference checked against the canonical RCP source. Read responses must declare the requested regime before writes are enabled. Legacy pending MNOP samples require explicit confirmation; no implicit RCP relabeling. F2 now has a candidate calibrated OFF projection; phase summaries remain MNOP.

## Pending integration gates
- SQL candidate and tests in this branch are review-only, not a production migration. Confirm installed RPC, legacy behavior, reset scopes, pairing, idempotence and database isolation in disposable PostgreSQL before generating versioned migration.
- F6: validate actual-regime confirmation, retained pending sample retry, no sample spanning regime changes, legacy write rejection, F5 single flight record, history and reset scopes with two devices. Verify full reset still deletes both regimes.
- F2 candidate: additive minimal numerical input, canonical integrator copied and verified in CI, OFF factor applied at each mass evaluation and block-fuel iteration; no RCP factor on ANTI-ICE ON. Compare nominal and adjusted decisions, abstain if factor changes winner. Reimport OFP after Edge Function update; no pilot ID, coordinates, raw navlog or credentials in input. Validate with actual OFP and simulator before publication.
- RCP UI, PWA, CI and end-to-end simulator validation outstanding; retain the published capture inhibit until full integration and separate authorization to publish.

## Acceptance evidence (candidate only)
- Functional SHA `6d26d15c835a25130e9b348e5fd36a9471f0093d`. CI 49053429996 completed successfully: 97/97 Node tests, syntax, isolated PostgreSQL 16 migration replay and assertions (rolled back), Chromium desktop/mobile (legacy and paired mock RPC flow). No production change.
- SQL remains a review script: generate the versioned migration with Supabase CLI and verify live RPC/schema and advisor results before deployment. Coordinate browser/Edge/database release and reimport OFP. No live simulator, production PWA or production backend acceptance in this cycle.
