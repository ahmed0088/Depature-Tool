'use strict';
const fs = require('fs');
const path = require('path');
require('./accor-loop-navigation-diagnostics.js');
const ROOT = path.join(__dirname, '..');
const E = process.env;
const mask = s => String(s || '').replace(/\S+@\S+/g, '•@•').replace(/\d{6,}/g, d => '••••' + d.slice(-4)).slice(0, 180);
const CON = [];
let ACTIVE_HISTORY = null;
let ACTIVE_FB = null;
let ACTIVE_REPORT = null;
let sensitiveValues = [];

function scrub(message) {
  let value = mask(message);
  for (const secret of sensitiveValues) {
    if (secret) value = value.split(secret).join('[guest]');
  }
  return value;
}
// Two consoles: HotelOps (private — the hotel's own database, which already holds this guest list) shows every detail;
// the GitHub log is PUBLIC (open repository), so whatever is printed there goes through scrub() first.
function tlog(group, message) {
  const entry = { t: Date.now(), g: group, m: String(message == null ? '' : message).slice(0, 300) };
  CON.push(entry);
  if (CON.length > 160) CON.splice(0, CON.length - 160);
  return entry.m;
}
const pub = (group, message) => console.log(new Date().toISOString().slice(11, 19) + '  ' + String(group).padEnd(6) + scrub(message));
const say = message => pub('', tlog('SYS', message));
const key = email => String(email || '').toLowerCase().replace(/[.#$\[\]\\/@]/g, '_');
const fail = (message, code = 1) => {
  const safe = tlog('ERR', message);
  console.error('::error::' + scrub(safe));
  process.exit(code);
};

async function publishError(message) {
  const safe = tlog('ERR', message);
  if (ACTIVE_HISTORY) await ACTIVE_HISTORY({state:'error',step:'error',note:safe});
  if (!ACTIVE_FB) return;
  try {
    await ACTIVE_FB.patch('enrollJob', { state: 'error', error: safe, errorAt: Date.now() });
    await ACTIVE_FB.patch('enrollLive', {
      at: Date.now(), state: 'error', step: 'error', note: safe, action: safe,
      con: CON.slice(-120), report: ACTIVE_REPORT
    });
  } catch (_) {}
}

const safePageEvaluate = async (page, label, fn, fallback = null) => {
  try {
    return await page.evaluate(fn);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    if (/Execution context was destroyed|Target page, context or browser has been closed|page has crashed|navigation/i.test(message)) {
      tlog('WARN', `${label}: portal navigated or reloaded; waiting for its page context to return.`);
      try {
        const currentUrl = page.url();
        if (currentUrl) tlog('NAV', `Current portal page: ${new URL(currentUrl).origin}${new URL(currentUrl).pathname}`);
      } catch (_) {}
      return fallback;
    }
    throw error;
  }
};

function firebaseConfig() {
  const src = fs.readFileSync(path.join(ROOT, 'firebase-config.js'), 'utf8');
  const get = name => (src.match(new RegExp(name + '\\s*:\\s*["\']([^"\']+)["\']')) || [, ''])[1];
  return { apiKey: get('apiKey'), databaseURL: get('databaseURL') };
}

function enrollmentBudget(total) { return Math.min(210 * 60e3, Math.max(30 * 60e3, Number(total || 0) * 18e3 + 10 * 60e3)); }
function tokenSession(auth, { refresh, now = Date.now }) {
  let token = auth.idToken, refreshToken = auth.refreshToken, expiresAt = now() + Number(auth.expiresIn || 3600) * 1000, renewing = null;
  return { async get(force = false) {
    if (!force && now() < expiresAt - 120000) return token;
    if (!renewing) renewing = (async () => {
      if (!refreshToken) throw new Error('HotelOps sign-in expired and cannot be refreshed.');
      const next = await refresh(refreshToken), value = next.access_token || next.id_token || next.idToken;
      if (!value) throw new Error('HotelOps token refresh did not return a session.');
      token = value; refreshToken = next.refresh_token || refreshToken; expiresAt = now() + Number(next.expires_in || next.expiresIn || 3600) * 1000;
      return token;
    })().finally(() => { renewing = null; });
    return renewing;
  } };
}
function countryAudit(row) {
  const a = row && row.countryAudit;
  return a && typeof a === 'object' ? {countryAudit:{requested:String(a.requested || '').slice(0,80),selected:String(a.selected || '').slice(0,80),fallback:a.fallback === true,reason:String(a.reason || '').slice(0,40)}} : {};
}
function enrollmentCheckpoint({ patch, test, now = Date.now }) {
  const saved = new Set();
  return async results => {
    if (test) return 0;
    const updates = {}, pending = [], today = new Date(now() + 4 * 3600e3).toISOString().slice(0, 10);
    for (const [index, row] of results.entries()) {
      if (!row || !/@/.test(row.email || '')) continue;
      const identity = JSON.stringify([index, row.email, row.conf, row.status]);
      if (saved.has(identity)) continue;
      pending.push(identity);
      updates[key(row.email)] = { email: String(row.email).toLowerCase(), status: String(row.status || 'unknown'), date: today, name: String(row.name || ''), conf: String(row.conf || ''), ...countryAudit(row) };
    }
    if (!pending.length) return 0;
    await patch('enrollLog', updates);
    pending.forEach(id => saved.add(id));
    return pending.length;
  };
}

async function hotelDb() {
  const config = firebaseConfig();
  const base = String(E.FB_DB_URL || config.databaseURL || '').replace(/\/$/, '');
  if (!config.apiKey || !base) fail('Firebase configuration is missing');
  const authUrl = String(E.FB_AUTH_URL || 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword');
  const response = await fetch(authUrl + '?key=' + encodeURIComponent(config.apiKey), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: String(E.HOTELOPS_EMAIL || ''), password: String(E.HOTELOPS_PASS || ''), returnSecureToken: true })
  });
  const auth = await response.json().catch(() => ({}));
  if (!response.ok || !auth.idToken) fail('HotelOps sign-in refused — check HOTELOPS_EMAIL / HOTELOPS_PASS');
  const session = tokenSession(auth, { refresh: async refreshToken => {
    const response = await fetch(String(E.FB_TOKEN_URL || 'https://securetoken.googleapis.com/v1/token') + '?key=' + encodeURIComponent(config.apiKey), {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString()
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error('HotelOps session refresh was refused (' + response.status + ').');
    return value;
  } });
  let hotelId = String(E.HOTELOPS_HOTEL || '').trim();
  if (!hotelId) {
    const lookup = await fetch(base + '/userHotels/' + encodeURIComponent(auth.localId) + '.json?auth=' + encodeURIComponent(auth.idToken));
    const hotels = await lookup.json().catch(() => null);
    hotelId = typeof hotels === 'string' ? hotels : hotels && typeof hotels === 'object'
      ? String(hotels.hotelId || hotels.id || Object.keys(hotels)[0] || '') : '';
  }
  if (!/^[\w-]{1,80}$/.test(hotelId)) fail('No HotelOps hotel was found for this account');
  const endpoint = (p, token) => base + '/hotels/' + encodeURIComponent(hotelId) + '/' + p + '.json?auth=' + encodeURIComponent(token);
  const request = async (p, method, body) => {
    const send = async force => fetch(endpoint(p, await session.get(force)), {
      method, headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let r = await send(false);
    if (r.status === 401) r = await send(true);
    const text = await r.text().catch(() => '');
    if (!r.ok) throw new Error(`Firebase ${method} ${p} failed (${r.status})`);
    try { return text ? JSON.parse(text) : null; } catch (_) { return text; }
  };
  return { get: p => request(p, 'GET'), patch: (p, v) => request(p, 'PATCH', v), put: (p, v) => request(p, 'PUT', v) };
}

function consenting(tsv) {
  const lines = String(tsv || '').split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = lines[0].split('\t').map(x => x.trim().toLowerCase());
  const at = regex => header.findIndex(x => regex.test(x));
  const consent = at(/^consent$|agreed/), civility = at(/^civility$|title|salutation/);
  const name = at(/^name$|guest.?name/), email = at(/mail/), phone = at(/phone|mobile/);
  const country = at(/national|country/), confirmation = at(/confirm|confirmation|ref|guest.?id/);
  if (consent < 0 || civility < 0 || name < 0 || email < 0) return [];
  return lines.slice(1).map(line => line.split('\t'))
    .filter(c => /^(y|yes|1|✓|true|x)$/i.test((c[consent] || '').trim()) && (c[civility] || '').trim() && /@/.test(c[email] || ''))
    .map(c => ({
      conf: c[confirmation] || '', title: (c[civility] || '').trim(), name: (c[name] || '').trim(),
      email: (c[email] || '').trim(), phone: (c[phone] || '').trim(), country: (c[country] || '').trim()
    }));
}
function pipeRows(rows) {
  return rows.map(r => [r.conf, r.title, r.name, r.email, r.phone, r.country]
    .map(x => String(x || '').replace(/[|\r\n]/g, '/')).join('|')).join('\n') + '\n';
}
function resultReport(results, total) {
  // Every result belongs to one bucket, including a skipped exception.
  // The old overlapping regexes counted "skipped: error: ..." twice.
  const cat = status => {
    const st = String(status || 'unknown');
    if (/^(success|success_stuck)$/.test(st)) return 'enrolled';
    if (st === 'already_member') return 'already';
    if (st === 'pending-account') return 'pending';
    if (/error|timeout|unclear|uncertain|bad_data|bad_email|bad_name|auth_hang|modal_other/i.test(st)) return 'error';
    if (/^skipped:|^title_not_committed|^country_(not_found|missing)|name_not_latin/.test(st)) return 'skipped';
    return 'other';
  };
  const count = category => results.filter(r => cat(r.status) === category).length;
  const submitted = count('enrolled'), already = count('already'), pending = count('pending');
  const skipped = count('skipped'), errors = count('error'), other = count('other');
  return {
    processed: results.length, total, submitted, alreadyMember: already, pending,
    skipped, errors, other, complete: results.length >= total, countryFallbacks: results.filter(r => r.countryAudit && r.countryAudit.fallback).length,
    // the per-guest list, so HotelOps can show who is in each tile and why (display details and country decision — no e-mail)
    guests: results.map(r => ({ name: String(r && r.name || '').slice(0, 60), conf: String(r && r.conf || ''), status: String(r && r.status || 'unknown'), cat: cat(String(r && r.status || '')), ...countryAudit(r) })),
    statuses: results.reduce((out, r) => {
      const status = String(r && r.status || 'unknown');
      out[status] = (out[status] || 0) + 1;
      return out;
    }, {})
  };
}
function reportNote(report, test) {
  const prefix = test ? 'TEST ONLY — nothing was submitted. ' : '';
  return `${prefix}Finished: ${report.submitted} enrolled · ${report.alreadyMember} already members · ${report.pending} pending · ${report.skipped} skipped · ${report.errors} errors · ${report.processed}/${report.total} processed.${report.countryFallbacks ? ' ' + report.countryFallbacks + ' used UAE country fallback.' : ''}`;
}

// A navigation can make a poll unavailable. Only confirmed worker results may replace the checkpoint.
function enrollmentProgress(total) {
  let results = [], observed = false;
  return {
    read(snapshot) {
      const candidates = [snapshot && snapshot.loop, snapshot && snapshot.state].filter(v => v && Array.isArray(v.results));
      const latest = candidates.sort((a,b) => b.results.length - a.results.length)[0];
      if (latest && latest.results.length >= results.length) { results = latest.results.slice(); observed = true; }
      if (!observed) return {};
      const report = resultReport(results, total);
      return { done: report.processed, report, tally: { enrolled: report.submitted, already: report.alreadyMember,
        skipped: report.skipped + report.pending + report.other, errors: report.errors } };
    },
    results() { return results.slice(); }
  };
}

async function main() {
  // the hotel is optional: without it the HotelOps account's own hotel is used (hotelDb)
  const missing = ['HOTELOPS_EMAIL', 'HOTELOPS_PASS'].filter(k => !String(E[k] || '').trim());
  if (missing.length) fail('Missing secrets: ' + missing.join(', '));
  const FB = await hotelDb();
  ACTIVE_FB = FB;
  const job = await FB.get('enrollJob');
  const rows = consenting(job && job.tsv);
  const test = /^(1|true|yes)$/i.test(String(E.TEST || '')) || !!(job && job.test);
  const portalName = String(job && job.portalName || '').trim().slice(0, 80);
  const checkpoint = enrollmentCheckpoint({patch:FB.patch,test});
  if (!rows.length) fail('No consenting guests with civility and email were found in the enrollment list');
  // never let a guest's name, e-mail or confirmation reach the public GitHub log (whole name AND each part of it)
  sensitiveValues = rows.flatMap(r => [r.name, r.email, r.conf, ...String(r.name || '').split(/\s+/).filter(x => x.length >= 3)])
    .filter(Boolean).sort((a, b) => String(b).length - String(a).length);

  const tag = String(E.TAG || (job && job.tag) || ('accor' + Date.now().toString(36))).slice(0, 40);
  const history = require('./cloud-run-history')({patch:FB.patch,tag,kind:'enrol',run:E.GITHUB_RUN_ID?'https://github.com/ahmed0088/Depature-Tool/actions/runs/'+E.GITHUB_RUN_ID:''});
  ACTIVE_HISTORY = history;
  const live = p => Promise.all([history(p), FB.patch('enrollLive', Object.assign({ at: Date.now(), tag, portalName, con: CON.slice(-120) }, p)).catch(() => {})]);
  await history({state:'run',n:rows.length,done:0,test,note:'Preparing the cloud browser…'});
  const stopRequested = async () => {
    try { const state = await FB.get('enrollLive'); return state && state.tag === tag && (state.control === 'stop' || state.stopRequested === true); }
    catch (_) { return false; }
  };
  const markStopped = async note => {
    tlog('STOP', note);
    await FB.patch('enrollJob', { state: 'stopped', stoppedAt: Date.now() });
    await live({ state: 'stopped', step: 'stopped', note, con: CON.slice(-120) });
  };

  await FB.put('enrollLive', {
    at: Date.now(), started: Date.now(), state: 'run', step: 'open', tag, test, portalName,
    n: rows.length, done: 0, control: 'run', note: 'Preparing the cloud browser…', con: CON.slice(-120)
  });
  say(`${test ? 'TEST ONLY · ' : ''}Enrollment queued for ${rows.length} consenting guest(s).`);
  await live({ step: 'open', note: 'Preparing the cloud browser and opening Accor Loop…' });

  let chromium;
  try { ({ chromium } = require('playwright')); }
  catch (_) { try { ({ chromium } = require('playwright-core')); } catch (_) { fail('Playwright is not installed'); } }
  const executablePath = [E.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && fs.existsSync(p));
  const browser = await chromium.launch(executablePath ? { executablePath, headless: true } : { headless: true });
  // bypassCSP: the portal's security policy must not stop our own worker from starting
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-GB', timezoneId: 'Asia/Dubai', bypassCSP: true });
  let page = await context.newPage();
  // speed: the robot needs the form, not the portal's pictures, fonts or videos
  await context.route('**/*', route => (/^(image|media|font)$/.test(route.request().resourceType()) ? route.abort() : route.continue())).catch(() => {});
  // handlers live in a function so a fresh page (after a blank/closed first load) gets the same ones
  const wire = p => {
    p.on('console', message => {
      const text = message.text();
      // the worker's own lines arrive through its log store (below); here only the page's real errors
      if (message.type() === 'error' && !/^\[\d/.test(text)) tlog('WARN', 'Portal console: ' + text);
    });
    p.on('pageerror', error => {
      const safe = tlog('ERR', 'Browser page error: ' + (error && error.message || error));
      void live({ step: 'browser-error', action: safe, note: safe });
    });
    p.on('requestfailed', request => {
      if (/^(image|media|font)$/.test(request.resourceType())) return; // intentionally blocked above
      let host = 'portal resource';
      try { host = new URL(request.url()).hostname; } catch (_) {}
      const safe = tlog('WARN', `Portal request failed (${host}): ${(request.failure() || {}).errorText || 'unknown'}`);
      void live({ step: 'network', action: safe, note: safe });
    });
    p.on('framenavigated', frame => {
      if (frame === p.mainFrame()) {
        let location = 'portal page';
        try { const u = new URL(frame.url()); location = u.origin + u.pathname; } catch (_) {}
        const safe = tlog('NAV', `Portal page changed: ${location}`);
        void live({ step: 'page', action: safe, note: safe });
      }
    });
    p.on('crash', () => { tlog('WARN', 'Browser page crashed'); });
  };
  wire(page);

  const portalUrl = String((job && job.portalUrl) || E.PORTAL_URL || 'https://secure.guestinternet.com/portal-system/portal/');
  const state = {
    __accor_portal_url: portalUrl,
    __accor_records: pipeRows(rows),
    __accor_enabled: true,
    __accor_test: !!test,
    // the worker's own "test" switch: it picks the title and stops before typing or submitting anything
    __accor_diagnostic_only: !!test,
    __accor_cloud_run: true,
    __accor_stop_signal: false
  };
  // Runs before the portal's own code on EVERY page load (the portal reloads itself, and the worker reloads it
  // after each guest). It stands in for the Chrome extension the worker was written for:
  //  · chrome.storage.local → this page's localStorage (survives the reloads)
  //  · chrome.runtime.sendMessage → 'log' lines go to a log store HotelOps reads; 'freshTab' = open the portal again
  // The job data is seeded only ONCE, so a reload never undoes a Stop or the worker's progress.
  await context.addInitScript(seed => {
    try {
      const P = '__accor_cloud_';
      const read = k => { try { const v = localStorage.getItem(P + k); return v == null ? undefined : JSON.parse(v); } catch (_) { return undefined; } };
      const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (_) {} };
      if (!location.hostname) return;
      if (read('__seeded') !== seed.__accor_records) {
        Object.keys(seed).forEach(k => write(k, seed[k]));
        write('__accor_loop_state', null); write('__accor_logs', { seq: 0, list: [] }); write('__seeded', seed.__accor_records);
      }
      const pick = keys => { const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys || {}); const out = {}; names.forEach(k => { const v = read(k); if (v !== undefined && v !== null) out[k] = v; }); return out; };
      const local = {
        get(keys, cb) { const out = pick(keys); if (typeof cb === 'function') { setTimeout(() => cb(out), 0); return; } return Promise.resolve(out); },
        set(values, cb) { Object.keys(values || {}).forEach(k => write(k, values[k])); if (typeof cb === 'function') { setTimeout(cb, 0); return; } return Promise.resolve(); }
      };
      const runtime = {
        sendMessage(msg) {
          if (!msg) return;
          if (msg.type === 'log' && msg.entry) {
            const box = read('__accor_logs') || { seq: 0, list: [] };
            box.seq = (box.seq || 0) + 1;
            box.list = (box.list || []).concat([{ n: box.seq, level: msg.entry.level, msg: String(msg.entry.msg || '') }]).slice(-200);
            write('__accor_logs', box);
          } else if (msg.type === 'freshTab') {
            setTimeout(() => { location.href = msg.portalUrl || seed.__accor_portal_url; }, 50);
          }
        }
      };
      const prev = window.chrome && typeof window.chrome === 'object' ? window.chrome : {};
      window.chrome = Object.assign({}, prev, { storage: { local }, runtime });
    } catch (_) {}
  }, state);

  // Start the worker in the page. Called after every page load: the worker is written to pick up where it stopped.
  const workerSource = fs.readFileSync(path.join(ROOT, 'scripts', 'accor-loop-content.js'), 'utf8');
  let workerStarts = 0;
  const startWorker = async why => {
    const started = await safePageEvaluate(page, 'worker start', `(() => {
      if (window.__accorWorkerOn) return false;
      if (!/guestinternet\\.com$/.test(location.hostname)) return false;
      window.__accorWorkerOn = true;
      ${workerSource}
      return true;
    })()`, false);
    if (started) {
      workerStarts++;
      tlog('SYS', workerStarts === 1 ? 'Enrollment worker started on the portal.' : `Portal reloaded (${why}); enrollment worker resumed.`);
    }
    return started;
  };
  let pendingStart = null;
  const wireLoad = p => p.on('load', () => {
    clearTimeout(pendingStart);
    pendingStart = setTimeout(() => { startWorker('page reload').catch(() => {}); }, 600);
  });
  wireLoad(page);

  try {
    say('Opening the Accor Loop portal…');
    await live({ step: 'open', note: 'Opening the Accor Loop portal…' });
    // The portal page sometimes blanks or closes within a second of opening (seen 4 Dec 2026). Check once the page
    // has settled; if it is blank or closed, open a fresh page and try again (up to 3 tries) before giving up.
    let opened = false;
    for (let attempt = 1; attempt <= 3 && !opened; attempt++) {
      try { await page.goto(portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }); }
      catch (error) { tlog('WARN', `Portal open attempt ${attempt} failed: ${String(error && error.message || error).split('\n')[0]}`); }
      await new Promise(resolve => setTimeout(resolve, 2500));
      let url = '';
      try { url = page.isClosed() ? '' : page.url(); } catch (_) {}
      opened = !page.isClosed() && /guestinternet\.com/.test(url);
      if (!opened) {
        tlog('WARN', `Portal page was ${page.isClosed() ? 'closed' : 'blank'} after opening (try ${attempt} of 3; Chrome ${browser.version()}).`);
        if (attempt === 3) break;
        try { if (!page.isClosed()) await page.close(); } catch (_) {}
        await new Promise(resolve => setTimeout(resolve, 3000 * attempt));
        page = await context.newPage();
        wire(page);
        wireLoad(page);
      }
    }
    if (!opened) throw new Error('The portal page kept going blank or closing on open (3 tries). The portal may be refusing this cloud browser right now.');
    tlog('SYS', 'Portal opened; launching the enrollment worker.');
    await live({ step: 'enroll', note: 'Portal open. Starting the enrollment worker…' });
    await page.waitForTimeout(700);
    await startWorker('first load');
    say(test ? 'TEST ONLY · checking the portal; nothing will be submitted.' : 'Enrollment worker started; monitoring progress.');
    await live({ step: 'enroll', note: test ? 'Test run: checking portal and selected list. No invitations will be sent.' : 'Worker started. Monitoring each enrollment result…' });

    let done = false;
    const progress = enrollmentProgress(rows.length);
    let seenWorkerLogs = 0;
    let lastFingerprint = '';
    let workerStartedAt = Date.now();
    let lastWorkerEvidence = workerStartedAt;
    let lastProgressAt = 0;
    const deadline = Date.now() + enrollmentBudget(rows.length);
    for (let i = 0; Date.now() < deadline && !done; i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const currentGuest = await safePageEvaluate(page, 'current guest poll', () => {
        try { return JSON.parse(localStorage.getItem('__accor_cloud___accor_current_guest') || 'null'); } catch (_) { return null; }
      }, null);
      const box = await safePageEvaluate(page, 'worker log poll', () => {
        try { return JSON.parse(localStorage.getItem('__accor_cloud___accor_logs') || 'null'); } catch (_) { return null; }
      }, null);
      const fresh = box && Array.isArray(box.list) ? box.list.filter(e => e && e.n > seenWorkerLogs) : [];
      if (fresh.length) {
        let last = '';
        for (const entry of fresh) {
          const msg = String(entry.msg || 'Worker activity');
          const group = entry.level === 'error' ? 'ERR' : entry.level === 'warn' ? 'WARN'
            : /GUEST RESULT/.test(msg) ? 'DONE' : /═════ \[/.test(msg) ? 'GUEST' : /^ {2}(guest: |form has ·|Accor said)/.test(msg) ? 'DATA' : /^ {2}-> |^ {5}\S/.test(msg) ? 'FORM'
            : /clicked submit|SUCCESS URL|result:|enroll (fetch )?response|^ {2}reason:/i.test(msg) ? 'SEND' : 'BOT';
          last = tlog(group, msg);
          // the public GitHub log gets every step too, masked (names / e-mails / long numbers hidden)
          pub(group, msg);
        }
        seenWorkerLogs = fresh[fresh.length - 1].n;
        lastWorkerEvidence = Date.now();
        await live({ step: 'enroll', action: last, note: last });
      }
      // the worker can sit on a page (e.g. reloading); if nothing has started it yet, start it now
      if (workerStarts === 0 && Date.now() - workerStartedAt > 8000) await startWorker('retry');

      if (i % 3 === 0 && await stopRequested()) {
        await safePageEvaluate(page, 'stop signal poll', () => {
          try { localStorage.setItem('__accor_cloud___accor_stop_signal', JSON.stringify(true)); } catch (_) {}
        }, null);
        await markStopped('Stopped by user. The current action was allowed to finish; no more guests will be submitted.');
        return;
      }

      const snapshot = await safePageEvaluate(page, 'worker state poll', () => {
        const read = k => { try { return JSON.parse(localStorage.getItem('__accor_cloud_' + k)); } catch (_) { return null; } };
        return { enabled: read('__accor_enabled'), state: read('__accor_state'), loop: read('__accor_loop_state') };
      }, { enabled: true, state: null, loop: null });
      const fingerprint = JSON.stringify([currentGuest && currentGuest.index, snapshot && snapshot.loop && snapshot.loop.nextIndex, snapshot && snapshot.enabled]);
      if (fingerprint !== lastFingerprint) { lastFingerprint = fingerprint; lastWorkerEvidence = Date.now(); }
      if (Date.now() - lastWorkerEvidence > 120000) {
        throw new Error(workerStarts
          ? 'The enrollment worker stopped moving for 2 minutes (no new step on the portal). The last steps are in the console above.'
          : 'The portal opened, but the enrollment worker could not start on it. The portal page may have changed.');
      }
      progress.read(snapshot);
      done = !!(snapshot && snapshot.enabled === false);
      if (Date.now() - lastProgressAt > 2500) {
        lastProgressAt = Date.now();
        const metrics = progress.read(snapshot);
        const processed = metrics.done || 0;
        const note = currentGuest
          ? `Working on guest ${currentGuest.index || '?'} of ${currentGuest.total || rows.length}. Results are recorded as each guest finishes.`
          : `Enrollment worker running · ${processed} of ${rows.length} processed.`;
        if (metrics.report) {
          ACTIVE_REPORT = metrics.report;
          await checkpoint(progress.results()).catch(() => { tlog('WARN', 'Could not checkpoint the latest completed results; they remain in the browser and will be saved again.'); });
        }
        // Missing context is not zero progress. Omit unknown fields instead of deleting the live tally/report.
        await live(Object.assign({ step: workerStarts ? 'enroll' : 'worker', ...(currentGuest ? {current:currentGuest} : {}), worker: workerStarts > 0, action: note, note }, metrics));
      }
    }

    if (!done) throw new Error('Timed out waiting for the enrollment worker to finish; the run is not marked complete.');
    const result = await safePageEvaluate(page, 'final result poll', () => {
      try { return JSON.parse(localStorage.getItem('__accor_cloud___accor_loop_state') || '{}'); } catch (_) { return {}; }
    }, {});
    progress.read({loop:result});
    const results = progress.results();
    const report = resultReport(results, rows.length);
    const today = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
    const patch = {};
    results.forEach(r => {
      if (r && /@/.test(r.email || '')) {
        patch[key(r.email)] = {
          email: String(r.email).toLowerCase(), status: String(r.status || 'unknown'), date: today,
          name: String(r.name || ''), conf: String(r.conf || ''), ...countryAudit(r)
        };
      }
    });
    if (!test && Object.keys(patch).length) await FB.patch('enrollLog', patch);
    const note = reportNote(report, test);
    tlog('SAVE', `${report.submitted} enrolled · ${report.alreadyMember} already members · ${report.pending} pending · ${report.skipped} skipped · ${report.errors} errors.`);
    if (report.statuses && Object.keys(report.statuses).length) {
      for (const [status, count] of Object.entries(report.statuses)) pub('REPORT', tlog('REPORT', `${count} · ${status}`));
    }
    await FB.patch('enrollJob', { state: report.complete ? 'done' : 'partial', doneAt: Date.now(), resultSummary: report });
    say(note);
    await live({
      state: report.complete ? 'done' : 'error', step: report.complete ? 'done' : 'partial',
      done: report.processed, n: rows.length, note, action: note, report, current: null,
      tally: { enrolled: report.submitted, already: report.alreadyMember, skipped: report.skipped + report.pending + report.other, errors: report.errors },
      con: CON.slice(-120)
    });
  } finally {
    await browser.close().catch(() => {});
  }
}

if (require.main === module) main().catch(async error => {
  const message = 'Stopped: ' + (error && error.stack || error && error.message || error);
  await publishError(message);
  fail(message);
});
module.exports = { consenting, pipeRows, resultReport, reportNote, enrollmentBudget, tokenSession, enrollmentCheckpoint, enrollmentProgress, hotelDb };
