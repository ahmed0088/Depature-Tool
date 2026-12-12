// ═══════════════════════════════════════════════════════════
//  global-search.js  —  Global search / command palette
//  Ctrl+K (or the 🔍 topbar icon) jumps straight to a room,
//  guest, checklist step, or shift task across every panel.
// ═══════════════════════════════════════════════════════════

// Panel → search input id, used to auto-fill and re-trigger
// that panel's own filter once we land on it.
const GS_SEARCH_INPUT = {
  departures: 'depSearch',
  arrivals:   'arrSearch',
  purpose:    'purposeSearch',
  xref:       'xrefSearch',
  tourism:    'ttSearch',
  noshow:     'nsSearch',
  standards:  'stdSearchBox',
};

const GS_PANEL_LABEL = {
  option:     'Option',
  departures: 'Departures',
  arrivals:   'Arrivals',
  purpose:    'Purpose of Stay',
  xref:       'Arr vs Dep',
  tourism:    'Tourism Tax',
  inhouse:    'In-House Guests',
  room:       'Room card',
  'inhouse-tally': 'Inhouse Tally',
  noshow:     'No-Show',
  dtcm:       'DTCM Recon',
  checklist:  'Night Checklist',
  shifts:     'Shift Tasks',
  standards:  'Accor Standards',
  'roster-build': 'Roster builder',
  roster:     'Roster',
  wakeups:    'Wake-up Calls',
  rates:      'Rate Shop',
  gym:        'Gym & Pool',
  'handover-book': 'Handover Book',
  'hk-requests': 'HK Requests',
  whatsapp:   'WhatsApp',
  'ops-logs': 'Front Office Log',
  'room-health': 'Room Health',
  'skip-clean': 'Skip The Clean',
  'dtcm-fill': 'DTCM Fill',
  opera:      '📡 Opera',
  page:       'Page',
};

let _gsSelIdx = 0;
let _gsResults = [];
let _gsReturnFocus = null;
let _gsScope = null;
const gsScope = () => [typeof HOTEL_ID==='undefined'?null:HOTEL_ID,typeof currentProfile==='undefined'?null:currentProfile];
const gsPanelAccess = id => typeof hoPanelAllowed === 'function' && hoPanelAllowed(id) === true;
function gsResultAccess(r) {
  const target = r.target || ({ room: 'departures', whatsapp: 'departures' }[r.panel]) || r.panel;
  if (typeof currentProfile === 'undefined' || !currentProfile?.active) return false;
  if (target === 'team') return typeof myRoleDef === 'function' && myRoleDef().canManageUsers === true;
  if (target === 'fnb-handover') return gsPanelAccess('opera-scan') && ['owner','manager','supervisor'].includes(currentProfile.role) && typeof myRoleDef === 'function' && myRoleDef().canExport === true;
  if (target === 'roster-build') return gsPanelAccess(target) && typeof roCanEdit === 'function' && roCanEdit();
  return target === 'option' || target === 'page' ? false : gsPanelAccess(target);
}
function gsOpenPage(id) {
  if (id === 'opera-scan' && typeof window.OperaScan?.open === 'function') return window.OperaScan.open();
  if (id === 'fnb-handover' && typeof window.OperaScan?.openFnbTool === 'function') return window.OperaScan.openFnbTool();
  showPanel(id,id==='mail'?{autoScan:false}:undefined);
}
function gsOpen() {
  const modal = document.getElementById('gsModal');
  if (!modal || typeof currentProfile === 'undefined' || !currentProfile?.active) return;
  if (!modal.classList.contains('open')) _gsReturnFocus = document.activeElement;
  modal.classList.add('open');
  const input = document.getElementById('gsInput');
  if (input) { input.value = ''; input.focus({preventScroll:true}); }
  gsSearch('');
}
function gsClose(restore = true) {
  const modal=document.getElementById('gsModal');
  if (modal?.contains(document.activeElement)) document.activeElement.blur();
  modal?.classList.remove('open');
  if (restore && _gsReturnFocus?.isConnected) _gsReturnFocus.focus({preventScroll:true});
  _gsReturnFocus = null;
  _gsResults = []; _gsScope = null;
  const results = document.getElementById('gsResults'); if (results) results.textContent='';
}

// ── Build the searchable index on demand (data changes constantly,
//    so we re-scan the live arrays every keystroke rather than caching) ──
function gsBuildIndex(q) {
  const out = [];
  if (!q) return out;
  const names = {home:'Home',automations:'Automations',xref:'Extensions','td-audit':'TD 30-Day Audit',pipeline:'Guest Enrolment'};
  const pageHit = window.hoNavFinder?._pure?.pageHit;
  const pages = [...document.querySelectorAll('nav.sidenav .nav-item[data-panel], #nav-automations')];
  pages.forEach(n => {
    const id = n.dataset.panel || 'automations';
    if (id === 'guestmem' || n.style.display === 'none' || !gsPanelAccess(id) || !document.getElementById('panel-' + id)) return;
    const label = names[id] || n.querySelector('.nav-label')?.textContent.trim() || GS_PANEL_LABEL[id] || [...n.childNodes].filter(t=>t.nodeType===3).map(t=>t.textContent.trim()).filter(Boolean).join(' ');
    if (!label || !(pageHit ? pageHit(id,label,q) : label.toLowerCase().includes(q))) return;
    out.push({panel:'page',target:id,room:'',name:label,extra:'Open page',icon:'›',act:()=>gsOpenPage(id)});
  });

  const add = (panel, room, name, extra, icon, jumpTerm) => {
    out.push({ panel, room: room || '', name: name || '', extra: extra || '', icon, jumpTerm: jumpTerm ?? (room || name) });
  };
  const hit = (...vals) => vals.some(v => (v || '').toString().toLowerCase().includes(q));

  // a room number → its room card first (room-card.js): guest, notes and everything about the room
  const rcm = window.hoRoom && q.match(/^(?:room\s*(?:card)?\s*|rm\s*|#)?([a-z]?\d{3,5}[a-z]?)$/i);
  if (rcm) out.push({ panel: 'room', room: rcm[1], name: 'Room card', extra: hoRoom.known(rcm[1]) ? 'guest, notes, WhatsApp, HK, handover…' : 'notes and history', icon: '🛏️', act: () => hoRoom.open(rcm[1]) });

  (typeof depRooms !== 'undefined' ? depRooms : []).forEach(r => {
    if (hit(r.roomStr, r.name)) add('departures', r.roomStr, r.name, r.status, '🚪', r.roomStr);
  });
  // in-house guests (inhouse.js): every room in the hotel from the last Opera in-house report
  if (window.hoInHouse && typeof hoInHouse.rooms === 'function' && (typeof hoPanelAllowed !== 'function' || hoPanelAllowed('inhouse'))) hoInHouse.rooms().forEach(r => {
    if (hit(r.room, r.rk, ...r.names, r.company, r.conf)) out.push({ panel: 'inhouse', room: r.room, name: r.name, extra: 'in-house' + (r.departure ? ' · until ' + new Date(r.departure + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '') + (r.company ? ' · ' + r.company : ''), icon: '🛏️', act: () => hoInHouse.open(r.room) });
  });
  // 📡 what Opera showed today (opera-bridge.js): a room, a name or a conf. number; a tap opens the room card, else the Opera page
  out.push(...gsOperaHits(hit));
  (typeof arrGuests !== 'undefined' ? arrGuests : []).forEach(g => {
    if (hit(g.room, g.name)) add('arrivals', g.room, g.name, g.purpose, '🛎️', g.room || g.name);
  });
  (typeof purposeGuests !== 'undefined' ? purposeGuests : []).forEach(g => {
    if (hit(g.room, g.name)) add('purpose', g.room, g.name, g.nat, '🧾', g.room || g.name);
  });
  (typeof ttGuests !== 'undefined' ? ttGuests : []).forEach(g => {
    if (hit(g.room, g.name)) add('tourism', g.room, g.name, 'TD portal fix', '🏛️', g.room || g.name);
  });
  (typeof dtcRecon !== 'undefined' && dtcRecon ? (dtcRecon.actions || []) : []).forEach(a => {
    if (hit(a.room, a.why)) add('dtcm', a.room, a.action + ' ' + (a.date || ''), a.why, '🏦', '');
  });
  (typeof nsGuests !== 'undefined' ? nsGuests : []).forEach(g => {
    if (hit(g.nameRaw, g.confNo, g.company)) add('noshow', '', g.nameRaw, g.company, '🚫', g.nameRaw || g.confNo);
  });
  (typeof CL_STEPS !== 'undefined' ? CL_STEPS : []).forEach(s => {
    if (hit(s.name, s.hint)) add('checklist', '', s.name, 'Night checklist step', '✅', '');
  });
  if (typeof SHIFTS !== 'undefined') {
    Object.entries(SHIFTS).forEach(([key, shift]) => {
      (shift.tasks || []).forEach(t => {
        if (hit(t.name, t.hint)) add('shifts', '', t.name, shift.label, '🕐', '');
      });
    });
  }

  (typeof STD_ITEMS !== 'undefined' ? STD_ITEMS : []).forEach(it => {
    if (hit(it.title, it.tags)) {
      const c = (typeof STD_CATS !== 'undefined' ? STD_CATS : []).find(x => x.id === it.cat);
      add('standards', '', it.title, c ? c.name : 'Accor Standards', '📘', it.title);
    }
  });

  // ── what the team wrote: notes, the Handover Book, HK requests, WhatsApp, the Front Office Log, Gym, Room Health ──
  const ok = p => typeof hoPanelAllowed !== 'function' || hoPanelAllowed(p);
  const snip = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); const i = t.toLowerCase().indexOf(q); if (i < 0) return t.slice(0, 90); const a = Math.max(0, i - 30); return (a ? '…' : '') + t.slice(a, i + q.length + 50) + (i + q.length + 50 < t.length ? '…' : ''); };
  const safe = f => { try { f(); } catch (_) {} };
  const wait = (f, ms) => setTimeout(() => safe(f), ms || 150);
  // the notes written on a Departures card (its name / room matched above already)
  if (ok('departures')) safe(() => (typeof depRooms !== 'undefined' ? depRooms : []).forEach(r => {
    if (r.note && !hit(r.roomStr, r.name) && hit(r.note)) out.push({ panel: 'departures', room: r.roomStr, name: r.name || 'Departure', extra: '📝 ' + snip(r.note), icon: '🚪', act: () => { if (typeof depOpenNotes === 'function') { showPanel('departures'); wait(() => depOpenNotes(r.roomStr), 120); } else showPanel('departures'); } });
  }));
  // room notes (room-card.js): kept for the whole stay
  safe(() => { const N = window.hoRoom && typeof hoRoom.store === 'function' ? hoRoom.store().all || {} : {};
    Object.keys(N).forEach(rk => Object.keys(N[rk] || {}).forEach(id => { const n = N[rk][id]; if (!n || typeof n !== 'object' || !hit(n.text, n.room)) return;
      out.push({ panel: 'room', room: n.room || rk, name: 'Room note', extra: snip(n.text) + (n.by ? ' — ' + String(n.by).split(' ')[0] : ''), icon: '📝', act: () => hoRoom.open(n.room || rk) }); })); });
  // the Handover Book (today)
  if (ok('handover-book')) safe(() => { const H = window.hoHandoverBook; if (!H || typeof H.items !== 'function') return;
    (H.items() || []).filter(i => i && !i.chat && hit(i.text, i.orig, i.sender, (i.rooms || []).join(' '))).forEach(i => out.push({ panel: 'handover-book', room: (i.rooms || [])[0] || '', name: 'Handover', extra: snip(i.text || i.orig) + (i.status === 'done' ? ' · ✓ done' : ''), icon: '📒',
      act: () => { const S = H.state && H.state(); if (S && (i.rooms || [])[0]) S.room = String(i.rooms[0]); showPanel('handover-book'); wait(() => H.render(), 60); } })); });
  // HK requests (today)
  if (ok('hk-requests')) safe(() => { const B = window.hoWaBrain; if (!B || typeof B.requests !== 'function') return;
    (B.requests() || []).filter(i => i && hit(i.room, i.what, i.x, i.s)).forEach(i => out.push({ panel: 'hk-requests', room: i.room || '', name: i.what || 'HK request', extra: snip(i.x || i.what) + (i.st === 'done' ? ' · ✓ done' : ' · open'), icon: '🧺', act: () => { showPanel('hk-requests'); wait(() => { const t = document.querySelector('[data-wab-tab="log"]'); if (t) t.click(); wait(() => { const x = document.getElementById('wabLRoom'); if (x) { x.value = String(i.room || ''); x.dispatchEvent(new Event('input', { bubbles: true })); } }, 250); }); } })); });
  // WhatsApp (today's messages)
  if (ok('departures')) safe(() => { const W2 = window.hoWaBridge; if (!W2 || typeof W2.log !== 'function') return;
    (W2.log() || []).filter(l => l && !l.deleted && hit(l.text, l.sender)).slice(0, 8).forEach(l => out.push({ panel: 'whatsapp', room: '', name: (l.sender || 'WhatsApp') + (l.time ? ' · ' + l.time : ''), extra: '💬 ' + snip(l.text), icon: '💬',
      act: () => { if (typeof waSearchOpen === 'function') waSearchOpen(q, 'today'); else if (typeof waOpenFromTop === 'function') waOpenFromTop(); } })); });
  // the Front Office Log: lost & found, maintenance
  if (ok('ops-logs')) safe(() => { const O = window.hoOpsLogs; if (!O) return;
    const go = tab => () => { if (typeof olTab === 'function') olTab(tab); else showPanel('ops-logs'); };
    Object.values(O.lf() || {}).filter(r => r && hit(r.what, r.room, r.foundBy, r.where, r.storage)).forEach(r => out.push({ panel: 'ops-logs', room: r.room || '', name: 'Lost & found: ' + (r.what || ''), extra: (r.status || '') + (r.storage ? ' · ' + r.storage : ''), icon: '🧳', act: go('lf') }));
    Object.values(O.mt() || {}).filter(r => r && hit(r.problem, r.area, r.by)).forEach(r => out.push({ panel: 'ops-logs', room: r.area || '', name: 'Maintenance: ' + (r.problem || ''), extra: r.status === 'fixed' ? '✅ fixed' : '🟠 ' + (r.status || 'open'), icon: '🔧', act: go('mt') })); });
  // Gym & Pool members
  if (ok('gym')) safe(() => { const G = window.hoGym && typeof hoGym.state === 'function' ? hoGym.state() : null; if (!G) return;
    Object.keys(G.members || {}).forEach(id => { const m = G.members[id]; if (!m || !m.name || !hit(m.name, m.room, m.company, m.phone)) return;
      out.push({ panel: 'gym', room: m.room || '', name: m.name, extra: 'Gym & Pool' + (m.end ? ' · until ' + m.end : ''), icon: '🏋️', act: () => { showPanel('gym'); wait(() => hoGym.open(id)); } }); }); });
  // Room Health: open issues
  if (ok('room-health')) safe(() => { const H = window.hoRoomHealth; if (!H || typeof H.recs !== 'function') return;
    (H.recs() || []).filter(r => r && hit(r.room, r.say, r.dept)).slice(0, 10).forEach(r => out.push({ panel: 'room-health', room: r.room || '', name: 'Room health', extra: snip(r.say), icon: '🩺' })); });

  // team members, meetings, wake-up calls, our hotels, and every page by its name
  const edit = typeof roCanEdit === 'function' && roCanEdit();
  Object.entries(typeof roStaff !== 'undefined' ? roStaff : {}).forEach(([k, st]) => {
    if (!st || !hit(st.name, st.group)) return;
    out.push({ panel: edit ? 'roster-build' : 'roster', room: '', name: st.name, extra: (st.group || '') + (edit ? ' · open their card' : ''), icon: '🧑‍💼', act: () => { if (edit && typeof rtPerson === 'function') { showPanel('roster-build'); setTimeout(() => rtPerson(k), 80); } else showPanel('roster'); } });
  });
  if (edit && typeof evList === 'function') evList().filter(e => (e.until || e.date) >= roToday() && hit(e.title, e.where, evWho(e))).forEach(e => {
    out.push({ panel: 'roster-build', room: '', name: e.title, extra: `${roDayLbl(e.date)} · ${evTime(e)} · ${evWho(e)}`, icon: '📅', act: () => { showPanel('roster-build'); setTimeout(() => evEdit(e.id), 80); } });
  });
  Object.values(typeof bxWakes !== 'undefined' ? bxWakes : {}).filter(w => w && !w.done && hit(w.room, w.name)).forEach(w => {
    out.push({ panel: 'wakeups', room: w.room, name: w.name || 'Wake-up call', extra: w.time || '', icon: '⏰' });
  });
  if (typeof rkHotels === 'function' && (typeof hoPanelAllowed !== 'function' || hoPanelAllowed('rates'))) rkHotels().filter(h => hit(h.name)).forEach(h => {
    out.push({ panel: 'rates', room: '', name: h.name, extra: 'rates vs the hotels around', icon: '💲', act: () => { rkHotel = h.id; showPanel('rates'); } });
  });
  if (typeof gsFeatureHits === 'function' && q.length >= 2) out.push(...gsFeatureHits(q));
  // a word that starts with what was typed beats a match inside a word ("Ali" before "invalid"); people and pages first
  const starts = r => new RegExp('(^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(`${r.room} ${r.name}`);
  const rank = r => r.panel==='page' && r.name.toLowerCase()===q ? -20 : (starts(r) ? 0 : 10) + (r.panel==='page' ? 0 : r.act ? 1 : 2);
  return out.filter(gsResultAccess).map((r, i) => [r, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]).slice(0, 40);
}

/** today's Opera reads, one line per guest (the newest screen wins); kept 4 s so typing doesn't copy them on every key */
let _gsOpC = null;
const GS_OP_SCREEN = { arrivals: 'Arrivals', departures: 'Departures', inhouse: 'In House', search: 'Search', details: 'Reservation', list: 'List', billing: 'Billing', rooms: 'Room status', profile: 'Profile', traces: 'Traces', rates: 'Rates', group: 'Group', audit: 'Night audit', other: 'Other' };
const GS_OP_STATUS = { due_in: 'arriving', in_house: 'in house', due_out: 'due out', checked_out: 'checked out', cancelled: 'cancelled', no_show: 'no show', waitlist: 'waitlist' };
function gsOperaRows() {
  if (typeof hoOpera === 'undefined' || !hoOpera || typeof hoOpera.reads !== 'function' || typeof hoOpera.fresh !== 'function') return [];
  const day = new Date(); day.setHours(0, 0, 0, 0);
  if (!hoOpera.fresh(null, Math.max(1, (Date.now() - day.getTime()) / 60000))) return [];
  const tenant=gsScope()[0];
  if (_gsOpC && _gsOpC.tenant===tenant && Date.now() - _gsOpC.at < 4000) return _gsOpC.v;
  const seen = new Set(), v = [];
  Object.values(hoOpera.reads() || {}).filter(k => k && k.at >= day.getTime()).sort((a, b) => b.at - a.at).forEach(k => (k.rows || []).forEach(r => {
    const key = r.conf || ((r.room || '') + '|' + (r.name || '')); if (seen.has(key)) return; seen.add(key);
    v.push(Object.assign({ _kind: k.kind }, r));
  }));
  _gsOpC = { at: Date.now(), tenant, v };
  return v;
}
function gsOperaHits(hit) {
  try {
    return gsOperaRows().filter(r => hit(r.room, r.name, r.conf)).slice(0, 8).map(r => {
      const f = r.room ? hoOpera.folio(r.room) : null, b = f && f.balance != null ? f.balance : r.balance;
      const money = b == null ? '' : Math.abs(b) < 0.005 ? ' · settled' : ` · AED ${Number(b).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${b > 0 ? ' open' : ' credit'}`;
      return { panel: 'opera', label: '📡 Opera · ' + (GS_OP_SCREEN[r._kind] || r._kind), room: r.room || '', name: r.name || '', icon: '📡',
        extra: (GS_OP_STATUS[r.status] || r.statusText || '') + (r.conf ? ' · conf. ' + r.conf : '') + money,
        act: () => { if (r.room && window.hoRoom && typeof hoRoom.open === 'function') hoRoom.open(r.room); else hoOpera.openPage(); } };
    });
  } catch (_) { return []; }
}

function gsSearch(val) {
  const q = (val || '').trim().toLowerCase();
  _gsScope = gsScope();
  _gsResults = gsBuildIndex(q);
  _gsSelIdx = 0;
  gsRenderResults(q);
}

function gsRenderResults(q) {
  const box = document.getElementById('gsResults');
  if (!box) return;

  if (!q) {
    box.innerHTML = `<div class="gs-empty"><strong>Find a page, room or task</strong><p>Try a room number, a name, or words staff use.</p><div class="gs-examples"><button type="button" onclick="gsExample('arrivals')">Arrivals</button><button type="button" onclick="gsExample('extensions')">Extensions</button><button type="button" onclick="gsExample('shift tasks')">Shift tasks</button></div></div>`;
    return;
  }
  if (!_gsResults.length) {
    box.innerHTML = `<div class="gs-empty"><strong>No matching results</strong><p>Try a shorter name, room number, or page name.</p></div>`;
    return;
  }

  box.innerHTML = `<p class="gs-match-count" role="status">${_gsResults.length} ${_gsResults.length===1?'result':'results'}</p>` + _gsResults.map((r, i) => `
    <button type="button" class="gs-result${i === _gsSelIdx ? ' sel' : ''}" onclick="gsJump(${i})" onmouseenter="gsHover(${i}, this)">
      <span class="gs-result-icon">${typeof hoIcon==='function' && hoIcon(r.target || r.panel) || '›'}</span>
      <div class="gs-result-body">
        <span class="gs-result-name">${r.room ? `<span class="gs-result-room">${escapeHtml(r.room)}</span> ` : ''}${escapeHtml(r.name || '—')}</span>
        <span class="gs-result-extra">${escapeHtml(r.extra || '')}</span>
      </div>
      <span class="gs-result-panel">${escapeHtml(r.label || (r.panel==='option'?'Shortcut':GS_PANEL_LABEL[r.panel]) || r.panel)}</span>
    </button>`).join('');
}
function gsExample(query) {
  const input = document.getElementById('gsInput');
  if (input) { input.value = query; gsSearch(query); input.focus(); }
}

/** hover only moves the highlight: redrawing the list here replaced the row under the mouse, so the click was lost */
function gsHover(i, el) {
  _gsSelIdx = i;
  el.parentElement?.querySelectorAll('.gs-result.sel').forEach(x => x.classList.remove('sel'));
  el.classList.add('sel');
}
function gsKeyNav(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gsClose(); return; }
  if (!['ArrowDown','ArrowUp','Enter'].includes(e.key) || !_gsResults.length) return;
  e.preventDefault();
  if (e.key === 'Enter') { gsJump(_gsSelIdx); return; }
  _gsSelIdx = Math.max(0, Math.min(_gsSelIdx + (e.key==='ArrowDown'?1:-1), _gsResults.length - 1));
  const row = document.querySelectorAll('#gsResults .gs-result')[_gsSelIdx];
  if (row) { gsHover(_gsSelIdx,row); row.scrollIntoView({block:'nearest'}); }
}

function gsJump(i) {
  const r = _gsResults[i];
  if (!r) return;
  const scope=gsScope();
  if (!_gsScope || _gsScope[0]!==scope[0] || _gsScope[1]!==scope[1] || !gsResultAccess(r)) { gsSearch(document.getElementById('gsInput')?.value); return; }
  gsClose(false);
  if (r.act) { r.act(); return; }
  showPanel(r.panel);

  const inputId = GS_SEARCH_INPUT[r.panel];
  if (!document.getElementById('panel-' + r.panel)?.classList.contains('active')) return;
  if (inputId && r.jumpTerm) {
    setTimeout(() => {
      const el = document.getElementById(inputId);
      if (!el) return;
      el.value = r.jumpTerm;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.focus();
    }, 60);
  }

  if (r.panel === 'shifts') {
    // Switch to whichever shift tab contains the matched task
    for (const [key, shift] of Object.entries(SHIFTS)) {
      if ((shift.tasks || []).some(t => t.name === r.name)) {
        switchShift(key, document.querySelector(`.shift-tab[onclick*="'${key}'"]`));
        break;
      }
    }
  }
}

// ── Options and features: find a setting or a tool by what it does ─────
// Typing "fixed day off", "12 hour" or "freeze" finds the option and takes you to it: the page opens,
// the right section unfolds, and the option is scrolled to and lit up for a moment.
function gsFlash(el) {
  if (!el) return;
  for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!d.open) d.open = true;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('gs-flash'); void el.offsetWidth; el.classList.add('gs-flash');
  setTimeout(() => el.classList.remove('gs-flash'), 2400);
}
/** the first heading, label or button on a page whose text contains t */
function gsFindText(root, t) {
  t = String(t).toLowerCase();
  const els = (root || document).querySelectorAll('.rr-sec, .rr-hd, summary, h1, h2, h3, .rb-sub, .rr-l b, .hs-row b, button, label, .card-title, .page-hd p');
  return [...els].find(e => e.offsetParent !== null && e.textContent.toLowerCase().includes(t)) || [...els].find(e => e.textContent.toLowerCase().includes(t)) || null;
}
/** open a page (and a builder section), then light up what has this text, or this selector */
function gsGo(panel, opts) {
  opts = opts || {};
  showPanel(panel);
  if (opts.run) setTimeout(() => { try { opts.run(); } catch (_) {} }, 200);
  // wait for the page (and a folded section) to be drawn, then light the option up: a big page takes a moment
  let n = 0;
  const tick = () => {
    const root = document.getElementById('panel-' + panel) || document;
    if (opts.sec) { const d = root.querySelector(`details[data-sec="${opts.sec}"]`); if (d && !d.open) d.open = true; }
    const el = (opts.sel && root.querySelector(opts.sel)) || (opts.text && gsFindText(root, opts.text)) || (!opts.sel && !opts.text && opts.sec && root.querySelector(`details[data-sec="${opts.sec}"] > summary`));
    if (el) { setTimeout(() => gsFlash(el), 120); return; }
    if (++n < 34) setTimeout(tick, 150);
  };
  setTimeout(tick, 150);
}
const GS_FEATURES = [
  // roster builder
  ['📌 Fixed days off', 'fixed static day off same day every week saturday sat friday managers', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Fixed days off' })],
  ['🚫 Day-off freeze', 'freeze no days off busy dates exclude between two dates', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Day-off freeze' })],
  ['✂️ HR cut-off (2 before the 15th, 2 after)', 'cut off cutoff 15th half month hr days off before after', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'HR cut-off' })],
  ['✍️ Your own rules', 'own rules never together always with trainee custom rule', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Your own rules' })],
  ['⚖️ How much each rule counts', 'rule levels important very important must nice moving people own hotel same hours steady night morning', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Very important' })],
  ['😴 Rest & hours', 'rest minimum hours 11 hours days in a row max hours', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Rest & hours' })],
  ['🛎 Desk & cover rules', 'desk cover alone company team leader nights lend', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Desk & cover' })],
  ['🏖 PH days', 'ph public holiday balance owed give ph', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'PH days' })],
  ['🏨 Hotels & managers', 'hotels managers lend move borrow other hotel', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Hotels & managers' })],
  ['👥 Cover needed (shift hours)', 'cover needed shifts hours bus times how many people per shift', 'Roster builder', () => gsGo('roster-build', { sec: 'need' })],
  ['🧑‍💼 Team: titles, hotels, locks, shifts', 'team staff card title hotel lock shift static rotating add staff remove left', 'Roster builder', () => gsGo('roster-build', { sec: 'team' })],
  ['😀 Character look', 'avatar character look face hair skin outfit glasses cartoon', 'Team → a person\'s card', () => gsGo('roster-build', { sec: 'team' })],
  ['🙋 Requests and wishes', 'requests wishes day off request prefer', 'Roster builder', () => gsGo('roster-build', { sec: 'req' })],
  ['🌴 Vacation planner', 'vacation annual leave planner al', 'Roster builder', () => gsGo('roster-build', { sec: 'vac' })],
  ['📅 Meetings & training', 'meeting training outlook event invite', 'Roster builder', () => gsGo('roster-build', { sec: 'plan' })],
  // roster page
  ['🕐 12-hour / 24-hour times', '12 hour 24 hour am pm time format clock roster times', 'Roster page', () => gsGo('roster', { sel: '.ro-12' })],
  ['➕ Add the roster (picture, Excel)', 'add roster upload picture photo excel import posted roster', 'Roster page', () => gsGo('roster', { text: 'Add roster' })],
  ['🤒 Sick / leave', 'sick leave absent cover call in sick', 'Roster page', () => gsGo('roster', { text: 'Sick / leave' })],
  ['🔁 Swap shifts', 'swap trade change shift with colleague', 'Roster page', () => gsGo('roster', { text: 'Swap shifts' })],
  ['🤔 What if…', 'what if scenario try', 'Roster page', () => gsGo('roster', { text: 'What if' })],
  ['✏️ Change this week', 'change edit posted week', 'Roster page', () => gsGo('roster', { text: 'Change this week' })],
  ['🙋 My shifts', 'my shifts my name which one is me next shift', 'Roster page', () => gsGo('roster', { text: 'My shifts' })],
  ['🎮 Live desk', 'live desk game who is on shift lobby rush hour', 'Roster page', () => { showPanel('roster'); setTimeout(() => typeof lvOpen === 'function' && lvOpen(), 300); }],
  // shift tasks
  ['⏰ Shift task with a time (reminder)', 'task time reminder alarm ring shift task', 'Shift Tasks', () => gsGo('shifts', { sel: '[id^="stAt-"]' })],
  ['☀️ Morning brief', 'morning brief summary day today manager whatsapp who is on', 'Home', () => mbOpen()],
  ['💬 Team chat', 'team chat message colleagues talk staff group', 'Home', () => { if (window.hoTeamChat) hoTeamChat.open(); }],
  ['📝 Shift report', 'shift report end of shift summary handover what i did send manager whatsapp', 'Home', () => { if (window.hoShiftReport) hoShiftReport.open(); }],
  ['🙋 Ask for a day off', 'day off request leave annual leave holiday vacation time off ask manager approve shift wish', 'Roster', () => gsGo('roster', { sel: '#askMine' })],
  ['🙋 Day-off requests to approve', 'approve decline day off requests leave waiting staff requests', 'Roster', () => gsGo('roster', { sel: '#askMgrRo' })],
  ['🎓 Standards quiz', 'quiz test standards training score new staff questions', 'Learn HotelOps', () => gsGo('learn', { sel: '#qzRoot' })],
  ['🏆 Seller board', 'seller board leaderboard commission packages sold per person month ranking csv', 'Package Audit', () => gsGo('package-audit', { sel: '#pkgBoard' })],
  ['📄 Skip The Clean month summary', 'skip the clean pdf month summary print loyalty points', 'Skip The Clean', () => gsGo('skip-clean', { sel: '#stc-pdf' })],
  ['🗂 DTCM month-end pack', 'dtcm month end pack pdf finance tourism dirham corrections sign', 'DTCM Recon', () => gsGo('dtcm')],
  ['⚖️ Monthly fairness', 'fairness fair nights weekends weekend public holiday ph worked days off mornings afternoons monthly report roster balance team', 'Roster', () => { showPanel('roster'); setTimeout(() => rfOpen(), 200); }],
  ['🧾 My balances', 'my balances ph owed vacation left annual leave days off nights this month', 'Roster', () => gsGo('roster', { sel: '#roBal' })],
  ['👥 Own Team Leader for night gaps', 'team leader night gap tl cover lend supervisor own hotel rule', 'Roster builder → Rules', () => gsGo('roster-build', { sec: 'rules', text: 'Own Team Leader' })],
  ['💬 WhatsApp HK group', 'whatsapp hk housekeeping group chat co lco checkout paste messages', 'Departures', () => { if (typeof gsClose === 'function') gsClose(); waOpenFromTop(); }],
  ['🔎 WhatsApp HK chat search', 'whatsapp hk chat search backup download history extension checkout', 'Departures', () => { if (typeof gsClose === 'function') gsClose(); waOpenFromTop(); }],
  ['📒 Handover Book', 'handover book shift handover whatsapp ho group items open pending follow up carry over yesterday', 'Handover Book', () => gsGo('handover-book')],
  ['📊 Handover Excel export', 'handover excel export sheet xlsx download report day shift handover book', 'Handover Book', () => gsGo('handover-book', { sel: '#hbRoot [data-hb="xp"]' })],
  ['🧺 HK Requests', 'hk requests log housekeeping towels cleaning room moves problem rooms whatsapp open requests', 'HK Requests', () => gsGo('hk-requests')],
  ['📖 WhatsApp words', 'whatsapp words dictionary codes vd vc ooo dnd', 'HK Requests', () => { if (typeof gsClose === 'function') gsClose(); hoWaWordsOpen(); }],
  ['✉️ Send to WhatsApp', 'whatsapp send message group checkout list template', 'Departures', () => { if (typeof gsClose === 'function') gsClose(); waOpenFromTop(); }],
  ['🛏️ Room card', 'room card room notes note on a room add note to room timeline everything about a room what happened in room guest stay history', 'Any room', () => { if (window.hoRoom) hoRoom.open(); }],
  ['🛏️ In-House Guests', 'in house inhouse in-house guests staying occupied rooms who is in room opera report long stay vip balance company', 'In-House Guests', () => gsGo('inhouse')],
  ['⬆ Load in-house report', 'load in house inhouse report opera cloud delimited data txt csv paste upload', 'In-House Guests', () => gsGo('inhouse', { sel: '#ihLoadBtn' })],
  ['🧳 Departing tomorrow list', 'departing tomorrow departures tomorrow list next day check out in house copy excel', 'In-House Guests', () => { gsGo('inhouse'); setTimeout(() => { const b = document.querySelector('#ihRoot .ih-chip[data-f="tomorrow"]'); if (b) b.click(); }, 250); }],
  ['⬇ In-house report (Excel / PDF)', 'in house inhouse export excel pdf report guests rooms balances', 'In-House Guests', () => gsGo('inhouse', { sel: '#ihExport' })],
  ['🏋️ Gym & Pool memberships', 'gym pool membership members fitness swimming guest outside staff ending expire', 'Gym & Pool', () => gsGo('gym')],
  ['🔁 Extend a gym membership', 'gym pool membership extend renew extension additional 30 days month', 'Gym & Pool', () => gsGo('gym', { sel: '#gyList' })],
  ['✉️ Paste a gym email', 'gym pool membership email paste new extended starting today emirates id', 'Gym & Pool', () => { gsGo('gym'); setTimeout(() => window.hoGym && hoGym.paste(''), 250); }],
  ['⬇ Gym & Pool report (Excel / PDF)', 'gym pool export excel pdf report manager members', 'Gym & Pool', () => gsGo('gym', { sel: '#gyExport' })],
  ['🔳 QR Code Maker', 'qr code link barcode scan wifi password print', 'QR Code Maker', () => gsGo('qr', { sel: '#qr-text' })],
  ['🗂️ Front Office Log', 'front office log lost found maintenance float cash count upsell', 'Front Office Log', () => gsGo('ops-logs', { sel: '#ol-tabs' })],
  ['🧳 Lost & Found', 'lost found item left behind returned guest dispose', 'Front Office Log', () => gsGo('ops-logs', { run: () => olTab('lf'), sel: '#ol-tab-lf' })],
  ['🔧 Maintenance tickets', 'maintenance ticket repair broken engineering ac leak fix', 'Front Office Log', () => gsGo('ops-logs', { run: () => olTab('mt'), sel: '#ol-tab-mt' })],
  ['💵 Float count', 'float cash count drawer denominations short over shift', 'Front Office Log', () => gsGo('ops-logs', { run: () => olTab('cash'), sel: '#ol-tab-cash' })],
  ['💰 Upsell list', 'upsell early check-in late check-out breakfast upgrade offer sold', 'Front Office Log', () => gsGo('ops-logs', { run: () => olTab('up'), sel: '#ol-tab-up' })],
  ['🔐 New-device sign-in alerts', 'security new device sign in login alert phone stolen hacked account', 'Team', () => { if (typeof openAdminPanel === 'function') openAdminPanel(); }],
  ['💾 Download a backup', 'backup download export save everything file restore', 'Settings', () => gsSet('Download a backup')],
  ['❗ Important shift task', 'important urgent priority red tag shift task flag', 'Shift Tasks', () => gsGo('shifts', { sel: '[id^="stImp-"]' })],
  ['📦 Package Audit: to fix', 'package upsell in-gauge fix list copy fixed confirmed came back seller', 'Package Audit', () => gsGo('package-audit', { sel: '#pkgList' })],
  ['⚙️ Package Audit rules', 'package rules extension same stay first person tars freeze seller staff names logins why', 'Package Audit', () => { gsGo('package-audit'); setTimeout(() => pkgShowView('rules'), 300); }],
  ['⏎ Enter to save', 'enter key save keyboard shortcut submit ok', 'Keyboard', () => showToast('Press Enter in any window field to save it', 'ok')],
  ['↩ Undo / Recent actions', 'undo ctrl z redo recent actions history mistake back', 'Everywhere', () => hoUndo.openList()],
  ['🔁 Extensions today', 'extension extended stay new booking same guest arr vs dep rebook', 'Arr vs Dep', () => gsGo('xref', { sel: '#adHero' })],
  ['📂 Load departures file', 'departures browse upload drop opera departure_all txt excel csv xml load report', 'Departures', () => gsGo('departures', { sel: '#depUploadCard' })],
  ['⚠ Overdue departures', 'overdue late checkout past 12 still in room departures', 'Departures', () => { gsGo('departures', { sel: '#depKpis' }); if (typeof depFilter === 'function') depFilter('overdue'); }],
  ['↗ Manual sales', 'manual upsell missing ingauge in-gauge journal finjrnlbytrans seller pending request approve monthly sales', 'Package Audit', () => { gsGo('package-audit'); if (window.ManualUpsells) ManualUpsells.show(); }],
  ['🧾 My upsells', 'my upsells my sales claim upsell record excel opera activity log journal finjrnlbytrans res_detail commission package seller proof', 'Package Audit', () => { gsGo('package-audit', { sel: '#muTab' }); setTimeout(() => window.MyUpsells && MyUpsells.show(), 50); }],
  ['📆 Monthly reports (TD check, revenue by accounts, statistics)', 'monthly report reports month end td revenue accounts statistics statics due 1 4 remind every month', 'Shift Tasks', () => gsGo('shifts', { sel: '#mrCard' })],
  ['🔁 Repeat a shift task every week or every month', 'repeat recurring every week weekly every month monthly task', 'Shift Tasks', () => gsGo('shifts', { sel: '[id^="stRep-"]' })],
  ['📅 Shift task for a date (one-off)', 'task date one off coming up later day', 'Shift Tasks', () => gsGo('shifts', { sel: '[id^="stOn-"]' })],
  // other pages
    ['🏛️ DTCM Recon', 'dtcm tourism dirham recon month to date corrections', 'DTCM Recon', () => gsGo('dtcm')],
  ['☎️ Wake-up calls', 'wake up call morning call', 'Wake-up Calls', () => gsGo('wakeups')],
];
/** open Settings filtered to one option, and light it up */
function gsSet(name) {
  showPanel('settings');
  let n = 0;
  const tick = () => {
    const s = document.getElementById('hsSearch'), row = [...document.querySelectorAll('#hsBody [data-s]')].find(r => (r.querySelector('b')?.textContent || '').trim() === name);
    if (!row) { if (++n < 34) setTimeout(tick, 150); return; }
    if (s) { s.value = name; hoSettingsFilter(name); }
    setTimeout(() => gsFlash(row), 120);
  };
  setTimeout(tick, 150);
}
GS_FEATURES.push(
  ['✅ Auto-tick shift tasks', 'auto tick automatic ticked by the app done enrollment checklist', 'Settings → Helpers', () => gsSet('Tick shift tasks the app can see are done')],
  ['🌴 Quiet on my day off', 'quiet off day ph leave mute alarms notifications not working', 'Settings → Alerts & sounds', () => gsSet('Quiet when I\'m off')],
  ['🔔 Notifications and sound', 'notifications notify sound chime alert desktop', 'Settings → Alerts & sounds', () => gsSet('Desktop notifications')],
  ['🔒 Sign out when idle', 'auto logout sign out idle lock timeout', 'Settings → Privacy & security', () => gsSet('Sign out when idle')],
  ['🔄 Fresh shift tasks every day', 'reset shift tasks daily fresh clear ticks', 'Settings → Helpers', () => gsSet('Fresh shift tasks every day')],
);
function gsFeatureHits(q) {
  // every word you type, in any order, hyphens or not ("12 hour" finds "12-hour", "day off fixed" finds "Fixed days off")
  const norm = x => String(x || '').toLowerCase().replace(/[-–_/]+/g, ' ');
  const words = norm(q).split(/\s+/).filter(Boolean);
  const out = [], hit = (...xs) => { const t = norm(xs.join(' ')); return words.every(w => t.includes(w)); };
  const shortcut = new Set();   // settings already offered by a named shortcut above
  const allowed = pn => typeof hoPanelAllowed !== 'function' || hoPanelAllowed(pn);
  GS_FEATURES.forEach(([name, keys, where, act]) => {
    const pn = (String(act).match(/(?:gsGo|showPanel)\('([a-z-]+)'/) || [])[1];
    const sn = (String(act).match(/gsSet\('((?:[^'\\]|\\.)*)'/) || [])[1];
    const title = name.replace(/^\P{L}+/u,'');
    if (hit(name, keys, where) && sn) shortcut.add(sn.replace(/\\'/g, "'"));
    const target = pn || (sn ? 'settings' : ({ Home:'home', Team:'team', Keyboard:'home', Everywhere:'home', 'Any room':'departures', Departures:'departures', 'HK Requests':'hk-requests' }[where]));
    if (!target) return;
    if (hit(name, keys, where) && gsResultAccess({panel:'option',target})) out.push({ panel: 'option', target, room: '', name:title, extra: where, icon: '🧭', act });
  });
  // every Settings option, from the settings page itself
  try {
    if (!allowed('settings')) return out.slice(0,12);
    if (typeof hoSettingsRender === 'function' && !document.querySelector('#hsBody [data-s]')) hoSettingsRender();
    document.querySelectorAll('#hsBody [data-s]').forEach(row => {
      const b = row.querySelector('b'), name = (b ? b.textContent : '').trim();
      if (!name || !hit(name, row.dataset.s) || shortcut.has(name)) return;
      const sec = row.closest('.hs-sec')?.querySelector('h2')?.textContent.trim() || 'Settings';
      out.push({ panel: 'option', target:'settings', room: '', name, extra: 'Settings → ' + sec, icon: '⚙️', act: () => gsSet(name) });
    });
  } catch (_) {}
  return out.slice(0, 12);
}
