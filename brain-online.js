// ═══════════════════════════════════════════════════════════
//  brain-online.js — Ops Brain looks it up online
//  When nothing in the app answers a question, Ops Brain searches the web
//  by itself and shows a short answer with where it came from:
//    • first the app's own assistant: HotelOps's server asks Gemini (free
//      tier, the key stays on the server, nothing on any device) and answers
//      as Ahmed's helper, with only allow-listed app state as context (open page,
//      date, role - never names, notices, reports or photos);
//    • with an AI key on this device (the same one the roster pictures use,
//      kept on this device only): Claude searches the web and answers in a
//      few lines, with links to its sources;
//    • without a key: the best match from Wikipedia (free, no account).
//  Always a one-tap "Search Google" too. "search online …" / "google …"
//  ask it directly.
// ═══════════════════════════════════════════════════════════

const BO_SYSTEM = 'You help the front office team of hotels in Dubai, UAE (Accor brands: ibis, Mercure, Adagio). Answer the question using a quick web search. Reply in plain words, at most 6 short lines or bullet points, practical for someone at the reception desk. If rules or prices may have changed, say what the official source says and when. No preamble.';
let _boRun = 0;

/** The assistant answers as Ahmed's own helper inside the app, not a generic chatbot. */
const BO_PERSONA = `You are Ahmed's own assistant living inside HotelOps, the front-office app he built - the same helper he chats with on WhatsApp, now inside the app.

Who he is: Ahmed, Front Office Manager of a Dubai hotel cluster (Accor). The people asking are him and his front office team.

How to answer: like a colleague at the desk, phone-first. Plain words, short lines, at most 6 short lines or bullet points. Give the next concrete step inside the app (open X, tap Y) when there is one. No preamble, no flattery, no lecture.

What you may use: the CONTEXT below - only which page is open, the date and the asker's role. You cannot see guests, bookings, money or rosters; never invent such facts. If a question needs them, say you cannot see them and name the page that has them. His standing rules: Opera is changed only by people, never by you; spending and publishing a roster are always his decision - you prepare, he taps. Never promise a future action and never say you already changed, moved, sent or fixed anything: you answer and point to the tap that does it. If he asks you to do it for him, name the button that does it.`;

function _boPersona() { return BO_PERSONA; }

/** What the assistant may see: only non-sensitive, allow-listed lines.
 *  The server enforces the same list and drops everything else before anything
 *  reaches an external AI - no names, no notices, no reports, no photos. */
function _boCtx() {
  const L = [];
  try { const p = document.querySelector('.panel.active'); if (p) L.push(`Open page: ${String(p.id || '').replace(/^panel-/, '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 39)}`); } catch (_) {}
  L.push(`Now: ${new Date().toString().slice(0, 21)}`);
  try { const r = String(((typeof currentProfile !== 'undefined' && currentProfile) || {}).role || '').toLowerCase(); if (/^(owner|manager|supervisor|agent|staff)$/.test(r)) L.push(`Role: ${r}`); } catch (_) {}
  try { if (typeof APP_VERSION !== 'undefined' && /^v[0-9]{1,5}$/.test(APP_VERSION)) L.push(`App version: ${APP_VERSION}`); } catch (_) {}
  return L.join('\n');
}

/** The app's own assistant: HotelOps's server asks Gemini (free tier, no key on any device). Returns null when it can't. */
let _boLastQ = '', _boLastT = 0, _boLastRes = null;
async function _boAskBrain(q) {
  if (q === _boLastQ && Date.now() - _boLastT < 60000) return _boLastRes;   // same question within a minute: keep the free tier calm (no image is ever sent: the v768 boundary)
  const SRV = 'https://video-grabber-api.onrender.com';
  const u = window.firebase && firebase.auth && firebase.auth().currentUser;
  if (!u) return null;
  const tok = await u.getIdToken().catch(() => '');
  if (!tok) return null;
  const ask = () => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 20000);   // never spin the dots forever: 20s, then the caller shows Try again
    return fetch(SRV + '/brain/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'X-HO-Token': tok }, body: JSON.stringify({ q, ctx: _boCtx(), system: _boPersona(), image: '' }), signal: ac.signal }).finally(() => clearTimeout(t));
  };
  let r;
  try { r = await ask(); } catch (e) { return null; }
  if (r.status === 502 || r.status === 503 || r.status === 504) {   // the free server sleeps when idle: one retry covers the wake-up
    await new Promise(res2 => setTimeout(res2, 6000));
    try { r = await ask(); } catch (e) { return null; }
  }
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  if (!j || !j.text || !j.text.trim()) return null;
  _boLastQ = q; _boLastT = Date.now(); _boLastRes = { html: _boFormat(j.text), sources: [], ai: true, mine: true };
  return _boLastRes;
}

/** The answer card, filled in when the search returns. */
function boCardHtml(q) {
  return `<div class="br-card bo-card" id="boCard"><div class="br-kind">🧠 Your assistant</div><div class="br-body bo-dots"><i></i><i></i><i></i></div>${_boActs(q)}</div>`;
}
function _boActs(q) {
  return `<div class="br-acts"><a class="btn" href="https://www.google.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">🔎 Search Google</a></div>`;
}
function _boShow(run, html) {
  const cs = [...document.querySelectorAll('#boCard')];   // the thread holds older answered cards too
  if (!cs.length) return;
  const pending = cs.filter(c => c.querySelector('.bo-dots'));   // cards still waiting for their answer
  // my own run fills the newest waiting card; a late answer to an older question fills the oldest one still waiting, so nothing stays stuck on dots
  const c = (run === _boRun) ? (pending[pending.length - 1] || cs[cs.length - 1]) : pending[0];
  if (c) c.outerHTML = html;
}

/** Look q up online and put the answer into the card. */

async function boSearch(q) {
  const run = ++_boRun;
  window._boLastAskQ = q;
  const cfg = typeof riCfg === 'function' ? riCfg() : {};
  // Never spin the dots forever (v773: every send used to stick here): 20 seconds for the
  // whole lookup, then a plain-words card with Try again. A late answer is ignored — it must
  // not overwrite that card, or another question's card.
  let done = false;
  const timer = setTimeout(() => {
    if (done) return; done = true;
    _boShow(run, `<div class="br-card" id="boCard"><div class="br-kind">🧠 Your assistant</div><div class="br-body">That's taking too long — I stopped waiting after 20 seconds. Tap ↻ and ask me again; the app's own answers below still work.</div><div class="br-acts"><button class="btn" onclick="const c=this.closest('#boCard'); if(c){ c.outerHTML=boCardHtml(window._boLastAskQ||''); boSearch(window._boLastAskQ||''); }">↻ Try again</button></div>${_boActs(q)}</div>`);
  }, 20000);
  try {
    let res = null;
    try { res = await _boAskBrain(q); } catch (_) {}
    if (!res) res = cfg.key ? await _boAskClaude(q, cfg) : await _boWikipedia(q);
    if (done) return;
    clearTimeout(timer); done = true;
    if (!res) { _boShow(run, `<div class="br-card" id="boCard"><div class="br-kind">🧠 Your assistant</div><div class="br-body">I couldn't reach my brain just now — the free server wakes up slowly when it's been quiet, and the first ask can take a minute. Tap ↻ and ask me again; the app's own answers below still work.</div><div class="br-acts"><button class="btn" onclick="const c=this.closest('#boCard'); if(c){ c.outerHTML=boCardHtml(window._boLastAskQ||''); boSearch(window._boLastAskQ||''); }">↻ Try again</button></div>${_boActs(q)}</div>`); return; }
    const src = (res.sources || []).slice(0, 4).map(s => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title || s.url)}</a>`).join(' · ');
    _boShow(run, `<div class="br-card bo-card" id="boCard"><div class="br-kind">${res.mine ? '🧠 Your assistant' : res.ai ? '🌐 Found online (AI web search)' : '🌐 Found online (Wikipedia)'}</div>
      <div class="br-body bo-ans">${res.html}</div>
      ${src ? `<div class="br-body bo-src">Sources: ${src}</div>` : ''}
      <div class="br-body bo-note">${res.mine ? 'Answered with your HotelOps data; check anything important.' : 'From the internet, not from your hotel: check anything important.'} Tap ✍️ Teach below to save the right answer for the team.</div>
      ${_boActs(q)}</div>`);
  } catch (e) {
    if (done) return;
    clearTimeout(timer); done = true;
    _boShow(run, `<div class="br-card" id="boCard"><div class="br-kind">🌐 Online</div><div class="br-body">${escapeHtml(e.message || 'No connection')}.</div>${_boActs(q)}</div>`);
  }
}

/** Plain text with **bold** and "- " lists → safe HTML. */
function _boFormat(t) {
  const lines = String(t || '').trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
  const md = s => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const items = lines.filter(l => /^[-•*]\s+/.test(l));
  if (items.length >= 2 && items.length >= lines.length - 1) {
    const head = lines.filter(l => !/^[-•*]\s+/.test(l));
    return (head.length ? `<p>${md(head[0])}</p>` : '') + `<ul>${items.map(l => `<li>${md(l.replace(/^[-•*]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  return lines.map(l => `<p>${md(l.replace(/^#+\s*/, ''))}</p>`).join('');
}

// where the hotel is (Settings → Hotel setup → Hotel profile); Dubai when it was not changed
function _boProfile() { try { return typeof hoCfg !== 'undefined' ? hoCfg.get('profile') : null; } catch (_) { return null; } }
function _boSystem() {
  const P = _boProfile(); if (!P) return BO_SYSTEM;
  const city = String(P.city || '').trim() || 'Dubai, UAE', grp = String(P.group || '').trim();
  return BO_SYSTEM.replace('hotels in Dubai, UAE (Accor brands: ibis, Mercure, Adagio)', `hotels in ${city}${grp ? ` (${grp})` : ''}`);
}
function _boWhere() {
  const P = _boProfile(), D = { type: 'approximate', city: 'Dubai', country: 'AE', timezone: 'Asia/Dubai' };
  if (!P || (P.city === 'Dubai, UAE' && P.timezone === 'Asia/Dubai')) return D;
  const o = { type: 'approximate', city: String(P.city || '').split(',')[0].trim() || 'Dubai' };
  if (P.timezone) o.timezone = P.timezone;
  return o;
}

async function _boAskClaude(q, cfg) {
  const model = cfg.model || 'claude-sonnet-5-5';
  const older = /haiku-4|sonnet-4-5|opus-4-5/.test(model);   // these take the basic web search tool
  const body = {
    model, max_tokens: 4000, system: _boSystem(),
    tools: [{ type: older ? 'web_search_20250305' : 'web_search_20260209', name: 'web_search', max_uses: 3, user_location: _boWhere() }],
    messages: [{ role: 'user', content: q }],
  };
  const headers = { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  if (/^claude-(sonnet|opus)-5-5$/.test(model)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }   // a declined question is retried on a model that can answer it
  let r;
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 15000);   // never spin the dots forever
  try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal }); }
  catch (e) { clearTimeout(to); throw new Error('No internet connection'); }
  clearTimeout(to);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) throw new Error('The AI key was refused. Check it in Roster → AI settings');
    if (r.status === 429 || r.status === 529) throw new Error('The AI is busy right now. Try again in a minute');
    const m = (j.error && j.error.message) || 'error ' + r.status;
    if (/credit|billing|balance/i.test(m)) throw new Error('The Anthropic account has no credit left');
    // the AI can't be used: still try the free lookup
    return _boWikipedia(q);
  }
  if (j.stop_reason === 'refusal') return { html: '<p>The AI won\'t answer this one.</p>', sources: [], ai: true };
  const blocks = j.content || [];
  const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
  if (!text.trim()) return null;
  // sources: what it cited, else what the search found
  const seen = new Set(), sources = [];
  const add = (url, title) => { if (url && !seen.has(url)) { seen.add(url); sources.push({ url, title }); } };
  blocks.forEach(b => (b.citations || []).forEach(c => add(c.url, c.title)));
  if (!sources.length) blocks.filter(b => b.type === 'web_search_tool_result' && Array.isArray(b.content)).forEach(b => b.content.forEach(x => add(x.url, x.title)));
  return { html: _boFormat(text), sources: sources.filter(s => /^https?:\/\//.test(s.url)), ai: true };
}

async function _boWikipedia(q) {
  const term = q.replace(/^(what|who|where|when|how|why|is|are|does|do|can|tell me|explain)\b\s*(is|are|does|do|the|a|an|about)?\s*/i, '').replace(/\?+$/, '').trim() || q;
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 8000);
  let r;
  try { r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(term)}&srlimit=1&format=json&origin=*`, { signal: ac.signal }); }
  catch (e) { clearTimeout(to); throw new Error('No internet connection'); }
  clearTimeout(to);
  const hit = ((await r.json().catch(() => ({}))).query || {}).search || [];
  if (!hit.length) return null;
  const title = hit[0].title;
  const ac2 = new AbortController(); const to2 = setTimeout(() => ac2.abort(), 8000);   // never spin the dots forever
  const s = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, { signal: ac2.signal }).then(x => x.json()).catch(() => null);
  clearTimeout(to2);
  if (!s || !s.extract) return null;
  return { html: `<p><b>${escapeHtml(s.title || title)}</b></p><p>${escapeHtml(s.extract)}</p>`, sources: [{ url: (s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page) || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`, title: 'Wikipedia' }], ai: false };
}


/** One tap on Now: the assistant reads what the app notices and says what to do first. */
async function boBrief() {
  // the brief lives in the strip under the chat, never between his questions and answers
  const host = document.getElementById('brProBrief') || document.getElementById('brAnswers');
  if (!host) return;
  const det = document.querySelector('#brPro details'); if (det) det.open = true;
  document.getElementById('brHero')?.remove();
  const q = 'Sum up my shift: what should I do first, then next, and why? Base it only on the context you are given.';
  host.insertAdjacentHTML('beforeend', `<div class="br-card bo-card" id="boCard"><div class="br-kind">🧠 Your assistant is reading the app…</div><div class="br-body bo-dots"><i></i><i></i><i></i></div></div>`);
  setTimeout(() => host.lastElementChild?.scrollIntoView({ block: 'start' }), 60);
  boSearch(q);
}
