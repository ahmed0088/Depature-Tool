// ═══════════════════════════════════════════════════════════
//  home.js — Home dashboard
//  One screen at the start of a shift: what is open on every page,
//  each tile one tap from the page that fixes it. Reads the data the
//  other pages already hold; nothing here is stored separately.
// ═══════════════════════════════════════════════════════════

function _homeSafe(fn, fallback) { try { return fn(); } catch (_) { return fallback; } }

function homeTiles() {
  const tiles = [];
  const add = t => tiles.push(t);

  // Departures
  _homeSafe(() => {
    if (typeof depRooms === 'undefined' || !depRooms.length) {
      add({ panel: 'departures', icon: '🚪', title: 'Departures', big: '—', sub: 'Load today\'s Opera departures', tone: 'idle' });
      return;
    }
    const c = typeof depCounts === 'function' ? depCounts() : {};
    const open = (c.due || 0) + (c.late || 0) + (c.na || 0) + (c.dnd || 0);   // = the To do chip on the board
    const out = depRooms.filter(r => r.status === 'out').length;
    add({ panel: 'departures', icon: '🚪', title: 'Departures', big: open, sub: `${open ? 'still to check out' : c.sync_pending ? 'no current departures' : 'all handled'} · ${out}/${depRooms.length} out${c.sync_pending ? ` · ${c.sync_pending} check Opera` : ''}${c.late ? ` · ${c.late} late` : ''}`, tone: c.late ? 'bad' : open || c.sync_pending ? 'warn' : 'ok' });
  });

  // Arrivals
  _homeSafe(() => {
    if (typeof arrGuests === 'undefined' || !arrGuests.length) {
      add({ panel: 'arrivals', icon: '🛎️', title: 'Arrivals', big: '—', sub: 'Load today\'s Opera arrivals', tone: 'idle' });
      return;
    }
    const noEmail = arrGuests.filter(g => !g.email || !String(g.email).includes('@')).length;
    const noNat = arrGuests.filter(g => !g.nat).length;
    add({ panel: 'arrivals', icon: '🛎️', title: 'Arrivals', big: arrGuests.length, sub: `${noEmail} without email · ${noNat} without nationality`, tone: (noEmail || noNat) ? 'warn' : 'ok' });
  });

  // Purpose of Stay
  _homeSafe(() => {
    if (typeof purposeGuests === 'undefined' || !purposeGuests.length) {
      add({ panel: 'purpose', icon: '📋', title: 'Purpose of Stay', big: '—', sub: 'Sync from Arrivals to start', tone: 'idle' });
      return;
    }
    const noEmail = purposeGuests.filter(g => !g.email || !String(g.email).includes('@')).length;
    const noOrigin = purposeGuests.filter(g => !g.originOfTravel).length;
    const todo = noEmail + noOrigin;
    add({ panel: 'purpose', icon: '📋', title: 'Purpose of Stay', big: todo, sub: `${noEmail} missing email · ${noOrigin} missing origin`, tone: todo ? 'warn' : 'ok' });
  });

  // DTCM Recon
  _homeSafe(() => {
    if (typeof dtcRecon === 'undefined' || !dtcRecon) {
      add({ panel: 'dtcm', icon: '🏦', title: 'DTCM Recon', big: '—', sub: 'Not run yet', tone: 'idle' });
      return;
    }
    const n = (dtcRecon.actions || []).length;
    const done = typeof dtcOpenCount === 'function' ? n - dtcOpenCount() : typeof dtcDone !== 'undefined' ? [...dtcDone].length : 0;
    const me = dtcRecon.gap && dtcRecon.gap.monthEnd;
    add({ panel: 'dtcm', icon: '🏦', title: 'DTCM Recon', big: Math.max(0, n - done),
      sub: `items open of ${n}${me ? ` · month-end ${me.equal ? 'tallies' : 'does NOT tally'}` : ''}`, tone: n - done > 0 ? 'warn' : 'ok' });
  });

  // Package Audit
  _homeSafe(() => {
    if (typeof pkgResults === 'undefined' || !pkgResults.length) {
      add({ panel: 'package-audit', icon: '🎁', title: 'Package Audit', big: '—', sub: 'Not run yet', tone: 'idle' });
      return;
    }
    const live = pkgResults.filter(r => !r.pinSkip);
    const n = live.filter(r => r.verdict === 'deny' || r.verdict === 'review' || (r.verdict === 'credit' && !r.alreadyComplete)).length;
    add({ panel: 'package-audit', icon: '🎁', title: 'Package Audit', big: n, sub: n ? 'charges need action' : 'nothing to fix', tone: n ? 'warn' : 'ok' });
  });

  // Night checklist
  _homeSafe(() => {
    if (typeof CL_STEPS === 'undefined' || typeof clState === 'undefined') return;
    const active = CL_STEPS.filter(s => !clState.skipped.has(s.id));
    const done = active.filter(s => clState.done.has(s.id)).length;
    const pct = active.length ? Math.round(done / active.length * 100) : 0;
    add({ panel: 'checklist', icon: '✅', title: 'Night Checklist', big: pct + '%', sub: `${done} of ${active.length} steps`, tone: pct === 100 ? 'ok' : done ? 'warn' : 'idle', pct });
  });

  // Shift tasks
  _homeSafe(() => {
    if (typeof SHIFTS === 'undefined') return;
    const key = typeof hoShiftNow === 'function' ? hoShiftNow().key : 'morning';
    const sh = SHIFTS[key];
    if (!sh) return;
    const c = typeof stCount === 'function' ? stCount(key) : { done: sh.done.length, total: sh.tasks.length };
    const pct = c.total ? Math.round(c.done / c.total * 100) : 0;
    add({ panel: 'shifts', icon: '⏰', title: 'Shift Tasks', big: `${c.done}/${c.total}`, sub: sh.label || key, tone: pct === 100 ? 'ok' : 'warn', pct });
  });

  // ALL enrollment
  _homeSafe(() => {
    if (typeof gpLog === 'undefined') return;
    const m = (typeof hoLocalISO === 'function' ? hoLocalISO() : new Date().toISOString()).slice(0, 7);
    const sent = Object.values(gpLog).filter(x => x.status === 'submitted' && String(x.date || '').startsWith(m)).length;
    add({ panel: 'pipeline', icon: '💎', title: 'Guest enrolment', big: sent, sub: 'invitations sent this month', tone: 'idle' });
  });

  // Wake-up calls today
  _homeSafe(() => {
    if (typeof bxWakes === 'undefined') return;
    const now = Date.now(), day = new Date(); day.setHours(0, 0, 0, 0);
    const L = Object.values(bxWakes || {}).filter(w => w && w.at >= day.getTime() && w.at < day.getTime() + 864e5);
    if (!L.length) return;
    const open = L.filter(w => !w.done).sort((a, b) => a.at - b.at), late = open.filter(w => w.at < now);
    add({ panel: 'wakeups', icon: '⏰', title: 'Wake-up calls', big: open.length, sub: late.length ? `${late.length} not called yet!` : open.length ? `next ${open[0].time} · room ${open[0].room}` : `all ${L.length} done today`, tone: late.length ? 'bad' : open.length ? 'warn' : 'ok' });
  });

  // Roster builder: next week, holidays to answer, meetings coming up, who needs care
  _homeSafe(() => {
    if (typeof roCanEdit !== 'function' || !roCanEdit() || typeof rbDrafts === 'undefined' || !Object.keys(roStaff || {}).length) return;
    const next = roAdd(roMonday(new Date()), 7), posted = typeof rtIsPublished === 'function' && rtIsPublished(next), drafted = !!(rbDrafts[next] && Object.keys(rbDrafts[next].cells || {}).length);
    const bits = [];
    const hol = typeof hdPending === 'function' ? hdPending() : [];
    if (hol.length) bits.push(`🎉 ${hol[0].name}: add the PH?`);
    const t = roToday(), tm = roAdd(t, 1), ev = typeof evList === 'function' ? evList().filter(e => evDays(e).some(d => d === t || d === tm)) : [];
    if (ev.length) bits.push(`📅 ${ev.length} meeting${ev.length > 1 ? 's' : ''} today/tomorrow`);
    const care = typeof rhAll === 'function' ? Object.values(rhAll()).filter(H => !H.none && H.score < 50).length : 0;
    if (care) bits.push(`💚 ${care} need${care === 1 ? 's' : ''} care`);
    const wd = new Date().getDay(), soon = wd === 0 || wd >= 4;
    add({ panel: 'roster-build', icon: '🧩', title: 'Roster builder', big: posted ? '✓' : drafted ? 'Draft' : '—', sub: [posted ? 'next week posted' : drafted ? 'next week built, not posted' : 'next week not built yet'].concat(bits).join(' · '), tone: !posted && soon ? 'warn' : hol.length || care ? 'warn' : posted ? 'ok' : 'idle' });
  });

  // Rate Shop: today against the market
  _homeSafe(() => {
    if (typeof rkHotels !== 'function' || (typeof hoPanelAllowed === 'function' && !hoPanelAllowed('rates'))) return;
    const d = roToday(), rows = rkHotels().map(h => ({ h, M: rkMarket(h, d) })).filter(x => x.M.diff != null);
    if (!rows.length) return;
    const avg = rows.reduce((a, x) => a + x.M.diff, 0) / rows.length, pct = v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
    add({ panel: 'rates', icon: '💲', title: 'Rates vs market', big: pct(avg), sub: rows.map(x => `${x.h.name.split(' ')[0]} ${pct(x.M.diff)}`).join(' · '), tone: Math.abs(avg) <= 0.05 ? 'ok' : 'warn' });
  });

  // 📡 Opera reader (opera-bridge.js): linked or not, last read, open bills, rooms checked out today. Hidden without the reader.
  _homeSafe(() => { const t = homeOperaTile(); if (t) add(t); });

  // Roster: your next shift
  _homeSafe(() => { if (typeof roHomeTile === 'function') { const t = roHomeTile(); if (t) add(t); } });

  return tiles;
}

/** the 📡 Opera tile: read only, and no work beyond "linked?" when Opera wasn't read today; null without the reader */
function homeOperaTile() {
  if (typeof hoOpera === 'undefined' || !hoOpera || typeof hoOpera.fresh !== 'function') return null;
  const link = _homeSafe(() => hoOpera.linked(), false) ? '🟢 linked' : '⚪ not linked';
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const tile = { panel: 'opera', go: 'hoOpera.openPage()', icon: '📡', title: 'Opera' };
  if (!hoOpera.fresh(null, Math.max(1, (Date.now() - day.getTime()) / 60000))) return Object.assign(tile, { big: '—', sub: `${link} · not read today`, tone: 'idle' });
  const L = hoOpera.last(), at = L && L.at ? new Date(L.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';
  const bills = hoOpera.openBalances() || [], sum = bills.reduce((a, f) => a + (+f.balance || 0), 0);
  const t = typeof hoLocalISO === 'function' ? hoLocalISO() : new Date().toISOString().slice(0, 10), rk = r => String(r == null ? '' : r).trim().toUpperCase().replace(/^0+(?=\d)/, '');
  const out = new Set();
  (hoOpera.rows() || []).forEach(r => { if (r.room && r.status === 'checked_out' && (!r.departure || r.departure === t)) out.add(rk(r.room)); });
  (hoOpera.folios() || []).forEach(f => { if (f.room && f.status === 'checked_out') out.add(rk(f.room)); });
  const aed = 'AED ' + sum.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return Object.assign(tile, { big: bills.length, sub: `${bills.length === 1 ? 'open bill' : 'open bills'}${bills.length ? ' · ' + aed : ''} · ${out.size} checked out · ${link} · read ${at}`, tone: bills.length ? 'warn' : 'ok' });
}

/** tiles in the order you chose; the ones you never placed keep their own order, after them */
function homeTileSort(tiles, order) {
  if (!Array.isArray(order) || !order.length) return tiles;
  const at = t => { const k = order.indexOf(t.panel); return k < 0 ? order.length : k; };
  return tiles.map((t, i) => [t, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(x => x[0]);
}

function homeGreeting() {
  const h = new Date().getHours();
  const sk = typeof hoShiftNow === 'function' ? hoShiftNow().key : (h >= 23 || h < 7 ? 'night' : h < 15 ? 'morning' : 'afternoon');
  const own = typeof hoCfg !== 'undefined' ? hoCfg.shiftLabel(sk) : '';   // the hotel's own shift names (Settings → Hotel setup → Shifts)
  const shift = own ? own + ' shift' : sk === 'night' ? 'Night shift' : sk === 'morning' ? 'Morning shift' : 'Afternoon shift';
  const hi = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';   // 00:00–04:59 is still the night shift's evening, not "morning"
  const name = (typeof hoPref === 'function' && !hoPref('greetName')) ? '' : (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.name) ? currentProfile.name.split(' ')[0] : '';
  return { hi: `${hi}${name ? ', ' + name : ''}`, shift };
}

// This display-only week strip follows the hotel's Dubai date.
function paintVioletDesk(now = new Date()) {
  const box = document.getElementById('violetDeskSide');
  if (!box) return;
  box.hidden = document.documentElement.dataset.skin !== 'violet-desk';
  if (box.hidden) return;
  const parts = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Dubai',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now);
  const get = key => Number(parts.find(x=>x.type===key)?.value);
  const today = new Date(Date.UTC(get('year'),get('month')-1,get('day')));
  const monday = new Date(today); monday.setUTCDate(today.getUTCDate() - (today.getUTCDay()+6)%7);
  box.querySelector('#vdMonth').textContent = new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',month:'long',year:'numeric'}).format(today);
  const short = new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',weekday:'short'});
  const full = new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',dateStyle:'full'});
  box.querySelector('#vdWeek').replaceChildren(...Array.from({length:7}, (_,i)=>{
    const d=new Date(monday); d.setUTCDate(d.getUTCDate()+i);
    const el=document.createElement('div'); el.className='vd-day'; el.title=full.format(d);
    if (+d===+today) el.setAttribute('aria-current','date');
    const label=document.createElement('span'); label.textContent=short.format(d);
    const n=document.createElement('strong'); n.textContent=d.getUTCDate(); el.append(label,n); return el;
  }));
  if (typeof hoRefreshRelatedPanels === 'function') hoRefreshRelatedPanels(box);
  const shortcuts=box.querySelector('.vd-links');
  shortcuts.closest('section').hidden=shortcuts.hidden || !(typeof currentProfile!=='undefined' && currentProfile?.active);
}

// ── Shift First (optional appearance) ──
//  The same Home data, ordered by what needs doing first: the boards that
//  currently need attention lead the page, each row one tap from the page
//  that fixes it. Nothing here is stored or fetched separately.
function _shiftFirstTiles() {
  const hiddenT = typeof hoPref === 'function' ? new Set(hoPref('hiddenTiles') || []) : new Set();
  const order = typeof hoPref === 'function' ? (hoPref('tileOrder') || []) : [];
  return _homeSafe(() => homeTileSort(homeTiles().filter(t => !hiddenT.has(t.panel)), order), []);
}

function paintShiftFirst(tiles) {
  const root = document.getElementById('shiftFirstHome');
  if (!root) return;
  const on = document.documentElement.dataset.skin === 'shift-first';
  root.hidden = !on;
  const fold = document.getElementById('homeBoardsFold');
  if (fold) { if (on) fold.open = true; const sum = fold.querySelector('summary'); if (sum) sum.tabIndex = on ? 0 : -1; }
  const hero = document.getElementById('sfHeroBtn');
  if (hero) hero.hidden = true;
  if (!on) return;
  const list = Array.isArray(tiles) ? tiles : _shiftFirstTiles();
  const attn = list.filter(t => t.tone === 'bad' || t.tone === 'warn');
  const qList = document.getElementById('sfQueueList');
  qList.replaceChildren();
  if (!attn.length) {
    const p = document.createElement('p');
    p.className = 'sf-clear';
    p.textContent = 'Nothing needs attention right now. The boards below update as you work.';
    qList.append(p);
  }
  for (const t of attn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sf-row ' + t.tone;
    b.setAttribute('onclick', t.go || `showPanel('${t.panel}')`);
    const main = document.createElement('span'); main.className = 'sf-row-main';
    const name = document.createElement('b'); name.textContent = t.title;
    const sub = document.createElement('small'); sub.textContent = `${t.big} · ${t.sub}`;
    main.append(name, sub);
    const arrow = document.createElement('span'); arrow.className = 'sf-row-arrow'; arrow.textContent = '›'; arrow.setAttribute('aria-hidden', 'true');
    b.append(main, arrow);
    qList.append(b);
  }
  const badge = document.getElementById('sfQueueCount');
  badge.hidden = !attn.length;
  badge.textContent = attn.length ? `${attn.length} open` : '';
  if (hero && attn.length) hero.hidden = false;
  const metrics = document.getElementById('sfMetrics');
  metrics.replaceChildren();
  for (const panel of ['arrivals', 'departures', 'shifts']) {
    const t = list.find(x => x.panel === panel);
    const card = document.createElement('div'); card.className = 'sf-metric';
    const label = document.createElement('span'); label.textContent = t ? t.title : panel;
    const big = document.createElement('b'); big.textContent = t ? String(t.big) : '—';
    const sub = document.createElement('small'); sub.textContent = t ? t.sub : 'Not loaded yet';
    card.append(label, big, sub);
    metrics.append(card);
  }
}

// The one filled action on a Shift First home: bring the queue into view.
function sfFocusQueue() {
  const q = document.getElementById('sfQueueTitle');
  if (!q) return;
  q.tabIndex = -1;
  q.scrollIntoView({ block: 'start' });
  q.focus({ preventScroll: true });
}

// ── Glass Desk (optional appearance) ──
//  The warm frosted look: a coral shift hero with the real departure progress
//  ring, a Dubai week strip, and KPI cards mirroring the boards. Same Home
//  data as the tiles below; anything not loaded stays hidden, never invented.
function paintGlassDesk(tiles, now = new Date()) {
  const root = document.getElementById('glassDeskHome');
  if (!root) return;
  const on = document.documentElement.dataset.skin === 'glass-desk';
  root.hidden = !on;
  if (!on) return;
  const list = Array.isArray(tiles) ? tiles : _shiftFirstTiles();
  const g = homeGreeting();
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const get = key => Number(parts.find(x => x.type === key)?.value);
  const today = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  document.getElementById('gdKick').textContent = `${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(today)} · ${g.shift}`.toUpperCase();
  const attn = list.filter(t => t.tone === 'bad' || t.tone === 'warn');
  document.getElementById('gdHeroTitle').textContent = attn.length
    ? `${attn.length} ${attn.length === 1 ? 'board needs' : 'boards need'} attention`
    : 'Nothing needs attention';
  document.getElementById('gdHeroSub').textContent = attn.length
    ? `${attn.slice(0, 3).map(t => t.title).join(', ')}${attn.length > 3 ? '…' : ''} — tap a card below or open the board.`
    : 'The boards below update as you and your colleagues work.';
  // Departure progress ring: real counts, hidden until today's departures load.
  const ring = document.getElementById('gdRing');
  const dep = _homeSafe(() => {
    if (typeof depRooms === 'undefined' || !depRooms.length) return null;
    const out = depRooms.filter(r => r.status === 'out').length;
    const c = typeof depCounts === 'function' ? depCounts() : {};
    return { out, total: depRooms.length, late: c.late || 0, pct: Math.round(out / depRooms.length * 100) };
  }, null);
  ring.hidden = !dep;
  if (dep) {
    ring.style.background = `conic-gradient(#fff 0 ${dep.pct}%, rgba(255,255,255,.28) ${dep.pct}% 100%)`;
    document.getElementById('gdRingPct').textContent = dep.pct + '%';
  }
  const noNat = _homeSafe(() => (typeof arrGuests === 'undefined' || !arrGuests.length) ? null : arrGuests.filter(x => !x.nat).length, null);
  const stats = [
    dep ? [`${dep.out}/${dep.total}`, 'checked out'] : null,
    dep && dep.late ? [String(dep.late), 'late check-outs'] : null,
    noNat ? [String(noNat), 'arrivals missing nationality'] : null,
  ].filter(Boolean).slice(0, 3);
  stats.forEach((st, i) => {
    const el = document.getElementById('gdStat' + (i + 1));
    el.hidden = false;
    el.querySelector('b').textContent = st[0];
    el.querySelector('small').textContent = st[1];
  });
  for (let i = stats.length; i < 3; i++) document.getElementById('gdStat' + (i + 1)).hidden = true;
  // Dubai week strip, same computation as the Violet Desk calendar.
  document.getElementById('gdMonth').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(today);
  const monday = new Date(today); monday.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 6) % 7);
  const short = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' });
  const full = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'full' });
  document.getElementById('gdWeek').replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday); d.setUTCDate(d.getUTCDate() + i);
    const el = document.createElement('div'); el.className = 'gd-day'; el.title = full.format(d);
    if (+d === +today) el.setAttribute('aria-current', 'date');
    const label = document.createElement('span'); label.textContent = short.format(d);
    const n = document.createElement('strong'); n.textContent = d.getUTCDate(); el.append(label, n); return el;
  }));
  // KPI cards mirror the real boards.
  const kpis = document.getElementById('gdKpis');
  kpis.replaceChildren();
  for (const panel of ['arrivals', 'departures', 'shifts', 'checklist']) {
    const t = list.find(x => x.panel === panel);
    if (!t) continue;
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'gd-kpi ' + t.tone;
    card.setAttribute('onclick', t.go || `showPanel('${t.panel}')`);
    const num = document.createElement('b'); num.textContent = String(t.big);
    const lbl = document.createElement('span'); lbl.textContent = t.title;
    const sub = document.createElement('small'); sub.textContent = t.sub;
    card.append(num, lbl, sub);
    kpis.append(card);
  }
}

function homeRender() {
  const box = document.getElementById('homeTiles');
  if (!box) return;
  paintVioletDesk();
  const g = homeGreeting();
  const hiEl = document.getElementById('homeHi');
  if (hiEl) hiEl.textContent = g.hi;
  const sub = document.getElementById('homeSub');
  if (sub) sub.textContent = `${g.shift} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`;
  const hiddenT = typeof hoPref === 'function' ? new Set(hoPref('hiddenTiles') || []) : new Set();
  const order = typeof hoPref === 'function' ? (hoPref('tileOrder') || []) : [];   // your own order (Settings → Home, drag the tiles)
  const tiles = homeTileSort(homeTiles().filter(t => !hiddenT.has(t.panel)), order);
  box.innerHTML = tiles.map(t => `
    <button class="home-tile ${t.tone}" onclick="${t.go || `showPanel('${t.panel}')`}">
      <div class="home-tile-top"><span class="home-ico">${(typeof hoIcon === 'function' && hoIcon(t.panel)) || t.icon}</span><span class="home-t">${escapeHtml(t.title)}</span></div>
      <div class="home-big">${escapeHtml(String(t.big))}</div>
      <div class="home-sub">${escapeHtml(t.sub)}</div>
      ${t.pct != null ? `<div class="home-bar"><div style="width:${t.pct}%"></div></div>` : ''}
    </button>`).join('');
  paintShiftFirst(tiles);
  paintGlassDesk(tiles);
  if (typeof brHomeStrip === 'function') brHomeStrip();
  const ls = document.getElementById('homeLearnSub');
  if (ls && typeof LEARN_LESSONS !== 'undefined') { const n = LEARN_LESSONS.filter(l => learnDone.has(l.id)).length; ls.textContent = n ? `${n} of ${LEARN_LESSONS.length} lessons learned · keep going` : 'Learn the app in short lessons, with "Show me" for every page'; document.querySelector('.home-learn')?.classList.toggle('ln-finished', n === LEARN_LESSONS.length); }
  const open = tiles.filter(t => t.tone === 'warn' || t.tone === 'bad').length;
  const b = document.getElementById('badge-home');
  if (b) b.textContent = open || '✓';
}

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(homeRender, 1200);
  setInterval(() => { if (document.getElementById('panel-home')?.classList.contains('active')) homeRender(); }, 30000);
});
