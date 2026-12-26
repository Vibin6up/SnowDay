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
  var EAR_HATS = { earmuffs: "ear_muffs", headphones: "ear_phones", kitty_ears: "ear_phones" };
  var JACKET_MAP = {
    puffer: "coat_puffer",
    vest: "coat_vest",
    candy_coat: "coat_candy",
    sweater: "coat_sweater",
    snowflake_sweater: "coat_sweater",
    cape: "coat_cape",
    star_cloak: "coat_star_cloak",
    aurora_cape: "coat_aurora_cape",
    parka: "coat_parka",
    hoodie: "coat_hoodie",
    santa_coat: "coat_santa",
    elf_tunic: "coat_elf",
    gingerbread: "coat_gingerbread",
    sporty: "coat_varsity",
    block: "coat_varsity",
    varsity: "coat_varsity"
  };
  var HAT_MAP = {
    beanie: "hat_beanie",
    beanie_muffs: "hat_beanie",
    ushanka: "hat_trapper",
    trapper: "hat_trapper",
    bear: "hood_bear",
    cat: "hood_cat",
    crown: "hat_crown",
    icecrown: "hat_icecrown",
    aurora_crown: "hat_aurora_crown",
    halo: "hat_halo",
    santa: "hat_santa",
    elf: "hat_elf",
    wizard: "hat_wizard",
    tophat: "hat_tophat",
    antlers: "hat_antlers",
    founder: "hat_founder",
    founder_cap: "hat_founder",
    founder_crown: "hat_founder"
  };
  var EYE_ITEMS = {
    glasses: "dev_glasses",
    shades: "dev_shades",
    starglasses: "dev_starglasses",
    goggles: "dev_goggles",
    monocle: "dev_monocle",
    googly: "dev_googly"
  };
  var LOWER_FACE_ITEMS = {
    mustache: "dev_mustache",
    beard: "dev_beard"
  };
  var FACE_FUN_ITEMS = {
    bandage: "dev_bandage",
    clown: "dev_clown",
    stickers: "dev_stickers"
  };
  var EYE_MORPHS = {
    wide: { x_wide: 0.72 },
    sparkle: { x_wide: 0.28 },
    bright: { x_wide: 0.44 },
    sleepy: { x_squint: 0.60 },
    happy: { x_squint: 0.78, x_cheek: 0.45 },
    wink: { x_blinkR: 0.96, x_cheek: 0.30 }
  };
  var BROW_MORPHS = {
    raised: { x_browUp: 0.78 },
    arched: { x_browUp: 0.45 },
    ready: { x_browDown: 0.72 },
    gentle: { x_browSad: 0.48 }
  };
  var MOUTH_MORPHS = {
    smile: { x_smile: 0.42 },
    grin: { x_smile: 1.0, x_cheek: 0.45 },
    open: { x_smile: 0.62, x_open: 0.72 },
    teeth: { x_smile: 0.92, x_open: 0.38, x_cheek: 0.25 },
    smirk: { x_smile: 0.32 },
    small: { x_smile: 0.22 },
    flat: { x_smile: 0.0 },
    cat: { x_smile: 0.55 },
    tongue: { x_smile: 0.58, x_open: 0.56 },
    buck: { x_smile: 0.52, x_open: 0.36 },
    whistle: { x_ooh: 0.95 }
  };
  var PACK_MAP = {
    classic: "pack_rucksack",
    penguin: "pack_penguin",
    cat: "pack_cat",
    cocoa: "pack_cocoa",
    rocket: "pack_rocket",
    present: "pack_present",
    candycane: "pack_candycane",
    sleighbell: "pack_sleighbell",
    lollipop: "pack_lollipop",
    gingerhouse: "pack_gingerhouse",
    xmastree: "pack_xmastree",
    snowglobe: "pack_snowglobe",
    wings: "pack_wings",
    galaxy_pack: "pack_galaxy"
  };
  var SUIT_HOOD_MAP = {
    cat: "hood_cat",
    dog: "hood_dog",
    penguin: "hood_penguin",
    fox: "hood_fox",
    owl: "hood_owl",
    bear: "hood_bear",
    bunny: "hood_bunny",
    snowman: "hood_snowman",
    husky: "hood_husky",
    cardinal: "hood_cardinal",
    yeti: "hood_yeti",
    reindeer: "hood_reindeer"
  };
  var SUIT_BODY_MAP = {
    cat: "suit_cat",
    dog: "suit_dog",
    penguin: "suit_penguin",
    fox: "suit_fox",
    owl: "suit_owl",
    bear: "suit_bear",
    bunny: "suit_bunny",
    snowman: "suit_snowman",
    husky: "suit_husky",
    cardinal: "suit_bird",
    yeti: "suit_yeti",
    reindeer: "suit_reindeer"
  };
  var SUIT_PALETTE_FALLBACK = {
    cat:      { body: 0xc2d1e8, body2: 0xf3f7ff, belly: 0xf4a6bf, paw: 0xd6e2f5, accent: 0xff7aae },
    dog:      { body: 0xc97b42, body2: 0xe69f62, belly: 0xf4e3ca, paw: 0x724224, accent: 0x62361c },
    penguin:  { body: 0x22304a, body2: 0x394f75, belly: 0xe6eef9, paw: 0xe87314, accent: 0xff9224 },
    fox:      { body: 0xdbe6f6, body2: 0xf7fbff, belly: 0xbfe0fc, paw: 0x334057, accent: 0x6ab4ff },
    owl:      { body: 0xd4e0f0, body2: 0xfafcff, belly: 0xf3ecdc, paw: 0x8ca2c0, accent: 0xeda024 },
    husky:    { body: 0x4b5c78, body2: 0x6f84a6, belly: 0xeaf1fb, paw: 0xdce6f5, accent: 0xffb8cc },
    snowman:  { body: 0xd4e4f7, body2: 0xffffff, belly: 0xe8f2fd, paw: 0xd43040, accent: 0xd93040 },
    cardinal: { body: 0xbd1d2c, body2: 0xee4452, belly: 0xf48d97, paw: 0x262934, accent: 0xf29f24 },
    yeti:     { body: 0x5aa8e6, body2: 0x9ed8ff, belly: 0xeaf2fe, paw: 0xdce8f8, accent: 0xf7dca6 },
    bunny:    { body: 0xeee4ec, body2: 0xffffff, belly: 0xffc8dd, paw: 0xf5dce6, accent: 0xff92bc },
    bear:     { body: 0xe5dccb, body2: 0xfdf9f0, belly: 0xf8f0e2, paw: 0x9a826c, accent: 0x7e6652 },
    reindeer: { body: 0x7e4d30, body2: 0xa66b46, belly: 0xe8cfb0, paw: 0x422819, accent: 0xe82438 }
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
    clap: "idle",
    dance: "idle",
    thumbsup: "idle",
    hop: "jump",
    snowangel: "idle",
    backflip: "jump",
    juggle: "idle",
    waddle: "walk",
    robot: "idle",
    spin: "cheer",
    frostcomet: "cheer",
    throw: "throw",
    sad: "sad",
    oops: "idle"
  };
  var ACT_RATE = {
    hop: 1.65,
    backflip: 1.1,
    throw: 1.55,
    waddle: 1.15
  };
  var KIT_ROBOT_REST = [0, 0, -0.14, 0.14, 0, 0, 0, 0, 0, 0, -0.10, -0.10, 0, 0];
  // [armL.rx, armR.rx, armL.rz, armR.rz, head.rx, head.ry, head.rz, chest.rz, thighL.rx, thighR.rx, foreL.rx, foreR.rx, shinL.rx, shinR.rx]
  var KIT_ROBOT_POSES = [
    [-1.52, -0.04, 0.08, -1.48, 0.0, 0.56, 0.0, 0.0, 0.0, -0.45, -1.55, -0.10, 0.0, 0.90],
    [-0.04, -1.52, 1.48, -0.08, 0.0, -0.56, 0.0, 0.12, -0.45, 0.0, -0.10, -1.55, 0.90, 0.0],
    [-1.52, -1.52, 0.10, -0.10, 0.22, 0.0, 0.22, 0.0, -0.35, -0.35, -1.55, -1.55, 0.65, 0.65],
    [-0.06, -1.52, 1.48, -0.12, -0.10, 0.52, -0.22, -0.12, 0.0, -0.52, -1.55, -0.12, 0.0, 0.95],
    [-1.52, -0.06, 0.12, -1.48, 0.18, -0.48, 0.0, 0.08, -0.52, 0.0, -0.12, -1.55, 0.95, 0.0],
    [-0.78, -0.78, 1.25, -1.25, -0.18, 0.0, 0.0, 0.0, -0.20, -0.20, -1.55, -1.55, 0.40, 0.40]
  ];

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

  function hasWheelchairOn(look) {
    if (!look) return false;
    return !!(look.wheelchair === true || look.wheelchair === "wheelchair" || look.mobilityAid === "wheelchair" || look.mobility === "dev_wheelchair");
  }

  function earDeviceFor(look) {
    if (!look) return "";
    var ed = look.earDevice || look.ear_device;
    if (ed === "cochlear_double" || ed === "dev_cochlear_double") return "cochlear_double";
    if (ed === "cochlear_single" || ed === "dev_cochlear_single") return "cochlear_single";
    if (ed === "hearing_aid" || ed === "dev_hearing_aid") return "hearing_aid";
    var co = look.cochlear;
    if (co === "double" || co === "both") return "cochlear_double";
    if (co === "single" || co === "left" || co === "right" || co === true) return "cochlear_single";
    if (look.hearingAid === true || look.hearingAid === "both" || look.hearingAid === "left" || look.hearingAid === "right" || look.hearingAid === "hearing_aid") return "hearing_aid";
    if (typeof ed === "string" && ed && ed !== "none") return "hearing_aid";
    return "";
  }

  function hasHearingAidOn(look) {
    return earDeviceFor(look) === "hearing_aid";
  }

  function syncPlayerInclusivityToLook(kid) {
    if (!kid || !kid.look) return;
    var p = SD.save && SD.save.player;
    var isPlayerKid = !!(SD.App && SD.App.kid === kid);
    if (!isPlayerKid || !p || !p.equip) return;
    if (kid.look.wheelchair === undefined && kid.look.mobilityAid === undefined) {
      if (p.equip.wheelchair === "wheelchair" || p.equip.mobilityAid === "wheelchair") {
        kid.look.wheelchair = true;
      }
    }
    if (kid.look.earDevice === undefined && kid.look.hearingAid === undefined && kid.look.cochlear === undefined) {
      if (p.equip.earDevice === "cochlear_double" || p.equip.earDevice === "cochlear_single" || p.equip.earDevice === "hearing_aid") {
        kid.look.earDevice = p.equip.earDevice;
        if (p.equip.earDevice === "hearing_aid") kid.look.hearingAid = true;
      } else if (p.equip.hearingAid === "hearing_aid") {
        kid.look.earDevice = "hearing_aid";
        kid.look.hearingAid = true;
      }
    }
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

    var suitId = (typeof l.suit === "string" && l.suit && l.suit !== "none") ? l.suit : null;
    var suitVariant = (typeof l.suitVariant === "string" && l.suitVariant) ? l.suitVariant : "default";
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

    var coatId = suitId
      ? pickAsset(SUIT_BODY_MAP[suitId] || "suit_cat", "coat_puffer")
      : pickAsset(JACKET_MAP[jacketStyle] || "coat_puffer", "coat_puffer");
    var wear = {
      hair: HAIR_MAP[l.hairStyle] || "hair_crop",
      torso: coatId,
      legs: "legs_snowpants",
      feet: "boots_snow",
      hands: "mitts_wool",
      neck: suitId ? (suitId === "snowman" ? "scarf_knit" : null) : ((l.scarf && l.scarf !== "none") ? "scarf_knit" : null)
    };
    if (suitId) {
      var hoodId = pickAsset(SUIT_HOOD_MAP[suitId] || "hood_cat", "hat_wool");
      if (hoodId) wear.head_top = hoodId;
    } else if (hatName && hatName !== "none") {
      if (hatName === "beanie_muffs") {
        wear.head_top = pickAsset("hat_beanie", "hat_wool");
        wear.ears = pickAsset("ear_muffs", "ear_phones");
      } else if (EAR_HATS[hatName]) {
        wear.ears = pickAsset(EAR_HATS[hatName], "ear_phones");
      } else {
        wear.head_top = pickAsset(HAT_MAP[hatName] || "hat_wool", "hat_wool");
      }
    }
    if (backpackName && backpackName !== "none") {
      var packId = pickAsset(PACK_MAP[backpackName] || "pack_rucksack", "pack_rucksack");
      if (packId) wear.back = packId;
    }
    if (faceItem && EYE_ITEMS[faceItem]) {
      var devId = pickAsset(EYE_ITEMS[faceItem], "dev_glasses");
      if (devId) wear.eyes = devId;
    }
    if (faceItem && LOWER_FACE_ITEMS[faceItem]) {
      var lfId = pickAsset(LOWER_FACE_ITEMS[faceItem], null);
      if (lfId) wear.lower_face = lfId;
    }
    if (faceItem && FACE_FUN_ITEMS[faceItem]) {
      var ffId = pickAsset(FACE_FUN_ITEMS[faceItem], null);
      if (ffId) wear.face_fun = ffId;
    } else if (l.nose === "freckles") {
      var frId = pickAsset("dev_freckles", null);
      if (frId) wear.face_fun = frId;
    }
    var earDev = earDeviceFor(l);
    if (earDev) {
      var earAsset = earDev === "cochlear_double"
        ? "dev_cochlear_double"
        : (earDev === "cochlear_single" ? "dev_cochlear_single" : "dev_hearing_aid");
      var edId = pickAsset(earAsset, null);
      if (edId) wear.ear_device = edId;
    }
    if (hasWheelchairOn(l)) {
      var wcId = pickAsset("dev_wheelchair", null);
      if (wcId) wear.mobility = wcId;
    }

    var mainCol = jacketHex;
    var trimCol = shirtHex;
    var hatCol = hatName === "beanie" || hatName === "beanie_muffs" ? shirtHex : jacketHex;
    var hat2Col = "#FFF0D8";
    var accentCol = shirtHex;
    var metalCol = "#B8C4D6";
    var fluffCol = "#FFF3E4";
    var legsCol = pantsHex;
    var bootCol = bootHex;
    var mitCol = mitHex;

    if (suitId) {
      var sp = (SD.Kid && typeof SD.Kid.getSuitSpec === "function" && SD.Kid.getSuitSpec(suitId, suitVariant)) ||
        SUIT_PALETTE_FALLBACK[suitId] || null;
      if (sp) {
        mainCol = hexStr(sp.body);
        trimCol = hexStr(sp.belly != null ? sp.belly : sp.body2);
        legsCol = hexStr(sp.body);
        bootCol = hexStr(sp.paw != null ? sp.paw : sp.body);
        mitCol = hexStr(sp.paw != null ? sp.paw : sp.body);
        hatCol = hexStr(sp.body);
        hat2Col = hexStr(sp.belly != null ? sp.belly : sp.body2);
        accentCol = hexStr(sp.accent != null ? sp.accent : sp.belly);
        fluffCol = hexStr(sp.body2 != null ? sp.body2 : 0xfff3e4);
      }
    } else {
      if (jacketStyle === "santa_coat") {
        mainCol = "#C1443F"; trimCol = "#2D3556"; metalCol = "#F2C14E";
      } else if (jacketStyle === "elf_tunic") {
        mainCol = "#2A7B52"; trimCol = "#D94448"; metalCol = "#F2C14E";
      } else if (jacketStyle === "gingerbread") {
        mainCol = "#A8693E"; trimCol = "#FFF0D8";
      } else if (jacketStyle === "candy_coat") {
        mainCol = "#D93A48"; trimCol = "#FFF3E4";
      } else if (jacketStyle === "star_cloak" || jacketStyle === "aurora_cape") {
        mainCol = "#2B468C"; trimCol = jacketStyle === "aurora_cape" ? "#5DF2B4" : "#FFC54D"; metalCol = "#F4BE3D";
      } else if (jacketStyle === "cape") {
        metalCol = "#F4BE3D";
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
        hatCol = "#2E8B57"; hat2Col = "#C93B42"; metalCol = "#F4BE3D";
      } else if (hatName === "wizard") {
        hatCol = "#3B55B5"; hat2Col = "#F4BE3D"; metalCol = "#F4BE3D";
      } else if (hatName === "tophat") {
        hatCol = "#353948"; accentCol = "#C93B42"; fluffCol = "#EEF4FB";
      } else if (hatName === "antlers") {
        hatCol = "#C1443F"; hat2Col = "#C48E5A"; accentCol = "#D93A48";
      } else if (hatName === "founder" || hatName === "founder_cap" || hatName === "founder_crown") {
        hatCol = "#2B468C"; hat2Col = "#F4BE3D"; metalCol = "#F4BE3D"; accentCol = "#7FE0FF"; fluffCol = "#FFF3E4";
      }
    }

    if (faceItem === "starglasses" || faceItem === "monocle") {
      metalCol = "#F4BE3D";
    } else if (faceItem === "shades" && metalCol === "#B8C4D6") {
      metalCol = "#2D3556";
    }

    var palette = {
      skin: skinHex,
      hair: hairHex,
      hair_light: hairLightHex,
      eye: eyeHex,
      main: mainCol,
      trim: trimCol,
      legs: legsCol,
      boot: bootCol,
      mitten: mitCol,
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
      faceTraits: {
        chin: l.chin || "round",
        eyeStyle: l.eyeStyle || "round",
        brows: l.brows || "soft",
        mouth: l.mouth || "smile",
        nose: l.nose || "button"
      },
      noFallback: true
    };
  }

  Bridge.mapLook = mapLook;
  Bridge.bandForGrade = bandForGrade;
  Bridge.JACKET_MAP = JACKET_MAP;
  Bridge.HAT_MAP = HAT_MAP;
  Bridge.EAR_HATS = EAR_HATS;
  Bridge.EYE_ITEMS = EYE_ITEMS;
  Bridge.LOWER_FACE_ITEMS = LOWER_FACE_ITEMS;
  Bridge.FACE_FUN_ITEMS = FACE_FUN_ITEMS;
  Bridge.PACK_MAP = PACK_MAP;
  Bridge.SUIT_HOOD_MAP = SUIT_HOOD_MAP;
  Bridge.SUIT_BODY_MAP = SUIT_BODY_MAP;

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
      l.backpack || "none", l.faceItem || "none",
      l.chin || "round", l.eyeStyle || "round", l.brows || "soft", l.mouth || "smile", l.nose || "button",
      l.suit || "none", l.suitVariant || "default",
      hasWheelchairOn(l) ? 1 : 0,
      earDeviceFor(l) || "none"
    ].join("|");
  }

  Bridge.lookKey = lookKey;

  function setQuatX(bone, rad) {
    if (!bone || !bone.quaternion) return;
    var h = rad * 0.5;
    bone.quaternion.set(Math.sin(h), 0, 0, Math.cos(h));
  }

  function applyWheelchairPose(kid, dt) {
    var st = kid && kid._kit;
    if (!st || !st.grp || !st.grp.userData || !st.grp.userData.bones) return;
    var B = st.grp.userData.bones;
    var k = st.grp.userData.legScale || 1;
    st.wcPhase = (st.wcPhase || 0) + (dt || 0) * (kid.walk > 0.15 ? 7.5 : 1.8);
    if (B.hips && B.hips.userData && B.hips.userData.rest) {
      B.hips.position.copy(B.hips.userData.rest);
      B.hips.position.y -= 0.20 * k;
      B.hips.position.z -= 0.05;
      B.hips.quaternion.set(0, 0, 0, 1);
      B.hips.updateMatrix();
    }
    ["L", "R"].forEach(function (side) {
      var th = B["thigh" + side], sh = B["shin" + side], ft = B["foot" + side];
      if (th) { setQuatX(th, -1.36); th.updateMatrix(); }
      if (sh) { setQuatX(sh, 1.28); sh.updateMatrix(); }
      if (ft) { setQuatX(ft, 0.08); ft.updateMatrix(); }
    });
    // Keep upper body upright and rest mittens naturally by the armrests/hand-rims (A-pose is +24deg out, so -s*0.16 tucks arms snugly inward)
    var emoting = !!(kid.act && kid.act.type) || kid.held === "armsUp";
    if (!emoting) {
      var push = (kid.walk > 0.15 && !(SD.E && SD.E.reduceMotion)) ? Math.sin(st.wcPhase) * 0.28 : 0;
      ["L", "R"].forEach(function (side) {
        var ar = B["arm" + side], fo = B["fore" + side];
        if (ar) {
          var s = side === "L" ? 1 : -1;
          ar.rotation.set(-0.34 + push, 0, -s * 0.16, "XYZ");
          ar.updateMatrix();
        }
        if (fo) {
          fo.rotation.set(-0.68 - push * 0.5, 0, 0, "XYZ");
          fo.updateMatrix();
        }
      });
    }
    if (st.grp.userData.skeleton) st.grp.userData.skeleton.sdDirty = true;
  }

  Bridge.applyWheelchairPose = applyWheelchairPose;

  function setEulerBone(bone, rx, ry, rz, order) {
    if (!bone || !bone.rotation) return;
    bone.rotation.set(rx, ry, rz, order || "XYZ");
    bone.updateMatrix();
  }

  function makeStarSprite(T, glyph, colorHex) {
    if (!T || !T.Sprite || !T.SpriteMaterial || !T.CanvasTexture || typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 96; c.height = 96;
    var g = c.getContext && c.getContext("2d");
    if (!g) return null;
    var grad = g.createRadialGradient(48, 48, 6, 48, 48, 46);
    grad.addColorStop(0, "rgba(255,248,180,0.98)");
    grad.addColorStop(0.55, "rgba(255,212,72,0.52)");
    grad.addColorStop(1, "rgba(255,212,72,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(48, 48, 42, 0, Math.PI * 2); g.fill();
    g.lineWidth = 5;
    g.strokeStyle = "#1d2b4f";
    g.beginPath(); g.arc(48, 48, 34, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "rgba(255,250,210,0.96)";
    g.beginPath(); g.arc(48, 48, 31.5, 0, Math.PI * 2); g.fill();
    g.font = "bold 42px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = colorHex || "#ffd84d";
    g.fillText(glyph, 48, 50);
    var tex = new T.CanvasTexture(c);
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    var sp = new T.Sprite(mat);
    sp.renderOrder = 10;
    return sp;
  }

  function makeAngelDecal(T) {
    if (!T || !T.PlaneGeometry || !T.MeshBasicMaterial || !T.CanvasTexture || typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    var g = c.getContext && c.getContext("2d");
    if (!g) return null;
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = "rgba(130, 178, 228, 0.42)";
    // Left & right angel wing arcs
    g.save();
    g.translate(128, 118);
    g.beginPath(); g.ellipse(-62, -16, 48, 28, -0.45, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(62, -16, 48, 28, 0.45, 0, Math.PI * 2); g.fill();
    // Skirt / leg sweep triangle
    g.beginPath(); g.moveTo(0, 2); g.lineTo(-56, 98); g.quadraticCurveTo(0, 112, 56, 98); g.closePath(); g.fill();
    // Head imprint circle
    g.beginPath(); g.arc(0, -68, 26, 0, Math.PI * 2); g.fill();
    // Subtle inner snow rim highlight
    g.strokeStyle = "rgba(255, 255, 255, 0.55)";
    g.lineWidth = 4;
    g.beginPath(); g.arc(0, -68, 26, 0, Math.PI * 2); g.stroke();
    g.restore();
    var tex = new T.CanvasTexture(c);
    var mat = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9, depthWrite: false });
    var mesh = new T.Mesh(new T.PlaneGeometry(2.6, 2.8), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.03, -0.95);
    mesh.visible = false;
    return mesh;
  }

  function ensureEmoteProps(st, kid) {
    if (st.emoteProps) {
      if (kid && kid.root && st.emoteProps.angel && st.emoteProps.angel.parent !== kid.root) {
        kid.root.add(st.emoteProps.angel);
      }
      return st.emoteProps;
    }
    var T = global.THREE;
    if (!T || !T.Group || !T.Mesh || !T.SphereGeometry || !T.MeshLambertMaterial || !st.grp) return null;
    var g = new T.Group();
    g.name = "sd_emote_props";
    var snowGeo = new T.SphereGeometry(0.095, 10, 8);
    var snowMat = new T.MeshLambertMaterial({ color: 0xf4f9ff, emissive: 0x3b6399, emissiveIntensity: 0.28 });
    var snowballs = [];
    for (var i = 0; i < 3; i++) {
      var m = new T.Mesh(snowGeo, snowMat);
      m.visible = false;
      g.add(m);
      snowballs.push(m);
    }
    var sparkGeo = new T.SphereGeometry(0.068, 7, 5);
    var sparkCols = [0x46d8ff, 0xffffff, 0xffcf4a, 0x2ea8ff, 0xffe46b, 0x62e6ff, 0xffffff, 0xff9f2e];
    var sparks = [];
    for (var j = 0; j < sparkCols.length; j++) {
      var sm = new T.Mesh(sparkGeo, new T.MeshLambertMaterial({ color: sparkCols[j], emissive: sparkCols[j], emissiveIntensity: 0.95 }));
      sm.visible = false;
      g.add(sm);
      sparks.push(sm);
    }
    var thumbSprite = makeStarSprite(T, "\uD83D\uDC4D", "#ffcf4a");
    if (thumbSprite) {
      thumbSprite.scale.set(0.42, 0.42, 1);
      thumbSprite.visible = false;
      g.add(thumbSprite);
    }
    var angel = makeAngelDecal(T);
    if (angel && kid && kid.root) {
      kid.root.add(angel);
    }
    st.grp.add(g);
    st.emoteProps = { group: g, snowballs: snowballs, sparks: sparks, thumb: thumbSprite, angel: angel };
    return st.emoteProps;
  }

  function hideEmoteProps(st) {
    var ep = st && st.emoteProps;
    if (!ep) return;
    var i;
    for (i = 0; i < ep.snowballs.length; i++) ep.snowballs[i].visible = false;
    for (i = 0; i < ep.sparks.length; i++) ep.sparks[i].visible = false;
    if (ep.thumb) ep.thumb.visible = false;
    if (ep.angel) ep.angel.visible = false;
  }

  function disposeEmoteProps(st) {
    var ep = st && st.emoteProps;
    if (!ep) return;
    if (ep.group && ep.group.parent) ep.group.parent.remove(ep.group);
    if (ep.angel) {
      if (ep.angel.parent) ep.angel.parent.remove(ep.angel);
      if (ep.angel.geometry) ep.angel.geometry.dispose();
      if (ep.angel.material) {
        if (ep.angel.material.map) ep.angel.material.map.dispose();
        ep.angel.material.dispose();
      }
    }
    if (ep.snowballs.length && ep.snowballs[0].geometry) ep.snowballs[0].geometry.dispose();
    if (ep.snowballs.length && ep.snowballs[0].material) ep.snowballs[0].material.dispose();
    if (ep.sparks.length && ep.sparks[0].geometry) ep.sparks[0].geometry.dispose();
    for (var i = 0; i < ep.sparks.length; i++) {
      if (ep.sparks[i].material) ep.sparks[i].material.dispose();
    }
    if (ep.thumb && ep.thumb.material) {
      if (ep.thumb.material.map) ep.thumb.material.map.dispose();
      ep.thumb.material.dispose();
    }
    st.emoteProps = null;
  }

  function sstep(a, b, x) {
    var t = (x - a) / (b - a);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return t * t * (3 - 2 * t);
  }

  function lerpNum(a, b, t) {
    return a + (b - a) * t;
  }

  function applyEmotePose(kid, st) {
    if (!kid || !kid.act || !kid.act.type || !st || !st.grp || !st.grp.userData || !st.grp.userData.bones) return;
    var type = kid.act.type;
    var B = st.grp.userData.bones;
    var k = Math.max(0, Math.min(1, kid.act.p || 0));
    var env = Math.max(0, Math.min(1, k / 0.14, (1 - k) / 0.18));
    var T = kid.t || 0;
    var rm = (SD.E && SD.E.reduceMotion) ? 0.25 : 1;
    var wc = !!st.wheelchair;
    var dirty = false;
    hideEmoteProps(st);

    if (type === "cheer") {
      // Crisp symmetric two-hand overhead V at jump apex (no half-wave).
      var cBounce = Math.sin(T * 14 * rm) * 0.08 * env;
      setEulerBone(B.armL, (-2.55 + cBounce) * env, -0.18 * env, (0.50 + Math.abs(cBounce) * 0.3) * env, "YXZ");
      setEulerBone(B.armR, (-2.55 + cBounce) * env, 0.18 * env, (-0.50 - Math.abs(cBounce) * 0.3) * env, "YXZ");
      setEulerBone(B.foreL, -0.22 * env, 0, 0);
      setEulerBone(B.foreR, -0.22 * env, 0, 0);
      if (B.chest) setEulerBone(B.chest, -0.10 * env, 0, 0);
      if (B.head) setEulerBone(B.head, -0.16 * env, 0, 0);
      dirty = true;
    } else if (type === "clap") {
      // Exact YXZ pitch-then-adduction; slightly lower chest height so full smile/chin clears mittens.
      var hit = Math.pow(0.5 - 0.5 * Math.cos(T * 15 * rm), 1.35);
      var openAmt = 0.62 * (1 - hit);
      setEulerBone(B.armL, -1.06 * env, (-0.50 + openAmt) * env, -0.04 * env, "YXZ");
      setEulerBone(B.armR, -1.06 * env, (0.50 - openAmt) * env, 0.04 * env, "YXZ");
      setEulerBone(B.foreL, -0.34 * env, (-0.30 + openAmt * 0.30) * env, 0, "YXZ");
      setEulerBone(B.foreR, -0.34 * env, (0.30 - openAmt * 0.30) * env, 0, "YXZ");
      if (B.chest) setEulerBone(B.chest, 0.08 * env, 0, Math.sin(T * 7.5 * rm) * 0.05 * env);
      if (B.head) setEulerBone(B.head, -0.05 * env, 0, Math.sin(T * 4 * rm) * 0.07 * env);
      dirty = true;
    } else if (type === "dance") {
      // Unmistakably asymmetric disco at ALL phases: one arm points high overhead while the other
      // sweeps low across the hip, swapping smoothly every beat with opposing torso tilt & bounce.
      var b1 = Math.sin(T * 7.6 * rm);
      var b2 = Math.sin(T * 3.8 * rm);
      var raw = Math.max(-1, Math.min(1, b2 / 0.25));
      var tR = 0.5 + 0.5 * raw;
      tR = tR * tR * (3 - 2 * tR);
      var sDir = tR * 2 - 1;
      var groove = 0.35 + 0.65 * Math.abs(b2);
      var hiPitch = -2.38 + 0.14 * b1;
      var loPitch = -0.52 + 0.12 * b1;
      setEulerBone(B.armR, (loPitch + (hiPitch - loPitch) * tR) * env, (0.44 - 0.30 * tR) * env, ((-0.22 - 0.10 * groove) + (-0.56 - 0.08 * groove) * tR) * env, "YXZ");
      setEulerBone(B.foreR, (-1.18 + 1.00 * tR) * env, (0.18 * (1 - tR)) * env, 0, "YXZ");
      setEulerBone(B.armL, (hiPitch + (loPitch - hiPitch) * tR) * env, (-0.14 - 0.30 * tR) * env, ((0.78 + 0.18 * groove) + (-0.56 - 0.08 * groove) * tR) * env, "YXZ");
      setEulerBone(B.foreL, (-0.18 - 1.00 * tR) * env, (-0.18 * tR) * env, 0, "YXZ");
      if (B.spine) setEulerBone(B.spine, 0.06 * env, 0.28 * sDir * groove * env, 0.20 * sDir * groove * env);
      if (B.chest) setEulerBone(B.chest, -0.05 * env, -0.22 * sDir * groove * env, -0.14 * sDir * groove * env);
      if (B.head) setEulerBone(B.head, Math.abs(b1) * 0.08 * env, -0.22 * sDir * env, -0.18 * sDir * groove * env);
      if (!wc) {
        if (B.thighL) setEulerBone(B.thighL, -0.44 * (0.12 + (groove - 0.12) * tR) * env, 0, 0);
        if (B.thighR) setEulerBone(B.thighR, -0.44 * (groove + (0.12 - groove) * tR) * env, 0, 0);
        if (B.shinL) setEulerBone(B.shinL, 0.60 * (0.12 + (groove - 0.12) * tR) * env, 0, 0);
        if (B.shinR) setEulerBone(B.shinR, 0.60 * (groove + (0.12 - groove) * tR) * env, 0, 0);
      }
      dirty = true;
    } else if (type === "thumbsup") {
      // Forward chest-level proud right arm + golden thumbs-up badge sprite beside mitten.
      setEulerBone(B.armR, -1.24 * env, 0.14 * env, -0.10 * env, "YXZ");
      setEulerBone(B.foreR, -1.06 * env, 0.10 * env, 0, "YXZ");
      setEulerBone(B.armL, -0.26 * env, 0, 0.30 * env);
      setEulerBone(B.foreL, -0.82 * env, 0, 0);
      if (B.chest) setEulerBone(B.chest, -0.06 * env, -0.12 * env, -0.06 * env);
      if (B.head) setEulerBone(B.head, -0.06 * env + Math.sin(T * 5 * rm) * 0.04 * env, -0.10 * env, -0.10 * env);
      var epT = ensureEmoteProps(st, kid);
      if (epT && epT.thumb) {
        var popS = 0.34 + 0.14 * Math.sin(Math.min(1, k * 2.5) * Math.PI * 0.5) + 0.03 * Math.sin(T * 8 * rm);
        epT.thumb.visible = env > 0.15;
        epT.thumb.position.set(-0.56, 1.38 + 0.05 * Math.sin(T * 6 * rm), 0.46);
        epT.thumb.scale.set(popS * env, popS * env, 1);
      }
      dirty = true;
    } else if (type === "snowangel") {
      var sw = 0.5 - 0.5 * Math.cos(T * 4.2 * rm);
      var dn = sstep(0, 0.16, k) * (1 - sstep(0.86, 1, k));
      if (wc) {
        // Safe seated wheelchair snow-angel celebration: upright sweeping arms, zero tipping.
        setEulerBone(B.armL, -0.22 * dn, 0, (0.35 + 1.55 * sw) * dn);
        setEulerBone(B.armR, -0.22 * dn, 0, -(0.35 + 1.55 * sw) * dn);
        setEulerBone(B.foreL, -0.18 * dn, 0, 0);
        setEulerBone(B.foreR, -0.18 * dn, 0, 0);
        if (B.head) setEulerBone(B.head, -0.08 * dn, Math.sin(T * 2.4 * rm) * 0.16 * dn, 0);
      } else {
        setEulerBone(B.armL, 0.04 * dn, 0, (0.35 + 1.95 * sw) * dn);
        setEulerBone(B.armR, 0.04 * dn, 0, -(0.35 + 1.95 * sw) * dn);
        setEulerBone(B.foreL, -0.08 * dn, 0, 0);
        setEulerBone(B.foreR, -0.08 * dn, 0, 0);
        setEulerBone(B.thighL, 0.04 * dn, 0, (0.06 + 0.52 * sw) * dn);
        setEulerBone(B.thighR, 0.04 * dn, 0, -(0.06 + 0.52 * sw) * dn);
        setEulerBone(B.shinL, 0.06 * dn, 0, 0);
        setEulerBone(B.shinR, 0.06 * dn, 0, 0);
        if (B.head) setEulerBone(B.head, -0.12 * dn, Math.sin(T * 2.1 * rm) * 0.16 * dn, 0);
        var epA = ensureEmoteProps(st, kid);
        if (epA && epA.angel) {
          epA.angel.visible = dn > 0.08;
          if (epA.angel.material) epA.angel.material.opacity = 0.92 * dn;
        }
      }
      dirty = true;
    } else if (type === "backflip") {
      if (wc) {
        // Safe wheelchair spin/cheer celebration: zero chair pitch tipping.
        setEulerBone(B.armL, -2.35 * env, -0.18 * env, 0.48 * env, "YXZ");
        setEulerBone(B.armR, -2.35 * env, 0.18 * env, -0.48 * env, "YXZ");
        setEulerBone(B.foreL, -0.25 * env, 0, 0);
        setEulerBone(B.foreR, -0.25 * env, 0, 0);
        if (B.head) setEulerBone(B.head, -0.14 * env, 0, 0);
      } else {
        var tk = Math.sin(Math.max(0, Math.min(1, (k - 0.18) / 0.56)) * Math.PI);
        if (k < 0.18 || k > 0.74) tk = 0;
        // Tuck arms tightly inward toward shins during mid-flip.
        setEulerBone(B.armL, (-1.05 * tk - 0.25 * (1 - tk)) * env, -0.22 * tk * env, (0.80 * (1 - tk) + 0.10 * tk) * env, "YXZ");
        setEulerBone(B.armR, (-1.05 * tk - 0.25 * (1 - tk)) * env, 0.22 * tk * env, -(0.80 * (1 - tk) + 0.10 * tk) * env, "YXZ");
        setEulerBone(B.foreL, (-1.02 * tk - 0.15 * (1 - tk)) * env, 0, 0);
        setEulerBone(B.foreR, (-1.02 * tk - 0.15 * (1 - tk)) * env, 0, 0);
        setEulerBone(B.thighL, -1.12 * tk * env, 0, 0);
        setEulerBone(B.thighR, -1.12 * tk * env, 0, 0);
        setEulerBone(B.shinL, 1.48 * tk * env, 0, 0);
        setEulerBone(B.shinR, 1.48 * tk * env, 0, 0);
        if (B.spine) setEulerBone(B.spine, 0.42 * tk * env, 0, 0);
      }
      dirty = true;
    } else if (type === "juggle") {
      // Tucked elbows near ribs + alternating scoop/toss + 3 real orbiting snowball meshes!
      var jp = k * Math.PI * 6 * rm;
      var sL = Math.sin(jp), sR = -sL;
      setEulerBone(B.armL, (-0.52 - 0.34 * Math.max(0, sL)) * env, -0.18 * env, 0.08 * env, "YXZ");
      setEulerBone(B.armR, (-0.52 - 0.34 * Math.max(0, sR)) * env, 0.18 * env, -0.08 * env, "YXZ");
      setEulerBone(B.foreL, (-1.22 + 0.46 * sL) * env, -0.16 * env, 0, "YXZ");
      setEulerBone(B.foreR, (-1.22 + 0.46 * sR) * env, 0.16 * env, 0, "YXZ");
      if (B.spine) setEulerBone(B.spine, 0.05 * env, 0.10 * sL * env, -0.06 * sL * env);
      if (B.head) setEulerBone(B.head, (-0.18 - 0.08 * Math.abs(sL)) * env, 0.32 * sL * env, -0.06 * sL * env);
      var epJ = ensureEmoteProps(st, kid);
      if (epJ && epJ.snowballs) {
        // Wide unmistakable 3-ball rainbow arc above & out in front (never temple ears!).
        var jSlots = [
          [-0.58, 1.34, 0.58],
          [0.00, 1.98, 0.58],
          [0.58, 1.46, 0.58]
        ];
        for (var bi = 0; bi < epJ.snowballs.length; bi++) {
          var sb = epJ.snowballs[bi];
          var ph = (k * 2.2 + bi / 3.0) % 1.0;
          var wob = Math.sin(ph * Math.PI * 2);
          var base = jSlots[bi];
          var sx = base[0] * (0.92 + 0.12 * wob);
          var sy = base[1] + 0.18 * Math.sin(ph * Math.PI);
          var sz = base[2] + 0.06 * Math.cos(ph * Math.PI * 2);
          sb.visible = env > 0.15;
          sb.position.set(sx, sy, sz);
          sb.scale.setScalar(0.95 + 0.15 * env);
        }
      }
      dirty = true;
    } else if (type === "waddle") {
      // Low cute penguin flippers tucked near sides (zero airplane arms).
      var wp = k * Math.PI * 6 * rm;
      var ws = Math.sin(wp + 0.7);
      setEulerBone(B.armL, -0.08 * env, 0, (0.28 + 0.16 * Math.max(0, ws)) * env);
      setEulerBone(B.armR, -0.08 * env, 0, -(0.28 + 0.16 * Math.max(0, -ws)) * env);
      setEulerBone(B.foreL, -0.08 * env, 0, 0);
      setEulerBone(B.foreR, -0.08 * env, 0, 0);
      if (B.spine) setEulerBone(B.spine, 0.15 * env, 0.10 * ws * env, 0.22 * ws * env);
      if (B.head) setEulerBone(B.head, -0.05 * env, 0.22 * ws * env, -0.26 * ws * env);
      dirty = true;
    } else if (type === "robot") {
      // Crisp stepped 90° L-shaped arm bends + knee pops + mechanical head snaps.
      var rn = KIT_ROBOT_POSES.length;
      var ru = k * rn;
      var step = Math.min(rn - 1, Math.floor(ru));
      var snap = sstep(0, 0.22, ru - step);
      var p0 = step === 0 ? KIT_ROBOT_REST : KIT_ROBOT_POSES[step - 1];
      var p1 = KIT_ROBOT_POSES[step];
      setEulerBone(B.armL, lerpNum(p0[0], p1[0], snap) * env, 0, lerpNum(p0[2], p1[2], snap) * env);
      setEulerBone(B.armR, lerpNum(p0[1], p1[1], snap) * env, 0, lerpNum(p0[3], p1[3], snap) * env);
      setEulerBone(B.foreL, lerpNum(p0[10], p1[10], snap) * env, 0, 0);
      setEulerBone(B.foreR, lerpNum(p0[11], p1[11], snap) * env, 0, 0);
      if (B.head) setEulerBone(B.head, lerpNum(p0[4], p1[4], snap) * env, lerpNum(p0[5], p1[5], snap) * env, lerpNum(p0[6], p1[6], snap) * env);
      if (B.chest) setEulerBone(B.chest, 0, lerpNum(p0[5], p1[5], snap) * 0.32 * env, lerpNum(p0[7], p1[7], snap) * env);
      if (!wc) {
        if (B.thighL) setEulerBone(B.thighL, lerpNum(p0[8], p1[8], snap) * env, 0, 0);
        if (B.thighR) setEulerBone(B.thighR, lerpNum(p0[9], p1[9], snap) * env, 0, 0);
        if (B.shinL) setEulerBone(B.shinL, lerpNum(p0[12], p1[12], snap) * env, 0, 0);
        if (B.shinR) setEulerBone(B.shinR, lerpNum(p0[13], p1[13], snap) * env, 0, 0);
      }
      dirty = true;
    } else if (type === "spin") {
      // Graceful figure-skater arms (one rounded high, one curved low/out) + orbiting sparkle trail.
      setEulerBone(B.armL, -2.18 * env, -0.22 * env, 0.34 * env, "YXZ");
      setEulerBone(B.armR, -0.82 * env, 0.28 * env, -0.52 * env, "YXZ");
      setEulerBone(B.foreL, -0.52 * env, 0, 0);
      setEulerBone(B.foreR, -0.42 * env, 0, 0);
      if (B.chest) setEulerBone(B.chest, -0.06 * env, 0, 0.12 * env);
      if (B.head) setEulerBone(B.head, -0.08 * env, -0.10 * env, 0);
      var epS = ensureEmoteProps(st, kid);
      if (epS && epS.sparks && !(SD.E && SD.E.reduceMotion)) {
        for (var si = 0; si < epS.sparks.length; si++) {
          var ang = si * (Math.PI * 2 / epS.sparks.length) - k * Math.PI * 6;
          var rad = 0.68 + 0.16 * Math.sin(si * 1.9 + k * 8);
          epS.sparks[si].visible = env > 0.12;
          epS.sparks[si].position.set(Math.cos(ang) * rad, 0.35 + (si / epS.sparks.length) * 1.45, Math.sin(ang) * rad);
          epS.sparks[si].scale.setScalar((0.95 + 0.55 * Math.sin(T * 12 + si)) * env);
        }
      }
      dirty = true;
    } else if (type === "frostcomet") {
      if (wc) {
        // Safe upright wheelchair celebration: soaring arm-raise + frost sparkles, zero pitch/launch!
        var wcSoar = Math.sin(Math.max(0, Math.min(1, (k - 0.10) / 0.80)) * Math.PI);
        setEulerBone(B.armL, -2.05 * wcSoar * env, 0, 0.65 * wcSoar * env, "YXZ");
        setEulerBone(B.armR, -2.05 * wcSoar * env, 0, -0.65 * wcSoar * env, "YXZ");
        setEulerBone(B.foreL, -0.22 * env, 0, 0);
        setEulerBone(B.foreR, -0.22 * env, 0, 0);
        if (B.head) setEulerBone(B.head, -0.16 * wcSoar * env, 0, 0);
        var epFW = ensureEmoteProps(st, kid);
        if (epFW && epFW.sparks && k >= 0.10 && k <= 0.90 && !(SD.E && SD.E.reduceMotion)) {
          for (var fwi = 0; fwi < epFW.sparks.length; fwi++) {
            var fwAng = fwi * (Math.PI * 2 / epFW.sparks.length) - k * Math.PI * 8;
            var fwRad = 0.62 + (fwi % 3) * 0.16;
            epFW.sparks[fwi].visible = true;
            epFW.sparks[fwi].position.set(Math.cos(fwAng) * fwRad, 0.55 + (fwi / epFW.sparks.length) * 1.35, Math.sin(fwAng) * fwRad);
            epFW.sparks[fwi].scale.setScalar((0.95 + 0.55 * Math.sin(T * 14 + fwi * 1.3)) * wcSoar);
          }
        }
      } else {
        var soar = Math.sin(Math.max(0, Math.min(1, (k - 0.10) / 0.80)) * Math.PI);
        setEulerBone(B.armL, -1.85 * soar * env, 0, 1.48 * soar * env, "YXZ");
        setEulerBone(B.armR, -1.85 * soar * env, 0, -1.48 * soar * env, "YXZ");
        setEulerBone(B.foreL, -0.20 * env, 0, 0);
        setEulerBone(B.foreR, -0.20 * env, 0, 0);
        setEulerBone(B.thighL, -0.58 * soar * env, 0, 0.12 * soar * env);
        setEulerBone(B.thighR, 0.34 * soar * env, 0, -0.12 * soar * env);
        setEulerBone(B.shinL, 0.55 * soar * env, 0, 0);
        setEulerBone(B.shinR, 0.25 * soar * env, 0, 0);
        if (B.head) setEulerBone(B.head, -0.24 * soar * env, 0, 0);
        var epF = ensureEmoteProps(st, kid);
        if (epF && epF.sparks && k >= 0.10 && k <= 0.90 && !(SD.E && SD.E.reduceMotion)) {
          for (var fi = 0; fi < epF.sparks.length; fi++) {
            var fAng = fi * (Math.PI * 2 / epF.sparks.length) - k * Math.PI * 10;
            var fRad = 0.52 + (fi % 3) * 0.18;
            epF.sparks[fi].visible = true;
            epF.sparks[fi].position.set(Math.cos(fAng) * fRad, 0.15 + (fi / epF.sparks.length) * 1.65, Math.sin(fAng) * fRad);
            epF.sparks[fi].scale.setScalar((0.95 + 0.65 * Math.sin(T * 15 + fi * 1.3)) * soar);
          }
        }
      }
      dirty = true;
    } else if (type === "oops") {
      // Both hands raised near cheeks/head + forward hunch + sideways head tilt (ZERO T-pose!).
      setEulerBone(B.armL, -1.42 * env, -0.46 * env, 0.16 * env, "YXZ");
      setEulerBone(B.armR, -1.42 * env, 0.46 * env, -0.16 * env, "YXZ");
      setEulerBone(B.foreL, -1.58 * env, 0, 0);
      setEulerBone(B.foreR, -1.58 * env, 0, 0);
      if (B.spine) setEulerBone(B.spine, 0.14 * env, 0, 0);
      if (B.chest) setEulerBone(B.chest, 0.16 * env, 0, 0.06 * env);
      if (B.head) setEulerBone(B.head, 0.16 * env, 0, 0.28 * env);
      if (!wc) {
        setEulerBone(B.thighL, -0.22 * env, 0, 0);
        setEulerBone(B.thighR, -0.22 * env, 0, 0);
        setEulerBone(B.shinL, 0.40 * env, 0, 0);
        setEulerBone(B.shinR, 0.40 * env, 0, 0);
      }
      dirty = true;
    }

    if (dirty && st.grp.userData.skeleton) {
      st.grp.userData.skeleton.sdDirty = true;
    }
  }

  Bridge.applyEmotePose = applyEmotePose;
  Bridge.ACT_CLIP = ACT_CLIP;

  function desiredClip(kid) {
    if (!SD.Kit || !SD.Kit.clips) return null;
    var C = SD.Kit.clips;
    if (kid.act && kid.act.type) {
      var ac = ACT_CLIP[kid.act.type];
      var rate = ACT_RATE[kid.act.type] || 1;
      if (ac && C[ac]) {
        return {
          name: ac,
          fade: 0.10,
          rate: rate,
          layer: kid.act.type === "oops" && C.face_wrong ? "face_wrong" : null
        };
      }
    }
    if ((kid.ride === "sled" || kid.ride === "snowmobile" || kid.ride === "reindeer") && C.sled_sit) {
      return { name: "sled_sit", fade: 0.16, rate: 1 };
    }
    if ((kid.ride === "skates" || kid.ride === "skis" || kid.ride === "snowboard") && C.skate_glide) {
      if (kid.ride === "skates" && kid.walk > 0.35 && C.skate_push) {
        return { name: "skate_push", fade: 0.16, rate: Math.max(0.85, Math.min(1.4, kid.walk)) };
      }
      return { name: "skate_glide", fade: 0.16, rate: 1 };
    }
    if (!kid.ride && kid.airY > 0.12 && C.jump) {
      return { name: "jump", fade: 0.10, rate: 1 };
    }
    if (kid.held === "armsUp" && C.cheer) return { name: "cheer", fade: 0.15, rate: 1 };
    if (kid.shivering && C.shiver) return { name: "shiver", fade: 0.18, rate: 1 };
    var holdLayer = kid.held === "carry" && C.carry ? "carry"
      : (kid.held === "tray" && C.hold_tray ? "hold_tray"
      : (kid.held === "mug" && C.hold_mug ? "hold_mug" : null));
    if (kid.walk > 0.25) {
      if (kid.speed > 5.0 && C.run) return { name: "run", fade: 0.15, rate: 1, layer: holdLayer };
      if (C.walk) return { name: "walk", fade: 0.15, rate: Math.max(0.7, Math.min(1.4, kid.walk * 1.05)), layer: holdLayer };
    }
    return C.idle ? { name: "idle", fade: 0.22, rate: 1, layer: holdLayer } : null;
  }

  Bridge.desiredClip = desiredClip;

  function faceWeightsFor(kid) {
    var l = (kid && kid.look) || {};
    var w = {};
    var em = EYE_MORPHS[l.eyeStyle];
    var bm = BROW_MORPHS[l.brows];
    var mm = MOUTH_MORPHS[l.mouth || "smile"];
    var k;
    if (em) for (k in em) w[k] = em[k];
    if (bm) for (k in bm) w[k] = Math.max(w[k] || 0, bm[k]);
    if (mm) for (k in mm) w[k] = Math.max(w[k] || 0, mm[k]);
    if (kid && kid.expr && EXPR_MAP[kid.expr] && SD.Kit && typeof SD.Kit.expression === "function") {
      var ex = SD.Kit.expression(EXPR_MAP[kid.expr]);
      if (ex) {
        w.x_smile = 0; w.x_open = 0; w.x_ooh = 0; w.x_frown = 0;
        for (k in ex) w[k] = ex[k];
      }
    } else if (kid && kid.joy) {
      w.x_smile = Math.max(w.x_smile || 0, 0.92);
      w.x_cheek = Math.max(w.x_cheek || 0, 0.55);
    }
    if (kid && kid.blink) {
      w.x_blinkL = 1;
      w.x_blinkR = 1;
    }
    return w;
  }

  Bridge.faceWeightsFor = faceWeightsFor;

  function syncFace(kid) {
    var st = kid && kid._kit;
    if (!st || !st.grp || !SD.Kit.setFace) return;
    var w = faceWeightsFor(kid);
    try { SD.Kit.setFace(st.grp, w); } catch (e) {}
  }

  function buildKidMesh(kid, wantKey, reqId) {
    syncPlayerInclusivityToLook(kid);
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
        wheelchair: hasWheelchairOn(kid.look),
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
      if (kid._kit.wheelchair) applyWheelchairPose(kid, 0);
      syncFace(kid);
    }).catch(function () {
      // Automatic fallback to procedural SD.Kid
      if (kid._kit && kid._kit.grp) return;
      setProceduralVisible(kid, true);
    });
  }

  Bridge.attachKid = function (kid) {
    if (!isOn() || !kid || !kid.body || kid._noKit) return;
    syncPlayerInclusivityToLook(kid);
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
    syncPlayerInclusivityToLook(kid);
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
    var scene = SD.E && SD.E.scene;
    if (scene && scene.fog && SD.Kit && SD.Kit.shared && SD.Kit.shared.fogR && SD.Kit.shared.fogC) {
      SD.Kit.shared.fogR.value.set(scene.fog.near, scene.fog.far);
      SD.Kit.shared.fogC.value.set(scene.fog.color.r, scene.fog.color.g, scene.fog.color.b);
    }
    // Keep procedural visual meshes hidden in case a ride or anchor call invoked colorize()
    setProceduralVisible(kid, false);
    // Keep scale matched to grade profile
    var kidScale = scaleForKid(kid, st.band);
    if (Math.abs(st.scale - kidScale) > 0.01) {
      st.scale = kidScale;
      st.grp.scale.setScalar(kidScale);
    }
    var didAnim = false;
    // Keep grounded at y = 0 inside kid.body (kid.body handles jump/ride/squash)
    if (st.anim && SD.Kit.clips) {
      var want = desiredClip(kid);
      var actObj = kid.act || null;
      var newAct = actObj !== st.lastActObj;
      st.lastActObj = actObj;
      if (want && (want.name !== st.clip || (newAct && actObj))) {
        var useFade = (SD.E && SD.E.reduceMotion) || (newAct && actObj) ? 0 : want.fade;
        st.anim.play(want.name, { fade: useFade, rate: want.rate, at: 0 });
        st.clip = want.name;
      } else if (want && st.anim.cur) {
        st.anim.cur.rate = want.rate;
      }
      var wantLayer = (want && want.layer) || null;
      if (wantLayer !== st.layer && typeof st.anim.layer === "function") {
        if (st.layer) st.anim.layer(st.layer, 0);
        if (wantLayer) st.anim.layer(wantLayer, 1, { at: 0 });
        st.layer = wantLayer;
      }
      var effDt = (SD.E && SD.E.reduceMotion) ? 0 : Math.min(0.05, dt || 0);
      if (typeof st.anim.update === "function") {
        st.anim.update(effDt);
        didAnim = true;
      }
    }
    if (kid.act && kid.act.type) {
      applyEmotePose(kid, st);
    } else if (st.emoteProps) {
      hideEmoteProps(st);
    }
    if (st.wheelchair) {
      applyWheelchairPose(kid, dt);
    }
    // kit_kid.js & kit_loader.js both wrap skeleton.update() with an sdDirty guard that clears
    // sdDirty in the outer wrapper before calling the inner wrapper, leaving boneMatrices 1 frame stale
    // whenever kid.matrixWorld didn't move. Update from kid.root down (so kid.body's new y/rx/spin is
    // included!) and force one synchronous Skeleton.prototype.update after bone writes.
    var sk = st.grp.userData && st.grp.userData.skeleton;
    if (sk && (didAnim || st.wheelchair || (kid.act && kid.act.type)) && global.THREE && global.THREE.Skeleton && global.THREE.Skeleton.prototype.update) {
      (kid.root || kid.body || st.grp).updateMatrixWorld(true);
      global.THREE.Skeleton.prototype.update.call(sk);
      sk.sdDirty = false;
    }
    // Mirror expression/blink/joy/trait face key (re-apply after anim.update which zeroes x_* shapes each tick)
    var fKey = (kid.look ? ((kid.look.eyeStyle || "") + "|" + (kid.look.brows || "") + "|" + (kid.look.mouth || "")) : "");
    var faceDirty = (st.lastBlink !== kid.blink || st.lastExpr !== kid.expr || st.lastJoy !== kid.joy || st.lastFaceKey !== fKey || !st.faceWeights);
    if (faceDirty) {
      st.lastBlink = kid.blink;
      st.lastExpr = kid.expr;
      st.lastJoy = kid.joy;
      st.lastFaceKey = fKey;
      st.faceWeights = faceWeightsFor(kid);
    }
    if ((faceDirty || didAnim) && SD.Kit.setFace) {
      try { SD.Kit.setFace(st.grp, st.faceWeights); } catch (e) {}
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
      disposeEmoteProps(kid._kit);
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

  /* ---------- Always-Free Inclusivity Controls (Wheelchair, Hearing Aids & Cochlear Implants, ?kit=1 only) ---------- */
  Bridge.earDeviceFor = earDeviceFor;

  Bridge.getInclusivity = function (player) {
    var p = player || (SD.save && SD.save.player);
    var eq = (p && p.equip) || {};
    var lk = (SD.App && SD.App.kid && SD.App.kid.look) || (p && p.look) || {};
    var ed = earDeviceFor(lk);
    if (!ed) {
      if (eq.earDevice === "cochlear_double" || eq.earDevice === "cochlear_single" || eq.earDevice === "hearing_aid") {
        ed = eq.earDevice;
      } else if (eq.hearingAid === "hearing_aid") {
        ed = "hearing_aid";
      }
    }
    return {
      wheelchair: !!(eq.wheelchair === "wheelchair" || eq.mobilityAid === "wheelchair" || hasWheelchairOn(lk)),
      hearingAid: ed === "hearing_aid",
      cochlearSingle: ed === "cochlear_single",
      cochlearDouble: ed === "cochlear_double",
      earDevice: ed || "none"
    };
  };

  Bridge.setInclusivity = function (opts) {
    opts = opts || {};
    var p = SD.save && SD.save.player;
    var hasEarUpdate = (
      opts.earDevice !== undefined ||
      opts.hearingAid !== undefined ||
      opts.cochlearSingle !== undefined ||
      opts.cochlearDouble !== undefined
    );
    var cur = Bridge.getInclusivity(p);
    var nextEar = cur.earDevice === "none" ? "" : cur.earDevice;
    if (opts.earDevice !== undefined) {
      if (opts.earDevice === "cochlear_double" || opts.earDevice === "cochlear_single" || opts.earDevice === "hearing_aid") {
        nextEar = opts.earDevice;
      } else {
        nextEar = "";
      }
    } else if (opts.cochlearDouble !== undefined) {
      if (opts.cochlearDouble) nextEar = "cochlear_double";
      else if (nextEar === "cochlear_double") nextEar = "";
    } else if (opts.cochlearSingle !== undefined) {
      if (opts.cochlearSingle) nextEar = "cochlear_single";
      else if (nextEar === "cochlear_single") nextEar = "";
    } else if (opts.hearingAid !== undefined) {
      if (opts.hearingAid) nextEar = "hearing_aid";
      else if (nextEar === "hearing_aid") nextEar = "";
    }

    if (p) {
      p.equip = p.equip || {};
      if (opts.wheelchair !== undefined) {
        if (opts.wheelchair) { p.equip.wheelchair = "wheelchair"; p.equip.mobilityAid = "wheelchair"; }
        else { delete p.equip.wheelchair; delete p.equip.mobilityAid; }
      }
      if (hasEarUpdate) {
        if (nextEar) {
          p.equip.earDevice = nextEar;
          if (nextEar === "hearing_aid") p.equip.hearingAid = "hearing_aid";
          else delete p.equip.hearingAid;
        } else {
          delete p.equip.earDevice;
          delete p.equip.hearingAid;
        }
      }
      if (SD.save && typeof SD.save.persist === "function") {
        try { SD.save.persist(); } catch (e) {}
      }
    }
    var k = SD.App && SD.App.kid;
    if (k && k.look) {
      if (opts.wheelchair !== undefined) k.look.wheelchair = !!opts.wheelchair;
      if (hasEarUpdate) {
        k.look.earDevice = nextEar || "none";
        k.look.hearingAid = nextEar === "hearing_aid";
        k.look.cochlear = nextEar === "cochlear_double" ? "double" : (nextEar === "cochlear_single" ? "single" : "none");
      }
      Bridge.syncKidLook(k);
    }
    return Bridge.getInclusivity(p);
  };

  function ensureInclusivityStyle() {
    if (typeof document === "undefined" || document.getElementById("sdKitInclStyle")) return;
    var st = document.createElement("style");
    st.id = "sdKitInclStyle";
    st.textContent =
      ".kit-incl-sec{margin:0 0 12px;padding:10px 12px;border-radius:16px;background:rgba(240,248,255,.92);border:2px solid rgba(76,127,208,.24);}" +
      ".kit-incl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;font-size:.95rem;font-weight:800;color:#1d2b4f;}" +
      ".kit-incl-badge{font-size:.74rem;font-weight:800;padding:3px 9px;border-radius:999px;background:#1f7a48;color:#fff;}" +
      ".kit-incl-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}" +
      ".kit-incl-btn{position:relative;min-height:46px;padding:8px 10px;border-radius:14px;border:2px solid rgba(29,43,79,.18);background:#fff;color:#1d2b4f;font:700 .88rem/1.15 inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:transform .12s ease,border-color .12s ease,background .12s ease;}" +
      ".kit-incl-btn[aria-pressed='true']{background:#e6f6ee;border:2.5px solid #1f7a48;color:#145230;box-shadow:0 2px 0 rgba(31,122,72,.22);}" +
      ".kit-incl-check{display:none;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 5px;border-radius:999px;background:#1f7a48;color:#fff;font:800 .8rem/1 inherit;flex:none;margin-left:2px;}" +
      ".kit-incl-btn[aria-pressed='true'] .kit-incl-check{display:inline-flex;}" +
      "body.a11y-contrast .kit-incl-btn[aria-pressed='true'],body.a11y-colorblind .kit-incl-btn[aria-pressed='true']{border:3px solid #145230;outline:2px solid #145230;outline-offset:1px;}" +
      "body.a11y-contrast .kit-incl-check,body.a11y-colorblind .kit-incl-check{background:#145230;color:#fff;border:1.5px solid #fff;}" +
      "@media (forced-colors:active){.kit-incl-btn[aria-pressed='true']{border:3px solid ButtonText;outline:2px solid Highlight;}.kit-incl-check{border:1px solid ButtonText;}}" +
      ".kit-incl-btn:active{transform:scale(.97);}";
    (document.head || document.documentElement).appendChild(st);
  }

  function mountInclusivityClosetBar() {
    if (!isOn() || typeof document === "undefined") return;
    var box = document.getElementById("cpages");
    if (!box) return;
    var tab = box.dataset && box.dataset.tab;
    if (tab !== "extras" && tab !== "me" && tab !== "face" && tab !== "suits") return;
    var wrap = box.querySelector(".cpage");
    if (!wrap || wrap.querySelector(".kit-incl-sec")) return;
    ensureInclusivityStyle();
    var state = Bridge.getInclusivity();
    var sec = document.createElement("div");
    sec.className = "kit-incl-sec";
    sec.innerHTML =
      "<div class='kit-incl-head'><span>Mobility &amp; Hearing</span><span class='kit-incl-badge'>Always Free</span></div>" +
      "<div class='kit-incl-row'>" +
      "<button type='button' class='kit-incl-btn' data-incl='wheelchair' aria-pressed='" + String(!!state.wheelchair) + "'><span aria-hidden='true'>♿</span><span>Wheelchair</span><span class='kit-incl-check' aria-hidden='true'" + (state.wheelchair ? "" : " hidden") + ">✓</span></button>" +
      "<button type='button' class='kit-incl-btn' data-incl='hearingAid' aria-pressed='" + String(!!state.hearingAid) + "'><span aria-hidden='true'>🦻</span><span>Hearing Aids</span><span class='kit-incl-check' aria-hidden='true'" + (state.hearingAid ? "" : " hidden") + ">✓</span></button>" +
      "<button type='button' class='kit-incl-btn' data-incl='cochlearSingle' aria-label='Single Cochlear Implant' aria-pressed='" + String(!!state.cochlearSingle) + "'><span aria-hidden='true'>🦻</span><span>Cochlear (Single)</span><span class='kit-incl-check' aria-hidden='true'" + (state.cochlearSingle ? "" : " hidden") + ">✓</span></button>" +
      "<button type='button' class='kit-incl-btn' data-incl='cochlearDouble' aria-label='Double Cochlear Implants' aria-pressed='" + String(!!state.cochlearDouble) + "'><span aria-hidden='true'>🦻</span><span>Cochlear (Double)</span><span class='kit-incl-check' aria-hidden='true'" + (state.cochlearDouble ? "" : " hidden") + ">✓</span></button>" +
      "</div>";
    var allBtns = sec.querySelectorAll(".kit-incl-btn");
    allBtns.forEach(function (btn) {
      btn.onclick = function () {
        var key = btn.dataset.incl;
        var next = btn.getAttribute("aria-pressed") !== "true";
        var patch = {};
        patch[key] = next;
        var cur = Bridge.setInclusivity(patch);
        allBtns.forEach(function (b) {
          var k2 = b.dataset.incl;
          var on = !!cur[k2];
          b.setAttribute("aria-pressed", String(on));
          var ck = b.querySelector(".kit-incl-check");
          if (ck) ck.hidden = !on;
        });
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        if (SD.UI && SD.UI.toast) {
          var msg = "";
          if (key === "wheelchair") msg = cur.wheelchair ? "♿ Winter Wheelchair equipped!" : "Wheelchair put away";
          else if (key === "hearingAid") msg = cur.hearingAid ? "🦻 Hearing Aids equipped!" : "Hearing Aids taken off";
          else if (key === "cochlearSingle") msg = cur.cochlearSingle ? "🦻 Single Cochlear Implant equipped!" : "Cochlear Implant taken off";
          else if (key === "cochlearDouble") msg = cur.cochlearDouble ? "🦻 Double Cochlear Implants equipped!" : "Cochlear Implants taken off";
          if (msg) SD.UI.toast(msg);
        }
      };
    });
    wrap.insertBefore(sec, wrap.firstChild);
  }

  function bindClosetObserver() {
    if (!isOn() || typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    var box = document.getElementById("cpages");
    if (!box || box._kitInclObserved) return;
    box._kitInclObserved = true;
    var obs = new MutationObserver(function () { mountInclusivityClosetBar(); });
    obs.observe(box, { childList: true });
    mountInclusivityClosetBar();
  }

  /* Auto-kick off asset + clip loading immediately when ?kit=1 is active */
  if (isOn()) {
    Bridge.ensureReady();
    if (typeof document !== "undefined") {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindClosetObserver);
      else bindClosetObserver();
    }
  }
})(window);
