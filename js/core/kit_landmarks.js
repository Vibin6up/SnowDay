/* Snow Day core: Art-Kit Landmarks & Rides Bridge (M6/M7 — ?kit=1 Pixar landmarks, sleigh, neighborhood tree & rides).
 * Classic script (IIFE on window.SD.KitLandmarks, no ES modules/bundler, iOS 15.4-compatible).
 * Strictly gated behind SD.Kit && SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1").
 * When disabled: ZERO fetches, ZERO mesh swaps, ZERO change to pilot behavior.
 *
 * Bridges:
 *   - Town Pixar Storybook Clay landmark exteriors (lodge_exterior, stall_cocoa, stall_bakery,
 *     hut_fishing, arch_snowball, prop_sleigh, cabin_studio, cabin_workshop, cabin_sled, prop_gazebo)
 *     mounted in Town (1 draw call each = 10 draws).
 *   - Grand Pixar Storybook Clay Neighborhood Spruce (tree_neighborhood) keeping all 20 dynamic bulbs
 *     & gold star topper intact via SD.KitLandmarks.upgradeNeighborhoodTree().
 *   - All 5 sculpted Pixar winter rides (ride_sled, ride_skis, ride_snowboard, ride_snowmobile,
 *     ride_reindeer) exposed via SD.KitLandmarks.buildRide(kind, opts) and hooked by SD.Rides.build.
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var Landmarks = SD.KitLandmarks = SD.KitLandmarks || {};

  var LANDMARK_SPECS = [
    {
      id: "lodge_exterior",
      name: "sd_kit_lodge_exterior",
      x: -28.0, y: 0.0, z: -8.0, ry: 0.38,
      scale: [1.26, 1.12, 1.24],
      lod: 0,
      pal: { main: "#8A5A3A", trim: "#FFF0D8", accent: "#C1443F", fluff: "#FFF3E4" }
    },
    {
      id: "stall_cocoa",
      name: "sd_kit_stall_cocoa",
      x: 37.0, y: 0.0, z: 4.5, ry: -Math.PI * 0.5,
      scale: [1.10, 1.06, 1.14],
      lod: 0,
      pal: { main: "#C1443F", trim: "#FFF0D8", accent: "#D93A48" }
    },
    {
      id: "stall_bakery",
      name: "sd_kit_stall_bakery",
      x: 88.5, y: 0.0, z: 34.0, ry: -Math.PI * 0.5,
      scale: [1.06, 1.06, 1.08],
      lod: 0,
      pal: { main: "#B86E3E", trim: "#FFF0D8", accent: "#3FA7A0", fluff: "#FFF3E4" }
    },
    {
      id: "hut_fishing",
      name: "sd_kit_hut_fishing",
      x: 63.0, y: 0.0, z: 53.0, ry: -2.36,
      scale: [1.12, 1.08, 1.12],
      lod: 0,
      pal: { main: "#3FA7A0", trim: "#FFF0D8", accent: "#F08A3C" }
    },
    {
      id: "arch_snowball",
      name: "sd_kit_arch_snowball",
      x: -48.0, y: 0.0, z: 38.6, ry: Math.PI,
      scale: [1.14, 1.12, 1.14],
      lod: 0,
      pal: { accent: "#3F8FE0" }
    },
    {
      id: "prop_sleigh",
      name: "sd_kit_prop_sleigh",
      x: -17.4, y: 0.0, z: 3.2, ry: 0.98,
      scale: [1.32, 1.32, 1.32],
      lod: 0,
      pal: { main: "#C1443F", accent: "#2B6B4F" }
    },
    {
      id: "cabin_studio",
      name: "sd_kit_cabin_studio",
      x: -56.0, y: 0.0, z: -8.0, ry: 0.55,
      scale: [1.06, 1.06, 1.06],
      lod: 0,
      pal: { main: "#A2468E", trim: "#FFF0D8", accent: "#FFC54D" }
    },
    {
      id: "cabin_workshop",
      name: "sd_kit_cabin_workshop",
      x: -88.0, y: 0.0, z: 0.5, ry: 0.3,
      scale: [1.05, 1.05, 1.05],
      lod: 0,
      pal: { main: "#7852B8", trim: "#FFF0D8", accent: "#FFC54D" }
    },
    {
      id: "cabin_sled",
      name: "sd_kit_cabin_sled",
      x: 95.0, y: 0.0, z: -24.0, ry: 0.25,
      scale: [1.05, 1.05, 1.05],
      lod: 0,
      pal: { main: "#C1443F", trim: "#FFF0D8", accent: "#1B2A5C" }
    },
    {
      id: "prop_gazebo",
      name: "sd_kit_prop_gazebo",
      x: -6.0, y: 0.0, z: 36.0, ry: 0.0,
      scale: [1.0, 1.0, 1.0],
      lod: 0,
      pal: { main: "#3F9C70", trim: "#FFF0D8", accent: "#D9A441" }
    }
  ];

  var RIDE_SPECS = {
    sled:       { assetId: "ride_sled",       h: 0.24,  shadow: [1.4, 2.2],  scale: 1.05, pal: { main: "#C1443F", trim: "#FFC54D", boot: "#3B5B9A", metal: "#B8C4D6" } },
    skis:       { assetId: "ride_skis",       h: 0.07,  shadow: [1.15, 2.5], scale: 1.0,  pal: { main: "#3F9A2C", trim: "#FF4A2A", accent: "#FFD23F", metal: "#B8C4D6" } },
    snowboard:  { assetId: "ride_snowboard",  h: 0.097, shadow: [1.3, 2.5],  scale: 1.0,  pal: { main: "#FF4F9A", trim: "#FFC21A", hat: "#17C3D6", metal: "#FFD23F" } },
    snowmobile: { assetId: "ride_snowmobile", h: -0.07, shadow: [2.4, 3.5],  scale: 1.02, pal: { main: "#A6101E", trim: "#FFCF40", boot: "#2B2F3A", metal: "#CFD6E2" } },
    reindeer:   { assetId: "ride_reindeer",   h: 0.50,  shadow: [2.2, 3.6],  scale: 1.0,  pal: { main: "#B81828", trim: "#FFCF40", accent: "#D9A441", fluff: "#EEF4FB" } }
  };

  var TEACHER_DEFAULT_PALETTE = {
    main: "#2F6B5E",
    fluff: "#FFF3E4",
    accent: "#E0A93B",
    legs: "#3B4A70",
    boot: "#5C3A28",
    mitten: "#C1443F",
    skin: "#E9B98E",
    hair: "#5A3620"
  };

  var VILLAGE_PROP_SPECS = {
    firepit:      { assetId: "prop_firepit",      name: "sd_kit_prop_firepit",      scale: 1.0, pal: {} },
    lamp_post:    { assetId: "prop_lamp_post",    name: "sd_kit_prop_lamp_post",    scale: 1.0, pal: { accent: "#C1443F" } },
    snow_arch:    { assetId: "prop_snow_arch",    name: "sd_kit_prop_snow_arch",    scale: 1.0, pal: { accent: "#C1443F" } },
    mailbox_yard: { assetId: "prop_mailbox_yard", name: "sd_kit_prop_mailbox_yard", scale: 1.0, pal: { main: "#3B5B9A", trim: "#FFC54D" } }
  };

  Landmarks.LANDMARK_SPECS = LANDMARK_SPECS;
  Landmarks.RIDE_SPECS = RIDE_SPECS;
  Landmarks.TEACHER_DEFAULT_PALETTE = TEACHER_DEFAULT_PALETTE;
  Landmarks.VILLAGE_PROP_SPECS = VILLAGE_PROP_SPECS;
  Landmarks._rideCache = {};
  Landmarks._nbhdTreeCache = null;
  Landmarks._nbhdTreeMat = null;
  Landmarks._preloadPromise = null;
  Landmarks._stats = { landmarks: 0, rides: 0, sleighs: 0, santas: 0, trees: 0, teachers: 0, props: 0 };

  function isOn() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  function hexStr(n) {
    if (typeof n === "string") return n;
    var s = ((n || 0) & 0xffffff).toString(16);
    while (s.length < 6) s = "0" + s;
    return "#" + s;
  }

  function ensureKitReady() {
    if (!isOn()) return Promise.resolve(false);
    if (SD.KitBridge && typeof SD.KitBridge.ensureReady === "function") {
      return SD.KitBridge.ensureReady();
    }
    if (SD.Kit && SD.Kit.manifest && SD.Kit.palette) return Promise.resolve(true);
    if (SD.Kit && typeof SD.Kit.load === "function") {
      return SD.Kit.load("assets/kit/").then(function () { return true; }).catch(function () { return false; });
    }
    return Promise.resolve(false);
  }

  function syncSceneFog() {
    var sc = SD.E && SD.E.scene;
    if (sc && sc.fog && SD.Kit && SD.Kit.shared && SD.Kit.shared.fogR && SD.Kit.shared.fogC) {
      SD.Kit.shared.fogR.value.set(sc.fog.near, sc.fog.far);
      SD.Kit.shared.fogC.value.set(sc.fog.color.r, sc.fog.color.g, sc.fog.color.b);
    }
  }

  function makeStaticMesh(asset, spec) {
    var T = global.THREE;
    if (!T || !asset || !asset.lods || !asset.lods.length) return null;
    var lodIdx = Math.min(spec.lod || 0, asset.lods.length - 1);
    var L = asset.lods[lodIdx];
    var mat = SD.Kit.material(spec.pal || {}, false, false);
    if (!mat) return null;
    var mesh = new T.Mesh(L.geometry, mat);
    mesh.name = spec.name || ("sd_kit_" + asset.id);
    var sc = spec.scale || [1, 1, 1];
    var sx = Array.isArray(sc) ? sc[0] : sc;
    var sy = Array.isArray(sc) ? sc[1] : sc;
    var sz = Array.isArray(sc) ? sc[2] : sc;
    // Apply LOD quantization offset/scale inside world transform so each landmark stays 1 single draw call
    mesh.position.set(
      (spec.x || 0) + (L.position.x * sx * Math.cos(spec.ry || 0) + L.position.z * sz * Math.sin(spec.ry || 0)),
      (spec.y || 0) + L.position.y * sy,
      (spec.z || 0) + (-L.position.x * sx * Math.sin(spec.ry || 0) + L.position.z * sz * Math.cos(spec.ry || 0))
    );
    mesh.rotation.y = spec.ry || 0;
    mesh.scale.set(L.scale.x * sx, L.scale.y * sy, L.scale.z * sz);
    mesh.frustumCulled = false;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.userData = {
      kitLandmark: true,
      assetId: asset.id,
      material: mat
    };
    return mesh;
  }

  /** Mount sculpted Pixar Storybook Clay landmarks and Santa's sleigh in Town (<= 6 draw calls total). */
  Landmarks.upgradeTownLandmarks = function (sceneGroup) {
    if (!isOn() || !sceneGroup) return Promise.resolve(false);
    var alive = { ok: true };
    sceneGroup.userData = sceneGroup.userData || {};
    sceneGroup.userData._kitLandmarksAlive = alive;

    return ensureKitReady().then(function (ok) {
      if (!ok || !sceneGroup.parent || sceneGroup.userData._kitLandmarksAlive !== alive) return false;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A) return false;
      syncSceneFog();

      var jobs = LANDMARK_SPECS.map(function (spec) {
        if (!A[spec.id]) return Promise.resolve();
        return SD.Kit.asset(spec.id).then(function (asset) {
          if (!sceneGroup.parent || sceneGroup.userData._kitLandmarksAlive !== alive) return;
          var mesh = makeStaticMesh(asset, spec);
          if (!mesh) return;
          sceneGroup.add(mesh);
          mesh.updateMatrixWorld(true);
          if (spec.id === "prop_sleigh" && global.THREE && SD.E && typeof SD.E.canvasTex === "function") {
            var T = global.THREE;
            var shTex = SD.E.canvasTex(64, 64, function (g) {
              var gr = g.createRadialGradient(32, 32, 4, 32, 32, 30);
              gr.addColorStop(0, "rgba(42,60,104,0.44)");
              gr.addColorStop(0.55, "rgba(58,80,128,0.22)");
              gr.addColorStop(1, "rgba(58,80,128,0)");
              g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
            });
            var shGeo = new T.PlaneGeometry(2.6, 3.8);
            shGeo.rotateX(-Math.PI * 0.5);
            var shMat = new T.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
            var shMesh = new T.Mesh(shGeo, shMat);
            shMesh.name = "sd_kit_prop_sleigh_shadow";
            shMesh.position.set(spec.x || 0, 0.035, spec.z || 0);
            shMesh.rotation.y = spec.ry || 0;
            shMesh.updateMatrix();
            shMesh.matrixAutoUpdate = false;
            sceneGroup.add(shMesh);
            shMesh.updateMatrixWorld(true);
          }
          Landmarks._stats.landmarks++;
          if (spec.id === "prop_sleigh") Landmarks._stats.sleighs++;
        }).catch(function () {});
      });

      return Promise.all(jobs).then(function () { return true; });
    }).catch(function () { return false; });
  };

  /** Build a standalone sculpted Pixar Santa sleigh instance (e.g. for flyby or showcase). */
  Landmarks.buildSleigh = function (opts) {
    if (!isOn()) return Promise.resolve(null);
    var o = opts || {};
    return ensureKitReady().then(function (ok) {
      if (!ok || !SD.Kit || !SD.Kit.manifest || !SD.Kit.manifest.assets || !SD.Kit.manifest.assets.prop_sleigh) return null;
      return SD.Kit.asset("prop_sleigh").then(function (asset) {
        var mat = SD.Kit.material(o.palette || { main: "#C1443F", accent: "#2B6B4F" }, false, false);
        if (!mat) return null;
        var grp = SD.Kit.instance(asset, { lod: o.lod || 0, material: mat });
        grp.name = "sd_kit_sleigh";
        if (o.scale != null) grp.scale.setScalar(o.scale);
        grp.userData.material = mat;
        Landmarks._stats.sleighs++;
        return grp;
      });
    }).catch(function () { return null; });
  };

  /** Build a combined sculpted Pixar Santa Claus seated in his ornate sculpted sleigh (prop_sleigh + npc_santa).
   *  Strictly gated behind SD.Kit && SD.Kit.enabled; returns null if disabled or either asset is missing. */
  Landmarks.buildSantaSleigh = function (opts) {
    if (!isOn()) return Promise.resolve(null);
    var o = opts || {};
    return ensureKitReady().then(function (ok) {
      var T = global.THREE;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!ok || !T || !A || !A.prop_sleigh || !A.npc_santa) return null;
      return Promise.all([SD.Kit.asset("prop_sleigh"), SD.Kit.asset("npc_santa")]).then(function (res) {
        var sleighAsset = res[0];
        var santaAsset = res[1];
        if (!sleighAsset || !santaAsset) return null;
        var sleighPal = Object.assign({ main: "#C1443F", accent: "#2B6B4F" }, o.sleighPalette || o.palette || {});
        var santaPal = Object.assign({ main: "#C1443F", fluff: "#FFF3E4", skin: "#F5CFB0", mitten: "#2B6B4F", accent: "#3FA7A0" }, o.santaPalette || {});
        var sleighMat = SD.Kit.material(sleighPal, false, false);
        if (!sleighMat) return null;
        var santaMat = SD.Kit.material(santaPal, false, false);
        if (!santaMat) {
          if (typeof SD.Kit.releaseMaterial === "function") SD.Kit.releaseMaterial(sleighMat);
          return null;
        }
        syncSceneFog();
        var lod = o.lod || 0;
        var grp = new T.Group();
        grp.name = "sd_kit_santa_sleigh";

        var sleighGrp = SD.Kit.instance(sleighAsset, { lod: lod, material: sleighMat });
        sleighGrp.name = "sd_kit_santa_sleigh_hull";
        grp.add(sleighGrp);

        var santaHolder = new T.Group();
        santaHolder.name = "sd_kit_npc_santa_holder";
        var off = Array.isArray(o.santaOffset) ? o.santaOffset : [0, 0.62, -0.14];
        santaHolder.position.set(off[0], off[1], off[2]);
        santaHolder.scale.setScalar(o.santaScale != null ? o.santaScale : 0.96);

        var santaGrp = SD.Kit.instance(santaAsset, { lod: lod, material: santaMat });
        santaGrp.name = "sd_kit_npc_santa";
        santaHolder.add(santaGrp);
        grp.add(santaHolder);

        if (o.scale != null) grp.scale.setScalar(o.scale);
        grp.userData = {
          kitSantaSleigh: true,
          sleigh: sleighGrp,
          santa: santaHolder,
          material: sleighMat,
          materials: [sleighMat, santaMat],
          assetIds: ["prop_sleigh", "npc_santa"]
        };
        Landmarks._stats.sleighs++;
        Landmarks._stats.santas++;
        return grp;
      });
    }).catch(function () { return null; });
  };

  /** Build a sculpted Pixar adult Teacher Avatar (`npc_teacher`) with warm wool coat, staff scarf,
   *  gold badge & red apple lapel pin. Strictly gated behind SD.Kit && SD.Kit.enabled.
   *  Release cleanly via SD.KitLandmarks.releaseObject(grp). */
  Landmarks.buildTeacherAvatar = function (opts) {
    if (!isOn()) return Promise.resolve(null);
    var o = opts || {};
    return ensureKitReady().then(function (ok) {
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!ok || !A || !A.npc_teacher) return null;
      return SD.Kit.asset("npc_teacher").then(function (asset) {
        if (!asset) return null;
        var pal = Object.assign({}, TEACHER_DEFAULT_PALETTE, o.palette || {});
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        syncSceneFog();
        var lod = o.lod != null ? o.lod : 0;
        var grp = SD.Kit.instance(asset, { lod: lod, material: mat });
        if (!grp) {
          if (typeof SD.Kit.releaseMaterial === "function") SD.Kit.releaseMaterial(mat);
          return null;
        }
        grp.name = o.name || "sd_kit_npc_teacher";
        if (o.scale != null) grp.scale.setScalar(o.scale);
        if (Array.isArray(o.position) && o.position.length >= 3) {
          grp.position.set(o.position[0], o.position[1], o.position[2]);
        }
        if (o.rotationY != null) grp.rotation.y = o.rotationY;
        grp.userData = Object.assign({}, grp.userData || {}, {
          kitTeacher: true,
          assetId: "npc_teacher",
          material: mat,
          materials: [mat]
        });
        Landmarks._stats.teachers++;
        return grp;
      });
    }).catch(function () { return null; });
  };

  /** Build a sculpted Storybook Clay village prop (`firepit`, `lamp_post`, `snow_arch`, `mailbox_yard`,
   *  or their full `prop_*` asset IDs). Strictly gated behind SD.Kit && SD.Kit.enabled.
   *  Release cleanly via SD.KitLandmarks.releaseObject(grp). */
  Landmarks.buildVillageProp = function (kind, opts) {
    if (!isOn() || !kind) return Promise.resolve(null);
    var key = String(kind).replace(/^prop_/, "");
    var spec = VILLAGE_PROP_SPECS[key];
    if (!spec) return Promise.resolve(null);
    var o = opts || {};
    return ensureKitReady().then(function (ok) {
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!ok || !A || !A[spec.assetId]) return null;
      return SD.Kit.asset(spec.assetId).then(function (asset) {
        if (!asset) return null;
        var pal = Object.assign({}, spec.pal, o.palette || {});
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        syncSceneFog();
        var lod = o.lod != null ? o.lod : 0;
        var grp = SD.Kit.instance(asset, { lod: lod, material: mat });
        if (!grp) {
          if (typeof SD.Kit.releaseMaterial === "function") SD.Kit.releaseMaterial(mat);
          return null;
        }
        grp.name = o.name || spec.name;
        var sc = o.scale != null ? o.scale : spec.scale;
        if (sc != null && sc !== 1.0) grp.scale.setScalar(sc);
        if (Array.isArray(o.position) && o.position.length >= 3) {
          grp.position.set(o.position[0], o.position[1], o.position[2]);
        }
        if (o.rotationY != null) grp.rotation.y = o.rotationY;
        grp.userData = Object.assign({}, grp.userData || {}, {
          kitVillageProp: true,
          kind: key,
          assetId: spec.assetId,
          material: mat,
          materials: [mat]
        });
        Landmarks._stats.props++;
        return grp;
      });
    }).catch(function () { return null; });
  };

  /** Upgrade the Neighborhood Tree group with the sculpted Pixar Storybook Clay spruce (1 draw call),
   *  keeping all 20 dynamic glowing bulbs & the beveled golden star topper intact and unobstructed. */
  Landmarks.upgradeNeighborhoodTree = function (treeGroup, procMesh, kitRefs) {
    if (!isOn() || !treeGroup) return Promise.resolve(false);
    var alive = { ok: true };
    treeGroup.userData = treeGroup.userData || {};
    treeGroup.userData._kitNbhdTreeAlive = alive;

    function mountAsset(asset) {
      var T = global.THREE;
      if (!T || !asset || !asset.lods || !asset.lods.length) return false;
      if (treeGroup.userData._kitNbhdTreeAlive !== alive) return false;
      syncSceneFog();
      var L = asset.lods[0];
      var mat = Landmarks._nbhdTreeMat || (Landmarks._nbhdTreeMat = SD.Kit.material({}, false, false));
      if (!mat) return false;
      var sx = 1.11, sy = 1.18, sz = 1.11;
      var mesh = new T.Mesh(L.geometry, mat);
      mesh.name = "sd_kit_tree_neighborhood";
      mesh.position.set(L.position.x * sx, L.position.y * sy, L.position.z * sz);
      mesh.scale.set(L.scale.x * sx, L.scale.y * sy, L.scale.z * sz);
      mesh.frustumCulled = false;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.userData = {
        kitLandmark: true,
        assetId: asset.id,
        sharedMaterial: true
      };
      treeGroup.add(mesh);
      mesh.updateMatrixWorld(true);
      if (Array.isArray(kitRefs)) kitRefs.push(mesh);
      if (procMesh) procMesh.visible = false;
      Landmarks._stats.trees++;
      return true;
    }

    if (Landmarks._nbhdTreeCache) {
      return Promise.resolve(mountAsset(Landmarks._nbhdTreeCache));
    }
    return ensureKitReady().then(function (ok) {
      if (!ok || treeGroup.userData._kitNbhdTreeAlive !== alive) return false;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A || !A.tree_neighborhood) return false;
      return SD.Kit.asset("tree_neighborhood").then(function (asset) {
        if (asset) Landmarks._nbhdTreeCache = asset;
        return mountAsset(asset);
      });
    }).catch(function () { return false; });
  };

  Landmarks.releaseObject = function (obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    var ud = obj.userData;
    if (!ud || ud.sharedMaterial || !SD.Kit || typeof SD.Kit.releaseMaterial !== "function") return;
    if (Array.isArray(ud.materials) && ud.materials.length) {
      for (var i = 0; i < ud.materials.length; i++) {
        if (ud.materials[i]) SD.Kit.releaseMaterial(ud.materials[i]);
      }
      ud.materials = [];
      ud.material = null;
    } else if (ud.material) {
      SD.Kit.releaseMaterial(ud.material);
      ud.material = null;
    }
  };

  /* ---------- Sculpted Pixar Clay Winter Rides (sled, skis, snowboard, snowmobile, reindeer) ---------- */
  function ridePalette(kind, opts) {
    var spec = RIDE_SPECS[kind];
    var pal = Object.assign({}, (spec && spec.pal) || {});
    if (kind === "snowmobile" && opts && opts.paint) {
      var p = (SD.Rides && typeof SD.Rides.getPaint === "function") ? SD.Rides.getPaint(opts.paint) : null;
      if (p) {
        pal.main = hexStr(p.body);
        pal.trim = hexStr(p.trim);
        pal.accent = hexStr(p.hi);
      }
    }
    if (opts && opts.palette && typeof opts.palette === "object") {
      Object.assign(pal, opts.palette);
    }
    return pal;
  }

  Landmarks.ridePalette = ridePalette;

  Landmarks.preloadRides = function () {
    if (!isOn()) return Promise.resolve(false);
    if (Landmarks._preloadPromise) return Landmarks._preloadPromise;
    Landmarks._preloadPromise = ensureKitReady().then(function (ok) {
      if (!ok || !SD.Kit || !SD.Kit.manifest || !SD.Kit.manifest.assets) return false;
      var A = SD.Kit.manifest.assets;
      var keys = Object.keys(RIDE_SPECS);
      var jobs = keys.map(function (k) {
        var aid = RIDE_SPECS[k].assetId;
        if (!A[aid]) return Promise.resolve();
        return SD.Kit.asset(aid).then(function (asset) {
          if (asset) Landmarks._rideCache[k] = asset;
        }).catch(function () {});
      });
      if (A.tree_neighborhood) {
        jobs.push(SD.Kit.asset("tree_neighborhood").then(function (asset) {
          if (asset) Landmarks._nbhdTreeCache = asset;
        }).catch(function () {}));
      }
      if (A.prop_sleigh) {
        jobs.push(SD.Kit.asset("prop_sleigh").catch(function () {}));
      }
      if (A.npc_santa) {
        jobs.push(SD.Kit.asset("npc_santa").catch(function () {}));
      }
      return Promise.all(jobs).then(function () { return true; });
    }).catch(function () {
      Landmarks._preloadPromise = null;
      return false;
    });
    return Landmarks._preloadPromise;
  };

  function populateRideHolder(holder, asset, spec, pal, lod) {
    var T = global.THREE;
    if (!T || !holder || !asset || !asset.lods || !asset.lods.length) return false;
    var mat = SD.Kit.material(pal, false, false);
    if (!mat) return false;
    var lodIdx = Math.min(lod || 0, asset.lods.length - 1);
    var L = asset.lods[lodIdx];
    var mesh = new T.Mesh(L.geometry, mat);
    mesh.name = "sd_kit_" + asset.id;
    mesh.position.copy(L.position);
    mesh.scale.copy(L.scale);
    mesh.userData = {
      basePos: L.position.clone()
    };
    holder.add(mesh);
    holder.userData.mesh = mesh;
    holder.userData.material = mat;
    holder.userData.assetId = asset.id;
    holder.userData.ready = true;
    if (typeof holder.userData.onPopulate === "function") {
      try { holder.userData.onPopulate(mesh, holder); } catch (e) {}
    }
    syncSceneFog();
    return true;
  }

  /** Build a sculpted Pixar clay winter ride (`sled`, `skis`, `snowboard`, `snowmobile`, `reindeer`).
   *  Synchronous API compatible with SD.Rides.build(id, opts) -> { root: [Object3D], poles?, h, shadow }.
   *  Returns null when ?kit=1 is off or kind is not a sculpted kit ride (e.g. skates / boots). */
  Landmarks.buildRide = function (kind, opts) {
    if (!isOn()) return null;
    var spec = RIDE_SPECS[kind];
    if (!spec) return null;
    var T = global.THREE;
    if (!T) return null;
    var o = opts || {};
    var pal = ridePalette(kind, o);
    var lod = o.lod != null ? o.lod : 0;
    var cached = Landmarks._rideCache[kind];

    // If not yet cached and caller asked for strict sync fallback (e.g., offscreen thumb studio), return null
    if (!cached && o.syncOnly) return null;

    var holder = new T.Group();
    holder.name = "sd_kit_ride_" + kind;
    holder.scale.setScalar(spec.scale || 1.0);
    holder.userData = { kitRide: true, kind: kind, ready: false };

    if (cached) {
      if (!populateRideHolder(holder, cached, spec, pal, lod)) return null;
    } else {
      // Async hydration into holder once asset resolves
      Landmarks.preloadRides().then(function () {
        var a = Landmarks._rideCache[kind];
        if (a && !holder.userData.ready) {
          populateRideHolder(holder, a, spec, pal, lod);
        }
      });
    }

    Landmarks._stats.rides++;
    var out = {
      root: [holder],
      h: spec.h,
      shadow: spec.shadow.slice(),
      isKit: true
    };
    if (kind === "skis" && typeof o.makePoles === "function") {
      out.poles = o.makePoles();
    }
    return out;
  };

  /* ---------- Non-invasive Town auto-mount & eager ride preload (no edits to town.js / kit_bridge.js / kit_world.js) ---------- */
  if (isOn()) {
    if (SD.KitBridge && typeof SD.KitBridge.upgradeTownProps === "function" && !SD.KitBridge.upgradeTownProps._kitLandmarksWrapped) {
      var prevUpgradeTownProps = SD.KitBridge.upgradeTownProps;
      var wrappedProps = function (root, square, home) {
        var res = prevUpgradeTownProps.apply(this, arguments);
        Landmarks.upgradeTownLandmarks(root, square, home);
        return res;
      };
      wrappedProps._kitLandmarksWrapped = true;
      SD.KitBridge.upgradeTownProps = wrappedProps;
    }
    Landmarks.preloadRides();
  }
})(window);
