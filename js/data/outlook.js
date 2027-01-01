// The rest of the season: every team's players and what each is projected to score in the coming weeks.
import { get } from './load.js';
import { plain, standing, teamName } from './week.js';
import { score, isStartingSlot } from '../engine/rules.js';

const API = 'https://api.sleeper.com', FRESH = 12 * 3600e3; // the long-range projections change every few days, next week's daily
const mean = a => a.length ? a.reduce((t, x) => t + x, 0) / a.length : 0, tenth = x => Math.round(x * 10) / 10;

// A trade made now counts from next week, because the league reviews it first. Sleeper's round types: 0 one week each, 1 a two-week final, 2 two weeks each.
export function remaining(week, { deadline, playoffs, teams, type } = {}) {
  const last = playoffs ? playoffs + Math.ceil(Math.log2(teams || 1)) * (type === 2 ? 2 : 1) + (type === 1 ? 1 : 0) - 1 : 25, by = deadline > 0 && deadline < 99 ? deadline : null;
  return { weeks: Array.from({ length: Math.max(0, last - week) }, (_, i) => week + 1 + i), playoffs: playoffs || null, deadline: by, closed: by != null && week > by };
}

// games: player id -> [[day, points]]. The zero games of injured players stay, so it's known how much they'll miss.
export function trimWeek(rows, scoring) {
  const dates = [...new Set(rows.map(r => r.date))].sort(), games = {};
  for (const r of rows) { const points = tenth(score(r.stats, scoring)); if (points > 1) (games[r.player_id] ??= []).push([dates.indexOf(r.date), points]); else if (r.player?.injury_status) (games[r.player_id] ??= []).push([dates.indexOf(r.date), 0]); }
  return { days: dates.length, games };
}

const people = rows => Object.fromEntries(rows.map(r => [r.player_id, [r.player?.first_name || '', r.player?.last_name || '', r.player?.fantasy_positions || [], r.team || r.player?.team || '', r.player?.injury_status || null]]));
const twice = async url => { try { return await get(url, 45e3); } catch { return get(url, 60e3); } };

// Downloads what is missing or old, a few at a time, and hands over each part as it arrives. known: week (or 'averages') -> when it was read.
export async function loadOutlook({ season, weeks, scoring, known = {} }, onPart, now = Date.now()) {
  const at = new Date(now).toISOString(), due = k => !(now - Date.parse(known[k]) < FRESH), todo = weeks.filter(due), failed = [];
  const reader = async () => {
    for (let w; (w = todo.shift()) != null;) try {
      const rows = await twice(`${API}/projections/nba/${season}/${w}?season_type=regular`), value = trimWeek(rows, scoring);
      onPart({ week: w, value: { at, ...value }, people: people(rows.filter(r => value.games[r.player_id])) });
    } catch { failed.push(w); }
  };
  const averages = async () => {
    if (due('averages')) try {
      const rows = (await twice(`${API}/stats/nba/${season}?season_type=regular`)).filter(r => r.stats?.gp);
      onPart({ at, averages: Object.fromEntries(rows.map(r => [r.player_id, [tenth(score(r.stats, scoring) / r.stats.gp), r.stats.gp]])), people: people(rows) });
    } catch { failed.push('averages'); }
  };
  await Promise.all([averages(), reader(), reader(), reader(), reader()]);
  return { failed: failed.sort() };
}

// plan: trades to treat as done, [{ team, give, get, drop }]. One that no longer fits the real rosters is left out.
export function buildLeague(raw, outlook, plan = []) {
  const { weeks: want, playoffs, deadline, closed } = remaining(raw.week, raw.league.trade), positions = raw.league.roster_positions.filter(p => p !== 'IR' && p !== 'TAXI');
  const weeks = want.filter(w => Object.keys(outlook.weeks[w]?.games || {}).length).map(w => ({ week: w, days: outlook.weeks[w].days, games: outlook.weeks[w].games }));
  const teams = raw.rosters.map(r => { const u = raw.users.find(x => x.user_id === r.owner_id), s = r.settings || {};
    return { id: r.roster_id, name: teamName(u, r.roster_id), manager: u?.display_name || '', record: `${s.wins ?? 0}-${s.losses ?? 0}`, ids: [...r.players || []], reserve: [...r.reserve || []] }; });
  const me = teams.find(t => t.id === raw.rosterId), kept = [];
  for (const p of plan) {
    const them = teams.find(t => t.id === p.team); if (!them || !p.give.every(id => me.ids.includes(id)) || !p.get.every(id => them.ids.includes(id))) continue;
    me.ids = [...me.ids.filter(id => !p.give.includes(id) && !p.drop?.includes(id)), ...p.get]; them.ids = [...them.ids.filter(id => !p.get.includes(id)), ...p.give]; kept.push(p);
  }
  for (const t of teams) { t.reserve = t.reserve.filter(id => t.ids.includes(id)); t.open = positions.length - (t.ids.length - t.reserve.length); }

  const player = id => {
    const [first = '', last = '', pos = [], team = '', status = null] = outlook.people[id] || [], [avg = 0, gp = 0] = outlook.averages[id] || [];
    const games = weeks.flatMap(w => w.games[id] || []), plays = games.filter(g => g[1] > 1), note = raw.notes?.[plain(`${first} ${last}`)] || null;
    return { id, name: last || `Player ${id}`, full: `${first} ${last}`.trim() || `Player ${id}`, pos, team, status: standing(note, status, null), note, avg, gp, proj: tenth(mean(plays.map(g => g[1]))), left: plays.length, share: games.length ? plays.length / games.length : 0 };
  };
  const owned = new Set(teams.flatMap(t => t.ids)), players = Object.fromEntries([...owned].map(id => [id, player(id)]));
  const free = [...new Set(weeks.flatMap(w => Object.keys(w.games)))].filter(id => !owned.has(id)).map(player).filter(p => p.left).sort((a, b) => b.proj * b.share - a.proj * a.share).slice(0, 30);
  for (const p of free) players[p.id] = p;
  return { me: raw.rosterId, slots: raw.league.roster_positions.filter(isStartingSlot), limit: positions.length, weeks, playoffs, deadline, closed, missing: want.filter(w => !outlook.weeks[w]).length, teams, players, free: free.map(p => p.id), plan: kept, stale: plan.length - kept.length };
}
