/* Mini-game: Snowball Fight.  Spec: DESIGN.md, "Game 1: Snowball Fight".
   Question pattern: TIME BANK. Build fort → round 1 (teacher sets length) → question break →
   bonus round of 20 s + 20 s per right answer (5 questions = up to 2 minutes).
   STATUS: stub. The scenery and the bonus-time math are real; the fighting is not built yet.
   TODO (in order): fort building, throwing (tap to aim, arc), ducking + making snowballs,
   opponent AI, hits + splat effects, round timer, question break, bonus round, results + coins. */
(function (SD) {
  "use strict";
  const PLAYER_Z = 4.6, ENEMY_Z = -11;

  /** Bonus seconds after the question break. Exported so tests can check it. */
  function bonusSeconds(correct) { return 20 + 20 * correct; }

  function fortWall(ctx, z, blocks, mat) {
    const g = new ctx.THREE.Group(), geo = ctx.E.geo("sb.block", () => new ctx.THREE.BoxGeometry(1.1, 0.7, 0.9));
    for (let i = 0; i < blocks; i++) { const col = i % 7, row = Math.floor(i / 7); const b = ctx.E.mesh(geo, mat, (col - 3) * 1.15, 0.35 + row * 0.7, 0); b.rotation.y = ctx.U.rand(-0.05, 0.05); g.add(b); }
    g.position.z = z; return g;
  }

  SD.Games.register({
    id: "snowball", name: "Snowball Fight", icon: "❄️", color: 0xbfe0f7, status: "stub",
    blurb: "Build a fort, then win the snowball fight!",
    bonusSeconds,
    enter(ctx) {
      const S = ctx.Scenery, U = ctx.U;
      ctx.add(S.ground(80)); ctx.add(S.mountains());
      [[-12, -4], [12, -6], [-10, -18], [11, -19], [-15, 6], [15, 5]].forEach(([x, z]) => { const t = S.tree(U.rand(1, 1.4)); t.position.set(x, 0, z); ctx.add(t); });
      ctx.add(fortWall(ctx, PLAYER_Z - 1.6, 14, ctx.E.mat(S.C.snow)));
      ctx.add(fortWall(ctx, ENEMY_Z + 1.4, 14, ctx.E.mat(S.C.snowShade)));
      // three opponents (other kids with random looks)
      const foes = [-3.4, 0, 3.4].map((x) => { const k = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: ctx.E.world }); k.place(x, ENEMY_Z, 0); return k; });
      ctx.every((dt, t) => { foes.forEach((k, i) => { k.update(dt); k.root.position.y = Math.max(0, Math.sin(t * 1.5 + i * 2)) * 0.5 - 0.5; }); });
      ctx.kid.place(0, PLAYER_Z, Math.PI);
      ctx.camera([0, 6.4, 14], [0, 1.0, -4], true);
      ctx.chips([{ id: "time", icon: "⏱️", value: ctx.UI.clock(ctx.settings.fightRound || 120) }, { id: "hits", icon: "❄️", value: 0, label: "hits" }]);
      SD.Games.stub(ctx, "Coming: build a fort, then throw snowballs!", async (r) => {
        // demo of the time-bank pattern
        let left = bonusSeconds(r.correct);
        ctx.banner(`${r.correct} right! Bonus round: ${left} seconds`, 2500);
        // fast-forwarded (10x) so the demo doesn't take two minutes
        while (left > 0 && ctx.alive) { ctx.chips([{ id: "time", icon: "⏱️", value: ctx.UI.clock(left), warn: left <= 10 }]); await ctx.wait(0.1); left--; }
        ctx.chips([{ id: "time", icon: "⏱️", value: "0:00" }]);
      });
    }
  });
})(window.SD);
