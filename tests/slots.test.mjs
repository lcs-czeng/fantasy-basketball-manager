import test from 'node:test';
import assert from 'node:assert/strict';
import { route, options } from '../js/engine/slots.js';
import { advise } from '../js/engine/advice.js';
import { narrower } from '../js/engine/rules.js';
import { simulate } from '../js/engine/sim.js';

const next = (day, mean, p = 1) => ({ id: `g${day}`, day, state: 'next', mean, p });
const done = (day, s) => ({ id: `g${day}`, day, state: 'done', score: s, mean: s, p: 1 });
const P = (id, pos, slot, games = [next(4, 20)], extra = {}) => ({ id, pos, slot, games, lock: null, held: null, ...extra });
const held = (score, day = 1, deadline = '2026-12-31T00:00Z') => ({ held: { score, day, gameId: `g${day}`, deadline } });
const seatsOf = (slots, players) => slots.map((_, i) => players.find(p => p.slot === i)?.id ?? null);
const go = (slots, players, id, to, fixed = []) => route({ slots, players, seats: seatsOf(slots, players), fixed: new Set(fixed) }, id, to);

test('already in the right slot: nothing to move', () => {
  assert.deepEqual(go(['PG', 'G'], [P('a', ['PG'], 0)], 'a', 0).steps, []);
});
test('swaps with whoever is there when both fit', () => {
  const r = go(['SF', 'PF'], [P('a', ['SF', 'PF'], 0), P('b', ['SF', 'PF'], 1)], 'a', 1);
  assert.deepEqual(r.steps, [{ swap: ['a', 'b'] }]); assert.deepEqual(r.seats, ['b', 'a']);
});
test('moves into an empty slot', () => {
  assert.deepEqual(go(['SF', 'PF'], [P('a', ['SF', 'PF'], 0)], 'a', 1).steps, [{ move: 'a', to: 1 }]);
});
test('uses a second swap when the direct one is not allowed', () => {
  // a (PF/C) in PF wants C. b (C/PG) can't play PF, but can trade places with c first.
  const r = go(['PF', 'C', 'UTIL'], [P('a', ['PF', 'C'], 0), P('b', ['C'], 1, undefined, held(20)), P('c', ['PF', 'C'], 2)], 'a', 1);
  assert.deepEqual(r.seats[1], 'a'); assert.equal(r.steps.length, 2); assert.ok(r.seats.includes('b'), 'b keeps a starting slot');
});
test('never benches a player whose score can still be locked, and never moves a locked or playing one', () => {
  const slots = ['PF', 'C'], a = P('a', ['PF', 'C'], 0);
  assert.deepEqual(go(slots, [a, P('b', ['C'], 1)], 'a', 1).steps, [{ bench: 'b' }, { move: 'a', to: 1 }]);
  assert.equal(go(slots, [a, P('b', ['C'], 1, undefined, held(20))], 'a', 1), null);
  assert.equal(go(slots, [a, P('b', ['C'], 1)], 'a', 1, [1]), null);
  assert.equal(go(slots, [a, P('b', ['C', 'PF'], 1, [{ ...next(2, 20), state: 'live', left: .5 }])], 'a', 1), null);
});
test('offers each kind of slot once, only ones he fits', () => {
  const slots = ['PG', 'G', 'C', 'UTIL', 'UTIL'], players = [P('a', ['PG'], 3), P('b', ['PG'], 0)];
  assert.deepEqual(options({ slots, players, seats: seatsOf(slots, players), fixed: new Set() }, 'a').map(o => [o.name, o.steps.length]), [['PG', 1], ['G', 1], ['UTIL', 0]]);
});

const foes = slots => ({ slots, players: slots.map((s, i) => P(`o${i}`, ['PG', 'SG', 'SF', 'PF', 'C'], i, [next(5, 20)])) });
test('advice: takes the narrow slot so the wide one stays open for someone who needs it', () => {
  const slots = ['PG', 'UTIL'], me = { slots, players: [P('guard', ['PG'], 1, [done(1, 40), next(5, 15)], held(40)), P('big', ['C'], -1, [next(4, 25), next(6, 25)]), P('pg2', ['PG'], 0, [next(5, 6)])] };
  const a = advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 1500, seed: 1 }), d = a.decisions.find(x => x.id === 'guard');
  assert.equal(d.lean, 'lock'); assert.equal(d.slot.name, 'PG'); assert.deepEqual(d.slot.steps, [{ swap: ['guard', 'pg2'] }]);
  assert.ok(simulate({ me, opp: foes(slots), days: 7, today: 2, n: 1500, seed: 1, force: { guard: 0 } }).me > simulate({ me, opp: foes(slots), days: 7, today: 2, n: 1500, seed: 1, force: { guard: 1 } }).me + 10);
});
test('advice: two locks never get the same slot, and later swaps start from the earlier ones', () => {
  const slots = ['PG', 'G', 'UTIL'], me = { slots, players: [P('a', ['PG', 'SG'], 1, [done(1, 40), next(5, 15)], held(40, 1, '2026-12-31T00:00Z')), P('b', ['PG', 'SG'], 2, [done(1, 38), next(5, 15)], held(38, 1, '2026-12-31T01:00Z')), P('c', ['C'], -1, [next(4, 22), next(6, 22)])] };
  const a = advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 1500, seed: 1 }), got = a.decisions.map(d => d.slot.name);
  assert.deepEqual(a.decisions.map(d => d.lean), ['lock', 'lock']); assert.deepEqual([...got].sort(), ['G', 'PG']);
  assert.equal(a.starts.find(s => s.id === 'c')?.slot ?? 2, 2);
});
test('advice: no slot advice for someone who is not in the lineup now', () => {
  const slots = ['PG'], me = { slots, players: [P('a', ['PG'], -1, [done(1, 40), next(5, 15)], held(40))] };
  assert.equal(advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 200, seed: 1 }).decisions[0].slot, null);
});
test('advice: when slots are equal it says so and never asks for two swaps', () => {
  const slots = ['PG', 'SG', 'G'], all = ['PG', 'SG'], me = { slots, players: [P('a', all, 2, [done(1, 40), next(5, 15)], held(40)), P('b', ['SG'], 0), P('c', all, 1), P('d', all, -1)] };
  const s = advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 800, seed: 1 }).decisions[0].slot;
  assert.equal(s.tie, true); assert.ok(s.steps.length < 2);
});
test('advice: says what the other slots would cost when it matters', () => {
  const slots = ['C', 'UTIL'], me = { slots, players: [P('big', ['C'], 1, [done(1, 40), next(5, 15)], held(40)), P('g', ['PG'], -1, [next(4, 25)]), P('w', ['C'], 0, [next(5, 2)])] };
  const s = advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 800, seed: 1 }).decisions[0].slot;
  assert.equal(s.name, 'C'); assert.equal(s.tie, false); assert.ok(s.cost > 10, `cost ${s.cost}`);
});
test('advice: "if you lock him anyway" never points at a slot meant for a recommended lock', () => {
  const slots = ['PG', 'SG', 'UTIL'], me = { slots, players: [P('yes', ['PG', 'SG'], 0, [done(1, 45), next(5, 15)], held(45)), P('no', ['PG', 'SG'], 1, [done(1, 5), next(4, 25), next(5, 25)], held(5, 1, '2026-12-30T00:00Z')), P('w', ['SF'], 2), P('s1', ['SG'], -1), P('s2', ['SG'], -1)] };
  const by = Object.fromEntries(advise({ me, opp: foes(slots), days: 7, today: 2 }, { n: 800, seed: 1 }).decisions.map(d => [d.id, d]));
  assert.equal(by.yes.slot.name, 'PG'); assert.equal(by.no.lean, 'pass'); assert.notEqual(by.no.slot.name, 'PG');
});
test('PG is narrower than G, G than UTIL, but SF and G are unrelated', () => {
  assert.ok(narrower('PG', 'G') && narrower('G', 'UTIL') && narrower('C', 'UTIL')); assert.ok(!narrower('UTIL', 'C') && !narrower('SF', 'G') && !narrower('UTIL', 'UTIL'));
});
