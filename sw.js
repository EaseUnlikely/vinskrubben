// Ersätter den gamla appens service worker: tar bort den sparade appen och avregistrerar sig.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (/^(skal|vendor)-/.test(n)) await caches.delete(n);
  await self.clients.claim();
  const sidor = await self.clients.matchAll({ type: "window" });
  await self.registration.unregister();
  for (const s of sidor) s.navigate(s.url).catch(() => {});
})()));
