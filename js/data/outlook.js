// The rest of the season: every team's players and what each is projected to score in the coming weeks. Also the trades made so far.
import { get } from './load.js';
import { plain, standing, teamName } from './week.js';
import { score, isStartingSlot } from '../engine/rules.js';

const API = 'https://api.sleeper.com', V1 = 'https://api.sleeper.app/v1', FRESH = 12 * 3600e3; // the long-range projections change every few days, next week's daily
const mean = a => a.length ? a.reduce((t, x) => t + x, 0) / a.length : 0, tenth = x => Math.round(x * 10) / 10;

// A trade made now counts from next week, because the league reviews it first. Sleeper's round types: 0 one week each, 1 a two-week final, 2 two weeks each.
export function remaining(week, { deadline, playoffs, teams, type } = {}) {
  const last = playoffs ? playoffs + Math.ceil(Math.log2(teams || 1)) * (type === 2 ? 2 : 1) + (type === 1 ? 1 : 0) - 1 : 25, by = deadline > 0 && deadline < 99 ? deadline : null;
  return { weeks: Array.from({ length: Math.max(0, last - week) }, (_, i) => week + 1 + i), playoffs: playoffs || null, deadline: by, closed: by != null && week > by };
}

// games: player id -> [[day, points]]. The zero games of injured players stay, so it's known how much they'll miss. A player who
// is listed with nothing worth counting gets an empty list, so he isn't taken for one Sleeper left out. teams: when each plays.
export function trimWeek(rows, scoring) {
  const dates = [...new Set(rows.map(r => r.date))].sort(), games = {}, teams = {};
  for (const r of rows) {
    const points = tenth(score(r.stats, scoring)), day = dates.indexOf(r.date), list = games[r.player_id] ??= [], plays = teams[r.team] ??= [];
    if (points > 1) list.push([day, points]); else if (r.player?.injury_status) list.push([day, 0]);
    if (!plays.includes(day)) plays.push(day);
  }
  for (const t in teams) teams[t].sort((a, b) => a - b);
  return { days: dates.length, games, teams };
}

const people = rows => Object.fromEntries(rows.map(({ player_id, player = {}, team }) => [player_id, [player.first_name || '', player.last_name || '', player.fantasy_positions || [], ('team' in player ? player.team : team) || '', player.injury_status || null]]));
const twice = async url => { try { return await get(url, 45e3); } catch { return get(url, 60e3); } };

// Who got whom in each trade. adds and drops: player id -> the roster he went to, or left.
const trimTrades = rows => rows.filter(x => x.type === 'trade' && x.status === 'complete').sort((a, b) => a.created - b.created)
  .map(x => ({ at: x.created, adds: x.adds || {}, drops: x.drops || {}, extra: !!(x.draft_picks?.length || x.waiver_budget?.length) }));

// What is kept on the device: { weeks, people, averages, at, trades, tradesAt }. ages: week (or 'averages', 'trades') -> when it was read.
export const ages = o => ({ ...Object.fromEntries(Object.entries(o.weeks).map(([w, v]) => [w, v.at])), averages: o.at, trades: o.tradesAt });
export const due = (known, weeks, now = Date.now()) => ['averages', 'trades', ...weeks].filter(k => !(now - Date.parse(known[k]) < FRESH));
export function add(o, part, weeks) {
  const all = part.week ? { ...o.weeks, [part.week]: part.value } : o.weeks;
  return { weeks: Object.fromEntries(Object.entries(all).filter(([w]) => weeks.includes(+w))), people: { ...o.people, ...part.people }, averages: part.averages || o.averages, at: part.averages ? part.at : o.at, trades: part.trades || o.trades, tradesAt: part.trades ? part.at : o.tradesAt };
}

// Downloads what is missing or old, a few at a time, and hands over each part as it arrives.
export async function loadOutlook({ season, weeks, scoring, leagueId, week, known = {} }, onPart, now = Date.now()) {
  const at = new Date(now).toISOString(), want = due(known, weeks, now), todo = weeks.filter(w => want.includes(w)), failed = [];
  const reader = async () => {
    for (let w; (w = todo.shift()) != null;) try {
      const rows = await twice(`${API}/projections/nba/${season}/${w}?season_type=regular`), value = trimWeek(rows, scoring);
      onPart({ week: w, value: { at, ...value }, people: people(rows.filter(r => value.games[r.player_id])) });
    } catch { failed.push(w); }
  };
  const averages = async () => {
    if (want.includes('averages')) try {
      const rows = (await twice(`${API}/stats/nba/${season}?season_type=regular`)).filter(r => r.stats?.gp);
      onPart({ at, averages: Object.fromEntries(rows.map(r => [r.player_id, [tenth(score(r.stats, scoring) / r.stats.gp), r.stats.gp]])), people: people(rows) });
    } catch { failed.push('averages'); }
  };
  const trades = async () => {
    if (leagueId && want.includes('trades')) try {
      const rows = await Promise.all(Array.from({ length: week }, (_, i) => twice(`${V1}/league/${leagueId}/transactions/${i + 1}`)));
      onPart({ at, trades: trimTrades(rows.flatMap(x => x || [])) });
    } catch { failed.push('trades'); }
  };
  await Promise.all([averages(), trades(), reader(), reader(), reader(), reader()]);
  return { failed: failed.sort() };
}

// What is left of a trade once players have moved. Nothing if the other team is gone.
export function still(league, t) {
  const me = league.teams.find(x => x.id === league.me), them = t && t.team !== league.me && league.teams.find(x => x.id === t.team);
  return them ? { team: t.team, give: t.give.filter(id => me.ids.includes(id)), get: t.get.filter(id => them.ids.includes(id)) } : null;
}

// plan: trades to treat as done, [{ team, give, get, drop }]. One that no longer fits the real rosters is left out.
export function buildLeague(raw, outlook, plan = []) {
  const { weeks: want, playoffs, deadline, closed } = remaining(raw.week, raw.league.trade), positions = raw.league.roster_positions.filter(p => p !== 'IR' && p !== 'TAXI');
  const weeks = want.filter(w => Object.keys(outlook.weeks[w]?.games || {}).length).map(w => ({ week: w, days: outlook.weeks[w].days, games: { ...outlook.weeks[w].games } })), filled = {};
  // When an NBA team trades a player, Sleeper's later weeks can leave him out for a while. He keeps his level, on his new team's days.
  for (const id of new Set(weeks.flatMap(w => Object.keys(w.games)))) {
    const gaps = weeks.filter(w => !w.games[id] && outlook.weeks[w.week].teams?.[outlook.people[id]?.[3]]), plays = gaps.length ? weeks.flatMap(w => w.games[id] || []).filter(g => g[1] > 1).map(g => g[1]) : [];
    if (plays.length) { const level = tenth(mean(plays)); filled[id] = gaps.length; for (const w of gaps) w.games[id] = outlook.weeks[w.week].teams[outlook.people[id][3]].map(day => [day, level]); }
  }
  const teams = raw.rosters.map(r => { const u = raw.users.find(x => x.user_id === r.owner_id), s = r.settings || {};
    return { id: r.roster_id, name: teamName(u, r.roster_id), manager: u?.display_name || '', record: `${s.wins ?? 0}-${s.losses ?? 0}`, won: (s.wins || 0) + (s.ties || 0) / 2, points: (s.fpts || 0) + (s.fpts_decimal || 0) / 100, ids: [...r.players || []], reserve: [...r.reserve || []] }; });
  [...teams].sort((a, b) => b.won - a.won || b.points - a.points).forEach((t, i) => { t.place = i + 1; });
  const me = teams.find(t => t.id === raw.rosterId), kept = [];
  for (const p of plan) {
    const them = teams.find(t => t.id === p.team); if (!them || !p.give.every(id => me.ids.includes(id)) || !p.get.every(id => them.ids.includes(id))) continue;
    me.ids = [...me.ids.filter(id => !p.give.includes(id) && !p.drop?.includes(id)), ...p.get]; them.ids = [...them.ids.filter(id => !p.get.includes(id)), ...p.give]; kept.push(p);
  }
  for (const t of teams) { t.reserve = t.reserve.filter(id => t.ids.includes(id)); t.open = positions.length - (t.ids.length - t.reserve.length); }

  const player = id => {
    const [first = '', last = '', pos = [], team = '', status = null] = outlook.people[id] || [], [avg = 0, gp = 0] = outlook.averages[id] || [];
    const games = weeks.flatMap(w => w.games[id] || []), plays = games.filter(g => g[1] > 1), note = raw.notes?.[plain(`${first} ${last}`)] || null;
    return { id, name: last || `Player ${id}`, full: `${first} ${last}`.trim() || `Player ${id}`, pos, team, status: standing(note, status, null), note, avg, gp, proj: tenth(mean(plays.map(g => g[1]))), filled: filled[id] || 0, left: plays.length, share: games.length ? plays.length / games.length : 0 };
  };
  const owned = new Set(teams.flatMap(t => t.ids)), trades = outlook.trades || null, traded = (trades || []).flatMap(t => Object.keys({ ...t.adds, ...t.drops })), players = Object.fromEntries([...new Set([...owned, ...traded])].map(id => [id, player(id)]));
  const free = [...new Set(weeks.flatMap(w => Object.keys(w.games)))].filter(id => !owned.has(id)).map(player).filter(p => p.left).sort((a, b) => b.proj * b.share - a.proj * a.share).slice(0, 30);
  for (const p of free) players[p.id] = p;
  return { me: raw.rosterId, slots: raw.league.roster_positions.filter(isStartingSlot), limit: positions.length, weeks, next: raw.week + 1, playoffs, cut: raw.league.trade?.teams || null, trades, deadline, closed, missing: want.filter(w => !outlook.weeks[w]).length, teams, players, free: free.map(p => p.id), plan: kept, stale: plan.length - kept.length };
}
