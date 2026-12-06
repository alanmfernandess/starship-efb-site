export function createLogbookSync(config, onChange) {
  const key = 'starship.efb.logbook.sync.v1';
  let data = { session: null, owner: null, cursor: 0, pending: [], known: [] };
  try { data = { ...data, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch {}
  let busy = false;
  let issue = '';
  let checked = false;
  function save() { localStorage.setItem(key, JSON.stringify(data)); }
  function notify() {
    onChange({ signedIn: !!data.session, email: data.session?.email, pending: data.pending.length, issue, checked, known: data.known,
      owner: data.owner, available: !!config?.key });
  }

  async function request(path, { token, method = 'GET', body, prefer } = {}) {
    if (!config?.key) throw new Error('SYNC UNAVAILABLE');
    const response = await fetch(config.url + path, {
      method, headers: { apikey: config.key, ...(token && { Authorization: 'Bearer ' + token }),
        ...(body && { 'Content-Type': 'application/json' }), ...(prefer && { Prefer: prefer }) },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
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
      const url = new URL(credential);
      const token = url.searchParams.get('token_hash') ?? url.searchParams.get('token');
      if (url.origin !== config.url || url.pathname !== '/auth/v1/verify' || !token) throw new Error('INVALID CODE OR LINK');
      body = { token_hash: token, type: 'email' };
    }
    setSession(await request('/auth/v1/verify', { method: 'POST', body }));
  }

  async function sync(merge) {
    if (busy || !data.session || !navigator.onLine) return;
    busy = true;
    try {
      if (Date.now() + 60000 >= data.session.expires) {
        const session = await request('/auth/v1/token?grant_type=refresh_token', {
          method:'POST', body:{ refresh_token:data.session.refresh },
        });
        setSession(session);
      }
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
    } catch {
      issue = 'SYNC PENDING';
    } finally {
      busy = false;
      notify();
    }
  }

  function enqueue(reports) {
    for (const report of reports) {
      data.pending.push({ change_id: crypto.randomUUID(), report_key: report.key, payload: report });
    }
    data.known = [...new Set([...data.known, ...reports.map(report => report.key)])];
    save();
    notify();
  }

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

  return { enqueue, sync, notify, signIn, signOut,
    sendCode: email => request('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } }) };
}
