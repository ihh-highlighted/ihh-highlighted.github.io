// Makes the app installable and lets the "export finished" notification work.
// Nothing is stored: every file is checked with the server on each load, so an update shows up straight away.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || r.headers.has("range")) return;
  if (new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r, { cache: "no-cache" }).catch(() => fetch(r)));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow("./index.html"))));
});
