// Turning alerts on for this device. On an iPhone they only exist in the installed app, not in a Safari tab.
import * as cloud from './cloud.js';
const phone = /iPhone|iPad/.test(navigator.userAgent), able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const existing = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
const row = (sub, s, expected) => { const j = sub.toJSON(); return { endpoint: sub.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, league_id: s.leagueId, sleeper_user_id: s.userId, expected, seen_at: new Date().toISOString() }; };

// 'on', 'off', 'blocked', 'install' (needs the Home Screen app) or 'no' (this browser can't).
export async function status() {
  if (!able) return phone ? 'install' : 'no';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && await existing() ? 'on' : 'off';
}
export async function turnOn(settings, expected) {
  if (await Notification.requestPermission() !== 'granted') return status();
  const reg = await navigator.serviceWorker.ready, { key } = await cloud.alerts('key');
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  await cloud.saveDevice(row(sub, settings, expected)); return 'on';
}
// Keeps the time zone right when he travels, and the sign-up alive.
export async function keepUp(settings, expected) { const sub = able && Notification.permission === 'granted' && cloud.signedIn() && await existing(); if (sub) await cloud.saveDevice(row(sub, settings, expected)); }
export async function turnOff() { const sub = able && await existing(); if (sub) { if (cloud.signedIn()) await cloud.removeDevice(sub.endpoint); await sub.unsubscribe(); } return 'off'; }
export const test = () => cloud.alerts('test');
