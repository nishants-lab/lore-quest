/* Offline support. Network first so new questions show up right away; cached copy when offline. */
var PREFIX = "lore-quest-";
var CACHE = PREFIX + "v7";
var SHELL = ["./", "index.html", "css/styles.css", "js/engine.js", "js/app.js", "js/questions.js", "manifest.webmanifest", "icons/icon.svg", "fonts/eb-garamond.woff2", "fonts/eb-garamond-italic.woff2"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  var scope = new URL(self.registration.scope);
  if (url.pathname.indexOf(scope.pathname) !== 0) return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(e.request, copy); }));
      return res;
    }
    return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || res; });
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match("index.html"); });
  }));
});
