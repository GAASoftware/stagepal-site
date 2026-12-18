// StagePal (tarayıcı sürümü) – internetsiz çalışma
const C = "stagepal-app-202612182055";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("stagepal-app-") && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if(e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if(u.origin !== self.location.origin) return;
  if(u.pathname.endsWith("/revoked.json")) return;   // iptal listesi her zaman internetten
  // sayfa: önce internet (yeni sürüm hemen gelsin), 4 sn içinde gelmezse ya da internet yoksa kayıtlı sürüm: sahnede asla beklemez
  if(e.request.mode === "navigate") {
    const net = fetch(e.request.url, { cache: "no-store", credentials: "same-origin" }).then(r => { if(r && r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put("./index.html", copy)); } return r; });
    const cached = () => caches.open(C).then(c => c.match("./index.html"));
    e.respondWith(Promise.race([net, new Promise(ok => setTimeout(ok, 4000, null))]).then(r => r || cached().then(h => h || net)).catch(() => cached()));
    return;
  }
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if(r && r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
