/* Snow Day core: the mini-game registry and the "ctx" object each game gets.
   A game is one file in js/games/ that calls SD.Games.register({...}). See DESIGN.md, "Game contract". */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, UI = SD.UI, A = SD.A;
  const list = [], byId = {};
  const Games = {};

  /**
   * def = {
   *   id, name, icon (emoji), color (hex for its sign), blurb (one line for kids),
   *   status: "stub" | "ready",
   *   enter(ctx)   build the world, place the kid, start play (can be async)
   *   update(dt, ctx)  optional, every frame while playing
   *   exit(ctx)    optional, clean up anything not inside ctx.world
   * }
   */
  Games.register = function (def) { if (byId[def.id]) throw new Error("Duplicate game id " + def.id); list.push(def); byId[def.id] = def; };
  Games.list = () => list.slice();
  Games.get = (id) => byId[id];

  let cur = null;
  /** Start a game. onEnd() runs after the results screen closes. */
  Games.start = function (id, kid, onEnd) {
    const def = byId[id]; if (!def) return;
    E.clearWorld(); E.snowAt(0, 0); E.camSpeed = 3; E.paused = false;
    const player = SD.save.player;
    SD.Q.session = { right: 0, total: 0 };
    /* ctx.Q: SD.Q with next(o) forwarding options ({inWorld:true}) and record(q, firstTry, responseMs). */
    const Qc = Object.create(SD.Q);
    Qc.next = (o) => SD.Q.next(o);
    Qc.record = (q, firstTry, ms) => SD.Q.record(q, firstTry, ms);
    const ctx = {
      def, kid, player, settings: SD.save.settings, alive: true,
      /** Resolved grade 1-5 of the active player (3 when unknown), for grade-aware pacing. */
      grade: player && player.grade >= 1 && player.grade <= 5 ? player.grade : 3,
      E, U, A, UI, Q: Qc, Scenery: SD.Scenery, THREE: window.THREE,
      /** Add an object to this game's world (all of it is freed when the game ends). */
      add(o) { E.world.add(o); return o; },
      /** Seconds of game time. Never resolves after the game ends, so code after `await ctx.wait()` just stops. */
      wait(s) { return new Promise((r) => E.wait(s).then(() => { if (ctx.alive) r(); })); },
      /** Run fn(dt, t) every frame while this game is running. */
      every(fn) { const f = E.onUpdate((dt, t) => (ctx.alive ? fn(dt, t) : "done")); return f; },
      /** Receive taps and drags on the 3D view: fn(e) with e.type "down" | "move" | "up", e.ground(), e.hit(objs). */
      onPointer(fn) { E.pointerHandler = (e) => { if (ctx.alive && !SD.Q.isOpen()) fn(e); }; },
      camera(pos, look, snap) { E.setCamera(pos, look, snap); },
      /** Big message at the top (ms=0 keeps it up). speakText (string, or true = the text) reads it aloud and shows
          the HUD repeat-speaker button until the banner is cleared. */
      banner(text, ms, speakText) { UI.banner(text, ms, speakText); },
      actions(btns) { if (ctx.alive) UI.actions(btns); },
      /** HUD chips. Cleared by the core before the results card; calls after the game ended are ignored. */
      chips(c) { if (ctx.alive) UI.chips(c); },
      /** Question break on the card. Pauses game time while open. Resolves {correct,total,results}. */
      async ask(o) { UI.actions([]); E.paused = true; const r = await SD.Q.round(o || {}); E.paused = false; return r; },
      coins(n) { const t = SD.save.addCoins(n); UI.setCoins(t, true); if (n > 0) A.sfx.coin(); return t; },
      /**
       * End the game and show the results card.
       * r = { title, lines:[...], coins, score,  earned?, stars?, right?, total?, camera? }
       *   coins   added to the player now (0 when the game already paid with ctx.coins() as it went)
       *   earned  optional: coins this game already paid live. Shown on the coin chip, NOT added again.
       *           Left out = worked out here (coins the player has now minus coins at the start of the game),
       *           so the chip always shows everything the game earned. A "Coins earned: N" line is dropped.
       *   stars   optional 1-3. Left out = from right/total (80%+ = 3, 50%+ = 2, else 1), or from this game's
       *           ctx.Q.record() calls, or from the first "N of M" in lines. No answers at all = no star row.
       *   camera  false keeps the game's own final camera. Default: the camera moves to the kid, who cheers
       *           on the left while the card shows on the right.
       */
      finish(r) { return Games.finish(r || {}); }
    };
    cur = { def, ctx, onEnd, earned: 0, t0: Date.now(), coins0: player ? player.coins : 0 };
    UI.chips(null); UI.actions([]); UI.banner("");
    if (def.update) cur.upd = E.onUpdate((dt) => { if (ctx.alive) def.update(dt, ctx); else return "done"; });
    Promise.resolve(def.enter(ctx)).catch((err) => { console.error(def.id, err); UI.toast("Oops, that game had a problem"); Games.finish({ title: "Let’s try another game" }); });
  };
  Games.finish = async function (r) {
    if (!cur) return; const c = cur; cur = null;
    c.ctx.alive = false; E.pointerHandler = null; E.paused = false;
    if (c.def.exit) try { c.def.exit(c.ctx); } catch (e) { console.error(e); }
    UI.actions([]); UI.banner(""); UI.chips(null);   // the game's HUD (chips, buttons, banner) never sits on the results card
    if (r.coins > 0) { SD.save.addCoins(r.coins); UI.setCoins(SD.save.player.coins, true); if (r.silent) A.sfx.coin(); }
    const ses = SD.Q.session || { right: 0, total: 0 }; SD.Q.session = null;
    SD.save.recordGame(c.def.id, r.score, { secs: Math.round((Date.now() - c.t0) / 1000), right: ses.right, total: ses.total, coins: Math.max(0, (SD.save.player ? SD.save.player.coins : 0) - c.coins0), quit: !!r.silent });
    if (!r.silent) {
      const gained = Math.max(0, (SD.save.player ? SD.save.player.coins : 0) - c.coins0);
      const coins = r.earned != null ? Math.max(0, +r.earned || 0) + Math.max(0, +r.coins || 0) : gained;
      const stop = r.camera === false ? null : celebrate(c.ctx.kid);
      await UI.showResults({ title: r.title || "Nice playing!", lines: r.lines || [], coins, stars: starsFor(r, ses) });
      if (stop) stop();
    }
    UI.chips(null);
    if (c.onEnd) c.onEnd();
  };
  /** Stars for the results card (see ctx.finish): r.stars, r.right/r.total, the question session, or "N of M" in the lines. */
  function starsFor(r, ses) {
    if (r.stars != null) return Math.max(0, Math.min(3, Math.round(+r.stars || 0)));
    let right = +r.right, total = +r.total;
    if (!(total > 0)) { right = ses.right; total = ses.total; }
    if (!(total > 0)) { const m = /(\d+) of (\d+)/.exec((r.lines || []).join("\n")); if (m) { right = +m[1]; total = +m[2]; } }
    if (!(total > 0)) return 0;
    const k = right / total;
    return k >= 0.8 ? 3 : k >= 0.5 ? 2 : 1;
  }
  /** Results moment: swing the camera round to the kid (left of the card) and keep the kid cheering. Returns stop(). */
  function celebrate(kid) {
    try {
      if (!kid || !kid.root) return null;
      const k = kid.root.getWorldPosition(new window.THREE.Vector3()), cam = E.camera.position;
      let dx = cam.x - k.x, dz = cam.z - k.z; const d = Math.hypot(dx, dz);
      if (d < 0.01) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
      const wide = window.innerWidth / window.innerHeight > 1.15, side = wide ? 2.05 : 0, rx = dz, rz = -dx;   // (rx, rz) = the camera's right
      E.camSpeed = 3;
      E.setCamera([k.x + dx * 6.8 + rx * side, k.y + 2.0, k.z + dz * 6.8 + rz * side], [k.x + rx * side, k.y + (wide ? 1.3 : 0.2), k.z + rz * side]);
      kid.faceTo(Math.atan2(dx, dz));
      const cheer = () => { if (kid.react) kid.react("cheer"); };
      const t0 = setTimeout(cheer, 350), t = setInterval(cheer, 2200), down = Games.armsUp(kid);
      return () => { clearTimeout(t0); clearInterval(t); down(); };
    } catch (e) { console.warn("results camera", e); return null; }
  }

  /**
   * Results pose: the kid's arms go up once (0.3 s) and stay up with a little wiggle, so repeated kid.react("cheer")
   * calls only add the jumps and never pass through a stiff arms-out frame between cheers. Runs as kid.poseHook
   * (chains any hook still set). Returns stop(), which gives the arms back.
   */
  Games.armsUp = function (kid) {
    if (!kid || !kid.arms) return () => {};
    const prev = kid.poseHook; let h = 0;
    const hook = (k, dt) => {
      if (prev) prev(k, dt);
      h = Math.min(1, h + dt / 0.3); const e = h * h * (3 - 2 * h), w = Math.sin((k.t || 0) * 16) * 0.12;
      const a0 = k.arms[0].rotation, a1 = k.arms[1].rotation;
      a0.z += (-2.6 - a0.z) * e; a1.z += (2.6 - a1.z) * e; a0.x += (w - a0.x) * e; a1.x += (-w - a1.x) * e;
    };
    kid.poseHook = hook;
    return () => { if (kid.poseHook === hook) kid.poseHook = prev || null; };
  };

  /** Leave without results (home button). */
  Games.quit = function () { return Games.finish({ silent: true }); };
  Games.running = () => !!cur;
  Games.current = () => (cur ? cur.def.id : null);

  /**
   * Placeholder controls for games that aren't built yet: a banner plus
   * "Try a question break" and "Finish" buttons. Delete the call once the real game exists.
   * extra(r) runs after a question break with its result, for demos of the game's question pattern.
   */
  Games.stub = function (ctx, note, extra) {
    const show = () => ctx.actions([
      { label: "Try a question break", kind: "white", onClick: async () => { ctx.banner(""); const r = await ctx.ask(); if (extra) await extra(r); else ctx.banner(`You got ${r.correct} of ${r.total} right!`, 3000); if (ctx.alive) show(); } },
      { label: "Finish", kind: "green", onClick: () => ctx.finish({ title: `${ctx.def.name}`, lines: ["This game isn’t built yet.", note || ""].filter(Boolean), coins: 0 }) }
    ]);
    ctx.banner(`${ctx.def.name} is coming soon!`, 3500);
    show();
  };

  SD.Games = Games;
})(window.SD);
