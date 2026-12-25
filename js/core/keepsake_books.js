/* Snow Day core: Collectible Fish Book, My Creations Showcase & Wordless How-To Cards (G-38, G-23, W-19, G-26).
 * Classic script (IIFE on window.SD.KeepsakeBooks, no ES modules/bundler, iOS 15.4-compatible).
 *
 * Deliverables:
 *   1. Collectible Fish Book (SD.KeepsakeBooks.openFishBook()):
 *      Illustrated SVG encyclopedia of all 6 winter fish species from js/games/fishing.js
 *      (Brook Trout, Pink Salmon, Frost Perch, Ice Minnow, Arctic Char, Golden Trout),
 *      tracking discovered state, catch count, and personal best size per player safely in localStorage.
 *   2. My Creations Showcase (SD.KeepsakeBooks.openCreations()):
 *      Warm gallery displaying saved Snowman creations, Bakery cookie boxes, and Beat Studio melodies
 *      (>= 44px targets, zero free text, safe empty states, live Porch Jingle playback preview).
 *   3. Wordless Visual How-To Cards (SD.KeepsakeBooks.openHowTo(gameId)):
 *      Crisp icon-first visual control diagrams (arrows/drag/tap/skate/cast/bake/notes) for all 9 mini-games
 *      so young pre-readers grasp controls immediately without paragraphs.
 *   4. Accessible dialog (role="dialog", aria-modal="true", >= 44px hit targets, Escape closes + restores focus,
 *      reduceMotion and calmMode safe, zero free text, zero chat, zero visible grade/level labels).
 */
(function (global) {
  "use strict";

  var SD = global.SD = global.SD || {};
  var KB = SD.KeepsakeBooks = SD.KeepsakeBooks || {};
  var doc = typeof document !== "undefined" ? document : null;

  var STORAGE_KEY = "snowDay.keepsakeBooks.v1";
  var MAX_CREATIONS_PER_KIND = 12;
  var MAX_DATA_URL_LEN = 120000;

  /* =========================================================================
   * 1) Winter Fish Encyclopedia Catalog (exact 6 species from js/games/fishing.js)
   * ========================================================================= */
  var FISH_SPECIES = Object.freeze([
    Object.freeze({
      id: "brook_trout",
      name: "Brook Trout",
      rarity: "Common",
      rarityRank: 1,
      primary: "#ff7a2f",
      secondary: "#ffbe7a",
      belly: "#fff3e0",
      accent: "#b83b14",
      fin: "#e65b20",
      habitat: "Sunny Ice Shallows",
      minIn: 8.5,
      maxIn: 16.0,
      pattern: "speckles",
      fact: "Loves darting past snowy boulders and warm glowing pebbles."
    }),
    Object.freeze({
      id: "pink_salmon",
      name: "Pink Salmon",
      rarity: "Common",
      rarityRank: 1,
      primary: "#ff5c9a",
      secondary: "#ffb3d0",
      belly: "#fff0f6",
      accent: "#b52560",
      fin: "#e84382",
      habitat: "Deep Pond Drift",
      minIn: 12.0,
      maxIn: 22.5,
      pattern: "chevrons",
      fact: "Glides in graceful icy loops with a rosy winter shimmer."
    }),
    Object.freeze({
      id: "frost_perch",
      name: "Frost Perch",
      rarity: "Common",
      rarityRank: 1,
      primary: "#14a596",
      secondary: "#7ce6d9",
      belly: "#e8fffc",
      accent: "#0b635a",
      fin: "#108276",
      habitat: "Whispering Ice Reeds",
      minIn: 6.5,
      maxIn: 13.5,
      pattern: "stripes",
      fact: "Wears bold winter stripes and peeks through frosty pond reeds."
    }),
    Object.freeze({
      id: "ice_minnow",
      name: "Ice Minnow",
      rarity: "Common",
      rarityRank: 1,
      primary: "#8f63ff",
      secondary: "#cbb8ff",
      belly: "#f3eeff",
      accent: "#5331b8",
      fin: "#754be6",
      habitat: "Lantern Light Pool",
      minIn: 3.5,
      maxIn: 7.5,
      pattern: "sleek",
      fact: "A zippy little swimmer drawn right toward warm lantern light."
    }),
    Object.freeze({
      id: "arctic_char",
      name: "Arctic Char",
      rarity: "Rare",
      rarityRank: 2,
      primary: "#2db8c9",
      secondary: "#ff8ab5",
      belly: "#eefcff",
      accent: "#19677d",
      fin: "#ff6f9e",
      habitat: "Aurora Ice Currents",
      minIn: 14.0,
      maxIn: 26.0,
      pattern: "aurora",
      fact: "Rare glacier beauty whose pearl scales glint like northern lights."
    }),
    Object.freeze({
      id: "golden_trout",
      name: "Golden Trout",
      rarity: "Legendary",
      rarityRank: 3,
      primary: "#f7b519",
      secondary: "#fff099",
      belly: "#fffce6",
      accent: "#b36500",
      fin: "#e59600",
      habitat: "Starlight Bonus Stream",
      minIn: 16.0,
      maxIn: 30.0,
      pattern: "golden",
      fact: "A dazzling golden legend that leaves starlight sparkles behind!"
    })
  ]);

  var FISH_BY_ID = Object.create(null);
  var FISH_BY_NORM = Object.create(null);
  for (var fi = 0; fi < FISH_SPECIES.length; fi++) {
    var sp = FISH_SPECIES[fi];
    FISH_BY_ID[sp.id] = sp;
    FISH_BY_NORM[sp.id] = sp;
    FISH_BY_NORM[sp.name.toLowerCase()] = sp;
    FISH_BY_NORM[sp.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")] = sp;
  }

  /* =========================================================================
   * 2) Closed-Set Presets for Creations Showcase (Zero Free Text)
   * ========================================================================= */
  var SNOWMAN_TITLE_MAP = Object.freeze({
    "king frosty": "King Frosty",
    "queen flurry": "Queen Flurry",
    "princess sparkle": "Princess Sparkle",
    "prince snowflake": "Prince Snowflake",
    "mr. frosty": "Mr. Frosty",
    "sir snowball": "Sir Snowball",
    "professor chill": "Professor Chill",
    "lord flurry": "Lord Flurry",
    "frosty jr.": "Frosty Jr.",
    "captain chill": "Captain Chill",
    "snowy mcflake": "Snowy McFlake",
    "little flurry": "Little Flurry",
    "snowy": "Snowy",
    "chilly willy": "Chilly Willy",
    "flurry the snowman": "Flurry the Snowman",
    "cozy snowpal": "Cozy Snowpal",
    "winter buddy": "Winter Buddy",
    "frosty friend": "Frosty Friend"
  });

  var SNOWMAN_HATS = Object.freeze(["top", "beanie", "crown", "none"]);
  var SCARF_COLORS = Object.freeze({
    red: "#d93a48",
    blue: "#3a8ee6",
    green: "#248f5a",
    gold: "#f2b21b",
    purple: "#8f63ff",
    pink: "#ff6b9d"
  });

  var BAKERY_TITLE_MAP = Object.freeze({
    "cozy winter box": "Cozy Winter Box",
    "festive bakery box": "Festive Bakery Box",
    "snowflake treats": "Snowflake Treats",
    "sweet cabin box": "Sweet Cabin Box",
    "holiday cookie box": "Holiday Cookie Box",
    "frosted favorites": "Frosted Favorites"
  });

  var COOKIE_SHAPES = Object.freeze(["snowflake", "star", "tree", "gingerbread", "mittens"]);
  var COOKIE_FROSTINGS = Object.freeze({
    vanilla: "#fff5e2",
    pink: "#ff8cb8",
    blue: "#6ec4ff",
    mint: "#6de0ae",
    gold: "#ffd25a",
    berry: "#d95b8f",
    cocoa: "#8a5638"
  });

  var STUDIO_INSTRUMENTS = Object.freeze({
    celesta: Object.freeze({ id: "celesta", label: "Celesta Bells", icon: "✨", color: "#cfa4ff" }),
    marimba: Object.freeze({ id: "marimba", label: "Cozy Marimba", icon: "🪵", color: "#ffab6b" }),
    synth: Object.freeze({ id: "synth", label: "Snow Synth", icon: "❄️", color: "#6ec4ff" }),
    bass: Object.freeze({ id: "bass", label: "Warm Bass", icon: "🎸", color: "#6de0ae" }),
    sleigh: Object.freeze({ id: "sleigh", label: "Sleigh Bells", icon: "🔔", color: "#ffd25a" })
  });

  var MELODY_TITLE_MAP = Object.freeze({
    "porch jingle": "Porch Jingle",
    "winter chime": "Winter Chime",
    "snowfall melody": "Snowfall Melody",
    "cabin beat": "Cabin Beat",
    "starlight tune": "Starlight Tune",
    "aurora groove": "Aurora Groove"
  });

  var MELODY_ROW_COLORS = Object.freeze(["#ff84b7", "#ffbe55", "#5fd69b", "#57b8ff", "#b788ff"]);

  /* =========================================================================
   * 3) Wordless Visual How-To Cards Catalog (All 9 Mini-Games, Icon-First)
   * ========================================================================= */
  var HOW_TO_CARDS = Object.freeze([
    Object.freeze({
      id: "snowball",
      name: "Snowball Fight",
      icon: "❄️",
      accent: "#3f8fe0",
      bg: "#eaf5ff",
      spokenCue: "Tap to toss snowballs, slide side to side, and hold to duck behind your fort!",
      steps: Object.freeze([
        Object.freeze({ badge: "TAP", icon: "❄️", diagram: "snowball_throw", alt: "Tap the field to toss a snowball in an arc" }),
        Object.freeze({ badge: "SLIDE", icon: "⬅️➡️", diagram: "arrows_lr", alt: "Slide or press left and right arrows along the snow fort" }),
        Object.freeze({ badge: "DUCK", icon: "🛡️", diagram: "snowball_duck", alt: "Hold duck behind the fort wall to pack fresh snowballs" })
      ])
    }),
    Object.freeze({
      id: "snowman",
      name: "Snowman Workshop",
      icon: "☃️",
      accent: "#2998b8",
      bg: "#edf9ff",
      spokenCue: "Drag to roll snowballs big, stack smaller ones on top, then tap to dress your snowman!",
      steps: Object.freeze([
        Object.freeze({ badge: "ROLL", icon: "⚪", diagram: "snowman_roll", alt: "Drag across snow to roll a growing snowball" }),
        Object.freeze({ badge: "STACK", icon: "⛄", diagram: "snowman_stack", alt: "Stack smaller snowballs on top of the big bottom ball" }),
        Object.freeze({ badge: "DRESS", icon: "🎩", diagram: "snowman_dress", alt: "Tap hats, scarves, and faces to decorate your snowman" })
      ])
    }),
    Object.freeze({
      id: "sled",
      name: "Sled Hill",
      icon: "🛷",
      accent: "#d94a59",
      bg: "#fff0f2",
      spokenCue: "Steer left or right on the hill, pick the right answer gate and press Go, and scoop snowflakes!",
      steps: Object.freeze([
        Object.freeze({ badge: "STEER", icon: "⬅️➡️", diagram: "sled_steer", alt: "Steer your sled left and right down the snowy hill" }),
        Object.freeze({ badge: "GATE + GO", icon: "🎯", diagram: "sled_gate", alt: "Line up with the right answer gate and press Go" }),
        Object.freeze({ badge: "FLAKES", icon: "✨", diagram: "sled_flakes", alt: "Glide through sparkling snowflakes along the slope" })
      ])
    }),
    Object.freeze({
      id: "fishing",
      name: "Ice Fishing",
      icon: "🎣",
      accent: "#169c89",
      bg: "#ebfbf7",
      spokenCue: "Drop your line into the ice hole, tap the fish with the right answer, and tap Reel when you see the red bite mark!",
      steps: Object.freeze([
        Object.freeze({ badge: "CAST", icon: "🎣", diagram: "fishing_cast", alt: "Drop the fishing line into the ice hole" }),
        Object.freeze({ badge: "TAP FISH", icon: "🐟", diagram: "fishing_tap", alt: "Tap the swimming fish carrying the right answer" }),
        Object.freeze({ badge: "REEL!", icon: "❗", diagram: "fishing_reel", alt: "Tap Reel when the red exclamation mark pops on a bite" })
      ])
    }),
    Object.freeze({
      id: "cocoa",
      name: "Hot Cocoa Stand",
      icon: "☕",
      accent: "#c26d27",
      bg: "#fff5e8",
      spokenCue: "Look at the order bubble, tap the matching mug or add marshmallows, then serve with whipped cream!",
      steps: Object.freeze([
        Object.freeze({ badge: "ORDER", icon: "💭", diagram: "cocoa_order", alt: "Check the customer order bubble at the counter" }),
        Object.freeze({ badge: "TAP / COUNT", icon: "☕", diagram: "cocoa_fill", alt: "Tap the matching answer mug or add marshmallows" }),
        Object.freeze({ badge: "SERVE", icon: "✨", diagram: "cocoa_serve", alt: "Slide the warm topped mug to the happy customer" })
      ])
    }),
    Object.freeze({
      id: "skating",
      name: "Ice Skating",
      icon: "⛸️",
      accent: "#3b82d6",
      bg: "#ecf6ff",
      spokenCue: "Glide around the ice rink with arrows or drag, skate through the right ice arch, and collect glowing stars!",
      steps: Object.freeze([
        Object.freeze({ badge: "GLIDE", icon: "⛸️", diagram: "skating_glide", alt: "Drag or use arrow keys to glide smoothly on the ice" }),
        Object.freeze({ badge: "ARCH", icon: "🏛️", diagram: "skating_arch", alt: "Skate through the glowing arch with the right answer" }),
        Object.freeze({ badge: "STARS", icon: "⭐", diagram: "skating_stars", alt: "Spin through floating ice stars for sparkles" })
      ])
    }),
    Object.freeze({
      id: "studio",
      name: "Beat Studio",
      icon: "🎵",
      accent: "#8f5ce6",
      bg: "#f5efff",
      spokenCue: "Tap colorful note squares to build a melody, switch cozy instruments, and press Play to hear your jingle!",
      steps: Object.freeze([
        Object.freeze({ badge: "NOTES", icon: "🎶", diagram: "studio_grid", alt: "Tap colorful squares on the grid to place musical notes" }),
        Object.freeze({ badge: "SOUNDS", icon: "🔔", diagram: "studio_inst", alt: "Pick bells, marimba, or synth voices and speed" }),
        Object.freeze({ badge: "PLAY", icon: "▶️", diagram: "studio_play", alt: "Press Play to listen and save your Porch Jingle" })
      ])
    }),
    Object.freeze({
      id: "delivery",
      name: "Snowmobile Rally",
      icon: "🏍️",
      accent: "#d97b1e",
      bg: "#fff4e6",
      spokenCue: "Steer your snowmobile left and right, scoop up cocoa parcels, and ride into the right answer porch!",
      steps: Object.freeze([
        Object.freeze({ badge: "STEER", icon: "⬅️➡️", diagram: "delivery_steer", alt: "Steer left and right along the snowy forest trail" }),
        Object.freeze({ badge: "SCOOP", icon: "📦", diagram: "delivery_parcel", alt: "Scoop floating cocoa parcels and golden boost pads" }),
        Object.freeze({ badge: "DELIVER", icon: "🏡", diagram: "delivery_porch", alt: "Ride into the cabin lane with the right answer mailbox" })
      ])
    }),
    Object.freeze({
      id: "bakery",
      name: "Cookie Bakery",
      icon: "🍪",
      accent: "#cf5686",
      bg: "#fff0f6",
      spokenCue: "Pick a frosting color, tap the cookie to add fun sprinkles, then pack it into your ribbon gift box!",
      steps: Object.freeze([
        Object.freeze({ badge: "FROST", icon: "🎨", diagram: "bakery_frost", alt: "Choose a frosting color bowl to ice your winter cookie" }),
        Object.freeze({ badge: "SPRINKLE", icon: "🍪", diagram: "bakery_tap", alt: "Tap the cookie to add sweet sprinkles and swirls" }),
        Object.freeze({ badge: "BOX IT", icon: "🎁", diagram: "bakery_box", alt: "Pack your decorated cookies into a festive ribbon box" })
      ])
    })
  ]);

  var HOW_TO_BY_ID = Object.create(null);
  for (var hi = 0; hi < HOW_TO_CARDS.length; hi++) {
    HOW_TO_BY_ID[HOW_TO_CARDS[hi].id] = HOW_TO_CARDS[hi];
  }

  KB.FISH_SPECIES = FISH_SPECIES;
  KB.HOW_TO_CARDS = HOW_TO_CARDS;
  KB.STORAGE_KEY = STORAGE_KEY;

  /* =========================================================================
   * 4) Safe Helpers & Per-Player localStorage Persistence
   * ========================================================================= */
  var _memStore = { v: 1, players: {} };
  var _modalEl = null;
  var _modalOpen = false;
  var _activeTab = "fish";
  var _selectedFishId = FISH_SPECIES[0].id;
  var _creationsFilter = "all";
  var _selectedHowToId = HOW_TO_CARDS[0].id;
  var _prevFocus = null;
  var _keyHandler = null;
  var _openOpts = null;
  var _playingMelodyId = null;
  var _melodyStopTimer = null;
  var _lastGameId = null;
  var _resultObserver = null;
  var _observedResultEl = null;

  var RESULT_SHORTCUT_MAP = Object.freeze({
    fishing: Object.freeze({ kind: "fish", icon: "🐟", label: "Fish Book" }),
    snowman: Object.freeze({ kind: "creations", icon: "🎨", label: "My Creations" }),
    bakery: Object.freeze({ kind: "creations", icon: "🎨", label: "My Creations" }),
    studio: Object.freeze({ kind: "creations", icon: "🎨", label: "My Creations" })
  });

  function escHtml(s) {
    if (SD.U && typeof SD.U.esc === "function") return SD.U.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isPlainObj(x) {
    return !!x && typeof x === "object" && !Array.isArray(x);
  }

  function isCalm() {
    var sv = SD.save && SD.save.settings;
    if (sv && sv.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isReducedMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    try {
      if (global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    return false;
  }

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
    }
  }

  function announce(msg) {
    if (SD.AAA && typeof SD.AAA.announce === "function") {
      try { SD.AAA.announce(msg, "polite"); return; } catch (e) {}
    }
    if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (e) {}
    }
  }

  function resolvePlayerId(playerOrId) {
    if (typeof playerOrId === "string") {
      var trimmed = playerOrId.trim().slice(0, 64);
      if (trimmed) return trimmed;
    }
    if (playerOrId && typeof playerOrId === "object") {
      if (typeof playerOrId.id === "string" && playerOrId.id.trim()) return playerOrId.id.trim().slice(0, 64);
      if (typeof playerOrId.name === "string" && playerOrId.name.trim()) return "name:" + playerOrId.name.trim().slice(0, 32);
    }
    var cur = SD.save && SD.save.player;
    if (cur && typeof cur.id === "string" && cur.id.trim()) return cur.id.trim().slice(0, 64);
    if (cur && typeof cur.name === "string" && cur.name.trim()) return "name:" + cur.name.trim().slice(0, 32);
    return "guest";
  }

  function safeDataUrl(raw) {
    if (typeof raw !== "string") return "";
    if (raw.length > MAX_DATA_URL_LEN) return "";
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)) return raw;
    return "";
  }

  function safePreset(raw, map, fallback) {
    if (typeof raw !== "string") return fallback;
    var k = raw.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : fallback;
  }

  function resolveSpecies(speciesOrId) {
    if (!speciesOrId) return null;
    if (typeof speciesOrId === "object" && speciesOrId.id) {
      return FISH_BY_ID[String(speciesOrId.id)] || null;
    }
    var key = String(speciesOrId).trim().toLowerCase();
    return FISH_BY_NORM[key] || FISH_BY_NORM[key.replace(/[^a-z0-9]+/g, "_")] || null;
  }

  function emptyPlayerBucket() {
    return { fish: {}, snowmen: [], bakeryBoxes: [], melodies: [] };
  }

  function normFishEntry(raw, spec) {
    if (!isPlainObj(raw) || !spec) return null;
    var count = Math.max(0, Math.floor(Number(raw.count) || 0));
    if (count <= 0) return null;
    var best = Number(raw.bestInches);
    if (!Number.isFinite(best) || best <= 0) best = spec.minIn;
    best = Math.round(Math.max(spec.minIn * 0.5, Math.min(spec.maxIn * 1.5, best)) * 10) / 10;
    var firstAt = Number(raw.firstAt);
    var lastAt = Number(raw.lastAt);
    return {
      count: count,
      bestInches: best,
      firstAt: Number.isFinite(firstAt) && firstAt > 0 ? Math.round(firstAt) : Date.now(),
      lastAt: Number.isFinite(lastAt) && lastAt > 0 ? Math.round(lastAt) : Date.now()
    };
  }

  function normSnowman(raw, idx) {
    if (!isPlainObj(raw)) return null;
    var balls = Math.max(2, Math.min(5, Math.round(Number(raw.balls) || 3)));
    var decoCount = Math.max(0, Math.min(12, Math.round(Number(raw.decoCount) || 0)));
    var hat = SNOWMAN_HATS.indexOf(raw.hat) >= 0 ? raw.hat : "top";
    var scarf = Object.prototype.hasOwnProperty.call(SCARF_COLORS, raw.scarf) ? raw.scarf : "red";
    var createdAt = Number(raw.createdAt);
    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 48) : ("sm-" + (idx + 1)),
      title: safePreset(raw.title || raw.name, SNOWMAN_TITLE_MAP, "Cozy Snowpal"),
      balls: balls,
      hat: hat,
      scarf: scarf,
      decoCount: decoCount,
      themeMatched: !!raw.themeMatched,
      photo: safeDataUrl(raw.photo),
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : Date.now()
    };
  }

  function normCookieItem(raw, idx) {
    var r = isPlainObj(raw) ? raw : {};
    var sh = String(r.shape || "").toLowerCase();
    if (sh === "mitten") sh = "mittens";
    if (COOKIE_SHAPES.indexOf(sh) < 0) sh = COOKIE_SHAPES[idx % COOKIE_SHAPES.length];
    var frKey = String(r.frosting || "").toLowerCase();
    var frosting = Object.prototype.hasOwnProperty.call(COOKIE_FROSTINGS, frKey) ? frKey : "vanilla";
    return {
      shape: sh,
      frosting: frosting,
      sprinkles: r.sprinkles !== false
    };
  }

  function normBakeryBox(raw, idx) {
    if (!isPlainObj(raw)) return null;
    var srcCookies = Array.isArray(raw.cookies) && raw.cookies.length ? raw.cookies.slice(0, 5) : [
      { shape: "snowflake", frosting: "blue", sprinkles: true },
      { shape: "star", frosting: "gold", sprinkles: true },
      { shape: "tree", frosting: "mint", sprinkles: true },
      { shape: "gingerbread", frosting: "vanilla", sprinkles: true },
      { shape: "mittens", frosting: "pink", sprinkles: true }
    ];
    var cookies = [];
    for (var i = 0; i < srcCookies.length; i++) cookies.push(normCookieItem(srcCookies[i], i));
    var createdAt = Number(raw.createdAt);
    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 48) : ("bk-" + (idx + 1)),
      title: safePreset(raw.title || raw.name, BAKERY_TITLE_MAP, "Festive Bakery Box"),
      cookies: cookies,
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : Date.now()
    };
  }

  function normMelodySteps(rawSteps) {
    if (!Array.isArray(rawSteps) || !rawSteps.length) return [];
    var out = [];
    var len = Math.min(16, rawSteps.length);
    for (var i = 0; i < len; i++) {
      var st = rawSteps[i];
      if (st == null || st === false || st === -1) {
        out.push(null);
      } else if (typeof st === "number" && Number.isFinite(st)) {
        out.push(Math.max(0, Math.min(4, Math.round(st))));
      } else if (Array.isArray(st)) {
        var sub = [];
        for (var j = 0; j < Math.min(6, st.length); j++) {
          var it = st[j];
          if (typeof it === "number" && Number.isFinite(it)) {
            sub.push(Math.max(0, Math.min(4, Math.round(it))));
          } else if (isPlainObj(it)) {
            if (it.inst === "perc") sub.push({ d: 0, inst: "perc" });
            else if (Number.isFinite(Number(it.d != null ? it.d : it.note))) {
              sub.push({ d: Math.max(0, Math.min(4, Math.round(Number(it.d != null ? it.d : it.note)))) });
            }
          }
        }
        out.push(sub.length ? sub : null);
      } else if (isPlainObj(st)) {
        if (st.inst === "perc") out.push({ d: 0, inst: "perc" });
        else if (Number.isFinite(Number(st.d != null ? st.d : st.note))) {
          out.push({ d: Math.max(0, Math.min(4, Math.round(Number(st.d != null ? st.d : st.note)))) });
        } else {
          out.push(null);
        }
      } else {
        out.push(null);
      }
    }
    return out;
  }

  function normMelody(raw, idx) {
    if (!isPlainObj(raw)) return null;
    var steps = normMelodySteps(raw.steps);
    var hasAny = false;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] != null) { hasAny = true; break; }
    }
    if (!hasAny) return null;
    var instKey = String(raw.inst || "celesta").toLowerCase();
    var inst = Object.prototype.hasOwnProperty.call(STUDIO_INSTRUMENTS, instKey) ? instKey : "celesta";
    var bpm = Math.max(60, Math.min(180, Math.round(Number(raw.bpm) || 100)));
    var createdAt = Number(raw.createdAt);
    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 48) : ("ml-" + (idx + 1)),
      title: safePreset(raw.title || raw.name, MELODY_TITLE_MAP, "Porch Jingle"),
      inst: inst,
      bpm: bpm,
      steps: steps,
      livePorch: !!raw.livePorch,
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : Date.now()
    };
  }

  function readStore() {
    var parsed = null;
    try {
      if (global.localStorage) {
        var raw = global.localStorage.getItem(STORAGE_KEY);
        if (raw) parsed = JSON.parse(raw);
      }
    } catch (e) {
      parsed = null;
    }
    if (!isPlainObj(parsed) || !isPlainObj(parsed.players)) {
      return { v: 1, players: Object.assign({}, _memStore.players) };
    }
    var out = { v: 1, players: {} };
    var pIds = Object.keys(parsed.players).slice(0, 40);
    for (var i = 0; i < pIds.length; i++) {
      var pid = pIds[i];
      var src = parsed.players[pid];
      if (!isPlainObj(src)) continue;
      var bucket = emptyPlayerBucket();
      if (isPlainObj(src.fish)) {
        for (var f = 0; f < FISH_SPECIES.length; f++) {
          var spec = FISH_SPECIES[f];
          var nf = normFishEntry(src.fish[spec.id], spec);
          if (nf) bucket.fish[spec.id] = nf;
        }
      }
      if (Array.isArray(src.snowmen)) {
        for (var s = 0; s < Math.min(MAX_CREATIONS_PER_KIND, src.snowmen.length); s++) {
          var ns = normSnowman(src.snowmen[s], s);
          if (ns) bucket.snowmen.push(ns);
        }
      }
      if (Array.isArray(src.bakeryBoxes)) {
        for (var b = 0; b < Math.min(MAX_CREATIONS_PER_KIND, src.bakeryBoxes.length); b++) {
          var nb = normBakeryBox(src.bakeryBoxes[b], b);
          if (nb) bucket.bakeryBoxes.push(nb);
        }
      }
      if (Array.isArray(src.melodies)) {
        for (var m = 0; m < Math.min(MAX_CREATIONS_PER_KIND, src.melodies.length); m++) {
          var nm = normMelody(src.melodies[m], m);
          if (nm) bucket.melodies.push(nm);
        }
      }
      out.players[pid] = bucket;
    }
    _memStore = out;
    return out;
  }

  function writeStore(store) {
    _memStore = store;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
        return true;
      }
    } catch (e) {
      // Storage full or disabled: gracefully keep in-memory store without throwing
    }
    return false;
  }

  function getOrCreateBucket(store, playerId) {
    if (!store.players[playerId]) store.players[playerId] = emptyPlayerBucket();
    return store.players[playerId];
  }

  /* =========================================================================
   * 5) Public Recording & Query APIs
   * ========================================================================= */
  /** Record a landed fish from Ice Fishing into the player's Collectible Fish Book. */
  KB.recordFishCatch = function (speciesOrId, opts) {
    var spec = resolveSpecies(speciesOrId);
    if (!spec) return null;
    opts = opts || {};
    var playerId = resolvePlayerId(opts.player || opts.playerId);
    var store = readStore();
    var bucket = getOrCreateBucket(store, playerId);
    var prev = bucket.fish[spec.id] || null;

    var sizeInches;
    if (opts.sizeInches != null && Number.isFinite(Number(opts.sizeInches)) && Number(opts.sizeInches) > 0) {
      sizeInches = Math.max(spec.minIn * 0.5, Math.min(spec.maxIn * 1.5, Number(opts.sizeInches)));
    } else {
      var streak = Math.max(0, Math.min(5, Math.floor(Number(opts.streak) || 0)));
      var span = spec.maxIn - spec.minIn;
      var roll = Math.random();
      var biased = Math.min(1, roll * 0.88 + streak * 0.045 + (opts.bonus ? 0.12 : 0));
      sizeInches = spec.minIn + span * biased;
    }
    sizeInches = Math.round(sizeInches * 10) / 10;

    var now = Date.now();
    var isNewDiscovery = !prev || !(prev.count > 0);
    var prevBest = prev && prev.bestInches ? prev.bestInches : 0;
    var bestInches = Math.max(prevBest, sizeInches);
    var isNewBest = !isNewDiscovery && sizeInches > prevBest;

    var rec = {
      count: (prev ? prev.count : 0) + 1,
      bestInches: bestInches,
      firstAt: prev && prev.firstAt ? prev.firstAt : now,
      lastAt: now
    };
    bucket.fish[spec.id] = rec;
    writeStore(store);

    if (_modalOpen && _activeTab === "fish") renderModal();

    return {
      playerId: playerId,
      species: spec,
      sizeInches: sizeInches,
      record: Object.assign({}, rec),
      isNewDiscovery: isNewDiscovery,
      isNewBest: isNewBest
    };
  };

  /** Return pure Collectible Fish Book snapshot for the active (or specified) player. */
  KB.getFishBook = function (playerOrId) {
    var playerId = resolvePlayerId(playerOrId);
    var store = readStore();
    var bucket = store.players[playerId] || emptyPlayerBucket();
    var discoveredCount = 0;
    var totalCaught = 0;
    var entries = [];

    for (var i = 0; i < FISH_SPECIES.length; i++) {
      var spec = FISH_SPECIES[i];
      var rec = bucket.fish[spec.id] || null;
      var discovered = !!(rec && rec.count > 0);
      var count = discovered ? rec.count : 0;
      var bestInches = discovered ? rec.bestInches : 0;
      if (discovered) discoveredCount++;
      totalCaught += count;
      entries.push({
        id: spec.id,
        name: spec.name,
        rarity: spec.rarity,
        rarityRank: spec.rarityRank,
        habitat: spec.habitat,
        fact: spec.fact,
        primary: spec.primary,
        secondary: spec.secondary,
        belly: spec.belly,
        accent: spec.accent,
        fin: spec.fin,
        minIn: spec.minIn,
        maxIn: spec.maxIn,
        discovered: discovered,
        count: count,
        bestInches: bestInches,
        bestLabel: discovered ? (bestInches.toFixed(1) + " in") : "—"
      });
    }

    return {
      playerId: playerId,
      discoveredCount: discoveredCount,
      totalSpecies: FISH_SPECIES.length,
      totalCaught: totalCaught,
      entries: entries
    };
  };

  /** Save a Snowman Workshop creation to the child's My Creations Showcase. */
  KB.recordSnowman = function (entry, opts) {
    opts = opts || {};
    var playerId = resolvePlayerId(opts.player || opts.playerId);
    var store = readStore();
    var bucket = getOrCreateBucket(store, playerId);
    var clean = normSnowman(entry, bucket.snowmen.length);
    if (!clean) return null;
    bucket.snowmen.unshift(clean);
    if (bucket.snowmen.length > MAX_CREATIONS_PER_KIND) bucket.snowmen.length = MAX_CREATIONS_PER_KIND;
    writeStore(store);
    if (_modalOpen && _activeTab === "creations") renderModal();
    return Object.assign({}, clean);
  };

  /** Save a Cookie Bakery box to the child's My Creations Showcase. */
  KB.recordBakeryBox = function (entry, opts) {
    opts = opts || {};
    var playerId = resolvePlayerId(opts.player || opts.playerId);
    var store = readStore();
    var bucket = getOrCreateBucket(store, playerId);
    var clean = normBakeryBox(entry, bucket.bakeryBoxes.length);
    if (!clean) return null;
    bucket.bakeryBoxes.unshift(clean);
    if (bucket.bakeryBoxes.length > MAX_CREATIONS_PER_KIND) bucket.bakeryBoxes.length = MAX_CREATIONS_PER_KIND;
    writeStore(store);
    if (_modalOpen && _activeTab === "creations") renderModal();
    return Object.assign({}, clean);
  };

  /** Save a Beat Studio melody to the child's My Creations Showcase. */
  KB.recordMelody = function (entry, opts) {
    opts = opts || {};
    var playerId = resolvePlayerId(opts.player || opts.playerId);
    var store = readStore();
    var bucket = getOrCreateBucket(store, playerId);
    var clean = normMelody(entry, bucket.melodies.length);
    if (!clean) return null;
    bucket.melodies.unshift(clean);
    if (bucket.melodies.length > MAX_CREATIONS_PER_KIND) bucket.melodies.length = MAX_CREATIONS_PER_KIND;
    writeStore(store);
    if (_modalOpen && _activeTab === "creations") renderModal();
    return Object.assign({}, clean);
  };

  /** Return pure My Creations Showcase snapshot (Snowmen, Cookie Boxes, Beat Studio Melodies). */
  KB.getCreations = function (playerOrId, opts) {
    opts = opts || {};
    var playerObj = (playerOrId && typeof playerOrId === "object") ? playerOrId : (opts.player || (SD.save && SD.save.player) || null);
    var playerId = resolvePlayerId(playerOrId || playerObj);
    var store = readStore();
    var bucket = store.players[playerId] || emptyPlayerBucket();

    var snowmen = bucket.snowmen.slice();
    var bakeryBoxes = bucket.bakeryBoxes.slice();
    var melodies = bucket.melodies.slice();

    // Automatically include live saved Porch Jingle from SD.save.player.porch.jingle if present
    var liveJingle = playerObj && playerObj.porch && playerObj.porch.jingle;
    if (liveJingle) {
      var liveNorm = normMelody({
        id: "porch-jingle-live",
        title: "Porch Jingle",
        inst: liveJingle.inst,
        bpm: liveJingle.bpm,
        steps: liveJingle.steps,
        livePorch: true
      }, 0);
      if (liveNorm) {
        var sig = JSON.stringify(liveNorm.steps) + "|" + liveNorm.inst + "|" + liveNorm.bpm;
        var dup = false;
        for (var i = 0; i < melodies.length; i++) {
          if (JSON.stringify(melodies[i].steps) + "|" + melodies[i].inst + "|" + melodies[i].bpm === sig) {
            dup = true;
            break;
          }
        }
        if (!dup) melodies.unshift(liveNorm);
      }
    }

    return {
      playerId: playerId,
      snowmen: snowmen,
      bakeryBoxes: bakeryBoxes,
      melodies: melodies,
      totalCount: snowmen.length + bakeryBoxes.length + melodies.length
    };
  };

  /** Return the Wordless Visual How-To Card definition for any of the 9 mini-games. */
  KB.getHowToCard = function (gameId) {
    if (typeof gameId === "string" && HOW_TO_BY_ID[gameId]) return HOW_TO_BY_ID[gameId];
    return HOW_TO_CARDS[0];
  };

  /** Reset stored keepsakes for a player (primarily for clean testing). */
  KB.resetPlayer = function (playerOrId) {
    var playerId = resolvePlayerId(playerOrId);
    var store = readStore();
    delete store.players[playerId];
    writeStore(store);
    return true;
  };

  /* =========================================================================
   * 6) Illustrated SVG Art Generators (Fish Book, Creations, Wordless How-To)
   * ========================================================================= */
  /** Render crisp illustrated SVG for a winter fish species (discovered color art or frosted silhouette). */
  KB.renderFishSvg = function (speciesId, discovered, opts) {
    var spec = resolveSpecies(speciesId) || FISH_SPECIES[0];
    var uid = "f" + spec.id + (opts && opts.large ? "L" : "S");
    var isFound = !!discovered;
    var isMinnow = spec.id === "ice_minnow";
    var isPerch = spec.id === "frost_perch";
    var isChar = spec.id === "arctic_char";
    var isGold = spec.id === "golden_trout";

    var bgTop = isFound ? (isGold ? "#1d4568" : isChar ? "#134766" : "#1b5d8a") : "#d5e8f7";
    var bgBot = isFound ? (isGold ? "#102845" : "#0e3554") : "#b9d7ee";

    var bodyRx = isMinnow ? 44 : isChar ? 52 : isGold ? 51 : isPerch ? 46 : 48;
    var bodyRy = isMinnow ? 17 : isPerch ? 26 : isChar ? 21 : 23;
    var tailX = 96 - bodyRx;
    var headX = 96 + bodyRx;

    var bg =
      '<defs>' +
      '  <linearGradient id="' + uid + '_bg" x1="0" y1="0" x2="0" y2="1">' +
      '    <stop offset="0%" stop-color="' + bgTop + '"/>' +
      '    <stop offset="100%" stop-color="' + bgBot + '"/>' +
      '  </linearGradient>' +
      '  <linearGradient id="' + uid + '_body" x1="0" y1="0" x2="0" y2="1">' +
      '    <stop offset="0%" stop-color="' + (isFound ? spec.accent : "#7ba5c7") + '"/>' +
      '    <stop offset="48%" stop-color="' + (isFound ? spec.primary : "#8cb5d4") + '"/>' +
      '    <stop offset="100%" stop-color="' + (isFound ? spec.belly : "#a7cbe6") + '"/>' +
      '  </linearGradient>' +
      '  <linearGradient id="' + uid + '_fin" x1="0" y1="0" x2="1" y2="1">' +
      '    <stop offset="0%" stop-color="' + (isFound ? spec.secondary : "#9ec2de") + '"/>' +
      '    <stop offset="100%" stop-color="' + (isFound ? spec.fin : "#7aa3c4") + '"/>' +
      '  </linearGradient>' +
      '</defs>' +
      '<rect x="0" y="0" width="180" height="110" rx="14" fill="url(#' + uid + '_bg)"/>' +
      // Soft icy light shafts & bubbles
      '<polygon points="34,0 64,0 44,110 18,110" fill="#ffffff" opacity="' + (isFound ? "0.09" : "0.24") + '"/>' +
      '<polygon points="94,0 128,0 108,110 76,110" fill="#ffffff" opacity="' + (isFound ? "0.07" : "0.18") + '"/>' +
      '<circle cx="26" cy="24" r="3.5" fill="none" stroke="#ffffff" stroke-width="1.4" opacity="0.5"/>' +
      '<circle cx="34" cy="36" r="2.2" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.45"/>' +
      '<circle cx="154" cy="22" r="3" fill="none" stroke="#ffffff" stroke-width="1.4" opacity="0.5"/>';

    // Fish geometry (facing right)
    var tailPath =
      '<path d="M ' + (tailX + 6) + ',55 Q ' + (tailX - 10) + ',34 ' + (tailX - 24) + ',30 Q ' + (tailX - 14) + ',55 ' + (tailX - 24) + ',80 Q ' + (tailX - 10) + ',76 ' + (tailX + 6) + ',55 Z" fill="url(#' + uid + '_fin)" stroke="' + (isFound ? spec.accent : "#648eb0") + '" stroke-width="2" stroke-linejoin="round"/>';

    var dorsalPath = isPerch
      ? '<path d="M 74,32 L 82,16 L 91,29 L 101,17 L 111,30 L 120,22 L 124,35 Z" fill="url(#' + uid + '_fin)" stroke="' + (isFound ? spec.accent : "#648eb0") + '" stroke-width="1.8" stroke-linejoin="round"/>'
      : '<path d="M 72,' + (55 - bodyRy + 3) + ' Q 96,' + (55 - bodyRy - 18) + ' 118,' + (55 - bodyRy + 5) + ' Z" fill="url(#' + uid + '_fin)" stroke="' + (isFound ? spec.accent : "#648eb0") + '" stroke-width="1.8" stroke-linejoin="round"/>';

    var ventralPath =
      '<path d="M 80,' + (55 + bodyRy - 2) + ' Q 92,' + (55 + bodyRy + 12) + ' 104,' + (55 + bodyRy - 3) + ' Z" fill="url(#' + uid + '_fin)" opacity="0.92"/>';

    var bodyPath =
      '<ellipse cx="96" cy="55" rx="' + bodyRx + '" ry="' + bodyRy + '" fill="url(#' + uid + '_body)" stroke="' + (isFound ? spec.accent : "#648eb0") + '" stroke-width="2.2"/>';

    var pectoralPath =
      '<path d="M 104,61 Q 90,74 79,68 Q 88,58 104,58 Z" fill="url(#' + uid + '_fin)" stroke="' + (isFound ? spec.accent : "#648eb0") + '" stroke-width="1.4" opacity="0.95"/>';

    var markings = "";
    if (isFound) {
      if (spec.pattern === "speckles") {
        markings =
          '<circle cx="78" cy="46" r="3" fill="#fff0c2" opacity="0.9"/>' +
          '<circle cx="92" cy="42" r="2.6" fill="#d93a48" opacity="0.85"/>' +
          '<circle cx="105" cy="47" r="3.2" fill="#fff0c2" opacity="0.9"/>' +
          '<circle cx="86" cy="54" r="2.4" fill="#d93a48" opacity="0.8"/>' +
          '<circle cx="67" cy="52" r="2.5" fill="#fff0c2" opacity="0.85"/>';
      } else if (spec.pattern === "chevrons") {
        markings =
          '<path d="M 74,43 Q 82,55 74,67 M 88,41 Q 96,55 88,69 M 102,43 Q 110,55 102,67" fill="none" stroke="#ffd8e8" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>' +
          '<circle cx="' + (tailX - 12) + '" cy="44" r="2" fill="#fff"/>' +
          '<circle cx="' + (tailX - 12) + '" cy="66" r="2" fill="#fff"/>';
      } else if (spec.pattern === "stripes") {
        markings =
          '<path d="M 72,36 L 76,59 M 86,31 L 90,61 M 100,32 L 103,60 M 114,37 L 116,56" stroke="#084c45" stroke-width="4.5" stroke-linecap="round" opacity="0.65"/>';
      } else if (spec.pattern === "sleek") {
        markings =
          '<path d="M 58,54 Q 96,50 132,54" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.75"/>' +
          '<path d="M 148,34 L 151,40 L 157,43 L 151,46 L 148,52 L 145,46 L 139,43 L 145,40 Z" fill="#fff5b8" opacity="0.85"/>';
      } else if (spec.pattern === "aurora") {
        markings =
          '<ellipse cx="96" cy="55" rx="' + (bodyRx + 5) + '" ry="' + (bodyRy + 5) + '" fill="none" stroke="#7cf7dc" stroke-width="2" opacity="0.45"/>' +
          '<circle cx="76" cy="48" r="3" fill="#ff9cc2"/>' +
          '<circle cx="91" cy="44" r="3.4" fill="#9cf7e4"/>' +
          '<circle cx="106" cy="49" r="3" fill="#ff9cc2"/>' +
          '<circle cx="84" cy="57" r="2.6" fill="#fff6d6"/>' +
          '<path d="M 38,24 L 40,29 L 45,31 L 40,33 L 38,38 L 36,33 L 31,31 L 36,29 Z" fill="#8dfbe1" opacity="0.9"/>' +
          '<path d="M 150,74 L 152,79 L 157,81 L 152,83 L 150,88 L 148,83 L 143,81 L 148,79 Z" fill="#ff9cc2" opacity="0.9"/>';
      } else if (spec.pattern === "golden") {
        markings =
          '<ellipse cx="96" cy="55" rx="' + (bodyRx + 6) + '" ry="' + (bodyRy + 6) + '" fill="none" stroke="#ffe47a" stroke-width="2.5" stroke-dasharray="6 4" opacity="0.7"/>' +
          '<path d="M 74,47 Q 80,55 74,63 M 88,44 Q 94,55 88,66 M 102,45 Q 108,55 102,65" fill="none" stroke="#fff8c9" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/>' +
          '<path d="M 36,26 L 39,34 L 47,37 L 39,40 L 36,48 L 33,40 L 25,37 L 33,34 Z" fill="#fff29c"/>' +
          '<path d="M 152,24 L 154,30 L 160,32 L 154,34 L 152,40 L 150,34 L 144,32 L 150,30 Z" fill="#fff29c"/>' +
          '<path d="M 148,78 L 150,83 L 155,85 L 150,87 L 148,92 L 146,87 L 141,85 L 146,83 Z" fill="#ffe066"/>';
      }
    }

    var face = isFound
      ? '<path d="M ' + (headX - 24) + ',44 Q ' + (headX - 18) + ',55 ' + (headX - 24) + ',66" fill="none" stroke="' + spec.accent + '" stroke-width="1.8" opacity="0.6"/>' +
        '<circle cx="' + (headX - 14) + '" cy="50" r="6.2" fill="#ffffff" stroke="#182747" stroke-width="1.4"/>' +
        '<circle cx="' + (headX - 12.5) + '" cy="50" r="3.4" fill="#101d38"/>' +
        '<circle cx="' + (headX - 11.2) + '" cy="48.5" r="1.4" fill="#ffffff"/>' +
        '<path d="M ' + (headX - 7) + ',59 Q ' + (headX - 2) + ',62 ' + (headX - 1) + ',57" fill="none" stroke="#182747" stroke-width="1.8" stroke-linecap="round"/>'
      : '<circle cx="96" cy="55" r="17" fill="#ffffff" opacity="0.88" stroke="#648eb0" stroke-width="2"/>' +
        '<text x="96" y="62" text-anchor="middle" font-size="22" font-weight="900" fill="#2c557d" font-family="system-ui,sans-serif">?</text>';

    return '<svg class="kb-fish-svg" viewBox="0 0 180 110" role="img" aria-label="' + escHtml(isFound ? spec.name + " illustration" : "Undiscovered winter fish silhouette") + '">' +
      bg + tailPath + dorsalPath + ventralPath + bodyPath + markings + pectoralPath + face +
      '</svg>';
  };

  /** Render crisp illustrated SVG for a Snowman creation. */
  function renderSnowmanSvg(sm) {
    var balls = sm.balls || 3;
    var scarfHex = SCARF_COLORS[sm.scarf] || SCARF_COLORS.red;
    var radii = balls === 2 ? [24, 16] : balls === 4 ? [22, 17, 13, 10] : balls === 5 ? [20, 16, 13, 10, 8] : [23, 17, 13];
    var y = 104;
    var circles = "";
    var headY = 40;
    var headR = radii[radii.length - 1];
    var neckY = 55;
    for (var i = 0; i < radii.length; i++) {
      var r = radii[i];
      y -= r;
      if (i === radii.length - 1) { headY = y; neckY = y + r - 1; }
      circles += '<circle cx="80" cy="' + y + '" r="' + r + '" fill="#ffffff" stroke="#b9d4ec" stroke-width="2"/>';
      if (i === 1 || (balls === 2 && i === 0)) {
        circles += '<circle cx="80" cy="' + (y - 3) + '" r="2.2" fill="#24324f"/><circle cx="80" cy="' + (y + 5) + '" r="2.2" fill="#24324f"/>';
      }
      y -= r * 0.72;
    }
    var hatSvg = "";
    if (sm.hat === "top") {
      hatSvg = '<rect x="64" y="' + (headY - headR - 14) + '" width="32" height="14" rx="2" fill="#24324f"/>' +
        '<rect x="64" y="' + (headY - headR - 5) + '" width="32" height="3.5" fill="' + scarfHex + '"/>' +
        '<rect x="58" y="' + (headY - headR - 2) + '" width="44" height="4" rx="2" fill="#24324f"/>';
    } else if (sm.hat === "beanie") {
      hatSvg = '<path d="M 65,' + (headY - headR + 3) + ' Q 80,' + (headY - headR - 16) + ' 95,' + (headY - headR + 3) + ' Z" fill="' + scarfHex + '"/>' +
        '<circle cx="80" cy="' + (headY - headR - 12) + '" r="4.5" fill="#fff"/>';
    } else if (sm.hat === "crown") {
      hatSvg = '<path d="M 67,' + (headY - headR + 1) + ' L 69,' + (headY - headR - 11) + ' L 75,' + (headY - headR - 4) + ' L 80,' + (headY - headR - 13) + ' L 85,' + (headY - headR - 4) + ' L 91,' + (headY - headR - 11) + ' L 93,' + (headY - headR + 1) + ' Z" fill="#f7b519" stroke="#b86b00" stroke-width="1.5"/>';
    }

    return '<svg class="kb-create-svg" viewBox="0 0 160 112" role="img" aria-label="' + escHtml(sm.title) + ' snowman">' +
      '<rect x="0" y="0" width="160" height="112" rx="12" fill="#dff0ff"/>' +
      '<ellipse cx="80" cy="108" rx="70" ry="12" fill="#ffffff"/>' +
      '<circle cx="28" cy="22" r="2.2" fill="#fff"/><circle cx="132" cy="30" r="2.8" fill="#fff"/><circle cx="120" cy="18" r="1.8" fill="#fff"/>' +
      // Twig arms
      '<path d="M 62,64 L 40,52 M 46,55 L 43,47" stroke="#6e4a2e" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M 98,64 L 120,52 M 114,55 L 117,47" stroke="#6e4a2e" stroke-width="3" stroke-linecap="round"/>' +
      circles +
      // Scarf
      '<rect x="66" y="' + (neckY - 2) + '" width="28" height="6" rx="3" fill="' + scarfHex + '"/>' +
      '<rect x="84" y="' + (neckY + 2) + '" width="6" height="14" rx="2.5" fill="' + scarfHex + '"/>' +
      // Face
      '<circle cx="75" cy="' + (headY - 2) + '" r="2" fill="#1d2b4f"/>' +
      '<circle cx="85" cy="' + (headY - 2) + '" r="2" fill="#1d2b4f"/>' +
      '<polygon points="80,' + (headY + 1) + ' 92,' + (headY + 3) + ' 80,' + (headY + 5) + '" fill="#ff7a2f"/>' +
      '<circle cx="72" cy="' + (headY + 3) + '" r="2.4" fill="#ff9bb5" opacity="0.65"/>' +
      '<circle cx="88" cy="' + (headY + 3) + '" r="2.4" fill="#ff9bb5" opacity="0.65"/>' +
      hatSvg +
      '</svg>';
  }

  /** Render crisp illustrated SVG for a Bakery Cookie Box (up to 5 frosted cookies). */
  function renderBakeryBoxSvg(box) {
    var cookies = box.cookies || [];
    var items = "";
    var spots = [
      [34, 42], [80, 42], [126, 42], [56, 80], [104, 80]
    ];
    for (var i = 0; i < Math.min(5, cookies.length); i++) {
      var ck = cookies[i];
      var pt = spots[i];
      var cx = pt[0], cy = pt[1];
      var fr = COOKIE_FROSTINGS[ck.frosting] || COOKIE_FROSTINGS.vanilla;
      var shapeSvg = "";
      if (ck.shape === "star") {
        shapeSvg = '<polygon points="0,-16 4.5,-5 16,-5 7,2 10.5,14 0,7 -10.5,14 -7,2 -16,-5 -4.5,-5" fill="#c98849" stroke="#8a5422" stroke-width="1.6"/>' +
          '<polygon points="0,-11 3,-3.5 11,-3.5 4.8,1.4 7,9.5 0,4.8 -7,9.5 -4.8,1.4 -11,-3.5 -3,-3.5" fill="' + fr + '"/>';
      } else if (ck.shape === "tree") {
        shapeSvg = '<polygon points="0,-16 14,10 -14,10" fill="#c98849" stroke="#8a5422" stroke-width="1.6"/>' +
          '<polygon points="0,-11 10,7 -10,7" fill="' + fr + '"/>' +
          '<rect x="-3" y="10" width="6" height="5" fill="#8a5422"/>';
      } else if (ck.shape === "gingerbread") {
        shapeSvg = '<circle cx="0" cy="-9" r="7" fill="#c98849" stroke="#8a5422" stroke-width="1.5"/>' +
          '<rect x="-11" y="-2" width="22" height="6" rx="3" fill="#c98849" stroke="#8a5422" stroke-width="1.4"/>' +
          '<rect x="-6" y="1" width="12" height="13" rx="4" fill="#c98849" stroke="#8a5422" stroke-width="1.4"/>' +
          '<circle cx="0" cy="4" r="2.2" fill="' + fr + '"/><circle cx="0" cy="10" r="2.2" fill="' + fr + '"/>';
      } else if (ck.shape === "mittens") {
        shapeSvg = '<rect x="-10" y="-12" width="18" height="22" rx="9" fill="#c98849" stroke="#8a5422" stroke-width="1.5"/>' +
          '<circle cx="10" cy="0" r="5" fill="#c98849" stroke="#8a5422" stroke-width="1.4"/>' +
          '<rect x="-7" y="-8" width="12" height="15" rx="6" fill="' + fr + '"/>';
      } else {
        shapeSvg = '<circle cx="0" cy="0" r="15" fill="#c98849" stroke="#8a5422" stroke-width="1.6"/>' +
          '<circle cx="0" cy="0" r="11" fill="' + fr + '"/>' +
          '<path d="M -7,0 L 7,0 M 0,-7 L 0,7 M -5,-5 L 5,5 M -5,5 L 5,-5" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>';
      }
      var spr = ck.sprinkles
        ? '<circle cx="-4" cy="-3" r="1.4" fill="#ff5c9a"/><circle cx="4" cy="2" r="1.4" fill="#3f8fe0"/><circle cx="0" cy="5" r="1.4" fill="#f7b519"/>'
        : '';
      items += '<g transform="translate(' + cx + ',' + cy + ')">' + shapeSvg + spr + '</g>';
    }

    return '<svg class="kb-create-svg" viewBox="0 0 160 112" role="img" aria-label="' + escHtml(box.title) + ' cookie box">' +
      '<rect x="0" y="0" width="160" height="112" rx="12" fill="#fff2df"/>' +
      '<rect x="8" y="14" width="144" height="90" rx="10" fill="#fde3c4" stroke="#c96f3c" stroke-width="2.5"/>' +
      '<rect x="8" y="14" width="144" height="12" rx="4" fill="#d94a59"/>' +
      '<circle cx="80" cy="20" r="6" fill="#ffd25a" stroke="#b86b00" stroke-width="1.5"/>' +
      items +
      '</svg>';
  }

  /** Render crisp illustrated SVG piano-roll grid for a Beat Studio melody. */
  function renderMelodySvg(mel) {
    var steps = mel.steps || [];
    var cols = steps.length > 8 ? 16 : 8;
    var padX = 14, padY = 16;
    var cellW = (160 - padX * 2) / cols;
    var cellH = 14;
    var bars = "";

    for (var row = 0; row < 5; row++) {
      var deg = 4 - row;
      var y = padY + row * (cellH + 3);
      for (var c = 0; c < cols; c++) {
        var x = padX + c * cellW;
        var st = steps[c];
        var active = false;
        if (typeof st === "number") active = st === deg;
        else if (isPlainObj(st)) active = st.inst !== "perc" && st.d === deg;
        else if (Array.isArray(st)) {
          for (var k = 0; k < st.length; k++) {
            var it = st[k];
            if (typeof it === "number" && it === deg) { active = true; break; }
            if (isPlainObj(it) && it.inst !== "perc" && it.d === deg) { active = true; break; }
          }
        }
        var fill = active ? MELODY_ROW_COLORS[deg] : "rgba(255,255,255,0.14)";
        var stroke = active ? "#ffffff" : "rgba(255,255,255,0.22)";
        bars += '<rect x="' + (x + 1.5).toFixed(1) + '" y="' + y + '" width="' + Math.max(4, cellW - 3).toFixed(1) + '" height="' + cellH + '" rx="3.5" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1"/>';
      }
    }

    return '<svg class="kb-create-svg" viewBox="0 0 160 112" role="img" aria-label="' + escHtml(mel.title) + ' melody pattern">' +
      '<rect x="0" y="0" width="160" height="112" rx="12" fill="#23325c"/>' +
      bars +
      '</svg>';
  }

  /** Render crisp icon-first wordless SVG diagram for a mini-game How-To step. */
  KB.renderHowToStepSvg = function (gameId, stepIndex) {
    var card = KB.getHowToCard(gameId);
    var step = card.steps[stepIndex] || card.steps[0];
    var d = step.diagram;
    var art = "";

    if (d === "snowball_throw") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#dff1ff"/>' +
        '<path d="M 38,94 Q 90,14 144,44" fill="none" stroke="#3f8fe0" stroke-width="4" stroke-dasharray="8 6" stroke-linecap="round"/>' +
        '<circle cx="144" cy="44" r="14" fill="#ffffff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<circle cx="144" cy="44" r="24" fill="none" stroke="#f7b519" stroke-width="3" opacity="0.8"/>' +
        '<circle cx="40" cy="92" r="10" fill="#ffffff" stroke="#3f8fe0" stroke-width="2.5"/>' +
        '<circle cx="144" cy="44" r="6" fill="#3f8fe0" opacity="0.25"/>';
    } else if (d === "arrows_lr" || d === "sled_steer" || d === "delivery_steer") {
      var vehicle = d === "sled_steer"
        ? '<path d="M 68,86 L 112,86 Q 118,86 120,78" fill="none" stroke="#d94a59" stroke-width="5" stroke-linecap="round"/><rect x="74" y="74" width="32" height="10" rx="4" fill="#d94a59"/>'
        : d === "delivery_steer"
          ? '<rect x="68" y="72" width="44" height="16" rx="7" fill="#d97b1e" stroke="#1d2b4f" stroke-width="2.5"/><circle cx="78" cy="90" r="5" fill="#1d2b4f"/><circle cx="102" cy="90" r="5" fill="#1d2b4f"/>'
          : '<circle cx="90" cy="76" r="14" fill="#3f8fe0" stroke="#1d2b4f" stroke-width="2.5"/><rect x="52" y="92" width="76" height="12" rx="4" fill="#ffffff" stroke="#9ec2de" stroke-width="2"/>';
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e8f5ff"/>' +
        '<rect x="18" y="28" width="46" height="36" rx="10" fill="#ffffff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<polygon points="48,37 30,46 48,55" fill="#1d2b4f"/>' +
        '<rect x="116" y="28" width="46" height="36" rx="10" fill="#ffffff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<polygon points="132,37 150,46 132,55" fill="#1d2b4f"/>' +
        '<path d="M 72,46 L 108,46" stroke="#3f8fe0" stroke-width="4" stroke-dasharray="5 5" stroke-linecap="round"/>' +
        vehicle;
    } else if (d === "snowball_duck") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e8f4ff"/>' +
        '<rect x="26" y="64" width="128" height="38" rx="8" fill="#ffffff" stroke="#7eaed4" stroke-width="3"/>' +
        '<path d="M 90,16 L 90,46 M 78,36 L 90,50 L 102,36" fill="none" stroke="#1f7a48" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="58" cy="84" r="10" fill="#e6f5ff" stroke="#3f8fe0" stroke-width="2.5"/>' +
        '<circle cx="90" cy="84" r="10" fill="#e6f5ff" stroke="#3f8fe0" stroke-width="2.5"/>' +
        '<circle cx="122" cy="84" r="10" fill="#e6f5ff" stroke="#3f8fe0" stroke-width="2.5"/>';
    } else if (d === "snowman_roll") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e7f7ff"/>' +
        '<circle cx="42" cy="76" r="12" fill="#ffffff" stroke="#7eaed4" stroke-width="2.5"/>' +
        '<circle cx="88" cy="70" r="18" fill="#ffffff" stroke="#7eaed4" stroke-width="2.5"/>' +
        '<circle cx="140" cy="64" r="24" fill="#ffffff" stroke="#2998b8" stroke-width="3"/>' +
        '<path d="M 42,32 Q 90,18 136,30" fill="none" stroke="#2998b8" stroke-width="4" stroke-linecap="round"/>' +
        '<polygon points="134,22 146,32 132,37" fill="#2998b8"/>';
    } else if (d === "snowman_stack") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e7f7ff"/>' +
        '<circle cx="90" cy="88" r="22" fill="#ffffff" stroke="#2998b8" stroke-width="2.8"/>' +
        '<circle cx="90" cy="54" r="16" fill="#ffffff" stroke="#2998b8" stroke-width="2.8"/>' +
        '<circle cx="90" cy="27" r="12" fill="#ffffff" stroke="#2998b8" stroke-width="2.8"/>' +
        '<path d="M 38,88 L 38,28 M 30,38 L 38,24 L 46,38" fill="none" stroke="#1f7a48" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (d === "snowman_dress") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e7f7ff"/>' +
        '<circle cx="90" cy="72" r="22" fill="#ffffff" stroke="#2998b8" stroke-width="2.8"/>' +
        '<circle cx="83" cy="68" r="2.5" fill="#1d2b4f"/><circle cx="97" cy="68" r="2.5" fill="#1d2b4f"/>' +
        '<polygon points="90,72 104,75 90,78" fill="#ff7a2f"/>' +
        '<rect x="70" y="28" width="40" height="16" rx="3" fill="#1d2b4f"/>' +
        '<rect x="62" y="42" width="56" height="5" rx="2.5" fill="#1d2b4f"/>' +
        '<rect x="70" y="39" width="40" height="4" fill="#d93a48"/>' +
        '<rect x="68" y="92" width="44" height="9" rx="4.5" fill="#d93a48"/>';
    } else if (d === "sled_gate") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff0f2"/>' +
        '<rect x="46" y="20" width="88" height="32" rx="10" fill="#1f7a48" stroke="#1d2b4f" stroke-width="3"/>' +
        '<path d="M 78,36 L 87,44 L 104,28" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="52" y="52" width="8" height="46" fill="#d94a59"/><rect x="120" y="52" width="8" height="46" fill="#d94a59"/>' +
        '<path d="M 90,104 L 90,66 M 78,76 L 90,62 L 102,76" fill="none" stroke="#1f7a48" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (d === "sled_flakes") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff0f2"/>' +
        '<path d="M 24,96 Q 90,34 156,74" fill="none" stroke="#ff9bb5" stroke-width="4" stroke-dasharray="7 6" stroke-linecap="round"/>' +
        '<g stroke="#3f8fe0" stroke-width="3.2" stroke-linecap="round">' +
        '  <path d="M 52,58 L 52,82 M 40,70 L 64,70 M 44,62 L 60,78 M 60,62 L 44,78"/>' +
        '  <path d="M 94,32 L 94,60 M 80,46 L 108,46 M 84,36 L 104,56 M 104,36 L 84,56"/>' +
        '  <path d="M 136,54 L 136,78 M 124,66 L 148,66 M 128,58 L 144,74 M 144,58 L 128,74"/>' +
        '</g>';
    } else if (d === "fishing_cast") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e5faf6"/>' +
        '<ellipse cx="96" cy="88" rx="44" ry="18" fill="#185b8a" stroke="#ffffff" stroke-width="4"/>' +
        '<line x1="32" y1="22" x2="96" y2="30" stroke="#5b3a24" stroke-width="5" stroke-linecap="round"/>' +
        '<line x1="96" y1="30" x2="96" y2="82" stroke="#1d2b4f" stroke-width="2.5" stroke-dasharray="4 3"/>' +
        '<circle cx="96" cy="82" r="10" fill="#e8382f" stroke="#1d2b4f" stroke-width="2"/>' +
        '<path d="M 86,82 A 10,10 0 0,0 106,82 Z" fill="#ffffff"/>';
    } else if (d === "fishing_tap") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#185b8a"/>' +
        '<ellipse cx="88" cy="70" rx="34" ry="16" fill="#ff7a2f" stroke="#fff" stroke-width="2.5"/>' +
        '<polygon points="56,70 40,56 40,84" fill="#ff7a2f" stroke="#fff" stroke-width="2"/>' +
        '<circle cx="106" cy="66" r="4" fill="#fff"/><circle cx="107" cy="66" r="2" fill="#101d38"/>' +
        '<rect x="54" y="16" width="68" height="28" rx="12" fill="#e9ffe9" stroke="#1fa64a" stroke-width="3.5"/>' +
        '<path d="M 78,30 L 86,37 L 101,23" fill="none" stroke="#1fa64a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="132" cy="70" r="16" fill="none" stroke="#ffd25a" stroke-width="3.5"/>' +
        '<circle cx="132" cy="70" r="7" fill="#ffd25a"/>';
    } else if (d === "fishing_reel") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e5faf6"/>' +
        '<circle cx="64" cy="60" r="28" fill="#ffffff" stroke="#e8443a" stroke-width="6"/>' +
        '<text x="64" y="72" text-anchor="middle" font-size="38" font-weight="900" fill="#e8443a" font-family="system-ui,sans-serif">!</text>' +
        '<path d="M 126,92 L 126,30 M 112,46 L 126,26 L 140,46" fill="none" stroke="#1f7a48" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (d === "cocoa_order") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff4e6"/>' +
        '<rect x="34" y="18" width="112" height="58" rx="18" fill="#ffffff" stroke="#c26d27" stroke-width="3.5"/>' +
        '<polygon points="78,76 90,94 102,76" fill="#ffffff" stroke="#c26d27" stroke-width="3"/>' +
        '<rect x="74" y="36" width="32" height="26" rx="6" fill="#d93a48" stroke="#1d2b4f" stroke-width="2.5"/>' +
        '<circle cx="84" cy="34" r="5" fill="#fff"/><circle cx="96" cy="34" r="5" fill="#fff"/>';
    } else if (d === "cocoa_fill") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff4e6"/>' +
        '<rect x="60" y="54" width="60" height="48" rx="10" fill="#d93a48" stroke="#1d2b4f" stroke-width="3"/>' +
        '<path d="M 120,64 C 138,64 138,90 120,90" fill="none" stroke="#d93a48" stroke-width="6" stroke-linecap="round"/>' +
        '<rect x="68" y="22" width="16" height="14" rx="5" fill="#ffffff" stroke="#1d2b4f" stroke-width="2.2"/>' +
        '<rect x="94" y="18" width="16" height="14" rx="5" fill="#ffffff" stroke="#1d2b4f" stroke-width="2.2"/>' +
        '<path d="M 90,34 L 90,50 M 82,44 L 90,52 L 98,44" fill="none" stroke="#1f7a48" stroke-width="4" stroke-linecap="round"/>';
    } else if (d === "cocoa_serve") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff4e6"/>' +
        '<rect x="34" y="54" width="48" height="42" rx="8" fill="#3f8fe0" stroke="#1d2b4f" stroke-width="3"/>' +
        '<path d="M 42,54 Q 58,34 74,54 Z" fill="#ffffff" stroke="#1d2b4f" stroke-width="2"/>' +
        '<path d="M 94,74 L 146,74 M 134,62 L 150,74 L 134,86" fill="none" stroke="#1f7a48" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M 136,24 L 139,32 L 147,35 L 139,38 L 136,46 L 133,38 L 125,35 L 133,32 Z" fill="#f7b519"/>';
    } else if (d === "skating_glide") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e6f5ff"/>' +
        '<path d="M 30,86 C 58,24 122,24 150,86 C 122,102 58,102 30,86" fill="none" stroke="#3b82d6" stroke-width="4" stroke-dasharray="7 5"/>' +
        '<circle cx="90" cy="40" r="14" fill="#ffffff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<path d="M 78,56 L 102,56" stroke="#3b82d6" stroke-width="5" stroke-linecap="round"/>';
    } else if (d === "skating_arch") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e6f5ff"/>' +
        '<path d="M 46,98 L 46,52 A 44,36 0 0,1 134,52 L 134,98" fill="none" stroke="#1f7a48" stroke-width="10" stroke-linecap="round"/>' +
        '<path d="M 90,104 L 90,56 M 78,68 L 90,52 L 102,68" fill="none" stroke="#3b82d6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (d === "skating_stars") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#e6f5ff"/>' +
        '<polygon points="50,42 56,56 71,56 59,65 64,80 50,71 36,80 41,65 29,56 44,56" fill="#ffd25a" stroke="#b86b00" stroke-width="2"/>' +
        '<polygon points="94,22 101,38 118,38 104,48 110,64 94,54 78,64 84,48 70,38 87,38" fill="#ffd25a" stroke="#b86b00" stroke-width="2.2"/>' +
        '<polygon points="136,46 142,60 157,60 145,69 150,84 136,75 122,84 127,69 115,60 130,60" fill="#ffd25a" stroke="#b86b00" stroke-width="2"/>';
    } else if (d === "studio_grid") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#23325c"/>' +
        '<rect x="20" y="20" width="30" height="22" rx="6" fill="#b788ff" stroke="#fff" stroke-width="2"/>' +
        '<rect x="56" y="20" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>' +
        '<rect x="92" y="20" width="30" height="22" rx="6" fill="#57b8ff" stroke="#fff" stroke-width="2"/>' +
        '<rect x="128" y="20" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>' +
        '<rect x="20" y="48" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>' +
        '<rect x="56" y="48" width="30" height="22" rx="6" fill="#5fd69b" stroke="#fff" stroke-width="2"/>' +
        '<rect x="92" y="48" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>' +
        '<rect x="128" y="48" width="30" height="22" rx="6" fill="#ffbe55" stroke="#fff" stroke-width="2"/>' +
        '<rect x="20" y="76" width="30" height="22" rx="6" fill="#ff84b7" stroke="#fff" stroke-width="2"/>' +
        '<rect x="56" y="76" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>' +
        '<rect x="92" y="76" width="30" height="22" rx="6" fill="#ff84b7" stroke="#fff" stroke-width="2"/>' +
        '<rect x="128" y="76" width="30" height="22" rx="6" fill="rgba(255,255,255,.16)"/>';
    } else if (d === "studio_inst") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#f3ecff"/>' +
        '<rect x="22" y="34" width="40" height="52" rx="12" fill="#ffffff" stroke="#8f5ce6" stroke-width="3"/>' +
        '<circle cx="42" cy="56" r="10" fill="#ffd25a"/>' +
        '<rect x="70" y="26" width="40" height="68" rx="12" fill="#8f5ce6" stroke="#1d2b4f" stroke-width="3"/>' +
        '<path d="M 90,46 L 90,72 M 90,46 L 102,42 L 102,66" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>' +
        '<rect x="118" y="34" width="40" height="52" rx="12" fill="#ffffff" stroke="#8f5ce6" stroke-width="3"/>' +
        '<circle cx="138" cy="60" r="10" fill="#6ec4ff"/>';
    } else if (d === "studio_play") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#f3ecff"/>' +
        '<circle cx="90" cy="60" r="36" fill="#1f7a48" stroke="#1d2b4f" stroke-width="3.5"/>' +
        '<polygon points="80,42 114,60 80,78" fill="#ffffff"/>' +
        '<path d="M 140,36 Q 152,60 140,84" fill="none" stroke="#8f5ce6" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M 40,36 Q 28,60 40,84" fill="none" stroke="#8f5ce6" stroke-width="4" stroke-linecap="round"/>';
    } else if (d === "delivery_parcel") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff4e6"/>' +
        '<rect x="60" y="36" width="60" height="52" rx="8" fill="#d97b1e" stroke="#1d2b4f" stroke-width="3"/>' +
        '<rect x="85" y="36" width="10" height="52" fill="#ffd25a"/>' +
        '<rect x="60" y="57" width="60" height="10" fill="#ffd25a"/>' +
        '<path d="M 30,24 L 33,32 L 41,35 L 33,38 L 30,46 L 27,38 L 19,35 L 27,32 Z" fill="#f7b519"/>' +
        '<path d="M 148,26 L 151,34 L 159,37 L 151,40 L 148,48 L 145,40 L 137,37 L 145,34 Z" fill="#f7b519"/>';
    } else if (d === "delivery_porch") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff4e6"/>' +
        '<polygon points="44,54 90,20 136,54" fill="#d94a59" stroke="#1d2b4f" stroke-width="3" stroke-linejoin="round"/>' +
        '<rect x="54" y="54" width="72" height="48" rx="4" fill="#ffffff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<rect x="78" y="68" width="24" height="34" rx="4" fill="#1f7a48"/>' +
        '<circle cx="142" cy="78" r="12" fill="#1f7a48" stroke="#1d2b4f" stroke-width="2.5"/>' +
        '<path d="M 136,78 L 141,83 L 149,73" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>';
    } else if (d === "bakery_frost") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff0f6"/>' +
        '<circle cx="48" cy="70" r="22" fill="#ff8cb8" stroke="#1d2b4f" stroke-width="3"/>' +
        '<circle cx="90" cy="48" r="22" fill="#6ec4ff" stroke="#1d2b4f" stroke-width="3"/>' +
        '<circle cx="132" cy="70" r="22" fill="#6de0ae" stroke="#1d2b4f" stroke-width="3"/>';
    } else if (d === "bakery_tap") {
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff0f6"/>' +
        '<circle cx="90" cy="64" r="36" fill="#c98849" stroke="#8a5422" stroke-width="3"/>' +
        '<circle cx="90" cy="64" r="27" fill="#fff5e2"/>' +
        '<circle cx="76" cy="54" r="4" fill="#ff5c9a"/><circle cx="102" cy="56" r="4" fill="#3f8fe0"/>' +
        '<circle cx="88" cy="74" r="4" fill="#f7b519"/><circle cx="104" cy="72" r="4" fill="#1f7a48"/>' +
        '<circle cx="74" cy="72" r="4" fill="#8f63ff"/>';
    } else {
      // bakery_box
      art =
        '<rect x="0" y="0" width="180" height="120" rx="14" fill="#fff0f6"/>' +
        '<rect x="44" y="42" width="92" height="58" rx="10" fill="#fde3c4" stroke="#cf5686" stroke-width="3.5"/>' +
        '<rect x="84" y="42" width="12" height="58" fill="#d94a59"/>' +
        '<rect x="44" y="64" width="92" height="12" fill="#d94a59"/>' +
        '<circle cx="90" cy="36" r="12" fill="#ffd25a" stroke="#b86b00" stroke-width="2.5"/>';
    }

    return '<svg class="kb-howto-svg" viewBox="0 0 180 120" role="img" aria-label="' + escHtml(step.alt) + '">' + art + '</svg>';
  };

  /* =========================================================================
   * 7) Melody Playback Preview (Safe Wrapper over SD.A.porchJingle)
   * ========================================================================= */
  function stopMelodyPreview() {
    if (_melodyStopTimer) {
      clearTimeout(_melodyStopTimer);
      _melodyStopTimer = null;
    }
    _playingMelodyId = null;
    if (SD.A && typeof SD.A.porchJingle === "function") {
      try { SD.A.porchJingle(null); } catch (e) {}
    }
  }

  function toggleMelodyPreview(mel) {
    if (!mel) return;
    if (_playingMelodyId === mel.id) {
      stopMelodyPreview();
      if (_modalOpen && _activeTab === "creations") renderModal();
      return;
    }
    stopMelodyPreview();
    _playingMelodyId = mel.id;
    if (SD.A && typeof SD.A.porchJingle === "function") {
      try {
        SD.A.porchJingle({ bpm: mel.bpm, inst: mel.inst, steps: mel.steps });
      } catch (e) {}
    } else if (SD.A && SD.A.sfx && typeof SD.A.sfx.jingle === "function") {
      try { SD.A.sfx.jingle(); } catch (e) {}
    }
    var ms = Math.max(2000, Math.min(8000, Math.round((mel.steps.length || 8) * (60000 / (mel.bpm || 100) / 2) + 400)));
    _melodyStopTimer = setTimeout(function () {
      stopMelodyPreview();
      if (_modalOpen && _activeTab === "creations") renderModal();
    }, ms);
    if (_modalOpen && _activeTab === "creations") renderModal();
  }

  /* =========================================================================
   * 8) Accessible Storybook Modal UI (Fish Book, My Creations, Wordless How-To)
   * ========================================================================= */
  function ensureStyles() {
    if (!doc || doc.getElementById("sdKeepsakeBooksStyle")) return;
    var st = doc.createElement("style");
    st.id = "sdKeepsakeBooksStyle";
    st.textContent =
      "#keepsakeBooksModal{position:fixed;inset:0;z-index:88;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(16,28,56,.62);backdrop-filter:blur(4px);box-sizing:border-box;}" +
      "#keepsakeBooksModal[hidden]{display:none;}" +
      ".kb-card{width:min(940px,100%);max-height:min(94vh,692px);display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-radius:24px;background:linear-gradient(180deg,#fffdf8 0%,#eef6ff 100%);border:3.5px solid #1d2b4f;box-shadow:0 12px 0 rgba(29,43,79,.28),0 24px 48px rgba(12,22,46,.36);color:#1d2b4f;box-sizing:border-box;overflow:hidden;font-family:var(--read,'Andika','Fredoka',system-ui,sans-serif);}" +
      ".kb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}" +
      ".kb-title-wrap{display:flex;align-items:center;gap:11px;min-width:0;}" +
      ".kb-badge-ic{width:46px;height:46px;border-radius:15px;display:grid;place-items:center;font-size:25px;background:linear-gradient(180deg,#fff3d1,#ffd67a);border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.22);flex:none;}" +
      ".kb-title{margin:0;font:800 1.36rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".kb-sub{margin:2px 0 0;font-size:.86rem;color:#38507d;font-weight:700;}" +
      ".kb-close{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:50%;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;cursor:pointer;display:grid;place-items:center;flex:none;box-shadow:0 3px 0 rgba(29,43,79,.2);}" +
      ".kb-close:focus-visible,.kb-tab:focus-visible,.kb-fish-card:focus-visible,.kb-pill-btn:focus-visible,.kb-game-btn:focus-visible,.kb-done-btn:focus-visible,.kb-play-btn:focus-visible,.kb-hear-btn:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      ".kb-tabs{display:flex;flex-wrap:wrap;gap:8px;}" +
      ".kb-tab{min-height:44px;min-width:44px;padding:7px 16px;border-radius:999px;border:2.5px solid rgba(29,43,79,.24);background:#fff;color:#1d2b4f;font:800 .94rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:7px;transition:transform .12s ease;}" +
      ".kb-tab[aria-selected='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.25);}" +
      ".kb-body{overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:2px;flex:1;min-height:0;}" +
      /* Fish Book */
      ".kb-fish-top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:8px;align-items:stretch;}" +
      ".kb-progress-bar-wrap{padding:8px 12px;border-radius:16px;background:linear-gradient(135deg,#e3f4ff 0%,#fff8e3 100%);border:2.5px solid #3f8fe0;display:flex;flex-direction:column;justify-content:center;gap:5px;}" +
      ".kb-prog-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font:800 .95rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);}" +
      ".kb-prog-track{height:11px;border-radius:999px;background:rgba(29,43,79,.14);overflow:hidden;border:1.5px solid rgba(29,43,79,.2);}" +
      ".kb-prog-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#1ca58d,#3f8fe0,#f7b519);transition:width .25s ease;}" +
      ".kb-prog-meta{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".kb-stat-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#fff;border:1.8px solid rgba(29,43,79,.2);font-size:.76rem;font-weight:800;color:#1d2b4f;}" +
      ".kb-spotlight{padding:8px 11px;border-radius:16px;background:#fff;border:2.5px solid rgba(29,43,79,.2);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;align-items:center;gap:10px;}" +
      ".kb-spot-art{width:120px;flex:none;}" +
      ".kb-spot-info{min-width:0;display:flex;flex-direction:column;gap:3px;}" +
      ".kb-spot-name{margin:0;font:800 1.02rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".kb-spot-fact{margin:0;font-size:.79rem;color:#36507d;line-height:1.22;font-weight:600;}" +
      ".kb-spot-pills{display:flex;flex-wrap:wrap;gap:4px;}" +
      ".kb-rarity{padding:2px 7px;border-radius:999px;font-size:.7rem;font-weight:800;text-transform:uppercase;letter-spacing:.03em;}" +
      ".kb-rarity-Common{background:#e6f4ff;color:#1f588a;}" +
      ".kb-rarity-Rare{background:#e3faf4;color:#0e6e5e;}" +
      ".kb-rarity-Legendary{background:#fff1bf;color:#8c4f00;border:1.5px solid #e6a617;}" +
      ".kb-fish-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding-bottom:4px;}" +
      ".kb-fish-card{min-width:44px;min-height:112px;padding:6px 8px 6px;border-radius:16px;border:2.5px solid rgba(29,43,79,.2);background:#fff;color:#1d2b4f;cursor:pointer;display:flex;flex-direction:column;gap:4px;text-align:left;font:inherit;transition:transform .12s ease,border-color .12s ease;}" +
      ".kb-fish-card.is-found{background:linear-gradient(180deg,#ffffff 0%,#f5fbff 100%);border-color:rgba(29,43,79,.32);}" +
      ".kb-fish-card.is-selected{border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.26);}" +
      ".kb-fish-card.is-legendary.is-found{background:linear-gradient(180deg,#fffdf0 0%,#fff3c7 100%);border-color:#d99a1e;}" +
      ".kb-fish-svg{width:100%;height:auto;max-height:106px;display:block;border-radius:11px;}" +
      ".kb-fish-card .kb-fish-svg{max-height:92px;}" +
      ".kb-fc-row{display:flex;align-items:center;justify-content:space-between;gap:5px;width:100%;}" +
      ".kb-fc-name{font:800 .9rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".kb-fc-meta{font-size:.75rem;font-weight:800;color:#355280;}" +
      /* Creations Showcase */
      ".kb-filter-row{display:flex;flex-wrap:wrap;gap:7px;}" +
      ".kb-pill-btn{min-width:44px;min-height:44px;padding:6px 14px;border-radius:999px;border:2.2px solid rgba(29,43,79,.22);background:#fff;color:#1d2b4f;font:800 .88rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:6px;}" +
      ".kb-pill-btn[aria-pressed='true']{background:#ffd873;border-color:#1d2b4f;box-shadow:0 2px 0 rgba(29,43,79,.22);}" +
      ".kb-creations-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;}" +
      ".kb-create-card{padding:10px;border-radius:18px;background:#fff;border:2.5px solid rgba(29,43,79,.2);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;flex-direction:column;gap:7px;}" +
      ".kb-create-pic{width:100%;aspect-ratio:160/112;border-radius:12px;overflow:hidden;background:#eef6ff;display:flex;align-items:center;justify-content:center;}" +
      ".kb-create-pic img,.kb-create-svg{width:100%;height:100%;object-fit:cover;display:block;}" +
      ".kb-create-title{margin:0;font:800 .96rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".kb-create-sub{margin:0;font-size:.78rem;color:#3a5585;font-weight:700;}" +
      ".kb-play-btn{min-width:44px;min-height:44px;padding:7px 14px;border-radius:999px;border:2.2px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .86rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;align-self:flex-start;}" +
      ".kb-play-btn.is-playing{background:#d94a59;}" +
      ".kb-empty-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;}" +
      ".kb-empty-card{padding:14px 12px;border-radius:18px;background:linear-gradient(180deg,#ffffff 0%,#f5faff 100%);border:2.5px dashed rgba(29,43,79,.26);text-align:center;display:flex;flex-direction:column;align-items:center;gap:6px;}" +
      ".kb-empty-ic{font-size:34px;line-height:1;}" +
      ".kb-empty-title{margin:0;font:800 .96rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);}" +
      ".kb-empty-hint{margin:0;font-size:.82rem;color:#3a5585;line-height:1.3;font-weight:600;}" +
      /* Wordless How-To Cards */
      ".kb-game-strip{display:flex;flex-wrap:wrap;gap:6px;}" +
      ".kb-game-btn{min-width:44px;min-height:44px;padding:5px 11px;border-radius:14px;border:2.2px solid rgba(29,43,79,.22);background:#fff;color:#1d2b4f;font:800 .82rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:5px;}" +
      ".kb-game-btn[aria-pressed='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.24);}" +
      ".kb-howto-panel{padding:14px;border-radius:20px;border:3px solid #1d2b4f;background:#fff;display:flex;flex-direction:column;gap:12px;}" +
      ".kb-howto-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}" +
      ".kb-howto-title{margin:0;font:800 1.2rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);display:flex;align-items:center;gap:8px;}" +
      ".kb-hear-btn{min-width:44px;min-height:44px;padding:6px 14px;border-radius:999px;border:2.5px solid #1d2b4f;background:#fff5d6;color:#1d2b4f;font:800 .88rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:6px;}" +
      ".kb-steps-row{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:8px;align-items:center;}" +
      ".kb-step-card{padding:10px;border-radius:16px;background:#f8fbff;border:2.5px solid rgba(29,43,79,.2);display:flex;flex-direction:column;align-items:center;gap:8px;}" +
      ".kb-step-num{width:30px;height:30px;border-radius:50%;background:#1d2b4f;color:#fff;font:900 .95rem/30px var(--display,'Fredoka',system-ui,sans-serif);text-align:center;}" +
      ".kb-howto-svg{width:100%;max-width:190px;height:auto;display:block;border-radius:12px;}" +
      ".kb-step-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:#fff;border:2px solid #1d2b4f;font:900 .88rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);letter-spacing:.03em;}" +
      ".kb-step-arrow{font-size:24px;font-weight:900;color:#3f8fe0;user-select:none;}" +
      /* Footer */
      ".kb-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-top:4px;}" +
      ".kb-foot-note{margin:0;font-size:.82rem;color:#415b8c;font-weight:700;}" +
      ".kb-done-btn{min-height:44px;min-width:118px;padding:10px 22px;border-radius:999px;border:2.5px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .95rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 0 #145230;}" +
      ".kb-res-shortcut{min-height:44px;min-width:44px;margin:10px auto 0 !important;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 18px;border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.22);}" +
      ".kb-res-shortcut[hidden]{display:none !important;}" +
      ".kb-res-shortcut:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      ".kb-reduce-motion .kb-tab,.kb-reduce-motion .kb-fish-card,.kb-reduce-motion .kb-prog-fill{transition:none;}" +
      "@media (max-width:700px){.kb-fish-top,.kb-fish-grid,.kb-creations-grid,.kb-empty-grid{grid-template-columns:1fr;}.kb-steps-row{grid-template-columns:1fr;}.kb-step-arrow{display:none;}}" +
      "@media (prefers-reduced-motion:reduce){.kb-tab,.kb-fish-card,.kb-prog-fill{transition:none;}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function ensureModalDom() {
    if (_modalEl || !doc || !doc.body) return _modalEl;
    ensureStyles();

    var sec = doc.createElement("section");
    sec.id = "keepsakeBooksModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "kbTitle");

    sec.innerHTML =
      '<div class="kb-card">' +
      '  <div class="kb-head">' +
      '    <div class="kb-title-wrap">' +
      '      <span class="kb-badge-ic" id="kbHeadIcon" aria-hidden="true">🐟</span>' +
      '      <div>' +
      '        <h2 class="kb-title" id="kbTitle">Winter Fish Book</h2>' +
      '        <p class="kb-sub" id="kbSub">Collect all 6 winter pond species</p>' +
      '      </div>' +
      '    </div>' +
      '    <button type="button" class="kb-close" id="kbCloseBtn" aria-label="Close Keepsake Book">' +
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="kb-tabs" role="tablist" aria-label="Keepsake books">' +
      '    <button type="button" class="kb-tab" id="kbTabFish" role="tab" aria-selected="true" data-tab="fish"><span aria-hidden="true">🐟</span><span>Fish Book</span></button>' +
      '    <button type="button" class="kb-tab" id="kbTabCreations" role="tab" aria-selected="false" data-tab="creations"><span aria-hidden="true">✨</span><span>My Creations</span></button>' +
      '    <button type="button" class="kb-tab" id="kbTabHowTo" role="tab" aria-selected="false" data-tab="howto"><span aria-hidden="true">📖</span><span>How to Play</span></button>' +
      '  </div>' +
      '  <div class="kb-body" id="kbBody" aria-live="polite"></div>' +
      '  <div class="kb-foot">' +
      '    <p class="kb-foot-note" id="kbFootNote">Saved locally on this device for your winter adventures</p>' +
      '    <button type="button" class="kb-done-btn" id="kbDoneBtn">Done</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    _modalEl = sec;

    var closeBtn = doc.getElementById("kbCloseBtn");
    var doneBtn = doc.getElementById("kbDoneBtn");
    var tabFish = doc.getElementById("kbTabFish");
    var tabCreations = doc.getElementById("kbTabCreations");
    var tabHowTo = doc.getElementById("kbTabHowTo");

    if (closeBtn) closeBtn.onclick = function () { playTap(); KB.close(); };
    if (doneBtn) doneBtn.onclick = function () { playTap(); KB.close(); };
    if (tabFish) tabFish.onclick = function () { playTap(); stopMelodyPreview(); _activeTab = "fish"; renderModal(); };
    if (tabCreations) tabCreations.onclick = function () { playTap(); stopMelodyPreview(); _activeTab = "creations"; renderModal(); };
    if (tabHowTo) tabHowTo.onclick = function () { playTap(); stopMelodyPreview(); _activeTab = "howto"; renderModal(); };

    sec.addEventListener("click", function (e) {
      if (e && e.target === sec) KB.close();
    });

    return sec;
  }

  function renderFishBookBody(book) {
    var sel = book.entries[0];
    for (var i = 0; i < book.entries.length; i++) {
      if (book.entries[i].id === _selectedFishId) { sel = book.entries[i]; break; }
    }
    var pct = book.totalSpecies > 0 ? Math.round((book.discoveredCount / book.totalSpecies) * 100) : 0;

    var spotHtml =
      '<div class="kb-spotlight" role="region" aria-label="Selected winter fish details">' +
      '  <div class="kb-spot-art">' + KB.renderFishSvg(sel.id, sel.discovered, { large: true }) + '</div>' +
      '  <div class="kb-spot-info">' +
      '    <div class="kb-spot-pills">' +
      '      <span class="kb-rarity kb-rarity-' + escHtml(sel.rarity) + '">' + escHtml(sel.rarity) + '</span>' +
      '      <span class="kb-stat-chip">❄️ ' + escHtml(sel.habitat) + '</span>' +
      '    </div>' +
      '    <h3 class="kb-spot-name">' + escHtml(sel.discovered ? sel.name : "Undiscovered Fish") + '</h3>' +
      '    <p class="kb-spot-fact">' + escHtml(sel.discovered ? sel.fact : "Cast your line at the Ice Fishing pond to discover this winter swimmer!") + '</p>' +
      '    <div class="kb-spot-pills">' +
      '      <span class="kb-stat-chip">🪣 Caught: ' + sel.count + '</span>' +
      '      <span class="kb-stat-chip">📏 Best: ' + escHtml(sel.bestLabel) + '</span>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    var progressHtml =
      '<div class="kb-progress-bar-wrap" role="region" aria-label="Fish collection progress">' +
      '  <div class="kb-prog-head">' +
      '    <span>🎣 ' + book.discoveredCount + ' of ' + book.totalSpecies + ' Species Discovered</span>' +
      '    <span>' + pct + '%</span>' +
      '  </div>' +
      '  <div class="kb-prog-track" role="progressbar" aria-valuenow="' + book.discoveredCount + '" aria-valuemin="0" aria-valuemax="' + book.totalSpecies + '">' +
      '    <div class="kb-prog-fill" style="width:' + pct + '%"></div>' +
      '  </div>' +
      '  <div class="kb-prog-meta">' +
      '    <span class="kb-stat-chip">🐟 Total Caught: ' + book.totalCaught + '</span>' +
      (book.discoveredCount === book.totalSpecies ? '<span class="kb-stat-chip">🏆 Complete Collection!</span>' : '<span class="kb-stat-chip">✨ Swim &amp; Catch More</span>') +
      '  </div>' +
      '</div>';

    var cardsHtml = book.entries.map(function (entry) {
      var cls = "kb-fish-card" +
        (entry.discovered ? " is-found" : " is-hidden") +
        (entry.id === sel.id ? " is-selected" : "") +
        (entry.rarity === "Legendary" ? " is-legendary" : "");
      return '<button type="button" class="' + cls + '" data-fish="' + escHtml(entry.id) + '" aria-pressed="' + String(entry.id === sel.id) + '">' +
        KB.renderFishSvg(entry.id, entry.discovered) +
        '  <div class="kb-fc-row">' +
        '    <span class="kb-fc-name">' + escHtml(entry.discovered ? entry.name : "???") + '</span>' +
        '    <span class="kb-rarity kb-rarity-' + escHtml(entry.rarity) + '">' + escHtml(entry.rarity) + '</span>' +
        '  </div>' +
        '  <div class="kb-fc-row kb-fc-meta">' +
        '    <span>' + (entry.discovered ? ('Caught ×' + entry.count) : 'Not caught yet') + '</span>' +
        '    <span>' + (entry.discovered ? ('📏 ' + escHtml(entry.bestLabel)) : '❄️') + '</span>' +
        '  </div>' +
        '</button>';
    }).join("");

    return '<div class="kb-fish-top">' + progressHtml + spotHtml + '</div>' +
      '<div class="kb-fish-grid" role="group" aria-label="Winter fish species">' + cardsHtml + '</div>';
  }

  function renderCreationsBody(creations) {
    var filters = [
      { id: "all", label: "All (" + creations.totalCount + ")", icon: "✨" },
      { id: "snowman", label: "Snowmen (" + creations.snowmen.length + ")", icon: "☃️" },
      { id: "bakery", label: "Cookie Boxes (" + creations.bakeryBoxes.length + ")", icon: "🍪" },
      { id: "studio", label: "Melodies (" + creations.melodies.length + ")", icon: "🎵" }
    ];
    var filterHtml = '<div class="kb-filter-row" role="group" aria-label="Filter creations">' +
      filters.map(function (f) {
        return '<button type="button" class="kb-pill-btn" data-filter="' + escHtml(f.id) + '" aria-pressed="' + String(_creationsFilter === f.id) + '">' +
          '<span aria-hidden="true">' + f.icon + '</span><span>' + escHtml(f.label) + '</span></button>';
      }).join("") + '</div>';

    var cards = [];
    if (_creationsFilter === "all" || _creationsFilter === "snowman") {
      for (var s = 0; s < creations.snowmen.length; s++) {
        var sm = creations.snowmen[s];
        var smPic = sm.photo
          ? '<img alt="' + escHtml(sm.title) + ' snowman" src="' + escHtml(sm.photo) + '">'
          : renderSnowmanSvg(sm);
        cards.push(
          '<article class="kb-create-card" data-kind="snowman">' +
          '  <div class="kb-create-pic">' + smPic + '</div>' +
          '  <h3 class="kb-create-title">☃️ ' + escHtml(sm.title) + '</h3>' +
          '  <p class="kb-create-sub">' + sm.balls + ' snowballs · ' + sm.decoCount + (sm.decoCount === 1 ? ' decoration' : ' decorations') + '</p>' +
          '</article>'
        );
      }
    }
    if (_creationsFilter === "all" || _creationsFilter === "bakery") {
      for (var b = 0; b < creations.bakeryBoxes.length; b++) {
        var bx = creations.bakeryBoxes[b];
        cards.push(
          '<article class="kb-create-card" data-kind="bakery">' +
          '  <div class="kb-create-pic">' + renderBakeryBoxSvg(bx) + '</div>' +
          '  <h3 class="kb-create-title">🍪 ' + escHtml(bx.title) + '</h3>' +
          '  <p class="kb-create-sub">' + bx.cookies.length + ' frosted winter cookies</p>' +
          '</article>'
        );
      }
    }
    if (_creationsFilter === "all" || _creationsFilter === "studio") {
      for (var m = 0; m < creations.melodies.length; m++) {
        var ml = creations.melodies[m];
        var inst = STUDIO_INSTRUMENTS[ml.inst] || STUDIO_INSTRUMENTS.celesta;
        var playing = _playingMelodyId === ml.id;
        cards.push(
          '<article class="kb-create-card" data-kind="studio">' +
          '  <div class="kb-create-pic">' + renderMelodySvg(ml) + '</div>' +
          '  <h3 class="kb-create-title">' + inst.icon + ' ' + escHtml(ml.title) + '</h3>' +
          '  <p class="kb-create-sub">' + escHtml(inst.label) + ' · ' + ml.bpm + ' BPM</p>' +
          '  <button type="button" class="kb-play-btn' + (playing ? ' is-playing' : '') + '" data-play-melody="' + escHtml(ml.id) + '" aria-pressed="' + String(playing) + '">' +
          (playing ? '■ Stop' : '▶ Play') + '</button>' +
          '</article>'
        );
      }
    }

    if (cards.length > 0) {
      return filterHtml + '<div class="kb-creations-grid">' + cards.join("") + '</div>';
    }

    // Warm, encouraging safe empty state
    var emptyCards = [];
    if (_creationsFilter === "all" || _creationsFilter === "snowman") {
      emptyCards.push(
        '<div class="kb-empty-card"><div class="kb-empty-ic" aria-hidden="true">☃️</div>' +
        '<h3 class="kb-empty-title">Snowman Gallery</h3>' +
        '<p class="kb-empty-hint">Roll and dress a friend in Snowman Workshop to display it here.</p></div>'
      );
    }
    if (_creationsFilter === "all" || _creationsFilter === "bakery") {
      emptyCards.push(
        '<div class="kb-empty-card"><div class="kb-empty-ic" aria-hidden="true">🍪</div>' +
        '<h3 class="kb-empty-title">Cookie Boxes</h3>' +
        '<p class="kb-empty-hint">Frost a cozy batch in Cookie Bakery to showcase your ribbon box here.</p></div>'
      );
    }
    if (_creationsFilter === "all" || _creationsFilter === "studio") {
      emptyCards.push(
        '<div class="kb-empty-card"><div class="kb-empty-ic" aria-hidden="true">🎵</div>' +
        '<h3 class="kb-empty-title">Beat Studio Melodies</h3>' +
        '<p class="kb-empty-hint">Compose a Porch Jingle in Beat Studio to replay your winter tunes here.</p></div>'
      );
    }
    return filterHtml + '<div class="kb-empty-grid" role="status">' + emptyCards.join("") + '</div>';
  }

  function renderHowToBody() {
    var card = KB.getHowToCard(_selectedHowToId);
    var stripHtml = '<div class="kb-game-strip" role="group" aria-label="Choose a mini-game">' +
      HOW_TO_CARDS.map(function (g) {
        return '<button type="button" class="kb-game-btn" data-howto="' + escHtml(g.id) + '" aria-pressed="' + String(g.id === card.id) + '">' +
          '<span aria-hidden="true">' + g.icon + '</span><span>' + escHtml(g.name) + '</span></button>';
      }).join("") + '</div>';

    var stepsHtml =
      '<div class="kb-steps-row">' +
      card.steps.map(function (st, idx) {
        var arrow = idx < card.steps.length - 1 ? '<span class="kb-step-arrow" aria-hidden="true">➜</span>' : '';
        return '<div class="kb-step-card">' +
          '  <span class="kb-step-num" aria-hidden="true">' + (idx + 1) + '</span>' +
          KB.renderHowToStepSvg(card.id, idx) +
          '  <span class="kb-step-badge"><span aria-hidden="true">' + st.icon + '</span><span>' + escHtml(st.badge) + '</span></span>' +
          '</div>' + arrow;
      }).join("") +
      '</div>';

    return stripHtml +
      '<section class="kb-howto-panel" style="background:' + escHtml(card.bg) + ';border-color:' + escHtml(card.accent) + '" aria-label="' + escHtml(card.name) + ' visual controls">' +
      '  <div class="kb-howto-head">' +
      '    <h3 class="kb-howto-title"><span aria-hidden="true">' + card.icon + '</span><span>' + escHtml(card.name) + '</span></h3>' +
      '    <button type="button" class="kb-hear-btn" id="kbHowToHearBtn" aria-label="Hear how to play ' + escHtml(card.name) + '"><span aria-hidden="true">🔊</span><span>Hear</span></button>' +
      '  </div>' +
      stepsHtml +
      '</section>';
  }

  function renderModal() {
    var sec = ensureModalDom();
    if (!sec) return;
    if (sec.classList) {
      sec.classList.toggle("kb-reduce-motion", isReducedMotion());
      sec.classList.toggle("kb-calm", isCalm());
    }

    var headIc = doc.getElementById("kbHeadIcon");
    var titleEl = doc.getElementById("kbTitle");
    var subEl = doc.getElementById("kbSub");
    var tabFish = doc.getElementById("kbTabFish");
    var tabCreations = doc.getElementById("kbTabCreations");
    var tabHowTo = doc.getElementById("kbTabHowTo");
    var bodyEl = doc.getElementById("kbBody");

    if (tabFish) tabFish.setAttribute("aria-selected", String(_activeTab === "fish"));
    if (tabCreations) tabCreations.setAttribute("aria-selected", String(_activeTab === "creations"));
    if (tabHowTo) tabHowTo.setAttribute("aria-selected", String(_activeTab === "howto"));

    var playerOpt = (_openOpts && (_openOpts.player || _openOpts.playerId)) || null;

    if (_activeTab === "fish") {
      var book = KB.getFishBook(playerOpt);
      if (headIc) headIc.textContent = "🐟";
      if (titleEl) titleEl.textContent = "Winter Fish Book";
      if (subEl) subEl.textContent = "Illustrated encyclopedia of all 6 frozen pond species";
      if (bodyEl) {
        bodyEl.innerHTML = renderFishBookBody(book);
        var fishBtns = bodyEl.querySelectorAll(".kb-fish-card");
        for (var i = 0; i < fishBtns.length; i++) {
          fishBtns[i].onclick = function () {
            playTap();
            _selectedFishId = this.getAttribute("data-fish") || FISH_SPECIES[0].id;
            renderModal();
          };
        }
      }
    } else if (_activeTab === "creations") {
      var creations = KB.getCreations(playerOpt, _openOpts);
      if (headIc) headIc.textContent = "✨";
      if (titleEl) titleEl.textContent = "My Creations Showcase";
      if (subEl) subEl.textContent = "Your snowmen, cookie boxes & Beat Studio melodies";
      if (bodyEl) {
        bodyEl.innerHTML = renderCreationsBody(creations);
        var filterBtns = bodyEl.querySelectorAll(".kb-pill-btn");
        for (var f = 0; f < filterBtns.length; f++) {
          filterBtns[f].onclick = function () {
            playTap();
            _creationsFilter = this.getAttribute("data-filter") || "all";
            renderModal();
          };
        }
        var playBtns = bodyEl.querySelectorAll(".kb-play-btn");
        for (var p = 0; p < playBtns.length; p++) {
          playBtns[p].onclick = function () {
            playTap();
            var mid = this.getAttribute("data-play-melody");
            var found = null;
            for (var k = 0; k < creations.melodies.length; k++) {
              if (creations.melodies[k].id === mid) { found = creations.melodies[k]; break; }
            }
            toggleMelodyPreview(found);
          };
        }
      }
    } else {
      if (headIc) headIc.textContent = "📖";
      if (titleEl) titleEl.textContent = "Visual How-To Cards";
      if (subEl) subEl.textContent = "Tap any winter game to see picture controls";
      if (bodyEl) {
        bodyEl.innerHTML = renderHowToBody();
        var gameBtns = bodyEl.querySelectorAll(".kb-game-btn");
        for (var g = 0; g < gameBtns.length; g++) {
          gameBtns[g].onclick = function () {
            playTap();
            _selectedHowToId = this.getAttribute("data-howto") || HOW_TO_CARDS[0].id;
            renderModal();
          };
        }
        var hearBtn = doc.getElementById("kbHowToHearBtn");
        if (hearBtn) {
          hearBtn.onclick = function () {
            playTap();
            var card = KB.getHowToCard(_selectedHowToId);
            if (SD.A && typeof SD.A.say === "function") {
              try { SD.A.say(card.spokenCue); } catch (e) {}
            }
          };
        }
      }
    }
  }

  function openModal(tab, opts) {
    var sec = ensureModalDom();
    if (!sec) return false;
    _openOpts = opts || null;
    _activeTab = tab === "creations" ? "creations" : tab === "howto" ? "howto" : "fish";
    if (opts && typeof opts.filter === "string") _creationsFilter = opts.filter;
    if (opts && typeof opts.fishId === "string" && FISH_BY_ID[opts.fishId]) _selectedFishId = opts.fishId;

    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") {
      try { SD.WinterPlaces.close(); } catch (e) {}
    }
    if (SD.SessionLoop && typeof SD.SessionLoop.close === "function") {
      try { SD.SessionLoop.close(); } catch (e) {}
    }
    if (SD.ComfortPanel && typeof SD.ComfortPanel.close === "function") {
      try { SD.ComfortPanel.close(); } catch (e) {}
    }
    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") SD.AAAUI.closeEmotes();
      if (typeof SD.AAAUI.closeJournal === "function") SD.AAAUI.closeJournal();
      if (typeof SD.AAAUI.closePostcard === "function") SD.AAAUI.closePostcard();
    }

    if (!_modalOpen) {
      _prevFocus = (opts && opts.trigger) || (doc && doc.activeElement) || null;
    }
    _modalOpen = true;
    renderModal();
    sec.hidden = false;
    playTap();

    if (!_keyHandler && global.addEventListener) {
      _keyHandler = function (e) {
        if (!_modalOpen || !e) return;
        if (e.key === "Escape") {
          e.preventDefault();
          KB.close();
        }
      };
      global.addEventListener("keydown", _keyHandler, true);
    }

    var closeBtn = doc.getElementById("kbCloseBtn");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    announce(_activeTab === "fish" ? "Winter Fish Book opened." : _activeTab === "creations" ? "My Creations Showcase opened." : "Visual How-To Cards opened.");
    return true;
  }

  /** Open the Collectible Fish Book modal (G-38). */
  KB.openFishBook = function (opts) {
    return openModal("fish", opts);
  };

  /** Open the My Creations Showcase modal (W-19, G-26). */
  KB.openCreations = function (opts) {
    return openModal("creations", opts);
  };

  /** Open the Wordless Visual How-To Cards modal (G-23), optionally focused on a specific mini-game ID. */
  KB.openHowTo = function (gameId, opts) {
    if (typeof gameId === "string" && HOW_TO_BY_ID[gameId]) {
      _selectedHowToId = gameId;
    } else if (gameId && typeof gameId === "object" && !opts) {
      opts = gameId;
    }
    return openModal("howto", opts);
  };

  /** Close the Keepsake Books modal cleanly and restore focus. */
  KB.close = function () {
    if (!_modalOpen) return false;
    _modalOpen = false;
    stopMelodyPreview();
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

  KB.isOpen = function () {
    return _modalOpen;
  };

  KB.activeTab = function () {
    return _activeTab;
  };

  /* =========================================================================
   * 9) Non-Invasive Post-Game Keepsake Shortcut (#results / #resultCard)
   *    Shows ONLY when results screen is visible after fishing/snowman/bakery/studio;
   *    NEVER during gameplay, NEVER mutates #hud, cleans up immediately on hide/next game.
   * ========================================================================= */
  function findResultScreen() {
    if (!doc || typeof doc.getElementById !== "function") return null;
    return doc.getElementById("results") || doc.getElementById("resultCard") || null;
  }

  function findResultHost(screen) {
    if (!screen) return null;
    var goBtn = doc && typeof doc.getElementById === "function" ? doc.getElementById("resGo") : null;
    if (goBtn && goBtn.parentNode) return goBtn.parentNode;
    if (typeof screen.querySelector === "function") {
      var card = screen.querySelector(".results-card");
      if (card) return card;
    }
    return screen;
  }

  function isResultVisible(screen) {
    if (!screen || screen.hidden) return false;
    if (screen.style && screen.style.display === "none") return false;
    if (screen.classList && typeof screen.classList.contains === "function" && screen.classList.contains("hidden")) {
      return false;
    }
    return true;
  }

  function isGameplayActive() {
    return !!(SD.Games && typeof SD.Games.running === "function" && SD.Games.running());
  }

  function hideResultShortcut() {
    if (!doc || typeof doc.getElementById !== "function") return false;
    var btn = doc.getElementById("kbResultShortcutBtn");
    if (!btn) return false;
    btn.hidden = true;
    if (btn.parentNode && typeof btn.parentNode.removeChild === "function") {
      btn.parentNode.removeChild(btn);
    } else if (typeof btn.remove === "function") {
      btn.remove();
    }
    return true;
  }

  function syncResultShortcut(gameId) {
    if (typeof gameId === "string" && gameId) _lastGameId = gameId;
    var screen = findResultScreen();
    if (!screen || !isResultVisible(screen) || isGameplayActive()) {
      hideResultShortcut();
      return false;
    }
    var activeId = (typeof gameId === "string" && gameId) ? gameId : _lastGameId;
    var spec = activeId && Object.prototype.hasOwnProperty.call(RESULT_SHORTCUT_MAP, activeId)
      ? RESULT_SHORTCUT_MAP[activeId]
      : null;
    if (!spec) {
      hideResultShortcut();
      return false;
    }
    var host = findResultHost(screen);
    if (!host || !doc || typeof doc.createElement !== "function") return false;

    ensureStyles();
    var btn = doc.getElementById("kbResultShortcutBtn");
    if (!btn) {
      btn = doc.createElement("button");
      btn.type = "button";
      btn.id = "kbResultShortcutBtn";
      btn.className = "btn white small kb-res-shortcut";
    }
    btn.hidden = false;
    btn.setAttribute("data-game", activeId);
    btn.setAttribute("data-keepsake-shortcut", spec.kind);
    btn.setAttribute("aria-label", "Open " + spec.label);
    btn.innerHTML = '<span aria-hidden="true">' + spec.icon + '</span><span>' + escHtml(spec.label) + '</span>';
    btn.onclick = function () {
      playTap();
      if (spec.kind === "fish") {
        KB.openFishBook({ trigger: btn });
      } else {
        KB.openCreations({ filter: "all", trigger: btn });
      }
    };
    if (btn.parentNode !== host && typeof host.appendChild === "function") {
      host.appendChild(btn);
    }
    return true;
  }

  function wrapShowResultsMethod(methodName) {
    if (!SD.UI || typeof SD.UI[methodName] !== "function" || SD.UI[methodName]._keepsakeBooksWrapped) return;
    var orig = SD.UI[methodName];
    var wrapped = function (r) {
      var res = orig.apply(this, arguments);
      var gid = (r && typeof r.gameId === "string" && r.gameId) ? r.gameId : _lastGameId;
      syncResultShortcut(gid);
      if (res && typeof res.then === "function") {
        res.then(hideResultShortcut, hideResultShortcut);
      }
      return res;
    };
    wrapped._keepsakeBooksWrapped = true;
    SD.UI[methodName] = wrapped;
  }

  function wireResultShortcut() {
    if (SD.Games && typeof SD.Games.start === "function" && !SD.Games.start._keepsakeBooksWrapped) {
      var origStart = SD.Games.start;
      var wrappedStart = function (id) {
        _lastGameId = typeof id === "string" ? id : null;
        hideResultShortcut();
        return origStart.apply(this, arguments);
      };
      wrappedStart._keepsakeBooksWrapped = true;
      SD.Games.start = wrappedStart;
    }

    wrapShowResultsMethod("showResults");
    wrapShowResultsMethod("showResult");

    var screen = findResultScreen();
    if (screen && typeof global.MutationObserver === "function" && _observedResultEl !== screen) {
      if (_resultObserver && typeof _resultObserver.disconnect === "function") {
        try { _resultObserver.disconnect(); } catch (e) {}
      }
      _observedResultEl = screen;
      try {
        _resultObserver = new global.MutationObserver(function () {
          if (!isResultVisible(screen) || isGameplayActive()) {
            hideResultShortcut();
          } else if (_lastGameId && Object.prototype.hasOwnProperty.call(RESULT_SHORTCUT_MAP, _lastGameId)) {
            syncResultShortcut(_lastGameId);
          }
        });
        _resultObserver.observe(screen, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
      } catch (e) {
        _resultObserver = null;
      }
    }
  }

  KB.syncResultShortcut = syncResultShortcut;
  KB.hideResultShortcut = hideResultShortcut;
  KB.wireResultShortcut = wireResultShortcut;

  /* Non-invasive UI.hideAll wrap (zero edits to ui.js) so screen switches close the book cleanly */
  function wireHideAll() {
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI.hideAll._keepsakeBooksWrapped) {
      var origHideAll = SD.UI.hideAll;
      var wrappedHideAll = function () {
        KB.close();
        hideResultShortcut();
        return origHideAll.apply(this, arguments);
      };
      wrappedHideAll._keepsakeBooksWrapped = true;
      SD.UI.hideAll = wrappedHideAll;
    }
    wireResultShortcut();
  }

  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wireHideAll);
    else wireHideAll();
  } else {
    wireHideAll();
  }
})(typeof window !== "undefined" ? window : globalThis);
