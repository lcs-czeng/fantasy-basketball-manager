import test from 'node:test';
import assert from 'node:assert/strict';
import { reason, headline, odds, pct, age, slotMoves, slotReason, gain, both, looks, span, condition, afterwards, reading, checking, leftOut, form, average, steady, theirSide, planned } from '../js/ui/words.js';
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
test('a planned trade reads as a sentence', () => { assert.equal(planned('Bois', ['Anunoby', 'Bailey'], ['Johnson']), 'Planned with Bois: Anunoby and Bailey for Johnson. Everything here counts it as done.'); assert.equal(planned('Bois', ['Joe'], ['Jackson Jr.']), 'Planned with Bois: Joe for Jackson Jr. Everything here counts it as done.'); });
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
