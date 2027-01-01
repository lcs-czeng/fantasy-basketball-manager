// The slow parts of the Trade tab: downloading the coming weeks and playing out trades.
import { loadOutlook } from './data/outlook.js';
import { market, strength, check, find, backups, later } from './engine/trade.js';

const STOP = {}, rest = ms => new Promise(r => setTimeout(r, ms));
let m = null, search = 0, asked = 0; // the league as it stands, the newest search and the newest question

async function work({ kind, id, sign, league, trade, keep, hurt, ...want }) {
  if (kind === 'load') postMessage({ kind: 'loaded', ...await loadOutlook(want, part => postMessage({ kind: 'part', part })) });
  if (kind === 'league') { search++; m = market(league); postMessage({ kind: 'teams', sign, points: Object.fromEntries(m.teams.map(t => [t.id, strength(m, t.ids, { n: 300 }).all])) }); }
  if (kind === 'check') {
    asked = id; await rest(30); // when tapping quickly, only the last choice is worked out
    if (asked === id) postMessage({ kind: 'checked', id, result: check(m, trade, { keep }) });
  }
  if (kind === 'backups') { // league: for a planned trade, the one where it hasn't happened. hurt: players he'd get who are out now
    const on = league ? market(league) : m, r = check(on, trade, { keep }); postMessage({ kind: 'backups', id, r, late: hurt.length ? later(on, trade, hurt, { keep }) : null, list: backups(on, trade, { keep }) });
  }
  if (kind === 'find') {
    const mine = ++search; let breath = 0, told = 0;
    const pause = async () => { if (performance.now() - breath > 40) { await rest(0); breath = performance.now(); } if (mine !== search) throw STOP; }; // lets a question in, and stops when the league changes
    const onStep = (done, of) => { if (performance.now() - told > 150) { told = performance.now(); postMessage({ kind: 'step', sign, done, of }); } };
    postMessage({ kind: 'found', sign, ideas: await find(m, { keep, pause, onStep }) });
  }
}
onmessage = e => work(e.data).catch(x => { if (x !== STOP) { console.error(x); postMessage({ kind: 'broke', job: e.data.kind }); } });
