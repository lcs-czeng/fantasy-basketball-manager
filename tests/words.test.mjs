import test from 'node:test';
import assert from 'node:assert/strict';
import { reason, headline, odds, pct, age } from '../js/ui/words.js';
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
