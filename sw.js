// Service worker: appskalet fungerar utan nät, och delningar från Android tas emot här.
// VERSION och VENDOR sätts av "node verktyg/version.mjs". Kör det före varje publicering.
const VERSION = "72d3a3b202";
const SKAL = `skal-${VERSION}`;
const VENDOR = "vendor-cb4909c7b1";
const ROT = new URL("./", self.location).href;
const FILER = [
  "./", "config.js", "manifest.webmanifest", "css/app.css",
  "js/app.js", "js/auth.js", "js/avlasning.js", "js/bilder.js", "js/dom.js", "js/idb.js", "js/navigering.js", "js/tillstand.js", "js/utkast.js",
  "js/ren/forslag.js", "js/ren/inkop.js", "js/ren/modell.js", "js/ren/sammanslag.js", "js/ren/sok.js", "js/ren/sokvag.js",
  "js/store/fel.js", "js/store/local.js", "js/store/onedrive.js",
  "js/vyer/delar.js", "js/vyer/formular.js", "js/vyer/inkop.js", "js/vyer/ovrigt.js", "js/vyer/post.js", "js/vyer/start.js",
  "vendor/msal/msal-browser.min.js", "ikoner/ikon.svg", "ikoner/ikon-180.png", "ikoner/ikon-192.png",
];
const SKALADRESSER = new Set(FILER.map((f) => new URL(f, ROT).href));
const LOKALT = ["localhost", "127.0.0.1"].includes(self.location.hostname);

self.addEventListener("install", (e) => {
  // Versionen i adressen går förbi webbvärdens mellanlagring, så att gammal och ny kod aldrig blandas.
  e.waitUntil((async () => {
    const c = await caches.open(SKAL);
    await Promise.all(FILER.map(async (f) => {
      const ren = new URL(f, ROT).href;
      const s = await fetch(new Request(`${ren}?v=${VERSION}`, { cache: "reload" }));
      if (!s.ok) throw new Error(`${f} kunde inte hämtas`);
      await c.put(ren, s);
    }));
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (/^(skal|vendor)-/.test(n) && n !== SKAL && n !== VENDOR) await caches.delete(n);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => { if (e.data === "byt") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  // Allt utanför appens egen mapp går direkt till nätet: Graph, inloggning och nedladdningar cachas aldrig.
  if (!url.href.startsWith(ROT)) return;
  const vag = url.href.slice(ROT.length).split(/[?#]/)[0];
  if (request.method === "POST" && vag === "dela") { e.respondWith(taEmot(request)); return; }
  if (request.method !== "GET" || vag.startsWith("api/") || vag.startsWith("auth.html") || vag === "js/auth-svar.js") return;
  if (request.mode === "navigate") {
    if (vag === "" || vag === "index.html" || vag === "dela") e.respondWith(skal(new URL("./", ROT).href, request));
    return;
  }
  if (vag.startsWith("vendor/") && !SKALADRESSER.has(url.origin + url.pathname)) { e.respondWith(hamtaVendor(request)); return; }
  const ren = url.origin + url.pathname;
  if (SKALADRESSER.has(ren)) e.respondWith(skal(ren, request));
});

async function skal(adress, request) {
  const cache = await caches.open(SKAL);
  if (LOKALT) { // under utveckling: alltid färsk kod när servern svarar
    try { const s = await fetch(request); if (s.ok) { await cache.put(adress, s.clone()); return s; } } catch { /* offline */ }
  }
  return (await cache.match(adress)) ?? fetch(request);
}
/** Stora bibliotek för avläsning sparas första gången de används. */
async function hamtaVendor(request) {
  const cache = await caches.open(VENDOR);
  const traff = await cache.match(request, { ignoreSearch: true });
  if (traff) return traff;
  const svar = await fetch(request);
  if (svar.status === 200) await cache.put(request, svar.clone()).catch(() => {});
  return svar;
}

/** Sparar det delade i IndexedDB (samma databas som js/idb.js) och öppnar appen. */
async function taEmot(request) {
  try {
    const f = await request.formData();
    const filer = [];
    for (const v of f.getAll("filer")) if (typeof v !== "string" && v.size) filer.push({ namn: v.name, mime: v.type, blob: new Blob([await v.arrayBuffer()], { type: v.type }) });
    const text = (n) => { const v = f.get(n); return typeof v === "string" ? v.slice(0, 200000) : ""; };
    const d = { title: text("title"), text: text("text"), url: text("url"), filer, tid: Date.now() };
    if (filer.length || d.title || d.text || d.url) await spara(d);
  } catch (e) { console.error("Delningen kunde inte tas emot", e); }
  return Response.redirect(new URL("./?delat=1", ROT).href, 303);
}
function spara(d) {
  return new Promise((klar, fel) => {
    const r = indexedDB.open("vinskrubben-delning", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("delningar", { autoIncrement: true });
    r.onerror = () => fel(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction("delningar", "readwrite");
      t.objectStore("delningar").add(d);
      t.oncomplete = () => { r.result.close(); klar(); };
      t.onerror = t.onabort = () => { r.result.close(); fel(t.error); };
    };
  });
}
