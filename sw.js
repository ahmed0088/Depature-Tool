// ═══════════════════════════════════════════════════════════
//  sw.js — App-shell caching for offline install
//
//  Strategy:
//   · Same-origin app files (html/css/js) → cache-first, so the
//     app still opens with no signal (e.g. basement/back office).
//   · Everything else (Firebase, CDN libraries, API calls) →
//     network only, untouched. Real-time data always needs a
//     live connection; db.js already falls back to localStorage
//     when Firebase is unreachable, so we don't duplicate that
//     here.
//
//  Bump CACHE_NAME whenever you ship changed app files so old
//  clients pick up the new version instead of a stale cache.
// ═══════════════════════════════════════════════════════════

const CACHE_NAME = 'ibis-ops-shell-v823-ci';

const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './cloud-key.js',
  './cloud-github.js',
  './firebase-config.js',
  './hotel-settings.js',
  './hotel-setup.js',
  './face-login.js',
  './wa-guard.js',
  './wa-helper.js',
  './shift-alerts.js',
  './notify-hub.js',
  './words-page.js',
  './opera-folder.js',
  './guest-messages.js',
  './voice.js',
  './guest-autofill.js',
  './report-center.js',
  './style-sounds.js',
  './db.js',
  './state.js',
  './utils.js',
  './phone-menus.js',
  './natguess.js',
  './departures.js',
  './departure-source.js',
  './arrivals-purpose.js',
  './purpose-business-date.js',
  './purpose-referral.js',
  './shifts.js',
  './shift-links.js',
  './monthly-reports.js',
  './checklist.js',
  './opera-auto-core.js',
  './opera-scan-core.js',
  './opera-audit-bridge.js',
  './automation-help.js',
  './automation-help.css',
  './audit-simple.css',
  './assets/automation-guides/opera.svg',
  './assets/automation-guides/audit.svg',
  './assets/automation-guides/sellers.svg',
  './assets/automation-guides/neorcha.svg',
  './assets/automation-guides/enrolment.svg',
  './assets/automation-guides/excel.svg',
  './assets/automation-guides/immigration.svg',
  './assets/automation-guides/purpose.svg',
  './assets/automation-guides/beds.svg',
  './assets/automation-guides/td.svg',
  './opera-fnb.js',
  './opera-scan.js',
  './opera-scan.css',
  './outlook-mail.js',
  './outlook-mail.css',
  './immig-page.css',
  './immig-fixer-core.js',
  './reconcile-core.js',
  './reconcile-card.js',
  './immig-fixer.js',
  './reports.js',
  './rented-beds.js',
  './arr-dep-xref.js',
  './tourism-tax.js',
  './arrivals-proc.js',
  './noshow.js',
  './inhouse-tally.js',
  './package-audit.js',
  './manual-upsells.js',
  './manual-sales-core.js',
  './manual-sales-automation.js',
  './manual-upsells.css',
  './ingauge-workspace.css',
  './ingauge-seller-rules.js',
  './ingauge-easy-audit.js',
  './ingauge-seller-transfer.js',
  './ingauge-seller-suggest.js',
  './ingauge-easy-ui.js',
  './ingauge-workspace.js',
  './ingauge-monthly-ui.js',
  './ingauge-auto-policy.js',
  './ingauge-quick-review.js',
  './ingauge-quick-review.css',
  './ingauge-settings.js',
  './monthly-tally.js',
  './upsell-lines.js',
  './ingauge-overview.js',
  './ingauge-overview.css',
  './ingauge-reconciliation.js',
  './ingauge-audit-core.js',
  './ingauge-monthly-assistant.js',
  './ingauge-review-state.js',
  './ingauge-month-close.js',
  './ingauge-month-close.css',
  './ingauge-seller-pins.js',
  './trends.js',
  './td-audit.js',
  './dtcm-core.js',
  './dtcm-recon.js',
  './dtcm-longstay.js',
  './dtcm.js',
  './guest-memory.js',
  './neorcha-scraper.js',
  './auth.js',
  './role-rules.js',
  './global-search.js',
  './handover.js',
  './morning-brief.js',
  './roster-asks.js',
  './roster-fair.js',
  './ops-logs.js',
  './security.js',
  './enter-save.js',
  './my-upsells.js',
  './undo.js',
  './wa-bridge.js',
  './wa-brain.js',
  './handover-book.js',
  './tools/hotelops-whatsapp.console.js',
  './tools/hotelops-opera.console.js',
  './opera-bridge.js',
  './motion.js',
  './qr-maker.js',
  './gym.js',
  './inhouse.js',
  './room-card.js',
  './room-health.js',
  './nav-order.js',
  './standards-quiz.js',
  './accor-standards.js',
  './enrolment-links.js',
  './guest-pipeline.js',
  './enrolment-excel.js',
  './enrolment-excel.css',
  './found-web.js',
  './stratum-fx.js',
  './run-dock.js',
  './automation-hub.js',
  './start-day.js',
  './nav-finder.js',
  './shift-report.js',
  './page-settings.js',
  './team-chat.js',
  './home.js',
  './month-end.js',
  './file-router.js',
  './whats-new.js',
  './whats-new-archive.js',
  './history.js',
  './install-prompt.js',
  './brain.js',
  './brain-live.js',
  './brain-agent.js',
  './brain-smart.js',
  './nat-extra.js',
  './brain-goto.js',
  './learn.js',
  './roster.js',
  './roster-ocr.js',
  './roster-image.js',
  './roster-build.js',
  './roster-team.js',
  './roster-health.js',
  './roster-holidays.js',
  './roster-events.js',
  './team-log.js',
  './roster-vacation.js',
  './roster-rules.js',
  './roster-live.js',
  './roster-game.js',
  './roster-worker.js',
  './rates.js',
  './brain-complete.js',
  './brain-understand.js',
  './smart-fill.js',
  './brain-online.js',
  './wakeup.js',
  './roster-swap.js',
  './brain-expert.js',
  './brand.js',
  './i18n.js',
  './settings.js',
  './tenant.js',
  './pro.css',
  './design-system.css',
  './themes.css',
  './login.css',
  './forms.css',
  './themes-pro.css',
  './backtrack.css',
  './scripts/neorcha-extractor.js',
  './scripts/all-enroll.js',
  './skip-clean.js',
  './dtcm-fill.js',
  './neorcha.js',
  './gh-proxy.js',
];

const SHELL_URLS = new Set(SHELL_FILES.map(u => new URL(u, self.location.href).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Files that did not change keep their copy from the previous version: ask the server "same as this ETag?" (a tiny
    // 304 answer) instead of downloading ~190 files again. Anything else is fetched fresh, as before.
    const olds = (await caches.keys()).filter(k => k !== CACHE_NAME && k.startsWith('ibis-ops-shell-'));
    const total = SHELL_FILES.length; let done = 0, reused = 0;
    const tell = async force => {
      if (!force && done % 8) return;
      try { (await self.clients.matchAll({ includeUncontrolled: true })).forEach(c => c.postMessage({ type: 'ho-sw-progress', done, total, reused })); } catch (_) {}
    };
    const oldCopy = async u => { for (const k of olds) { try { const r = await (await caches.open(k)).match(u); if (r) return r; } catch (_) {} } return null; };
    const grab = async u => {
      // fresh from the server, never an old copy: "?sw=<version>" also gets past GitHub Pages' own cache (it can hand out a
      // file from before the update for ~10 minutes — the new page with an old script then broke a button). Kept under the plain name.
      const bust = u + (u.includes('?') ? '&' : '?') + 'sw=' + CACHE_NAME;
      const old = await oldCopy(u), tag = old && old.headers.get('etag');
      if (tag) {
        try {
          const res = await fetch(new Request(bust, { cache: 'no-store', headers: { 'If-None-Match': tag } }));
          if (res.status === 304) { await cache.put(u, old.clone()); reused++; return; }
          if (res.ok) { await cache.put(u, res); return; }
        } catch (_) { /* fall through to a normal download */ }
      }
      const res = await fetch(new Request(bust, { cache: 'reload' }));
      if (!res || !res.ok) throw new Error('could not fetch ' + u);
      await cache.put(u, res);
    };
    await tell(true);
    // no catch: if a file can't be fetched the update waits for next time, and the old version keeps working offline
    await Promise.all(SHELL_FILES.map(u => grab(u).then(() => { done++; return tell(false); })));
    await tell(true);
  })());
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle same-origin GET requests for the app shell.
  // Firebase, Google APIs, CDN scripts, and anything cross-origin
  // pass straight through to the network untouched.
  // The Firebase SDK files (fixed version in the URL) are kept too, so the app can open with no signal
  if (req.method === 'GET' && url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const c = res.clone(); caches.open(CACHE_NAME).then(x => x.put(req, c)); }
      return res;
    })));
    return;
  }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // "?panel=roster", "?v=…" open the app page itself; "sw.js?x=…" checks are never kept
  const nav = req.mode === 'navigate', keep = !url.search;
  // A file of this version's app (precached at install): it only changes with a new version, which installs
  // fresh copies of all of them. So it comes from the cache with no download at all — before, each open fetched
  // ~115 files again in the background (slow hotel wifi, phone data).
  if (!nav && keep && SHELL_URLS.has(url.href)) {
    // not in the cache (cleared): ask the server, never the browser's own copy (GitHub lets it keep files 10 minutes — an old stylesheet came back)
    event.respondWith(caches.match(req).then(hit => hit || fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res && res.ok) { const c = res.clone(); caches.open(CACHE_NAME).then(x => x.put(req, c)); }
      return res;
    })));
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: nav }).then(cached => {
      const network = (nav ? fetch(req) : fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
        .then(res => {
          if (res && res.ok && keep) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      // Cache-first for instant offline loads; refresh cache in background.
      return cached || network;
    })
  );
});

// A "new roster" notification: tap opens HotelOps on the Roster page
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const panel = (event.notification.data && event.notification.data.panel) || '';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => 'focus' in w);
    if (c) { c.postMessage({ panel }); return c.focus(); }
    return self.clients.openWindow('./' + (panel ? '?panel=' + panel : ''));
  }));
});
