// Enkel service worker: gör appen installerbar och cachar skalet.
// API-anrop går alltid mot nätet.
const CACHE = "nyhetslasare-v102";
const SHELL = ["./", "index.html", "style.css", "app.js", "icon.svg", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.includes("/api/") || url.origin !== location.origin) return;
  // Nätet först, cache som reserv (så att uppdateringar syns direkt)
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});

// ---------- Larm (webbaviseringar) ----------
// Ett tryck på aviseringen öppnar artikeln; knappen "Öppna appen" öppnar appen.
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    m = { title: e.data?.text() };
  }
  e.waitUntil(
    self.registration.showNotification(m.title || "Nyhetsläsaren", {
      body: m.body || "",
      tag: m.tag,
      icon: "icon.svg",
      badge: "icon.svg",
      data: { url: m.url || "" },
      actions: m.url ? [{ action: "app", title: "Öppna appen" }] : [],
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const app = new URL("./", self.registration.scope).href;
  const url = e.action === "app" || !e.notification.data?.url ? app : e.notification.data.url;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = url === app && wins.find((w) => w.url.startsWith(app));
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
