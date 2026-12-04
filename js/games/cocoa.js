/* Mini-game: Hot Cocoa Stand.  Spec: DESIGN.md, "Game 5: Hot Cocoa Stand".
   Question pattern: ORDERS. Each customer's order is a question. The player answers by picking the
   right mug (multiple choice) or, for number answers, by building the order (tap in marshmallows).
   STATUS: stub. Stand, mugs and one waiting customer.
   TODO: customer queue, order bubbles from SD.Q.next(), mug picking, "build it" input for numbers,
   tips (coins) + happy/sad customers, 8-customer shift, results. */
(function (SD) {
  "use strict";
  function mug(ctx, color) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group();
    g.add(E.mesh(E.geo("co.mug", () => new THREE.CylinderGeometry(0.22, 0.19, 0.42, 14)), E.mat(color), 0, 0.21, 0));
    const top = E.mesh(E.geo("co.cocoa", () => new THREE.CircleGeometry(0.2, 14)), E.mat(0x6b3a22), 0, 0.4, 0); top.rotation.x = -Math.PI / 2; g.add(top);
    const h = E.mesh(E.geo("co.handle", () => new THREE.TorusGeometry(0.11, 0.035, 6, 10)), E.mat(color), 0.24, 0.22, 0); g.add(h);
    for (let i = 0; i < 3; i++) g.add(E.mesh(E.geo("co.mallow", () => new THREE.BoxGeometry(0.09, 0.07, 0.09)), E.mat(0xffffff), -0.08 + i * 0.08, 0.43, (i % 2) * 0.06 - 0.03));
    return g;
  }

  SD.Games.register({
    id: "cocoa", name: "Hot Cocoa Stand", icon: "☕", color: 0xffe2b8, status: "stub",
    blurb: "Serve the right order and earn tips!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE;
      ctx.add(S.ground(80)); ctx.add(S.mountains());
      [[-10, -8], [10, -9], [-14, -1], [14, -2]].forEach(([x, z]) => { const t = S.tree(1.3); t.position.set(x, 0, z); ctx.add(t); });
      const stand = new THREE.Group(); stand.position.set(0, 0, -2); ctx.add(stand);
      stand.add(E.mesh(new THREE.BoxGeometry(5, 1.4, 1.4), E.mat(S.C.wood), 0, 0.7, 0));
      stand.add(E.mesh(new THREE.BoxGeometry(5.3, 0.15, 1.7), E.mat(S.C.woodD), 0, 1.47, 0));
      [-1, 1].forEach((s) => stand.add(E.mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), E.mat(S.C.woodD), s * 2.4, 2.6, -0.5)));
      for (let i = 0; i < 6; i++) { const st = E.mesh(new THREE.BoxGeometry(0.9, 0.12, 2.0), E.mat(i % 2 ? 0xffffff : 0xd93a48), -2.25 + i * 0.9, 3.9, -0.1); st.rotation.x = 0.28; stand.add(st); }
      const sign = S.sign("☕", "Hot Cocoa", 0xffe2b8, 2.6, 1.6); sign.position.set(0, 2.9, 0.75); stand.add(sign);
      [0xffffff, 0xd93a48, 0x3f8fe0, 0xffcf4a].forEach((c, i) => { const m = mug(ctx, c); m.position.set(-1.5 + i, 1.55, 0.2); stand.add(m); });
      ctx.kid.place(0, -3.4, 0);
      const customer = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: E.world }); customer.place(2.0, 1.6, Math.PI);
      ctx.every((dt) => customer.update(dt));
      ctx.wait(1).then(() => customer.react("wave"));
      ctx.camera([0, 6, 11], [0, 1.5, -2], true);
      SD.Games.stub(ctx, "Coming: serve the right order to each customer!");
    }
  });
})(window.SD);
