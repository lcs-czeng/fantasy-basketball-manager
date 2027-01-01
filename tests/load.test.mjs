import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRaw, loadExpected } from '../js/data/load.js';

const row = { player_id: 'p', game_id: 'g', date: '2026-12-28', team: 'BOS', stats: { pts: 20, gp: 1 }, player: { fantasy_positions: ['PG'] } };
const answers = down => url => {
  const p = new URL(url).pathname; if (down?.test(url)) return { ok: false, status: 503 };
  const body = /state/.test(p) ? { week: 2, season: '2026' } : /users$/.test(p) ? [{ user_id: 'u' }] : /rosters$/.test(p) ? [{ roster_id: 1, owner_id: 'u', settings: {}, players: ['p'], reserve: ['r'] }] : /matchups/.test(p) ? [{ roster_id: 1, matchup_id: 1, players: ['p'], starters: ['p'] }, { roster_id: 2, matchup_id: 1, players: ['q'], starters: ['q'] }]
    : /league/.test(p) ? { name: 'L', roster_positions: ['PG'], scoring_settings: { pts: .5 }, settings: { last_scored_leg: 1, trade_deadline: 18, playoff_week_start: 22, playoff_teams: 6, playoff_round_type: 0 } } : /schedule/.test(p) ? [{ game_id: 'g', date: '2026-12-28', week: 2, status: 'pre_game', home: { team: 'BOS' }, away: { team: 'CLE' } }]
    : /injuries/.test(p) ? { injuries: [] } : /scoreboard/.test(p) ? { events: [] } : [row, { ...row, player_id: 'other' }];
  return { ok: true, json: async () => body };
};

test('asks for history with the real season and measures every team', async () => {
  const seen = []; globalThis.fetch = async u => { seen.push(u); return answers()(u); };
  const raw = await loadRaw({ leagueId: 'L', userId: 'u' }); assert.equal(raw.season, '2026'); assert.equal(raw.averages.length, 1);
  const got = {}; await loadExpected({ leagueId: 'L' }, raw, {}, (w, v) => { got[w] = v; });
  assert.ok(seen.some(u => u.includes('/projections/nba/2026/1?'))); assert.ok(got[1][1] > 0);
});
test('ESPN down is tolerated, Sleeper down is reported', async () => {
  globalThis.fetch = async u => answers(/espn/)(u); assert.equal((await loadRaw({ leagueId: 'L', userId: 'u' })).partial, true);
  globalThis.fetch = async u => answers(/rosters/)(u); await assert.rejects(loadRaw({ leagueId: 'L', userId: 'u' }), /503/);
});
test('keeps every roster and the trade rules for the Trade tab', async () => {
  globalThis.fetch = async u => answers()(u); const raw = await loadRaw({ leagueId: 'L', userId: 'u' });
  assert.deepEqual([raw.rosters[0].players, raw.rosters[0].reserve], [['p'], ['r']]); assert.deepEqual(raw.league.trade, { deadline: 18, playoffs: 22, teams: 6, type: 0 });
});
