/* Snow Day core: Art-Kit runtime bridge (M4 — ?kit=1 live Pixar 3D upgrade).
 * Classic script (IIFE on window.SD.KitBridge, no ES modules/bundler).
 * Strictly gated behind SD.Kit && SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1").
 * When disabled: ZERO fetches, ZERO mesh swaps, ZERO change to pilot behavior.
 *
 * Bridges:
 *   - Auto-loads assets/kit/ (manifest + palette) and preloads clips_core, clips_emote, clips_game.
 *   - Upgrades SD.Kid.Kid instances in place (Title, Closet, Town, Mini-games) while keeping
 *     the entire procedural rig hierarchy (root, body, torso, head, arms, legs, hands, elbowP,
 *     shadow, anchors, rideG) live and matrix-synced for all 9 mini-games.
 *   - Upgrades Town houses (merged 1-draw sculpted cottages), pine trees (InstancedMesh LOD0/LOD1),
 *     and cozy snowman/lantern accents while preserving collisions, yards, fences, and fallback.
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var Kit = SD.Kit;
  var Bridge = SD.KitBridge = SD.KitBridge || {};

  var CLIP_PACKS = ["clips_core", "clips_emote", "clips_game"];
  var HAIR_MAP = {
    short: "hair_crop", buzz: "hair_crop", fade: "hair_crop", sidepart: "hair_crop",
    crew: "hair_crop", undercut: "hair_crop", pomp: "hair_crop",
    spiky: "hair_sweep", fluffy: "hair_sweep", shaggy: "hair_sweep",
    curly: "hair_curls", afro: "hair_curls", curls: "hair_curls",
    long: "hair_waves", wavy: "hair_waves", bob: "hair_waves", halfup: "hair_waves",
    ponytail: "hair_puffs", buns: "hair_puffs", puffs: "hair_puffs", spacebuns: "hair_puffs",
    braids: "hair_braids", locs: "hair_braids", cornrows: "hair_braids"
  };
  var EAR_HATS = { earmuffs: 1, headphones: 1, kitty_ears: 1 };
  var JACKET_MAP = {
    puffer: "coat_puffer",
    vest: "coat_puffer",
    sweater: "coat_puffer",
    snowflake_sweater: "coat_puffer",
    candy_coat: "coat_puffer",
    parka: "coat_parka",
    hoodie: "coat_parka",
    cape: "coat_parka",
    santa_coat: "coat_parka",
    elf_tunic: "coat_parka",
    gingerbread: "coat_parka",
    star_cloak: "coat_parka",
    aurora_cape: "coat_parka",
    sporty: "coat_varsity",
    block: "coat_varsity",
    varsity: "coat_varsity"
  };
  var HAT_MAP = {
    beanie: "hat_beanie",
    beanie_muffs: "hat_beanie",
    ushanka: "hat_trapper",
    trapper: "hat_trapper",
    bear: "hat_trapper",
    crown: "hat_crown",
    icecrown: "hat_crown",
    aurora_crown: "hat_crown",
    halo: "hat_crown",
    santa: "hat_santa",
    elf: "hat_santa",
    wizard: "hat_santa",
    tophat: "hat_wool",
    cat: "hat_wool",
    antlers: "hat_wool"
  };
  var EYE_ITEMS = {
    glasses: 1,
    shades: 1,
    starglasses: 1,
    goggles: 1,
    monocle: 1
  };
  var EXPR_MAP = {
    open: "surprised",
    o: "surprised",
    frown: "sad",
    sad: "sad",
    worried: "worried",
    thinking: "thinking",
    determined: "determined",
    happy: "happy",
    laugh: "laugh",
    smile: "smile",
    surprised: "surprised",
    neutral: "neutral"
  };
  var ACT_CLIP = {
    cheer: "cheer",
    wave: "wave",
    throw: "throw",
    sad: "sad",
    oops: "face_wrong",
    hop: "jump",
    backflip: "jump",
    clap: "cheer",
    thumbsup: "point",
    dance: "cheer",
    juggle: "wave",
    waddle: "walk",
    robot: "point",
    frostcomet: "cheer"
  };

  Bridge.ready = false;
  Bridge.failed = false;
  Bridge.clipsReady = false;
  Bridge._promise = null;
  Bridge._houseGeoCache = {};
  Bridge._stats = { kids: 0, houses: 0, trees: 0, props: 0 };

  function isOn() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  function hexStr(n) {
    if (typeof n === "string") return n;
    var s = ((n || 0) & 0xffffff).toString(16);
    while (s.length < 6) s = "0" + s;
    return "#" + s;
  }

  function liftHex(n, factor) {
    var r = Math.min(255, Math.round(((n >> 16) & 255) * factor + 28));
    var g = Math.min(255, Math.round(((n >> 8) & 255) * factor + 24));
    var b = Math.min(255, Math.round((n & 255) * factor + 22));
    return hexStr((r << 16) | (g << 8) | b);
  }

  function hslHex(h, s, l) {
    var T = global.THREE;
    if (!T) return "#c9554a";
    return hexStr(new T.Color().setHSL(((h % 1) + 1) % 1, s, l).getHex());
  }

  function bandForGrade(grade) {
    var g = grade == null ? 3 : +grade;
    if (g <= 1) return "k1";
    if (g <= 3) return "g23";
    return "g45";
  }

  /* Match procedural SD.Kid stature cleanly (g23 kit = 1.80u vs SD.Kid g3 ≈ 2.79u). */
  function scaleForKid(kid, band) {
    var C = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.contract;
    var b = C && C.bands && C.bands[band];
    var kitHead = (b && b.head_pivot) ? b.head_pivot : 1.405;
    var kidHead = (kid && kid._headY) ? kid._headY : 2.33;
    var s = kidHead / kitHead;
    if (!isFinite(s) || s < 0.8 || s > 2.4) return 1.55;
    return s;
  }

  function mapLook(look, lod) {
    var L = (SD.Kid && SD.Kid.LOOK) || {};
    var l = look || {};
    var P = (SD.Kit && SD.Kit.palette) || null;
    var skinIdx = l.skin | 0;
    var hairIdx = l.hair | 0;
    var eyeIdx = l.eyes | 0;

    var skinHex = (P && P.skin_tones && P.skin_tones[skinIdx] && P.skin_tones[skinIdx].skin) ||
      hexStr((L.skins && L.skins[skinIdx]) || 0xe9b98e);
    var skinWarmHex = (P && P.skin_tones && P.skin_tones[skinIdx] && P.skin_tones[skinIdx].skin_warm) || null;

    var procHair = (L.hairColors && L.hairColors[hairIdx]);
    var palHairEntry = (P && P.hair_colours && P.hair_colours[hairIdx]) || null;
    var usePalHair = palHairEntry && hairIdx <= 6;
    var hairHex = usePalHair ? palHairEntry.hair : hexStr(procHair != null ? procHair : 0x3d2717);
    var hairLightHex = usePalHair ? palHairEntry.hair_light : liftHex(procHair != null ? procHair : 0x3d2717, 1.24);

    var eyeHex = (P && P.eye_colours && P.eye_colours[eyeIdx]) ||
      hexStr((L.eyeColors && L.eyeColors[eyeIdx]) || 0x5a3620);

    var jacketHex = hexStr((L.jackets && L.jackets[l.jacket | 0]) || 0xd93a48);
    var shirtHex = hexStr((L.shirts && L.shirts[l.shirt | 0]) || 0xffffff);
    var pantsHex = hexStr((L.pants && L.pants[l.pants | 0]) || 0x2c3f8f);
    var bootHex = hexStr((L.boots && L.boots[l.boots | 0]) || 0x6b4a32);
    var mitHex = hexStr((L.mittens && L.mittens[l.mittens | 0]) || 0xd93a48);

    var jacketStyle = l.jacketStyle || "puffer";
    var hatName = l.hat || "none";
    var backpackName = l.backpack || "none";
    var faceItem = l.faceItem || "none";
    var A = (SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets) || null;
    function pickAsset(id, fallback) {
      if (!A) return id;
      if (id && A[id]) return id;
      return fallback && A[fallback] ? fallback : id;
    }

    var coatId = pickAsset(JACKET_MAP[jacketStyle] || "coat_puffer", "coat_puffer");
    var wear = {
      hair: HAIR_MAP[l.hairStyle] || "hair_crop",
      torso: coatId,
      legs: "legs_snowpants",
      feet: "boots_snow",
      hands: "mitts_wool",
      neck: (l.scarf && l.scarf !== "none") ? "scarf_knit" : null
    };
    if (hatName && hatName !== "none") {
      if (hatName === "beanie_muffs") {
        wear.head_top = pickAsset("hat_beanie", "hat_wool");
        wear.ears = "ear_phones";
      } else if (EAR_HATS[hatName]) {
        wear.ears = "ear_phones";
      } else {
        wear.head_top = pickAsset(HAT_MAP[hatName] || "hat_wool", "hat_wool");
      }
    }
    if (backpackName && backpackName !== "none") {
      var packId = pickAsset("pack_rucksack", null);
      if (packId) wear.back = packId;
    }
    if (faceItem && EYE_ITEMS[faceItem]) {
      var devId = pickAsset("dev_glasses", null);
      if (devId) wear.eyes = devId;
    }

    var mainCol = jacketHex;
    var trimCol = shirtHex;
    var hatCol = hatName === "beanie" || hatName === "beanie_muffs" ? shirtHex : jacketHex;
    var hat2Col = "#FFF0D8";
    var accentCol = shirtHex;
    var metalCol = "#B8C4D6";
    var fluffCol = "#FFF3E4";

    if (jacketStyle === "santa_coat") {
      mainCol = "#C1443F"; trimCol = "#2D3556"; metalCol = "#F2C14E";
    } else if (jacketStyle === "elf_tunic") {
      mainCol = "#2A7B52"; trimCol = "#D94448"; metalCol = "#F2C14E";
    } else if (jacketStyle === "gingerbread") {
      mainCol = "#A8693E"; trimCol = "#FFF0D8";
    } else if (jacketStyle === "star_cloak" || jacketStyle === "aurora_cape") {
      mainCol = "#2B468C"; trimCol = jacketStyle === "aurora_cape" ? "#5DF2B4" : "#FFC54D";
    }

    if (hatName === "crown" || hatName === "halo") {
      hatCol = "#F4BE3D"; hat2Col = "#FFF2D6";
    } else if (hatName === "icecrown") {
      hatCol = "#8CE0FF"; hat2Col = "#EEF7FF";
    } else if (hatName === "aurora_crown") {
      hatCol = "#A78BFA"; hat2Col = "#5DF2B4";
    } else if (hatName === "santa") {
      hatCol = "#C93B42";
    } else if (hatName === "elf") {
      hatCol = "#2E8B57";
    } else if (hatName === "wizard") {
      hatCol = "#3B55B5";
    }

    if (faceItem === "starglasses") {
      metalCol = "#F4BE3D";
    } else if (faceItem === "shades") {
      metalCol = "#2D3556";
    }

    var palette = {
      skin: skinHex,
      hair: hairHex,
      hair_light: hairLightHex,
      eye: eyeHex,
      main: mainCol,
      trim: trimCol,
      legs: pantsHex,
      boot: bootHex,
      mitten: mitHex,
      hat: hatCol,
      hat2: hat2Col,
      accent: accentCol,
      fluff: fluffCol,
      metal: metalCol
    };
    if (skinWarmHex) palette.skin_warm = skinWarmHex;

    return {
      band: bandForGrade(l.grade),
      lod: lod != null ? lod : 0,
      wear: wear,
      palette: palette,
      face: {},
      noFallback: true
    };
  }

  Bridge.mapLook = mapLook;
  Bridge.bandForGrade = bandForGrade;

  Bridge.ensureReady = function () {
    if (!isOn()) return Promise.resolve(false);
    if (Bridge.ready) return Promise.resolve(true);
    if (Bridge._promise) return Bridge._promise;
    Bridge._promise = SD.Kit.load("assets/kit/").then(function () {
      Bridge.ready = true;
      Bridge.failed = false;
      // Preload all 3 clip packs in parallel (failures degrade gracefully to static Pixar pose)
      return Promise.all(CLIP_PACKS.map(function (p) {
        return SD.Kit.loadClips(p).catch(function () { return null; });
      })).then(function () {
        Bridge.clipsReady = !!(SD.Kit.clips && SD.Kit.clips.idle);
        return true;
      });
    }).catch(function (err) {
      Bridge.failed = true;
      Bridge._promise = null;
      if (SD.Kit && SD.Kit._warnOnce) SD.Kit._warnOnce("bridge:boot", "KitBridge failed; keeping procedural SD.Kid", err);
      return false;
    });
    return Bridge._promise;
  };

  /* Hide ONLY procedural visual body/clothing meshes, leaving game-attached props on hands/anchors visible. */
  function setProceduralVisible(kid, vis) {
    if (!kid) return;
    var single = [
      kid.torsoM, kid.headM, kid.faceM, kid.hairM, kid.hatM,
      kid.specHeadM, kid.googlyM, kid.specTorsoM, kid.tailM,
      kid.pomM, kid.scarfM, kid.backM, kid.specBackM, kid.farM
    ];
    for (var i = 0; i < single.length; i++) {
      if (single[i]) single[i].visible = vis;
    }
    var lists = [kid.legM, kid.shinM, kid.armM, kid.foreM];
    for (var j = 0; j < lists.length; j++) {
      var arr = lists[j];
      if (!arr) continue;
      for (var k = 0; k < arr.length; k++) if (arr[k]) arr[k].visible = vis;
    }
  }

  function lookKey(look, lod) {
    var l = look || {};
    return [
      bandForGrade(l.grade), lod | 0,
      l.skin | 0, l.hair | 0, l.eyes | 0, l.hairStyle || "",
      l.shirt | 0, l.jacket | 0, l.jacketStyle || "puffer",
      l.pants | 0, l.boots | 0, l.mittens | 0,
      l.hat || "none", l.scarf || "none",
      l.backpack || "none", l.faceItem || "none"
    ].join("|");
  }

  Bridge.lookKey = lookKey;

  function desiredClip(kid) {
    if (!SD.Kit || !SD.Kit.clips) return null;
    var C = SD.Kit.clips;
    if (kid.act && kid.act.type) {
      var ac = ACT_CLIP[kid.act.type];
      if (ac && C[ac]) return { name: ac, fade: 0.12, rate: 1 };
    }
    if (kid.ride === "sled" && C.sled_sit) return { name: "sled_sit", fade: 0.16, rate: 1 };
    if (kid.ride === "skates" && C.skate_glide) return { name: "skate_glide", fade: 0.16, rate: 1 };
    if (kid.held === "armsUp" && C.cheer) return { name: "cheer", fade: 0.15, rate: 1 };
    if (kid.shivering && C.shiver) return { name: "shiver", fade: 0.18, rate: 1 };
    if (kid.walk > 0.25) {
      if (kid.speed > 5.0 && C.run) return { name: "run", fade: 0.15, rate: 1 };
      if (C.walk) return { name: "walk", fade: 0.15, rate: Math.max(0.7, Math.min(1.4, kid.walk * 1.05)) };
    }
    return C.idle ? { name: "idle", fade: 0.22, rate: 1 } : null;
  }

  function syncFace(kid) {
    var st = kid && kid._kit;
    if (!st || !st.grp || !SD.Kit.setFace) return;
    var name = (kid.expr && EXPR_MAP[kid.expr]) || (kid.joy ? "happy" : "smile");
    var extra = kid.blink ? { x_blinkL: 1, x_blinkR: 1 } : null;
    try { SD.Kit.setFace(st.grp, name, extra); } catch (e) {}
  }

  function buildKidMesh(kid, wantKey, reqId) {
    var lod = kid.lod >= 2 ? 2 : (kid.lod === 1 ? 1 : 0);
    var spec = mapLook(kid.look, lod);
    return SD.Kit.kid(spec).then(function (grp) {
      if (!grp || !grp.userData || !grp.userData.kid) return;
      if (kid._kitDisposed || kid._kitReqId !== reqId) {
        SD.Kit.releaseKid(grp);
        return;
      }
      // Remove previous kit group cleanly if swapping look
      if (kid._kit && kid._kit.grp) {
        if (kid._kit.grp.parent) kid._kit.grp.parent.remove(kid._kit.grp);
        SD.Kit.releaseKid(kid._kit.grp);
        Bridge._stats.kids = Math.max(0, Bridge._stats.kids - 1);
      }
      var s = scaleForKid(kid, spec.band);
      grp.name = "sd_kit_kid";
      grp.scale.setScalar(s);
      grp.position.set(0, 0, 0);
      grp.rotation.set(0, 0, 0);
      kid.body.add(grp);
      var anim = SD.Kit.animate ? SD.Kit.animate(grp) : null;
      kid._kit = {
        grp: grp,
        anim: anim,
        key: wantKey,
        clip: "",
        scale: s,
        band: spec.band,
        lastBlink: null,
        lastExpr: null,
        lastJoy: null
      };
      Bridge._stats.kids++;
      setProceduralVisible(kid, false);
      if (anim) {
        var want = desiredClip(kid);
        if (want) {
          anim.play(want.name, { fade: 0, rate: want.rate });
          kid._kit.clip = want.name;
          if (anim.update) anim.update(0);
        }
      }
      syncFace(kid);
    }).catch(function () {
      // Automatic fallback to procedural SD.Kid
      if (kid._kit && kid._kit.grp) return;
      setProceduralVisible(kid, true);
    });
  }

  Bridge.attachKid = function (kid) {
    if (!isOn() || !kid || !kid.body || kid._noKit) return;
    kid._kitDisposed = false;
    var lod = kid.lod >= 2 ? 2 : (kid.lod === 1 ? 1 : 0);
    var wantKey = lookKey(kid.look, lod);
    var reqId = (kid._kitReqId || 0) + 1;
    kid._kitReqId = reqId;
    kid._kitWantKey = wantKey;
    if (Bridge.ready && Bridge.clipsReady) {
      buildKidMesh(kid, wantKey, reqId);
    } else {
      Bridge.ensureReady().then(function (ok) {
        if (!ok || kid._kitDisposed || kid._kitReqId !== reqId) return;
        buildKidMesh(kid, wantKey, reqId);
      });
    }
  };

  Bridge.syncKidLook = function (kid) {
    if (!isOn() || !kid || kid._noKit || kid._kitDisposed) return;
    var lod = kid.lod >= 2 ? 2 : (kid.lod === 1 ? 1 : 0);
    var wantKey = lookKey(kid.look, lod);
    if (kid._kit && kid._kit.key === wantKey) {
      setProceduralVisible(kid, false);
      return;
    }
    if (kid._kitWantKey === wantKey) return;
    Bridge.attachKid(kid);
  };

  Bridge.syncKidFace = function (kid) {
    if (!kid || !kid._kit) return;
    syncFace(kid);
  };

  Bridge.updateKid = function (kid, dt) {
    var st = kid && kid._kit;
    if (!st || !st.grp) return;
    // Catch any live look change (e.g., Closet updates during initial async load)
    var wantLod = kid.lod >= 2 ? 2 : (kid.lod === 1 ? 1 : 0);
    var curKey = lookKey(kid.look, wantLod);
    if (curKey !== st.key && curKey !== kid._kitWantKey) {
      Bridge.syncKidLook(kid);
    }
    // Keep sd_clay fog range matched to the active scene fog so distant cottages & pines stay crisp
    var sc = SD.E && SD.E.scene;
    if (sc && sc.fog && SD.Kit && SD.Kit.shared && SD.Kit.shared.fogR && SD.Kit.shared.fogC) {
      SD.Kit.shared.fogR.value.set(sc.fog.near, sc.fog.far);
      SD.Kit.shared.fogC.value.set(sc.fog.color.r, sc.fog.color.g, sc.fog.color.b);
    }
    // Keep procedural visual meshes hidden in case a ride or anchor call invoked colorize()
    setProceduralVisible(kid, false);
    // Keep scale matched to grade profile
    var sc = scaleForKid(kid, st.band);
    if (Math.abs(st.scale - sc) > 0.01) {
      st.scale = sc;
      st.grp.scale.setScalar(sc);
    }
    // Keep grounded at y = 0 inside kid.body (kid.body handles jump/ride/squash)
    if (st.anim && SD.Kit.clips) {
      var want = desiredClip(kid);
      if (want && want.name !== st.clip) {
        st.anim.play(want.name, { fade: want.fade, rate: want.rate });
        st.clip = want.name;
      } else if (want && st.anim.cur) {
        st.anim.cur.rate = want.rate;
      }
      var effDt = (SD.E && SD.E.reduceMotion) ? 0 : Math.min(0.05, dt || 0);
      if (typeof st.anim.update === "function") st.anim.update(effDt);
    }
    // Mirror expression/blink/joy
    if (st.lastBlink !== kid.blink || st.lastExpr !== kid.expr || st.lastJoy !== kid.joy) {
      st.lastBlink = kid.blink;
      st.lastExpr = kid.expr;
      st.lastJoy = kid.joy;
      syncFace(kid);
    }
    if (SD.Kit.setGaze && (kid.gazeX || kid.gazeY)) {
      try { SD.Kit.setGaze(st.grp, kid.gazeY || 0, kid.gazeX || 0); } catch (e) {}
    }
  };

  Bridge.detachKid = function (kid) {
    if (!kid) return;
    kid._kitDisposed = true;
    kid._kitReqId = (kid._kitReqId || 0) + 1;
    if (kid._kit && kid._kit.grp) {
      if (kid._kit.grp.parent) kid._kit.grp.parent.remove(kid._kit.grp);
      if (SD.Kit && SD.Kit.releaseKid) SD.Kit.releaseKid(kid._kit.grp);
      Bridge._stats.kids = Math.max(0, Bridge._stats.kids - 1);
    }
    kid._kit = null;
  };

  /* ---------- Town World Upgrades (1-draw merged Pixar houses, instanced pines, cozy props) ---------- */
  function mergeHouseAssets(ids, assets, lod) {
    var T = global.THREE;
    var key = ids.join("+") + "@" + lod;
    if (Bridge._houseGeoCache[key]) return Bridge._houseGeoCache[key];
    var C = SD.Kit.manifest.contract;
    var H = C.house;
    var bodyId = "";
    for (var bi = 0; bi < ids.length; bi++) {
      if (ids[bi].indexOf("home_body.") === 0) { bodyId = ids[bi]; break; }
    }
    var pos = [], nor = [], col = [], sds = [], idx = [];
    var vo = 0;
    for (var ai = 0; ai < assets.length; ai++) {
      var id = ids[ai];
      var a = assets[ai];
      if (!a) continue;
      var d = SD.Kit.decode(a, lod);
      if (!d) continue;
      var dy = 0;
      if (bodyId && H && H.lifted) {
        for (var li = 0; li < H.lifted.length; li++) {
          if (id.indexOf(H.lifted[li]) === 0) {
            dy = H.wall_top[bodyId.split(".")[1]] || 0;
            break;
          }
        }
      }
      var i;
      for (i = 0; i < d.n; i++) {
        pos.push(d.pos[i * 3], d.pos[i * 3 + 1] + dy, d.pos[i * 3 + 2]);
        nor.push(d.nor[i * 3], d.nor[i * 3 + 1], d.nor[i * 3 + 2]);
        col.push(d.col[i * 4], d.col[i * 4 + 1], d.col[i * 4 + 2], d.col[i * 4 + 3]);
        sds.push(d.sds[i * 4], d.sds[i * 4 + 1], d.sds[i * 4 + 2], d.sds[i * 4 + 3]);
      }
      for (i = 0; i < d.idx.length; i++) idx.push(d.idx[i] + vo);
      vo += d.n;
    }
    var geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("normal", new T.BufferAttribute(new Float32Array(nor), 3));
    geo.setAttribute("sdc", new T.BufferAttribute(new Uint8Array(col), 4, true));
    geo.setAttribute("sds", new T.BufferAttribute(new Uint8Array(sds), 4, false));
    geo.setIndex(new T.BufferAttribute(vo > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    geo.computeBoundingSphere();
    geo.userData = { shared: true };
    Bridge._houseGeoCache[key] = geo;
    return geo;
  }

  var NEIGHBOR_PRESETS = [
    { body: "s2", porch: "lit", roof: "plain", lights: "lit", pal: { main: "#B8423A", trim: "#FFF0D8", legs: "#546284", accent: "#2A6B59", fluff: "#FFF3E4" } },
    { body: "s1", porch: "stoop", roof: "woolhat", lights: "eave", pal: { main: "#4B7CA8", trim: "#FFF0D8", legs: "#3E547A", accent: "#D95B4A", fluff: "#FFF3E4" } },
    { body: "s1", porch: "lit", roof: "candy", lights: "lit", pal: { main: "#8E63B8", trim: "#FFF3E4", legs: "#C94D5C", accent: "#3FA7A0", fluff: "#FFF3E4" } },
    { body: "s2", porch: "stoop", roof: "star", lights: "eave", pal: { main: "#D4886A", trim: "#FFF0D8", legs: "#3A4E74", accent: "#4C7FD0", fluff: "#FFF3E4" } },
    { body: "s1", porch: "lit", roof: "rainbow", lights: "lit", pal: { main: "#D49B46", trim: "#FFF3E4", legs: "#4E6894", accent: "#B8423A", fluff: "#FFF3E4" } },
    { body: "s1", porch: "stoop", roof: "toadstool", lights: "eave", pal: { main: "#3E8F78", trim: "#FFF0D8", legs: "#C94C4C", accent: "#FFC54D", fluff: "#FFF3E4" } },
    { body: "s2", porch: "lit", roof: "aurora", lights: "lit", pal: { main: "#4A6FA8", trim: "#EEF4FB", legs: "#2B3F72", accent: "#5DF2B4", fluff: "#FFF3E4" } },
    { body: "s1", porch: "stoop", roof: "icecrown", lights: "eave", pal: { main: "#5D87B8", trim: "#EEF4FB", legs: "#7FC4E0", accent: "#D95B4A", fluff: "#FFF3E4" } },
    { body: "s1", porch: "lit", roof: "plain", lights: "lit", pal: { main: "#C9554A", trim: "#FFF0D8", legs: "#4B5A80", accent: "#3FA7A0", fluff: "#FFF3E4" } }
  ];

  function hideGroupChildren(g) {
    if (!g) return;
    g.children.forEach(function (c) { c.visible = false; });
  }

  var VALID_ROOFS = { plain: 1, woolhat: 1, candy: 1, star: 1, aurora: 1, rainbow: 1, toadstool: 1, icecrown: 1 };

  Bridge.buildKitHouseMesh = function (look, opts) {
    if (!isOn()) return Promise.resolve(null);
    var T = global.THREE;
    var lk = look || {};
    var o = opts || {};
    return Bridge.ensureReady().then(function (ok) {
      if (!ok || !SD.Kit || !SD.Kit.manifest || !SD.Kit.manifest.assets) return null;
      var A = SD.Kit.manifest.assets;
      var body = Number(lk.tier) >= 3 ? "s2" : "s1";
      var roof = VALID_ROOFS[lk.roof] ? lk.roof : "plain";
      var ids = [
        "home_body." + body,
        "home_porch.lit",
        "home_roof." + roof,
        "home_lights.lit",
        "home_dress.wreath",
        "home_dress.mat",
        "home_dress.lantern"
      ];
      if (SD.Kit.manifest.contract && SD.Kit.manifest.contract.house && SD.Kit.manifest.contract.house.chimney_roofs &&
          SD.Kit.manifest.contract.house.chimney_roofs.indexOf(roof) >= 0) {
        ids.push("home_smoke");
      }
      ids = ids.filter(function (id) { return !!A[id]; });
      var lod = o.lod != null ? o.lod : 1;
      var themeAccent = lk.theme === "frost" ? "#4C9BE8" : "#2A6B59";
      var pal = {
        main: typeof lk.colour === "string" && /^#[0-9a-fA-F]{6}$/.test(lk.colour) ? lk.colour : "#4e8cd9",
        trim: "#FFF0D8",
        legs: "#3E547A",
        accent: themeAccent,
        fluff: "#FFF3E4"
      };
      return Promise.all(ids.map(SD.Kit.asset)).then(function (assets) {
        var geo = mergeHouseAssets(ids, assets, lod);
        var mat = SD.Kit.material(pal, false, false);
        if (!mat) return null;
        var mesh = new T.Mesh(geo, mat);
        var sc = o.scale != null ? o.scale : 0.84;
        mesh.scale.set(sc, sc, sc);
        mesh.frustumCulled = false;
        mesh.updateMatrix();
        return mesh;
      });
    }).catch(function () { return null; });
  };

  Bridge.upgradeTownHouses = function (root, houses, neighborGroup) {
    if (!isOn() || !root || !houses || !houses.length) return;
    var T = global.THREE;
    var alive = { ok: true };
    root.userData._kitHousesAlive = alive;
    Bridge.ensureReady().then(function (ok) {
      if (!ok || !root.parent || root.userData._kitHousesAlive !== alive) return;
      var A = SD.Kit.manifest.assets;
      houses.forEach(function (h) {
        var preset = NEIGHBOR_PRESETS[h.i % NEIGHBOR_PRESETS.length];
        var ids = [
          "home_body." + preset.body,
          "home_porch." + preset.porch,
          "home_roof." + preset.roof,
          "home_lights." + preset.lights,
          "home_dress.wreath",
          "home_dress.mat",
          "home_dress.lantern"
        ];
        if (SD.Kit.manifest.contract.house && SD.Kit.manifest.contract.house.chimney_roofs &&
            SD.Kit.manifest.contract.house.chimney_roofs.indexOf(preset.roof) >= 0) {
          ids.push("home_smoke");
        }
        ids = ids.filter(function (id) { return !!A[id]; });
        var pal = Object.assign({}, preset.pal);
        if (h.i > 0 && h.hue != null) {
          pal.main = hslHex(h.hue, 0.44, 0.46);
        }
        var lod = h.i === 0 ? 0 : 1;
        Promise.all(ids.map(SD.Kit.asset)).then(function (assets) {
          if (!root.parent || root.userData._kitHousesAlive !== alive) return;
          var geo = mergeHouseAssets(ids, assets, lod);
          var mat = SD.Kit.material(pal, false, false);
          if (!mat) return;
          var mesh = new T.Mesh(geo, mat);
          mesh.name = "sd_kit_house_" + h.i;
          mesh.frustumCulled = false;
          var sx = h.sx || 1, sy = h.sy || 1, sz = h.sz || 1;
          var kScale = h.i === 0 ? 0.90 : 0.84;
          mesh.position.set(h.x, 0, h.z);
          mesh.rotation.y = h.ry || 0;
          mesh.scale.set(sx * kScale, sy * kScale, sz * kScale);
          mesh.updateMatrix();
          mesh.matrixAutoUpdate = false;
          var targetParent = (h.i > 0 && neighborGroup) ? neighborGroup : root;
          targetParent.add(mesh);
          mesh.updateMatrixWorld(true);
          // Hide procedural meshes cleanly while keeping LOD entries harmless
          hideGroupChildren(h.hi);
          hideGroupChildren(h.lo);
          if (h.body) h.body.visible = false;
          Bridge._stats.houses++;
        }).catch(function () { /* keep procedural house */ });
      });
    });
  };

  Bridge.upgradeTownTrees = function (root, forestGrp, trees) {
    if (!isOn() || !root || !trees || !trees.length) return;
    var T = global.THREE;
    var alive = { ok: true };
    root.userData._kitTreesAlive = alive;
    Bridge.ensureReady().then(function (ok) {
      if (!ok || !root.parent || root.userData._kitTreesAlive !== alive) return;
      SD.Kit.asset("tree_pine").then(function (asset) {
        if (!root.parent || root.userData._kitTreesAlive !== alive) return;
        if (!asset || !asset.lods || !asset.lods.length) return;
        var near = [], far = [];
        for (var i = 0; i < trees.length; i++) {
          var t = trees[i];
          var d = Math.hypot(t[0], t[1]);
          if (d < 72) near.push(t);
          else far.push(t);
        }
        var mat = SD.Kit.material({}, false, false);
        if (!mat) return;
        var M4 = new T.Matrix4(), Q4 = new T.Quaternion(), EU = new T.Euler(), V3 = new T.Vector3(), SC = new T.Vector3();
        var IQ = new T.Quaternion();
        function addBatch(list, lodIdx, name) {
          if (!list.length) return;
          var L = asset.lods[Math.min(lodIdx, asset.lods.length - 1)];
          var im = new T.InstancedMesh(L.geometry, mat, list.length);
          im.name = name;
          var mLod = new T.Matrix4().compose(L.position, IQ, L.scale);
          for (var j = 0; j < list.length; j++) {
            var tr = list[j], sc = (tr[2] || 1) * 1.05, ry = (j * 2.399963) % (Math.PI * 2);
            M4.compose(V3.set(tr[0], 0, tr[1]), Q4.setFromEuler(EU.set(0, ry, 0)), SC.set(sc, sc, sc));
            M4.multiply(mLod);
            im.setMatrixAt(j, M4);
          }
          im.instanceMatrix.needsUpdate = true;
          im.frustumCulled = false;
          im.updateMatrix();
          im.matrixAutoUpdate = false;
          root.add(im);
          im.updateMatrixWorld(true);
        }
        addBatch(near, 0, "sd_kit_trees_near");
        addBatch(far, 1, "sd_kit_trees_far");
        if (forestGrp) forestGrp.visible = false;
        Bridge._stats.trees += trees.length;
      }).catch(function () { /* keep procedural forest */ });
    });
  };

  Bridge.upgradeTownProps = function (root, square, home) {
    if (!isOn() || !root) return;
    var alive = { ok: true };
    root.userData._kitPropsAlive = alive;
    Bridge.ensureReady().then(function (ok) {
      if (!ok || !root.parent || root.userData._kitPropsAlive !== alive) return;
      // Match Town's scene fog range (45..205) so distant sculpted cottages & pines stay crisp instead of washing out
      var sc = SD.E && SD.E.scene;
      if (sc && sc.fog && SD.Kit.shared && SD.Kit.shared.fogR && SD.Kit.shared.fogC) {
        SD.Kit.shared.fogR.value.set(sc.fog.near, sc.fog.far);
        SD.Kit.shared.fogC.value.set(sc.fog.color.r, sc.fog.color.g, sc.fog.color.b);
      }
      var sx = (square && square.x) || 0, sz = (square && square.z) || 0;
      var hx = (home && home.x) || 0, hz = (home && home.z) || -51.5;
      // Sculpted Pixar snowmen greeting Village Square & home walkway
      SD.Kit.asset("prop_snowman").then(function (asset) {
        if (!root.parent || root.userData._kitPropsAlive !== alive) return;
        var spots = [
          [sx - 7.8, sz + 5.8, 0.45, 1.35],
          [hx - 4.8, hz + 8.6, 0.35, 1.15]
        ];
        spots.forEach(function (sp, idx) {
          var g = SD.Kit.instance(asset, { lod: 0, palette: { accent: idx ? "#3FA7A0" : "#C94C4C" } });
          g.position.set(sp[0], 0, sp[1]);
          g.rotation.y = sp[2];
          g.scale.setScalar(sp[3]);
          g.traverse(function (o) { o.updateMatrix(); o.matrixAutoUpdate = false; });
          root.add(g);
          g.updateMatrixWorld(true);
          Bridge._stats.props++;
        });
      }).catch(function () {});
      // Warm glowing Pixar lanterns flanking the home path & square
      SD.Kit.asset("prop_lantern").then(function (asset) {
        if (!root.parent || root.userData._kitPropsAlive !== alive) return;
        var spots = [
          [hx - 2.3, hz + 9.2, 0.0, 1.35],
          [hx + 2.3, hz + 9.2, 0.0, 1.35],
          [sx + 6.4, sz + 6.8, -0.4, 1.4],
          [sx - 6.4, sz - 6.8, 0.4, 1.4]
        ];
        spots.forEach(function (sp) {
          var g = SD.Kit.instance(asset, { lod: 0, palette: {} });
          g.position.set(sp[0], 0, sp[1]);
          g.rotation.y = sp[2];
          g.scale.setScalar(sp[3]);
          g.traverse(function (o) { o.updateMatrix(); o.matrixAutoUpdate = false; });
          root.add(g);
          g.updateMatrixWorld(true);
          Bridge._stats.props++;
        });
      }).catch(function () {});
    });
  };

  /* Auto-kick off asset + clip loading immediately when ?kit=1 is active */
  if (isOn()) {
    Bridge.ensureReady();
  }
})(window);
