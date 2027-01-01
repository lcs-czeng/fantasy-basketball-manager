// Every sentence that depends on numbers, in one place.
import { ENOUGH, dueBack } from '../engine/rules.js';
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
  const back = dueBack(p, now), due = p.status && back ? `maybe back ${monthDay(back).replace(' ', '\u00a0')}` : '';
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

// How to pitch a trade. f: the facts from engine/pitch.js, r: what the trade does, who: id -> player.
const last = (ids, who) => both(ids.map(id => who(id).name)), are = ids => ids.length > 1 ? 'are' : 'is', maybe = date => date ? `, maybe ${monthDay(date).replace(' ', '\u00a0')}` : '';
const ordinal = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

export function message(f, r, who) {
  const full = ids => both(ids.map(id => who(id).full)), n = r.give.length, start = !f.starts.length ? '' : f.starts.length < n ? `${last(f.starts, who)} would start for you` : `${n > 2 ? "they'd all" : n > 1 ? "they'd both" : "he'd"} start for you`;
  const why = [f.deep && "I've got more depth than I can start", start].filter(Boolean).join(', and '), ask = f.deals?.n === 0 ? `are you open to a trade? I'd like ${full(r.get)}, and` : `would you move ${full(r.get)}?`;
  return [`Hey, ${ask} ${stop(`I'd give you ${full(r.give)}`)}`, why && `${why[0].toUpperCase()}${why.slice(1)}.`, "If that's not it, who do you like on my team?"].filter(Boolean).join(' ');
}
// The best moment for the offer. Empty when nobody is hurt, because then any time will do. late: what the trade is worth if the hurt
// players he'd get miss another month. If that's little, he's better off waiting for news, even if it raises the price.
export function timing(f, who, late) {
  if (!late) return moment(f, who);
  const firm = Math.min(late.gain, late.steady) > 0, many = f.before.length > 1;
  return `${firm ? moment(f, who) : `Once ${last(f.before, who)} ${are(f.before)} cleared to play.`} If ${many ? 'they miss' : 'he misses'} another month, it's ${firm ? 'still' : 'only'} ${gain(late.gain)} a week, or ${gain(late.steady)} if averages hold.`;
}
function moment(f, who) {
  const mine = `${last(f.wait, who)} ${are(f.wait)}`, theirs = last(f.before, who), him = f.before.length > 1 ? 'them' : 'him', hard = 'Hurt players are a harder sell';
  if (!f.wait.length) return f.before.length ? `Before ${theirs} ${are(f.before)} back${maybe(f.returns)}. Good news on ${him} raises the price.` : '';
  if (!f.before.length) return `After ${mine} back${maybe(f.until)}. ${hard}.`;
  if (f.until && f.returns && f.until >= f.returns) return `Now. ${theirs} may be back as soon as ${mine}, and good news on ${him} raises the price.`;
  return `After ${mine} back${f.until ? `${maybe(f.until)},` : ''} and before ${theirs} ${are(f.before)}${maybe(f.returns)}. ${hard}, and good news on ${theirs} raises the price.`;
}
export function inFavour(f, r, who) {
  const out = [], n = r.give.length, over = f.over.length ? `, ahead of ${both(f.over.map(id => who(id).gp >= ENOUGH ? `${who(id).name} (${one(who(id).avg)})` : who(id).name))}` : '', from = list => both(list.map(([id, k]) => `${k || 'none'} from ${who(id).name}`));
  if (f.starts.length) out.push(f.starts.length < n ? `Lead with ${last(f.starts, who)}, who'd start for them by season average${over}.` : `${last(f.starts, who)} would ${n > 2 ? 'all ' : n > 1 ? 'both ' : ''}start for them by season average${over}.`);
  if (r.theirs >= 1) out.push(`By projection it helps them too, by about ${one(r.theirs)} a week.`);
  if (r.edge >= 2) out.push("By season average they come out ahead, so don't add anyone yet.");
  if (f.paid && !f.paid.more) out.push(`${stop(`They only gave up ${last(f.paid.gave, who)} to get ${last(f.paid.got, who)}`)} You're offering more.`);
  if (f.deals?.n > 2) out.push(`They've made ${f.deals.n} trades${f.deals.most ? ', the most in the league' : ' this season'}, so they're open to deals.`);
  if (f.games) out.push(stop(`They'd get more games next week: ${from(f.games.give)}, against ${from(f.games.get)}`));
  return out.slice(0, 3);
}
export function watchOut(f, r, who) {
  const out = [], n = r.give.length, no = why => `Expect a first no. ${stop(why)}`, drop = r.theirDrop;
  if (r.gain <= -1) out.push(`This costs you about ${one(-r.gain)} a week, so change it before you send it.`);
  if (r.edge < -2) out.push(no('By season average they come out behind'));
  else if (f.paid?.more) out.push(no(`They gave up ${last(f.paid.gave, who)} to get ${last(f.paid.got, who)}`));
  else if (!f.starts.length) out.push(no(`${n > 2 ? 'None of your players would' : n > 1 ? 'Neither player would' : "He wouldn't"} start for them by season average`));
  else if (f.deals?.n === 0) out.push("Give it time. They haven't made a trade this season.");
  if (f.admit.length) out.push(`Say up front that ${last(f.admit, who)} ${are(f.admit)} hurt. They'll see it anyway.`);
  if (drop.length) out.push(`${stop(`They'd have to drop ${drop.length > 1 ? `${drop.length} players` : 'someone'}, likely ${last(drop, who)}`)} If that's the problem, offer to take ${drop.length > 1 ? 'them' : 'him'} in the deal.`);
  if (r.theirs <= -1) out.push(`Don't bring up projections. By those, this costs them about ${one(-r.theirs)} a week.${r.edge < -2 ? '' : ' If they come up, stick to season averages.'}`);
  if (f.close) out.push(`Don't bring up the standings. You're ${ordinal(f.close.me)}, they're ${ordinal(f.close.them)} and only ${f.close.cut} make the playoffs.`);
  return out.slice(0, 4);
}
// When to use another offer, and what it is. 'next' is the best trade with someone else.
export const backup = (x, who) => x.kind === 'more' ? ['They want more', `Add ${who(x.player).name}`] : x.kind === 'instead' ? [`They don't want ${who(x.out).name}`, `Offer ${who(x.player).name} instead`]
  : [x.better ? 'A better trade for you' : "It's still no", `${last(x.give, who)} to ${x.name} for ${last(x.get, who)}`];
