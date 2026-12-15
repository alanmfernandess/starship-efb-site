import { readMaintenanceWithDefault } from './maintenance-model.js';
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
  function save() { localStorage.setItem(key, JSON.stringify(data)); }
  function notify() {
    onChange({ signedIn: !!data.session, email: data.session?.email, pending: data.pending.length, pendingIds: data.pending.map(change => change.change_id), issue, checked, known: data.known,
      paired: !!data.book, pairing, waiting: waiting?.challenge, recovery: data.book ? data.setupRecovery : '', owner: data.owner, available: !!config?.key });
  }

  async function request(path, { token, method = 'GET', body, prefer } = {}) {
    if (!config?.key) throw new Error('SYNC UNAVAILABLE');
    const response = await fetch(config.url + path, {
      method, headers: { apikey: config.key, ...(token && { Authorization: 'Bearer ' + token }),
        ...(body && { 'Content-Type': 'application/json' }), ...(prefer && { Prefer: prefer }) },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      if (path.startsWith('/rest/v1/rpc/starship_')) {
        const { message } = await response.json();
        if (/^[A-Z ]{3,48}$/.test(message ?? '')) throw new Error(message);
      }
      if (response.status === 429) throw new Error('TRY AGAIN LATER');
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
      if (['read','phase-read','aircraft-list','aircraft-flights'].includes(action)) return null;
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

  async function waypoints(action,values,expected){
    if(!data.book||!data.deviceKey)throw Error('DEVICE NOT LINKED');
    const book=data.book,generation=data.performanceGeneration;
    if(expected?.book!==book||expected?.generation!==generation)throw Error('PERFORMANCE RESET REOPEN F6');
    const result=await request('/rest/v1/rpc/starship_f6_waypoints_v1',{
      method:'POST',body:{p:{...values,action,secret:deviceKey(),performanceGeneration:generation}},
    });
    if(book!==data.book||generation!==data.performanceGeneration||observePerformanceGeneration(result))
      throw Error('PERFORMANCE RESET REOPEN F6');
    if(!Number.isSafeInteger(result?.performanceGeneration)||result.performanceGeneration!==generation)
      throw Error('INVALID WAYPOINT RECEIPT');
    return result;
  }

  // The V2 history reader deliberately omits generation on read/audit.
  // Mutations already contain their exact generation and operation UUID.
  async function historical(payload,expected){
    if(!data.book||!data.deviceKey)throw Error('DEVICE NOT LINKED');
    const book=data.book,generation=data.performanceGeneration;
    if(expected?.book!==book||expected?.generation!==generation)throw Error('PERFORMANCE RESET REOPEN F6');
    const result=await request('/rest/v1/rpc/starship_f6_history_v2',{
      method:'POST',body:{p:{...payload,secret:deviceKey()}},
    });
    if(book!==data.book||generation!==data.performanceGeneration||observePerformanceGeneration(result))
      throw Error('PERFORMANCE RESET REOPEN F6');
    if(result?.book!==book||result?.performanceGeneration!==generation||result?.historyContractVersion!==2)
      throw Error('INVALID HISTORICAL RECEIPT');
    return result;
  }

  async function historicalList(tail,cursor,expected){
    if(!data.book||!data.deviceKey)throw Error('DEVICE NOT LINKED');
    const book=data.book,generation=data.performanceGeneration;
    if(expected?.book!==book||expected?.generation!==generation)throw Error('PERFORMANCE RESET REOPEN F6');
    const result=await request('/rest/v1/rpc/starship_f6_history_list_v1',{
      method:'POST',body:{p:{tail,cursor,secret:deviceKey()}},
    });
    if(book!==data.book||generation!==data.performanceGeneration||observePerformanceGeneration(result))
      throw Error('PERFORMANCE RESET REOPEN F6');
    if(result?.book!==book||result?.performanceGeneration!==generation||result?.tail!==tail)
      throw Error('INVALID HISTORICAL LIST RECEIPT');
    return result;
  }

  async function maintenance(action, values = {}) {
    if (!data.book) return null;
    const book=data.book, generation=data.performanceGeneration;
    async function call(operation,payload) {
      if(book!==data.book||generation!==data.performanceGeneration)throw new Error('MAINTENANCE RELOAD REQUIRED');
      const result=await request('/rest/v1/rpc/starship_aircraft_maintenance', {
        method:'POST',body:{p:{...payload,action:operation,secret:deviceKey(),performanceGeneration:generation}},
      });
      if(book!==data.book||generation!==data.performanceGeneration||observePerformanceGeneration(result))
        throw new Error('MAINTENANCE RELOAD REQUIRED');
      return result;
    }
    return readMaintenanceWithDefault(call,action,values,new Date().toISOString().slice(0,10),()=>crypto.randomUUID());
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

  async function sync(merge) {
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

  return { enqueue, queuedReports, sync, performance, waypoints, historical, historicalList, maintenance, masterControl, resetContext, performanceContext, notify, signIn, signOut, startBook, acknowledgeRecovery, recoverBook, claim, managePairing, refreshPairing,
    sendCode: email => request('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } }) };
}
