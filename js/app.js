import { html, render, useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { store, edit } from './store.js';
import { findLeagues, loadRaw } from './data/load.js';
import { buildWeek } from './data/week.js';
import { Scoreboard, Matchup, Decisions, Starters, Board, News, Sheet, Setup, isDue } from './ui/screens.js';
import { age, one, dayName } from './ui/words.js';

const TABS = ['Matchup', 'Today', 'Week', 'News'];
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

function Main({ settings, leave }) {
  const [raw, setRaw] = useState(() => store.raw(settings)), [expected, setExpected] = useState(() => raw ? store.expected({ ...settings, season: raw.season }) : {});
  const [measured, setMeasured] = useState(false); // manager history has been checked, so the odds are worth showing
  const [entered, setEntered] = useState({}), [advice, setAdvice] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('Matchup'), [who, setWho] = useState(null), [toast, setToast] = useState(null), [tick, setTick] = useState(0);
  const job = useRef(0), loading = useRef(false), key = raw && { ...settings, season: raw.season };

  const refresh = async () => {
    if (loading.current) return; loading.current = true; setBusy(true);
    try {
      const r = await loadRaw(settings), k = { ...settings, season: r.season }, mine = r.matchups.find(m => m.roster_id === r.rosterId);
      const e = edit.lineup(store.entered(k, r.week), r.schedule, mine.starters || [], r.at); store.saveEntered(k, r.week, e);
      store.saveRaw(settings, r); setEntered(e); setExpected(store.expected(k)); setRaw(r); setError(null);
      worker.postMessage({ kind: 'history', settings, raw: { season: r.season, league: r.league }, known: store.expected(k) });
    } catch (e) { console.error(e); setError(/not found/.test(e.message) ? e.message : "Can't reach Sleeper right now."); }
    loading.current = false; setBusy(false);
  };
  useEffect(() => {
    if (raw) setEntered(store.entered(key, raw.week));
    refresh();
    const seen = () => document.visibilityState === 'visible' && refresh(), t = setInterval(() => { setTick(n => n + 1); seen(); }, 120e3);
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, []);
  useEffect(() => {
    worker.onmessage = ({ data }) => {
      if (data.kind === 'advice' && data.id === job.current) setAdvice(data.advice);
      if (data.kind === 'expected') setMeasured(true);
      if (data.kind === 'expected') setExpected(x => { const y = { ...x, ...data.found }; if (key) store.saveExpected(key, y); return y; });
    };
  });
  const week = useMemo(() => raw && buildWeek({ ...raw, expected }, entered, raw), [raw, entered, expected, tick]);
  const sent = useRef('');
  useEffect(() => { const same = JSON.stringify(week); if (week?.opp && same !== sent.current && (measured || Object.keys(expected).length)) { sent.current = same; worker.postMessage({ kind: 'advise', id: ++job.current, week }); } }, [week, measured]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);

  const change = (next, text) => { const before = entered; const save = e => { setEntered(e); if (!store.saveEntered(key, raw.week, e)) setError("This device's storage is full, so that wasn't saved."); }; save(next); setToast({ text, undo: () => { save(before); setToast(null); } }); };
  const act = {
    lock: (p, l) => change(edit.lock(entered, p.id, l), `${p.name} locked at ${one(l.score)}`), unlock: p => change(edit.unlock(entered, p.id), `${p.name} unlocked`),
    pass: p => change(edit.pass(entered, p.id, p.held.gameId), `Passed on ${p.name}`), unpass: (p, g) => change(edit.pass(entered, p.id, g, false), 'Pass removed'),
    notLocked: p => change(edit.notLocked(entered, p.id), `${p.name} marked open`), started: (p, g, was) => change(edit.started(entered, p.id, g, was), was ? `${p.name} was starting` : `${p.name} was benched`),
  };
  const refreshButton = html`<button class="small quiet" onClick=${refresh} disabled=${busy}>${busy ? 'Updating' : raw ? `Updated ${age(raw.at)}` : 'Try again'}</button>`;
  if (!week) return html`<main class="setup"><h1>${error || 'Getting your week'}</h1>${error && html`<button class="b go" onClick=${refresh}>Try again</button><button class="b" onClick=${leave}>Change league</button>`}</main>`;

  const due = week.me.players.filter(isDue).length, props = { week, advice, open: setWho };
  const top = html`<header class="top"><h1>Week ${week.week}</h1>${refreshButton}</header>
    ${error && html`<div class="notice" role="alert">${error} Showing numbers from ${age(raw.at)}.</div>`}
    ${raw.partial && !error && html`<div class="notice">ESPN isn't answering, so game times or injury news may be missing.</div>`}`;
  const startTitle = week.dates[week.today] ? `Who to start for ${dayName(week.dates[week.today])} games` : 'Who to start';
  const foot = html`<p class="small quiet" style="margin-top:20px">${week.league}. <button class="link" onClick=${leave}>Change league</button></p>`;
  return html`<div class="shell">
    <main class="narrow">${top}
      ${tab === 'Matchup' && html`<${Scoreboard} ...${props}/>${due > 0 && html`<button class="strip" onClick=${() => setTab('Today')}><span><b>${due} lock ${due === 1 ? 'decision' : 'decisions'}</b> due soon</span><b>Review</b></button>`}<${Matchup} ...${props}/>`}
      ${tab === 'Today' && html`<h2>Lock decisions</h2><${Decisions} ...${props}/><h2>${startTitle}</h2><${Starters} ...${props}/>`}
      ${tab === 'Week' && html`<h2>Your week</h2><${Board} ...${props}/>`}
      ${tab === 'News' && html`<h2>Injury news</h2><${News} ...${props}/>${foot}`}
    </main>
    <main class="wide"><div class="left">${top}<${Scoreboard} ...${props}/><${Matchup} ...${props}/></div>
      <div class="right"><div class="two"><section><h2>Lock decisions</h2><${Decisions} ...${props}/></section><section><h2>${startTitle}</h2><${Starters} ...${props}/></section></div>
      <h2>Your week</h2><${Board} ...${props}/><h2>Injury news</h2><${News} ...${props}/>${foot}</div></main>
    <nav class="tabs">${TABS.map(t => html`<button aria-current=${t === tab ? 'page' : undefined} onClick=${() => { setTab(t); scrollTo(0, 0); }}>${t}</button>`)}</nav>
    ${who && html`<${Sheet} key=${who} ...${props} id=${who} act=${act} close=${() => setWho(null)}/>`}
    ${toast && html`<div class="toast" role="status">${toast.text}<button onClick=${toast.undo}>Undo</button></div>`}
  </div>`;
}

function App() {
  const [settings, set] = useState(store.settings);
  return settings ? html`<${Main} key=${settings.leagueId} settings=${settings} leave=${() => { store.forget(); set(null); }}/>` : html`<${Setup} find=${findLeagues} done=${s => { store.saveSettings(s); set(s); }}/>`;
}
render(html`<${App}/>`, document.getElementById('app'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
