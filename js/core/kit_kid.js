/* Snow Day core: Art-Kit Kid assembler and LOD/LRU manager (A-17).
 * Extends window.SD.Kit as a classic script (IIFE, no ES modules/bundler).
 *
 * Exports added to SD.Kit:
 *   DEFAULT_WEAR, KID_GEO_MAX (48), kidGeoCache
 *   skeleton(band)                          -> { skeleton, by, root, table } (frozen bones + sdDirty guard)
 *   kid(look)                               -> Promise<THREE.Group> (2-draw near/mid, 1-draw far, fallback to SD.Kid)
 *   releaseKid(kid), clearKidGeo()          -> safe LRU refcount release & disposal
 *   setFace(kid, face, extra), setGaze(kid, yaw, pitch), poseKid(kid, pose)
 *   Pure helpers: chooseLod, animEveryForLod, resolveWearIds, collectCoveredBones, shouldDropTri, filterBakeShapes, createLruCache
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var Kit = SD.Kit = SD.Kit || {};

  var DEFAULT_WEAR = {
    torso: "coat_puffer",
    legs: "legs_snowpants",
    feet: "boots_snow",
    hands: "mitts_wool",
    neck: "scarf_knit"
  };
  var KID_GEO_MAX = 48;
  var LOD_NEAR_PX = 90;
  var LOD_MID_PX = 45;
  var LOD_HYST_PX = 8;

  Kit.DEFAULT_WEAR = DEFAULT_WEAR;
  Kit.KID_GEO_MAX = KID_GEO_MAX;

  function T3() { return global.THREE; }

  /* ---------- Pure helpers (directly unit-testable without THREE) ---------- */
  function chooseLod(headPx, prevLod, lite) {
    var px = Number(headPx);
    if (!isFinite(px)) px = 0;
    var isLite = lite != null ? !!lite : !!(SD.E && SD.E.lite);
    var lod;
    if (prevLod === 0) {
      if (px < LOD_MID_PX - LOD_HYST_PX) lod = 2;
      else if (px < LOD_NEAR_PX - LOD_HYST_PX) lod = 1;
      else lod = 0;
    } else if (prevLod === 1) {
      if (px >= LOD_NEAR_PX + LOD_HYST_PX) lod = 0;
      else if (px < LOD_MID_PX - LOD_HYST_PX) lod = 2;
      else lod = 1;
    } else if (prevLod === 2) {
      if (px >= LOD_NEAR_PX + LOD_HYST_PX) lod = 0;
      else if (px >= LOD_MID_PX + LOD_HYST_PX) lod = 1;
      else lod = 2;
    } else {
      lod = px >= LOD_NEAR_PX ? 0 : (px >= LOD_MID_PX ? 1 : 2);
    }
    if (isLite && lod < 1) lod = 1;
    return lod;
  }

  function animEveryForLod(lod, lite) {
    var isLite = lite != null ? !!lite : !!(SD.E && SD.E.lite);
    if (lod >= 2) return 3;
    if (lod === 1 && isLite) return 2;
    return 1;
  }

  function resolveWearIds(wear, assets, contract, headOption) {
    assets = assets || {};
    contract = contract || {};
    var w = Object.assign({}, DEFAULT_WEAR, wear || {});
    var hatFit = (w.head_top && assets[w.head_top] && assets[w.head_top].fit) || null;
    var earBaseFit = (w.ears && assets[w.ears] && assets[w.ears].fit) || null;
    var fit = hatFit || earBaseFit || "none";
    var hatNeedsEar = contract.hat_needs_ear || {};
    var hatNeedsHair = contract.hat_needs_hair || {};
    var earVar = hatFit ? (hatNeedsEar[hatFit] === undefined ? null : hatNeedsEar[hatFit]) : "band";
    var earId = null;
    if (w.ears && earVar) {
      earId = earVar === "band" ? w.ears : (w.ears + "." + earVar);
    }
    var hairVar = hatNeedsHair[fit] || "open";
    var hairId = null;
    if (w.hair) {
      var cand = w.hair + "." + hairVar;
      if (!assets[cand] && w.hair.indexOf(".") > 0) {
        cand = w.hair.split(".")[0] + "." + hairVar;
      }
      hairId = cand;
    }
    var headId = headOption === null ? null : (headOption || "kid_head");
    var bodyIds = ["kid_body", w.torso, w.legs, w.feet, w.hands, w.neck].filter(Boolean);
    if (w.back && assets[w.back]) bodyIds.push(w.back);
    var mobilityId = (w.mobility && assets[w.mobility]) ? w.mobility : null;
    if (mobilityId) bodyIds.push(mobilityId);
    var headIds = [headId, hairId, w.head_top, earId, w.eyes, w.ear_device, w.lower_face, w.face_fun].filter(function (x) { return x && assets[x]; });
    return {
      wear: w,
      hatFit: hatFit,
      fit: fit,
      earVar: earVar,
      earId: earId,
      hairVar: hairVar,
      hairId: hairId,
      mobilityId: mobilityId,
      bodyIds: bodyIds,
      headIds: headIds
    };
  }

  function collectCoveredBones(bodyIds, assets, boneNames) {
    var drop = {};
    (bodyIds || []).forEach(function (id) {
      var entry = assets && assets[id];
      var covers = (entry && entry.covers) || [];
      covers.forEach(function (b) {
        var i = boneNames.indexOf(b);
        if (i >= 0) drop[i] = 1;
      });
    });
    return drop;
  }

  function shouldDropTri(dropMap, ji, a0, b0, c0) {
    return !!(dropMap && ji && dropMap[ji[a0 * 4]] && dropMap[ji[b0 * 4]] && dropMap[ji[c0 * 4]]);
  }

  function filterBakeShapes(face, bandHeadShape) {
    var raw = {}, bake = {};
    if (face && typeof face === "object") {
      Object.keys(face).forEach(function (k) {
        if (k.indexOf("v_") === 0 && face[k]) raw[k] = face[k];
      });
    }
    if (bandHeadShape && bandHeadShape.indexOf("v_") === 0) raw[bandHeadShape] = 1;
    Object.keys(raw).sort().forEach(function (k) { bake[k] = raw[k]; });
    return bake;
  }

  function createLruCache(maxSize, onEvict, backing) {
    var cap = Math.max(1, maxSize || KID_GEO_MAX);
    var map = backing || {};
    var order = [];
    var refs = Object.create(null);
    var pending = Object.create(null);

    function touch(key) {
      var idx = order.indexOf(key);
      if (idx >= 0) order.splice(idx, 1);
      order.push(key);
    }

    function evictIfNeeded() {
      while (order.length > cap) {
        var oldest = order.shift();
        if (!Object.prototype.hasOwnProperty.call(map, oldest)) continue;
        var val = map[oldest];
        delete map[oldest];
        if ((refs[oldest] || 0) > 0) {
          pending[oldest] = val;
        } else {
          delete refs[oldest];
          if (typeof onEvict === "function") onEvict(oldest, val);
        }
      }
    }

    return {
      map: map,
      maxSize: cap,
      has: function (key) { return Object.prototype.hasOwnProperty.call(map, key); },
      get: function (key) {
        if (!Object.prototype.hasOwnProperty.call(map, key)) return undefined;
        touch(key);
        return map[key];
      },
      set: function (key, val) {
        map[key] = val;
        if (pending[key]) delete pending[key];
        touch(key);
        evictIfNeeded();
        return val;
      },
      acquire: function (key) {
        if (!Object.prototype.hasOwnProperty.call(map, key)) return false;
        refs[key] = (refs[key] || 0) + 1;
        touch(key);
        return true;
      },
      release: function (key) {
        if (!key) return;
        var r = (refs[key] || 0) - 1;
        if (r > 0) { refs[key] = r; return; }
        delete refs[key];
        if (Object.prototype.hasOwnProperty.call(pending, key)) {
          var val = pending[key];
          delete pending[key];
          if (typeof onEvict === "function") onEvict(key, val);
        }
      },
      size: function () { return order.length; },
      pendingCount: function () { return Object.keys(pending).length; },
      keys: function () { return order.slice(); },
      clear: function () {
        var activeKeys = order.slice();
        order.length = 0;
        activeKeys.forEach(function (k) {
          if (!Object.prototype.hasOwnProperty.call(map, k)) return;
          var val = map[k];
          delete map[k];
          if ((refs[k] || 0) > 0) pending[k] = val;
          else {
            delete refs[k];
            if (typeof onEvict === "function") onEvict(k, val);
          }
        });
      }
    };
  }

  function disposeGeoList(geos) {
    if (!geos) return;
    geos.forEach(function (g) {
      if (g && typeof g.dispose === "function") g.dispose();
    });
  }

  Kit.kidGeo = Kit.kidGeo || {};
  Kit.kidGeoCache = createLruCache(KID_GEO_MAX, function (key, geos) {
    disposeGeoList(geos);
  }, Kit.kidGeo);

  /* ---------- Baked Facial Trait Shaping (runs once per cached look in mergeParts) ---------- */
  var DEFAULT_FACE_TRAITS = { chin: "round", eyeStyle: "round", brows: "soft", mouth: "smile", nose: "button" };
  var EYE_CX = 0.096, EYE_CY = 0.088, MOUTH_Y = -0.034, MOUTH_HW = 0.050;

  function sstep(e0, e1, v) {
    var t = (v - e0) / (e1 - e0);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * (3 - 2 * t);
  }

  function normFaceTraits(ft) {
    var t = ft || {};
    return {
      chin: typeof t.chin === "string" && t.chin ? t.chin : "round",
      eyeStyle: typeof t.eyeStyle === "string" && t.eyeStyle ? t.eyeStyle : "round",
      brows: typeof t.brows === "string" && t.brows ? t.brows : "soft",
      mouth: typeof t.mouth === "string" && t.mouth ? t.mouth : "smile",
      nose: typeof t.nose === "string" && t.nose ? t.nose : "button"
    };
  }

  function isDefaultFaceTraits(ft) {
    return ft.chin === "round" && ft.eyeStyle === "round" && ft.brows === "soft" && ft.mouth === "smile" && ft.nose === "button";
  }

  function faceTraitsKey(ft) {
    if (!ft || isDefaultFaceTraits(ft)) return "";
    return ft.chin + "," + ft.eyeStyle + "," + ft.brows + "," + ft.mouth + "," + ft.nose;
  }

  function hairSlotIndex() {
    var P = Kit.palette;
    if (P && Array.isArray(P.slots)) {
      for (var i = 0; i < P.slots.length; i++) {
        if (P.slots[i] === "hair" || (P.slots[i] && P.slots[i].name === "hair")) return i;
      }
    }
    return 3;
  }

  /** Smoothly deform a kid_head vertex (head space) for chin, nose, brows, eyeStyle, and mouth traits.
   *  Writes [ox, oy, oz] into `out` (length >= 3) with zero allocations.
   *  Optional `sdsFam` protects eyeball/iris (10) and catchlight glow (6) vertices from ever warping or notching. */
  function applyFaceTraits(out, x, y, z, sdsSlot, traits, hairSlot, sdsFam) {
    var ox = x, oy = y, oz = z;
    var ft = traits || DEFAULT_FACE_TRAITS;
    var hSlot = hairSlot != null ? hairSlot : 3;
    var isEyeOrGlow = (sdsFam === 10 || sdsFam === 6);
    var ax = x < 0 ? -x : x;
    var sgn = x < 0 ? -1 : 1;

    // 1) Brows (kid_head's only vertices in the `hair` palette slot)
    if (sdsSlot === hSlot && ft.brows !== "soft" && y > 0.13) {
      var bt = Math.max(0, Math.min(1, (ax - 0.048) / 0.098));
      var by0 = 0.167 + 0.012 * Math.sin(Math.PI * Math.pow(bt, 0.82)) - 0.003 * bt;
      var dyB = oy - by0;
      if (ft.brows === "bold") {
        oy = by0 + dyB * 1.34;
        oz += 0.0014;
      } else if (ft.brows === "thin") {
        oy = by0 + dyB * 0.62;
      } else if (ft.brows === "bushy") {
        oy = by0 + dyB * 1.50;
        ox += sgn * (bt - 0.5) * 0.008;
        oz += 0.0018;
      } else if (ft.brows === "arched") {
        oy += 0.015 * Math.pow(Math.sin(Math.PI * bt), 1.3) - 0.004 * bt;
      } else if (ft.brows === "curved") {
        oy += 0.010 * Math.sin(Math.PI * bt);
      } else if (ft.brows === "raised") {
        oy += 0.014;
      } else if (ft.brows === "ready") {
        oy += -0.011 * (1 - bt) + 0.006 * bt;
      } else if (ft.brows === "gentle") {
        oy += 0.010 * (1 - bt) - 0.004 * bt;
      }
    } else if (sdsSlot !== hSlot && !isEyeOrGlow) {
      // 2) Nose (tip + bridge, front-facing only — subtle soft Pixar button variations)
      if (ft.nose !== "button" && ft.nose !== "freckles" && z > 0.165 && ax < 0.072 && y > -0.005 && y < 0.118) {
        var dnTip = (ax / 0.036) * (ax / 0.036) + ((y - 0.032) / 0.028) * ((y - 0.032) / 0.028) + ((z - 0.226) / 0.042) * ((z - 0.226) / 0.042);
        var wn = Math.exp(-dnTip);
        var dbBr = (ax / 0.026) * (ax / 0.026) + ((y - 0.072) / 0.030) * ((y - 0.072) / 0.030);
        var wb = Math.exp(-dbBr) * sstep(0.185, 0.214, z);
        if (ft.nose === "dot") {
          oz -= 0.010 * wn;
          ox -= ox * 0.22 * wn;
          oy -= 0.002 * wn;
        } else if (ft.nose === "round") {
          ox += sgn * 0.008 * wn;
          oy -= 0.002 * wn;
          oz += 0.009 * wn;
        } else if (ft.nose === "cute") {
          oy += 0.008 * wn;
          oz += 0.005 * wn;
          oz -= 0.004 * wb;
        } else if (ft.nose === "bridge") {
          oz += 0.009 * wb + 0.006 * wn;
          ox -= sgn * 0.003 * wb;
        }
      }

      // 3) Eye opening framing (smoothly around each eye center; eyeballs/irises remain crisp spheres)
      if ((ft.eyeStyle === "almond" || ft.eyeStyle === "bean" || ft.eyeStyle === "wide" || ft.eyeStyle === "sparkle" || ft.eyeStyle === "bright") && z > 0.10) {
        var ex = ax - EYE_CX;
        var ey = y - EYE_CY;
        var er = Math.sqrt(ex * ex + ey * ey);
        var we = sstep(0.090, 0.042, er) * sstep(0.10, 0.15, z);
        if (we > 1e-4) {
          if (ft.eyeStyle === "almond") {
            ox += sgn * ex * 0.12 * we;
            oy -= ey * 0.16 * we;
          } else if (ft.eyeStyle === "bean") {
            ox -= sgn * ex * 0.12 * we;
            oy += ey * 0.13 * we;
          } else if (ft.eyeStyle === "wide") {
            ox += sgn * ex * 0.10 * we;
            oy += ey * 0.10 * we;
          } else if (ft.eyeStyle === "sparkle") {
            ox += sgn * ex * 0.04 * we;
            oy += ey * 0.04 * we;
          } else if (ft.eyeStyle === "bright") {
            ox += sgn * ex * 0.07 * we;
            oy += ey * 0.07 * we;
          }
        }
      }

      // 4) Mouth shape (lip line, skin, and inner mouth move together)
      if (ft.mouth !== "smile" && z > 0.145 && y > -0.095 && y < 0.025 && ax < 0.11) {
        var dxM = ax / 0.072;
        var dyM = (y - MOUTH_Y) / 0.036;
        var wm = Math.exp(-(dxM * dxM + dyM * dyM)) * sstep(0.145, 0.185, z);
        if (wm > 1e-4) {
          var um = Math.min(1.0, ax / MOUTH_HW);
          var um2 = um * um;
          if (ft.mouth === "grin") {
            ox += x * 0.18 * wm;
            oy += 0.008 * um2 * wm;
          } else if (ft.mouth === "small") {
            ox -= x * 0.30 * wm;
          } else if (ft.mouth === "flat") {
            oy += (MOUTH_Y - y) * 0.72 * wm * (0.3 + 0.7 * um);
          } else if (ft.mouth === "smirk") {
            oy += (x / MOUTH_HW) * 0.011 * wm;
          } else if (ft.mouth === "cat") {
            // Smooth even-polynomial ":3" / "w" cat smile: rounded twin cheek lobes + cute soft center lift (zero cusp!)
            var oneM = 1.0 - um2;
            var catCurve = -0.0108 * Math.sin(um2 * Math.PI) + 0.0052 * oneM * oneM * oneM + 0.0022 * um2 * um2;
            oy += catCurve * wm;
          }
        }
      }

      // 5) Chin & jaw silhouette (gentle, crease-free Pixar child variations, strictly below lower eyelids)
      if (ft.chin !== "round" && y < 0.052 && z > -0.04) {
        var belowEye = sstep(0.050, 0.010, y);
        var dChin = (ax / 0.086) * (ax / 0.086) + ((y + 0.076) / 0.056) * ((y + 0.076) / 0.056);
        var gChin = Math.exp(-dChin) * sstep(0.02, 0.11, z) * belowEye;
        var dJaw = ((ax - 0.098) / 0.076) * ((ax - 0.098) / 0.076) + ((y + 0.044) / 0.066) * ((y + 0.044) / 0.066);
        var gJaw = Math.exp(-dJaw) * sstep(-0.04, 0.08, z) * belowEye;
        var dCk = ((ax - 0.092) / 0.080) * ((ax - 0.092) / 0.080) + ((y - 0.012) / 0.062) * ((y - 0.012) / 0.062);
        var gCk = Math.exp(-dCk) * sstep(0.02, 0.12, z) * belowEye;
        if (ft.chin === "pointed") {
          ox -= sgn * 0.007 * gJaw;
          oy -= 0.005 * gChin;
          oz += 0.003 * gChin;
        } else if (ft.chin === "square") {
          ox += sgn * 0.009 * gJaw;
          oy -= 0.005 * gJaw;
          oy += 0.003 * gChin;
        } else if (ft.chin === "wide") {
          ox += sgn * 0.010 * gCk + sgn * 0.005 * gJaw;
          oz += 0.003 * gCk;
          oy -= 0.002 * gChin;
        }
      }
    }

    out[0] = ox;
    out[1] = oy;
    out[2] = oz;
    return out;
  }

  Kit.applyFaceTraits = applyFaceTraits;
  Kit.normFaceTraits = normFaceTraits;

  Kit.chooseLod = chooseLod;
  Kit.animEveryForLod = animEveryForLod;
  Kit.resolveWearIds = resolveWearIds;
  Kit.collectCoveredBones = collectCoveredBones;
  Kit.shouldDropTri = shouldDropTri;
  Kit.filterBakeShapes = filterBakeShapes;
  Kit.createLruCache = createLruCache;

  /* ---------- Skeleton & Geometry Assembly ---------- */
  function guardSkeleton(skeleton, owner) {
    if (!skeleton || skeleton.sdGuarded) return skeleton;
    var up = skeleton.update, last = new Float32Array(16);
    skeleton.sdDirty = true;
    skeleton.sdGuarded = true;
    skeleton.update = function () {
      var e = owner && owner.matrixWorld ? owner.matrixWorld.elements : null;
      var same = !this.sdDirty && !!e;
      for (var i = 0; same && i < 16; i++) same = e[i] === last[i];
      if (same) return;
      if (e) last.set(e);
      this.sdDirty = false;
      up.call(this);
    };
    return skeleton;
  }

  Kit.skeleton = function (band) {
    var T = T3();
    var C = Kit.manifest.contract, tb = C.bands[band].bones, bones = [], by = {}, inv = [];
    C.kid_bones.forEach(function (bp) {
      var b = new T.Bone();
      b.name = bp[0];
      by[bp[0]] = b;
      bones.push(b);
    });
    C.kid_bones.forEach(function (bp) {
      var b = by[bp[0]], p = tb[bp[0]].pos, q = bp[1] ? tb[bp[1]].pos : [0, 0, 0];
      b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      b.userData.rest = b.position.clone();
      b.matrixAutoUpdate = false;
      b.updateMatrix();
      if (bp[1]) by[bp[1]].add(b);
      inv.push(new T.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    });
    return { skeleton: new T.Skeleton(bones, inv), by: by, root: by.root, table: tb };
  };

  function mergeParts(parts, band, keepMorph) {
    var T = T3();
    var C = Kit.manifest.contract, tb = C.bands[band].bones, g23 = C.kid_rest;
    var names = C.kid_bones.map(function (b) { return b[0]; });
    var M = names.map(function (nm) { return tb[nm].m; });
    var P0 = names.map(function (nm) { return g23[nm]; });
    var P1 = names.map(function (nm) { return tb[nm].pos; });
    var HEAD = names.indexOf("head"), hp = tb.head.pos;
    var CHEST = names.indexOf("chest"), cm = tb.chest.m, cp = tb.chest.pos;
    var nv = 0, nt = 0, morphMap = {};

    parts.forEach(function (p) {
      nv += p.d.n;
      nt += p.d.idx.length;
      if (keepMorph) {
        Object.keys(p.d.morph).forEach(function (k) {
          if (k.indexOf("x_") === 0 || k.indexOf("h_") === 0) morphMap[k] = 1;
        });
      }
    });

    var morphNames = Object.keys(morphMap).sort();
    var pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
    var col = new Uint8Array(nv * 4), sds = new Uint8Array(nv * 4);
    var ji = new Uint8Array(nv * 4), jw = new Uint8Array(nv * 4);
    var idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
    var mor = morphNames.map(function () { return new Float32Array(nv * 3); });
    var vo = 0, to = 0, tmpFt = [0, 0, 0], hSlot = hairSlotIndex();

    parts.forEach(function (p) {
      var d = p.d, bakeKeys = Object.keys(p.bake || {}), i, k, c;
      var doTraits = !!(p.isHeadMesh && p.faceTraits && !isDefaultFaceTraits(p.faceTraits));
      for (i = 0; i < d.n; i++) {
        var x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2];
        var nx = d.nor[i * 3], ny = d.nor[i * 3 + 1], nz = d.nor[i * 3 + 2];
        var o = (vo + i) * 3, o4 = (vo + i) * 4;
        for (k = 0; k < bakeKeys.length; k++) {
          var sh = bakeKeys[k], m = d.morph[sh], bw = p.bake[sh];
          if (m && bw) { x += m[i * 3] * bw; y += m[i * 3 + 1] * bw; z += m[i * 3 + 2] * bw; }
        }
        if (doTraits) {
          applyFaceTraits(tmpFt, x, y, z, d.sds[i * 4], p.faceTraits, hSlot, d.sds[i * 4 + 3]);
          x = tmpFt[0]; y = tmpFt[1]; z = tmpFt[2];
        }
        if (p.frame === "head") {
          pos[o] = x + hp[0]; pos[o + 1] = y + hp[1]; pos[o + 2] = z + hp[2];
          nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
          if (d.ji) {
            for (k = 0; k < 4; k++) { ji[o4 + k] = d.ji[i * 4 + k]; jw[o4 + k] = d.jw[i * 4 + k]; }
          } else {
            ji[o4] = HEAD; jw[o4] = 255;
          }
          morphNames.forEach(function (nm, mi) {
            var mm = d.morph[nm];
            if (mm) { mor[mi][o] = mm[i * 3]; mor[mi][o + 1] = mm[i * 3 + 1]; mor[mi][o + 2] = mm[i * 3 + 2]; }
          });
        } else if (p.frame === "chest" && !d.ji) {
          pos[o] = cm[0] * x + cm[1] * y + cm[2] * z + cp[0];
          pos[o + 1] = cm[3] * x + cm[4] * y + cm[5] * z + cp[1];
          pos[o + 2] = cm[6] * x + cm[7] * y + cm[8] * z + cp[2];
          var cbx = nx / cm[0], cby = ny / cm[4], cbz = nz / cm[8];
          var cln = Math.hypot(cbx, cby, cbz) || 1;
          nor[o] = cbx / cln; nor[o + 1] = cby / cln; nor[o + 2] = cbz / cln;
          ji[o4] = CHEST; jw[o4] = 255;
        } else if (p.frame === "ground" || !d.ji) {
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
          ji[o4] = 0; jw[o4] = 255;
        } else {
          var ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
          for (k = 0; k < 4; k++) {
            var w = d.jw[i * 4 + k] / 255;
            if (!w) continue;
            var j = d.ji[i * 4 + k], m9 = M[j], a = P0[j], b = P1[j];
            var rx = x - a[0], ry = y - a[1], rz = z - a[2];
            ax += w * (m9[0] * rx + m9[1] * ry + m9[2] * rz + b[0]);
            ay += w * (m9[3] * rx + m9[4] * ry + m9[5] * rz + b[1]);
            az += w * (m9[6] * rx + m9[7] * ry + m9[8] * rz + b[2]);
            bx += w * nx / m9[0]; by += w * ny / m9[4]; bz += w * nz / m9[8];
            ji[o4 + k] = j; jw[o4 + k] = d.jw[i * 4 + k];
          }
          var ln = Math.hypot(bx, by, bz) || 1;
          pos[o] = ax; pos[o + 1] = ay; pos[o + 2] = az;
          nor[o] = bx / ln; nor[o + 1] = by / ln; nor[o + 2] = bz / ln;
          morphNames.forEach(function (nm, mi) {
            var mm = d.morph[nm];
            if (mm) {
              var s9 = M[d.ji[i * 4]];
              mor[mi][o] = mm[i * 3] * s9[0];
              mor[mi][o + 1] = mm[i * 3 + 1] * s9[4];
              mor[mi][o + 2] = mm[i * 3 + 2] * s9[8];
            }
          });
        }
        for (c = 0; c < 4; c++) { col[o4 + c] = d.col[i * 4 + c]; sds[o4 + c] = d.sds[i * 4 + c]; }
      }
      for (i = 0; i < d.idx.length; i += 3) {
        var a0 = d.idx[i], b0 = d.idx[i + 1], c0 = d.idx[i + 2];
        if (shouldDropTri(p.drop, d.ji, a0, b0, c0)) continue;
        idx[to++] = a0 + vo; idx[to++] = b0 + vo; idx[to++] = c0 + vo;
      }
      vo += d.n;
    });

    var geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new T.BufferAttribute(nor, 3));
    geo.setAttribute("sdc", new T.BufferAttribute(col, 4, true));
    geo.setAttribute("sds", new T.BufferAttribute(sds, 4, false));
    geo.setAttribute("skinIndex", new T.BufferAttribute(ji, 4, false));
    geo.setAttribute("skinWeight", new T.BufferAttribute(jw, 4, true));
    geo.setIndex(new T.BufferAttribute(idx.slice(0, to), 1));
    if (morphNames.length) {
      geo.morphAttributes.position = mor.map(function (m, i) {
        var a = new T.BufferAttribute(m, 3);
        a.name = morphNames[i];
        return a;
      });
      geo.morphTargetsRelative = true;
    }
    geo.userData = { tris: to / 3, shapes: morphNames, bytes: nv * 36 + to * idx.BYTES_PER_ELEMENT + morphNames.length * nv * 12 };
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius *= 1.6;
    return geo;
  }

  Kit.kid = function (look) {
    look = look || {};
    var T = T3();
    if (!T || !Kit.manifest || !Kit.shared || Kit.failed) {
      if (look.noFallback) return Promise.reject(new Error("SD.Kit not ready"));
      return Promise.resolve(Kit.fallbackKid ? Kit.fallbackKid(look) : null);
    }
    var C = Kit.manifest.contract, A = Kit.manifest.assets;
    var band = (look.band && C.bands[look.band]) ? look.band : "g23";
    var lod = look.lod != null ? Math.max(0, Math.min(2, look.lod | 0)) : 0;
    var names = C.kid_bones.map(function (b) { return b[0]; });
    var resolved = resolveWearIds(look.wear, A, C, look.head);
    var bodyIds = resolved.bodyIds, headIds = resolved.headIds;
    var bake = filterBakeShapes(look.face, C.bands[band].head_shape);
    var faceTraits = normFaceTraits(look.faceTraits);
    var ftKey = faceTraitsKey(faceTraits);
    var key = [band, lod, bodyIds.join("+"), headIds.join("+"), JSON.stringify(bake), ftKey].join("|");

    return Promise.all(bodyIds.concat(headIds).map(Kit.asset)).then(function (assets) {
      var geos = Kit.kidGeoCache.get(key);
      if (!geos) {
        var drop = collectCoveredBones(bodyIds, A, names);
        var bp = assets.slice(0, bodyIds.length).map(function (a, i) {
          var slotDef = a && a.entry && a.entry.slot && C.wear_slots && C.wear_slots[a.entry.slot];
          var clsDef = a && a.entry && a.entry.class && C.classes && C.classes[a.entry.class];
          var frm = (slotDef && slotDef.frame) || (clsDef && clsDef.base === "ground" ? "ground" : "root");
          return { d: Kit.decode(a, lod), frame: frm, drop: i === 0 ? drop : null };
        });
        var hp = assets.slice(bodyIds.length).map(function (a, idxH) {
          var idH = headIds[idxH];
          return { d: Kit.decode(a, lod), frame: "head", bake: bake, isHeadMesh: idH === "kid_head", faceTraits: faceTraits };
        });
        geos = lod >= 2
          ? [mergeParts(bp.concat(hp), band, false)]
          : [mergeParts(bp, band, true)].concat(hp.length ? [mergeParts(hp, band, true)] : []);
        Kit.kidGeoCache.set(key, geos);
      }
      Kit.kidGeoCache.acquire(key);

      var sk = Kit.skeleton(band), grp = new T.Group();
      var pal = Kit.paletteFor(look.palette), meshes = [];
      grp.add(sk.root);
      guardSkeleton(sk.skeleton, grp);

      geos.forEach(function (g) {
        var mat = Kit.material(null, g.userData.shapes.length > 0, true);
        mat.uniforms.pal.value = pal;
        var m = new T.SkinnedMesh(g, mat);
        m.bind(sk.skeleton, new T.Matrix4());
        m.frustumCulled = false;
        grp.add(m);
        meshes.push(m);
      });

      var socks = {}, body = assets[0];
      Object.keys(body.sockets).forEach(function (nm) {
        var bn = C.kid_socket_bone[nm] || "root";
        var m9 = C.bands[band].bones[bn].m, a = C.kid_rest[bn], s = body.sockets[nm];
        var o = new T.Object3D();
        var rx = s.position.x - a[0], ry = s.position.y - a[1], rz = s.position.z - a[2];
        o.position.set(
          m9[0] * rx + m9[1] * ry + m9[2] * rz,
          m9[3] * rx + m9[4] * ry + m9[5] * rz,
          m9[6] * rx + m9[7] * ry + m9[8] * rz
        );
        o.quaternion.copy(s.quaternion);
        o.name = "sock_" + nm;
        sk.by[bn].add(o);
        socks[nm] = o;
      });

      var extra = (C.kid_extra_slots || []).filter(function (s) { return resolved.wear[s] && A[resolved.wear[s]]; }).slice(1);
      var budget = C.kid_dressed_tris[lod] + extra.reduce(function (n, s) {
        return n + C.classes[C.wear_slots[s].cls].tris[lod];
      }, 0) + (resolved.mobilityId && C.classes && C.classes.ride ? C.classes.ride.tris[lod] : 0);

      grp.userData = {
        kid: true,
        geoKey: key,
        band: band,
        lod: lod,
        budget: budget,
        bones: sk.by,
        skeleton: sk.skeleton,
        meshes: meshes,
        sockets: socks,
        tris: geos.reduce(function (n, g) { return n + g.userData.tris; }, 0),
        bytes: geos.reduce(function (n, g) { return n + g.userData.bytes; }, 0),
        legScale: C.bands[band].leg / C.bands.g23.leg,
        palette: pal
      };
      return grp;
    }).catch(function (err) {
      if (Kit._warnOnce) Kit._warnOnce("kid:" + key, "Failed to assemble kit kid; falling back to SD.Kid", err);
      if (look.noFallback) throw err;
      return Kit.fallbackKid ? Kit.fallbackKid(look) : null;
    });
  };

  Kit.releaseKid = function (kid) {
    if (!kid || !kid.userData || !kid.userData.kid) return;
    if (kid.userData.geoKey) Kit.kidGeoCache.release(kid.userData.geoKey);
    (kid.userData.meshes || []).forEach(function (m) {
      if (m && m.material && Kit.releaseMaterial) Kit.releaseMaterial(m.material);
    });
    kid.userData.geoKey = null;
  };

  Kit.clearKidGeo = function () {
    Kit.kidGeoCache.clear();
  };

  /* ---------- Face, Gaze, Pose ---------- */
  function setMorphs(kid, weights, prefix) {
    ((kid && kid.userData && kid.userData.meshes) || []).forEach(function (m) {
      var d = m.morphTargetDictionary;
      if (!d) return;
      Object.keys(d).forEach(function (k) {
        if (k.indexOf(prefix) === 0) m.morphTargetInfluences[d[k]] = weights[k] || 0;
      });
    });
  }

  Kit.setFace = function (kid, face, extra) {
    if (!kid || !kid.userData) return;
    var w = Object.assign({}, typeof face === "string" ? Kit.expression(face) : (face || {}), extra || {});
    setMorphs(kid, w, "x_");
    var gazeMap = Kit.manifest && Kit.manifest.contract && Kit.manifest.contract.expression_gaze;
    var g = typeof face === "string" && gazeMap && gazeMap[face];
    if (g) Kit.setGaze(kid, g[0], g[1]);
  };

  Kit.setGaze = function (kid, yaw, pitch) {
    if (!kid || !kid.userData || !kid.userData.bones || !Kit.manifest) return;
    var E = Kit.manifest.contract.eye_ball;
    var y = Math.max(-E.yaw_max, Math.min(E.yaw_max, yaw || 0)) * Math.PI / 180;
    var p = Math.max(-E.pitch_max, Math.min(E.pitch_max, pitch || 0)) * Math.PI / 180;
    var B = kid.userData.bones;
    ["eyeL", "eyeR"].forEach(function (n) {
      if (B[n]) {
        B[n].rotation.set(-p, y, 0, "YXZ");
        B[n].updateMatrix();
      }
    });
    if (kid.userData.skeleton) kid.userData.skeleton.sdDirty = true;
  };

  Kit.poseKid = function (kid, pose) {
    if (!kid || !kid.userData || !kid.userData.bones) return;
    var B = kid.userData.bones;
    pose = pose || {};
    Object.keys(B).forEach(function (n) {
      B[n].quaternion.set(0, 0, 0, 1);
      B[n].position.copy(B[n].userData.rest);
    });
    Object.keys(pose.bones || {}).forEach(function (n) {
      var q = pose.bones[n];
      if (B[n] && q) B[n].quaternion.set(q[0], q[1], q[2], q[3]);
    });
    if (pose.hips && B.hips) {
      var k = kid.userData.legScale || 1;
      B.hips.position.x += pose.hips[0] * k;
      B.hips.position.y += pose.hips[1] * k;
      B.hips.position.z += pose.hips[2] * k;
    }
    Object.keys(B).forEach(function (n) { B[n].updateMatrix(); });
    if (kid.userData.skeleton) kid.userData.skeleton.sdDirty = true;
    setMorphs(kid, pose.shapes || {}, "h_");
  };
})(window);
