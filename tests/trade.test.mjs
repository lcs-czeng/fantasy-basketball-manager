import test from 'node:test';
import assert from 'node:assert/strict';
import { expected } from '../js/engine/sim.js';
import { market, strength, settle, edge, check, find, backups, later } from '../js/engine/trade.js';

const SLOTS = ['PG', 'SF', 'C', 'UTIL'], ANY = ['PG', 'SF', 'C'];
// A small league: 3 weeks (the last one is a playoff week), 4 lineup spots, 2 on the bench. Each player has 3 games a week.
// people: id -> [position, season average, projection, games played, share of games he'll play]
function league(teams, { free = {}, weeks = 3, limit = 6, reserve = {} } = {}) {
  const players = {}, all = { ...Object.assign({}, ...Object.values(teams)), ...free };
  for (const [id, [pos, avg, proj, gp = 30, share = 1]] of Object.entries(all)) players[id] = { id, name: id, pos: [pos].flat(), avg, gp, proj, share, left: weeks * 3 * share };
  const list = Array.from({ length: weeks }, (_, k) => ({ week: 12 + k, days: 7, games: Object.fromEntries(Object.entries(all).filter(([, p]) => p[2] > 1 && k >= weeks * (1 - (p[4] ?? 1))).map(([id, p], i) => [id, [0, 2, 4].map(d => [(d + i) % 7, p[2]])])) }));
  return { me: 1, slots: SLOTS, limit, weeks: list, playoffs: 12 + weeks - 1, players, free: Object.keys(free), teams: Object.entries(teams).map(([t, p]) => ({ id: +t, name: `T${t}`, ids: Object.keys(p), reserve: reserve[t] || [], open: limit - Object.keys(p).length + (reserve[t] || []).length })) };
}
const mine = { pg: ['PG', 20, 20], sf: ['SF', 20, 20], c: ['C', 20, 20], flat: [ANY, 18, 9], mid: [ANY, 15, 15], low: [ANY, 11, 11] };
const theirs = { PG: ['PG', 20, 20], SF: ['SF', 20, 20], C: ['C', 20, 20], gem: [ANY, 17, 26], Mid: [ANY, 15, 15], Low: [ANY, 11, 11] };
const FREE = { f1: [ANY, 11, 11], f2: [ANY, 11, 10], f3: [ANY, 11, 10] };
const base = () => market(league({ 1: mine, 2: theirs }, { free: FREE })), ids = m => m.teams[0].ids;

test('a team total does not depend on the order its players are listed in', () => {
  const p = (id, mean) => ({ id, pos: ['PG'], slot: -1, lock: null, held: null, games: [{ id: 'g', day: 1, state: 'next', mean, p: 1 }, { id: 'h', day: 3, state: 'next', mean, p: 1 }] });
  const a = expected({ slots: ['PG', 'UTIL'], players: [p('a', 20), p('b', 15), p('c', 12)] }, { days: 7, n: 200, seed: 3 }), b = expected({ slots: ['PG', 'UTIL'], players: [p('c', 12), p('a', 20), p('b', 15)] }, { days: 7, n: 200, seed: 3 });
  assert.equal(a, b); assert.ok(a > 35 && a < 60, `${a}`);
});

test('strength covers all weeks, and the playoff weeks on their own', () => {
  const m = market(league({ 1: mine, 2: theirs })); m.weeks[2].games = {}; const s = strength(m, ids(m), { n: 100 });
  assert.equal(s.playoffs, 0); assert.ok(s.regular > 60); assert.ok(Math.abs(s.all - s.regular * 2 / 3) < .01);
});

test('over the limit, the least useful player goes, never one you keep or one arriving', () => {
  const m = base(); assert.deepEqual(settle(m, 1, ['mid'], ['gem', 'Low']).drop, ['flat']);
  assert.deepEqual(settle(m, 1, ['mid'], ['gem', 'Low'], new Set(['flat'])).drop, ['low']);
  const two = settle(m, 1, ['mid', 'flat'], ['gem']); assert.deepEqual([two.drop, two.open], [[], 1]);
});

test('if everyone else is kept, the least useful arrival goes, so the roster never ends up too big', () => {
  const m = base(), r = settle(m, 1, ['flat'], ['gem', 'Low'], new Set(ids(m))); assert.deepEqual(r.drop, ['Low']); assert.equal(r.ids.length, 6);
});

test('a player on IR takes no roster spot', () => {
  const m = market(league({ 1: { ...mine, hurt: [ANY, 20, 20, 30, .3] }, 2: theirs }, { reserve: { 1: ['hurt'] } }));
  assert.deepEqual(settle(m, 1, ['mid'], ['gem']).drop, []); assert.equal(settle(m, 1, ['hurt'], ['gem']).drop.length, 1, 'sending him away frees nothing');
});

test('fairness goes by season average above a free agent', () => {
  const m = base(); assert.equal(edge(m, ['gem'], ['flat']), 1); assert.equal(edge(m, ['flat'], ['gem']), -1);
  assert.equal(edge(m, ['pg'], ['sf', 'low']), 0, 'someone no better than a free agent adds nothing');
});

test('a long injury counts against how a player looks, and a few games are not an average', () => {
  const m = market(league({ 1: { ...mine, out: [ANY, 21, 21, 30, 1 / 3] }, 2: { ...theirs, back: [ANY, 2, 21, 1] } }, { free: FREE, limit: 7 }));
  assert.equal(edge(m, [], ['out']), 3.3, 'a third of 10'); assert.equal(edge(m, [], ['back']), 10, 'his projection stands in');
});

test('checks a trade for both sides, by projection and by average', () => {
  const r = check(base(), { team: 2, give: ['flat'], get: ['gem'] }, { n: 300 });
  assert.ok(r.gain > 4, `me ${r.gain}`); assert.ok(r.theirs < -4, `them ${r.theirs}`); assert.ok(r.playoffs > 2 && r.regular > 2);
  assert.ok(r.steady > -2 && r.steady < 1, `averages say it is about even: ${r.steady}`); assert.equal(r.edge, 1); assert.deepEqual([r.drop, r.theirDrop, r.open], [[], [], 0]);
});

test('an open spot comes with the best free agent for it, only if he helps', () => {
  const m = market(league({ 1: { ...mine, low: [ANY, 11, 3] }, 2: theirs }, { free: { ...FREE, good: [ANY, 11, 22] } })), r = check(m, { team: 2, give: ['flat', 'low'], get: ['gem'] }, { n: 300 });
  assert.equal(r.open, 1); assert.equal(r.pickup.id, 'good'); assert.ok(r.pickup.gain > 1);
  assert.equal(check(market(league({ 1: mine, 2: theirs }, { free: { bad: ['PG', 11, 2] } })), { team: 2, give: ['flat', 'low'], get: ['gem'] }, { n: 300 }).pickup, null);
});

test('finds the player whose average hides his projection, and offers the one whose average flatters him', async () => {
  const list = await find(base(), { n: 200 }); assert.ok(list.length); const [best] = list;
  assert.ok(best.get.includes('gem'), JSON.stringify(best)); assert.ok(best.give.includes('flat'), JSON.stringify(best)); assert.equal(best.team, 2);
  assert.ok(list.every(t => t.edge >= -1 && t.gain >= 1)); assert.deepEqual(list.map(t => t.gain), list.map(t => t.gain).sort((a, b) => b - a), 'best first');
});

test('one idea per star, without throw-ins that add next to nothing', async () => {
  const extra = { ...theirs, scrub: [ANY, 9, 9.5], scrap: [ANY, 9, 9.4] }, list = await find(market(league({ 1: mine, 2: extra }, { free: FREE, limit: 8 })), { n: 200 });
  const star = t => t.get.map(id => [extra[id][2], id]).sort((a, b) => b[0] - a[0])[0][1], stars = list.map(star);
  assert.equal(new Set(stars).size, stars.length, stars.join()); assert.ok(!list[0].get.some(id => /^scr/.test(id)), JSON.stringify(list[0]));
});

test('always includes the trade that helps most even if projections are wrong, and marks it', async () => {
  const me = { pg: ['PG', 20, 20], sf: ['SF', 20, 20], c: ['C', 20, 20], good: [ANY, 19, 19], flat: [ANY, 18, 9], low: [ANY, 11, 11] }, side = (n, star) => ({ [`PG${n}`]: ['PG', 20, 20], [`SF${n}`]: ['SF', 20, 20], [`C${n}`]: ['C', 20, 20], [`Low${n}`]: [ANY, 11, 11], ...star });
  const list = await find(market(league({ 1: me, 2: side(2, { gem: [ANY, 14, 30] }), 3: side(3, { solid: [ANY, 25, 25] }) }, { free: FREE })), { limit: 1, n: 300 }), safe = list.filter(t => t.safest);
  assert.ok(list[0].get.includes('gem')); assert.ok(list[0].steady < 1, `${list[0].steady}`); assert.equal(safe.length, 1); assert.ok(safe[0].get.includes('solid'), JSON.stringify(safe)); assert.ok(Math.min(safe[0].gain, safe[0].steady) >= 1);
});

test('when two trades are about equally safe, the one that could gain more is marked', async () => {
  const side = (n, star) => ({ [`PG${n}`]: ['PG', 20, 20], [`SF${n}`]: ['SF', 20, 20], [`C${n}`]: ['C', 20, 20], [`Low${n}`]: [ANY, 11, 11], [`End${n}`]: [ANY, 5, 5], ...star }); // seven each, so both stars play the same days
  const list = await find(market(league({ 1: side(1, { good: [ANY, 19, 19], flat: [ANY, 18, 9] }), 2: side(2, { upside: [ANY, 25, 31], Min2: [ANY, 5, 5] }), 3: side(3, { solid: [ANY, 25.1, 25.1], Min3: [ANY, 5, 5] }) }, { free: FREE, limit: 7 })), { n: 4000 });
  const [safe, ...rest] = list.filter(t => t.safest), solid = list.find(t => t.get.includes('solid')); assert.deepEqual(rest, []); assert.ok(safe.get.includes('upside'), JSON.stringify(safe));
  assert.ok(Math.min(solid.gain, solid.steady) > Math.min(safe.gain, safe.steady), `${solid.steady} ${safe.steady}`);
});

test('an offer may look a point short to them, not more', async () => {
  const at = avg => find(market(league({ 1: mine, 2: { ...theirs, gem: [ANY, avg, 26] } }, { free: FREE })), { keep: ['pg', 'sf', 'c', 'mid', 'low'], n: 100 }), [t] = await at(19);
  assert.deepEqual([t?.give, t?.get, t?.edge], [['flat'], ['gem'], -1]); assert.ok((await at(19.3)).every(t => !t.get.includes('gem')));
});

test('never offers a player he keeps', async () => {
  const list = await find(base(), { keep: ['flat'], n: 200 }); assert.ok(list.every(t => !t.give.includes('flat') && !t.drop.includes('flat')));
});

test('at most three ideas per team', async () => {
  const gems = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`g${i}`, [ANY, 12, 26]])), list = await find(market(league({ 1: mine, 2: gems, 3: theirs }, { free: FREE })), { n: 100 });
  assert.equal(list.filter(t => t.team === 2).length, 3);
});

test('reports progress and can be stopped', async () => {
  const seen = []; await find(base(), { n: 50, onStep: (done, of) => seen.push([done, of]) }); assert.ok(seen.length > 1); assert.equal(seen.at(-1)[0], seen.at(-1)[1]);
  await assert.rejects(find(base(), { n: 50, pause: async () => { throw new Error('stop'); } }), /stop/);
});

test('with no weeks left there is nothing to find, and missing numbers never turn into NaN', async () => {
  assert.deepEqual(await find(market(league({ 1: mine, 2: theirs }, { weeks: 0 }))), []);
  const m = market(league({ 1: { ...mine, ghost: [[], 0, 0, 0, 0] }, 2: theirs }, { limit: 7 })), r = check(m, { team: 2, give: ['ghost'], get: ['gem'] }, { n: 100 });
  for (const k of ['gain', 'regular', 'playoffs', 'steady', 'theirs', 'edge']) assert.ok(Number.isFinite(r[k]), k);
  assert.ok((await find(m, { n: 50 })).every(t => Number.isFinite(t.gain)));
});

test('if they want more, adds the player they would value who costs him least', () => {
  const m = base(), trade = { team: 2, give: ['mid'], get: ['gem'] }, [more] = backups(m, trade, { n: 200 }).filter(t => t.kind === 'more');
  assert.deepEqual([more.player, more.give, more.get, more.team], ['flat', ['mid', 'flat'], ['gem'], 2], 'low is no better than a free agent, so adding him says nothing');
  assert.equal(more.edge, 5); assert.equal(more.gain, check(m, { ...trade, give: more.give }, { n: 200 }).gain, 'the same number Build shows');
  const [fair] = backups(m, { ...trade, give: ['flat'] }, { n: 200 }).filter(t => t.kind === 'more'); assert.equal(fair.player, 'mid', 'even when low would cost him less and the offer is fair already');
});

test('if they turn down one of his players, offers another in his place that still looks fair', () => {
  const two = backups(base(), { team: 2, give: ['flat', 'low'], get: ['gem'] }, { n: 200 }).filter(t => t.kind === 'instead'); assert.ok(two.length);
  for (const t of two) { assert.ok(!t.give.includes(t.out) && t.give.includes(t.player) && t.give.length === 2, JSON.stringify(t)); assert.ok(t.edge >= -1, `${t.edge}`); assert.ok(t.gain >= 1, `${t.gain}`); }
  assert.deepEqual(two.map(t => t.gain), two.map(t => t.gain).sort((a, b) => b - a), 'best first'); assert.equal(new Set(two.map(t => t.out)).size, two.length, 'one each');
  const [swap] = backups(base(), { team: 2, give: ['mid'], get: ['gem'] }, { n: 200 }).filter(t => t.kind === 'instead'); assert.deepEqual([swap.out, swap.player], ['mid', 'flat']);
});

test('an offer that was generous is not replaced by one that only just looks fair', () => {
  const m = market(league({ 1: { ...mine, big: [ANY, 23, 12] }, 2: theirs }, { free: FREE, limit: 7 })), [swap] = backups(m, { team: 2, give: ['big'], get: ['gem'] }, { n: 100 }).filter(t => t.kind === 'instead');
  assert.equal(edge(m, ['gem'], ['big']), 6); assert.equal(swap, undefined, 'flat would take it down to 1');
});

test('never falls back on a player he keeps, or on a trade not worth making', () => {
  assert.ok(backups(base(), { team: 2, give: ['mid'], get: ['gem'] }, { keep: ['flat'], n: 100 }).every(t => !t.give.includes('flat')));
  assert.deepEqual(backups(base(), { team: 2, give: ['pg'], get: ['PG'] }, { n: 200 }), [], 'an even swap leaves nothing to add');
});

test('a fallback still looks fair to them, and never leans on someone who is out', () => {
  const only = { keep: ['flat', 'pg', 'sf', 'c'], n: 100 }; assert.deepEqual(backups(base(), { team: 2, give: ['low'], get: ['gem'] }, only), [], 'adding mid leaves it two short');
  const m = base(); m.players.flat.status = 'Out'; assert.ok(backups(m, { team: 2, give: ['mid'], get: ['gem'] }, { n: 100 }).every(t => t.player !== 'flat'), 'hurt players are a hard sell');
});

test('works out what is left of a trade if a hurt player misses the next weeks too', () => {
  const m = base(), trade = { team: 2, give: ['flat'], get: ['gem'] }, now = check(m, trade, { n: 300 }), one = later(m, trade, ['gem'], { weeks: 1, n: 300 }), all = later(m, trade, ['gem'], { weeks: 3, n: 300 });
  assert.ok(one.gain < now.gain - 1 && one.gain > all.gain + 1, `${now.gain} ${one.gain} ${all.gain}`); assert.ok(one.steady < now.steady, `${now.steady} ${one.steady}`); assert.ok(all.gain < 0, 'nobody in return');
  assert.equal(later(m, trade, ['gem'], { weeks: 0, n: 300 }).gain, now.gain); assert.equal(check(m, trade, { n: 300 }).gain, now.gain, 'the league itself is left alone'); assert.equal(check(market(league({ 1: mine, 2: theirs }, { free: FREE })), trade, { n: 300 }).gain, now.gain);
});
