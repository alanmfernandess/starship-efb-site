import { validLogbookReport, mergeLogbookReports } from './logbook-model.js';

export function createLogbookSync(config, onChange, clearReports = () => {}, clearPerformance = () => {}) {
  const key = 'starship.efb.logbook.sync.v1';
  let data = { session: null, owner: null, cursor: 0, pending: [], known: [], generation: 0, performanceGeneration: 0 };
  try { data = { ...data, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch {}
  const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
  let pairing = {};
  let waiting = data.waiting ?? null;
  let busy = false;
  let issue = '';
  let checked = false;
  // Research candidate: explicit opt-in, paired clients with pre-migrated state only.
  // Do not activate in the application until migration, remaining operations and
  // old-writer transition are validated. No automatic import or unlocked fallback.
  const coordinated = config?.coordinatedPersistence === true;
  const uint = n => Number.isSafeInteger(n) && n >= 0;
  const contextKeys = ['book','deviceKey','owner','generation','performanceGeneration'];
  const capture = s => Object.fromEntries(contextKeys.map(k=>[k,s[k]??null]));
  const sameContext = (s,expected) => contextKeys.every(k=>(s[k]??null)===expected[k]);
  const stateError = () => new Error('LOCAL SYNC STATE UNAVAILABLE');
  const contextError = () => new Error('LOCAL SYNC CONTEXT CHANGED');
  function readCoordinated() {
    let s;
    try { s=JSON.parse(localStorage.getItem(key)); } catch { throw stateError(); }
    if(!s||s.coordinatedSchema!==1||!uint(s.coordinatedRevision)||
        typeof s.book!=='string'||!s.book||!/^[a-f0-9]{64}$/.test(s.deviceKey??'')||
        !uint(s.cursor)||!uint(s.generation)||!uint(s.performanceGeneration)||
        !Array.isArray(s.pending)||!Array.isArray(s.known)||!s.known.every(k=>typeof k==='string')||
        !s.pending.every(c=>c&&typeof c.change_id==='string'&&c.change_id&&c.report_key===c.payload?.key&&validLogbookReport(c.payload))||
        new Set(s.pending.map(c=>c.change_id)).size!==s.pending.length||
        !Array.isArray(s.coordinatedHistory)||!s.coordinatedHistory.every(validLogbookReport)||
        (s.acknowledgedIds!==undefined&&(!Array.isArray(s.acknowledgedIds)||s.acknowledgedIds.length>256||
          !s.acknowledgedIds.every(id=>typeof id==='string'&&id))))throw stateError();
    if(uint(data.coordinatedRevision)&&s.coordinatedRevision<data.coordinatedRevision)throw contextError();
    return s;
  }
  function coordinatedMutation(expected,change) {
    if(typeof globalThis.navigator?.locks?.request!=='function')throw new Error('LOCAL WRITE COORDINATION UNAVAILABLE');
    return navigator.locks.request(key+'.write',{mode:'exclusive'},()=>{
      const current=readCoordinated();
      if(!sameContext(current,expected))throw contextError();
      const next={...change(current),coordinatedRevision:current.coordinatedRevision+1};
      if(!uint(next.coordinatedRevision))throw stateError();
      const encoded=JSON.stringify(next);
      localStorage.setItem(key,encoded);
      data=JSON.parse(encoded);
      return data;
    });
  }
  function requireCoordinatedContext() {
    if(typeof globalThis.navigator?.locks?.request!=='function')throw new Error('LOCAL WRITE COORDINATION UNAVAILABLE');
    const current=readCoordinated();
    if(!sameContext(current,capture(data)))throw contextError();
    data=current;
    return capture(current);
  }
  // Explicit view refresh: adopt only the same identity, never switch books or
  // reimport legacy history. An epoch advance invalidates old drafts/receipts.
  async function refreshCoordinated() {
    if(typeof globalThis.navigator?.locks?.request!=='function')throw new Error('LOCAL WRITE COORDINATION UNAVAILABLE');
    await navigator.locks.request(key+'.write',{mode:'exclusive'},()=>{
      const current=readCoordinated();
      if(['book','deviceKey','owner'].some(k=>(current[k]??null)!==(data[k]??null))||
         current.generation<data.generation||current.performanceGeneration<data.performanceGeneration||
         (current.performanceGeneration>data.performanceGeneration&&current.generation===data.generation))throw contextError();
      const reset=current.generation>data.generation,perfReset=current.performanceGeneration>data.performanceGeneration;
      data=current;
      if(perfReset)clearPerformance();
      if(reset){checked=false;clearReports();}
    });
    notify();
  }
  // Commit the new epoch and cleared history/queue in ONE durable write.
  // Only a verified server reset response may enter this function.
  async function applyCoordinatedReset(expected,result,action='sync') {
    if(result?.reset!==true||!uint(result.generation)||result.generation<=expected.generation||
        !uint(result.performanceGeneration)||result.performanceGeneration<expected.performanceGeneration)throw stateError();
    if(action!=='sync'&&(result.generation!==expected.generation+1||
       result.performanceGeneration!==expected.performanceGeneration+(action==='master-reset-all'?1:0)))throw stateError();
    await coordinatedMutation(expected,s=>({...s,generation:result.generation,
      performanceGeneration:result.performanceGeneration,cursor:0,pending:[],known:[],coordinatedHistory:[],acknowledgedIds:[]}));
    if(result.performanceGeneration>expected.performanceGeneration)clearPerformance();
    clearReports();
  }
  // Do not advance the F6 generation from an isolated response: a full reset
  // also changes F5. Reconcile both epochs via a subsequent F5 sync.
  async function performanceCoordinated(action,values) {
    const expected=requireCoordinatedContext();
    const result=await request('/rest/v1/rpc/starship_aircraft_performance',{
      method:'POST',body:{p:{...values,action,secret:expected.deviceKey,performanceGeneration:expected.performanceGeneration}}
    });
    return navigator.locks.request(key+'.write',{mode:'exclusive'},()=>{
      const current=readCoordinated();
      if(!sameContext(current,expected))throw new Error('PERFORMANCE RESET REOPEN F6');
      if(!result||!uint(result.performanceGeneration))throw stateError();
      if(result.performanceReset||result.performanceGeneration!==expected.performanceGeneration){
        // Clear derived F6 cache only for a newer server epoch. No queue or
        // history change here; sync must reconcile the full reset first.
        if(result.performanceGeneration>expected.performanceGeneration)clearPerformance();
        throw new Error('PERFORMANCE RESET REOPEN F6');
      }
      data=current;
      return result;
    });
  }
  async function masterControlCoordinated(action,expected) {
    if(!['master-reset','master-reset-all'].includes(action))throw new Error('COORDINATED OPERATION NOT AVAILABLE');
    if(busy)throw new Error('SYNC IN PROGRESS');
    const context=requireCoordinatedContext();
    if(!expected||expected.book!==context.book||expected.generation!==context.generation)throw new Error('RESET CONFIRMATION STALE');
    busy=true;
    try{
      const result=await deviceRequest(action,{generation:context.generation});
      await applyCoordinatedReset(context,result,action);
      issue='';checked=true;
    }finally{busy=false;notify();}
  }
  function save() {
    if(coordinated)throw new Error('COORDINATED OPERATION NOT AVAILABLE');
    localStorage.setItem(key, JSON.stringify(data));
  }
  function notify() {
    onChange({ signedIn: !!data.session, email: data.session?.email, pending: data.pending.length, pendingIds: data.pending.map(change => change.change_id), issue, checked, known: data.known,
      paired: !!data.book, pairing, waiting: waiting?.challenge, recovery: data.book ? data.setupRecovery : '', owner: data.owner, available: !!config?.key,
      ...(coordinated&&{book:data.book,generation:data.generation,performanceGeneration:data.performanceGeneration,
        history:structuredClone(data.coordinatedHistory??[]),acknowledgedIds:[...(data.acknowledgedIds??[])]}) });
  }

  // Keep throttling metadata separate from operational data. Data API routes
  // share a cooldown because the server may enforce a project-wide quota.
  // Auth is independent; never automatically replay a rejected operation.
  const cooldowns = { auth: 0, data: 0 };
  const cooldownKey = scope => 'starship.efb.rate-limit.v1.' + config.url + '.' + scope;
  function cooldownUntil(scope) {
    try {
      const saved = Number(localStorage.getItem(cooldownKey(scope)));
      if (Number.isSafeInteger(saved) && saved > cooldowns[scope]) cooldowns[scope] = saved;
    } catch { /* In-memory protection remains active when storage is unavailable. */ }
    return cooldowns[scope];
  }
  function deferRequests(scope, response) {
    const now = Date.now();
    const retry = response.headers?.get('Retry-After')?.trim() ?? '';
    let delay = 60000; // Conservative fallback when Retry-After is absent or not exposed by CORS.
    if (/^\d+$/.test(retry)) {
      const ms = Number(retry) * 1000;
      if (Number.isSafeInteger(ms) && Number.isSafeInteger(now + ms)) delay = ms;
    } else if (/GMT$/i.test(retry)) {
      const at = Date.parse(retry);
      if (Number.isSafeInteger(at)) delay = Math.max(0, at - now);
    }
    const until = Math.max(cooldownUntil(scope), now + Math.max(1000, delay));
    cooldowns[scope] = until;
    try { localStorage.setItem(cooldownKey(scope), String(until)); }
    catch { /* Do not lose queued records or hide the throttling error. */ }
  }

  // Gate B research: explicit configuration only; no runtime discovery or fallback.
  const gatewayOrigin = config?.deviceRpcGatewayOrigin;
  const gatewayRoutes = Object.freeze({
    '/rest/v1/rpc/starship_logbook_device': '/rpc/logbook',
    '/rest/v1/rpc/starship_aircraft_performance': '/rpc/performance',
  });
  function gatewayTarget(path, method) {
    if (gatewayOrigin === undefined || !Object.hasOwn(gatewayRoutes, path)) return null;
    if (method !== 'POST' || typeof gatewayOrigin !== 'string') throw new Error('REQUEST FAILED');
    let url;
    try { url = new URL(gatewayOrigin); }
    catch { throw new Error('REQUEST FAILED'); }
    // A canonical origin only: no credentials, path, query, fragment or redirects.
    // Plain HTTP is restricted to literal loopback for disposable integration tests.
    if (url.origin !== gatewayOrigin || url.username || url.password ||
        !(url.protocol === 'https:' ||
          (url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))) {
      throw new Error('REQUEST FAILED');
    }
    return url.origin + gatewayRoutes[path];
  }

  async function request(path, { token, method = 'GET', body, prefer } = {}) {
    if (!config?.key) throw new Error('SYNC UNAVAILABLE');
    const scope = path.startsWith('/auth/v1/') ? 'auth' : 'data';
    if (Date.now() < cooldownUntil(scope)) throw new Error('TRY AGAIN LATER');
    const gateway = gatewayTarget(path, method);
    const response = await fetch(gateway ?? config.url + path, {
      method, headers: { ...(!gateway && { apikey: config.key }), ...(token && { Authorization: 'Bearer ' + token }),
        ...(body && { 'Content-Type': 'application/json' }), ...(prefer && { Prefer: prefer }) },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
      ...(gateway && { redirect: 'error', credentials: 'omit', cache: 'no-store' }),
    });
    if (response.status === 429) {
      deferRequests(scope, response);
      throw new Error('TRY AGAIN LATER');
    }
    // Gateway infrastructure errors must never be interpreted as device revocation
    // or pairing expiry. Only its documented business rejection is actionable.
    if (gateway) {
      if (response.status === 400) {
        let message;
        try { ({ message } = await response.json()); } catch {}
        if (/^[A-Z ]{3,48}$/.test(message ?? '')) throw new Error(message);
      }
      if (response.status !== 200 || !response.ok) throw new Error('REQUEST FAILED');
      let result;
      try { result = JSON.parse(await response.text()); } catch { throw new Error('REQUEST FAILED'); }
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('REQUEST FAILED');
      return result;
    }
    if (!response.ok) {
      if (path.startsWith('/rest/v1/rpc/starship_')) {
        const { message } = await response.json();
        if (/^[A-Z ]{3,48}$/.test(message ?? '')) throw new Error(message);
      }
      if (path === '/auth/v1/otp') throw new Error('SIGN-IN EMAIL UNAVAILABLE');
      throw new Error('REQUEST FAILED');
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  function setSession(session) {
    if (!session?.user?.id || !session.access_token || !session.refresh_token) throw new Error('INVALID SESSION');
    if (data.owner && data.owner !== session.user.id) throw new Error('USE THE ORIGINAL ACCOUNT ON THIS DEVICE');
    data.owner = session.user.id;
    data.session = { access: session.access_token, refresh: session.refresh_token, email: session.user.email ?? data.session?.email,
      expires: Date.now() + session.expires_in * 1000 };
    save();
    notify();
  }

  async function signIn(email, input) {
    const credential = input.trim();
    let body;
    if (/^\d{6,10}$/.test(credential)) body = { email, token: credential, type: 'email' };
    else {
      const url = URL.canParse(credential) ? new URL(credential) : null;
      const token = url?.searchParams.get('token_hash') ?? url?.searchParams.get('token');
      if (url?.origin !== config.url || url.pathname !== '/auth/v1/verify' || !token) throw new Error('INVALID CODE OR LINK');
      body = { token_hash: token, type: 'email' };
    }
    setSession(await request('/auth/v1/verify', { method: 'POST', body }));
  }

  function deviceKey() {
    if (!data.deviceKey) { data.deviceKey = secret(); save(); }
    return data.deviceKey;
  }

  async function deviceRequest(action, values = {}, token) {
    return request('/rest/v1/rpc/starship_logbook_device', {
      method: 'POST', token, body: { p: { action, secret: deviceKey(), ...values } },
    });
  }

  function observePerformanceGeneration(result) {
    const next=result?.performanceGeneration;
    if(!Number.isSafeInteger(next)||next<0)return false;
    if(next<data.performanceGeneration)return true; // delayed response from before a reset
    if(next===data.performanceGeneration)return !!result.performanceReset;
    data.performanceGeneration=next;
    clearPerformance();
    save();
    return true;
  }

  async function performance(action, values) {
    if (!data.book) {
      if (['read','phase-read','aircraft-list','aircraft-flights','rcp-capability'].includes(action)) return null;
      if (action === 'factor-master-reset') throw new Error('DEVICE NOT LINKED');
      await startBook();
    }
    const book=data.book, generation=data.performanceGeneration;
    const result=await request('/rest/v1/rpc/starship_aircraft_performance', {
      method:'POST', body:{ p:{ ...values, action, secret:deviceKey(), performanceGeneration:generation } },
    });
    if(book!==data.book||generation!==data.performanceGeneration||observePerformanceGeneration(result))
      throw new Error('PERFORMANCE RESET REOPEN F6');
    return result;
  }

  function acceptPairing(status, created = false) {
    if (data.book && data.book !== status.book) throw new Error('DEVICE LINKED TO ANOTHER LOGBOOK');
    if (!data.book) {
      data.book = status.book;
      data.generation = status.generation ?? 0;
      if (!created) delete data.setupRecovery;
      data.owner ??= status.book;
      data.cursor = 0;
      data.known = [];
      checked = false;
      save();
    }
    waiting = null;
    if (data.waiting) { delete data.waiting; save(); }
    pairing = status;
    observePerformanceGeneration(status);
    notify();
  }

  async function refreshPairing() {
    if (busy || (!data.book && !waiting)) return;
    try {
      const status = await deviceRequest('status');
      if (!busy) acceptPairing(status);
    }
    catch (error) {
      if (waiting && error.message === 'DEVICE NOT LINKED') {
        if (Date.now() < Date.parse(waiting.expires)) return;
        waiting = null;
        delete data.waiting;
        save();
        notify();
        throw new Error('PAIRING EXPIRED · REQUEST A NEW CODE');
      }
      if (error.message === 'DEVICE REVOKED' && data.book) {
        detachLogbook();
        notify();
      }
      throw error;
    }
  }

  async function startBook() {
    if (data.book) throw new Error('DEVICE ALREADY LINKED');
    if (busy) throw new Error('SYNC IN PROGRESS · TRY AGAIN');
    busy = true;
    try {
      const recovery = data.setupRecovery ?? secret();
      data.setupRecovery = recovery;
      save();
      const token = await legacyToken();
      acceptPairing(await deviceRequest('create', { recovery, legacy: !!token }, token), true);
    } finally {
      busy = false;
    }
  }

  function acknowledgeRecovery() {
    delete data.setupRecovery;
    save();
    notify();
  }

  async function recoverBook(recovery) {
    if (data.book) throw new Error('DEVICE ALREADY LINKED');
    if (busy) throw new Error('SYNC IN PROGRESS · TRY AGAIN');
    busy = true;
    try {
      const token = await legacyToken();
      acceptPairing(await deviceRequest('recover', { recovery: recovery.trim().toLowerCase(), legacy: !!token }, token));
    } finally {
      busy = false;
    }
  }

  async function claim(code) {
    if (data.book) throw new Error('DEVICE ALREADY LINKED');
    const token = await legacyToken();
    const status = await deviceRequest('claim', { code: code.trim(), legacy: !!token }, token);
    if (status.book) { acceptPairing(status); return; }
    waiting = { challenge:status.challenge, expires:status.expires };
    data.waiting = waiting;
    save();
    notify();
  }

  async function legacyToken() {
    if (data.owner && !data.session) throw new Error('SIGN IN TO LINK LEGACY DEVICE');
    if (data.session && Date.now() + 60000 >= data.session.expires) await renew();
    return data.session?.access;
  }

  async function managePairing(action, values) {
    acceptPairing(await deviceRequest(action, values));
  }

  async function renew() {
    setSession(await request('/auth/v1/token?grant_type=refresh_token', {
      method:'POST', body:{ refresh_token:data.session.refresh },
    }));
  }

  function clearLogbookCache(generation) {
    data.pending = [];
    data.known = [];
    data.cursor = 0;
    data.generation = generation;
    clearReports();
    save();
  }

  function detachLogbook() {
    delete data.book;
    delete data.deviceKey;
    delete data.waiting;
    delete data.setupRecovery;
    data.session = null;
    data.owner = null;
    waiting = null;
    pairing = {};
    checked = false;
    data.performanceGeneration=0;
    clearPerformance();
    clearLogbookCache(0);
  }

  function resetContext(){return {book:data.book??null,generation:data.generation};}
  function performanceContext(){return {book:data.book??null,generation:data.performanceGeneration};}
  async function masterControl(action, expected) {
    if (!data.book) throw new Error('DEVICE NOT LINKED');
    if (busy) throw new Error('SYNC IN PROGRESS');
    if(action!=='master-unlink'&&(!expected||expected.book!==data.book||expected.generation!==data.generation))throw new Error('RESET CONFIRMATION STALE');
    if (action === 'master-unlink' && data.pending.length) throw new Error('SYNC PENDING BEFORE UNLINK');
    busy = true;
    try {
      const result = await deviceRequest(action,action==='master-unlink'?{}:{generation:expected.generation});
      if (['master-reset','master-reset-all'].includes(action) && result?.reset && Number.isSafeInteger(result.generation)) {
        observePerformanceGeneration(result);
        clearLogbookCache(result.generation);
        checked = true;
      } else if (action === 'master-unlink' && result?.unlinked) {
        detachLogbook();
      } else throw new Error('REQUEST FAILED');
      issue = '';
    } finally {
      busy = false;
      notify();
    }
  }

  async function syncPaired(merge) {
    let rows;
    do {
      const batch = data.pending.slice(0,25);
      const response = await deviceRequest('sync', { changes:batch, cursor:data.cursor, generation:data.generation });
      observePerformanceGeneration(response);
      if (response.reset) {
        rows = undefined;
        clearLogbookCache(response.generation);
        continue;
      }
      ({ rows } = response);
      if (rows.length) {
        merge(rows.map(row=>row.payload));
        data.known = [...new Set([...data.known, ...rows.map(row=>row.payload.key)])];
        data.cursor = rows.at(-1).sequence;
      }
      const uploaded = new Set(batch.map(change=>change.change_id));
      data.pending = data.pending.filter(change=>!uploaded.has(change.change_id));
      save();
    } while (!rows || rows.length === 100 || data.pending.length);
  }

  async function syncCoordinated(merge) {
    if(busy||!config?.key||!navigator.onLine)return;
    busy=true;
    try {
      let rows;
      do {
        const expected=requireCoordinatedContext();
        const current=data,cursorFrom=current.cursor;
        const batch=current.pending.slice(0,25);
        const response=await deviceRequest('sync',{changes:batch,cursor:cursorFrom,generation:current.generation});
        if(response?.reset===true){
          await applyCoordinatedReset(expected,response);
          rows=null;
          continue;
        }
        if(!response||response.performanceGeneration!==expected.performanceGeneration)throw contextError();
        rows=response.rows;
        if(!Array.isArray(rows)||rows.length>100||!rows.every((row,i)=>row&&uint(row.sequence)&&
           row.sequence>(i?rows[i-1].sequence:cursorFrom)&&validLogbookReport(row.payload)))throw stateError();
        const incoming=rows.map(r=>r.payload),uploaded=new Set(batch.map(c=>c.change_id));
        await coordinatedMutation(expected,s=>{
          if(s.cursor!==cursorFrom)throw contextError();
          return {...s,pending:s.pending.filter(c=>!uploaded.has(c.change_id)),
            cursor:rows.at(-1)?.sequence??s.cursor,known:[...new Set([...s.known,...incoming.map(r=>r.key)])],
            coordinatedHistory:mergeLogbookReports(s.coordinatedHistory,incoming),
            // Bounded positive receipts: eviction cannot create a false success.
            acknowledgedIds:[...new Set([...(s.acknowledgedIds??[]),...uploaded])].slice(-256)};
        });
        // Optional view notification after durability; canonical history is in
        // the same committed record, never reconstructed from the legacy key.
        if(rows.length)merge(incoming);
      } while(!rows||rows.length===100||data.pending.length);
      issue='';checked=true;
    } catch(error) {
      issue=error.message;
    } finally {
      busy=false;notify();
    }
  }

  async function sync(merge) {
    if(coordinated)return syncCoordinated(merge);
    if (busy || !config?.key || !navigator.onLine) return;
    if (!data.book && !data.session) {
      if (!data.pending.length || waiting) return;
      try {
        await startBook();
      } catch (error) {
        issue = error.message;
        notify();
        return;
      }
    }
    if (busy) return;
    busy = true;
    try {
      if (data.book) {
        await syncPaired(merge);
        issue = '';
        checked = true;
        return;
      }
      if (Date.now() + 60000 >= data.session.expires) await renew();
      const token = data.session.access;
      if (data.pending.length) {
        const batch = data.pending.slice(0, 25);
        await request('/rest/v1/starship_logbook_changes?on_conflict=owner_id,change_id', {
          token, method: 'POST', body: batch, prefer: 'resolution=ignore-duplicates,return=minimal',
        });
        const uploaded = new Set(batch.map(change => change.change_id));
        data.pending = data.pending.filter(change => !uploaded.has(change.change_id));
        save();
      }
      let rows;
      do {
        rows = await request('/rest/v1/starship_logbook_changes?select=sequence,payload&order=sequence.asc&limit=100&sequence=gt.' + data.cursor, { token });
        if (rows.length) {
          merge(rows.map(row => row.payload));
          data.known = [...new Set([...data.known, ...rows.map(row => row.payload.key)])];
          data.cursor = rows.at(-1).sequence;
          save();
        }
      } while (rows.length === 100);
      issue = '';
      checked = true;
    } catch (error) {
      if (error.message === 'DEVICE REVOKED' && data.book) detachLogbook();
      issue = error.message;
    } finally {
      busy = false;
      notify();
    }
  }

  function enqueue(reports) {
    const changes = reports.map(report => ({
      change_id: crypto.randomUUID(), report_key: report.key, payload: report,
    }));
    if(coordinated){
      const expected=capture(data),copy=JSON.parse(JSON.stringify(changes));
      if(!copy.length||!copy.every(c=>validLogbookReport(c.payload)))throw stateError();
      return coordinatedMutation(expected,s=>{
        const ids=new Set(s.pending.map(c=>c.change_id));
        for(const c of copy){if(ids.has(c.change_id))throw stateError();ids.add(c.change_id);}
        return {...s,pending:[...s.pending,...copy],
          coordinatedHistory:mergeLogbookReports(s.coordinatedHistory,copy.map(c=>c.payload))};
      }).then(()=>{notify();return copy.map(c=>c.change_id);});
    }
    const previous = data.pending;
    data.pending = [...previous, ...changes];
    try { save(); }
    catch (error) { data.pending = previous; throw error; }
    notify();
    return changes.map(change => change.change_id);
  }

  function queuedReports() { return data.pending.map(change => change.payload); }

  async function signOut() {
    if (busy) throw new Error('SYNC IN PROGRESS');
    const token = data.session?.access;
    data.session = null;
    checked = false;
    issue = '';
    save();
    notify();
    if (token && navigator.onLine) {
      try { await request('/auth/v1/logout?scope=local', { method:'POST', token }); }
      catch { /* The session is already removed from this device. */ }
    }
  }

  // Reject unsupported operations BEFORE any side effect or network request.
  // Paired enqueue/sync, F6 and both reset scopes are implemented here;
  // identity transition and unlink still require separate typed mutations.
  const gated=fn=>coordinated?()=>{throw new Error('COORDINATED OPERATION NOT AVAILABLE');}:fn;
  return { enqueue, queuedReports, sync, performance:coordinated?performanceCoordinated:performance, masterControl:coordinated?masterControlCoordinated:masterControl, resetContext, performanceContext, notify,
    signIn:gated(signIn), signOut:gated(signOut), startBook:gated(startBook), acknowledgeRecovery:gated(acknowledgeRecovery),
    recoverBook:gated(recoverBook), claim:gated(claim), managePairing:gated(managePairing), refreshPairing:gated(refreshPairing),
    ...(coordinated&&{refreshCoordinated,coordinatedHistory:()=>{const s=readCoordinated();if(!sameContext(s,capture(data)))throw contextError();return s.coordinatedHistory;}}),
    sendCode: gated(email => request('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } })) };
}
