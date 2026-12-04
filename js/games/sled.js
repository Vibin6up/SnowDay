/* Mini-game: Sled Hill.  Spec: DESIGN.md, "Game 3: Sled Hill".
   Question pattern: GATES. The question shows at the top; three gates down the hill show answers.
   Steer through the right one for a speed boost and coins.
   STATUS: stub. The hill, the sled and one set of real answer gates are built; nothing moves yet.
   TODO: steering (drag / arrows), downhill motion + camera follow, trees to dodge, snowflakes to collect,
   gate rounds every ~15 s using SD.Q.next() + SD.Q.record(), boost / wipeout, finish line, results. */
(function (SD) {
  "use strict";
  const K = 0.2;                         // hill slope: height gained per unit of z
  const h = (z) => (z + 70) * K;         // ground height at z (bottom of the hill is z = -70)

  function sled(ctx) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group();
    g.add(E.mesh(new THREE.BoxGeometry(1.1, 0.12, 2.2), E.mat(0xd93a48), 0, 0.32, 0));
    [-1, 1].forEach((s) => {
      g.add(E.mesh(new THREE.BoxGeometry(0.08, 0.08, 2.5), E.mat(0x7a8494), s * 0.45, 0.06, 0.05));
      const curl = E.mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 10, Math.PI), E.mat(0x7a8494), s * 0.45, 0.26, 1.28); curl.rotation.y = Math.PI / 2; curl.rotation.z = -Math.PI / 2; g.add(curl);
      g.add(E.mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), E.mat(0x7a8494), s * 0.45, 0.19, -0.7));
    });
    return g;
  }

  SD.Games.register({
    id: "sled", name: "Sled Hill", icon: "🛷", color: 0xffd5d9, status: "stub",
    blurb: "Zoom down the hill and ride through the right answer!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U;
      const hill = E.mesh(new THREE.PlaneGeometry(26, 110), E.mat(S.C.snow), 0, h(-30), -30);
      hill.rotation.x = -Math.PI / 2 + Math.atan(K); ctx.add(hill);
      ctx.add(S.mountains());
      for (let i = 0; i < 16; i++) { const z = 8 - i * 5 - U.rand(0, 2), side = i % 2 ? 1 : -1, t = S.tree(U.rand(0.9, 1.3)); t.position.set(side * U.rand(8, 11), h(z), z); ctx.add(t); }
      [[-3, -24], [4, -36], [-1, -50]].forEach(([x, z]) => { const t = S.tree(0.8); t.position.set(x, h(z), z); ctx.add(t); });
      const sl = sled(ctx); sl.position.set(0, h(4), 4); sl.rotation.x = Math.atan(K); ctx.add(sl);
      ctx.kid.place(-1.6, 4.5, Math.PI); ctx.kid.root.position.y = h(4.5);
      // one set of answer gates from a real question
      const q = ctx.Q.next(), gz = -12;
      q.answers.forEach((a, i) => {
        const x = (i - (q.answers.length - 1) / 2) * 5.2, grp = new THREE.Group(); grp.position.set(x, h(gz), gz);
        [-1, 1].forEach((s) => { const p = S.post(2.6); p.position.x = s * 1.7; grp.add(p); });
        const lab = S.sign("", a.text, 0xffffff, 3.2, 2.0); lab.position.y = 3.4; grp.add(lab);
        ctx.add(grp);
      });
      ctx.camera([0, h(15) + 6, 15], [0, h(-14) + 1, -14], true);
      SD.Games.stub(ctx, "Coming: steer your sled through the right answer!");
      ctx.wait(3.6).then(() => ctx.banner(q.title, 0));
    }
  });
})(window.SD);
