/* Snow Day core: Art-Kit World Bridge (M5 — ?kit=1 Pixar pets, village props, and themed homes).
 * Classic script (IIFE on window.SD.KitWorld, no ES modules/bundler, iOS 15.4-compatible).
 * Strictly gated behind SD.Kit && SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1").
 * When disabled: ZERO fetches, ZERO mesh swaps, ZERO change to pilot behavior.
 *
 * Bridges:
 *   - Sculpted Storybook Clay winter companion pets (pet_fox, pet_penguin, pet_husky, pet_owl)
 *     into SD.Pets.Pet with full variant/gender palette tinting, noKit opt-out for offscreen
 *     Pets.thumb() studios, and safe detach before dispose (never disposes shared kit geometries).
 *   - Cozy Village Square & Town sculpted props (prop_bench, prop_signpost, prop_giftbox) via
 *     InstancedMesh batches (<= 5 draw calls total) mounted non-invasively when SD.Kit.enabled.
 *   - Themed homes & Snow Castle Trim builder (buildThemedHome) wiring existing theme_* and
 *     home_castle.* assets from assets/kit/manifest.json into 1-draw merged meshes + optional movers.
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var World = SD.KitWorld = SD.KitWorld || {};

  var PET_ASSETS = {
    fox: "pet_fox",
    penguin: "pet_penguin",
    husky: "pet_husky",
    owl: "pet_owl"
  };

  var PET_SCALES = {
    fox: 1.12,
    penguin: 1.08,
    husky: 1.12,
    owl: 1.06
  };

  var THEMES = ["cat", "dog", "snowfort", "icecastle", "workshop", "aquarium"];

  World.PET_ASSETS = PET_ASSETS;
  World.THEMES = THEMES;
  World._homeGeoCache = {};
  World._stats = { pets: 0, benches: 0, signposts: 0, giftboxes: 0, homes: 0 };

  function isOn() {
    return !!(SD.Kit && SD.Kit.enabled);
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

  /* ---------- 1. Pixar Companion Pet Palettes & Lifecycle Bridge ---------- */
  function collarHex(gender) {
    return gender === "boy" ? "#2B86E6" : "#EE5C9B";
  }

  function petPalette(species, variant, gender) {
    var col = collarHex(gender);
    if (species === "fox") {
      var fp = {
        arctic: { main: "#EBF2FC", trim: "#FFFFFF", fluff: "#FFFFFF", boot: "#D5E2F5", hat: "#378CE6", eye: "#4A6FA5" },
        red:    { main: "#DF672E", trim: "#FFF6EB", fluff: "#FFFFFF", boot: "#2C303D", hat: "#2F8A57", eye: "#5A3620" },
        silver: { main: "#545F74", trim: "#F2F6FC", fluff: "#FFFFFF", boot: "#252934", hat: "#D62E3E", eye: "#6B7C96" },
        frost:  { main: "#5FA8EB", trim: "#F4F9FF", fluff: "#FFFFFF", boot: "#C8E0FA", hat: "#8E5BD0", eye: "#3B82D6" }
      }[variant] || { main: "#EBF2FC", trim: "#FFFFFF", fluff: "#FFFFFF", boot: "#D5E2F5", hat: "#378CE6", eye: "#4A6FA5" };
      return Object.assign({ accent: col }, fp);
    }
    if (species === "penguin") {
      var pp = {
        classic: { main: "#263854", trim: "#F6F9FF", fluff: "#FFF3E4", accent: "#E03546", hat: col, eye: "#2E2019" },
        royal:   { main: "#2962C8", trim: "#F6F9FF", fluff: "#FFF3E4", accent: "#E8A820", hat: col, eye: "#2E2019" },
        rosy:    { main: "#D45A8E", trim: "#FFF5F9", fluff: "#FFFFFF", accent: "#3FA7A0", hat: col, eye: "#4A2E3A" }
      }[variant] || { main: "#263854", trim: "#F6F9FF", fluff: "#FFF3E4", accent: "#E03546", hat: col, eye: "#2E2019" };
      return pp;
    }
    if (species === "husky") {
      var hp = {
        classic: { main: "#546682", trim: "#F6F9FE", fluff: "#FFFFFF", boot: "#5D708E", eye: "#4FB8FF" },
        copper:  { main: "#B85632", trim: "#FBF4EC", fluff: "#FFFFFF", boot: "#A84826", eye: "#5CC2F0" },
        snow:    { main: "#E2ECF8", trim: "#FFFFFF", fluff: "#FFFFFF", boot: "#D6E4F5", eye: "#4FB8FF" },
        silver:  { main: "#2B3140", trim: "#EEF3FA", fluff: "#FFFFFF", boot: "#232834", eye: "#5CC2F0" }
      }[variant] || { main: "#546682", trim: "#F6F9FE", fluff: "#FFFFFF", boot: "#5D708E", eye: "#4FB8FF" };
      return Object.assign({ accent: col }, hp);
    }
    if (species === "owl") {
      var op = {
        snowy:  { main: "#DCE7F7", trim: "#FAFCFF", fluff: "#FFFFFF", boot: "#9EB4D2", eye: "#FFB324" },
        tawny:  { main: "#B57C4A", trim: "#FBF0DF", fluff: "#F5E4CC", boot: "#7D4C26", eye: "#4A2C16" },
        horned: { main: "#7C5B44", trim: "#EDE0CC", fluff: "#C9B296", boot: "#4F3524", eye: "#FFAA1D" }
      }[variant] || { main: "#DCE7F7", trim: "#FAFCFF", fluff: "#FFFFFF", boot: "#9EB4D2", eye: "#FFB324" };
      return Object.assign({ accent: col }, op);
    }
    return { accent: col };
  }

  World.petPalette = petPalette;

  function setProcPetVisible(pet, vis) {
    if (!pet) return;
    if (pet.bodyMesh) pet.bodyMesh.visible = vis;
    if (pet.partMesh) pet.partMesh.visible = vis;
  }

  function releasePetVisual(pet) {
    if (!pet || !pet._kitWorld) return;
    var st = pet._kitWorld;
    if (st.grp && st.grp.parent) st.grp.parent.remove(st.grp);
    if (st.mat && SD.Kit && typeof SD.Kit.releaseMaterial === "function") {
      SD.Kit.releaseMaterial(st.mat);
    }
    if (st.grp) {
      World._stats.pets = Math.max(0, World._stats.pets - 1);
    }
    pet._kitWorld = null;
  }

  function petStateKey(pet) {
    return (pet.species || "none") + "|" + (pet.variant || "default") + "|" + (pet.gender || "girl");
  }

  function mountSculptedPet(pet, assetId, reqId) {
    var species = pet.species;
    var variant = pet.variant;
    var gender = pet.gender;
    var wantKey = petStateKey(pet);
    return ensureKitReady().then(function (ok) {
      if (!ok || pet._kitWorldDisposed || pet._kitWorldReqId !== reqId) return;
      if (!SD.Kit || !SD.Kit.manifest || !SD.Kit.manifest.assets || !SD.Kit.manifest.assets[assetId]) {
        setProcPetVisible(pet, true);
        return;
      }
      return SD.Kit.asset(assetId).then(function (asset) {
        if (!asset || pet._kitWorldDisposed || pet._kitWorldReqId !== reqId) return;
        if (pet.species !== species) return;
        releasePetVisual(pet);
        var pal = petPalette(species, variant, gender);
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) {
          setProcPetVisible(pet, true);
          return;
        }
        var grp = SD.Kit.instance(asset, { lod: 0, material: mat });
        grp.name = "sd_kit_" + assetId;
        var sc = PET_SCALES[species] || 1.08;
        grp.scale.setScalar(sc);
        grp.position.set(0, 0, 0);
        grp.rotation.set(0, 0, 0);
        if (pet.body) pet.body.add(grp);
        pet._kitWorld = {
          grp: grp,
          mat: mat,
          assetId: assetId,
          species: species,
          key: wantKey,
          baseScale: sc
        };
        World._stats.pets++;
        setProcPetVisible(pet, false);
        syncSceneFog();
      });
    }).catch(function () {
      if (!pet._kitWorld) setProcPetVisible(pet, true);
    });
  }

  World.attachPet = function (pet) {
    if (!isOn() || !pet || pet._noKit) return;
    pet._kitWorldDisposed = false;
    World.syncPet(pet);
  };

  World.syncPet = function (pet) {
    if (!pet || pet._noKit) return;
    if (!isOn()) {
      if (pet._kitWorld) {
        releasePetVisual(pet);
        setProcPetVisible(pet, true);
      }
      return;
    }
    var sp = pet.species || "none";
    var assetId = PET_ASSETS[sp];
    if (!assetId) {
      pet._kitWorldReqId = (pet._kitWorldReqId || 0) + 1;
      releasePetVisual(pet);
      setProcPetVisible(pet, sp !== "none");
      return;
    }
    var wantKey = petStateKey(pet);
    // Fast-path: same sculpted species already mounted -> update sd_clay palette uniform in-place (0 flicker)
    if (pet._kitWorld && pet._kitWorld.species === sp && pet._kitWorld.mat && pet._kitWorld.mat.uniforms && pet._kitWorld.mat.uniforms.pal) {
      if (pet._kitWorld.key !== wantKey) {
        var pal = petPalette(sp, pet.variant, pet.gender);
        pet._kitWorld.mat.uniforms.pal.value = SD.Kit.paletteFor(pal);
        pet._kitWorld.key = wantKey;
      }
      setProcPetVisible(pet, false);
      return;
    }
    var reqId = (pet._kitWorldReqId || 0) + 1;
    pet._kitWorldReqId = reqId;
    pet._kitWorldDisposed = false;
    mountSculptedPet(pet, assetId, reqId);
  };

  World.updatePet = function (pet, dt) {
    if (!pet || !pet._kitWorld || !pet._kitWorld.grp) return;
    // Keep procedural meshes hidden even if another module toggled visibility
    setProcPetVisible(pet, false);
    var st = pet._kitWorld;
    var rm = (SD.E && SD.E.reduceMotion) ? 0.25 : 1.0;
    // Gentle lively secondary sway/bob on the sculpted pet (layered over Pet's body locomotion/hops)
    var ph = pet.phase || 0;
    var mv = pet.moveMix || 0;
    if (st.species === "owl") {
      st.grp.rotation.z = Math.sin((pet.t || 0) * 6.5) * 0.05 * rm;
    } else {
      st.grp.rotation.z = Math.sin(ph * 0.5) * 0.04 * mv * rm;
    }
    if (dt && SD.Kit && SD.Kit.shared && SD.Kit.shared.fogR && SD.E && SD.E.scene && SD.E.scene.fog) {
      syncSceneFog();
    }
  };

  World.detachPet = function (pet) {
    if (!pet) return;
    pet._kitWorldDisposed = true;
    pet._kitWorldReqId = (pet._kitWorldReqId || 0) + 1;
    releasePetVisual(pet);
  };

  /* ---------- 2. Cozy Village Square & Town Sculpted Props (InstancedMesh, low draw calls) ---------- */
  function addInstancedProp(sceneGroup, asset, placements, palette, name) {
    var T = global.THREE;
    if (!T || !sceneGroup || !asset || !asset.lods || !asset.lods.length || !placements || !placements.length) return null;
    var mat = SD.Kit.material(palette || {}, false, false);
    if (!mat) return null;
    var L = asset.lods[0];
    var im = new T.InstancedMesh(L.geometry, mat, placements.length);
    im.name = name;
    var M4 = new T.Matrix4(), Q4 = new T.Quaternion(), EU = new T.Euler(), V3 = new T.Vector3(), SC = new T.Vector3();
    var IQ = new T.Quaternion();
    var mLod = new T.Matrix4().compose(L.position, IQ, L.scale);
    for (var i = 0; i < placements.length; i++) {
      var p = placements[i];
      var sc = p[3] != null ? p[3] : 1.0;
      M4.compose(V3.set(p[0], p[4] || 0, p[1]), Q4.setFromEuler(EU.set(0, p[2] || 0, 0)), SC.set(sc, sc, sc));
      M4.multiply(mLod);
      im.setMatrixAt(i, M4);
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    im.updateMatrix();
    im.matrixAutoUpdate = false;
    sceneGroup.add(im);
    im.updateMatrixWorld(true);
    return im;
  }

  /** Mount sculpted snowy benches, carved trail signposts, and festive giftboxes in Town.
   *  Uses InstancedMesh batches (5 draw calls total for all benches + signposts + giftboxes). */
  World.upgradeSquareProps = function (sceneGroup, square, home) {
    if (!isOn() || !sceneGroup) return Promise.resolve(false);
    var alive = { ok: true };
    sceneGroup.userData = sceneGroup.userData || {};
    sceneGroup.userData._kitWorldPropsAlive = alive;
    var sx = (square && square.x != null) ? square.x : 4;
    var sz = (square && square.z != null) ? square.z : 4;
    var hx = (home && home.x != null) ? home.x : 0;
    var hz = (home && home.z != null) ? home.z : -51.5;

    return ensureKitReady().then(function (ok) {
      if (!ok || !sceneGroup.parent || sceneGroup.userData._kitWorldPropsAlive !== alive) return false;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A) return false;
      syncSceneFog();

      var jobs = [];

      // 1) Snowy wooden village benches (1 InstancedMesh = 1 draw call)
      if (A.prop_bench) {
        jobs.push(SD.Kit.asset("prop_bench").then(function (asset) {
          if (!sceneGroup.parent || sceneGroup.userData._kitWorldPropsAlive !== alive) return;
          var spots = [
            [sx - 5.4, sz + 1.8, 1.38, 1.18],        // Village Square west plaza facing Holiday Tree
            [sx + 1.4, sz - 6.8, 0.14, 1.18],        // Village Square north plaza facing south
            [sx - 1.0, sz + 8.8, Math.PI - 0.12, 1.18], // Village Square south plaza facing Tree
            [hx + 4.4, hz + 10.6, -0.45, 1.14]       // Home walkway welcoming bench
          ];
          if (addInstancedProp(sceneGroup, asset, spots, {}, "sd_kit_benches")) {
            World._stats.benches += spots.length;
          }
        }).catch(function () {}));
      }

      // 2) Carved winter trail signposts (1 InstancedMesh = 1 draw call)
      if (A.prop_signpost) {
        jobs.push(SD.Kit.asset("prop_signpost").then(function (asset) {
          if (!sceneGroup.parent || sceneGroup.userData._kitWorldPropsAlive !== alive) return;
          var spots = [
            [sx - 6.2, sz + 7.2, 0.45, 1.18],        // Village Square SW junction
            [sx + 7.2, sz - 5.8, -0.62, 1.18],       // Village Square NE junction toward Cocoa/Hill
            [hx - 3.6, hz + 12.2, 0.28, 1.15]        // Maple Crescent gate beside player home
          ];
          if (addInstancedProp(sceneGroup, asset, spots, { accent: "#D93A48", hat: "#3FA7A0" }, "sd_kit_signposts")) {
            World._stats.signposts += spots.length;
          }
        }).catch(function () {}));
      }

      // 3) Festive wrapped giftboxes (3 vibrant color-themed InstancedMeshes = 3 draw calls total)
      if (A.prop_giftbox) {
        jobs.push(SD.Kit.asset("prop_giftbox").then(function (asset) {
          if (!sceneGroup.parent || sceneGroup.userData._kitWorldPropsAlive !== alive) return;
          var groups = [
            {
              name: "sd_kit_gifts_crimson",
              pal: { main: "#C9443F", hat: "#F27068", accent: "#FFC54D", trim: "#FFF0D8" },
              spots: [
                [sx + 2.55, sz + 1.35, 0.35, 1.18],
                [sx - 2.40, sz + 1.65, -0.42, 0.96],
                [sx + 0.55, sz - 2.75, 0.80, 1.08],
                [hx + 2.65, hz + 8.15, 0.30, 1.05]
              ]
            },
            {
              name: "sd_kit_gifts_teal",
              pal: { main: "#3FA7A0", hat: "#66CCC4", accent: "#FFF0D8", trim: "#FFC54D" },
              spots: [
                [sx + 1.55, sz + 2.45, -0.55, 1.04],
                [sx - 1.95, sz - 2.05, 0.65, 1.14],
                [sx + 2.85, sz - 0.85, 0.18, 0.92],
                [hx + 3.25, hz + 7.65, -0.45, 0.88]
              ]
            },
            {
              name: "sd_kit_gifts_plum",
              pal: { main: "#8E5BD0", hat: "#B58AE8", accent: "#FFC54D", trim: "#FFF3E4" },
              spots: [
                [sx - 0.65, sz + 2.75, 0.22, 1.12],
                [sx - 2.80, sz - 0.35, -0.75, 0.94],
                [sx + 2.05, sz - 2.15, 0.50, 1.02],
                [hx + 2.95, hz + 8.70, 0.65, 0.78]
              ]
            }
          ];
          groups.forEach(function (g) {
            if (addInstancedProp(sceneGroup, asset, g.spots, g.pal, g.name)) {
              World._stats.giftboxes += g.spots.length;
            }
          });
        }).catch(function () {}));
      }

      return Promise.all(jobs).then(function () { return true; });
    }).catch(function () { return false; });
  };

  /* ---------- 3. Themed Homes & Snow Castle Trim Builder (theme_* / home_castle.*) ---------- */
  function homeYOffset(id, ids, H) {
    if (!H || !H.lifted) return 0;
    var lifted = false;
    for (var i = 0; i < H.lifted.length; i++) {
      if (id.indexOf(H.lifted[i]) === 0) { lifted = true; break; }
    }
    if (!lifted) return 0;
    for (var j = 0; j < ids.length; j++) {
      if (ids[j].indexOf("home_body.") === 0) {
        return (H.wall_top && H.wall_top[ids[j].split(".")[1]]) || 0;
      }
    }
    return 0;
  }

  function resolveHomePalette(opts, themeEntry, H) {
    var base = Object.assign({ fluff: "#FFF3E4" }, (H && H.colours && H.colours.barn_red) || {
      main: "#C1443F", trim: "#FFF0D8", legs: "#4B5A80", accent: "#1F5A48"
    });
    var c = opts && (opts.palette || opts.colours);
    if (typeof c === "string" && H && H.colours && H.colours[c]) c = H.colours[c];
    if (themeEntry && themeEntry.theme) {
      Object.assign(base, themeEntry.theme.palette || {});
      var rec = themeEntry.theme.recolour || [];
      for (var i = 0; i < rec.length; i++) {
        if (c && c[rec[i]]) base[rec[i]] = c[rec[i]];
      }
    } else if (c && typeof c === "object") {
      Object.assign(base, c);
    }
    return base;
  }

  function buildMergedHomeGeo(ids, assets, lod, split) {
    var T = global.THREE;
    var key = ids.join("+") + "@" + lod + (split ? "s" : "");
    if (World._homeGeoCache[key]) return World._homeGeoCache[key];
    var C = SD.Kit.manifest.contract;
    var H = C && C.house;
    var bNames = (C && C.building_bones) || ["base", "move1", "move2", "move3"];
    var groups = {}, order = [];
    function bucket(k) {
      if (!groups[k]) {
        groups[k] = { pos: [], nor: [], col: [], sds: [], idx: [], motion: null, pivot: null };
        order.push(k);
      }
      return groups[k];
    }
    bucket("still");
    for (var ai = 0; ai < assets.length; ai++) {
      var a = assets[ai];
      if (!a) continue;
      var d = SD.Kit.decode(a, lod);
      if (!d) continue;
      var dy = homeYOffset(ids[ai], ids, H);
      var mo = (a.entry && a.entry.motion) || {};
      var bone = new Uint8Array(d.n);
      var i, k;
      if (d.ji && d.jw) {
        for (i = 0; i < d.n; i++) {
          var best = 0;
          for (k = 1; k < 4; k++) if (d.jw[i * 4 + k] > d.jw[i * 4 + best]) best = k;
          bone[i] = d.ji[i * 4 + best];
        }
      }
      var maps = {};
      for (i = 0; i < d.idx.length; i += 3) {
        var b = bone[d.idx[i]];
        var m = (b && split && mo[bNames[b]]) ? mo[bNames[b]] : null;
        var gk = m ? (ai + ":" + b) : "still";
        var g = bucket(gk);
        var mp = maps[gk] = maps[gk] || {};
        if (m && !g.motion) {
          g.motion = m;
          g.pivot = [m.pivot[0], m.pivot[1] + dy, m.pivot[2]];
        }
        for (k = 0; k < 3; k++) {
          var v = d.idx[i + k], nv = mp[v];
          if (nv == null) {
            nv = mp[v] = g.pos.length / 3;
            var px = m ? m.pivot : [0, -dy, 0];
            g.pos.push(d.pos[v * 3] - px[0], d.pos[v * 3 + 1] - px[1], d.pos[v * 3 + 2] - px[2]);
            g.nor.push(d.nor[v * 3], d.nor[v * 3 + 1], d.nor[v * 3 + 2]);
            g.col.push(d.col[v * 4], d.col[v * 4 + 1], d.col[v * 4 + 2], d.col[v * 4 + 3]);
            g.sds.push(d.sds[v * 4], d.sds[v * 4 + 1], d.sds[v * 4 + 2], d.sds[v * 4 + 3]);
          }
          g.idx.push(nv);
        }
      }
    }
    var out = { still: null, movers: [], tris: 0 };
    for (var oi = 0; oi < order.length; oi++) {
      var okKey = order[oi];
      var grpData = groups[okKey];
      var geo = new T.BufferGeometry();
      var n = grpData.pos.length / 3;
      geo.setAttribute("position", new T.BufferAttribute(new Float32Array(grpData.pos), 3));
      geo.setAttribute("normal", new T.BufferAttribute(new Float32Array(grpData.nor), 3));
      geo.setAttribute("sdc", new T.BufferAttribute(new Uint8Array(grpData.col), 4, true));
      geo.setAttribute("sds", new T.BufferAttribute(new Uint8Array(grpData.sds), 4, false));
      geo.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(grpData.idx) : new Uint16Array(grpData.idx), 1));
      geo.computeBoundingSphere();
      geo.userData = { shared: true };
      out.tris += grpData.idx.length / 3;
      if (okKey === "still") out.still = geo;
      else out.movers.push({ geo: geo, motion: grpData.motion, pivot: grpData.pivot });
    }
    World._homeGeoCache[key] = out;
    return out;
  }

  /** Build a themed sculpted home (`cat`, `dog`, `snowfort`, `icecastle`, `workshop`, `aquarium`)
   *  or a modular Snow Castle Trim home (`themeId === "castle"` or `opts.castleTrim === true`).
   *  Returns Promise<THREE.Group | null>, strictly gated behind SD.Kit.enabled. */
  World.buildThemedHome = function (themeId, opts) {
    if (!isOn()) return Promise.resolve(null);
    var o = opts || {};
    var T = global.THREE;
    if (!T) return Promise.resolve(null);
    return ensureKitReady().then(function (ok) {
      if (!ok || !SD.Kit || !SD.Kit.manifest || !SD.Kit.manifest.assets) return null;
      var A = SD.Kit.manifest.assets;
      var H = SD.Kit.manifest.contract && SD.Kit.manifest.contract.house;
      var tid = themeId ? String(themeId).toLowerCase() : "";
      var themeKey = tid && tid !== "castle" ? ("theme_" + tid) : "";
      var useTheme = !!(themeKey && A[themeKey]);
      var ids = [];
      var wantCastle = tid === "castle" || !!o.castleTrim;

      if (useTheme) {
        ids.push(themeKey);
      } else {
        var body = o.twoStorey || Number(o.tier) >= 3 ? "s2" : "s1";
        var porch = o.bigPorch ? "big" : (o.porchLights === false ? "stoop" : "lit");
        var roof = (o.roof && A["home_roof." + o.roof]) ? o.roof : (wantCastle ? "star" : "plain");
        ids.push("home_body." + body, "home_porch." + porch, "home_roof." + roof);
        if (wantCastle && A["home_castle." + body]) ids.push("home_castle." + body);
        if (porch !== "stoop") {
          if (A["home_lights.eave"]) ids.push("home_lights.eave");
          if (A["home_lights." + porch]) ids.push("home_lights." + porch);
        }
        if (o.smoke !== false && H && H.chimney_roofs && H.chimney_roofs.indexOf(roof) >= 0 && A.home_smoke) {
          ids.push("home_smoke");
        }
      }

      if (o.dress !== false) {
        var dressList = Array.isArray(o.dress) ? o.dress : ["wreath", "lantern", "mat"];
        for (var di = 0; di < dressList.length; di++) {
          var did = "home_dress." + dressList[di];
          if (A[did]) ids.push(did);
        }
      }
      if (o.fence) {
        var fid = "home_fence." + (wantCastle ? "fort" : (o.bigPorch ? "picket" : "rail"));
        if (A[fid]) ids.push(fid);
      }
      ids = ids.filter(function (id) { return !!A[id]; });
      if (!ids.length) return null;

      var lod = o.lod != null ? Math.max(0, Math.min(2, o.lod | 0)) : 1;
      var split = lod < 2 && o.still !== true;

      return Promise.all(ids.map(SD.Kit.asset)).then(function (assets) {
        var themeEntry = useTheme ? assets[0].entry : null;
        var pal = resolveHomePalette(o, themeEntry, H);
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        var built = buildMergedHomeGeo(ids, assets, lod, split);
        var grp = new T.Group();
        grp.name = useTheme ? ("sd_kit_" + themeKey) : (wantCastle ? "sd_kit_home_castle" : "sd_kit_home");
        var stillMesh = new T.Mesh(built.still, mat);
        stillMesh.frustumCulled = false;
        grp.add(stillMesh);
        var movers = [];
        for (var mi = 0; mi < built.movers.length; mi++) {
          var mv = built.movers[mi];
          var mm = new T.Mesh(mv.geo, mat);
          mm.position.set(mv.pivot[0], mv.pivot[1], mv.pivot[2]);
          mm.userData.moves = true;
          mm.frustumCulled = false;
          grp.add(mm);
          movers.push({ mesh: mm, motion: mv.motion, pivot: mv.pivot });
        }
        var sockets = {};
        for (var si = 0; si < assets.length; si++) {
          var a = assets[si];
          var dy = homeYOffset(ids[si], ids, H);
          var sks = (a && a.sockets) || {};
          Object.keys(sks).forEach(function (k) {
            var p = sks[k].position;
            sockets[k] = new T.Vector3(p.x, p.y + dy, p.z);
          });
        }
        if (o.scale != null) grp.scale.setScalar(o.scale);
        grp.userData = {
          themedHome: true,
          themeId: useTheme ? tid : (wantCastle ? "castle" : "modular"),
          ids: ids,
          sockets: sockets,
          movers: movers,
          still: stillMesh,
          material: mat,
          tris: built.tris,
          draws: 1 + movers.length,
          phase: o.phase || 0
        };
        World._stats.homes++;
        return grp;
      });
    }).catch(function () { return null; });
  };

  World.tickHome = function (grp, seconds) {
    var u = grp && grp.userData;
    if (!u || !u.movers || !u.movers.length) return;
    if (SD.E && SD.E.reduceMotion) return;
    var T = global.THREE;
    if (!T) return;
    var ax = World._ax || (World._ax = new T.Vector3());
    for (var i = 0; i < u.movers.length; i++) {
      var m = u.movers[i], o = m.motion;
      if (!o || !o.period) continue;
      var x = (seconds / o.period + (o.phase || 0) + (u.phase || 0)) * Math.PI * 2;
      ax.set(o.axis[0], o.axis[1], o.axis[2]);
      if (o.kind === "spin") m.mesh.quaternion.setFromAxisAngle(ax, x);
      else if (o.kind === "sway") m.mesh.quaternion.setFromAxisAngle(ax, (o.deg || 8) * Math.PI / 180 * (Math.sin(x) + 0.28 * Math.sin(x * 2.7 + 1.3)));
      else if (o.kind === "bob") {
        var k = (o.amount || 0.1) * Math.sin(x);
        m.mesh.position.set(m.pivot[0] + ax.x * k, m.pivot[1] + ax.y * k, m.pivot[2] + ax.z * k);
      }
    }
  };

  World.releaseHome = function (grp) {
    if (!grp) return;
    if (grp.parent) grp.parent.remove(grp);
    if (grp.userData && grp.userData.material && SD.Kit && typeof SD.Kit.releaseMaterial === "function") {
      SD.Kit.releaseMaterial(grp.userData.material);
    }
  };

  /* ---------- Non-invasive Town auto-mount hook (no edits to kit_bridge.js or town.js) ---------- */
  if (isOn() && SD.KitBridge && typeof SD.KitBridge.upgradeTownProps === "function" && !SD.KitBridge.upgradeTownProps._kitWorldWrapped) {
    var origUpgradeTownProps = SD.KitBridge.upgradeTownProps;
    var wrapped = function (root, square, home) {
      var res = origUpgradeTownProps.apply(this, arguments);
      World.upgradeSquareProps(root, square, home);
      return res;
    };
    wrapped._kitWorldWrapped = true;
    SD.KitBridge.upgradeTownProps = wrapped;
  }
})(window);
