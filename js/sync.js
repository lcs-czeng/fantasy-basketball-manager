// Merges what was tapped on this device with what is stored online. Each fact has its own key and time, and the newest one wins.
const TAPS = ['locks', 'open', 'started', 'passed'], OLD = '1970-01-01T00:00:00.000Z', FRESH = 10 * 60e3;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const split = key => { const i = key.indexOf('/'); return [key.slice(0, i), key.slice(i + 1)]; };
const get = (e, key) => { const [group, id] = split(key); return e[group]?.[id] ?? null; };
const set = (e, key, value) => { const [group, id] = split(key), part = { ...e[group] }; if (value == null) delete part[id]; else part[id] = value; return { ...e, [group]: part }; };
const keys = (e, groups) => groups.flatMap(g => Object.keys(e[g] || {}).map(id => `${g}/${id}`));
const time = (e, key) => key.startsWith('lineups/') ? get(e, key)?.at || OLD : e.stamps?.[key] || OLD;

export function changes(before, after) {
  const out = {};
  for (const k of new Set([...keys(before, TAPS), ...keys(after, TAPS)])) if (!same(get(before, k), get(after, k))) out[k] = get(after, k);
  return out;
}

export function apply(entered, diff, at) {
  let e = entered; const stamps = { ...entered.stamps };
  for (const [k, value] of Object.entries(diff)) { e = set(e, k, value); stamps[k] = new Date(Math.max(Date.parse(at), Date.parse(stamps[k] || OLD) + 1)).toISOString(); }
  return { ...e, stamps };
}

// rows: [{ key, value, changed_at }] as stored online. Returns the merged entries and the rows this device should send.
export function merge(entered, rows) {
  let e = entered; const stamps = { ...entered.stamps }, online = new Map(), push = [];
  for (const r of rows) {
    const [group] = split(r.key); if (group !== 'lineups' && !TAPS.includes(group)) continue;
    online.set(r.key, r);
    if (Date.parse(r.changed_at) > Date.parse(time(entered, r.key)) || time(entered, r.key) === OLD) { e = set(e, r.key, r.value); if (group !== 'lineups') stamps[r.key] = new Date(r.changed_at).toISOString(); }
  }
  e = { ...e, stamps };
  for (const k of new Set([...keys(e, [...TAPS, 'lineups']), ...Object.keys(stamps)])) {
    const r = online.get(k), value = get(e, k), ahead = Date.parse(time(e, k)) - Date.parse(r?.changed_at || OLD);
    if (!r || (ahead > 0 && (!k.startsWith('lineups/') || ahead >= FRESH || !same(value.ids, r.value?.ids)))) push.push({ key: k, value, changed_at: time(e, k) });
  }
  return { entered: e, push };
}
