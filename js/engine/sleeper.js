// Sleeper's own projected total, worked out from a real lineup: locked scores, plus the last game of the week for
// everyone else in the lineup, because that is what counts when nothing is locked. It expects no choices to be made,
// so it runs lower than the app's likely final. guesses: locks the app assumes for an opponent.
export function sleeperTotal(side, guesses = {}) {
  let total = 0, sure = true;
  for (const p of side.players) {
    if (p.slot < 0 && !p.lock) continue;
    const lock = p.lock || (!p.open && guesses[p.id]), last = p.games.at(-1);
    total += lock ? lock.score : !last ? 0 : last.state === 'next' ? last.base : last.mean;
    if (!p.lock && !p.open && p.games.some(g => g.state === 'done' && !g.dnp)) sure = false;
  }
  return { total, sure };
}
