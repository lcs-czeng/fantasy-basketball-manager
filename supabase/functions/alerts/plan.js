// Decides what deserves an alert, when, and what it says. No network here, so it can be tested.
import { headline, slotMoves, pct, one } from '../../../js/ui/words.js';

const HOUR = 3600e3, EARLY = 2 * HOUR, GROUP = HOUR / 2, FROM = 23, TO = 8, EVENING = 21;
const parts = (t, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map(p => [p.type, p.value]));
const day = (t, tz) => { const p = parts(t, tz); return `${p.year}-${p.month}-${p.day}`; };

export const quiet = (t, tz) => { const h = +parts(t, tz).hour; return h >= FROM || h < TO; };
export function sendAt(deadline, tz) {
  let t = new Date(Date.parse(deadline) - EARLY);
  if (quiet(t, tz)) { while (+parts(t, tz).hour !== EVENING) t = new Date(+t - HOUR); t = new Date(+t - parts(t, tz).minute * 60e3); }
  return t;
}

// When the tip-off time is unknown, noon Eastern is earlier than nearly every game.
export const deadlineOf = p => p.held.deadline || (g => g && `${g.date}T17:00:00.000Z`)(p.games.find(g => g.id === p.held.before));
const nextGame = p => p.games.find(g => g.state === 'next');

export function due(week, sent, tz, now) {
  if (quiet(now, tz)) return { decisions: [], outs: [] };
  const open = week.me.players.filter(p => p.held && !p.lock && !sent.has(`due|${p.id}|${p.held.gameId}`)).map(p => ({ id: p.id, by: deadlineOf(p) })).filter(d => d.by && Date.parse(d.by) > +now).map(d => ({ ...d, at: +sendAt(d.by, tz) }));
  const ready = open.some(d => d.at <= +now) ? open.filter(d => d.at <= +now + GROUP) : [];
  const outs = week.me.players.filter(p => { const g = nextGame(p), left = g?.tip ? Date.parse(g.tip) - now : 0; return p.slot >= 0 && !p.lock && /^(out|doubtful|ir|sus)/i.test(p.status || '') && left > 0 && left < 24 * HOUR && !sent.has(`out|${p.id}|${g.id}`); });
  return { decisions: ready.map(d => d.id), outs: outs.map(p => p.id) };
}

const clock = (iso, tz, now) => { const t = new Date(iso), time = t.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' '); return day(t, tz) === day(now, tz) ? time : day(t, tz) === day(new Date(+now + 24 * HOUR), tz) ? `${time} tomorrow` : `${time} ${t.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long' })}`; };
const before = (p, tz, now) => p.held.deadline ? `before ${clock(p.held.deadline, tz, now)}` : 'before his next game';

export function deadlineMessage(decisions, week, tz, now) {
  const by = Object.fromEntries(week.me.players.map(p => [p.id, p])), names = Object.fromEntries(week.me.players.map(p => [p.id, p.name]));
  if (decisions.length > 1) return { title: `${decisions.length} lock decisions due`, body: decisions.map(d => `${headline(d, names[d.id])} (${before(by[d.id], tz, now)})`).join('\n') };
  const [d] = decisions, moves = d.lean === 'lock' && d.slot?.steps.length ? ` ${slotMoves(d.slot, d.id, names, week.me.slots)}` : '';
  return { title: headline(d, names[d.id]), body: `Decide ${before(by[d.id], tz, now)}. ${pct(d.lock.win)} to win if you lock, ${pct(d.pass.win)} if you pass.${moves}` };
}

export function outMessage(id, week, advice, tz, now) {
  const by = Object.fromEntries(week.me.players.map(p => [p.id, p])), p = by[id], g = nextGame(p), today = g.day === week.today;
  const swap = today && advice.starts.map(s => by[s.id]).find(x => x.slot < 0), points = swap && Math.round(swap.games.find(x => x.day === g.day && x.state === 'next').mean);
  const then = swap ? `Start ${swap.name} instead (${points} projected).` : today ? 'Nobody better is free that day.' : 'Open the app to pick who starts instead.';
  const keep = p.last && (p.held || p.passed) ? ` You can still lock his ${one(p.last.score)} before then.` : '';
  return { title: `${p.full} is ${/^doubt/i.test(p.status) ? 'doubtful' : 'out'}`, body: `He's in your lineup for ${clock(g.tip, tz, now)}. ${then}${keep}` };
}

// Changes when any player in the matchup gets a new injury status.
export const fingerprint = week => [...week.me.players, ...(week.opp?.players || [])].map(p => `${p.id}:${p.status || ''}`).sort().join(',');
