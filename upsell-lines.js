// Count / Ignore screen for the monthly upsell total.
// Shows what sits inside each Opera transaction code, line by line (package or manual postings),
// split into "Counts as upsell" and "Ignored". The automatic rule fills the boxes first
// (a package first added by TARS or another system login came with the booking).
// Tap the arrow or drag a card to change a line. The choice is kept per hotel.
(function (W) {
  'use strict';
  var D = W.document, KEY = 'ho_upsell_line_rules_v1:', mem = {};
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n, c) { return (c || 'AED') + ' ' + ((n || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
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
    if (value === 'count' || value === 'ignore') r[key] = value; else delete r[key];
    save(hotel, r);
    return r;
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
    if (l.bookingCount === l.count) return 'Came with the booking (system login)';
    if (l.bookingCount > 0) return l.bookingCount + ' of ' + l.count + ' came with the booking';
    return 'Added by a person';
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
    '.ul-btn{border:1px solid #3a4d78;background:#1e2d52;color:#e5e9f2;border-radius:12px;padding:10px 16px;font-weight:600;cursor:pointer;min-height:44px}' +
    '.ul-btn.pri{background:linear-gradient(135deg,#0ea5e9,#6366f1);border-color:transparent}';

  function open(opts) {
    var hotel = opts.hotel, ov = D.createElement('div'), dragKey = '';
    if (!D.getElementById('ul-css')) { var st = D.createElement('style'); st.id = 'ul-css'; st.textContent = CSS; D.head.appendChild(st); }
    ov.className = 'ul-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Choose what counts as upsell');
    function card(l, box) {
      var sys = l.bookingCount > 0 && !l.rule;
      var label = (l.pkg || (l.manual ? 'Manual postings' : l.label || l.code));
      var shown = box === 'ignore' ? l.ignoredCents : l.cents - l.ignoredCents;
      return '<div class="ul-card" draggable="true" data-key="' + esc(l.key) + '"><div class="ul-main"><b>' + esc(label) +
        (sys ? '<span class="ul-chip sys">TARS</span>' : '') + (l.rule ? '<span class="ul-chip set">your choice</span>' : '') + '</b><small>' +
        esc(why(l)) + (l.label && l.pkg ? ' · ' + esc(l.label) : '') + '</small></div><div class="ul-amt">' + esc(money(shown, opts.currency)) +
        '<small>' + l.count + ' posting' + (l.count === 1 ? '' : 's') + '</small></div><button type="button" class="ul-go" data-move="' + esc(l.key) + '" data-to="' +
        (box === 'count' ? 'ignore' : 'count') + '" aria-label="' + (box === 'count' ? 'Move to Ignored' : 'Move to Counts as upsell') + '">' + (box === 'count' ? '⟶' : '⟵') + '</button></div>';
    }
    function boxHtml(name, title, lines) {
      var by = {}, html = '', total = 0;
      lines.forEach(function (l) { (by[l.code] = by[l.code] || []).push(l); total += name === 'ignore' ? l.ignoredCents : l.cents - l.ignoredCents; });
      Object.keys(by).forEach(function (c) { html += '<div class="ul-code">Code ' + esc(c) + '</div>' + by[c].map(function (l) { return card(l, name); }).join(''); });
      return '<section class="ul-box ' + name + '" data-box="' + name + '"><h4><span>' + title + '</span><span>' + esc(money(total, opts.currency)) + '</span></h4>' +
        (html || '<div class="ul-empty">Nothing here. Drop a line, or tap its arrow.</div>') + '</section>';
    }
    function paint() {
      var lines = (opts.getLines() || []).filter(function (l) { return l.count > 0; }), c = [], i = [], ct = 0, it = 0;
      lines.forEach(function (l) { if (boxOf(l) === 'ignore') i.push(l); else c.push(l); it += l.ignoredCents; ct += l.cents - l.ignoredCents; });
      ov.innerHTML = '<div class="ul-sheet"><div class="ul-head"><div><h3>What counts as upsell</h3><p>Each box shows what is inside the Opera codes. The rule already moved packages that came with the booking to Ignored. Drag a card, or tap its arrow, to change it. Saved for this hotel.</p></div><button type="button" class="ul-x" data-close aria-label="Close">✕</button></div>' +
        '<div class="ul-sum"><div class="ul-sc"><span>Counts as upsell</span><b>' + esc(money(ct, opts.currency)) + '</b></div><div class="ul-si"><span>Ignored</span><b>' + esc(money(it, opts.currency)) + '</b></div></div>' +
        '<div class="ul-body">' + boxHtml('count', 'Counts as upsell', c) + boxHtml('ignore', 'Ignored', i) + '</div>' +
        '<div class="ul-foot"><p>Totals on the page update at once. If saving is blocked on this phone the choice lasts until you close the app.</p><button type="button" class="ul-btn" data-auto>Back to automatic</button><button type="button" class="ul-btn pri" data-close>Done</button></div></div>';
    }
    function move(key, to) { opts.onChange(setRule(hotel, key, to)); paint(); }
    ov.addEventListener('click', function (e) {
      var t = e.target;
      if (t === ov || (t.closest && t.closest('[data-close]'))) { ov.remove(); return; }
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
  W.UpsellLines = { load: load, save: save, setRule: setRule, open: open, boxOf: boxOf };
  if (typeof module === 'object' && module.exports) module.exports = W.UpsellLines;
})(typeof window !== 'undefined' ? window : globalThis);
