import { advise } from './engine/advice.js';
import { loadExpected } from './data/load.js';
let latest = 0;
onmessage = async ({ data }) => {
  if (data.kind === 'advise') {
    latest = data.id;
    await new Promise(r => setTimeout(r, 30)); // if several arrive together, only the newest is worked out
    if (latest === data.id) postMessage({ kind: 'advice', id: data.id, advice: advise(data.week, { n: 4000, seed: data.week.week }) });
  }
  if (data.kind === 'history') {
    const found = {};
    try { await loadExpected(data.settings, data.raw, data.known, (week, values) => { found[week] = values; }); } catch { /* the rest is tried again next time */ }
    postMessage({ kind: 'expected', found });
  }
};
