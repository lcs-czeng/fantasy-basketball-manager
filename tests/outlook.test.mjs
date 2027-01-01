import test from 'node:test';
import assert from 'node:assert/strict';
import { remaining, trimWeek, loadOutlook, buildLeague, add, ages, due, still } from '../js/data/outlook.js';
import { notesFrom } from '../js/data/week.js';

const scoring = { pts: .5, reb: 1 }, LCS = { deadline: 18, playoffs: 22, teams: 6, type: 0 };
const person = (first_name, last_name, pos, injury_status = null) => ({ first_name, last_name, fantasy_positions: pos, injury_status });
const PEOPLE = { a: ['BOS', person('Al', 'Ace', ['PG'])], b: ['BOS', person('Bo', 'Big', ['C'])], h: ['PHI', person('Hy', 'Hurt', ['SF'], 'Out')], x: ['PHI', person('Xi', 'Xu', ['PG'])], f: ['CHI', person('Fa', 'Free', ['SG'])] };
const row = (id, date, pts) => ({ player_id: id, game_id: `${date}${id}`, date, team: PEOPLE[id][0], stats: { pts }, player: PEOPLE[id][1] });
const answer = body => ({ ok: true, json: async () => body });

test('covers next week through the last playoff week', () => {
  const r = remaining(11, LCS);
  assert.deepEqual([r.weeks[0], r.weeks.at(-1), r.weeks.length, r.playoffs, r.deadline, r.closed], [12, 24, 13, 22, 18, false]);
  assert.equal(remaining(11, { ...LCS, teams: 4, type: 2 }).weeks.at(-1), 25, 'two weeks per round');
  assert.equal(remaining(11, { ...LCS, type: 1 }).weeks.at(-1), 25, 'two-week final');
  assert.deepEqual(remaining(24, LCS).weeks, []);
});

test('knows when trading is closed, and when there is no deadline', () => {
  assert.equal(remaining(18, LCS).closed, false); assert.equal(remaining(19, LCS).closed, true);
  const none = remaining(30, { ...LCS, deadline: 99 }); assert.equal(none.deadline, null); assert.equal(none.closed, false);
});

test('a week keeps the games worth something, and the games an injured player will miss', () => {
  const w = trimWeek([row('a', '2027-01-04', 40), row('a', '2027-01-06', 1), row('h', '2027-01-05', 0), row('h', '2027-01-07', 30)], scoring);
  assert.equal(w.days, 4); assert.deepEqual(w.games, { a: [[0, 20]], h: [[1, 0], [3, 15]] });
});

test('a week remembers when each NBA team plays, and who was listed without a real projection', () => {
  const w = trimWeek([row('a', '2027-01-04', 40), row('b', '2027-01-06', 1), row('h', '2027-01-05', 20)], scoring); assert.deepEqual(w.teams, { BOS: [0, 2], PHI: [1] }); assert.deepEqual(w.games.b, [], 'listed, so nothing is missing');
});

test('a player shows the team he is on now, not the one his season started with', async () => {
  globalThis.fetch = async u => answer(/stats/.test(u) ? [{ player_id: 'a', team: 'WAS', stats: { pts: 200, gp: 10 }, player: { ...PEOPLE.a[1], team: 'GSW' } }, { player_id: 'b', team: 'DEN', stats: { pts: 10, gp: 1 }, player: { ...PEOPLE.b[1], team: null } }] : []);
  const parts = []; await loadOutlook({ season: '2026', weeks: [], scoring }, p => parts.push(p)); const { people } = parts.find(p => p.averages); assert.equal(people.a[3], 'GSW'); assert.equal(people.b[3], '', 'without a team');
});

test('a week that will not download is reported, the rest still arrive, and fresh weeks are left alone', async () => {
  const asked = {}; globalThis.fetch = async u => { const k = /projections.*\/(\d+)\?/.exec(u)?.[1] || 'averages'; asked[k] = (asked[k] || 0) + 1; if (k === '13') throw new Error('slow'); if (k === '14' && asked[k] === 1) throw new Error('once'); return answer([row('a', '2027-01-04', 40)]); };
  const parts = [], now = Date.parse('2027-01-02T00:00Z'), r = await loadOutlook({ season: '2026', weeks: [12, 13, 14, 15], scoring, known: { 15: '2027-01-01T18:00Z' } }, p => parts.push(p), now);
  assert.deepEqual(r.failed, [13]); assert.deepEqual(parts.filter(p => p.week).map(p => p.week).sort(), [12, 14]);
  assert.equal(asked[14], 2, 'tried again'); assert.equal(asked[15], undefined, 'six hours old is fresh enough');
  assert.equal(parts.find(p => p.week === 12).value.at, '2027-01-02T00:00:00.000Z'); assert.deepEqual(parts.find(p => p.week === 12).people.a, ['Al', 'Ace', ['PG'], 'BOS', null]);
});

test('season averages use league scoring and remember how many games they cover', async () => {
  globalThis.fetch = async u => answer(/stats/.test(u) ? [{ ...row('a', '', 0), stats: { pts: 200, reb: 50, gp: 10 } }, { ...row('b', '', 0), stats: {} }] : []);
  const parts = []; await loadOutlook({ season: '2026', weeks: [], scoring }, p => parts.push(p));
  assert.deepEqual(parts.find(p => p.averages).averages, { a: [15, 10] });
});

const deal = (at, adds, drops, more) => ({ type: 'trade', status: 'complete', created: at, adds, drops, draft_picks: [], waiver_budget: [], ...more });
test('reads the trades made so far, and nothing else that happened', async () => {
  const weeks = { 1: [deal(5, { a: 2, x: 1 }, { a: 1, x: 2 }), { type: 'waiver', status: 'complete', created: 6, adds: { f: 1 }, drops: null }], 2: [deal(9, { b: 2 }, { b: 1 }, { draft_picks: [{}] }), deal(8, { h: 1 }, { h: 2 }, { status: 'failed' }), deal(7, null, null, { waiver_budget: [{}] })] };
  const seen = []; globalThis.fetch = async u => { const w = /transactions\/(\d+)$/.exec(u)?.[1]; if (w) seen.push(u.slice(u.indexOf('/league/'))); return answer(w ? weeks[w] || null : []); };
  const parts = [], r = await loadOutlook({ season: '2026', weeks: [], scoring, leagueId: 'L', week: 3 }, p => parts.push(p), Date.parse('2027-01-02T00:00Z')), part = parts.find(p => p.trades);
  assert.deepEqual(seen.sort(), [1, 2, 3].map(w => `/league/L/transactions/${w}`)); assert.equal(part.at, '2027-01-02T00:00:00.000Z'); assert.deepEqual(r.failed, []);
  assert.deepEqual(part.trades, [{ at: 5, adds: { a: 2, x: 1 }, drops: { a: 1, x: 2 }, extra: false }, { at: 7, adds: {}, drops: {}, extra: true }, { at: 9, adds: { b: 2 }, drops: { b: 1 }, extra: true }], 'oldest first; extra: picks or money came with it');
});

test('trades that will not download are reported, not taken for none', async () => {
  globalThis.fetch = async u => { if (/transactions\/2$/.test(u)) throw new Error('slow'); return answer([]); };
  const parts = [], r = await loadOutlook({ season: '2026', weeks: [], scoring, leagueId: 'L', week: 2 }, p => parts.push(p)); assert.deepEqual(r.failed, ['trades']); assert.ok(!parts.some(p => p.trades));
});

const raw = (over = {}) => ({ week: 11, rosterId: 1, league: { roster_positions: ['PG', 'C', 'BN', 'IR'], trade: LCS }, notes: {}, users: [{ user_id: 'u1', display_name: 'me' }, { user_id: 'u2', display_name: 'them', metadata: { team_name: 'Them FC' } }],
  rosters: [{ roster_id: 1, owner_id: 'u1', players: ['a', 'b'], reserve: null, settings: { wins: 5, losses: 5 } }, { roster_id: 2, owner_id: 'u2', players: ['x', 'h', 'ghost'], reserve: ['h'], settings: { wins: 6, losses: 4 } }], ...over });
const outlook = { weeks: { 12: { days: 4, games: { a: [[0, 20], [2, 22]], b: [[0, 10]], h: [[1, 0], [3, 30]], x: [[1, 18]], f: [[2, 16]] } }, 13: { days: 3, games: { a: [[0, 24]], f: [[1, 12]] } } },
  people: { a: ['Al', 'Ace', ['PG'], 'BOS', null], b: ['Bo', 'Big', ['C'], 'BOS', null], h: ['Hy', 'Hurt', ['SF'], 'PHI', 'Out'], x: ['Xi', 'Xu', ['PG'], 'PHI', null], f: ['Fa', 'Free', ['SG'], 'CHI', null] }, averages: { a: [19, 30], x: [21, 28], f: [11, 25] } };

test('reads every team: name, record, open spots, averages and projections', () => {
  const g = buildLeague(raw(), outlook); assert.deepEqual(g.slots, ['PG', 'C']); assert.equal(g.limit, 3, 'an IR spot is not a roster spot');
  assert.deepEqual(g.teams.map(t => [t.name, t.record, t.open]), [['me', '5-5', 1], ['Them FC', '6-4', 1]], 'IR does not use up a spot');
  assert.deepEqual([g.players.a.name, g.players.a.avg, g.players.a.gp, g.players.a.proj, g.players.a.left], ['Ace', 19, 30, 22, 3]);
  assert.deepEqual([g.players.h.proj, g.players.h.share, g.players.h.status], [30, .5, 'Out'], 'misses one of two games');
  assert.deepEqual(g.free, ['f']); assert.equal(g.me, 1);
});

test('knows the standings, by wins and then points, and how many make the playoffs', () => {
  const at = (...s) => { const r = raw(); r.rosters.forEach((x, i) => { x.settings = s[i]; }); return buildLeague(r, outlook).teams.map(t => t.place); };
  assert.deepEqual(at({ wins: 5, losses: 5, fpts: 2300 }, { wins: 6, losses: 4, fpts: 2000 }), [2, 1]); assert.deepEqual(at({ wins: 5, fpts: 2106, fpts_decimal: 20 }, { wins: 5, fpts: 2106, fpts_decimal: 90 }), [2, 1]); assert.deepEqual(at({ wins: 5, ties: 1 }, { wins: 5 }), [1, 2]);
  assert.equal(buildLeague(raw(), outlook).cut, 6); assert.equal(buildLeague(raw(), outlook).next, 12);
});

test('past trades come along with the names of everyone in them', () => {
  const g = buildLeague(raw(), { ...outlook, people: { ...outlook.people, z: ['Zo', 'Zed', ['SG'], 'CHI', null] }, trades: [{ at: 5, adds: { x: 2 }, drops: { x: 1, z: 2 }, extra: false }] });
  assert.equal(g.trades.length, 1); assert.equal(g.players.z.name, 'Zed', 'though he is on no roster now'); assert.ok(!g.free.includes('z'));
  assert.equal(buildLeague(raw(), outlook).trades, null, 'not read yet is not the same as none');
});

test('someone with no numbers counts as zero and never breaks a total', () => {
  const p = buildLeague(raw(), outlook).players.ghost; assert.deepEqual([p.name, p.avg, p.gp, p.proj, p.left, p.share, p.pos], ['Player ghost', 0, 0, 0, 0, 0, []]);
});

test('after an NBA trade Sleeper may have no later weeks for a player, so he keeps his level on his new team\'s days', () => {
  const o = structuredClone(outlook); o.weeks[12].teams = { BOS: [0, 2], CHI: [2], PHI: [1, 3] }; o.weeks[13].teams = { BOS: [0], CHI: [1], PHI: [0, 2] }; o.weeks[13].games.b = [];
  const g = buildLeague(raw(), o); assert.deepEqual(g.weeks[1].games.x, [[0, 18], [2, 18]]); assert.deepEqual([g.players.x.proj, g.players.x.left, g.players.x.filled], [18, 3, 1]);
  assert.deepEqual(g.weeks[1].games.b, [], 'listed with nothing projected stays that way'); assert.equal(g.players.b.filled, 0); assert.equal(g.players.ghost.left, 0, 'nothing to go by');
  assert.deepEqual(g.weeks[1].games.h, [[0, 30], [2, 30]]); assert.equal(g.players.h.share, .75, 'the game he misses still counts'); assert.equal(o.weeks[13].games.x, undefined, 'what was downloaded is left as it was');
});

test('weeks that are missing are counted, not invented', () => {
  const g = buildLeague(raw(), outlook); assert.deepEqual(g.weeks.map(w => w.week), [12, 13]); assert.equal(g.missing, 11);
});

test('a planned trade moves players; one that no longer fits the rosters is dropped', () => {
  const plan = [{ team: 2, give: ['a'], get: ['x'], drop: [] }], g = buildLeague(raw(), outlook, plan);
  assert.deepEqual(g.teams.map(t => t.ids), [['b', 'x'], ['h', 'ghost', 'a']]); assert.equal(g.plan.length, 1); assert.equal(g.stale, 0);
  const done = raw(); done.rosters[0].players = ['x', 'b']; done.rosters[1].players = ['a', 'h'];
  const after = buildLeague(done, outlook, plan); assert.deepEqual(after.teams.map(t => t.ids), [['x', 'b'], ['a', 'h']]); assert.equal(after.plan.length, 0); assert.equal(after.stale, 1);
});

test('injury news and the expected return date come along', () => {
  const notes = notesFrom({ injuries: [{ injuries: [{ athlete: { displayName: 'Hy Hurt' }, status: 'Out', date: '2027-01-01T00:00Z', shortComment: 'Hurt (knee) is out.', details: { returnDate: '2027-01-10' } }] }] });
  const p = buildLeague(raw({ notes }), outlook).players.h; assert.equal(p.note.text, 'Hurt (knee) is out.'); assert.equal(p.note.back, '2027-01-10');
});

test('downloaded parts join what is already there, and only what is missing or old is due', () => {
  const now = Date.parse('2027-01-01T12:00Z'), early = '2026-12-31T12:00Z', late = '2027-01-01T11:00Z', start = { weeks: { 11: { at: late }, 12: { at: early, days: 4, games: {} } }, people: { a: ['Al'] }, averages: {}, at: null };
  const o = add(add(start, { week: 13, value: { at: late, days: 3, games: {} }, people: { b: ['Bo'] } }, [12, 13, 14]), { at: late, averages: { a: [15, 10] }, people: {} }, [12, 13, 14]);
  const t = add(o, { at: late, trades: [{ at: 1, adds: {}, drops: {}, extra: false }] }, [12, 13, 14]); assert.equal(t.trades.length, 1); assert.deepEqual(t.averages, o.averages, 'the rest stays'); assert.equal(add(t, { week: 14, value: { at: late } }, [12, 13, 14]).trades.length, 1);
  assert.deepEqual(Object.keys(o.weeks), ['12', '13'], 'weeks already played go'); assert.deepEqual(Object.keys(o.people), ['a', 'b']); assert.deepEqual(o.averages, { a: [15, 10] });
  assert.deepEqual(ages(t), { 12: early, 13: late, averages: late, trades: late }); assert.deepEqual(due(ages(t), [12, 13, 14], now), [12, 14]); assert.deepEqual(due(ages(o), [13], now), ['trades'], 'a copy saved before trades were read only needs those'); assert.deepEqual(due({}, [12], now), ['averages', 'trades', 12]);
});

test('a trade being built keeps only players who are still on those teams', () => {
  const g = buildLeague(raw(), outlook); assert.deepEqual(still(g, { team: 2, give: ['a', 'x'], get: ['h', 'zz'] }), { team: 2, give: ['a'], get: ['h'] });
  assert.equal(still(g, { team: 9, give: [], get: [] }), null); assert.equal(still(g, { team: 1, give: ['a'], get: ['b'] }), null, 'not with himself'); assert.equal(still(g, null), null);
});
