/* Snow Day net: Social Multiplayer Neighborhood controller (SD.SocialTown).
   Covers M-18 (Mutual High-Five / Wave & Safe Follow-a-Friend),
          M-19 (Neighbor Doorbell & Closed 8-Icon House Stickers),
          M-22 (Classmates' Rides & Companion Pets with LOD draw budget),
          M-39 (Class Blizzard co-op snow-star catching flurry & Neighborhood Tree celebration).
   Classic script on window.SD.SocialTown (IIFE, "use strict", no bundler/modules); module.exports for Node.
   100% lazy-loaded strictly when live neighborhoods or ?rt=loop are active — zero pilot payload.
   Invariants: zero chat / zero free text, zero visible grade levels (D60/D73), >=44px tap targets,
   iOS 15.4 safe, reduceMotion / sensoryCalm safe, zero invisible-teacher (vis=1) leaks. */
(function (root) {
  "use strict";

  var STYLE_ID = "sd-social-town-style";
  var ROOT_ID = "sdSocialTownRoot";
  var MIN_TAP = 44;

  var NEARBY_CLASSMATE_DIST = 4.5;
  var MUTUAL_RANGE_DIST = 6.5;
  var PORCH_ACTION_DIST = 5.8;
  var FOLLOW_TRAIL_DIST = 2.0;
  var FOLLOW_REPULSE_MIN = 2.35;
  var FOLLOW_MAX_DIST = 45.0;
  var FOLLOW_STEP_MS = 250;
  var EMOTE_COOLDOWN_MS = 2200;
  var MUTUAL_BURST_COOLDOWN_MS = 3000;
  var MUTUAL_WINDOW_MS = 5000;
  var DOORBELL_COOLDOWN_MS = 4000;
  var STAR_CATCH_DIST = 2.8;
  var STAR_TAP_DIST = 7.5;

  var ACT = Object.freeze({
    WAVE: 1,
    HIGH_FIVE: 2,
    FOLLOW: 3,
    STOP_FOLLOW: 4,
    DECLINE_FOLLOW: 5,
    RING_BELL: 6,
    STICKER: 7,
    JOIN_EVENT: 8
  });

  var DOORBELL_FALLBACK_JINGLE = Object.freeze({
    bpm: 132,
    inst: "celesta",
    root: 64,
    steps: [0, 4, 7, null, 12, null]
  });

  var MANUAL_KEYS = {
    ArrowUp: true, ArrowDown: true, ArrowLeft: true, ArrowRight: true,
    w: true, a: true, s: true, d: true, W: true, A: true, S: true, D: true,
    KeyW: true, KeyA: true, KeyS: true, KeyD: true
  };

  var CSS = [
    "#" + ROOT_ID + "{position:fixed;inset:0;pointer-events:none;z-index:27;font-family:var(--display,Fredoka,Andika,system-ui,sans-serif);}",
    ".sd-social-stack{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;max-width:94vw;pointer-events:none;z-index:28;}",
    ".sd-social-bar{pointer-events:auto;display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;padding:6px 12px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:rgba(253,248,236,.96);color:var(--ink,#1d2b4f);box-shadow:0 4px 0 var(--ink,#1d2b4f);max-width:94vw;box-sizing:border-box;}",
    ".sd-social-bar.is-porch{background:rgba(255,248,224,.97);}",
    ".sd-social-bar.is-peer{background:rgba(236,247,255,.97);}",
    ".sd-social-bar.is-blizzard-catch{background:rgba(232,250,255,.97);}",
    ".sd-social-label{font:800 14px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);padding:0 4px;white-space:nowrap;}",
    ".sd-social-btn{min-height:44px;min-width:44px;padding:8px 14px;border-radius:999px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:800 14px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);box-shadow:0 2px 0 var(--ink,#1d2b4f);cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:5px;}",
    ".sd-social-btn:focus-visible{outline:3px solid #2b7fff;outline-offset:2px;}",
    ".sd-social-btn:disabled{opacity:.55;cursor:default;box-shadow:none;}",
    ".sd-social-btn.is-bell{background:#ffe9a8;}",
    ".sd-social-btn.is-sticker{background:#e2f6e9;}",
    ".sd-social-btn.is-wave{background:#fff3c4;}",
    ".sd-social-btn.is-five{background:#ffe0ea;}",
    ".sd-social-btn.is-follow{background:#dff1ff;}",
    ".sd-social-btn.is-follow.is-active{background:#ffd9d9;}",
    ".sd-social-btn.is-star{background:#fff2b3;}",
    ".sd-social-tray-wrap{pointer-events:auto;width:min(560px,94vw);padding:10px 14px;border-radius:22px;border:3px solid var(--ink,#1d2b4f);background:rgba(253,248,236,.97);color:var(--ink,#1d2b4f);box-shadow:0 6px 0 var(--ink,#1d2b4f);box-sizing:border-box;}",
    ".sd-social-tray-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;}",
    ".sd-social-tray-title{margin:0;font-size:15px;font-weight:800;}",
    ".sd-social-tray-close{min-width:44px;min-height:44px;border-radius:999px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:800 20px/1 system-ui,sans-serif;cursor:pointer;}",
    ".sd-sticker-tray-status{margin:0 0 6px;font-size:13px;font-weight:700;}",
    ".sd-sticker-tray-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;}",
    ".sd-sticker-tray-btn{min-height:44px;min-width:44px;padding:7px 10px;border-radius:14px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:700 13px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);cursor:pointer;box-shadow:0 2px 0 var(--ink,#1d2b4f);white-space:nowrap;}",
    ".sd-sticker-tray-btn:disabled{opacity:.55;cursor:default;box-shadow:none;}",
    ".sd-blizzard-hud{position:fixed;top:84px;right:14px;pointer-events:auto;display:flex;align-items:center;gap:10px;padding:8px 14px;min-height:44px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:rgba(232,248,255,.96);color:var(--ink,#1d2b4f);box-shadow:0 4px 0 var(--ink,#1d2b4f);max-width:min(360px,46vw);box-sizing:border-box;z-index:28;}",
    ".sd-blizzard-hud.is-complete{background:rgba(232,250,236,.97);}",
    ".sd-blizzard-text{font:800 14px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);white-space:nowrap;}",
    ".sd-blizzard-track{width:92px;height:12px;border-radius:999px;background:#cde6f5;border:2px solid var(--ink,#1d2b4f);overflow:hidden;flex-shrink:0;}",
    ".sd-blizzard-fill{height:100%;background:linear-gradient(90deg,#ffd24d,#5cc4ff);transition:width .25s ease;}",
    "#" + ROOT_ID + "[data-reduce-motion='1'] .sd-blizzard-fill{transition:none;}",
    "@media(max-width:640px){.sd-social-stack{bottom:96px;}.sd-sticker-tray-grid{grid-template-columns:repeat(2,minmax(0,1fr));}.sd-blizzard-hud{top:128px;right:10px;max-width:92vw;}.sd-blizzard-track{width:72px;}}"
  ].join("\n");

  function getSD() {
    if (typeof window !== "undefined" && window.SD) return window.SD;
    return (root && root.SD) || {};
  }

  function ensureStyle(doc) {
    if (!doc || typeof doc.getElementById !== "function" || doc.getElementById(STYLE_ID)) return;
    var el = doc.createElement("style");
    el.id = STYLE_ID;
    el.textContent = CSS;
    var host = doc.head || doc.body || doc.documentElement;
    if (host && typeof host.appendChild === "function") host.appendChild(el);
  }

  function sanitizeName(raw, fallback) {
    var s = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
    if (!s) return fallback || "Neighbor";
    return s.slice(0, 14);
  }

  function detectReduceMotion(SD, o) {
    if (o && typeof o.reduceMotion === "boolean") return o.reduceMotion;
    if (SD && SD.E && SD.E.reduceMotion) return true;
    if (SD && SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function detectCalm(SD, o) {
    if (o && typeof o.calm === "boolean") return o.calm;
    if (SD && SD.save && SD.save.settings && SD.save.settings.calmMode) return true;
    if (SD && SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    return false;
  }

  function detectTier(SD, o) {
    if (o && o.tier !== undefined) return o.tier;
    if (SD && SD.E) {
      if (SD.E.lite || SD.E.quality === "low") return "low";
      if (SD.E.fx) return "high";
    }
    return "mid";
  }

  function isSantaOn(SD, o) {
    if (o && typeof o.santaOn === "boolean") return o.santaOn;
    if (SD && SD.save && SD.save.settings && SD.save.settings.santa === false) return false;
    return true;
  }

  function hasBlockingModal(doc) {
    if (!doc || typeof doc.getElementById !== "function") return false;
    var ids = ["settings", "accessModal", "roamModal", "townMap", "confirm", "create", "audioHub", "yardSpotModal", "results"];
    for (var i = 0; i < ids.length; i++) {
      var el = doc.getElementById(ids[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function makeOctaGeo(T3, r) {
    if (typeof T3.OctahedronGeometry === "function") return new T3.OctahedronGeometry(r, 0);
    if (typeof T3.SphereGeometry === "function") return new T3.SphereGeometry(r, 6, 4);
    return new T3.BoxGeometry(r * 1.4, r * 1.4, r * 1.4);
  }

  function canBatchThree(T3) {
    return !!(T3 &&
      typeof T3.BufferGeometry === "function" &&
      typeof T3.BufferAttribute === "function" &&
      typeof T3.Matrix4 === "function" &&
      typeof T3.Color === "function" &&
      typeof T3.MeshBasicMaterial === "function" &&
      typeof T3.MeshLambertMaterial === "function");
  }

  function canInstanceThree(T3) {
    return !!(canBatchThree(T3) &&
      typeof T3.InstancedMesh === "function" &&
      typeof T3.Object3D === "function");
  }

  /* Merge a list of { mesh, matrix, fallbackColor } into one non-indexed BufferGeometry.
     All temporary cloned geometries are disposed immediately (zero leaks). */
  function mergeMeshesToGeo(T3, entries, opts) {
    if (!canBatchThree(T3) || !entries || !entries.length) return null;
    var includeNormals = !(opts && opts.normals === false);
    var includeColors = !(opts && opts.colors === false);
    var includeUv = !!(opts && opts.uv);
    var chunks = [];
    var totalVerts = 0;
    var tmpColor = new T3.Color();

    for (var i = 0; i < entries.length; i++) {
      var ent = entries[i];
      var m = ent && ent.mesh;
      if (!m || !m.geometry || typeof m.geometry.clone !== "function") continue;
      var src = m.geometry.clone();
      var g = src;
      try {
        if (ent.matrix && typeof g.applyMatrix4 === "function") g.applyMatrix4(ent.matrix);
        if (g.index && typeof g.toNonIndexed === "function") {
          var nonIdx = g.toNonIndexed();
          g.dispose();
          g = nonIdx;
        }
        var posAttr = g.attributes && g.attributes.position;
        if (!posAttr || !posAttr.count || posAttr.itemSize !== 3) {
          g.dispose();
          continue;
        }
        var count = posAttr.count;
        var posArr = new Float32Array(count * 3);
        posArr.set(posAttr.array.subarray(0, count * 3));

        var normArr = null;
        if (includeNormals) {
          if (!g.attributes.normal && typeof g.computeVertexNormals === "function") {
            g.computeVertexNormals();
          }
          var nAttr = g.attributes && g.attributes.normal;
          normArr = new Float32Array(count * 3);
          if (nAttr && nAttr.count >= count && nAttr.itemSize === 3) {
            normArr.set(nAttr.array.subarray(0, count * 3));
          }
        }

        var colArr = null;
        if (includeColors) {
          colArr = new Float32Array(count * 3);
          var cAttr = g.attributes && g.attributes.color;
          if (cAttr && cAttr.count >= count && cAttr.itemSize >= 3) {
            if (cAttr.itemSize === 3) {
              colArr.set(cAttr.array.subarray(0, count * 3));
            } else {
              for (var ci = 0; ci < count; ci++) {
                colArr[ci * 3] = cAttr.array[ci * cAttr.itemSize];
                colArr[ci * 3 + 1] = cAttr.array[ci * cAttr.itemSize + 1];
                colArr[ci * 3 + 2] = cAttr.array[ci * cAttr.itemSize + 2];
              }
            }
          } else {
            if (m.material && m.material.color && typeof m.material.color.r === "number") {
              tmpColor.copy(m.material.color);
            } else if (ent.fallbackColor !== undefined) {
              tmpColor.setHex(ent.fallbackColor);
            } else {
              tmpColor.setHex(0xffffff);
            }
            for (var vi = 0; vi < count; vi++) {
              colArr[vi * 3] = tmpColor.r;
              colArr[vi * 3 + 1] = tmpColor.g;
              colArr[vi * 3 + 2] = tmpColor.b;
            }
          }
        }

        var uvArr = null;
        if (includeUv) {
          uvArr = new Float32Array(count * 2);
          var uAttr = g.attributes && g.attributes.uv;
          if (uAttr && uAttr.count >= count && uAttr.itemSize === 2) {
            uvArr.set(uAttr.array.subarray(0, count * 2));
          }
        }

        chunks.push({ count: count, pos: posArr, norm: normArr, col: colArr, uv: uvArr });
        totalVerts += count;
      } catch (e) {
        // skip unsupported geometry cleanly
      }
      if (g && typeof g.dispose === "function") g.dispose();
    }

    if (!totalVerts) return null;
    var out = new T3.BufferGeometry();
    var allPos = new Float32Array(totalVerts * 3);
    var allNorm = includeNormals ? new Float32Array(totalVerts * 3) : null;
    var allCol = includeColors ? new Float32Array(totalVerts * 3) : null;
    var allUv = includeUv ? new Float32Array(totalVerts * 2) : null;
    var off = 0;
    for (var k = 0; k < chunks.length; k++) {
      var ch = chunks[k];
      allPos.set(ch.pos, off * 3);
      if (allNorm && ch.norm) allNorm.set(ch.norm, off * 3);
      if (allCol && ch.col) allCol.set(ch.col, off * 3);
      if (allUv && ch.uv) allUv.set(ch.uv, off * 2);
      off += ch.count;
    }
    out.setAttribute("position", new T3.BufferAttribute(allPos, 3));
    if (allNorm) out.setAttribute("normal", new T3.BufferAttribute(allNorm, 3));
    if (allCol) out.setAttribute("color", new T3.BufferAttribute(allCol, 3));
    if (allUv) out.setAttribute("uv", new T3.BufferAttribute(allUv, 2));
    if (typeof out.computeBoundingSphere === "function") out.computeBoundingSphere();
    return out;
  }

  /* Merge child Meshes inside a local ride/pet root into 1 vertex-colored Mesh (zero visual change). */
  function collapsePropMeshes(T3, targetGroup, sharedVMat, skipObj) {
    if (!canBatchThree(T3) || !targetGroup || !sharedVMat || !targetGroup.children) return null;
    var invMat = new T3.Matrix4();
    if (typeof invMat.invert !== "function") return null;
    targetGroup.updateMatrixWorld(true);
    invMat.copy(targetGroup.matrixWorld).invert();
    var entries = [];
    var origMeshes = [];
    for (var i = 0; i < targetGroup.children.length; i++) {
      var c = targetGroup.children[i];
      if (!c || c === skipObj || !c.isMesh || !c.geometry) continue;
      c.updateMatrix();
      var m = new T3.Matrix4();
      m.multiplyMatrices(invMat, c.matrixWorld);
      entries.push({ mesh: c, matrix: m });
      origMeshes.push(c);
    }
    if (entries.length < 2) return null;
    var geo = mergeMeshesToGeo(T3, entries, { normals: true, colors: true });
    if (!geo) return null;
    var merged = new T3.Mesh(geo, sharedVMat);
    merged.castShadow = false;
    merged.receiveShadow = false;
    for (var j = 0; j < origMeshes.length; j++) origMeshes[j].visible = false;
    targetGroup.add(merged);
    return { mesh: merged, geo: geo, hidden: origMeshes };
  }

  function findNeighborhoodRoot(sceneParent, SD) {
    if (sceneParent && typeof sceneParent.getObjectByName === "function") {
      var hit = sceneParent.getObjectByName("sdNeighborhood");
      if (hit) return hit;
    }
    if (SD && SD.E && SD.E.scene && typeof SD.E.scene.getObjectByName === "function") {
      return SD.E.scene.getObjectByName("sdNeighborhood") || null;
    }
    return null;
  }

  var active = null;

  function mount(opts) {
    unmount();
    var o = opts || {};
    var SD = getSD();
    var doc = o.document !== undefined ? o.document : (typeof document !== "undefined" ? document : null);
    var T3 = o.THREE || (typeof THREE !== "undefined" ? THREE : null);
    var town = o.town || SD.Town || null;
    var live = o.live || SD.Live || null;
    var audio = o.audio || SD.A || null;
    var ui = o.ui || SD.UI || null;
    var sceneParent = o.sceneParent || (SD.E && SD.E.world) || null;
    var nowFn = typeof o.now === "function" ? o.now : function () { return Date.now(); };
    var loop = !!o.loop;
    var readOnly = !!o.readOnly;

    var state = {
      mounted: true,
      loop: loop,
      readOnly: readOnly,
      street: o.street || null,
      peopleById: o.peopleById || {},
      time: 0,
      lastLocalPos: null,
      // M-22 props
      propPool: null,
      worldGroup: null,
      propsBySlot: new Map(), // slot -> { rideId, petId, rideH, petH, visibleRide, visiblePet }
      activeRideCount: 0,
      activePetCount: 0,
      lastBudget: null,
      // M-19 doorbell & sticker tray
      onPorch: null, // { lot, house, geom, name }
      stickerTrayOpen: false,
      doorbellCooldownByLot: Object.create(null),
      porchKey: "",
      // M-18 nearby classmate, mutual burst, follow
      nearestPeer: null, // { slot, uid, name, x, z, dist }
      peerKey: "",
      followTarget: null, // { slot, uid, name }
      lastFollowStepMs: 0,
      emoteCooldownAt: 0,
      outgoingEmote: Object.create(null), // slot -> { action, at }
      incomingEmote: Object.create(null), // slot -> { action, at }
      mutualBurstAt: Object.create(null), // slot -> ms
      bursts: [], // active 3D sparkle burst groups
      burstCount: 0,
      // M-39 Class Blizzard
      blizzard: null, // { ev, state, evalState, starMeshes, starCoreInst, starHaloInst, loopAiAt, nearestStar }
      blizzardHudKey: "",
      blizzardCatchKey: "",
      // Draw-call batching (Q-02)
      nbhdBatch: null,
      nbhdCheckAt: 0,
      nbhdStats: null,
      capBatches: new Map(), // capsuleRoot -> { collapsed, shadow, root, band }
      capCheckAt: 0,
      // Listeners
      liveUnsubs: [],
      domUnsubs: []
    };

    // 3D group + pooled M-22 prop builder + shared blizzard/burst geos + Q-02 batching resources
    var starGeo = null, starMat = null, ringGeo = null, ringMat = null;
    var burstGeo = null, burstMatGold = null, burstMatIce = null, burstMatInst = null, burstInst = null;
    var socialVMat = null, petShadowGeo = null, petShadowMat = null, petShadowInst = null;
    var useInstancing = canInstanceThree(T3);
    var scratchDummy = useInstancing ? new T3.Object3D() : null;
    var scratchMat4 = canBatchThree(T3) ? new T3.Matrix4() : null;
    var scratchInvMat4 = canBatchThree(T3) ? new T3.Matrix4() : null;
    var scratchColorGold = canBatchThree(T3) ? new T3.Color(0xffd94a) : null;
    var scratchColorIce = canBatchThree(T3) ? new T3.Color(0x6ee7ff) : null;
    var MAX_BURST_INST = 32;
    var MAX_PET_SHADOW_INST = 32; // shared across both pets & remote classmate capsules

    if (T3 && sceneParent && typeof sceneParent.add === "function") {
      state.worldGroup = new T3.Group();
      state.worldGroup.name = "sdSocialTown";
      sceneParent.add(state.worldGroup);
      if (SD.Capsules && typeof SD.Capsules.createSocialPropPool === "function") {
        state.propPool = SD.Capsules.createSocialPropPool(T3);
      }
      if (canBatchThree(T3)) {
        socialVMat = new T3.MeshLambertMaterial({ vertexColors: true });
      }
      starGeo = makeOctaGeo(T3, 0.44);
      starMat = typeof T3.MeshBasicMaterial === "function"
        ? new T3.MeshBasicMaterial({ color: 0xffe46b })
        : new T3.MeshLambertMaterial({ color: 0xffe46b });
      ringGeo = typeof T3.TorusGeometry === "function" ? new T3.TorusGeometry(0.62, 0.06, 6, 14) : new T3.BoxGeometry(0.9, 0.08, 0.9);
      ringMat = typeof T3.MeshBasicMaterial === "function"
        ? new T3.MeshBasicMaterial({ color: 0x6ce5ff })
        : new T3.MeshLambertMaterial({ color: 0x6ce5ff });
      burstGeo = makeOctaGeo(T3, 0.16);
      if (useInstancing) {
        burstMatInst = new T3.MeshBasicMaterial({ color: 0xffffff });
        burstInst = new T3.InstancedMesh(burstGeo, burstMatInst, MAX_BURST_INST);
        burstInst.count = 0;
        burstInst.visible = false;
        burstInst.castShadow = false;
        burstInst.receiveShadow = false;
        burstInst.frustumCulled = false;
        state.worldGroup.add(burstInst);

        petShadowGeo = typeof T3.CircleGeometry === "function" ? new T3.CircleGeometry(0.28, 10) : new T3.BoxGeometry(0.45, 0.02, 0.45);
        petShadowMat = new T3.MeshLambertMaterial({ color: 0x28344c });
        petShadowInst = new T3.InstancedMesh(petShadowGeo, petShadowMat, MAX_PET_SHADOW_INST);
        petShadowInst.count = 0;
        petShadowInst.visible = false;
        petShadowInst.castShadow = false;
        petShadowInst.receiveShadow = false;
        petShadowInst.frustumCulled = false;
        state.worldGroup.add(petShadowInst);
      } else {
        burstMatGold = typeof T3.MeshBasicMaterial === "function"
          ? new T3.MeshBasicMaterial({ color: 0xffd94a })
          : new T3.MeshLambertMaterial({ color: 0xffd94a });
        burstMatIce = typeof T3.MeshBasicMaterial === "function"
          ? new T3.MeshBasicMaterial({ color: 0x6ee7ff })
          : new T3.MeshLambertMaterial({ color: 0x6ee7ff });
      }
    }

    // DOM UI container
    var rootEl = null, stackEl = null, trayWrapEl = null, porchBarEl = null, peerBarEl = null, blizzardCatchEl = null, blizzardHudEl = null;

    function createBtn(className, text, ariaLabel, onClick) {
      var b = doc.createElement("button");
      b.type = "button";
      b.className = "sd-social-btn " + className;
      b.textContent = text;
      b.setAttribute("aria-label", ariaLabel || text);
      b.style.minWidth = MIN_TAP + "px";
      b.style.minHeight = MIN_TAP + "px";
      b.addEventListener("click", function (ev) {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        if (typeof onClick === "function") onClick();
      });
      return b;
    }

    if (doc && doc.body && typeof doc.createElement === "function") {
      ensureStyle(doc);
      rootEl = doc.createElement("div");
      rootEl.id = ROOT_ID;
      rootEl.setAttribute("aria-label", "Social neighborhood controls");
      rootEl.dataset.reduceMotion = detectReduceMotion(SD, o) ? "1" : "0";

      blizzardHudEl = doc.createElement("div");
      blizzardHudEl.className = "sd-blizzard-hud";
      blizzardHudEl.setAttribute("role", "status");
      blizzardHudEl.setAttribute("aria-live", "polite");
      blizzardHudEl.hidden = true;
      rootEl.appendChild(blizzardHudEl);

      stackEl = doc.createElement("div");
      stackEl.className = "sd-social-stack";

      trayWrapEl = doc.createElement("div");
      trayWrapEl.className = "sd-social-tray-wrap";
      trayWrapEl.hidden = true;
      stackEl.appendChild(trayWrapEl);

      blizzardCatchEl = doc.createElement("div");
      blizzardCatchEl.className = "sd-social-bar is-blizzard-catch";
      blizzardCatchEl.hidden = true;
      stackEl.appendChild(blizzardCatchEl);

      peerBarEl = doc.createElement("div");
      peerBarEl.className = "sd-social-bar is-peer";
      peerBarEl.hidden = true;
      stackEl.appendChild(peerBarEl);

      porchBarEl = doc.createElement("div");
      porchBarEl.className = "sd-social-bar is-porch";
      porchBarEl.hidden = true;
      stackEl.appendChild(porchBarEl);

      rootEl.appendChild(stackEl);
      doc.body.appendChild(rootEl);

      // Instant Follow-a-Friend breakaway on manual keyboard or canvas pointer/touch input.
      var onKeyDown = function (ev) {
        if (!state.mounted) return;
        if (ev && ev.key === "Escape" && state.stickerTrayOpen) {
          closeStickerTray();
          return;
        }
        if (state.followTarget && ev && (MANUAL_KEYS[ev.key] || MANUAL_KEYS[ev.code])) {
          stopFollowing("manual_key");
        }
      };
      var onPointerDown = function (ev) {
        if (!state.mounted || !state.followTarget) return;
        var tgt = ev && ev.target;
        if (tgt && rootEl && typeof rootEl.contains === "function" && rootEl.contains(tgt)) return;
        stopFollowing("manual_pointer");
      };
      if (typeof doc.addEventListener === "function") {
        doc.addEventListener("keydown", onKeyDown);
        doc.addEventListener("pointerdown", onPointerDown);
        state.domUnsubs.push(function () {
          doc.removeEventListener("keydown", onKeyDown);
          doc.removeEventListener("pointerdown", onPointerDown);
        });
      }
    }

    function toast(msg) {
      if (typeof o.onToast === "function") o.onToast(msg);
      if (ui && typeof ui.toast === "function") ui.toast(msg);
    }

    function playChime() {
      if (!audio) return;
      try {
        if (audio.sfx && typeof audio.sfx.chime === "function") audio.sfx.chime();
        else if (audio.sfx && typeof audio.sfx.sparkle === "function") audio.sfx.sparkle();
        else if (audio.sfx && typeof audio.sfx.ding === "function") audio.sfx.ding();
      } catch (e) { /* audio optional */ }
    }

    function playSparkleSfx() {
      if (!audio) return;
      try {
        if (audio.sfx && typeof audio.sfx.sparkle === "function") audio.sfx.sparkle();
        else if (audio.sfx && typeof audio.sfx.chime === "function") audio.sfx.chime();
      } catch (e) { /* audio optional */ }
    }

    function showDoorbellCaption() {
      var curSD = getSD();
      var cap = (SD && SD.Captions) || (curSD && curSD.Captions);
      if (cap && typeof cap.show === "function") {
        try { cap.show("doorbell"); } catch (e) { /* captions optional */ }
      }
    }

    function resolvePeerInfo(r) {
      if (!r) return null;
      var info = (r.uid && state.peopleById && state.peopleById[String(r.uid)]) || null;
      var name = sanitizeName(
        (info && (info.display_name || info.name)) || (typeof info === "string" ? info : "") || r.name,
        "Neighbor"
      );
      var rawRide = (info && info.equip && info.equip.ride) || (info && info.ride) || r.ride || "boots";
      var rawPet = (info && info.equip && info.equip.pet) || (info && info.pet) || r.pet || "none";
      var C = SD.Capsules;
      var ride = C && typeof C.normalizeRide === "function" ? C.normalizeRide(rawRide) : rawRide;
      var pet = C && typeof C.normalizePet === "function" ? C.normalizePet(rawPet) : rawPet;
      return { name: name, ride: ride, pet: pet };
    }

    function peerPose(r) {
      if (town && typeof town.remoteState === "function") {
        var stPose = town.remoteState("rt-" + r.slot);
        if (stPose && isFinite(stPose.x) && isFinite(stPose.z)) {
          return { x: stPose.x, z: stPose.z, yaw: isFinite(stPose.f) ? stPose.f : (r.yaw || 0) };
        }
      }
      return { x: Number(r.x) || 0, z: Number(r.z) || 0, yaw: Number(r.yaw) || 0 };
    }

    function visibleRemotes() {
      if (!live || typeof live.getRemotes !== "function") return [];
      var list = live.getRemotes() || [];
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || r.invisible || r.vis === 1) continue;
        out.push(r);
      }
      return out;
    }

    /* ---------------- Q-02: Non-invasive sdNeighborhood Static Batcher ---------------- */
    function disposeNbhdBatch() {
      var nb = state.nbhdBatch;
      if (!nb) return;
      state.nbhdBatch = null;
      state.nbhdStats = null;
      for (var i = 0; i < nb.hiddenOrig.length; i++) {
        var orig = nb.hiddenOrig[i];
        if (orig) orig.visible = true;
      }
      if (nb.group && nb.group.parent) nb.group.parent.remove(nb.group);
      for (var g = 0; g < nb.ownedGeos.length; g++) {
        if (nb.ownedGeos[g] && typeof nb.ownedGeos[g].dispose === "function") {
          try { nb.ownedGeos[g].dispose(); } catch (e) { /* ignore */ }
        }
      }
      for (var m = 0; m < nb.ownedMats.length; m++) {
        if (nb.ownedMats[m] && typeof nb.ownedMats[m].dispose === "function") {
          try { nb.ownedMats[m].dispose(); } catch (e) { /* ignore */ }
        }
      }
    }

    function computeNbhdSig(nbhdRoot) {
      if (!nbhdRoot || !nbhdRoot.children) return "";
      var ids = [];
      for (var i = 0; i < nbhdRoot.children.length; i++) {
        var ch = nbhdRoot.children[i];
        ids.push((ch.uuid || i) + ":" + (ch.children ? ch.children.length : 0));
      }
      return (nbhdRoot.uuid || "n") + "|" + ids.join(",");
    }

    function syncTreeBulbColors() {
      var nb = state.nbhdBatch;
      if (!nb || !nb.treeBulbInst || !nb.treeBulbs.length) return;
      var changed = false;
      for (var i = 0; i < nb.treeBulbs.length; i++) {
        var b = nb.treeBulbs[i];
        var col = b && b.material && b.material.color;
        if (!col || typeof col.getHex !== "function") continue;
        var hex = col.getHex();
        if (hex !== nb.treeBulbHex[i]) {
          nb.treeBulbHex[i] = hex;
          nb.treeBulbInst.setColorAt(i, col);
          changed = true;
        }
      }
      if (changed && nb.treeBulbInst.instanceColor) {
        nb.treeBulbInst.instanceColor.needsUpdate = true;
      }
    }

    function ensureNbhdBatch() {
      if (!canBatchThree(T3) || !state.worldGroup || !scratchInvMat4 || typeof scratchInvMat4.invert !== "function") return;
      var nbhdRoot = findNeighborhoodRoot(sceneParent, SD);
      if (!nbhdRoot || !nbhdRoot.parent) {
        if (state.nbhdBatch) disposeNbhdBatch();
        return;
      }
      var sig = computeNbhdSig(nbhdRoot);
      if (state.nbhdBatch && state.nbhdBatch.root === nbhdRoot && state.nbhdBatch.sig === sig) {
        syncTreeBulbColors();
        return;
      }
      disposeNbhdBatch();

      state.worldGroup.updateMatrixWorld(true);
      nbhdRoot.updateMatrixWorld(true);
      scratchInvMat4.copy(state.worldGroup.matrixWorld).invert();

      var winEntries = [];
      var porchEntries = [];
      var porchMatRef = null;
      var fenceEntries = [];
      var fenceMatRef = null;
      var treeBulbs = [];
      var hiddenOrig = [];
      var origCount = 0;
      var batchedCount = 0;

      for (var i = 0; i < nbhdRoot.children.length; i++) {
        var grp = nbhdRoot.children[i];
        if (!grp || !grp.children || !grp.visible) continue;
        var porchMesh = null;
        var bulbCandidates = [];
        var isCabin = false;

        for (var j = 0; j < grp.children.length; j++) {
          var ch = grp.children[j];
          if (!ch || !ch.isMesh || !ch.geometry) continue;
          if (ch.name === "sdCabinPorchLights") {
            isCabin = true;
            porchMesh = ch;
          } else if (ch.geometry.type === "SphereGeometry" && ch.material && ch.material.isMeshBasicMaterial) {
            bulbCandidates.push(ch);
          }
        }

        if (bulbCandidates.length >= 6) {
          for (var bi = 0; bi < bulbCandidates.length; bi++) treeBulbs.push(bulbCandidates[bi]);
          continue;
        }

        if (isCabin) {
          if (porchMesh && porchMesh.visible) {
            if (!porchMatRef) porchMatRef = porchMesh.material;
            var pm = new T3.Matrix4();
            pm.multiplyMatrices(scratchInvMat4, porchMesh.matrixWorld);
            porchEntries.push({ mesh: porchMesh, matrix: pm });
            hiddenOrig.push(porchMesh);
            origCount++;
          }
          for (var k = 0; k < grp.children.length; k++) {
            var wc = grp.children[k];
            if (!wc || !wc.isMesh || !wc.visible || wc === porchMesh) continue;
            if (wc.material && wc.material.isMeshBasicMaterial && wc.material.color) {
              var wm = new T3.Matrix4();
              wm.multiplyMatrices(scratchInvMat4, wc.matrixWorld);
              winEntries.push({ mesh: wc, matrix: wm });
              hiddenOrig.push(wc);
              origCount++;
            }
          }
        } else {
          // Free plot: merge the post-and-rail fence mesh across all free lots
          for (var fk = 0; fk < grp.children.length; fk++) {
            var fc = grp.children[fk];
            if (!fc || !fc.isMesh || !fc.visible || !fc.geometry) continue;
            if (fc.material && fc.material.isMeshLambertMaterial) {
              if (!fenceMatRef) fenceMatRef = fc.material;
              if (fc.material === fenceMatRef || (fc.material.vertexColors && fenceMatRef.vertexColors)) {
                var fm = new T3.Matrix4();
                fm.multiplyMatrices(scratchInvMat4, fc.matrixWorld);
                fenceEntries.push({ mesh: fc, matrix: fm });
                hiddenOrig.push(fc);
                origCount++;
              }
            }
          }
        }
      }

      if (!hiddenOrig.length && !treeBulbs.length) return;

      var batchGrp = new T3.Group();
      batchGrp.name = "sdNbhdBatch";
      var ownedGeos = [];
      var ownedMats = [];

      if (winEntries.length >= 2) {
        var winGeo = mergeMeshesToGeo(T3, winEntries, { normals: false, colors: true });
        if (winGeo) {
          var winMat = new T3.MeshBasicMaterial({ vertexColors: true });
          var winMesh = new T3.Mesh(winGeo, winMat);
          winMesh.name = "sdNbhdWindowsMerged";
          winMesh.castShadow = false;
          winMesh.receiveShadow = false;
          batchGrp.add(winMesh);
          ownedGeos.push(winGeo);
          ownedMats.push(winMat);
          batchedCount++;
          for (var hw = 0; hw < winEntries.length; hw++) winEntries[hw].mesh.visible = false;
        }
      }

      if (porchEntries.length >= 2 && porchMatRef) {
        var porchGeo = mergeMeshesToGeo(T3, porchEntries, { normals: true, colors: true });
        if (porchGeo) {
          var porchMerged = new T3.Mesh(porchGeo, porchMatRef);
          porchMerged.name = "sdNbhdPorchLightsMerged";
          porchMerged.castShadow = false;
          porchMerged.receiveShadow = false;
          batchGrp.add(porchMerged);
          ownedGeos.push(porchGeo);
          batchedCount++;
          for (var hp = 0; hp < porchEntries.length; hp++) porchEntries[hp].mesh.visible = false;
        }
      }

      if (fenceEntries.length >= 2 && fenceMatRef) {
        var fenceGeo = mergeMeshesToGeo(T3, fenceEntries, { normals: true, colors: true });
        if (fenceGeo) {
          var fenceMerged = new T3.Mesh(fenceGeo, fenceMatRef);
          fenceMerged.name = "sdNbhdFencesMerged";
          fenceMerged.castShadow = false;
          fenceMerged.receiveShadow = true;
          batchGrp.add(fenceMerged);
          ownedGeos.push(fenceGeo);
          batchedCount++;
          for (var hf = 0; hf < fenceEntries.length; hf++) fenceEntries[hf].mesh.visible = false;
        }
      }

      var treeBulbInst = null;
      var treeBulbHex = [];
      if (useInstancing && treeBulbs.length >= 2) {
        var bGeo = treeBulbs[0].geometry;
        var bMat = new T3.MeshBasicMaterial({ color: 0xffffff });
        treeBulbInst = new T3.InstancedMesh(bGeo, bMat, treeBulbs.length);
        treeBulbInst.name = "sdNbhdTreeBulbsInst";
        treeBulbInst.castShadow = false;
        treeBulbInst.receiveShadow = false;
        treeBulbInst.frustumCulled = false;
        for (var ti = 0; ti < treeBulbs.length; ti++) {
          var tb = treeBulbs[ti];
          scratchMat4.multiplyMatrices(scratchInvMat4, tb.matrixWorld);
          treeBulbInst.setMatrixAt(ti, scratchMat4);
          var tc = tb.material && tb.material.color;
          if (tc) {
            treeBulbInst.setColorAt(ti, tc);
            treeBulbHex.push(tc.getHex());
          } else {
            treeBulbHex.push(-1);
          }
          tb.visible = false;
          hiddenOrig.push(tb);
          origCount++;
        }
        treeBulbInst.instanceMatrix.needsUpdate = true;
        if (treeBulbInst.instanceColor) treeBulbInst.instanceColor.needsUpdate = true;
        batchGrp.add(treeBulbInst);
        ownedMats.push(bMat);
        batchedCount++;
      }

      if (!batchedCount) {
        for (var r = 0; r < ownedGeos.length; r++) ownedGeos[r].dispose();
        for (var rm = 0; rm < ownedMats.length; rm++) ownedMats[rm].dispose();
        return;
      }

      state.worldGroup.add(batchGrp);
      state.nbhdBatch = {
        root: nbhdRoot,
        sig: sig,
        group: batchGrp,
        hiddenOrig: hiddenOrig,
        ownedGeos: ownedGeos,
        ownedMats: ownedMats,
        treeBulbs: treeBulbs,
        treeBulbInst: treeBulbInst,
        treeBulbHex: treeBulbHex
      };
      state.nbhdStats = {
        origDraws: origCount,
        batchedDraws: batchedCount,
        savedDraws: Math.max(0, origCount - batchedCount),
        windows: winEntries.length,
        porchLights: porchEntries.length,
        fences: fenceEntries.length,
        treeBulbs: treeBulbs.length
      };
    }

    function disposeCapsuleBatchEntry(rec) {
      if (!rec) return;
      if (rec.collapsed) {
        if (rec.collapsed.hidden) {
          for (var i = 0; i < rec.collapsed.hidden.length; i++) {
            if (rec.collapsed.hidden[i]) rec.collapsed.hidden[i].visible = true;
          }
        }
        if (rec.collapsed.mesh && rec.collapsed.mesh.parent) {
          rec.collapsed.mesh.parent.remove(rec.collapsed.mesh);
        }
        if (rec.collapsed.geo && typeof rec.collapsed.geo.dispose === "function") {
          try { rec.collapsed.geo.dispose(); } catch (e) { /* ignore */ }
        }
        rec.collapsed = null;
      }
      if (rec.shadow) {
        rec.shadow.visible = true;
        rec.shadow = null;
      }
    }

    function disposeAllCapsuleBatches() {
      state.capBatches.forEach(function (rec) { disposeCapsuleBatchEntry(rec); });
      state.capBatches.clear();
    }

    function discoverCapsuleBatches() {
      if (!canBatchThree(T3) || !socialVMat || !sceneParent || typeof sceneParent.traverse !== "function") return;
      // Prune departed capsules first so geometries never leak.
      state.capBatches.forEach(function (rec, key) {
        if (!key || !key.parent) {
          disposeCapsuleBatchEntry(rec);
          state.capBatches.delete(key);
        }
      });
      sceneParent.traverse(function (obj) {
        if (!obj || !obj.userData || !obj.userData.capsuleBand) return;
        if (state.capBatches.has(obj)) return;
        var bodyGrp = obj.children && obj.children[0];
        var shadowMesh = obj.children && obj.children[1];
        if (!bodyGrp || !bodyGrp.children || bodyGrp.children.length < 2) return;
        var collapsed = collapsePropMeshes(T3, bodyGrp, socialVMat, null);
        var shadow = null;
        if (petShadowInst && shadowMesh && shadowMesh.isMesh) {
          shadow = shadowMesh;
          shadow.visible = false;
        }
        if (collapsed || shadow) {
          state.capBatches.set(obj, { root: obj, collapsed: collapsed, shadow: shadow });
        }
      });
    }

    /* ---------------- M-22: Remote Classmates' Rides & Companion Pets ---------------- */
    function disposeRideHandle(rec) {
      if (!rec) return;
      if (rec.rideCollapsed && rec.rideCollapsed.geo) {
        try { rec.rideCollapsed.geo.dispose(); } catch (e) { /* ignore */ }
      }
      rec.rideCollapsed = null;
      if (rec.rideH) { rec.rideH.dispose(); rec.rideH = null; }
    }

    function disposePetHandle(rec) {
      if (!rec) return;
      if (rec.petCollapsed && rec.petCollapsed.geo) {
        try { rec.petCollapsed.geo.dispose(); } catch (e) { /* ignore */ }
      }
      rec.petCollapsed = null;
      if (rec.petH) { rec.petH.dispose(); rec.petH = null; }
    }

    function disposeSlotProps(rec) {
      disposeRideHandle(rec);
      disposePetHandle(rec);
    }

    function syncRemoteProps(remotes, localPos) {
      var C = SD.Capsules;
      var reduce = detectReduceMotion(SD, o);
      var calm = detectCalm(SD, o);
      var tier = detectTier(SD, o);
      var budget = (C && typeof C.remoteSocialBudget === "function")
        ? C.remoteSocialBudget(tier, { calm: calm, reduceMotion: reduce })
        : { maxRides: 6, maxPets: 5, maxDist: 34, animate: !(calm || reduce) };
      state.lastBudget = budget;

      var seen = Object.create(null);
      var ranked = [];
      var lx = localPos ? localPos.x : 0;
      var lz = localPos ? localPos.z : 0;

      for (var i = 0; i < remotes.length; i++) {
        var r = remotes[i];
        var pose = peerPose(r);
        var info = resolvePeerInfo(r);
        var dist = Math.hypot(pose.x - lx, pose.z - lz);
        seen[r.slot] = true;
        ranked.push({ r: r, pose: pose, info: info, dist: dist });
      }

      // Clean up departed or now-invisible peers
      state.propsBySlot.forEach(function (rec, slotKey) {
        if (!seen[slotKey]) {
          disposeSlotProps(rec);
          state.propsBySlot.delete(slotKey);
        }
      });

      // Closest classmates get priority for LOD draw budget
      ranked.sort(function (a, b) { return a.dist - b.dist; });

      var ridesUsed = 0;
      var petsUsed = 0;
      var petShadowCount = 0;
      var santaOn = isSantaOn(SD, o);

      for (var k = 0; k < ranked.length; k++) {
        var item = ranked[k];
        var rItem = item.r;
        var slot = rItem.slot;
        var rec = state.propsBySlot.get(slot);
        if (!rec) {
          rec = { slot: slot, rideId: "boots", petId: "none", rideH: null, petH: null, rideCollapsed: null, petCollapsed: null, visibleRide: false, visiblePet: false };
          state.propsBySlot.set(slot, rec);
        }

        var inRange = item.dist <= budget.maxDist;
        var wantRide = inRange && item.info.ride !== "boots" && ridesUsed < budget.maxRides;
        var wantPet = inRange && item.info.pet !== "none" && petsUsed < budget.maxPets;

        if (wantRide) ridesUsed++;
        if (wantPet) petsUsed++;

        rec.rideId = item.info.ride;
        rec.petId = item.info.pet;
        rec.visibleRide = wantRide;
        rec.visiblePet = wantPet;

        if (state.propPool && state.worldGroup) {
          if (wantRide) {
            if (!rec.rideH || rec.rideH.rideId !== item.info.ride) {
              disposeRideHandle(rec);
              rec.rideH = state.propPool.buildRide(item.info.ride, { santaOn: santaOn });
              if (rec.rideH) {
                state.worldGroup.add(rec.rideH.root);
                rec.rideCollapsed = collapsePropMeshes(T3, rec.rideH.root, socialVMat, null);
              }
            }
            if (rec.rideH) rec.rideH.root.visible = true;
          } else if (rec.rideH) {
            rec.rideH.root.visible = false;
          }

          if (wantPet) {
            if (!rec.petH || rec.petH.petId !== item.info.pet) {
              disposePetHandle(rec);
              rec.petH = state.propPool.buildPet(item.info.pet, { phase: slot * 1.31 });
              if (rec.petH) {
                state.worldGroup.add(rec.petH.root);
                if (rec.petH.body) {
                  rec.petCollapsed = collapsePropMeshes(T3, rec.petH.body, socialVMat, null);
                }
                if (petShadowInst && rec.petH.shadow) {
                  rec.petH.shadow.visible = false;
                }
              }
            }
            if (rec.petH) rec.petH.root.visible = true;
          } else if (rec.petH) {
            rec.petH.root.visible = false;
          }

          if (C && typeof C.updateSocialPropTransform === "function") {
            C.updateSocialPropTransform(
              wantRide ? rec.rideH : null,
              wantPet ? rec.petH : null,
              item.pose.x,
              0,
              item.pose.z,
              item.pose.yaw,
              rItem.speed || 0,
              state.time,
              { animate: budget.animate }
            );
          }

          if (petShadowInst && wantPet && rec.petH && petShadowCount < MAX_PET_SHADOW_INST) {
            scratchDummy.position.set(rec.petH.root.position.x, rec.petH.root.position.y + 0.02, rec.petH.root.position.z);
            scratchDummy.rotation.set(-Math.PI * 0.5, 0, rec.petH.root.rotation.y);
            scratchDummy.scale.set(1, 1, 1);
            scratchDummy.updateMatrix();
            petShadowInst.setMatrixAt(petShadowCount++, scratchDummy.matrix);
          }
        }
      }

      if (petShadowInst) {
        // Also batch visible remote classmate capsule shadows into the same single InstancedMesh draw!
        state.capBatches.forEach(function (cRec) {
          if (!cRec.shadow || !cRec.root || !cRec.root.parent || !cRec.root.visible) return;
          if (petShadowCount >= MAX_PET_SHADOW_INST) return;
          var rPos = cRec.root.position;
          var sScale = cRec.shadow.scale ? cRec.shadow.scale.x : 1;
          var band = cRec.root.userData && cRec.root.userData.capsuleBand;
          var radScale = (band === "k1" ? 1.18 : band === "g45" ? 1.49 : band === "teacher" ? 1.57 : 1.34) * sScale;
          scratchDummy.position.set(rPos.x, rPos.y + 0.02, rPos.z);
          scratchDummy.rotation.set(-Math.PI * 0.5, 0, cRec.root.rotation ? cRec.root.rotation.y : 0);
          scratchDummy.scale.set(radScale, radScale, 1);
          scratchDummy.updateMatrix();
          petShadowInst.setMatrixAt(petShadowCount++, scratchDummy.matrix);
        });
        petShadowInst.count = petShadowCount;
        petShadowInst.visible = petShadowCount > 0;
        if (petShadowInst.instanceMatrix) petShadowInst.instanceMatrix.needsUpdate = true;
      }

      state.activeRideCount = ridesUsed;
      state.activePetCount = petsUsed;
    }

    /* ---------------- M-18: Mutual Emote Sparkle Bursts ---------------- */
    function spawnSparkleBurst(x, z, kind) {
      state.burstCount++;
      var reduce = detectReduceMotion(SD, o);
      var calm = detectCalm(SD, o);
      if (reduce || calm) return;
      if (!T3 || !state.worldGroup || !burstGeo) return;
      var count = 8;
      var parts = [];
      if (burstInst) {
        for (var i = 0; i < count; i++) {
          var ang = (i / count) * Math.PI * 2;
          parts.push({
            vx: Math.cos(ang) * (1.5 + (i % 3) * 0.35),
            vy: 1.2 + (i % 2) * 0.65,
            vz: Math.sin(ang) * (1.5 + (i % 3) * 0.35),
            gold: (i % 2 === 0)
          });
        }
        state.bursts.push({ ox: x, oy: 1.55, oz: z, group: null, parts: parts, age: 0, dur: 0.9, kind: kind || "mutual" });
        return;
      }
      var grp = new T3.Group();
      grp.position.set(x, 1.55, z);
      for (var j = 0; j < count; j++) {
        var ang2 = (j / count) * Math.PI * 2;
        var m = new T3.Mesh(burstGeo, (j % 2 === 0) ? burstMatGold : burstMatIce);
        grp.add(m);
        parts.push({
          mesh: m,
          vx: Math.cos(ang2) * (1.5 + (j % 3) * 0.35),
          vy: 1.2 + (j % 2) * 0.65,
          vz: Math.sin(ang2) * (1.5 + (j % 3) * 0.35)
        });
      }
      state.worldGroup.add(grp);
      state.bursts.push({ group: grp, parts: parts, age: 0, dur: 0.9, kind: kind || "mutual" });
    }

    function stepBursts(dt) {
      if (!state.bursts.length) {
        if (burstInst && burstInst.count !== 0) burstInst.count = 0;
        return;
      }
      var instCount = 0;
      var colChanged = false;
      for (var i = state.bursts.length - 1; i >= 0; i--) {
        var b = state.bursts[i];
        b.age += dt;
        var u = b.age / b.dur;
        if (u >= 1) {
          if (b.group && b.group.parent) b.group.parent.remove(b.group);
          state.bursts.splice(i, 1);
          continue;
        }
        var sc = Math.max(0.05, 1 - u * 0.85);
        for (var j = 0; j < b.parts.length; j++) {
          var p = b.parts[j];
          var px = p.vx * b.age;
          var py = p.vy * b.age - 1.4 * b.age * b.age;
          var pz = p.vz * b.age;
          if (burstInst && !b.group) {
            if (instCount >= MAX_BURST_INST) continue;
            scratchDummy.position.set(b.ox + px, b.oy + py, b.oz + pz);
            scratchDummy.rotation.set(0, b.age * 4, 0);
            scratchDummy.scale.set(sc, sc, sc);
            scratchDummy.updateMatrix();
            burstInst.setMatrixAt(instCount, scratchDummy.matrix);
            burstInst.setColorAt(instCount, p.gold ? scratchColorGold : scratchColorIce);
            instCount++;
            colChanged = true;
          } else if (p.mesh) {
            p.mesh.position.set(px, py, pz);
            p.mesh.scale.set(sc, sc, sc);
            p.mesh.rotation.y += dt * 4;
          }
        }
      }
      if (burstInst) {
        burstInst.count = instCount;
        burstInst.visible = instCount > 0;
        if (burstInst.instanceMatrix) burstInst.instanceMatrix.needsUpdate = true;
        if (colChanged && burstInst.instanceColor) burstInst.instanceColor.needsUpdate = true;
      }
    }

    function maybeTriggerMutualBurst(slot, actionCode, peerName) {
      var tNow = nowFn();
      var outRec = state.outgoingEmote[slot];
      var inRec = state.incomingEmote[slot];
      if (!outRec || !inRec) return false;
      if (Math.abs(outRec.at - inRec.at) > MUTUAL_WINDOW_MS) return false;
      var lastBurst = state.mutualBurstAt[slot] || 0;
      if (tNow - lastBurst < MUTUAL_BURST_COOLDOWN_MS) return false;

      var remotes = visibleRemotes();
      var peer = null;
      for (var i = 0; i < remotes.length; i++) {
        if (remotes[i].slot === slot) { peer = remotes[i]; break; }
      }
      var lp = state.lastLocalPos || { x: 0, z: 0 };
      var pp = peer ? peerPose(peer) : lp;
      if (peer && Math.hypot(pp.x - lp.x, pp.z - lp.z) > MUTUAL_RANGE_DIST) return false;

      state.mutualBurstAt[slot] = tNow;
      delete state.outgoingEmote[slot];
      delete state.incomingEmote[slot];

      var mx = (lp.x + pp.x) * 0.5;
      var mz = (lp.z + pp.z) * 0.5;
      var isHighFive = actionCode === ACT.HIGH_FIVE || outRec.action === ACT.HIGH_FIVE || inRec.action === ACT.HIGH_FIVE;
      spawnSparkleBurst(mx, mz, isHighFive ? "high_five" : "wave");
      playSparkleSfx();
      var cleanName = peerName || (peer ? resolvePeerInfo(peer).name : "your friend");
      toast(isHighFive ? ("🙌 High-five with " + cleanName + "!") : ("👋 You and " + cleanName + " waved!"));
      return true;
    }

    function sendPeerEmote(actionCode, peer) {
      var target = peer || state.nearestPeer;
      if (!target) return { ok: false, reason: "no_peer" };
      var tNow = nowFn();
      if (tNow - state.emoteCooldownAt < EMOTE_COOLDOWN_MS) {
        return { ok: false, reason: "cooldown" };
      }
      state.emoteCooldownAt = tNow;
      var isHighFive = actionCode === ACT.HIGH_FIVE;
      if (town && typeof town.emote === "function") {
        try { town.emote(isHighFive ? "cheer" : "wave"); } catch (e) { /* ignore */ }
      }
      if (live && typeof live.sendAct === "function") {
        live.sendAct(actionCode, target.slot, 0);
      }
      if (live && typeof live.sendEmote === "function") {
        live.sendEmote(isHighFive ? 1 : 0);
      }
      state.outgoingEmote[target.slot] = { action: actionCode, at: tNow };
      var mutual = maybeTriggerMutualBurst(target.slot, actionCode, target.name);
      if (!mutual) {
        toast(isHighFive ? ("🙌 High-five sent to " + target.name + "!") : ("👋 Waved to " + target.name + "!"));
      }
      return { ok: true, action: isHighFive ? "high_five" : "wave", slot: target.slot, mutual: mutual };
    }

    function startFollowing(peer) {
      var target = peer || state.nearestPeer;
      if (!target) return false;
      state.followTarget = { slot: target.slot, uid: target.uid, name: target.name };
      state.lastFollowStepMs = 0;
      if (live && typeof live.sendAct === "function") {
        live.sendAct(ACT.FOLLOW, target.slot, 0);
      }
      toast("👣 Following " + target.name + " — move anytime to stop!");
      renderPeerBar(true);
      return true;
    }

    function stopFollowing(reason) {
      if (!state.followTarget) return false;
      var prev = state.followTarget;
      state.followTarget = null;
      if (live && typeof live.sendAct === "function") {
        live.sendAct(ACT.STOP_FOLLOW, prev.slot, 0);
      }
      if (reason && reason.indexOf("manual") === 0) {
        // Silent, instant breakaway without getting in the player's way.
      }
      renderPeerBar(true);
      return true;
    }

    function stepFollow(remotes, localPos) {
      if (!state.followTarget || !localPos) return;
      var peer = null;
      for (var i = 0; i < remotes.length; i++) {
        if (remotes[i].slot === state.followTarget.slot) { peer = remotes[i]; break; }
      }
      if (!peer) {
        stopFollowing("peer_left");
        return;
      }
      var pp = peerPose(peer);
      var dx = pp.x - localPos.x;
      var dz = pp.z - localPos.z;
      var dist = Math.hypot(dx, dz);
      if (dist > FOLLOW_MAX_DIST) {
        stopFollowing("too_far");
        return;
      }
      var tNow = nowFn();
      if (dist > FOLLOW_REPULSE_MIN && (tNow - state.lastFollowStepMs) >= FOLLOW_STEP_MS) {
        state.lastFollowStepMs = tNow;
        var ux = dx / dist;
        var uz = dz / dist;
        var goalX = pp.x - ux * FOLLOW_TRAIL_DIST;
        var goalZ = pp.z - uz * FOLLOW_TRAIL_DIST;
        if (town && typeof town.walkToPoint === "function") {
          town.walkToPoint(goalX, goalZ);
        }
      }
    }

    function renderPeerBar(force) {
      if (!peerBarEl || !doc) return;
      var p = state.nearestPeer;
      var fol = state.followTarget;
      var showPeer = p || fol;
      var isFollowingThis = !!(fol && (!p || fol.slot === p.slot));
      var key = showPeer ? (showPeer.slot + ":" + showPeer.name + ":" + (fol ? fol.slot : -1)) : "";
      if (!force && key === state.peerKey) return;
      state.peerKey = key;

      if (!showPeer) {
        peerBarEl.hidden = true;
        return;
      }
      peerBarEl.hidden = false;
      peerBarEl.innerHTML = "";

      var lbl = doc.createElement("span");
      lbl.className = "sd-social-label";
      lbl.textContent = isFollowingThis ? ("👣 With " + showPeer.name) : ("❄️ " + showPeer.name);
      peerBarEl.appendChild(lbl);

      if (p) {
        peerBarEl.appendChild(createBtn("is-wave", "👋 Wave", "Wave to " + p.name, function () {
          sendPeerEmote(ACT.WAVE, p);
        }));
        peerBarEl.appendChild(createBtn("is-five", "🙌 High-Five", "High-five " + p.name, function () {
          sendPeerEmote(ACT.HIGH_FIVE, p);
        }));
      }

      if (fol) {
        peerBarEl.appendChild(createBtn("is-follow is-active", "✋ Stop", "Stop following " + fol.name, function () {
          stopFollowing("button");
        }));
      } else if (p) {
        peerBarEl.appendChild(createBtn("is-follow", "👣 Follow", "Follow " + p.name, function () {
          startFollowing(p);
        }));
      }
    }

    /* ---------------- M-19: Neighbor Doorbell & Closed 8-Icon House Stickers ---------------- */
    function closeStickerTray() {
      state.stickerTrayOpen = false;
      if (trayWrapEl) {
        trayWrapEl.hidden = true;
        trayWrapEl.innerHTML = "";
      }
    }

    function openStickerTray(porch) {
      var target = porch || state.onPorch;
      if (!target || !target.house || !SD.Stickers) return false;
      state.stickerTrayOpen = true;
      if (!trayWrapEl || !doc) return true;
      trayWrapEl.hidden = false;
      trayWrapEl.innerHTML = "";

      var head = doc.createElement("div");
      head.className = "sd-social-tray-head";
      var title = doc.createElement("h3");
      title.className = "sd-social-tray-title";
      title.textContent = "✨ Leave a sticker for " + target.name;
      var cls = doc.createElement("button");
      cls.type = "button";
      cls.className = "sd-social-tray-close";
      cls.textContent = "×";
      cls.setAttribute("aria-label", "Close sticker tray");
      cls.style.minWidth = MIN_TAP + "px";
      cls.style.minHeight = MIN_TAP + "px";
      cls.addEventListener("click", closeStickerTray);
      head.appendChild(title);
      head.appendChild(cls);
      trayWrapEl.appendChild(head);

      var host = doc.createElement("div");
      if (typeof SD.Stickers.renderStickerTray === "function") {
        SD.Stickers.renderStickerTray(host, target.house, {
          readOnly: state.readOnly,
          onResult: function (res) {
            if (res && res.ok) {
              playSparkleSfx();
              showDoorbellCaption();
              if (live && typeof live.sendAct === "function") {
                live.sendAct(ACT.STICKER, target.lot, 0);
              }
              toast("✨ " + res.message);
            } else if (res && res.message) {
              toast(res.message);
            }
          }
        });
      }
      trayWrapEl.appendChild(host);
      return true;
    }

    function toggleStickerTray(porch) {
      if (state.stickerTrayOpen) {
        closeStickerTray();
        return false;
      }
      return openStickerTray(porch);
    }

    function ringDoorbell(porch) {
      var target = porch || state.onPorch;
      if (!target || !target.house) return { ok: false, reason: "no_porch" };
      var tNow = nowFn();
      var key = String(target.lot);
      var prev = state.doorbellCooldownByLot[key] || 0;
      if (tNow - prev < DOORBELL_COOLDOWN_MS) {
        return { ok: false, reason: "cooldown" };
      }
      state.doorbellCooldownByLot[key] = tNow;

      // Play porch jingle chime via SD.PorchAudio schema / SD.A.porchJingle / chime fallback
      var PA = SD.PorchAudio;
      var normalized = PA && typeof PA.normalizeJingle === "function"
        ? (PA.normalizeJingle(target.house.jingle) || DOORBELL_FALLBACK_JINGLE)
        : DOORBELL_FALLBACK_JINGLE;
      var playedAudio = false;
      if (audio && typeof audio.porchJingle === "function") {
        try {
          audio.porchJingle(normalized, 0.9);
          playedAudio = true;
        } catch (e) { /* fallback */ }
      }
      if (!playedAudio) playChime();
      showDoorbellCaption();

      if (live && typeof live.sendAct === "function") {
        live.sendAct(ACT.RING_BELL, target.lot, 0);
      }
      if (target.geom && target.geom.door) {
        spawnSparkleBurst(target.geom.door[0], target.geom.door[1], "doorbell");
      }
      toast("🔔 Ding-dong! You rang " + target.name + "'s doorbell!");
      return { ok: true, lot: target.lot, name: target.name, jingle: normalized };
    }

    function detectOccupiedNeighborPorch(localPos) {
      if (!localPos || !state.street || !Array.isArray(state.street.lots) || !SD.TownLayouts) return null;
      var layoutIdx = state.street.layout_idx || 0;
      var PA = SD.PorchAudio;
      var best = null, bestD = PORCH_ACTION_DIST;
      for (var i = 0; i < state.street.lots.length; i++) {
        var entry = state.street.lots[i];
        if (!entry || !entry.occupied || !entry.house || entry.house.is_mine) continue;
        var geom = SD.TownLayouts.getLot(layoutIdx, entry.lot);
        var onRect = PA && typeof PA.isPointOnPorch === "function" && PA.isPointOnPorch(localPos.x, localPos.z, {
          x: geom.x,
          z: geom.z,
          ry: geom.ry,
          porchRect: { x0: -3.2, x1: 3.2, z0: 1.8, z1: 6.0 }
        });
        var dDoor = Math.hypot(localPos.x - geom.door[0], localPos.z - geom.door[1]);
        var dEnt = Math.hypot(localPos.x - geom.ent[0], localPos.z - geom.ent[1]);
        var d = Math.min(dDoor, dEnt);
        if (onRect || d < bestD) {
          var score = onRect ? d * 0.5 : d;
          if (!best || score < best.score) {
            bestD = d;
            best = {
              lot: entry.lot,
              house: entry.house,
              geom: geom,
              name: sanitizeName(entry.house.owner_name, "Lot " + (entry.lot + 1)),
              score: score
            };
          }
        }
      }
      return best;
    }

    function renderPorchBar(force) {
      if (!porchBarEl || !doc) return;
      var p = state.onPorch;
      var key = p ? (p.lot + ":" + p.name + ":" + (state.stickerTrayOpen ? "1" : "0")) : "";
      if (!force && key === state.porchKey) return;
      state.porchKey = key;

      if (!p) {
        porchBarEl.hidden = true;
        if (state.stickerTrayOpen) closeStickerTray();
        return;
      }
      porchBarEl.hidden = false;
      porchBarEl.innerHTML = "";

      var lbl = doc.createElement("span");
      lbl.className = "sd-social-label";
      lbl.textContent = "🏡 " + p.name + "'s Porch";
      porchBarEl.appendChild(lbl);

      porchBarEl.appendChild(createBtn("is-bell", "🔔 Ring Doorbell", "Ring " + p.name + "'s doorbell", function () {
        ringDoorbell(p);
      }));
      porchBarEl.appendChild(createBtn("is-sticker", state.stickerTrayOpen ? "✨ Hide Stickers" : "✨ Leave Sticker", "Leave a sticker for " + p.name, function () {
        toggleStickerTray(p);
        renderPorchBar(true);
      }));
    }

    /* ---------------- M-39: Class Blizzard Co-op Street Event ---------------- */
    function clearBlizzardMeshes() {
      if (!state.blizzard) return;
      if (state.blizzard.starCoreInst && state.blizzard.starCoreInst.parent) {
        state.blizzard.starCoreInst.parent.remove(state.blizzard.starCoreInst);
      }
      if (state.blizzard.starHaloInst && state.blizzard.starHaloInst.parent) {
        state.blizzard.starHaloInst.parent.remove(state.blizzard.starHaloInst);
      }
      state.blizzard.starCoreInst = null;
      state.blizzard.starHaloInst = null;
      if (state.blizzard.starMeshes) {
        for (var i = 0; i < state.blizzard.starMeshes.length; i++) {
          var m = state.blizzard.starMeshes[i];
          if (m && m.parent) m.parent.remove(m);
        }
        state.blizzard.starMeshes.length = 0;
      }
    }

    function stopClassBlizzard() {
      clearBlizzardMeshes();
      state.blizzard = null;
      state.blizzardHudKey = "";
      state.blizzardCatchKey = "";
      if (blizzardHudEl) blizzardHudEl.hidden = true;
      if (blizzardCatchEl) blizzardCatchEl.hidden = true;
    }

    function startClassBlizzard(evOpts) {
      var SE = SD.StreetEvents;
      if (!SE || typeof SE.evaluateClassBlizzard !== "function" || typeof SE.createClassBlizzardState !== "function") {
        return false;
      }
      stopClassBlizzard();
      var calm = detectCalm(SD, o);
      var evIn = evOpts || {};
      var nowS = evIn.serverNowS != null ? Number(evIn.serverNowS) : (nowFn() / 1000);
      var residents = (state.street && state.street.occupied_lots) ? state.street.occupied_lots : 4;
      var ev = {
        k: "class_blizzard",
        id: evIn.id != null ? evIn.id : Math.max(1, Math.floor(nowS) & 0xffff),
        seed: evIn.seed != null ? evIn.seed : ((Math.floor(nowS) ^ 0x51a7) >>> 0),
        t0: evIn.t0 != null ? Number(evIn.t0) : nowS,
        dur: evIn.dur != null ? Number(evIn.dur) : (calm ? SE.CLASS_BLIZZARD_CALM_DUR_S : SE.CLASS_BLIZZARD_DUR_S),
        arg: evIn.arg != null ? Number(evIn.arg) : 0
      };
      var bzState = SE.createClassBlizzardState(ev, { residentCount: residents, calmMode: calm });
      var starMeshes = [];
      var starCoreInst = null;
      var starHaloInst = null;
      if (T3 && state.worldGroup && starGeo) {
        var count = SE.CLASS_BLIZZARD_STAR_COUNT || 18;
        if (useInstancing) {
          starCoreInst = new T3.InstancedMesh(starGeo, starMat, count);
          starCoreInst.name = "sdBlizzardStarsCoreInst";
          starCoreInst.count = 0;
          starCoreInst.castShadow = false;
          starCoreInst.receiveShadow = false;
          starCoreInst.frustumCulled = false;
          starHaloInst = new T3.InstancedMesh(ringGeo, ringMat, count);
          starHaloInst.name = "sdBlizzardStarsHaloInst";
          starHaloInst.count = 0;
          starHaloInst.castShadow = false;
          starHaloInst.receiveShadow = false;
          starHaloInst.frustumCulled = false;
          state.worldGroup.add(starCoreInst);
          state.worldGroup.add(starHaloInst);
        } else {
          for (var i = 0; i < count; i++) {
            var sg = new T3.Group();
            var core = new T3.Mesh(starGeo, starMat);
            sg.add(core);
            var halo = new T3.Mesh(ringGeo, ringMat);
            halo.rotation.x = Math.PI * 0.5;
            sg.add(halo);
            sg.visible = false;
            state.worldGroup.add(sg);
            starMeshes.push(sg);
          }
        }
      }
      state.blizzard = {
        ev: ev,
        state: bzState,
        evalState: null,
        starMeshes: starMeshes,
        starCoreInst: starCoreInst,
        starHaloInst: starHaloInst,
        loopAiAt: nowFn() + 2600,
        nearestStar: null
      };
      playChime();
      toast("❄️ Class Blizzard! Catch snow-stars together to light the Neighborhood Tree!");
      stepBlizzard(0, state.lastLocalPos, nowS);
      return true;
    }

    function catchStar(starIndex, fromPeer) {
      var bz = state.blizzard;
      var SE = SD.StreetEvents;
      if (!bz || !SE || typeof SE.catchBlizzardStar !== "function") return { ok: false };
      var res = SE.catchBlizzardStar(bz.state, starIndex, { serverNowS: nowFn() / 1000 });
      if (!res.ok) return res;
      if (!fromPeer) {
        playSparkleSfx();
        if (live && typeof live.sendAct === "function") {
          live.sendAct(ACT.JOIN_EVENT, starIndex & 0xff, 1);
        }
      }
      if (bz.evalState && bz.evalState.stars && bz.evalState.stars[starIndex]) {
        var st = bz.evalState.stars[starIndex];
        spawnSparkleBurst(st.x, st.z, "star");
      }
      if (res.celebrated) {
        // Celebrate at the Neighborhood Tree!
        if (typeof o.onTreeCelebrate === "function") {
          o.onTreeCelebrate(bz.state.goal);
        }
        if (town && typeof town.applyLiveEvent === "function") {
          town.applyLiveEvent({ kind: "tree_lighting", arg: bz.state.goal });
          town.applyLiveEvent({ kind: "goal_fireworks", arg: bz.state.goal });
        }
        toast("🎄 Class Blizzard Goal! The Neighborhood Tree is glowing!");
      } else if (!fromPeer) {
        toast("⭐ Caught a snow-star! (" + res.caught + "/" + res.goal + ")");
      }
      renderBlizzardHud(true);
      return res;
    }

    function renderBlizzardHud(force) {
      var bz = state.blizzard;
      if (blizzardHudEl && doc) {
        if (!bz) {
          blizzardHudEl.hidden = true;
        } else {
          var caught = bz.state.caught;
          var goal = bz.state.goal;
          var done = caught >= goal;
          var rem = bz.evalState ? Math.ceil(bz.evalState.remainingS) : 0;
          var key = caught + "/" + goal + ":" + done + ":" + rem;
          if (force || key !== state.blizzardHudKey) {
            state.blizzardHudKey = key;
            blizzardHudEl.hidden = false;
            blizzardHudEl.className = "sd-blizzard-hud" + (done ? " is-complete" : "");
            blizzardHudEl.innerHTML = "";
            var txt = doc.createElement("span");
            txt.className = "sd-blizzard-text";
            txt.textContent = done
              ? ("🎄 Tree Celebration! " + caught + "/" + goal + " ⭐")
              : ("❄️ Class Blizzard: " + caught + "/" + goal + " ⭐");
            var track = doc.createElement("div");
            track.className = "sd-blizzard-track";
            var fill = doc.createElement("div");
            fill.className = "sd-blizzard-fill";
            fill.style.width = Math.round(Math.min(1, caught / Math.max(1, goal)) * 100) + "%";
            track.appendChild(fill);
            blizzardHudEl.appendChild(txt);
            blizzardHudEl.appendChild(track);
          }
        }
      }
      if (blizzardCatchEl && doc) {
        var ns = bz && !bz.state.celebrated ? bz.nearestStar : null;
        var cKey = ns ? String(ns.index) : "";
        if (force || cKey !== state.blizzardCatchKey) {
          state.blizzardCatchKey = cKey;
          if (!ns) {
            blizzardCatchEl.hidden = true;
          } else {
            blizzardCatchEl.hidden = false;
            blizzardCatchEl.innerHTML = "";
            blizzardCatchEl.appendChild(createBtn("is-star", "⭐ Catch Snow-Star", "Catch nearby snow-star", function () {
              catchStar(ns.index, false);
            }));
          }
        }
      }
    }

    function stepBlizzard(dt, localPos, serverNowOverride) {
      var bz = state.blizzard;
      var SE = SD.StreetEvents;
      if (!bz || !SE) return;
      var nowS = serverNowOverride != null ? serverNowOverride : (nowFn() / 1000);
      var layoutIdx = state.street ? (state.street.layout_idx || 0) : 0;
      var calm = detectCalm(SD, o);
      var reduce = detectReduceMotion(SD, o);
      var evalSt = SE.evaluateClassBlizzard(bz.ev, nowS, {
        layoutIdx: layoutIdx,
        calmMode: calm,
        sharedCaught: bz.state.caught
      });
      bz.evalState = evalSt;
      if (evalSt.phase === "ended") {
        stopClassBlizzard();
        return;
      }

      var nearest = null;
      var nearestD = STAR_TAP_DIST;
      var instCount = 0;
      var spinY = (reduce || calm) ? 0 : (state.time * 2.2);
      for (var i = 0; i < evalSt.stars.length; i++) {
        var st = evalSt.stars[i];
        var already = !!bz.state.caughtIndices[String(st.index)];
        var vis = st.active && !already && !bz.state.celebrated;
        if (bz.starCoreInst && bz.starHaloInst) {
          if (vis && instCount < bz.starCoreInst.instanceMatrix.count) {
            var bobI = (reduce || calm) ? 0 : Math.sin(state.time * 3.4 + i) * 0.22;
            scratchDummy.position.set(st.x, st.y + bobI, st.z);
            scratchDummy.rotation.set(0, spinY, 0);
            scratchDummy.scale.set(1, 1, 1);
            scratchDummy.updateMatrix();
            bz.starCoreInst.setMatrixAt(instCount, scratchDummy.matrix);
            scratchDummy.rotation.set(Math.PI * 0.5, 0, spinY);
            scratchDummy.updateMatrix();
            bz.starHaloInst.setMatrixAt(instCount, scratchDummy.matrix);
            instCount++;
          }
        } else {
          var mesh = bz.starMeshes[i];
          if (mesh) {
            mesh.visible = vis;
            if (vis) {
              var bob = (reduce || calm) ? 0 : Math.sin(state.time * 3.4 + i) * 0.22;
              mesh.position.set(st.x, st.y + bob, st.z);
              if (!reduce && !calm) mesh.rotation.y += dt * 2.2;
            }
          }
        }
        if (vis && localPos) {
          var d = Math.hypot(localPos.x - st.x, localPos.z - st.z);
          if (d <= STAR_CATCH_DIST) {
            catchStar(st.index, false);
          } else if (d < nearestD) {
            nearestD = d;
            nearest = st;
          }
        }
      }
      if (bz.starCoreInst && bz.starHaloInst) {
        bz.starCoreInst.count = instCount;
        bz.starHaloInst.count = instCount;
        bz.starCoreInst.visible = instCount > 0;
        bz.starHaloInst.visible = instCount > 0;
        if (bz.starCoreInst.instanceMatrix) bz.starCoreInst.instanceMatrix.needsUpdate = true;
        if (bz.starHaloInst.instanceMatrix) bz.starHaloInst.instanceMatrix.needsUpdate = true;
      }
      bz.nearestStar = nearest;

      // In loopback preview, let classmates gently help fill the co-op meter!
      var tNow = nowFn();
      if (state.loop && !bz.state.celebrated && tNow >= bz.loopAiAt) {
        bz.loopAiAt = tNow + 3600;
        for (var j = 0; j < evalSt.stars.length; j++) {
          var s2 = evalSt.stars[j];
          if (s2.active && !bz.state.caughtIndices[String(s2.index)]) {
            catchStar(s2.index, true);
            break;
          }
        }
      }

      renderBlizzardHud(false);
    }

    /* ---------------- Live Network Event Bindings ---------------- */
    if (live && typeof live.on === "function") {
      var onAct = function (msg) {
        if (!state.mounted || !msg) return;
        var act = Number(msg.action) || 0;
        if (act === ACT.WAVE || act === ACT.HIGH_FIVE) {
          state.incomingEmote[msg.slot] = { action: act, at: nowFn() };
          maybeTriggerMutualBurst(msg.slot, act);
        } else if (act === ACT.RING_BELL) {
          // Gentle toast when a neighbor rings our own porch doorbell
          var myLot = state.street && Array.isArray(state.street.lots)
            ? state.street.lots.find(function (l) { return l && l.occupied && l.house && l.house.is_mine; })
            : null;
          if (myLot && Number(msg.target) === Number(myLot.lot)) {
            playChime();
            showDoorbellCaption();
            toast("🔔 Ding-dong! A neighbor rang your doorbell!");
          }
        } else if (act === ACT.STICKER) {
          var myStickerLot = state.street && Array.isArray(state.street.lots)
            ? state.street.lots.find(function (l) { return l && l.occupied && l.house && l.house.is_mine; })
            : null;
          if (myStickerLot && Number(msg.target) === Number(myStickerLot.lot)) {
            playSparkleSfx();
            showDoorbellCaption();
            toast("✨ A neighbor left a sticker on your porch!");
          }
        } else if (act === ACT.JOIN_EVENT && state.blizzard && Number(msg.arg) === 1) {
          catchStar(Number(msg.target) || 0, true);
        }
      };
      var onEmote = function (msg) {
        if (!state.mounted || !msg) return;
        if (msg.emote === 0 || msg.emote === 1) {
          state.incomingEmote[msg.slot] = { action: msg.emote === 1 ? ACT.HIGH_FIVE : ACT.WAVE, at: nowFn() };
          maybeTriggerMutualBurst(msg.slot, msg.emote === 1 ? ACT.HIGH_FIVE : ACT.WAVE);
        }
      };
      var onLeave = function (msg) {
        if (!state.mounted || !msg) return;
        if (state.followTarget && state.followTarget.slot === msg.slot) {
          stopFollowing("peer_left");
        }
        var rec = state.propsBySlot.get(msg.slot);
        if (rec) {
          disposeSlotProps(rec);
          state.propsBySlot.delete(msg.slot);
        }
      };
      var onEvent = function (ev) {
        if (!state.mounted || !ev) return;
        var SE = SD.StreetEvents;
        var kind = ev.kind || (SE && SE.KIND_NAMES && SE.KIND_NAMES[ev.k]) || ev.k;
        if (kind === "class_blizzard") {
          startClassBlizzard(ev);
        } else if (kind === "eyes_up" || kind === "go_home") {
          if (state.followTarget) stopFollowing("teacher_mod");
        }
      };
      live.on("act", onAct);
      live.on("emote", onEmote);
      live.on("leave", onLeave);
      live.on("event", onEvent);
      if (typeof live.off === "function") {
        state.liveUnsubs.push(function () {
          live.off("act", onAct);
          live.off("emote", onEmote);
          live.off("leave", onLeave);
          live.off("event", onEvent);
        });
      }
    }

    /* ---------------- Main Update Loop ---------------- */
    function update(dt, localPos) {
      if (!state.mounted) return;
      var stepDt = (isFinite(dt) && dt > 0) ? Math.min(dt, 0.25) : 0;
      state.time += stepDt;
      if (localPos && isFinite(localPos.x) && isFinite(localPos.z)) {
        state.lastLocalPos = { x: localPos.x, z: localPos.z, yaw: localPos.yaw || 0 };
      }

      if (rootEl) {
        rootEl.dataset.reduceMotion = detectReduceMotion(SD, o) ? "1" : "0";
      }

      // Q-02: Batch static sdNeighborhood sub-meshes & remote classmate capsules; keep Neighborhood Tree bulbs live-synced
      var tNowCheck = nowFn();
      if (!state.nbhdBatch || tNowCheck >= state.nbhdCheckAt) {
        state.nbhdCheckAt = tNowCheck + 350;
        ensureNbhdBatch();
      } else {
        syncTreeBulbColors();
      }
      if (tNowCheck >= state.capCheckAt) {
        state.capCheckAt = tNowCheck + 350;
        discoverCapsuleBatches();
      }

      var remotes = visibleRemotes();
      syncRemoteProps(remotes, state.lastLocalPos);
      stepBursts(stepDt);

      var modalOpen = hasBlockingModal(doc);
      if (modalOpen) {
        if (porchBarEl) porchBarEl.hidden = true;
        if (peerBarEl) peerBarEl.hidden = true;
        if (blizzardCatchEl) blizzardCatchEl.hidden = true;
        return;
      }

      // M-19: Occupied neighbor porch detection
      state.onPorch = detectOccupiedNeighborPorch(state.lastLocalPos);
      renderPorchBar(false);

      // M-18: Nearby classmate (< 4.5u) detection
      var bestPeer = null, bestPeerD = NEARBY_CLASSMATE_DIST;
      if (state.lastLocalPos) {
        for (var i = 0; i < remotes.length; i++) {
          var r = remotes[i];
          var pp = peerPose(r);
          var d = Math.hypot(pp.x - state.lastLocalPos.x, pp.z - state.lastLocalPos.z);
          if (d < bestPeerD) {
            bestPeerD = d;
            var info = resolvePeerInfo(r);
            bestPeer = { slot: r.slot, uid: r.uid, name: info.name, x: pp.x, z: pp.z, dist: d };
          }
        }
      }
      state.nearestPeer = bestPeer;
      stepFollow(remotes, state.lastLocalPos);
      renderPeerBar(false);

      // M-39: Class Blizzard tick
      if (state.blizzard) {
        stepBlizzard(stepDt, state.lastLocalPos);
      }
    }

    function setStreet(street) {
      state.street = street || null;
      state.onPorch = null;
      state.nbhdCheckAt = 0;
      closeStickerTray();
      renderPorchBar(true);
    }

    function setPeople(peopleById) {
      if (peopleById && typeof peopleById === "object") {
        state.peopleById = peopleById;
      }
    }

    function teardown() {
      state.mounted = false;
      stopFollowing("unmount");
      stopClassBlizzard();
      closeStickerTray();
      disposeNbhdBatch();
      disposeAllCapsuleBatches();

      for (var i = 0; i < state.liveUnsubs.length; i++) {
        try { state.liveUnsubs[i](); } catch (e) { /* ignore */ }
      }
      state.liveUnsubs.length = 0;

      for (var j = 0; j < state.domUnsubs.length; j++) {
        try { state.domUnsubs[j](); } catch (e) { /* ignore */ }
      }
      state.domUnsubs.length = 0;

      state.propsBySlot.forEach(function (rec) { disposeSlotProps(rec); });
      state.propsBySlot.clear();
      if (state.propPool) {
        try { state.propPool.dispose(); } catch (e) { /* ignore */ }
        state.propPool = null;
      }

      for (var b = 0; b < state.bursts.length; b++) {
        if (state.bursts[b].group && state.bursts[b].group.parent) {
          state.bursts[b].group.parent.remove(state.bursts[b].group);
        }
      }
      state.bursts.length = 0;

      if (burstInst && burstInst.parent) burstInst.parent.remove(burstInst);
      if (petShadowInst && petShadowInst.parent) petShadowInst.parent.remove(petShadowInst);
      burstInst = petShadowInst = null;

      if (state.worldGroup && state.worldGroup.parent) {
        state.worldGroup.parent.remove(state.worldGroup);
      }
      state.worldGroup = null;

      [starGeo, starMat, ringGeo, ringMat, burstGeo, burstMatGold, burstMatIce, burstMatInst, socialVMat, petShadowGeo, petShadowMat].forEach(function (res) {
        if (res && typeof res.dispose === "function") {
          try { res.dispose(); } catch (e) { /* ignore */ }
        }
      });
      starGeo = starMat = ringGeo = ringMat = burstGeo = burstMatGold = burstMatIce = burstMatInst = socialVMat = petShadowGeo = petShadowMat = null;

      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      rootEl = stackEl = trayWrapEl = porchBarEl = peerBarEl = blizzardCatchEl = blizzardHudEl = null;
    }

    active = {
      update: update,
      setStreet: setStreet,
      setPeople: setPeople,
      ringDoorbell: ringDoorbell,
      openStickerTray: openStickerTray,
      closeStickerTray: closeStickerTray,
      toggleStickerTray: toggleStickerTray,
      waveToPeer: function (peer) { return sendPeerEmote(ACT.WAVE, peer); },
      highFivePeer: function (peer) { return sendPeerEmote(ACT.HIGH_FIVE, peer); },
      followPeer: startFollowing,
      stopFollowing: stopFollowing,
      notifyManualMove: function () { return stopFollowing("manual"); },
      startClassBlizzard: startClassBlizzard,
      stopClassBlizzard: stopClassBlizzard,
      catchBlizzardStar: function (idx) { return catchStar(idx, false); },
      hasActivePorchBar: function () { return !!(state.mounted && state.onPorch); },
      getState: function () {
        return {
          mounted: state.mounted,
          activeRides: state.activeRideCount,
          activePets: state.activePetCount,
          budget: state.lastBudget,
          propPoolStats: state.propPool ? state.propPool.stats() : null,
          onPorch: state.onPorch ? { lot: state.onPorch.lot, name: state.onPorch.name } : null,
          stickerTrayOpen: state.stickerTrayOpen,
          nearestPeer: state.nearestPeer ? { slot: state.nearestPeer.slot, name: state.nearestPeer.name, dist: state.nearestPeer.dist } : null,
          followTarget: state.followTarget ? { slot: state.followTarget.slot, name: state.followTarget.name } : null,
          burstCount: state.burstCount,
          nbhdBatch: state.nbhdStats,
          capsuleBatchedCount: state.capBatches.size,
          blizzard: state.blizzard ? {
            active: true,
            caught: state.blizzard.state.caught,
            goal: state.blizzard.state.goal,
            celebrated: state.blizzard.state.celebrated
          } : { active: false, caught: 0, goal: 0, celebrated: false }
        };
      },
      unmount: teardown
    };

    if (typeof window !== "undefined") {
      window.SD_SOCIAL_TEST = active;
    }

    return active;
  }

  function unmount() {
    if (active) {
      var prev = active;
      active = null;
      prev.unmount();
    }
    if (typeof window !== "undefined" && window.SD_SOCIAL_TEST) {
      try { delete window.SD_SOCIAL_TEST; } catch (e) { window.SD_SOCIAL_TEST = undefined; }
    }
  }

  var api = {
    ACT: ACT,
    NEARBY_CLASSMATE_DIST: NEARBY_CLASSMATE_DIST,
    PORCH_ACTION_DIST: PORCH_ACTION_DIST,
    DOORBELL_FALLBACK_JINGLE: DOORBELL_FALLBACK_JINGLE,
    mount: mount,
    unmount: unmount,
    update: function (dt, lp) { if (active) active.update(dt, lp); },
    getState: function () { return active ? active.getState() : { mounted: false }; }
  };

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.SocialTown = api;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.SocialTown = api;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
