// Real managers score less than perfect play: missed locks, idle starters. This measures each
// manager's usual shortfall, so an opponent isn't treated as a robot.
//
// Sleeper's past matchup scores don't add up to the official season totals in Lock-In leagues, so the
// real side of the comparison is always the season total (roster settings), never matchup points.
import { score, isStartingSlot } from './rules.js';
import { table } from './sim.js';

const TYPICAL = -22; // league average over weeks 1-10
const TRUST = 5;     // weeks of history that count as much as the league average

// What each team would be expected to score in a finished week with good play.
export function weekExpected({ matchups, projections, scoring, positions, n = 300 }) {
  const slots = positions.filter(isStartingSlot), dates = [...new Set(projections.map(r => r.date))].sort(), by = {}, out = {};
  for (const r of projections) (by[r.player_id] ??= []).push(r);
  const nobody = { slots: [], players: [] };
  for (const m of matchups) {
    const players = (m.players || []).filter(id => by[id]).map(id => ({ id, pos: by[id][0].player?.fantasy_positions || [], slot: -1, lock: null, held: null,
      games: by[id].map(r => { const mean = score(r.stats, scoring); return { id: r.game_id, day: dates.indexOf(r.date), state: 'next', mean, p: mean > 1 ? .97 : 0 }; }) }));
    if (players.length) out[m.roster_id] = Math.round(table({ me: { slots, players }, opp: nobody, days: dates.length, today: 0, n, seed: m.roster_id }).run().me * 10) / 10;
  }
  return out;
}

// expected: { week: { rosterId: points } } for finished weeks; total: the official season total.
export function shortfall(expected, rosterId, total) {
  const weeks = Object.values(expected || {}).map(w => w[rosterId]).filter(v => v != null);
  if (!weeks.length || !(total > 0)) return TYPICAL;
  const gap = total / weeks.length - weeks.reduce((t, v) => t + v, 0) / weeks.length;
  return Math.round((gap * weeks.length + TYPICAL * TRUST) / (weeks.length + TRUST) * 10) / 10;
}
