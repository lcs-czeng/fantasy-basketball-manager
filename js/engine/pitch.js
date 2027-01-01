// What could win the other manager over, what to leave out and when to ask. It all comes from the league's own numbers, and a fact is
// only there when it's true for this trade.
import { bestLineup, isOut, dueBack } from './rules.js';
import { known, level, look, CLOSE } from './trade.js';

const DAY = 864e5, SOON = 14 * DAY; // a player back within two weeks is worth waiting for
const CLEAR = 2;         // points of season average: real trades in this league were about this far apart
const NEAR = 2;          // places from the last playoff spot

export function pitch(g, { team: id, give, get }, now = new Date()) {
  const P = x => g.players[x], me = g.teams.find(t => t.id === g.me), them = g.teams.find(t => t.id === id), m = { players: g.players, level: level(g) }, good = x => known(P(x)) > m.level;
  const best = ids => new Set(bestLineup(ids.map(x => ({ id: x, pos: P(x).pos, value: known(P(x)) })), g.slots.map((name, i) => ({ i, name }))).values());
  const can = them.ids.filter(x => !isOut(P(x))), was = best(can), will = best([...can.filter(x => !get.includes(x)), ...give]), mine = best(me.ids);

  const week = g.weeks[0]?.week === g.next ? g.weeks[0] : null, plays = ids => ids.map(x => [x, (week?.games[x] || []).filter(d => d[1] > 1).length]), most = (ids, f) => f(...plays(ids).map(x => x[1]));

  const made = x => g.trades.filter(t => [...Object.values(t.adds), ...Object.values(t.drops)].includes(x)).length, n = g.trades && made(id);

  // What they gave for the best player he wants, next to what this trade gives for him. Only if that trade was about him.
  const star = get.reduce((a, b) => look(m, b) > look(m, a) ? b : a), deal = g.trades?.findLast(t => t.adds[star] === id), side = of => Object.keys(of).filter(x => of[x] === id).sort((a, b) => look(m, b) - look(m, a));
  const gave = deal ? side(deal.drops) : [], got = deal ? side(deal.adds) : [], price = (out, inn) => out.reduce((t, x) => t + look(m, x), 0) - inn.reduce((t, x) => t + look(m, x), 0) + look(m, star);
  const told = gave.length && got[0] === star && !deal.extra && [...gave, ...got].every(x => P(x)?.pos.length), gap = told ? price(gave, got) - price(give, get) : 0;

  // Waiting only helps while there's still time to trade.
  const time = g.deadline ? (g.deadline - g.next + 1) * 7 * DAY : SOON, soon = (x, most, other) => { const d = dueBack(P(x), now); return d ? Date.parse(d) - now < most : other; };
  const hurt = give.filter(x => P(x).status && !/^(prob|sus)/i.test(P(x).status)), wait = hurt.filter(x => soon(x, Math.min(SOON, time), !isOut(P(x)) && time > 0)), until = wait.map(x => dueBack(P(x), now));
  const before = get.filter(x => isOut(P(x)) && P(x).left > 0 && good(x) && soon(x, SOON, true));

  return {
    starts: give.filter(x => will.has(x) && good(x)), over: [...was].filter(x => !will.has(x) && !get.includes(x)).sort((a, b) => known(P(b)) - known(P(a))),
    deep: give.some(x => !mine.has(x) && good(x)),
    games: week && most(give, Math.min) > most(get, Math.max) ? { give: plays(give), get: plays(get) } : null,
    deals: g.trades && { n, most: n > Math.max(0, ...g.teams.filter(t => t !== them).map(t => made(t.id))) },
    paid: Math.abs(gap) > CLEAR ? { gave, got, more: gap > 0 } : null,
    wait, until: until.every(Boolean) ? until.sort().at(-1) || null : null, admit: hurt.filter(x => !wait.includes(x)),
    before, returns: before.map(x => dueBack(P(x), now)).filter(Boolean).sort()[0] || null,
    close: g.cut && Math.abs(me.won - them.won) <= 1 && [me, them].every(t => Math.abs(t.place - g.cut) <= NEAR) ? { me: me.place, them: them.place, cut: g.cut } : null,
  };
}

// Where to go if they won't deal: the best trade with someone else, by projections and averages together. better: worth more to him than this one.
export function nextBest(ideas, r) {
  const [next] = (ideas || []).filter(t => t.team !== r.team).sort((a, b) => b.gain + b.steady - a.gain - a.steady);
  return next ? { ...next, better: next.gain > r.gain + CLOSE } : null;
}
