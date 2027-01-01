import { html, render, useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { store, edit } from './store.js';
import { changes, apply, merge } from './sync.js';
import * as cloud from './cloud.js';
import * as alerts from './alerts.js';
import { findLeagues, loadRaw } from './data/load.js';
import { buildWeek } from './data/week.js';
import { Scoreboard, Matchup, Decisions, Starters, Board, News, Sheet, Setup, SignIn, isDue } from './ui/screens.js';
import { age, one, dayName } from './ui/words.js';
import { useTrade } from './trade.js';
import { Trade } from './ui/trade.js';

const TABS = ['Matchup', 'Today', 'Week', 'News', 'Trade'];
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

function Main({ settings, leave }) {
  const [raw, setRaw] = useState(() => store.raw(settings)), [expected, setExpected] = useState(() => raw ? store.expected({ ...settings, season: raw.season }) : {});
  const [measured, setMeasured] = useState(false); // manager history has been checked, so the odds are worth showing
  const [entered, setEntered] = useState({}), [advice, setAdvice] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(() => TABS.find(t => location.hash === `#${t}`) || 'Matchup'), [who, setWho] = useState(null), [toast, setToast] = useState(null), [tick, setTick] = useState(0);
  const [synced, setSynced] = useState(cloud.signedIn() ? 'on' : 'off'), [signing, setSigning] = useState(false), [asked, setAsked] = useState(store.askedToSync);
  const [alert, setAlert] = useState(null), [alertAsked, setAlertAsked] = useState(store.askedForAlerts), [alertNote, setAlertNote] = useState('');
  const job = useRef(0), loading = useRef(false), key = raw && { ...settings, season: raw.season };
  const latest = useRef({}), place = useRef(raw && { key, week: raw.week }); // newest entries, and the week they belong to
  const put = e => { latest.current = e; setEntered(e); return store.saveEntered(place.current.key, place.current.week, e); };

  const sync = async () => {
    const at = place.current; if (!at || !cloud.signedIn()) return setSynced('off');
    try {
      const rows = await cloud.pull(at.key, at.week); if (at.week !== place.current.week) return;
      const { entered: e, push } = merge(latest.current, rows);
      if (JSON.stringify(e) !== JSON.stringify(latest.current)) put(e);
      if (push.length) await cloud.push(at.key, at.week, push);
      setSynced('on');
    } catch (e) { console.error(e); setSynced(cloud.signedIn() ? 'failed' : 'off'); }
  };

  useEffect(() => { alerts.status().then(setAlert); const go = e => { if (TABS.includes(e.data?.open)) setTab(e.data.open); }; navigator.serviceWorker?.addEventListener('message', go); return () => navigator.serviceWorker?.removeEventListener('message', go); }, []);
  useEffect(() => { if (measured && synced === 'on') alerts.keepUp(settings, expected).catch(console.error); }, [measured, synced]);
  const alertAct = async (f, done) => { setAlertNote('One moment'); try { const r = await f(); setAlertNote(done(r)); } catch (e) { console.error(e); setAlertNote("That didn't work. Try again in a minute."); } setAlert(await alerts.status()); };
  const alertsOn = () => alertAct(async () => await alerts.turnOn(settings, expected) === 'on' && alerts.test(), r => r ? 'Alerts are on. A test should arrive in a few seconds.' : 'Alerts were not allowed.');
  const alertsTest = () => alertAct(alerts.test, r => r.devices.some(s => s >= 200 && s < 300) ? 'Test sent. It should arrive in a few seconds.' : "The test couldn't be delivered.");

  const refresh = async () => {
    if (loading.current) return; loading.current = true; setBusy(true);
    try {
      const r = await loadRaw(settings), k = { ...settings, season: r.season }, mine = r.matchups.find(m => m.roster_id === r.rosterId), playing = r.matchups.filter(m => m === mine || (mine.matchup_id != null && m.matchup_id === mine.matchup_id)).flatMap(m => m.starters || []);
      const e = edit.lineup(store.entered(k, r.week), r.schedule, playing, r.at); place.current = { key: k, week: r.week }; put(e);
      store.saveRaw(settings, r); setExpected(store.expected(k)); setRaw(r); setError(null);
      worker.postMessage({ kind: 'history', settings, raw: { season: r.season, league: r.league }, known: store.expected(k) });
    } catch (e) { console.error(e); setError(/not found/.test(e.message) ? e.message : "Can't reach Sleeper right now."); }
    await sync();
    loading.current = false; setBusy(false);
  };
  useEffect(() => {
    if (raw) { latest.current = store.entered(key, raw.week); setEntered(latest.current); }
    refresh();
    const seen = () => document.visibilityState === 'visible' && refresh(), t = setInterval(() => { setTick(n => n + 1); seen(); }, 120e3);
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, []);
  useEffect(() => {
    worker.onmessage = ({ data }) => {
      if (data.kind === 'advice' && data.id === job.current) { setAdvice(data.advice); if (!error && !raw.partial) cloud.saveOdds(key, raw.week, data.advice); }
      if (data.kind === 'expected') setMeasured(true);
      if (data.kind === 'expected') setExpected(x => { const y = { ...x, ...data.found }; if (key) store.saveExpected(key, y); return y; });
    };
  });
  const week = useMemo(() => raw && buildWeek({ ...raw, expected }, entered, raw), [raw, entered, expected, tick]);
  const trade = useTrade(raw, settings, tab === 'Trade'), sent = useRef('');
  useEffect(() => { const same = JSON.stringify(week); if (week?.opp && same !== sent.current && (measured || Object.keys(expected).length)) { sent.current = same; worker.postMessage({ kind: 'advise', id: ++job.current, week }); } }, [week, measured]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);

  // Undo reverses only this tap, so anything that arrived from the other device meanwhile stays.
  const change = (next, text) => {
    const save = diff => { if (!put(apply(latest.current, diff, new Date().toISOString()))) setError("This device's storage is full, so that wasn't saved."); sync(); };
    const back = changes(next, entered); save(changes(entered, next)); setToast({ text, undo: () => { save(back); setToast(null); } });
  };
  const act = {
    lock: (p, l) => { change(edit.lock(entered, p.id, { ...l, at: new Date().toISOString() }), `${p.name} locked at ${one(l.score)}`); refresh(); }, // the slot may have changed in Sleeper
     unlock: p => change(edit.unlock(entered, p.id), `${p.name} unlocked`),
    pass: p => change(edit.pass(entered, p.id, p.held.gameId), `Passed on ${p.name}`), unpass: (p, g) => change(edit.pass(entered, p.id, g, false), 'Pass removed'),
    notLocked: p => change(edit.notLocked(entered, p.id, p.last.id), `${p.name} isn't locked`), started: (p, g, was) => change(edit.started(entered, p.id, g, was), was ? `${p.name} was starting` : `${p.name} was benched`),
  };
  const refreshButton = html`<button class="small quiet" onClick=${refresh} disabled=${busy}>${busy ? 'Updating' : raw ? `Updated ${age(raw.at)}` : 'Try again'}</button>`;
  if (!week) return html`<main class="setup"><h1>${error || 'Getting your week'}</h1>${error && html`<button class="b go" onClick=${refresh}>Try again</button><button class="b" onClick=${leave}>Change league</button>`}</main>`;

  const due = week.me.players.filter(isDue).length, props = { week, advice, open: setWho };
  const top = html`<header class="top"><h1>Week ${week.week}</h1>${refreshButton}</header>
    ${error && html`<div class="notice" role="alert">${error} Showing numbers from ${age(raw.at)}.</div>`}
    ${raw.partial && !error && html`<div class="notice">ESPN isn't answering, so game times or injury news may be missing.</div>`}
    ${synced === 'failed' && html`<div class="notice">Can't sync right now. What you tap is saved on this device and sent later.</div>`}
    ${synced === 'off' && !asked && html`<div class="notice prompt"><span>Sign in to keep locks the same on your phone and Mac.</span><span><button class="link" onClick=${() => setSigning(true)}>Sign in</button><button class="link quiet" onClick=${() => { store.saveAskedToSync(); setAsked(true); }}>Not now</button></span></div>`}
    ${synced === 'on' && alert === 'off' && !alertAsked && html`<div class="notice prompt"><span>Get an alert before a lock deadline, or when a starter is ruled out.</span><span><button class="link" onClick=${alertsOn}>Turn on</button><button class="link quiet" onClick=${() => { store.saveAskedForAlerts(); setAlertAsked(true); }}>Not now</button></span></div>`}
    ${alertNote && tab === 'Matchup' && html`<div class="notice" role="status">${alertNote}</div>`}`;
  const startTitle = week.dates[week.today] ? `Who to start for ${dayName(week.dates[week.today])} games` : 'Who to start';
  const foot = html`<p class="small quiet" style="margin-top:20px">${week.league}. <button class="link" onClick=${leave}>Change league</button></p>
    <p class="small quiet">${synced === 'off' ? html`Locks stay on this device only. <button class="link" onClick=${() => setSigning(true)}>Sign in to sync</button>` : html`Syncing with your other devices. <button class="link" onClick=${() => { alerts.turnOff().catch(() => {}).finally(() => { cloud.signOut(); setSynced('off'); alerts.status().then(setAlert); }); }}>Sign out</button>`}</p>
    ${synced !== 'off' && alert && alert !== 'no' && html`<p class="small quiet">${{ on: html`Alerts are on for this device. <button class="link" onClick=${alertsTest}>Send a test</button><button class="link" onClick=${() => alertAct(alerts.turnOff, () => 'Alerts are off.')}>Turn off</button>`, off: html`Alerts are off for this device. <button class="link" onClick=${alertsOn}>Turn on alerts</button>`,
      blocked: "Alerts are blocked. Allow notifications for this app in your device's settings.", install: 'For alerts on iPhone, open the app from your Home Screen.' }[alert]}</p>`}
    ${alertNote && tab !== 'Matchup' && html`<p class="small" role="status">${alertNote}</p>`}`;
  return html`<div class="shell">
    <main class="narrow">${top}
      ${tab === 'Matchup' && html`<${Scoreboard} ...${props}/>${due > 0 && html`<button class="strip" onClick=${() => setTab('Today')}><span><b>${due} lock ${due === 1 ? 'decision' : 'decisions'}</b> due soon</span><b>Review</b></button>`}<${Matchup} ...${props}/>`}
      ${tab === 'Today' && html`<h2>Lock decisions</h2><${Decisions} ...${props}/><h2>${startTitle}</h2><${Starters} ...${props}/>`}
      ${tab === 'Week' && html`<h2>Your week</h2><${Board} ...${props}/>`}
      ${tab === 'News' && html`<h2>Injury news</h2><${News} ...${props}/>${foot}`}
      ${tab === 'Trade' && html`<${Trade} t=${trade}/>`}
    </main>
    <main class="wide"><div class="left">${top}<${Scoreboard} ...${props}/><${Matchup} ...${props}/></div>
      <div class="right"><div class="seg swap">${['This week', 'Trade'].map(x => html`<button aria-pressed=${(x === 'Trade') === (tab === 'Trade')} onClick=${() => setTab(x === 'Trade' ? 'Trade' : 'Matchup')}>${x}</button>`)}</div>
      ${tab === 'Trade' ? html`<${Trade} t=${trade} wide/>` : html`<div class="two"><section><h2>Lock decisions</h2><${Decisions} ...${props}/></section><section><h2>${startTitle}</h2><${Starters} ...${props}/></section></div>
      <h2>Your week</h2><${Board} ...${props}/><h2>Injury news</h2><${News} ...${props}/>${foot}`}</div></main>
    <nav class="tabs">${TABS.map(t => html`<button aria-current=${t === tab ? 'page' : undefined} onClick=${() => { setTab(t); scrollTo(0, 0); }}>${t}</button>`)}</nav>
    ${who && html`<${Sheet} key=${who} ...${props} id=${who} act=${act} close=${() => setWho(null)}/>`}
    ${signing && html`<${SignIn} signIn=${cloud.signIn} done=${() => { setSigning(false); sync(); }} close=${() => setSigning(false)}/>`}
    ${toast && html`<div class="toast" role="status">${toast.text}<button onClick=${toast.undo}>Undo</button></div>`}
  </div>`;
}

function App() {
  const [settings, set] = useState(store.settings);
  return settings ? html`<${Main} key=${settings.leagueId} settings=${settings} leave=${() => { store.forget(); set(null); }}/>` : html`<${Setup} find=${findLeagues} done=${s => { store.saveSettings(s); set(s); }}/>`;
}
render(html`<${App}/>`, document.getElementById('app'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
