// Every sentence that depends on numbers, in one place.
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const one = n => (Math.round(n * 10) / 10).toFixed(1);
export const pct = p => p >= .995 ? 'over 99%' : p <= .005 ? 'under 1%' : `${Math.round(p * 100)}%`;
export const dayName = date => DAY[new Date(date + 'T12:00Z').getUTCDay()];
export const clock = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const sameDay = (iso, now = new Date()) => new Date(iso).toDateString() === now.toDateString();
export const when = (iso, now = new Date()) => sameDay(iso, now) ? clock(iso) : `${DAY[new Date(iso).getDay()]} ${clock(iso)}`;
const foe = g => `${g.home ? 'vs' : 'at'} ${g.vs}`;
// Coming games use the local day and time; the league's own day is used once a game is played.
export const vs = g => g.tip && g.state === 'next' ? `${when(g.tip)} ${foe(g)}` : `${dayName(g.date)} ${foe(g)}`;
const games = n => n === 1 ? '1 game' : `${n} games`;

export function odds(p) {
  if (p < .02) return 'almost no chance'; if (p > .93) return 'very likely';
  if (Math.abs(p - .5) < .05) return 'an even chance';
  const [a, b] = [[1, 20], [1, 10], [1, 8], [1, 6], [1, 5], [1, 4], [1, 3], [2, 5], [3, 5], [2, 3], [3, 4], [4, 5], [9, 10]].reduce((m, f) => Math.abs(f[0] / f[1] - p) < Math.abs(m[0] / m[1] - p) ? f : m);
  return `about a ${a} in ${b} chance`;
}
export function headline(d, name) {
  if (d.call === 'lock') return `Lock ${name} at ${one(d.score)}${d.slot ? ` in ${d.slot.name}` : ''}`;
  if (d.call === 'pass') return `Pass on ${name}'s ${one(d.score)}`;
  return `${name} at ${one(d.score)} is close`;
}
export function reason(d, p) {
  const n = d.ahead.length;
  if (!n) return 'He has no games left, so this is his score either way. Lock it to be safe.';
  const chance = odds(d.beats), tail = `he beats ${one(d.score)} in his ${games(n)} left`;
  const base = `He averages ${one(p.avg)}. ${chance === 'very likely' ? `It's very likely ${tail}` : chance === 'almost no chance' ? `There's almost no chance ${tail}` : `There's ${chance} ${tail}`}.`;
  return d.call === 'close' ? `${base} The odds are nearly even either way. I lean ${d.lean}.` : base;
}
export const age = (iso, now = Date.now()) => { const m = Math.round((now - Date.parse(iso)) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2160 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };

// Where to lock a player: the moves to make in Sleeper, then why. names: player id -> name, slots: slot names in order.
export function slotMoves(s, id, names, slots) {
  const step = x => x.swap ? `swap ${names[x.swap[0]]} with ${names[x.swap[1]]}` : x.bench ? `bench ${names[x.bench]}` : `move ${names[x.move]} to ${slots[x.to]}`;
  if (!s.steps.length) return `Lock ${names[id]} in ${s.name}, where he is now.`;
  return `${s.after.length ? `After locking ${s.after.map(i => names[i]).join(' and ')}` : 'In Sleeper'}, ${s.steps.map(step).join(', then ')}. Then lock ${names[id]} in ${s.name}.`;
}
export function slotReason(s) {
  if (s.only) return `${s.name} is the only open slot he can take.`;
  if (s.tie) return s.steps.length ? `More than one slot gives about the same odds, but ${s.others ? `only ${s.others}` : 'none'} of your other players could fill ${s.name}. Using it keeps the easier slots open.` : 'More than one slot gives about the same odds, so there is no need to move him.';
  return s.cost >= 1 ? `Any other slot would cost you about ${Math.round(s.cost)} ${Math.round(s.cost) === 1 ? 'point' : 'points'}.` : 'It gives you the best odds with the players you have left.';
}
