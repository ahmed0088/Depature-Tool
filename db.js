// ═══════════════════════════════════════════════════════════
//  db.js  —  Firebase Realtime Database layer
//  Real-time sync: all colleagues see changes instantly,
//  no page refresh needed.
// ═══════════════════════════════════════════════════════════

let _db     = null;
let _ref    = null;
let _online = false;
// Set when Firebase actively rejects us — as opposed to simply being
// unreachable. Every call below falls back to localStorage on failure,
// which is right for a dropped connection but dangerous in silence: the
// app keeps showing yesterday's cache and keeps accepting edits that never
// leave the device. This is what makes that state visible.
let _dbError = '';
const _dbFaults = new Map();
let _dbRetry = null;
let _dbLongPolling = false;
let _dbTimeouts = 0;
let _dbReconnectTimer = null;
let _dbLastRetryAt = 0;

// Read-only accessor used by other modules (shifts.js, etc.)
function isOnline() { return _online; }
function dbError()  { return _dbError; }

// A denied read can be an account/access issue. It does not prove that
// database rules expired, and a successful unrelated read cannot resolve it.
function _dbNoteError(where, err) {
  if (!_fbSignedIn()) return;
  const code = String(err && (err.code || err.message) || '').toUpperCase();
  const msg  = /PERMISSION[_ ]DENIED/.test(code)
    ? 'Your hotel data access was refused. Retry the connection; if it continues, ask your hotel administrator to check your account access.'
    : `Could not reach the database (${where}).`;
  _dbFaults.set(where, msg);
  if (_dbError === msg) return;      // don't re-announce the same fault
  _dbError = msg;
  console.warn('[DB]', where, err);
  updateConnectionUI(_online);
  _dbShowBanner(msg);
}

function _dbClearError(where) {
  if (where && !_dbFaults.has(where)) return;
  if (where) _dbFaults.delete(where); else _dbFaults.clear();
  _dbError = Array.from(_dbFaults.values()).pop() || '';
  if (_dbError) { _dbShowBanner(_dbError); updateConnectionUI(_online); return; }
  const b = document.getElementById('dbErrorBanner');
  if (b) b.remove();
  updateConnectionUI(_online);
}

// Deliberately its own banner rather than a toast: a toast disappears, and
// a person needs to know their work is not being saved for as long as that
// is true. The connection pill is hidden on mobile, so this is the only
// signal a phone gets.
function _dbShowBanner(msg) {
  let b = document.getElementById('dbErrorBanner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'dbErrorBanner';
    b.className = 'db-error-banner';
    document.body.appendChild(b);
  }
  b.setAttribute('role', 'status');
  b.innerHTML = `<span>⚠</span><span id="dbErrorText"></span>`
              + `<button type="button" class="db-error-retry">Retry connection</button>`
              + `<button type="button" class="db-error-x" aria-label="Dismiss">✕</button>`;
  b.querySelector('#dbErrorText').textContent = msg + ' Changes have not all been confirmed by the database.';
  const retry = b.querySelector('.db-error-retry');
  retry.disabled = !!_dbRetry;
  retry.onclick = () => fbRetryConnection(_dbTimeouts > 0);
  b.querySelector('.db-error-x').onclick = () => b.remove();
}

function dbInit() {
  try {
    try { if (sessionStorage.getItem('ho_db_long_poll_v1') === '1') dbUseLongPolling(); } catch (_) {}
    _db  = firebase.database();
    _ref = _db.ref(`hotels/${HOTEL_ID}`);
    console.log('✅ Firebase DB ready — hotel:', HOTEL_ID);
    _db.ref('.info/connected').on('value', snap => {
      _online = !!snap.val();
      clearTimeout(_dbReconnectTimer);
      if (_online) {
        if (_dbFaults.has('connection') && !_dbRetry) _dbCheckAccess().then(() => {
          if (_online) _dbClearError('connection');
        }).catch(e => _dbNoteError('connection', e));
      } else _dbScheduleReconnect();
      updateConnectionUI(_online);
    });
  } catch (e) {
    console.error('❌ dbInit failed:', e);
    updateConnectionUI(false);
  }
}

function updateConnectionUI(online) {
  const dot = document.getElementById('fbDot');
  const lbl = document.getElementById('fbLabel');
  if (!dot || !lbl) return;
  if (!_fbSignedIn()) {
    dot.style.background = 'var(--amber)';
    dot.style.boxShadow = 'none';
    let signedIn = false;
    try { signedIn = !!firebase.auth().currentUser; } catch (_) {}
    lbl.textContent = signedIn ? 'Firebase · Connecting' : 'Firebase · Sign in';
  } else if (_dbError) {
    dot.style.background = 'var(--rose)';
    dot.style.boxShadow  = '0 0 6px var(--rose)';
    lbl.textContent      = 'Firebase · Not saving';
  } else if (online) {
    dot.style.background = 'var(--mint)';
    dot.style.boxShadow  = '0 0 6px var(--mint)';
    lbl.textContent      = 'Firebase · Live';
  } else {
    dot.style.background = 'var(--amber)';
    dot.style.boxShadow  = 'none';
    lbl.textContent      = 'Firebase · Offline';
  }
}

/** Bounded reads leave no timeout behind after a successful response. */
function dbReadWithTimeout(ref, ms) {
  let timer;
  return Promise.race([ref.once('value'), new Promise((_, no) => {
    timer = setTimeout(() => no(Object.assign(new Error('Database connection timed out'), { code: 'db/timeout' })), ms || 10000);
  })]).finally(() => clearTimeout(timer));
}

/** Some desk/phone networks block WebSockets; Firebase also supports HTTPS polling. */
function dbUseLongPolling() {
  if (_dbLongPolling) return true;
  // Firebase 9 compat exposes transport controls on the database INSTANCE.
  // The namespace's INTERNAL object only exposes initStandalone.
  const database = _db || firebase.database();
  if (database.INTERNAL && typeof database.INTERNAL.forceLongPolling === 'function') {
    database.INTERNAL.forceLongPolling();
    _dbLongPolling = true;
    try { sessionStorage.setItem('ho_db_long_poll_v1', '1'); } catch (_) {}
    return true;
  }
  return false;
}

/** A cached profile can open the app without a working database socket.
 * Recover that state too, even if the person never taps or changes tabs. */
function _dbScheduleReconnect() {
  clearTimeout(_dbReconnectTimer);
  if (!_db) return;
  _dbReconnectTimer = setTimeout(async () => {
    _dbReconnectTimer = null;
    let user = null;
    try { user = firebase.auth().currentUser; } catch (_) {}
    if (_online || !user || navigator.onLine === false) return;
    await fbRetryConnection();
    if (!_online) _dbScheduleReconnect();
  }, Math.max(10000, 30000 - (Date.now() - _dbLastRetryAt)));
}

async function _dbCheckAccess() {
  const user = firebase.auth().currentUser;
  if (!user) throw Object.assign(new Error('Sign in to connect'), { code: 'PERMISSION_DENIED' });
  const snap = await dbReadWithTimeout(_db.ref(`hotels/${HOTEL_ID}/users/${user.uid}`), 8000);
  if (!snap.val()?.active) throw Object.assign(new Error('Hotel account is not active'), { code: 'PERMISSION_DENIED' });
}

/** Reconnect and reattach cancelled reads. Never replay application writes or launch a job. */
function fbRetryConnection(forceFallback) {
  if (_dbRetry) return _dbRetry;
  _dbRetry = (async () => {
    if (!_db || navigator.onLine === false) return false;
    try {
      _dbLastRetryAt = Date.now();
      const needsFallback = !_online || forceFallback === true;
      _db.goOffline();
      if (needsFallback) dbUseLongPolling();
      _db.goOnline();
      const user = firebase.auth().currentUser;
      if (!user) return false;
      await _dbCheckAccess();
      // Reads cancelled by permission errors do not restart themselves in Firebase.
      const failed = _fbFailedListeners.splice(0);
      failed.forEach(([path, cb]) => fbListen(path, cb));
      const paths = Array.from(_dbFaults.keys()).filter(k => k.startsWith('reading ')).map(k => k.slice(8));
      await Promise.all(paths.map(path => fbGet(path)));
      await _dbReplayLogQueue();
      _dbClearError('connection');
      return _online && !_dbError;
    } catch (e) { _dbNoteError('connection', e); return false; }
  })().finally(() => {
    _dbRetry = null;
    const button = document.querySelector('#dbErrorBanner .db-error-retry');
    if (button) button.disabled = false;
    updateConnectionUI(_online);
    if (!_online) _dbScheduleReconnect();
  });
  const button = document.querySelector('#dbErrorBanner .db-error-retry');
  if (button) button.disabled = true;
  return _dbRetry;
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('online', () => { if (_fbSignedIn() && (_dbError || !_online)) fbRetryConnection(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && _fbSignedIn() && (_dbError || !_online)) fbRetryConnection();
  });
}

// ── Helpers ───────────────────────────────────────────────
/** Today (or date d) as YYYY-MM-DD on this device's clock: toISOString() is UTC, the day before in Dubai until 04:00. */
function hoLocalISO(d) { d = d || new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
async function fbSet(path, data) {
  if (typeof rbStampReset === 'function' && /^roster\/days/.test(path)) rbStampReset();   // the roster changed: counted again on the next redraw
  lsSave(path, data);
  if (!_ref || !_fbSignedIn()) return;
  try { await _ref.child(path).set(data); _dbClearError('saving ' + path); }
  catch (e) { _dbNoteError('saving ' + path, e); }
}

/** A patch { 'a/b': value, 'a/c': null } applied to a copy of obj (null removes). */
function fbApplyPatch(obj, patch) {
  const out = JSON.parse(JSON.stringify(obj == null ? {} : obj));
  Object.keys(patch || {}).forEach(p => {
    const parts = p.split('/'), last = parts.pop(); let o = out;
    for (const k of parts) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
    if (patch[p] == null) delete o[last]; else o[last] = JSON.parse(JSON.stringify(patch[p]));
  });
  return out;
}
/** Change only some fields under path, so two people editing different parts don't overwrite each other. */
async function fbUpdate(path, patch) {
  if (!patch || !Object.keys(patch).length) return;
  lsSave(path, fbApplyPatch(lsLoad(path), patch));
  if (!_ref || !_fbSignedIn()) return;
  try { await _ref.child(path).update(patch); _dbClearError('saving ' + path); }
  catch (e) { _dbNoteError('saving ' + path, e); }
}

async function fbGet(path) {
  // Background modules also start on the login page. Wait for the verified
  // profile before requesting protected data or returning a previous guest cache.
  if (!_fbSignedIn()) return new Promise(resolve => _fbReadWaiting.push([path, resolve]));
  if (!_ref) return lsLoad(path);
  try {
    // offline, once() waits until the connection is back: give up after 10 s and use this device's copy
    // (noted as a read error, so nothing is saved over the team's data from it)
    let snap;
    try { snap = await dbReadWithTimeout(_ref.child(path)); }
    catch (e) {
      if (e && e.code === 'db/timeout') {
        // A slow first load (new PC, busy network) is not a dead connection: wait longer once.
        // After a few slow reads, switch this device to HTTPS long-polling (WebSockets are often blocked).
        _dbTimeouts++;
        if (_dbTimeouts >= 3 && !_dbLongPolling && !_dbRetry) { try { fbRetryConnection(true); } catch (_) {} }
        snap = await dbReadWithTimeout(_ref.child(path), 40000);
      } else throw e;
    }
    const val  = snap.val();
    if (val === null) lsDelete(path);
    else lsSave(path, val);
    _dbClearError('reading ' + path);
    return val;
  } catch (e) {
    // Old WhatsApp backup days are background history: a slow one must not show the red "not saving" banner.
    if (e && e.code === 'db/timeout' && /^waChat(Idx)?(\/|$)/.test(path)) { console.warn('[DB] slow background read', path); return lsLoad(path); }
    _dbNoteError('reading ' + path, e); return lsLoad(path);
  }
}

// KEY FUNCTION: .on('value') fires immediately AND on every future change.
// This is what makes real-time sync work without refresh.
// A listener asked for before anyone is signed in waits until they are: started on the login
// screen, the database refuses it and Firebase cancels it for good, so after a sign-out (which
// reloads) and a slower sign-in, roster, wake-ups, notes and settings never updated that session.
const _fbWaiting = [];
const _fbReadWaiting = [];
const _fbFailedListeners = [];
function _fbSignedIn() {
  // db.js loads before auth.js; its missing (or not-yet-initialized) binding
  // means sign-in is still pending, never permission to read guest data.
  try { return !!currentUser; } catch (_) { return false; }
}
function fbSignedInNow() {
  _fbWaiting.splice(0).forEach(([p, c]) => fbListen(p, c));
  _fbReadWaiting.splice(0).forEach(([p, resolve]) => fbGet(p).then(resolve));
  updateConnectionUI(_online);
  if (!_online) _dbScheduleReconnect();
}
function fbListen(path, cb) {
  if (!_fbSignedIn()) { _fbWaiting.push([path, cb]); return; }
  if (!_ref) { _fbWaiting.push([path, cb]); cb(lsLoad(path)); return; }
  _ref.child(path).on('value', snap => {
    const val = snap.val();
    if (val === null) lsDelete(path);
    else lsSave(path, val);
    _dbClearError('reading ' + path);
    cb(val);
  }, err => {
    if (!_fbFailedListeners.some(([p, c]) => p === path && c === cb)) _fbFailedListeners.push([path, cb]);
    _dbNoteError('reading ' + path, err);
    cb(lsLoad(path));
  });
}

function lsSave(path, data) {
  try { localStorage.setItem('ibis_' + path.replace(/\//g,'_'), JSON.stringify(data)); } catch(e) {}
}
function lsDelete(path) {
  try { localStorage.removeItem('ibis_' + path.replace(/\//g, '_')); } catch(e) {}
}
function lsLoad(path) {
  try { const v = localStorage.getItem('ibis_' + path.replace(/\//g,'_')); return v ? JSON.parse(v) : null; } catch(e) { return null; }
}

// ── Save functions ────────────────────────────────────────
// In db.js - verify these functions exist
async function saveDepartures(rooms, log) {
  await fbSet('departures', { rooms, log, date: hoLocalISO(), updatedAt: new Date().toISOString() });
}

async function saveArrivals(guests) {
  await fbSet('arrivals', { guests, date: hoLocalISO(), updatedAt: new Date().toISOString() });
}

async function savePurpose(guests) {
  const authority = typeof window !== 'undefined' && window.PurposeBusinessDate;
  const date = authority ? authority.resolve() : (typeof window !== 'undefined' && /^\d{4}-\d{2}-\d{2}$/.test(window._purDate || '') ? window._purDate : hoLocalISO());
  const meta = authority ? authority.info() : { source: 'saved', at: Date.now(), hotelId: typeof HOTEL_ID !== 'undefined' ? String(HOTEL_ID || 'local') : 'local' };
  if (typeof window !== 'undefined') window._purDate = date;
  await fbSet('purpose', { guests, date, businessDate: date, businessDateSource: meta.source, businessDateAt: meta.at, businessDateHotelId: meta.hotelId, businessDateMode: meta.mode || 'opera', operaBusinessDate: meta.operaDate || '', operaBusinessDateAt: meta.operaAt || 0, updatedAt: new Date().toISOString() });
}

/** Update only report-date metadata; the shared guest list is never replaced by a reader heartbeat. */
async function savePurposeBusinessDate(date, meta) {
  if (typeof currentProfile === 'undefined' || !currentProfile || currentProfile.role === 'readonly') return;
  if (typeof window === 'undefined' || !window.PurposeBusinessDate?.validISO(date)) return;
  const id = typeof HOTEL_ID !== 'undefined' ? String(HOTEL_ID || 'local') : 'local';
  if (!meta || meta.hotelId !== id) return;
  window._purDate = date;
  await fbUpdate('purpose', { date, businessDate: date, businessDateSource: meta.source, businessDateAt: meta.at, businessDateHotelId: id, businessDateMode: meta.mode || 'opera', operaBusinessDate: meta.operaDate || '', operaBusinessDateAt: meta.operaAt || 0, updatedAt: new Date().toISOString() });
}

async function saveShifts(shiftsObj) {
  await fbSet('shifts', { data: shiftsObj, updatedAt: new Date().toISOString() });
}

async function saveShiftLog(shiftLogsObj) {
  await fbSet('shiftLog', { data: shiftLogsObj, updatedAt: new Date().toISOString() });
}

async function saveFeedback(log) {
  await fbSet('feedback', { log, updatedAt: new Date().toISOString() });
}

// Log entries whose server write failed wait here for the next reconnect,
// so a dropped connection (e.g. switching apps on the phone) never silently
// loses one. The local copy is saved first either way.
const _dbLogQueue = [];
function _dbLogKey(entry) { try { return String((entry && entry.ts) || '') + '|' + JSON.stringify(entry); } catch (_) { return String(entry); } }
async function _dbReplayLogQueue() {
  if (!_dbLogQueue.length || !_ref || !_fbSignedIn()) return;
  const pending = _dbLogQueue.splice(0);
  for (const item of pending) {
    try {
      const id = _dbLogKey(item.entry);
      const top = cur => {
        const arr = Array.isArray(cur) ? cur.filter(Boolean) : (cur && typeof cur === 'object') ? Object.values(cur) : [];
        if (arr.some(e => _dbLogKey(e) === id)) return arr.slice(0, item.max || 100);   // the first write did land after all
        return [item.entry].concat(arr).slice(0, item.max || 100);
      };
      const r = await _ref.child(item.path).transaction(top);
      const v = r && r.snapshot ? r.snapshot.val() : null;
      if (v) lsSave(item.path, v);
      _dbClearError('saving ' + item.path);
    } catch (e) { _dbLogQueue.push(item); _dbNoteError('saving ' + item.path, e); }
  }
}

/** Add one entry to the top of a shared log, in one step on the server (a transaction), so two
 *  people writing at once both keep theirs. Saving the whole array from this device instead wiped
 *  every entry a colleague added since this device loaded. Resolves with the log as now saved. */
async function fbPushLog(path, entry, max) {
  const top = cur => [entry].concat(Array.isArray(cur) ? cur.filter(Boolean) : (cur && typeof cur === 'object') ? Object.values(cur) : []).slice(0, max || 100);
  if (!_ref || !_fbSignedIn()) { const v = top(lsLoad(path)); lsSave(path, v); return v; }
  try {
    const r = await _ref.child(path).transaction(top);
    const v = r && r.snapshot ? r.snapshot.val() : null;
    if (v) lsSave(path, v);
    _dbClearError('saving ' + path);
    return Array.isArray(v) ? v : (v && typeof v === 'object') ? Object.values(v) : null;
  } catch (e) {
    _dbLogQueue.push({ path, entry, max });
    if (_dbLogQueue.length > 50) _dbLogQueue.shift();
    const v = top(lsLoad(path));
    lsSave(path, v);
    if (_online) fbRetryConnection();   // quiet self-heal; the replay only raises the banner if it fails again
    else _dbNoteError('saving ' + path, e);
    return v;
  }
}

async function saveArrLog(log) {
  await fbSet('arrLog', { log, updatedAt: new Date().toISOString() });
}

async function savePurposeLog(log) {
  await fbSet('purposeLog', { log, updatedAt: new Date().toISOString() });
}

// ── Daily history ─────────────────────────────────────────
// Every other node in this file is a single record that gets overwritten,
// so yesterday is destroyed the moment today is saved. These write a dated
// snapshot instead, which is what makes any question about a trend
// answerable — the files are already being uploaded daily, nothing extra is
// asked of anyone.
//
// Each panel writes its own section under the day, so two panels saving on
// the same day cannot overwrite each other. Only small aggregates are kept:
// counts and totals, never guest lists, so the archive stays cheap and holds
// nothing personal.
async function saveHistory(section, data, dateStr) {
  const d = dateStr || hoLocalISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
  await fbSet(`history/${d}/${section}`, { ...data, savedAt: new Date().toISOString() });
}

async function loadHistory() {
  return (await fbGet('history')) || {};
}

// Adagio Pro. Dates are stored as YYYY-MM-DD strings rather than Date
// objects: JSON turns a Date into an ISO string on the way out but not back
// on the way in, and the charts call getFullYear() on these. Rehydrating on
// load is the reader's job — see adgHydrate().
async function saveAdagio(payload) {
  await fbSet('adagio', { ...payload, updatedAt: new Date().toISOString() });
}

async function saveNoShow(guests) {
  await fbSet('noshow', { guests, date: hoLocalISO(), updatedAt: new Date().toISOString() });
}

async function saveSettings(settings) {
  await fbUpdate('settings', { ...settings, updatedAt: new Date().toISOString() });
}

// Add to db.js - loads all data from Firebase in one call
async function loadAll() {
  try {
    const [departures, arrivals, purpose, checklist, shifts, feedback, settings,
           arrLogData, purposeLogData, shiftLogData, checkLogData, noshowData, adagioData] = await Promise.all([
      fbGet('departures'),
      fbGet('arrivals'),
      fbGet('purpose'),
      fbGet('checklist'),
      fbGet('shifts'),
      fbGet('feedback'),
      fbGet('settings'),
      fbGet('arrLog'),
      fbGet('purposeLog'),
      fbGet('shiftLog'),
      fbGet('checkLog'),
      fbGet('noshow'),
      fbGet('adagio'),
    ]);

    return {
      departures:  departures  || { rooms: [], log: [] },
      arrivals:    arrivals    || { guests: [] },
      purpose:     purpose     || { guests: [] },
      checklist:   checklist   || { steps: [], done: [], skipped: [] },
      shifts:      shifts      || { data: null },
      feedback:    feedback    || { log: [] },
      settings:    settings    || {},
      arrLog:      arrLogData  || { log: [] },
      purposeLog:  purposeLogData || { log: [] },
      shiftLog:    shiftLogData   || { data: null },
      checkLog:    checkLogData   || { log: [] },
      noshow:      noshowData     || { guests: [] },
      adagio:      adagioData     || null,
    };
  } catch (e) {
    console.warn('loadAll error:', e);
    return {
      departures: { rooms: [], log: [] },
      arrivals:   { guests: [] },
      purpose:    { guests: [] },
      checklist:  { steps: [], done: [], skipped: [] },
      shifts:     { data: null },
      feedback:   { log: [] },
      settings:   {},
      arrLog:     { log: [] },
      purposeLog: { log: [] },
      shiftLog:   { data: null },
      checkLog:   { log: [] },
      noshow:     { guests: [] },
      adagio:     null,
    };
  }
}

// ── Real-time listeners ───────────────────────────────────
// Each one fires immediately with current data, then again on every change.
function listenDepartures(cb) { fbListen('departures', cb); }
function listenArrivals(cb)   { fbListen('arrivals',   cb); }
function listenPurpose(cb)    { fbListen('purpose',    cb); }
function listenChecklist(cb)  { fbListen('checklist',  cb); }
function listenShifts(cb)     { fbListen('shifts',     cb); }
function listenNoShow(cb)     { fbListen('noshow',     cb); }
function listenAdagio(cb)     { fbListen('adagio',     cb); }

// ── Export / Import ───────────────────────────────────────
async function exportAllData() {
  const snap = await fbGet('');
  const blob = new Blob([JSON.stringify(snap, null, 2)], {type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'ibis_backup_' + hoLocalISO() + '.json';
  a.click(); URL.revokeObjectURL(a.href);
}
async function importAllData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async e => {
      try { const data = JSON.parse(e.target.result); await fbSet('', data); resolve(data); }
      catch (err) { reject(err); }
    };
    reader.readAsText(file);
  });
}

// ── Checklist ─────────────────────────────────────────────
async function saveChecklist(steps, done, skipped, photos, notes, doneTimes) {
  await fbSet('checklist', {
    steps,
    done:      [...done],
    skipped:   [...skipped],
    photos:    photos    || {},
    notes:     notes     || {},
    doneTimes: doneTimes || {},
    updatedAt: new Date().toISOString()
  });
}
