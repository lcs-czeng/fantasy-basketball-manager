import test from 'node:test';
import assert from 'node:assert/strict';
import { changes, apply, merge } from '../js/sync.js';
import { edit } from '../js/store.js';

const T = n => new Date(Date.UTC(2026, 11, 30, 12, n)).toISOString();
const lock = (score, gameId = 'g') => ({ gameId, score, slot: 1 });
const tap = (e, next, at) => apply(e, changes(e, next), at);
// A stand-in for the online table, with its rule that older changes never replace newer ones.
const table = () => { const rows = new Map(); return { rows: () => [...rows.values()], push: list => { for (const r of list) { const o = rows.get(r.key); if (!o || Date.parse(r.changed_at) > Date.parse(o.changed_at)) rows.set(r.key, r); } } }; };
const sync = (e, db) => { const m = merge(e, db.rows()); db.push(m.push); return m.entered; };

test('locks tapped on two devices both survive', () => {
  const db = table(); let phone = {}, mac = {};
  phone = tap(phone, edit.lock(phone, 'a', lock(30)), T(1)); mac = tap(mac, edit.lock(mac, 'b', lock(20)), T(2));
  phone = sync(phone, db); mac = sync(mac, db); phone = sync(phone, db);
  assert.deepEqual(phone.locks, { a: lock(30), b: lock(20) }); assert.deepEqual(mac.locks, phone.locks);
});
test('the newest change to the same player wins, whichever device syncs first', () => {
  const db = table(); let phone = tap({}, edit.lock({}, 'a', lock(30)), T(1)), mac = tap({}, edit.lock({}, 'a', lock(35, 'h')), T(5));
  mac = sync(mac, db); phone = sync(phone, db);
  assert.equal(phone.locks.a.score, 35); assert.equal(sync(mac, db).locks.a.score, 35);
});
test('an unlock reaches the other device and the lock does not come back', () => {
  const db = table(); let phone = sync(tap({}, edit.lock({}, 'a', lock(30)), T(1)), db), mac = sync({}, db);
  mac = sync(tap(mac, edit.unlock(mac, 'a'), T(2)), db); phone = sync(phone, db);
  assert.deepEqual(phone.locks, {}); assert.deepEqual(sync(mac, db).locks, {});
});
test('undo reverses only that tap, not what arrived from the other device since', () => {
  const before = {}, after = edit.lock(before, 'a', lock(30)); let e = apply(before, changes(before, after), T(1));
  e = merge(e, [{ key: 'locks/b', value: lock(20), changed_at: T(2) }]).entered;
  e = apply(e, changes(after, before), T(3));
  assert.deepEqual(e.locks, { b: lock(20) });
});
test('a tap on a device with a slow clock still beats what it replaced', () => {
  let e = merge({}, [{ key: 'locks/a', value: lock(20), changed_at: T(9) }]).entered;
  e = tap(e, edit.unlock(e, 'a'), T(3));
  const { push } = merge(e, [{ key: 'locks/a', value: lock(20), changed_at: T(9) }]);
  assert.equal(push.length, 1); assert.equal(push[0].value, null); assert.ok(Date.parse(push[0].changed_at) > Date.parse(T(9)));
});
test('locks saved before syncing existed are sent, but never replace newer ones', () => {
  const old = { locks: { a: lock(30), b: lock(10) } }, m = merge(old, [{ key: 'locks/b', value: lock(25), changed_at: T(1) }]);
  assert.deepEqual(m.push.map(r => r.key), ['locks/a']); assert.equal(m.entered.locks.b.score, 25);
});
test('two devices with different locks from before syncing end up agreeing', () => {
  const db = table(); let phone = { locks: { a: lock(30) } }, mac = { locks: { a: lock(35, 'h') } };
  phone = sync(phone, db); mac = sync(mac, db); phone = sync(phone, db); assert.deepEqual(mac.locks, phone.locks);
});
test('passed, open and benched marks travel too, including a "no"', () => {
  const db = table(); let e = {}; e = tap(e, edit.pass(e, 'a', 'g'), T(1)); e = tap(e, edit.notLocked(e, 'b', 'g'), T(2)); e = tap(e, edit.started(e, 'c', 'g', false), T(3));
  sync(e, db); const mac = sync({}, db);
  assert.deepEqual([mac.passed, mac.open, mac.started], [{ 'g|a': true }, { b: 'g' }, { 'g|c': false }]);
});
test('the lineup seen closest to tip-off is kept, without sending every refresh', () => {
  const row = { key: 'lineups/g', value: { at: T(0), ids: ['a'] }, changed_at: T(0) };
  assert.equal(merge({ lineups: { g: { at: T(5), ids: ['a'] } } }, [row]).push.length, 0);
  assert.equal(merge({ lineups: { g: { at: T(15), ids: ['a'] } } }, [row]).push.length, 1);
  assert.equal(merge({ lineups: { g: { at: T(1), ids: ['z'] } } }, [row]).push.length, 1);
  assert.deepEqual(merge({ lineups: { g: { at: '2026-12-30T11:00:00Z', ids: ['z'] } } }, [row]).entered.lineups.g.ids, ['a']);
});
test('nothing to do means nothing sent and no change', () => {
  const db = table(), e = sync(tap({}, edit.lock({}, 'a', lock(30)), T(1)), db), m = merge(e, db.rows());
  assert.equal(m.push.length, 0); assert.deepEqual(m.entered, e);
});
