/* Snow Day, once the game is up (js/boot/check.js loads this): things that are not right but do not stop the game. The child
   plays on; a small line on the title card tells a grown-up, with a code (docs/START-SCREENS.md):
     SD-SAVE    nothing can be saved here        SD-COOKIE  cookies are blocked, so signing in will not work
     SD-SOUND   the browser keeps sound off      SD-SLOW    the picture is slow: the game went to its fastest look
     SD-LOAD    a file did not come that the town can do without
   Every code is also written down once in SD.Diag (this device only). */
(function (SD) {
  "use strict";
  const E = SD.E, A = SD.A, $ = (id) => document.getElementById(id), on = new Set();
  const TEXT = {
    "SD-SAVE": "Progress can’t be saved on this device: the browser’s storage is blocked or full.",
    "SD-COOKIE": "Cookies are blocked, so signing in will not work. Playing as a guest still works.",
    "SD-SOUND": "This browser keeps the sound off. Some questions are only read aloud, so they need it: check the volume and the sound setting for this site.",
    "SD-SLOW": "The picture is slow here, so the game uses its fastest look and may still run slowly. Close other tabs and programs.",
    "SD-LOAD": "Some parts of the game did not arrive. The rest works. Check the school’s web filter, then load the page again.",
    soft: " Graphics acceleration seems to be off in this browser’s settings."
  };
  let soft = false, line = null, was = "";

  function set(code, yes) {
    if (yes && !on.has(code)) { on.add(code); SD.Diag.note("start " + code); } else if (!yes) on.delete(code);
  }
  /** One small paragraph at the foot of the title card, so it can never lie over a button. */
  function write() {
    const text = on.size ? "For a grown-up: " + Array.from(on, (c) => c + ": " + TEXT[c] + (c === "SD-SLOW" && soft ? TEXT.soft : "")).join(" ") : "";
    if (text === was) return;
    was = text;
    if (!line) { line = document.createElement("p"); line.id = "bootNote"; line.style.cssText = "margin:0;max-width:46em;font-size:.95rem;line-height:1.35;text-align:center;color:#1d2b4f"; $("saveNote").after(line); }
    line.textContent = text; line.hidden = !text;
  }

  /* ---------- A game whose file did not come ----------
     Its door in town stays, with its name. Whoever goes in gets the usual card at the end of a round, and is free to go on. */
  const NAMES = { snowball: ["Snowball Fight", "❄️"], snowman: ["Snowman Workshop", "☃️"], sled: ["Sled Hill", "🛷"], fishing: ["Ice Fishing", "🎣"], cocoa: ["Hot Cocoa Stand", "☕"], skating: ["Ice Skating", "⛸️"], studio: ["Beat Studio", "🎵"], delivery: ["Snowmobile Rally", "🏁"], bakery: ["Cookie Bakery", "🍪"] };
  const lost = (window.SDBoot && window.SDBoot.lost) || [];
  lost.forEach((file) => {
    SD.Diag.soft("start SD-LOAD " + file);
    const id = (/^js\/games\/(\w+)\.js$/.exec(file) || [])[1];
    if (!id || SD.Games.get(id)) return;
    const [name, icon] = NAMES[id] || [SD.U.cap(id), "❄️"];
    SD.Games.register({ id, name, icon, color: 0xbfe0f7, blurb: "", status: "stub", enter() { SD.Games.finish({ title: "This game can’t open right now", lines: ["Let’s play another one!"], broken: true }); } });
  });

  /* ---------- Sound: only after a tap can a browser be said to refuse it ---------- */
  let tapped = 0, pill = null;
  ["click", "touchend", "keydown"].forEach((n) => window.addEventListener(n, (e) => { if (!tapped && (n !== "keydown" || e.key === "Enter" || e.key === " ")) tapped = Date.now(); }, true));
  function sound() {
    const s = SD.save.settings, wanted = A.on && s.sound !== false, can = !!(window.AudioContext || window.webkitAudioContext);
    if (!tapped || Date.now() - tapped < 2000 || document.hidden) return;
    const off = wanted && !(A.ctx && A.ctx.state === "running");
    set("SD-SOUND", off);
    const show = off && can && ["title", "hub", "lodge"].includes(SD.App.mode);
    if (show && !pill) {
      pill = document.createElement("button"); pill.type = "button"; pill.id = "tapSound"; pill.className = "btn small";
      pill.innerHTML = '<span aria-hidden="true">🔇</span>Tap for sound';
      pill.onclick = () => { A.unlock(); setTimeout(sound, 300); };
    }
    if (!pill) return;
    pill.hidden = !show;
    // under the game's own sound button; on a narrow title that is where the logo stands, so there it goes into the card
    const inCard = SD.App.mode === "title" && innerWidth <= 640, host = inCard ? $("saveNote").parentNode : document.body;
    if (pill.parentNode !== host) {
      pill.style.cssText = inCard ? "flex:none" : "position:fixed;z-index:35;right:16px;top:calc(env(safe-area-inset-top,0px) + 88px)";
      host.insertBefore(pill, inCard ? $("saveNote") : null);
    }
  }

  /* ---------- A picture too slow to play ----------
     "auto" quality (engine.js) steps down below 30 frames a second, but leaves out frames longer than a quarter second, and
     needs half a minute for all its steps. Under SLOW_MS a frame the game's own clock runs behind (it counts at most 0.1 s a
     frame), so there we go to the fastest look at once. Measured numbers: docs/START-SCREENS.md. */
  const SLOW_MS = 83, SPAN = 4000;   // 83 ms = 12 frames a second
  /* A busy spell passes: after 12 s at 30 frames a second or better "auto" comes back, twice in a visit at most, so that it does
     not swing. Whatever is picked by hand in the settings wins: from then on this stays out of it. */
  const GOOD_MS = 34, BACK = 2;
  let last = 0, sum = 0, runs = 0, good = 0, backs = 0, ours = false, times = [];
  function span(mid) {
    if (E.lost) return true;
    if (SD.save.settings.quality !== "auto" || (ours && E.quality !== "low")) { ours = false; set("SD-SLOW", false); write(); return false; }
    runs = mid > SLOW_MS ? runs + 1 : 0; good = mid <= GOOD_MS ? good + 1 : 0;
    if (!ours && runs >= 2 && E.quality === "auto") {
      E.applyQuality("low"); ours = true; good = 0;
      const gl = E.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
      soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : "");
      set("SD-SLOW", true); write();
    } else if (ours && good >= 3 && backs < BACK) { backs++; ours = false; runs = 0; E.applyQuality("auto"); set("SD-SLOW", false); write(); }
    return true;
  }
  function watch(now) {
    const ms = now - last; last = now;
    if (document.hidden || ms > 5000 || ms <= 0) { sum = 0; times = []; }   // nobody looking, or the lid was shut
    else { times.push(ms); sum += ms; }
    if (sum >= SPAN) {
      times.sort((a, b) => a - b); const mid = times[times.length >> 1]; sum = 0; times = [];
      if (!span(mid)) return;
    }
    requestAnimationFrame(watch);
  }

  /** navigator.cookieEnabled says yes even where Chrome's site settings block them: so put one down, look, take it away. */
  function cookies() {
    try {
      document.cookie = "sd_try=1; path=/; SameSite=Lax"; const yes = /(?:^|; )sd_try=1/.test(document.cookie);
      document.cookie = "sd_try=; path=/; SameSite=Lax; expires=Thu, 01 Jan 1970 00:00:00 GMT"; return yes;
    } catch (e) { return false; }
  }

  function look() { set("SD-SAVE", SD.save.canSave === false); sound(); write(); }
  set("SD-COOKIE", !cookies()); set("SD-LOAD", lost.length > 0);
  look(); setInterval(look, 1000);
  if (!/[?&]perf=lap\b/.test(location.search)) requestAnimationFrame((t) => { last = t; requestAnimationFrame(watch); });

  /* ---------- A copy of the game for a start without wifi (tools/release/sw.js), only in a built release ---------- */
  const build = document.querySelector('meta[name="snowday-build"]'), sw = navigator.serviceWorker;
  if (build && document.querySelector('meta[name="snowday-offline"]') && sw && window.isSecureContext) {
    try { performance.setResourceTimingBufferSize(1500); } catch (e) { /* the list may end early: the rest is kept next time */ }
    const keep = (r) => { if (r.active && !SD.Assets.status().pending.length) r.active.postMessage({ keep: build.content, files: performance.getEntriesByType("resource").map((x) => x.name) }); };
    /* update(): where another tab still runs a page from before the worker was taken away, register() alone brings the old one back without a look at the file. */
    const go = () => sw.register("sw.js", { updateViaCache: "none" }).then((r) => { r.update().catch(() => {}); sw.ready.then(keep); setInterval(() => keep(r), 60000); }).catch(() => { /* not allowed here: the game needs the net to start */ });
    setTimeout(go, 5000);
  }
})(window.SD);
