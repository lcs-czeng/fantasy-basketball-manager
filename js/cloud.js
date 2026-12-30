// Talks to the online copy (Supabase). The key below is made to be public: it only opens the door to sign-in, and the
// database lets each account read and write its own rows only.
const HOST = 'https://ccjaexuryncmbwealxug.supabase.co', KEY = 'sb_publishable_7SvOrfddjJQdyHS9vNwcxA_qAXqQNDd', SPOT = 'fbm:session';
const session = () => { try { return JSON.parse(localStorage.getItem(SPOT)); } catch { return null; } };
const keep = r => localStorage.setItem(SPOT, JSON.stringify({ access: r.access_token, refresh: r.refresh_token, until: Date.now() + r.expires_in * 1000 }));
const call = (path, { token, headers, ...o } = {}) => fetch(HOST + path, { signal: AbortSignal.timeout(15e3), ...o, headers: { apikey: KEY, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers } });
const alone = f => navigator.locks ? navigator.locks.request('fbm-session', f) : f(); // two open tabs must not renew at once

export const signedIn = () => !!session();

// Returns what went wrong in words, or null when it worked.
export async function signIn(email, password) {
  try {
    const r = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (r.ok) { keep(await r.json()); return null; }
    return r.status === 400 ? "That email and password don't match." : r.status === 429 ? 'Too many tries. Wait a few minutes.' : `Sign-in isn't working right now (${r.status}).`;
  } catch { return "Couldn't reach the sync service. Check your connection and try again."; }
}

export function signOut() {
  const s = session(); localStorage.removeItem(SPOT);
  if (s) call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {});
}

const token = force => alone(async () => {
  const s = session(); if (!s) throw new Error('signed out');
  if (s.access !== force && s.until - Date.now() > 60e3) return s.access;
  const r = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh }) });
  if (r.ok) { if (!session()) throw new Error('signed out'); keep(await r.json()); return session().access; }
  if (r.status === 400 || r.status === 401 || r.status === 403) localStorage.removeItem(SPOT);
  throw new Error(`renewing sign-in failed: ${r.status}`);
});

async function data(path, o) {
  let t = await token(), r = await call('/rest/v1/' + path, { ...o, token: t });
  if (r.status === 401) { t = await token(t); r = await call('/rest/v1/' + path, { ...o, token: t }); }
  if (!r.ok) throw new Error(`sync failed: ${r.status} ${await r.text()}`);
  return r;
}

export const pull = async (s, week) => (await data(`entries?select=key,value,changed_at&league_id=eq.${encodeURIComponent(s.leagueId)}&season=eq.${encodeURIComponent(s.season)}&week=eq.${week}`)).json();
export const push = (s, week, rows) => data('entries?on_conflict=user_id,league_id,season,week,key', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.map(r => ({ league_id: s.leagueId, season: s.season, week, ...r }))) });

// Keeps a record of the app's own odds, so they can be checked later. Only when they move by a point or more.
let last = {};
export async function saveOdds(s, week, { win, me, opp }) {
  if (!signedIn() || (last.week === week && Math.abs(last.win - win) < .01)) return;
  const before = last; last = { week, win };
  try { await data('odds', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ league_id: s.leagueId, season: s.season, week, win, me, opp }) }); } catch (e) { last = before; console.error(e); }
}

export const saveDevice = row => data('push_devices?on_conflict=endpoint', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
export const removeDevice = endpoint => data(`push_devices?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
export async function alerts(action) { const r = await call('/functions/v1/alerts', { method: 'POST', token: await token(), body: JSON.stringify({ action }) }); if (!r.ok) throw new Error(`alerts answered ${r.status}`); return r.json(); }
