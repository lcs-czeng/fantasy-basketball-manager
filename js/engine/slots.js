// Which slot a player can be locked in, and the moves that get him there. Sleeper lets starters trade slots after they
// play and keep the score, but a benched player loses it, and a locked player can't move.
import { eligible } from './rules.js';

// board: { slots: [name], players, seats: [player id or null per slot], fixed: Set of slots that can't change }
// Finds the fewest moves (at most two) that put the player in a slot, or null when there's no safe way.
export function route({ slots, players, seats, fixed }, id, to) {
  const by = new Map(players.map(p => [p.id, p])), fits = (who, i) => who == null || eligible(slots[i], by.get(who).pos);
  const stuck = i => fixed.has(i) || by.get(seats[i])?.games.some(g => g.state === 'live');
  if (fixed.has(to) || !fits(id, to) || !seats.includes(id)) return null;
  if (seats[to] === id) return { steps: [], seats };
  const loose = slots.map((_, i) => i).filter(i => !stuck(i));
  let level = [{ steps: [], seats }];
  for (let depth = 0; depth < 2; depth++) {
    const following = [];
    for (const s of level) {
      for (const i of loose) for (const j of loose) {
        const a = s.seats[i], b = s.seats[j];
        if (i === j || a == null || (b != null && i > j) || !fits(a, j) || !fits(b, i)) continue;
        const moved = s.seats.slice(); moved[i] = b; moved[j] = a;
        const step = b == null ? { move: a, to: j } : { swap: a === id || b !== id ? [a, b] : [b, a] }, state = { steps: [...s.steps, step], seats: moved };
        if (moved[to] === id) return state;
        following.push(state);
      }
    }
    // Only as a last resort, and only someone with no score left to lose.
    for (const s of level) for (const i of loose) { const a = s.seats[i]; if (a != null && a !== id && !by.get(a).held) { const moved = s.seats.slice(); moved[i] = null; following.push({ steps: [...s.steps, { bench: a }], seats: moved }); } }
    level = following;
  }
  return null;
}

// Every kind of slot he could be locked in. Two UTIL slots are the same choice, so only the easier one is listed.
export function options(board, id) {
  const best = new Map();
  board.slots.forEach((name, i) => { const r = route(board, id, i), o = best.get(name); if (r && (!o || r.steps.length < o.steps.length)) best.set(name, { i, name, ...r }); });
  return [...best.values()];
}
