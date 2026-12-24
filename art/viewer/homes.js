/* homes.js: how a home is put together from kit files, and the viewer's home pages.
   This is the reference reading of art/CONTRACT.md 12 ("Homes"); the game's own assembler (W-track) is built from it.

     SDKit.houseParts(steps, roof, theme, opt) -> the list of kit files of a home (the same rule as kitspec.house_parts)
     SDKit.house(spec) -> Promise(Group)   spec = { steps: ["cabin", "porch_lights", ...], roof: "candy", theme: "cat",
                                                    colours: "navy" | { main, trim, legs, accent }, lod: 0 | 1 | 2,
                                                    dress: ["wreath", "lantern", "mat", "mailbox"] | false, smoke: false }
     SDKit.setHouseLod(home, lod)          SDKit.tickHouse(home, seconds)   (idle motions; reduced motion: do not call)

   One home is ONE draw call for everything that stands still (all modules merged, the fence too) plus one small draw
   call for each moving piece at the near and mid levels. At the far level the moving pieces are part of the one mesh.
   Colours: one material a home, four slots (main = wall, trim, legs = roof, accent = door); nothing is rebuilt. */
(function () {
  "use strict";
  var T = THREE, Kit = window.SDKit, geoCache = {};

  Kit.houseParts = function (steps, roof, theme, opt) {
    opt = opt || {};
    var H = Kit.manifest.contract.house, st = {}; (steps || []).forEach(function (s) { st[s] = 1; });
    var fence = "home_fence." + (st.castle_trim ? "fort" : st.big_porch ? "picket" : "rail");
    var deco = (opt.dress === false ? [] : (opt.dress || H.dress)).map(function (d) { return "home_dress." + d; });
    if (theme) return ["theme_" + theme].concat(deco, [fence]);
    var body = st.two_storey ? "s2" : "s1", porch = st.big_porch ? "big" : st.porch_lights ? "lit" : "stoop";
    var rf = (roof && roof !== "plain" && roof !== "star" && st.star_roof) ? roof : st.star_roof ? "star" : "plain";
    var out = ["home_body." + body, "home_porch." + porch, "home_roof." + rf];
    if (st.castle_trim) out.push("home_castle." + body);
    if (st.porch_lights) deco.unshift("home_lights.eave", "home_lights." + (porch === "big" ? "big" : "lit"));
    if (opt.smoke !== false && H.chimney_roofs.indexOf(rf) >= 0) deco.push("home_smoke");
    return out.concat(deco, [fence]);
  };

  /* The colours of a home: a named set or four colours; a theme brings its own and lets the child change some. */
  Kit.housePalette = function (spec, themeEntry) {
    var H = Kit.manifest.contract.house, base = Object.assign({ fluff: "#FFF3E4" }, H.colours.barn_red), c = spec.colours;
    if (typeof c === "string") c = H.colours[c];
    if (themeEntry && themeEntry.theme) {
      Object.assign(base, themeEntry.theme.palette || {});
      (themeEntry.theme.recolour || []).forEach(function (k) { if (c && c[k]) base[k] = c[k]; });
    } else Object.assign(base, c || {});
    return base;
  };

  function yOffset(id, ids) {
    if (!Kit.manifest.contract.house.lifted.some(function (p) { return id.indexOf(p) === 0; })) return 0;
    var body = ids.filter(function (x) { return x.indexOf("home_body.") === 0; })[0];
    return Kit.manifest.contract.house.wall_top[body.split(".")[1]];
  }

  /* All modules of a home at one detail level: the still part merged, the moving pieces apart (split) or merged in. */
  function buildGeo(ids, assets, lod, split) {
    var key = ids.join("+") + "@" + lod + (split ? "s" : ""); if (geoCache[key]) return geoCache[key];
    var groups = {}, order = [];
    function bucket(k) { if (!groups[k]) { groups[k] = { pos: [], nor: [], col: [], sds: [], idx: [], map: null }; order.push(k); } return groups[k]; }
    bucket("still");
    assets.forEach(function (a, ai) {
      var d = Kit.decode(a, lod), dy = yOffset(ids[ai], ids), mo = a.entry.motion || {}, names = Kit.manifest.contract.building_bones, bone = new Uint8Array(d.n), i, k;
      if (d.ji) for (i = 0; i < d.n; i++) { var best = 0; for (k = 1; k < 4; k++) if (d.jw[i * 4 + k] > d.jw[i * 4 + best]) best = k; bone[i] = d.ji[i * 4 + best]; }
      var maps = {};
      for (i = 0; i < d.idx.length; i += 3) {
        var b = bone[d.idx[i]], m = b && split && mo[names[b]] ? mo[names[b]] : null, gk = m ? ai + ":" + b : "still", g = bucket(gk), mp = maps[gk] = maps[gk] || {};
        if (m && !g.motion) { g.motion = m; g.pivot = [m.pivot[0], m.pivot[1] + dy, m.pivot[2]]; }
        for (k = 0; k < 3; k++) {
          var v = d.idx[i + k], nv = mp[v];
          if (nv == null) {
            nv = mp[v] = g.pos.length / 3; var px = m ? m.pivot : [0, -dy, 0];
            g.pos.push(d.pos[v * 3] - px[0], d.pos[v * 3 + 1] - px[1], d.pos[v * 3 + 2] - px[2]); g.nor.push(d.nor[v * 3], d.nor[v * 3 + 1], d.nor[v * 3 + 2]);
            g.col.push(d.col[v * 4], d.col[v * 4 + 1], d.col[v * 4 + 2], d.col[v * 4 + 3]); g.sds.push(d.sds[v * 4], d.sds[v * 4 + 1], d.sds[v * 4 + 2], d.sds[v * 4 + 3]);
          }
          g.idx.push(nv);
        }
      }
    });
    var out = { still: null, movers: [], tris: 0, bytes: 0 };
    order.forEach(function (k) {
      var g = groups[k], geo = new T.BufferGeometry(), n = g.pos.length / 3;
      geo.setAttribute("position", new T.BufferAttribute(new Float32Array(g.pos), 3)); geo.setAttribute("normal", new T.BufferAttribute(new Float32Array(g.nor), 3));
      geo.setAttribute("sdc", new T.BufferAttribute(new Uint8Array(g.col), 4, true)); geo.setAttribute("sds", new T.BufferAttribute(new Uint8Array(g.sds), 4, false));
      geo.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx), 1)); geo.computeBoundingSphere();
      out.tris += g.idx.length / 3; out.bytes += n * 32 + g.idx.length * 2;
      if (k === "still") out.still = geo; else { geo.boundingSphere.radius *= 1.5; out.movers.push({ geo: geo, motion: g.motion, pivot: g.pivot }); }
    });
    geoCache[key] = out; return out;
  }

  Kit.house = function (spec) {
    spec = spec || {};
    var ids = Kit.houseParts(spec.steps || ["cabin"], spec.roof, spec.theme, { dress: spec.dress, smoke: spec.smoke });
    if (spec.fence === false) ids = ids.filter(function (x) { return x.indexOf("home_fence.") !== 0; });
    return Promise.all(ids.map(Kit.asset)).then(function (assets) {
      var grp = new T.Group(), themeE = spec.theme ? assets[0].entry : null, mat = Kit.material(Kit.housePalette(spec, themeE));
      grp.name = "home"; grp.userData = { house: true, ids: ids, assets: assets, material: mat, lod: -1, sockets: {}, phase: spec.phase || 0, movers: [], still: null, spec: spec, tris: 0, draws: 1 };
      assets.forEach(function (a, i) { var dy = yOffset(ids[i], ids); Object.keys(a.sockets).forEach(function (k) { var p = a.sockets[k].position; grp.userData.sockets[k] = new T.Vector3(p.x, p.y + dy, p.z); }); });
      grp.userData.still = new T.Mesh(new T.BufferGeometry(), mat); grp.add(grp.userData.still);
      Kit.setHouseLod(grp, spec.lod || 0);
      return grp;
    });
  };

  Kit.setHouseLod = function (grp, lod) {
    var u = grp.userData; if (u.lod === lod) return;
    var split = lod < 2 && u.spec.still !== true, g = buildGeo(u.ids, u.assets, lod, split);
    u.movers.forEach(function (m) { grp.remove(m.mesh); }); u.movers = [];
    u.still.geometry = g.still; u.lod = lod; u.tris = g.tris; u.bytes = g.bytes; u.geoKey = u.ids.join("+") + "@" + lod;
    g.movers.forEach(function (m) { var mesh = new T.Mesh(m.geo, u.material); mesh.position.set(m.pivot[0], m.pivot[1], m.pivot[2]); grp.add(mesh); u.movers.push({ mesh: mesh, motion: m.motion, pivot: m.pivot }); });
    u.draws = 1 + u.movers.length;
  };

  var AX = new T.Vector3();
  Kit.tickHouse = function (grp, t) {
    var u = grp.userData;
    for (var i = 0; i < u.movers.length; i++) {
      var m = u.movers[i], o = m.motion, L = Kit.houseLoop, per = L ? L / Math.max(1, Math.round(L / o.period)) : o.period;      // houseLoop: every motion closes after L seconds (for a film that loops)
      var x = (t / per + (o.phase || 0) + u.phase) * Math.PI * 2;
      AX.set(o.axis[0], o.axis[1], o.axis[2]);
      if (o.kind === "spin") m.mesh.quaternion.setFromAxisAngle(AX, x);
      else if (o.kind === "sway") m.mesh.quaternion.setFromAxisAngle(AX, (o.deg || 8) * Math.PI / 180 * (Math.sin(x) + 0.28 * Math.sin(x * (L ? 3 : 2.7) + 1.3)));
      else if (o.kind === "bob") { var k = (o.amount || 0.1) * Math.sin(x); m.mesh.position.set(m.pivot[0] + AX.x * k, m.pivot[1] + AX.y * k, m.pivot[2] + AX.z * k); }
    }
  };

  /* ================================================================================================================
     The viewer's home pages. viewer.js hands over its own helpers (V).
       ?set=house   one home          &steps=cabin,porch_lights,big_porch,star_roof,two_storey,castle_trim  &roof=candy
                                      &theme=cat  &colours=navy  &view=34|front|street|road|far|side|back|top  &fence=0
       ?set=ladder  the six steps of the ladder in a row            ?set=roofs   the eight roofs
       ?set=colours one home in the six free colour sets            ?set=themes  the big themes (&ids=cat,dog)
       ?set=street  ten lots in a row (&cam=town|walk|wide|high &at=3 the lot the camera stands at &mix=0 ladder only)
       ?set=green   ten lots round a shared green, with children (&cam=above|middle|top &yaw=40 &kids=0 &mix=2)
     ================================================================================================================ */
  window.SDHomeSets = function (sets, V) {
    Kit.houseLoop = +(V.Q.loop || 0);
    var Q = V.Q, H = function () { return Kit.manifest.contract.house; }, homes = V.homes, pools = [], halos = [];
    var ALL = ["cabin", "porch_lights", "big_porch", "star_roof", "two_storey", "castle_trim"];
    var LADDER = [["cabin"], ["cabin", "porch_lights"], ["cabin", "porch_lights", "big_porch"], ["cabin", "porch_lights", "big_porch", "star_roof"],
      ["cabin", "porch_lights", "big_porch", "star_roof", "two_storey"], ALL];
    var NAMES = ["Cozy Cabin", "Porch Lights", "Big Porch and Yard", "Star Roof", "Two-Storey House", "Snow Castle Trim"];
    function steps() { return Q.steps ? (Q.steps === "all" ? ALL : Q.steps.split(",")) : ["cabin"]; }

    /* Put a home in the scene. o = { at: [x, z], ry, steps, roof, theme, colours, lod, fence, dress } */
    function home(o) {
      return Kit.house({ steps: o.steps, roof: o.roof, theme: o.theme, colours: o.colours, lod: o.lod != null ? o.lod : V.LOD, fence: o.fence, phase: o.phase || 0, still: o.still }).then(function (h) {
        h.position.set(o.at[0], 0, o.at[1]); h.rotation.y = o.ry || 0; V.scene.add(h); h.updateMatrixWorld(true); homes.push(h);
        var S = h.userData.sockets, w = function (p) { return p.clone().applyMatrix4(h.matrixWorld); };
        Object.keys(S).forEach(function (k) {
          if (k.indexOf("lamp_") === 0) { var p = w(S[k]); halos.push([p.x, p.y, p.z, 1.5]); pools.push([p.x, p.z, 2.6, 0.55]); V.lampSpots.push(p); }
          if (k.indexOf("window_") === 0 && S[k].y < 4) { var q = w(new T.Vector3(S[k].x + (Math.abs(S[k].x) > 4.9 ? Math.sign(S[k].x) * 1.6 : 0), 0, S[k].z + (Math.abs(S[k].x) > 4.9 ? 0 : 1.9))); pools.push([q.x, q.z, 2.3, 0.42]); }
          if (k.indexOf("window_") === 0) { var r = w(S[k]); halos.push([r.x, r.y, r.z, 1.9]); }
        });
        var d = w(new T.Vector3(0, 0, 7.4)); pools.push([d.x, d.z, 2.4, 0.30]);
        if ((o.steps || []).indexOf("porch_lights") >= 0) Object.keys(S).forEach(function (k) {
          if (k.indexOf("lights_") !== 0) return; var p = w(S[k]); halos.push([p.x, p.y - 0.25, p.z, 0.95]);
          if (+k.slice(7) % 2 === 0) { var g = w(new T.Vector3(S[k].x * 1.08, 0, S[k].z + 2.2)); pools.push([g.x, g.z, 2.6, 0.20]); }
        });
        return h;
      });
    }
    function shadowSpots(o) {                                         // soft ground shade under a home, in the one shadow mesh
      var c = Math.cos(o.ry || 0), s = Math.sin(o.ry || 0), out = [];
      [].forEach(function (p) { out.push([o.at[0] + p[0] * c + p[1] * s, o.at[1] - p[0] * s + p[1] * c, p[2]]); });
      return out;
    }
    /* Night dressing made here, two draws for a whole street: pools of warm light on the snow, and soft halos. */
    function nightGlow() {
      var P = Kit.palette.presets[V.PRESET]; if (P.lamp_power <= 0.3 || Q.glow === "0") return;
      var pos = [], col = [], idx = [], seg = 16, c = new T.Color(P.lamp).multiply(new T.Color(1.25, 0.80, 0.42)), k = Math.min(1, (P.lamp_power - 0.3) / 0.6);     // warmer than the lamp itself: on pale snow a pool must turn the snow amber, not white
      pools.forEach(function (p) {
        var b = pos.length / 3; pos.push(p[0], 0.03, p[1]); col.push(c.r * p[3] * k, c.g * p[3] * k, c.b * p[3] * k);
        for (var i = 0; i < seg; i++) { var a = i / seg * Math.PI * 2; pos.push(p[0] + Math.cos(a) * p[2], 0.03, p[1] + Math.sin(a) * p[2] * 0.8); col.push(0, 0, 0); idx.push(b, b + 1 + (i + 1) % seg, b + 1 + i); }
      });
      var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
      var m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); m.renderOrder = 2; m.frustumCulled = false; V.scene.add(m);
      var n = 32, d = new Uint8Array(n * n * 4);
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var r = Math.hypot(x - 15.5, y - 15.5) / 15.5, a = Math.max(0, 1 - r); a = a * a; d[(y * n + x) * 4] = 255; d[(y * n + x) * 4 + 1] = 196; d[(y * n + x) * 4 + 2] = 110; d[(y * n + x) * 4 + 3] = Math.round(a * 255); }
      var tex = new T.DataTexture(d, n, n, T.RGBAFormat); tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearFilter; tex.needsUpdate = true; V.addTex(n * n * 4);
      var hp = [], hs = []; halos.forEach(function (h) { hp.push(h[0], h[1], h[2]); hs.push(h[3]); });
      var hg = new T.BufferGeometry(); hg.setAttribute("position", new T.Float32BufferAttribute(hp, 3)); hg.setAttribute("size", new T.Float32BufferAttribute(hs, 1));
      var hm = new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { map: { value: tex }, k: { value: 0.30 * k }, px: { value: innerHeight } },
        vertexShader: "attribute float size; uniform float px; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = size * px * projectionMatrix[1][1] / -mv.z; }",
        fragmentShader: "uniform sampler2D map; uniform float k; void main(){ vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(c.rgb, c.a * k); }" });
      var pts = new T.Points(hg, hm); pts.renderOrder = 6; pts.frustumCulled = false; V.scene.add(pts);
    }
    /* The shade a home throws on the snow: one soft-edged patch a home, all in one mesh (one draw). */
    function homeShade() {
      var P = Kit.palette.presets[V.PRESET], sc = new T.Color(P.ground_shade), pos = [], col = [], idx = [], sun = Kit.shared.sunDir.value;
      var sx = -P.sun[0], sz = -P.sun[2], sl = Math.hypot(sx, sz) || 1, len = Math.min(5, 2.2 / Math.max(0.25, P.sun[1])); sx = sx / sl * len; sz = sz / sl * len;
      homes.forEach(function (h) {
        var inner = [[-5.5, -3.0], [5.5, -3.0], [5.5, 5.9], [-5.5, 5.9]], b = pos.length / 3, i;
        var wp = function (x, z, ox, oz) { var v = new T.Vector3(x, 0, z).applyMatrix4(h.matrixWorld); return [v.x + ox, 0.014, v.z + oz]; };
        for (i = 0; i < 4; i++) { var p = wp(inner[i][0], inner[i][1], sx * 0.5, sz * 0.5); pos.push(p[0], p[1], p[2]); col.push(sc.r * .55, sc.g * .58, sc.b * .78, .60); }
        for (i = 0; i < 4; i++) { var e = inner[i], q = wp(e[0] + Math.sign(e[0]) * 2.6, e[1] + Math.sign(e[1] - 1) * 2.6, sx * 1.6, sz * 1.6); pos.push(q[0], q[1], q[2]); col.push(sc.r, sc.g, sc.b, 0); }
        idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
        for (i = 0; i < 4; i++) { var j = (i + 1) % 4; idx.push(b + i, b + j, b + 4 + j, b + i, b + 4 + j, b + 4 + i); }
      });
      var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 4)); g.setIndex(idx);
      var m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide })); m.renderOrder = 1; m.frustumCulled = false; V.scene.add(m);
    }
    function world(spots, big) { V.buildWorld(spots); if (big) V.ground().scale.setScalar(big); homeShade(); nightGlow(); }
    function cam(x, y, z, lx, ly, lz, fov) { V.camera.position.set(x, y, z); V.look.set(lx, ly, lz); V.camera.fov = fov; }
    /* a row of homes, the camera far enough to hold them all */
    function row(list, dx, opt) {
      opt = opt || {}; var jobs = [], spots = [], n = list.length, per = opt.per || n, rows = Math.ceil(n / per), dz = opt.dz || 30;
      list.forEach(function (o, i) {
        var r = Math.floor(i / per), c = i % per, at = [(c - (per - 1) / 2) * dx, -r * dz]; o = Object.assign({ at: at, phase: i * 0.13 }, o);
        jobs.push(home(o)); spots.push.apply(spots, shadowSpots(o)); if (o.label) V.tag(o.label, [at[0], -0.2, at[1] + (opt.tagZ != null ? opt.tagZ : 15)]);
      });
      var wide = per * dx, fov = 22, tall = opt.tall || 13, need = Math.max(wide * innerHeight / innerWidth, tall + (rows - 1) * 9) * 1.04, D = need / (2 * Math.tan(fov * Math.PI / 360));
      var mid = opt.midZ != null ? opt.midZ : 6;
      cam(0, (opt.lookY || 4.2) + D * (opt.pitch != null ? opt.pitch : 0.16), mid + D, 0, opt.lookY || 4.2, mid - (rows - 1) * dz * 0.5, fov);
      return Promise.all(jobs).then(function () { world(spots, 3); Kit.shared.fogR.value.set(D * 1.2, D * 4); });
    }

    sets.house = function () {
      var o = { at: [0, 0], steps: steps(), roof: Q.roof, theme: Q.theme, colours: Q.colours, fence: Q.fence === "0" ? false : undefined }, view = Q.view || "34";
      return home(o).then(function (h) {
        var top = 0; h.userData.assets.forEach(function (a, i) { top = Math.max(top, a.entry.hi[1] + (h.userData.ids[i].indexOf("home_roof.") === 0 ? H().wall_top[h.userData.ids[0].split(".")[1]] : 0)); });
        var my = top * 0.46, fz = Q.fence === "0" ? 3 : 6;
        if (view === "front") cam(0, my + 2.5, fz + 44, 0, my, fz, 22);
        else if (view === "34") cam(21, my + 7.5, fz + 38, 0, my - 0.3, fz - 1, 22);
        else if (view === "34l") cam(-21, my + 7.5, fz + 38, 0, my - 0.3, fz - 1, 22);
        else if (view === "side") cam(46, my + 3, 4, 0, my, 4, 22);
        else if (view === "back") cam(-16, my + 6, -40, 0, my, 2, 22);
        else if (view === "top") cam(0, 60, 22, 0, 0, 5, 22);
        else if (view === "close") cam(+(Q.cx || 4), +(Q.cy || 3.2), +(Q.cz || 15), +(Q.lx || 1), +(Q.ly || 2.4), 3, 24);
        else if (view === "street") cam(4, 5.4, 2.5 + 26, 1.2, 2.3, 6, 42);      // the town's own camera: fov 42, 11.5 behind and 5.4 above a kid on the road
        else if (view === "road") cam(4, 5.4, 2.5 + 34, 1.2, 4.1, 6, 42);         // from across the road: the same lens a little further back, so that the tallest home is whole
        else if (view === "far") cam(8, 5.4, 2.5 + 62, 2, 2.6, 6, 42);
        world(shadowSpots(o));
        if (view !== "street" && view !== "far" && view !== "road") Kit.shared.fogR.value.set(80, 260);
      });
    };
    sets.ladder = function () {
      var only = Q.only ? Q.only.split(",").map(Number) : [0, 1, 2, 3, 4, 5];
      return row(only.map(function (i) { return { steps: LADDER[i], colours: Q.colours, label: (i + 1) + ". " + NAMES[i], fence: Q.fence === "0" ? false : undefined }; }), +(Q.dx || 17.6), { tall: 15, lookY: 4.6, per: +(Q.per || 6) });
    };
    sets.roofs = function () {
      var R = H().roofs, st = Q.steps ? steps() : ["cabin", "porch_lights", "star_roof"];
      return row(R.map(function (r, i) { return { steps: r === "plain" ? st.filter(function (s) { return s !== "star_roof"; }) : st, roof: r, colours: Q.colours || ["barn_red", "navy", "sage", "mustard", "cream", "slate", "navy", "barn_red"][i], fence: false, label: r }; }), 14, { tall: 13, per: +(Q.per || 4), dz: 30, tagZ: 9.5, midZ: 0, pitch: 0.55 });
    };
    sets.colours = function () {
      var names = Object.keys(H().colours), st = Q.steps ? steps() : ["cabin", "porch_lights", "big_porch"];
      return row(names.map(function (c) { return { steps: st, roof: Q.roof, theme: Q.theme, colours: c, fence: false, label: c.replace("_", " ") }; }), 13.2, { tall: 12, per: +(Q.per || 6), dz: 22, tagZ: 9.5, midZ: 2 });
    };
    sets.themes = function () {
      var ids = Q.ids ? Q.ids.split(",") : H().themes;
      return row(ids.map(function (t) { return { theme: t, steps: Q.steps ? steps() : ["cabin"], colours: Q.colours, label: t, fence: Q.fence === "0" ? false : undefined }; }), +(Q.dx || 18.5), { tall: 15, lookY: 4.6, per: +(Q.per || ids.length), dz: 30 });
    };

    /* Ten lots along a gentle bend, as a neighbourhood has. The mix: ladder steps at every stage, special roofs, themes. */
    var STREET = [
      { steps: LADDER[0], colours: "sage" }, { theme: "cat", steps: LADDER[2] }, { steps: LADDER[3], colours: "navy", roof: "candy" }, { steps: LADDER[1], colours: "mustard" },
      { theme: "aquarium", steps: LADDER[1] }, { steps: ALL, colours: "barn_red" }, { theme: "workshop", steps: LADDER[2] }, { steps: LADDER[4], colours: "cream", roof: "woolhat" },
      { theme: "icecastle", steps: ALL }, { theme: "dog", steps: LADDER[2] }];
    var PLAIN = [{ steps: LADDER[0], colours: "sage" }, { steps: LADDER[2], colours: "navy" }, { steps: LADDER[3], colours: "cream", roof: "candy" }, { steps: LADDER[1], colours: "mustard" },
      { steps: LADDER[4], colours: "slate", roof: "toadstool" }, { steps: ALL, colours: "barn_red" }, { steps: LADDER[3], colours: "sage", roof: "rainbow" }, { steps: LADDER[4], colours: "cream", roof: "woolhat" },
      { steps: ALL, colours: "navy", roof: "icecrown" }, { steps: LADDER[2], colours: "slate" }];
    function lot(i) { var x = (i - 4.5) * 26, R = 210, a = x / R; return { x: Math.sin(a) * R, z: -(1 - Math.cos(a)) * R + (i % 2) * 1.6, ry: -a }; }
    sets.street = function () {
      var list = (Q.mix === "0" || !Kit.manifest.assets.theme_cat) ? PLAIN : STREET, jobs = [], spots = [], at = Q.at != null ? +Q.at : 4.5, camName = Q.cam || "walk";
      var L0 = lot(Math.floor(at)), L1 = lot(Math.ceil(at)), f = at - Math.floor(at), cx = L0.x + (L1.x - L0.x) * f, cz = L0.z + (L1.z - L0.z) * f;
      var near = +(Q.near || 34), mid = +(Q.mid || 80), eye;
      if (camName === "town") eye = [cx + 3, 5.4, cz + 2.5 + 26, cx + 1, 2.2, cz + 6, 42];                              // standing on the road outside one home
      else if (camName === "walk") eye = [cx - 20, 5.4, cz + 30, cx + 16, 2.4, cz + 5, 42];                             // walking along the road: homes run away to the right
      else if (camName === "high") eye = [cx, 34, cz + 78, cx, 0, cz + 2, 42];
      else eye = [cx, 24, cz + 168, cx, 2, cz - 4, 22];                                                                 // wide: all ten in the picture, through a long lens
      if (Q.eye) { var e = Q.eye.split(",").map(Number); eye = [cx + e[0], e[1], cz + e[2], cx + e[3], e[4], cz + e[5], e[6] || 42]; }
      cam.apply(null, eye);
      list.forEach(function (o, i) {
        var L = lot(i), d = Math.hypot(L.x - eye[0], L.z + 6 - eye[2]), lod = Q.lod != null ? V.LOD : d < near ? 0 : d < mid ? 1 : 2;
        o = Object.assign({ at: [L.x, L.z], ry: L.ry, lod: lod, phase: i * 0.17, still: V.LOW && lod > 0 }, o);       // low quality: only the near homes move (one draw call for each of the others)
        jobs.push(home(o).then(function (h) { return dress(h, i, lod); })); spots.push.apply(spots, shadowSpots(o));
      });
      /* the road: packed snow a shade darker, and pines between the lots */
      var P = Kit.palette.presets[V.PRESET], pos = [], idx = [], n = 40;
      for (var i = 0; i <= n; i++) { var x = (i / n - 0.5) * 300, R = 210, a = x / R, zz = -(1 - Math.cos(a)) * R + 19.5; pos.push(Math.sin(a) * R, 0.008, zz - 3.6, Math.sin(a) * R, 0.008, zz + 3.6); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      var rg = new T.BufferGeometry(); rg.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
      var road = new T.Mesh(V.clayGeo(rg, P.ground_shade, 1), Kit.material()); V.scene.add(road);
      if (Kit.manifest.assets.tree_pine && Q.trees !== "0") for (var t = 0; t < 11; t++) {
        var Lt = lot(t - 0.5), s = 0.9 + ((t * 7) % 5) * 0.09, d2 = Math.hypot(Lt.x - eye[0], Lt.z - eye[2]);
        jobs.push(V.place("tree_pine", { at: [Lt.x + ((t * 5) % 3 - 1) * 1.2, 0, Lt.z - 3 + ((t * 3) % 4) * 2.2], ry: t * 1.3, scale: s, lod: Q.lod != null ? V.LOD : d2 < near ? 0 : d2 < mid ? 1 : 2 })); spots.push([Lt.x, Lt.z - 1, 2.6]);
      }
      return Promise.all(jobs).then(function () { world(spots, 3); if (camName === "wide" || camName === "high") Kit.shared.fogR.value.set(260, 900); else Kit.shared.fogR.value.set(+(Q.fog0 || 50), +(Q.fog1 || 190)); });
    };
    /* ---- The green: ten lots round a shared green, every door facing it. The proposal for the multiplayer packages
       (M-03, M-09, M-10), written down in art/DIRECTION.md 20. Four lots across the far end, three down each side,
       the sides opened 20 degrees so that the mouth is wider than the far end; the open mouth is where the road
       comes in and where the overview camera stands. ---- */
    var GREEN = { pitch: 16, farZ: -34, farX: [-24, -8, 8, 24], sideX: 33, sideZ: -13, splay: 20, mid: [0, 2], ring: 16, pond: [0, 3, 9, 6], tree: [0, -48], play: [8.5, 12.5] };
    function greenLot(i) {
      if (i < 4) return { x: GREEN.farX[i], z: GREEN.farZ, ry: 0 };
      var k = (i - 4) % 3, sx = i < 7 ? -1 : 1, a = GREEN.splay * Math.PI / 180;
      return { x: sx * (GREEN.sideX + Math.sin(a) * GREEN.pitch * k), z: GREEN.sideZ + Math.cos(a) * GREEN.pitch * k, ry: -sx * (Math.PI / 2 - a) };
    }
    var GREEN_MIX = [{ steps: LADDER[3], colours: "navy", roof: "candy" }, { theme: "cat", steps: LADDER[2] }, { steps: ALL, colours: "barn_red" }, { theme: "workshop", steps: LADDER[1] },
      { steps: LADDER[4], colours: "cream" }, { theme: "dog", steps: LADDER[2] }, { steps: LADDER[0], colours: "sage" },
      { steps: LADDER[2], colours: "slate" }, { theme: "aquarium", steps: LADDER[1] }, { steps: LADDER[1], colours: "mustard" }];
    var GREEN_MIX2 = [{ theme: "snowfort", steps: LADDER[1] }, { steps: LADDER[4], colours: "sage", roof: "toadstool" }, { theme: "icecastle", steps: ALL }, { steps: LADDER[2], colours: "mustard" },
      { steps: LADDER[0], colours: "navy" }, { steps: LADDER[3], colours: "cream", roof: "rainbow" }, { theme: "cat", steps: LADDER[1] },
      { theme: "dog", steps: LADDER[0] }, { steps: LADDER[1], colours: "barn_red" }, { steps: ALL, colours: "slate", roof: "icecrown" }];
    sets.green = function () {
      var list = Q.mix === "2" ? GREEN_MIX2 : Q.mix === "0" ? PLAIN : GREEN_MIX, jobs = [], spots = [], camName = Q.cam || "above", G = GREEN, mx = G.mid[0], mz = G.mid[1];
      var near = +(Q.near || 34), mid = +(Q.mid || 80), eye, P = Kit.palette.presets[V.PRESET];
      var yaw = +(Q.yaw || 0) * Math.PI / 180, dx = -Math.sin(yaw), dz = -Math.cos(yaw), kx = mx + +(Q.kx || 0), kz = mz + (Q.kz != null ? +Q.kz : 12);       // the child the town camera follows
      if (camName === "middle") eye = [kx - dx * 11.5, 5.4, kz - dz * 11.5, kx + dx * 6, 2.3, kz + dz * 6, 42];        // the town's own camera: 11.5 behind and 5.4 above a child on the green
      else if (camName === "top") eye = [0, 150, 6, 0, 0, 0, 42];
      else eye = [0, 47, 84, 0, 0, -8, 42];                                                                           // above the mouth, looking in: all ten doors
      if (Q.eye) { var e = Q.eye.split(",").map(Number); eye = e.concat([42]).slice(0, 7); }
      cam.apply(null, eye);
      var lodAt = function (x, z, n, m) { var d = Math.hypot(x - eye[0], z - eye[2], eye[1]); return Q.lod != null ? V.LOD : d < (n || near) ? 0 : d < (m || mid) ? 1 : 2; };
      list.forEach(function (o, i) {
        var L = greenLot(i), lod = lodAt(L.x + Math.sin(L.ry) * 5, L.z + Math.cos(L.ry) * 5);
        o = Object.assign({ at: [L.x, L.z], ry: L.ry, lod: lod, phase: i * 0.17, still: V.LOW && lod > 0 }, o);
        jobs.push(home(o).then(function (h) { return dress(h, i, lod); }));
      });
      /* packed-snow paths in one mesh: a ring round the green, a spur to every gate, the road in at the mouth */
      var pos = [], idx = [], quad = function (ax, az, bx, bz, w) {
        var l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l * w / 2, nz = (bx - ax) / l * w / 2, b = pos.length / 3;
        pos.push(ax + nx, 0.008, az + nz, ax - nx, 0.008, az - nz, bx - nx, 0.008, bz - nz, bx + nx, 0.008, bz + nz); idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      };
      for (var r = 0; r < 40; r++) { var a0 = r / 40 * Math.PI * 2, a1 = (r + 1) / 40 * Math.PI * 2; quad(mx + Math.sin(a0) * G.ring, mz + Math.cos(a0) * G.ring, mx + Math.sin(a1) * G.ring, mz + Math.cos(a1) * G.ring, 2.6); }
      for (var j = 0; j < 10; j++) { var L = greenLot(j), gx = L.x + Math.sin(L.ry) * 13.2, gz = L.z + Math.cos(L.ry) * 13.2, d = Math.hypot(gx - mx, gz - mz); quad(gx, gz, mx + (gx - mx) / d * (G.ring - 0.6), mz + (gz - mz) / d * (G.ring - 0.6), 2.0); }
      quad(mx, mz + G.ring - 0.6, mx, mz + 120, 5.2);
      var rg = new T.BufferGeometry(); rg.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
      V.scene.add(new T.Mesh(V.clayGeo(rg, "#" + new T.Color(P.ground).lerp(new T.Color(P.ground_shade), 0.5).getHexString(), 1), Kit.material()));
      /* the skating pond: one flat piece of ice with a paler middle */
      var fam = function (n) { for (var f = 0; f < Kit.palette.families.length; f++) if (Kit.palette.families[f].name === n) return f; return 0; };
      var pg = new T.CircleGeometry(1, 28); pg.rotateX(-Math.PI / 2); pg.scale(G.pond[2], 1, G.pond[3]); pg.translate(G.pond[0], 0.02, G.pond[1]);
      V.scene.add(new T.Mesh(V.clayGeo(pg, Kit.palette.roles.ice, fam("ice")), Kit.material()));
      var bank = new T.RingGeometry(1, 1.12, 28); bank.rotateX(-Math.PI / 2); bank.scale(G.pond[2], 1, G.pond[3]); bank.translate(G.pond[0], 0.03, G.pond[1]);
      V.scene.add(new T.Mesh(V.clayGeo(bank, Kit.palette.roles.snow_lit, 1), Kit.material()));
      /* the big tree behind the far row, pines behind the lots, lanterns round the pond, a snowman */
      var put = function (id, x, z, sc, ry, n, m) { if (Kit.manifest.assets[id]) { jobs.push(V.place(id, { at: [x, 0, z], ry: ry || 0, scale: sc, lod: lodAt(x, z, n, m) })); spots.push([x, z, sc * (id === "tree_pine" ? 1.9 : 0.5)]); } };
      if (Q.trees !== "0") {
        put("tree_pine", G.tree[0], G.tree[1], 2.7, 0.4);                                                       // the big tree stands behind the far row: a landmark that hides no home
        [[-37, -30, 1.25], [37, -29, 1.2], [-33, -42, 1.0], [31, -44, 1.1], [-16, -45, 1.05], [16, -44, 0.95], [-47, -22, 1.1], [46, -20, 1.0], [-52, -6, 1.15], [53, -8, 1.05], [-57, 10, 1.0], [58, 9, 1.2], [-58, 30, 1.1], [57, 31, 0.95],
          [-30, 36, 1.0], [31, 38, 1.1]].forEach(function (t, k) { put("tree_pine", t[0], t[1], t[2], k * 1.3); });
      }
      [[-10.8, 3], [10.8, 3], [-6.2, 9.4], [6.2, 9.4], [-6.2, -3.4], [6.2, -3.4]].forEach(function (l, k) { put("prop_lantern", l[0], l[1], 1.5, k); });
      put("prop_snowman", G.play[0], G.play[1], 2.0, -0.5);
      /* ten children: three run rings round the snowman on the green, three walk the ring path, four stand about */
      var nk = Q.kids != null ? +Q.kids : 10, movers = [], L8 = Kit.houseLoop;
      var KIDS = [{ run: 1, c: G.play, r: 3.4, a: 0 }, { run: 1, c: G.play, r: 3.4, a: 2.1 }, { run: 1, c: G.play, r: 3.4, a: 4.2 },
        { walk: 1, c: G.mid, r: G.ring, a: 0.5, dir: 1 }, { walk: 1, c: G.mid, r: G.ring, a: 2.6, dir: -1 }, { walk: 1, c: G.mid, r: G.ring, a: 4.9, dir: 1 },
        { clip: "wave", at: [0.6, 12.0], ry: 0.2 }, { clip: "cheer", at: [-7.4, 8.4], ry: 0.9 }, { clip: "idle", at: [-9.5, -13.5], ry: 2.4 }, { clip: "look", at: [12.5, -6.5], ry: -1.2 }];
      var kidJobs = KIDS.slice(0, nk).map(function (kd, i) {
        var at = kd.at ? [mx + kd.at[0], mz + kd.at[1]] : [kd.c[0] + Math.sin(kd.a) * kd.r, kd.c[1] + Math.cos(kd.a) * kd.r], d = Math.hypot(at[0] - eye[0], at[1] - eye[2], eye[1]), lod = Q.kidlod != null ? +Q.kidlod : d < 4.2 ? 0 : d < 10 ? 1 : 2;      // the kit's own rule (DIRECTION 7): near for a head of 120 px and more, far under 50 px; at this camera that is 4.2 m and 10 m
        if (kd.at) spots.push([at[0], at[1], 0.34]);
        return V.kidAt(Object.assign(V.classmate(i + 2), { at: [at[0], 0, at[1]], ry: kd.ry || 0, lod: lod, pose: "stand", props: false })).then(function (k) { k.userData.green = kd; k.userData.kidLod = lod; return k; });
      });
      jobs.push(Promise.all(kidJobs).then(function (ks) {
        if (!ks.length) return;
        return V.loadClips().then(function () {
          ks.forEach(function (k, i) {
            var kd = k.userData.green, name = kd.run ? "run" : kd.walk ? (L8 ? "look" : "walk") : kd.clip, c = Kit.clips[name], rate = 1;
            if (L8 && c.loop) rate = Math.max(1, Math.round(L8 / c.dur)) * c.dur / L8;                                  // a film that loops: every clip closes after L8 seconds
            var a = V.playOn(k, name, { at: (i * 0.37) % 0.6, rate: rate, spot: true }); a.every = k.userData.kidLod === 2 ? 3 : 1; a.tick = i;
            if (kd.run || (kd.walk && !L8)) {
              var v = c.speed * a.k * rate, w = v / kd.r;
              if (L8) { w = Math.max(1, Math.round(w * L8 / (2 * Math.PI))) * 2 * Math.PI / L8; a.cur.rate = rate * w * kd.r / v; }
              movers.push({ k: k, kd: kd, w: w * (kd.dir || 1) });
            } else if (kd.walk) spots.push([k.position.x, k.position.z, 0.34]);
          });
        });
      }));
      return Promise.all(jobs).then(function () {
        world(spots, 3);
        /* the shade under the children who move: one small mesh, moved with them (one draw) */
        var sp = [], sc = [], si = [], seg = 8, c = new T.Color(P.ground_shade);
        movers.forEach(function () { var b = sp.length / 3; sp.push(0, 0, 0); sc.push(c.r * .62, c.g * .62, c.b * .78, .6); for (var q = 0; q < seg; q++) { sp.push(0, 0, 0); sc.push(c.r, c.g, c.b, 0); si.push(b, b + 1 + (q + 1) % seg, b + 1 + q); } });
        var sg = new T.BufferGeometry(), pa = new T.Float32BufferAttribute(sp, 3); sg.setAttribute("position", pa); sg.setAttribute("color", new T.Float32BufferAttribute(sc, 4)); sg.setIndex(si);
        if (movers.length) { var sm = new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); sm.renderOrder = 1; sm.frustumCulled = false; V.scene.add(sm); }
        V.tick = function (t) {
          movers.forEach(function (m, i) {
            var a = m.kd.a + m.w * t, x = m.kd.c[0] + Math.sin(a) * m.kd.r, z = m.kd.c[1] + Math.cos(a) * m.kd.r, b = i * (seg + 1) * 3;
            m.k.position.set(x, 0, z); m.k.rotation.y = a + (m.w > 0 ? Math.PI / 2 : -Math.PI / 2);
            pa.array[b] = x; pa.array[b + 1] = 0.013; pa.array[b + 2] = z;
            for (var q = 0; q < seg; q++) { var an = q / seg * Math.PI * 2; pa.array[b + 3 + q * 3] = x + Math.cos(an) * 0.42; pa.array[b + 4 + q * 3] = 0.013; pa.array[b + 5 + q * 3] = z + Math.sin(an) * 0.36; }
          });
          pa.needsUpdate = true;
        };
        V.tick(+(Q.t || 0));
        if (camName === "middle") Kit.shared.fogR.value.set(+(Q.fog0 || 50), +(Q.fog1 || 190)); else Kit.shared.fogR.value.set(170, 620);
      });
    };
    /* Dressing a lot with the kit's own props at the decoration spots: enough to show the spots work and the yard is alive. */
    function dress(h, i, lod) {
      var S = h.userData.sockets, jobs = [], put = function (id, sock, sc, ry) {
        if (!S[sock] || !Kit.manifest.assets[id]) return; var p = S[sock].clone().applyMatrix4(h.matrixWorld);
        jobs.push(V.place(id, { at: [p.x, p.y, p.z], ry: h.rotation.y + (ry || 0), scale: sc, lod: lod }));
      };
      if (Q.dress === "0") return h;
      if (i % 2 === 0) put("prop_snowman", "yard_2", 1.9, 0.5); else put("prop_snowman", "yard_4", 1.7, -0.4);
      if (i % 3 !== 1) put("prop_lantern", "yard_1", 1.5, 0); if (i % 3 === 0) put("prop_lantern", "yard_0", 1.5, 0);
      if (i % 4 === 2) put("prop_snowman", "yard_3", 1.4, 0.2);
      return Promise.all(jobs).then(function () { return h; });
    }
  };
})();
