// Monday-morning odds for every past matchup against the official win/loss record.
// Run: node tools/spread.mjs, then node tools/backtest.mjs <league id> <last finished week>
import { readFileSync } from 'node:fs';
import { score, isStartingSlot } from '../js/engine/rules.js';
import { table } from '../js/engine/sim.js';
import { weekExpected, shortfall } from '../js/engine/history.js';
const [league, last = '10', season = '2026'] = process.argv.slice(2), api = `https://api.sleeper.app/v1/league/${league}`;
const j = async u => (await fetch(u)).json();
const lg = await j(api), rosters = await j(`${api}/rosters`), slots = lg.roster_positions.filter(isStartingSlot);
const ros = Object.fromEntries(rosters.map(r => [r.roster_id, { total: r.settings.fpts + (r.settings.fpts_decimal || 0) / 100, record: r.metadata.record }]));
const weeks = [], expected = {};
for (let w = 1; w <= +last; w++) {
  const ms = await j(`${api}/matchups/${w}`), proj = JSON.parse(readFileSync(`/tmp/fb-spread/projections-${season}-${w}.json`));
  expected[w] = weekExpected({ matchups: ms, projections: proj, scoring: lg.scoring_settings, positions: lg.roster_positions }); weeks.push({ w, ms, proj });
}
const side = (m, proj) => { const dates = [...new Set(proj.map(r => r.date))].sort(), by = {}; for (const r of proj) (by[r.player_id] ??= []).push(r);
  return { slots, days: dates.length, players: m.players.filter(id => by[id]).map(id => ({ id, pos: by[id][0].player.fantasy_positions || [], slot: -1, lock: null, held: null, games: by[id].map(r => { const mean = score(r.stats, lg.scoring_settings); return { id: r.game_id, day: dates.indexOf(r.date), state: 'next', mean, p: mean > 1 ? .97 : 0 }; }) })) }; };
const mean = a => a.reduce((t, v) => t + v, 0) / a.length;
console.log('manager gaps', Object.entries(ros).map(([id, r]) => `${id}: ${(r.total / last - mean(Object.values(expected).map(e => e[id]))).toFixed(0)}`).join('  '));
console.log(`expected ${mean(Object.values(expected).flatMap(e => Object.values(e))).toFixed(1)}, real ${mean(Object.values(ros).map(r => r.total / last)).toFixed(1)}`);
let odd = 0;
for (const [label, gapOf] of [['perfect play', () => null], ['league-average gap', () => shortfall({}, 0, 0)], ['own gap (leave-out-free, slightly flattering)', id => shortfall(expected, id, ros[id].total)]]) {
  const out = [];
  for (const { w, ms, proj } of weeks) for (const id of new Set(ms.map(m => m.matchup_id))) {
    const [a, b] = ms.filter(m => m.matchup_id === id); if (!b) continue;
    const ra = ros[a.roster_id].record[w - 1], rb = ros[b.roster_id].record[w - 1]; if (ra === rb) { odd++; continue; }
    const A = side(a, proj), B = side(b, proj);
    out.push([table({ me: { ...A, gap: gapOf(a.roster_id) }, opp: { ...B, gap: gapOf(b.roster_id) }, days: A.days, today: 0, n: 1500, seed: w }).run().win, ra === 'W' ? 1 : 0]);
  }
  const fav = out.map(([p, w]) => p >= .5 ? [p, w] : [1 - p, 1 - w]);
  console.log(`\n${label}: ${out.length} matchups, Brier ${mean(out.map(([p, w]) => (p - w) ** 2)).toFixed(3)} (coin flip 0.250), favourite won ${fav.filter(f => f[1]).length}`);
  for (const [lo, hi] of [[.5, .65], [.65, .8], [.8, 1.01]]) { const f = fav.filter(([p]) => p >= lo && p < hi); if (f.length) console.log(`  said ${Math.round(100 * mean(f.map(x => x[0])))}%, happened ${Math.round(100 * mean(f.map(x => x[1])))}% of ${f.length}`); }
}
if (odd) console.log('records that disagree', odd);
