// Plays out the rest of the week many times for both teams.
//
// How a team decides: every open slot has a price, the points another player could be expected to put
// there. A score is locked when what it earns above that price beats what the same player can still
// expect from his own remaining games. Spare players push the price up; with none it is zero and the
// choice is just "this score or his next games". It uses only what is known at the time.
import { eligible, bestLineup } from './rules.js';
import { sample, spread, BIAS } from './range.js';

const TOP = 60; // slot prices are searched on 0..TOP

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const curve = g => {
  const left = g.state === 'live' ? g.left ?? .5 : 1;
  return { mean: g.mean, p: g.p ?? 1, sd: spread(g.base ?? g.mean) * Math.sqrt(left), bias: BIAS * left };
};

// 31 equally likely draws, used to average over one game's possible results.
const GRID = Array.from({ length: 31 }, (_, i) => normalAt((i + .5) / 31));
function normalAt(q) { // inverse normal, Acklam's central and tail fits
  const r = Math.min(q, 1 - q);
  if (r > .02425) {
    const d = q - .5, t = d * d;
    return (((((-39.69683028665376 * t + 220.9460984245205) * t - 275.9285104469687) * t + 138.357751867269) * t - 30.66479806614716) * t + 2.506628277459239) * d /
      (((((-54.47609879822406 * t + 161.5858368580409) * t - 155.6989798598866) * t + 66.80131188771972) * t - 13.28068155288572) * t + 1);
  }
  const t = Math.sqrt(-2 * Math.log(r));
  const x = (((((-.007784894002430293 * t - .3223964580411365) * t - 2.400758277161838) * t - 2.549732539343734) * t + 4.374664141464968) * t + 2.938163982698783) /
    ((((.007784695709041462 * t + .3224671290700398) * t + 2.445134137142996) * t + 3.754408661907416) * t + 1);
  return q < .5 ? x : -x;
}

// For each day d (index d + 1, so 0 means "all remaining games") and slot price c:
// worth = points above the price he can still expect; uses = chance he ends up taking a slot.
function outlook(games, days) {
  const out = []; let worth = new Float64Array(TOP + 1), uses = new Float64Array(TOP + 1);
  for (let d = days - 1; d >= -1; d--) {
    out[d + 1] = { worth, uses };
    for (const g of games) if (g.day === d) {
      const k = curve(g), xs = GRID.map(z => Math.max(0, sample(k.mean, z, k.sd, k.bias))), w = new Float64Array(TOP + 1), u = new Float64Array(TOP + 1);
      for (let c = 0; c <= TOP; c++) {
        let ws = 0, us = 0;
        for (const x of xs) if (x - c >= worth[c]) { ws += x - c; us++; } else { ws += worth[c]; us += uses[c]; }
        w[c] = k.p * ws / xs.length + (1 - k.p) * worth[c]; u[c] = k.p * us / xs.length + (1 - k.p) * uses[c];
      }
      worth = w; uses = u;
    }
  }
  return out;
}

// Highest price at which there are still enough takers to fill the open slots.
function price(players, taken, at, open) {
  let lo = 0, hi = TOP;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1; let n = 0;
    for (let i = 0; i < players.length; i++) if (!taken[i]) n += players[i].out[at].uses[mid];
    if (n >= open) lo = mid; else hi = mid - 1;
  }
  return lo;
}
// The score this player needs right now. With no games left, anything above the price will do.
const needs = (p, at, c, lean = 0) => { const w = p.out[at].worth[c]; return c + w + (w > 0 ? lean : 0); };

export function prepare(side, { days, today }) {
  const players = side.players.map(p => {
    const ahead = p.games.filter(g => g.state !== 'done');
    return { ...p, ahead, out: outlook(ahead, days) };
  });
  // How many of his players could fill each slot. The hardest one to fill goes first.
  const slots = side.slots.map((name, i) => ({ i, name, width: players.filter(p => (p.ahead.length || p.held) && eligible(name, p.pos)).length }));
  const byDay = Array.from({ length: days }, (_, d) => players.flatMap((p, i) => p.ahead.filter(g => g.day === d).map(g => ({ i, g, ...curve(g), k: p.ahead.indexOf(g) }))).sort((a, b) => b.mean * b.p - a.mean * a.p));
  return { slots, players, byDay, days, today };
}

// The open slot with the fewest other candidates.
const narrowest = (slots, free, pos) => {
  let best = -1;
  for (const s of slots) if (free[s.i] && eligible(s.name, pos) && (best < 0 || s.width < slots[best].width)) best = s.i;
  return best;
};

function draws(prep, n, rand) {
  return prep.players.map(p => p.ahead.map(() => {
    const z = new Float32Array(n), u = new Float32Array(n);
    for (let r = 0; r < n; r++) { z[r] = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); u[r] = rand(); }
    return { z, u };
  }));
}

function play(prep, luck, n, { force = {}, lean = 0 } = {}) {
  const { slots, players, byDay, days } = prep, totals = new Float64Array(n), m = players.length;
  for (let r = 0; r < n; r++) {
    const free = slots.map(() => true), taken = new Uint8Array(m); let open = slots.length, total = 0;
    const lock = (i, x, slot) => { const s = slot ?? narrowest(slots, free, players[i].pos); if (s < 0 || !free[s]) return; free[s] = false; taken[i] = 1; open--; total += x; };
    for (let i = 0; i < m; i++) if (players[i].lock) lock(i, players[i].lock.score, players[i].lock.slot);
    const settle = (list, at) => {
      list.sort((a, b) => b.x - a.x);
      for (const { i, x } of list) {
        if (!open) return;
        if (x >= needs(players[i], at, price(players, taken, at, open), lean)) lock(i, x);
      }
    };
    const held = [];
    // force: a slot number locks him there, 'lock' leaves the slot open, 'pass' waits for his next game.
    for (let i = 0; i < m; i++) if (players[i].held && !taken[i] && typeof force[players[i].id] === 'number') lock(i, players[i].held.score, force[players[i].id]);
    for (let i = 0; i < m; i++) {
      const p = players[i]; if (!p.held || taken[i]) continue;
      if (force[p.id] === 'lock') lock(i, p.held.score, p.slot >= 0 && free[p.slot] ? p.slot : undefined);
      else if (force[p.id] !== 'pass') held.push({ i, x: p.held.score });
    }
    if (held.length) settle(held, 0);
    for (let d = 0; d < days && open; d++) {
      if (!byDay[d].length) continue;
      const seat = free.slice(), results = [];
      for (const e of byDay[d]) {
        if (taken[e.i]) continue;
        const s = narrowest(slots, seat, players[e.i].pos); if (s < 0) continue;
        seat[s] = false;
        const l = luck[e.i][e.k];
        results.push({ i: e.i, x: l.u[r] < e.p ? Math.max(0, sample(e.mean, l.z[r], e.sd, e.bias)) : 0 });
      }
      settle(results, d + 1);
    }
    // Nobody locked and no games left: his last score counts.
    if (open) for (let i = 0; i < m; i++) if (!taken[i] && players[i].held && !players[i].ahead.length && force[players[i].id] !== 'pass') lock(i, players[i].held.score);
    totals[r] = total;
  }
  return totals;
}

// A team's usual shortfall against perfect play, spread over the slots it still has open, plus the
// week-to-week noise that comes with it.
const SLIP = 14;
function slip(totals, side, rand) {
  if (side.gap == null || !side.slots.length) return totals;
  const share = 1 - side.players.filter(p => p.lock).length / side.slots.length;
  if (share > 0) for (let r = 0; r < totals.length; r++) totals[r] = Math.max(0, totals[r] + side.gap * share + SLIP * Math.sqrt(share) * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()));
  return totals;
}

const mean = a => a.reduce((t, v) => t + v, 0) / a.length;

// Reusable run: the same luck is used for every option, so differences come from the decision itself.
export function table({ me, opp, days, today, n = 4000, seed = 1 }) {
  const rand = rng(seed), a = prepare(me, { days, today }), b = prepare(opp, { days, today });
  const luckA = draws(a, n, rand), luckB = draws(b, n, rand), theirs = slip(play(b, luckB, n), opp, rand);
  return {
    opp: mean(theirs),
    // Tries playing it safer, normal and bolder afterwards, and keeps whichever wins most often.
    run(force = {}, leans = [0, -4, 4], count = n) {
      let best = null;
      for (const lean of leans) {
        const mine = slip(play(a, luckA, count, { force, lean }), me, rng(seed + 7)); let w = 0;
        for (let r = 0; r < count; r++) w += mine[r] > theirs[r] ? 1 : mine[r] === theirs[r] ? .5 : 0;
        const res = { win: w / count, me: mean(mine) };
        if (!best || res.win > best.win + .002) best = res;
      }
      return best;
    }
  };
}

export function simulate({ force, ...setup }) {
  const t = table(setup);
  return { ...t.run(force), opp: t.opp };
}

// Sleeper doesn't publish locks. For players currently in his lineup, replay the week with the same
// rule to guess which scores he has already kept.
export function estimateLocks(side, { days, today }) {
  const players = side.players.map(p => ({ ...p }));
  const view = players.map(p => ({ out: outlook(p.games.map(g => ({ ...g, state: 'next', p: g.state === 'done' ? 1 : g.p, mean: g.base ?? g.mean })), days) }));
  const taken = players.map(p => !!p.lock); let open = side.slots.length - taken.filter(Boolean).length;
  for (let d = 0; d < today; d++) {
    const list = players.flatMap((p, i) => taken[i] || p.open || p.slot < 0 ? [] : p.games.filter(g => g.day === d && g.state === 'done' && !g.dnp).map(g => ({ i, g }))).sort((a, b) => b.g.score - a.g.score);
    for (const { i, g } of list) {
      if (!open) break;
      if (g.score >= needs(view[i], d + 1, price(view, taken, d + 1, open))) { players[i].lock = { score: g.score, slot: players[i].slot, day: d, estimated: true }; players[i].held = null; taken[i] = true; open--; }
    }
  }
  return { ...side, players };
}
export { bestLineup };
