// Reads Sleeper and ESPN. Sleeper is required; ESPN failing only costs exact times and news.
import { tipsFrom, notesFrom } from './week.js';
import { weekExpected } from '../engine/history.js';

const V1 = 'https://api.sleeper.app/v1', API = 'https://api.sleeper.com', ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
let headers; // only the server job names itself; ESPN refuses its default name
export const identify = name => { headers = { 'user-agent': name }; };
export async function get(url, ms = 25000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), cache: 'no-store', ...(headers && { headers }) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}
const soft = p => p.catch(() => null);

export async function findLeagues(username) {
  const user = await get(`${V1}/user/${encodeURIComponent(username.trim())}`);
  if (!user) return null;
  const { season } = await get(`${V1}/state/nba`);
  return { userId: user.user_id, leagues: (await get(`${V1}/user/${user.user_id}/leagues/nba/${season}`)).map(l => ({ id: l.league_id, name: l.name, lockIn: l.settings?.game_mode === 1 })) };
}

let seasonCache = null; // season averages change once a day
export async function loadRaw({ leagueId, userId }, { averages: wantAverages = true } = {}) {
  const state = await get(`${V1}/state/nba`), week = state.week, season = state.season, L = `${V1}/league/${leagueId}`;
  if (wantAverages && (!seasonCache || Date.now() - seasonCache.at > 6 * 3600e3 || seasonCache.season !== season)) seasonCache = { at: Date.now(), season, rows: get(`${API}/stats/nba/${season}?season_type=regular`) };
  seasonCache?.rows.catch(() => { seasonCache = null; });
  const [league, users, rosters, matchups, schedule, projections, stats, averages, injuries] = await Promise.all([
    get(L), get(`${L}/users`), get(`${L}/rosters`), get(`${L}/matchups/${week}`), get(`${API}/schedule/nba/regular/${season}`),
    get(`${API}/projections/nba/${season}/${week}?season_type=regular`), get(`${API}/stats/nba/${season}/${week}?season_type=regular`), wantAverages ? seasonCache.rows : [], soft(get(`${ESPN}/injuries`))]);
  const games = schedule.filter(g => g.week === week), dates = [...new Set(games.map(g => g.date))];
  const boards = await Promise.all(dates.map(d => soft(get(`${ESPN}/scoreboard?dates=${d.replaceAll('-', '')}`))));
  const roster = rosters.find(r => r.owner_id === userId || r.co_owners?.includes(userId)), mine = matchups.find(m => m.roster_id === roster?.roster_id);
  if (!mine) throw new Error('Your team was not found in this league');
  const pair = matchups.filter(m => m === mine || (mine.matchup_id != null && m.matchup_id === mine.matchup_id)), ids = new Set(pair.flatMap(m => m.players || []));
  const keep = rows => rows.filter(r => ids.has(r.player_id));
  // Only this matchup is kept, so the last good copy fits in the browser's storage.
  return { at: new Date().toISOString(), rosterId: roster.roster_id, week, season, league: { name: league.name, roster_positions: league.roster_positions, scoring_settings: league.scoring_settings, scored: league.settings?.last_scored_leg || 0,
      trade: { deadline: league.settings?.trade_deadline, playoffs: league.settings?.playoff_week_start, teams: league.settings?.playoff_teams, type: league.settings?.playoff_round_type } },
    users: users.map(u => ({ user_id: u.user_id, display_name: u.display_name, metadata: { team_name: u.metadata?.team_name } })), rosters: rosters.map(r => ({ roster_id: r.roster_id, owner_id: r.owner_id, settings: r.settings, players: r.players || [], reserve: r.reserve || [] })),
    matchups: pair.map(m => ({ roster_id: m.roster_id, matchup_id: m.matchup_id, players: m.players, starters: m.starters })), schedule: games.map(g => ({ game_id: g.game_id, date: g.date, week: g.week, status: g.status, home: { team: g.home.team }, away: { team: g.away.team } })),
    projections: keep(projections), stats: keep(stats), averages: keep(averages), tips: tipsFrom(boards.flatMap(b => b?.events || [])), notes: notesFrom(injuries), partial: !injuries || boards.some(b => !b) };
}

// Fills in finished weeks that haven't been measured yet, one at a time.
export async function loadExpected({ leagueId }, raw, known, onWeek) {
  for (let w = raw.league.scored; w >= 1; w--) {
    if (known[w]) continue;
    const [matchups, projections] = await Promise.all([get(`${V1}/league/${leagueId}/matchups/${w}`), get(`${API}/projections/nba/${raw.season}/${w}?season_type=regular`)]);
    onWeek(w, weekExpected({ matchups, projections, scoring: raw.league.scoring_settings, positions: raw.league.roster_positions }));
  }
}
