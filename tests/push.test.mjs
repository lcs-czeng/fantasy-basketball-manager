import test from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, vapid, newKeys, b64, unb64 } from '../supabase/functions/alerts/push.js';
test('encrypts exactly like the example in the web push standard (RFC 8291)', async () => {
  const sub = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = unb64(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const out = await encrypt(sub, 'When I grow up, I want to be a watermelon', { salt: unb64('DGv6ra1nlYgDCS1FRnbzlw'), jwk });
  assert.equal(b64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('the sender proof is signed for the right service and expires within a day', async () => {
  const keys = await newKeys(), h = await vapid('https://web.push.apple.com/abc', keys, 'https://example.com', 1e12), [, jwt, k] = h.match(/^vapid t=(.+), k=(.+)$/);
  const [head, body, sig] = jwt.split('.'), claims = JSON.parse(new TextDecoder().decode(unb64(body)));
  assert.deepEqual(claims, { aud: 'https://web.push.apple.com', exp: 1e9 + 12 * 3600, sub: 'https://example.com' }); assert.equal(k, keys.public);
  const key = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(sig), new TextEncoder().encode(`${head}.${body}`)));
});
