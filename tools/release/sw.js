/* Snow Day: a start without wifi. tools/make_web.py puts this file at the top of the site; js/core/notices.js switches it on.
   The network always comes first. The copy kept here answers only when the network, or the server's files, do not: so a device
   that is online never sees an old game because of this file. Kept: the page and its versioned files (?v=), nothing else.
   Never a reply of /api/, never /teach/ or /legal/, and nothing about a child.
   A new release is kept under its own name; when it is complete the older copy goes. Until then the older, complete one stays.
   Switch it off: build with --no-offline. That puts a file here which deletes the copies and takes itself away. */
"use strict";
const HEAD = "snowday-game-", BASE = new URL("./", self.location).href, PAGE = BASE + "index.html";
const FILE = /^(?:js|css|lib|assets\/(?:models|textures|fonts))\/[\w./-]+$/, TYPES = { js: /javascript/, css: /css/ };
/** One of the game's own versioned files? */
const ours = (url) => { const u = new URL(url); return u.href.startsWith(BASE) && FILE.test(u.href.slice(BASE.length).split("?")[0]) && u.searchParams.has("v"); };
const isPage = (q) => q.mode === "navigate" && [BASE, PAGE].includes(q.url.split(/[?#]/)[0]);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const q = e.request, page = isPage(q);
  if (q.method !== "GET" || q.headers.has("range") || (!page && !ours(q.url))) return;
  const spare = () => caches.match(page ? PAGE : q.url).catch(() => undefined);
  e.respondWith(fetch(q).then(async (r) => (r.ok || r.type === "opaqueredirect" ? r : (await spare()) || r), async (why) => { const r = await spare(); if (r) return r; throw why; }));
});

let work = Promise.resolve();
self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (typeof d.keep !== "string" || !/^[\w.-]{1,40}$/.test(d.keep) || !Array.isArray(d.files)) return;
  e.waitUntil(work = work.then(() => keep(d.keep, d.files.filter((f) => typeof f === "string" && ours(f)).slice(0, 600))).catch(() => {}));
});
/** Keep the files the page has loaded (the browser still has them, so this costs next to nothing), then the page itself: it marks the copy as complete. */
async function keep(build, files) {
  const name = HEAD + build, c = await caches.open(name), have = new Set((await c.keys()).map((r) => r.url));
  try {
    for (const f of new Set(files)) {
      if (have.has(f)) continue;
      const r = await fetch(f), kind = TYPES[f.split("?")[0].split(".").pop()];
      if (!r.ok || r.redirected || (kind && !kind.test(r.headers.get("Content-Type") || ""))) throw new Error("not the file");   // a web filter's page in its place
      await c.put(f, r);
    }
    if (have.has(PAGE)) return;
    const r = await fetch(BASE, { cache: "no-cache" });
    if (!r.ok || r.redirected || !(await r.clone().text()).includes(`name="snowday-build" content="${build}"`)) throw new Error("another release by now");
    await c.put(PAGE, r);
    for (const k of await caches.keys()) if (k.startsWith(HEAD) && k !== name) await caches.delete(k);
  } catch (e) { if (!have.has(PAGE)) await caches.delete(name); }     // no half copy, also when the device is full
}
