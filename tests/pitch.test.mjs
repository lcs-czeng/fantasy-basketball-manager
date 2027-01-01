import test from 'node:test';
import assert from 'node:assert/strict';
import { pitch, nextBest } from '../js/engine/pitch.js';

const SLOTS = ['PG', 'SF', 'UTIL'], ANY = ['PG', 'SF', 'C'], now = new Date('2027-01-01T12:00Z');
// A league of three-man lineups. people: id -> [position, season average, games next week, more about him]
function league(teams, { free = { f1: [ANY, 11, 3] }, trades = null, place = { 1: 6, 2: 7 }, won = {}, cut = 6, week = 12, deadline = 18 } = {}) {
  const all = { ...Object.assign({}, ...Object.values(teams)), ...free }, players = Object.fromEntries(Object.entries(all).map(([id, [pos, avg, , more = {}]]) => [id, { id, name: id, full: `${id} ${id}`, pos: [pos].flat(), avg, gp: 30, proj: avg, share: 1, left: 30, status: null, note: null, ...more }]));
  return { me: 1, slots: SLOTS, weeks: [{ week, days: 7, games: Object.fromEntries(Object.entries(all).map(([id, p]) => [id, Array.from({ length: p[2] }, (_, i) => [i, 20])])) }], next: 12, deadline, cut, trades, players, free: Object.keys(free),
    teams: Object.entries(teams).map(([t, p]) => ({ id: +t, name: `T${t}`, ids: Object.keys(p), reserve: [], open: 0, record: '5-5', place: place[t] ?? +t, won: won[t] ?? 5 })) };
}
const mine = { a: ['PG', 30, 3], b: ['SF', 25, 3], c: ['C', 22, 3], d: [ANY, 20, 4], e: [ANY, 18, 4], low: [ANY, 10, 3] }, theirs = { S: ['SF', 32, 2], P: ['PG', 21, 3], Q: [ANY, 17, 3], R: [ANY, 15, 3], T: ['PG', 12, 3] };
const ask = (o = {}, r = {}, teams = {}) => pitch(league({ 1: mine, 2: theirs, 3: { z: ['PG', 20, 3] }, ...teams }, o), { team: 2, give: ['d', 'e'], get: ['S'], ...r }, now);
const hurt = (status, back) => ({ status, note: back ? { back } : null });

test('says which of his players would start for them, and whom they would replace', () => {
  const f = ask(); assert.deepEqual([f.starts, f.over], [['d', 'e'], ['Q']], 'S leaves his spot, Q loses his');
  const one = ask({}, { give: ['d', 'low'] }); assert.deepEqual([one.starts, one.over], [['d'], []], 'low is no better than a free agent, and Q keeps his spot');
  assert.deepEqual(ask({}, { give: ['low'] }).starts, []); assert.deepEqual(ask({}, { give: ['low'] }, { 2: { S: theirs.S, P: theirs.P } }).starts, [], 'an empty spot is no reason either, when a free agent would do');
});

test('counts only the players they can use right now', () => {
  const f = ask({}, {}, { 2: { ...theirs, S: ['SF', 32, 2, hurt('Out', '2027-01-07')] } }); assert.deepEqual([f.starts, f.over], [['d', 'e'], ['Q', 'R']]);
});

test('knows when he really has more players than he can start', () => {
  assert.equal(ask().deep, true); assert.equal(ask({}, { give: ['a'] }).deep, false, 'a starts for him'); assert.equal(ask({}, { give: ['a', 'low'] }).deep, false, 'low is no loss to a bench');
});

test('compares games next week only when each of his players has more than each of theirs', () => {
  assert.deepEqual(ask().games, { give: [['d', 4], ['e', 4]], get: [['S', 2]] }); assert.equal(ask({}, { give: ['a', 'b'], get: ['P'] }).games, null, 'three each');
  const f = ask({}, { give: ['a', 'd'], get: ['S', 'P'] }, { 2: { ...theirs, P: ['PG', 21, 4], S: ['SF', 32, 0] } }); assert.equal(f.games, null, 'P plays as often, whatever S misses');
  assert.equal(ask({ week: 13 }).games, null, 'next week could not be read');
});

const deal = (adds, drops, extra = false) => ({ at: 1, adds, drops, extra });
test('knows how often they trade, and whether that is the most', () => {
  const two = deal({ S: 2 }, { P: 2 }), other = deal({ z: 3 }, { z: 1 });
  assert.deepEqual(ask({ trades: [two, two, two, other] }).deals, { n: 3, most: true }); assert.deepEqual(ask({ trades: [two, other] }).deals, { n: 1, most: false }, 'level with others');
  assert.deepEqual(ask({ trades: [] }).deals, { n: 0, most: false }); assert.equal(ask().deals, null, 'not read yet');
});

test('remembers what they paid for him, when it is clearly more or less than this offer', () => {
  const paid = (adds, drops, r) => ask({ trades: [deal(adds, drops)] }, r).paid;
  assert.deepEqual(paid({ S: 2, a: 1, b: 1 }, { S: 1, a: 2, b: 2 }), { gave: ['a', 'b'], got: ['S'], more: true }); assert.deepEqual(paid({ S: 2, e: 1 }, { S: 1, e: 2 }), { gave: ['e'], got: ['S'], more: false });
  assert.equal(paid({ S: 2, d: 1, e: 1 }, { S: 1, d: 2, e: 2 }), null, 'about the same');
  assert.equal(paid({ S: 2, c: 2, a: 1, b: 1 }, { S: 1, c: 1, a: 2, b: 2 }).more, true, 'c came with him, so a and b were not all for S'); assert.equal(paid({ S: 2, b: 2, a: 1, d: 1 }, { S: 1, b: 1, a: 2, d: 2 }), null);
});

test('goes by the last time they traded for him, and skips trades with picks or unknown players', () => {
  const dear = deal({ S: 2, a: 1, b: 1 }, { S: 1, a: 2, b: 2 }), cheap = deal({ S: 2, e: 1 }, { S: 1, e: 2 });
  assert.equal(ask({ trades: [dear, cheap] }).paid.more, false); assert.equal(ask({ trades: [{ ...dear, extra: true }] }).paid, null); assert.equal(ask({ trades: [deal({ S: 2 }, { S: 1, gone: 2 })] }, {}, { 3: { gone: [[], 0, 0] } }).paid, null);
  assert.equal(ask({ trades: [deal({ S: 3 }, { S: 1, a: 3 })] }).paid, null, 'someone else paid that');
  assert.equal(ask({ trades: [deal({ P: 2, S: 2 }, { P: 1, S: 1, a: 2, b: 2 })] }, { get: ['P'] }).paid, null, 'that price was for S');
});

test('his hurt players who may be back soon are worth waiting for, the others are not', () => {
  const on = (d, e, S) => { const f = ask({}, {}, { 1: { ...mine, d: [ANY, 20, 4, d], e: [ANY, 18, 4, e] }, 2: { ...theirs, S: ['SF', 32, 2, S] } }); return [f.wait, f.until, f.admit, f.before, f.returns]; };
  assert.deepEqual(on(hurt('Day to day', '2027-01-02'), hurt('Out', '2027-01-04'), hurt('Out', '2027-01-07')), [['d', 'e'], '2027-01-04', [], ['S'], '2027-01-07'], 'the day both are back');
  assert.deepEqual(on(hurt('Out', '2027-03-02'), hurt('Out'), {}), [[], null, ['d', 'e'], [], null], 'months away, or nobody knows'); assert.deepEqual(on(hurt('Questionable'), {}, hurt('Day to day', '2027-01-02')), [['d'], null, [], [], null], 'no date for him, and theirs is hardly hurt');
  assert.deepEqual(on(hurt('Questionable'), hurt('Out', '2027-01-04'), {}).slice(0, 2), [['d', 'e'], null], 'one date does not speak for both');
  assert.deepEqual(on(hurt('Out', '2026-12-30'), hurt('Probable'), hurt('Suspended')), [[], null, ['d'], [], null], 'a date that has passed says nothing'); assert.deepEqual(on({}, {}, hurt('Out')), [[], null, [], ['S'], null]);
  assert.deepEqual(on({}, {}, { ...hurt('Out'), left: 0 }), [[], null, [], [], null], 'out for good'); assert.deepEqual(on({}, {}, hurt('Out', '2027-03-02')), [[], null, [], [], null], 'no hurry for someone months away');
  assert.deepEqual(ask({}, { get: ['S', 'T'] }, { 2: { ...theirs, T: ['PG', 10, 3, hurt('Out')] } }).before, [], 'a throw-in has no price to speak of');
});

test('nobody is worth waiting for past the last week of trading', () => {
  const on = (deadline, back) => { const f = ask({ deadline }, {}, { 1: { ...mine, d: [ANY, 20, 4, hurt('Day to day')], e: [ANY, 18, 4, hurt('Out', back)] } }); return [f.wait, f.admit]; };
  assert.deepEqual(on(12, '2027-01-07'), [['d', 'e'], []], 'a week is enough'); assert.deepEqual(on(12, '2027-01-12'), [['d'], ['e']]); assert.deepEqual(on(11, '2027-01-02'), [[], ['d', 'e']], 'this is the last week'); assert.deepEqual(on(null, '2027-01-12'), [['d', 'e'], []], 'no deadline');
});

test('standings matter only when they are after the same playoff spot', () => {
  assert.deepEqual(ask().close, { me: 6, them: 7, cut: 6 }); assert.equal(ask({ won: { 1: 5, 2: 7 } }).close, null, 'two games apart'); assert.equal(ask({ place: { 1: 1, 2: 2 } }).close, null, 'both are safe'); assert.equal(ask({ cut: null }).close, null);
});

test('the way out is the best trade with someone else, by projections and averages together', () => {
  const idea = (team, gain, steady) => ({ team, gain, steady, give: [], get: [] }), list = [idea(2, 9, 4.4), idea(3, 7.4, 2.5), idea(4, 7.3, 3.7), idea(2, 6, 5)];
  assert.deepEqual(nextBest(list, { team: 2, gain: 9 }), { ...list[2], better: false }); assert.deepEqual(nextBest(list, { team: 4, gain: 7.3 }), { ...list[0], better: true });
  assert.equal(nextBest(list, { team: 2, gain: 5.2 }).better, true); assert.equal(nextBest(list, { team: 2, gain: 7.1 }).better, false, 'too close to call'); assert.equal(nextBest([list[0]], { team: 2, gain: 9 }), null); assert.equal(nextBest(null, { team: 2, gain: 9 }), null);
});
