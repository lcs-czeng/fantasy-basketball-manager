// What the Trade tab knows. The weeks ahead and his choices stay on this device; a worker does the downloading and the sums.
import { useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { store } from './store.js';
import { add, ages, due, still, buildLeague, remaining } from './data/outlook.js';

const print = x => { const s = JSON.stringify(x); let h = 5381; for (let i = 0; i < s.length; i++) h = h * 33 ^ s.charCodeAt(i); return (h >>> 0).toString(36); };
const swap = (list, id) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];

export function useTrade(raw, settings, shown) {
  const ready = !!raw?.rosters?.[0]?.players; // a copy saved by an older version has no rosters
  const key = useMemo(() => ready ? { leagueId: settings.leagueId, season: raw.season } : null, [ready, raw?.season]), left = useMemo(() => ready ? remaining(raw.week, raw.league.trade) : null, [raw]);
  const [outlook, setOutlook] = useState(null), [mine, setMine] = useState(null), [part, setPart] = useState('Find');
  const [read, setRead] = useState(null), [step, setStep] = useState(null), [points, setPoints] = useState(null), [result, setResult] = useState(null), [problem, setProblem] = useState(null), [gone, setGone] = useState(false), [tries, setTries] = useState(0), [backups, setBackups] = useState(null);
  const now = useRef(null), worker = useRef(null), coming = useRef(null), sent = useRef(null), searching = useRef(null), asked = useRef(0), pitching = useRef(0), hear = useRef(null);
  const save = change => { now.current = { ...now.current, ...change }; setMine(now.current); store.saveTrade(key, now.current); };
  const broke = text => { coming.current = sent.current = searching.current = null; setRead(null); setStep(null); setBackups(b => b?.id === pitching.current ? b : { id: pitching.current, list: [] }); setProblem(text); };
  const ask = message => {
    if (!worker.current) { const w = worker.current = new Worker(new URL('./trade-worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => hear.current(e.data); w.onerror = e => { console.error('Trade worker:', e.message || e.type); w.terminate(); worker.current = null; broke("The trade search couldn't start."); }; }
    worker.current.postMessage(message);
  };

  const league = useMemo(() => { const g = ready && outlook && mine ? buildLeague(raw, outlook, mine.plan) : null; return g?.weeks.length ? g : null; }, [raw, outlook, mine?.plan]);
  // Everything the sums depend on. While it stays the same, nothing is worked out again.
  const base = useMemo(() => league && print([league.slots, league.limit, league.teams.map(t => [t.id, t.ids, t.reserve]), league.weeks.map(w => [w.week, outlook.weeks[w.week].at]), outlook.at]), [league]), sign = base && `${base}|${[...mine.keep].sort()}`;
  const draft = useMemo(() => league && (still(league, mine.draft) || { team: league.teams.find(t => t.id !== league.me)?.id, give: [], get: [] }), [league, mine?.draft]), over = !!left && (left.closed || !left.weeks.length), on = shown && !!left && !over;

  hear.current = m => {
    if (m.kind === 'part' && coming.current) { coming.current = add(coming.current, m.part, left.weeks); store.saveOutlook(key, coming.current); setRead(r => r && { ...r, done: r.done + 1 }); if (m.part.trades) setOutlook(o => add(o, m.part, left.weeks)); } // past trades change no sums, so they needn't wait for the rest
    if (m.kind === 'loaded' && coming.current) { const o = coming.current; coming.current = null; setOutlook(o); setRead(null); setProblem(Object.keys(o.weeks).length ? null : "Can't read the coming weeks right now."); }
    if (m.kind === 'teams' && m.sign === base) setPoints(m.points);
    if (m.kind === 'step' && m.sign === sign) setStep(m);
    if (m.kind === 'found') { if (searching.current === m.sign) searching.current = null; if (m.sign === sign) { save({ found: { sign, ideas: m.ideas } }); setStep(null); } } // an answer to an older question is let go
    if (m.kind === 'checked' && m.id === asked.current) setResult(m.result);
    if (m.kind === 'backups' && m.id === pitching.current) setBackups(m);
    if (m.kind === 'broke') broke('Something went wrong while working that out.');
  };

  useEffect(() => { if (shown && key && !outlook) { now.current = store.trade(key); setMine(now.current); setOutlook(store.outlook(key)); } }, [shown, key]);
  useEffect(() => { // once per refresh, so a week that won't download isn't asked for over and over
    if (!on || !outlook || coming.current) return;
    const known = ages(outlook), want = due(known, left.weeks); if (!want.length) return;
    coming.current = outlook; setRead({ done: 0, of: want.length }); ask({ kind: 'load', season: raw.season, leagueId: settings.leagueId, week: raw.week, weeks: left.weeks, scoring: raw.league.scoring_settings, known });
  }, [on, !!outlook, raw?.at, tries]);
  useEffect(() => { if (on && base && sent.current !== base) { sent.current = base; searching.current = null; ask({ kind: 'league', sign: base, league }); } }, [on, base, tries]);
  useEffect(() => {
    if (!on || !sign || mine.found?.sign === sign || searching.current === sign) return;
    const t = setTimeout(() => { searching.current = sign; setStep({ done: 0, of: 0 }); ask({ kind: 'find', sign, keep: mine.keep }); }, 500); return () => clearTimeout(t);
  }, [on, sign, tries]);
  useEffect(() => { if (!on || !base) return; const id = ++asked.current; setResult(null); if (draft.give.length && draft.get.length) ask({ kind: 'check', id, trade: draft, keep: mine.keep }); }, [on, sign, JSON.stringify(draft), tries]);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => { if (!shown) setGone(false); }, [shown]);
  useEffect(() => { if (league?.stale) { save({ plan: league.plan }); setGone(true); } }, [league?.stale]);

  const ideas = useMemo(() => league && mine.found ? mine.found.ideas.filter(t => { const s = still(league, t); return s?.give.length === t.give.length && s.get.length === t.get.length && !t.give.some(id => mine.keep.includes(id)); }) : null, [league, mine]);
  const current = !!sign && mine.found?.sign === sign;
  return { ready, left, over, league, outlook, read, step: current || problem ? null : step || { done: 0, of: 0 }, points, result, backups, problem, gone, part, draft, ideas, keep: mine?.keep || [], week: raw?.week,
    show: setPart, retry: () => { setProblem(null); setTries(n => n + 1); },
    open: (t, old) => save({ draft: { team: t.team, give: t.give, get: t.get }, ...old && { plan: league.plan.filter(p => p !== old) } }), // old: the planned trade it replaces, if any
    pick: (team, id) => save({ draft: team === league.me ? { ...draft, give: swap(draft.give, id) } : { team, give: draft.give, get: draft.team === team ? swap(draft.get, id) : [id] } }),
    team: team => save({ draft: { team, give: draft.give, get: [] } }), clear: () => save({ draft: { ...draft, give: [], get: [] } }),
    without: old => buildLeague(raw, outlook, league.plan.filter(p => p !== old)),
    findBackups: ({ team, give, get }, hurt, other) => { const id = ++pitching.current; ask({ kind: 'backups', id, trade: { team, give, get }, hurt, keep: now.current.keep, league: other }); return id; }, // the answer comes in backups, with this id
    wont: id => save({ keep: swap(now.current.keep, id) }),
    plan: () => { setGone(false); save({ plan: [...league.plan, { team: draft.team, give: draft.give, get: draft.get, drop: result.drop }], draft: null }); setPart('Find'); },
    unplan: i => { setGone(false); save({ plan: league.plan.filter((_, j) => j !== i) }); } };
}
