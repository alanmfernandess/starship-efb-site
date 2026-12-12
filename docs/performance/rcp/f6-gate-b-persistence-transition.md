# Gate B — local persistence transition: design constraints and acceptance matrix

Research only, base a8effde. No runtime change or live migration authorized.
The ingress plan remains authoritative; preserve existing keys, IDs, credentials,
private books, legacy Auth/import, generations, UI and MNOP. RCP stays blocked.

## Observed writers and failure boundary

In data-card/logbook-sync.js the current save() serializes a captured in-memory
data object to starship.efb.logbook.sync.v1. Its callers include session/renewal,
device key allocation, pairing/create/recovery/claim and waiting expiry, recovery
acknowledgement, performance-generation observation, cache reset/detach,
paired sync and legacy Auth sync, enqueue and signout. The busy flag is per
instance; it is not a cross-tab lock. In data-card/logbook.js the editor,
correction and import enqueue synchronously, merge/persist independently to
starship.efb.failure-logbook.v1, and consume queue receipts and storage events.
The two existing TODO diagnostics establish loss of pending IDs from stale
snapshots; successful isolated Web Locks tests do not repair these writers.

A single atomic localStorage value under an exclusive short lock is a candidate
for cooperating clients, not a complete migration architecture. A loaded older
tab can overwrite it without taking the lock, including writing an old revision
with the marker still present. Absence-of-marker detection is insufficient.
Service worker activation, cache deletion and BroadcastChannel acknowledgements
are not proof that all old tabs have stopped. No automatic legacy history import
after a reset or blind union of old snapshots is safe.

## Integration candidates and constraints

1. Enumerate all state changes as typed async mutations rather than a generic
   save(snapshot). Reload canonical state under a short origin-scoped lock,
   verify identity/generations plus operation-specific preconditions, persist
   and return the committed revision. Never await HTTP under the storage lock.
   Treat inability to acquire the lock/storage or invalid state as a visible
   error; no unlocked fallback. No assumption that a preflight check protects
   an awaited response.
2. Capture immutable request context (book, device, owner, both generations,
   request cursor, submitted IDs and relevant session/pairing token or
   confirmation). Validate successful envelope and rows before applying.
   Recheck context at commit. Define explicit handling of reset, revocation,
   session renewal and pairing races; do not interpret 429/503/network as
   revocation. Preserve F6 performance invalidation and existing reset scopes.
   The unpaired legacy POST/GET path needs its own atomic ack and read-page
   mutations; preserve its RLS/ACL and owner binding.
3. Make the F5 editor/import await a durable enqueue+history receipt before
   announcing save or clearing draft. Keep draft/receipt on error; refresh
   views from canonical state after commit/storage notification. A paired page
   advances cursor only with its corresponding durable history and removes
   exactly the acknowledged IDs. Retain revisions and timeline merge rules.
4. Same-key migration needs verified local quiescence and a guarded explicit
   one-time import. Preserve source bytes and queue IDs during preparation;
   legacy history must not be an authoritative fallback after migration/reset.
   Evaluate a separate versioned transactional store (e.g. IndexedDB) only as
   an alternative if needed to isolate old writers or address quota, with
   explicit design approval: this is not authorization to abandon existing
   keys or silently create a new book. It still does not prevent legacy
   server writes or guarantee capture of edits made by old clients.
5. Distinguish cooperative new-client acceptance from rollout readiness.
   Establish the former on disposable browsers and identical HTTP fixtures.
   Before live migration, inventory owner devices/tabs, verify compatible
   versions and drain or preserve queues, export private recoverable state
   safely, and rehearse recovery from missed releases and interrupted
   migration. Closing tabs is a user-assisted procedure, not universal proof.
   If an older client cannot safely continue, require an explicit update path
   without deletion or re-pairing. Gate D/E must address direct-RPC retirement
   and the independent legacy Auth surface; no premature ACL changes.
   Do not approve rollout until old-writer conflict and offline upgrade
   behavior are demonstrated. No unattended merging or overwriting orphaned
   records; reconcile conflicts under explicit owner control.

## Acceptance matrix before Gate B closes

- State initialization: absent, malformed, previous schema, migration interruption,
  repeat migration, actual quota failure; preserve credentials/IDs and no
  reimport of cleared data. Measure serialized size with realistic histories
  and pending batches; localStorage capacity is not a durable backup guarantee.
- Concurrent new clients: independent enqueue, edit same report/timeline,
  ack delayed across enqueue, duplicate/stale ack, 26+ pending and 100+ pages,
  repeated offline reload, client close between response and commit.
- Identity: concurrent device-key creation, session renewal/signout, owner
  mismatch, pairing expiry/create/recover/claim, revocation and stale response.
- Generations: reset confirmation stale, F5-only reset preserves F6, full reset
  invalidates both, F6 correction and factor scopes preserved, old response
  cannot repopulate history. Only synthetic resets.
- Browser: real application call sites and both transports, desktop/touch,
  keyboard and CRT; Web Locks availability and failure path. Safari/iOS/PWA
  physical validation remains a distinct required rollout gate.
- Legacy: old tab ignores lock and can overwrite marker or retain stale marker;
  offline client reconnect and upgrade with pending IDs; explicit recoverable
  transition and no history resurrection. No inference from cache version alone.

Do not close Gate B on experimental fixture success. The two client TODOs
must be replaced by passing real-client cases, and all applicable ingress
plan B acceptance criteria must have evidence. The persistence model choice,
legacy transition and integration remain open until these constraints are met.
