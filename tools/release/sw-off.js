/* Snow Day: a start without wifi is switched off, or the release that is live now has none. This file deletes the copies of the
   game on the device and then itself. It must be answered at the address of sw.js: a browser that finds nothing there keeps what it has. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  try { for (const k of await caches.keys()) if (k.startsWith("snowday-")) await caches.delete(k); } catch (x) { /* no store: nothing is kept */ }
  await self.registration.unregister();
})()));
