/* Snow Day, before everything else: can this browser play, and did every file arrive? If not, one calm screen says so,
   with a picture, one short sentence and, for a grown-up, a code (the list is in docs/START-SCREENS.md).
   Old browsers must be able to read this file: ES5 only (tools/test_boot.py checks), and nothing from the game in it.
   Styles are set from here, because a style file may be what is missing. Once the game is up, notes.js takes over. */
(function () {
  "use strict";
  var win = window, doc = document, root = doc.documentElement, me = doc.currentScript, nav = win.performance && performance.navigation;
  var again = !nav || nav.type === 1;   // the page was loaded once more already: no second try by itself, so never a loop
  var over = false, up = false, box = null, seen = -1, start = +new Date(), was = start, idle = 0, timer = 0, home = "", mark;
  var IDLE = 30000;                     // no file for this long, with somebody looking: something hangs
  /* Only these can stop the start: without one of them there is no title or no town. Any other file that does not come costs its
     own part (one game, the voice), and the rest plays. tools/test_boot.py takes away every file of index.html in turn and fails
     when this list is not exactly the files that matter, so a new file needs no entry unless the town needs it. */
  var NEED = /(?:css\/style\.css|lib\/three\.min\.js|js\/main\.js|js\/core\/(?:util|diagnostics|audio|save|engine|kid|ui|hub|games|town)\.js)$/;
  var boot = win.SDBoot = { need: NEED, lost: [] };   // lost: what did not come, for notes.js
  var AGAIN = "Try again", NET = "Check the internet connection and the school’s web filter, then try again.";
  /* code: [small picture beside the snowman, the sentence, the button, the line for a grown-up] */
  var SAY = {
    "": ['<path d="M42 14v56M18 28l48 28M66 28L18 56" stroke="#3f8fd6"/>', "Getting the snow ready…"],
    "SD-3D": ['<path d="M8 14h68v52H8z" fill="#bfe0f7"/><path d="M14 60l18-26 14 18 8-10 14 18z" fill="#fff"/><path d="M22 20l42 42M64 20L22 62" stroke="#c22a3a" stroke-width="8"/>', "Snow Day can’t draw its pictures here. Please get a grown-up.", AGAIN, "3D graphics (WebGL) are off, blocked or missing in this browser. Close other tabs, restart the device, or use another device."],
    "SD-OLD": ['<path d="M8 12h68v46H8zM30 72h24" fill="#bfe0f7"/><path d="M42 50V24M30 34l12-12 12 12" stroke="#1f7a48" stroke-width="7"/>', "This device needs an update. Please get a grown-up.", "", "This browser is too old for Snow Day. Update the browser or the device: iPad and iPhone need iOS 15.4 or newer."],
    "SD-LOAD": ['<path d="M22 60a14 14 0 0 1 0-28 20 20 0 0 1 38-4 16 16 0 0 1 2 32z" fill="#bfe0f7"/><path d="M42 40v32M31 61l11 12 11-12" stroke="#c22a3a" stroke-width="7"/>', "Some of the snow is missing. Let’s try again!", AGAIN, "A part of the game did not arrive, or a damaged one did. " + NET + " If it keeps coming back, update the browser."],
    "SD-NET": ['<path d="M10 34a46 46 0 0 1 64 0M22 48a28 28 0 0 1 40 0M42 64v1" stroke-width="7"/><path d="M14 12l56 56" stroke="#c22a3a" stroke-width="8"/>', "There is no internet right now. Please get a grown-up.", AGAIN, "This device is offline. Snow Day starts by itself when the connection is back."],
    "SD-START": ['<path d="M64 26a28 28 0 1 0 6 22M68 10v18H50" stroke="#1f7a48" stroke-width="7"/>', "Oops, the snow slipped. Let’s try again!", AGAIN, "The game did not start. If this comes back, restart the device and tell us the code."]
  };

  function el(tag, css, text) { var e = doc.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; }
  function gone(id) { var e = doc.getElementById(id); if (e) e.parentNode.removeChild(e); }
  /** The screen for a code; "" is the one while loading. It lies beside <body>, so it also works before there is one, and what is behind it cannot be reached. */
  function show(code) {
    var s = SAY[code], pic, h, b, first;
    gone("bootCard");
    root.style.visibility = "hidden";
    box = el("div", "visibility:visible;position:fixed;z-index:2147483647;top:0;left:0;right:0;bottom:0;overflow:auto;box-sizing:border-box;padding:3vh 5vw;text-align:center;color:#1d2b4f;background:#e4effb;font-family:Andika,'Trebuchet MS',Verdana,sans-serif;outline:0");
    box.id = "bootCard"; box.dir = "ltr"; box.setAttribute("data-code", code);
    box.setAttribute("role", code ? "alertdialog" : "status"); box.setAttribute("aria-labelledby", "bootSay");
    pic = el("div", "height:36vh;min-height:110px;max-height:300px");
    pic.innerHTML = '<svg viewBox="0 0 210 160" width="100%" height="100%" aria-hidden="true" focusable="false"><g fill="none" stroke="#1d2b4f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><circle cx="66" cy="112" r="42" fill="#fff"/><circle cx="66" cy="54" r="28" fill="#fff"/><path d="M40 32h52M50 30V8h32v22z" fill="#d93a48"/><path d="M56 50v1M76 50v1M66 100v1M66 120v1" stroke-width="8"/><path d="M66 58l20 5-20 4z" fill="#ff9d3c" stroke-width="3"/><path d="M104 96l22-22"/><g transform="translate(122 8)">' + s[0] + "</g></g></svg>";
    box.appendChild(pic);
    h = el("h1", "margin:2vh auto;max-width:22em;font-size:1.9rem;line-height:1.3;outline:0", s[1]); h.id = "bootSay"; h.tabIndex = -1; box.appendChild(h);
    if (s[2]) {
      first = b = el("button", "box-sizing:border-box;max-width:94%;min-height:3em;margin:8px 0;padding:.5em 1.3em;font-family:inherit;font-weight:bold;font-size:1.6rem;line-height:1.2;color:#fff;background:#1f7a48;border:4px solid #1d2b4f;border-radius:3em;cursor:pointer", "↻ " + s[2]);
      b.type = "button"; b.id = "bootAgain"; b.setAttribute("aria-label", s[2]); b.onclick = function () { location.reload(); };
      b.onfocus = function () { b.style.outline = "6px solid #ffb422"; }; b.onblur = function () { b.style.outline = ""; };
      box.appendChild(b);
    }
    if (code) {
      h = el("p", "margin:3vh auto 0;max-width:46em;font-size:1rem;line-height:1.5", "For a grown-up: " + s[3] + " Code: "); h.id = "bootAdult"; h.appendChild(el("b", "white-space:nowrap", code)); box.appendChild(h);
      hear(s[1]);
    }
    root.appendChild(box);
    if (code) (first || doc.getElementById("bootSay")).focus();
  }
  /** A button that reads the sentence, when the device has a voice of its own (others would send the text to a company). */
  function hear(text) {
    var syn = win.speechSynthesis, b;
    function add() {
      var i, v = syn.getVoices() || [];
      for (i = 0; i < v.length && !(v[i].localService && /^en/i.test(v[i].lang)); i++);
      if (b || i >= v.length) return;
      b = el("button", "min-width:3em;min-height:3em;margin:8px;padding:.5em;font-size:1.6rem;line-height:1.2;color:#1d2b4f;background:#fff;border:4px solid #1d2b4f;border-radius:3em;cursor:pointer", "🔊");
      b.type = "button"; b.id = "bootHear"; b.setAttribute("aria-label", "Read it to me");
      b.onclick = function () { var u = new SpeechSynthesisUtterance(text); u.voice = v[i]; u.lang = v[i].lang; syn.cancel(); syn.speak(u); };
      box.insertBefore(b, doc.getElementById("bootAdult") || box.lastChild);
    }
    try { add(); syn.onvoiceschanged = add; } catch (e) { /* no voice: the picture and the sentence stay */ }
  }

  /** The end: nothing more is loaded or run, so no half a game can start. */
  function stop(code) { over = true; clearInterval(timer); if (win.stop) win.stop(); show(code); }
  /** Something went wrong that a second try may cure: once by itself, then the screen. */
  function fail(code) {
    if (over || up) return;
    if (navigator.onLine === false) { stop("SD-NET"); win.addEventListener("online", function () { location.reload(); }); }
    else if (again) stop(code);
    else { stop(""); setTimeout(function () { location.reload(); }, 1500); }
  }
  function ours(url) { return !!url && String(url).indexOf(home) === 0; }
  /** A file did not come, or what came is not a script. One new try for any; after that only a file the town needs stops the start. */
  function missing(url) {
    var file = String(url).slice(home.length).replace(/[?#].*/, "");
    if (NEED.test(file) || (!again && navigator.onLine !== false)) fail("SD-LOAD");
    else if (boot.lost.indexOf(file) < 0) boot.lost.push(file);
  }

  function draws() {
    var c = doc.createElement("canvas"), gl = null, x;
    try { gl = c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl"); } catch (e) { /* blocked */ }
    if (!gl || gl.isContextLost()) return false;
    x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext();   // give the memory back now
    return true;
  }
  function started() {
    var SD = win.SD, t = doc.getElementById("title");
    return !!(SD && SD.App && t && (!t.hidden || SD.App.mode !== "title"));
  }
  function tick() {
    var now = +new Date(), gap = now - was, n = win.performance.getEntriesByType("resource").length, s;
    if (started()) {
      up = true; clearInterval(timer);
      gone("bootPlain"); gone("bootCard"); root.style.visibility = "";
      s = doc.createElement("script"); s.src = me.src.replace("check.js", "notes.js"); doc.head.appendChild(s);
      return;
    }
    was = now;
    if (n !== seen || gap > 5000 || gap < 0) { seen = n; idle = 0; }   // a file came, or the lid was shut
    else if (!doc.hidden) idle += gap;
    if (idle > IDLE) {
      idle = -1e15;                     // said once
      if (!again) fail("SD-LOAD");
      else show(win.SD && win.SD.App ? "SD-START" : "SD-LOAD");   // loading goes on behind it: if the rest does come, the game starts
    } else if (!box && now - start > 1200) show("");
  }

  // Below Safari 14.1, Chrome 87 or Firefox 77 the layout breaks. Nothing older than iOS 15.4 is promised or tested; 14.1 to 15.3 may try.
  if (!win.addEventListener || !me || !win.CSS || !CSS.supports || !CSS.supports("inset", "0px") || !"".replaceAll) { stop("SD-OLD"); return; }
  if (!draws()) { stop("SD-3D"); return; }
  home = me.src.replace(/js\/boot\/.*$/, "");
  /* The page's styles stand in the body (see index.html), but the game adds later ones at the end of the head, where they would lose
     against them. They go behind them, as they are meant to. What is put in front of the empty link (tokens.css) stays there. */
  mark = doc.querySelector("link:not([href])");
  new MutationObserver(function (list) {
    list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeName === "LINK" && n.rel === "stylesheet" && mark && (mark.compareDocumentPosition(n) & 4)) doc.body.appendChild(n); }); });
  }).observe(doc.head, { childList: true });
  doc.addEventListener("error", function (e) {   // only files of the page itself. What the game asks for later is that feature's own business
    var t = e.target;
    if (over || up || doc.readyState === "complete") return;
    if ((t.nodeName === "SCRIPT" && !t.async && ours(t.src)) || (t.nodeName === "LINK" && !t.onerror && ours(t.href))) missing(t.src || t.href);
  }, true);
  win.addEventListener("error", function (e) {
    var m = String(e.message);
    if (over) { e.preventDefault(); return; }
    if (up || !ours(e.filename)) return;
    if (/WebGL/i.test(m)) { e.preventDefault(); stop("SD-3D"); }
    else if (/SyntaxError/.test(m)) { e.preventDefault(); missing(e.filename); }   // cut off, or a web filter's own answer in its place
  });
  doc.addEventListener("DOMContentLoaded", function () { if (!over && !(win.SD && win.SD.App)) fail("SD-START"); });
  timer = setInterval(tick, 250);
})();
