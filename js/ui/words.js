// Every sentence that depends on numbers, in one place.
import { ENOUGH } from '../engine/rules.js';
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

// Trades.
export const gain = n => { const x = Math.round(Math.abs(n) * 10) / 10; return `${x ? n > 0 ? '+' : '−' : ''}${x.toFixed(1)}`; };
export const both = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const stop = text => text.endsWith('.') ? text : `${text}.`; // "Jackson Jr." brings its own
export const planned = (team, give, get) => `${stop(`Planned with ${team}: ${both(give)} for ${both(get)}`)} Everything here counts it as done.`;
export const span = weeks => weeks.length === 1 ? `week ${weeks[0].week}` : `weeks ${weeks[0].week} to ${weeks.at(-1).week}`;
// edge: season-average points the other side gains. Real trades in this league were about 2 apart.
export const looks = edge => edge >= 2 ? 'Looks good for them' : edge >= -2 ? 'Looks even to them' : edge >= -4 ? 'They may want more' : "They'd probably say no";
const monthDay = date => new Date(date + 'T12:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export function condition(p, now = new Date()) {
  const back = p.note?.back, due = p.status && /^\d{4}-\d\d-\d\d$/.test(back) && Date.parse(back) > now ? `maybe back ${monthDay(back).replace(' ', '\u00a0')}` : '';
  const gap = p.filled ? `No numbers from Sleeper for ${p.filled === 1 ? '1 week' : `${p.filled} weeks`} yet, so the app fills ${p.filled === 1 ? 'it' : 'them'} in` : '', text = [p.status, due, p.left ? '' : 'no games projected'].filter(Boolean).join(', ');
  return [text && text[0].toUpperCase() + text.slice(1), gap].filter(Boolean).join('. ');
}
// What else happens to the two rosters. name: id -> name.
export function afterwards(t, name) {
  const out = [], helps = ids => `${both(ids.map(name))} ${ids.length > 1 ? 'help' : 'helps'} you least`;
  if (t.drop.length) out.push(`You'd also have to drop ${t.drop.length > 1 ? `${t.drop.length} players` : 'someone'}. ${helps(t.drop)}.`);
  if (t.open && t.give.length > t.get.length) out.push(t.pickup ? `You'd have an open roster spot. The best free agent for it is ${name(t.pickup.id)}, about ${gain(t.pickup.gain)} a week more.` : "You'd have an open roster spot, but no free agent would add much.");
  if (t.theirDrop.length) out.push(stop(`They'd also have to drop ${t.theirDrop.length > 1 ? `${t.theirDrop.length} players` : 'someone'}, likely ${both(t.theirDrop.map(name))}`));
  return out;
}
const progress = (what, done, of) => of ? `${what}, ${done} of ${of}` : what;
export const reading = (done, of) => progress('Reading the coming weeks', done, of);
export const checking = (done, of) => progress('Checking trades', done, of);
export const leftOut = (n, of) => `${n} of the ${of} weeks left couldn't be read, so these numbers leave ${n === 1 ? 'it' : 'them'} out.`;
export const average = p => p.gp >= ENOUGH ? one(p.avg) : '–';
export const form = p => `avg ${average(p)}, proj ${p.proj ? one(p.proj) : '–'}`;
export const steady = n => `${gain(n)} if averages hold.`;
export const theirSide = n => +one(n) === 0 ? 'By projection it changes nothing for them.' : n < 0 ? `By projection it costs them ${one(-n)} a week.` : `By projection it adds ${one(n)} a week for them.`;
