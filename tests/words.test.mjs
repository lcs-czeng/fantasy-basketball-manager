import test from 'node:test';
import assert from 'node:assert/strict';
import { reason, headline, odds, pct, age, slotMoves, slotReason } from '../js/ui/words.js';
const d = (o = {}) => ({ score: 24.5, call: 'lock', lean: 'lock', beats: .26, ahead: [{}, {}, {}], ...o });
test('reasons read as sentences', () => {
  assert.equal(headline(d(), 'Pritchard'), 'Lock Pritchard at 24.5');
  assert.equal(reason(d(), { avg: 15.4 }), "He averages 15.4. There's about a 1 in 4 chance he beats 24.5 in his 3 games left.");
  assert.equal(reason(d({ call: 'pass', lean: 'pass', beats: .95, ahead: [{}] }), { avg: 29.6 }), "He averages 29.6. It's very likely he beats 24.5 in his 1 game left.");
  assert.match(reason(d({ call: 'close', lean: 'pass' }), { avg: 20 }), /I lean pass\.$/);
  assert.match(reason(d({ ahead: [] }), { avg: 20 }), /no games left/);
});
test('extremes never claim certainty', () => { assert.equal(pct(1), 'over 99%'); assert.equal(pct(0), 'under 1%'); assert.equal(pct(.378), '38%'); assert.equal(odds(.5), 'an even chance'); });
test('age', () => { assert.equal(age('2026-12-30T10:00Z', Date.parse('2026-12-30T10:40Z')), '40 min ago'); });
test('slot advice reads as steps, with the reason', () => {
  const names = { a: 'Thompson', b: 'George', c: 'Miller', e: 'Pritchard' }, slots = ['PG', 'SF', 'UTIL'], s = o => ({ i: 0, name: 'PG', steps: [], others: 4, after: [], tie: false, cost: 0, only: false, ...o });
  assert.equal(slotMoves(s(), 'a', names, slots), 'Lock Thompson in PG, where he is now.');
  assert.equal(slotMoves(s({ steps: [{ swap: ['a', 'b'] }] }), 'a', names, slots), 'In Sleeper, swap Thompson with George. Then lock Thompson in PG.');
  assert.equal(slotMoves(s({ steps: [{ swap: ['b', 'c'] }, { move: 'a', to: 0 }], after: ['e'] }), 'a', names, slots), 'After locking Pritchard, swap George with Miller, then move Thompson to PG. Then lock Thompson in PG.');
  assert.equal(slotMoves(s({ steps: [{ bench: 'b' }, { move: 'a', to: 0 }] }), 'a', names, slots), 'In Sleeper, bench George, then move Thompson to PG. Then lock Thompson in PG.');
  assert.equal(slotReason(s({ only: true })), 'PG is the only open slot he can take.');
  assert.equal(slotReason(s({ cost: 20.3 })), 'Any other slot would cost you about 20 points.');
  assert.equal(slotReason(s({ tie: true })), 'More than one slot gives about the same odds, so there is no need to move him.');
  assert.equal(slotReason(s({ tie: true, steps: [{ swap: ['a', 'b'] }] })), 'More than one slot gives about the same odds, but only 4 of your other players could fill PG. Using it keeps the easier slots open.');
  assert.equal(slotReason(s()), 'It gives you the best odds with the players you have left.');
});
