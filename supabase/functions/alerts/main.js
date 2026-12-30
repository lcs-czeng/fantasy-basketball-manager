// The server job. Every few minutes it reads the week, saves the lineup before games start, and sends any alert that's due.
import { loadRaw, identify } from '../../../js/data/load.js';
import { buildWeek } from '../../../js/data/week.js';
import { advise } from '../../../js/engine/advice.js';
import { edit } from '../../../js/store.js';
import { merge } from '../../../js/sync.js';
import { due, deadlineMessage, outMessage, fingerprint, deadlineOf, quiet } from './plan.js';
import { send, newKeys } from './push.js';

const env = k => Deno.env.get(k), HOST = env('SUPABASE_URL'), KEY = (() => { try { return JSON.parse(env('SUPABASE_SECRET_KEYS')).default; } catch { return null; } })() || env('SUPABASE_SERVICE_ROLE_KEY');
const APP = 'https://lcs-czeng.github.io', PAGE = `${APP}/fantasy-basketball-manager/`, N = 600, HOUR = 3600e3;
const CORS = { 'access-control-allow-origin': APP, 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' };
const reply = (body, status = 200) => Response.json(body, { status, headers: CORS });

identify(`fantasy-basketball-manager/1.0 (+${PAGE})`);

async function db(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${HOST}/rest/v1/${path}`, { method, body: body && JSON.stringify(body), headers: { apikey: KEY, ...(KEY.startsWith('eyJ') && { authorization: `Bearer ${KEY}` }), 'content-type': 'application/json', ...(prefer && { prefer }) } });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const secret = async name => (await db(`server_secrets?name=eq.${name}&select=value`))[0]?.value;
async function pushKeys() {
  const had = await secret('push_keys'); if (had) return had;
  await db('server_secrets?on_conflict=name', { method: 'POST', body: { name: 'push_keys', value: await newKeys() }, prefer: 'resolution=ignore-duplicates' });
  return secret('push_keys');
}

async function deliver(devices, message, ttl) {
  const keys = await pushKeys(), out = [];
  for (const d of devices) {
    const r = await send(d, message, keys, PAGE, ttl).catch(e => ({ status: 0, text: e.message })); out.push(r);
    if (r.status === 404 || r.status === 410) await db(`push_devices?endpoint=eq.${encodeURIComponent(d.endpoint)}`, { method: 'DELETE' }); // the app was removed
    else if (r.status >= 300 || !r.status) console.error('push failed', new URL(d.endpoint).host, r.status, r.text);
  }
  return out;
}

// dry: say what would be sent, without sending or saving anything.
async function checkUser(devices, now, dry = false) {
  const [d] = devices, uid = d.user_id, raw = await loadRaw({ leagueId: d.league_id, userId: d.sleeper_user_id }, { averages: false });
  const place = `user_id=eq.${uid}&league_id=eq.${d.league_id}&season=eq.${raw.season}&week=eq.${raw.week}`, rows = await db(`entries?${place}&select=key,value,changed_at`);
  const entered = merge({}, rows).entered;

  // Remember who is starting while games are about to begin, even if the app is closed.
  const soon = raw.schedule.filter(g => { const left = Date.parse(raw.tips[`${g.date}|${g.home.team}`]) - now; return left > 0 && left < 3 * HOUR; });
  if (soon.length && !dry) {
    const seen = merge(edit.lineup(entered, soon, raw.matchups.flatMap(m => m.starters || []), raw.at), rows).push.filter(r => r.key.startsWith('lineups/'));
    if (seen.length) await db('entries?on_conflict=user_id,league_id,season,week,key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: seen.map(r => ({ user_id: uid, league_id: d.league_id, season: raw.season, week: raw.week, ...r })) });
  }

  const week = buildWeek({ ...raw, expected: d.expected }, entered, raw, now), prefix = `${raw.season}w${raw.week}|`;
  if (!week.opp) return { sent: 0 };
  const log = await db(`sent_alerts?user_id=eq.${uid}&key=like.${encodeURIComponent(prefix)}*&select=key,data`), had = new Map(log.map(r => [r.key.slice(prefix.length), r.data]));
  const todo = due(week, new Set(had.keys()), d.tz, now), print = fingerprint(week);
  // A call he was already told about is checked again only when someone's injury status changes.
  const told = quiet(now, d.tz) ? [] : week.me.players.filter(p => { const t = p.held && had.get(`due|${p.id}|${p.held.gameId}`), by = p.held && deadlineOf(p); return t && by && Date.parse(by) > +now && t.print !== print; });
  const saw = dry && { today: week.dates[week.today], partial: raw.partial, tips: Object.keys(raw.tips).length, tip: Object.entries(raw.tips)[0], open: week.me.players.filter(p => p.held).map(p => [p.name, p.held.deadline]), quiet: quiet(now, d.tz) };
  if (!todo.decisions.length && !todo.outs.length && !told.length) return { sent: 0, ...(dry && { saw }) };

  if (dry) told.length = 0;
  const advice = advise(week, { n: N, seed: week.week }), of = id => advice.decisions.find(x => x.id === id), list = [];
  const key = id => `due|${id}|${week.me.players.find(p => p.id === id).held.gameId}`, until = id => Date.parse(deadlineOf(week.me.players.find(p => p.id === id)));
  if (todo.decisions.length) list.push({ keys: todo.decisions.map(id => [key(id), { call: of(id).call, print }]), message: deadlineMessage(todo.decisions.map(of), week, d.tz, now), until: Math.max(...todo.decisions.map(until)) });
  for (const id of todo.outs) { const g = week.me.players.find(p => p.id === id).games.find(g => g.state === 'next'); list.push({ keys: [[`out|${id}|${g.id}`, {}]], message: outMessage(id, week, advice, d.tz, now), until: Date.parse(g.tip) }); }
  for (const p of told) {
    const a = of(p.id), was = had.get(key(p.id)).call;
    if (a.call !== 'close' && was !== 'close' && a.call !== was) { const m = deadlineMessage([a], week, d.tz, now); list.push({ keys: [[`flip|${p.id}|${p.held.gameId}|${a.call}`, {}]], message: { ...m, title: `Changed: ${m.title}` }, until: until(p.id) }); }
    await db(`sent_alerts?user_id=eq.${uid}&key=eq.${encodeURIComponent(prefix + key(p.id))}`, { method: 'PATCH', body: { data: { call: a.call === 'close' ? was : a.call, print } } });
  }

  if (dry) return { saw, would: list.map(a => ({ ...a.message, keys: a.keys.map(k => k[0]) })) };
  let sent = 0;
  for (const a of list) {
    // Claimed first, so two overlapping runs can't both send it. If nothing could be delivered it's released and tried again.
    const claimed = await db('sent_alerts?on_conflict=user_id,key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: a.keys.map(([k, data]) => ({ user_id: uid, key: prefix + k, title: a.message.title, body: a.message.body, data })) });
    if (!claimed.length) continue;
    const results = await deliver(devices, { ...a.message, tag: a.keys[0][0], open: 'Today' }, (a.until - now) / 1000);
    if (results.some(r => r.status >= 200 && r.status < 300)) sent++;
    else for (const r of claimed) await db(`sent_alerts?user_id=eq.${uid}&key=eq.${encodeURIComponent(r.key)}`, { method: 'DELETE' });
  }
  return { sent };
}

export async function handle(req) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'not found' }, 404);
  try {
    const cron = req.headers.get('x-cron-key');
    if (cron) {
      if (cron !== await secret('cron_key')) return reply({ error: 'not allowed' }, 401);
      const { dry, at, device } = await req.json().catch(() => ({})), now = dry && at ? new Date(at) : new Date();
      const devices = dry && device ? [device] : await db('push_devices?select=*&order=seen_at.desc'), users = Map.groupBy(devices, d => d.user_id), out = [];
      for (const list of users.values()) out.push(await checkUser(list, now, !!dry).catch(e => { console.error(e); return { error: e.message }; }));
      return reply({ users: out });
    }
    // Signed in: the public key for turning alerts on, or a test alert to his own devices.
    const who = await fetch(`${HOST}/auth/v1/user`, { headers: { apikey: KEY, authorization: req.headers.get('authorization') || '' } });
    if (!who.ok) return reply({ error: 'not signed in' }, 401);
    const { id } = await who.json(), { action } = await req.json().catch(() => ({}));
    if (action === 'key') return reply({ key: (await pushKeys()).public });
    if (action === 'test') return reply({ devices: (await deliver(await db(`push_devices?select=*&user_id=eq.${id}`), { title: 'Alerts are on', body: "You'll hear from me before a lock deadline, or when a starter is ruled out.", tag: 'test', open: 'Matchup' }, 600)).map(r => r.status) });
    return reply({ error: 'unknown action' }, 400);
  } catch (e) { console.error(e); return reply({ error: 'something went wrong' }, 500); }
}
