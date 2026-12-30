// Turns the week into: win odds, projected totals, lock or pass calls, and who to start today.
import { table, estimateLocks } from './sim.js';
import { bestLineup, eligible, narrower } from './rules.js';
import { options } from './slots.js';
import { chanceAbove, spread, BIAS } from './range.js';

export const CLOSE = .015; // under 1.5 points of win odds is a close call

// The slot that leaves the best rest of the week. When the odds can't separate them, projected points decide, then the
// slot fewest of his other players could fill. Two moves have to earn something; they never settle a tie.
function pick(list) {
  if (!list.length) return null;
  const win = Math.max(...list.map(o => o.win)), near = list.filter(o => o.win > win - .005), me = Math.max(...near.map(o => o.me)), top = near.filter(o => o.me > me - .5);
  const tied = list.filter(o => top.includes(o) || top.some(t => narrower(o.name, t.name)));
  const best = [...tied].sort((x, y) => (x.steps.length > 1) - (y.steps.length > 1) || x.others - y.others || x.steps.length - y.steps.length)[0], rest = list.filter(o => o !== best);
  return { ...best, only: !rest.length, tie: tied.length > 1, cost: rest.length ? Math.max(0, best.me - Math.max(...rest.map(o => o.me))) : 0 };
}

export function advise(week, { n = 4000, seed = 1 } = {}) {
  const { days, today, me } = week, opp = estimateLocks(week.opp, week);
  const t = table({ me, opp, days, today, n, seed });
  // Where everyone sits now. A locked player holds his slot.
  const seats = me.slots.map((_, i) => (me.players.find(p => p.lock?.slot === i) || me.players.find(p => p.slot === i && !p.lock))?.id ?? null);
  const fixed = new Set(me.players.filter(p => p.lock).map(p => p.lock.slot));
  const slotFor = (p, board, force) => {
    const rest = me.players.filter(o => o.id !== p.id && !o.lock && typeof force[o.id] !== 'number' && o.games.some(g => g.state !== 'done' && (g.p ?? 1) > 0));
    const list = options({ slots: me.slots, players: me.players, ...board }, p.id);
    return pick(list.map(o => ({ ...o, others: rest.filter(x => eligible(o.name, x.pos)).length, ...(list.length > 1 ? t.run({ ...force, [p.id]: o.i }, [0], Math.min(n, 1500)) : { win: 0, me: 0 }) })));
  };
  const decisions = me.players.filter(p => p.held && !p.lock).map(p => {
    const slot = slotFor(p, { seats, fixed }, {}), lock = t.run({ [p.id]: slot?.i ?? 'lock' }), pass = t.run({ [p.id]: 'pass' }), gap = lock.win - pass.win;
    const close = Math.abs(gap) < CLOSE;
    const lean = close ? (lock.me >= pass.me ? 'lock' : 'pass') : gap > 0 ? 'lock' : 'pass';
    const ahead = p.games.filter(g => g.state !== 'done').map(g => ({ id: g.id, day: g.day, mean: g.mean, beats: (g.p ?? 1) * chanceAbove(p.held.score, g.mean, spread(g.mean), BIAS) }));
    return { id: p.id, slot, score: p.held.score, deadline: p.held.deadline || null, lock, pass, call: close ? 'close' : lean, lean, ahead, beats: 1 - ahead.reduce((m, g) => m * (1 - g.beats), 1) };
  }).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9') || b.score - a.score);

  // Several locks at once: settle them in deadline order, each starting from the moves before it.
  const force = Object.fromEntries(decisions.map(d => [d.id, d.lean])), board = { seats, fixed: new Set(fixed) }, moved = [];
  for (const d of decisions) {
    if (d.lean !== 'lock' || !d.slot) continue;
    d.slot = slotFor(me.players.find(p => p.id === d.id), board, force); if (!d.slot) continue;
    d.slot.after = d.slot.steps.length ? [...moved] : []; if (d.slot.steps.length) moved.push(d.id);
    force[d.id] = d.slot.i; board.seats = d.slot.seats; board.fixed.add(d.slot.i);
  }
  // For the others, the slot to use if he locks them anyway, once the recommended locks are in.
  for (const d of decisions) if (d.lean === 'pass' && d.slot) { d.slot = slotFor(me.players.find(p => p.id === d.id), board, force); if (d.slot?.steps.length) d.slot.after = moved; }
  for (const d of decisions) if (d.slot) { const { i, name, steps, others, only, tie, cost, after = [] } = d.slot; d.slot = { i, name, steps, others, only, tie, cost, after }; }
  const now = t.run(force), used = new Set(me.players.filter(p => p.lock).map(p => p.lock.slot));
  const locking = new Set(decisions.filter(d => d.lean === 'lock').map(d => d.id));
  for (const id of locking) used.add(decisions.find(d => d.id === id).slot?.i ?? me.players.find(p => p.id === id).slot);
  const slots = me.slots.map((name, i) => ({ i, name })).filter(s => !used.has(s.i));
  const pool = me.players.filter(p => !p.lock && !locking.has(p.id)).flatMap(p => p.games.filter(g => g.day === today && g.state === 'next' && (g.p ?? 1) > 0).map(g => ({ id: p.id, pos: p.pos, value: g.mean * (g.p ?? 1) })));
  const starts = [...bestLineup(pool, slots)].map(([slot, id]) => ({ slot, id })).sort((a, b) => a.slot - b.slot);
  return { win: now.win, me: now.me, opp: t.opp, decisions, starts, oppLocks: Object.fromEntries(opp.players.filter(p => p.lock).map(p => [p.id, p.lock])) };
}
