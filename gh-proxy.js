// HotelOps cloud runs: the GitHub start key is held by the HotelOps server, so no device needs one.
// Every GitHub Actions call that carries the placeholder key goes through the server instead.
// A real key saved on a device still works and is sent straight to GitHub as before.
(function () {
  'use strict';
  var KEY = 'ho_gh_start_key_v1', PH = 'via-server';
  window.HoGitHubProxy = { placeholder: PH };
  var SRV = 'https://video-grabber-api.onrender.com/gh/api/';
  var RX = /^https:\/\/api\.github\.com\/repos\/ahmed0088\/depature-tool\/actions\/(.+)$/i;
  try {
    var og = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) { var v = og.call(this, k); return (k === KEY && !v) ? PH : v; };
  } catch (_) {}
  var of = window.fetch.bind(window);
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var m = RX.exec(url);
      if (m) {
        var src = (init && init.headers) || (input && input.headers) || {};
        var auth = new Headers(src).get('Authorization') || '';
        if (auth === 'Bearer ' + PH) {
          var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
          var body = init && init.body;
          var signal = init && init.signal;
          // the server only accepts the signed-in HotelOps owner: send that login's token with every call
          var token = function () {
            try { var u = window.firebase && window.firebase.auth && window.firebase.auth().currentUser; return u ? u.getIdToken() : Promise.resolve(''); }
            catch (_) { return Promise.resolve(''); }
          };
          var go = function () {
            return token().then(function (t) {
              var opt = { method: method, headers: {} };
              if (t) opt.headers['X-HO-Token'] = t;
              if (body != null && method !== 'GET') { opt.body = body; opt.headers['Content-Type'] = 'application/json'; }
              if (signal) opt.signal = signal;
              return of(SRV + m[1], opt);
            });
          };
          // the free server sleeps when idle: one retry after a short wait covers the wake-up
          return go().then(function (r) {
            return (r.status === 502 || r.status === 503 || r.status === 504) ? wait(6000).then(go) : r;
          }, function (e) {
            if (signal && signal.aborted) throw e;
            return wait(6000).then(go);
          });
        }
      }
    } catch (_) {}
    return of(input, init);
  };
})();
