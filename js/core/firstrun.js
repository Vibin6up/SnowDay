/* Snow Day core: the first-time tour (SD.FirstRun). Fetched by js/core/town.js only for a child who needs it, or who
   taps "Show me around" on the Map.

   Fox shows what a new child has to know, and the child does each thing: walk to the lodge, open the Map, travel with it,
   start a game at its door, put the first decoration in the yard. Everything is said, written and pointed at, so it works
   without reading and without sound. Nothing is ever locked: all other buttons keep working, and the tour waits while a
   menu, a question, a Brain Boost or another screen is open. A child who stops for a while is offered "Show me", which does the step.

   It never holds on to a child. What they do by themselves counts as learned; two visits to the town without a step, or a
   minute and a half of walking about, end it for good. A grown-up ends it by holding the small cross.

   SD.FirstRun.start(s, asked, tools)   s = the town's state of this visit; called again on every visit until it is over
   SD.FirstRun.LINES, .helpAfter        every line Fox says; seconds until "Show me" is offered
   window.SD_TOUR                       what is showing now, for tests: {step, view, again} or null
   Saved in player.townSeen.tour: {v, step, got: what is learned (the bits below), off: visits without a step, done}. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, A = SD.A, $ = U.$, T3 = window.THREE, Town = SD.Town;
  const V = 1, LODGE = "rideshop", GAME = "cocoa";   // cocoa: open to everybody, near the square, far enough from the lodge to need the Map
  const HELLO = 1, SHOP = 2, MAP = 4, PLAY = 8, YARD = 16;   // steps 0 to 4 in this order; 5 = goodbye
  const TREE = "mini_pine";                          // the yard decoration that is free for everybody
  const VISITS = 2, STRAY = 90, HOLD = 240;          // visits without a step; seconds of walking about; seconds a Brain Boost waits
  const LINES = {
    hello: "Hi! I am Fox. This is your house. Come and see the town!",
    again: "Hi! It is me, Fox. Come and see the town!",
    walk: "Walk with me to the lodge. Tap the gold ring!",
    lodge: "This is the lodge. You can shop here! Tap Yes any time to go in.",
    map: "Now tap the Map!",
    pick: "Tap the hot cocoa. We will zoom there!",
    zoom: "Here we go!",
    door: "Let’s play a game. Tap the gold ring!",
    yes: "This is a game. Tap Yes to play!",
    gift: "You did it! Here is a tree for your yard!",
    place: "Tap the gold ring to put your tree there!",
    bye: "Great job! Tap the Map to go to any place. Have fun!",
    help: "I can help! Tap Show me."
  };
  const F = { LINES, helpAfter: 10 };
  let run = null;   // this child's tour, kept while the child is in a game: {id, again: a replay, asked: started from the Map, step, got, off, held}
  let v = null;     // what belongs to this visit to the town

  /** Remember how far the child is. A replay is never saved: the record of the first time stays. */
  function keep(done) {
    run.step = [HELLO, SHOP, MAP, PLAY, YARD].findIndex((b) => !(run.got & b)); if (run.step < 0) run.step = 5;
    if (run.again) return;
    const p = v.s.player; p.townSeen = p.townSeen || {};
    p.townSeen.tour = Object.assign({ v: V, step: run.step, got: run.got, off: run.off }, done ? { done: 1 } : null);
    SD.save.persist(true);   // now, so that a reload goes on right here
  }
  function learn(bits) { if ((run.got | bits) === run.got) return; run.got |= bits; run.off = 0; v.stray = 0; v.moved = true; keep(); }

  F.start = function (s, asked, tools) {
    leave();
    const rec = (s.player.townSeen || {}).tour;
    if (asked || !run || run.id !== s.player.id) {
      // asked for in the middle of the first tour: that one starts over, and ends for good when this one does
      const again = !!asked && !(rec && !rec.done), old = again || asked ? null : rec;
      run = { id: s.player.id, again, asked: !!asked, step: 0, got: old ? old.got | 0 : 0, off: old ? old.off | 0 : 0, held: 0 };
    }
    v = { s, tools, view: "", wait: s.opts.at && !asked ? 1.7 : 0.3, last: performance.now(), idle: 0, help: false, lodgeT: -1, zoomT: 0, zoomed: 0, pathT: 0, path: [], domT: 0, said: false, yaw: null, back: null, still: 0, stray: 0, moved: false };
    if (run.again) run.got |= YARD;                  // the tree is given once
    keep();
    Town.tour = { id: run.id, asked: run.asked, leave, holds: () => !!v && !run.asked && !v.card.hidden && run.held < HOLD };
    build();
    v.upd = E.onUpdate(tick);
    v.watch = new MutationObserver(tick);   // before the town's own words are spoken, so that only one voice is heard
    ["townMap", "townCard"].forEach((id) => v.watch.observe($(id), { attributes: true, attributeFilter: ["hidden"] }));
    $("tmArt").addEventListener("click", picked, true);
    window.addEventListener("resize", place);
  };

  /** The town closes (a game, the lodge, the closet, the title), or the tour is over. The mode is already the next one. */
  function leave() {
    if (!v) return;
    const to = SD.App.mode; let over = v.view === "bye";
    if (!over && to !== "hub") {
      // a game chosen in town: whoever finds a door does not need the walk to the lodge. A Brain Boost's game was not found at a door.
      if (to === "game" && !(SD.App.roamState && SD.App.roamState().pending)) learn(HELLO | SHOP | PLAY);
      if (to === "lodge") learn(HELLO | SHOP);
      if (!v.moved && v.view && to !== "title") { run.off++; keep(); over = run.off >= VISITS; }
    }
    if (over) { keep(true); run = Town.tour = null; }
    E.offUpdate(v.upd); v.watch.disconnect();
    $("tmArt").removeEventListener("click", picked, true); window.removeEventListener("resize", place);
    clearTimeout(v.holdT);
    v.fox.dispose(); E.dispose(v.dots);
    v.card.remove(); v.ring.remove(); aim(null); document.body.classList.remove("fr-on");
    v = null; window.SD_TOUR = null;
  }
  /** Over, here in town. kept = false: only stopped (the teacher switched it off), nothing is marked. */
  function finish(kept) {
    const s = v.s;
    A.hush(); if (kept !== false) keep(true);
    v.view = ""; leave(); run = null; Town.tour = null; s.tour = false;
  }

  /* ---------- What is on the screen ---------- */
  function build() {
    const c = v.card = document.createElement("div");
    c.className = "fr-card card"; c.hidden = true; c.setAttribute("role", "region"); c.setAttribute("aria-label", "Fox shows you around");
    c.innerHTML = '<img class="fr-pic" alt=""><div class="fr-mid"><p class="fr-text" aria-live="polite"></p><p class="fr-help" hidden></p></div>' +
      '<div class="fr-btns"><button type="button" class="icon-btn fr-hear" aria-label="Hear that again"><span aria-hidden="true">🔊</span></button>' +
      '<button type="button" class="btn small fr-show" hidden><span aria-hidden="true">👆</span>Show me</button>' +
      '<button type="button" class="btn green small fr-go" hidden></button>' +
      '<button type="button" class="icon-btn fr-x" aria-label="Stop the tour"><span aria-hidden="true">✕</span></button></div>';
    const q = (n) => c.querySelector(n);
    Object.assign(v, { text: q(".fr-text"), helpLine: q(".fr-help"), go: q(".fr-go"), show: q(".fr-show") });
    try { q(".fr-pic").src = SD.Pets.thumb("fox", 160, "red"); } catch (e) { q(".fr-pic").hidden = true; }
    v.helpLine.textContent = LINES.help;
    const x = q(".fr-x");
    if (run.asked) x.onclick = () => { A.sfx.tap(); finish(); };
    else grownUps(x);
    q(".fr-hear").onclick = () => { A.unlock(); A.say(v.text.textContent, true, { asked: true }); };
    v.go.onclick = () => {
      A.unlock(); A.sfx.tap();
      if (v.view === "bye") finish();
      else if (v.view === "gift") { zoom(); Town.goTo("home"); tick(); }
      else { learn(HELLO); tick(); }
    };
    v.show.onclick = () => { A.unlock(); A.sfx.tap(); showMe(); };
    const r = v.ring = document.createElement("button");
    r.type = "button"; r.className = "fr-ring"; r.hidden = true; r.innerHTML = '<i aria-hidden="true">👆</i>';
    r.onclick = () => { A.unlock(); A.sfx.tap(); if (v.view === "place") plant(); else walkThere(); };
    document.body.append(c, r);

    v.fox = new SD.Pets.Pet("fox", { parent: v.s.dyn, variant: "red", allowChirp: false });
    const N = 14;
    v.dots = new T3.InstancedMesh(new T3.CircleGeometry(0.2, 12), new T3.MeshBasicMaterial({ color: 0xffb422, transparent: true, opacity: 0.9, depthWrite: false }), N);
    v.dots.frustumCulled = false; v.dots.renderOrder = 3; v.dots.visible = false; v.s.dyn.add(v.dots);
  }

  /** The way out of the first tour: press and hold, so that no child leaves by accident. A short tap says how. */
  function grownUps(x) {
    const my = v, stop = () => { clearTimeout(my.holdT); my.holdT = 0; x.classList.remove("holding"); };
    const hold = () => { if (my.holdT) return; x.classList.add("holding", "told"); my.holdT = setTimeout(() => { if (v === my) finish(); }, 1500); };
    x.classList.add("fr-quiet"); x.setAttribute("aria-label", "Grown-ups: press and hold to end the tour"); x.insertAdjacentHTML("beforeend", '<small>Hold to skip</small>');
    x.addEventListener("pointerdown", (e) => { try { x.setPointerCapture(e.pointerId); } catch (err) { /* gone already */ } hold(); });
    ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach((n) => x.addEventListener(n, stop));
    x.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hold(); } });
    x.addEventListener("keyup", stop);
  }

  /* ---------- The first decoration ---------- */
  /** The first empty place in the yard, or null. */
  const spot = () => { const now = ((SD.save.player || {}).porch || {}).spots || {}; return ["lawnLeft", "lawnRight", "lawnCenter", "porchRight"].map((id) => Town.HOME_SPOTS.find((x) => x.id === id)).find((x) => x && (now[x.id] || "none") === "none") || null; };
  const spotAt = () => { const q = spot(), h = v.tools.HOME; return q && [h.x + q.pos[0], h.z + q.pos[2]]; };
  const atHome = () => { const p = v.s.kid.root.position, e = Town.PLACES.home.ent; return Math.hypot(p.x - e[0], p.z - e[1]) < 9; };
  function plant() {
    const q = spot(); if (!q) return;
    SD.save.setYardSpot(q.id, TREE); Town.refreshPorch(v.s.player); A.sfx.sparkle && A.sfx.sparkle();
    learn(YARD); hide(); v.wait = 2.8;   // a moment to see it stand there (a goal may be announced, too)
  }

  const mapOpen = () => !$("townMap").hidden;
  /** The place in town this step leads to, if it leads to one. */
  const goal = () => (v.view === "walk" ? LODGE : v.view === "door" ? GAME : null);
  const target = () => ({
    hello: () => v.go, gift: () => v.go, bye: () => v.go, place: () => v.ring, map: () => $("mapBtn"), yes: () => $("tcPlay"),
    pick: () => document.querySelector(`#tmSpots .tm-spot[data-id="${GAME}"]`), walk: () => v.ring, door: () => v.ring
  }[v.view] || (() => null))();
  const walkThere = () => {
    const g = goal(), s = v.s; if (!g || s.busy) return;
    s.noHop = g === LODGE; Town.goTo(g); s.noHop = false;   // to the lodge the child walks, however far it is: the Map comes next
  };

  function viewNow() {
    const s = v.s;
    if (run.step === 0) return "hello";
    if (run.step === 1) return "walk";
    if (v.lodgeT >= 0) return "lodge";
    if (run.step === 2) return mapOpen() ? "pick" : "map";
    if (run.step === 3 && s.card && s.card !== LODGE && SD.save.ownsGame(s.card, s.player)) return "yes";
    if (v.zoomT > 0) return "zoom";
    return run.step === 3 ? "door" : run.step === 5 ? "bye" : atHome() ? "place" : "gift";
  }
  /** Something else has the screen: say and show nothing. */
  const away = () => v.s.intro || SD.App.mode !== "hub" || $("fade").classList.contains("on") || v.tools.hasOpenModal("townMap") || !$("gsPicker").hidden ||
    (mapOpen() && run.step !== 2);

  /** A place was tapped on the Map: that is fast travel, wherever the child wants to go. */
  function picked(e) {
    if (e.target.closest(".tm-spot")) { learn(HELLO | MAP); zoom(); }
  }

  const zoom = () => { v.zoomT = 14; v.zoomed = 0; };
  function tick() {
    if (!v) return;
    if (!run.asked && !Town.tourOn()) { finish(false); return; }   // the class's settings may arrive after the child
    const s = v.s, now = performance.now(), dt = Math.min(0.1, (now - v.last) / 1000), p = s.kid.root.position; v.last = now;
    if (away()) { hide(); foxAndPath(dt); return; }
    if (v.wait > 0) { v.wait -= dt; foxAndPath(dt); return; }
    if (run.step === 1) {
      const e = Town.PLACES[LODGE].ent;
      if (s.card === LODGE || (!s.path && !s.busy && Math.hypot(p.x - e[0], p.z - e[1]) < 3.4)) { v.lodgeT = 0; learn(SHOP); s.kid.react("cheer"); v.fox.react("cheer"); A.sfx.sparkle && A.sfx.sparkle(); }
    }
    turn(dt);
    const moving = s.busy || !!s.path || !!s.kid.goal;
    if (v.zoomT > 0) { v.zoomT -= dt; v.zoomed += dt; if (v.zoomed > 1 && !moving) v.zoomT = 0; }
    if (run.step === 4 && !spot()) learn(YARD);
    if (moving && s.goal !== goal()) v.stray += dt;
    if (!run.asked) { run.held += dt; if (v.stray > STRAY) { finish(); return; } }
    // the look at the lodge: until Fox has finished speaking, and long enough to look with the sound off
    if (v.lodgeT >= 0) { v.lodgeT += dt; if (mapOpen() || (v.said ? v.lodgeT > 3.2 : v.lodgeT > 9)) { v.lodgeT = -1; if (s.card === LODGE) v.tools.hideCard(true); } }
    const w = viewNow();
    if (w !== v.view || v.card.hidden) open(w);
    v.idle = moving ? 0 : v.idle + dt;
    if (!v.help && v.idle > F.helpAfter && target()) offer(true);
    foxAndPath(dt); point(dt);
  }

  /** While Fox says "This is your house", the picture turns to the house; then back to the street. */
  function turn(dt) {
    const house = v.view === "place" || (v.view === "hello" && !run.asked) || (v.view === "bye" && v.back != null);
    if (house && v.back == null && atHome()) { v.back = v.s.yaw; v.yaw = Math.PI; v.still = 0; v.ready = false; }
    if (!house && v.back != null) { v.yaw = v.back; v.back = null; v.still = 0; }
    if (v.yaw == null || v.view === "") return;
    if (v.s.steer || v.s.path) { if (v.back == null) v.yaw = null; return; }   // the child walks: the town's camera leads
    const d = Math.atan2(Math.sin(v.yaw - v.s.yaw), Math.cos(v.yaw - v.s.yaw)), most = E.reduceMotion ? 9 : dt * 4;
    v.s.yaw += U.clamp(d, -most, most);
    if (Math.abs(d) < 0.01 && (v.still += dt) > 0.5) { v.ready = true; if (v.back == null) v.yaw = null; }   // the camera comes a little later
  }
  function hide() {
    if (v.card.hidden) return;
    v.card.hidden = v.ring.hidden = true; aim(null); document.body.classList.remove("fr-on");
    if (window.SD_TOUR) window.SD_TOUR = null;
  }
  function open(w) {
    const line = LINES[w === "hello" && run.asked ? "again" : w], bye = w === "bye", gift = w === "gift";
    if (gift || w === "place" || bye) v.tools.hideCard(true);
    v.view = w; v.said = false; v.spot = null; v.domT = 0; v.pathT = 0;
    v.card.hidden = false; v.card.classList.toggle("fr-big", bye || gift); document.body.classList.add("fr-on");
    v.text.textContent = line;
    v.go.hidden = !(bye || gift || w === "hello"); v.go.textContent = bye ? "Bye, Fox!" : gift ? "🎄 Take it home" : "Let’s go!";
    offer(false);
    SD.UI.banner("");
    const my = v, done = () => { if (v === my && v.view === w) v.said = true; };
    if (!A.say(line, { onDone: done })) setTimeout(done, 4500);   // muted: time to look instead
    if (bye || gift) { v.s.kid.react("cheer"); v.fox.react("dance"); A.sfx.cheer && A.sfx.cheer(); }
    point(1);
    focus();
    window.SD_TOUR = { step: run.step, view: w, again: run.asked };
  }
  /** The thing to press has the keyboard: Enter does the step. */
  function focus() { const t = target(); if (t && !t.hidden) t.focus({ preventScroll: true }); }
  function offer(on) {
    v.help = on; v.idle = 0; v.show.hidden = v.helpLine.hidden = !on;
    if (on) A.say(LINES.help);
    place();
  }
  /** Do this step for the child: the hand taps, then it happens. */
  function showMe() {
    const my = v, w = v.view; v.ring.classList.add("tap");
    setTimeout(() => {
      if (v !== my) return;
      v.ring.classList.remove("tap");
      if (v.view !== w || v.card.hidden) return;   // the child did it meanwhile
      offer(false);
      if (goal()) walkThere(); else if (w === "place") plant(); else { const t = target(); if (t) t.click(); }
    }, 700);
  }

  /* ---------- Pointing ---------- */
  let aimed = null;
  function aim(el) { if (el === aimed) return; if (aimed) aimed.classList.remove("fr-target"); aimed = el; if (el) el.classList.add("fr-target"); }
  const pos = new T3.Vector3(), scr = {};
  const box = (el) => { const b = el && el.getClientRects().length ? el.getBoundingClientRect() : null; return b && b.width ? b : null; };
  function put(x, y, w, h) { v.ring.style.width = w + "px"; v.ring.style.height = h + "px"; v.ring.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px)`; }
  function point(dt) {
    const g = goal() || (v.view === "place" ? "yard" : null), r = v.ring;
    r.classList.toggle("in-town", !!g); r.classList.toggle("on-map", v.view === "pick");
    if (g) {
      aim(null); const fresh = r.hidden; r.hidden = false;
      // while the picture turns: never a ring that runs away from the finger. Enter already works.
      const soon = v.yaw != null && !(g === "yard" && v.ready), now = r.classList.contains("soon") && !soon;
      r.classList.toggle("soon", soon); r.setAttribute("aria-label", g === "yard" ? "Put the tree here" : "Go to " + Town.PLACES[g].name); r.tabIndex = 0; r.removeAttribute("aria-hidden");
      const W = window.innerWidth, H = window.innerHeight, S = H < 481 ? 62 : 92, e = g === "yard" ? spotAt() : Town.PLACES[g].ent;
      E.toScreen(pos.set(e[0], 0.6, e[1]), scr);
      if (now && !scr.behind) { v.spot = [scr.x, scr.y]; place(); }   // the picture stands still: keep the card off the place itself
      let x = scr.x, y = scr.y;
      if (scr.behind) { pos.set(e[0], 0.6, e[1]).applyMatrix4(E.camera.matrixWorldInverse); x = pos.x < 0 ? 0 : W; y = H * 0.55; }
      const c = v.at || { left: 0, right: 0, bottom: 0 }, top = v.top + S / 2 + 6, low = v.low - S / 2 - 6;
      x = U.clamp(x, S / 2 + 10, W - S / 2 - 10); y = U.clamp(y, Math.min(top, low), low);
      if (x + S / 2 > c.left - 8 && x - S / 2 < c.right + 8 && y - S / 2 < c.bottom + 14 && y + S / 2 > c.top) {
        if (c.bottom + 14 + S / 2 <= low) y = c.bottom + 14 + S / 2;                                  // below the card, else beside it
        else x = W - c.right > c.left ? Math.min(W - S / 2 - 4, c.right + S / 2 + 12) : Math.max(S / 2 + 4, c.left - S / 2 - 12);
      }
      put(x, y, S, S); if (fresh) focus();
      return;
    }
    v.domT -= dt; if (v.domT > 0) return; v.domT = 0.15;
    const t = target(), b = box(t); aim(b ? t : null);
    r.hidden = !b; r.tabIndex = -1; r.setAttribute("aria-hidden", "true");
    if (b) put(b.left + b.width / 2, b.top + b.height / 2, b.width + 18, b.height + 18);
    if (v.at && obstacles().some((o) => o.k >= 100 && over(o.b, v.at) > 0)) place();   // something moved under it
  }
  const over = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  function obstacles() {
    const out = [], add = (sel, k) => document.querySelectorAll(sel).forEach((el) => { const b = box(el); if (b) out.push({ b, k }); });
    if (mapOpen()) { add("#tmClose,.fr-target,#townMap .nt-ear", 100); add("#townMap h2", 6); add("#tmSpots .tm-spot", 1); }
    else add("#hud button,#hud .chip,#soundBtn,#dock button,#townCard", 100);
    return out;
  }
  /** Put the card where it covers no button, and as little else as possible. */
  function place() {
    if (!v || v.card.hidden) return;
    const c = v.card, W = window.innerWidth, H = window.innerHeight, w = c.offsetWidth, h = c.offsetHeight, G = 12;
    let top = G, low = H - G;
    document.querySelectorAll("#hud button,#hud .chip,#soundBtn").forEach((el) => { const b = box(el); if (b) top = Math.max(top, b.bottom + 8); });
    document.querySelectorAll("#dock button,#townCard").forEach((el) => { const b = box(el); if (b) low = Math.min(low, b.top - 8); });
    v.top = top; v.low = low;
    const obs = obstacles(); if (!mapOpen()) obs.push({ b: { left: W / 2 - 60, right: W / 2 + 60, top: H * 0.42, bottom: H * 0.72 }, k: 2 });   // the child's own character
    if (v.spot && v.ring.classList.contains("in-town")) obs.push({ b: { left: v.spot[0] - 50, right: v.spot[0] + 50, top: v.spot[1] - 50, bottom: v.spot[1] + 80 }, k: 20 });
    let best = null;
    [top, G, low - h, H - h - G, (H - h) / 2].forEach((y) => (H < 481 ? [G, W - w - G] : [(W - w) / 2, G, W - w - G]).forEach((x) => {
      if (y < 0 || x < 0) return;
      const b = { left: x, top: y, right: x + w, bottom: y + h }, n = obs.reduce((a, o) => a + over(o.b, b) * o.k, 0);
      if (!best || n < best.n - 1) best = { n, b };
    }));
    v.at = best ? best.b : { left: 0, top: 0, right: w, bottom: h };
    c.style.left = v.at.left + "px"; c.style.top = v.at.top + "px";
  }

  /* ---------- Fox and the gold dots ---------- */
  const M = new T3.Matrix4(), flat = new T3.Quaternion().setFromAxisAngle(new T3.Vector3(1, 0, 0), -Math.PI / 2), one = new T3.Vector3(1, 1, 1);
  /** The point `far` along the way, starting at the child. */
  function along(p, far) {
    let x = p.x, z = p.z;
    for (const q of v.path) { const d = Math.hypot(q.x - x, q.z - z); if (d >= far) return [x + (q.x - x) * far / d, z + (q.z - z) * far / d]; far -= d; x = q.x; z = q.z; }
    return far > 0.1 ? null : [x, z];
  }
  function foxAndPath(dt) {
    const s = v.s, p = s.kid.root.position, g = v.card.hidden ? null : goal(), walking = !!(s.path || s.kid.goal), f = s.kid.facing || 0;
    v.pathT -= dt;
    if (v.pathT <= 0) {
      v.pathT = 0.5; v.path = g ? v.tools.findPath(p.x, p.z, Town.PLACES[g].ent[0], Town.PLACES[g].ent[1]) : [];
      let n = 0;
      if (g) for (let i = 0; i < v.dots.instanceMatrix.count; i++) { const a = along(p, 1.6 + i * 1.5); if (!a) break; M.compose(pos.set(a[0], v.tools.groundHeight(a[0], a[1]) + 0.08, a[1]), flat, one); v.dots.setMatrixAt(n++, M); }
      v.dots.count = n; v.dots.visible = n > 0; v.dots.instanceMatrix.needsUpdate = true;
    }
    // ahead on the way, else beside the child, looking at the child
    const a = g && along(p, 3.4), side = [p.x + Math.cos(f) * 1.5 + Math.sin(f) * 0.9, p.z - Math.sin(f) * 1.5 + Math.cos(f) * 0.9], to = a || side, r = v.fox.root.position;
    v.fox.root.visible = !s.intro;
    v.fox.follow(to[0], to[1], walking ? f : Math.atan2(p.x - r.x, p.z - r.z), dt, walking, walking ? s.kid.speed : 0);
    r.y += (v.tools.groundHeight(r.x, r.z) - r.y) * Math.min(1, dt * 14);
  }

  SD.FirstRun = F;
})(window.SD);
