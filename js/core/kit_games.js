/* Snow Day core: Art-Kit Mini-Games Rollout Bridge (M7 — ?kit=1 sculpted scenery, props, rides & companion pets).
 * Classic script (IIFE on window.SD.KitGames, no ES modules/bundler, iOS 15.4-compatible).
 * Strictly gated behind SD.Kit && SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1").
 * When disabled: ZERO fetches, ZERO mesh swaps, ZERO change to pilot "/" behavior.
 *
 * Public API:
 *   SD.KitGames.isEnabled()                          -> boolean
 *   SD.KitGames.mountPineForest(scene, transforms, opts) -> Handle | null  (1-draw LOD1 InstancedMesh of tree_pine.glb)
 *   SD.KitGames.mountProp(scene, assetId, spec)      -> Handle | null  (1-draw single or instanced sculpted prop)
 *   SD.KitGames.mountCompanionPet(scene, opts)       -> Handle | null  (equipped sculpted Pixar pet + PetLife + AO shadow)
 *   SD.KitGames.mountRide(kind, opts)                -> Ride | null    (delegates to SD.KitLandmarks.buildRide)
 *   SD.KitGames.releaseRide(ride)                    -> void
 *   SD.KitGames.disposeAll(handles)                  -> void
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var KitGames = SD.KitGames = SD.KitGames || {};

  var GOLDEN_ANGLE = 2.399963229728653;

  var PROP_DEFAULTS = {
    prop_lantern:  { lod: 1, scale: 1.0,  pal: {} },
    prop_bench:    { lod: 1, scale: 1.0,  pal: {} },
    prop_giftbox:  { lod: 0, scale: 1.0,  pal: { main: "#D93A48", hat: "#F26E76", accent: "#FFC54D", trim: "#FFF0D8" } },
    prop_snowman:  { lod: 1, scale: 1.0,  pal: { accent: "#C94C4C" } },
    hut_fishing:   { lod: 0, scale: 1.12, pal: { main: "#3FA7A0", trim: "#FFF0D8", accent: "#F08A3C" } },
    arch_snowball: { lod: 0, scale: 1.14, pal: { accent: "#3F8FE0" } },
    prop_sleigh:   { lod: 0, scale: 1.15, pal: { main: "#C1443F", accent: "#2B6B4F" } }
  };

  KitGames.PROP_DEFAULTS = PROP_DEFAULTS;
  KitGames._stats = { forests: 0, pines: 0, props: 0, pets: 0, rides: 0 };

  function isOn() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  KitGames.isEnabled = isOn;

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

  function releaseMat(mat) {
    if (!mat) return;
    if (SD.Kit && typeof SD.Kit.releaseMaterial === "function") {
      SD.Kit.releaseMaterial(mat);
    } else if (typeof mat.dispose === "function" && !(mat.userData && mat.userData.shared)) {
      mat.dispose();
    }
  }

  function writeTransformRow(buf, idx, x, y, z, rx, ry, rz, sx, sy, sz) {
    var o = idx * 9;
    buf[o] = x;
    buf[o + 1] = y;
    buf[o + 2] = z;
    buf[o + 3] = rx;
    buf[o + 4] = ry;
    buf[o + 5] = rz;
    buf[o + 6] = sx;
    buf[o + 7] = sy;
    buf[o + 8] = sz;
  }

  /** Build a 1-draw-call InstancedMesh handle backed by a shared kit GLB asset.
   *  Supports both static batch placement and zero-allocation per-frame updates (setInstance / setHidden / commit). */
  function createInstancedHandle(scene, assetId, items, opts) {
    var T = global.THREE;
    if (!isOn() || !scene || !T || !T.InstancedMesh) return null;
    var o = opts || {};
    var list = Array.isArray(items) ? items : [];
    var count = o.count != null ? Math.max(o.count | 0, list.length) : list.length;
    if (count <= 0) return null;

    var defaultScale = o.scaleMul != null ? o.scaleMul : 1.0;
    var baseY = o.baseY != null ? o.baseY : 0;
    var lodIdxReq = o.lod != null ? o.lod : 1;
    var pal = o.palette || o.pal || {};
    var isTree = assetId === "tree_pine";

    // Pre-allocated scratch math objects (0 per-frame allocations)
    var buf = new Float32Array(count * 9);
    var m4 = new T.Matrix4();
    var mLod = new T.Matrix4();
    var q4 = new T.Quaternion();
    var iq = new T.Quaternion();
    var eu = new T.Euler();
    var v3 = new T.Vector3();
    var sc3 = new T.Vector3();

    // Seed transform buffer from initial items (any trailing slots start hidden at y = -9999)
    for (var i = 0; i < count; i++) {
      var item = list[i];
      if (!item) {
        writeTransformRow(buf, i, 0, -9999, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
      } else if (Array.isArray(item)) {
        // [x, z, scale?, ry?, y?] — compatible with Scenery.forest([[x, z, scale, variant?], ...])
        var ix = item[0] || 0;
        var iz = item[1] || 0;
        var isc = (item[2] != null ? item[2] : 1) * defaultScale;
        var iry = (o.arrayHasYaw && item[3] != null) ? item[3] : ((i * GOLDEN_ANGLE) % (Math.PI * 2));
        var iy = (item[4] != null) ? item[4] : baseY;
        writeTransformRow(buf, i, ix, iy, iz, 0, iry, 0, isc, isc, isc);
      } else {
        var ox = item.x || 0;
        var oy = item.y != null ? item.y : baseY;
        var oz = item.z || 0;
        var orx = item.rx || 0;
        var ory = item.ry != null ? item.ry : ((i * GOLDEN_ANGLE) % (Math.PI * 2));
        var orz = item.rz || 0;
        var s = item.scale != null ? item.scale : 1;
        var osx = (Array.isArray(s) ? s[0] : (item.sx != null ? item.sx : s)) * defaultScale;
        var osy = (Array.isArray(s) ? s[1] : (item.sy != null ? item.sy : s)) * defaultScale;
        var osz = (Array.isArray(s) ? s[2] : (item.sz != null ? item.sz : s)) * defaultScale;
        if (item.hidden) {
          writeTransformRow(buf, i, 0, -9999, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
        } else {
          writeTransformRow(buf, i, ox, oy, oz, orx, ory, orz, osx, osy, osz);
        }
      }
    }

    var handle = {
      kind: isTree ? "pineForest" : "propInstanced",
      assetId: assetId,
      count: count,
      mesh: null,
      material: null,
      disposed: false,
      ready: null,
      _hasLod: false,
      _applyRow: function (idx) {
        if (!handle.mesh || !handle._hasLod) return;
        var o9 = idx * 9;
        v3.set(buf[o9], buf[o9 + 1], buf[o9 + 2]);
        eu.set(buf[o9 + 3], buf[o9 + 4], buf[o9 + 5]);
        q4.setFromEuler(eu);
        sc3.set(buf[o9 + 6], buf[o9 + 7], buf[o9 + 8]);
        m4.compose(v3, q4, sc3);
        m4.multiply(mLod);
        handle.mesh.setMatrixAt(idx, m4);
      },
      setInstance: function (idx, x, y, z, ry, sx, sy, sz, rx, rz) {
        if (handle.disposed || idx < 0 || idx >= count) return;
        var ux = (sx != null ? sx : 1) * defaultScale;
        var uy = (sy != null ? sy : (sx != null ? sx : 1)) * defaultScale;
        var uz = (sz != null ? sz : (sx != null ? sx : 1)) * defaultScale;
        writeTransformRow(buf, idx, x || 0, y || 0, z || 0, rx || 0, ry || 0, rz || 0, ux, uy, uz);
        if (handle.mesh && handle._hasLod) handle._applyRow(idx);
      },
      setHidden: function (idx) {
        if (handle.disposed || idx < 0 || idx >= count) return;
        writeTransformRow(buf, idx, 0, -9999, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
        if (handle.mesh && handle._hasLod) handle._applyRow(idx);
      },
      commit: function () {
        if (handle.disposed || !handle.mesh || !handle.mesh.instanceMatrix) return;
        handle.mesh.instanceMatrix.needsUpdate = true;
      },
      dispose: function () {
        if (handle.disposed) return;
        handle.disposed = true;
        if (handle.mesh) {
          if (handle.mesh.parent) handle.mesh.parent.remove(handle.mesh);
          if (typeof handle.mesh.dispose === "function") handle.mesh.dispose();
          handle.mesh = null;
          if (isTree) {
            KitGames._stats.forests = Math.max(0, KitGames._stats.forests - 1);
            KitGames._stats.pines = Math.max(0, KitGames._stats.pines - count);
          } else {
            KitGames._stats.props = Math.max(0, KitGames._stats.props - count);
          }
        }
        if (handle.material) {
          releaseMat(handle.material);
          handle.material = null;
        }
      }
    };

    handle.ready = ensureKitReady().then(function (ok) {
      if (!ok || handle.disposed) return null;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A || !A[assetId]) return null;
      return SD.Kit.asset(assetId).then(function (asset) {
        if (handle.disposed || !asset || !asset.lods || !asset.lods.length) return null;
        var lodIdx = Math.min(Math.max(0, lodIdxReq | 0), asset.lods.length - 1);
        var L = asset.lods[lodIdx];
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        var im = new T.InstancedMesh(L.geometry, mat, count);
        im.name = o.name || ("sd_kit_game_" + assetId);
        mLod.compose(L.position, iq, L.scale);
        handle.mesh = im;
        handle.material = mat;
        handle._hasLod = true;
        for (var j = 0; j < count; j++) handle._applyRow(j);
        if (im.instanceMatrix) im.instanceMatrix.needsUpdate = true;
        im.frustumCulled = false;
        if (o.staticMatrix !== false && !o.dynamic) {
          im.updateMatrix();
          im.matrixAutoUpdate = false;
        }
        if (typeof scene.add === "function") scene.add(im);
        if (typeof im.updateMatrixWorld === "function") im.updateMatrixWorld(true);
        syncSceneFog();
        if (isTree) {
          KitGames._stats.forests++;
          KitGames._stats.pines += count;
        } else {
          KitGames._stats.props += count;
        }
        return im;
      });
    }).catch(function () { return null; });

    return handle;
  }

  /** 1. Mount a 1-draw-call LOD1 InstancedMesh forest of sculpted Pixar tree_pine.glb. */
  KitGames.mountPineForest = function (scene, transforms, opts) {
    if (!isOn() || !scene) return null;
    var o = Object.assign({ lod: 1, scaleMul: 1.05 }, opts || {});
    return createInstancedHandle(scene, "tree_pine", transforms, o);
  };

  /** 2. Mount a sculpted Pixar prop (single Mesh or 1-draw InstancedMesh when spec.instances / Array / spec.count).
   *  Supports prop_lantern, prop_bench, prop_giftbox, prop_snowman, hut_fishing, arch_snowball, prop_sleigh. */
  KitGames.mountProp = function (scene, assetId, spec) {
    if (!isOn() || !scene || !assetId) return null;
    var T = global.THREE;
    if (!T) return null;
    var def = PROP_DEFAULTS[assetId] || { lod: 0, scale: 1.0, pal: {} };

    // Multi-instance mode (1 draw call for N copies of the same sculpted prop)
    if (Array.isArray(spec)) {
      return createInstancedHandle(scene, assetId, spec, {
        lod: def.lod,
        scaleMul: def.scale,
        pal: Object.assign({}, def.pal)
      });
    }
    var sp = spec || {};
    var pal = Object.assign({}, def.pal, sp.palette || sp.pal || {});
    if (Array.isArray(sp.instances) || (sp.count && sp.count > 0)) {
      return createInstancedHandle(scene, assetId, sp.instances || [], {
        count: sp.count,
        lod: sp.lod != null ? sp.lod : def.lod,
        scaleMul: sp.scaleMul != null ? sp.scaleMul : def.scale,
        baseY: sp.baseY,
        pal: pal,
        name: sp.name,
        dynamic: !!sp.dynamic,
        arrayHasYaw: !!sp.arrayHasYaw
      });
    }

    // Single-mesh mode (1 draw call, LOD quantization folded cleanly into world matrix)
    var handle = {
      kind: "prop",
      assetId: assetId,
      mesh: null,
      material: null,
      disposed: false,
      ready: null,
      dispose: function () {
        if (handle.disposed) return;
        handle.disposed = true;
        if (handle.mesh) {
          if (handle.mesh.parent) handle.mesh.parent.remove(handle.mesh);
          handle.mesh = null;
          KitGames._stats.props = Math.max(0, KitGames._stats.props - 1);
        }
        if (handle.material) {
          releaseMat(handle.material);
          handle.material = null;
        }
      }
    };

    var lodReq = sp.lod != null ? sp.lod : def.lod;
    handle.ready = ensureKitReady().then(function (ok) {
      if (!ok || handle.disposed) return null;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A || !A[assetId]) return null;
      return SD.Kit.asset(assetId).then(function (asset) {
        if (handle.disposed || !asset || !asset.lods || !asset.lods.length) return null;
        var lodIdx = Math.min(Math.max(0, lodReq | 0), asset.lods.length - 1);
        var L = asset.lods[lodIdx];
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        var mesh = new T.Mesh(L.geometry, mat);
        mesh.name = sp.name || ("sd_kit_game_" + assetId);
        var sc = sp.scale != null ? sp.scale : def.scale;
        var sx = Array.isArray(sc) ? sc[0] : sc;
        var sy = Array.isArray(sc) ? sc[1] : sc;
        var sz = Array.isArray(sc) ? sc[2] : sc;
        var ry = sp.ry || 0;
        var cosY = Math.cos(ry), sinY = Math.sin(ry);
        mesh.position.set(
          (sp.x || 0) + (L.position.x * sx * cosY + L.position.z * sz * sinY),
          (sp.y || 0) + L.position.y * sy,
          (sp.z || 0) + (-L.position.x * sx * sinY + L.position.z * sz * cosY)
        );
        mesh.rotation.y = ry;
        mesh.scale.set(L.scale.x * sx, L.scale.y * sy, L.scale.z * sz);
        mesh.frustumCulled = false;
        if (!sp.dynamic) {
          mesh.updateMatrix();
          mesh.matrixAutoUpdate = false;
        }
        if (typeof scene.add === "function") scene.add(mesh);
        if (typeof mesh.updateMatrixWorld === "function") mesh.updateMatrixWorld(true);
        handle.mesh = mesh;
        handle.material = mat;
        syncSceneFog();
        KitGames._stats.props++;
        return mesh;
      });
    }).catch(function () { return null; });

    return handle;
  };

  /** 3. Mount the player's equipped sculpted Pixar companion pet cheering in a mini-game.
   *  Uses SD.KitWorld + SD.PetLife idle/celebration quirks + AO contact shadow.
   *  Gracefully no-ops (returns null) when kit is disabled or pet === "none". */
  KitGames.mountCompanionPet = function (scene, opts) {
    if (!isOn() || !scene) return null;
    var T = global.THREE;
    if (!T) return null;
    var o = opts || {};
    var player = o.player || (SD.save && SD.save.player) || null;
    var eq = (player && player.equip) || {};
    var rawSpecies = o.species !== undefined ? o.species : eq.pet;
    var species = (typeof rawSpecies === "string" && rawSpecies && rawSpecies !== "none") ? rawSpecies : "none";
    if (species === "none") return null;

    var petAssets = SD.KitWorld && SD.KitWorld.PET_ASSETS;
    if (petAssets && !petAssets[species]) return null;

    var variant = o.variant;
    if (variant === undefined) {
      if (SD.save && typeof SD.save.petVariantOf === "function") {
        try { variant = SD.save.petVariantOf(species, player); } catch (e) { variant = undefined; }
      } else if (eq.petVariants && eq.petVariants[species]) {
        variant = eq.petVariants[species];
      }
    }
    var gender = o.gender;
    if (gender === undefined) {
      if (SD.save && typeof SD.save.petGenderOf === "function") {
        try { gender = SD.save.petGenderOf(species, player); } catch (e) { gender = "girl"; }
      } else if (eq.petGenders && eq.petGenders[species]) {
        gender = eq.petGenders[species];
      } else {
        gender = "girl";
      }
    }

    var baseX = o.x || 0;
    var baseY = o.y || 0;
    var baseZ = o.z || 0;
    var baseRy = o.ry || 0;
    var baseScale = o.scale != null ? o.scale : 1.0;

    var pet = null;
    var isNativePet = false;
    if (SD.Pets && typeof SD.Pets.Pet === "function") {
      try {
        pet = new SD.Pets.Pet(species, {
          parent: scene,
          shadow: o.shadow !== false,
          allowChirp: false,
          variant: variant,
          gender: gender
        });
        isNativePet = true;
      } catch (e) {
        pet = null;
      }
    }

    // Fallback lightweight host backed directly by SD.KitWorld + SD.PetLife (e.g. headless unit tests without SD.Pets)
    if (!pet) {
      var root = new T.Group();
      var body = new T.Group();
      root.add(body);
      if (typeof scene.add === "function") scene.add(root);
      pet = {
        root: root,
        body: body,
        bodyMesh: null,
        partMesh: null,
        shadow: o.shadow !== false ? {} : null,
        species: species,
        variant: variant || "default",
        gender: gender || "girl",
        t: 0,
        phase: 0,
        facing: baseRy,
        moveMix: 0,
        _noKit: false,
        _lifeAppliedOnBody: false,
        life: null,
        lifePose: null,
        _lifeCtx: {
          ownerX: baseX,
          ownerZ: baseZ,
          ownerFacing: baseRy,
          ownerSpeed: 0,
          ownerMoving: false,
          petX: baseX,
          petZ: baseZ
        },
        place: function (px, pz, pry) {
          root.position.set(px || 0, 0, pz || 0);
          this.facing = pry || 0;
          root.rotation.y = this.facing;
        }
      };
      if (SD.KitWorld && typeof SD.KitWorld.attachPet === "function") {
        SD.KitWorld.attachPet(pet);
      }
    }

    if (typeof pet.place === "function") pet.place(baseX, baseZ, baseRy);
    else if (pet.root) {
      pet.root.position.set(baseX, baseY, baseZ);
      pet.root.rotation.y = baseRy;
    }
    if (pet.root) {
      pet.root.position.y = baseY;
      pet.root.scale.setScalar(baseScale);
      pet.root.name = o.name || ("sd_kit_game_pet_" + species);
    }

    // Ensure SD.PetLife controller is live immediately for idle & celebration quirks
    if (!pet.life && SD.PetLife && typeof SD.PetLife.create === "function") {
      try { pet.life = SD.PetLife.create({ species: species }); } catch (e) {}
    }

    var beatPulse = 0;
    var beatDir = 1;
    var cheerY = 0;
    var cheerV = 0;

    KitGames._stats.pets++;

    var handle = {
      kind: "companionPet",
      species: species,
      variant: pet.variant || variant || "default",
      gender: pet.gender || gender || "girl",
      pet: pet,
      root: pet.root,
      disposed: false,
      setPosition: function (x, y, z, ry) {
        if (handle.disposed || !pet.root) return;
        baseX = x != null ? x : baseX;
        baseY = y != null ? y : baseY;
        baseZ = z != null ? z : baseZ;
        if (ry != null) baseRy = ry;
        pet.root.position.set(baseX, baseY + cheerY, baseZ);
        pet.root.rotation.y = baseRy;
        pet.facing = baseRy;
      },
      celebrate: function (kind) {
        if (handle.disposed) return;
        if (typeof pet.react === "function") {
          try { pet.react("cheer", false); } catch (e) {}
        }
        if (pet.life && typeof pet.life.celebrate === "function") {
          try { pet.life.celebrate(kind || "right_answer"); } catch (e) {}
        }
        var rm = (SD.E && SD.E.reduceMotion) ? 0.25 : 1.0;
        cheerV = Math.max(cheerV, 2.8 * rm);
      },
      pulseBeat: function (strength) {
        if (handle.disposed) return;
        var s = strength == null ? 0.75 : Math.max(0, Math.min(1, +strength));
        beatPulse = Math.max(beatPulse, s);
        beatDir = -beatDir;
      },
      update: function (dt) {
        if (handle.disposed || !pet || !pet.root) return;
        var sdt = Math.max(0, Math.min(dt || 0, 0.08));
        var rm = (SD.E && SD.E.reduceMotion) ? 0.2 : 1.0;

        if (isNativePet && typeof pet.update === "function") {
          pet.update(sdt);
        } else {
          pet.t += sdt;
          pet.phase += sdt * 4.0;
          if (pet.life && typeof pet.life.update === "function") {
            pet._lifeCtx.ownerX = baseX;
            pet._lifeCtx.ownerZ = baseZ;
            pet._lifeCtx.ownerFacing = baseRy;
            pet._lifeCtx.petX = baseX;
            pet._lifeCtx.petZ = baseZ;
            pet.lifePose = pet.life.update(sdt, pet._lifeCtx);
          }
          if (SD.KitWorld && typeof SD.KitWorld.updatePet === "function") {
            SD.KitWorld.updatePet(pet, sdt);
          }
        }

        // Smooth musical beat bounce + celebration hop (zero allocations)
        if (cheerY > 0 || cheerV > 0) {
          cheerV -= 12.5 * sdt;
          cheerY += cheerV * sdt;
          if (cheerY <= 0) { cheerY = 0; cheerV = 0; }
        }
        if (beatPulse > 0.001) {
          beatPulse = Math.max(0, beatPulse - sdt * 4.4);
        } else {
          beatPulse = 0;
        }
        var bHop = beatPulse * 0.24 * rm;
        var sqY = 1 + beatPulse * 0.14 * rm + (cheerY > 0.02 ? 0.06 * rm : 0);
        var sqXZ = 1 / Math.sqrt(sqY);
        pet.root.position.y = baseY + cheerY + bHop;
        pet.root.rotation.z = beatPulse * 0.09 * beatDir * rm;
        pet.root.scale.set(baseScale * sqXZ, baseScale * sqY, baseScale * sqXZ);
      },
      dispose: function () {
        if (handle.disposed) return;
        handle.disposed = true;
        if (pet) {
          if (typeof pet.dispose === "function") {
            try { pet.dispose(); } catch (e) {}
          } else {
            if (SD.KitWorld && typeof SD.KitWorld.detachPet === "function") {
              SD.KitWorld.detachPet(pet);
            }
            if (pet.root && pet.root.parent) pet.root.parent.remove(pet.root);
          }
          pet = null;
          handle.pet = null;
          handle.root = null;
        }
        KitGames._stats.pets = Math.max(0, KitGames._stats.pets - 1);
      }
    };

    return handle;
  };

  /** 4. Mount a sculpted Pixar winter ride via SD.KitLandmarks.buildRide(kind, opts). */
  KitGames.mountRide = function (kind, opts) {
    if (!isOn()) return null;
    if (!SD.KitLandmarks || typeof SD.KitLandmarks.buildRide !== "function") return null;
    var ride = SD.KitLandmarks.buildRide(kind, opts || {});
    if (ride) KitGames._stats.rides++;
    return ride;
  };

  KitGames.releaseRide = function (ride) {
    if (!ride) return;
    if (ride.root && Array.isArray(ride.root)) {
      for (var i = 0; i < ride.root.length; i++) {
        var obj = ride.root[i];
        if (SD.KitLandmarks && typeof SD.KitLandmarks.releaseObject === "function") {
          SD.KitLandmarks.releaseObject(obj);
        } else if (obj && obj.parent) {
          obj.parent.remove(obj);
        }
      }
    }
    KitGames._stats.rides = Math.max(0, KitGames._stats.rides - 1);
  };

  KitGames.disposeAll = function (handles) {
    if (!Array.isArray(handles)) return;
    for (var i = 0; i < handles.length; i++) {
      var h = handles[i];
      if (h && typeof h.dispose === "function") {
        try { h.dispose(); } catch (e) {}
      }
    }
    handles.length = 0;
  };
})(window);
