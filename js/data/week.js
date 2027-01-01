// Combines Sleeper, ESPN and what he has entered into one picture of the week.
import { score, isStartingSlot } from '../engine/rules.js';
import { shortfall } from '../engine/history.js';

const ESPN = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' };
const STATE = { pre_game: 'next', in_game: 'live', complete: 'done' }; // anything else (postponed) is dropped
const HOUR = 3600e3;

export const etDate = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/ (jr|sr|ii|iii|iv)$/, '').trim();

export const teamName = (user, rosterId) => user?.metadata?.team_name?.trim() || user?.display_name || `Team ${rosterId}`;

export function tipsFrom(events) {
  const out = {};
  for (const e of events || []) for (const c of e.competitions?.[0]?.competitors || []) if (c.homeAway === 'home') {
    const t = new Date(e.date), a = c.team.abbreviation; out[`${etDate(t)}|${ESPN[a] || a}`] = t.toISOString();
  }
  return out;
}

export function notesFrom(json) {
  const out = {};
  for (const t of json?.injuries || []) for (const i of t.injuries || []) if (i.athlete?.displayName) out[plain(i.athlete.displayName)] = {
    status: i.status, date: i.date, back: i.details?.returnDate || null, text: i.shortComment || i.longComment || i.status,
    link: i.athlete.links?.find(l => l.rel?.includes('playercard'))?.href || 'https://www.espn.com/nba/injuries' };
  return out;
}

// ESPN's one-word status can lag its own text, or be about a game already played.
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function standing(note, sleeper, next) {
  const text = note?.text || '', word = text.match(/\b(questionable|doubtful|probable)\b/i)?.[1];
  if (word) return word[0].toUpperCase() + word.slice(1).toLowerCase();
  const said = text.match(/\bout for (\w+day)'s/i)?.[1], day = next && WEEKDAY[new Date(next.date + 'T12:00Z').getUTCDay()];
  if (said && day && said !== day) return 'Day to day';
  const s = note?.status || sleeper || null;
  return /^(dtd|day.to.day)$/i.test(s) ? 'Day to day' : s;
}

function chance(status, first) {
  const s = (status || '').toLowerCase();
  if (/^(out|ir|sus|dnr|na)/.test(s)) return first ? .03 : .5;
  if (/doubtful/.test(s)) return first ? .2 : .6;
  if (/gtd|day|question/.test(s)) return first ? .7 : .85;
  return .97;
}

export function buildWeek(raw, entered, { rosterId }, now = new Date()) {
  const { league, matchups, users, rosters } = raw, scoring = league.scoring_settings, slots = league.roster_positions.filter(isStartingSlot);
  const games = raw.schedule.filter(g => g.week === raw.week && STATE[g.status]), gameById = new Map(games.map(g => [g.game_id, g]));
  const all = raw.schedule.filter(g => g.week === raw.week).map(g => g.date).sort(), dates = [];
  for (let d = new Date(all[0] + 'T12:00Z'), end = all.at(-1); all.length && d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
  const date = etDate(now), today = date < dates[0] ? 0 : dates.includes(date) ? dates.indexOf(date) : dates.length;
  const info = new Map(), avg = new Map(), proj = new Map(), stat = new Map();
  for (const r of raw.averages || []) { info.set(r.player_id, r); if (r.stats?.gp) avg.set(r.player_id, score(r.stats, scoring) / r.stats.gp); }
  for (const r of raw.projections) { info.set(r.player_id, r); proj.set(r.player_id + r.game_id, r); }
  for (const r of raw.stats) stat.set(r.player_id + r.game_id, r.stats);
  const byTeam = {}; for (const g of games) for (const t of [g.home.team, g.away.team]) (byTeam[t] ??= []).push(g);
  const { locks = {}, open = {}, started = {}, passed = {}, lineups = {}, stamps = {} } = entered;

  const wasStarting = (id, slot, g, team) => {
    const said = started[`${g.id}|${id}`]; if (said != null) return said;
    const seen = lineups[g.id], tip = g.tip && Date.parse(g.tip);
    if (seen && seen.ids.some(x => team.includes(x)) && (!tip || tip - Date.parse(seen.at) < 3 * HOUR)) return seen.ids.includes(id);
    return slot >= 0;
  };

  const player = (id, starters, roster) => {
    const r = info.get(id), p = r?.player || {}, team = r?.team || p.team || '', slot = starters.indexOf(id);
    const note = raw.notes?.[plain(`${p.first_name || ''} ${p.last_name || ''}`)] || null;
    const mineGames = (byTeam[team] || []).slice().sort((a, b) => a.date.localeCompare(b.date)), status = standing(note, p.injury_status, mineGames.find(g => STATE[g.status] === 'next'));
    let first = true;
    const list = mineGames.map(g => {
      const s = stat.get(id + g.game_id), base = proj.has(id + g.game_id) ? score(proj.get(id + g.game_id).stats, scoring) : 0, state = STATE[g.status], home = g.home.team === team;
      const out = { id: g.game_id, day: dates.indexOf(g.date), date: g.date, state, home, vs: home ? g.away.team : g.home.team, tip: raw.tips?.[`${g.date}|${g.home.team}`] || null, base, mean: base, p: 1 };
      if (state === 'next') { out.p = base > 1 ? chance(status, first) : 0; first = false; }
      else {
        out.score = score(s || {}, scoring); out.mins = s?.min || 0;
        if (state === 'done') { out.dnp = !(out.mins > 0); out.mean = out.score; }
        else { out.left = Math.max(.03, 1 - out.mins / 34); out.mean = out.score + base * out.left; if (!(base > 1) && !out.mins) out.p = 0; }
      }
      return out;
    });
    // A locked player can't move, so once Sleeper has been read again its slot is the right one.
    const said = locks[id] || null, lock = said && slot >= 0 && (!said.at || raw.at > said.at) ? { ...said, slot } : said, played = list.filter(g => g.state !== 'next'), last = played.at(-1), after = list.find(g => g.state === 'next');
    const saidPass = !!last && !!passed[`${last.id}|${id}`];
    const held = !lock && !saidPass && last?.state === 'done' && !last.dnp && wasStarting(id, slot, last, roster)
      ? { score: last.score, day: last.day, gameId: last.id, deadline: after?.tip || null, before: after?.id || null } : null;
    // Sleeper doesn't publish locks, so each score of a starter is a question until it's marked locked or not.
    const scored = list.filter(g => g.state === 'done' && !g.dnp).at(-1) || null, answer = open[id], when = stamps[`open/${id}`];
    const answered = !!scored && (answer === true ? !when || scored.date <= etDate(new Date(when)) : answer === scored.id);
    return { id, name: p.last_name || id, full: `${p.first_name || ''} ${p.last_name || ''}`.trim(), pos: p.fantasy_positions || [], team, status, note, slot, avg: Math.round((avg.get(id) || 0) * 10) / 10, games: list, lock, held, passed: !lock && saidPass, last: scored, ask: slot >= 0 && !lock && !!scored && !answered };
  };

  const side = m => {
    const ro = rosters.find(r => r.roster_id === m.roster_id) || {}, u = users.find(x => x.user_id === ro.owner_id), s = ro.settings || {};
    return { rosterId: m.roster_id, name: teamName(u, m.roster_id), record: `${s.wins ?? 0}-${s.losses ?? 0}`, slots,
      gap: shortfall(raw.expected, m.roster_id, (s.fpts || 0) + (s.fpts_decimal || 0) / 100), players: (m.players || []).map(id => player(id, m.starters || [], m.players)) };
  };
  const mine = matchups.find(m => m.roster_id === rosterId), other = mine?.matchup_id != null && matchups.find(m => m.matchup_id === mine.matchup_id && m.roster_id !== rosterId);
  return { week: raw.week, league: league.name, dates, days: dates.length, today, me: mine ? side(mine) : null, opp: other ? side(other) : null };
}
