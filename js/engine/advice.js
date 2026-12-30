// Turns the week into: win odds, projected totals, lock or pass calls, and who to start today.
import { table, estimateLocks } from './sim.js';
import { bestLineup } from './rules.js';
import { chanceAbove, spread, BIAS } from './range.js';

export const CLOSE = .015; // under 1.5 points of win odds is a close call

export function advise(week, { n = 4000, seed = 1 } = {}) {
  const { days, today, me } = week, opp = estimateLocks(week.opp, week);
  const t = table({ me, opp, days, today, n, seed });
  const decisions = me.players.filter(p => p.held && !p.lock).map(p => {
    const lock = t.run({ [p.id]: 'lock' }), pass = t.run({ [p.id]: 'pass' }), gap = lock.win - pass.win;
    const close = Math.abs(gap) < CLOSE;
    const lean = close ? (lock.me >= pass.me ? 'lock' : 'pass') : gap > 0 ? 'lock' : 'pass';
    const ahead = p.games.filter(g => g.state !== 'done').map(g => ({ id: g.id, day: g.day, mean: g.mean, beats: (g.p ?? 1) * chanceAbove(p.held.score, g.mean, spread(g.mean), BIAS) }));
    return { id: p.id, score: p.held.score, deadline: p.held.deadline || null, lock, pass, call: close ? 'close' : lean, lean, ahead, beats: 1 - ahead.reduce((m, g) => m * (1 - g.beats), 1) };
  }).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9') || b.score - a.score);

  const force = Object.fromEntries(decisions.map(d => [d.id, d.lean]));
  const now = t.run(force), used = new Set(me.players.filter(p => p.lock).map(p => p.lock.slot));
  const locking = new Set(decisions.filter(d => d.lean === 'lock').map(d => d.id));
  for (const id of locking) used.add(me.players.find(p => p.id === id).slot);
  const slots = me.slots.map((name, i) => ({ i, name })).filter(s => !used.has(s.i));
  const pool = me.players.filter(p => !p.lock && !locking.has(p.id)).flatMap(p => p.games.filter(g => g.day === today && g.state === 'next' && (g.p ?? 1) > 0).map(g => ({ id: p.id, pos: p.pos, value: g.mean * (g.p ?? 1) })));
  const starts = [...bestLineup(pool, slots)].map(([slot, id]) => ({ slot, id })).sort((a, b) => a.slot - b.slot);
  return { win: now.win, me: now.me, opp: t.opp, decisions, starts, oppLocks: Object.fromEntries(opp.players.filter(p => p.lock).map(p => [p.id, p.lock])) };
}
