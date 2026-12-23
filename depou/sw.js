// Ține aplicația disponibilă și fără internet. Întâi încearcă rețeaua (ca să vină versiunile noi),
// iar dacă nu e semnal, folosește copia salvată.
const CACHE = "depou-v6";
const FISIERE = ["./", "index.html", "stil.css", "app.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "vendor/qrcode.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FISIERE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
