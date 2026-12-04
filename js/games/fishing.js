/* Mini-game: Ice Fishing.  Spec: DESIGN.md, "Game 4: Ice Fishing".
   Question pattern: CATCH THE ANSWER. Fish swim under the ice carrying answers; drop the line and
   reel in the fish with the right one.
   STATUS: stub. Pond, hole, hut and fish with real answers swim in circles; no catching yet.
   TODO: tap to drop line, hook timing, catch / miss animations, bucket counter, 5-minute session or
   N fish, rare "golden fish" bonus, results + coins. */
(function (SD) {
  "use strict";
  function fishMesh(ctx, color, label) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group();
    const body = E.mesh(E.geo("fi.body", () => new THREE.SphereGeometry(0.5, 14, 10)), E.mat(color)); body.scale.set(0.6, 0.55, 1.2); g.add(body);
    const tail = E.mesh(E.geo("fi.tail", () => new THREE.ConeGeometry(0.32, 0.5, 4)), E.mat(color), 0, 0, -0.75); tail.rotation.x = -Math.PI / 2; g.add(tail);
    const tag = ctx.Scenery.sign("", label, 0xffffff, 1.4, 0.88); tag.position.set(0, 0.9, 0); tag.rotation.x = -0.6; g.add(tag);
    return g;
  }

  SD.Games.register({
    id: "fishing", name: "Ice Fishing", icon: "🎣", color: 0xd3f2df, status: "stub",
    blurb: "Catch the fish with the right answer!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U;
      const POND = 9.5, HOLE = [0.6, 2.4];
      ctx.add(S.ground(80, POND)); ctx.add(S.mountains());
      const water = E.mesh(new THREE.CircleGeometry(POND, 40), E.mat(0x2a6f9e), 0, -0.8, 0); water.rotation.x = -Math.PI / 2; ctx.add(water);
      const ice = E.mesh(new THREE.CircleGeometry(POND, 40), E.mat(0xcfeaf9, { transparent: true, opacity: 0.7, depthWrite: false }), 0, 0.02, 0); ice.rotation.x = -Math.PI / 2; ctx.add(ice);
      const hole = E.mesh(new THREE.CircleGeometry(0.9, 24), E.basic(0x0f3552), HOLE[0], 0.04, HOLE[1]); hole.rotation.x = -Math.PI / 2; ctx.add(hole);
      const rim = E.mesh(new THREE.TorusGeometry(0.95, 0.12, 6, 20), E.mat(0xffffff), HOLE[0], 0.06, HOLE[1]); rim.rotation.x = Math.PI / 2; ctx.add(rim);
      // little fishing hut
      const hut = new THREE.Group(); hut.position.set(-11.5, 0, -5); hut.rotation.y = 0.5; ctx.add(hut);
      hut.add(E.mesh(new THREE.BoxGeometry(3, 2.4, 2.6), E.mat(0x3f8fe0), 0, 1.2, 0));
      const roof = E.mesh(new THREE.BoxGeometry(3.4, 0.3, 3), E.mat(S.C.snow), 0, 2.55, 0); hut.add(roof);
      hut.add(E.mesh(new THREE.BoxGeometry(0.9, 1.6, 0.1), E.mat(S.C.woodD), 0.4, 0.8, 1.31));
      const bucket = E.mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.55, 14), E.mat(0x7a8494), -2.3, 0.28, 3.6); ctx.add(bucket);
      [[-12, -9], [11, -10], [13, 2], [-13, 3]].forEach(([x, z]) => { const t = S.tree(1.2); t.position.set(x, 0, z); ctx.add(t); });
      // fish with real answers circling under the ice
      const q = ctx.Q.next(), cols = [0xff8a3d, 0xffcf4a, 0x9a6bff, 0x2fb8a6];
      const fish = q.answers.map((a, i) => { const f = fishMesh(ctx, cols[i % cols.length], a.text); f.position.y = -0.45; ctx.add(f); return { f, r: 3.2 + i * 1.7, sp: U.rand(0.25, 0.45) * (i % 2 ? 1 : -1), ph: i * 2 }; });
      ctx.every((dt, t) => fish.forEach((o) => { const a = o.ph + t * o.sp; o.f.position.x = Math.cos(a) * o.r; o.f.position.z = Math.sin(a) * o.r * 0.7; o.f.rotation.y = Math.atan2(-Math.sin(a) * o.sp, Math.cos(a) * 0.7 * o.sp); }));
      ctx.kid.place(-0.9, 3.0, 0.6);
      ctx.camera([0, 9, 14], [0, 0, -0.5], true);
      SD.Games.stub(ctx, "Coming: catch the fish with the right answer!");
      ctx.wait(3.6).then(() => ctx.banner(q.title, 0));
    }
  });
})(window.SD);
