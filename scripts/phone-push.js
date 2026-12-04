'use strict';
// One short phone push (ntfy) when a cloud automation ends: done, failed or stopped. No guest names, no per-guest pings.
// Uses the same ntfy topic the app already saved (waGuard/{uid}/ntfy). Never fails the run.
const fs = require('node:fs'), path = require('node:path');
const E = process.env;
const NAMES = { success: 'finished', failure: 'failed', cancelled: 'stopped' };

function fbConfig() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'firebase-config.js'), 'utf8');
  const g = k => { const m = src.match(new RegExp(k + '\\s*:\\s*"([^"]+)"')); return m ? m[1] : ''; };
  return { apiKey: g('apiKey'), databaseURL: g('databaseURL') };
}
// What each automation can tell in a few words (counts only, read from the hotel's private state).
const COUNTS = {
  accor: async get => {
    const j = await get('enrollJob'), r = j && j.resultSummary;
    if (!r) return { note: '' };
    const n = (v, w) => (Number(v) > 0 ? v + ' ' + w : '');
    return { partial: j.state === 'partial', note: [n(r.submitted, 'enrolled'), n(r.alreadyMember, 'already members'), n(r.pending, 'pending'), n(r.skipped, 'skipped'), n(r.errors, 'errors')].filter(Boolean).join(', ') };
  },
  fixer: async get => {
    const r = await get('operaCloudResult');
    if (!r || !Array.isArray(r.lines)) return { note: '' };
    return { note: r.lines.length + ' steps logged' };
  },
};
function compose(name, status, extra) {
  const word = NAMES[status] || 'ended';
  const gaps = status === 'success' && extra && extra.partial;
  const title = name + ' ' + (gaps ? 'finished with gaps' : word);
  const body = (extra && extra.note ? extra.note + '. ' : '') + (status === 'failure' ? 'Open HotelOps for the reason.' : status === 'cancelled' ? 'Stopped before the end.' : gaps ? 'Open HotelOps to see what is missing.' : 'Open HotelOps for the details.');
  return { title, message: body, priority: status === 'failure' || gaps ? 4 : 3, tags: [status === 'success' && !gaps ? 'white_check_mark' : status === 'cancelled' ? 'stop_button' : 'warning'] };
}
async function main() {
  const status = String(E.JOB_STATUS || '').toLowerCase();
  if (E.ONLY_STATUS && !E.ONLY_STATUS.split(',').includes(status)) return;
  if (!E.HOTELOPS_EMAIL || !E.HOTELOPS_PASS) return;
  const C = fbConfig(), db = C.databaseURL.replace(/\/$/, '');
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(C.apiKey), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: String(E.HOTELOPS_EMAIL).trim(), password: E.HOTELOPS_PASS, returnSecureToken: true }) });
  const a = await r.json().catch(() => ({}));
  if (!r.ok || !a.idToken) return;
  const read = async p => { try { const x = await fetch(db + '/' + p + '.json?auth=' + a.idToken); return x.ok ? await x.json() : null; } catch (_) { return null; } };
  const n = await read('waGuard/' + a.localId + '/ntfy');
  if (!n || !/^hotelops-[a-z0-9]{12,40}$/.test(String(n.topic || ''))) { console.log('Phone push: no ntfy topic saved in the app.'); return; }
  let extra = {};
  if (COUNTS[E.PUSH_KIND]) {
    let hid = String(E.HOTELOPS_HOTEL || '').trim();
    if (!hid) { const u = await read('userHotels/' + a.localId); hid = typeof u === 'string' ? u : u && typeof u === 'object' ? String(u.hotelId || u.id || Object.keys(u)[0] || '') : ''; }
    if (/^[\w-]{1,80}$/.test(hid)) extra = await COUNTS[E.PUSH_KIND](p => read('hotels/' + hid + '/' + p)).catch(() => ({})) || {};
  }
  const m = compose(String(E.PUSH_NAME || 'Automation').slice(0, 40), status, extra);
  const x = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: n.topic, ...m }) });
  console.log('Phone push: ' + (x.ok ? 'sent' : 'not sent'));
}
if (require.main === module) main().catch(() => console.log('Phone push: skipped.'));
module.exports = { compose, COUNTS };
