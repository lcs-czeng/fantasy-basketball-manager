import test from 'node:test';
import assert from 'node:assert/strict';
import { sleeperTotal } from '../js/engine/sleeper.js';
const g = (base, state = 'next', score) => ({ state, base, mean: score ?? base, score }), P = (id, slot, games, x = {}) => ({ id, slot, games, lock: null, ...x });

test('matches a real Sleeper lineup: locked score, otherwise the last game of the week', () => {
  const lineup = [[16.70, 16.72, 16.15], [22.84, 24.98], [19.44, 20.45, 21.54], [20.10, 20.42, 21.39], [18.61, 17.93, 18.65], [18.11, 16.78, 17.24], [27.01, 26.43, 27.87], [17.32, 16.68, 17.46], [18.26, 17.52, 18.20]];
  const side = { players: [...lineup.map((l, i) => P(`p${i}`, i, l.map(x => g(x)))), P('bench', -1, [g(22.88)])] }; side.players[0].lock = { score: 24.5 };
  assert.equal(sleeperTotal(side).total.toFixed(2), '191.83');
});
test('a finished last game counts as played, even a zero, and no games means nothing', () => {
  assert.equal(sleeperTotal({ players: [P('a', 0, [g(20), g(18, 'done', 31)]), P('b', 1, [g(18, 'done', 0)]), P('c', 2, [])] }).total, 31);
});
test('it is only sure about an opponent once every score of his is confirmed', () => {
  const played = [g(20, 'done', 40), g(22)], side = x => ({ players: [P('a', 0, played, x), P('b', 1, [g(10)])] });
  assert.deepEqual(sleeperTotal(side(), { a: { score: 40 } }), { total: 50, sure: false });
  assert.deepEqual(sleeperTotal(side({ open: true }), {}), { total: 32, sure: true });
  assert.deepEqual(sleeperTotal(side({ lock: { score: 40 } }), {}), { total: 50, sure: true });
});
