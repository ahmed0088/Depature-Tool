// ═══════════════════════════════════════════════════════════
//  brain.js — Ops Brain 🧠
//  A helper that lives inside the app. No outside AI and no internet
//  needed: it reads everything the app already knows and learns from
//  how you use it.
//
//   • Thinks with you — looks at what is loaded right now (arrivals
//     without email, DTCM not tallying, late check-outs, month end…)
//     and at your own habits (what you open at this hour, what you open
//     after this page) and suggests the next step.
//   • Answers questions — searches the page guides, Accor Standards,
//     every room and guest loaded, and answers the team taught it.
//     👍 / 👎 on an answer teaches it which answer was right.
//   • Learns from you — "remember: question = answer" (or the Teach
//     button) saves an answer for the whole team.
//   • Fixes itself where it can — health check (new version waiting,
//     broken saved data, errors on a page) with one-tap repairs. What
//     needs a code change goes to the developer as a fix request.
// ═══════════════════════════════════════════════════════════

const BR_USAGE_KEY = 'brain_usage_v1';      // this person's habits (this browser)
const BR_ERR_KEY = 'brain_errors_v1';       // last errors seen in this browser
const BR_VOTES_KEY = 'brain_votes_v1';      // 👍/👎 per question → answer
const BR_REPO = 'ahmed0088/Depature-Tool';

let brTaught = {};      // team answers  (Firebase brain/taught)
let brFixes = {};       // fix requests  (Firebase brain/fixes)
let brTab = 'think';
const brScrollPositions = new Map();
let brLastPanel = null;
let brLastAnswers = [];
let brCurrentQ = '';

const _brLS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
const _brMe = () => (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.name) || 'Someone';
const _brPanelName = id => {
  const n = document.getElementById('nav-' + id);
  if (n) return n.textContent.replace(/\s*[\d—✓]+\s*$/, '').replace(/^\W+/, '').trim();
  const h = document.querySelector('#panel-' + id + ' h1');   // pages without a menu item (the roster builder): their own title
  return (h && h.textContent.trim()) || ({ 'roster-build': 'Roster builder' })[id] || id;
};

// ── 1. Learning how you use the app ───────────────────────
function brTrackPanel(panel) {
  if (!panel) return;
  const u = _brLS.get(BR_USAGE_KEY, { hours: {}, next: {}, total: {} });
  const h = new Date().getHours();
  u.hours[panel] = u.hours[panel] || {};
  u.hours[panel][h] = (u.hours[panel][h] || 0) + 1;
  u.total[panel] = (u.total[panel] || 0) + 1;
  if (brLastPanel && brLastPanel !== panel) {
    u.next[brLastPanel] = u.next[brLastPanel] || {};
    u.next[brLastPanel][panel] = (u.next[brLastPanel][panel] || 0) + 1;
  }
  brLastPanel = panel;
  _brLS.set(BR_USAGE_KEY, u);
}

function brHabits() {
  const u = _brLS.get(BR_USAGE_KEY, { hours: {}, next: {}, total: {} });
  const h = new Date().getHours();
  const near = p => [h - 1, h, h + 1].reduce((s, x) => s + ((u.hours[p] || {})[(x + 24) % 24] || 0), 0);
  const atHour = Object.keys(u.hours).map(p => [p, near(p)]).filter(x => x[1] >= 3 && x[0] !== 'home').sort((a, b) => b[1] - a[1]);
  const cur = document.querySelector('.panel.active')?.id.slice(6);
  const nx = Object.entries(u.next[cur] || {}).filter(x => x[1] >= 2 && x[0] !== 'home').sort((a, b) => b[1] - a[1]);
  return { atHour, next: nx, cur, total: u.total };
}

/** Open a page; 'departures:balance' also shows only those rooms, so a tip lands on the rooms it is about. */
function brGo(go) {
  const [page, filter] = String(go || '').split(':');
  if (typeof showPanel === 'function') showPanel(page);
  if (page === 'departures' && filter && typeof depFilter === 'function') setTimeout(() => {
    try { depFilter(filter); } catch (_) {}
    const at = document.getElementById('depBoard');
    if (at && at.offsetParent) at.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, 60);
}

// ── 2. Thinking with you: suggestions ─────────────────────
function brSuggestions() {
  const out = [];
  const add = (icon, text, go, why, tone = 'warn') => out.push({ icon, text, go, why, tone });
  const safe = f => { try { f(); } catch (_) {} };
  const now = new Date(), h = now.getHours();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  safe(() => {
    const errs = _brLS.get(BR_ERR_KEY, []).filter(e => Date.now() - e.t < 864e5);
    if (errs.length) add('🩺', `${errs.length} error${errs.length > 1 ? 's' : ''} in the app today (${[...new Set(errs.map(e => e.page))].join(', ')})`, 'tab:health', 'Open the health check to repair or report it', 'bad');
  });
  safe(() => {
    if (typeof depRooms === 'undefined' || !depRooms.length) return;
    const late = depRooms.filter(r => typeof isLcoOverdue === 'function' && isLcoOverdue(r)).length;
    if (late) add('🚪', `${late} late check-out${late > 1 ? 's' : ''} past their time`, 'departures:overdue', 'Call the room or extend in Opera', 'bad');
    const owe = depRooms.filter(r => (typeof depOwes === 'function' ? depOwes(r) : r.balance > 0) && r.status !== 'out' && r.status !== 'extended').length;
    const fin = depRooms.filter(r => r.intent === 'finance_hold' && r.status !== 'out' && r.status !== 'extended');
    if (fin.length) add('🧾', `${fin.length} room${fin.length > 1 ? 's' : ''} waiting for ${[...new Set(fin.map(r => r.finWho || 'Finance'))].join(' / ')} (guest already left): ${fin.slice(0, 4).map(r => r.roomStr).join(', ')}`, 'departures:pending', 'Chase them, then press ✓ Fixed · check out on the card');
    const extg = depRooms.filter(r => r.intent === 'extending' && r.status !== 'out' && r.status !== 'extended' && !(r.extBook && r.extSign && r.extTd && r.extPay));
    const need = [extg.some(r => !r.extBook) && 'a booking', extg.some(r => !r.extSign) && 'a signature', extg.some(r => !r.extTd) && 'the TD', extg.some(r => !r.extPay) && 'the payment'].filter(Boolean);
    if (extg.length) add('⏳', `${extg.length} extending room${extg.length > 1 ? 's' : ''} still need${extg.length > 1 ? '' : 's'} ${need.slice(0, -1).join(', ')}${need.length > 1 ? ' and ' : ''}${need[need.length - 1]}`, 'departures:maybe_extend', 'Collect them before the shift ends, then mark the room extended');
    if (owe) add('💳', `${owe} departing room${owe > 1 ? 's' : ''} still owe a balance`, 'departures:balance', 'Settle before check-out');
  });
  safe(() => {
    if (typeof arrGuests === 'undefined' || !arrGuests.length) return;
    const e = arrGuests.filter(g => !g.email || !String(g.email).includes('@')).length;
    const n = arrGuests.filter(g => !g.nat).length;
    if (n) add('🌍', `${n} arrival${n > 1 ? 's' : ''} without nationality`, 'arrivals', 'Tap ✦ Nationality to guess them from the names');
    if (e) add('✉️', `${e} arrival${e > 1 ? 's' : ''} without email`, 'arrivals', 'Ask at check-in, needed for ALL enrollment');
  });
  safe(() => {
    if (typeof purposeGuests === 'undefined' || !purposeGuests.length) return;
    const o = purposeGuests.filter(g => !g.originOfTravel).length;
    if (o) add('🧭', `${o} guest${o > 1 ? 's' : ''} without origin of travel`, 'purpose', 'Load the origin XML or fill it in');
  });
  safe(() => {
    if (typeof dtcRecon === 'undefined' || !dtcRecon) return;
    const n = typeof dtcOpenCount === 'function' ? dtcOpenCount() : (dtcRecon.actions || []).length - (typeof dtcDone !== 'undefined' ? dtcDone.size || [...dtcDone].length : 0);
    const me = dtcRecon.gap && dtcRecon.gap.monthEnd;
    if (me && !me.equal) add('🏦', `DTCM month-end does not tally (${me.dtcm} vs ${me.opera})`, 'dtcm', 'Work through Step B on DTCM Recon', 'bad');
    else if (n > 0) add('🏦', `${n} DTCM item${n > 1 ? 's' : ''} not ticked yet`, 'dtcm', 'Tick each one when it is fixed in Opera or the TD portal');
  });
  safe(() => {
    if (typeof pkgResults === 'undefined' || !pkgResults.length) return;
    const n = pkgResults.filter(r => !r.pinSkip && (r.verdict === 'deny' || r.verdict === 'review')).length;
    if (n) add('🎁', `${n} package line${n > 1 ? 's' : ''} to deny or review`, 'package-audit', 'Pin the seller or skip if you know better');
  });
  safe(() => {
    if (typeof CL_STEPS === 'undefined' || typeof clState === 'undefined') return;
    if (!(h >= 23 || h < 7)) return;
    const act = CL_STEPS.filter(s => !clState.skipped.has(s.id));
    const left = act.filter(s => !clState.done.has(s.id)).length;
    if (left && h >= 3 && h < 7) add('✅', `${left} night checklist step${left > 1 ? 's' : ''} left before morning`, 'checklist', 'Finish them before handover');
  });
  if (now.getDate() >= lastDay - 2) add('🗂', `Month end in ${lastDay - now.getDate() || 'less than 1'} day${lastDay - now.getDate() === 1 ? '' : 's'}`, 'dtcm', 'Print the DTCM month-end report and the package commission report', 'idle');

  // habits
  const hb = brHabits();
  const have = new Set(out.map(o => String(o.go).split(':')[0]));
  hb.atHour.slice(0, 2).forEach(([p, n]) => {
    if (p !== hb.cur && !have.has(p)) { add('🕘', `Around this time you usually open ${_brPanelName(p)}`, p, `You did it ${n} times at this hour`, 'idle'); have.add(p); }
  });
  if (hb.next[0] && !have.has(hb.next[0][0])) add('➡️', `After ${_brPanelName(hb.cur)} you usually go to ${_brPanelName(hb.next[0][0])}`, hb.next[0][0], `${hb.next[0][1]} times so far`, 'idle');
  return out;
}

// ── 3. Answering questions ────────────────────────────────
const BR_STOP = new Set('a an the is are was were be to of in on for and or i we you it this that how what why when where which do does did can should my me with from at by as if not no yes please there need want get about'.split(' '));
const BR_SYN = { td: 'tourism dirham', dtcm: 'dtcm tourism', co: 'checkout', ci: 'checkin', lco: 'late checkout', eci: 'early checkin', nat: 'nationality', pax: 'guest', ota: 'booking expedia', all: 'loyalty accor', pkg: 'package', ns: 'noshow', recon: 'reconcile reconciliation' };
function brTokens(s) {
  const t = String(s || '').toLowerCase().replace(/check[\s-]?out/g, 'checkout').replace(/check[\s-]?in/g, 'checkin').replace(/no[\s-]?show/g, 'noshow')
    .replace(/<[^>]+>/g, ' ').split(/[^a-z0-9@.]+/).filter(w => w && !BR_STOP.has(w));
  const out = [];
  t.forEach(w => { out.push(w.replace(/(ing|ed|es|s)$/, '') || w); if (BR_SYN[w]) BR_SYN[w].split(' ').forEach(x => out.push(x)); });
  return out;
}
function _brScore(q, text, title) {
  const toks = brTokens(text), d = new Set(toks), t = new Set(brTokens(title));
  let s = 0, hit = 0;
  q.forEach(w => {
    if (d.has(w)) { s += w.length > 3 ? 2 : 1; hit++; } else if (w.length > 4 && [...d].some(x => x.startsWith(w.slice(0, 5)))) s += 1;
    if (t.has(w)) s += 3;                       // the title says it: strongest sign
  });
  if (!hit && !s) return 0;
  // long texts match many words by chance: a short, focused answer wins
  return s / (1 + Math.max(0, Math.log10(toks.length / 40))) * (hit / Math.max(1, q.length) + 0.5);
}

// Built-in answers about the app itself
const BR_FAQ = [
  { q: 'change TD rate code cap 7510 15 20 AED hotel settings tourism dirham other hotel', t: 'Change the Tourism Dirham code, rate or night cap', a: 'DTCM Recon → <b>⚙️ Hotel TD settings</b>: set the Opera code(s) (e.g. 7510), the rate per night (7 / 10 / 15 / 20 AED by star rating), the night cap (30) and the night-audit time. Saved for the whole team. Run Analyze again after changing it.', go: 'dtcm' },
  { q: 'day use post TD tourism dirham same day checkin checkout 0 night', t: 'Day use and Tourism Dirham', a: 'A real day use is charged one night of TD in DTCM. The night audit never posts it in Opera, so post one night of TD by hand in Opera on the same day. A check-in made by mistake (same guest, checked out and in again) is not a day use: cancel it in DTCM.', go: 'dtcm' },
  { q: 'month end tally dtcm opera equal close report pdf print', t: 'Month-end: DTCM and Opera must be equal', a: 'Run DTCM Recon on the whole month. Step B lists every item with the side to fix it on; Step C shows where both totals end. Tick each item when done, then <b>🗂 Month-end report (PDF)</b> prints the totals, corrections and signature lines.', go: 'dtcm' },
  { q: 'pin seller package wrong person give colleague skip ingauge', t: 'Give a package to the right seller, or skip it', a: 'Package Audit → the <b>📌 Pin</b> column on each line: choose the real seller, <b>Skip</b> to leave it out, or <b>Manual sale</b>. Pins are saved for the team and applied every time the files are loaded.', go: 'package-audit' },
  { q: 'manual sale late checkout 6pm added by hand ingauge not in opera', t: 'A package I added by hand in IN-Gauge', a: 'Pin it as <b>✍️ Manual sale</b> (with the seller) on Package Audit. It is kept and credited and never flagged for removal again.', go: 'package-audit' },
  { q: 'commission report seller package month excel', t: 'Package commission per seller', a: 'Package Audit → <b>💰 Commission report (PDF)</b> or <b>📋 Commission to Excel</b>: packages, nights and AED per seller, with pinned decisions and the deny list.', go: 'package-audit' },
  { q: 'drop file drag upload report where which page', t: 'Where do I upload a report?', a: 'Drag the file onto the app on any page: it reads the name and first lines, opens the right page and loads it. If it can\'t tell, it asks you which page.', go: 'home' },
  { q: 'who did what history log changed deleted ticked', t: 'See who did what', a: 'The <b>🕘 History</b> page lists every action with the person and time. Search by name, room, confirmation or page.', go: 'history' },
  { q: 'enroll all accor loyalty member invitation pipeline neorcha email', t: 'Enroll guests in ALL', a: 'Guest Pipeline: run the Neorcha Extractor, clean the list (duplicates, OTA emails, typos), set civility, then use the ALL Enroll script. Sent invitations are tracked for the team so nobody is enrolled twice.', go: 'pipeline' },
  { q: 'add new hotel another hotel second property owner multi hotel separate', t: 'Add another hotel', a: 'Owners: ⚙️ Settings → <b>Hotel</b> → <b>Add a hotel</b>. Enter its name, TD code and rate, and its owner\'s name, email and password. That owner signs in and adds their own team; the two hotels never share data.', go: 'settings' },
  { q: 'pool swimming swim timing hours open close time when guest', t: 'Pool timing', a: '🏊 The pool is open <b>08:00 – 19:00</b> (8 AM to 7 PM).', go: '' },
  { q: 'gym fitness workout timing hours open 24 room key access guest', t: 'Gym', a: '🏋️ The gym is open <b>24 hours</b>. Guests get in with their <b>room key</b>.', go: '' },
  { q: 'bar drinks rooftop lounge where ibis floor first guest', t: 'Bar at Ibis', a: '🍸 At Ibis the bar is on the <b>rooftop</b> and on the <b>first floor</b>.', go: '' },
  { q: 'install app phone home screen', t: 'Put the app on your phone\'s home screen', a: 'Android: More → <b>📲 Install app</b>. iPhone (Safari): Share ⬆︎ → <b>Add to Home Screen</b>.', go: 'home' },
  { q: 'old version bug update refresh not working cache', t: 'The app looks old or something broke', a: 'Open 🧠 → <b>Health</b>: it checks for a newer version and damaged saved data and repairs them. Or tap the version label (e.g. v116) in the top bar to force an update.', go: '' },
  { q: 'fix change request developer code improve feature', t: 'Ask for a fix or a new feature', a: 'Open 🧠 → <b>Fix requests</b> (or type <code>fix: what is wrong</code> in the ask box). Save it, then <b>Send on GitHub</b> — the developer (Claude) fixes the code and the change shows up in ✨ What\'s new.', go: '' },
  { q: 'teach remember learn answer brain', t: 'Teach Ops Brain something', a: 'Ask the question; if the answer is missing or wrong, use <b>✍️ Teach</b> under the answers. Or type <code>remember: question = answer</code>. The whole team gets it.', go: '' },
];

// Everything the brain can read, rebuilt on each question (data changes all the time)
function brKnowledge() {
  const K = [];
  BR_FAQ.forEach((f, i) => K.push({ id: 'faq:' + i, kind: f.kind || '💡 How the app works', title: f.t, body: f.a, text: f.t + ' ' + f.q + ' ' + f.q, go: f.go, boost: 1 }));
  Object.entries(brTaught).forEach(([id, t]) => K.push({ id: 'taught:' + id, kind: '👥 Team answer', title: t.q, body: escapeHtml(t.a) + `<div class="br-by">taught by ${escapeHtml(t.by || '?')}</div>`, text: t.q + ' ' + t.q + ' ' + t.a, boost: 3 }));
  document.querySelectorAll('.panel').forEach(p => {
    const id = p.id.slice(6), h1 = p.querySelector('h1')?.textContent || id, sub = p.querySelector('.page-hd p')?.textContent || '';
    p.querySelectorAll('details.howto').forEach((d, i) => K.push({ id: 'howto:' + id + i, kind: '❔ Page guide', title: `${h1} — how to use it`, body: d.querySelector('ol,ul,div')?.outerHTML || escapeHtml(d.textContent), text: h1 + ' ' + h1 + ' ' + sub + ' ' + d.textContent, go: id }));
    if (sub) K.push({ id: 'page:' + id, kind: '📄 Page', title: h1, body: escapeHtml(sub), text: h1 + ' ' + h1 + ' ' + sub, go: id });
  });
  (typeof STD_ITEMS !== 'undefined' ? STD_ITEMS : []).forEach((it, i) => K.push({ id: 'std:' + i, kind: '📘 Accor Standards', title: it.title, body: '<ul>' + (it.points || []).map(x => `<li>${x}</li>`).join('') + '</ul>', text: it.title + ' ' + it.title + ' ' + (it.tags || '') + ' ' + (it.points || []).join(' '), go: 'standards' }));
  // pages with live answers (Gym & Pool: who is ending…) add them here
  (window.BR_EXTRA || []).forEach(f => { try { (f() || []).forEach(k => k && K.push(k)); } catch (_) {} });
  return K;
}

// "room 512", "512", a guest name → everything the app holds about it
function brLookup(q) {
  const m = q.match(/^\s*(?:room\s*)?(\d{3,4})\s*$/i);
  const term = m ? m[1] : q.trim().toLowerCase();
  if (!m && term.length < 4) return [];
  const hits = [];
  const hit = (v) => m ? String(v || '').trim() === term : String(v || '').toLowerCase().includes(term);
  try { (typeof depRooms !== 'undefined' ? depRooms : []).forEach(r => { if (hit(m ? r.roomStr : r.name)) hits.push(['departures', '🚪', `Departure · room ${r.roomStr} · ${r.name} · ${r.status}${r.balance > 0 ? ' · owes AED ' + r.balance : ''}`]); }); } catch (_) {}
  try { (typeof arrGuests !== 'undefined' ? arrGuests : []).forEach(x => { if (hit(m ? x.room : x.name)) hits.push(['arrivals', '🛎️', `Arrival · room ${x.room} · ${x.name} · ${x.purpose || ''} · ${x.nat || 'no nationality'} · ${x.email || 'no email'}`]); }); } catch (_) {}
  try { (typeof purposeGuests !== 'undefined' ? purposeGuests : []).forEach(x => { if (hit(m ? x.room : x.name)) hits.push(['purpose', '📋', `Purpose · room ${x.room} · ${x.name} · ${x.purpose || ''} · origin ${x.originOfTravel || '—'}`]); }); } catch (_) {}
  try { (typeof dtcRecon !== 'undefined' && dtcRecon ? dtcRecon.fixPlan || [] : []).forEach(p => { if (m && String(p.room) === term) hits.push(['dtcm', '🏦', `DTCM · room ${p.room} · ${p.title || p.kind}`]); }); } catch (_) {}
  try { (typeof pkgResults !== 'undefined' ? pkgResults : []).forEach(r => { if (m ? String(r.room) === term : hit(r.guest || r.name)) hits.push(['package-audit', '🎁', `Package · room ${r.room} · ${r.family || r.code} · ${r.verdict}${r.pin ? ' · 📌 pinned' : ''}`]); }); } catch (_) {}
  return hits.slice(0, 12);
}


/** ── Composer photos (v772) ──────────────────────────────────
 *  A photo picked in the composer stays on THIS DEVICE only: it is
 *  downscaled and shown in the chat thread as a local data URL. It is
 *  NEVER sent to any outside AI, to Firebase, or to any server — the
 *  v768 privacy boundary (photos and guest names stay local). */
let _brPhoto = null;   // { src, name } — local data URL, downscaled
function _brYouHtml(q, photo) {
  const img = photo ? `<img src="${photo.src}" alt="Photo you sent">` : '';
  const txt = q ? escapeHtml(q) : '';
  return `<div class="br-you">${txt}${img}</div>`;
}
function brPhotoPick() { document.getElementById('brPhoto')?.click(); }
function brPhotoChosen(input) {
  const f = input && input.files && input.files[0]; if (!f) return;
  if (!/^image\//.test(f.type || '')) { showToast('That is not a photo', 'err'); input.value = ''; return; }
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      try {
        const MAX = 1024, sc = Math.min(1, MAX / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * sc)); cv.height = Math.max(1, Math.round(img.height * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        _brPhoto = { src: cv.toDataURL('image/jpeg', 0.82), name: f.name || 'photo' };
        _brPhotoShow();
      } catch (e) { showToast('Could not read that photo', 'err'); }
    };
    img.onerror = () => showToast('Could not read that photo', 'err');
    img.src = String(rd.result || '');
  };
  rd.onerror = () => showToast('Could not read that photo', 'err');
  rd.readAsDataURL(f);
}
function _brPhotoShow() {
  const host = document.getElementById('brPhotoChip'); if (!host) return;
  if (!_brPhoto) { host.innerHTML = ''; return; }
  host.innerHTML = `<span class="br-chip"><img src="${_brPhoto.src}" alt=""><span>📷 ${escapeHtml(_brPhoto.name)} · on this device only</span><button type="button" onclick="brPhotoClear()" aria-label="Remove photo">✕</button></span>`;
}
function brPhotoClear() { _brPhotoClear(); }
function _brPhotoClear() {
  _brPhoto = null;
  const host = document.getElementById('brPhotoChip'); if (host) host.innerHTML = '';
  const inp = document.getElementById('brPhoto'); if (inp) inp.value = '';
}
/** Auto-growing composer: one line to start, then scroll long drafts. */
function brGrowQ() {
  const q = document.getElementById('brQ'); if (!q) return;
  q.style.height = 'auto';
  q.style.height = Math.min(q.scrollHeight, 132) + 'px';
}
/** Enter sends (Shift+Enter is a new line). Autocomplete already took
 *  the Enter when its list is open — defaultPrevented says so. */
function brQKey(e) {
  if (e.defaultPrevented) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); brSendQ(); }
}
/** One guarded funnel for sending (v773): the send button and Enter both come here.
 *  If anything in the send chain throws before the question reaches the thread, the
 *  text used to sit in the composer forever with nothing happening. Now the composer
 *  is cleared and a plain-words card with Try again is shown instead — a send always
 *  completes, one way or the other. */
let _brLastSendQ = '';
window._brLastSendQ = _brLastSendQ;
/** Clear the composer at once (v775): a send must leave the box the moment
 *  it is sent, before any answer is waited for. The old code only cleared
 *  inside brAsk — but brAsk is wrapped at runtime (brain-agent.js answers
 *  roster commands like "who's working tomorrow?" first, and
 *  brain-understand.js answers sure team requests first), and either wrapper
 *  can answer and return without ever reaching brAsk — so the answer
 *  rendered while the question stayed sitting in the box, looking stuck. */
function brClearQ() {
  const qi = document.getElementById('brQ');
  if (qi) { qi.value = ''; try { brGrowQ(); } catch (_) {} }
}
function brSendQ() {
  const qi = document.getElementById('brQ'); const q = qi ? qi.value : '';
  if (String(q || '').trim()) { _brLastSendQ = String(q); window._brLastSendQ = _brLastSendQ; }
  if (!String(q || '').trim() && !_brPhoto) return;   // an empty tap, or Enter + submit firing together: nothing to send, and no duplicate bubble
  brClearQ();   // sent means sent: clear now, before brAsk or any wrapper can answer, throw or return early
  try { brTabShow('think'); brAsk(q); }
  catch (e) {
    brClearQ();
    const box = document.getElementById('brAnswers');
    if (box) {
      document.getElementById('brHero')?.remove();
      box.insertAdjacentHTML('beforeend', `<div class="br-card"><div class="br-kind">🧠 Your assistant</div><div class="br-body">That didn't go through${e && e.message ? ' — ' + escapeHtml(e.message) : ''}. Tap ↻ and try again.</div><div class="br-acts"><button class="btn" onclick="if(window._brLastSendQ){const q=window._brLastSendQ;document.getElementById('brQ').value=q;brSendQ();}">↻ Try again</button></div></div>`);
      setTimeout(() => box.lastElementChild?.scrollIntoView({ block: 'start' }), 40);
    }
    console.warn('brain send', e);
  }
}
window._brLastSendQ = '';

function brAsk(raw) {
  let q = String(raw || '').trim();
  const box = document.getElementById('brAnswers');
  if (!box) return;
  const qi = document.getElementById('brQ'); if (qi) qi.value = '';   // sent means sent: don't leave the question sitting in the bar
  if (typeof brGrowQ === 'function') try { brGrowQ(); } catch (_) {}
  const photo = _brPhoto || null;   // composer photo: local only, never sent anywhere (v768 boundary)
  if (!q && !photo) return;
  if (!q && photo) {   // photo on its own: show it in the thread and say plainly it can't be analysed
    document.getElementById('brHero')?.remove();
    box.insertAdjacentHTML('beforeend', _brYouHtml('', photo));
    box.insertAdjacentHTML('beforeend', `<div class="br-card"><div class="br-kind">📷 Photo — on this device only</div><div class="br-body">I can see your photo here, but I never send photos to any outside AI, so I can't analyse it. Tell me in words what you need about it — a room, a name, what to do — and I'll take it from there.</div></div>`);
    _brPhotoClear();
    while (box.children.length > 16) box.firstElementChild.remove();
    setTimeout(() => box.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 40);
    return;
  }
  // commands
  let m;
  if ((m = q.match(/^(?:fix|bug|broken|change)\s*[:\-]\s*(.+)$/i))) { brTabShow('fix'); document.getElementById('brFixText').value = m[1]; return; }
  if ((m = q.match(/^(?:remember|teach)\s*[:\-]?\s*(.+?)\s*(?:=|->|→)\s*(.+)$/i))) { brTeach(m[1], m[2]); return; }
  const page = [...document.querySelectorAll('.nav-item[data-panel]')].find(n => new RegExp('^(?:open|go to|show)\\s+' + n.textContent.replace(/[\d—✓]+\s*$/, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i').test(q));
  if (page) { brClose(); showPanel(page.dataset.panel); return; }
  // "search online …", "google …", "look up …": straight to the web
  if ((m = q.match(/^(?:search(?: online| the web| internet)?(?: for)?|google|look up|web)\s*[:\-]?\s+(.+)$/i)) && typeof boSearch === 'function') {
    brCurrentQ = m[1];
    document.getElementById('brHero')?.remove();
    box.insertAdjacentHTML('beforeend', _brYouHtml(m[1], photo) + boCardHtml(m[1]));
    while (box.children.length > 16) box.firstElementChild.remove();
    setTimeout(() => box.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 40);
    if (photo) _brPhotoClear();
    boSearch(m[1]); return;
  }

  const qt = brTokens(q);
  const votes = _brLS.get(BR_VOTES_KEY, {});
  const vkey = qt.slice().sort().join(' ');
  // Page-aware, on this device only: when the question matches several pages, the verified
  // current page's own answers rank first. This ranking adds nothing to the existing online request.
  const ctxPage = brSafeContext();
  const ranked = brKnowledge().map(k => { let s = _brScore(qt, k.text, k.title) * (k.boost ? 1.5 : 1) + ((votes[vkey] || {})[k.id] || 0) * 6; if (ctxPage && s > 0 && k.go === ctxPage.id) s = s * 2 + 4; return { k, s }; })
    .filter(x => x.s > 0 && ((votes[vkey] || {})[x.k.id] || 0) > -1).sort((a, b) => b.s - a.s).slice(0, 4);
  const look = brLookup(q);
  brLastAnswers = ranked.map(x => x.k);
  if (typeof logActivity === 'function') try { logActivity('brain_ask', q.slice(0, 120)); } catch (_) {}

  let html = '';
  if (look.length) html += `<div class="br-card"><div class="br-kind">🔎 In the app right now</div>${look.map(([p, i, t]) => `<button class="br-hit" onclick="brClose();showPanel('${p}')">${i} ${escapeHtml(t)}</button>`).join('')}</div>`;
  else {
    // a room number the app doesn't have today (arrivals not loaded, in-house guest): what can be done with it
    const rm = q.match(/^\s*(?:room\s*)?(\d{3,4})\s*$/i);
    if (rm) {
      const r = rm[1];
      html += `<div class="br-card"><div class="br-kind">🛏️ Room ${r}</div><div class="br-body">It isn't in today's reports (arrivals or departures may not be loaded, or the guest is in-house).</div><div class="br-acts">`
        + `<button class="btn gold" onclick="brClose();showPanel('departures');depAddManualPrompt('${r}')">🚪 Add to today's departures</button>`
        + `<button class="btn" onclick="brClose();showPanel('arrivals');openAddGuest('arrivals');setTimeout(()=>{const e=document.getElementById('mg-room');if(e)e.value='${r}'},50)">🛎️ Add as an arrival</button>`
        + `<button class="btn ghost" onclick="brAsk('history ${r}')">📜 Who did what to ${r}</button></div></div>`;
    }
  }
  const rankedHtml = ranked.map((x, i) => `
    <div class="br-card">
      <div class="br-kind">${x.k.kind}</div>
      <div class="br-title">${escapeHtml(x.k.title)}</div>
      <div class="br-body">${x.k.body}</div>
      <div class="br-acts">
        ${x.k.go ? `<button class="btn" onclick="brClose();showPanel('${x.k.go}')">Open page</button>` : ''}
        <button class="br-vote" title="This answered it" onclick="brVote(${i},1,this)">👍</button>
        <button class="br-vote" title="Wrong answer" onclick="brVote(${i},-1,this)">👎</button>
      </div>
    </div>`).join('');
  const isRoom = /^\s*(?:room\s*)?\d{3,4}\s*$/i.test(q);   // a room number got its own card above
  const goOnline = !isRoom && typeof boSearch === 'function' && q.length >= 4;
  // the assistant's answer sits directly under the question; the app's own answer
  // cards wait one tap away under "more from the app" instead of burying it
  if (goOnline) html = boCardHtml(q) + html;
  if (ranked.length) html += goOnline
    ? `<details class="br-more"><summary>📚 ${ranked.length} more answer${ranked.length > 1 ? 's' : ''} from the app</summary>${rankedHtml}</details>`
    : rankedHtml;
  if (!goOnline) {
    if (!ranked.length && !look.length && !isRoom) html += `<div class="br-card"><div class="br-title">I don't know this yet.</div><div class="br-body">Teach me and I'll know it next time, for the whole team.</div></div>`;
    else if (!isRoom && typeof boSearch === 'function') html += `<div class="br-acts bo-more"><button class="btn ghost" onclick="this.parentElement.outerHTML=boCardHtml(brCurrentQ);boSearch(brCurrentQ)">🌐 Not it? Search online</button></div>`;
  }
  html += `<details class="br-teach"${!ranked.length && !look.length && !isRoom ? ' open' : ''}><summary>✍️ Teach the answer to "${escapeHtml(q)}"</summary>
    <textarea id="brTeachA" class="tt-textarea" placeholder="Write the answer the way you'd explain it to a new colleague…"></textarea>
    <button class="btn gold" onclick="brTeach(brCurrentQ, document.getElementById('brTeachA').value)">Save for the team</button></details>`;
  brCurrentQ = q;
  document.getElementById('brHero')?.remove();
  const you = _brYouHtml(q, photo);
  box.insertAdjacentHTML('beforeend', you);
  if (photo) _brPhotoClear();   // the photo is in the thread now; its data URL goes nowhere else
  const youEl = box.lastElementChild;
  box.insertAdjacentHTML('beforeend', html);
  while (box.children.length > 16) box.firstElementChild.remove();
  setTimeout(() => { try { (youEl.isConnected ? youEl : box.lastElementChild)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (_) {} }, 40);
  box.dataset.q = vkey;
  if (goOnline) boSearch(q);
  else if (typeof boSearch === 'function') boSearch(q);
}

function brVote(i, v, btn) {
  const k = brLastAnswers[i];
  const key = document.getElementById('brAnswers')?.dataset.q;
  if (!k || !key) return;
  const votes = _brLS.get(BR_VOTES_KEY, {});
  votes[key] = votes[key] || {};
  votes[key][k.id] = Math.max(-2, Math.min(3, (votes[key][k.id] || 0) + v));
  _brLS.set(BR_VOTES_KEY, votes);
  btn.closest('.br-acts').innerHTML = v > 0 ? '<span class="br-thanks">Got it — this comes first next time.</span>' : '<span class="br-thanks">Noted — I\'ll stop showing this for that question. Teach me the right answer below.</span>';
  if (v < 0) document.querySelector('.br-teach')?.setAttribute('open', '');
}

function brTeach(q, a) {
  q = String(q || '').trim(); a = String(a || '').trim();
  if (!q || !a) { showToast('Write the answer first', 'err'); return; }
  const id = 't' + Date.now().toString(36);
  brTaught[id] = { q, a, by: _brMe(), at: new Date().toISOString() };
  if (typeof fbSet === 'function') fbSet('brain/taught/' + id, brTaught[id]);
  _brLS.set('brain_taught_cache', brTaught);
  if (typeof logActivity === 'function') try { logActivity('brain_taught', q.slice(0, 120)); } catch (_) {}
  showToast('Learned — the whole team gets this answer now', 'ok');
  brAsk(q);
}

function brForget(id) {
  if (!confirm('Forget this answer for everyone?')) return;
  delete brTaught[id];
  if (typeof fbSet === 'function') fbSet('brain/taught/' + id, null);
  _brLS.set('brain_taught_cache', brTaught);
  brRenderLearned();
}

// ── 4. Fixing itself ──────────────────────────────────────
// Messages from the browser or its libraries, not from HotelOps: the sign-in library's own browser
// storage closing (private window, phone low on space, tab woken from sleep), the layout observer
// and errors from another site's script. Harmless to the data, so they don't count as app errors.
const BR_NOISE = /without an in-progress transaction|IDBDatabase|IndexedDB|database connection is closing|The transaction (was aborted|has finished)|ResizeObserver loop|^Script error\.?$/i;
function _brNoteError(error, kind) {
  const reason = kind === 'promise' ? error.reason : error.error;
  if (kind === 'error' && !error.message) return null;
  const m = String((kind === 'promise' ? reason?.message || reason : error.message) || '').slice(0, 200);
  if (!m || BR_NOISE.test(m)) return null;
  const frame = String(reason?.stack || '').match(/([\w.-]+\.m?js):([0-9]+)(?::[0-9]+)?/);
  const src = (error.filename ? `${String(error.filename).split(/[?#]/)[0].split('/').pop()}:${error.lineno || 0}`
    : frame ? `${frame[1]}:${frame[2]}` : '').slice(0, 60);
  const key = JSON.stringify([kind, src, m]);
  const errs = _brLS.get(BR_ERR_KEY, []), t = Date.now();
  const page = document.querySelector('.panel.active')?.id.slice(6) || '?';
  let prev = errs.length - 1;
  while (prev >= 0 && (errs[prev].key !== key || t - errs[prev].t >= 10 * 60000)) prev--;
  const old = prev >= 0 ? errs.splice(prev, 1)[0] : null;
  const entry = { t, m, src, page, key, count: (old?.count || 0) + 1, v: typeof APP_VERSION !== 'undefined' ? APP_VERSION : '' };
  errs.push(entry);
  _brLS.set(BR_ERR_KEY, errs.slice(-30));
  document.getElementById('brFab')?.classList.add('alert');
  return entry;
}
function _brCaptureError(e, kind) {
  const entry = _brNoteError(e, kind);
  if (entry && typeof blReportError === 'function') blReportError(entry);
}
window.addEventListener('error', e => _brCaptureError(e, 'error'));
window.addEventListener('unhandledrejection', e => _brCaptureError(e, 'promise'));

async function brHealth() {
  const box = document.getElementById('brHealth');
  if (!box) return;
  box.innerHTML = '<div class="br-card">Checking…</div>';
  const rows = [];
  const row = (ok, title, detail, fix) => rows.push({ ok, title, detail, fix });

  // newest version on the server?
  try {
    const t = await (await fetch('sw.js?x=' + Date.now(), { cache: 'no-store' })).text();
    const live = (t.match(/ibis-ops-shell-v(\d+)/) || [])[1];
    const mine = String(APP_VERSION).replace(/\D/g, '');
    if (live && +live > +mine) row(false, `A newer version is ready (v${live}, you have ${APP_VERSION})`, 'Old copies can show bugs that are already fixed.', ['Update now', 'appForceUpdate()']);
    else row(true, `Up to date (${APP_VERSION})`, '');
  } catch (_) { row(null, 'Could not check for a new version', 'No connection right now.'); }

  // connection
  const live = /Live/.test(document.getElementById('fbLabel')?.textContent || '');
  row(navigator.onLine && live, navigator.onLine ? (live ? 'Connected and sharing with the team' : 'Online, but not connected to the shared database') : 'No internet', navigator.onLine && !live ? 'Changes are kept on this device and sent when the connection is back.' : '', navigator.onLine && !live ? ['Reload', 'location.reload()'] : null);

  // saved data that can't be read
  const broken = [];
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i), v = localStorage.getItem(k) || '';
      bytes += k.length + v.length;
      if (/^[\[{]/.test(v)) { try { JSON.parse(v); } catch (_) { broken.push(k); } }
    }
  } catch (_) {}
  if (broken.length) row(false, `${broken.length} saved item${broken.length > 1 ? 's are' : ' is'} damaged on this device`, broken.join(', '), ['Repair', `brRepair(${JSON.stringify(broken).replace(/&/g, '&amp;').replace(/\"/g, '&quot;').replace(/</g, '&lt;')})`]);
  else row(true, 'Saved data on this device reads fine', `${Math.round(bytes * 2 / 1024)} KB used`);
  if (bytes * 2 > 4.5e6) row(false, 'This device\'s storage is almost full', 'Old local copies can be cleared; the team data stays in Firebase.', ['Free space', 'brFreeSpace()']);

  // errors
  const errs = _brLS.get(BR_ERR_KEY, []);
  const recent = errs.filter(e => Date.now() - e.t < 7 * 864e5);
  if (recent.length) row(false, `${recent.length} error ${recent.length > 1 ? 'groups' : 'group'} in the last 7 days`,
    recent.slice(-5).reverse().map(e => `${new Date(e.t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${e.count > 1 ? `${e.count} occurrences · ` : ''}${e.src ? `${e.src} · ` : ''}${e.m} (open page: ${BR_FIX_CONTEXT[e.page] || e.page})`).join('<br>'),
    ['Draft a fix report', "brOpenFixPreview('error')"]);
  else row(true, 'No errors in the last 7 days', '');

  box.innerHTML = rows.map(r => `<div class="br-card br-h ${r.ok === true ? 'ok' : r.ok === false ? 'bad' : ''}">
    <div class="br-title">${r.ok === true ? '✅' : r.ok === false ? '⚠️' : 'ℹ️'} ${escapeHtml(r.title)}</div>
    ${r.detail ? `<div class="br-body">${r.detail.includes('<br>') ? r.detail.split('<br>').map(escapeHtml).join('<br>') : escapeHtml(r.detail)}</div>` : ''}
    ${r.fix ? `<div class="br-acts"><button class="btn gold" onclick="${r.fix[1]}">${escapeHtml(r.fix[0])}</button></div>` : ''}</div>`).join('')
    + (errs.length ? '<button class="btn ghost" style="width:100%" onclick="brClearErrors()">Clear the error list</button>' : '');
}

function brRepair(keys) {
  keys.forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });
  showToast('Repaired — the damaged copies were removed; the app reloads them from the team data', 'ok');
  if (typeof logActivity === 'function') try { logActivity('brain_repair', keys.join(', ')); } catch (_) {}
  setTimeout(() => location.reload(), 1200);
}
function brFreeSpace() {
  // local copies of shared data (ibis_*) come back from Firebase; personal settings are kept
  let n = 0;
  try { Object.keys(localStorage).filter(k => /^ibis_/.test(k)).forEach(k => { localStorage.removeItem(k); n++; }); } catch (_) {}
  showToast(`Cleared ${n} local copies — reloading`, 'ok');
  setTimeout(() => location.reload(), 1200);
}
function brClearErrors() { _brLS.set(BR_ERR_KEY, []); document.getElementById('brFab')?.classList.remove('alert'); brHealth(); }

function brSaveFix() {
  const text = (document.getElementById('brFixText')?.value || '').trim();
  if (!text) { showToast('Describe what is wrong or what you want changed', 'err'); return; }
  const page = document.getElementById('brFixPage')?.value || '';
  const id = 'f' + Date.now().toString(36);
  const errs = _brLS.get(BR_ERR_KEY, []).slice(-3).map(e => `${e.page} · ${e.src} · ${e.m}`);
  brFixes[id] = { text, page, by: _brMe(), at: new Date().toISOString(), v: APP_VERSION, errors: errs, status: 'open' };
  if (typeof fbSet === 'function') fbSet('brain/fixes/' + id, brFixes[id]);
  if (typeof logActivity === 'function') try { logActivity('brain_fix_request', text.slice(0, 120)); } catch (_) {}
  document.getElementById('brFixText').value = '';
  showToast('Saved — send it to the developer with the GitHub button', 'ok');
  brRenderFixes();
}

function brGithub(id) {
  const f = brFixes[id];
  if (!f) return;
  const title = `[App] ${f.page ? _brPanelName(f.page) + ': ' : ''}${f.text.split('\n')[0].slice(0, 70)}`;
  const body = `${f.text}\n\n— Page: ${f.page ? _brPanelName(f.page) : 'any'}\n— Version: ${f.v}\n— Asked by: ${f.by}, ${f.at.slice(0, 10)}${f.errors && f.errors.length ? '\n— Errors seen:\n' + f.errors.map(e => '    ' + e).join('\n') : ''}\n\n(Sent from Ops Brain inside the app. Do not paste guest names here — this repository is public.)`;
  window.open(`https://github.com/${BR_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, '_blank', 'noopener');
  brFixes[id].status = 'sent';
  if (typeof fbSet === 'function') fbSet('brain/fixes/' + id + '/status', 'sent');
  brRenderFixes();
}
function brFixDone(id) {
  if (!brFixes[id]) return;
  brFixes[id].status = 'done';
  if (typeof fbSet === 'function') fbSet('brain/fixes/' + id + '/status', 'done');
  brRenderFixes();
}

function brRenderFixes() {
  const box = document.getElementById('brFixList');
  if (!box) return;
  const list = Object.entries(brFixes).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
  box.innerHTML = list.length ? list.map(([id, f]) => `<div class="br-card br-fix ${escapeHtml(f.status || "")}">
    <div class="br-kind">${f.status === 'done' ? '✅ Done' : f.status === 'sent' ? '📨 Sent to developer' : '📝 Not sent yet'} · ${escapeHtml(f.by || '')} · ${escapeHtml((f.at || '').slice(0, 10))}${f.page ? ' · ' + escapeHtml(_brPanelName(f.page)) : ''}</div>
    <div class="br-body">${escapeHtml(f.text)}</div>
    <div class="br-acts">${f.status !== 'done' ? `<button class="btn gold" onclick="brGithub('${id}')">Send on GitHub</button><button class="btn ghost" onclick="brFixDone('${id}')">Mark done</button>` : ''}</div></div>`).join('')
    : '<div class="br-empty">No fix requests yet.</div>';
}

// ── What it learned ───────────────────────────────────────
function brRenderLearned() {
  const box = document.getElementById('brLearned');
  if (!box) return;
  const hb = brHabits();
  const top = Object.entries(hb.total).filter(x => x[0] !== 'home').sort((a, b) => b[1] - a[1]).slice(0, 6);
  const u = _brLS.get(BR_USAGE_KEY, { hours: {} });
  const peak = p => { const hs = Object.entries(u.hours[p] || {}).sort((a, b) => b[1] - a[1]); return hs[0] ? `${String(hs[0][0]).padStart(2, '0')}:00` : '—'; };
  const taught = Object.entries(brTaught).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
  box.innerHTML = `
    <div class="br-card"><div class="br-title">How you use the app (this device)</div>
      ${top.length ? `<div class="br-body">${top.map(([p, n]) => `<div class="br-habit"><span>${escapeHtml(_brPanelName(p))}</span><span>${n}× · mostly around ${peak(p)}</span></div>`).join('')}</div>` : '<div class="br-body">Nothing yet — use the app and I\'ll learn your routine.</div>'}
      <div class="br-acts"><button class="btn ghost" onclick="if(confirm('Forget your habits on this device?')){localStorage.removeItem('${BR_USAGE_KEY}');localStorage.removeItem('${BR_VOTES_KEY}');brRenderLearned();}">Forget my habits</button></div></div>
    <div class="br-card"><div class="br-title">Answers the team taught me (${taught.length})</div>
      ${taught.length ? taught.map(([id, t]) => `<div class="br-taught"><b>${escapeHtml(t.q)}</b><div>${escapeHtml(t.a)}</div><small>${escapeHtml(t.by || '')} · ${escapeHtml((t.at || '').slice(0, 10))} · <a href="#" onclick="brForget('${id}');return false;">forget</a></small></div>`).join('') : '<div class="br-body">None yet. Ask me something; if I don\'t know, teach me. Or type <code>remember: question = answer</code>.</div>'}
    </div>`;
}

// ── UI ────────────────────────────────────────────────────
function brRenderThink() {
  const box = document.getElementById('brThink');
  if (!box) return;
  const ans = document.getElementById('brAnswers');
  if (ans && !ans.children.length) ans.innerHTML = `<div class="br-hero" id="brHero">
    <div class="br-hero-ava">🧠</div>
    <b>Your assistant</b>
    <p>Ask me anything about the shift, the guests or the app.</p>
    <div class="br-hero-chips">
      <button onclick="brAsk('Sum up my shift: what first, what next?')">✨ Sum up my shift</button>
      <button onclick="brAsk('What is most urgent right now?')">🔥 What is urgent now?</button>
      <button onclick="brAsk('How many check-outs are left today?')">🚪 Check-outs left?</button>
    </div></div>`;
}

function brRenderPageContext() {
  const box = document.getElementById('brThink');
  if (!box) return;
  brRenderPageTips();
  if (typeof blRenderNow === 'function') try { blRenderNow(); } catch (_) {}
  const s = brSuggestions();
  const brief = typeof boBrief === 'function' ? `<div style="display:flex;justify-content:flex-end;margin-bottom:6px"><button class="btn sm gold" onclick="boBrief(this)">✨ Sum up my shift</button></div>` : '';
  box.innerHTML = brief + (s.length ? s.map(x => `<button class="br-sug ${x.tone}" onclick="${x.go.startsWith('tab:') ? `brTabShow('${x.go.slice(4)}')` : `brClose();brGo('${x.go}')`}">
      <span class="br-sug-i">${x.icon}</span><span class="br-sug-t"><b>${escapeHtml(x.text)}</b><small>${escapeHtml(x.why || '')}</small></span><span class="br-sug-go">›</span></button>`).join('')
    : '<div class="br-empty">Nothing needs you right now. 👌 Load today\'s reports and I\'ll keep an eye on them.</div>');
}

const BR_FIX_CONTEXT = Object.freeze({home:'Home',departures:'Departures',arrivals:'Arrivals',xref:'Extensions',purpose:'Purpose of Stay',shifts:'Shift Tasks',checklist:'Night Checklist',automations:'Automations',pipeline:'Guest Enrolment','opera-scan':'Opera Scan',neorcha:'Neorcha',immig:'Immigration Check','package-audit':'Package Audit','td-audit':'TD 30-Day Audit',dtcm:'DTCM Recon',roster:'Roster',settings:'Settings'});
const BR_FIX_STEP = Object.freeze({opening:'Opening the page',input:'Entering or importing information',review:'Reviewing results',navigation:'Moving to a related page',other:'Other step'});
const BR_FIX_ISSUE = Object.freeze({layout:'Layout or readability',missing:'A control or result is missing',error:'The app showed an error',mismatch:'The result looked wrong',other:'Other issue'});
let _brFixScope = null;
function brSafeContext() {
  const id=document.querySelector('main.main > .panel.active')?.id.slice(6);
  if (!Object.hasOwn(BR_FIX_CONTEXT,id) || typeof currentProfile === 'undefined' || !currentProfile?.active || typeof hoPanelAllowed !== 'function' || !hoPanelAllowed(id)) return null;
  return { id, label: BR_FIX_CONTEXT[id], profile: currentProfile, tenant: typeof HOTEL_ID === 'undefined' ? null : HOTEL_ID };
}
function brPaintContext() {
  const c=brSafeContext(), now=document.getElementById('brCurrentContext');
  if (now) now.textContent=c?.label || 'No page context';
  const button=document.querySelector('#brPreviewForm button'); if(button) button.disabled=!c;
  if (_brFixScope && (!_brFixScope.profile.active || c?.id!==_brFixScope.id || c?.tenant!==_brFixScope.tenant || c?.profile!==_brFixScope.profile)) brResetFixPreview();
}
function brResetFixPreview() {
  _brFixScope=null;
  const form=document.getElementById('brPreviewForm'), output=document.getElementById('brFixPreview');
  if (output) { output.hidden=true; output.textContent=''; }
  const copy=document.getElementById('brPreviewCopy'); if(copy) copy.hidden=true;
  const status=document.getElementById('brPreviewCopyStatus'); if(status) status.textContent='';
  if (form) form.reset();
}
function brOpenFixPreview(issue) {
  brResetFixPreview();
  _brFixScope=brSafeContext();
  brTabShow('fix');
  if (Object.hasOwn(BR_FIX_ISSUE, issue)) document.getElementById('brPreviewIssue').value = issue;
  document.getElementById('brPreviewStep')?.focus({preventScroll:true});
}
async function brCopyFixPreview() {
  brPaintContext();
  const output=document.getElementById('brFixPreview'), status=document.getElementById('brPreviewCopyStatus');
  if (!status || output?.hidden || !_brFixScope) return;
  if (!navigator.clipboard?.writeText) { status.textContent='Select and copy the preview text manually. Nothing was sent.'; return; }
  try { await navigator.clipboard.writeText(output.textContent); status.textContent='Copied, not sent. Paste it into your existing private chat if you choose.'; }
  catch (_) { status.textContent='Could not copy automatically. Select and copy the preview text manually. Nothing was sent.'; }
}
function brCreateFixPreview() {
  brPaintContext();
  const output=document.getElementById('brFixPreview');
  if (!output || !_brFixScope) return;
  const step=document.getElementById('brPreviewStep').value, issue=document.getElementById('brPreviewIssue').value;
  if (!Object.hasOwn(BR_FIX_STEP,step) || !Object.hasOwn(BR_FIX_ISSUE,issue)) return;
  output.textContent='Page: '+_brFixScope.label+'\nStep: '+BR_FIX_STEP[step]+'\nIssue: '+BR_FIX_ISSUE[issue];
  output.hidden=false;
  document.getElementById('brPreviewCopy').hidden=false;
  output.scrollIntoView({block:'nearest'});
}
function brTabShow(t) {
  const scroll = document.querySelector('#brSheet .br-scroll');
  const changed = brTab !== t;
  if (scroll && changed) brScrollPositions.set(brTab, scroll.scrollTop);
  brTab = t;
  const sheet = document.getElementById('brSheet'); if (sheet) sheet.dataset.view=t;
  brPaintContext();
  document.querySelectorAll('.br-tab').forEach(b => {
    const active = b.dataset.t === t;
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    if (active && changed) {
      const tabs = b.parentElement, left = b.offsetLeft;
      if (left < tabs.scrollLeft) tabs.scrollLeft = left;
      else if (left + b.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = left + b.offsetWidth - tabs.clientWidth;
    }
  });
  document.querySelectorAll('.br-pane').forEach(p => p.style.display = p.dataset.t === t ? '' : 'none');
  if (t === 'think') { brRenderThink(); brGrowQ(); }
  if (t === 'context') brRenderPageContext();
  if (t === 'health') brHealth();
  if (t === 'fix') { if (!_brFixScope) _brFixScope=brSafeContext(); brRenderFixes(); const s = document.getElementById('brFixPage'); if (s && !s.value) s.value = document.querySelector('.panel.active')?.id.slice(6) || ''; }
  if (t === 'learned') brRenderLearned();
  if (scroll && changed) scroll.scrollTop = t === 'fix' ? 0 : brScrollPositions.get(t) || 0;
}

function brOpen(tab) {
  if (!document.getElementById('brSheet')) { brBuild(); _brCloseWays(); }
  const wasOpen = document.getElementById('brSheet').classList.contains('open');
  document.getElementById('brSheet').classList.add('open');
  if (!wasOpen) try { history.pushState({ brOpen: 1 }, ''); } catch (_) {}   // the phone's back gesture closes Ops Brain
  brTabShow(tab || 'think');
  _brFitViewport();
}

// Page tips and proactive cards are available separately from the conversation.
const BR_PAGE_TIPS = {
  home: ['Load today\'s arrivals and departures first — everything else builds on them'],
  arrivals: ['Load today\'s arrivals report first', '✦ AI Nat fills empty nationalities with the real AI — amber means check the passport', 'Walk-ins need a payment method before you save'],
  'arrivals-proc': ['Purpose of stay feeds DTCM — fill it for every arrival', 'When unsure Business or Leisure, check the booking remarks'],
  departures: ['Rooms still due after 12:00: call, then mark no answer or extend', 'Settle or transfer balances in Opera before the night audit', 'Late check-outs: agree the time with the guest and mark it'],
  purpose: ['Load both XMLs: guests, then nationality', '⚠️ amber nationality means check the passport', 'Export to DTCM before 6 pm'],
  dtcm: ['Run Analyze only after the Purpose export', 'Red rows block the file — fix them first', 'Upload before 6 pm to avoid the fine'],
  'td-audit': ['Tourism Dirham stops after the cap nights — long stays are the usual suspects'],
  'package-audit': ['Import today\'s package report first', 'Pinned rows are your usual suspects', 'A denied perk needs a reason on the card'],
  nationality: ['Paste stat_countrybymon to fill the report', 'Blank rows are arrivals without nationality — fix them on Arrivals'],
  noshow: ['Copy the no-shows for the Excel log after the night audit'],
  'opera-scan': ['Scanning is read-only: nothing here writes to Opera'],
  roster: ['Run the fairness check before publishing', 'Publishing is your call — I prepare, you tap'],
  shifts: ['Write the handover before you leave — the next shift reads it'],
  trends: ['Trends need a few weeks of reports loaded'],
  history: ['Search here when a guest disputes what happened'],
  'inhouse-tally': ['Tally against Opera before you trust the count'],
  audit: ['Work top to bottom; export the evidence when it is clean'],
  tourism: ['Tourism Dirham rows must match the DTCM receipt before close'],
  wakeups: ['Confirm every wake-up call has a room and a time'],
  rates: ['Check the rate against the booking source before quoting'],
};
function _brPanelLabel(id) {
  const n = id && document.querySelector(`.nav-item[data-panel="${id}"]`);
  return n ? n.textContent.replace(/[\d—✓☆★\s]+$/g, '').trim() : (id || '');
}
function brRenderPageTips() {
  const el = document.getElementById('brPageTips');
  if (!el) return;
  const panel = brSafeContext()?.id;
  const tips = BR_PAGE_TIPS[panel] || [];
  el.innerHTML = tips.length
    ? `<div class="br-pro-tips"><b>On this page</b><ul>${tips.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul></div>` : '';
}

// ── Living assistant: while he works it watches, pops up with what it noticed,
//    and does things only after his tap. Quiet for 10 min after each pop. ──
const BR_POP_KEY = 'brain_pop_snooze_v1';
let _brPopLast = 0;
function _brPopSnoozeMap() { try { return _brLS.get(BR_POP_KEY, {}) || {}; } catch (_) { return {}; } }
function brPopSnooze(id, ms) { const s = _brPopSnoozeMap(); s[id] = Date.now() + ms; try { _brLS.set(BR_POP_KEY, s); } catch (_) {} }
function _brPopTick() {
  try {
    if (typeof hoPref === 'function' && !hoPref('brainOn')) return;
    if (typeof blMode === 'function' && blMode() === 'off') return;
    if (typeof blThink !== 'function') return;
    if (document.hidden) return;
    if (!document.querySelector('.panel.active')) return;   // not signed in
    if (document.querySelector('.br-overlay.open, .modal.open')) return;   // a dialog already has him
    if (document.getElementById('brPop')) return;
    if (Date.now() - _brPopLast < 10 * 60000) return;
    const sn = _brPopSnoozeMap();
    const c = blThink()
      .filter(x => x && x.id && (x.tone === 'bad' || x.tone === 'warn') && (sn[x.id] || 0) < Date.now())
      .sort((a, b) => (b.tone === 'bad') - (a.tone === 'bad'))[0];
    if (!c) return;
    _brPopLast = Date.now();
    const act = (c.acts && c.acts.length) ? c.acts[c.safe != null ? c.safe : 0] : null;
    const el = document.createElement('div');
    el.id = 'brPop';
    el.className = 'br-pop ' + (c.tone === 'bad' ? 'bad' : 'warn');
    el.innerHTML = `<div class="br-pop-i">${c.icon || '🧠'}</div>
      <div class="br-pop-t"><b>${escapeHtml(c.text)}</b>${c.why ? `<small>${escapeHtml(c.why)}</small>` : ''}</div>
      <div class="br-pop-a">
        <button type="button" class="br-pop-yes">${escapeHtml(act ? act[0] : 'Ask the assistant')}</button>
        <button type="button" class="br-pop-no">Not now</button>
      </div>`;
    el.querySelector('.br-pop-yes').onclick = () => {
      brPopSnooze(c.id, 6 * 3600e3);
      el.remove();
      try { if (act) act[1](); else brOpen(); } catch (_) {}
    };
    el.querySelector('.br-pop-no').onclick = () => { brPopSnooze(c.id, 2 * 3600e3); el.remove(); };
    document.body.appendChild(el);
    setTimeout(() => { if (el.isConnected) { el.classList.add('out'); setTimeout(() => el.remove(), 500); } }, 30000);   // untouched: it steps aside by itself
  } catch (_) {}
}

function brClose(fromBack) {
  try { _brSetFull(false); } catch (_) {}   // leaving the sheet also leaves full-window mode
  const el = document.getElementById('brSheet');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  brResetFixPreview();
  if (!fromBack) try { if (history.state && history.state.brOpen) history.back(); } catch (_) {}
}

/** ── AI Chat: the Assistant in its own full window (v773) ─────────
 *  The chat itself is ONE sheet (brBuild): the thread, composer, photo
 *  and tabs all live there, so there is only one #brAnswers / #brQ to
 *  keep working — a second copy would break brAsk and the photo logic.
 *  "Full chat" just stretches that same sheet into a dedicated window:
 *  full-screen, nothing else showing, with a Back button that returns
 *  to the panel you came from (which never changed underneath). */
let _brFull = false, _brReturnPanel = null;
function _brSetFull(on) {
  _brFull = !!on;
  const el = document.getElementById('brSheet'); if (!el) return;
  el.classList.toggle('br-full', _brFull);
  const btn = document.getElementById('brFullBtn');
  if (btn) { btn.textContent = _brFull ? '⤢ Exit full chat' : '⛶ Full chat'; btn.title = _brFull ? 'Back to the side panel' : 'Open full chat — a dedicated window, just the chat'; }
  const back = document.getElementById('brBackBtn');
  if (back) { back.style.display = _brFull ? '' : 'none'; back.title = _brReturnPanel ? 'Back to ' + _brPanelLabel(_brReturnPanel) : 'Back'; }
}
function brOpenFull(tab) {
  _brReturnPanel = (document.querySelector('.panel.active')?.id || '').replace(/^panel-/, '') || 'home';
  brOpen(tab || 'think');
  _brSetFull(true);
}
function brToggleFull() {
  if (!document.getElementById('brSheet')?.classList.contains('open')) { brOpenFull(); return; }
  _brSetFull(!_brFull);
}
function brCloseFull() { _brSetFull(false); _brReturnPanel = null; brClose(); }
// Fit the visible screen when a phone keyboard covers the layout viewport.
function _brFitViewport() {
  const el = document.getElementById('brSheet'), vv = window.visualViewport;
  if (!el?.classList.contains('open') || !vv || Math.abs(vv.scale - 1) > 0.01) return;
  el.style.setProperty('--br-viewport-top', `${Math.round(vv.offsetTop)}px`);
  el.style.setProperty('--br-viewport-height', `${Math.round(vv.height)}px`);
  el.classList.toggle('br-short', vv.height < 470);
}

/** Close gestures only start in the header, never in the conversation. */
function _brCloseWays() {
  const head = document.querySelector('#brSheet .br-head');
  let start;
  head.addEventListener('touchstart', e => {
    const t = e.touches[0]; start = e.touches.length === 1 && !e.target.closest('button,input');
    if (start) start = { x: t.clientX, y: t.clientY, at: Date.now() };
  }, { passive: true });
  head.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  head.addEventListener('touchend', e => {
    if (!start) return;
    const t = e.changedTouches[0], dx = t.clientX - start.x, dy = t.clientY - start.y;
    const elapsed = Date.now() - start.at;
    start = null;
    if (elapsed <= 700 && ((dx > 90 && Math.abs(dy) < 60) || (dy > 120 && Math.abs(dx) < 60))) brClose();
  }, { passive: true });
  window.visualViewport?.addEventListener('resize', _brFitViewport);
  window.visualViewport?.addEventListener('scroll', _brFitViewport);
  window.addEventListener('resize', _brFitViewport);
  window.addEventListener('popstate', () => brClose(true));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') brClose(); });
}

function brBuild() {
  const pages = [...document.querySelectorAll('.nav-item[data-panel]')].map(n => `<option value="${n.dataset.panel}">${escapeHtml(n.textContent.replace(/[\d—✓]+\s*$/, '').trim())}</option>`).join('');
  const el = document.createElement('div');
  el.id = 'brSheet';
  el.className = 'br-overlay';
  el.innerHTML = `
    <div class="br-sheet" role="dialog" aria-modal="true" aria-label="Ops Brain">
      <div class="br-head"><button id="brBackBtn" class="br-back" type="button" onclick="brCloseFull()" style="display:none" aria-label="Back to the app">←</button><span class="br-ava">${typeof hoIcon === 'function' ? hoIcon('sparkle') : 'AI'}</span><div><b>Assistant</b><small>HotelOps workspace assistant</small></div><button id="brFullBtn" class="br-full-btn" type="button" onclick="brToggleFull()" title="Open full chat — a dedicated window, just the chat">⛶ Full chat</button><button class="br-x" onclick="brClose()" aria-label="Close Assistant">✕</button></div>
      <div class="br-tabs">
        <button class="br-tab" data-t="think" onclick="brTabShow('think')"><span class="br-tab-i" aria-hidden="true">${typeof hoIcon==='function' ? hoIcon('search') : ''}</span> <span class="br-tab-t">Chat</span></button>
        <button class="br-tab" data-t="context" onclick="brTabShow('context')"><span class="br-tab-t">Page context</span></button>
        <button class="br-tab" data-t="health" onclick="brTabShow('health')"><span class="br-tab-i" aria-hidden="true">${typeof hoIcon==='function' ? hoIcon('reports') : ''}</span> <span class="br-tab-t">Health</span></button>
        <button class="br-tab" data-t="fix" onclick="brTabShow('fix')"><span class="br-tab-i" aria-hidden="true">${typeof hoIcon==='function' ? hoIcon('settings') : ''}</span> <span class="br-tab-t">Fix requests</span></button>
        <button class="br-tab" data-t="learned" onclick="brTabShow('learned')"><span class="br-tab-i" aria-hidden="true">${typeof hoIcon==='function' ? hoIcon('sparkle') : ''}</span> <span class="br-tab-t">Learned</span></button>
      </div>
      <div class="br-scroll" tabindex="0" role="region" aria-label="Assistant content">
        <div class="br-pane br-chat" data-t="think"><div id="brAnswers"></div></div>
        <div class="br-pane br-page-context" data-t="context">
          <div class="br-context-bar"><div><span>Current page</span><strong id="brCurrentContext">No page context</strong></div><button type="button" class="btn" onclick="brOpenFixPreview()">Draft a fix report</button></div>
          <div id="brPageTips"></div>
          <div id="blNow"></div>
          <details class="br-next"><summary>What I'd do next</summary><div id="brThink"></div><div id="brProBrief"></div></details>
          <div id="brContextExtras"></div>
        </div>
        <div class="br-pane" data-t="health"><div id="brHealth"></div></div>
        <div class="br-pane" data-t="fix">
          <section class="br-card br-preview-card" aria-labelledby="brPreviewTitle">
            <span class="br-preview-kicker">PREVIEW ONLY</span><h2 id="brPreviewTitle">Draft a fix report</h2>
            <p>Pick the step and issue. The preview contains only the current page and your selections. No guest details, raw error messages, photos or sign-in information.</p>
            <form id="brPreviewForm" onsubmit="event.preventDefault();brCreateFixPreview()" oninput="document.getElementById('brFixPreview').hidden=true;document.getElementById('brFixPreview').textContent='';document.getElementById('brPreviewCopy').hidden=true;document.getElementById('brPreviewCopyStatus').textContent=''">
              <label>What were you doing?<select id="brPreviewStep" required><option value="">Choose a step</option>${Object.entries(BR_FIX_STEP).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>
              <label>What went wrong?<select id="brPreviewIssue" required><option value="">Choose an issue</option>${Object.entries(BR_FIX_ISSUE).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>
              <button type="submit" class="btn gold">Preview report</button>
            </form>
            <pre id="brFixPreview" role="status" hidden></pre><div id="brPreviewCopy" hidden><button type="button" class="btn" onclick="brCopyFixPreview()">Copy preview</button><p id="brPreviewCopyStatus" role="status"></p></div><p class="br-preview-foot">Nothing is sent from HotelOps. You can paste a copy into your existing private chat.</p>
          </section>
          <details class="br-card br-legacy-fixes"><summary>Team requests (existing)</summary>
            <div class="br-title">Save a request for the hotel team</div>
            <div class="br-body">This older form saves a request to your hotel team. The GitHub button opens a public issue draft; it does not deliver a private report. Do not use it for sensitive details.</div>
            <select id="brFixPage"><option value="">Which page? (any)</option>${pages}</select>
            <textarea id="brFixText" class="tt-textarea" placeholder="e.g. On Package Audit the late checkout at 6 pm still shows as deny…"></textarea>
            <button class="btn gold" onclick="brSaveFix()">Save team request</button>
          </details>
          <div id="brFixList"></div>
        </div>
        <div class="br-pane" data-t="learned"><div id="brLearned"></div></div>
      </div>
      <div class="br-composer">
        <div id="brPhotoChip"></div>
        <form class="br-ask" onsubmit="event.preventDefault();brSendQ()">
          <input type="file" id="brPhoto" accept="image/*" hidden onchange="brPhotoChosen(this)">
          <button type="button" class="br-cam" onclick="brPhotoPick()" aria-label="Send a photo" title="Send a photo — it stays on this device, never sent to outside AI">📷</button>
          <textarea id="brQ" aria-label="Message your assistant" rows="1" autocomplete="off" placeholder="Message your assistant…" oninput="brGrowQ()" onkeydown="brQKey(event)"></textarea>
          <button class="br-send" type="submit" aria-label="Send">➤</button>
        </form>
        <div class="br-privacy">Photos stay on this device — never sent to external AI.</div>
      </div>
    </div>`;
  el.addEventListener('click', e => { if (e.target === el) brClose(); });
  document.body.appendChild(el);
}

// Home: top suggestions under the tiles
function brHomeStrip() {
  const box = document.getElementById('homeBrain');
  if (!box) return;
  if ((typeof hoPref === 'function' && (!hoPref('brainOn') || !hoPref('brainHome'))) || (typeof blMode === 'function' && blMode() === 'off')) { box.innerHTML = ''; return; }
  const s = brSuggestions().slice(0, 3);
  box.innerHTML = s.length ? `<div class="home-brain-h">🧠 Ops Brain suggests</div>` + s.map(x => `<button class="br-sug ${x.tone}" onclick="${x.go.startsWith('tab:') ? `brOpen('${x.go.slice(4)}')` : `brGo('${x.go}')`}"><span class="br-sug-i">${x.icon}</span><span class="br-sug-t"><b>${escapeHtml(x.text)}</b><small>${escapeHtml(x.why || '')}</small></span><span class="br-sug-go">›</span></button>`).join('') : '';
}

document.addEventListener('DOMContentLoaded', () => {
  brTaught = _brLS.get('brain_taught_cache', {}) || {};
  const fab = document.createElement('button');
  fab.id = 'brFab';
  fab.className = 'br-fab';
  fab.title = 'Ops Brain — ask, suggestions, health check (Ctrl+J)';
  fab.innerHTML = '🧠';
  fab.onclick = () => brOpen();
  document.body.appendChild(fab);
  if (_brLS.get(BR_ERR_KEY, []).some(e => Date.now() - e.t < 864e5)) fab.classList.add('alert');
  // on a phone it slides out of the way while you scroll down the page, and comes back when you scroll up or stop
  { let lastY = 0, idle = null; const main = document.querySelector('main');
    if (main) main.addEventListener('scroll', () => {
      if (innerWidth > 768) return;
      const y = main.scrollTop, end = y + main.clientHeight >= main.scrollHeight - 30;
      if (y > lastY + 6 && y > 80 && !end) fab.classList.add('tuck'); else if (y < lastY - 6 || end) fab.classList.remove('tuck');
      lastY = y; clearTimeout(idle); idle = setTimeout(() => fab.classList.remove('tuck'), 1400);
    }, { passive: true }); }
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); brOpen(); } if (e.key === 'Escape') brClose(); });
  setTimeout(() => {
    if (typeof fbListen === 'function') {
      fbListen('brain/taught', v => { brTaught = v || {}; _brLS.set('brain_taught_cache', brTaught); if (brTab === 'learned') brRenderLearned(); });
      fbListen('brain/fixes', v => { brFixes = v || {}; if (brTab === 'fix') brRenderFixes(); });
    }
    brTrackPanel(document.querySelector('.panel.active')?.id.slice(6));
  }, 1500);
  setInterval(_brPopTick, 4 * 60000);
  setTimeout(_brPopTick, 90000);   // the first pop waits until he has settled in
});
