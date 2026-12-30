// Sleeper's own projected total, worked out from a real lineup: locked scores, plus the last game of the week for
// everyone else in the lineup, because that is what counts when nothing is locked. It expects no choices to be made,
// so it runs lower than the app's likely final. sure: every score has been marked locked or not.
export function sleeperTotal(side) {
  let total = 0;
  for (const p of side.players) {
    if (p.slot < 0 && !p.lock) continue;
    const last = p.games.at(-1);
    total += p.lock ? p.lock.score : !last ? 0 : last.state === 'next' ? last.base : last.mean;
  }
  return { total, sure: !side.players.some(p => p.ask) };
}
