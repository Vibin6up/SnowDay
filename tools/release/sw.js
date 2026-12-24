/* Snow Day: a start without wifi. tools/make_web.py puts this file at the top of the site; js/boot/notes.js switches it on.
   The site always comes first. The copy kept here answers only when there is NO answer at all: any answer of the site, also
   "not found" or "closed", is shown as it is. Kept: the page and its versioned files (?v=), nothing else. Never a reply of
   /api/, never /teach/ or /legal/, and nothing about a child.
   A copy cannot outlive its release: at each start the site is asked for sw-live.txt ("snowday <release>"). Any answer but the
   name of the copy's own release deletes the copy: another release is live, start without wifi is switched off, or the site is
   closed. A device that cannot ask uses its copy for DAYS after the last time the site named that release.
   Switched off for everybody: sh switch.sh offline off (docs/RELEASE.md, part 5). That and an older release answer with sw-off.js here. */
"use strict";
const DAYS = 14, HEAD = "snowday-game-", BASE = new URL("./", self.location).href, PAGE = BASE + "index.html", LIVE = BASE + "sw-live.txt";
const FILE = /^(?:js|css|lib|assets\/(?:models|textures|fonts))\/[\w./-]+$/, TYPES = { js: /javascript/, css: /css/ };
/** One of the game's own versioned files? */
const ours = (url) => { const u = new URL(url); return u.href.startsWith(BASE) && FILE.test(u.href.slice(BASE.length).split("?")[0]) && u.searchParams.has("v"); };
const isPage = (q) => q.mode === "navigate" && [BASE, PAGE].includes(q.url.split(/[?#]/)[0]);
const copied = new Set();                              // the pages that were opened from the copy: their files come from it too, so releases never mix

/** Delete every copy but this one. */
async function drop(but) { for (const k of await caches.keys()) if (k.startsWith(HEAD) && k !== but) await caches.delete(k); }
/** The release that the site names; "" for any other answer; null when there is no answer. */
async function live() {
  try {
    const r = await fetch(LIVE, { cache: "no-store", redirect: "manual" }), m = r.ok && /^snowday ([\w.-]{1,40})\s*$/.exec(await r.text());
    return m ? m[1] : "";
  } catch (e) { return null; }
}
const seen = (c) => c.put(LIVE, new Response(String(Date.now())));
async function check() {
  const now = await live(); if (now === null) return;
  await drop(HEAD + now);
  if (await caches.has(HEAD + now)) await seen(await caches.open(HEAD + now));
}
/** The page of a copy that is whole and not too old. A clock that jumped far counts as too old. */
async function spare() {
  for (const k of await caches.keys()) {
    if (!k.startsWith(HEAD)) continue;
    const c = await caches.open(k), t = await c.match(LIVE), page = await c.match(PAGE);
    if (page && t && Math.abs(Date.now() - (await t.text())) < DAYS * 864e5) return page;
    if (page) await caches.delete(k);
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// One thing at a time: a check and a copy in the making must not cross.
let work = Promise.resolve();
const next = (fn) => (work = work.then(fn).catch(() => {}));

self.addEventListener("fetch", (e) => {
  const q = e.request; if (q.method !== "GET") return;
  if (isPage(q)) {
    e.respondWith((async () => {
      try { const r = await fetch(q); e.waitUntil(next(check)); return r; }
      catch (why) {
        const r = await spare().catch(() => undefined); if (!r) throw why;
        copied.add(e.resultingClientId); return r;
      }
    })());
  } else if (!q.headers.has("range") && ours(q.url)) {
    const kept = () => caches.match(q.url).catch(() => undefined);
    e.respondWith((async () => {
      if (copied.has(e.clientId)) { const r = await kept(); if (r) return r; }
      try { return await fetch(q); } catch (why) { const r = await kept(); if (r) return r; throw why; }
    })());
  }
});

self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (typeof d.keep !== "string" || !/^[\w.-]{1,40}$/.test(d.keep) || !Array.isArray(d.files)) return;
  e.waitUntil(next(() => keep(d.keep, d.files.filter((f) => typeof f === "string" && ours(f)).slice(0, 600))));
});
/** Keep the files the page has loaded (the browser still has them, so this costs next to nothing), then the page itself: it marks the copy as whole. */
async function keep(build, files) {
  const name = HEAD + build, have = new Set((await caches.has(name)) ? (await (await caches.open(name)).keys()).map((r) => r.url) : []);
  files = [...new Set(files)].filter((f) => !have.has(f));
  if (have.has(PAGE) && !files.length) return;
  if ((await live()) !== build) return;                // a page of a release that is not live any more is never kept
  const c = await caches.open(name);
  try {
    for (const f of files) {
      const r = await fetch(f), type = r.headers.get("Content-Type") || "", kind = TYPES[f.split("?")[0].split(".").pop()];
      if (!r.ok || r.redirected || /text\/html/.test(type) || (kind && !kind.test(type))) throw new Error("not the file");   // a web filter's page in its place
      await c.put(f, r);
    }
    if (have.has(PAGE)) return;
    const r = await fetch(BASE, { cache: "no-cache" });
    if (!r.ok || r.redirected || !(await r.clone().text()).includes(`name="snowday-build" content="${build}"`)) throw new Error("another release by now");
    await seen(c); await c.put(PAGE, r); await drop(name);
  } catch (e) { if (!have.has(PAGE)) await caches.delete(name); }     // no half copy, also when the device is full
}
