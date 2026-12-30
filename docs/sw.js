"use strict";

/* OSIRIS Shopping Intelligence 3.0 — Service Worker
 * Estrategia estricta Network-First para documentos HTML y data/state.json
 * para garantizar precios frescos en vivo y respaldo offline transparente.
 */
const SW_CACHE = "osiris-shopping-intel-v3.0.0";
const SHELL_ASSETS = [
  "./",
  "./css/dashboard-30.css",
  "./js/app-30.js",
  "./manifest.webmanifest",
  "./assets/icons/favicon.svg",
  "./assets/icons/icon-192.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SW_CACHE).then(function (cache) {
      return cache.addAll(SHELL_ASSETS).catch(function () {});
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          return k !== SW_CACHE ? caches.delete(k) : Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isHtmlNav = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
  const isLiveState = url.pathname.indexOf("/data/state.json") !== -1;

  if (isHtmlNav || isLiveState) {
    event.respondWith(
      fetch(req)
        .then(function (netRes) {
          if (netRes && netRes.ok) {
            const copy = netRes.clone();
            caches.open(SW_CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
          }
          return netRes;
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            return cached || caches.match("./");
          });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      const fetchPromise = fetch(req)
        .then(function (netRes) {
          if (netRes && netRes.ok) {
            const copy = netRes.clone();
            caches.open(SW_CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
          }
          return netRes;
        })
        .catch(function () {
          return cached;
        });
      return cached || fetchPromise;
    })
  );
});
