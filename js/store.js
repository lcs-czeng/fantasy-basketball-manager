// Everything the app remembers on this device. sync.js and cloud.js share the entries with the other one.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('fbm:' + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem('fbm:' + k, JSON.stringify(v)); return true; } catch { return false; } };
const weekKey = (s, week) => `entered:${s.leagueId}:${s.season}:${week}`;

export const store = {
  settings: () => read('settings', null),
  saveSettings: s => write('settings', s),
  askedToSync: () => read('asked', false),
  saveAskedToSync: () => write('asked', true),
  askedForAlerts: () => read('askedAlerts', false),
  saveAskedForAlerts: () => write('askedAlerts', true),
  forget: () => localStorage.removeItem('fbm:settings'),
  entered: (s, week) => read(weekKey(s, week), {}),
  saveEntered: (s, week, v) => write(weekKey(s, week), v),
  raw: s => { const r = read('raw', null); return r && r.leagueId === s.leagueId ? r : null; },
  saveRaw: (s, r) => write('raw', { ...r, leagueId: s.leagueId }),
  expected: s => read(`expected:${s.leagueId}:${s.season}`, {}),
  saveExpected: (s, v) => write(`expected:${s.leagueId}:${s.season}`, v),
  outlook: s => read(`outlook:${s.leagueId}:${s.season}`, { weeks: {}, people: {}, averages: {}, at: null }),
  saveOutlook: (s, v) => write(`outlook:${s.leagueId}:${s.season}`, v),
  trade: s => read(`trade:${s.leagueId}:${s.season}`, { keep: [], plan: [], draft: null, found: null }),
  saveTrade: (s, v) => write(`trade:${s.leagueId}:${s.season}`, v),
};

// Changes return a new object, so undo is putting the old one back.
export const edit = {
  lock: (e, id, lock) => { const open = { ...e.open }; delete open[id]; return { ...e, locks: { ...e.locks, [id]: lock }, open }; },
  unlock: (e, id) => { const locks = { ...e.locks }; delete locks[id]; return { ...e, locks }; },
  pass: (e, id, gameId, on = true) => { const passed = { ...e.passed }; if (on) passed[`${gameId}|${id}`] = true; else delete passed[`${gameId}|${id}`]; return { ...e, passed }; },
  notLocked: (e, id, gameId) => ({ ...edit.unlock(e, id), open: { ...e.open, [id]: gameId } }),
  started: (e, id, gameId, was) => ({ ...e, started: { ...e.started, [`${gameId}|${id}`]: was } }),
  // Who was starting, saved until each game begins, so a bench score is never offered as a lock.
  lineup: (e, games, ids, at) => { const lineups = { ...e.lineups }; for (const g of games) if (g.status === 'pre_game') lineups[g.game_id] = { at, ids }; return { ...e, lineups }; },
};
