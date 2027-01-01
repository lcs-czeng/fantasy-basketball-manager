import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { Pitch } from './pitch.js';
import { one, gain, both, span, looks, condition, afterwards, reading, checking, leftOut, form, average, steady, theirSide, planned, age } from './words.js';

const useMedia = q => { const [on, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return on; };
const names = (g, ids) => both(ids.map(id => g.players[id].name));
const teamOf = (g, id) => g.teams.find(t => t.id === id);
const byProjection = (g, ids) => [...ids].sort((a, b) => (g.players[b].left > 0) - (g.players[a].left > 0) || g.players[b].proj - g.players[a].proj || g.players[b].avg - g.players[a].avg);

const Progress = ({ text, done, of }) => html`<div class="progress" role="status"><span class="small">${text}</span><div class="odds"><i style=${`width:${of ? Math.round(100 * done / of) : 0}%`}></i></div></div>`;

function Planned({ t, build }) {
  const [open, pitch] = useState(null);
  return html`${t.league.plan.map((p, i) => html`<div class="notice prompt" key=${i}><span>${planned(teamOf(t.league, p.team).name, ...[p.give, p.get].map(ids => ids.map(id => t.league.players[id].name)))}</span>
      <span><button class="link" onClick=${() => pitch({ trade: p, league: t.without(p), choose: x => { t.open(x, p); build(); } })}>How to pitch it</button><button class="link" onClick=${() => t.unplan(i)}>Remove</button></span></div>`)}
    ${open && html`<${Pitch} t=${t} ...${open} planned close=${() => pitch(null)}/>`}`;
}

function Idea({ g, idea, open }) {
  const side = (title, ids) => html`<span><span class="small quiet">${title}</span>${ids.map(id => { const p = g.players[id], note = condition(p); return html`<span class="who"><b>${p.name}</b><span class="small quiet">${form(p)}</span>${note && html`<span class="small">${note}</span>`}</span>`; })}</span>`;
  return html`<button class="idea" onClick=${open}><span class="lead"><span><span class="num">${gain(idea.gain)}</span> a week</span><span class="team quiet">${teamOf(g, idea.team).name}</span></span>
    <span class="sides">${side('You give', idea.give)}${side('You get', idea.get)}</span>
    <span class="small">${idea.safest && html`<b>Safest pick. </b>`}${idea.edge >= 2 ? `${looks(idea.edge)}. ` : ''}${steady(idea.steady)}</span></button>`;
}

function Find({ t, build }) {
  const { league: g, ideas, step, keep } = t, [choosing, choose] = useState(false), mine = byProjection(g, teamOf(g, g.me).ids), held = mine.filter(id => keep.includes(id));
  return html`<section><h2>Best trades for you</h2>
    <p class="small quiet">Points a week each one should add to your score over ${span(g.weeks)}. All of them look about even by season average, which is what most managers go by.</p>
    <div class="wont"><span class="small">${held.length ? html`Won't trade <b>${names(g, held)}</b>` : 'Is there anyone you won\'t trade?'}</span><button class="link" aria-expanded=${choosing} onClick=${() => choose(!choosing)}>${choosing ? 'Done' : held.length ? 'Change' : 'Choose'}</button></div>
    ${choosing && html`<div class="chips">${mine.map(id => html`<button key=${id} class="chip" aria-pressed=${keep.includes(id)} onClick=${() => t.wont(id)}>${g.players[id].name}</button>`)}</div>`}
    ${step && html`<${Progress} text=${checking(step.done, step.of)} done=${step.done} of=${step.of}/>`}
    ${ideas?.length > 0 && html`<ul class="list">${ideas.map(x => html`<li key=${`${x.give}>${x.get}`}><${Idea} g=${g} idea=${x} open=${() => { t.open(x); build(); }}/></li>`)}</ul>`}
    ${ideas && !ideas.length && !step && !t.problem && html`<p class="quiet">No even trade adds a point a week right now${keep.length ? '. Try freeing up someone you won\'t trade' : ''}. You can still test your own under Build.</p>`}
    ${ideas?.length > 0 && html`<p class="small quiet">These are estimates: the app plays out each week with your Lock-In rules and Sleeper's projections. ${ideas.some(x => x.safest) ? 'The safest pick adds the most whether the projections or the averages turn out right. ' : ''}You send the offer in Sleeper.</p>`}</section>`;
}

function Teams({ t, build }) {
  const { league: g, points, draft } = t, [open, setOpen] = useState(null), teams = [...g.teams].sort((a, b) => (points?.[b.id] || 0) - (points?.[a.id] || 0));
  return html`<section><h2>Every team</h2>
    <p class="small quiet">Strongest first, by the points a week each roster should score over ${span(g.weeks)}. Tap a team to see its players.</p>
    <ul class="list">${teams.map(x => html`<li key=${x.id}><button class="item" aria-expanded=${open === x.id} onClick=${() => setOpen(open === x.id ? null : x.id)}>
      <span><b>${x.name}</b>${x.id === g.me ? ' (you)' : ''}<span class="small quiet" style="display:block">${x.record}${x.manager && x.manager !== x.name ? `, ${x.manager}` : ''}</span></span><span class="tag num">${points ? Math.round(points[x.id]) : '–'}</span></button>
      ${open === x.id && html`<div class="roster"><p class="small quiet">Tap a player to put him in a trade.</p><ul class="list">${byProjection(g, x.ids).map(id => { const p = g.players[id], note = condition(p), chosen = draft.give.includes(id) || draft.get.includes(id);
        return html`<li key=${id}><button class="item" aria-pressed=${chosen} onClick=${() => { t.pick(x.id, id); build(); }}><span><b>${p.full}</b><span class="small quiet" style="display:block">${[p.pos.join('/'), p.team, x.reserve.includes(id) ? 'IR spot' : ''].filter(Boolean).join(', ')}</span>${note && html`<span class="small" style="display:block">${note}</span>`}</span>
          <span class="tag">${p.proj ? `${one(p.proj)} projected` : 'Not projected'}<span class="small quiet">avg ${average(p)}</span></span></button></li>`; })}</ul></div>`}</li>`)}</ul></section>`;
}

function Build({ t, wide }) {
  const [more, setMore] = useState(!!wide), [pitching, pitch] = useState(null);
  const { league: g, draft, result: r, points } = t, me = teamOf(g, g.me), them = teamOf(g, draft.team), others = g.teams.filter(x => x !== me).sort((a, b) => a.name.localeCompare(b.name)), any = draft.give.length + draft.get.length > 0, full = draft.give.length > 0 && draft.get.length > 0;
  const column = (team, title, chosen) => html`<div><h3>${title}</h3><ul class="picks">${byProjection(g, team.ids).map(id => { const p = g.players[id], on = chosen.includes(id);
    return html`<li key=${id}><button class=${`cell two-line ${on ? 'lock' : ''}`} aria-pressed=${on} onClick=${() => t.pick(team.id, id)}><span class="n"><span class=${p.name.length > 10 ? 'long' : ''}>${p.name}</span><small>${p.status && !/^(day|prob|ques|gtd|dtd)/i.test(p.status) ? `${p.status}, ` : ''}avg ${average(p)}</small></span><span class="num">${p.proj ? one(p.proj) : '–'}</span></button></li>`; })}</ul></div>`;
  return html`<section class="build"><h2>Build a trade</h2>
    <label class="with"><span class="small quiet">Trade with</span><select value=${draft.team} onChange=${e => t.team(+e.target.value)}>${others.map(x => html`<option key=${x.id} value=${x.id} selected=${x.id === draft.team}>${x.name} (${x.record})</option>`)}</select></label>
    <p class="small quiet">Tap players on both sides. The big number is his projected points a game.</p>
    <div class="columns">${column(me, 'You give', draft.give)}${column(them, 'You get', draft.get)}</div>
    <div class=${`verdict ${r ? 'done' : ''}`} role="status">${!full ? html`<p class="small">${any ? `Now pick who you'd ${draft.give.length ? 'get' : 'give'}.` : 'Pick players on both sides to see what the trade does to your score.'}</p>` : !r ? html`<p><b>Working it out</b></p>` : html`
      <p class="lead"><span class="small">${names(g, draft.give)} for ${names(g, draft.get)}</span><span class="links"><button class="link" aria-expanded=${more} onClick=${() => setMore(!more)}>${more ? 'Less' : 'Details'}</button><button class="link" onClick=${t.clear}>Clear</button></span></p>
      <p><span class="num">${gain(r.gain)}</span> a week for you</p>
      <p class="small">${looks(r.edge)}. ${steady(r.steady)}</p>
      ${more && html`<p class="small">${gain(r.playoffs)} a week in the playoffs. ${theirSide(r.theirs)}</p>${afterwards(r, id => g.players[id].name).map(x => html`<p class="small">${x}</p>`)}`}
      <div class="btns"><button class="b go" onClick=${() => pitch({ trade: r, league: g, r })}>How to pitch it</button><button class="b" onClick=${t.plan}>Plan this trade</button></div>`}</div>
    ${pitching && html`<${Pitch} t=${t} ...${pitching} choose=${t.open} close=${() => pitch(null)}/>`}</section>`;
}

export function Trade({ t, wide }) {
  const room = useMedia('(min-width: 1280px)') && wide, g = t.league, [side, setSide] = useState('Find'), part = room && t.part === 'Build' ? side : t.part, parts = room ? ['Find', 'Teams'] : ['Find', 'Teams', 'Build'];
  const go = x => { if (x !== 'Build') setSide(x); t.show(x); if (!room) scrollTo(0, 0); };
  if (t.over) return html`<h2>Trade</h2><p class="quiet">${t.left.closed ? `Trades closed after week ${t.left.deadline}.` : 'There are no weeks left to trade for.'}</p>`;
  const problem = t.problem && html`<div class="notice prompt" role="alert"><span>${t.problem}</span><button class="link" onClick=${t.retry}>Try again</button></div>`;
  if (!g) return html`<h2>Trade</h2>${problem || html`<p class="quiet">${t.ready ? 'This reads every team\'s players and what they should score in each week left. It takes a little while the first time.' : 'Reading your league.'}</p>${t.read && html`<${Progress} text=${reading(t.read.done, t.read.of)} done=${t.read.done} of=${t.read.of}/>`}`}`;
  const shown = { Find: html`<${Find} t=${t} build=${() => go('Build')}/>`, Teams: html`<${Teams} t=${t} build=${() => go('Build')}/>`, Build: html`<${Build} t=${t} wide=${room}/>` };
  const choose = html`<div class="seg">${parts.map(x => html`<button aria-pressed=${x === part} onClick=${() => go(x)}>${x}</button>`)}</div>`;
  return html`${!room && choose}${problem}
    ${t.left.deadline === t.week && html`<div class="notice">This is the last week you can trade.</div>`}
    ${g.missing > 0 && !t.read && html`<div class="notice prompt"><span>${leftOut(g.missing, g.missing + g.weeks.length)}</span><button class="link" onClick=${t.retry}>Try again</button></div>`}
    ${t.gone && html`<div class="notice">A planned trade went through or no longer fits the rosters, so it's off your list.</div>`}
    <${Planned} t=${t} build=${() => go('Build')}/>
    ${room ? html`<div class="two"><div>${choose}${shown[part]}</div>${shown.Build}</div>` : shown[part]}
    <p class="small quiet" style="margin-top:14px">${t.read ? `${reading(t.read.done, t.read.of)}.` : `Projections read ${age(Object.values(t.outlook.weeks).map(w => w.at).sort()[0])}.`}</p>`;
}
