/* Mini-game: Snowman Workshop.  Spec: DESIGN.md, "Game 2: Snowman Workshop".
   Question pattern: UNLOCKS. Each right answer opens one more decoration to choose.
   STATUS: stub. Shows a finished example snowman so the art direction is clear.
   TODO: rolling balls (drag, grows with distance), drop on stand (2 to 5 balls), "Ready to decorate",
   question break → decoration picks, place decorations, photo moment, results + coins. */
(function (SD) {
  "use strict";
  /** Example snowman from a list of ball sizes. Also a starting point for the real builder. */
  function snowman(ctx, radii) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group(), ball = E.geo("sm.ball", () => new THREE.SphereGeometry(1, 18, 14));
    let y = 0; const balls = [];
    radii.forEach((r, i) => { y += r * (i ? 0.85 : 1); const b = E.mesh(ball, E.mat(0xf8fbff), 0, y, 0); b.scale.setScalar(r); g.add(b); balls.push({ y, r }); y += r * 0.85; });
    const top = balls[balls.length - 1], coal = E.geo("sm.coal", () => new THREE.SphereGeometry(0.07, 8, 6)), coalM = E.mat(0x2b2f3a);
    [-1, 1].forEach((s) => g.add(E.mesh(coal, coalM, s * top.r * 0.32, top.y + top.r * 0.2, top.r * 0.92)));
    const nose = E.mesh(E.geo("sm.carrot", () => new THREE.ConeGeometry(0.08, 0.5, 8)), E.mat(0xff8a3d), 0, top.y, top.r + 0.2); nose.rotation.x = Math.PI / 2; g.add(nose);
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.28; g.add(E.mesh(coal, coalM, Math.sin(a) * top.r * 0.55, top.y - top.r * 0.42 + Math.abs(i - 2) * 0.05, Math.cos(a) * top.r * 0.86)); }
    const mid = balls[Math.max(0, balls.length - 2)];
    [-1, 1].forEach((s) => { const arm = E.mesh(E.geo("sm.arm", () => new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5)), E.mat(0x7a4a2e), s * (mid.r + 0.45), mid.y + 0.3, 0); arm.rotation.z = s * -1.0; g.add(arm); });
    const hat = new THREE.Group(); hat.position.y = top.y + top.r * 0.85;
    hat.add(E.mesh(E.geo("sm.brim", () => new THREE.CylinderGeometry(0.55, 0.55, 0.06, 18)), E.mat(0x2b2f3a)));
    hat.add(E.mesh(E.geo("sm.crown", () => new THREE.CylinderGeometry(0.36, 0.38, 0.6, 18)), E.mat(0x2b2f3a), 0, 0.32, 0));
    hat.add(E.mesh(E.geo("sm.band", () => new THREE.CylinderGeometry(0.385, 0.385, 0.12, 18)), E.mat(0xd93a48), 0, 0.1, 0));
    g.add(hat);
    const scarf = E.mesh(E.geo("sm.scarf", () => new THREE.TorusGeometry(1, 0.12, 6, 18)), E.mat(0x3f8fe0), 0, top.y - top.r * 0.85, 0); scarf.rotation.x = Math.PI / 2; scarf.scale.setScalar(top.r * 0.85); g.add(scarf);
    return g;
  }

  SD.Games.register({
    id: "snowman", name: "Snowman Workshop", icon: "☃️", color: 0xffffff, status: "stub",
    blurb: "Roll the snow, stack it up, and dress your snowman!",
    snowman,
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE;
      ctx.add(S.ground(80)); ctx.add(S.mountains());
      [[-9, -8], [9, -9], [-13, 0], [13, -1]].forEach(([x, z]) => { const t = S.tree(1.2); t.position.set(x, 0, z); ctx.add(t); });
      const stand = E.mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.3, 20), E.mat(S.C.wood), 2.5, 0.15, -2); ctx.add(stand);
      const sm = snowman(ctx, [1.0, 0.75, 0.52]); sm.position.set(2.5, 0.3, -2); ctx.add(sm);
      [[-3.5, 1.5, 0.7], [-1.2, 3.0, 0.45], [-5, -1.5, 0.35]].forEach(([x, z, r]) => { const b = E.mesh(E.geo("sm.ball", () => new THREE.SphereGeometry(1, 18, 14)), E.mat(0xf8fbff), x, r, z); b.scale.setScalar(r); ctx.add(b); });
      ctx.kid.place(-2, 1.5, 0.4);
      ctx.camera([0, 5, 10.5], [0, 1.4, -1], true);
      SD.Games.stub(ctx, "Coming: roll snowballs and build your own snowman!", async (r) => {
        const picks = 2 + r.correct;   // 2 free decorations + 1 per right answer
        ctx.banner(`${r.correct} right! You can pick ${picks} decorations.`, 3000);
        ctx.kid.react("cheer");
      });
    }
  });
})(window.SD);
