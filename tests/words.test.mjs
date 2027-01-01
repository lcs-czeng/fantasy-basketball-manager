import test from 'node:test';
import assert from 'node:assert/strict';
import { reason, headline, odds, pct, age, slotMoves, slotReason, gain, both, looks, span, condition, afterwards, reading, checking, leftOut, form, average, steady, theirSide, planned, message, timing, inFavour, watchOut, backup } from '../js/ui/words.js';
const d = (o = {}) => ({ score: 24.5, call: 'lock', lean: 'lock', beats: .26, ahead: [{}, {}, {}], ...o });
test('reasons read as sentences', () => {
  assert.equal(headline(d(), 'Pritchard'), 'Lock Pritchard at 24.5');
  assert.equal(reason(d(), { avg: 15.4 }), "He averages 15.4. There's about a 1 in 4 chance he beats 24.5 in his 3 games left.");
  assert.equal(reason(d({ call: 'pass', lean: 'pass', beats: .95, ahead: [{}] }), { avg: 29.6 }), "He averages 29.6. It's very likely he beats 24.5 in his 1 game left.");
  assert.match(reason(d({ call: 'close', lean: 'pass' }), { avg: 20 }), /I lean pass\.$/);
  assert.match(reason(d({ ahead: [] }), { avg: 20 }), /no games left/);
});
test('extremes never claim certainty', () => { assert.equal(pct(1), 'over 99%'); assert.equal(pct(0), 'under 1%'); assert.equal(pct(.378), '38%'); assert.equal(odds(.5), 'an even chance'); });
test('age', () => { assert.equal(age('2026-12-30T10:00Z', Date.parse('2026-12-30T10:40Z')), '40 min ago'); });
test('slot advice reads as steps, with the reason', () => {
  const names = { a: 'Thompson', b: 'George', c: 'Miller', e: 'Pritchard' }, slots = ['PG', 'SF', 'UTIL'], s = o => ({ i: 0, name: 'PG', steps: [], others: 4, after: [], tie: false, cost: 0, only: false, ...o });
  assert.equal(slotMoves(s(), 'a', names, slots), 'Lock Thompson in PG, where he is now.');
  assert.equal(slotMoves(s({ steps: [{ swap: ['a', 'b'] }] }), 'a', names, slots), 'In Sleeper, swap Thompson with George. Then lock Thompson in PG.');
  assert.equal(slotMoves(s({ steps: [{ swap: ['b', 'c'] }, { move: 'a', to: 0 }], after: ['e'] }), 'a', names, slots), 'After locking Pritchard, swap George with Miller, then move Thompson to PG. Then lock Thompson in PG.');
  assert.equal(slotMoves(s({ steps: [{ bench: 'b' }, { move: 'a', to: 0 }] }), 'a', names, slots), 'In Sleeper, bench George, then move Thompson to PG. Then lock Thompson in PG.');
  assert.equal(slotReason(s({ only: true })), 'PG is the only open slot he can take.');
  assert.equal(slotReason(s({ cost: 20.3 })), 'Any other slot would cost you about 20 points.');
  assert.equal(slotReason(s({ tie: true })), 'More than one slot gives about the same odds, so there is no need to move him.');
  assert.equal(slotReason(s({ tie: true, steps: [{ swap: ['a', 'b'] }] })), 'More than one slot gives about the same odds, but only 4 of your other players could fill PG. Using it keeps the easier slots open.');
  assert.equal(slotReason(s()), 'It gives you the best odds with the players you have left.');
});

test('gains carry a sign, and never a minus on nothing', () => { assert.deepEqual([7.04, -1.25, -.04, 0].map(gain), ['+7.0', '−1.3', '0.0', '0.0']); });
test('names and weeks read as sentences', () => {
  assert.equal(both(['Bailey']), 'Bailey'); assert.equal(both(['Şengün', 'Bailey']), 'Şengün and Bailey'); assert.equal(both(['A', 'B', 'C']), 'A, B and C');
  assert.equal(span([{ week: 12 }, { week: 13 }, { week: 24 }]), 'weeks 12 to 24'); assert.equal(span([{ week: 24 }]), 'week 24');
});
test('a planned trade reads as a sentence', () => { assert.equal(planned('Hoops', ['Anunoby', 'Bailey'], ['Johnson']), 'Planned with Hoops: Anunoby and Bailey for Johnson. Everything here counts it as done.'); assert.equal(planned('Hoops', ['Joe'], ['Jackson Jr.']), 'Planned with Hoops: Joe for Jackson Jr. Everything here counts it as done.'); });
test('how a trade looks to them', () => {
  assert.deepEqual([2, 1.9, 0, -2, -2.1, -4, -4.1].map(looks), ['Looks good for them', 'Looks even to them', 'Looks even to them', 'Looks even to them', 'They may want more', 'They may want more', "They'd probably say no"]);
});
test('an injury comes with the expected return, unless that day has passed', () => {
  const now = new Date('2027-01-01T08:00Z'), p = o => ({ status: 'Out', note: { back: '2027-01-10' }, left: 20, ...o });
  assert.equal(condition(p(), now), 'Out, maybe back Jan\u00a010', 'the date stays on one line'); assert.equal(condition(p({ note: { back: '2026-12-30' } }), now), 'Out'); assert.equal(condition(p({ note: null }), now), 'Out');
  assert.equal(condition(p({ status: null, note: null }), now), ''); assert.equal(condition(p({ status: null, note: null, left: 0 }), now), 'No games projected'); assert.equal(condition(p({ left: 0, note: null }), now), 'Out, no games projected');
  assert.equal(condition(p({ status: null, note: null, filled: 11 }), now), 'No numbers from Sleeper for 11 weeks yet, so the app fills them in'); assert.equal(condition(p({ note: null, filled: 1 }), now), 'Out. No numbers from Sleeper for 1 week yet, so the app fills it in');
});
test('what a trade leaves each side to do', () => {
  const name = id => ({ a: 'Strawther', b: 'Strus', c: 'Lowe', j: 'Porter Jr.' })[id], t = o => ({ drop: [], theirDrop: [], open: 0, pickup: null, give: ['x'], get: ['y'], ...o });
  assert.deepEqual(afterwards(t(), name), []); assert.deepEqual(afterwards(t({ open: 1 }), name), [], 'the spot was open before');
  assert.deepEqual(afterwards(t({ give: ['x', 'z'], open: 1, pickup: { id: 'b', gain: .62 } }), name), ["You'd have an open roster spot. The best free agent for it is Strus, about +0.6 a week more."]);
  assert.deepEqual(afterwards(t({ give: ['x', 'z'], open: 1 }), name), ["You'd have an open roster spot, but no free agent would add much."]);
  assert.deepEqual(afterwards(t({ drop: ['a'], theirDrop: ['c'] }), name), ["You'd also have to drop someone. Strawther helps you least.", "They'd also have to drop someone, likely Lowe."]);
  assert.deepEqual(afterwards(t({ theirDrop: ['j'] }), name), ["They'd also have to drop someone, likely Porter Jr."], 'one full stop is enough');
});
test('progress and gaps', () => {
  assert.equal(reading(3, 14), 'Reading the coming weeks, 3 of 14'); assert.equal(checking(40, 215), 'Checking trades, 40 of 215'); assert.equal(checking(0, 0), 'Checking trades');
  assert.equal(leftOut(1, 13), "1 of the 13 weeks left couldn't be read, so these numbers leave it out."); assert.equal(leftOut(3, 13), "3 of the 13 weeks left couldn't be read, so these numbers leave them out.");
});
test('a player without a real average or a projection shows a dash', () => {
  assert.equal(form({ avg: 19.4, gp: 27, proj: 18.3 }), 'avg 19.4, proj 18.3'); assert.equal(form({ avg: 0, gp: 0, proj: 14.8 }), 'avg –, proj 14.8'); assert.equal(form({ avg: 10.2, gp: 26, proj: 0 }), 'avg 10.2, proj –');
  assert.equal(average({ avg: -.5, gp: 1 }), '–', 'one game is not an average'); assert.equal(average({ avg: 18, gp: 5 }), '18.0');
});
test('what a trade is worth if averages hold, and to the other side', () => {
  assert.equal(steady(4.44), '+4.4 if averages hold.'); assert.equal(theirSide(-8.1), 'By projection it costs them 8.1 a week.'); assert.equal(theirSide(2), 'By projection it adds 2.0 a week for them.'); assert.equal(theirSide(.02), 'By projection it changes nothing for them.');
});

const WHO = Object.fromEntries(Object.entries({ o: ['OG', 'Anunoby', 19.4], b: ['Ace', 'Bailey', 17.8], j: ['Jalen', 'Johnson', 32.4], c: ['Cedric', 'Coward', 15], s: ['Shai', 'Gilgeous-Alexander', 35], k: ['Desmond', 'Bane', 19], n: ['Daniss', 'Jenkins', 16.9], a: ['Precious', 'Achiuwa', 14.6], y: ['Trey', 'Lyles', 9], t: ['Gui', 'Santos', 8], r: ['Kevin', 'Porter Jr.', 21], i: ['Isaiah', 'Joe', 16.5] })
  .map(([id, [first, name, avg]]) => [id, { id, name, full: `${first} ${name}`, avg, gp: 30 }])), who = id => WHO[id];
const fact = o => ({ starts: [], over: [], deep: false, games: null, deals: null, paid: null, wait: [], until: null, admit: [], before: [], returns: null, close: null, ...o }), trade = o => ({ give: ['o', 'b'], get: ['j'], edge: 0, theirs: 0, theirDrop: [], ...o });

test('the message asks, offers, gives an honest reason and leaves the door open', () => {
  const says = (o, r) => message(fact(o), trade(r), who).replace(/^Hey, /, '').replace(/ If that's not it, who do you like on my team\?$/, '');
  assert.equal(message(fact(), trade({ give: ['o'] }), who), "Hey, would you move Jalen Johnson? I'd give you OG Anunoby. If that's not it, who do you like on my team?", 'claims nothing that is not so');
  assert.equal(says({ starts: ['o', 'b'], deep: true }), "would you move Jalen Johnson? I'd give you OG Anunoby and Ace Bailey. I've got more depth than I can start, and they'd both start for you.");
  assert.equal(says({ starts: ['b'], deep: true }), "would you move Jalen Johnson? I'd give you OG Anunoby and Ace Bailey. I've got more depth than I can start, and Bailey would start for you.");
  assert.equal(says({ starts: ['o'] }, { give: ['o'] }), "would you move Jalen Johnson? I'd give you OG Anunoby. He'd start for you.");
  assert.equal(says({ starts: ['o', 'b', 'i'] }, { give: ['o', 'b', 'i'] }), "would you move Jalen Johnson? I'd give you OG Anunoby, Ace Bailey and Isaiah Joe. They'd all start for you.");
  assert.equal(says({ deep: true }, { give: ['r'] }), "would you move Jalen Johnson? I'd give you Kevin Porter Jr. I've got more depth than I can start.", 'one full stop');
  assert.equal(says({ deals: { n: 0, most: false } }, { give: ['o'], get: ['j', 'c'] }), "are you open to a trade? I'd like Jalen Johnson and Cedric Coward, and I'd give you OG Anunoby.", 'someone who has not traded yet is asked that first');
});

test('when to make the offer', () => {
  const at = o => timing(fact(o), who).replaceAll('\u00a0', ' '), both = (until, returns) => at({ wait: ['o', 'b'], until, before: ['j'], returns });
  assert.equal(at(), ''); assert.equal(timing(fact({ before: ['j'], returns: '2027-01-07' }), who), 'Before Johnson is back, maybe Jan\u00a07. Good news on him raises the price.', 'the date stays on one line');
  assert.equal(at({ before: ['j', 'c'] }), 'Before Johnson and Coward are back. Good news on them raises the price.');
  assert.equal(at({ wait: ['o', 'b'], until: '2027-01-02' }), 'After Anunoby and Bailey are back, maybe Jan 2. Hurt players are a harder sell.'); assert.equal(at({ wait: ['o'] }), 'After Anunoby is back. Hurt players are a harder sell.');
  assert.equal(both('2027-01-02', '2027-01-07'), 'After Anunoby and Bailey are back, maybe Jan 2, and before Johnson is, maybe Jan 7. Hurt players are a harder sell, and good news on Johnson raises the price.');
  assert.equal(both(null, null), 'After Anunoby and Bailey are back and before Johnson is. Hurt players are a harder sell, and good news on Johnson raises the price.');
  for (const until of ['2027-01-07', '2027-01-09']) assert.equal(both(until, '2027-01-07'), "Now. Johnson may be back as soon as Anunoby and Bailey are, and good news on him raises the price.", 'there is nothing to wait for');
});

test('a hurt player is only worth hurrying for if the trade survives a longer absence', () => {
  const at = (o, late) => timing(fact(o), who, late).replaceAll('\u00a0', ' '), hurt = { before: ['j'], returns: '2027-01-07' };
  assert.equal(at(hurt, { gain: 5.42, steady: 1.8 }), "Before Johnson is back, maybe Jan 7. Good news on him raises the price. If he misses another month, it's still +5.4 a week, or +1.8 if averages hold.");
  assert.equal(at({ ...hurt, wait: ['o'], until: '2027-01-02' }, { gain: 5.42, steady: 1.8 }), "After Anunoby is back, maybe Jan 2, and before Johnson is, maybe Jan 7. Hurt players are a harder sell, and good news on Johnson raises the price. If he misses another month, it's still +5.4 a week, or +1.8 if averages hold.");
  assert.equal(at(hurt, { gain: 1.7, steady: -1.3 }), "Once Johnson is cleared to play. If he misses another month, it's only +1.7 a week, or −1.3 if averages hold."); assert.equal(at({ ...hurt, wait: ['o'] }, { gain: -.5, steady: 1 }), "Once Johnson is cleared to play. If he misses another month, it's only −0.5 a week, or +1.0 if averages hold.");
  assert.equal(at({ before: ['j', 'c'] }, { gain: 0, steady: 0 }), "Once Johnson and Coward are cleared to play. If they miss another month, it's only 0.0 a week, or 0.0 if averages hold."); assert.match(at({ before: ['j', 'c'] }, { gain: 2, steady: 1 }), /If they miss another month, it's still/);
});

test('points in his favour, at most three, the strongest first', () => {
  const say = (o, r) => inFavour(fact(o), trade(r), who);
  assert.deepEqual(say({ starts: ['o', 'b'], over: ['n', 'a'] }), ['Anunoby and Bailey would both start for them by season average, ahead of Jenkins (16.9) and Achiuwa (14.6).']);
  assert.deepEqual(say({ starts: ['o'] }, { give: ['o'] }), ['Anunoby would start for them by season average.']);
  assert.deepEqual(inFavour(fact({ starts: ['o'], over: ['a'] }), trade({ give: ['o'] }), id => id === 'a' ? { ...WHO.a, gp: 2 } : WHO[id]), ['Anunoby would start for them by season average, ahead of Achiuwa.'], 'two games are not an average');
  assert.deepEqual(say({ starts: ['o', 'b', 'i'] }, { give: ['o', 'b', 'i'] }), ['Anunoby, Bailey and Joe would all start for them by season average.']);
  assert.deepEqual(say({ starts: ['b'], over: ['a'] }), ["Lead with Bailey, who'd start for them by season average, ahead of Achiuwa (14.6)."]);
  assert.deepEqual(say({}, { theirs: 2.34 }), ['By projection it helps them too, by about 2.3 a week.']); assert.deepEqual(say({}, { theirs: .9 }), []);
  assert.deepEqual(say({}, { edge: 2 }), ["By season average they come out ahead, so don't add anyone yet."]); assert.deepEqual(say({}, { edge: 1.9 }), []);
  assert.deepEqual(say({ paid: { gave: ['i'], got: ['j', 'r'], more: false } }), ["They only gave up Joe to get Johnson and Porter Jr. You're offering more."]); assert.deepEqual(say({ paid: { gave: ['i'], got: ['j'], more: true } }), []);
  assert.deepEqual(say({ deals: { n: 6, most: true } }), ["They've made 6 trades, the most in the league, so they're open to deals."]); assert.deepEqual(say({ deals: { n: 3, most: false } }), ["They've made 3 trades this season, so they're open to deals."]); assert.deepEqual(say({ deals: { n: 2, most: true } }), []);
  assert.deepEqual(say({ games: { give: [['o', 3], ['b', 4]], get: [['j', 2]] } }), ["They'd get more games next week: 3 from Anunoby and 4 from Bailey, against 2 from Johnson."]);
  assert.deepEqual(say({ games: { give: [['o', 1]], get: [['j', 0]] } }, { give: ['o'] }), ["They'd get more games next week: 1 from Anunoby, against none from Johnson."]);
  const all = say({ starts: ['o', 'b'], deals: { n: 6, most: true }, games: { give: [['o', 3]], get: [['j', 2]] } }, { edge: 3, theirs: 2 }); assert.equal(all.length, 3); assert.match(all[0], /start/); assert.match(all[1], /projection/);
});

test('what to watch out for', () => {
  const mind = (o, r) => watchOut(fact({ starts: ['o', 'b'], ...o }), trade(r), who), paid = { gave: ['s', 'k'], got: ['j', 'r'], more: true }, first = 'Expect a first no.'; assert.deepEqual(mind(), []);
  assert.deepEqual(mind({ paid }), [`${first} They gave up Gilgeous-Alexander and Bane to get Johnson and Porter Jr.`]); assert.deepEqual(mind({ paid: { ...paid, more: false } }), []);
  assert.deepEqual(mind({ starts: [] }), [`${first} Neither player would start for them by season average.`]); assert.deepEqual(mind({ starts: [] }, { give: ['o'] }), [`${first} He wouldn't start for them by season average.`]); assert.deepEqual(mind({ starts: [] }, { give: ['o', 'b', 'i'] }), [`${first} None of your players would start for them by season average.`]);
  assert.deepEqual(mind({}, { gain: -3.24 }), ['This costs you about 3.2 a week, so change it before you send it.']); assert.deepEqual(mind({}, { gain: -.9 }), []);
  assert.deepEqual(mind({}, { edge: -2.1 }), [`${first} By season average they come out behind.`]); assert.deepEqual(mind({}, { edge: -2 }), []); assert.deepEqual(mind({ deals: { n: 0, most: false } }), ["Give it time. They haven't made a trade this season."]);
  assert.deepEqual(mind({ paid, starts: [], deals: { n: 0, most: false } }, { edge: -5 }), [`${first} By season average they come out behind.`], 'one reason is enough, the plainest');
  assert.deepEqual(mind({ admit: ['b', 'r'] }), ["Say up front that Bailey and Porter Jr. are hurt. They'll see it anyway."]); assert.deepEqual(mind({ admit: ['b'] }), ["Say up front that Bailey is hurt. They'll see it anyway."]);
  assert.deepEqual(mind({}, { theirDrop: ['y', 't'] }), ["They'd have to drop 2 players, likely Lyles and Santos. If that's the problem, offer to take them in the deal."]); assert.deepEqual(mind({}, { theirDrop: ['r'] }), ["They'd have to drop someone, likely Porter Jr. If that's the problem, offer to take him in the deal."]);
  assert.deepEqual(mind({}, { theirs: -8.12 }), ["Don't bring up projections. By those, this costs them about 8.1 a week. If they come up, stick to season averages."]); assert.deepEqual(mind({}, { theirs: -.9 }), []);
  assert.equal(mind({}, { theirs: -8.12, edge: -3 })[1], "Don't bring up projections. By those, this costs them about 8.1 a week.", 'averages are no help either');
  assert.deepEqual(mind({ close: { me: 6, them: 7, cut: 6 } }), ["Don't bring up the standings. You're 6th, they're 7th and only 6 make the playoffs."]); assert.match(mind({ close: { me: 1, them: 2, cut: 3 } })[0], /1st, they're 2nd/); assert.match(mind({ close: { me: 13, them: 3, cut: 4 } })[0], /13th, they're 3rd/);
  assert.equal(mind({ paid, admit: ['b'], close: { me: 6, them: 7, cut: 6 } }, { theirDrop: ['y'], theirs: -8 }).length, 4, 'short enough to read');
});

test('each fallback says when to use it', () => {
  assert.deepEqual(backup({ kind: 'more', player: 'i' }, who), ['They want more', 'Add Joe']); assert.deepEqual(backup({ kind: 'instead', out: 'b', player: 'i' }, who), ["They don't want Bailey", 'Offer Joe instead']);
  const next = { kind: 'next', name: 'Hoops', give: ['o', 'b'], get: ['c'] }; assert.deepEqual(backup(next, who), ["It's still no", 'Anunoby and Bailey to Hoops for Coward']); assert.deepEqual(backup({ ...next, better: true }, who), ['A better trade for you', 'Anunoby and Bailey to Hoops for Coward']);
});
