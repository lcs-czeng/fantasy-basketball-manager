import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeek, tipsFrom, notesFrom } from '../js/data/week.js';

const scoring = { pts: .5, reb: 1 };
const player = (first_name, last_name, pos, injury_status = null) => ({ first_name, last_name, fantasy_positions: pos, injury_status });
const INFO = { a: ['BOS', player('Al', 'Ace', ['PG'])], b: ['BOS', player('Bo', 'Big', ['C'])], c: ['PHI', player('Cy', 'Cut', ['PG', 'SG'], 'DTD')], x: ['PHI', player('Xi', 'Xu', ['PG'])], y: ['BOS', player('Yo', 'Yew', ['C'])] };
const GAMES = [['g1', '2026-12-28', 'BOS', 'CLE', 'complete'], ['g2', '2026-12-30', 'CHI', 'BOS', 'pre_game'], ['g3', '2026-12-29', 'SAC', 'PHI', 'complete'], ['g4', '2027-01-01', 'MIL', 'PHI', 'pre_game'], ['g5', '2027-01-02', 'POR', 'BOS', 'postponed']];
const schedule = GAMES.map(([game_id, date, h, a, status]) => ({ game_id, date, week: 11, status, home: { team: h }, away: { team: a } }));
const row = (id, g, stats) => { const G = GAMES.find(x => x[0] === g); return { player_id: id, game_id: g, date: G[1], team: INFO[id][0], opponent: G[2] === INFO[id][0] ? G[3] : G[2], stats, player: INFO[id][1] }; };
const raw = (over = {}) => ({
  week: 11, league: { roster_positions: ['PG', 'C', 'BN', 'BN'], scoring_settings: scoring, name: 'L' },
  users: [{ user_id: 'u1', display_name: 'me' }, { user_id: 'u2', display_name: 'them', metadata: { team_name: 'Them FC' } }],
  rosters: [{ roster_id: 1, owner_id: 'u1', players: ['a', 'b', 'c'], settings: { wins: 5, losses: 5, fpts: 2000 } }, { roster_id: 2, owner_id: 'u2', players: ['x', 'y'], settings: { wins: 6, losses: 4, fpts: 2100, fpts_decimal: 50 } }],
  matchups: [{ roster_id: 1, matchup_id: 1, players: ['a', 'b', 'c'], starters: ['a', 'b'], points: 999 }, { roster_id: 2, matchup_id: 1, players: ['x', 'y'], starters: ['x', 'y'], points: 5 }],
  schedule, averages: Object.keys(INFO).map(id => ({ player_id: id, team: INFO[id][0], player: INFO[id][1], stats: { gp: 10, pts: 200, reb: 50 } })),
  projections: [...['a', 'b', 'y'].flatMap(id => ['g1', 'g2', 'g5'].map(g => row(id, g, { pts: 20, reb: 5 }))), ...['c', 'x'].flatMap(id => ['g3', 'g4'].map(g => row(id, g, { pts: 20, reb: 5 })))],
  stats: [row('a', 'g1', { pts: 30, reb: 9, min: 33 }), row('b', 'g1', { min: 0 }), row('c', 'g3', { pts: 40, reb: 6, min: 30 }), row('x', 'g3', { pts: 10, reb: 2, min: 30 }), row('y', 'g1', { pts: 10, reb: 12, min: 30 })],
  tips: tipsFrom([{ date: '2026-12-31T01:00Z', competitions: [{ competitors: [{ homeAway: 'home', team: { abbreviation: 'CHI' } }, { homeAway: 'away', team: { abbreviation: 'BOS' } }] }] }]),
  notes: {}, expected: {}, ...over });
const mine = { rosterId: 1 }, now = new Date('2026-12-30T17:00Z');
const find = (w, id) => [...w.me.players, ...w.opp.players].find(p => p.id === id);

test('builds both teams, dates and names', () => {
  const w = buildWeek(raw(), {}, mine, now);
  assert.deepEqual(w.dates, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(w.today, 2); assert.equal(w.opp.name, 'Them FC'); assert.equal(w.me.record, '5-5'); assert.deepEqual(w.me.slots, ['PG', 'C']);
  assert.equal(find(w, 'a').avg, 15); assert.equal(find(w, 'c').slot, -1);
});

test('held score uses league scoring and the real tip time as deadline', () => {
  const h = find(buildWeek(raw(), {}, mine, now), 'a').held;
  assert.deepEqual([h.score, h.gameId, h.deadline], [24, 'g1', '2026-12-31T01:00:00.000Z']);
});

test('did not play is never a held score; postponed games are dropped', () => {
  const w = buildWeek(raw(), {}, mine, now);
  assert.equal(find(w, 'b').held, null); assert.equal(find(w, 'b').games[0].dnp, true);
  assert.deepEqual(find(w, 'a').games.map(g => g.id), ['g1', 'g2']);
});

test('a score made on the bench cannot be locked, unless he says the player was starting', () => {
  assert.equal(find(buildWeek(raw(), {}, mine, now), 'c').held, null);
  assert.equal(find(buildWeek(raw(), { started: { 'g3|c': true } }, mine, now), 'c').held.score, 26);
  assert.equal(find(buildWeek(raw(), { started: { 'g1|a': false } }, mine, now), 'a').held, null, 'Murphy case: starting now, benched then');
  const seen = { g1: { at: '2026-12-28T23:30Z', ids: ['b'] } };
  assert.equal(find(buildWeek(raw(), { lineups: seen }, mine, now), 'a').held, null, 'the saved lineup says he was benched');
});

test('the score expires once his next game starts', () => {
  const s = schedule.map(g => g.game_id === 'g2' ? { ...g, status: 'in_game' } : g);
  const w = buildWeek(raw({ schedule: s, stats: [...raw().stats, row('a', 'g2', { pts: 10, reb: 1, min: 16 })] }), {}, mine, now), p = find(w, 'a');
  assert.equal(p.held, null); const g = p.games[1];
  assert.equal(g.state, 'live'); assert.equal(g.score, 6); assert.ok(g.mean > 6 && g.mean < 21);
});

test('a lock keeps its score and slot even if the lineup changes later', () => {
  const m = raw().matchups; m[0] = { ...m[0], starters: ['c', 'b'] };
  const p = find(buildWeek(raw({ matchups: m }), { locks: { a: { gameId: 'g1', score: 24, slot: 0 } } }, mine, now), 'a');
  assert.deepEqual(p.lock, { gameId: 'g1', score: 24, slot: 0 }); assert.equal(p.held, null);
});

test('without ESPN the week still builds, with no exact deadline', () => {
  const w = buildWeek(raw({ tips: {}, notes: {} }), {}, mine, now);
  assert.equal(find(w, 'a').held.deadline, null); assert.equal(find(w, 'a').held.before, 'g2');
});

test('injury news lowers the chance of playing; names match despite accents', () => {
  const notes = notesFrom({ injuries: [{ injuries: [{ athlete: { displayName: 'Ál Ace' }, status: 'Out', date: '2026-12-30T15:00Z', shortComment: 'Ace (knee) is out.' }] }] });
  const w = buildWeek(raw({ notes }), {}, mine, now);
  assert.ok(find(w, 'a').games[1].p < .1); assert.equal(find(w, 'a').note.text, 'Ace (knee) is out.');
  assert.ok(find(w, 'c').games[1].p > .6 && find(w, 'c').games[1].p < .8, 'day to day');
});

test('bye week: no opponent', () => {
  assert.equal(buildWeek(raw({ matchups: [{ ...raw().matchups[0], matchup_id: null }] }), {}, mine, now).opp, null);
});

test('a pass settles the decision for that game only', () => {
  const p = find(buildWeek(raw(), { passed: { 'g1|a': true } }, mine, now), 'a');
  assert.equal(p.held, null); assert.equal(p.passed, true);
  assert.ok(find(buildWeek(raw(), { passed: { 'g0|a': true } }, mine, now), 'a').held);
});

test('injury notes are read for what they say about the next game', () => {
  const p = text => { const n = notesFrom({ injuries: [{ injuries: [{ athlete: { displayName: 'Al Ace' }, status: 'Out', date: '2026-12-30T02:00Z', shortComment: text }] }] }); const x = find(buildWeek(raw({ notes: n }), {}, mine, now), 'a'); return [x.status, x.games[1].p]; };
  assert.deepEqual(p("Ace (knee) is questionable for Wednesday's game."), ['Questionable', .7]);
  assert.deepEqual(p("Ace (knee) has been ruled out for Wednesday's game."), ['Out', .03]);
  assert.deepEqual(p("Ace (knee) has been ruled out for Monday's game."), ['Day to day', .7], 'that game is over');
  assert.deepEqual(p('Ace (knee) is out indefinitely.'), ['Out', .03]);
  assert.deepEqual(p("Ace (knee) is probable for Wednesday's game."), ['Probable', .97]);
});

test('once Sleeper reloads after a lock, its slot is the real one', () => {
  const locks = { a: { gameId: 'g1', score: 24, slot: 1, at: '2026-12-30T10:00:00Z' } }, slot = at => find(buildWeek(raw({ at }), { locks }, mine, now), 'a').lock.slot;
  assert.equal(slot('2026-12-30T09:59:00Z'), 1); assert.equal(slot('2026-12-30T10:01:00Z'), 0);
});

test('asks about an opponent once per game he plays, until you answer', () => {
  const x = (entered, over) => find(buildWeek(raw(over), entered, mine, now), 'x');
  assert.equal(x({}).ask, true); assert.equal(x({ open: { x: 'g3' } }).ask, false); assert.equal(x({ locks: { x: { gameId: 'g3', score: 7, slot: 0 } } }).ask, false);
  const later = { schedule: schedule.map(g => g.game_id === 'g4' ? { ...g, status: 'complete' } : g), stats: [row('x', 'g3', { pts: 10, min: 30 }), row('x', 'g4', { pts: 12, min: 30 })] };
  assert.equal(x({ open: { x: 'g3' } }, later).ask, true, 'a new score is a new question'); assert.equal(x({ open: { x: 'g4' } }, later).ask, false);
  assert.equal(find(buildWeek(raw(), {}, mine, now), 'c').ask, false, 'nobody asks about the bench');
});

test('answers from before games were recorded cover only games up to that day', () => {
  const x = at => find(buildWeek(raw(), { open: { x: true }, stamps: { 'open/x': at } }, mine, now), 'x').ask;
  assert.equal(x('2026-12-30T07:56:00Z'), false); assert.equal(x('2026-12-28T12:00:00Z'), true);
});

test('a lineup saved with only my starters says nothing about the opponent', () => {
  const lineups = ids => ({ lineups: { g3: { at: '2026-12-30T00:30:00Z', ids } } });
  assert.ok(find(buildWeek(raw(), lineups(['a', 'b']), mine, now), 'x').held); assert.equal(find(buildWeek(raw(), lineups(['a', 'b', 'y']), mine, now), 'x').held, null);
});
