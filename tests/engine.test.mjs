import test from 'node:test';
import assert from 'node:assert/strict';
import { score, eligible, bestLineup } from '../js/engine/rules.js';
import { chanceAbove, sample, spread } from '../js/engine/range.js';
import { simulate } from '../js/engine/sim.js';
import { advise } from '../js/engine/advice.js';
import { shortfall } from '../js/engine/history.js';

const scoring = { ast: 1, blk: 2, bonus_pt_40p: 2, bonus_pt_50p: 2, dd: 1, ff: -2, pts: .5, reb: 1, stl: 2, td: 2, tf: -2, to: -1, tpm: .5 };
const SLOTS = ['PG', 'SG', 'G', 'SF', 'PF', 'F', 'C', 'UTIL', 'UTIL'];
const next = (day, mean, p = 1) => ({ id: `g${day}`, day, state: 'next', mean, p });
const done = (day, s) => ({ id: `g${day}`, day, state: 'done', score: s, mean: s, p: 1 });
const P = (id, pos, slot, games, extra = {}) => ({ id, pos, slot, games, lock: null, held: null, ...extra });
const POS = [['PG'], ['SG'], ['PG', 'SG'], ['SF'], ['PF'], ['SF', 'PF'], ['C'], ['C'], ['PG']];
const team = (games, extra = () => ({})) => ({ slots: SLOTS, players: POS.map((pos, i) => P(`p${i}`, pos, i, games(i), extra(i))) });
const locked = scores => ({ slots: SLOTS, players: POS.map((pos, i) => P(`o${i}`, pos, i, [done(0, scores[i])], { lock: { score: scores[i], slot: i } })) });

test('scores a real stat line with league scoring', () => {
  assert.equal(score({ ast: 5, pts: 28, reb: 3, stl: 1, to: 3, tpm: 7 }, scoring), 24.5);
  assert.equal(score({}, scoring), 0);
});

test('slot eligibility', () => {
  assert.ok(eligible('UTIL', ['C'])); assert.ok(eligible('G', ['PG'])); assert.ok(eligible('G', ['SG'])); assert.ok(eligible('F', ['PF']));
  assert.ok(!eligible('G', ['SF'])); assert.ok(!eligible('C', ['PF']));
});

test('best lineup moves a flexible player to make room for a narrow one', () => {
  const m = bestLineup([{ id: 'flex', pos: ['PG', 'SG'], value: 30 }, { id: 'pg', pos: ['PG'], value: 20 }], [{ i: 0, name: 'PG' }, { i: 1, name: 'SG' }]);
  assert.equal(m.get(0), 'pg'); assert.equal(m.get(1), 'flex');
});

test('best lineup drops the weakest player when slots run out', () => {
  const m = bestLineup([{ id: 'a', pos: ['C'], value: 10 }, { id: 'b', pos: ['C'], value: 20 }], [{ i: 6, name: 'C' }]);
  assert.deepEqual([...m], [[6, 'b']]);
});

test('sampling matches the stated chances', () => {
  let z = [], n = 20000, hit = 0; // even grid of normal quantiles through Box-Muller on a lattice
  for (let i = 0; i < n; i++) { const u = (i + .5) / n, v = (i * .6180339887) % 1; z.push(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)); }
  for (const q of z) if (sample(20, q) > 27) hit++;
  assert.ok(Math.abs(hit / n - chanceAbove(27, 20)) < .01);
  assert.ok(chanceAbove(-50, 20) > .999); assert.ok(spread(20) > 7 && spread(20) < 7.2);
});

test('same seed, same answer', () => {
  const a = { me: team(() => [next(1, 20)]), opp: team(() => [next(1, 20)]), days: 7, today: 1, n: 500, seed: 3 };
  assert.deepEqual(simulate(a), simulate(a));
});

test('locked scores count exactly, and a finished week is certain', () => {
  const r = simulate({ me: locked([20, 20, 20, 20, 20, 20, 20, 20, 20]), opp: locked([10, 10, 10, 10, 10, 10, 10, 10, 10]), days: 7, today: 6, n: 50, seed: 1 });
  assert.equal(r.me, 180); assert.equal(r.opp, 90); assert.equal(r.win, 1);
});

test('no lock and no games left: the last score counts by itself', () => {
  const me = team(i => [done(5, 15)], () => ({ held: { score: 15, day: 5 } }));
  const r = simulate({ me, opp: locked(Array(9).fill(10)), days: 7, today: 6, n: 20, seed: 1 });
  assert.equal(r.me, 135);
});

test('locking a huge score beats passing on it', () => {
  const me = team(i => i ? [next(3, 18)] : [done(1, 45), next(3, 18)], i => i ? {} : { held: { score: 45, day: 1 } });
  const opp = team(() => [next(3, 20)]);
  const base = { me, opp, days: 7, today: 2, n: 2000, seed: 5 };
  assert.ok(simulate({ ...base, force: { p0: 'lock' } }).win > simulate({ ...base, force: { p0: 'pass' } }).win + .1);
});

test('far behind on the last day, passing an average score can be right', () => {
  const me = locked([20, 20, 20, 20, 20, 20, 20, 20, 0]);
  me.players[8] = P('p8', ['PG'], 8, [done(4, 24), next(6, 23)], { held: { score: 24, day: 4 } });
  const base = { me, opp: locked([20, 20, 20, 20, 20, 20, 20, 20, 33]), days: 7, today: 6, n: 4000, seed: 2 };
  assert.equal(simulate({ ...base, force: { p8: 'lock' } }).win, 0);
  assert.ok(simulate({ ...base, force: { p8: 'pass' } }).win > .05);
});

test('ahead on the last day, the same score should be locked', () => {
  const me = locked([20, 20, 20, 20, 20, 20, 20, 20, 0]);
  me.players[8] = P('p8', ['PG'], 8, [done(4, 24), next(6, 23)], { held: { score: 24, day: 4 } });
  const base = { me, opp: locked([20, 20, 20, 20, 20, 20, 20, 20, 20]), days: 7, today: 6, n: 4000, seed: 2 };
  assert.equal(simulate({ ...base, force: { p8: 'lock' } }).win, 1);
  assert.ok(simulate({ ...base, force: { p8: 'pass' } }).win < .8);
});

test('a player ruled out adds nothing', () => {
  const me = team(() => [next(3, 20, 0)]);
  assert.equal(simulate({ me, opp: locked(Array(9).fill(1)), days: 7, today: 2, n: 100, seed: 1 }).me, 0);
});

test('the hardest slot to fill is filled first, so none is left empty', () => {
  const me = { slots: ['PF', 'C'], players: [P('big', ['C', 'PF'], 1, [next(3, 30)]), P('wing', ['PF', 'SF'], 0, [next(3, 20), next(5, 20)])] };
  const r = simulate({ me, opp: { slots: [], players: [] }, days: 7, today: 2, n: 1500, seed: 1 });
  assert.ok(r.me > 48, `got ${r.me}`);
});

test('extra games are worth more than fewer', () => {
  const opp = team(() => [next(3, 20)]);
  const one = simulate({ me: team(() => [next(3, 20)]), opp, days: 7, today: 2, n: 1500, seed: 1 });
  const three = simulate({ me: team(() => [next(3, 20), next(4, 20), next(6, 20)]), opp, days: 7, today: 2, n: 1500, seed: 1 });
  assert.ok(three.me > one.me + 25);
});

test('opponent: only locks that were entered count as locked, and an open score can still be kept', () => {
  const me = locked(Array(9).fill(20)), side = x => team(i => i ? [next(5, 18)] : [done(0, 42), next(4, 18)], i => i ? {} : x), week = opp => ({ me, opp, days: 7, today: 2 });
  const total = x => advise(week(side(x)), { n: 1500, seed: 1 });
  assert.equal(total({}).oppLocks, undefined);
  const nothing = total({}).opp, entered = total({ lock: { score: 42, slot: 0 } }).opp, canKeep = total({ held: { score: 42, day: 0 } }).opp;
  assert.ok(entered > nothing + 18, `${entered} ${nothing}`); assert.ok(Math.abs(canKeep - entered) < 1);
});

test('advice: lock, pass, and today\'s starters', () => {
  const me = team(i => i === 0 ? [done(1, 41), next(2, 18), next(5, 18)] : i === 1 ? [done(1, 7), next(2, 22), next(5, 22)] : [next(2, 18 + i), next(5, 18)],
    i => i === 0 ? { held: { score: 41, day: 1, deadline: '2026-12-31T01:00Z' } } : i === 1 ? { held: { score: 7, day: 1, deadline: '2026-12-31T00:00Z' } } : {});
  me.players.push(P('bench', ['PG'], -1, [next(2, 30)]));
  const a = advise({ me, opp: team(() => [next(2, 20), next(5, 20)]), days: 7, today: 2 }, { n: 1500, seed: 4 });
  const call = Object.fromEntries(a.decisions.map(d => [d.id, d.call]));
  assert.equal(call.p0, 'lock'); assert.equal(call.p1, 'pass');
  assert.ok(a.decisions[0].deadline < a.decisions[1].deadline, 'soonest deadline first');
  assert.ok(a.win > 0 && a.win < 1);
  const starting = a.starts.map(s => s.id);
  assert.ok(starting.includes('bench')); assert.ok(!starting.includes('p0'), 'a player about to be locked does not need a slot');
});

test('an opponent who usually falls short is easier to beat, and only on slots still open', () => {
  const me = team(() => [next(3, 20)]), opp = team(() => [next(3, 20)]);
  const base = { me, days: 7, today: 2, n: 2000, seed: 9 };
  assert.ok(simulate({ ...base, opp: { ...opp, gap: -25 } }).win > simulate({ ...base, opp }).win + .2);
  assert.equal(simulate({ ...base, opp: { ...locked(Array(9).fill(20)), gap: -25 } }).opp, 180);
});

test('shortfall leans on the league average until there is history', () => {
  assert.equal(shortfall({}, 1, 0), -22);
  const h = {}; for (let w = 1; w <= 10; w++) h[w] = { 1: 235, 2: 235 };
  assert.equal(shortfall(h, 1, 2350), -7.3); assert.equal(shortfall(h, 2, 1750), -47.3);
  assert.equal(shortfall(h, 99, 2000), -22);
});
