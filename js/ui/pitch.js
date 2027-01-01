// How to pitch a trade to the other manager: what to send, when, what helps, what hurts and what else to offer.
import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact-htm.js';
import { pitch, nextBest } from '../engine/pitch.js';
import { both, gain, message, timing, inFavour, watchOut, backup } from './words.js';

// league and r stay as they were when it opened, so a refresh doesn't change the advice while he's reading it. Only past trades are let
// in later: the first time, they may still be on their way. r: what the trade does, or nothing yet for a planned one. choose: builds another offer.
export function Pitch({ t, league, trade, r: now, planned, choose, close }) {
  const g = useMemo(() => league.trades || !t.league?.trades ? league : { ...league, trades: t.league.trades, players: { ...t.league.players, ...league.players } }, [t.league?.trades]);
  const ref = useRef(), [asked, setAsked] = useState(null), found = asked && t.backups?.id === asked ? t.backups : null, [copied, setCopied] = useState(null), team = id => g.teams.find(x => x.id === id).name, who = id => g.players[id], names = ids => both(ids.map(id => who(id).name));
  const f = useMemo(() => pitch(g, trade), [g]);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); setAsked(t.findBackups(trade, f.before, planned ? league : undefined)); return () => d.close(); }, []);
  const r = now || found?.r, text = message(f, trade, who), when = f.before.length && !found ? `Checking what happens if ${names(f.before)} ${f.before.length > 1 ? 'are' : 'is'} out longer.` : timing(f, who, found?.late), best = r && !planned ? nextBest(t.ideas?.filter(x => [...x.give, ...x.get].every(who)), r) : null; // the ideas on a planned trade's list already count it as done
  const offers = found ? [...found.list, ...best ? [{ ...best, kind: 'next', name: team(best.team) }] : []] : []; // all at once, so none moves under his finger
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied('yes'); } catch { setCopied('no'); } }, tips = (title, list) => list.length > 0 && html`<h3>${title}</h3><ul class="tips">${list.map(x => html`<li>${x}</li>`)}</ul>`;
  return html`<dialog ref=${ref} onClose=${close} onClick=${e => e.target === ref.current && close()} aria-label=${`Pitch it to ${team(trade.team)}`}><div class="sheet">
    <header><h2>Pitch it to ${team(trade.team)}</h2><button class="close" onClick=${close}>Close</button></header>
    <p class="small quiet">${names(trade.give)} for ${names(trade.get)}</p>
    <h3>Message them first</h3>
    <p class="say">${text}</p>
    <div class="btns"><button class="b go" onClick=${copy}>${copied === 'yes' ? 'Copied' : 'Copy message'}</button></div>
    ${copied === 'no' && html`<p class="small" role="alert">That couldn't be copied. Select the message and copy it yourself.</p>`}
    ${when && html`<h3>When to offer</h3><p>${when}</p>`}
    ${r && tips('In your favour', inFavour(f, r, who))}
    ${r && tips('Watch out', watchOut(f, r, who))}
    ${(!found || offers.length > 0) && html`<h3>If they say no</h3>
      ${offers.length > 0 && html`<ul class="list">${offers.map(x => { const [then, offer] = backup(x, who); return html`<li key=${`${x.give}>${x.get}`}><button class="item" onClick=${() => { choose(x); close(); }}><span><span class="small quiet">${then}</span><b>${offer}</b></span><span class="tag num">${gain(x.gain)}</span></button></li>`; })}</ul>`}
      <p class="small quiet" role="status">${found ? 'Points a week for you. Tap one to build it.' : 'Working out what else you could offer.'}</p>`}
  </div></dialog>`;
}
