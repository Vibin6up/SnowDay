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
      actions(btns) { UI.actions(btns); },
      chips(c) { UI.chips(c); },
      /** Question break on the card. Pauses game time while open. Resolves {correct,total,results}. */
      async ask(o) { UI.actions([]); E.paused = true; const r = await SD.Q.round(o || {}); E.paused = false; return r; },
      coins(n) { const t = SD.save.addCoins(n); UI.setCoins(t, true); if (n > 0) A.sfx.coin(); return t; },
      /** End the game: r = {title, lines:[...], coins, score}. Coins are added here. */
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
    UI.actions([]); UI.banner("");
    if (r.coins) { SD.save.addCoins(r.coins); UI.setCoins(SD.save.player.coins, true); A.sfx.coin(); }
    const ses = SD.Q.session || { right: 0, total: 0 }; SD.Q.session = null;
    SD.save.recordGame(c.def.id, r.score, { secs: Math.round((Date.now() - c.t0) / 1000), right: ses.right, total: ses.total, coins: Math.max(0, (SD.save.player ? SD.save.player.coins : 0) - c.coins0), quit: !!r.silent });
    if (!r.silent) await UI.showResults({ title: r.title || "Nice playing!", lines: r.lines || [], coins: r.coins || 0 });
    UI.chips(null);
    if (c.onEnd) c.onEnd();
  };
  /** Leave without results (home button). */
  Games.quit = function () { return Games.finish({ silent: true }); };
  Games.running = () => !!cur;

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
