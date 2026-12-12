# RPC ingress — architecture decision and controlled transition (07.11)

Status: research decision, not an authorized production rollout. Base c77d5d5.
Scope: the two Starship F5/F6 device RPCs. Preserve MNOP, RCP gate, legacy account import,
private books, device credentials, generation fencing and existing UI. No changes to
operational calculations, schema history, live grants, deployed Edge Functions or client code.

## 1. Evidence and decision

- Phase 1: 12/12, run 48992689549. In-place wrappers commit expected P0001/429 accounting
  but still share a transaction with business execution and do not protect against
  uncaught errors, timeout or outer rollback.
- Phase 2: 17/17, run 48993383228. Quota identity resolved from a verified device credential,
  not a caller-declared book, device, user metadata or forwarded IP. Per-book and
  unlinked pools are isolated; linked users survive anonymous pool saturation.
- Phase 3: 19/19, run 48994241392, c77d5d5. A simulated trusted gateway commits admission
  independently before the business transaction; direct Data API RPC access is denied.
  Confirmed known-book aggregate and per-book limits, persisted admissions after P0001,
  invalid cast and timeout in the second transaction, verified Auth UID, private ACL,
  unchanged local history. Timeout fixture cancels pg_sleep before the business RPC;
  not a proof of every cancellation interleaving.
- Choose a **mandatory trusted gateway with independent admission** as the target
  architecture for F5/F6, conditional on feasibility and the migration gates below.
  Do not use a sidecar gateway with permanent direct RPC access, or an application-only
  cooldown as the final security control. Do not promote any of the three research SQL
  files directly to migrations.
- An Edge Function is a possible hosting surface, not a verified decision: confirm
  supported connection/transaction model, secrets and limits in actual hosted settings.
  An alternative trusted HTTP service with PostgreSQL connectivity is acceptable only
  if it meets the same security and operational gates. No new paid infrastructure,
  provider-specific IP assumptions or production deployment authorized here.

## 2. Target contract and trust boundary

Only two allowlisted operations routes; existing JSON envelope and success payloads
unchanged. No arbitrary function names or client-supplied SQL. POST only, OPTIONS for
CORS, explicit origin allowlist for approved browser/PWA deployments (not authentication),
Cache-Control: no-store, Content-Type JSON. Expose Retry-After through CORS.
Reject excess raw request bytes before JSON parsing, bound concurrency and deadlines,
validate envelope and credential format. Return HTTP 429 + Retry-After and
TRY AGAIN LATER; preserve original documented business messages and safe error codes,
do not return DB internals, never equate an infrastructure failure to DEVICE REVOKED,
never acknowledge a write without a valid successful business response. Error body
must remain compatible with request() and its approved ASCII message filter.
No automatic retries of resets, linking, pairing or F6 writes.

For an optional legacy account token, validate the token with Supabase Auth before
propagating only the verified identity to the original auth.uid() context. Reject invalid
tokens, do not silently downgrade to anonymous. No service_role/DB credential in the
browser. The gateway's DB login must be dedicated, restricted and tested without
owner or SET ROLE privilege elevation in the actual gateway connection. Internal
business RPCs remain SECURITY DEFINER with empty search_path and explicit grants.
Gateway-owned orchestration is a trust boundary; a compromised trusted process is not
equivalent to a public caller. Before production, prove its role cannot execute unrelated
functions/tables or assume API/owner roles. If enforcement of admission/execution
coupling requires a server-issued ticket, bind it to endpoint, canonical payload hash
and verified identity with short expiry, bound its storage, and test reuse/rollback;
do not introduce a ticket solely for appearance of exactly-once semantics. Independent
admission remains committed even if execution fails; uncertain commit results must
not be replayed automatically. Preserve existing business idempotency and generation
rules. Fail closed on admission dependency failure; distinguish unavailable (503) from
quota (429). Logs: operation class, decision, latency, status, bounded counters only;
no device/recovery keys, JWTs, raw payloads or private records.

## 3. Compatibility review from code

- data-card/logbook-sync.js: deviceRequest and performance call two public RPCs;
  request() shares data cooldown across F5/F6, Auth independent, 15 s client timeout.
  Keep the existing localStorage key starship.efb.logbook.sync.v1, data.book, deviceKey,
  setupRecovery, session, owner, cursor, pending IDs, known, both generations and waiting.
  A transport switch must not use detachLogbook(), clearLogbookCache(), signOut(), or
  generate a new device key; those have different semantics and can discard local data.
- syncPaired(): batch 25, page 100; dequeue only after response; a failed intermediate
  request must preserve remaining IDs. Legacy unpaired Auth sync uses the public
  starship_logbook_changes table directly (POST with conflict owner_id,change_id,
  GET with sequence cursor). It is outside these two RPCs. Keep its existing RLS/ACL
  and identity INSERT behavior during this migration; inventory it as a distinct abuse
  surface, not covered by the gateway. Do not disable the whole Data API.
- A network failure, 404 from retired RPC, 429, or 503 must not be mapped to revoked/
  reset states. No fallback to direct RPC following an ambiguous gateway response:
  could double-execute a mutation and defeat the final boundary.
- data-card/service-worker.js: versioned shell, skipWaiting, clients.claim, network-first
  navigation and cached fallback. Activation replaces caches but cannot guarantee that
  previously loaded JS in existing tabs stops executing. Offline/cached devices can
  miss a release for an unbounded period. Do not infer client convergence from deploy
  completion or an arbitrary waiting period.
- Keep Auth endpoints unchanged. No user-visible re-pair/reset or deletion of local
  records as part of migration. Preserve CRT/keyboard/PWA and all F1–F6 invariants.

## 4. Finite rollout gates (no production actions authorized)

A. Build real HTTP gateway on disposable stack, with dedicated restricted login,
   independent commit and raw-byte/concurrency limits, CORS and status contract.
   Test forged/expired JWT, anonymous device flow, full legacy import with nonempty
   history, invalid/revoked credentials, 429/503, lost response and uncertain commit,
   timeout within RPC, direct bypass by anon/authenticated/service_role, existing
   read/write/reset/idempotency and RCP gate. Include security review and rollback.
B. Build isolated opt-in transport adapter defaulting to current routes; exact
   allowlist only. New gateway route uses same device payload and local data, no
   automatic fallback. Test both transports against identical synthetic data,
   pending batch 26+, page 100+, offline reload, multiple tabs/devices, F6 correction,
   reset confirmation, pairing expiry, cooldown and service worker update. No UI
   redesign; any update-required message uses existing CRT convention.
C. Capacity/availability gate: derive realistic limits from legitimate traffic and
   test in disposable stack; no production stress. Known-book status polling is
   60/2.5 = 24 requests/min/device when visible; periodic sync adds up to nominally
   2 cycles/min/device plus pagination, reconnect and manual operations. For n active
   devices baseline visible status alone is 24n/min/book (e.g. 48 for n=2). Distinguish
   read/status, sync, F6, pairing/recovery and costly operations. Existing synthetic
   40/min/book is not adequate for two continuously polling devices. Use the actual
   request distribution and measured latency/concurrency, explicitly account for NAT,
   anonymous bootstrap, retry amplification, bursts and fixed-window boundaries.
   Existing logbook payload constraint permits 1 MiB per change and batch 25; a 64 KiB
   illustrative cap would reject previously valid payloads. Determine safe request size
   and a compatibility plan (not truncation); no arbitrary new limits until measured.
   Record chosen thresholds, rationale, load envelope and overload behavior.
D. Before any live changes: reconcile catalog/historical migration strategy, private
   backup and restore evidence, quiescence window, rollback, human UI and Safari/iOS
   validation and specific deployment authorization. Release-compatible old and new
   paths may coexist only during a controlled transition; this is not final hardening.
   Protect direct path during transition to the extent validated without breaking
   existing clients; do not claim independent gateway admission covers it.
E. Verify owner's devices have updated, queues drained or durably retained, and
   old clients can recover by upgrading without data loss. Offline clients must be
   explicitly handled; their absence in recent traffic is not proof of retirement.
   Cutover disables direct RPCs only after a compatibility/rollback rehearsal and
   authorization. Monitor aggregate status/latency/errors, not private contents.
   Prefer rollback of compatible frontend or forward fix; restoring public bypass
   requires explicit security decision. Close 07.11 only after integrated disposable
   acceptance and documented safe rollout readiness; do not label hosted enforcement
   active until actually deployed and verified.

Separate open gates: RCP source/method qualification remains blocked; do not merge or
publish the combined research branch merely because security passes. No historical
migration replay, indiscriminate db push/repair, destructive real-data test or reset.
