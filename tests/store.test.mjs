import test from 'node:test';
import assert from 'node:assert/strict';
import { edit, store } from '../js/store.js';
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };

test('undo restores the exact earlier state', () => {
  const before = { locks: { a: { score: 20 } }, open: { b: true } }, copy = structuredClone(before);
  const after = edit.lock(before, 'b', { gameId: 'g', score: 30, slot: 1 });
  assert.deepEqual(before, copy); assert.equal(after.locks.b.score, 30); assert.equal(after.open.b, undefined);
  assert.deepEqual(edit.unlock(after, 'b').locks, before.locks);
});
test('last week\'s locks never show up in a new week or another league', () => {
  const s = { leagueId: 'L', season: '2026' }; store.saveEntered(s, 11, { locks: { a: 1 } });
  assert.deepEqual(store.entered(s, 12), {}); assert.deepEqual(store.entered({ ...s, leagueId: 'M' }, 11), {}); assert.deepEqual(store.entered({ ...s, season: '2027' }, 11), {});
});
test('saved lineups stop updating once a game starts', () => {
  let e = edit.lineup({}, [{ game_id: 'g', status: 'pre_game' }], ['a'], '1'); e = edit.lineup(e, [{ game_id: 'g', status: 'in_game' }], ['z'], '2');
  assert.deepEqual(e.lineups.g.ids, ['a']);
});
