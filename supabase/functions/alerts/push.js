// Sends a web push message: encryption per RFC 8291, sender proof (VAPID) per RFC 8292.
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const utf = s => new TextEncoder().encode(s), join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
const S = crypto.subtle, EC = name => ({ name, namedCurve: 'P-256' });
const hkdf = async (salt, secret, info, bytes) => new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S.importKey('raw', secret, 'HKDF', false, ['deriveBits']), bytes * 8));
const point = jwk => join(new Uint8Array([4]), unb64(jwk.x), unb64(jwk.y));

export async function encrypt({ p256dh, auth }, text, { salt = crypto.getRandomValues(new Uint8Array(16)), jwk } = {}) {
  jwk ??= await S.exportKey('jwk', (await S.generateKey(EC('ECDH'), true, ['deriveBits'])).privateKey);
  const theirs = unb64(p256dh), ours = point(jwk), mine = await S.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }, EC('ECDH'), false, ['deriveBits']);
  const shared = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', theirs, EC('ECDH'), false, []) }, mine, 256));
  const secret = await hkdf(unb64(auth), shared, join(utf('WebPush: info\0'), theirs, ours), 32);
  const key = await S.importKey('raw', await hkdf(salt, secret, utf('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), nonce = await hkdf(salt, secret, utf('Content-Encoding: nonce\0'), 12);
  const sealed = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(utf(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed);
}

export async function newKeys() { const jwk = await S.exportKey('jwk', (await S.generateKey(EC('ECDSA'), true, ['sign'])).privateKey); return { public: b64(point(jwk)), jwk }; }

export async function vapid(endpoint, keys, from, now = Date.now()) {
  const part = o => b64(utf(JSON.stringify(o))), text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: from })}`;
  const key = await S.importKey('jwk', { kty: 'EC', crv: 'P-256', x: keys.jwk.x, y: keys.jwk.y, d: keys.jwk.d }, EC('ECDSA'), false, ['sign']);
  return `vapid t=${text}.${b64(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf(text)))}, k=${keys.public}`;
}

// ttl: how long the push service keeps trying if the phone is off, so nothing arrives after its deadline.
export async function send(device, message, keys, from, ttl = 7200) {
  const r = await fetch(device.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15e3), body: await encrypt(device, JSON.stringify(message)),
    headers: { authorization: await vapid(device.endpoint, keys, from), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(Math.max(60, Math.round(ttl))), urgency: 'high' } });
  return { status: r.status, text: r.ok ? '' : (await r.text()).slice(0, 200) };
}
