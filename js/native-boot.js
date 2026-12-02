// Loaded only by the iPhone app (scripts/build-app.sh adds it to the app's page, first thing in <head>).
// 1. Marks the page .native, before anything is drawn (style.css: app-only rules).
// 2. Keeps the game safe: iOS can clear a web view's localStorage when the phone is low on space, so every save
//    (the game, your hand order, settings) is copied into the app's own storage (Capacitor Preferences) too.
//    If localStorage comes back empty, the saves are put back and the page reloads once, before the game shows.
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !C.nativePromise) return;
  document.documentElement.classList.add("native");
  // (this runs before @capacitor/core's registerPlugin exists, so it calls the plugin through the bridge directly)
  var call = function (method, options) { return C.nativePromise("Preferences", method, options || {}); };
  var P = { set: function (o) { return call("set", o); }, get: function (o) { return call("get", o); },
            remove: function (o) { return call("remove", o); }, keys: function () { return call("keys"); } };
  var PREFIX = "mahjong-coach:";
  var set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
  var ours = function (s, k) { return s === window.localStorage && String(k).indexOf(PREFIX) === 0; };
  var quiet = function () { /* the copy is a backup: never let it get in the game's way */ };
  Storage.prototype.setItem = function (k, v) {
    set.call(this, k, v);
    if (ours(this, k)) P.set({ key: String(k), value: String(v) }).catch(quiet);
  };
  Storage.prototype.removeItem = function (k) {
    remove.call(this, k);
    if (ours(this, k)) P.remove({ key: String(k) }).catch(quiet);
  };
  try {
    var have = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k.indexOf(PREFIX) === 0) { have[k] = true; P.set({ key: k, value: localStorage.getItem(k) }).catch(quiet); }
    }
    P.keys().then(function (r) {
      var lost = r.keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && !have[k]; });
      if (!lost.length) return;
      return Promise.all(lost.map(function (k) {
        return P.get({ key: k }).then(function (g) { if (g.value != null) set.call(localStorage, k, g.value); });
      })).then(function () { location.reload(); });
    }).catch(quiet);
  } catch (e) { /* storage unavailable */ }
})();
