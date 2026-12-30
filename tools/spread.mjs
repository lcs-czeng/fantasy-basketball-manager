// How often do results beat the projection by a given amount, and what does the app say? Run: node tools/spread.mjs [season] [lastWeek]
import { spread, chanceAbove } from '../js/engine/range.js';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const [season = '2026', last = '10'] = process.argv.slice(2);
const scoring = { ast: 1, blk: 2, bonus_pt_40p: 2, bonus_pt_50p: 2, dd: 1, ff: -2, pts: .5, reb: 1, stl: 2, td: 2, tf: -2, to: -1, tpm: .5 };
const score = s => Object.entries(scoring).reduce((t, [k, v]) => t + (s[k] || 0) * v, 0);
const dir = '/tmp/fb-spread'; mkdirSync(dir, { recursive: true });
async function get(kind, w) {
  const f = `${dir}/${kind}-${season}-${w}.json`;
  if (!existsSync(f)) writeFileSync(f, await (await fetch(`https://api.sleeper.com/${kind}/nba/${season}/${w}?season_type=regular`)).text());
  return JSON.parse(readFileSync(f));
}
const rows = []; let scratched = 0, expected = 0;
for (let w = 1; w <= +last; w++) {
  const st = new Map((await get('stats', w)).map(r => [r.player_id + r.game_id, r.stats]));
  for (const r of await get('projections', w)) {
    const m = score(r.stats); if (m < 10) continue;
    const s = st.get(r.player_id + r.game_id); expected++;
    if (!s || !(s.min > 0)) { scratched++; continue; }
    rows.push([m, score(s)]);
  }
}
let worst = 0;
console.log(`games ${rows.length}, projected 10+ but did not play ${(100 * scratched / expected).toFixed(1)}%`);
for (const [lo, hi] of [[10, 15], [15, 20], [20, 25], [25, 30], [30, 60]]) {
  const b = rows.filter(([m]) => m >= lo && m < hi); if (!b.length) continue;
  const mean = b.reduce((t, [m, x]) => t + x - m, 0) / b.length;
  const sd = Math.sqrt(b.reduce((t, [m, x]) => t + (x - m - mean) ** 2, 0) / b.length);
  const cells = [-10, -5, 0, 5, 10, 15].map(k => {
    const real = b.filter(([m, x]) => x > m + k).length / b.length;
    const model = b.reduce((t, [m]) => t + chanceAbove(m + k, m), 0) / b.length;
    if (b.length >= 200) worst = Math.max(worst, Math.abs(real - model));
    return `${k >= 0 ? '+' : ''}${k}: ${(100 * real).toFixed(1)}/${(100 * model).toFixed(1)}`;
  });
  console.log(`${lo}-${hi} n=${b.length} bias=${mean.toFixed(2)} sd=${sd.toFixed(2)} model sd=${spread((lo + Math.min(hi, 36)) / 2).toFixed(2)}  real%/model%  ${cells.join('  ')}`);
}
console.log(`largest miss in bands with 200+ games: ${(100 * worst).toFixed(1)} points (limit 3)`);
process.exitCode = worst > .03 ? 1 : 0;
