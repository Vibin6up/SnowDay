/* Snow Day core: Weather Station, Snow Post Office & Interactive Winter Mailbox (M8 Track 4: W-28, W-35, W-36, A-56).
 * Classic script (IIFE on window.SD.WinterPlaces, no ES modules/bundler, iOS 15.4-compatible).
 * Strictly gated behind SD.Kit && SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1") for all Town mounts & hooks.
 * When disabled (pilot "/"): ZERO fetches, ZERO mesh mounts, ZERO DOM/HUD mutations, ZERO change to pilot behavior.
 *
 * Rules upheld strictly:
 *   - Strictly 2 static draw calls total in Town (1 per sculpted kiosk: prop_post_office & prop_weather_station)
 *   - Clean teardown on Town exit (removes meshes, releases materials, closes modal)
 *   - Zero free text, zero chat, zero <input>/<textarea>, zero visible grade/level strings (D60)
 *   - Keyboard & touch accessible (>= 44px hit targets, Escape closes, focus restore, reduceMotion/calm safe)
 */
(function (global) {
  "use strict";

  var SD = global.SD = global.SD || {};
  var WP = SD.WinterPlaces = SD.WinterPlaces || {};
  var doc = typeof document !== "undefined" ? document : null;

  /* ---------- Open Village Square fringe spots (verified >= 4.0u clear of roads, benches, lamps, trees, Neighborhood Tree) ---------- */
  var PLACE_SPECS = [
    {
      id: "prop_post_office",
      key: "post_office",
      name: "sd_kit_prop_post_office",
      title: "Snow Post Office",
      icon: "📮",
      x: -7.2,
      y: 0.0,
      z: 2.2,
      ry: 2.45,
      scale: [1.0, 1.0, 1.0],
      lod: 0,
      stand: [-5.2, 0.0],
      pal: {}
    },
    {
      id: "prop_weather_station",
      key: "weather_station",
      name: "sd_kit_prop_weather_station",
      title: "Alpine Weather Station",
      icon: "🌤️",
      x: 11.2,
      y: 0.0,
      z: 2.2,
      ry: -2.45,
      scale: [1.0, 1.0, 1.0],
      lod: 0,
      stand: [9.2, 0.0],
      pal: {}
    }
  ];

  /* Closed-set positive teacher coin-gift labels (zero arbitrary free text echoed into UI). */
  var GIFT_REASON_MAP = {
    great_effort: "Great Effort!",
    effort: "Great Effort!",
    kind_helper: "Kind Helper!",
    kindness: "Kind Helper!",
    helper: "Kind Helper!",
    team_star: "Team Star!",
    teamwork: "Team Star!",
    creative: "Creative Spark!",
    winter_cheer: "Winter Cheer!",
    cheer: "Winter Cheer!",
    star: "Gold Star Bonus!",
    bonus: "Gold Star Bonus!"
  };

  /* Fallback copy of SD.Stickers.CATALOG (exact same 8 closed-set positive icons when offline/guest). */
  var FALLBACK_STICKERS = [
    { id: "snowflake", label: "Snowflake", emoji: "❄️" },
    { id: "heart",     label: "Heart",     emoji: "❤️" },
    { id: "star",      label: "Star",      emoji: "⭐" },
    { id: "cocoa",     label: "Cocoa",     emoji: "☕" },
    { id: "snowman",   label: "Snowman",   emoji: "⛄" },
    { id: "mitten",    label: "Mitten",    emoji: "🧤" },
    { id: "bell",      label: "Bell",      emoji: "🔔" },
    { id: "sparkle",   label: "Sparkle",   emoji: "✨" }
  ];

  /* 4 storybook winter forecast periods mapped cleanly from live SD.WeatherDirector states. */
  var FORECAST_SLOTS = [
    {
      id: "morning",
      label: "Morning",
      icon: "☀️",
      headline: "Crisp Alpine Sun",
      blurb: "Bright blue sky and sparkling fresh snow across Village Square.",
      barometer: "Rising Bright",
      tip: "Great light for sled runs and rolling giant snowballs!"
    },
    {
      id: "flurry",
      label: "Flurry",
      icon: "🌨️",
      headline: "Cozy Snow Flurry",
      blurb: "Soft swirling snowflakes drift past the pine boughs and lanterns.",
      barometer: "Snowy Dip",
      tip: "Warm up by the Village Square firepit or grab a cup of hot cocoa!"
    },
    {
      id: "golden_dusk",
      label: "Golden Dusk",
      icon: "🌇",
      headline: "Golden Dusk",
      blurb: "Warm peach sunlight softens the valley as village porch lights glow.",
      barometer: "Warm & Steady",
      tip: "Look for golden reflections across the frozen skating pond!"
    },
    {
      id: "aurora_night",
      label: "Aurora Night",
      icon: "🌌",
      headline: "Aurora Night",
      blurb: "Shimmering green and violet northern lights ribbon across the stars.",
      barometer: "Crisp & Clear",
      tip: "Tilt the sky view up to watch the northern lights dance!"
    }
  ];

  WP.PLACE_SPECS = PLACE_SPECS;
  WP.FORECAST_SLOTS = FORECAST_SLOTS;
  WP.GIFT_REASON_MAP = GIFT_REASON_MAP;
  WP._mounted = [];
  WP._lastRoot = null;
  WP._stats = { mounted: 0, teardowns: 0, mailboxOpens: 0, weatherOpens: 0 };

  var _teacherGifts = [];
  var _modalEl = null;
  var _modalOpen = false;
  var _activeTab = "mailbox";
  var _previewSlotId = null;
  var _prevFocus = null;
  var _keyHandler = null;
  var _syncBound = false;
  var _townBound = false;
  var _openOpts = null;

  function isOn() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  WP.isEnabled = isOn;

  function escHtml(s) {
    if (SD.U && typeof SD.U.esc === "function") return SD.U.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isCalm() {
    if (SD.WeatherDirector && typeof SD.WeatherDirector.isCalm === "function") {
      try { if (SD.WeatherDirector.isCalm()) return true; } catch (e) {}
    }
    var sv = SD.save && SD.save.settings;
    if (sv && sv.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isReducedMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    if (SD.WeatherDirector && typeof SD.WeatherDirector.isReduceMotion === "function") {
      try { if (SD.WeatherDirector.isReduceMotion()) return true; } catch (e) {}
    }
    try {
      if (global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    return false;
  }

  function announce(msg) {
    if (SD.AAA && typeof SD.AAA.announce === "function") {
      try { SD.AAA.announce(msg, "polite"); return; } catch (e) {}
    }
    if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (e) {}
    }
  }

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
    }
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

  function releaseMat(mat) {
    if (!mat) return;
    if (SD.Kit && typeof SD.Kit.releaseMaterial === "function") {
      SD.Kit.releaseMaterial(mat);
    } else if (typeof mat.dispose === "function") {
      mat.dispose();
    }
  }

  /* =========================================================================
   * 1) 3D Town Mounting (strictly 2 draw calls total, clean teardown on exit)
   * ========================================================================= */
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
    var ry = spec.ry || 0;
    var cosY = Math.cos(ry), sinY = Math.sin(ry);
    mesh.position.set(
      (spec.x || 0) + (L.position.x * sx * cosY + L.position.z * sz * sinY),
      (spec.y || 0) + L.position.y * sy,
      (spec.z || 0) + (-L.position.x * sx * sinY + L.position.z * sz * cosY)
    );
    mesh.rotation.y = ry;
    mesh.scale.set(L.scale.x * sx, L.scale.y * sy, L.scale.z * sz);
    mesh.frustumCulled = false;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.userData = {
      winterPlace: true,
      placeKey: spec.key,
      assetId: asset.id,
      material: mat
    };
    return mesh;
  }

  /** Remove all mounted WinterPlaces meshes, release materials, invalidate pending loads, and close modal. */
  WP.teardown = function (sceneGroup) {
    var target = sceneGroup || WP._lastRoot;
    if (target && target.userData) {
      target.userData._winterPlacesAlive = null;
    }
    var kept = [];
    for (var i = 0; i < WP._mounted.length; i++) {
      var rec = WP._mounted[i];
      if (!sceneGroup || rec.root === sceneGroup) {
        if (rec.mesh && rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
        releaseMat(rec.mat);
      } else {
        kept.push(rec);
      }
    }
    WP._mounted = kept;
    WP._stats.mounted = WP._mounted.length;
    WP._stats.teardowns++;
    WP.close();
    return true;
  };

  /** Mount Weather Station & Snow Post Office cleanly in Village Square (strictly 2 draw calls total). */
  WP.mountInTown = function (sceneGroup) {
    if (!isOn() || !sceneGroup) return Promise.resolve(false);
    // Clean any previous mounts on this root so re-entry never duplicates draw calls
    WP.teardown(sceneGroup);
    WP._lastRoot = sceneGroup;
    var alive = { ok: true };
    sceneGroup.userData = sceneGroup.userData || {};
    sceneGroup.userData._winterPlacesAlive = alive;
    registerTownHooks();

    return ensureKitReady().then(function (ok) {
      if (!ok || !sceneGroup.parent || sceneGroup.userData._winterPlacesAlive !== alive) return false;
      var A = SD.Kit && SD.Kit.manifest && SD.Kit.manifest.assets;
      if (!A) return false;
      syncSceneFog();

      var jobs = PLACE_SPECS.map(function (spec) {
        if (!A[spec.id]) return Promise.resolve();
        return SD.Kit.asset(spec.id).then(function (asset) {
          if (!sceneGroup.parent || sceneGroup.userData._winterPlacesAlive !== alive) return;
          var mesh = makeStaticMesh(asset, spec);
          if (!mesh) return;
          sceneGroup.add(mesh);
          mesh.updateMatrixWorld(true);
          WP._mounted.push({
            id: spec.id,
            key: spec.key,
            root: sceneGroup,
            mesh: mesh,
            mat: mesh.userData.material
          });
          WP._stats.mounted = WP._mounted.length;
        }).catch(function () {});
      });

      return Promise.all(jobs).then(function () { return true; });
    }).catch(function () { return false; });
  };

  /* =========================================================================
   * 2) Safe Live Data Readers (Zero Free Text, Zero Chat, Zero Grade Labels)
   * ========================================================================= */
  function safeGiftLabel(rawReason) {
    if (typeof rawReason !== "string") return "Teacher Star Gift!";
    var key = rawReason.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    return GIFT_REASON_MAP[key] || "Teacher Star Gift!";
  }

  function formatCoinsSafe(amount) {
    var n = Math.max(0, Math.floor(Number(amount) || 0));
    if (n <= 0) return "";
    if (SD.Currency && typeof SD.Currency.fmt === "function") {
      try {
        var s = String(SD.Currency.fmt(n));
        if (s && !/\b(grade|kindergarten|k-?1|g[1-5])\b/i.test(s)) return "+" + s;
      } catch (e) {}
    }
    return "+" + n + (n === 1 ? " coin" : " coins");
  }

  /** Safely record a received teacher coin gift (strips any free-text reason to closed-set label). */
  WP.recordTeacherGift = function (gift) {
    if (!gift || typeof gift !== "object") return null;
    var coins = Math.max(0, Math.floor(Number(gift.coins) || 0));
    if (coins <= 0) return null;
    var id = String(gift.id != null ? gift.id : ("gift-" + (_teacherGifts.length + 1)));
    for (var i = 0; i < _teacherGifts.length; i++) {
      if (_teacherGifts[i].id === id) return _teacherGifts[i];
    }
    var clean = {
      id: id,
      coins: coins,
      amountText: formatCoinsSafe(coins),
      label: safeGiftLabel(gift.reason)
    };
    _teacherGifts.unshift(clean);
    if (_teacherGifts.length > 20) _teacherGifts.length = 20;
    if (_modalOpen) renderModal();
    return clean;
  };

  WP.clearTeacherGifts = function () {
    _teacherGifts = [];
  };

  function bindSyncGifts() {
    if (_syncBound || !SD.Sync || typeof SD.Sync.on !== "function") return;
    _syncBound = true;
    try {
      SD.Sync.on("gift", function (g) {
        WP.recordTeacherGift(g);
      });
    } catch (e) {}
  }

  function readStickersSnapshot(opts) {
    var catalog = (SD.Stickers && Array.isArray(SD.Stickers.CATALOG) && SD.Stickers.CATALOG.length)
      ? SD.Stickers.CATALOG
      : FALLBACK_STICKERS;

    var raw = (opts && opts.stickers) || null;
    if (!raw && SD.Houses && SD.Houses.myHouse && SD.Houses.myHouse.stickers) {
      raw = SD.Houses.myHouse.stickers;
    }
    if (!raw && SD.save && SD.save.player && SD.save.player.stickers) {
      raw = SD.save.player.stickers;
    }

    var counts = (raw && raw.counts && typeof raw.counts === "object") ? raw.counts : {};
    var items = [];
    var sum = 0;
    for (var i = 0; i < catalog.length; i++) {
      var c = catalog[i];
      var n = Math.max(0, Math.floor(Number(counts[c.id]) || 0));
      sum += n;
      items.push({
        id: c.id,
        label: c.label,
        emoji: c.emoji,
        count: n
      });
    }
    var total = (raw && typeof raw.total === "number" && raw.total >= sum) ? Math.floor(raw.total) : sum;
    return {
      total: total,
      items: items
    };
  }

  function readPostcardsSnapshot(opts) {
    var player = (opts && opts.player) || (SD.save && SD.save.player) || null;
    var dateOrKey = (opts && opts.day) || null;
    if (SD.QuestJournal && typeof SD.QuestJournal.deckState === "function") {
      try {
        var deck = SD.QuestJournal.deckState(player, dateOrKey);
        return {
          available: true,
          stampedCount: deck.stampedCount || 0,
          count: deck.count || 0,
          totalStamps: deck.totalStamps || 0,
          summary: deck.summary || "",
          cards: (deck.cards || []).map(function (c) {
            return {
              id: c.id,
              title: c.title,
              prompt: c.prompt,
              icon: c.icon,
              stampLabel: c.stampLabel,
              stamped: !!c.stamped
            };
          })
        };
      } catch (e) {}
    }
    return {
      available: false,
      stampedCount: 0,
      count: 0,
      totalStamps: 0,
      summary: "Daily winter keepsake postcards appear right here.",
      cards: []
    };
  }

  function readGiftsSnapshot(opts) {
    var list = [];
    var seen = Object.create(null);
    function addOne(g) {
      if (!g || typeof g !== "object") return;
      var coins = Math.max(0, Math.floor(Number(g.coins) || 0));
      if (coins <= 0) return;
      var id = String(g.id != null ? g.id : ("g-" + list.length));
      if (seen[id]) return;
      seen[id] = true;
      list.push({
        id: id,
        coins: coins,
        amountText: formatCoinsSafe(coins),
        label: safeGiftLabel(g.reason || g.label)
      });
    }
    var optGifts = opts && Array.isArray(opts.gifts) ? opts.gifts : [];
    for (var i = 0; i < optGifts.length; i++) addOne(optGifts[i]);
    for (var j = 0; j < _teacherGifts.length; j++) addOne(_teacherGifts[j]);
    var p = (opts && opts.player) || (SD.save && SD.save.player) || null;
    var pGifts = p && Array.isArray(p.mailboxGifts) ? p.mailboxGifts : (p && Array.isArray(p.gifts) ? p.gifts : []);
    for (var k = 0; k < pGifts.length; k++) addOne(pGifts[k]);
    return list;
  }

  /** Return pure Winter Mailbox snapshot (W-28): teacher coin gifts, private stickers, daily keepsake postcards. */
  WP.getMailboxData = function (opts) {
    bindSyncGifts();
    return {
      gifts: readGiftsSnapshot(opts),
      stickers: readStickersSnapshot(opts),
      postcards: readPostcardsSnapshot(opts)
    };
  };

  function mapMoodToSlotId(mood, skyPreset) {
    if (mood === "cozy_flurry") return "flurry";
    if (mood === "golden_hour" || skyPreset === "afternoon") return "golden_dusk";
    if (mood === "aurora_twilight" || mood === "starlight_calm" || skyPreset === "twilight") return "aurora_night";
    return "morning";
  }

  function snowLabel(rate) {
    if (rate >= 0.55) return "Cozy Flurry";
    if (rate >= 0.25) return "Gentle Flakes";
    return "Light Dusting";
  }

  function windLabel(wx, wz) {
    var mag = Math.hypot(wx || 0, wz || 0);
    if (mag >= 0.42) return "Brisk Breeze";
    if (mag >= 0.18) return "Soft Breeze";
    return "Calm Air";
  }

  function skyGlowLabel(aurora01, lamp01) {
    if (aurora01 >= 0.35) return "Northern Lights";
    if (lamp01 >= 0.35) return "Warm Lanterns";
    return "Alpine Sunshine";
  }

  /** Return pure Alpine Weather Forecast snapshot (W-35) pulled live from SD.WeatherDirector. */
  WP.getWeatherForecast = function () {
    var wd = SD.WeatherDirector;
    var st = (wd && typeof wd.getState === "function") ? wd.getState() : null;
    var tod = (wd && typeof wd.getTimeOfDay === "function") ? wd.getTimeOfDay() : "cycle";
    var mood = (st && st.mood) || "crisp_sunny";
    var skyPreset = (st && st.skyPreset) || "midday";
    var nextMood = (st && st.nextMood) || "golden_hour";
    var snowRate = st && typeof st.snowRate === "number" ? st.snowRate : 0.22;
    var windX = st && typeof st.windX === "number" ? st.windX : 0.16;
    var windZ = st && typeof st.windZ === "number" ? st.windZ : 0.06;
    var aurora01 = st && typeof st.aurora01 === "number" ? st.aurora01 : 0;
    var lamp01 = st && typeof st.lampWarmth01 === "number" ? st.lampWarmth01 : 0.05;

    var currentSlotId = mapMoodToSlotId(mood, skyPreset);
    var nextSlotId = mapMoodToSlotId(nextMood, "");
    var currentSlot = FORECAST_SLOTS[0];
    var slots = FORECAST_SLOTS.map(function (slot) {
      var active = slot.id === currentSlotId;
      var upcoming = !active && slot.id === nextSlotId;
      var copy = {
        id: slot.id,
        label: slot.label,
        icon: slot.icon,
        headline: slot.headline,
        blurb: slot.blurb,
        barometer: slot.barometer,
        tip: slot.tip,
        active: active,
        upcoming: upcoming
      };
      if (active) currentSlot = copy;
      return copy;
    });

    return {
      currentSlotId: currentSlotId,
      current: currentSlot,
      nextSlotId: nextSlotId,
      mood: mood,
      skyPreset: skyPreset,
      timeOfDay: tod,
      locked: tod !== "cycle",
      calm: isCalm(),
      reduceMotion: isReducedMotion(),
      snowfall: snowLabel(snowRate),
      breeze: windLabel(windX, windZ),
      skyGlow: skyGlowLabel(aurora01, lamp01),
      barometer: currentSlot.barometer,
      slots: slots
    };
  };

  /* =========================================================================
   * 3) Accessible Winter Mailbox & Weather Forecast Modal UI
   * ========================================================================= */
  function ensureStyles() {
    if (!doc || doc.getElementById("sdWinterPlacesStyle")) return;
    var st = doc.createElement("style");
    st.id = "sdWinterPlacesStyle";
    st.textContent =
      "#winterPlacesModal{position:fixed;inset:0;z-index:86;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(19,31,61,.58);backdrop-filter:blur(4px);box-sizing:border-box;}" +
      "#winterPlacesModal[hidden]{display:none;}" +
      ".wp-card{width:min(780px,100%);max-height:min(92vh,680px);display:flex;flex-direction:column;gap:9px;padding:15px 18px;border-radius:24px;background:linear-gradient(180deg,#fffdf8 0%,#f1f7ff 100%);border:3.5px solid #1d2b4f;box-shadow:0 12px 0 rgba(29,43,79,.28),0 22px 44px rgba(15,24,48,.34);color:#1d2b4f;box-sizing:border-box;overflow:hidden;font-family:var(--read,'Andika','Fredoka',system-ui,sans-serif);}" +
      ".wp-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}" +
      ".wp-title-wrap{display:flex;align-items:center;gap:10px;min-width:0;}" +
      ".wp-badge-ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:24px;background:linear-gradient(180deg,#fff3d6,#ffd88a);border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.22);flex:none;}" +
      ".wp-title{margin:0;font:800 1.32rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".wp-sub{margin:2px 0 0;font-size:.86rem;color:#38507d;font-weight:600;}" +
      ".wp-close{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:50%;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;cursor:pointer;display:grid;place-items:center;flex:none;box-shadow:0 3px 0 rgba(29,43,79,.2);}" +
      ".wp-close:focus-visible,.wp-tab:focus-visible,.wp-slot-btn:focus-visible,.wp-done-btn:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      ".wp-tabs{display:flex;flex-wrap:wrap;gap:8px;}" +
      ".wp-tab{min-height:44px;min-width:44px;padding:7px 16px;border-radius:999px;border:2.5px solid rgba(29,43,79,.24);background:#fff;color:#1d2b4f;font:800 .94rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:8px;}" +
      ".wp-tab[aria-selected='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.25);}" +
      ".wp-body{overflow-y:auto;display:flex;flex-direction:column;gap:9px;padding-right:2px;}" +
      ".wp-weather-strip{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 12px;border-radius:16px;background:linear-gradient(135deg,#e4f2ff 0%,#fff7e6 100%);border:2.5px solid #3f8fe0;}" +
      ".wp-ws-main{display:flex;align-items:center;gap:10px;}" +
      ".wp-ws-ic{font-size:26px;line-height:1;}" +
      ".wp-ws-name{margin:0;font:800 .96rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".wp-ws-meta{margin:2px 0 0;font-size:.82rem;color:#2c4a7a;font-weight:700;}" +
      ".wp-ws-pills{display:flex;flex-wrap:wrap;gap:6px;}" +
      ".wp-pill{padding:4px 10px;border-radius:999px;background:#fff;border:1.8px solid rgba(29,43,79,.2);font-size:.78rem;font-weight:800;color:#1d2b4f;}" +
      ".wp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;}" +
      ".wp-panel{padding:10px 12px;border-radius:16px;background:#fff;border:2.5px solid rgba(29,43,79,.18);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;flex-direction:column;gap:6px;}" +
      ".wp-panel-wide{grid-column:1 / -1;}" +
      ".wp-panel h3{margin:0;font:800 .96rem/1.2 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;display:flex;align-items:center;justify-content:space-between;gap:8px;}" +
      ".wp-count-pill{padding:2px 9px;border-radius:999px;background:#e8f2ff;color:#1d2b4f;font-size:.76rem;font-weight:800;}" +
      ".wp-gift-list{display:flex;flex-direction:column;gap:5px;margin:0;padding:0;list-style:none;}" +
      ".wp-gift-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:11px;background:#fff9e8;border:2px solid #f2c14e;font-weight:700;font-size:.88rem;}" +
      ".wp-gift-amt{padding:2px 8px;border-radius:999px;background:#1f7a48;color:#fff;font-weight:800;font-size:.8rem;white-space:nowrap;}" +
      ".wp-sticker-row{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".wp-sticker-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:#f1f6fd;border:2px solid rgba(29,43,79,.16);font-size:.8rem;font-weight:700;color:#1d2b4f;}" +
      ".wp-sticker-chip.is-has{background:#fff6d6;border-color:#d99a1e;}" +
      ".wp-pc-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}" +
      ".wp-pc{padding:8px 10px;border-radius:13px;background:#f7fbff;border:2px dashed rgba(29,43,79,.22);display:flex;flex-direction:column;gap:3px;}" +
      ".wp-pc.is-stamped{border-style:solid;border-color:#c27803;background:linear-gradient(180deg,#fffcf0 0%,#fef3c7 100%);}" +
      ".wp-pc-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:.78rem;font-weight:800;}" +
      ".wp-pc-title{margin:0;font-size:.88rem;font-weight:800;color:#1d2b4f;}" +
      ".wp-pc-desc{margin:0;font-size:.78rem;color:#38507d;line-height:1.25;}" +
      ".wp-empty{margin:0;font-size:.88rem;color:#3d5582;line-height:1.35;}" +
      ".wp-forecast-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}" +
      ".wp-slot-btn{min-height:84px;min-width:44px;text-align:left;padding:12px 14px;border-radius:18px;border:2.5px solid rgba(29,43,79,.2);background:#fff;color:#1d2b4f;cursor:pointer;display:flex;flex-direction:column;gap:4px;font:inherit;transition:transform .12s ease,border-color .12s ease;}" +
      ".wp-slot-btn.is-now{background:linear-gradient(135deg,#e5f2ff 0%,#fff9e6 100%);border-color:#1f7a48;box-shadow:0 3px 0 rgba(31,122,72,.22);}" +
      ".wp-slot-btn.is-selected{border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.25);}" +
      ".wp-slot-top{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}" +
      ".wp-slot-lbl{font:800 1rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);display:inline-flex;align-items:center;gap:6px;}" +
      ".wp-now-tag{padding:2px 8px;border-radius:999px;background:#1f7a48;color:#fff;font-size:.74rem;font-weight:800;}" +
      ".wp-next-tag{padding:2px 8px;border-radius:999px;background:#e8f2ff;color:#1d2b4f;font-size:.74rem;font-weight:800;}" +
      ".wp-slot-head{font-size:.86rem;font-weight:800;color:#2c4a7a;}" +
      ".wp-slot-blurb{font-size:.82rem;color:#38507d;line-height:1.3;}" +
      ".wp-tip-box{padding:12px 14px;border-radius:16px;background:#eef6ff;border:2px solid rgba(63,143,224,.4);font-size:.9rem;font-weight:700;color:#1d2b4f;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}" +
      ".wp-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-top:4px;}" +
      ".wp-foot-note{margin:0;font-size:.82rem;color:#415b8c;font-weight:700;}" +
      ".wp-done-btn{min-height:44px;min-width:110px;padding:10px 20px;border-radius:999px;border:2.5px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .95rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 0 #145230;}" +
      "@media (max-width:640px){.wp-grid,.wp-forecast-grid,.wp-pc-list{grid-template-columns:1fr;}}" +
      "@media (prefers-reduced-motion:reduce){.wp-slot-btn{transition:none;}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function ensureModalDom() {
    if (_modalEl || !doc || !doc.body) return _modalEl;
    ensureStyles();

    var sec = doc.createElement("section");
    sec.id = "winterPlacesModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "wpTitle");

    sec.innerHTML =
      '<div class="wp-card">' +
      '  <div class="wp-head">' +
      '    <div class="wp-title-wrap">' +
      '      <span class="wp-badge-ic" id="wpHeadIcon" aria-hidden="true">📮</span>' +
      '      <div>' +
      '        <h2 class="wp-title" id="wpTitle">Snow Post Office &amp; Mailbox</h2>' +
      '        <p class="wp-sub" id="wpSub">Village Square keepsakes, stickers &amp; live winter forecast</p>' +
      '      </div>' +
      '    </div>' +
      '    <button type="button" class="wp-close" id="wpCloseBtn" aria-label="Close Winter Mailbox and Weather Station">' +
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="wp-tabs" role="tablist" aria-label="Village Square places">' +
      '    <button type="button" class="wp-tab" id="wpTabMailbox" role="tab" aria-selected="true" data-tab="mailbox"><span aria-hidden="true">📮</span><span>Winter Mailbox</span></button>' +
      '    <button type="button" class="wp-tab" id="wpTabWeather" role="tab" aria-selected="false" data-tab="weather"><span aria-hidden="true">🌤️</span><span>Weather Forecast</span></button>' +
      '  </div>' +
      '  <div class="wp-body" id="wpBody" aria-live="polite"></div>' +
      '  <div class="wp-foot">' +
      '    <p class="wp-foot-note" id="wpFootNote">Snow Post Office &amp; Alpine Weather Station · Village Square</p>' +
      '    <button type="button" class="wp-done-btn" id="wpDoneBtn">Back to Village</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    _modalEl = sec;

    var closeBtn = doc.getElementById("wpCloseBtn");
    var doneBtn = doc.getElementById("wpDoneBtn");
    var tabMailbox = doc.getElementById("wpTabMailbox");
    var tabWeather = doc.getElementById("wpTabWeather");

    if (closeBtn) closeBtn.onclick = function () { playTap(); WP.close(); };
    if (doneBtn) doneBtn.onclick = function () { playTap(); WP.close(); };
    if (tabMailbox) tabMailbox.onclick = function () { playTap(); _activeTab = "mailbox"; renderModal(); };
    if (tabWeather) tabWeather.onclick = function () { playTap(); _activeTab = "weather"; renderModal(); };
    sec.addEventListener("click", function (e) {
      if (e && e.target === sec) WP.close();
    });

    return sec;
  }

  function renderMailboxBody(mail, wx) {
    var cur = wx.current;
    var stripHtml =
      '<div class="wp-weather-strip" role="region" aria-label="Live Alpine Weather Forecast summary">' +
      '  <div class="wp-ws-main">' +
      '    <span class="wp-ws-ic" aria-hidden="true">' + escHtml(cur.icon) + '</span>' +
      '    <div>' +
      '      <p class="wp-ws-name">Weather Station: ' + escHtml(cur.label) + ' · ' + escHtml(cur.headline) + '</p>' +
      '      <p class="wp-ws-meta">Barometer: ' + escHtml(wx.barometer) + ' · ' + escHtml(wx.snowfall) + ' · ' + escHtml(wx.breeze) + '</p>' +
      '    </div>' +
      '  </div>' +
      '  <div class="wp-ws-pills">' +
      '    <span class="wp-pill">' + escHtml(wx.skyGlow) + '</span>' +
      (wx.calm ? '<span class="wp-pill">Calm Snow</span>' : '') +
      '  </div>' +
      '</div>';

    var giftsHtml;
    if (mail.gifts.length > 0) {
      giftsHtml = '<ul class="wp-gift-list">' + mail.gifts.slice(0, 4).map(function (g) {
        return '<li class="wp-gift-item"><span>🎁 ' + escHtml(g.label) + '</span><span class="wp-gift-amt">' + escHtml(g.amountText) + '</span></li>';
      }).join("") + '</ul>';
    } else {
      giftsHtml = '<p class="wp-empty">Your snowy owl mailbox is open and ready for teacher coin gifts!</p>';
    }

    var stickerChips = mail.stickers.items.map(function (it) {
      var has = it.count > 0;
      return '<span class="wp-sticker-chip' + (has ? ' is-has' : '') + '" data-sticker="' + escHtml(it.id) + '">' +
        '<span aria-hidden="true">' + escHtml(it.emoji) + '</span>' +
        '<span>' + escHtml(it.label) + (has ? (' ×' + it.count) : '') + '</span>' +
        '</span>';
    }).join("");

    var postcardsHtml;
    if (mail.postcards.cards.length > 0) {
      postcardsHtml = '<div class="wp-pc-list">' + mail.postcards.cards.map(function (c) {
        return '<article class="wp-pc' + (c.stamped ? ' is-stamped' : '') + '">' +
          '  <div class="wp-pc-top"><span aria-hidden="true">' + escHtml(c.icon) + '</span><span>' + (c.stamped ? '★ Stamped' : 'Ready') + '</span></div>' +
          '  <h4 class="wp-pc-title">' + escHtml(c.title) + '</h4>' +
          '  <p class="wp-pc-desc">' + escHtml(c.prompt) + '</p>' +
          '</article>';
      }).join("") + '</div>';
    } else {
      postcardsHtml = '<p class="wp-empty">' + escHtml(mail.postcards.summary) + '</p>';
    }

    return stripHtml +
      '<div class="wp-grid">' +
      '  <section class="wp-panel" aria-label="Teacher Coin Gifts">' +
      '    <h3><span>🎁 Teacher Coin Gifts</span><span class="wp-count-pill">' + mail.gifts.length + '</span></h3>' +
      giftsHtml +
      '  </section>' +
      '  <section class="wp-panel" aria-label="Private Neighbor Stickers">' +
      '    <h3><span>✨ Neighbor Stickers</span><span class="wp-count-pill">' + mail.stickers.total + '</span></h3>' +
      '    <div class="wp-sticker-row">' + stickerChips + '</div>' +
      '  </section>' +
      '  <section class="wp-panel wp-panel-wide" aria-label="Daily Keepsake Postcards">' +
      '    <h3><span>📮 Daily Keepsake Postcards</span><span class="wp-count-pill">' + mail.postcards.stampedCount + ' / ' + Math.max(mail.postcards.count, 3) + ' today · ' + mail.postcards.totalStamps + (mail.postcards.totalStamps === 1 ? ' stamp' : ' stamps') + '</span></h3>' +
      postcardsHtml +
      '  </section>' +
      '</div>';
  }

  function renderWeatherBody(wx) {
    var selId = _previewSlotId || wx.currentSlotId;
    var selectedSlot = wx.current;
    for (var i = 0; i < wx.slots.length; i++) {
      if (wx.slots[i].id === selId) { selectedSlot = wx.slots[i]; break; }
    }

    var cardsHtml = wx.slots.map(function (slot) {
      var cls = "wp-slot-btn" + (slot.active ? " is-now" : "") + (slot.id === selectedSlot.id ? " is-selected" : "");
      var tag = slot.active
        ? '<span class="wp-now-tag">Right Now</span>'
        : (slot.upcoming ? '<span class="wp-next-tag">Up Next</span>' : '');
      return '<button type="button" class="' + cls + '" data-slot="' + escHtml(slot.id) + '" aria-pressed="' + String(slot.id === selectedSlot.id) + '">' +
        '  <span class="wp-slot-top"><span class="wp-slot-lbl"><span aria-hidden="true">' + escHtml(slot.icon) + '</span><span>' + escHtml(slot.label) + '</span></span>' + tag + '</span>' +
        '  <span class="wp-slot-head">' + escHtml(slot.headline) + '</span>' +
        '  <span class="wp-slot-blurb">' + escHtml(slot.blurb) + '</span>' +
        '</button>';
    }).join("");

    var pills =
      '<span class="wp-pill">Barometer: ' + escHtml(wx.barometer) + '</span>' +
      '<span class="wp-pill">Snow: ' + escHtml(wx.snowfall) + '</span>' +
      '<span class="wp-pill">Wind: ' + escHtml(wx.breeze) + '</span>' +
      '<span class="wp-pill">Sky: ' + escHtml(wx.skyGlow) + '</span>' +
      (wx.calm ? '<span class="wp-pill">Calm Snow On</span>' : '') +
      (wx.locked ? '<span class="wp-pill">Steady Sky</span>' : '');

    return '<div class="wp-weather-strip" role="region" aria-label="Live Barometer and Wind Readings">' +
      '  <div class="wp-ws-main">' +
      '    <span class="wp-ws-ic" aria-hidden="true">' + escHtml(wx.current.icon) + '</span>' +
      '    <div>' +
      '      <p class="wp-ws-name">Right Now: ' + escHtml(wx.current.label) + ' — ' + escHtml(wx.current.headline) + '</p>' +
      '      <p class="wp-ws-meta">' + escHtml(wx.current.blurb) + '</p>' +
      '    </div>' +
      '  </div>' +
      '  <div class="wp-ws-pills">' + pills + '</div>' +
      '</div>' +
      '<div class="wp-forecast-grid" role="group" aria-label="Alpine Winter Forecast periods">' + cardsHtml + '</div>' +
      '<div class="wp-tip-box" role="status">' +
      '  <span>🧭 <strong>' + escHtml(selectedSlot.label) + ' Tip:</strong> ' + escHtml(selectedSlot.tip) + '</span>' +
      '  <span class="wp-pill">Barometer: ' + escHtml(selectedSlot.barometer) + '</span>' +
      '</div>';
  }

  function renderModal() {
    var sec = ensureModalDom();
    if (!sec) return;
    var isWeather = _activeTab === "weather";
    var mail = WP.getMailboxData(_openOpts);
    var wx = WP.getWeatherForecast();

    var headIc = doc.getElementById("wpHeadIcon");
    var titleEl = doc.getElementById("wpTitle");
    var subEl = doc.getElementById("wpSub");
    var tabM = doc.getElementById("wpTabMailbox");
    var tabW = doc.getElementById("wpTabWeather");
    var bodyEl = doc.getElementById("wpBody");

    if (headIc) headIc.textContent = isWeather ? "🌤️" : "📮";
    if (titleEl) titleEl.textContent = isWeather ? "Alpine Weather Station" : "Snow Post Office & Mailbox";
    if (subEl) {
      subEl.textContent = isWeather
        ? "Live village barometer, breeze & winter sky forecast"
        : "Teacher coin gifts, neighbor stickers, daily postcards & live forecast";
    }
    if (tabM) tabM.setAttribute("aria-selected", String(!isWeather));
    if (tabW) tabW.setAttribute("aria-selected", String(isWeather));

    if (bodyEl) {
      bodyEl.innerHTML = isWeather ? renderWeatherBody(wx) : renderMailboxBody(mail, wx);
      if (isWeather) {
        var btns = bodyEl.querySelectorAll(".wp-slot-btn");
        for (var i = 0; i < btns.length; i++) {
          btns[i].onclick = function () {
            playTap();
            _previewSlotId = this.getAttribute("data-slot");
            renderModal();
          };
        }
      }
    }
  }

  function openModal(tab, opts) {
    var sec = ensureModalDom();
    if (!sec) return false;
    _openOpts = opts || null;
    _activeTab = tab === "weather" ? "weather" : "mailbox";
    _previewSlotId = null;

    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") SD.AAAUI.closeEmotes();
      if (typeof SD.AAAUI.closeJournal === "function") SD.AAAUI.closeJournal();
      if (typeof SD.AAAUI.closePostcard === "function") SD.AAAUI.closePostcard();
    }

    _prevFocus = (opts && opts.trigger) || (doc && doc.activeElement) || null;
    _modalOpen = true;
    renderModal();
    sec.hidden = false;
    playTap();

    if (!_keyHandler && global.addEventListener) {
      _keyHandler = function (e) {
        if (!_modalOpen || !e) return;
        if (e.key === "Escape") {
          e.preventDefault();
          WP.close();
        }
      };
      global.addEventListener("keydown", _keyHandler, true);
    }

    var closeBtn = doc.getElementById("wpCloseBtn");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    if (_activeTab === "weather") {
      WP._stats.weatherOpens++;
      announce("Alpine Weather Station forecast opened.");
    } else {
      WP._stats.mailboxOpens++;
      announce("Snow Post Office Winter Mailbox opened.");
    }
    return true;
  }

  /** Open the interactive Winter Mailbox modal (W-28) with live gifts, stickers, postcards & weather strip. */
  WP.openMailbox = function (opts) {
    return openModal("mailbox", opts);
  };

  /** Open the interactive Alpine Weather Forecast modal (W-35) powered by live SD.WeatherDirector. */
  WP.openWeather = function (opts) {
    return openModal("weather", opts);
  };

  /** Close the Winter Mailbox / Weather Forecast modal cleanly and restore focus. */
  WP.close = function () {
    if (!_modalOpen) return false;
    _modalOpen = false;
    if (_modalEl) _modalEl.hidden = true;
    if (_keyHandler && global.removeEventListener) {
      global.removeEventListener("keydown", _keyHandler, true);
      _keyHandler = null;
    }
    var prev = _prevFocus;
    _prevFocus = null;
    if (prev && typeof prev.focus === "function") {
      try { prev.focus(); } catch (e) {}
    }
    return true;
  };

  WP.isOpen = function () {
    return _modalOpen;
  };

  WP.activeTab = function () {
    return _activeTab;
  };

  /* =========================================================================
   * 4) Non-Invasive Town Auto-Mount & Lifecycle Wiring (?kit=1 ONLY)
   * ========================================================================= */
  function registerTownHooks() {
    if (!isOn() || _townBound || !SD.Town) return;
    _townBound = true;

    // Register interactive tap/walk-up points for both kiosks in Town
    if (typeof SD.Town.addInteractive === "function") {
      var po = PLACE_SPECS[0];
      var ws = PLACE_SPECS[1];
      SD.Town.addInteractive({
        id: "winter_post_office",
        pos: [po.x, 1.8, po.z],
        stand: po.stand.slice(),
        icon: po.icon,
        onUse: function (kid) {
          if (kid && typeof kid.react === "function") kid.react("wave");
          WP.openMailbox();
        }
      });
      SD.Town.addInteractive({
        id: "winter_weather_station",
        pos: [ws.x, 1.8, ws.z],
        stand: ws.stand.slice(),
        icon: ws.icon,
        onUse: function (kid) {
          if (kid && typeof kid.react === "function") kid.react("cheer");
          WP.openWeather();
        }
      });
    }

    // Wrap Town.exit & Town.enter cleanly (zero edits to town.js) so teardown happens on exit and re-entry re-mounts cleanly
    if (typeof SD.Town.exit === "function" && !SD.Town.exit._winterPlacesWrapped) {
      var origExit = SD.Town.exit;
      var wrappedExit = function () {
        WP.teardown(WP._lastRoot);
        return origExit.apply(this, arguments);
      };
      wrappedExit._winterPlacesWrapped = true;
      SD.Town.exit = wrappedExit;
    }
    if (typeof SD.Town.enter === "function" && !SD.Town.enter._winterPlacesWrapped) {
      var origEnter = SD.Town.enter;
      var wrappedEnter = function () {
        var res = origEnter.apply(this, arguments);
        if (WP._lastRoot && WP._lastRoot.parent && WP._mounted.length === 0) {
          WP.mountInTown(WP._lastRoot);
        }
        return res;
      };
      wrappedEnter._winterPlacesWrapped = true;
      SD.Town.enter = wrappedEnter;
    }
  }

  function wireBoot() {
    bindSyncGifts();
    if (!isOn()) return;
    registerTownHooks();
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI.hideAll._winterPlacesWrapped) {
      var origHideAll = SD.UI.hideAll;
      var wrappedHideAll = function () {
        WP.close();
        return origHideAll.apply(this, arguments);
      };
      wrappedHideAll._winterPlacesWrapped = true;
      SD.UI.hideAll = wrappedHideAll;
    }
  }

  // Non-invasive KitBridge.upgradeTownProps wrap (strictly inert when ?kit=1 is off)
  if (isOn()) {
    if (SD.KitBridge && typeof SD.KitBridge.upgradeTownProps === "function" && !SD.KitBridge.upgradeTownProps._winterPlacesWrapped) {
      var prevUpgradeTownProps = SD.KitBridge.upgradeTownProps;
      var wrappedUpgrade = function (root, square, home) {
        var res = prevUpgradeTownProps.apply(this, arguments);
        WP.mountInTown(root, square, home);
        return res;
      };
      wrappedUpgrade._winterPlacesWrapped = true;
      SD.KitBridge.upgradeTownProps = wrappedUpgrade;
    }
    if (doc) {
      if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wireBoot);
      else wireBoot();
    } else {
      wireBoot();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
