import test from 'node:test';
import assert from 'node:assert/strict';
import { quiet, sendAt, due, deadlineMessage, outMessage, fingerprint } from '../supabase/functions/alerts/plan.js';
const SH = 'Asia/Shanghai', TO = 'America/Toronto', at = s => new Date(s), iso = d => d.toISOString().slice(0, 16);

test('quiet hours follow the phone\'s time zone', () => {
  assert.equal(quiet(at('2026-12-30T15:00Z'), SH), true); assert.equal(quiet(at('2026-12-30T14:59Z'), SH), false); // 11 pm, 10:59 pm
  assert.equal(quiet(at('2026-12-31T00:00Z'), SH), false); assert.equal(quiet(at('2026-12-30T23:59Z'), SH), true); // 8 am, 7:59 am
  assert.equal(quiet(at('2026-12-30T15:00Z'), TO), false);
});
test('a deadline alert goes out 2 hours before, or at 9 pm the evening before if that is in quiet hours', () => {
  assert.equal(iso(sendAt('2026-12-31T00:30Z', TO)), '2026-12-30T22:30'); // 7:30 pm game
  assert.equal(iso(sendAt('2026-12-31T01:00Z', SH)), '2026-12-30T13:00'); // 9 am in China, so 9 pm the evening before
  assert.equal(iso(sendAt('2026-12-31T03:00Z', SH)), '2026-12-31T01:00'); // 11 am, so 9 am
  assert.equal(iso(sendAt('2026-12-30T17:00Z', SH)), '2026-12-30T13:00'); // 1 am, 11 pm is quiet
});
const P = (id, x = {}) => ({ id, name: id, full: `Mr ${id}`, slot: 0, lock: null, held: null, passed: false, status: null, last: null, games: [], ...x });
const held = (deadline, gameId = 'g1') => ({ held: { score: 26.5, gameId, deadline, before: 'g2' } });
const wk = (...players) => ({ today: 2, me: { slots: ['PG'], players }, opp: { players: [] } });
test('only open decisions whose time has come, once each', () => {
  const w = wk(P('a', held('2026-12-31T00:30:00Z')), P('b', held('2026-12-31T03:30:00Z')), P('c', { lock: { score: 1 } })), ids = (now, sent = []) => due(w, new Set(sent), TO, at(now)).decisions;
  assert.deepEqual(ids('2026-12-30T21:00Z'), []); assert.deepEqual(ids('2026-12-30T22:30Z'), ['a']);
  assert.deepEqual(ids('2026-12-30T22:40Z', ['due|a|g1']), []); assert.deepEqual(ids('2026-12-31T00:31Z'), [], 'too late to act');
});
test('decisions due within half an hour of each other share one alert', () => {
  const w = wk(P('a', held('2026-12-31T00:30:00Z')), P('b', held('2026-12-31T01:00:00Z')));
  assert.deepEqual(due(w, new Set(), TO, at('2026-12-30T22:30Z')).decisions, ['a', 'b']);
});
test('nothing is sent in quiet hours, and a late score is sent at 8 am', () => {
  const w = wk(P('a', held('2026-12-31T01:00:00Z')));
  assert.deepEqual(due(w, new Set(), SH, at('2026-12-30T18:00Z')).decisions, []); assert.deepEqual(due(w, new Set(), SH, at('2026-12-31T00:00Z')).decisions, ['a']);
});
test('without a tip-off time the alert still comes, based on noon Eastern', () => {
  const w = wk(P('a', { ...held(null), games: [{ id: 'g2', date: '2026-12-31', state: 'next' }] }));
  assert.deepEqual(due(w, new Set(), TO, at('2026-12-31T14:59Z')).decisions, []); assert.deepEqual(due(w, new Set(), TO, at('2026-12-31T15:00Z')).decisions, ['a']);
});
test('a starter ruled out within a day of his game', () => {
  const g = { id: 'g2', day: 2, date: '2026-12-30', state: 'next', tip: '2026-12-31T00:30:00Z' }, outs = (x, now = '2026-12-30T16:00Z', sent = []) => due(wk(P('a', { status: 'Out', games: [g], ...x })), new Set(sent), TO, at(now)).outs;
  assert.deepEqual(outs({}), ['a']); assert.deepEqual(outs({ status: 'Doubtful' }), ['a']);
  for (const x of [{ status: 'Questionable' }, { status: null }, { slot: -1 }, { lock: { score: 9 } }]) assert.deepEqual(outs(x), []);
  assert.deepEqual(outs({}, '2026-12-29T16:00Z'), [], 'more than a day away'); assert.deepEqual(outs({}, undefined, ['out|a|g2']), []); assert.deepEqual(outs({}, '2026-12-30T06:00Z'), [], 'quiet hours');
});
const D = (id, o = {}) => ({ id, score: 26.5, call: 'lock', lean: 'lock', lock: { win: .39 }, pass: { win: .36 }, slot: { i: 0, name: 'PG', steps: [], after: [] }, ...o });
test('messages say what to do and by when, in local time', () => {
  const w = wk(P('Maxey', held('2026-12-31T02:00:00Z')), P('Thompson', held('2026-12-31T03:00:00Z'))), now = at('2026-12-30T13:00Z');
  assert.deepEqual(deadlineMessage([D('Maxey')], w, SH, now), { title: 'Lock Maxey at 26.5 in PG', body: 'Decide before 10:00 AM tomorrow. 39% to win if you lock, 36% if you pass.' });
  assert.equal(deadlineMessage([D('Maxey', { slot: { i: 0, name: 'PG', steps: [{ swap: ['Maxey', 'Thompson'] }], after: [] } })], w, SH, at('2026-12-31T00:30Z')).body, 'Decide before 10:00 AM. 39% to win if you lock, 36% if you pass. In Sleeper, swap Maxey with Thompson. Then lock Maxey in PG.');
  assert.deepEqual(deadlineMessage([D('Maxey', { call: 'close', lean: 'pass' }), D('Thompson', { call: 'pass', lean: 'pass' })], w, SH, now), { title: '2 lock decisions due', body: "Maxey at 26.5 is close (before 10:00 AM tomorrow)\nPass on Thompson's 26.5 (before 11:00 AM tomorrow)" });
});
test('ruled-out message names the swap and a score he can still lock', () => {
  const g = { id: 'g2', day: 2, state: 'next', tip: '2026-12-31T00:30:00Z', mean: 1 }, w = wk(P('George', { status: 'Out', games: [g], passed: true, last: { score: 22.5 } }), P('Murphy', { slot: -1, games: [{ ...g, mean: 19.4 }] })), now = at('2026-12-30T16:00Z');
  assert.deepEqual(outMessage('George', w, { starts: [{ id: 'Murphy', slot: 0 }] }, TO, now), { title: 'Mr George is out', body: 'He\'s in your lineup for 7:30 PM. Start Murphy instead (19 projected). You can still lock his 22.5 before then.' });
  assert.equal(outMessage('George', { ...w, me: { ...w.me, players: [P('George', { status: 'Doubtful', games: [g] })] } }, { starts: [] }, TO, now).body, 'He\'s in your lineup for 7:30 PM. Nobody better is free that day.');
});
test('the fingerprint changes only when someone\'s status does', () => {
  const a = wk(P('x')), b = wk(P('x', { status: 'Out' })); assert.equal(fingerprint(a), fingerprint(wk(P('x')))); assert.notEqual(fingerprint(a), fingerprint(b));
});
