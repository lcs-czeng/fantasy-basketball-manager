// What a trade does to both teams over the weeks left, and which trades help him most.
//
// A player can be seen two ways: 'proj' is Sleeper's projection for each coming game, 'avg' his season average in the same
// games. Gains use projections, which have predicted this season better. Other managers mostly trade on averages, so that
// decides what looks fair to them.
import { prepare, expected } from './sim.js';
import { ENOUGH, isOut } from './rules.js';

const PLAYS = .85;  // healthy players have played about 85% of their team's games over the next six weeks
const P = 61;       // slot prices 0 to 60, as in sim.js
const SHORT = 1;    // an offer may look this much short to them: real trades in this league were about 2 apart
const WORTH = 2;    // what a player has to look like to them before adding him says anything

const mean = a => a.length ? a.reduce((t, x) => t + x, 0) / a.length : 0;
const team = (m, id) => m.teams.find(t => t.id === id);
export const known = p => p.gp >= ENOUGH ? p.avg : p.proj; // what other managers see
const inWeek = (m, id, view, k) => ({ id, pos: m.players[id].pos, slot: -1, lock: null, held: null,
  games: (m.weeks[k].games[id] || []).filter(g => g[1] > 1).map(([day, points], i) => ({ id: `${k}.${i}`, day, state: 'next', mean: view === 'avg' ? known(m.players[id]) : points, p: PLAYS })) });

// What a good free agent averages.
export function level(league) {
  const averages = league.free.map(id => league.players[id]).filter(p => p.gp >= ENOUGH).map(p => p.avg).sort((a, b) => b - a).slice(0, 5);
  return averages.length ? averages[averages.length >> 1] : 0;
}

// Gets a league ready for the questions below.
export function market(league) {
  const m = { ...league, level: level(league), curves: {}, done: new Map() };
  for (const view of ['proj', 'avg']) {
    const c = m.curves[view] = Object.fromEntries(Object.keys(m.players).map(id => [id, new Float64Array(m.weeks.length * P)]));
    m.weeks.forEach((w, k) => { for (const p of prepare({ slots: [], players: Object.keys(m.players).map(id => inWeek(m, id, view, k)) }, { days: w.days, today: 0 }).players) c[p.id].set(p.out[0].worth, k * P); });
  }
  return m;
}

// Expected points per week, played out with the Lock-In engine.
export function strength(m, ids, { view = 'proj', n = 400 } = {}) {
  const sorted = [...ids].sort(), key = `${view}|${n}|${sorted}`, had = m.done.get(key); if (had) return had;
  const totals = m.weeks.map((w, k) => expected({ slots: m.slots, players: sorted.map(id => inWeek(m, id, view, k)).filter(p => p.games.length) }, { days: w.days, n, seed: w.week }));
  const late = k => m.playoffs != null && m.weeks[k].week >= m.playoffs, out = { all: mean(totals), regular: mean(totals.filter((_, k) => !late(k))), playoffs: mean(totals.filter((_, k) => late(k))) };
  m.done.set(key, out); return out;
}

// The fast estimate. At the right price for a lineup spot, a team is worth its spots plus what each player brings above that
// price. It runs high and likes depth too much, so it only chooses which trades get played out.
const sum = (m, ids, view = 'proj') => { const s = new Float64Array(m.weeks.length * P); for (const id of ids) { const c = m.curves[view][id]; for (let i = 0; i < s.length; i++) s[i] += c[i]; } return s; };
function estimate(m, s, minus = [], plus = [], start = null, view = 'proj') {
  const N = m.slots.length, out = minus.map(id => m.curves[view][id]), inn = plus.map(id => m.curves[view][id]), prices = []; let total = 0;
  for (let k = 0; k < m.weeks.length; k++) {
    const at = k * P, f = c => { let v = N * c + s[at + c]; for (const a of out) v -= a[at + c]; for (const a of inn) v += a[at + c]; return v; };
    let c = start ? start[k] : P >> 1, v = f(c), u; // one low point, so walk downhill
    if (c < P - 1 && (u = f(c + 1)) < v) { do { v = u; c++; } while (c < P - 1 && (u = f(c + 1)) < v); } else while (c > 0 && (u = f(c - 1)) < v) { v = u; c--; }
    prices.push(c); total += v;
  }
  return { value: total / (m.weeks.length || 1), prices };
}

// The roster after a trade. If it's too full, the least useful player goes: never one he keeps, and one just arriving only if nobody else is left.
export function settle(m, teamId, out, inn, keep = new Set()) {
  const t = team(m, teamId), drop = []; let ids = [...t.ids.filter(id => !out.includes(id)), ...inn];
  const room = () => m.limit - ids.filter(id => !t.reserve.includes(id)).length;
  while (room() < Math.min(0, t.open)) {
    const s = sum(m, ids), any = ids.filter(id => !t.reserve.includes(id) && !keep.has(id)), here = any.filter(id => !inn.includes(id)), can = here.length ? here : any; if (!can.length) break;
    const [worst] = can.map(id => [id, estimate(m, s, [id]).value]).reduce((a, b) => b[1] > a[1] ? b : a);
    drop.push(worst); ids = ids.filter(id => id !== worst);
  }
  return { ids, drop, open: Math.max(0, room()) };
}

// How a trade looks to the side giving `given` for `got`: season averages above a free agent's, less for a long injury.
export const look = (m, id) => { const p = m.players[id]; return p.share * Math.max(0, known(p) - m.level); };
export const edge = (m, given, got) => Math.round(10 * (got.reduce((t, id) => t + look(m, id), 0) - given.reduce((t, id) => t + look(m, id), 0))) / 10;

// The free agent who would help most in an open spot.
function pickup(m, ids, n) {
  const s = sum(m, ids), now = strength(m, ids, { n }).all, best = m.free.filter(id => !ids.includes(id)).map(id => [id, estimate(m, s, [], [id]).value]).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id]) => ({ id, gain: strength(m, [...ids, id], { n }).all - now })).sort((a, b) => b.gain - a.gain)[0];
  return best?.gain >= .25 ? best : null;
}

// trade: { team, give, get }, seen from his side. gain: points per week by projection. steady: the same if everyone keeps his average.
export function check(m, { team: id, give, get }, { n = 600, keep = [], spot = true } = {}) {
  const me = team(m, m.me), them = team(m, id), a = settle(m, m.me, give, get, new Set(keep)), b = settle(m, id, get, give), few = Math.ceil(n / 2);
  const was = strength(m, me.ids, { n }), now = strength(m, a.ids, { n }), flat = ids => strength(m, ids, { view: 'avg', n: few }).all, theirs = ids => strength(m, ids, { n: few }).all;
  return { team: id, give, get, gain: now.all - was.all, regular: now.regular - was.regular, playoffs: now.playoffs - was.playoffs, steady: flat(a.ids) - flat(me.ids), theirs: theirs(b.ids) - theirs(them.ids),
    edge: edge(m, get, give), drop: a.drop, theirDrop: b.drop, open: a.open, pickup: spot && a.open && give.length > get.length ? pickup(m, a.ids, few) : null };
}

const groups = ids => [...ids.map(id => [id]), ...ids.flatMap((a, i) => ids.slice(i + 1).map(b => [a, b]))];
const shape = t => `${t.team}|${t.give.length}-${t.get.length}`, EACH = .4; // points a week that one more player in the deal has to add
export const CLOSE = .3; // points a week the engine can't tell apart
// The best few per key, in order.
const top = (list, key, most) => { const n = new Map(); return list.filter(t => { const k = key(t), c = n.get(k) || 0; n.set(k, c + 1); return c < most; }); };

// Every trade of up to two players a side that looks about even or better to the other manager, one per star he'd get. The estimate
// picks the likeliest of each shape, because it misjudges shapes differently, then the engine plays them out: briefly for all,
// longer for the best. The one that helps most whether projections or averages turn out right is always there, marked safest.
export async function find(m, { keep = [], limit = 12, perTeam = 3, least = 1, n = 600, pause = async () => {}, onStep = () => {} } = {}) {
  if (!m.weeks.length) return [];
  const me = team(m, m.me), held = new Set(keep), useful = ids => ids.filter(id => m.players[id].left > 0), seen = ids => ids.map(g => ({ g, look: g.reduce((t, id) => t + look(m, id), 0) })), star = t => t.get.reduce((a, b) => m.players[b].proj > m.players[a].proj ? b : a), worth = t => t.gain - EACH * (t.give.length + t.get.length);
  const offers = seen(groups(useful(me.ids).filter(id => !held.has(id)))), s = sum(m, me.ids), now = estimate(m, s), s2 = sum(m, me.ids, 'avg'), now2 = estimate(m, s2, [], [], null, 'avg'); let list = [];
  const sure = t => Math.min(t.gain, t.steady), by = f => (a, b) => f(b) - f(a), gainOf = t => t.gain;
  for (const t of m.teams) if (t !== me) {
    await pause(); const found = [];
    for (const get of seen(groups(useful(t.ids)))) for (const give of offers) {
      if (give.look < get.look - SHORT) continue;
      const gain = estimate(m, s, give.g, get.g, now.prices).value - now.value; if (gain >= least) found.push({ team: t.id, give: give.g, get: get.g, gain, steady: estimate(m, s2, give.g, get.g, now2.prices, 'avg').value - now2.value });
    }
    list.push(...new Set([...top(top(found.sort(by(gainOf)), t => `${star(t)}|${shape(t)}`, 1), shape, 4), ...top(found.sort(by(sure)), star, 1).slice(0, 2)]));
  }
  const final = Math.min(list.length, limit + 6), of = list.length + final; let done = 0;
  for (const t of list) { await pause(); t.gain = strength(m, settle(m, m.me, t.give, t.get, held).ids, { n: 100 }).all - strength(m, me.ids, { n: 100 }).all; onStep(++done, of); }
  const safe = top([...list].sort(by(sure)), star, 1).slice(0, 4);
  list = [...new Set([...safe, ...top(top(list.sort(by(worth)), star, 1), t => t.team, perTeam + 1)])].slice(0, final);
  for (let i = 0; i < list.length; i++) { await pause(); list[i] = check(m, list[i], { n, keep, spot: false }); onStep(++done, of); }
  onStep(of, of);
  list = top(list.filter(t => t.gain >= least).sort(by(worth)), star, 1).sort(by(gainOf));
  const firm = list.filter(t => sure(t) >= least), [safest] = firm.filter(t => sure(t) > Math.max(...firm.map(sure)) - CLOSE).sort(by(gainOf)), picked = top(list, t => t.team, perTeam).slice(0, limit);
  if (safest) { safest.safest = true; if (!picked.includes(safest)) picked.push(safest); }
  return picked.sort(by(gainOf));
}

// Other offers for the same players, for when the first is turned down: someone to add, or someone else in place of each player he
// offered. Each looks fair to them, leaves out anyone hurt and still adds a point a week. The estimate picks three, the engine one.
export function backups(m, { team: id, give, get }, { keep = [], n = 600, least = 1 } = {}) {
  const me = team(m, m.me), held = new Set(keep), s = sum(m, me.ids), rest = me.ids.filter(x => !give.includes(x) && !held.has(x) && !isOut(m.players[x])), fair = Math.max(-SHORT, edge(m, get, give) - SHORT);
  const best = list => {
    const [pick] = list.filter(t => edge(m, get, t.give) >= fair).map(t => ({ ...t, v: estimate(m, s, t.give, get).value })).sort((a, b) => b.v - a.v).slice(0, 3).map(t => ({ ...t, v: strength(m, settle(m, m.me, t.give, get, held).ids, { n: 100 }).all })).sort((a, b) => b.v - a.v);
    const r = pick && check(m, { team: id, give: pick.give, get }, { n, keep, spot: false }); return r?.gain >= least ? [{ ...r, kind: pick.kind, player: pick.player, out: pick.out }] : [];
  };
  return [...best(rest.filter(x => look(m, x) >= WORTH).map(x => ({ kind: 'more', player: x, give: [...give, x] }))),
    ...give.flatMap(out => best(rest.map(x => ({ kind: 'instead', out, player: x, give: give.map(y => y === out ? x : y) })))).sort((a, b) => b.gain - a.gain)];
}

// The same trade if these players miss the next few weeks as well, because a return date is only a guess.
export function later(m, trade, ids, { weeks = 4, ...how } = {}) {
  const out = Object.fromEntries(ids.map(id => [id, []])), done = new Map([...m.done].filter(([key]) => !ids.some(id => key.includes(id)))); // what doesn't involve them stays worked out
  return check({ ...m, done, weeks: m.weeks.map((w, k) => k < weeks ? { ...w, games: { ...w.games, ...out } } : w) }, trade, { ...how, spot: false });
}
