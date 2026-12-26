/* Snow Day core: winter companion pets (SD.Pets).
   Lightweight, stylized procedural 3D buddies (<= 2 draw calls + 1 blobShadow per pet) that
   trail the kid through town, react to emotes, preview on the Lodge rug, and render cached
   thumbnails for the Lodge boutique.

   Public API:
     SD.Pets.LIST                  Catalog [{ id, name, icon, price, blurb }] in shop order
     SD.Pets.VARIANTS              Per-species breed/color variants { [species]: [{ id, name, swatch, blurb }] }
     SD.Pets.defaultVariant(id)    Default variant id for species (or "default")
     SD.Pets.getBlurb(id, varId?)  Variant-specific description blurb (falls back to catalog blurb)
     SD.Pets.get(id)               Catalog entry, or null
     new SD.Pets.Pet(species, opts) opts: { parent, shadow, allowChirp, variant, gender }
       pet.root                    THREE.Group
       pet.species                 Current species id ("none" or one of the 12 species)
       pet.variant                 Current color/breed variant id
       pet.gender                  "boy" | "girl" (controls blue/pink collar & gold tag; default "girl")
       pet.allowChirp              Enable/disable autonomous idle vocalizations (default true)
       pet.setSpecies(id, varId?, gender?) Switch species, optional variant & gender (0 draw calls when "none")
       pet.setVariant(varId)       Switch color/breed variant for current species
       pet.setGender(g)            Switch collar gender ("boy" | "girl") for current species
       pet.place(x, z, facing)     Snap position and facing
       pet.follow(tx, tz, tf, dt, isMoving, speed)
       pet.react(emoteName, sound) Play cute emote reaction (+ SD.A.sfx.pet(species) if sound=true)
       pet.poke()                  Playful click reaction (hop/spin + species voice)
       pet.update(dt)              Standalone animation tick (Lodge preview rug)
       pet.dispose()               Cleanly detach and release non-shared resources
     SD.Pets.buildPetParts(id, variantId?, gender?) Build { body, part } geometries for a species/variant/gender
     SD.Pets.thumb(id, size?, var?, gender?) Cached PNG data URL against a cozy winter gradient */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, T3 = THREE, TAU = Math.PI * 2;

  /* ---------- Catalog ---------- */
  const LIST = [
    { id: "none", name: "No pet", icon: "\u2744\uFE0F", price: 0, blurb: "Out on your own." },
    { id: "penguin", name: "Baby Penguin", icon: "\uD83D\uDC27", price: 45, blurb: "Waddles beside you and slides on snow!" },
    { id: "fox", name: "Arctic Fox", icon: "\uD83E\uDD8A", price: 75, blurb: "Fluffy white tail and playful snow hops." },
    { id: "owl", name: "Snowy Owl", icon: "\uD83E\uDD89", price: 90, blurb: "Flutters softly beside your shoulder." },
    { id: "husky", name: "Husky Pup", icon: "\uD83D\uDC36", price: 110, blurb: "Happy tail wags in the deep snow." },
    { id: "snowman", name: "Mini Snowman", icon: "\u26C4", price: 65, blurb: "A tiny bouncy buddy with a carrot nose!" },
    { id: "cardinal", name: "Winter Bird", icon: "\uD83D\uDC26", price: 55, blurb: "Cheerful feathered friend \u2014 pick cardinal red, tropical parrot, blue jay & more!" },
    { id: "yeti", name: "Baby Yeti", icon: "\u2744\uFE0F", price: 150, blurb: "Cozy blue fur and big friendly grins." },
    { id: "cat", name: "Snow Kitty", icon: "\uD83D\uDC31", price: 45, blurb: "Soft cream fur, tabby stripes, and happy purrs." },
    { id: "dog", name: "Cozy Puppy", icon: "\uD83D\uDC36", price: 50, blurb: "Warm caramel coat, floppy ears, and happy tail wags." },
    { id: "bunny", name: "Snow Bunny", icon: "\uD83D\uDC30", price: 40, blurb: "Fluffy ivory fur, tall snow-tipped ears, and bouncy hops." },
    { id: "bear", name: "Polar Cub", icon: "\uD83D\uDC3B\u200D\u2744\uFE0F", price: 70, blurb: "Chunky snowy fur, round ears, and a cozy red scarf." },
    { id: "reindeer", name: "Mini Rudolph", icon: "\uD83E\uDD8C", price: 95, blurb: "Santa's favorite scout with a bright glowing ruby nose and jingle bell!" }
  ];
  const BY = {};
  LIST.forEach((p) => { BY[p.id] = p; });

  /* ---------- Per-Species Color & Breed Variants ---------- */
  const VARIANTS = {
    cat: [
      { id: "tabby_grey", name: "Grey Tabby", swatch: "#7a828e", swatchBg: "repeating-linear-gradient(135deg,#838b96 0 3px,#454c57 3px 6px)", blurb: "Soft silver-grey coat, charcoal tabby stripes, and happy purrs." },
      { id: "tabby_orange", name: "Orange Tabby", swatch: "#eb8334", swatchBg: "repeating-linear-gradient(135deg,#f08c3a 0 3px,#b35112 3px 6px)", blurb: "Warm marmalade fur, ginger tabby stripes, and happy purrs." },
      { id: "white", name: "Snow White", swatch: "#f4f7fc", swatchBg: "radial-gradient(circle at 35% 30%,#ffffff,#d8e4f5)", blurb: "Snowy white plush fur, rosy ears, and happy purrs." },
      { id: "black", name: "Midnight Black", swatch: "#262b38", swatchBg: "radial-gradient(circle at 35% 30%,#434b5e,#1a1e28)", blurb: "Sleek midnight-black fur, bright emerald eyes, and cozy purrs." },
      { id: "calico", name: "Calico", swatch: "#e9964a", swatchBg: "conic-gradient(#eb8334 0 120deg,#fff6e8 120deg 240deg,#2b2f3a 240deg 360deg)", blurb: "Playful patched orange, cream, and charcoal calico fur." }
    ],
    cardinal: [
      { id: "cardinal", name: "Red Cardinal", swatch: "#d9303e", swatchBg: "linear-gradient(135deg,#e83b4a 0 68%,#222630 68% 100%)", blurb: "Bright crimson crest and cheerful winter songbird chirps." },
      { id: "parrot", name: "Tropical Parrot", swatch: "#1ea84f", swatchBg: "conic-gradient(#e53935 0 125deg,#1ea84f 125deg 255deg,#ffd23f 255deg 360deg)", blurb: "Vibrant emerald, ruby, and gold tropical plumage!" },
      { id: "bluejay", name: "Blue Jay", swatch: "#2b7de0", swatchBg: "linear-gradient(135deg,#2b7de0 0 60%,#f2f6fc 60% 82%,#232a38 82% 100%)", blurb: "Crisp sky-blue feathers, snowy chest, and jaunty crest." },
      { id: "canary", name: "Gold Canary", swatch: "#ffd23f", swatchBg: "linear-gradient(135deg,#ffe259 0 65%,#f5a623 65% 100%)", blurb: "Sunny golden-yellow feathers and bright happy tweets!" }
    ],
    yeti: [
      { id: "glacier", name: "Glacier Blue", swatch: "#64b5f6", swatchBg: "linear-gradient(135deg,#8fd3ff 0 55%,#4a95e0 55% 100%)", blurb: "Cozy glacier-blue fur and big friendly grins." },
      { id: "snow", name: "Snow White", swatch: "#edf4fc", swatchBg: "linear-gradient(135deg,#ffffff 0 55%,#cfe4fa 55% 100%)", blurb: "Fluffy snow-white fur, icy-blue nose, and big friendly grins." },
      { id: "berry", name: "Berry Purple", swatch: "#9b72f2", swatchBg: "linear-gradient(135deg,#b894ff 0 55%,#7c4dff 55% 100%)", blurb: "Playful berry-purple fur and big cozy grins." },
      { id: "mint", name: "Frost Mint", swatch: "#4bd4a8", swatchBg: "linear-gradient(135deg,#7ef2cd 0 55%,#2ec492 55% 100%)", blurb: "Cool frost-mint fur and cheerful snow-day grins." }
    ],
    dog: [
      { id: "golden", name: "Golden", swatch: "#df9e48", swatchBg: "linear-gradient(135deg,#f0b565 0 60%,#c97e2a 60% 100%)", blurb: "Warm caramel coat, floppy ears, and happy tail wags." },
      { id: "chocolate", name: "Chocolate", swatch: "#6e4228", swatchBg: "linear-gradient(135deg,#8c5838 0 60%,#57311b 60% 100%)", blurb: "Rich chocolate-brown coat, floppy ears, and cozy cuddles." },
      { id: "dalmatian", name: "Spotted", swatch: "#f5f7fb", swatchBg: "radial-gradient(circle at 28% 32%,#1d222e 0 17%,transparent 19%),radial-gradient(circle at 70% 35%,#1d222e 0 15%,transparent 17%),radial-gradient(circle at 52% 72%,#1d222e 0 18%,transparent 20%),#f5f7fb", blurb: "Crisp snowy coat with playful black spots and a red collar." },
      { id: "blacktan", name: "Black & Tan", swatch: "#2c303d", swatchBg: "linear-gradient(135deg,#2c303d 0 54%,#d68b45 54% 100%)", blurb: "Sleek black-and-tan coat with perky brows and happy wags." }
    ],
    husky: [
      { id: "classic", name: "Grey & White", swatch: "#5d708e", swatchBg: "linear-gradient(135deg,#5d708e 0 52%,#f4f7fc 52% 100%)", blurb: "Silver-grey and white sled coat with happy tail wags." },
      { id: "copper", name: "Copper Red", swatch: "#b85632", swatchBg: "linear-gradient(135deg,#b85632 0 52%,#f7f3ed 52% 100%)", blurb: "Warm copper-red and cream coat built for snowy trails." },
      { id: "snow", name: "Pure White", swatch: "#eef4fc", swatchBg: "linear-gradient(135deg,#ffffff 0 60%,#dce8f8 60% 100%)", blurb: "Pure snow-white husky fur and icy-blue sled-pup spirit." },
      { id: "silver", name: "Black & Silver", swatch: "#2d3442", swatchBg: "linear-gradient(135deg,#252b38 0 52%,#c9d2e0 52% 100%)", blurb: "Bold black-and-silver sled coat with bright snowy markings." }
    ],
    fox: [
      { id: "arctic", name: "Arctic White", swatch: "#edf4fc", swatchBg: "linear-gradient(135deg,#ffffff 0 60%,#d4e6fa 60% 100%)", blurb: "Fluffy snow-white tail and playful arctic hops." },
      { id: "red", name: "Red Fox", swatch: "#d85f28", swatchBg: "linear-gradient(135deg,#e06528 0 58%,#fff6eb 58% 82%,#2b2f3a 82% 100%)", blurb: "Classic russet-red coat, snowy chest, and black-tipped paws." },
      { id: "silver", name: "Silver Fox", swatch: "#5c6678", swatchBg: "linear-gradient(135deg,#5c6678 0 58%,#dce4f0 58% 100%)", blurb: "Shimmering silver-slate coat with a snowy tail tip." },
      { id: "frost", name: "Frost Blue", swatch: "#5fa8eb", swatchBg: "linear-gradient(135deg,#7bc2ff 0 58%,#eef7ff 58% 100%)", blurb: "Cool frost-blue coat and a fluffy snow-white tail." }
    ],
    owl: [
      { id: "snowy", name: "Snowy White", swatch: "#f4f8ff", swatchBg: "radial-gradient(circle at 35% 30%,#ffffff,#dce6f5)", blurb: "Snowy white plumage that flutters softly beside your shoulder." },
      { id: "tawny", name: "Tawny Barn", swatch: "#b57c4a", swatchBg: "linear-gradient(135deg,#b57c4a 0 58%,#f0dfc8 58% 100%)", blurb: "Warm tawny-brown barn feathers and soft golden eyes." },
      { id: "horned", name: "Great Horned", swatch: "#7c5b44", swatchBg: "repeating-linear-gradient(135deg,#7c5b44 0 3px,#523927 3px 6px)", blurb: "Rich woodland-brown feathers and classic tufted ear horns." }
    ],
    bunny: [
      { id: "white", name: "Snow White", swatch: "#f6f8fd", swatchBg: "radial-gradient(circle at 35% 30%,#ffffff,#e2ecfa)", blurb: "Fluffy snow-white fur, tall rosy ears, and bouncy hops." },
      { id: "spotted", name: "Dutch Spotted", swatch: "#3d4657", swatchBg: "linear-gradient(135deg,#3d4657 0 50%,#f7f9fd 50% 100%)", blurb: "Classic Dutch-spotted slate and white fur with bouncy hops." },
      { id: "cinnamon", name: "Cinnamon", swatch: "#c87d4b", swatchBg: "linear-gradient(135deg,#d48854 0 60%,#f8eadc 60% 100%)", blurb: "Warm cinnamon-brown fur, creamy tummy, and happy hops." },
      { id: "grey", name: "Lop Grey", swatch: "#9aa4b2", swatchBg: "linear-gradient(135deg,#9aa4b2 0 60%,#e4eaf2 60% 100%)", blurb: "Soft misty-grey fur, snowy ear tips, and cozy hops." }
    ],
    bear: [
      { id: "polar", name: "Polar White", swatch: "#eef4fc", swatchBg: "radial-gradient(circle at 35% 30%,#ffffff,#d9e8fa)", blurb: "Chunky snowy-white fur, round ears, and a cozy red scarf." },
      { id: "grizzly", name: "Grizzly Brown", swatch: "#8a5634", swatchBg: "linear-gradient(135deg,#8a5634 0 60%,#5e3820 60% 100%)", blurb: "Warm grizzly-brown fur, round cub ears, and a cozy scarf." },
      { id: "panda", name: "Giant Panda", swatch: "#222630", swatchBg: "linear-gradient(135deg,#1f232c 0 48%,#f7f9fd 48% 100%)", blurb: "Playful black-and-white panda markings and a cozy red scarf." }
    ],
    penguin: [
      { id: "classic", name: "Emperor", swatch: "#263854", swatchBg: "linear-gradient(135deg,#263854 0 54%,#f6f9ff 54% 100%)", blurb: "Classic tuxedo coat, rosy cheeks, and a cozy red scarf!" },
      { id: "royal", name: "Royal Blue", swatch: "#2962c8", swatchBg: "linear-gradient(135deg,#2962c8 0 54%,#f6f9ff 54% 100%)", blurb: "Bright royal-blue plumage and playful snow slides!" },
      { id: "rosy", name: "Frost Pink", swatch: "#e26a9b", swatchBg: "linear-gradient(135deg,#e26a9b 0 54%,#fff2f7 54% 100%)", blurb: "Sweet frost-pink coat and happy waddles beside you!" }
    ],
    snowman: [
      { id: "red", name: "Crimson Scarf", swatch: "#d62e3e", swatchBg: "linear-gradient(135deg,#f4f8ff 0 52%,#d62e3e 52% 100%)", blurb: "A tiny bouncy snow buddy wrapped in a crimson scarf!" },
      { id: "blue", name: "Glacier Scarf", swatch: "#2b8ce0", swatchBg: "linear-gradient(135deg,#f4f8ff 0 52%,#2b8ce0 52% 100%)", blurb: "A tiny bouncy snow buddy wearing a cool glacier-blue scarf!" },
      { id: "gold", name: "Golden Scarf", swatch: "#e6a817", swatchBg: "linear-gradient(135deg,#f4f8ff 0 52%,#e6a817 52% 100%)", blurb: "A tiny bouncy snow buddy bundled in a sunny golden scarf!" }
    ]
  };
  function defaultVariant(species) {
    const list = VARIANTS[species];
    return list && list.length ? list[0].id : "default";
  }
  function resolveVariantId(species, variantId) {
    const list = VARIANTS[species];
    if (!list || !list.length) return "default";
    const found = variantId && list.find((v) => v.id === variantId);
    return found ? found.id : list[0].id;
  }
  /** Return the tailored blurb for a species + variant (falls back to catalog blurb). */
  function getBlurb(species, variantId) {
    const list = VARIANTS[species];
    if (list && list.length) {
      const varId = resolveVariantId(species, variantId);
      const found = list.find((v) => v.id === varId);
      if (found && found.blurb) return found.blurb;
    }
    return (BY[species] && BY[species].blurb) || "";
  }

  /* ---------- Geometry & Material Helpers ---------- */
  const petMat = () => E.vmat({ rim: 1.4, fill: 0.25, sparkle: false });
  const geo = (key, make) => E.geo("pet." + key, make);
  const normGender = (g) => (g === "boy" ? "boy" : "girl");
  const genderCollar = (g) => (g === "boy"
    ? { col: 0x2b86e6, hi: 0x62b4ff, tag: 0xf5c842, tagHi: 0xffe885 }
    : { col: 0xee5c9b, hi: 0xff96c6, tag: 0xf5c842, tagHi: 0xffe885 });
  /** Append a horizontal gold collar tag disc centered at (x, y, z). */
  function addGoldTag(P, x, y, z, r, gc) {
    const t = gc || genderCollar("girl");
    P.push({ g: cyl(r || 0.030, r || 0.030, 0.015, 8), c: t.tag, c2: t.tagHi, p: [x, y, z], r: [Math.PI / 2, 0, 0] });
  }
  const sph = (n, m) => new T3.SphereGeometry(1, n || 9, m || 6);
  const cyl = (rt, rb, h, n) => new T3.CylinderGeometry(rt, rb, h, n || 7);
  const cone = (r, h, n) => new T3.ConeGeometry(r, h, n || 7);
  const torus = (r, t, sr, st) => new T3.TorusGeometry(r, t, sr || 5, st || 10);
  const box = (w, h, d) => new T3.BoxGeometry(w, h, d);
  const sstep = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /** Append glossy stylized eyes with optional colored iris and crisp white catchlights. */
  function addEyes(P, x, y, z, r, iris) {
    [-1, 1].forEach((s) => {
      const ex = s * x;
      if (iris) P.push({ g: sph(7, 4), c: iris, c2: 0xdcf4ff, p: [ex, y, z - r * 0.08], s: [r * 1.24, r * 1.28, r * 0.56] });
      const pr = iris ? r * 0.78 : r;
      P.push({ g: sph(7, 4), c: 0x111622, c2: 0x263147, p: [ex, y, z], s: [pr, pr * 1.08, pr * 0.65] });
      P.push({ g: sph(5, 4), c: 0xffffff, p: [ex + r * 0.25, y + r * 0.26, z + pr * 0.56], s: [r * 0.34, r * 0.36, r * 0.20] });
      P.push({ g: sph(4, 3), c: 0xffffff, p: [ex - r * 0.18, y - r * 0.22, z + pr * 0.56], s: [r * 0.15, r * 0.15, r * 0.12] });
    });
  }

  /** Append soft rosy cheeks nestled under the eyes. */
  function addCheeks(P, x, y, z, r, col) {
    [-1, 1].forEach((s) => P.push({ g: sph(6, 4), c: col || 0xff8ca8, c2: 0xffb8ca, p: [s * x, y, z], s: [r * 1.18, r * 0.85, r * 0.58] }));
  }

  /** Append four sturdy paws/legs (front pair and slightly wider back pair) for quadrupeds. */
  function addPaws(P, coatCol, pawCol, fz, bz, fx, bx) {
    const leg = (x, z) => {
      P.push({ g: cyl(0.048, 0.042, 0.14, 6), c: coatCol, c2: pawCol, ao: 0.25, p: [x, 0.10, z] });
      P.push({ g: sph(6, 4), c: 0xd8e4f5, c2: pawCol, p: [x, 0.042, z + 0.025], s: [0.056, 0.038, 0.068] });
    };
    [-1, 1].forEach((s) => { leg(s * fx, fz); leg(s * bx, bz); });
  }

  /** Append two pointed ears with soft inner-ear triangles. */
  function addEars(P, x, y, z, rx, rz, outLo, outHi, inLo, inHi, sc) {
    const k = sc || 1;
    [-1, 1].forEach((s) => {
      P.push({ g: cone(0.085 * k, 0.19 * k, 7), c: outLo, c2: outHi, p: [s * x, y, z], r: [rx, s * 0.14, -s * rz] });
      P.push({ g: cone(0.050 * k, 0.125 * k, 6), c: inLo, c2: inHi, p: [s * x * 0.99, y - 0.01 * k, z + 0.026 * k], r: [rx + 0.08, s * 0.14, -s * rz] });
    });
  }

  /* ---------- Species Builders & Animations ---------- */
  const cTmp = new T3.Color();

  /** Shared quadruped/bouncy gait & emote animator driven by per-species motion parameters. */
  function quadAnim(pet, dt, move, spd, following, rm, cfg) {
    const ph = pet.phase, rawHop = Math.abs(Math.sin(ph)), hop = cfg.hopPow ? Math.pow(rawHop, cfg.hopPow) : rawHop;
    const bound = Math.sin(ph);
    let y = hop * cfg.hopH * move * rm;
    let rx = -bound * cfg.pitch * move * rm;
    let ry = 0;
    let rz = Math.sin(ph * 0.5) * cfg.roll * move * rm;
    let sq = 1 + (hop - 0.42) * cfg.sq * move + Math.sin(pet.t * 2.4) * 0.016 * (1 - move);
    let pry = Math.sin(pet.t * (cfg.wagFreq + move * 6.0)) * (cfg.wagIdle + cfg.wagMove * move);
    let prx = cfg.tailRx + Math.sin(ph) * 0.16 * move;
    let prz = pry * cfg.tailRoll;

    if (!following && pet.idlePulse > 0) {
      const p = Math.sin(pet.idlePulse * Math.PI);
      y += p * cfg.idleHop * rm;
      sq = 1 + p * 0.10;
      pry = Math.sin(pet.idlePulse * Math.PI * 7) * (cfg.wagIdle + 0.34);
    }
    const sc = pet.reactAnim;
    if (sc) {
      const k = sc.k, b = sc.bump, env = sc.env;
      if (sc.kind === "hop") {
        const j = b(0.1, 0.48) + b(0.52, 0.9) * 0.72;
        y += j * 0.38 * rm;
        sq = 1 - 0.16 * b(0, 0.12) + 0.14 * j - 0.12 * b(0.88, 1);
        rx -= b(0.15, 0.65) * 0.22;
        pry = Math.sin(k * Math.PI * 9) * 0.65;
      } else if (sc.kind === "spin") {
        ry = k * k * (3 - 2 * k) * TAU;
        y += b(0.08, 0.9) * 0.26 * rm;
        pry = Math.sin(k * Math.PI * 7) * 0.58;
      } else if (sc.kind === "flap") {
        y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.14 * rm;
        pry = Math.sin(k * Math.PI * 10) * 0.7;
        rz += Math.sin(k * Math.PI * 4) * 0.12 * env;
      } else if (sc.kind === "sit") {
        y = -0.05 * env;
        sq = 1 - 0.10 * env;
        rx = -0.18 * env;
        rz += Math.sin(k * Math.PI * 4) * 0.1 * env;
        pry = Math.sin(k * Math.PI * 7) * 0.5;
      } else if (sc.kind === "tilt") {
        rz += 0.26 * env;
        rx += 0.08 * env;
        pry *= 0.45;
      }
    }
    pet.applyTransform(y, sq, rx, ry, rz, prx, pry, prz, 1);
  }

  /** Where a flying pet hovers: beside its kid's shoulder, whatever size the kid is (pets only ever follow the player's own kid). */
  const hoverAt = (pet, spec) => { const k = pet.kid || (SD.App && SD.App.kid); return k && k._shY ? k._shY + 0.1 - spec.pivot[1] : spec.hoverY; };

  const SPECS = {
    penguin: {
      flying: false, sideOff: 0.92, backOff: 0.72, pivot: [0, 0.37, 0], shadow: 0.96, view: [0.36, 0.16, 1.08],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          classic: { coat: 0x263854, coatHi: 0x3b537a, tail: 0x202f47, scar: 0xe03546, scarHi: 0xff6b78, cheek: 0xff8ca8 },
          royal:   { coat: 0x2255b8, coatHi: 0x4a82eb, tail: 0x1a4291, scar: 0xe8a820, scarHi: 0xffdc66, cheek: 0xffaa44 },
          rosy:    { coat: 0xc94f82, coatHi: 0xf08ab5, tail: 0xa63c68, scar: 0x38bfa0, scarHi: 0x7ef0d6, cheek: 0xff9ec2 }
        }[variant] || { coat: 0x263854, coatHi: 0x3b537a, tail: 0x202f47, scar: 0xe03546, scarHi: 0xff6b78, cheek: 0xff8ca8 };
        const P = [], navy = pal.coat, navyHi = pal.coatHi, white = 0xf6f9ff, scar = pal.scar, scarHi = pal.scarHi;
        P.push({
          g: sph(10, 7), p: [0, 0.28, 0], s: [0.255, 0.285, 0.235],
          f: (c, lx, ly, lz) => {
            const b = lz > 0.1 ? (1 - sstep(0.65, 1.0, Math.hypot(lx / 0.72, (ly + 0.06) / 0.86))) * sstep(0.1, 0.35, lz) : 0;
            c.set(navy).lerp(cTmp.set(navyHi), U.clamp(ly * 0.5 + 0.4, 0, 1));
            c.lerp(cTmp.set(white), b);
          }
        });
        P.push({
          g: sph(10, 7), p: [0, 0.575, 0.03], s: [0.215, 0.195, 0.205],
          f: (c, lx, ly, lz) => {
            const dL = Math.hypot((lx - 0.34) / 0.54, (ly - 0.04) / 0.62);
            const dR = Math.hypot((lx + 0.34) / 0.54, (ly - 0.04) / 0.62);
            const dC = Math.hypot(lx / 0.54, (ly + 0.32) / 0.64);
            const m = lz > 0.08 ? sstep(0.08, 0.35, lz) * (1 - sstep(0.78, 1.05, Math.min(dL, dR, dC))) : 0;
            c.set(navy).lerp(cTmp.set(navyHi), U.clamp(ly * 0.5 + 0.5, 0, 1));
            c.lerp(cTmp.set(white), m);
          }
        });
        P.push({ g: cone(0.075, 0.14, 7), c: pal.tail, c2: navy, p: [0, 0.13, -0.21], r: [-1.15, 0, 0] });
        [-1, 1].forEach((s) => P.push({ g: sph(7, 5), c: 0xe87b1a, c2: 0xffb340, p: [s * 0.105, 0.03, 0.09], r: [0, s * 0.24, 0], s: [0.08, 0.03, 0.112] }));
        P.push({ g: cone(0.052, 0.11, 7), c: 0xf2821c, c2: 0xffbe47, p: [0, 0.535, 0.255], r: [1.62, 0, 0], s: [1.15, 1, 0.72] });
        P.push({ g: torus(0.185, 0.04, 6, 12), c: scar, c2: scarHi, p: [0, 0.43, 0.02], r: [Math.PI / 2 + 0.06, 0, 0] });
        P.push({ g: torus(0.192, 0.020, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.452, 0.02], r: [Math.PI / 2 + 0.06, 0, 0] });
        P.push({ g: sph(7, 5), c: gc.col, c2: gc.hi, p: [0.125, 0.42, 0.145], s: [0.052, 0.045, 0.042] });
        addGoldTag(P, 0, 0.375, 0.205, 0.028, gc);
        addEyes(P, 0.087, 0.598, 0.213, 0.04);
        addCheeks(P, 0.138, 0.528, 0.178, 0.034, pal.cheek);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          classic: { wLo: 0x22334d, wHi: 0x425b85, scar: 0xe03546, scarHi: 0xff6b78 },
          royal:   { wLo: 0x1d489c, wHi: 0x4a82eb, scar: 0xe8a820, scarHi: 0xffdc66 },
          rosy:    { wLo: 0xb04070, wHi: 0xf08ab5, scar: 0x38bfa0, scarHi: 0x7ef0d6 }
        }[variant] || { wLo: 0x22334d, wHi: 0x425b85, scar: 0xe03546, scarHi: 0xff6b78 };
        const P = [];
        [-1, 1].forEach((s) => P.push({ g: sph(8, 5), c: pal.wLo, c2: pal.wHi, p: [s * 0.255, -0.095, 0.01], r: [0.1, 0, -s * 0.36], s: [0.055, 0.155, 0.092] }));
        P.push({ g: box(0.075, 0.14, 0.032), c: pal.scar, c2: pal.scarHi, p: [0.13, -0.06, 0.12], r: [-0.28, 0.2, 0.18] });
        P.push({ g: box(0.078, 0.042, 0.036), c: gc.col, c2: gc.hi, p: [0.135, -0.095, 0.132], r: [-0.28, 0.2, 0.18] });
        return E.merge(P);
      },
      anim(pet, dt, move, spd, following, rm) {
        const ph = pet.phase, sc = pet.reactAnim;
        const slideTarget = following && spd > 5.8 ? 1 : 0;
        pet.extra += (slideTarget - pet.extra) * Math.min(1, dt * 6);
        const sl = pet.extra;
        const waddle = move * (1 - sl), stepBounce = Math.abs(Math.sin(ph)) * 0.065 * waddle;
        let y = stepBounce * (1 - sl) + sl * 0.19;
        let rx = sl * 0.96, rz = Math.sin(ph) * 0.16 * waddle * rm, ry = 0, sq = 1 + Math.sin(pet.t * 2.4) * 0.015 * (1 - move);
        let flap = 0.92 + Math.sin(pet.t * 2.4) * 0.06, prx = sl * 0.55, pry = Math.sin(ph) * 0.34 * waddle * rm, prz = -rz * 0.7;

        if (!following && pet.idlePulse > 0) {
          const p = Math.sin(pet.idlePulse * Math.PI);
          y += p * 0.08 * rm; flap = 0.45 + 0.65 * Math.abs(Math.sin(pet.idlePulse * Math.PI * 3)); prx -= p * 0.45;
        }
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop") {
            const j = b(0.1, 0.5) + b(0.54, 0.88) * 0.65;
            y += j * 0.34 * rm; sq = 1 - 0.16 * b(0, 0.12) + 0.12 * j - 0.12 * b(0.86, 1);
            flap = 0.32 + 0.85 * Math.abs(Math.sin(k * Math.PI * 5)); prx -= 0.5 * env;
          } else if (sc.kind === "spin") {
            const e = k * k * (3 - 2 * k);
            ry = e * TAU; y += b(0.08, 0.9) * 0.24 * rm; flap = 0.35 + 0.75 * Math.abs(Math.sin(k * Math.PI * 4)); prx -= 0.4 * env;
          } else if (sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.12 * rm;
            flap = 0.28 + 0.85 * Math.abs(Math.sin(k * Math.PI * 6)); prx -= 0.6 * env; rz += Math.sin(k * Math.PI * 4) * 0.12 * env;
          } else if (sc.kind === "sit") {
            rx = Math.max(rx, 0.92 * env); y = 0.19 * env + y * (1 - env); rz += Math.sin(k * Math.PI * 6) * 0.18 * env; prx = 0.55 * env;
          } else if (sc.kind === "tilt") {
            rz += 0.22 * env; rx -= 0.08 * env;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, pry, prz, flap);
      }
    },

    fox: {
      flying: false, sideOff: 0.94, backOff: 0.76, pivot: [0, 0.25, -0.25], shadow: 0.98, view: [0.54, 0.18, 1.04],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          arctic: { furLo: 0xe3ecf9, furHi: 0xffffff, chest: 0xeef4fd, paw: 0xdbe6f6, earLo: 0xe3ecf9, earHi: 0xffffff, earIn: 0xf4a4b6, scar: 0x378ce6, scarHi: 0x74bcff },
          red:    { furLo: 0xc94f1c, furHi: 0xef8542, chest: 0xf7f9ff, paw: 0x2b2e3a, earLo: 0x303340, earHi: 0xc94f1c, earIn: 0xf2d4c2, scar: 0x2e8f58, scarHi: 0x54c280 },
          silver: { furLo: 0x3f4756, furHi: 0x7a879e, chest: 0xf2f6fc, paw: 0x262a34, earLo: 0x2c3240, earHi: 0x6b7890, earIn: 0xe8b2be, scar: 0xd62e3e, scarHi: 0xff6674 },
          frost:  { furLo: 0x468fd6, furHi: 0x88c7ff, chest: 0xf5f9ff, paw: 0xcfe4fa, earLo: 0x468fd6, earHi: 0x9ed4ff, earIn: 0xf4b2c6, scar: 0x7c52e0, scarHi: 0xb08fff }
        }[variant] || { furLo: 0xe3ecf9, furHi: 0xffffff, chest: 0xeef4fd, paw: 0xdbe6f6, earLo: 0xe3ecf9, earHi: 0xffffff, earIn: 0xf4a4b6, scar: 0x378ce6, scarHi: 0x74bcff };
        const P = [], furLo = pal.furLo, furHi = pal.furHi, chest = pal.chest;
        P.push({
          g: sph(10, 7), p: [0, 0.25, -0.02], r: [-0.1, 0, 0], s: [0.195, 0.185, 0.275],
          f: (c, lx, ly, lz) => {
            const bel = ly < -0.1 || lz > 0.45 ? sstep(-0.22, 0.28, -ly + lz * 0.35) : 0;
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.45, 0, 1)).lerp(cTmp.set(chest), bel * 0.9);
          }
        });
        P.push({ g: sph(8, 5), c: chest, c2: 0xffffff, p: [0, 0.31, 0.14], s: [0.17, 0.16, 0.14] });
        addPaws(P, pal.paw, chest, 0.14, -0.17, 0.105, 0.115);
        P.push({ g: torus(0.142, 0.034, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.395, 0.14], r: [Math.PI / 2 + 0.3, 0, 0] });
        P.push({ g: cone(0.08, 0.12, 5), c: pal.scar, c2: pal.scarHi, p: [0, 0.325, 0.25], r: [Math.PI - 0.18, 0, 0], s: [1.1, 1, 0.35] });
        addGoldTag(P, 0, 0.345, 0.285, 0.028, gc);
        P.push({
          g: sph(10, 7), p: [0, 0.55, 0.17], s: [0.21, 0.18, 0.19],
          f: (c, lx, ly, lz) => {
            const chk = lz > 0.15 && ly < 0.05 ? sstep(-0.05, 0.4, -ly + lz * 0.4) : 0;
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.48, 0, 1)).lerp(cTmp.set(chest), chk * 0.92);
          }
        });
        [-1, 1].forEach((s) => P.push({ g: sph(6, 4), c: chest, c2: 0xffffff, p: [s * 0.165, 0.505, 0.16], s: [0.09, 0.072, 0.088] }));
        P.push({ g: sph(8, 5), c: chest, c2: 0xffffff, p: [0, 0.495, 0.335], s: [0.082, 0.062, 0.12] });
        P.push({ g: sph(6, 4), c: 0x161b26, c2: 0x3b455c, p: [0, 0.515, 0.445], s: [0.034, 0.026, 0.028] });
        addEars(P, 0.122, 0.735, 0.145, -0.06, 0.22, pal.earLo, pal.earHi, pal.earIn, 0xffd8e2, 1.0);
        addEyes(P, 0.09, 0.575, 0.336, 0.038);
        addCheeks(P, 0.142, 0.512, 0.295, 0.032, 0xff94ae);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant) {
        const pal = {
          arctic: { lo: 0xdbe6f6, hi: 0xffffff, tip: 0xf5f9ff },
          red:    { lo: 0xc94f1c, hi: 0xef8542, tip: 0xf8fbff },
          silver: { lo: 0x3f4756, hi: 0x7a879e, tip: 0xf5f9ff },
          frost:  { lo: 0x468fd6, hi: 0x88c7ff, tip: 0xf5f9ff }
        }[variant] || { lo: 0xdbe6f6, hi: 0xffffff, tip: 0xf5f9ff };
        return E.merge([
          { g: sph(10, 7), c: pal.lo, c2: pal.hi, p: [0, 0.075, -0.14], r: [0.52, 0, 0], s: [0.112, 0.112, 0.215] },
          { g: sph(8, 6), c: pal.tip, c2: 0xffffff, p: [0, 0.18, -0.28], s: [0.102, 0.102, 0.125] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        const ph = pet.phase, hop = Math.abs(Math.sin(ph)), bound = Math.sin(ph);
        let y = hop * 0.14 * move * rm, rx = -bound * 0.18 * move * rm, ry = 0, rz = Math.sin(ph * 0.5) * 0.05 * move * rm;
        let sq = 1 + (hop - 0.45) * 0.14 * move + Math.sin(pet.t * 2.2) * 0.015 * (1 - move);
        let pry = Math.sin(pet.t * (3.8 + move * 5.2)) * (0.28 + 0.18 * move), prx = Math.sin(ph) * 0.22 * move - 0.12 * (1 - move), prz = pry * 0.25;

        if (!following && pet.idlePulse > 0) {
          const p = Math.sin(pet.idlePulse * Math.PI);
          y += p * 0.12 * rm; pry = Math.sin(pet.idlePulse * Math.PI * 6) * 0.55;
        }
        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop") {
            const j = b(0.1, 0.48) + b(0.52, 0.9) * 0.72;
            y += j * 0.40 * rm; sq = 1 - 0.16 * b(0, 0.12) + 0.14 * j - 0.12 * b(0.88, 1); rx -= b(0.15, 0.65) * 0.25; pry = Math.sin(k * Math.PI * 8) * 0.6;
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.28 * rm; pry = Math.sin(k * Math.PI * 6) * 0.55;
          } else if (sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.14 * rm; pry = Math.sin(k * Math.PI * 10) * 0.68; rz += Math.sin(k * Math.PI * 4) * 0.12 * env;
          } else if (sc.kind === "sit") {
            y = -0.05 * env; sq = 1 - 0.10 * env; rx = -0.18 * env; rz += Math.sin(k * Math.PI * 4) * 0.12 * env; pry = Math.sin(k * Math.PI * 6) * 0.45;
          } else if (sc.kind === "tilt") {
            rz += 0.26 * env; rx += 0.10 * env; pry *= 0.4;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, pry, prz, 1);
      }
    },

    owl: {
      flying: true, hoverY: 1.12, rugY: 0.15, sideOff: 0.74, backOff: 0.36, pivot: [0, 0.35, -0.02], shadow: 0.88, view: [0.40, 0.14, 1.02],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          snowy:  { base: 0xd7e3f5, hi: 0xf8fbff, face: 0xf8fbff, fleck: 0x9ab0cf, tail: 0xb7c9e2, iris: 0xffb324, tuft: 0xd9e6f7, tuftS: [0.09, 0.042, 0.048] },
          tawny:  { base: 0x9e6334, hi: 0xd49a66, face: 0xfbf0df, fleck: 0x5c361d, tail: 0x7d4c26, iris: 0x3b2314, tuft: 0xc28a58, tuftS: [0.092, 0.044, 0.048] },
          horned: { base: 0x6b4b36, hi: 0xa37e60, face: 0xe8d5bc, fleck: 0x3b281c, tail: 0x543a28, iris: 0xffaa1d, tuft: 0x4f3524, tuftS: [0.10, 0.072, 0.052] }
        }[variant] || { base: 0xd7e3f5, hi: 0xf8fbff, face: 0xf8fbff, fleck: 0x9ab0cf, tail: 0xb7c9e2, iris: 0xffb324, tuft: 0xd9e6f7, tuftS: [0.09, 0.042, 0.048] };
        const P = [], snow = pal.hi, fleck = pal.fleck, gold = 0xf29f24, goldHi = 0xffca57;
        P.push({
          g: sph(10, 7), p: [0, 0.29, 0], s: [0.22, 0.24, 0.2],
          f: (c, lx, ly, lz) => {
            const spot = ((Math.sin(lx * 13 + ly * 11) * Math.cos(ly * 14 - lz * 9)) > 0.22) ? 0.68 : 0;
            const chest = lz > 0.25 ? sstep(0.25, 0.65, lz) : 0;
            c.set(pal.base).lerp(cTmp.set(snow), U.clamp(ly * 0.5 + 0.55, 0, 1)).lerp(cTmp.set(pal.face), chest * 0.72).lerp(cTmp.set(fleck), spot * 0.65);
          }
        });
        P.push({ g: cone(0.105, 0.18, 7), c: pal.tail, c2: snow, p: [0, 0.125, -0.175], r: [-1.1, 0, 0], s: [1.1, 1, 0.34] });
        P.push({
          g: sph(10, 7), p: [0, 0.555, 0.02], s: [0.225, 0.195, 0.195],
          f: (c, lx, ly, lz) => {
            const crown = ly > 0.35 && lz < 0.45 && Math.sin(lx * 14 + lz * 12) > 0.15 ? 0.45 : 0;
            const disc = lz > 0.35 ? sstep(0.35, 0.68, lz) : 0;
            c.set(pal.base).lerp(cTmp.set(snow), U.clamp(ly * 0.5 + 0.6, 0, 1)).lerp(cTmp.set(pal.face), disc * 0.85).lerp(cTmp.set(fleck), crown);
          }
        });
        P.push({ g: torus(0.172, 0.026, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.425, 0.015], r: [Math.PI / 2 + 0.08, 0, 0] });
        addGoldTag(P, 0, 0.375, 0.196, 0.028, gc);
        [-1, 1].forEach((s) => {
          P.push({ g: sph(7, 4), c: pal.tuft, c2: snow, p: [s * 0.115, 0.695, 0.145], r: [0, 0, -s * 0.42], s: pal.tuftS });
          P.push({ g: sph(6, 4), c: gc.col, c2: gc.hi, p: [s * 0.095, 0.725, 0.12], r: [0, 0, -s * 0.35], s: [0.055, 0.022, 0.032] });
          P.push({ g: sph(6, 4), c: gold, c2: goldHi, p: [s * 0.08, 0.052, 0.06], s: [0.048, 0.032, 0.064] });
        });
        P.push({ g: cone(0.042, 0.088, 6), c: 0xe68b19, c2: 0xffbf42, p: [0, 0.522, 0.225], r: [1.9, 0, 0] });
        addEyes(P, 0.091, 0.571, 0.198, 0.042, pal.iris);
        return E.merge(P);
      },
      part(variant) {
        const pal = {
          snowy:  { w1: 0xc5d5eb, w2: 0xf8fbff, t1: 0x93a8c7, t2: 0xd5e2f5 },
          tawny:  { w1: 0x8c562c, w2: 0xd49a66, t1: 0x61391c, t2: 0xb57c4a },
          horned: { w1: 0x5c3e2b, w2: 0xa37e60, t1: 0x3d281b, t2: 0x7c5b44 }
        }[variant] || { w1: 0xc5d5eb, w2: 0xf8fbff, t1: 0x93a8c7, t2: 0xd5e2f5 };
        const P = [];
        [-1, 1].forEach((s) => {
          P.push({ g: sph(9, 6), c: pal.w1, c2: pal.w2, p: [s * 0.27, 0.08, -0.02], r: [0.1, 0, s * 0.45], s: [0.18, 0.034, 0.128] });
          P.push({ g: sph(7, 5), c: pal.t1, c2: pal.t2, p: [s * 0.40, 0.145, -0.04], r: [0.12, 0, s * 0.48], s: [0.095, 0.025, 0.082] });
        });
        return E.merge(P);
      },
      anim(pet, dt, move, spd, following, rm) {
        const wFreq = following ? (move > 0.1 ? 13.5 : 8.5) : 7.5;
        const wb = Math.sin(pet.t * wFreq);
        const baseY = following ? hoverAt(pet, SPECS.owl) : SPECS.owl.rugY;
        let y = baseY + Math.sin(pet.t * 3.1) * 0.075 * rm - wb * 0.025 * rm;
        let rx = 0.14 * move, ry = Math.sin(pet.t * 0.9) * 0.22 * (1 - move), rz = Math.sin(pet.t * 1.4) * 0.10 * (1 - move);
        let sq = 1 + wb * 0.025, flap = 0.24 + 0.92 * (0.5 + 0.5 * wb), prx = Math.cos(pet.t * wFreq) * 0.26;

        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop" || sc.kind === "flap") {
            const f2 = 0.5 + 0.5 * Math.sin(k * Math.PI * 10);
            y += b(0.08, 0.92) * 0.34 * rm; flap = 0.18 + 1.08 * f2; prx = Math.cos(k * Math.PI * 10) * 0.38;
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.26 * rm; flap = 0.3 + 0.9 * (0.5 + 0.5 * Math.sin(k * Math.PI * 8));
          } else if (sc.kind === "sit") {
            y = (following ? 0.5 : 0.02) * env + baseY * (1 - env); rz += Math.sin(k * Math.PI * 4) * 0.2 * env; flap = 0.35 + 0.45 * (1 - env);
          } else if (sc.kind === "tilt") {
            rz += 0.32 * env; ry += 0.25 * env;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, 0, 0, flap);
      }
    },

    husky: {
      flying: false, sideOff: 0.96, backOff: 0.78, pivot: [0, 0.27, -0.26], shadow: 1.02, view: [0.52, 0.18, 1.04],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          classic: { coat: 0x52637e, coatHi: 0x7084a4, paw: 0x5d708e, col: 0xf2761d, colHi: 0xffac47 },
          copper:  { coat: 0xa84826, coatHi: 0xd9734a, paw: 0xb85632, col: 0x1fa8bd, colHi: 0x6be6f5 },
          snow:    { coat: 0xdbe6f6, coatHi: 0xffffff, paw: 0xe6eef9, col: 0xd62e3e, colHi: 0xff6270 },
          silver:  { coat: 0x232834, coatHi: 0x454f63, paw: 0x2d3442, col: 0xe5a21d, colHi: 0xffe066 }
        }[variant] || { coat: 0x52637e, coatHi: 0x7084a4, paw: 0x5d708e, col: 0xf2761d, colHi: 0xffac47 };
        const P = [], coat = pal.coat, coatHi = pal.coatHi, white = 0xf6f9fe;
        P.push({
          g: sph(10, 7), p: [0, 0.26, -0.02], s: [0.21, 0.195, 0.285],
          f: (c, lx, ly, lz) => {
            const bel = ly < 0.05 || lz > 0.35 ? sstep(-0.15, 0.35, -ly + lz * 0.4) : 0;
            c.set(coat).lerp(cTmp.set(coatHi), U.clamp(ly * 0.5 + 0.4, 0, 1)).lerp(cTmp.set(white), bel);
          }
        });
        P.push({ g: sph(8, 5), c: 0xebf2fc, c2: white, p: [0, 0.31, 0.15], s: [0.175, 0.155, 0.13] });
        addPaws(P, pal.paw, white, 0.14, -0.18, 0.11, 0.12);
        P.push({ g: torus(0.152, 0.036, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.415, 0.14], r: [Math.PI / 2 + 0.26, 0, 0] });
        addGoldTag(P, 0, 0.34, 0.285, 0.035, gc);
        P.push({
          g: sph(10, 7), p: [0, 0.575, 0.16], s: [0.215, 0.195, 0.20],
          f: (c, lx, ly, lz) => {
            const cap = lz < 0.15 || ly > 0.28 || (lz > 0.15 && ly > 0.12 && Math.abs(lx) < 0.18) ? 1 : 0;
            const brow = lz > 0.42 && Math.hypot((Math.abs(lx) - 0.36) / 0.15, (ly - 0.34) / 0.11) < 1 ? 1 : 0;
            c.set(coat).lerp(cTmp.set(coatHi), U.clamp(ly * 0.5 + 0.5, 0, 1));
            c.lerp(cTmp.set(white), U.clamp((1 - cap) + brow, 0, 1));
          }
        });
        P.push({ g: sph(8, 5), c: 0xf2f7ff, c2: white, p: [0, 0.515, 0.335], s: [0.095, 0.072, 0.10] });
        P.push({ g: sph(6, 4), c: 0x161b26, c2: 0x3b455c, p: [0, 0.545, 0.43], s: [0.04, 0.03, 0.03] });
        P.push({ g: sph(5, 4), c: 0xff6b8e, c2: 0xff9cb4, p: [0.02, 0.462, 0.39], r: [0.55, 0, -0.16], s: [0.032, 0.048, 0.016] });
        addEars(P, 0.132, 0.76, 0.13, 0.06, 0.24, coat, coatHi, 0xf29cb0, 0xffccd8, 1.02);
        addEyes(P, 0.089, 0.602, 0.337, 0.039, 0x4fb8ff);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant) {
        const pal = {
          classic: 0x5c6e8a, copper: 0xb85632, snow: 0xdbe6f6, silver: 0x2d3442
        }[variant] || 0x5c6e8a;
        return E.merge([
          { g: sph(8, 6), c: pal, c2: 0xf5f9ff, p: [0, 0.075, -0.075], r: [0.6, 0, 0], s: [0.068, 0.068, 0.115] },
          { g: sph(8, 6), c: 0xe6eef9, c2: 0xffffff, p: [0, 0.175, -0.04], r: [-0.4, 0, 0], s: [0.072, 0.085, 0.095] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        const ph = pet.phase, hop = Math.abs(Math.sin(ph));
        let y = hop * 0.105 * move * rm, rx = Math.sin(ph) * 0.08 * move, ry = 0, rz = Math.sin(ph * 0.5) * 0.07 * move * rm;
        let sq = 1 + (hop - 0.4) * 0.1 * move + Math.sin(pet.t * 2.6) * 0.016 * (1 - move);
        let pry = Math.sin(pet.t * (6.5 + move * 7)) * (0.36 + 0.2 * move), prx = Math.sin(ph) * 0.14 * move, prz = pry * 0.45;

        if (!following && pet.idlePulse > 0) {
          const p = Math.sin(pet.idlePulse * Math.PI);
          y += p * 0.1 * rm; pry = Math.sin(pet.idlePulse * Math.PI * 8) * 0.65;
        }
        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop") {
            const j = b(0.1, 0.48) + b(0.54, 0.9) * 0.7;
            y += j * 0.36 * rm; sq = 1 - 0.15 * b(0, 0.12) + 0.12 * j - 0.11 * b(0.88, 1); pry = Math.sin(k * Math.PI * 10) * 0.72;
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.24 * rm; pry = Math.sin(k * Math.PI * 8) * 0.68;
          } else if (sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.12 * rm; pry = Math.sin(k * Math.PI * 12) * 0.75; rz += Math.sin(k * Math.PI * 4) * 0.12 * env;
          } else if (sc.kind === "sit") {
            y = -0.05 * env; sq = 1 - 0.09 * env; rx = -0.22 * env; rz += Math.sin(k * Math.PI * 4) * 0.1 * env; pry = Math.sin(k * Math.PI * 8) * 0.58;
          } else if (sc.kind === "tilt") {
            rz += 0.28 * env; pry *= 0.5;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, pry, prz, 1);
      }
    },

    snowman: {
      flying: false, sideOff: 0.92, backOff: 0.72, pivot: [0, 0.37, 0], shadow: 0.96, view: [0.36, 0.16, 1.06],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          red:  { sc: 0xd62e3e, scHi: 0xff6270 },
          blue: { sc: 0x267ec9, scHi: 0x64b8ff },
          gold: { sc: 0xd99614, scHi: 0xffd65c }
        }[variant] || { sc: 0xd62e3e, scHi: 0xff6270 };
        const P = [], snowLo = 0xd2e3f8, snowHi = 0xffffff, coal = 0x1a202c, coalHi = 0x3b4459, red = pal.sc, redHi = pal.scHi;
        P.push({ g: sph(10, 7), c: snowLo, c2: snowHi, ao: 0.12, p: [0, 0.205, 0], s: [0.24, 0.205, 0.23] });
        [0.27, 0.18].forEach((by, i) => P.push({ g: sph(5, 4), c: coal, c2: coalHi, p: [0, by, 0.222 + i * 0.008], s: 0.026 }));
        P.push({ g: sph(10, 7), c: snowLo, c2: snowHi, ao: 0.08, p: [0, 0.495, 0.01], s: [0.195, 0.18, 0.19] });
        P.push({ g: torus(0.165, 0.036, 5, 10), c: red, c2: redHi, p: [0, 0.365, 0.01], r: [Math.PI / 2, 0, 0] });
        P.push({ g: torus(0.172, 0.020, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.386, 0.01], r: [Math.PI / 2, 0, 0] });
        P.push({ g: sph(6, 4), c: gc.col, c2: gc.hi, p: [0.12, 0.355, 0.13], s: 0.044 });
        addGoldTag(P, 0, 0.322, 0.195, 0.028, gc);
        P.push({ g: cone(0.034, 0.155, 7), c: 0xf76b1c, c2: 0xffa642, p: [0, 0.495, 0.245], r: [1.54, 0, 0] });
        addEyes(P, 0.071, 0.54, 0.182, 0.029);
        addCheeks(P, 0.118, 0.485, 0.16, 0.03);
        for (let i = -2; i <= 2; i++) {
          const az = i * 0.17, el = -0.34 + 0.07 * (i * i) / 4;
          P.push({ g: sph(4, 3), c: coal, p: [0.195 * Math.cos(el) * Math.sin(az), 0.495 + 0.18 * Math.sin(el), 0.01 + 0.19 * Math.cos(el) * Math.cos(az)], s: 0.013 });
        }
        // jaunty tilted mini top hat
        const ht = new T3.Matrix4().compose(new T3.Vector3(0.02, 0.65, 0), new T3.Quaternion().setFromEuler(new T3.Euler(0.06, 0, -0.14)), new T3.Vector3(1, 1, 1));
        const hatPart = (g, c, c2, py) => ({ g, c, c2, m: ht.clone().multiply(new T3.Matrix4().makeTranslation(0, py, 0)) });
        P.push(hatPart(cyl(0.195, 0.195, 0.026, 10), 0x222836, 0x384156, 0));
        P.push(hatPart(cyl(0.136, 0.136, 0.042, 10), gc.col, gc.hi, 0.032));
        P.push(hatPart(cyl(0.126, 0.132, 0.145, 10), 0x242a38, 0x424c63, 0.095));
        P.push({ g: sph(5, 4), c: 0xffd23f, m: ht.clone().multiply(new T3.Matrix4().makeTranslation(0.11, 0.038, 0.1)).multiply(new T3.Matrix4().makeScale(0.026, 0.026, 0.026)) });
        return E.merge(P, { groundAo: { h: 0.18, s: 0.38 } });
      },
      part(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          red:  { sc: 0xd62e3e, scHi: 0xff6270 },
          blue: { sc: 0x267ec9, scHi: 0x64b8ff },
          gold: { sc: 0xd99614, scHi: 0xffd65c }
        }[variant] || { sc: 0xd62e3e, scHi: 0xff6270 };
        const P = [], bark = 0x6b4528, barkHi = 0x8c5c38;
        [-1, 1].forEach((s) => {
          P.push({ g: cyl(0.014, 0.018, 0.22, 6), c: bark, c2: barkHi, p: [s * 0.25, 0.06, 0.02], r: [0.1, 0, -s * 0.92] });
          P.push({ g: cyl(0.009, 0.012, 0.075, 5), c: bark, c2: barkHi, p: [s * 0.34, 0.125, 0.03], r: [0.1, 0, -s * 0.35] });
          P.push({ g: sph(6, 4), c: gc.col, c2: gc.hi, p: [s * 0.34, 0.13, 0.032], s: [0.044, 0.042, 0.044] });
        });
        P.push({ g: box(0.075, 0.14, 0.03), c: pal.sc, c2: pal.scHi, p: [0.125, -0.06, 0.125], r: [-0.25, 0.2, 0.15] });
        P.push({ g: box(0.078, 0.038, 0.034), c: gc.col, c2: gc.hi, p: [0.128, -0.095, 0.136], r: [-0.25, 0.2, 0.15] });
        return E.merge(P);
      },
      anim(pet, dt, move, spd, following, rm) {
        const ph = pet.phase, hop = Math.abs(Math.sin(ph));
        let y = hop * 0.16 * move * rm, rx = Math.sin(ph) * 0.08 * move, ry = 0, rz = Math.sin(ph * 0.5) * 0.11 * move * rm;
        let sq = 1 + (hop - 0.42) * 0.22 * move + Math.sin(pet.t * 2.8) * 0.025 * (1 - move);
        let prz = Math.sin(pet.t * 4.5 + move * 4) * (0.14 + 0.16 * move), prx = Math.cos(ph) * 0.22 * move;

        if (!following && pet.idlePulse > 0) {
          const p = Math.sin(pet.idlePulse * Math.PI);
          y += p * 0.14 * rm; sq = 1 + p * 0.15; prz = Math.sin(pet.idlePulse * Math.PI * 4) * 0.34;
        }
        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop") {
            const j = b(0.1, 0.5) + b(0.55, 0.9) * 0.72;
            y += j * 0.42 * rm; sq = 1 - 0.22 * b(0, 0.12) + 0.2 * j - 0.16 * b(0.88, 1); prz = Math.sin(k * Math.PI * 6) * 0.4;
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.30 * rm; prz = Math.sin(k * Math.PI * 6) * 0.36;
          } else if (sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.16 * rm; prz = Math.sin(k * Math.PI * 8) * 0.44;
          } else if (sc.kind === "sit") {
            sq = 1 - 0.18 * env; rz += Math.sin(k * Math.PI * 6) * 0.16 * env;
          } else if (sc.kind === "tilt") {
            rz += 0.24 * env;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, 0, prz, 1);
      }
    },

    cardinal: {
      flying: true, hoverY: 1.24, rugY: 0.20, sideOff: 0.72, backOff: 0.34, pivot: [0, 0.27, -0.01], shadow: 0.84, view: [0.44, 0.16, 1.02],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const P = [], dark = 0x1c1e26;
        if (variant === "parrot") {
          const scarlet = 0xe6293a, scarletHi = 0xff6170, green = 0x1aa34a, greenHi = 0x4cd978, gold = 0xf5b81d, cobalt = 0x1c5fd4, cobaltHi = 0x5294ff;
          P.push({
            g: sph(10, 7), ao: 0.14, p: [0, 0.23, -0.01], r: [0.22, 0, 0], s: [0.185, 0.18, 0.205],
            f: (c, lx, ly, lz) => {
              const chest = lz > 0.05 ? sstep(0.05, 0.45, lz) : 0;
              c.set(green).lerp(cTmp.set(greenHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(scarlet), chest * 0.92);
              if (chest > 0.4 && ly > 0.2) c.lerp(cTmp.set(scarletHi), 0.45);
            }
          });
          P.push({ g: cone(0.078, 0.26, 6), c: cobalt, c2: cobaltHi, p: [0, 0.145, -0.25], r: [-1.25, 0, 0], s: [0.92, 1, 0.24] });
          P.push({
            g: sph(10, 7), p: [0, 0.435, 0.05], s: [0.165, 0.155, 0.16],
            f: (c, lx, ly, lz) => {
              const cheek = lz > 0.35 && Math.abs(lx) > 0.3 && ly < 0.25 ? sstep(0.35, 0.58, lz) * sstep(0.3, 0.55, Math.abs(lx)) : 0;
              c.set(scarlet).lerp(cTmp.set(scarletHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(0xfff4e0), cheek * 0.9);
            }
          });
          P.push({ g: cone(0.072, 0.20, 7), c: gold, c2: 0xffe366, p: [0, 0.605, 0.01], r: [-0.42, 0, 0], s: [0.78, 1, 1.1] });
          P.push({ g: cone(0.044, 0.105, 7), c: 0x2d2a32, c2: 0xf0c248, p: [0, 0.413, 0.232], r: [1.68, 0, 0] });
        } else if (variant === "bluejay") {
          const blue = 0x226ec9, blueHi = 0x58a4ff, white = 0xf5f9ff;
          P.push({
            g: sph(10, 7), ao: 0.14, p: [0, 0.23, -0.01], r: [0.22, 0, 0], s: [0.185, 0.18, 0.205],
            f: (c, lx, ly, lz) => {
              const chest = lz > 0.08 ? sstep(0.08, 0.42, lz) : 0;
              const collar = lz > 0.2 && ly > 0.32 && ly < 0.52 ? 0.85 : 0;
              c.set(blue).lerp(cTmp.set(blueHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(white), chest * 0.92).lerp(cTmp.set(dark), collar);
            }
          });
          P.push({ g: cone(0.078, 0.25, 6), c: 0x195299, c2: blueHi, p: [0, 0.145, -0.245], r: [-1.25, 0, 0], s: [0.9, 1, 0.24] });
          P.push({
            g: sph(10, 7), p: [0, 0.435, 0.05], s: [0.165, 0.155, 0.16],
            f: (c, lx, ly, lz) => {
              const face = lz > 0.25 && ly < 0.22 ? sstep(0.25, 0.52, lz) : 0;
              const bar = lz > 0.35 && Math.abs(ly - 0.18) < 0.12 && Math.abs(lx) > 0.25 ? 0.85 : 0;
              c.set(blue).lerp(cTmp.set(blueHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(white), face * 0.92).lerp(cTmp.set(dark), bar);
            }
          });
          P.push({ g: cone(0.072, 0.20, 7), c: blue, c2: blueHi, p: [0, 0.605, 0.01], r: [-0.42, 0, 0], s: [0.78, 1, 1.1] });
          P.push({ g: cone(0.044, 0.10, 7), c: 0x262b36, c2: 0x4c5468, p: [0, 0.413, 0.232], r: [1.58, 0, 0] });
        } else if (variant === "canary") {
          const gold = 0xf2b91d, goldHi = 0xffe670, lemon = 0xfff6cc;
          P.push({
            g: sph(10, 7), ao: 0.12, p: [0, 0.23, -0.01], r: [0.22, 0, 0], s: [0.185, 0.18, 0.205],
            f: (c, lx, ly, lz) => {
              const bel = lz > 0.15 ? sstep(0.15, 0.55, lz) * 0.55 : 0;
              c.set(gold).lerp(cTmp.set(goldHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(lemon), bel);
            }
          });
          P.push({ g: cone(0.078, 0.25, 6), c: 0xd99e14, c2: goldHi, p: [0, 0.145, -0.245], r: [-1.25, 0, 0], s: [0.9, 1, 0.24] });
          P.push({ g: sph(10, 7), c: gold, c2: goldHi, p: [0, 0.435, 0.05], s: [0.165, 0.155, 0.16] });
          P.push({ g: cone(0.068, 0.17, 7), c: gold, c2: 0xfff099, p: [0, 0.595, 0.01], r: [-0.42, 0, 0], s: [0.74, 1, 1.0] });
          P.push({ g: cone(0.044, 0.10, 7), c: 0xf57e2a, c2: 0xffb35c, p: [0, 0.413, 0.232], r: [1.58, 0, 0] });
        } else {
          const red = 0xd92132, redHi = 0xff5260;
          P.push({ g: sph(10, 7), c: 0xb81a29, c2: redHi, ao: 0.14, p: [0, 0.23, -0.01], r: [0.22, 0, 0], s: [0.185, 0.18, 0.205] });
          P.push({ g: cone(0.078, 0.25, 6), c: 0x991622, c2: red, p: [0, 0.145, -0.245], r: [-1.25, 0, 0], s: [0.9, 1, 0.24] });
          P.push({
            g: sph(10, 7), p: [0, 0.435, 0.05], s: [0.165, 0.155, 0.16],
            f: (c, lx, ly, lz) => {
              const mask = lz > 0.42 && ly < 0.26 && Math.abs(lx) < 0.56 ? sstep(0.42, 0.62, lz) * (1 - sstep(0.42, 0.58, Math.abs(lx))) : 0;
              c.set(red).lerp(cTmp.set(redHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(dark), mask);
            }
          });
          P.push({ g: cone(0.072, 0.20, 7), c: red, c2: 0xff6b78, p: [0, 0.605, 0.01], r: [-0.42, 0, 0], s: [0.78, 1, 1.1] });
          P.push({ g: cone(0.044, 0.10, 7), c: 0xf27d16, c2: 0xffb840, p: [0, 0.413, 0.232], r: [1.58, 0, 0] });
        }
        [-1, 1].forEach((s) => P.push({ g: sph(6, 4), c: 0x5c4f47, c2: 0x7d6d63, p: [s * 0.06, 0.045, 0.04], s: [0.032, 0.025, 0.05] }));
        P.push({ g: torus(0.148, 0.022, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.342, 0.03], r: [Math.PI / 2 + 0.16, 0, 0] });
        addGoldTag(P, 0, 0.296, 0.184, 0.024, gc);
        addEyes(P, 0.073, 0.454, 0.189, 0.033);
        return E.merge(P);
      },
      part(variant) {
        const pal = {
          cardinal: { w1: 0xbd1a2a, w2: 0xff5a68, t1: 0x871420, t2: 0xd92132 },
          parrot:   { w1: 0x1aa34a, w2: 0xf5d033, t1: 0x1c5fd4, t2: 0x4cd978 },
          bluejay:  { w1: 0x226ec9, w2: 0x7cb8ff, t1: 0x1d2433, t2: 0xf2f7ff },
          canary:   { w1: 0xe6ac16, w2: 0xffe878, t1: 0xc98f10, t2: 0xffd23f }
        }[variant] || { w1: 0xbd1a2a, w2: 0xff5a68, t1: 0x871420, t2: 0xd92132 };
        const P = [];
        [-1, 1].forEach((s) => {
          P.push({ g: sph(9, 6), c: pal.w1, c2: pal.w2, p: [s * 0.205, 0.055, -0.01], r: [0.14, 0, s * 0.42], s: [0.135, 0.026, 0.10] });
          P.push({ g: sph(7, 5), c: pal.t1, c2: pal.t2, p: [s * 0.305, 0.092, -0.03], r: [0.14, 0, s * 0.45], s: [0.068, 0.02, 0.068] });
        });
        return E.merge(P);
      },
      anim(pet, dt, move, spd, following, rm) {
        const burst = 0.5 + 0.5 * Math.sin(pet.t * 2.2);
        const wFreq = following ? (move > 0.1 ? 18 : 13) : 12;
        const wb = Math.sin(pet.t * wFreq);
        const baseY = following ? hoverAt(pet, SPECS.cardinal) : SPECS.cardinal.rugY;
        let y = baseY + Math.sin(pet.t * 4.2) * 0.07 * rm + burst * 0.035 * rm;
        let rx = 0.16 * move, ry = Math.sin(pet.t * 1.9) * 0.28 * (1 - move), rz = Math.sin(pet.t * 2.7) * 0.12 * (1 - move);
        let sq = 1 + wb * 0.03, flap = 0.2 + 1.05 * (0.5 + 0.5 * wb) * (0.65 + 0.35 * burst), prx = Math.cos(pet.t * wFreq) * 0.28;

        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop" || sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.26 * rm; flap = 0.18 + 1.15 * (0.5 + 0.5 * Math.sin(k * Math.PI * 14));
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.25 * rm; flap = 0.25 + 1.0 * (0.5 + 0.5 * Math.sin(k * Math.PI * 12));
          } else if (sc.kind === "sit") {
            y = (following ? 0.55 : 0.02) * env + baseY * (1 - env); rz += Math.sin(k * Math.PI * 5) * 0.2 * env;
          } else if (sc.kind === "tilt") {
            rz += 0.34 * env; ry += 0.3 * env;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, 0, 0, flap);
      }
    },

    yeti: {
      flying: false, sideOff: 0.98, backOff: 0.78, pivot: [0, 0.41, 0.02], shadow: 1.08, view: [0.36, 0.16, 1.06],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          glacier: { lo: 0x62aee8, hi: 0xa8dbff, hd: 0x72bcf7, hdHi: 0xb5e3ff, crest: 0x8ec9fa, nose: 0x5ca4e6, noseHi: 0x90caf9 },
          snow:    { lo: 0xd9e6f6, hi: 0xfafcff, hd: 0xe3eefb, hdHi: 0xffffff, crest: 0xf0f6ff, nose: 0x7bbef7, noseHi: 0xb5e0ff },
          berry:   { lo: 0x7f55d9, hi: 0xb998ff, hd: 0x8f66e8, hdHi: 0xc8adff, crest: 0xa985f7, nose: 0x6c42c4, noseHi: 0xa480f2 },
          mint:    { lo: 0x34b88d, hi: 0x85efd0, hd: 0x42c99c, hdHi: 0x9ef5db, crest: 0x6ee0ba, nose: 0x2a9e78, noseHi: 0x6cdbbd }
        }[variant] || { lo: 0x62aee8, hi: 0xa8dbff, hd: 0x72bcf7, hdHi: 0xb5e3ff, crest: 0x8ec9fa, nose: 0x5ca4e6, noseHi: 0x90caf9 };
        const P = [], furLo = pal.lo, furHi = pal.hi, snow = 0xf4f8ff;
        P.push({ g: sph(10, 7), c: furLo, c2: furHi, p: [0, 0.33, 0], s: [0.295, 0.305, 0.255] });
        P.push({ g: sph(8, 5), c: 0xe3edf9, c2: snow, p: [0, 0.285, 0.12], s: [0.215, 0.225, 0.155] });
        P.push({ g: sph(10, 7), c: pal.hd, c2: pal.hdHi, p: [0, 0.62, 0.02], s: [0.25, 0.215, 0.225] });
        P.push({ g: sph(8, 5), c: 0xeaf2fe, c2: snow, p: [0, 0.59, 0.12], s: [0.205, 0.17, 0.14] });
        P.push({ g: torus(0.205, 0.028, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.48, 0.015], r: [Math.PI / 2 + 0.06, 0, 0], s: [1.05, 0.94, 1] });
        addGoldTag(P, 0, 0.425, 0.226, 0.032, gc);
        P.push({ g: sph(7, 4), c: pal.crest, c2: snow, p: [0, 0.835, 0.02], s: [0.11, 0.075, 0.095] });
        [-1, 1].forEach((s) => {
          P.push({ g: cone(0.046, 0.105, 6), c: 0xf7dca6, c2: 0xfff8e6, p: [s * 0.14, 0.795, 0.04], r: [0.18, 0, -s * 0.42] });
          P.push({ g: sph(6, 4), c: 0xdce8f8, c2: snow, p: [s * 0.145, 0.052, 0.07], s: [0.102, 0.052, 0.122] });
          P.push({ g: sph(4, 3), c: 0xffffff, p: [s * 0.036, 0.548, 0.264], s: [0.015, 0.018, 0.012] });
        });
        P.push({ g: sph(6, 4), c: pal.nose, c2: pal.noseHi, p: [0, 0.592, 0.258], s: [0.03, 0.022, 0.022] });
        P.push({ g: sph(7, 4), c: 0x3b243e, p: [0, 0.54, 0.25], s: [0.08, 0.026, 0.02] });
        P.push({ g: sph(5, 4), c: 0xff7d99, c2: 0xffadc0, p: [0, 0.528, 0.26], s: [0.042, 0.016, 0.014] });
        addEyes(P, 0.087, 0.63, 0.24, 0.038);
        addCheeks(P, 0.142, 0.568, 0.215, 0.036, 0xff8ca8);
        return E.merge(P, { groundAo: { h: 0.2, s: 0.38 } });
      },
      part(variant) {
        const pal = {
          glacier: { lo: 0x6cb7f5, hi: 0xa8dbff },
          snow:    { lo: 0xd9e6f6, hi: 0xffffff },
          berry:   { lo: 0x875ee0, hi: 0xc2a6ff },
          mint:    { lo: 0x38bf93, hi: 0x8ef2d4 }
        }[variant] || { lo: 0x6cb7f5, hi: 0xa8dbff };
        const P = [];
        [-1, 1].forEach((s) => {
          P.push({ g: sph(8, 6), c: pal.lo, c2: pal.hi, p: [s * 0.285, -0.055, 0.03], r: [0.15, 0, s * 0.44], s: [0.092, 0.155, 0.092] });
          P.push({ g: sph(7, 5), c: 0xe6effa, c2: 0xffffff, p: [s * 0.335, -0.145, 0.06], s: [0.072, 0.068, 0.075] });
        });
        return E.merge(P);
      },
      anim(pet, dt, move, spd, following, rm) {
        const ph = pet.phase, hop = Math.abs(Math.sin(ph));
        let y = hop * 0.135 * move * rm, rx = Math.sin(ph) * 0.07 * move, ry = 0, rz = Math.sin(ph * 0.5) * 0.12 * move * rm;
        let sq = 1 + (hop - 0.45) * 0.16 * move + Math.sin(pet.t * 2.2) * 0.02 * (1 - move);
        let prx = Math.sin(ph) * 0.38 * move, pry = Math.sin(ph) * 0.22 * move, prz = Math.sin(pet.t * 3.2) * 0.12 * (1 - move);

        if (!following && pet.idlePulse > 0) {
          const p = Math.sin(pet.idlePulse * Math.PI);
          y += p * 0.13 * rm; sq = 1 + p * 0.14; prz = Math.sin(pet.idlePulse * Math.PI * 4) * 0.32;
        }
        const sc = pet.reactAnim;
        if (sc) {
          const k = sc.k, b = sc.bump, env = sc.env;
          if (sc.kind === "hop") {
            const j = b(0.1, 0.48) + b(0.55, 0.9) * 0.7;
            y += j * 0.38 * rm; sq = 1 - 0.18 * b(0, 0.12) + 0.16 * j - 0.14 * b(0.88, 1); prx = -0.8 * env; prz = Math.sin(k * Math.PI * 6) * 0.28;
          } else if (sc.kind === "spin") {
            ry = k * k * (3 - 2 * k) * TAU; y += b(0.08, 0.9) * 0.26 * rm; prx = -0.5 * env;
          } else if (sc.kind === "flap") {
            y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.14 * rm; prx = -0.7 * env + Math.sin(k * Math.PI * 8) * 0.35; prz = Math.sin(k * Math.PI * 8) * 0.28;
          } else if (sc.kind === "sit") {
            y = -0.05 * env; sq = 1 - 0.14 * env; rz += Math.sin(k * Math.PI * 5) * 0.14 * env;
          } else if (sc.kind === "tilt") {
            rz += 0.22 * env;
          }
        }
        pet.applyTransform(y, sq, rx, ry, rz, prx, pry, prz, 1);
      }
    },

    cat: {
      flying: false, sideOff: 0.92, backOff: 0.72, pivot: [0, 0.25, -0.22], shadow: 0.92, view: [0.50, 0.18, 1.04],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const P = [];
        const pal = {
          tabby_grey:   { base: 0x7d8694, hi: 0xa4adb9, stripe: 0x3b414e, bel: 0xf4f7fc, earLo: 0x6f7886, earHi: 0x9aa3b2, nose: 0xff85a4, iris: 0x5cc489, col: 0xe35d78, colHi: 0xff8da5 },
          tabby_orange: { base: 0xe87d2e, hi: 0xffaa5c, stripe: 0xb34912, bel: 0xfcf9f2, earLo: 0xd96e22, earHi: 0xffa658, nose: 0xff85a0, iris: 0x6ec968, col: 0x2692c7, colHi: 0x64ccf5 },
          white:        { base: 0xe6edf7, hi: 0xffffff, stripe: null,     bel: 0xffffff, earLo: 0xe6edf7, earHi: 0xffffff, nose: 0xff88a8, iris: 0x58b8f0, col: 0xe35d78, colHi: 0xff8da5 },
          black:        { base: 0x1e222e, hi: 0x383f52, stripe: null,     bel: 0x282d3b, earLo: 0x1a1e28, earHi: 0x343a4c, nose: 0x4b414c, iris: 0x66e37d, col: 0xd63242, colHi: 0xff6b7a },
          calico:       { base: 0xf6f0e4, hi: 0xffffff, stripe: null,     bel: 0xffffff, earLo: 0x2a2e3a, earHi: 0xe87d2e, nose: 0xff88a8, iris: 0x68c47a, col: 0xe35d78, colHi: 0xff8da5 }
        }[variant] || { base: 0x7d8694, hi: 0xa4adb9, stripe: 0x3b414e, bel: 0xf4f7fc, earLo: 0x6f7886, earHi: 0x9aa3b2, nose: 0xff85a4, iris: 0x5cc489, col: 0xe35d78, colHi: 0xff8da5 };
        const isCalico = variant === "calico", cOrg = 0xe87d2e, cBlk = 0x292e3b;
        P.push({
          g: sph(12, 8), p: [0, 0.23, -0.01], r: [-0.06, 0, 0], s: [0.185, 0.175, 0.255],
          f: (c, lx, ly, lz) => {
            c.set(pal.base).lerp(cTmp.set(pal.hi), U.clamp(ly * 0.45 + 0.5, 0, 1));
            const bel = (ly < -0.14 || lz > 0.44) ? sstep(-0.1, 0.35, -ly + lz * 0.35) : 0;
            c.lerp(cTmp.set(pal.bel), bel * (variant === "black" ? 0.55 : 0.88));
            if (pal.stripe && ly > -0.08 && Math.abs(Math.sin(lz * 9.8)) > 0.62) {
              c.lerp(cTmp.set(pal.stripe), sstep(-0.08, 0.35, ly) * 0.78);
            }
            if (isCalico && ly > -0.15) {
              const p1 = Math.hypot((lx - 0.42) / 0.52, (lz - 0.18) / 0.56);
              const p2 = Math.hypot((lx + 0.48) / 0.46, (lz + 0.28) / 0.52);
              const p3 = Math.hypot((lx - 0.12) / 0.45, (lz + 0.58) / 0.45);
              if (p1 < 1) c.lerp(cTmp.set(cOrg), (1 - sstep(0.68, 1, p1)) * 0.92);
              if (p2 < 1) c.lerp(cTmp.set(cBlk), (1 - sstep(0.68, 1, p2)) * 0.92);
              if (p3 < 1) c.lerp(cTmp.set(cOrg), (1 - sstep(0.68, 1, p3)) * 0.88);
            }
          }
        });
        P.push({ g: sph(8, 5), c: pal.bel, c2: 0xffffff, p: [0, 0.29, 0.14], s: [0.15, 0.14, 0.125] });
        addPaws(P, variant === "black" ? pal.base : (variant === "tabby_orange" || isCalico ? pal.bel : pal.base), pal.bel, 0.13, -0.15, 0.095, 0.105);
        P.push({ g: torus(0.132, 0.030, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.375, 0.135], r: [Math.PI / 2 + 0.25, 0, 0] });
        addGoldTag(P, 0, 0.315, 0.268, 0.030, gc);
        P.push({
          g: sph(12, 8), p: [0, 0.525, 0.155], s: [0.205, 0.18, 0.185],
          f: (c, lx, ly, lz) => {
            c.set(pal.base).lerp(cTmp.set(pal.hi), U.clamp(ly * 0.45 + 0.52, 0, 1));
            if (variant === "tabby_orange" || variant === "tabby_grey") {
              const muz = lz > 0.36 && ly < 0.04 ? sstep(0.36, 0.62, lz) * (1 - sstep(-0.1, 0.15, ly)) : 0;
              c.lerp(cTmp.set(pal.bel), muz * 0.88);
            }
            if (pal.stripe && ly > 0.26 && lz > 0.15 && Math.abs(Math.sin(lx * 14)) > 0.68) {
              c.lerp(cTmp.set(pal.stripe), 0.72);
            }
            if (isCalico) {
              const earPatchL = Math.hypot((lx - 0.55) / 0.52, (ly - 0.42) / 0.52);
              const earPatchR = Math.hypot((lx + 0.52) / 0.52, (ly - 0.36) / 0.55);
              if (earPatchL < 1) c.lerp(cTmp.set(cOrg), (1 - sstep(0.65, 1, earPatchL)) * 0.92);
              if (earPatchR < 1) c.lerp(cTmp.set(cBlk), (1 - sstep(0.65, 1, earPatchR)) * 0.92);
            }
          }
        });
        [-1, 1].forEach((s) => P.push({ g: sph(6, 4), c: variant === "black" ? 0x2c3242 : pal.bel, c2: variant === "black" ? 0x3b4254 : 0xffffff, p: [s * 0.045, 0.475, 0.32], s: [0.05, 0.042, 0.055] }));
        P.push({ g: sph(6, 4), c: pal.nose, c2: 0xffbfd0, p: [0, 0.495, 0.362], s: [0.028, 0.022, 0.024] });
        if (isCalico) {
          P.push({ g: cone(0.085 * 0.92, 0.19 * 0.92, 7), c: cOrg, c2: 0xffa658, p: [0.118, 0.70, 0.14], r: [0.02, 0.14, -0.26] });
          P.push({ g: cone(0.050 * 0.92, 0.125 * 0.92, 6), c: 0xffa8be, c2: 0xffd4e0, p: [0.118 * 0.99, 0.691, 0.164], r: [0.10, 0.14, -0.26] });
          P.push({ g: cone(0.085 * 0.92, 0.19 * 0.92, 7), c: cBlk, c2: 0x454c5e, p: [-0.118, 0.70, 0.14], r: [0.02, -0.14, 0.26] });
          P.push({ g: cone(0.050 * 0.92, 0.125 * 0.92, 6), c: 0xffa8be, c2: 0xffd4e0, p: [-0.118 * 0.99, 0.691, 0.164], r: [0.10, -0.14, 0.26] });
        } else {
          addEars(P, 0.118, 0.70, 0.14, 0.02, 0.26, pal.earLo, pal.earHi, 0xffa8be, 0xffd4e0, 0.92);
        }
        addEyes(P, 0.082, 0.548, 0.322, 0.039, pal.iris);
        addCheeks(P, 0.135, 0.49, 0.282, 0.032, variant === "black" ? 0xd96b88 : 0xff94ae);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant) {
        const pal = {
          tabby_grey:   { c1: 0x7d8694, c2: 0x3b414e, tip: 0xa4adb9 },
          tabby_orange: { c1: 0xe87d2e, c2: 0xb34912, tip: 0xfcf9f2 },
          white:        { c1: 0xe6edf7, c2: 0xf4f7fc, tip: 0xffffff },
          black:        { c1: 0x1e222e, c2: 0x2d3342, tip: 0x3b4254 },
          calico:       { c1: 0xf6f0e4, c2: 0xe87d2e, tip: 0x292e3b }
        }[variant] || { c1: 0x7d8694, c2: 0x3b414e, tip: 0xa4adb9 };
        return E.merge([
          { g: sph(8, 6), c: pal.c1, c2: pal.tip, p: [0, 0.08, -0.04], r: [-0.35, 0, 0], s: [0.045, 0.11, 0.045] },
          { g: sph(7, 5), c: pal.c2, c2: pal.c1, p: [0, 0.21, -0.08], r: [0.25, 0, 0], s: [0.042, 0.105, 0.042] },
          { g: sph(7, 5), c: pal.tip, c2: 0xffffff, p: [0, 0.31, -0.02], r: [0.95, 0, 0], s: [0.046, 0.078, 0.046] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        quadAnim(pet, dt, move, spd, following, rm, {
          hopH: 0.11, pitch: 0.12, roll: 0.05, sq: 0.12, wagFreq: 3.4, wagIdle: 0.26, wagMove: 0.18, tailRx: -0.08, tailRoll: 0.35, idleHop: 0.10
        });
      }
    },

    dog: {
      flying: false, sideOff: 0.94, backOff: 0.74, pivot: [0, 0.25, -0.23], shadow: 0.96, view: [0.52, 0.18, 1.04],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          golden:    { coat: 0xd48e37, coatHi: 0xf2b968, cream: 0xfbf1e2, earLo: 0xb87224, earHi: 0xdc9442, col: 0xd62e3e, colHi: 0xff5e6c },
          chocolate: { coat: 0x5c341e, coatHi: 0x8a5436, cream: 0xa6734e, earLo: 0x472614, earHi: 0x6e4228, col: 0x24a3b8, colHi: 0x66e0f2 },
          dalmatian: { coat: 0xe6ecf5, coatHi: 0xffffff, cream: 0xffffff, earLo: 0x222630, earHi: 0x3b4252, col: 0xd62e3e, colHi: 0xff5e6c },
          blacktan:  { coat: 0x232733, coatHi: 0x3d4456, cream: 0xd48844, earLo: 0x1a1e28, earHi: 0x323848, col: 0xd62e3e, colHi: 0xff5e6c }
        }[variant] || { coat: 0xd48e37, coatHi: 0xf2b968, cream: 0xfbf1e2, earLo: 0xb87224, earHi: 0xdc9442, col: 0xd62e3e, colHi: 0xff5e6c };
        const P = [], coat = pal.coat, coatHi = pal.coatHi, cream = pal.cream;
        const isDalm = variant === "dalmatian", isBT = variant === "blacktan", spotCol = 0x1d212b;
        const dalmSpot = (lx, ly, lz, sc) => {
          const v = Math.sin(lx * 6.2 + 0.5) * Math.cos(ly * 6.8 - 0.3) * Math.sin(lz * 6.4 + 1.1);
          const v2 = Math.cos(lx * 5.5 - 1.2) * Math.sin(lz * 5.8 + ly * 4.2);
          return (v > (sc || 0.38) || v2 > (sc || 0.45)) ? 1 : 0;
        };
        P.push({
          g: sph(12, 8), p: [0, 0.245, -0.01], r: [-0.06, 0, 0], s: [0.195, 0.185, 0.265],
          f: (c, lx, ly, lz) => {
            const bel = ly < -0.08 || lz > 0.42 ? sstep(-0.2, 0.3, -ly + lz * 0.35) : 0;
            c.set(coat).lerp(cTmp.set(coatHi), U.clamp(ly * 0.5 + 0.45, 0, 1)).lerp(cTmp.set(cream), bel * (isBT ? 0.9 : 0.82));
            if (isDalm && dalmSpot(lx, ly, lz, 0.34)) c.lerp(cTmp.set(spotCol), 0.92);
          }
        });
        P.push({ g: sph(8, 5), c: cream, c2: isBT ? 0xeaa664 : 0xffffff, p: [0, 0.30, 0.145], s: [0.16, 0.145, 0.12] });
        addPaws(P, isBT ? 0x262a36 : coat, cream, 0.135, -0.165, 0.105, 0.115);
        P.push({ g: torus(0.142, 0.034, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.39, 0.14], r: [Math.PI / 2 + 0.26, 0, 0] });
        addGoldTag(P, 0, 0.325, 0.278, 0.032, gc);
        P.push({
          g: sph(12, 8), p: [0, 0.545, 0.155], s: [0.205, 0.185, 0.19],
          f: (c, lx, ly, lz) => {
            c.set(coat).lerp(cTmp.set(coatHi), U.clamp(ly * 0.5 + 0.48, 0, 1));
            if (isDalm && dalmSpot(lx * 1.1 + 0.4, ly * 1.1, lz, 0.42)) c.lerp(cTmp.set(spotCol), 0.92);
            if (isBT) {
              const brow = lz > 0.42 && Math.hypot((Math.abs(lx) - 0.36) / 0.16, (ly - 0.32) / 0.12) < 1 ? 1 : 0;
              const cheek = lz > 0.28 && ly < 0.02 ? sstep(0.28, 0.55, lz) * (1 - sstep(-0.1, 0.08, ly)) : 0;
              c.lerp(cTmp.set(cream), Math.max(brow, cheek * 0.9));
            }
          }
        });
        P.push({ g: sph(8, 5), c: cream, c2: isBT ? 0xeaa664 : 0xffffff, p: [0, 0.495, 0.32], s: [0.092, 0.068, 0.095] });
        P.push({ g: sph(6, 4), c: 0x1a1d26, c2: 0x3b4254, p: [0, 0.525, 0.41], s: [0.038, 0.028, 0.028] });
        P.push({ g: sph(5, 4), c: 0xff6b8e, c2: 0xff9cb4, p: [0.018, 0.445, 0.375], r: [0.55, 0, -0.15], s: [0.028, 0.044, 0.015] });
        [-1, 1].forEach((s) => {
          P.push({ g: sph(8, 6), c: pal.earLo, c2: pal.earHi, p: [s * 0.205, 0.515, 0.14], r: [0.12, 0, s * 0.32], s: [0.056, 0.135, 0.075] });
        });
        addEyes(P, 0.084, 0.57, 0.325, 0.038);
        addCheeks(P, 0.138, 0.505, 0.285, 0.032, isBT ? 0xe87b74 : 0xff8ea6);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant) {
        const pal = {
          golden:    { c1: 0xd48e37, c2: 0xf2b968, tip: 0xfbf1e2 },
          chocolate: { c1: 0x5c341e, c2: 0x8a5436, tip: 0xa6734e },
          dalmatian: { c1: 0xf2f6fc, c2: 0x1d212b, tip: 0xffffff },
          blacktan:  { c1: 0x232733, c2: 0x3d4456, tip: 0xd48844 }
        }[variant] || { c1: 0xd48e37, c2: 0xf2b968, tip: 0xfbf1e2 };
        return E.merge([
          { g: sph(8, 6), c: pal.c1, c2: pal.c2, p: [0, 0.065, -0.065], r: [0.55, 0, 0], s: [0.055, 0.055, 0.105] },
          { g: sph(7, 5), c: pal.tip, c2: 0xffffff, p: [0, 0.145, -0.11], r: [0.3, 0, 0], s: [0.048, 0.065, 0.075] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        quadAnim(pet, dt, move, spd, following, rm, {
          hopH: 0.11, pitch: 0.10, roll: 0.07, sq: 0.11, wagFreq: 7.2, wagIdle: 0.40, wagMove: 0.22, tailRx: 0.08, tailRoll: 0.48, idleHop: 0.11
        });
      }
    },

    bunny: {
      flying: false, sideOff: 0.90, backOff: 0.72, pivot: [0, 0.21, -0.20], shadow: 0.90, view: [0.44, 0.16, 1.02],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          white:    { furLo: 0xd7e4f7, furHi: 0xfefcf6, bel: 0xf6f8fc, earOut: 0xcfe0f7, earIn: 0xff9eb8, earInHi: 0xffd2df },
          spotted:  { furLo: 0xe8eef7, furHi: 0xffffff, bel: 0xffffff, earOut: 0x333b4a, earIn: 0xf29cb4, earInHi: 0xffcad9 },
          cinnamon: { furLo: 0xb86d3d, furHi: 0xe09a68, bel: 0xfaf0e4, earOut: 0xa86034, earIn: 0xf4a4b6, earInHi: 0xffd2df },
          grey:     { furLo: 0x8791a0, furHi: 0xb5bfcc, bel: 0xf4f7fc, earOut: 0x788291, earIn: 0xf4a4b6, earInHi: 0xffd2df }
        }[variant] || { furLo: 0xd7e4f7, furHi: 0xfefcf6, bel: 0xf6f8fc, earOut: 0xcfe0f7, earIn: 0xff9eb8, earInHi: 0xffd2df };
        const P = [], furLo = pal.furLo, furHi = pal.furHi, dutch = 0x333b4a;
        const isSpotted = variant === "spotted";
        P.push({
          g: sph(12, 8), p: [0, 0.23, -0.01], s: [0.205, 0.195, 0.225],
          f: (c, lx, ly, lz) => {
            const bel = lz > 0.25 && ly < 0.1 ? sstep(0.25, 0.6, lz) : 0;
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.5, 0, 1)).lerp(cTmp.set(pal.bel), bel * 0.8);
            if (isSpotted && lz < -0.05) c.lerp(cTmp.set(dutch), sstep(-0.05, -0.25, lz) * 0.92);
          }
        });
        P.push({ g: sph(8, 5), c: pal.bel, c2: 0xffffff, p: [0, 0.255, 0.115], s: [0.16, 0.145, 0.115] });
        P.push({ g: torus(0.156, 0.026, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.375, 0.055], r: [Math.PI / 2 + 0.18, 0, 0] });
        addGoldTag(P, 0, 0.322, 0.215, 0.028, gc);
        [-1, 1].forEach((s) => {
          P.push({ g: sph(7, 5), c: isSpotted ? 0xf4f7fc : furLo, c2: furHi, p: [s * 0.09, 0.065, 0.14], s: [0.048, 0.048, 0.055] });
          P.push({ g: sph(7, 5), c: isSpotted ? dutch : furLo, c2: isSpotted ? 0x4e586b : furHi, p: [s * 0.12, 0.045, -0.02], s: [0.068, 0.042, 0.115] });
        });
        P.push({
          g: sph(12, 8), p: [0, 0.495, 0.08], s: [0.195, 0.175, 0.18],
          f: (c, lx, ly, lz) => {
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.55, 0, 1));
            if (isSpotted) {
              const eyePatch = lz > 0.15 && Math.abs(lx) > 0.24 && ly > -0.18 ? sstep(0.22, 0.42, Math.abs(lx)) * sstep(0.12, 0.35, lz) : 0;
              c.lerp(cTmp.set(dutch), eyePatch * 0.92);
            }
          }
        });
        [-1, 1].forEach((s) => {
          P.push({ g: sph(8, 6), c: pal.earOut, c2: isSpotted ? 0x4e586b : furHi, p: [s * 0.088, 0.76, 0.055], r: [-0.14, 0, -s * 0.16], s: [0.062, 0.185, 0.042] });
          P.push({ g: sph(6, 4), c: pal.earIn, c2: pal.earInHi, p: [s * 0.088, 0.755, 0.086], r: [-0.14, 0, -s * 0.16], s: [0.036, 0.13, 0.018] });
          P.push({ g: sph(6, 4), c: pal.bel, c2: 0xffffff, p: [s * 0.042, 0.445, 0.238], s: [0.048, 0.04, 0.052] });
        });
        P.push({ g: sph(5, 4), c: 0xff7a9c, c2: 0xffb3c8, p: [0, 0.468, 0.278], s: [0.028, 0.022, 0.024] });
        addEyes(P, 0.082, 0.52, 0.242, 0.038);
        addCheeks(P, 0.132, 0.46, 0.205, 0.034, 0xff94b2);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part(variant) {
        const pal = {
          white:    { c1: 0xdfeaf9, c2: 0xffffff },
          spotted:  { c1: 0x333b4a, c2: 0xffffff },
          cinnamon: { c1: 0xc87d4b, c2: 0xfaf0e4 },
          grey:     { c1: 0x8791a0, c2: 0xf4f7fc }
        }[variant] || { c1: 0xdfeaf9, c2: 0xffffff };
        return E.merge([
          { g: sph(8, 6), c: pal.c1, c2: pal.c2, p: [0, 0.02, -0.03], s: [0.085, 0.082, 0.082] },
          { g: sph(6, 4), c: pal.c2, c2: 0xffffff, p: [0, 0.045, -0.065], s: [0.055, 0.055, 0.055] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        quadAnim(pet, dt, move, spd, following, rm, {
          hopH: 0.22, hopPow: 0.72, pitch: 0.20, roll: 0.04, sq: 0.22, wagFreq: 5.5, wagIdle: 0.16, wagMove: 0.22, tailRx: 0.0, tailRoll: 0.3, idleHop: 0.16
        });
      }
    },

    bear: {
      flying: false, sideOff: 0.98, backOff: 0.76, pivot: [0, 0.26, -0.23], shadow: 1.04, view: [0.46, 0.18, 1.04],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const pal = {
          polar:   { furLo: 0xe1eaf7, furHi: 0xfffcf6, muz: 0xf7f9fd, earOut: 0xe1eaf7, earIn: 0xf0c9d2, sc: 0xd62e3e, scHi: 0xff6270 },
          grizzly: { furLo: 0x78482a, furHi: 0xa86f48, muz: 0xdec09e, earOut: 0x6b3e22, earIn: 0xd9b38c, sc: 0x2d8754, scHi: 0x4eb87a },
          panda:   { furLo: 0xedf2f9, furHi: 0xffffff, muz: 0xffffff, earOut: 0x1c2029, earIn: 0x383f4f, sc: 0x36a35e, scHi: 0x60d188 }
        }[variant] || { furLo: 0xe1eaf7, furHi: 0xfffcf6, muz: 0xf7f9fd, earOut: 0xe1eaf7, earIn: 0xf0c9d2, sc: 0xd62e3e, scHi: 0xff6270 };
        const P = [], furLo = pal.furLo, furHi = pal.furHi, red = pal.sc, redHi = pal.scHi;
        const isPanda = variant === "panda", blk = 0x1c2029, blkHi = 0x343a48;
        P.push({
          g: sph(12, 8), p: [0, 0.275, -0.01], s: [0.255, 0.225, 0.265],
          f: (c, lx, ly, lz) => {
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.45, 0, 1));
            if (isPanda) {
              const band = (lz > 0.08 && lz < 0.62) ? sstep(0.04, 0.22, lz) * (1 - sstep(0.48, 0.68, lz)) : 0;
              c.lerp(cTmp.set(blk), band * 0.94);
            }
          }
        });
        P.push({ g: sph(8, 5), c: isPanda ? blk : pal.muz, c2: isPanda ? blkHi : 0xffffff, p: [0, 0.295, 0.14], s: [0.20, 0.175, 0.14] });
        [-1, 1].forEach((s) => {
          [0.13, -0.16].forEach((z) => {
            const legLo = isPanda ? blk : furLo, legHi = isPanda ? blkHi : furHi;
            P.push({ g: cyl(0.066, 0.058, 0.15, 7), c: legLo, c2: legHi, ao: 0.25, p: [s * 0.135, 0.105, z] });
            P.push({ g: sph(6, 4), c: legLo, c2: legHi, p: [s * 0.135, 0.045, z + 0.025], s: [0.072, 0.045, 0.082] });
          });
        });
        P.push({ g: torus(0.175, 0.042, 6, 12), c: red, c2: redHi, p: [0, 0.425, 0.105], r: [Math.PI / 2 + 0.22, 0, 0] });
        P.push({ g: torus(0.182, 0.020, 5, 12), c: gc.col, c2: gc.hi, p: [0, 0.452, 0.105], r: [Math.PI / 2 + 0.22, 0, 0] });
        P.push({ g: box(0.072, 0.135, 0.032), c: red, c2: redHi, p: [0.10, 0.34, 0.245], r: [-0.26, 0.18, 0.15] });
        P.push({ g: box(0.074, 0.038, 0.036), c: gc.col, c2: gc.hi, p: [0.105, 0.305, 0.255], r: [-0.26, 0.18, 0.15] });
        addGoldTag(P, 0, 0.375, 0.285, 0.035, gc);
        P.push({
          g: sph(12, 8), p: [0, 0.595, 0.115], s: [0.225, 0.20, 0.205],
          f: (c, lx, ly, lz) => {
            c.set(furLo).lerp(cTmp.set(furHi), U.clamp(ly * 0.5 + 0.48, 0, 1));
            if (isPanda) {
              const eyePatch = lz > 0.32 && Math.hypot((Math.abs(lx) - 0.38) / 0.26, (ly - 0.12) / 0.24) < 1;
              if (eyePatch) c.set(blk);
            }
          }
        });
        P.push({ g: sph(8, 5), c: pal.muz, c2: 0xffffff, p: [0, 0.545, 0.29], s: [0.105, 0.075, 0.095] });
        P.push({ g: sph(6, 4), c: 0x1b212e, c2: 0x3b4559, p: [0, 0.578, 0.382], s: [0.044, 0.032, 0.032] });
        [-1, 1].forEach((s) => {
          P.push({ g: sph(7, 5), c: pal.earOut, c2: isPanda ? blkHi : furHi, p: [s * 0.16, 0.755, 0.095], s: [0.068, 0.068, 0.042] });
          P.push({ g: sph(6, 4), c: pal.earIn, c2: isPanda ? blkHi : 0xffe2e8, p: [s * 0.16, 0.75, 0.125], s: [0.04, 0.04, 0.02] });
        });
        addEyes(P, 0.088, 0.622, 0.295, 0.038);
        addCheeks(P, 0.145, 0.558, 0.258, 0.034, 0xff94ae);
        return E.merge(P, { groundAo: { h: 0.2, s: 0.38 } });
      },
      part(variant) {
        const pal = {
          polar:   0xe1eaf7,
          grizzly: 0x78482a,
          panda:   0x1c2029
        }[variant] || 0xe1eaf7;
        return E.merge([
          { g: sph(7, 5), c: pal, c2: variant === "panda" ? 0x343a48 : 0xffffff, p: [0, 0.02, -0.04], s: [0.068, 0.066, 0.068] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        quadAnim(pet, dt, move, spd, following, rm, {
          hopH: 0.10, pitch: 0.08, roll: 0.11, sq: 0.14, wagFreq: 4.5, wagIdle: 0.20, wagMove: 0.25, tailRx: 0.0, tailRoll: 0.35, idleHop: 0.12
        });
      }
    },

    reindeer: {
      flying: false, sideOff: 0.96, backOff: 0.76, pivot: [0, 0.29, -0.24], shadow: 0.98, view: [0.52, 0.18, 1.02],
      body(variant, gender) {
        const gc = genderCollar(normGender(gender));
        const P = [], coat = 0x8c4f2e, coatHi = 0xbf7949, cream = 0xf6e8d4, hoof = 0x36241d, antLo = 0xc2986a, antHi = 0xe8caa2;
        P.push({
          g: sph(10, 7), p: [0, 0.285, -0.01], s: [0.185, 0.17, 0.26],
          f: (c, lx, ly, lz) => {
            const bel = ly < -0.1 || lz > 0.42 ? sstep(-0.2, 0.3, -ly + lz * 0.35) : 0;
            c.set(coat).lerp(cTmp.set(coatHi), U.clamp(ly * 0.5 + 0.45, 0, 1)).lerp(cTmp.set(cream), bel * 0.85);
          }
        });
        P.push({ g: sph(8, 5), c: 0xf2dfc6, c2: cream, p: [0, 0.335, 0.155], s: [0.145, 0.14, 0.115] });
        [-1, 1].forEach((s) => {
          [0.14, -0.17].forEach((z) => {
            P.push({ g: cyl(0.04, 0.034, 0.19, 6), c: coat, c2: coatHi, ao: 0.25, p: [s * 0.10, 0.115, z] });
            P.push({ g: cyl(0.04, 0.044, 0.045, 6), c: hoof, c2: 0x523930, p: [s * 0.10, 0.025, z + 0.008] });
          });
        });
        P.push({ g: torus(0.135, 0.032, 5, 10), c: gc.col, c2: gc.hi, p: [0, 0.42, 0.145], r: [Math.PI / 2 + 0.28, 0, 0] });
        addGoldTag(P, 0, 0.355, 0.28, 0.036, gc);
        P.push({ g: sph(10, 7), c: coat, c2: coatHi, p: [0, 0.585, 0.17], s: [0.185, 0.17, 0.185] });
        P.push({ g: sph(8, 5), c: 0xebd4b8, c2: cream, p: [0, 0.54, 0.335], s: [0.088, 0.068, 0.105] });
        addEars(P, 0.155, 0.67, 0.125, -0.05, 0.85, coat, coatHi, 0xe8ceb0, cream, 0.85);
        [-1, 1].forEach((s) => {
          P.push({ g: cyl(0.015, 0.022, 0.21, 5), c: antLo, c2: antHi, p: [s * 0.095, 0.79, 0.115], r: [-0.22, 0, -s * 0.34] });
          P.push({ g: cyl(0.010, 0.015, 0.095, 5), c: antLo, c2: antHi, p: [s * 0.125, 0.815, 0.155], r: [0.58, 0, -s * 0.25] });
          P.push({ g: cyl(0.010, 0.014, 0.085, 5), c: antLo, c2: antHi, p: [s * 0.148, 0.865, 0.095], r: [-0.08, 0, -s * 0.58] });
        });
        addEyes(P, 0.082, 0.61, 0.33, 0.037);
        addCheeks(P, 0.132, 0.548, 0.292, 0.03, 0xff8ea6);
        return E.merge(P, { groundAo: { h: 0.18, s: 0.35 } });
      },
      part() {
        return E.merge([
          { g: sph(7, 5), c: 0x8c4f2e, c2: 0xf6e8d4, p: [0, 0.04, -0.04], r: [0.45, 0, 0], s: [0.05, 0.08, 0.055] },
          { g: cone(0.042, 0.08, 6), c: 0xf6e8d4, c2: 0xffffff, p: [0, 0.095, -0.06], r: [0.45, 0, 0] }
        ]);
      },
      anim(pet, dt, move, spd, following, rm) {
        quadAnim(pet, dt, move, spd, following, rm, {
          hopH: 0.15, pitch: 0.15, roll: 0.06, sq: 0.13, wagFreq: 5.8, wagIdle: 0.28, wagMove: 0.26, tailRx: 0.05, tailRoll: 0.38, idleHop: 0.13
        });
        if (pet.noseHalo && pet.noseHalo.visible) {
          const pulse = 0.5 + 0.5 * Math.sin(pet.t * 4.8);
          pet.noseHalo.scale.setScalar(0.34 + 0.10 * pulse);
        }
      }
    }
  };

  const SPECIES = Object.keys(SPECS);
  const EMPTY_GEO = () => E.geo("pet.empty", () => new T3.BufferGeometry());
  let rudolphNoseMat = null, rudolphHaloMat = null;
  function getRudolphNoseMat() {
    if (!rudolphNoseMat) {
      rudolphNoseMat = E.mat(0xffffff, { vertexColors: true, emissive: 0xff1828, emissiveIntensity: 1.0, rim: 0.5, fill: 0.2, sparkle: false });
      rudolphNoseMat.userData.shared = true;
    }
    return rudolphNoseMat;
  }
  function getRudolphNoseGeo() {
    return geo("reindeer.nose", () => E.merge([
      { g: sph(8, 6), c: 0xff1828, c2: 0xff707d, p: [0, 0.568, 0.448], s: 0.046 * 1.35 },
      { g: sph(4, 3), c: 0xffe4e8, p: [0.018, 0.59, 0.495], s: 0.016 }
    ]));
  }
  function getRudolphHaloMat() {
    if (!rudolphHaloMat) {
      const tex = E.canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,228,232,1)");
        r.addColorStop(0.28, "rgba(255,44,64,0.82)");
        r.addColorStop(0.65, "rgba(255,18,36,0.28)");
        r.addColorStop(1, "rgba(255,12,28,0)");
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      });
      tex.userData = { shared: true };
      rudolphHaloMat = new T3.SpriteMaterial({
        map: tex, color: 0xff2838, transparent: true, opacity: 0.88,
        blending: T3.AdditiveBlending, depthWrite: false
      });
      rudolphHaloMat.userData.shared = true;
    }
    return rudolphHaloMat;
  }
  const EMOTE_KIND = {
    cheer: ["hop", 1.15], hop: ["hop", 0.95], thumbsup: ["hop", 0.95],
    dance: ["spin", 1.4], spin: ["spin", 1.05], backflip: ["spin", 1.15], frostcomet: ["spin", 1.45],
    wave: ["flap", 1.1], clap: ["flap", 1.1], juggle: ["flap", 1.25],
    snowangel: ["sit", 1.65], waddle: ["sit", 1.15],
    sad: ["tilt", 1.0], oops: ["tilt", 0.95], robot: ["tilt", 1.2]
  };

  function buildPetParts(id, variantId, gender) {
    const sp = SPECS[id] ? id : "penguin";
    const varId = resolveVariantId(sp, variantId);
    const g = normGender(gender);
    const spec = SPECS[sp];
    return { body: spec.body(varId, g), part: spec.part(varId, g) };
  }

  /* ---------- Pet Class ---------- */
  class Pet {
    /** @param {string} species @param {{ parent?: THREE.Object3D, shadow?: boolean, allowChirp?: boolean, variant?: string, gender?: string }} [opts] */
    constructor(species, opts) {
      opts = opts || {};
      this.root = new T3.Group();
      this.body = new T3.Group();
      this.partPivot = new T3.Group();
      this.body.add(this.partPivot);
      this.root.add(this.body);

      const mat = petMat();
      this.bodyMesh = new T3.Mesh(EMPTY_GEO(), mat);
      this.partMesh = new T3.Mesh(EMPTY_GEO(), mat);
      this.body.add(this.bodyMesh);
      this.partPivot.add(this.partMesh);
      this.noseMesh = null;
      this.noseHalo = null;
      this.shadow = opts.shadow !== false ? E.blobShadow(0.32) : null;
      if (this.shadow) this.root.add(this.shadow);

      this.species = "none";
      this.variant = "default";
      this.gender = normGender(opts.gender);
      this._noKit = !!opts.noKit;
      this.t = Math.random() * 8;
      this.phase = Math.random() * TAU;
      this.facing = 0;
      this.faceTarget = 0;
      this.vx = 0;
      this.vz = 0;
      this.moveMix = 0;
      this.extra = 0;
      this.placed = false;
      this.act = null;
      this.reactAnim = null;
      this.idleTimer = U.rand(2.2, 4.8);
      this.idlePulse = 0;
      this.allowChirp = opts.allowChirp !== false;
      this.nextChirpT = U.rand(10, 22);
      this.life = null;
      this.lifePose = null;
      this._lifeAppliedOnBody = false;
      this._lifeCtx = {
        ownerX: 0,
        ownerZ: 0,
        ownerFacing: 0,
        ownerSpeed: 0,
        ownerMoving: false,
        petX: 0,
        petZ: 0
      };
      this._ridePose = {
        mode: "follow",
        anchor: "ground",
        localX: 0,
        localY: 0,
        localZ: 0,
        pitch: 0,
        roll: 0,
        scale: 1,
        wingBeat: 0,
        species: "none",
        rideId: "boots",
        isFlying: false
      };
      this._rideMix = 0;

      this.setSpecies(species, opts.variant, this.gender);
      if (opts.parent !== null) (opts.parent || E.scene).add(this.root);
      if (!this._noKit && SD.KitWorld && SD.KitWorld.attachPet) SD.KitWorld.attachPet(this);
    }

    /** Switch pet species and optional color/breed variant & gender ("none" hides the pet for 0 draw calls). */
    setSpecies(id, variantId, gender) {
      const sp = SPECS[id] ? id : "none";
      const g = gender != null ? normGender(gender) : (this.gender || "girl");
      this.species = sp;
      this.gender = g;
      this.act = null;
      this.reactAnim = null;
      this.extra = 0;
      this.nextChirpT = U.rand(10, 22);
      if (this.life && typeof this.life.setSpecies === "function") this.life.setSpecies(sp);
      this.applyTransform(0, 1, 0, 0, 0, 0, 0, 0, 1);

      if (sp === "none") {
        this.variant = "default";
        this.root.visible = false;
        if (this.noseMesh) this.noseMesh.visible = false;
        if (this.noseHalo) this.noseHalo.visible = false;
        if (!this._noKit && SD.KitWorld && SD.KitWorld.syncPet) SD.KitWorld.syncPet(this);
        return this;
      }
      this.root.visible = true;
      const spec = SPECS[sp];
      const varId = resolveVariantId(sp, variantId);
      this.variant = varId;
      const geoKey = sp + ":" + varId + ":" + g;
      if (this.bodyMesh.userData.geoKey !== geoKey) {
        this.bodyMesh.geometry = geo(geoKey + ".body", () => spec.body(varId, g));
        this.bodyMesh.userData.geoKey = geoKey;
        this.bodyMesh.userData.species = sp;
        this.partMesh.geometry = geo(geoKey + ".part", () => spec.part(varId, g));
        this.partMesh.userData.geoKey = geoKey;
        this.partMesh.userData.species = sp;
      }
      if (sp === "reindeer") {
        if (!this.noseMesh) {
          this.noseMesh = new T3.Mesh(getRudolphNoseGeo(), getRudolphNoseMat());
          this.body.add(this.noseMesh);
        }
        if (!this.noseHalo) {
          this.noseHalo = new T3.Sprite(getRudolphHaloMat());
          this.noseHalo.position.set(0, 0.568, 0.472);
          this.noseHalo.scale.setScalar(0.38);
          this.body.add(this.noseHalo);
        }
        this.noseMesh.visible = true;
        this.noseHalo.visible = true;
      } else {
        if (this.noseMesh) this.noseMesh.visible = false;
        if (this.noseHalo) this.noseHalo.visible = false;
      }
      this.partPivot.position.set(spec.pivot[0], spec.pivot[1], spec.pivot[2]);
      if (this.shadow) this.shadow.scale.setScalar(0.32 * (spec.shadow || 1));
      if (!this._noKit && SD.KitWorld && SD.KitWorld.syncPet) SD.KitWorld.syncPet(this);
      return this;
    }

    /** Switch color/breed variant for the current species. */
    setVariant(variantId) {
      if (this.species === "none") return this;
      return this.setSpecies(this.species, variantId, this.gender);
    }

    /** Switch collar gender ("boy" | "girl") for the current species. */
    setGender(gender) {
      const g = normGender(gender);
      if (this.gender === g && this.species !== "none") return this;
      this.gender = g;
      if (this.species === "none") return this;
      return this.setSpecies(this.species, this.variant, g);
    }

    /** Place pet at world (x, z) with facing angle in radians (+z = 0). */
    place(x, z, facing) {
      this.root.position.set(x || 0, 0, z || 0);
      this.facing = this.faceTarget = facing || 0;
      this.root.rotation.y = this.facing;
      this.vx = this.vz = 0;
      this.moveMix = 0;
      this._rideMix = 0;
      if (this.shadow) this.shadow.visible = true;
      this.placed = true;
    }

    /** Smoothly follow slightly behind and beside the kid with secondary motion. */
    follow(targetX, targetZ, targetFacing, dt, isMoving, speed) {
      if (this.species === "none") return;
      dt = Math.max(0, Math.min(dt || 0, 0.08));
      const spec = SPECS[this.species], spd = speed || (isMoving ? 4.3 : 0);
      const tf = targetFacing || 0, fx = Math.sin(tf), fz = Math.cos(tf), sx = Math.cos(tf), sz = -Math.sin(tf);
      const ridePad = spd > 5.5 ? 0.14 : 0;
      let gx = targetX + sx * (spec.sideOff + ridePad) - fx * (spec.backOff + ridePad);
      let gz = targetZ + sz * (spec.sideOff + ridePad) - fz * (spec.backOff + ridePad);

      let rideMode = "follow", kidAirY = 0;
      if (SD.FlightAssist && typeof SD.FlightAssist.petRidePose === "function") {
        const k = this.kid || (SD.App && SD.App.kid);
        const rId = (k && k.ride) || "boots";
        kidAirY = (k && k.airY > 0.08) ? k.airY : 0;
        const kSc = (k && k._shY > 0) ? (k._shY / 1.88) : 1;
        SD.FlightAssist.petRidePose(rId, this.species, kidAirY > 0.12, kSc, this._ridePose);
        rideMode = this._ridePose.mode;
      } else {
        this._ridePose.mode = "follow";
      }
      const ridingAlong = rideMode === "ride_along" || rideMode === "wingman";
      if (ridingAlong || this._rideMix > 0) {
        this._rideMix += ((ridingAlong ? 1 : 0) - this._rideMix) * Math.min(1, dt * 10);
        if (this._rideMix < 0.002 && !ridingAlong) {
          this._rideMix = 0;
          if (this.shadow) this.shadow.visible = true;
        }
      }
      if (ridingAlong && this._rideMix > 0) {
        const rx = targetX + sx * this._ridePose.localX + fx * this._ridePose.localZ;
        const rz = targetZ + sz * this._ridePose.localX + fz * this._ridePose.localZ;
        gx += (rx - gx) * this._rideMix;
        gz += (rz - gz) * this._rideMix;
      }

      const pos = this.root.position;
      let dx = gx - pos.x, dz = gz - pos.z, dist = Math.hypot(dx, dz);
      if (!this.placed || dist > 12) {
        this.place(gx, gz, tf);
        dx = dz = dist = 0;
      } else if (dt > 0) {
        const omega = ridingAlong ? 16.0 : (isMoving || dist > 0.35 ? 7.2 : 4.6), exp = Math.exp(-omega * dt);
        const jx = -dx, jz = -dz, tx = (this.vx + omega * jx) * dt, tz = (this.vz + omega * jz) * dt;
        this.vx = (this.vx - omega * tx) * exp;
        this.vz = (this.vz - omega * tz) * exp;
        pos.x = gx + (jx + tx) * exp;
        pos.z = gz + (jz + tz) * exp;
        const ndx = pos.x - gx, ndz = pos.z - gz, nd = Math.hypot(ndx, ndz);
        if (nd > 3.8) { pos.x = gx + ndx / nd * 3.8; pos.z = gz + ndz / nd * 3.8; }
      }

      const velMag = Math.hypot(this.vx, this.vz);
      const moving = !!isMoving || dist > 0.14 || velMag > 0.25;
      const wantFace = (ridingAlong && rideMode === "ride_along")
        ? tf
        : (velMag > 0.45 ? Math.atan2(this.vx, this.vz) : tf + (moving ? 0 : Math.sin(this.t * 0.9) * 0.14));
      const da = Math.atan2(Math.sin(wantFace - this.facing), Math.cos(wantFace - this.facing));
      this.facing += da * Math.min(1, dt * (ridingAlong ? 14 : 8));
      this.root.rotation.y = this.facing;

      const wantMove = moving ? U.clamp((isMoving ? spd : Math.max(velMag, dist * 3)) / 4.3, 0.25, 1.8) : 0;
      this.moveMix += (wantMove - this.moveMix) * Math.min(1, dt * 9);
      this._lifeCtx.ownerX = targetX || 0;
      this._lifeCtx.ownerZ = targetZ || 0;
      this._lifeCtx.ownerFacing = tf;
      this._lifeCtx.ownerSpeed = spd;
      this._lifeCtx.ownerMoving = !!isMoving;
      this._tickChirp(dt);
      this._tick(dt, ridingAlong && rideMode === "ride_along" ? 0 : this.moveMix, Math.max(spd, velMag), true);

      if (this._rideMix > 0) {
        const m = this._rideMix, rp = this._ridePose;
        if (rp.mode === "ride_along") {
          this.body.position.y = this.body.position.y * (1 - m) + (rp.localY + kidAirY) * m;
          this.body.rotation.x += rp.pitch * m;
          this.body.rotation.z += rp.roll * m;
          const rsc = 1 + (rp.scale - 1) * m;
          this.body.scale.x *= rsc;
          this.body.scale.y *= rsc;
          this.body.scale.z *= rsc;
          if (this.shadow) this.shadow.visible = m < 0.5;
        } else if (rp.mode === "wingman") {
          const bob = Math.sin(this.t * (6.5 + rp.wingBeat * 4.5)) * 0.08 * (E.reduceMotion ? 0.25 : 1);
          this.body.position.y = this.body.position.y * (1 - m) + (rp.localY + kidAirY + bob) * m;
          this.body.rotation.x += rp.pitch * m;
          this.body.rotation.z += rp.roll * m;
          if (this.shadow) this.shadow.visible = true;
        } else if (this.shadow) {
          this.shadow.visible = true;
        }
      }
    }

    /** Trigger a cute reaction when the kid emotes (+ optional pet chirp/bark SFX). */
    react(emoteName, sound) {
      if (this.species === "none") return;
      const entry = EMOTE_KIND[emoteName] || ["hop", 0.85];
      this.act = { kind: entry[0], dur: entry[1], p: 0 };
      const playSfx = sound === true || (sound && sound.sound === true);
      if (playSfx && SD.A && SD.A.sfx && SD.A.sfx.pet) SD.A.sfx.pet(this.species);
    }

    /** Playful click/poke reaction: hop (or occasional spin) + species voice. */
    poke() {
      if (this.species === "none") return;
      this.react(Math.random() < 0.25 ? "spin" : "hop", true);
    }

    /** Standalone animation tick for stationary preview (e.g. Lodge preview rug). */
    update(dt) {
      if (this.species === "none") return;
      dt = Math.max(0, Math.min(dt || 0, 0.08));
      this.moveMix += (0 - this.moveMix) * Math.min(1, dt * 6);
      if (this.idlePulse > 0) {
        this.idlePulse += dt / 0.7;
        if (this.idlePulse >= 1) this.idlePulse = 0;
      } else {
        this.idleTimer -= dt;
        if (this.idleTimer <= 0) { this.idlePulse = 0.001; this.idleTimer = U.rand(2.4, 5.2); }
      }
      this._lifeCtx.ownerX = this.root.position.x;
      this._lifeCtx.ownerZ = this.root.position.z;
      this._lifeCtx.ownerFacing = this.facing;
      this._lifeCtx.ownerSpeed = 0;
      this._lifeCtx.ownerMoving = false;
      this._tickChirp(dt);
      this._tick(dt, this.moveMix, 0, false);
    }

    _tickChirp(dt) {
      if (this.allowChirp === false || this.species === "none" || !this.root.visible) return;
      this.nextChirpT -= dt;
      if (this.nextChirpT > 0) return;
      this.nextChirpT = U.rand(13, 25);
      const mode = SD.App && SD.App.mode;
      if (mode !== "hub" && mode !== "lodge") return;
      if (SD.Q && SD.Q.isOpen && SD.Q.isOpen()) return;
      if (SD.U && SD.U.$ && SD.U.$("create") && !SD.U.$("create").hidden) return;
      this.react("hop", false);
      if (SD.A && SD.A.sfx && SD.A.sfx.pet) SD.A.sfx.pet(this.species);
    }

    _tick(dt, move, spd, following) {
      this.t += dt;
      this.phase += dt * (4 + move * 7.5);
      if (this.act) {
        this.act.p += dt / this.act.dur;
        if (this.act.p >= 1) this.act = null;
      }
      if (this.act) {
        const k = Math.min(1, this.act.p);
        this.reactAnim = {
          kind: this.act.kind, k,
          env: Math.max(0, Math.min(1, k / 0.15, (1 - k) / 0.2)),
          bump: (a, b) => (k > a && k < b ? Math.sin((k - a) / (b - a) * Math.PI) : 0)
        };
      } else {
        this.reactAnim = null;
      }
      const rm = E.reduceMotion ? 0.25 : 1;
      SPECS[this.species].anim(this, dt, move, spd, following, rm);
      this._lifeAppliedOnBody = false;
      if (!this._noKit && SD.PetLife && typeof SD.PetLife.create === "function") {
        if (!this.life) this.life = SD.PetLife.create({ species: this.species });
        this._lifeCtx.petX = this.root.position.x;
        this._lifeCtx.petZ = this.root.position.z;
        this.lifePose = this.life.update(dt, this._lifeCtx);
        if (this.lifePose && !this.act) {
          this.applyLifePose(this.lifePose);
        }
      }
      if (!this._noKit && SD.KitWorld && SD.KitWorld.updatePet) SD.KitWorld.updatePet(this, dt);
    }

    /** Apply SD.PetLife pose & species-matched quirk channels onto the pet rig (zero allocations). */
    applyLifePose(pose) {
      if (!pose || this.species === "none") return;
      const spec = SPECS[this.species];
      if (!spec) return;
      const rm = E.reduceMotion ? 0.25 : 1;
      const isQuirk = pose.state === "quirk";
      const isIdleAccent = isQuirk || pose.state === "peek" || pose.state === "rest" || pose.state === "curious" || pose.state === "greet_peer" || pose.state === "celebrate";
      if (!isIdleAccent) return;

      const bY = (typeof pose.bounceY === "number" && Number.isFinite(pose.bounceY)) ? pose.bounceY : 0;
      const bPitch = (typeof pose.bodyPitch === "number" && Number.isFinite(pose.bodyPitch)) ? pose.bodyPitch : 0;
      const hYaw = (typeof pose.headYaw === "number" && Number.isFinite(pose.headYaw)) ? pose.headYaw : 0;
      const hPitch = (typeof pose.headPitch === "number" && Number.isFinite(pose.headPitch)) ? pose.headPitch : 0;
      const tZ = (typeof pose.tiltZ === "number" && Number.isFinite(pose.tiltZ)) ? pose.tiltZ : 0;
      const sY = (typeof pose.spinY === "number" && Number.isFinite(pose.spinY)) ? pose.spinY : 0;
      const wFlap = (typeof pose.wingFlap === "number" && Number.isFinite(pose.wingFlap)) ? pose.wingFlap : 0;
      const ePerk = (typeof pose.earPerk === "number" && Number.isFinite(pose.earPerk)) ? pose.earPerk : 0;
      const pLift = (typeof pose.pawLift === "number" && Number.isFinite(pose.pawLift)) ? pose.pawLift : 0;
      const tSweep = (typeof pose.tailSweep === "number" && Number.isFinite(pose.tailSweep)) ? pose.tailSweep : 0;
      const scX = (typeof pose.scaleX === "number" && Number.isFinite(pose.scaleX)) ? pose.scaleX : 1;
      const scY = (typeof pose.scaleY === "number" && Number.isFinite(pose.scaleY)) ? pose.scaleY : 1;

      this.body.position.y += bY * rm;
      this.body.rotation.x += (bPitch + hPitch * 0.35 - (spec.flying ? 0 : pLift * 0.08)) * rm;
      this.body.rotation.y += (sY + hYaw * 0.55) * rm;
      this.body.rotation.z += (tZ + ePerk * 0.05) * rm;

      const sxMul = U.clamp(1 + (scX - 1) * rm, 0.75, 1.3);
      const syMul = U.clamp(1 + (scY - 1) * rm + ePerk * 0.03 * rm, 0.75, 1.3);
      this.body.scale.x *= sxMul;
      this.body.scale.y *= syMul;
      this.body.scale.z *= sxMul;

      if (spec.flying || this.species === "penguin") {
        const fl = U.clamp(1 - wFlap * 0.55 * rm, 0.25, 1.25);
        this.partPivot.scale.y = U.clamp(this.partPivot.scale.y * fl, 0.14, 1.45);
        this.partPivot.rotation.x += (wFlap * Math.sin(this.t * 16) * 0.35 - wFlap * 0.28) * rm;
        this.partPivot.rotation.y += tSweep * 0.32 * rm;
      } else if (this.species === "yeti" || this.species === "snowman") {
        this.partPivot.rotation.x += (-pLift * 0.72) * rm;
        this.partPivot.rotation.z += (Math.sin(this.t * 12) * pLift * 0.34 + tSweep * 0.25) * rm;
      } else {
        this.partPivot.rotation.y += tSweep * 0.68 * rm;
        this.partPivot.rotation.z += (tSweep * 0.26 + ePerk * 0.12) * rm;
        this.partPivot.rotation.x += (pLift * 0.24) * rm;
      }
      this._lifeAppliedOnBody = true;
    }

    applyTransform(y, sq, rx, ry, rz, prx, pry, prz, partSy) {
      const wd = 1 / Math.sqrt(Math.max(0.65, sq));
      this.body.position.y = y;
      this.body.scale.set(wd, sq, wd);
      this.body.rotation.set(rx, ry, rz);
      this.partPivot.rotation.set(prx, pry, prz);
      this.partPivot.scale.set(1, Math.max(0.12, partSy), 1);
      if (this.shadow && this.species !== "none") {
        const base = 0.32 * (SPECS[this.species].shadow || 1);
        this.shadow.scale.setScalar(base * U.clamp(1 - y * 0.22, 0.58, 1.05));
      }
    }

    dispose() {
      if (SD.KitWorld && SD.KitWorld.detachPet) SD.KitWorld.detachPet(this);
      E.dispose(this.root);
    }
  }

  /* ---------- Cached Offscreen Thumbnail Renderer ---------- */
  let studio = null;
  const thumbs = {};

  function getStudio() {
    if (studio) return studio;
    const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(24, 1, 0.1, 40);
    scene.add(new T3.HemisphereLight(0xdcebff, 0x9db2de, 0.72));
    const sun = new T3.DirectionalLight(0xffe8c6, 0.62);
    sun.position.set(-4, 9, 8);
    scene.add(sun);
    const pet = new Pet("penguin", { parent: scene, shadow: false, allowChirp: false, noKit: true });
    pet.allowChirp = false;
    return (studio = { scene, cam, pet, rts: {}, col: new T3.Color(), shade: new T3.Color(), box: new T3.Box3(), sph: new T3.Sphere() });
  }

  function paintWinterBg(g, S, withShadow) {
    const bg = g.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, "#8cc4f4");
    bg.addColorStop(0.58, "#cae5fb");
    bg.addColorStop(1, "#e5f2ff");
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);
    const glow = g.createRadialGradient(S * 0.5, S * 0.44, S * 0.04, S * 0.5, S * 0.46, S * 0.46);
    glow.addColorStop(0, "rgba(255,255,255,0.48)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, S, S);
    if (withShadow) {
      g.save();
      g.translate(S * 0.5, S * 0.84);
      g.scale(1, 0.34);
      const sh = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.28);
      sh.addColorStop(0, "rgba(110,142,190,0.34)");
      sh.addColorStop(1, "rgba(110,142,190,0)");
      g.fillStyle = sh;
      g.beginPath(); g.arc(0, 0, S * 0.28, 0, TAU); g.fill();
      g.restore();
    }
  }

  function noneThumb(S) {
    const c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d");
    paintWinterBg(g, S, false);
    g.save();
    g.translate(S * 0.5, S * 0.5);
    g.strokeStyle = "rgba(74, 128, 196, 0.65)";
    g.lineWidth = Math.max(2, S * 0.045);
    g.lineCap = "round";
    const r = S * 0.24;
    for (let i = 0; i < 3; i++) {
      g.save(); g.rotate(i * Math.PI / 3);
      g.beginPath(); g.moveTo(0, -r); g.lineTo(0, r); g.stroke();
      [-1, 1].forEach((d) => {
        g.beginPath(); g.moveTo(-r * 0.24, d * r * 0.52); g.lineTo(0, d * r * 0.72); g.lineTo(r * 0.24, d * r * 0.52); g.stroke();
      });
      g.restore();
    }
    g.restore();
    return c.toDataURL("image/png");
  }

  function emojiThumb(id, S) {
    const c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d");
    paintWinterBg(g, S, false);
    g.font = Math.round(S * 0.56) + "px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText((BY[id] || BY.none).icon, S / 2, S * 0.54);
    return c.toDataURL("image/png");
  }

  /** Cached PNG data URL of a pet against a soft cozy winter gradient background. */
  function thumb(id, size, variant, gender) {
    if (!BY[id]) id = "none";
    const varId = id === "none" ? "none" : resolveVariantId(id, variant);
    const g = normGender(gender);
    const S = Math.round(U.clamp(+size || 128, 32, 512)), key = id + ":" + varId + ":" + g + ":" + S;
    if (thumbs[key]) return thumbs[key];
    if (id === "none") return (thumbs[key] = noneThumb(S));

    try {
      const st = getStudio(), R = E.renderer, B = S > 192 ? 512 : 256, spec = SPECS[id], v = spec.view;
      const rt = st.rts[B] || (st.rts[B] = new T3.WebGLRenderTarget(B, B));
      st.pet.setSpecies(id, varId, g);
      st.pet.place(0, 0, 0);
      st.pet.t = 0.4; st.pet.phase = 0;
      st.pet.applyTransform(0, 1, 0, 0, 0, 0, 0, 0, spec.flying ? 0.85 : 1);
      if (st.pet.noseHalo && st.pet.noseHalo.visible) st.pet.noseHalo.scale.setScalar(0.40);
      st.pet.root.updateMatrixWorld(true);
      st.box.setFromObject(st.pet.root).getBoundingSphere(st.sph);

      const d = st.sph.radius / Math.sin(12 * Math.PI / 180) * 0.96 / (v[2] || 1), c = st.sph.center;
      st.cam.position.set(c.x + Math.sin(v[0]) * Math.cos(v[1]) * d, c.y + Math.sin(v[1]) * d, c.z + Math.cos(v[0]) * Math.cos(v[1]) * d);
      st.cam.lookAt(c);

      const oldT = R.getRenderTarget(), oldA = R.getClearAlpha(), buf = new Uint8Array(B * B * 4);
      R.getClearColor(st.col);
      if (E.snowShade) { st.shade.copy(E.snowShade.value); E.snowShade.value.set(0xd3e1f5); }
      try {
        R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(st.scene, st.cam);
        R.readRenderTargetPixels(rt, 0, 0, B, B, buf);
      } finally {
        R.setRenderTarget(oldT); R.setClearColor(st.col, oldA);
        if (E.snowShade) E.snowShade.value.copy(st.shade);
      }

      const raw = document.createElement("canvas"); raw.width = raw.height = B;
      const rg = raw.getContext("2d"), img = rg.createImageData(B, B), row = B * 4;
      for (let y = 0; y < B; y++) img.data.set(buf.subarray((B - 1 - y) * row, (B - y) * row), y * row);
      rg.putImageData(img, 0, 0);

      const out = document.createElement("canvas"); out.width = out.height = S;
      const g = out.getContext("2d");
      paintWinterBg(g, S, true);
      g.imageSmoothingQuality = "high";
      g.drawImage(raw, 0, 0, S, S);
      return (thumbs[key] = out.toDataURL("image/png"));
    } catch (e) {
      return (thumbs[key] = emojiThumb(id, S));
    }
  }

  SD.Pets = { LIST, SPECIES, VARIANTS, defaultVariant, getBlurb, get: (id) => BY[id] || null, Pet, thumb, buildPetParts };
})(window.SD);
