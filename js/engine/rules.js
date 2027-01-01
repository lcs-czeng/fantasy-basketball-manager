// League rules: fantasy points, which positions fit which slot, and the best lineup.
const FITS = { PG: ['PG'], SG: ['SG'], G: ['PG', 'SG'], SF: ['SF'], PF: ['PF'], F: ['SF', 'PF'], C: ['C'], UTIL: ['PG', 'SG', 'SF', 'PF', 'C'] };

export const isStartingSlot = name => name in FITS;
export const eligible = (slot, positions) => positions.some(p => FITS[slot]?.includes(p));
// Everyone who fits slot a also fits slot b, so filling a and keeping b open can't be the worse choice.
export const narrower = (a, b) => a !== b && FITS[a].every(x => FITS[b].includes(x));

export function score(stats, scoring) {
  let total = 0;
  for (const k in scoring) total += (stats[k] || 0) * scoring[k];
  return Math.round(total * 100) / 100;
}

// Highest total value, one player per slot. Values belong to players, not slots, so taking players
// best first and reshuffling the ones already placed (an augmenting path) gives the true best.
export function bestLineup(players, slots) {
  const at = new Map(); // slot index -> player
  const place = (p, seen) => {
    for (const s of slots) {
      if (seen.has(s.i) || !eligible(s.name, p.pos)) continue;
      seen.add(s.i);
      if (!at.has(s.i) || place(at.get(s.i), seen)) { at.set(s.i, p); return true; }
    }
    return false;
  };
  for (const p of [...players].sort((a, b) => b.value - a.value)) place(p, new Set());
  return new Map([...at].map(([i, p]) => [i, p.id]));
}

export const ENOUGH = 5; // games before a season average means something
export const isOut = p => /^(out|ir|dnr|doubt)/i.test(p.status || '');
// The return date ESPN gives for a hurt player, unless it has passed.
export const dueBack = (p, now) => /^\d{4}-\d\d-\d\d$/.test(p.note?.back) && Date.parse(p.note.back) > now ? p.note.back : null;
