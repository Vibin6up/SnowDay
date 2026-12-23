/* Snow Day core: the way in to the workspace (js/core/workspace/workspace.js), the full-screen page where a child works a
   question out. This file is small and always there: it knows the question on screen, shows the Board buttons, fetches the
   workspace the first time it is wanted, pauses the game under it, and places the helper charts on the question card.

   SD.Whiteboard.setQuestion(q, mode)     the question now on screen. mode "card" | "world" (in a game's own scene) | "lesson"
   SD.Whiteboard.setPick(q, list, pick)   for a question outside the card: the answers on offer, and pick(i), which must do what
                                          the child's own tap, steering or catch would have done. On the card the workspace
                                          presses the card's own buttons, so coins, second try and records are the card's.
   SD.Whiteboard.setPick(q, null, null, { back, note })   the game's answer is something to do, not a choice: the workspace then
                                          offers no answers, only the button back and one line that says what to do. */
(function (SD) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const FILE = "js/core/workspace/workspace.js", STYLE = "css/workspace.css";
  const Whiteboard = {};
  let curQ = null, curMode = null;
  let isOpenState = false, wanted = false;        // wanted: asked for, its file still on the way
  let prevPaused = null, focusBack = null;
  let how = null;                                 // { q, list, pick } from setPick
  let since = 0, spent = 0;                       // ms this question has been open in the workspace

  /* ---------- Fetching it ---------- */
  /* js/ and css/ are cached for a year on the live site: these links need the build's ?v= too (tools/make_web.py). */
  const stamp = () => { const m = document.querySelector('meta[name="snowday-build"]'); return m && m.content ? "?v=" + encodeURIComponent(m.content) : ""; };
  const got = {}, coming = {}; let ahead = 0;      // per file: a lost one is fetched again on the next try, the other is kept
  const fetchOne = (f) => (got[f] ? Promise.resolve() : coming[f] || (coming[f] = new Promise((ok, no) => {
    const css = f === STYLE, x = document.createElement(css ? "link" : "script");
    if (css) { x.rel = "stylesheet"; x.href = f + stamp(); } else x.src = f + stamp();
    x.onload = () => { got[f] = true; ok(); }; x.onerror = () => { coming[f] = null; x.remove(); no(new Error("could not load " + f)); };
    document.head.appendChild(x);
  })));
  const load = () => Promise.all([STYLE, FILE].map(fetchOne));
  /** Both files are in, and are what they should be: without its styles the page would be open but not to be seen. */
  function isReady() {
    if (!got[STYLE] || !got[FILE]) return false;
    const styled = getComputedStyle($("mathBoard")).position === "fixed";
    if (!SD.Workspace) got[FILE] = coming[FILE] = null;
    if (!styled) got[STYLE] = coming[STYLE] = null;
    return styled && !!SD.Workspace;
  }
  /* While it is on its way the child sees why the game stands still, and is never kept longer than WAIT. */
  const WAIT = 8000; let sign = null, limit = 0;
  function waiting(on) {
    clearTimeout(limit); if (sign) { sign.remove(); sign = null; }
    wanted = on; if (!on) return;
    sign = document.createElement("div"); sign.id = "boardWait"; sign.setAttribute("role", "status"); sign.textContent = "✏️ Opening the board…";
    sign.style.cssText = "position:fixed;z-index:61;left:50%;top:42%;transform:translate(-50%,-50%);padding:16px 28px;border:4px solid #1d2b4f;border-radius:24px;background:#fff;color:#1d2b4f;font:700 24px Andika,sans-serif;white-space:nowrap";
    document.body.appendChild(sign); limit = setTimeout(giveUp, WAIT);
  }
  function giveUp() {
    if (!wanted) return;
    [STYLE, FILE].forEach((f) => { if (!got[f]) coming[f] = null; });      // the next press asks afresh
    waiting(false); letGo(); SD.UI.toast("The board did not open. Try again!");
  }

  /* ---------- Where the button belongs ---------- */
  /** Every question, math or ELA, for everyone who works on screen. */
  Whiteboard.canShow = (q) => !!(q && q.answers && q.answers.length) && !(SD.Access && SD.Access.is && SD.Access.is("blind"));
  /** The banner gets the Board button only while it shows the question itself, not on "Tap the bowl!" and the like. */
  Whiteboard.canShowBanner = function (text) {
    if (text === undefined) { const b = $("banner"), t = $("bannerText"); text = b && t && b.classList.contains("show") ? t.textContent : ""; }
    return !!(curQ && curMode === "world" && curQ.title && String(text).includes(curQ.title) && Whiteboard.canShow(curQ));
  };
  const cardIsOpen = () => { const c = $("qCard"); return !!(c && c.classList.contains("open")); };
  const later = () => requestAnimationFrame(() => Whiteboard.positionBoard());
  function syncButtons() {
    const q = $("qBoardBtn"), b = $("bannerBoard");
    if (q) q.hidden = !(curMode === "card" && Whiteboard.canShow(curQ));
    if (b) b.hidden = !Whiteboard.canShowBanner();
  }
  ["qBoardBtn", "bannerBoard"].forEach((id) => {
    const b = $(id); if (!b) return;
    ["pointerdown", "pointerup"].forEach((t) => b.addEventListener(t, (e) => e.stopPropagation()));     // not a tap on the game
    b.addEventListener("click", (e) => { e.stopPropagation(); if (SD.A) { SD.A.unlock(); SD.A.sfx.tap(); } Whiteboard.toggle(); });
  });

  Whiteboard.setQuestion = function (q, mode) {
    const changed = curQ !== (q || null);
    curQ = q || null; curMode = mode || (q ? "card" : null);
    if (changed) { if (wanted) waiting(false); how = null; spent = 0; since = performance.now(); requestAnimationFrame(later); }
    if (!curQ && SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
    if ((changed || !curQ) && (isOpenState || prevPaused !== null)) Whiteboard.close();
    syncButtons();
    // fetched ahead while the child reads the first question, so that it opens at once and a lost connection matters less
    if (curQ && !ahead && !got[FILE]) ahead = setTimeout(() => { load().catch(() => {}); }, 1500);
  };
  Whiteboard.setPick = function (q, list, pick, task) { how = q && q === curQ ? { q, list, pick, task } : null; };

  /* ---------- Open and close ---------- */
  function hold() {        // the game stands still under it; under the card and in a lesson it stands still already
    if (prevPaused !== null || !SD.E) return;
    prevPaused = !!SD.E.paused; SD.E.paused = true;
    if (curMode === "world" && SD.A) { if (SD.A.rideAudio) SD.A.rideAudio(null, 0); if (SD.A.ambient) SD.A.ambient(null, 0); }
  }
  function letGo() {
    if (prevPaused !== null && SD.E) SD.E.paused = prevPaused;
    prevPaused = null;
  }
  /** Returns false when there is nothing to work on. The very first time it may take a moment to appear. */
  Whiteboard.open = function () {
    const board = $("mathBoard"), q = curQ;
    if (!board || isOpenState || !Whiteboard.canShow(q)) return isOpenState;
    if (!cardIsOpen()) hold();
    if (!isReady()) {
      if (!wanted) {
        waiting(true);
        load().then(() => { if (!wanted || curQ !== q) return; if (!isReady()) { giveUp(); return; } waiting(false); Whiteboard.open(); }, giveUp);
      }
      return true;
    }
    focusBack = document.activeElement;
    isOpenState = true; since = performance.now();
    board.hidden = false; board.classList.add("open"); document.body.classList.add("ws-on");
    SD.Workspace.show(board, q, {
      mode: curMode, list: curMode === "card" ? q.answers : how && how.pick ? how.list : [], pick: how ? how.pick : null,
      task: curMode === "card" || how && how.pick ? null : how && how.task || { back: "Back to the game", note: "Answer in the game." },
      close: Whiteboard.close
    });
    Whiteboard.positionBoard();
    return true;
  };
  Whiteboard.close = function () {
    if (wanted) waiting(false);
    const board = $("mathBoard"), was = isOpenState, f = document.activeElement;
    if (was) {
      const had = !f || f === document.body || board.contains(f);
      isOpenState = false; spent += performance.now() - since;
      SD.Workspace.hide();
      board.classList.remove("open"); board.hidden = true; document.body.classList.remove("ws-on");
      if (had && focusBack && focusBack.isConnected && focusBack.getClientRects().length) focusBack.focus({ preventScroll: true });
      focusBack = null;
    }
    letGo();
    // in a game a chart is opened with the workspace, over the scene, so it goes away with it
    if (was && !cardIsOpen() && SD.MathTools && SD.MathTools.close) SD.MathTools.close();
    Whiteboard.positionBoard();
  };
  Whiteboard.toggle = () => { if (isOpenState) Whiteboard.close(); else if (!wanted) Whiteboard.open(); };      // a second, impatient press does not call it off
  Whiteboard.isOpen = () => isOpenState;
  Whiteboard.mode = () => curMode;
  /** ms the child has worked on this question in the workspace. Games add it to their own time, which stood still. */
  Whiteboard.spent = () => Math.round(spent + (isOpenState ? performance.now() - since : 0));

  /* All keys belong to the workspace while it is open. This runs before the card's and the games' own key handlers. */
  window.addEventListener("keydown", (e) => {
    if (!isOpenState || ["confirm", "settings", "accessModal", "pinPad"].some((id) => $(id) && !$(id).hidden)) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey || /^[zy]$/i.test(e.key)) SD.Workspace.key(e);
    e.stopImmediatePropagation();
  }, true);

  /* ---------- A helper chart on the question card ----------
     While a chart is open the card takes the window below the HUD (class "work"): one line of title, the tools, then the
     answers at full size, so the chart covers nothing. The numbers go in --w* variables, so what layoutCard() in questions.js
     chose is still there afterwards. */
  const WANT = 300;                 // px between title and answers that a chart should get
  function stopWork() {
    const card = $("qCard");
    if (!card || !card.classList.contains("work")) return;
    card.classList.remove("work", "work-idle", "work-wrap");
    const q = curQ;
    // the card lays itself out again when the window changes size
    requestAnimationFrame(() => { if (cardIsOpen() && curQ === q && !card.classList.contains("work")) window.dispatchEvent(new Event("resize")); });
  }

  /** Give the card its work layout and return the free space between title and answers. */
  function cardSlot(hudBottom) {
    const card = $("qCard"), box = $("qAnswers"), title = $("qTitle"), feed = $("qFeed"), next = $("qNext");
    const W = window.innerWidth, H = window.innerHeight, n = box.children.length || 1, long = /long|rows/.test(box.dataset.size || "");
    const set = (k, v) => card.style.setProperty(k, v);
    card.classList.remove("dock-fix");
    card.classList.add("work");
    card.classList.toggle("work-idle", !(feed && feed.textContent.trim()) && !(next && !next.hidden));
    set("--wcols", long || W < 700 ? Math.min(2, n) : n);
    const texts = Array.from(box.querySelectorAll(".ans-t")), lp = parseFloat(getComputedStyle(card).getPropertyValue("--lp")) || 1;
    const below = hudBottom > 12 && H >= 560 ? hudBottom + 8 : 8;
    let slot = null;
    for (const [top, k] of [[below, 1], [8, 1], [8, 0.85], [8, 0.7]]) {
      set("--wh", Math.round(H - top - 14) + "px");
      set("--wk", k);
      card.classList.remove("work-wrap");
      let px = Math.max(20, Math.min(34, Math.max(22, W * 0.022) * lp) * k);
      const fits = () => { set("--wt", px + "px"); return title.scrollWidth <= title.clientWidth + 1; };
      while (!fits() && px > 16) px = Math.max(16, px - 1);
      if (!fits()) { px = 18; card.classList.add("work-wrap"); set("--wt", "18px"); }     // too long for one line at a size that can be read
      texts.forEach((t) => (t.style.fontSize = ""));
      let a = texts.length ? parseFloat(getComputedStyle(texts[0]).fontSize) : 0;
      while (a > 16 && texts.some((t) => t.scrollWidth > t.clientWidth + 1)) { a = Math.max(16, a * 0.93); texts.forEach((t) => (t.style.fontSize = a + "px")); }
      const h = card.querySelector(".q-head").getBoundingClientRect(), b = box.getBoundingClientRect();
      slot = { x: h.left, y: h.bottom + 6, w: h.width, h: b.top - 8 - h.bottom - 6 };
      if (slot.h >= WANT) break;
    }
    return slot;
  }

  /** Beside a chart the picture stays on the card: make it fit what the chart leaves. */
  function fitPicture(right) {
    const card = $("qCard"), b = $("qBody"), kid = b.firstElementChild;
    card.style.setProperty("--wdock", right + "px");
    for (let z = 1.3; z >= 0.4; z -= 0.1) {
      card.style.setProperty("--wbz", z.toFixed(2));
      if (!kid || (kid.getBoundingClientRect().height <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)) return;
    }
  }

  /** Place the open chart: in the workspace, or on the card. False when neither is up (math_tools.js then does it). */
  Whiteboard.positionBoard = function () {
    const dock = SD.MathTools && SD.MathTools.dock ? SD.MathTools.dock() : null;
    if (isOpenState) { stopWork(); SD.Workspace.layout(dock); return true; }
    if (!dock || !cardIsOpen()) { stopWork(); return false; }
    const hud = $("hud"), answered = !!document.querySelector("#qAnswers .right, #qAnswers .wrong"), fresh = !$("qCard").classList.contains("work");
    const slot = cardSlot(hud && !hud.hidden ? hud.getBoundingClientRect().bottom : 0);
    const now = answered && !wasAnswered && !fresh; wasAnswered = answered;
    if (now && slot.h < 240) { SD.MathTools.close(); return true; }         // the reason needs the room: show the card
    const beside = slot.w >= 640, w = Math.min(dock.collapsed ? 300 : dock.kind === "mult" ? 470 : 400, beside ? slot.w * 0.46 : slot.w);
    dock.place({ x: slot.x + slot.w - w, y: slot.y, w, h: slot.h });
    fitPicture(beside ? w + 10 : 0);
    return true;
  };
  let wasAnswered = false;
  // the card's layout changes under an open chart when feedback appears, a font arrives or the window is resized
  const watch = () => { if (isOpenState || (cardIsOpen() && $("qCard").classList.contains("work"))) later(); };
  if ($("qFeed") && typeof MutationObserver !== "undefined") new MutationObserver(watch).observe($("qFeed"), { childList: true, attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", watch);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", watch);

  SD.Whiteboard = Whiteboard;
})(window.SD = window.SD || {});
