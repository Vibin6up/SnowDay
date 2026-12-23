/* Snow Day, once the game is up (js/boot/check.js loads this): things that are not right but do not stop the game. The child
   plays on; a small line on the title card tells a grown-up, with a code (docs/START-SCREENS.md):
     SD-SAVE    nothing can be saved here        SD-COOKIE  cookies are blocked, so signing in will not work
     SD-SOUND   the browser keeps sound off      SD-SLOW    the picture is slow: the game went to its fastest look
   Every code is also written down once in SD.Diag (this device only). */
(function (SD) {
  "use strict";
  const E = SD.E, A = SD.A, $ = (id) => document.getElementById(id), on = new Set();
  const TEXT = {
    "SD-SAVE": "Progress can’t be saved on this device: the browser’s storage is blocked or full.",
    "SD-COOKIE": "Cookies are blocked, so signing in will not work. Playing as a guest still works.",
    "SD-SOUND": "This browser keeps the sound off. Kindergarten questions are read aloud, so they need it: check the volume and the sound setting for this site.",
    "SD-SLOW": "The picture is slow here, so the game uses its fastest look and may still run slowly. Close other tabs and programs.",
    soft: " Graphics acceleration seems to be off in this browser’s settings."
  };
  let soft = false, line = null, was = "";

  function set(code, yes) {
    if (yes && !on.has(code)) { on.add(code); SD.Diag.note("start " + code); } else if (!yes) on.delete(code);
  }
  /** One small paragraph at the foot of the title card, so it can never lie over a button. */
  function write() {
    const text = on.size ? "For a grown-up: " + Array.from(on, (c) => TEXT[c] + (c === "SD-SLOW" && soft ? TEXT.soft : "") + " (" + c + ")").join(" ") : "";
    if (text === was) return;
    was = text;
    if (!line) { line = document.createElement("p"); line.id = "bootNote"; line.style.cssText = "margin:0;max-width:46em;font-size:.95rem;line-height:1.35;text-align:center;color:#1d2b4f"; $("saveNote").after(line); }
    line.textContent = text; line.hidden = !text;
  }

  /* ---------- Sound: only after a tap can a browser be said to refuse it ---------- */
  let tapped = 0, pill = null;
  ["click", "touchend", "keydown"].forEach((n) => window.addEventListener(n, () => { if (!tapped) tapped = Date.now(); }, true));
  function sound() {
    const s = SD.save.settings, wanted = A.on && s.sound !== false, can = !!(window.AudioContext || window.webkitAudioContext);
    if (!tapped || Date.now() - tapped < 2000 || document.hidden) return;
    const off = wanted && !(A.ctx && A.ctx.state === "running");
    set("SD-SOUND", off);
    const show = off && can && ["title", "hub", "lodge"].includes(SD.App.mode);
    if (show && !pill) {
      pill = document.createElement("button"); pill.type = "button"; pill.id = "tapSound"; pill.className = "btn small";
      pill.style.cssText = "position:fixed;z-index:35;right:16px;top:calc(env(safe-area-inset-top,0px) + 88px)";
      pill.innerHTML = '<span aria-hidden="true">🔇</span>Tap for sound';
      pill.onclick = () => { A.unlock(); setTimeout(sound, 300); };
      document.body.appendChild(pill);
    }
    if (pill) pill.hidden = !show;
  }

  /* ---------- A picture too slow to play ----------
     "auto" quality (engine.js) steps down below 30 frames a second, but leaves out frames longer than a quarter second, and
     needs half a minute for all its steps. Under SLOW_MS a frame the game's own clock runs behind (it counts at most 0.1 s a
     frame), so there we go to the fastest look at once. Measured numbers: docs/START-SCREENS.md. */
  const SLOW_MS = 83, SPAN = 4000;   // 83 ms = 12 frames a second
  let last = 0, sum = 0, runs = 0, times = [];
  function watch(now) {
    const ms = now - last; last = now;
    if (document.hidden || ms > 5000 || ms <= 0) { sum = 0; times = []; }   // nobody looking, or the lid was shut
    else { times.push(ms); sum += ms; }
    if (sum >= SPAN) {
      times.sort((a, b) => a - b); const mid = times[times.length >> 1]; sum = 0; times = [];
      runs = mid > SLOW_MS && !E.lost ? runs + 1 : 0;
      if (runs === 2) {
        if (E.quality === "auto") {      // a look the teacher chose stays
          E.applyQuality("low");
          const gl = E.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
          soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : "");
          set("SD-SLOW", true); write();
        }
        return;
      }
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
  set("SD-COOKIE", !cookies());
  look(); setInterval(look, 1000);
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(watch); });
})(window.SD);
