/* Snow Day core: Live House-on-Screen Decorating (W-18).
 * Classic script (IIFE on window.SD.HomeDecorate, no ES modules/bundler, iOS 15.4-compatible).
 *
 * Cleanly layered over Town / UI / KitWorld without modifying ui.js, town.js, or kit_world.js:
 *   - Inert on pilot `/` and non-decorate views (zero visible HUD elements until opened).
 *   - When opened (directly via SD.HomeDecorate.open(), from Town's yard spot modal, or from
 *     the Closet Porch tab), smoothly frames & orbits the live 3D cabin in the upper ~65% of
 *     the viewport while sliding in a compact bottom-tray picker (zero overlapping cards,
 *     generous >= 44px touch targets, Escape / Done closes cleanly & restores camera/controls).
 *   - Kids watch roofs, lights, wreaths/doors, fences, yard creations, and big house themes
 *     swap live on their actual house on both `?kit=1` (live Pixar GLB swaps via SD.KitWorld)
 *     and safe fallback on standard mode (live SD.Town.refreshPorch + saved preferences).
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var HD = SD.HomeDecorate = SD.HomeDecorate || {};

  var HOME_POS = [0, 0, -51.5];
  var YAW_MIN = -0.85;
  var YAW_MAX = 0.85;
  var DEFAULT_YAW = 0.16;

  var CATEGORIES = [
    { id: "roof", label: "Roofs", icon: "🏠", dist: 23.0, lookY: 3.15 },
    { id: "lights", label: "Lights", icon: "✨", dist: 21.0, lookY: 2.65 },
    { id: "wreath", label: "Wreath & Door", icon: "🌿", dist: 16.0, lookY: 2.0 },
    { id: "fence", label: "Fences", icon: "🪵", dist: 24.0, lookY: 1.9 },
    { id: "yard", label: "Yard", icon: "⛄", dist: 23.5, lookY: 1.8 },
    { id: "theme", label: "Themes", icon: "🏰", dist: 24.5, lookY: 3.1 }
  ];

  var ROOF_OPTIONS = [
    { id: "plain", name: "Cozy Cabin", icon: "🏠", color: "#5b3a3a" },
    { id: "star", name: "Star Roof", icon: "⭐", color: "#3b5b9a" },
    { id: "candy", name: "Candy Cane", icon: "🍬", color: "#c94d5c" },
    { id: "rainbow", name: "Rainbow Shingles", icon: "🌈", color: "#e0a93b" },
    { id: "toadstool", name: "Toadstool Cap", icon: "🍄", color: "#c94c4c" },
    { id: "aurora", name: "Aurora Ridge", icon: "🌌", color: "#5df2b4" },
    { id: "icecrown", name: "Ice Crown", icon: "❄️", color: "#7fc4e0" },
    { id: "woolhat", name: "Knit Hat Roof", icon: "🧶", color: "#4b7ca8" }
  ];

  var FENCE_OPTIONS = [
    { id: "rail", name: "Timber Rail", icon: "🪵", color: "#8a5a3a" },
    { id: "picket", name: "Snow Picket", icon: "🏡", color: "#eef4fb" },
    { id: "fort", name: "Snow Castle Trim", icon: "🏰", color: "#7fc4e0" }
  ];

  var THEME_OPTIONS = [
    { id: "classic", name: "Classic Cabin", icon: "🏡", color: "#c1443f" },
    { id: "cat", name: "Kitty Cottage", icon: "🐱", color: "#f4a6bf" },
    { id: "dog", name: "Puppy Lodge", icon: "🐶", color: "#d8923a" },
    { id: "snowfort", name: "Snow Fort", icon: "⛄", color: "#bfe6f5" },
    { id: "icecastle", name: "Ice Castle", icon: "❄️", color: "#7fc4e0" },
    { id: "workshop", name: "Toy Workshop", icon: "🎁", color: "#2a7b52" },
    { id: "aquarium", name: "Winter Aquarium", icon: "🐠", color: "#3fa7a0" },
    { id: "gingerbread", name: "Gingerbread House", icon: "🍪", color: "#b9733f" },
    { id: "loglodge", name: "Alpine Log Lodge", icon: "🪵", color: "#9a6038" },
    { id: "observatory", name: "Starry Observatory", icon: "🔭", color: "#2d4074" },
    { id: "treehouse", name: "Pine Treehouse", icon: "🌲", color: "#23614b" }
  ];

  var DEFAULT_LIGHTS = [
    { id: "classic", name: "Party Bulbs", icon: "🎄", color: "#ff5a5a" },
    { id: "warm", name: "Warm Amber", icon: "🕯️", color: "#ffc666" },
    { id: "icy", name: "Icicle Blue", icon: "🧊", color: "#7cd4ff" },
    { id: "rainbow", name: "Aurora String", icon: "🌈", color: "#6ef3d6" },
    { id: "candy", name: "Candy Glow", icon: "🍭", color: "#ff6b9d" }
  ];

  var DEFAULT_WREATHS = [
    { id: "classic", name: "Classic Pine", icon: "🌿", color: "#24644a" },
    { id: "berry", name: "Winter Berry", icon: "🍒", color: "#d93a48" },
    { id: "gold", name: "Golden Bell", icon: "🔔", color: "#f2b82e" },
    { id: "snowflake", name: "Frosted Ice", icon: "❄️", color: "#8ad4ff" },
    { id: "lights", name: "Twinkle Wreath", icon: "💡", color: "#ffd34d" }
  ];

  var DEFAULT_DOORS = [
    { id: "classic", name: "Forest Pine", icon: "🚪", color: "#1f5245" },
    { id: "holly", name: "Holly Red", icon: "🎀", color: "#b82938" },
    { id: "gold", name: "Sunburst Gold", icon: "🌟", color: "#d99b26" },
    { id: "starry", name: "Midnight Star", icon: "🌌", color: "#263f7d" },
    { id: "candy", name: "Peppermint", icon: "🍬", color: "#d93a48" }
  ];

  var DEFAULT_SPOTS = [
    { id: "porchLeft", label: "Left Porch" },
    { id: "porchRight", label: "Right Porch" },
    { id: "lawnLeft", label: "Left Lawn" },
    { id: "lawnCenter", label: "Walkway" },
    { id: "lawnRight", label: "Right Lawn" }
  ];

  var DEFAULT_YARD = [
    { id: "none", name: "Clear Spot", icon: "❄️", color: "#dbe9f8" },
    { id: "mini_pine", name: "Cozy Mini Pine", icon: "🌲", color: "#24644a" },
    { id: "snow_lantern", name: "Snow Lantern", icon: "🏮", color: "#ffcf4a" },
    { id: "gift_stack", name: "Gift Stack", icon: "🎁", color: "#d93a48" }
  ];

  HD.CATEGORIES = CATEGORIES;
  HD.ROOF_OPTIONS = ROOF_OPTIONS;
  HD.FENCE_OPTIONS = FENCE_OPTIONS;
  HD.THEME_OPTIONS = THEME_OPTIONS;

  var state = {
    open: false,
    cat: "roof",
    spotId: "lawnLeft",
    yaw: DEFAULT_YAW,
    targetYaw: DEFAULT_YAW,
    curPos: null,
    curLook: null,
    savedCamPos: null,
    savedCamLook: null,
    savedPtr: null,
    savedHudHidden: null,
    savedDockHidden: null,
    savedSoundHidden: null,
    savedPinsState: null,
    updater: null,
    keyHandler: null,
    dragActive: false,
    dragLastX: 0,
    onClose: null,
    kitPreviewMesh: null,
    kitPreviewOrig: null,
    kitReqId: 0,
    picks: {
      roof: "plain",
      fence: "rail",
      theme: "classic"
    }
  };

  function isKitOn() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function hexCss(c) {
    if (typeof c === "string") return c;
    if (typeof c === "number") {
      var s = (c & 0xffffff).toString(16);
      while (s.length < 6) s = "0" + s;
      return "#" + s;
    }
    return "#8ad4ff";
  }

  function getPlayer() {
    return (SD.save && SD.save.player) || null;
  }

  function getPorch() {
    var p = getPlayer();
    if (!p) return {};
    if (SD.save && typeof SD.save.normPorch === "function") {
      return SD.save.normPorch(p.porch);
    }
    return p.porch || {};
  }

  function readHomeExtras() {
    var p = getPlayer();
    var raw = (p && p.porch) || {};
    var eq = (p && p.equip) || {};
    return {
      roof: raw.roof || eq.homeRoof || state.picks.roof || "plain",
      fence: raw.fence || eq.homeFence || state.picks.fence || "rail",
      theme: raw.theme || eq.homeTheme || state.picks.theme || "classic"
    };
  }

  function saveHomeExtra(key, val) {
    state.picks[key] = val;
    var p = getPlayer();
    if (!p) return;
    p.porch = p.porch || {};
    p.porch[key] = val;
    p.equip = p.equip || {};
    var eqKey = key === "roof" ? "homeRoof" : (key === "fence" ? "homeFence" : "homeTheme");
    if (val === "plain" || val === "rail" || val === "classic") delete p.equip[eqKey];
    else p.equip[eqKey] = val;
    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (e) {}
    }
  }

  function getHomeAnchor() {
    var orig = state.kitPreviewOrig || findTownKitHouse();
    if (orig && orig.position && (orig.position.x !== 0 || orig.position.z !== 0)) {
      return [orig.position.x, orig.position.y, orig.position.z];
    }
    var pa = SD.Town && SD.Town.porchAnchor;
    if (pa && typeof pa.getWorldPosition === "function" && global.THREE && global.THREE.Vector3) {
      var v = new global.THREE.Vector3();
      pa.getWorldPosition(v);
      if (v.x !== 0 || v.z !== 0) return [v.x, v.y, v.z];
    }
    if (pa && pa.position && (pa.position.x !== 0 || pa.position.z !== 0)) {
      return [pa.position.x, pa.position.y, pa.position.z];
    }
    return HOME_POS.slice();
  }

  function getCatDef(id) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return CATEGORIES[0];
  }

  /** Compute camera [pos, look] framing the cabin in the upper viewport above the compact bottom tray. */
  function computeCameraPose(catId, yaw, anchor) {
    var def = getCatDef(catId);
    var h = anchor || getHomeAnchor();
    var yClamped = clamp(yaw, YAW_MIN, YAW_MAX);
    var dist = def.dist;
    var lookY = def.lookY;
    // Lower look target slightly so the house sits comfortably above the bottom tray
    var camY = h[1] + lookY + dist * 0.19;
    var pos = [
      h[0] + Math.sin(yClamped) * dist,
      camY,
      h[2] + 3.2 + Math.cos(yClamped) * dist
    ];
    var look = [
      h[0],
      h[1] + lookY - 1.05,
      h[2] + 2.4
    ];
    return { pos: pos, look: look };
  }

  HD.computeCameraPose = computeCameraPose;

  function applyCamera(dt, snap) {
    var E = SD.E;
    if (!E || typeof E.setCamera !== "function") return;
    var reduce = !!(E.reduceMotion);
    var immediate = !!snap || reduce;
    if (immediate) {
      state.yaw = state.targetYaw;
    } else {
      var k = 1 - Math.exp(-(dt || 0.016) * 7.5);
      state.yaw += (state.targetYaw - state.yaw) * k;
    }
    var pose = computeCameraPose(state.cat, state.yaw);
    if (!state.curPos || immediate) {
      state.curPos = pose.pos.slice();
      state.curLook = pose.look.slice();
    } else {
      var ck = 1 - Math.exp(-(dt || 0.016) * 6.5);
      for (var i = 0; i < 3; i++) {
        state.curPos[i] += (pose.pos[i] - state.curPos[i]) * ck;
        state.curLook[i] += (pose.look[i] - state.curLook[i]) * ck;
      }
    }
    E.setCamera(state.curPos, state.curLook, true);
  }

  /* ---------- Live 3D House Swap under ?kit=1 (Roofs, Fences, Themes) ---------- */
  function findTownKitHouse() {
    var sc = SD.E && SD.E.scene;
    if (!sc || typeof sc.getObjectByName !== "function") return null;
    return sc.getObjectByName("sd_kit_house_0") || null;
  }

  function applyKitHouseLive() {
    if (!isKitOn() || !SD.KitWorld || typeof SD.KitWorld.buildThemedHome !== "function") return Promise.resolve(false);
    var sc = SD.E && SD.E.scene;
    if (!sc) return Promise.resolve(false);
    var ex = readHomeExtras();
    var reqId = ++state.kitReqId;
    var orig = state.kitPreviewOrig || findTownKitHouse();
    if (orig) state.kitPreviewOrig = orig;

    var useTheme = ex.theme && ex.theme !== "classic";
    var opts = {
      lod: 0,
      scale: 0.90,
      roof: ex.roof || "plain",
      bigPorch: ex.fence === "picket",
      castleTrim: ex.fence === "fort",
      fence: true,
      porchLights: true,
      dress: []
    };
    return SD.KitWorld.buildThemedHome(useTheme ? ex.theme : null, opts).then(function (grp) {
      if (!grp || reqId !== state.kitReqId) {
        if (grp && SD.KitWorld.releaseHome) SD.KitWorld.releaseHome(grp);
        return false;
      }
      if (state.kitPreviewMesh && SD.KitWorld.releaseHome) {
        SD.KitWorld.releaseHome(state.kitPreviewMesh);
        state.kitPreviewMesh = null;
      }
      var h = getHomeAnchor();
      grp.position.set(h[0], h[1], h[2]);
      grp.rotation.y = 0;
      var parent = (SD.E && SD.E.world) || sc;
      if (orig) orig.visible = false;
      parent.add(grp);
      if (typeof grp.updateMatrixWorld === "function") grp.updateMatrixWorld(true);
      state.kitPreviewMesh = grp;
      return true;
    }).catch(function () { return false; });
  }

  /* ---------- Catalog Helpers ---------- */
  function getCatalog() {
    return (SD.PORCH_CATALOG) || (SD.Town && SD.Town.PORCH_DECO_CATALOG) || {};
  }

  function getYardSpots() {
    return (SD.Town && Array.isArray(SD.Town.HOME_SPOTS) && SD.Town.HOME_SPOTS.length) ? SD.Town.HOME_SPOTS : DEFAULT_SPOTS;
  }

  function getItemsForCategory(cat) {
    var catalog = getCatalog();
    var p = getPlayer();
    var S = SD.save;
    if (cat === "roof") return ROOF_OPTIONS;
    if (cat === "fence") return FENCE_OPTIONS;
    if (cat === "theme") return THEME_OPTIONS;
    if (cat === "lights") {
      var list = (Array.isArray(catalog.lights) && catalog.lights.length) ? catalog.lights : DEFAULT_LIGHTS;
      return list.map(function (it) {
        return { id: it.id, name: it.name, icon: it.icon || "✨", color: hexCss(it.color), porchKey: "lights", owned: isPorchItemOwned("lights", it, p, S) };
      });
    }
    if (cat === "wreath") {
      var wreaths = (Array.isArray(catalog.wreath) && catalog.wreath.length) ? catalog.wreath : DEFAULT_WREATHS;
      var doors = (Array.isArray(catalog.door) && catalog.door.length) ? catalog.door : DEFAULT_DOORS;
      var out = [];
      wreaths.forEach(function (it) {
        out.push({ id: "wreath:" + it.id, rawId: it.id, name: it.name, icon: it.icon || "🌿", color: hexCss(it.color), porchKey: "wreath", owned: isPorchItemOwned("wreath", it, p, S) });
      });
      doors.forEach(function (it) {
        out.push({ id: "door:" + it.id, rawId: it.id, name: it.name + " Door", icon: it.icon || "🚪", color: hexCss(it.color), porchKey: "door", owned: isPorchItemOwned("door", it, p, S) });
      });
      return out;
    }
    if (cat === "yard") {
      var raw = (Array.isArray(catalog.yard) && catalog.yard.length) ? catalog.yard : DEFAULT_YARD;
      var yOut = [{ id: "none", name: "Clear Spot", icon: "❄️", color: "#dbe9f8", owned: true }];
      raw.forEach(function (it) {
        if (!it || it.id === "none") return;
        var owned = isPorchItemOwned("yard", it, p, S);
        if (it.secretReward && !owned) return;
        yOut.push({ id: it.id, name: it.name, icon: it.icon || "⛄", color: hexCss(it.color), owned: owned });
      });
      return yOut;
    }
    return [];
  }

  function isPorchItemOwned(cat, it, p, S) {
    if (!it) return false;
    if (!it.price && !it.secretReward) return true;
    if (!S || typeof S.owns !== "function" || !p) return true;
    var key = it.key || ("porch:" + cat + ":" + it.id);
    if (S.owns(key, p)) return true;
    if (cat === "yard" && (S.owns("yard:" + it.id, p) || S.owns("porch:yardProp:" + it.id, p))) return true;
    return false;
  }

  function isOptionActive(cat, item) {
    var porch = getPorch();
    var ex = readHomeExtras();
    if (cat === "roof") return ex.roof === item.id;
    if (cat === "fence") return ex.fence === item.id;
    if (cat === "theme") return ex.theme === item.id;
    if (cat === "lights") return (porch.lights || "classic") === item.id;
    if (cat === "wreath") {
      if (item.porchKey === "door") return (porch.door || "classic") === item.rawId;
      return (porch.wreath || "classic") === item.rawId;
    }
    if (cat === "yard") {
      var cur = (porch.spots && porch.spots[state.spotId]) || "none";
      return cur === item.id;
    }
    return false;
  }

  /* ---------- Apply Live Selection ---------- */
  HD.applyOption = function (cat, itemId) {
    var items = getItemsForCategory(cat);
    var item = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === itemId || items[i].rawId === itemId) { item = items[i]; break; }
    }
    if (!item) return false;
    if (item.owned === false) {
      if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
      if (SD.UI && SD.UI.toast) SD.UI.toast("Unlock " + item.name + " in Winter Lodge!");
      return false;
    }
    if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
    var p = getPlayer();

    if (cat === "roof" || cat === "fence" || cat === "theme") {
      saveHomeExtra(cat, item.id);
      if (cat === "roof" && readHomeExtras().theme !== "classic") {
        saveHomeExtra("theme", "classic");
      }
      if (isKitOn()) {
        applyKitHouseLive();
      } else if (SD.Town && typeof SD.Town.refreshPorch === "function" && p) {
        SD.Town.refreshPorch(p);
      }
      if (SD.UI && SD.UI.toast) SD.UI.toast(item.icon + " " + item.name + " applied!");
    } else if (cat === "lights") {
      if (SD.save && typeof SD.save.setPorch === "function") SD.save.setPorch({ lights: item.id });
      if (SD.Town && typeof SD.Town.refreshPorch === "function" && p) SD.Town.refreshPorch(p);
      if (SD.UI && SD.UI.toast) SD.UI.toast(item.icon + " " + item.name + " lights on!");
    } else if (cat === "wreath") {
      var key = item.porchKey || "wreath";
      var val = item.rawId || item.id;
      var patch = {};
      patch[key] = val;
      if (SD.save && typeof SD.save.setPorch === "function") SD.save.setPorch(patch);
      if (SD.Town && typeof SD.Town.refreshPorch === "function" && p) SD.Town.refreshPorch(p);
      if (SD.UI && SD.UI.toast) SD.UI.toast(item.icon + " " + item.name + " placed!");
    } else if (cat === "yard") {
      if (SD.save && typeof SD.save.setYardSpot === "function") {
        SD.save.setYardSpot(state.spotId, item.id);
      }
      if (SD.Town && typeof SD.Town.refreshPorch === "function" && p) SD.Town.refreshPorch(p);
      if (SD.UI && SD.UI.toast) SD.UI.toast(item.id === "none" ? "Spot cleared!" : (item.icon + " " + item.name + " placed!"));
    }

    if (SD.A && SD.A.sfx && SD.A.sfx.sparkle) {
      try { SD.A.sfx.sparkle(); } catch (e) {}
    }
    renderTray();
    return true;
  };

  HD.selectCategory = function (catId) {
    state.cat = getCatDef(catId).id;
    applyCamera(0, !!(SD.E && SD.E.reduceMotion));
    renderTray();
    return state.cat;
  };

  HD.selectSpot = function (spotId) {
    state.spotId = spotId || "lawnLeft";
    renderTray();
    return state.spotId;
  };

  HD.orbit = function (deltaYaw) {
    state.targetYaw = clamp(state.targetYaw + (Number(deltaYaw) || 0), YAW_MIN, YAW_MAX);
    applyCamera(0, !!(SD.E && SD.E.reduceMotion));
    return state.targetYaw;
  };

  /* ---------- Compact Bottom-Tray DOM & Styles ---------- */
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("sdHomeDecorateStyle")) return;
    var st = document.createElement("style");
    st.id = "sdHomeDecorateStyle";
    st.textContent =
      "#homeDecorateTray{position:fixed;left:0;right:0;bottom:0;z-index:56;padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));background:linear-gradient(180deg,rgba(247,251,255,.94),rgba(232,243,255,.97));border-top:3px solid rgba(29,43,79,.16);box-shadow:0 -10px 30px rgba(17,29,58,.24);font-family:inherit;color:#1d2b4f;max-height:38vh;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;transform:translateY(0);transition:transform .22s ease;}" +
      "#homeDecorateTray[hidden]{display:none !important;}" +
      ".hd-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:nowrap;}" +
      ".hd-tabs{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;flex:1 1 auto;padding:2px 0;}" +
      ".hd-tabs::-webkit-scrollbar{display:none;}" +
      ".hd-tab{flex:0 0 auto;min-height:44px;min-width:44px;padding:6px 12px;border-radius:999px;border:2px solid rgba(29,43,79,.15);background:#fff;color:#1d2b4f;font:700 .88rem/1.1 inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;}" +
      ".hd-tab[aria-selected='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;}" +
      ".hd-ctrls{display:flex;align-items:center;gap:6px;flex:0 0 auto;}" +
      ".hd-orb{min-width:44px;min-height:44px;padding:0 10px;border-radius:12px;border:2px solid rgba(29,43,79,.16);background:#fff;color:#1d2b4f;font:800 1.05rem/1 inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}" +
      ".hd-done{min-width:78px;min-height:44px;padding:8px 16px;border-radius:999px;border:none;background:#1f7a48;color:#fff;font:800 .92rem/1 inherit;cursor:pointer;box-shadow:0 3px 0 #145330;}" +
      ".hd-spots{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;}" +
      ".hd-spots[hidden]{display:none;}" +
      ".hd-spot-btn{flex:0 0 auto;min-height:44px;padding:6px 12px;border-radius:12px;border:2px solid rgba(29,43,79,.15);background:#f1f6fd;color:#1d2b4f;font:700 .82rem/1 inherit;cursor:pointer;white-space:nowrap;}" +
      ".hd-spot-btn[aria-pressed='true']{background:#3f8fe0;color:#fff;border-color:#2c6bb8;}" +
      ".hd-cards{display:flex;align-items:stretch;gap:8px;overflow-x:auto;padding:2px 2px 4px;scrollbar-width:thin;}" +
      ".hd-card{flex:1 0 132px;max-width:162px;min-height:92px;padding:8px 8px;border-radius:16px;border:2px solid rgba(29,43,79,.14);background:#fff;color:#1d2b4f;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;box-sizing:border-box;position:relative;}" +
      ".hd-card[aria-pressed='true']{border-color:#1f7a48;background:#eaf8f0;box-shadow:0 3px 0 rgba(31,122,72,.22);}" +
      ".hd-card.hd-locked{opacity:.68;background:#f3f5fa;}" +
      ".hd-card-ic{font-size:1.55rem;line-height:1;width:36px;height:36px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;border:2px solid rgba(29,43,79,.12);background:#f6f9ff;flex:0 0 auto;}" +
      ".hd-card-nm{font:700 .78rem/1.15 inherit;max-width:100%;min-height:1.15em;white-space:normal;overflow-wrap:break-word;display:flex;align-items:center;justify-content:center;}" +
      ".hd-card-tag{font:800 .7rem/1 inherit;color:#1f7a48;}" +
      ".hd-card.hd-locked .hd-card-tag{color:#5e6c87;}" +
      "body.sd-hd-open .town-pins,body.sd-hd-open #tmTour{opacity:0 !important;pointer-events:none !important;visibility:hidden !important;}" +
      "#yardSpotModal.sd-hd-live{background:transparent !important;align-items:flex-end !important;pointer-events:none;}" +
      "#yardSpotModal.sd-hd-live .yard-spot-card{pointer-events:auto;max-height:42vh;margin-bottom:8px;width:min(96vw,780px);}" +
      ".hd-launch-btn{min-height:44px;padding:6px 12px;border-radius:999px;border:2px solid #1f7a48;background:#eaf8f0;color:#145330;font:800 .85rem/1 inherit;cursor:pointer;margin-left:auto;margin-right:8px;}";
    (document.head || document.documentElement).appendChild(st);
  }

  function ensureTrayEl() {
    if (typeof document === "undefined") return null;
    ensureStyles();
    var el = document.getElementById("homeDecorateTray");
    if (el) return el;
    el = document.createElement("section");
    el.id = "homeDecorateTray";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Decorate Your House");
    el.hidden = true;
    el.innerHTML =
      "<div class='hd-top'>" +
      "<div class='hd-tabs' id='hdTabs' role='tablist'></div>" +
      "<div class='hd-ctrls'>" +
      "<button type='button' class='hd-orb' id='hdOrbL' aria-label='Orbit house left'>⟲</button>" +
      "<button type='button' class='hd-orb' id='hdOrbR' aria-label='Orbit house right'>⟳</button>" +
      "<button type='button' class='hd-done' id='hdDone'>Done</button>" +
      "</div>" +
      "</div>" +
      "<div class='hd-spots' id='hdSpots' hidden></div>" +
      "<div class='hd-cards' id='hdCards'></div>";
    document.body.appendChild(el);
    var orbL = document.getElementById("hdOrbL");
    var orbR = document.getElementById("hdOrbR");
    var done = document.getElementById("hdDone");
    if (orbL) orbL.onclick = function () { HD.orbit(-0.28); };
    if (orbR) orbR.onclick = function () { HD.orbit(0.28); };
    if (done) done.onclick = function () { HD.close(); };
    return el;
  }

  function renderTray() {
    if (!state.open || typeof document === "undefined") return;
    var tray = ensureTrayEl();
    if (!tray) return;
    var tabsEl = document.getElementById("hdTabs");
    var spotsEl = document.getElementById("hdSpots");
    var cardsEl = document.getElementById("hdCards");
    if (!tabsEl || !cardsEl) return;

    tabsEl.innerHTML = "";
    CATEGORIES.forEach(function (cat) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "hd-tab";
      b.dataset.cat = cat.id;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(state.cat === cat.id));
      b.innerHTML = "<span aria-hidden='true'>" + cat.icon + "</span><span>" + cat.label + "</span>";
      b.onclick = function () {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        HD.selectCategory(cat.id);
      };
      tabsEl.appendChild(b);
    });

    if (spotsEl) {
      if (state.cat === "yard") {
        spotsEl.hidden = false;
        spotsEl.innerHTML = "";
        getYardSpots().forEach(function (sp) {
          var sb = document.createElement("button");
          sb.type = "button";
          sb.className = "hd-spot-btn";
          sb.dataset.spot = sp.id;
          sb.setAttribute("aria-pressed", String(state.spotId === sp.id));
          sb.textContent = sp.label || sp.id;
          sb.onclick = function () {
            if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
            HD.selectSpot(sp.id);
          };
          spotsEl.appendChild(sb);
        });
      } else {
        spotsEl.hidden = true;
        spotsEl.innerHTML = "";
      }
    }

    cardsEl.innerHTML = "";
    var items = getItemsForCategory(state.cat);
    items.forEach(function (it) {
      var active = isOptionActive(state.cat, it);
      var locked = it.owned === false;
      var card = document.createElement("button");
      card.type = "button";
      card.className = "hd-card" + (locked ? " hd-locked" : "");
      card.dataset.id = it.id;
      card.setAttribute("aria-pressed", String(active));
      var tag = active ? "On house ✓" : (locked ? "🔒 Lodge" : "Try on");
      card.innerHTML =
        "<span class='hd-card-ic' aria-hidden='true' style='border-color:" + (it.color || "#8ad4ff") + "'>" + (it.icon || "✨") + "</span>" +
        "<span class='hd-card-nm'>" + String(it.name || it.id) + "</span>" +
        "<span class='hd-card-tag'>" + tag + "</span>";
      card.onclick = function () { HD.applyOption(state.cat, it.id); };
      cardsEl.appendChild(card);
    });
  }

  /* ---------- Open / Close Lifecycle ---------- */
  HD.open = function (opts) {
    opts = opts || {};
    var tray = ensureTrayEl();
    if (!state.open) {
      var E = SD.E;
      if (E && E.camera && E.camera.position) {
        state.savedCamPos = [E.camera.position.x, E.camera.position.y, E.camera.position.z];
      }
      if (E) {
        state.savedPtr = E.pointerHandler;
        E.pointerHandler = function (ev) {
          if (!state.open || !ev) return;
          if (ev.type === "down") {
            state.dragActive = true;
            state.dragLastX = ev.x;
          } else if (ev.type === "move" && state.dragActive) {
            var dx = ev.x - state.dragLastX;
            state.dragLastX = ev.x;
            HD.orbit(-dx * 0.0055);
          } else if (ev.type === "up") {
            state.dragActive = false;
          }
        };
      }
      if (typeof document !== "undefined") {
        var dock = document.getElementById("dock");
        var hud = document.getElementById("hud");
        var snd = document.getElementById("soundBtn");
        state.savedDockHidden = dock ? dock.hidden : null;
        state.savedHudHidden = hud ? hud.hidden : null;
        state.savedSoundHidden = snd ? snd.hidden : null;
        if (dock) dock.hidden = true;
        if (hud) hud.hidden = true;
        if (snd) snd.hidden = true;
        if (document.body && document.body.classList) document.body.classList.add("sd-hd-open");
        var pins = typeof document.querySelectorAll === "function" ? document.querySelectorAll(".town-pins") : [];
        state.savedPinsState = [];
        for (var pi = 0; pi < pins.length; pi++) {
          state.savedPinsState.push({ el: pins[pi], hidden: pins[pi].hidden });
          pins[pi].hidden = true;
        }
      }
      var regUpdate = (E && typeof E.onLiveUpdate === "function") ? E.onLiveUpdate : (E && typeof E.onUpdate === "function" ? E.onUpdate : null);
      if (regUpdate) {
        state.updaterIsLive = (regUpdate === E.onLiveUpdate);
        state.updater = regUpdate(function (dt, t) {
          if (!state.open) return "done";
          applyCamera(dt, false);
          if (state.kitPreviewMesh && SD.KitWorld && typeof SD.KitWorld.tickHome === "function") {
            SD.KitWorld.tickHome(state.kitPreviewMesh, t || 0);
          }
        });
      }
      if (typeof global.addEventListener === "function") {
        state.keyHandler = function (e) {
          if (!state.open) return;
          var key = e.key || e.code;
          if (key === "Escape") {
            if (e.preventDefault) e.preventDefault();
            HD.close();
          } else if (key === "ArrowLeft" || key === "a" || key === "A" || e.code === "KeyA") {
            if (e.preventDefault) e.preventDefault();
            HD.orbit(-0.18);
          } else if (key === "ArrowRight" || key === "d" || key === "D" || e.code === "KeyD") {
            if (e.preventDefault) e.preventDefault();
            HD.orbit(0.18);
          }
        };
        global.addEventListener("keydown", state.keyHandler);
      }
    }

    state.open = true;
    state.cat = opts.category ? getCatDef(opts.category).id : state.cat;
    if (opts.spotId) state.spotId = opts.spotId;
    state.targetYaw = opts.yaw != null ? clamp(opts.yaw, YAW_MIN, YAW_MAX) : DEFAULT_YAW;
    state.onClose = typeof opts.onClose === "function" ? opts.onClose : null;
    if (tray) tray.hidden = false;
    applyCamera(0, true);
    renderTray();
    if (SD.A && SD.A.sfx && SD.A.sfx.pop) SD.A.sfx.pop();
    return true;
  };

  HD.close = function () {
    if (!state.open) return false;
    state.open = false;
    state.dragActive = false;
    var tray = typeof document !== "undefined" ? document.getElementById("homeDecorateTray") : null;
    if (tray) tray.hidden = true;
    var E = SD.E;
    if (E) {
      if (state.updater) {
        if (state.updaterIsLive && typeof E.offLiveUpdate === "function") E.offLiveUpdate(state.updater);
        else if (typeof E.offUpdate === "function") E.offUpdate(state.updater);
      }
      state.updater = null;
      state.updaterIsLive = false;
      E.pointerHandler = state.savedPtr;
      if (state.savedCamPos && typeof E.setCamera === "function") {
        var h = getHomeAnchor();
        E.setCamera(state.savedCamPos, [h[0], 2.0, h[2] + 6.0], true);
      }
    }
    state.savedPtr = null;
    state.savedCamPos = null;
    state.curPos = null;
    state.curLook = null;
    if (state.keyHandler && typeof global.removeEventListener === "function") {
      global.removeEventListener("keydown", state.keyHandler);
      state.keyHandler = null;
    }
    if (typeof document !== "undefined") {
      var dock = document.getElementById("dock");
      var hud = document.getElementById("hud");
      var snd = document.getElementById("soundBtn");
      if (dock && state.savedDockHidden !== null) dock.hidden = state.savedDockHidden;
      if (hud && state.savedHudHidden !== null) hud.hidden = state.savedHudHidden;
      if (snd && state.savedSoundHidden !== null) snd.hidden = state.savedSoundHidden;
      if (document.body && document.body.classList) document.body.classList.remove("sd-hd-open");
      if (state.savedPinsState) {
        for (var pi = 0; pi < state.savedPinsState.length; pi++) {
          state.savedPinsState[pi].el.hidden = state.savedPinsState[pi].hidden;
        }
        state.savedPinsState = null;
      }
    }
    if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
    var cb = state.onClose;
    state.onClose = null;
    if (cb) {
      try { cb(); } catch (e) {}
    }
    return true;
  };

  HD.isOpen = function () {
    return !!state.open;
  };

  HD.getState = function () {
    return {
      open: !!state.open,
      category: state.cat,
      spotId: state.spotId,
      yaw: state.yaw,
      targetYaw: state.targetYaw,
      kit: isKitOn(),
      picks: readHomeExtras()
    };
  };

  /* ---------- Non-invasive integration with Town's Yard Spot Modal (preserves #yardSpotModal & #ysGrid) ---------- */
  HD.attach = function () {
    if (!SD.UI || typeof SD.UI.openYardSpot !== "function" || SD.UI.openYardSpot._homeDecorateWrapped) return false;
    var origOpenYardSpot = SD.UI.openYardSpot;
    var wrapped = function (slotId, slotLabel, onSave) {
      var res = origOpenYardSpot.apply(this, arguments);
      if (typeof document === "undefined") return res;
      var modal = document.getElementById("yardSpotModal");
      if (!modal || modal.hidden) return res;
      ensureStyles();
      // Keep the cabin visible above the compact yard-spot drawer when in Town
      var inTown = !!(SD.App && SD.App.mode === "hub");
      if (inTown) {
        modal.classList.add("sd-hd-live");
        var head = modal.querySelector(".ys-head");
        var closeBtn = document.getElementById("ysClose");
        if (head && !head.querySelector(".hd-launch-btn")) {
          var launch = document.createElement("button");
          launch.type = "button";
          launch.className = "hd-launch-btn";
          launch.textContent = "🏡 Full House";
          launch.onclick = function () {
            modal.hidden = true;
            modal.classList.remove("sd-hd-live");
            HD.open({ category: "yard", spotId: slotId || "lawnLeft" });
          };
          head.insertBefore(launch, closeBtn || null);
        }
        // Frame cabin softly while the yard spot drawer is visible (cleans up automatically when hidden)
        var regModalUpdate = (SD.E && typeof SD.E.onLiveUpdate === "function") ? SD.E.onLiveUpdate : (SD.E && typeof SD.E.onUpdate === "function" ? SD.E.onUpdate : null);
        if (regModalUpdate && !modal._hdFraming) {
          modal._hdFraming = true;
          var prevYaw = state.yaw;
          state.cat = "yard";
          state.yaw = DEFAULT_YAW;
          state.targetYaw = DEFAULT_YAW;
          regModalUpdate(function (dt) {
            if (modal.hidden) {
              modal.classList.remove("sd-hd-live");
              modal._hdFraming = false;
              state.yaw = prevYaw;
              return "done";
            }
            applyCamera(dt, false);
          });
        }
      }
      return res;
    };
    wrapped._homeDecorateWrapped = true;
    SD.UI.openYardSpot = wrapped;
    return true;
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { HD.attach(); });
    } else {
      HD.attach();
    }
  }
})(window);
