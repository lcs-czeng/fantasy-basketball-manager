// Prints every team's strength and his best trades, the same numbers as the Trade tab. Run: node tools/trades.mjs <username> [players to keep, by last name]
import { findLeagues, loadRaw } from '../js/data/load.js';
import { remaining, loadOutlook, buildLeague, add } from '../js/data/outlook.js';
import { market, strength, find } from '../js/engine/trade.js';
import { gain, both, form, condition, looks, steady } from '../js/ui/words.js';
const [username, ...keep] = process.argv.slice(2); if (!username) { console.error('Usage: node tools/trades.mjs <username> [last names]'); process.exit(1); }
const found = await findLeagues(username), league = found?.leagues.find(l => l.lockIn) || found?.leagues[0]; if (!league) { console.error('No NBA league found for that username.'); process.exit(1); }
const raw = await loadRaw({ leagueId: league.id, userId: found.userId }), { weeks, closed } = remaining(raw.week, raw.league.trade); let outlook = { weeks: {}, people: {}, averages: {}, at: null };
const { failed } = await loadOutlook({ season: raw.season, weeks, scoring: raw.league.scoring_settings }, part => { outlook = add(outlook, part, weeks); }); if (failed.length) console.log(`Not read: ${failed.join(', ')}`);
const g = buildLeague(raw, outlook), m = market(g), p = g.players, mine = g.teams.find(t => t.id === g.me), kept = mine.ids.filter(id => keep.some(k => p[id].name.toLowerCase() === k.toLowerCase()));
console.log(`${league.name}, week ${raw.week}${closed ? ', trading is closed' : ''}. Points a week over weeks ${weeks[0]} to ${weeks.at(-1)}:`);
for (const [t, s] of g.teams.map(t => [t, strength(m, t.ids, { n: 300 }).all]).sort((a, b) => b[1] - a[1])) console.log(`  ${s.toFixed(1)}  ${t.name} (${t.record})${t === mine ? ', you' : ''}`);
const who = ids => both(ids.map(id => `${p[id].name} (${[form(p[id]), condition(p[id])].filter(Boolean).join('; ')})`));
console.log(`Best trades${kept.length ? `, keeping ${both(kept.map(id => p[id].name))}` : ''}:`);
for (const t of await find(m, { keep: kept })) console.log(`  ${gain(t.gain)}  ${g.teams.find(x => x.id === t.team).name}: give ${who(t.give)}, get ${who(t.get)}. ${t.safest ? 'Safest pick. ' : ''}${looks(t.edge)}. ${steady(t.steady)}`);
