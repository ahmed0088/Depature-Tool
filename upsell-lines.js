// Count / Ignore screen for the monthly upsell total.
// Shows what sits inside each Opera transaction code, line by line (package or manual postings),
// split into "Counts as upsell" and "Ignored". The automatic rule fills the boxes first
// (a package first added by TARS or another system login came with the booking).
// Tap the arrow or drag a card to change a line. The choice is kept per hotel.
(function (W) {
  'use strict';
  var D = W.document, KEY = 'ho_upsell_line_rules_v1:', mem = {};
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n, c) { return money2(n, c); }
  function load(hotel) {
    if (mem[hotel]) return Object.assign({}, mem[hotel]);
    var out = {};
    try { out = JSON.parse(W.localStorage.getItem(KEY + hotel) || '{}') || {}; } catch (_) {
      try { out = JSON.parse(W.sessionStorage.getItem(KEY + hotel) || '{}') || {}; } catch (__) { out = {}; }
    }
    mem[hotel] = out;
    return Object.assign({}, out);
  }
  function save(hotel, rules) {
    mem[hotel] = Object.assign({}, rules);
    var txt = JSON.stringify(rules);
    try { W.localStorage.setItem(KEY + hotel, txt); return true; } catch (_) {}
    try { W.sessionStorage.setItem(KEY + hotel, txt); } catch (__) {}
    return false;
  }
  function setRule(hotel, key, value) {
    var r = load(hotel);
    if (value === 'count' || value === 'ignore' || /^link:\d{1,24}$/.test(String(value || ''))) r[key] = value; else delete r[key];
    save(hotel, r);
    return r;
  }
  // One stable per-hotel key: the binding fields, not the hashed targetKey. The hashed key used to
  // flip between sessions (targetKey is computed async), which made saved ignores "come back".
  function joinKey(b) { b = b || {}; return [b.portalUrl, b.tenantId, b.propertyId, b.departmentId].join('|'); }
  // Resolve the hotel key + merged rules for a workspace state: migrates rules saved under the old
  // hashed targetKey, and merges the Firebase mirror (shared across this user's phone and PC).
  function resolve(S) {
    S = S || {};
    var hotel = joinKey(S.binding), legacy = S.targetKey && S.targetKey !== hotel ? S.targetKey : '';
    var rules = load(hotel), changed = false, k;
    if (legacy) {
      var old = load(legacy);
      for (k in old) if (!(k in rules)) { rules[k] = old[k]; changed = true; }
    }
    var remote = S.targetContext && S.targetContext.lineRules;
    if (remote && typeof remote === 'object') for (k in remote) if (!(k in rules)) { rules[k] = remote[k]; changed = true; }
    if (changed) save(hotel, rules);
    return { hotel: hotel, rules: rules };
  }
  // setRule + mirror to Firebase so the choice is remembered on every device this hotel is used on.
  function setRuleSynced(S, key, value) {
    var r = resolve(S), rules = setRule(r.hotel, key, value);
    try {
      var ref = typeof _ref !== 'undefined' ? _ref : null;
      if (ref && S && S.targetKey) {
        ref.child('ingauge/targets/' + S.targetKey + '/auditContext/lineRules').set(rules);
        if (S.targetContext) S.targetContext.lineRules = Object.assign({}, rules);
      }
    } catch (_) {}
    return rules;
  }
  // Which box a line sits in right now.
  function boxOf(l) {
    if (l.rule === 'ignore') return 'ignore';
    if (l.rule === 'count') return 'count';
    return l.count > 0 && l.bookingCount === l.count ? 'ignore' : 'count';
  }
  function why(l) {
    if (l.rule === 'ignore') return 'You chose to ignore it';
    if (l.rule === 'count') return 'You chose to count it';
    if (l.manual) return 'Posted by hand';
    if (l.bookingCount === l.count) return /^BB[A-Z0-9]+$/.test(l.pkg || '') ? 'Booking package code' : l.pkg && !/^UPS/i.test(l.pkg) ? 'Not a UPS package' : 'Came with the booking (activity log)';
    if (l.bookingCount > 0) return l.bookingCount + ' of ' + l.count + ' came with the booking';
    return 'Kept by default; check package history';
  }
  var CSS = '.ul-ov{position:fixed;inset:0;z-index:99999;background:rgba(8,12,24,.72);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif}' +
    '.ul-sheet{background:#0f172a;color:#e5e9f2;width:min(980px,100%);max-height:94vh;border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -20px 60px rgba(0,0,0,.45)}' +
    '@media(min-width:760px){.ul-ov{align-items:center}.ul-sheet{border-radius:22px;max-height:88vh}}' +
    '.ul-head{padding:18px 20px 14px;background:linear-gradient(135deg,#1e293b,#0f172a);border-bottom:1px solid #26334d;display:flex;gap:12px;align-items:flex-start;justify-content:space-between}' +
    '.ul-head h3{margin:0;font-size:1.15rem;letter-spacing:.2px}.ul-head p{margin:4px 0 0;color:#93a1bd;font-size:.82rem;line-height:1.35}' +
    '.ul-x{background:#1e293b;border:1px solid #334463;color:#cbd5e6;border-radius:12px;width:38px;height:38px;font-size:1.1rem;cursor:pointer;flex:none}' +
    '.ul-sum{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px 20px 4px}' +
    '.ul-sum div{border-radius:14px;padding:10px 14px;background:#16213a;border:1px solid #26334d}.ul-sum span{display:block;font-size:.68rem;letter-spacing:.8px;text-transform:uppercase;color:#8b9bb8}.ul-sum b{font-size:1.1rem;white-space:nowrap}' +
    '.ul-sum .ul-sc b{color:#34d399}.ul-sum .ul-si b{color:#94a3b8}' +
    '.ul-body{padding:10px 20px 16px;overflow:auto;display:grid;gap:12px;grid-template-columns:minmax(0,1fr);grid-auto-rows:max-content;align-content:start;flex:1;min-height:0}' +
    '@media(min-width:760px){.ul-body{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}' +
    '.ul-box{min-width:0;border-radius:18px;background:#111b30;border:1.5px dashed #2b3a58;padding:10px;min-height:120px;transition:border-color .15s,background .15s}' +
    '.ul-box.over{border-color:#38bdf8;background:#12233d}' +
    '.ul-box h4{margin:2px 4px 10px;font-size:.78rem;letter-spacing:1px;text-transform:uppercase;display:flex;justify-content:space-between;gap:8px}' +
    '.ul-box.count h4{color:#34d399}.ul-box.ignore h4{color:#94a3b8}' +
    '.ul-code{margin:12px 4px 6px;font-size:.7rem;letter-spacing:.8px;color:#7f8fac;text-transform:uppercase}' +
    '.ul-card{display:flex;gap:10px;align-items:center;background:#1a2744;border:1px solid #2c3d62;border-radius:14px;padding:10px 12px;margin-bottom:8px;cursor:grab;touch-action:manipulation}' +
    '.ul-card.drag{opacity:.45}' +
    '.ul-main{flex:1;min-width:0}.ul-main b{display:block;font-size:.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.ul-main small{display:block;color:#93a1bd;font-size:.74rem;margin-top:2px}' +
    '.ul-amt{text-align:right;font-weight:700;font-size:.9rem;white-space:nowrap}.ul-amt small{display:block;color:#7f8fac;font-weight:500;font-size:.7rem}' +
    '.ul-go{flex:none;width:44px;height:44px;border-radius:12px;border:1px solid #3a4d78;background:#22325a;color:#e5e9f2;font-size:1.1rem;cursor:pointer}' +
    '.ul-go:active{background:#2f4476}' +
    '.ul-chip{display:inline-block;font-size:.66rem;border-radius:999px;padding:2px 8px;margin-left:6px;background:#233157;color:#a8b8d8;vertical-align:middle}' +
    '.ul-chip.sys{background:#3b2a14;color:#fbbf6a}.ul-chip.set{background:#143a33;color:#5eead4}' +
    '.ul-empty{color:#6b7a99;font-size:.82rem;padding:12px 6px}' +
    '.ul-foot{padding:12px 20px 18px;border-top:1px solid #26334d;display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap}' +
    '.ul-foot p{margin:0;color:#8b9bb8;font-size:.76rem;flex:1;min-width:200px}' +
    '.ul-eye{flex:none;height:44px;padding:0 10px;border-radius:12px;border:1px solid #3a4d78;background:#16213a;color:#9fb3d9;font-size:.74rem;font-weight:600;cursor:pointer}' +
    '.ul-d{z-index:100000}.ul-d .ul-sheet{max-height:92vh}.ul-tools{padding:10px 20px 4px;display:flex;gap:8px;flex-wrap:wrap}.ul-tools input{flex:1;min-width:160px;height:44px;border-radius:12px;border:1px solid #334463;background:#16213a;color:#e5e9f2;padding:0 12px;font-size:1rem}' +
    '.ul-list{padding:8px 20px 12px;overflow:auto;flex:1;min-height:0}.ul-row{display:grid;grid-template-columns:auto 1fr auto;gap:2px 10px;padding:9px 0;border-bottom:1px solid #1f2b45;font-size:.8rem}.ul-row .a{color:#8b9bb8}.ul-row .f{grid-column:1/3;color:#cbd5e6;word-break:break-word}.ul-row .m{text-align:right;font-weight:700;white-space:nowrap}.ul-row .s{text-align:right;font-size:.68rem}.ul-row .s.c{color:#34d399}.ul-row .s.i{color:#94a3b8}' +
    '.ul-tabs{display:flex;gap:8px;padding:10px 20px 0}.ul-tab{flex:1;height:44px;border-radius:12px;border:1px solid #334463;background:#16213a;color:#9fb3d9;font-weight:700;cursor:pointer}.ul-tab.on{background:linear-gradient(135deg,#0ea5e9,#6366f1);color:#fff;border-color:transparent}' +
    '.ul-tw{overflow-x:auto;margin-bottom:12px;border-radius:14px;border:1px solid #26334d;background:#111b30}.ul-tw h4{margin:0;padding:10px 12px;font-size:.78rem;letter-spacing:1px;text-transform:uppercase}.ul-tw.count h4{color:#34d399}.ul-tw.ignore h4{color:#94a3b8}' +
    '.ul-tw table{width:100%;border-collapse:collapse;font-size:.82rem;min-width:0}.ul-tw th,.ul-tw td{padding:8px 8px;border-top:1px solid #1f2b45;text-align:left}.ul-tw td,.ul-tw td b{color:#e5e9f2}.ul-tw td.ac{width:84px}.ul-tw td.ac .ul-btn{display:block;width:100%;margin:2px 0}.ul-tw td.n{white-space:nowrap}.ul-tw th{color:#7f8fac;font-size:.68rem;text-transform:uppercase}.ul-tw td.n,.ul-tw th.n{text-align:right}.ul-tw tfoot td{font-weight:800;border-top:2px solid #334463}' +
    '.ul-tw .ul-btn{min-height:36px;padding:4px 10px;font-size:.76rem}' +
    '.ul-code2{border-radius:18px;background:#111b30;border:1px solid #26334d;padding:6px 12px 8px}.ul-code2 h4{margin:8px 2px;font-size:.8rem;letter-spacing:1px;text-transform:uppercase;color:#9fb3d9}' +
    '.ul-r{display:grid;grid-template-columns:1fr auto;gap:8px 10px;align-items:center;padding:10px 0;border-top:1px solid #1f2b45}.ul-r.off .ul-rm b{color:#7f8fac;text-decoration:line-through}' +
    '.ul-rm b{display:block;font-size:1rem;color:#e5e9f2}.ul-rm small{color:#93a1bd;font-size:.78rem}' +
    '.ul-sw{grid-column:1/3;display:grid;grid-template-columns:1fr 1fr;border-radius:14px;overflow:hidden;border:1px solid #334463}.ul-sw button{height:48px;border:0;background:#16213a;color:#8b9bb8;font-size:1rem;font-weight:700;cursor:pointer}.ul-sw .k.on{background:#10b981;color:#06251b}.ul-sw .x.on{background:#64748b;color:#fff}' +
    '.ul-btn{border:1px solid #3a4d78;background:#1e2d52;color:#e5e9f2;border-radius:12px;padding:10px 16px;font-weight:600;cursor:pointer;min-height:44px}' +
    '.ul-btn.pri{background:linear-gradient(135deg,#0ea5e9,#6366f1);border-color:transparent}' +
    '.ul-deny{grid-column:1/3;background:#2a1616;border:1px solid #5c2b2b;color:#f3b3b3}' +
    '.ul-deny-error{margin:12px 16px 0;padding:12px 14px;border-radius:12px;background:rgba(240,107,122,.14);border:1px solid rgba(240,107,122,.55);color:#ffd7d7;font-size:.98rem;line-height:1.5;font-weight:600}';

  function money2(n, c) { return (c || 'AED') + ' ' + ((n || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function open(opts) {
    var hotel = opts.hotel, ov = D.createElement('div'), dragKey = '', mode = 'cards';
    if (!D.getElementById('ul-css')) { var st = D.createElement('style'); st.id = 'ul-css'; st.textContent = CSS; D.head.appendChild(st); }
    ov.className = 'ul-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Choose what counts as upsell');
    function card(l, box) {
      var sys = l.bookingCount > 0 && !l.rule;
      var label = (l.pkg || (l.manual ? 'Manual postings' : l.label || l.code));
      var shown = box === 'ignore' ? l.ignoredCents : l.cents - l.ignoredCents;
      return '<div class="ul-card" draggable="true" data-key="' + esc(l.key) + '"><div class="ul-main"><b>' + esc(label) +
        (sys ? '<span class="ul-chip sys">Booking package</span>' : '') + (l.rule ? '<span class="ul-chip set">your choice</span>' : '') + '</b><small>' +
        esc(why(l)) + (l.label && l.pkg ? ' · ' + esc(l.label) : '') + '</small></div><div class="ul-amt">' + esc(money(shown, opts.currency)) +
        '<small>' + l.count + ' posting' + (l.count === 1 ? '' : 's') + '</small></div><button type="button" class="ul-eye" data-view="' + esc(l.key) + '" aria-label="See the journal lines">Lines</button><button type="button" class="ul-go" data-move="' + esc(l.key) + '" data-to="' +
        (box === 'count' ? 'ignore' : 'count') + '" aria-label="' + (box === 'count' ? 'Move to Ignored' : 'Move to Counts as upsell') + '">' + (box === 'count' ? '⟶' : '⟵') + '</button></div>';
    }
    function boxHtml(name, title, lines) {
      var by = {}, html = '', total = 0;
      lines.forEach(function (l) { (by[l.code] = by[l.code] || []).push(l); total += name === 'ignore' ? l.ignoredCents : l.cents - l.ignoredCents; });
      Object.keys(by).forEach(function (c) { html += '<div class="ul-code">Code ' + esc(c) + '</div>' + by[c].map(function (l) { return card(l, name); }).join(''); });
      return '<section class="ul-box ' + name + '" data-box="' + name + '"><h4><span>' + title + '</span><span>' + esc(money(total, opts.currency)) + '</span></h4>' +
        (html || '<div class="ul-empty">Nothing here. Drop a line, or tap its arrow.</div>') + '</section>';
    }
    function tableHtml(lines) {
      function tbl(name, title) {
        var rows = [], tc = 0, tn = 0;
        lines.slice().sort(function (a, b) { return (a.code + a.pkg > b.code + b.pkg) - (a.code + a.pkg < b.code + b.pkg); }).forEach(function (l) {
          var n = name === 'ignore' ? l.ignoredCount : l.count - l.ignoredCount, c = name === 'ignore' ? l.ignoredCents : l.cents - l.ignoredCents;
          if (n <= 0) return; tc += c; tn += n;
          var label = l.pkg || (l.manual ? 'Manual postings' : l.label || l.code);
          rows.push('<tr><td><b>' + esc(label) + '</b><br><small style="color:#7f8fac">Code ' + esc(l.code) + '</small></td><td class="n">' + n + '</td><td class="n">' + esc(money2(c, opts.currency)) + '</td><td class="ac"><button type="button" class="ul-btn" data-view="' + esc(l.key) + '">Lines</button><button type="button" class="ul-btn" data-move="' + esc(l.key) + '" data-to="' + (name === 'ignore' ? 'count' : 'ignore') + '">' + (name === 'ignore' ? 'Add back' : 'Ignore') + '</button></td></tr>');
        });
        return '<section class="ul-tw ' + name + '"><h4>' + title + '</h4><table><thead><tr><th>Reference</th><th class="n">Posts</th><th class="n">AED</th><th></th></tr></thead><tbody>' +
          (rows.join('') || '<tr><td colspan="4" class="ul-empty">Nothing here.</td></tr>') + '</tbody><tfoot><tr><td>Total</td><td class="n">' + tn + '</td><td class="n">' + esc(money2(tc, opts.currency)) + '</td><td></td></tr></tfoot></table></section>';
      }
      return '<div class="ul-body" style="grid-template-columns:minmax(0,1fr)">' + tbl('count', 'Counted references') + tbl('ignore', 'Ignored references') + '</div>';
    }
    function listHtml(lines) {
      var by = {}, codes;
      lines.forEach(function (l) { (by[l.code] = by[l.code] || []).push(l); });
      codes = Object.keys(by).sort(function (a, b) { return a === '2090' ? -1 : b === '2090' ? 1 : a < b ? -1 : 1; });
      return '<div class="ul-body" style="grid-template-columns:minmax(0,1fr)">' + codes.map(function (c) {
        return '<section class="ul-code2"><h4>Code ' + esc(c) + '</h4>' + by[c].sort(function (a, b) { return b.cents - a.cents; }).map(function (l) {
          var off = boxOf(l) === 'ignore', label = l.pkg || (l.manual ? 'Manual postings' : l.label || l.code);
          return '<div class="ul-r' + (off ? ' off' : '') + '"><div class="ul-rm"><b>' + esc(label) + '</b><small>' + l.count + ' posting' + (l.count === 1 ? '' : 's') + ' · ' + esc(money2(l.cents, opts.currency)) + '</small><small>' + esc(why(l)) + '</small></div>' +
            '<button type="button" class="ul-eye" data-view="' + esc(l.key) + '">Lines</button>' +
            '<div class="ul-sw" role="group" aria-label="' + esc(label) + '"><button type="button" class="k' + (off ? '' : ' on') + '" data-move="' + esc(l.key) + '" data-to="count" aria-pressed="' + (!off) + '">Keep</button><button type="button" class="x' + (off ? ' on' : '') + '" data-move="' + esc(l.key) + '" data-to="ignore" aria-pressed="' + off + '">Remove</button></div>' +
            (typeof opts.onDeny === 'function' ? '<button type="button" class="ul-btn ul-deny" data-deny="' + esc(l.key) + '">Deny these in IN-Gauge\u2026</button>' : '') + '</div>';
        }).join('') + '</section>';
      }).join('') + '</div>';
    }
    function paint() {
      var lines = (opts.getLines() || []).filter(function (l) { return l.count > 0; }), c = [], i = [], ct = 0, it = 0;
      lines.forEach(function (l) { if (boxOf(l) === 'ignore') i.push(l); else c.push(l); it += l.ignoredCents; ct += l.cents - l.ignoredCents; });
      ov.innerHTML = '<div class="ul-sheet"><div class="ul-head"><div><h3>What counts as upsell</h3><p>Keep = counted. Remove = not counted. If the hotel has UPS packages, only UPS ones start on Keep and the rest (BBWIN, BBSUM...) start on Remove. Saved for this hotel.</p></div><button type="button" class="ul-x" data-close aria-label="Close">✕</button></div>' +
        '<div class="ul-sum"><div class="ul-sc"><span>Kept</span><b>' + esc(money(ct, opts.currency)) + '</b></div><div class="ul-si"><span>Removed</span><b>' + esc(money(it, opts.currency)) + '</b></div></div>' +
        listHtml(lines) +
        '<div class="ul-foot"><p>Totals on the page update at once. If saving is blocked on this phone the choice lasts until you close the app.</p><button type="button" class="ul-btn" data-auto>Back to automatic</button><button type="button" class="ul-btn pri" data-close>Done</button></div></div>';
    }
    function isIgn(l, r) { return l.rule === 'ignore' ? true : l.rule === 'count' ? false : !!r.i; }
    function viewLines(key) {
      var l = (opts.getLines() || []).filter(function (x) { return x.key === key; })[0]; if (!l) return;
      var rows = (l.rows || []).slice().sort(function (a, b) { return (a.t > b.t) - (a.t < b.t); }), v = D.createElement('div'), q = '';
      v.className = 'ul-ov ul-d'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', 'Journal lines');
      var title = 'Code ' + l.code + ' · ' + (l.pkg || (l.manual ? 'Manual postings' : l.label || l.code));
      function shown() { var s = q.toLowerCase(); return rows.filter(function (r) { return !s || [r.d, r.t, r.f, r.g, r.m, (r.c / 100).toFixed(2), isIgn(l, r) ? 'ignored' : 'counted'].join(' ').toLowerCase().indexOf(s) > -1; }); }
      function list() {
        var rs = shown(), c = 0, i = 0;
        rs.forEach(function (r) { if (isIgn(l, r)) i += r.c; else c += r.c; });
        v.querySelector('.ul-list').innerHTML = rs.map(function (r) { var ig = isIgn(l, r); return '<div class="ul-row"><span class="a">' + esc(r.d) + ' · #' + esc(r.t) + (r.m ? ' · room ' + esc(r.m) : '') + '</span><span></span><span class="m">' + esc(money(r.c, opts.currency)) + '</span><span class="f">' + esc(r.f || '(no reference)') + (r.g ? ' · ' + esc(r.g) : '') + '</span><span class="s ' + (ig ? 'i' : 'c') + '">' + (ig ? 'IGNORED' : 'COUNTED') + '</span></div>'; }).join('') || '<div class="ul-empty">No lines match.</div>';
        v.querySelector('.ul-cnt').textContent = rs.length + ' of ' + rows.length + ' lines · counted ' + money(c, opts.currency) + ' · ignored ' + money(i, opts.currency);
      }
      function text(sep) { return shown().map(function (r) { return [r.d, r.t, r.m, (r.c / 100).toFixed(2), isIgn(l, r) ? 'IGNORED' : 'COUNTED', r.f, r.g].map(function (x) { x = String(x == null ? '' : x); return sep === ',' ? '"' + x.replace(/"/g, '""') + '"' : x.replace(/\t/g, ' '); }).join(sep); }); }
      v.innerHTML = '<div class="ul-sheet"><div class="ul-head"><div><h3>' + esc(title) + '</h3><p class="ul-cnt"></p></div><button type="button" class="ul-x" data-vclose aria-label="Close">✕</button></div>' +
        '<div class="ul-tools"><input type="search" placeholder="Search date, TRX no, reference, guest, amount" aria-label="Search lines"><button type="button" class="ul-btn" data-vcopy>Copy list</button><button type="button" class="ul-btn" data-vcsv>Download CSV</button></div><div class="ul-list"></div>' +
        '<div class="ul-foot"><p>COUNTED lines are in the upsell total. IGNORED lines are not. Go back and tap the arrow on the card to change it.</p><button type="button" class="ul-btn pri" data-vclose>Back</button></div></div>';
      v.addEventListener('input', function (e) { if (e.target.matches('input')) { q = e.target.value; list(); } });
      v.addEventListener('click', function (e) {
        var t = e.target;
        if (t === v || (t.closest && t.closest('[data-vclose]'))) { v.remove(); return; }
        if (t.closest && t.closest('[data-vcopy]')) {
          var body = ['Date\tTRX_NO\tRoom\tAmount\tStatus\tReference\tGuest'].concat(text('\t')).join('\n'), b = t.closest('button'), ok = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy list'; }, 1500); };
          function fb() { var ta = D.createElement('textarea'); ta.value = body; ta.style.cssText = 'position:fixed;opacity:0'; D.body.appendChild(ta); ta.select(); try { D.execCommand('copy'); ok(); } catch (_) { b.textContent = 'Copy blocked, use CSV'; } ta.remove(); }
          if (W.navigator && W.navigator.clipboard && W.navigator.clipboard.writeText) W.navigator.clipboard.writeText(body).then(ok, fb); else fb();
        }
        if (t.closest && t.closest('[data-vcsv]')) {
          var csv = ['Date,TRX_NO,Room,Amount,Status,Reference,Guest'].concat(text(',')).join('\n'), a = D.createElement('a');
          a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'upsell-' + l.code + '-' + (l.pkg || 'manual') + '.csv'; D.body.appendChild(a); a.click(); a.remove();
        }
      });
      D.body.appendChild(v); list();
    }
    function move(key, to) { opts.onChange(setRule(hotel, key, to)); paint(); }
    ov.addEventListener('click', function (e) {
      var t = e.target;
      if (t === ov || (t.closest && t.closest('[data-close]'))) { ov.remove(); return; }
      var md = t.closest && t.closest('[data-mode]'); if (md) { mode = md.dataset.mode; paint(); return; }
      var vw = t.closest && t.closest('[data-view]'); if (vw) { viewLines(vw.dataset.view); return; }
      var dn = t.closest && t.closest('[data-deny]'); if (dn && typeof opts.onDeny === 'function') { opts.onDeny(dn.dataset.deny, dn); return; }
      var m = t.closest && t.closest('[data-move]'); if (m) { move(m.dataset.move, m.dataset.to); return; }
      if (t.closest && t.closest('[data-auto]')) { save(hotel, {}); opts.onChange({}); paint(); }
    });
    ov.addEventListener('dragstart', function (e) { var c = e.target.closest && e.target.closest('.ul-card'); if (!c) return; dragKey = c.dataset.key; c.classList.add('drag'); try { e.dataTransfer.setData('text/plain', dragKey); e.dataTransfer.effectAllowed = 'move'; } catch (_) {} });
    ov.addEventListener('dragend', function () { dragKey = ''; ov.querySelectorAll('.drag,.over').forEach(function (n) { n.classList.remove('drag', 'over'); }); });
    ov.addEventListener('dragover', function (e) { var b = e.target.closest && e.target.closest('.ul-box'); if (b) { e.preventDefault(); b.classList.add('over'); } });
    ov.addEventListener('dragleave', function (e) { var b = e.target.closest && e.target.closest('.ul-box'); if (b && !b.contains(e.relatedTarget)) b.classList.remove('over'); });
    ov.addEventListener('drop', function (e) { var b = e.target.closest && e.target.closest('.ul-box'); if (!b || !dragKey) return; e.preventDefault(); move(dragKey, b.dataset.box); });
    D.addEventListener('keydown', function esc2(e) { if (!ov.isConnected) { D.removeEventListener('keydown', esc2); return; } if (e.key === 'Escape') ov.remove(); });
    paint();
    D.body.appendChild(ov);
  }
  W.UpsellLines = { load: load, save: save, setRule: setRule, setRuleSynced: setRuleSynced, resolve: resolve, joinKey: joinKey, open: open, boxOf: boxOf };
  if (typeof module === 'object' && module.exports) module.exports = W.UpsellLines;
})(typeof window !== 'undefined' ? window : globalThis);
