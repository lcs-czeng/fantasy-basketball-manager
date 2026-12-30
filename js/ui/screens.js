import { html, useEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { sleeperTotal } from '../engine/sleeper.js';
import { one, pct, dayName, when, vs, headline, reason, age, sameDay, slotMoves, slotReason } from './words.js';

const DAY_MS = 864e5;
export const isDue = p => !!p.held && (p.held.deadline ? Date.parse(p.held.deadline) - Date.now() < DAY_MS : true);
const nextGame = p => p.games.find(g => g.state !== 'done');

// What a player's box shows: his locked score, the score waiting on a decision, a live score, or his next projection.
function face(p, guess) {
  if (p.lock) return { cls: 'lock', value: one(p.lock.score), say: 'locked' };
  if (guess) return { cls: 'guess', value: one(guess.score), say: 'probably locked' };
  const live = p.games.find(g => g.state === 'live');
  if (live) return { cls: 'seen', value: `${one(live.score)}`, say: 'playing now' };
  if (p.held && isDue(p)) return { cls: 'due', value: one(p.held.score), say: 'decide soon' };
  if (p.held) return { cls: 'seen', value: one(p.held.score), say: 'can still be locked' };
  const g = nextGame(p);
  return { cls: '', value: g ? Math.round(g.mean) : '0', say: g ? 'projected' : 'no games left' };
}

function Cell({ p, right, guess, open }) {
  if (!p) return html`<div class=${`cell empty ${right ? 'r' : ''}`}><span class="n">Empty</span></div>`;
  const f = face(p, guess);
  return html`<button class=${`cell ${f.cls} ${right ? 'r' : ''}`} onClick=${() => open(p.id)}><span class=${`n ${p.name.length > 10 ? 'long' : ''}`}>${p.name}</span><span class="num">${f.value}</span><span class="vh">${f.say}</span></button>`;
}
const inSlot = (side, i) => side.players.find(p => p.lock?.slot === i) || side.players.find(p => p.slot === i && !p.lock);

export function Scoreboard({ week, advice }) {
  if (!week.opp) return html`<div class="notice">No opponent this week.</div>`;
  const a = advice, gap = a && Math.round(a.me) - Math.round(a.opp), mine = sleeperTotal(week.me), theirs = sleeperTotal(week.opp, a?.oppLocks);
  return html`<section aria-label="Score">
    <div class="score"><div><div class="small quiet">You, likely final</div><div class="num">${a ? Math.round(a.me) : '–'}</div><div class="small quiet">Sleeper ${one(mine.total)}</div></div>
      <div class="them"><div class="small quiet team">${week.opp.name}</div><div class="num">${a ? Math.round(a.opp) : '–'}</div><div class="small quiet">${!a ? 'Sleeper' : theirs.sure ? `Sleeper ${one(theirs.total)}` : `Sleeper about ${Math.round(theirs.total)}`}</div></div></div>
    <div class="odds"><i style=${`width:${a ? Math.round(a.win * 100) : 50}%`}></i></div>
    <div class="oddsnote"><b>${a ? `${pct(a.win)} to win` : 'Working out your odds'}</b><span class="quiet">${!a ? '' : gap === 0 ? 'Even' : gap > 0 ? `${gap} ahead` : `${-gap} behind`}</span></div>
  </section>`;
}

export function Matchup({ week, advice, open }) {
  const guesses = advice?.oppLocks || {};
  return html`<section aria-label="Lineups"><div class="vs">${week.me.slots.map((name, i) => {
    const o = week.opp && inSlot(week.opp, i), g = o && !o.lock && !o.open && guesses[o.id];
    return html`<${Cell} p=${inSlot(week.me, i)} open=${open}/><div class="slot">${name}</div><${Cell} p=${o} right guess=${g} open=${open}/>`;
  })}</div>
  <div class="key"><span><i class="cell lock"></i>Locked</span><span><i class="cell guess"></i>Probably locked (estimate)</span><span><i class="cell due"></i>Decide soon</span><span><i class="cell seen"></i>Played</span><span><i class="cell"></i>Projected</span></div></section>`;
}

const namesOf = week => Object.fromEntries(week.me.players.map(p => [p.id, p.name]));

export function Decisions({ week, advice, open }) {
  const by = Object.fromEntries(week.me.players.map(p => [p.id, p]));
  if (!week.opp) return html`<p class="quiet">No opponent this week, so there's nothing to decide.</p>`;
  if (!advice) return html`<p class="quiet">Working out your decisions.</p>`;
  const list = advice.decisions.filter(d => by[d.id]?.held);
  if (!list.length) return html`<p class="quiet">Nothing to decide right now. A decision shows up here after each of your starters plays.</p>`;
  return html`<ul class="list">${list.map(d => html`<li key=${d.id}><button class="item" onClick=${() => open(d.id)}>
    <span><b>${headline(d, by[d.id].name)}</b><span class="small quiet" style="display:block">${reason(d, by[d.id])}</span>${d.lean === 'lock' && d.slot && html`<span class="small where">${slotMoves(d.slot, d.id, namesOf(week), week.me.slots)}</span>`}${d.lean === 'pass' && d.call === 'close' && d.slot && html`<span class="small where">If you lock him, use ${d.slot.name}.${d.slot.steps.length ? ' Tap for the moves.' : ''}</span>`}</span>
    <span class=${`tag ${isDue(by[d.id]) ? 'hot' : ''}`}>${d.deadline ? when(d.deadline) : ''}</span></button></li>`)}</ul>`;
}

export function Starters({ week, advice, open }) {
  if (!advice) return null;
  const by = Object.fromEntries(week.me.players.map(p => [p.id, p])), swaps = advice.starts.filter(s => by[s.id].slot < 0);
  if (!advice.starts.length) return html`<p class="quiet">None of your open slots has a game left in this set.</p>`;
  const best = new Set(advice.starts.map(s => s.id)), idle = week.me.players.filter(p => p.slot >= 0 && !p.lock && !best.has(p.id) && !(advice.decisions.find(d => d.id === p.id)?.lean === 'lock'));
  return html`<p class="small quiet">${swaps.length ? `Bring in ${swaps.map(s => by[s.id].name).join(', ')}${idle.length ? ` for ${idle.map(p => p.name).slice(0, swaps.length).join(', ')}` : ''}. ` : 'Your best players for these games are already in. '}Make any recommended locks first.</p>
  <ul class="list">${advice.starts.map(s => { const p = by[s.id], g = p.games.find(x => x.day === week.today && x.state === 'next'); return html`<li key=${s.id}><button class="item" onClick=${() => open(s.id)}>
    <span><b>${p.name}</b>${p.slot < 0 ? ' (on your bench now)' : ''}<span class="small quiet" style="display:block">${p.slot < 0 ? `Can go in ${week.me.slots[s.slot]}, ` : ''}${vs(g)}${p.status ? `, ${p.status}` : ''}</span></span><span class="tag">${Math.round(g.mean)} projected</span></button></li>`; })}</ul>`;
}

export function Board({ week, open }) {
  const rows = [...week.me.players].filter(p => p.games.some(g => g.mean > 1 || g.score)).sort((a, b) => (b.slot >= 0) - (a.slot >= 0) || b.avg - a.avg);
  return html`<div class="scroll"><div class="board" style=${`--days:${week.days}`}>
    <span></span>${week.dates.map((d, i) => html`<span class=${`h ${i === week.today ? 'now' : ''}`}>${dayName(d)}</span>`)}
    ${rows.map(p => html`<button class="n" onClick=${() => open(p.id)}>${p.name}</button>${week.dates.map((_, d) => {
      const g = p.games.find(x => x.day === d); if (!g) return html`<span></span>`;
      if (g.state === 'done') { const cls = p.lock?.gameId === g.id ? 'lock' : p.held?.gameId === g.id && isDue(p) ? 'due' : 'seen'; return html`<span class=${`g ${cls}`}>${g.dnp ? 'DNP' : +g.score.toFixed(1)}</span>`; }
      if (g.state === 'live') return html`<span class="g live">${+g.score.toFixed(1)}</span>`;
      return html`<span class=${`g ${p.lock ? 'off' : ''}`}>${g.p < .1 ? 'Out' : Math.round(g.mean)}</span>`;
    })}`)}
  </div></div>`;
}

export function News({ week, open }) {
  const all = [...week.me.players.map(p => [p, 'Yours']), ...(week.opp?.players || []).map(p => [p, 'Theirs'])].filter(([p]) => p.note).sort((a, b) => (b[0].note.date || '').localeCompare(a[0].note.date || ''));
  if (!all.length) return html`<p class="quiet">No injury news on either team right now.</p>`;
  return html`<ul class="list">${all.map(([p, whose]) => html`<li key=${p.id}><div class="item"><span><b>${p.full}</b><span class="quiet"> ${p.status}</span><span class="small" style="display:block">${p.note.text}</span>
    <span class="small quiet">${p.note.date ? age(p.note.date) : ''} ${/^https:\/\//.test(p.note.link) && html`<a href=${p.note.link} target="_blank" rel="noopener">ESPN</a>`}</span></span><button class="tag quiet" onClick=${() => open(p.id)}>${whose}</button></div></li>`)}</ul>`;
}

export function Sheet({ week, advice, id, act, close }) {
  const ref = useRef(), [picking, pick] = useState(false);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); return () => d.close(); }, []);
  const mine = week.me.players.some(p => p.id === id), p = (mine ? week.me : week.opp).players.find(x => x.id === id);
  if (!p) return null;
  const d = mine && p.held && advice?.decisions.find(x => x.id === id), guess = !mine && !p.lock && !p.open && advice?.oppLocks[id], last = [...p.games].reverse().find(g => g.state === 'done');
  const slot = p.slot >= 0 ? p.slot : null, played = p.games.filter(g => g.state === 'done' && !g.dnp);
  const lockAt = g => { act.lock(p, { gameId: g.id, score: g.score, slot: d?.slot && g.id === p.held.gameId ? d.slot.i : slot }); close(); };
  const title = p.lock ? `${p.name} is locked at ${one(p.lock.score)}` : d ? headline(d, p.name) : p.passed ? `You passed on ${p.name}'s ${one(last.score)}` : guess ? `${p.name} is probably locked at ${one(guess.score)}` : p.full;
  const benched = mine && !p.lock && !p.held && !p.passed && last && !last.dnp && p.games.at(-1).state !== 'live' && !p.games.some(g => g.state === 'live');
  return html`<dialog ref=${ref} onClose=${close} onClick=${e => e.target === ref.current && close()} aria-label=${p.full}><div class="sheet">
    <header><h2>${title}</h2><button class="close" onClick=${close}>Close</button></header>
    <p class="small quiet">${[p.full, p.team, p.pos.join('/'), p.slot >= 0 ? `in your ${week.me.slots[p.slot]} slot` : 'on the bench'].join(', ').replace('your', mine ? 'your' : 'their')}</p>
    ${d && html`<p>${reason(d, p)}</p><div class="cmp"><div class=${d.lean === 'lock' ? 'best' : ''}><span class="small quiet">If you lock</span><span class="num">${pct(d.lock.win)}</span><span class="small">to win the week</span></div><div class=${d.lean === 'pass' ? 'best' : ''}><span class="small quiet">If you pass</span><span class="num">${pct(d.pass.win)}</span><span class="small">to win the week</span></div></div>`}
    ${d?.slot && html`<div class="place"><span class="small quiet">${d.lean === 'lock' ? 'Which slot' : 'If you lock him anyway'}</span><b>${slotMoves(d.slot, id, namesOf(week), week.me.slots)}</b><span class="small quiet">${slotReason(d.slot)}</span></div>`}
    ${guess && html`<p>Sleeper doesn't show locks, so this is an estimate. He's still in their lineup and ${one(guess.score)} is a score worth keeping.</p>`}
    ${p.note && html`<p class="small">${p.note.text}</p>`}
    <ul class="games">${p.games.map(g => html`<li><span>${vs(g)}</span>
      ${picking && g.state === 'done' && !g.dnp ? html`<button class="link" onClick=${() => lockAt(g)}>Locked at ${one(g.score)}</button>` : html`<b>${g.state === 'next' ? (g.p < .1 ? 'Out' : `${Math.round(g.mean)} projected`) : g.dnp ? 'Did not play' : `${one(g.score)}${g.state === 'live' ? ' so far' : ''}`}</b>`}</li>`)}</ul>
    ${mine && p.held?.deadline && html`<p class="small quiet">Decide before ${when(p.held.deadline)}${sameDay(p.held.deadline) ? ' today' : ''}.</p>`}
    ${benched && html`<p class="small quiet">This score can't be locked because he looks to have been on your bench, or a later game has started.</p>`}
    <div class="btns">
      ${p.lock ? html`<button class="b" onClick=${() => { act.unlock(p); close(); }}>He isn't locked</button>`
        : d ? html`<button class=${`b ${d.lean === 'lock' ? 'go' : ''}`} onClick=${() => lockAt(p.games.find(g => g.id === p.held.gameId))}>I locked him</button><button class=${`b ${d.lean === 'pass' ? 'go' : ''}`} onClick=${() => { act.pass(p); close(); }}>I passed</button><button class="b" onClick=${() => { act.started(p, p.held.gameId, false); close(); }}>He was on my bench</button>`
        : p.passed ? html`<button class="b" onClick=${() => { act.unpass(p, last.id); close(); }}>Undo pass</button>`
        : guess ? html`<button class="b go" onClick=${() => { act.lock(p, { gameId: p.games.find(g => g.day === guess.day).id, score: guess.score, slot }); close(); }}>Yes, he's locked</button><button class="b" onClick=${() => { act.notLocked(p); close(); }}>He isn't locked</button>`
        : benched ? html`<button class="b" onClick=${() => { act.started(p, last.id, true); close(); }}>He was starting</button>` : null}
      ${!p.lock && played.length > 0 && !picking && html`<button class="b" onClick=${() => pick(true)}>${mine ? 'I locked a different game' : "He's locked at another score"}</button>`}
    </div></div></dialog>`;
}

export function Setup({ find, done }) {
  const [name, setName] = useState(''), [state, set] = useState({});
  const go = async e => { e.preventDefault(); if (!name.trim()) return; set({ busy: true });
    try { const r = await find(name); set(!r ? { error: `Sleeper has no user called ${name.trim()}. Check the spelling.` } : !r.leagues.length ? { error: 'That account has no NBA leagues this season.' } : r); }
    catch { set({ error: "Couldn't reach Sleeper. Check your connection and try again." }); } };
  return html`<main class="setup"><h1>Your matchup, your locks, your odds</h1><p class="quiet">Reads your Sleeper league. You still make every move in Sleeper.</p>
    <form onSubmit=${go}><label for="u">Sleeper username</label><input id="u" value=${name} onInput=${e => setName(e.target.value)} autocapitalize="none" autocorrect="off" autocomplete="username" spellcheck="false"/>
    <button class="b go" disabled=${state.busy}>${state.busy ? 'Looking' : 'Find my leagues'}</button></form>
    ${state.error && html`<p role="alert">${state.error}</p>`}
    ${state.leagues && html`<h2>Choose your league</h2>${state.leagues.map(l => html`<button class="b" onClick=${() => done({ userId: state.userId, leagueId: l.id, name: l.name })}>${l.name}${l.lockIn ? '' : ' (not Lock-In, advice will be wrong)'}</button>`)}`}</main>`;
}

export function SignIn({ signIn, done, close }) {
  const ref = useRef(), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); return () => d.close(); }, []);
  const go = async e => { e.preventDefault(); setBusy(true); setError(null); const problem = await signIn(email.trim(), password); setBusy(false); problem ? setError(problem) : done(); };
  return html`<dialog ref=${ref} onClose=${close} onClick=${e => e.target === ref.current && close()} aria-label="Sign in to sync"><div class="sheet">
    <header><h2>Sign in to sync</h2><button class="close" onClick=${close}>Close</button></header>
    <p class="small quiet">Use the email and password you made for this app. You only do this once on each device.</p>
    <form class="fields" onSubmit=${go}><label for="e">Email</label><input id="e" type="email" required value=${email} onInput=${e => setEmail(e.target.value)} autocomplete="username"/>
    <label for="p">Password</label><input id="p" type="password" required value=${password} onInput=${e => setPassword(e.target.value)} autocomplete="current-password"/>
    ${error && html`<p role="alert">${error}</p>`}
    <button class="b go" disabled=${busy}>${busy ? 'Signing in' : 'Sign in'}</button></form></div></dialog>`;
}
