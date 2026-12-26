/* Snow Day core: the player's kid.
   Body = Pixar/Frozen stylized youth proportions (~5.1 heads tall at Grade 3, scaling from ~4.5 heads at Grade 1
   to ~5.65 heads at Grade 5): defined slender neck, sloped shoulders, tapered torso, upper/lower arms, thighs/shins,
   boots, mittens. Every part is a smooth surface merged into a few vertex-colored meshes (12 draw calls per kid).
   Face = drawn on a canvas and wrapped on the front of the head, so new eye / mouth / nose styles are just new
   drawing code (no new 3D parts). The kid faces +z. Feet at y=0. About 2.79 units tall at Grade 3.

   Posing contract (games rely on it):
     kid.legs[i].rotation.x  = direction of the foot from the hip (0 = down, -1.5 = straight ahead: sitting).
     kid.arms[i].rotation    = direction of the hand from the shoulder (x: - forward/up, z: out to the side).
     Knees and elbows bend by themselves (kid.solve(), run at the end of update() and again right before drawing),
     so a game only sets those two rotations. Sitting (legs forward) lowers the hips to the old 0.66 seat height.
     kid.hands[1] / [-1] stay on the arm's line (held things keep their direction). */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;

  /* ---------- Every option a player can pick ---------- */
  const LOOK = {
    skins: [0xfde3cf, 0xf5cfb0, 0xe9b98e, 0xd8a072, 0xc2865a, 0xa56a42, 0x87512f, 0x663c22],
    hairColors: [0x1f1611, 0x3d2717, 0x6e4123, 0xa8743f, 0xe5c36e, 0xc4552b, 0xa3a8b3, 0x8a5cf0, 0x3f8fe0, 0xff7ab8],
    eyeColors: [0x5a3620, 0x241812, 0x8a6a2a, 0x3f8a4a, 0x3f7fd0, 0x6e7a8c],
    hairStyles: [
      ["short", "Short"], ["buzz", "Buzz cut"], ["spiky", "Spiky"], ["curly", "Curly"], ["long", "Long"],
      ["ponytail", "Ponytail"], ["buns", "Two buns"], ["braids", "Braids"], ["afro", "Afro"], ["bob", "Bob"],
      ["fluffy", "Fluffy bangs"], ["wavy", "Wavy"], ["puffs", "Twin puffs"], ["curls", "Messy curls"],
      ["fade", "High-top"], ["spacebuns", "Space buns"], ["halfup", "Half-up"], ["locs", "Braided locs"],
      ["sidepart", "Side part"], ["crew", "Crew cut"], ["undercut", "Undercut"], ["shaggy", "Shaggy"],
      ["pomp", "Quiff"], ["cornrows", "Cornrows"]
    ],
    chins: [["round", "Round"], ["pointed", "Soft V"], ["square", "Square"], ["wide", "Full"]],
    eyeStyles: [
      ["round", "Round"], ["sparkle", "Sparkly"], ["happy", "Happy"], ["sleepy", "Sleepy"], ["bean", "Bean"],
      ["almond", "Almond"], ["bright", "Starry"], ["wide", "Wide"], ["wink", "Wink"]
    ],
    brows: [
      ["soft", "Soft"], ["bold", "Bold"], ["raised", "Raised"], ["ready", "Ready"], ["thin", "Thin"],
      ["arched", "Arched"], ["bushy", "Fluffy"], ["gentle", "Gentle"], ["curved", "Curved"]
    ],
    mouths: [
      ["smile", "Smile"], ["grin", "Big grin"], ["open", "Open"], ["smirk", "Smirk"], ["teeth", "Toothy"], ["small", "Small"],
      ["flat", "Flat"], ["cat", "Cat smile"], ["tongue", "Silly"], ["buck", "Buck teeth"], ["whistle", "Oh!"]
    ],
    noses: [
      ["button", "Button"], ["dot", "Dot"], ["round", "Round"], ["freckles", "Freckles"],
      ["cute", "Upturned"], ["bridge", "Classic"]
    ],
    faceItems: [
      ["none", "None"], ["glasses", "Round glasses"], ["shades", "Cool shades"], ["starglasses", "Star glasses"],
      ["googly", "Googly eyes"], ["goggles", "Ski goggles"], ["monocle", "Monocle"], ["mustache", "Mustache"],
      ["beard", "Snow beard"], ["bandage", "Nose bandage"], ["clown", "Red nose"], ["stickers", "Cheek stars"]
    ],
    /* "shirt" is the second (trim) color: collar lining, color blocks, stripes, vest sleeves, hat and scarf. */
    shirts: [0xffffff, 0xd93a48, 0xff8a3d, 0xffcf4a, 0x6cc56a, 0x2fb8a6, 0x4aa3ff, 0x3b4fb8, 0x9a6bff, 0xff7ab8, 0x8a5a3a, 0x3a3f4f],
    jackets: [0xd93a48, 0xff8a3d, 0xffcf4a, 0x4fb35a, 0x1f8a7a, 0x3f8fe0, 0x2c3f8f, 0x8a5cf0, 0xff6fae, 0xf4f6fb, 0x7a8494, 0x2b2f3a],
    jacketStyles: [
      ["puffer", "Puffer"], ["parka", "Parka"], ["vest", "Vest"], ["hoodie", "Hoodie"],
      ["block", "Color block"], ["sporty", "Sporty"], ["sweater", "Knit sweater"], ["cape", "Winter cape"],
      ["santa_coat", "Santa coat"], ["elf_tunic", "Elf tunic"], ["gingerbread", "Gingerbread coat"],
      ["candy_coat", "Candy stripe coat"], ["snowflake_sweater", "Holiday sweater"], ["star_cloak", "Starlight cape"]
    ],
    pants: [0x2c3f8f, 0x3f62a8, 0x2b2f3a, 0x6b7280, 0x6b4a32, 0x3e7a4a, 0xc43a4a, 0x7a4fd0, 0xff8fc0, 0xe8e4d8],
    boots: [0x6b4a32, 0x2b2f3a, 0xd93a48, 0x3f8fe0, 0xffcf4a, 0x4fb35a, 0x9a6bff, 0xff6fae, 0xf4f6fb, 0x8a5a3a],
    mittens: [0xd93a48, 0xff8a3d, 0xffcf4a, 0x4fb35a, 0x2fb8a6, 0x3f8fe0, 0x8a5cf0, 0xff6fae, 0xf4f6fb, 0x2b2f3a],
    /* hats, scarves & backpacks (free or shop-unlocked with the same builders: see ACC and GEAR_SHOP below) */
    hats: [
      ["none", "None"], ["beanie", "Beanie"], ["earmuffs", "Earmuffs"], ["beanie_muffs", "Beanie + Muffs"],
      ["bear", "Bear ears"], ["cat", "Cat ears"], ["antlers", "Antlers"], ["ushanka", "Trapper hat"], ["crown", "Crown"], ["wizard", "Wizard hat"],
      ["santa", "Santa hat"], ["elf", "Elf hat"], ["tophat", "Snowman top hat"], ["icecrown", "Ice crown"], ["halo", "Starlight halo"]
    ],
    scarves: [["none", "None"], ["striped", "Striped"], ["plain", "Cozy"]],
    backpacks: [
      ["none", "None"], ["classic", "Backpack"], ["penguin", "Penguin pack"], ["rocket", "Rocket pack"], ["cocoa", "Cocoa pack"],
      ["present", "Giant present"], ["candycane", "Giant candy cane"], ["lollipop", "Giant lollipop"], ["xmastree", "Mini Xmas tree"],
      ["gingerhouse", "Gingerbread pack"], ["sleighbell", "Jingle bells"], ["snowglobe", "Snowglobe pack"], ["wings", "Frost wings"]
    ],
    suits: [
      ["none", "Normal Clothes"], ["cat", "Snow Kitty"], ["dog", "Cozy Puppy"], ["penguin", "Penguin"],
      ["fox", "Arctic Fox"], ["owl", "Snowy Owl"], ["husky", "Sled Husky"], ["snowman", "Snowman"],
      ["cardinal", "Cardinal"], ["yeti", "Cozy Yeti"], ["bunny", "Snow Bunny"], ["bear", "Polar Cub"],
      ["reindeer", "Reindeer"]
    ]
  };
  const SUITS = [
    { id: "none", name: "Normal Clothes", icon: "🧥", price: 0, blurb: "Your own winter jacket, snow pants, and hat." },
    { id: "cat", name: "Snow Kitty", icon: "🐱", price: 50, blurb: "Plush kitty onesie with cute ears and a curled tail!" },
    { id: "dog", name: "Cozy Puppy", icon: "🐶", price: 50, blurb: "Floppy puppy ears, caramel fleece, and a wagging tail!" },
    { id: "penguin", name: "Penguin", icon: "🐧", price: 55, blurb: "Sleek tuxedo onesie with cozy flippers and a little bill hood!" },
    { id: "fox", name: "Arctic Fox", icon: "🦊", price: 65, blurb: "Snowy-tipped ears and a big fluffy Arctic fox tail!" },
    { id: "owl", name: "Snowy Owl", icon: "🦉", price: 65, blurb: "Feathered wings, owl ear tufts, and snowy cream fleece!" },
    { id: "husky", name: "Sled Husky", icon: "🐺", price: 70, blurb: "Silver-and-snow sled pup suit with pointed husky ears!" },
    { id: "snowman", name: "Snowman", icon: "⛄", price: 60, blurb: "Cozy snow-puff suit with coal buttons and a mini top hat!" },
    { id: "cardinal", name: "Cardinal", icon: "🐦", price: 55, blurb: "Bright crimson bird onesie with wing sleeves and crest tuft!" },
    { id: "yeti", name: "Cozy Yeti", icon: "❄️", price: 80, blurb: "Fluffy sky-blue monster onesie with cute little horns!" },
    { id: "bunny", name: "Snow Bunny", icon: "🐰", price: 60, blurb: "Tall plush bunny ears and a fluffy cottontail!" },
    { id: "bear", name: "Polar Cub", icon: "🐻‍❄️", price: 70, blurb: "Warm snowy bear fleece with round cub ears and tail!" },
    { id: "reindeer", name: "Reindeer", icon: "🦌", price: 75, blurb: "Festive cocoa fleece with cozy antlers and a bright red accent!" }
  ];
  const makeGear = (cat, rows) => rows.map(([id, name, price, blurb]) => ({ id, name, price, blurb, key: cat + ":" + id }));
  const GEAR_SHOP = {
    hat: makeGear("hat", [
      ["none", "None", 0, "Show off your hair style."],
      ["beanie", "Beanie", 0, "Warm ribbed knit beanie with a fluffy pom-pom."],
      ["earmuffs", "Earmuffs", 0, "Cozy plush earmuffs to keep out the chill."],
      ["beanie_muffs", "Beanie + Muffs", 0, "Knit beanie paired with plush earmuffs."],
      ["bear", "Bear ears", 25, "Fuzzy teddy bear beanie with round plush ears."],
      ["cat", "Cat ears", 25, "Cute kitty headband with perky pointed ears."],
      ["ushanka", "Trapper hat", 30, "Faux-fur lined winter trapper hat with cozy ear flaps."],
      ["antlers", "Antlers", 35, "Festive reindeer antlers on a winter headband."],
      ["santa", "Santa hat", 35, "Lush crimson holiday cap with fluffy white fur cuff and pom-pom."],
      ["elf", "Elf hat", 35, "Festive emerald pointed cap with scalloped trim and jingle bell."],
      ["tophat", "Snowman top hat", 40, "Dapper charcoal top hat with crimson ribbon and holly sprig."],
      ["crown", "Crown", 45, "Gleaming golden royal crown studded with winter gems."],
      ["wizard", "Wizard hat", 45, "Tall star-marked snow-mage hat with a curved brim."],
      ["halo", "Starlight halo", 50, "Floating warm golden halo accented with a 5-point star."],
      ["icecrown", "Ice crown", 55, "Frosted glacier circlet ringed with crystalline ice spikes."]
    ]).concat([
      { id: "aurora_crown", name: "Aurora Crown", icon: "👑", price: 0, secretReward: true, blurb: "Shimmering northern-lights crystal crown!", key: "hat:aurora_crown" },
      { id: "founder", name: "Founder Crown", icon: "❄️", price: 0, secretReward: true, blurb: "Golden snowflake crown for Founding Snow Friends!", key: "hat:founder" }
    ]),
    jacket: makeGear("jacket", [
      ["puffer", "Puffer", 0, "Quilted insulated winter puffer jacket."],
      ["parka", "Parka", 0, "Long expedition parka with a fluffy fur-trimmed hood."],
      ["vest", "Vest", 0, "Quilted puffer vest layered over cozy fleece sleeves."],
      ["hoodie", "Hoodie", 0, "Relaxed pullover winter hoodie with front kangaroo pocket."],
      ["block", "Color block", 25, "Bold two-tone alpine jacket with contrast yoke and sleeves."],
      ["sporty", "Sporty", 25, "Athletic winter shell with crisp chest racing stripes."],
      ["sweater", "Knit sweater", 30, "Cozy ribbed knit sweater with a Fair Isle diamond band."],
      ["cape", "Winter cape", 40, "Pleated winter mantle with plush fur collar and gold clasp."],
      ["snowflake_sweater", "Holiday sweater", 40, "Cozy winter knit with snowy chevrons and chest snowflake."],
      ["gingerbread", "Gingerbread coat", 45, "Warm cookie-brown fleece with icing trim and gumdrop buttons."],
      ["candy_coat", "Candy stripe coat", 45, "Peppy red-and-white peppermint-striped winter coat."],
      ["elf_tunic", "Elf tunic", 50, "Spruce-green workshop tunic with red collar points and gold belt."],
      ["santa_coat", "Santa coat", 55, "Rich crimson velvet coat with fluffy fur trim and buckle belt."],
      ["star_cloak", "Starlight cape", 60, "Regal winter-blue velvet cloak with golden trim and star clasp."]
    ]).concat([
      { id: "aurora_cape", name: "Northern Lights Cape", icon: "🧣", price: 0, secretReward: true, blurb: "Iridescent aurora-woven winter cloak!", key: "jacket:aurora_cape" }
    ]),
    pack: makeGear("pack", [
      ["none", "None", 0, "Travel light with nothing on your back."],
      ["classic", "Backpack", 0, "Dependable winter daypack with leather base and front pocket."],
      ["penguin", "Penguin pack", 35, "Adorable plush penguin buddy backpack."],
      ["cat", "Kitty pack", 35, "Adorable plush kitty buddy backpack with perky ears and a curled tail!"],
      ["cocoa", "Cocoa pack", 40, "Giant steaming mug of hot cocoa topped with marshmallows."],
      ["rocket", "Rocket pack", 45, "Twin-thruster snow-blaster jetpack ready for launch."],
      ["present", "Giant present", 45, "Festive wrapped holiday gift box topped with a golden bow."],
      ["candycane", "Giant candy cane", 45, "Oversized peppermint-striped candy cane strapped diagonally."],
      ["sleighbell", "Jingle bells", 45, "Twin gleaming golden sleigh bells tied with a crimson holly bow."],
      ["lollipop", "Giant lollipop", 50, "Cheerful swirled peppermint-rainbow lollipop pack on a crisp stick."],
      ["gingerhouse", "Gingerbread pack", 50, "Frosting-roofed gingerbread cottage pack with glowing window."],
      ["xmastree", "Mini Xmas tree", 55, "Layered evergreen tree strapped to your back with a gold star."],
      ["snowglobe", "Snowglobe pack", 60, "Frosted crystal snowglobe dome housing a tiny snowman and pine."],
      ["wings", "Frost wings", 65, "Sculpted crystal-ice fairy wings in glacier cyan and pearl."]
    ]).concat([
      { id: "galaxy_pack", name: "Galaxy Jetpack", icon: "🚀", price: 0, secretReward: true, blurb: "Crystalline cosmic starlight jetpack!", key: "pack:galaxy_pack" }
    ])
  };
  const toPairs = (list) => list.map((x) => [x.id, x.name]);
  const STARTER_HATS = ["none", "beanie", "earmuffs", "beanie_muffs"];
  const STARTER_JACKETS = ["puffer", "parka", "vest", "hoodie"];
  const STARTER_PACKS = ["none", "classic"];
  LOOK.hats = toPairs(GEAR_SHOP.hat);
  LOOK.jacketStyles = toPairs(GEAR_SHOP.jacket);
  LOOK.backpacks = toPairs(GEAR_SHOP.pack);
  const ids = (list) => list.map((x) => x[0]);
  const clampGrade = (g) => { if (g == null || g === "") return 3; const n = Math.round(+g); return Number.isFinite(n) ? U.clamp(n, 1, 5) : 3; };
  /** Clean up a look. Old saves (no jacketStyle / hat / scarf / mittens / faceItem / backpack / chin / suit / grade) get the defaults. */
  function normLook(l) {
    l = l || {};
    const idx = (v, arr, d) => { v = +v; return Number.isInteger(v) && v >= 0 && v < arr.length ? v : d; };
    const one = (v, list, d) => (ids(list).includes(v) ? v : d);
    return {
      type: l.type === "girl" ? "girl" : "boy",
      grade: clampGrade(l.grade),
      skin: idx(l.skin, LOOK.skins, 2), hair: idx(l.hair, LOOK.hairColors, 1), eyes: idx(l.eyes, LOOK.eyeColors, 0),
      hairStyle: one(l.hairStyle, LOOK.hairStyles, "short"), chin: one(l.chin, LOOK.chins, "round"),
      eyeStyle: one(l.eyeStyle, LOOK.eyeStyles, "round"),
      brows: one(l.brows, LOOK.brows, "soft"), mouth: one(l.mouth, LOOK.mouths, "smile"), nose: one(l.nose, LOOK.noses, "button"),
      faceItem: one(l.faceItem, LOOK.faceItems, "none"),
      shirt: idx(l.shirt, LOOK.shirts, 0), jacket: idx(l.jacket, LOOK.jackets, 0), pants: idx(l.pants, LOOK.pants, 0), boots: idx(l.boots, LOOK.boots, 0),
      jacketStyle: one(l.jacketStyle, LOOK.jacketStyles, "puffer"), mittens: idx(l.mittens, LOOK.mittens, 0),
      hat: one(l.hat, LOOK.hats, "none"), scarf: one(l.scarf, LOOK.scarves, "none"),
      backpack: one(l.backpack, LOOK.backpacks, "none"), suit: one(l.suit, LOOK.suits, "none"),
      suitVariant: l && typeof l.suitVariant === "string" && l.suitVariant.trim() ? l.suitVariant.trim().slice(0, 32) : "default"
    };
  }
  /** What "boy" / "girl" suggests when a new kid is made (every style stays open to everyone). */
  const TYPE_DEFAULTS = { boy: { hairStyle: "short", jacketStyle: "puffer" }, girl: { hairStyle: "ponytail", jacketStyle: "parka" } };
  const TYPE_HAIR = {
    girl: ["long", "ponytail", "buns", "braids", "bob", "curly", "afro", "fluffy", "wavy", "puffs", "spacebuns", "halfup", "locs"],
    boy: ["short", "buzz", "spiky", "curly", "afro", "fluffy", "curls", "fade", "locs", "sidepart", "crew", "undercut", "shaggy", "pomp", "cornrows"]
  };
  /* Random looks (new-player suggestion, town kids, customers) are curated so every one reads as a friendly kid:
     natural hair colors only, weighted (grey and the fantasy colors stay in the creator); no "Ready" brows or
     "Sleepy" eyes (they read cross / bored at a distance); friendly smiles only. */
  const RANDOM = {
    hair: [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5],
    eyeStyle: ["round", "round", "sparkle", "sparkle", "almond", "bright", "wide", "bean", "happy"],
    brows: ["soft", "soft", "gentle", "arched", "curved", "thin", "raised", "bold"],
    mouth: ["smile", "smile", "smile", "grin", "grin", "teeth", "open", "cat"],
    chin: ["round", "round", "pointed", "pointed", "square", "wide"]
  };
  function randomLook(grade) {
    const r = (a) => U.randi(0, a.length - 1), p = (list) => U.pick(list)[0], type = Math.random() < 0.5 ? "girl" : "boy";
    return normLook({
      type, grade: grade != null ? grade : 3, skin: r(LOOK.skins), hair: U.pick(RANDOM.hair), eyes: r(LOOK.eyeColors), hairStyle: U.pick(TYPE_HAIR[type]),
      chin: U.pick(RANDOM.chin),
      eyeStyle: U.pick(RANDOM.eyeStyle), brows: U.pick(RANDOM.brows), mouth: U.pick(RANDOM.mouth), nose: p(LOOK.noses),
      faceItem: "none",
      shirt: r(LOOK.shirts), jacket: r(LOOK.jackets), pants: r(LOOK.pants), boots: r(LOOK.boots),
      jacketStyle: Math.random() < 0.4 ? TYPE_DEFAULTS[type].jacketStyle : U.pick(STARTER_JACKETS), mittens: r(LOOK.mittens),
      hat: U.pick(["none", "none", "none", "beanie", "beanie", "earmuffs", "beanie_muffs"]), scarf: U.pick(["none", "none", "striped", "plain"]),
      backpack: Math.random() < 0.25 ? STARTER_PACKS[1] : STARTER_PACKS[0], suit: "none"
    });
  }

  /* ---------- Colors ---------- */
  const WHITE = new THREE.Color(0xffffff);
  const shade = (hex, k) => { const c = new THREE.Color(hex).multiplyScalar(k); return "#" + c.getHexString(); };
  const mul = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  const tint = (hex, k) => new THREE.Color(hex).lerp(WHITE, k).getHex();
  /* Skin as drawn (3D and face): very light tones are pulled down a little and warmed, so strong snow light never
     bleaches a face to white (the swatches keep the picked color). */
  function skinTone(i) {
    const c = new THREE.Color(LOOK.skins[i]), mx = Math.max(c.r, c.g, c.b);
    if (mx > 0.86) { const k = 0.86 / mx; c.r *= k; c.g *= k * 0.985; c.b *= k * 0.95; }
    return c;
  }
  const skinHex = (i) => "#" + skinTone(i).getHexString();

  /* ---------- Drawing the face (shared by the 3D head and the 2D option pictures) ---------- */
  const FW = 256, FH = 192, FS = 3, INK = "#2a2230";   // faces are drawn in a 256x192 box, at FS times that many pixels (768x576)
  /** Draw a face in a 256x192 box. st = {blink, expr, joy, only, far}. expr: null | "open" | "o" | "frown" overrides the mouth.
      "girl" / "boy" changes small cues only: lashes, brow weight, blush and a soft lip tint.
      only: "eyes" | "brows" | "nose" | "mouth" draws just that feature (creator option pictures).
      far: bolder, bigger eyes, brows and mouth, for kids seen small ({lod:1}). */
  function drawFace(g, L, st) {
    st = st || {};
    const girl = L.type === "girl", sk = skinTone(L.skin), skin = "#" + sk.getHexString(), far = !!st.far;
    const on = (f) => !st.only || st.only === f;
    g.clearRect(0, 0, FW, FH); g.fillStyle = skin; g.fillRect(0, 0, FW, FH);
    g.lineCap = "round"; g.lineJoin = "round";
    // Studio Pixar/Frozen youth spacing calibrated to stay 100% inside faceGeo (zero bottom smile clipping even at far LOD)
    g.save(); g.translate(128, 95); g.scale(1.42, 1.38); g.translate(-128, -96);
    const cx0 = 128, ey = 92, exOff = far ? 47 : 46;
    // cheeks: soft natural malar warmth (raised slightly under winking cheek so wink squeezes cheek up)
    [-1, 1].forEach((s) => {
      const winkUp = !st.only && L.eyeStyle === "wink" && s > 0;
      const x = cx0 + s * 52, y = winkUp ? 104 : 110, rr = girl ? 26 : 22, col = girl ? "246,112,126" : "240,122,98", a = (girl ? 0.29 : 0.19) * (winkUp ? 1.32 : 1);
      const r = g.createRadialGradient(x, y, 1, x, y, rr);
      r.addColorStop(0, `rgba(${col},${a.toFixed(3)})`);
      r.addColorStop(0.5, `rgba(${col},${(a * 0.48).toFixed(3)})`);
      r.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = r; g.beginPath(); g.ellipse(x, y, rr, rr * 0.62, s * -0.14, 0, Math.PI * 2); g.fill();
    });
    // eyes
    if (on("eyes") || st.only === "brows") {
      if (st.only === "brows") g.globalAlpha = 0.14;     // a faint eye under each brow shows how high the brow sits
      [-1, 1].forEach((s) => {
        const ex = cx0 + s * exOff;
        if (far) { g.save(); g.translate(ex, ey); g.scale(1.16, 1.16); g.translate(-ex, -ey); }
        if (!st.only && L.faceItem === "googly") drawGooglyEye(g, ex, ey);
        else drawEye(g, L, ex, ey, s, st.blink, skin, st.joy, far);
        if (far) g.restore();
      });
      g.globalAlpha = 1;
    }
    // brows: sculpted tapered Pixar Bezier shapes matching hair shade (9 distinct silhouettes) + deep-skin contrast rim
    const hcC = new THREE.Color(LOOK.hairColors[L.hair]), hLum = 0.299 * hcC.r + 0.587 * hcC.g + 0.114 * hcC.b;
    const skLum = 0.299 * sk.r + 0.587 * sk.g + 0.114 * sk.b;
    const bcCol = new THREE.Color(LOOK.hairColors[L.hair]).multiplyScalar(hLum > 0.45 ? 0.50 : skLum < 0.28 ? 0.52 : 0.64);
    if (skLum < 0.28 && hLum < 0.22) bcCol.lerp(new THREE.Color(0x140d10), 0.35);
    const bc = "#" + bcCol.getHexString();
    const bcHi = "#" + bcCol.clone().lerp(new THREE.Color(skLum < 0.28 ? 0xd9a27e : 0xffffff), skLum < 0.28 ? 0.26 : 0.22).getHexString();
    const by = 65 - (st.expr === "o" ? 4.2 : 0) - (st.joy ? 2.4 : 0) - (far ? 2.2 : 0);
    const tk = (girl ? 0.86 : 1.06) * (far ? 1.24 : 1), half = girl ? 15.0 : 16.5;
    if (on("brows") && !st.brows3d) {
      g.save();
      [-1, 1].forEach((s) => {
        if (!st.only && L.eyeStyle === "wink" && s > 0) {
          g.save(); g.translate(cx0 + s * exOff, by + 14.5); g.rotate(0.26); g.translate(-(cx0 + s * exOff), -(by + 14.5));
          drawBrow(g, L.brows, cx0 + s * exOff, by + 14.5, s, half, tk, bc, bcHi, girl);
          g.restore();
        } else {
          drawBrow(g, L.brows, cx0 + s * exOff, by, s, half, tk, bc, bcHi, girl);
        }
      });
      g.restore();
    }
    // nose (soft warm lateral + under-nose shadow & muted highlight for clear 3D form without white-dot blemishes)
    const lum = 0.299 * sk.r + 0.587 * sk.g + 0.114 * sk.b;
    const ndC = sk.clone().lerp(new THREE.Color(0x522116), lum < 0.35 ? 0.42 : 0.24).multiplyScalar(st.only === "nose" ? 0.66 : lum < 0.35 ? 0.68 : 0.79);
    const nsC = sk.clone().lerp(new THREE.Color(0xb84232), 0.38).multiplyScalar(lum < 0.35 ? 0.74 : 0.86);
    const nd = "#" + ndC.getHexString(), nSoft = "#" + nsC.getHexString();
    const nh = `rgba(255,248,240,${lum > 0.72 ? 0.28 : lum < 0.35 ? 0.13 : 0.22})`;
    const noseShadow = (nx, ny, rx, ry, a) => {
      g.save();
      const rg = g.createRadialGradient(nx, ny, 0.6, nx, ny, Math.max(rx, ry));
      rg.addColorStop(0, nSoft); rg.addColorStop(1, "rgba(184,66,50,0)");
      g.globalAlpha = a == null ? 0.46 : a;
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(nx, ny, rx * 1.24, ry * 1.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    };
    const noseArc = (nx, ny, rad, a0, a1, lw, alpha) => {
      g.save(); g.globalAlpha = alpha == null ? 0.46 : alpha;
      g.strokeStyle = nd; g.lineWidth = lw || 1.6;
      g.beginPath(); g.arc(nx, ny, rad, a0, a1); g.stroke(); g.restore();
    };
    if (on("nose")) {
      const nb = g.createRadialGradient(cx0, 111.5, 1, cx0, 111.5, 15.5);
      const nbA = girl ? 0.27 : 0.22;
      const nbCol = lum < 0.32 ? "204,92,72" : "234,116,96";
      nb.addColorStop(0, `rgba(${nbCol},${nbA})`);
      nb.addColorStop(0.55, `rgba(${nbCol},${(nbA * 0.48).toFixed(3)})`);
      nb.addColorStop(1, `rgba(${nbCol},0)`);
      g.fillStyle = nb; g.beginPath(); g.ellipse(cx0, 111.5, 14.5, 10.0, 0, 0, Math.PI * 2); g.fill();
      const brg = g.createLinearGradient(cx0, 98, cx0, 114);
      brg.addColorStop(0, `rgba(${nbCol},0)`);
      brg.addColorStop(0.65, `rgba(${nbCol},${(nbA * 0.52).toFixed(3)})`);
      brg.addColorStop(1, `rgba(${nbCol},${(nbA * 0.72).toFixed(3)})`);
      g.fillStyle = brg; g.beginPath(); g.ellipse(cx0, 106.5, 4.6, 7.6, 0, 0, Math.PI * 2); g.fill();
      noseShadow(cx0 - 3.6, 108.5, 3.2, 6.2, 0.26);
      noseShadow(cx0 + 3.6, 108.5, 3.2, 6.2, 0.20);
    }
    g.strokeStyle = nd; g.fillStyle = nd; g.lineWidth = 1.6;
    if (!on("nose")) { /* no nose in this picture */ }
    else if (L.nose === "dot") {
      noseShadow(cx0, 114.6, 5.8, 3.2, 0.34);
      noseArc(cx0, 112.4, 4.0, Math.PI * 0.28, Math.PI * 0.72, 1.35, 0.28);
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 0.8, 111.0, 2.3, 1.5, 0, 0, Math.PI * 2); g.fill();
    } else if (L.nose === "round") {
      noseShadow(cx0, 114.8, 8.6, 5.8, 0.54);
      noseArc(cx0, 113.4, 6.6, Math.PI * 0.24, Math.PI * 0.76, 1.5, 0.42);
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 1.5, 111.2, 2.8, 1.9, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx0 + 0.4, 105.8, 1.1, 2.9, 0, 0, Math.PI * 2); g.fill();
    } else if (L.nose === "cute") {
      noseShadow(cx0, 114.2, 6.0, 3.6, 0.36);
      noseArc(cx0, 115.2, 4.4, Math.PI * 1.24, Math.PI * 1.76, 1.35, 0.32);
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 0.7, 110.6, 2.2, 1.4, 0, 0, Math.PI * 2); g.fill();
    } else if (L.nose === "bridge") {
      noseShadow(cx0, 114.8, 7.2, 3.8, 0.42);
      noseShadow(cx0 - 2.6, 108.2, 3.0, 5.4, 0.24);
      noseArc(cx0, 113.0, 4.8, Math.PI * 0.22, Math.PI * 0.78, 1.4, 0.34);
      noseArc(cx0 + 4.1, 114.6, 1.7, -Math.PI * 0.28, Math.PI * 0.38, 1.25, 0.30);
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 0.6, 110.8, 2.4, 1.6, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx0 + 0.2, 105.6, 1.4, 3.0, 0, 0, Math.PI * 2); g.fill();
    } else {
      noseShadow(cx0, 114.8, 6.4, 3.4, 0.44);
      noseArc(cx0, 112.4, 5.2, Math.PI * 0.24, Math.PI * 0.76, 1.45, 0.40);
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 0.9, 110.2, 2.4, 1.6, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx0 + 0.4, 105.2, 1.0, 2.7, 0, 0, Math.PI * 2); g.fill();
    }
    if (L.nose === "freckles" && on("nose")) {
      const frC = sk.clone().lerp(new THREE.Color(0x8e421c), 0.48).multiplyScalar(lum < 0.35 ? 0.68 : 0.78);
      g.fillStyle = "#" + frC.getHexString();
      [[-45, 105, 1.8], [-52, 110, 1.5], [-39, 111, 1.6], [-33, 107, 1.4], [45, 105, 1.8], [52, 110, 1.5], [39, 111, 1.6], [33, 107, 1.4], [-7.0, 107, 1.4], [0, 105.5, 1.3], [7.0, 107, 1.4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(cx0 + x, y, r, 0, Math.PI * 2); g.fill(); });
    }
    // mouth (raised to cy=131 so wide open grins & teeth clear lower face patch cleanly)
    if (on("mouth")) {
      if (far) { g.translate(cx0, 131); g.scale(1.12, 1.12); g.translate(-cx0, -131); }
      drawMouth(g, st.expr || L.mouth, cx0, 131, girl);
    }
    if (!st.only && L.faceItem !== "none") drawFaceItem2D(g, L, cx0, ey, far, exOff);
    g.restore();
  }
  function drawBrow(g, style, cx, by, s, half, tk, bc, bcHi, girl) {
    const x0 = cx - s * half, x1 = cx + s * half;
    const drawTaper = (yIn, yMid, yOut, hIn, hMid, hOut, midT) => {
      const mT = midT == null ? -0.1 : midT;
      g.fillStyle = bc;
      g.beginPath();
      g.moveTo(x0, yIn - hIn * 0.46);
      g.quadraticCurveTo(cx + s * half * mT, yMid - hMid * 0.62, x1, yOut - hOut * 0.34);
      g.quadraticCurveTo(x1 + s * 0.8, yOut, x1, yOut + hOut * 0.42);
      g.quadraticCurveTo(cx + s * half * mT, yMid + hMid * 0.48, x0, yIn + hIn * 0.56);
      g.quadraticCurveTo(x0 - s * 1.4, yIn + 0.15, x0, yIn - hIn * 0.46);
      g.closePath();
      g.fill();
      g.save();
      g.strokeStyle = bcHi; g.lineWidth = Math.max(0.85, 1.0 * tk); g.globalAlpha *= 0.38;
      g.beginPath(); g.moveTo(x0 + s * 1.4, yIn - hIn * 0.22); g.quadraticCurveTo(cx + s * half * mT, yMid - hMid * 0.32, x1 - s * 2.2, yOut - hOut * 0.12); g.stroke();
      g.restore();
    };
    if (style === "ready") {
      drawTaper(by + 2.4, by - (girl ? 1.8 : 1.0), by - 2.6, 5.4 * tk, 4.4 * tk, 1.1 * tk);
    } else if (style === "bold") {
      drawTaper(by + 1.8, by - (girl ? 4.4 : 2.8), by + 2.0, 6.8 * tk, 5.6 * tk, 1.0 * tk);
    } else if (style === "thin") {
      drawTaper(by + 1.2, by - (girl ? 3.2 : 1.8), by + 1.6, 2.9 * tk, 2.4 * tk, 0.65 * tk);
    } else if (style === "raised") {
      drawTaper(by - 4.0, by - (girl ? 10.2 : 8.5), by - 3.6, 4.8 * tk, 3.9 * tk, 0.9 * tk);
    } else if (style === "arched") {
      drawTaper(by + 2.6, by - (girl ? 8.0 : 6.4), by + 2.2, 4.6 * tk, 3.8 * tk, 0.85 * tk, 0.22);
    } else if (style === "bushy") {
      drawTaper(by + 1.4, by - 2.4, by + 2.2, 7.6 * tk, 6.8 * tk, 1.8 * tk);
      g.save();
      g.strokeStyle = bc; g.lineCap = "round"; g.lineWidth = 3.0 * tk;
      g.beginPath();
      g.moveTo(cx - s * half * 0.85, by + 1.0);
      g.quadraticCurveTo(cx - s * half * 0.10, by - 3.6, cx + s * half * 0.84, by + 1.2);
      g.stroke();
      g.restore();
    } else if (style === "gentle") {
      drawTaper(by + 0.6, by - 1.2, by + 1.8, 4.2 * tk, 3.5 * tk, 0.85 * tk);
    } else if (style === "curved") {
      drawTaper(by + 2.8, by - (girl ? 6.8 : 5.4), by + 3.4, 4.3 * tk, 3.6 * tk, 0.85 * tk);
    } else {
      drawTaper(by + 1.6, by - (girl ? 5.4 : 3.4), by + 2.0, 4.8 * tk, 4.0 * tk, 0.9 * tk);
    }
  }
  function drawGooglyEye(g, cx, cy) {
    // Clean recessed eye socket base behind 3D domed googly cups (no flat 2D pupil or lashes protruding outside rim)
    const r = 13.6;
    const rg = g.createRadialGradient(cx, cy, 2, cx, cy, r);
    rg.addColorStop(0, "rgba(18,16,24,0.34)");
    rg.addColorStop(0.75, "rgba(28,22,32,0.18)");
    rg.addColorStop(1, "rgba(28,22,32,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  }
  function drawStar2D(g, x, y, rOut, rIn) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? rIn : rOut;
      if (i === 0) g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath();
  }
  function drawFaceItem2D(g, L, cx0, ey, far, exOff) {
    const fi = L.faceItem, exo = exOff || (far ? 47 : 46);
    if (fi === "glasses" || fi === "starglasses" || fi === "monocle") {
      const sides = fi === "monocle" ? [1] : [-1, 1];
      g.save();
      g.lineCap = "round";
      sides.forEach((s) => {
        const ex = cx0 + s * exo;
        g.strokeStyle = "rgba(255,255,255,0.44)"; g.lineWidth = 2.8;
        g.beginPath(); g.moveTo(ex - 9, ey - 8); g.lineTo(ex - 1, ey - 12.5); g.stroke();
        g.strokeStyle = "rgba(255,255,255,0.28)"; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(ex - 9, ey - 2); g.lineTo(ex + 3, ey - 10); g.stroke();
      });
      if (fi === "monocle") {
        g.strokeStyle = "#e0ad26"; g.lineWidth = 2.1; g.setLineDash([2.5, 4]);
        g.beginPath(); g.moveTo(cx0 + exo + 13, ey + 10); g.quadraticCurveTo(cx0 + exo + 22, ey + 30, cx0 + exo + 26, ey + 56); g.stroke();
        g.setLineDash([]);
      }
      g.restore();
    } else if (fi === "bandage") {
      g.save(); g.translate(cx0, 113); g.rotate(-0.08);
      g.fillStyle = "#f4e7d4"; g.strokeStyle = "#b89c80"; g.lineWidth = 1.6;
      g.beginPath(); g.roundRect ? g.roundRect(-21, -6.4, 42, 12.8, 4.2) : g.rect(-21, -6.4, 42, 12.8);
      g.fill(); g.stroke();
      g.fillStyle = "#ffffff"; g.fillRect(-8.0, -5.0, 16, 10.0);
      g.fillStyle = "#c8ad92";
      [[-15.0, -2.1], [-15.0, 2.1], [-11.4, 0], [15.0, -2.1], [15.0, 2.1], [11.4, 0]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 1.0, 0, Math.PI * 2); g.fill(); });
      g.restore();
    } else if (fi === "stickers") {
      [[-1, "#ffd238"], [1, "#ff6ba8"]].forEach(([s, fill]) => {
        const sx = cx0 + s * 54, sy = 117;
        g.save(); drawStar2D(g, sx, sy, 10.5, 4.5);
        g.strokeStyle = "#fff"; g.lineWidth = 3.0; g.stroke();
        g.fillStyle = fill; g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(sx - 2.0, sy - 2.0, 1.5, 0, Math.PI * 2); g.fill();
        g.restore();
      });
    } else if (fi === "mustache" || fi === "beard") {
      if (fi === "beard") {
        g.fillStyle = "#eaf0fa";
        g.beginPath(); g.arc(cx0, 140, 36, 0.12 * Math.PI, 0.88 * Math.PI); g.fill();
      }
      g.save();
      g.fillStyle = fi === "beard" ? "rgba(236,242,252,0.85)" : "rgba(42,34,48,0.16)";
      [-1, 1].forEach((s) => {
        g.beginPath();
        g.moveTo(cx0, 128);
        g.bezierCurveTo(cx0 + s * 8, 128, cx0 + s * 15, 132.5, cx0 + s * 19, 131.5);
        g.quadraticCurveTo(cx0 + s * 18, 136, cx0 + s * 10, 135);
        g.quadraticCurveTo(cx0 + s * 3.5, 133.5, cx0, 131.5);
        g.closePath(); g.fill();
      });
      g.restore();
    } else if (fi === "clown") {
      const r = g.createRadialGradient(cx0, 117, 2, cx0, 117, 12.5);
      r.addColorStop(0, "rgba(255,70,85,0.52)"); r.addColorStop(1, "rgba(255,70,85,0)");
      g.fillStyle = r; g.beginPath(); g.arc(cx0, 117, 12.5, 0, Math.PI * 2); g.fill();
    }
  }
  function drawEye(g, L, cx, cy, s, blink, skin, joy, far) {
    const iris = LOOK.eyeColors[L.eyes], girl = L.type === "girl";
    g.strokeStyle = INK;
    if (blink || joy || L.eyeStyle === "happy" || (L.eyeStyle === "wink" && s > 0)) {
      const wink = L.eyeStyle === "wink" && s > 0 && !blink && !joy;
      g.lineWidth = (girl ? 5.0 : 4.5) * (far ? 1.2 : 1); g.beginPath();
      if (blink && !joy) { g.moveTo(cx - 12.8, cy + 2.2); g.quadraticCurveTo(cx, cy + 7.8, cx + 12.8, cy + 2.2); }
      else g.arc(cx, cy + (wink ? 9.4 : 7.2), wink ? 13.8 : 12.8, Math.PI * 1.12, Math.PI * 1.88);
      g.stroke();
      if (wink) {
        g.save();
        const ck = g.createRadialGradient(cx, cy + 12.8, 1, cx, cy + 12.8, 14);
        ck.addColorStop(0, "rgba(238,118,128,0.34)"); ck.addColorStop(1, "rgba(238,118,128,0)");
        g.fillStyle = ck; g.beginPath(); g.ellipse(cx, cy + 12.2, 13.5, 6.2, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(154,78,86,0.34)"; g.lineWidth = 1.6;
        g.beginPath(); g.arc(cx, cy + 5.6, 12.6, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
        g.strokeStyle = "rgba(182,82,92,0.36)"; g.lineWidth = 2.0;
        g.beginPath(); g.arc(cx, cy + 13.6, 11.4, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
        g.restore();
      }
      if (girl) lashes(g, cx, cy + (wink ? 3.4 : 2.2), s, true);
      return;
    }
    if (L.eyeStyle === "bean") {
      g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, 9.6, girl ? 14.3 : 13.4, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = U.hex(iris); g.beginPath(); g.ellipse(cx, cy + 5.2, 5.8, 5.8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 2.9, cy - 4.7, 3.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(cx + 2.8, cy + 6.2, 1.7, 0, Math.PI * 2); g.fill();
      if (girl) lashes(g, cx, cy, s, false, 9.6, 14.3);
      return;
    }
    const big = L.eyeStyle === "sparkle" || L.eyeStyle === "bright", wide = L.eyeStyle === "wide", almond = L.eyeStyle === "almond";
    const rx = wide ? 15.6 : almond ? 17.0 : big ? 15.8 : 15.0;
    const ry = (wide ? 13.6 : almond ? 11.4 : big ? 16.0 : 14.6) + (girl ? 0.6 : 0);
    // Large Pixar iris positioned so upper lid naturally overlaps the top 15-26% (no bug-eyed sclera gap)
    const ir = (wide ? 12.2 : almond ? 11.8 : big ? 13.8 : 12.4) + (far ? 1.4 : 0);
    const tilt = almond ? s * -0.15 : 0;
    const shapeEye = () => {
      g.beginPath();
      if (almond) {
        g.save(); g.translate(cx, cy + 0.8); g.rotate(tilt);
        g.moveTo(-rx, 0.8);
        g.quadraticCurveTo(0, -ry * 1.16, rx, -0.6);
        g.quadraticCurveTo(0, ry * 0.96, -rx, 0.8);
        g.closePath();
        g.restore();
      } else {
        g.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2);
      }
    };
    // Warm porcelain sclera with soft upper-lid shadow
    g.fillStyle = "#fbfcff"; shapeEye(); g.fill();
    g.save(); shapeEye(); g.clip();
    const iy = cy - (almond ? 0.6 : big ? 0.6 : 1.0);
    const irisCol = new THREE.Color(iris);
    const irisHi = "#" + irisCol.clone().lerp(WHITE, 0.56).getHexString();
    const irisRim = shade(iris, 0.34);
    const ig = g.createRadialGradient(cx, iy + ir * 0.22, ir * 0.14, cx, iy, ir);
    ig.addColorStop(0, irisHi);
    ig.addColorStop(0.46, U.hex(iris));
    ig.addColorStop(0.84, shade(iris, 0.60));
    ig.addColorStop(1, irisRim);
    g.fillStyle = ig; g.beginPath(); g.arc(cx, iy, ir, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,250,242,0.48)"; g.lineWidth = 2.2;
    g.beginPath(); g.arc(cx, iy, ir * 0.66, Math.PI * 0.16, Math.PI * 0.84); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx, iy, ir * 0.44, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2.0; g.strokeStyle = irisRim; g.beginPath(); g.arc(cx, iy, ir - 0.6, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#191420"; g.beginPath(); g.arc(cx, iy, (big ? 6.6 : 5.9) + (far ? 2.1 : 0), 0, Math.PI * 2); g.fill();
    const lid = g.createLinearGradient(0, cy - ry, 0, cy - ry * 0.14);
    lid.addColorStop(0, "rgba(42,26,48,0.28)"); lid.addColorStop(0.65, "rgba(42,26,48,0.12)"); lid.addColorStop(1, "rgba(42,26,48,0)");
    g.fillStyle = lid; g.fillRect(cx - rx - 2, cy - ry - 2, rx * 2 + 4, ry * 1.15);
    g.restore();
    // Crisp primary catchlight + subtle lower secondary bounce (or Pixar starburst for Starry)
    g.fillStyle = "rgba(255,254,250,0.97)"; g.beginPath(); g.arc(cx - 4.0, cy - 3.2, big ? 4.6 : 3.8, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,252,246,0.78)"; g.beginPath(); g.arc(cx + 3.8, cy + 4.8, big ? 2.4 : 1.8, 0, Math.PI * 2); g.fill();
    if (big) { g.fillStyle = "#fff"; g.beginPath(); g.arc(cx + 5.2, cy - 4.4, 1.5, 0, Math.PI * 2); g.fill(); }
    if (L.eyeStyle === "bright") { g.fillStyle = "rgba(255,255,255,0.96)"; drawStar2D(g, cx + 4.2, cy - 3.4, 4.0, 1.5); g.fill(); }
    g.lineWidth = 1.8; g.strokeStyle = "rgba(104,64,70,0.18)";
    if (!almond) { g.beginPath(); g.ellipse(cx, cy + 1.8, rx * 0.92, ry * 0.92, tilt, Math.PI * 0.14, Math.PI * 0.86); g.stroke(); }
    g.lineWidth = far ? 2.6 : 1.4; g.strokeStyle = far ? "rgba(42,34,48,.82)" : "rgba(58,42,56,.28)";
    if (almond) {
      g.save(); g.translate(cx, cy + 0.8); g.rotate(tilt);
      g.beginPath(); g.moveTo(-rx, 0.8); g.quadraticCurveTo(0, ry * 0.96, rx, -0.6); g.stroke();
      g.strokeStyle = INK; g.lineWidth = (girl ? 5.2 : 4.2) * (far ? 1.2 : 1);
      g.beginPath(); g.moveTo(-rx, 0.8); g.quadraticCurveTo(0, -ry * 1.16, rx, -0.6); g.stroke();
      g.lineWidth = 1.4; g.strokeStyle = "rgba(62,40,52,0.30)";
      g.beginPath(); g.moveTo(-rx * 0.82, -1.8); g.quadraticCurveTo(0, -ry * 1.36, rx * 0.84, -2.8); g.stroke();
      g.restore();
    } else {
      g.beginPath(); g.ellipse(cx, cy, rx, ry, tilt, Math.PI * 0.08, Math.PI * 0.92); g.stroke();
      g.strokeStyle = INK; g.lineWidth = (girl ? 5.2 : 4.2) * (far ? 1.2 : 1);
      g.beginPath(); g.ellipse(cx, cy, rx, ry, tilt, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
      g.lineWidth = 1.4; g.strokeStyle = "rgba(62,40,52,0.32)";
      g.beginPath(); g.ellipse(cx, cy - 2.4, rx * 1.04, ry * 1.05, tilt, Math.PI * 1.14, Math.PI * 1.86); g.stroke();
    }
    if (L.eyeStyle === "sleepy") {
      g.fillStyle = skin; g.beginPath(); g.ellipse(cx, cy, rx + 3.2, ry + 3.2, 0, Math.PI, Math.PI * 2); g.fill();
      g.strokeStyle = INK; g.lineWidth = girl ? 4.8 : 4.1; g.beginPath(); g.moveTo(cx - rx - 0.8, cy); g.lineTo(cx + rx + 0.8, cy); g.stroke();
      if (girl) lashes(g, cx, cy + 9.2, s, true);
      return;
    }
    if (girl) lashes(g, cx, cy, s, false, rx, ry);
  }
  /* Unified smooth winged outer-corner lash sweep along upper lid tangent (zero chunky separated spikes). */
  function lashes(g, cx, cy, s, closed, rx, ry) {
    g.save();
    g.fillStyle = INK; g.lineCap = "round"; g.lineJoin = "round";
    if (closed) {
      const ax = cx + s * 11.4, ay = cy + 0.6;
      g.beginPath();
      g.moveTo(cx + s * 8.6, cy + 2.4);
      g.bezierCurveTo(ax + s * 1.4, ay + 1.2, ax + s * 3.4, ay - 0.6, ax + s * 5.2, ay - 2.2);
      g.bezierCurveTo(ax + s * 2.8, ay + 1.2, ax + s * 0.8, ay + 2.6, cx + s * 8.4, cy + 4.3);
      g.closePath(); g.fill();
      g.restore();
      return;
    }
    const xStart = cx + s * rx * 0.30, yStart = cy - ry * 0.94;
    const xOuter = cx + s * rx * 0.98, yOuter = cy - ry * 0.14;
    const tipX = xOuter + s * 4.8, tipY = yOuter - 3.6;
    g.beginPath();
    g.moveTo(xStart, yStart);
    g.bezierCurveTo(cx + s * rx * 0.78, cy - ry * 0.78, xOuter + s * 0.8, yOuter - 2.4, tipX, tipY);
    g.bezierCurveTo(xOuter + s * 1.8, yOuter - 0.6, xOuter + s * 0.2, yOuter + 1.2, xOuter - s * 0.7, yOuter + 1.4);
    g.bezierCurveTo(cx + s * rx * 0.74, cy - ry * 0.52, xStart + s * 0.5, yStart + 1.3, xStart, yStart + 1.2);
    g.closePath(); g.fill();
    g.restore();
  }
  function drawMouth(g, m, cx, cy, girl) {
    const dark = "#521a28";
    const cavGrad = (topY, botY) => {
      const cg = g.createLinearGradient(cx, topY, cx, botY);
      cg.addColorStop(0, "#3a0e1a"); cg.addColorStop(0.55, "#681f32"); cg.addColorStop(1, "#822840");
      return cg;
    };
    const cornerDimples = (hw, yy) => {
      g.save();
      [-1, 1].forEach((cs) => {
        const dg = g.createRadialGradient(cx + cs * hw, yy, 0.5, cx + cs * hw, yy, 5.4);
        dg.addColorStop(0, "rgba(148,62,74,0.26)"); dg.addColorStop(1, "rgba(148,62,74,0)");
        g.fillStyle = dg; g.beginPath(); g.arc(cx + cs * hw, yy, 5.4, 0, Math.PI * 2); g.fill();
      });
      g.restore();
    };
    g.strokeStyle = dark; g.fillStyle = dark; g.lineWidth = 3.5; g.lineCap = "round";
    if (m === "smile") { cornerDimples(13.4, cy - 0.8); g.beginPath(); g.arc(cx, cy - 8.6, 15.2, Math.PI * 0.16, Math.PI * 0.84); g.stroke(); }
    else if (m === "grin") { cornerDimples(17.0, cy - 2.4); g.beginPath(); g.arc(cx, cy - 12.2, 19.6, Math.PI * 0.14, Math.PI * 0.86); g.stroke(); }
    else if (m === "small") { g.lineWidth = 3.2; g.beginPath(); g.arc(cx, cy - 4.0, 8.2, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
    else if (m === "flat") {
      g.lineWidth = 3.6; g.beginPath(); g.moveTo(cx - 11.0, cy + 1); g.quadraticCurveTo(cx, cy + 1.6, cx + 11.0, cy + 1); g.stroke();
    }
    else if (m === "cat") {
      g.lineWidth = 3.8; g.beginPath();
      g.arc(cx - 6.0, cy - 1.2, 6.0, Math.PI * 0.92, 0, true);
      g.arc(cx + 6.0, cy - 1.2, 6.0, Math.PI, Math.PI * 0.08, true);
      g.stroke();
    }
    else if (m === "tongue") {
      const openSmile = () => {
        g.beginPath();
        g.moveTo(cx - 14.5, cy - 2.2);
        g.quadraticCurveTo(cx, cy - 3.6, cx + 14.5, cy - 2.2);
        g.bezierCurveTo(cx + 14.0, cy + 9.4, cx + 7.2, cy + 12.6, cx, cy + 12.6);
        g.bezierCurveTo(cx - 7.2, cy + 12.6, cx - 14.0, cy + 9.4, cx - 14.5, cy - 2.2);
        g.closePath();
      };
      g.fillStyle = cavGrad(cy - 3, cy + 12); openSmile(); g.fill();
      g.save(); openSmile(); g.clip();
      g.fillStyle = "#ff7896";
      g.beginPath(); g.ellipse(cx + 1.4, cy + 9.6, 8.6, 6.4, -0.06, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,222,232,0.52)"; g.beginPath(); g.ellipse(cx + 0.6, cy + 7.6, 4.4, 2.2, -0.06, 0, Math.PI * 2); g.fill();
      g.restore();
      g.strokeStyle = dark; g.lineWidth = 1.7; openSmile(); g.stroke();
    }
    else if (m === "buck") {
      const buckCav = () => {
        g.beginPath();
        g.moveTo(cx - 14.0, cy - 2.0);
        g.quadraticCurveTo(cx, cy - 3.6, cx + 14.0, cy - 2.0);
        g.bezierCurveTo(cx + 13.5, cy + 8.6, cx + 6.8, cy + 11.8, cx, cy + 11.8);
        g.bezierCurveTo(cx - 6.8, cy + 11.8, cx - 13.5, cy + 8.6, cx - 14.0, cy - 2.0);
        g.closePath();
      };
      g.fillStyle = cavGrad(cy - 3, cy + 12); buckCav(); g.fill();
      g.save(); buckCav(); g.clip();
      [-1, 1].forEach((s) => {
        const tx = cx + s * 2.8 - 2.4, ty = cy - 3.2, w = 4.8, h = 7.4, r = 2.1;
        const tg = g.createLinearGradient(0, ty, 0, ty + h);
        tg.addColorStop(0, "#e3d9cf"); tg.addColorStop(0.55, "#faf7f2"); tg.addColorStop(1, "#fdfbf7");
        g.fillStyle = tg;
        g.beginPath(); g.roundRect ? g.roundRect(tx, ty, w, h, [0, 0, r, r]) : g.rect(tx, ty, w, h);
        g.fill();
        g.strokeStyle = "rgba(90,32,48,0.28)"; g.lineWidth = 1.2; g.stroke();
      });
      g.fillStyle = "#ff7d98"; g.beginPath(); g.ellipse(cx, cy + 10.6, 8.0, 4.2, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      g.strokeStyle = dark; g.lineWidth = 2.4; buckCav(); g.stroke();
    }
    else if (m === "smirk") {
      g.beginPath(); g.moveTo(cx - 11.4, cy + 1.8); g.quadraticCurveTo(cx + 3.6, cy + 7.2, cx + 13.6, cy - 3.8); g.stroke();
      g.save(); g.strokeStyle = "rgba(148,62,74,0.34)"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(cx + 14.2, cy - 4.4, 3.0, Math.PI * 0.72, Math.PI * 1.28); g.stroke(); g.restore();
    }
    else if (m === "frown") { g.beginPath(); g.arc(cx, cy + 10.0, 10.4, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
    else if (m === "o" || m === "whistle") {
      const rx = m === "whistle" ? 4.8 : 6.0, ry = m === "whistle" ? 5.6 : 7.8;
      g.beginPath(); g.ellipse(cx, cy + 1.6, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }
    else { // open / teeth: soft rounded cheerful D-smile with upper-lip cast shadow & scalloped tooth row
      const dPath = () => {
        g.beginPath();
        g.moveTo(cx - 14.8, cy - 2.4);
        g.quadraticCurveTo(cx, cy - 4.4, cx + 14.8, cy - 2.4);
        g.bezierCurveTo(cx + 15.2, cy + 8.6, cx + 7.8, cy + 13.0, cx, cy + 13.0);
        g.bezierCurveTo(cx - 7.8, cy + 13.0, cx - 15.2, cy + 8.6, cx - 14.8, cy - 2.4);
        g.closePath();
      };
      g.fillStyle = cavGrad(cy - 4, cy + 13); dPath(); g.fill();
      g.save(); dPath(); g.clip();
      if (m === "teeth") {
        const tg = g.createLinearGradient(0, cy - 4.4, 0, cy + 4.8);
        tg.addColorStop(0, "#cab7ae"); tg.addColorStop(0.28, "#f0e8e2"); tg.addColorStop(0.65, "#fbf9f6"); tg.addColorStop(1, "#ffffff");
        g.fillStyle = tg;
        g.beginPath();
        g.moveTo(cx - 14.5, cy - 4.6);
        g.lineTo(cx + 14.5, cy - 4.6);
        g.lineTo(cx + 13.8, cy + 1.8);
        g.quadraticCurveTo(cx + 11.2, cy + 3.8, cx + 8.8, cy + 3.2);
        g.quadraticCurveTo(cx + 6.2, cy + 4.4, cx + 3.8, cy + 3.8);
        g.quadraticCurveTo(cx + 1.8, cy + 4.8, cx, cy + 4.0);
        g.quadraticCurveTo(cx - 1.8, cy + 4.8, cx - 3.8, cy + 3.8);
        g.quadraticCurveTo(cx - 6.2, cy + 4.4, cx - 8.8, cy + 3.2);
        g.quadraticCurveTo(cx - 11.2, cy + 3.8, cx - 13.8, cy + 1.8);
        g.closePath(); g.fill();
        g.strokeStyle = "rgba(110,48,66,0.18)"; g.lineWidth = 1.05;
        [0, -4.4, 4.4, -8.8, 8.8].forEach((tx) => {
          g.beginPath(); g.moveTo(cx + tx, cy - 3.0); g.lineTo(cx + tx, cy + 3.8); g.stroke();
        });
        const sh = g.createLinearGradient(0, cy - 4.4, 0, cy + 0.2);
        sh.addColorStop(0, "rgba(62,16,32,0.40)"); sh.addColorStop(0.55, "rgba(72,22,36,0.16)"); sh.addColorStop(1, "rgba(72,22,36,0)");
        g.fillStyle = sh; g.fillRect(cx - 15, cy - 4.4, 30, 4.8);
      }
      g.fillStyle = "#ff7d98"; g.beginPath(); g.ellipse(cx, cy + 10.6, 8.8, 4.8, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      g.strokeStyle = dark; g.lineWidth = 2.0; dPath(); g.stroke();
      cornerDimples(14.8, cy - 2.0);
    }
  }

  /** A small round picture of a face (for buttons). Changes only what's passed in `over`. */
  const faceCv = document.createElement("canvas"); faceCv.width = FW * FS; faceCv.height = FH * FS;
  const faceG = () => { const g = faceCv.getContext("2d"); g.setTransform(FS, 0, 0, FS, 0, 0); return g; };
  /* Where each feature sits in the 256x192 face box: [x, y, width, height] (2:1), for the zoomed option pictures. */
  const ZOOM = { eyes: [26, 42, 204, 102], brows: [26, 12, 204, 102], nose: [64, 86, 128, 64], mouth: [64, 114, 128, 64] };
  /** A wide (2:1) picture of one feature only, zoomed in: zoom = "eyes" | "brows" | "nose" | "mouth". w = canvas pixels
      across (draw it at twice the size it is shown, so it stays crisp). Drawn straight from the face code, not scaled up. */
  function featureThumb(look, over, zoom, w) {
    const L = normLook(Object.assign({}, look, over)), Z = ZOOM[zoom] || ZOOM.eyes, W = w || 320, H = Math.round(W * Z[3] / Z[2]), c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d"), k = W / Z[2];
    g.fillStyle = skinHex(L.skin); g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, -Z[0] * k, -Z[1] * k);
    drawFace(g, L, { only: zoom });
    return c;
  }
  function faceThumb(look, over, size, zoom, w) {
    if (zoom) return featureThumb(look, over, zoom, w);
    const L = normLook(Object.assign({}, look, over)), S = size || 96, c = document.createElement("canvas");
    c.width = c.height = S;
    drawFace(faceG(), L, {});
    const g = c.getContext("2d");
    g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = skinHex(L.skin); g.fillRect(0, 0, S, S);
    g.drawImage(faceCv, 16 * FS, 24 * FS, 224 * FS, 168 * FS, 0, S * 0.125, S, S * 0.75);
    g.restore();
    return c;
  }

  /* ---------- 3D building blocks ----------
     Each kid is 12 draw calls: torso, head (+hair, hat), face, 2 upper arms, 2 forearms (+mitten), 2 thighs,
     2 shins (+boot), shadow. Each is many smooth shapes merged into one mesh with baked vertex colors (E.merge),
     rebuilt only when the part of the look it shows changes. */
  const TAU = Math.PI * 2, V3 = THREE.Vector3;
  const HR = 0.305, HRX = 0.272, HRY = 0.305, HRZ = 0.290, HRY_TOP = 0.312;
  const HEAD_Y = 2.33, HIP = 1.14, HIPX = 0.116, SEAT = 0.64, SH_Y = 1.88, NECK_Y = 2.02;
  const UA = 0.44, FA = 0.46, ARM = UA + FA, TH = 0.55, SHIN = 0.59;
  const HX_S = HRX / 0.4, HY_S = HRY / 0.4, HZ_S = HRZ / 0.4, HSCL = HR / 0.278;
  /* Grade 1..5 stature & age-differentiated child proportions (G1 rounder/cuter head ratio, G5 lean/athletic ~76% of 2.65u door). */
  const GRADE_PROFILES = {
    1: { grade: 1, stature: 0.71, legScale: 0.50, limbWidth: 0.86, torsoScale: 0.54, torsoWidth: 0.85, armScale: 0.52, armWidth: 0.85, headScale: 0.94, headRoundness: 1.07 },
    2: { grade: 2, stature: 0.76, legScale: 0.57, limbWidth: 0.90, torsoScale: 0.61, torsoWidth: 0.90, armScale: 0.59, armWidth: 0.89, headScale: 0.91, headRoundness: 1.04 },
    3: { grade: 3, stature: 0.82, legScale: 0.64, limbWidth: 0.93, torsoScale: 0.68, torsoWidth: 0.94, armScale: 0.66, armWidth: 0.93, headScale: 0.89, headRoundness: 1.01 },
    4: { grade: 4, stature: 0.86, legScale: 0.69, limbWidth: 0.97, torsoScale: 0.72, torsoWidth: 0.97, armScale: 0.71, armWidth: 0.96, headScale: 0.86, headRoundness: 0.99 },
    5: { grade: 5, stature: 0.91, legScale: 0.74, limbWidth: 1.00, torsoScale: 0.76, torsoWidth: 1.00, armScale: 0.75, armWidth: 0.99, headScale: 0.84, headRoundness: 0.98 }
  };
  function gradeProfile(g) {
    const gr = clampGrade(g), p = GRADE_PROFILES[gr];
    const hipY = HIP * p.legScale;
    const shY = hipY + (SH_Y - HIP) * p.torsoScale;
    const neckY = hipY + (NECK_Y - HIP) * p.torsoScale;
    const headY = neckY + (HEAD_Y - NECK_Y) * (p.torsoScale * 0.5 + p.headScale * 0.5);
    const headHeight = 0.585 * p.headScale;
    const height = headY + HRY_TOP * p.headScale;
    return Object.assign({}, p, {
      hipY, shY, neckY, headY, headHeight, height,
      headsTall: +(height / headHeight).toFixed(2),
      headRatio: +(p.headScale / p.stature).toFixed(3)
    });
  }
  /* LOD: new Kid(look, {lod:1}) builds every shape with about half of the triangles (same rig, same API, 12 draw calls),
     for secondary kids. new Kid(look, {lod:2}) is the far kid: about 800 triangles in ONE mesh (2 draw calls with the
     shadow), see colorize2 / skin. LOD is only set while one kid's shapes are being built; the shared shapes are cached
     per level. */
  let LOD = 0;
  const G = (k, f) => E.geo("kid2." + (LOD ? "L" + LOD + "." : "") + k, f);
  const sstep = (a, b, x) => { x = U.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const lerp = U.lerp;

  /** A smooth surface from a function: fn(u, v, out) sets a point for u, v in 0..1. Normals come from the function
      itself (no seams), and always point away from the middle of the shape. o.vs = the v value of each row. */
  function surf(nu, nv, fn, o) {
    o = o || {};
    if (LOD && !o.vs && !o.raw) { const k = LOD > 1 ? 0.4 : 0.62; nu = nu <= 2 ? nu : Math.max(LOD > 1 ? 4 : 5, Math.round(nu * k)); nv = nv <= 2 ? nv : Math.max(3, Math.round(nv * k)); }
    const P = [], N = [], T = [], I = [], p = new V3(), a = new V3(), b = new V3(), c = new V3(), n = new V3(), e = 0.004;
    const nrm = (u, v) => { fn(u + e, v, a); fn(u - e, v, b); a.sub(b); fn(u, Math.min(1, v + e), b); fn(u, Math.max(0, v - e), c); b.sub(c); return n.crossVectors(b, a); };
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = o.vs ? o.vs[j] : j / nv;
      nrm(u, v); if (n.lengthSq() < 1e-16) nrm(u, v < 0.5 ? v + 0.04 : v - 0.04);
      n.normalize(); fn(u, v, p);
      P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); T.push(u, 1 - v); cx += p.x; cy += p.y; cz += p.z;
    }
    const cnt = P.length / 3; let s = 0;
    if (o.center) { cx = o.center[0]; cy = o.center[1]; cz = o.center[2]; } else { cx /= cnt; cy /= cnt; cz /= cnt; }
    for (let i = 0; i < cnt; i++) s += N[i * 3] * (P[i * 3] - cx) + N[i * 3 + 1] * (P[i * 3 + 1] - cy) + N[i * 3 + 2] * (P[i * 3 + 2] - cz);
    const flip = s < 0; if (flip) for (let i = 0; i < N.length; i++) N[i] = -N[i];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const A = j * (nu + 1) + i, B = A + nu + 1; if (flip) I.push(A, A + 1, B, A + 1, B + 1, B); else I.push(A, B, A + 1, A + 1, B, B + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2));
    g.setIndex(I); return g;
  }
  /** A round tube from rings [y, rx, rz (default rx), z offset, x offset], listed along the tube. Radius 0 closes an end. */
  function tube(nu, R, mod, o) {
    const n = R.length - 1;
    return surf(nu, n, (u, v, out) => {
      const t = U.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i, A = R[i], B = R[i + 1], ph = (u - 0.5) * TAU;
      const az = A[2] == null ? A[1] : A[2], bz = B[2] == null ? B[1] : B[2];
      out.set(lerp(A[1], B[1], f) * Math.sin(ph) + lerp(A[4] || 0, B[4] || 0, f), lerp(A[0], B[0], f), lerp(az, bz, f) * Math.cos(ph) + lerp(A[3] || 0, B[3] || 0, f));
      if (mod) mod(out, ph);
    }, o);
  }
  const ball = (w, h) => G("ball" + w + "x" + h, () => LOD > 1 ? new THREE.SphereGeometry(1, Math.max(4, Math.round(w * 0.45)), 3) : LOD ? new THREE.SphereGeometry(1, Math.max(5, Math.round(w * 0.62)), Math.max(4, Math.round(h * 0.62))) : new THREE.SphereGeometry(1, w, h));
  const box = () => G("box", () => new THREE.BoxGeometry(1, 1, 1));
  /** A fluffy (lumpy) ball or ring for fur trim and pom-poms. */
  const fluffBall = () => G("fluffBall", () => surf(8, 5, (u, v, out) => { const th = v * Math.PI, ph = (u - 0.5) * TAU, r = 1 + 0.13 * Math.sin(ph * 4 + th * 3) * Math.sin(th * 5); out.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)).multiplyScalar(r); }));
  /** Multi-tuft fluffy pom-pom cluster (falls back to a single fluffBall at far LOD). */
  const pomGeo = () => G("pomCluster", () => {
    if (LOD > 1) return fluffBall();
    const fb = fluffBall(), pts = [{ g: fb, c: 0xd9e1ee, c2: 0xf7faff, s: 0.86 }];
    [[0, 0.46, 0], [0.40, 0.20, 0.26], [-0.38, 0.22, 0.28], [0.36, 0.16, -0.34], [-0.40, 0.14, -0.32], [0, -0.18, 0.38]].forEach((p, i) => {
      pts.push({ g: fb, c: 0xe6edf7, c2: 0xffffff, p, r: [i * 0.9, i * 1.3, 0], s: 0.48 + (i % 2) * 0.04 });
    });
    return E.merge(pts);
  });
  const ring = (key, R, t, sy, lump, nu, nv) => G("ring." + key, () => surf(nu || 16, nv || 6, (u, v, out) => {
    const ph = (u - 0.5) * TAU, ps = v * TAU, tt = t * (1 + (lump || 0) * Math.sin(ph * 9 + ps * 2) * Math.cos(ps * 3 + ph * 4));
    out.set((R + tt * Math.cos(ps)) * Math.sin(ph), tt * Math.sin(ps) * (sy || 1), (R + tt * Math.cos(ps)) * Math.cos(ph));
  }));

  /* ----- head ----- */
  const NOSE_EL = -0.168, NOSE = new V3(0, Math.sin(NOSE_EL), Math.cos(NOSE_EL));   // where drawFace puts the nose
  /** Unit direction -> point on the sculpted Pixar/Frozen youth head (orbital sockets, brow ridge, 3D nose, lip cushion, chin eminence, oval jaw). */
  function headPt(d, girl, face, chin) {
    chin = chin || "round";
    const x = d.x, y = d.y, z = d.z, t = y < 0 ? -y : 0, up = y > 0 ? y : 0;
    const az = Math.atan2(x, z), aaz = Math.abs(az), el = Math.asin(U.clamp(y, -1, 1));
    const temple = 0.068 * Math.exp(-Math.pow(el - 0.22, 2) / 0.085) * Math.exp(-Math.pow(aaz - 1.05, 2) / 0.42);
    const browFlat = 0.026 * Math.exp(-Math.pow(el - 0.30, 2) / 0.10) * Math.exp(-aaz * aaz / 0.36);
    const orbital = 0.096 * Math.exp(-Math.pow(el - 0.015, 2) / 0.036) * Math.exp(-Math.pow(aaz - 0.39, 2) / 0.064);
    const nasion = 0.038 * Math.exp(-Math.pow(el - 0.10, 2) / 0.015) * Math.exp(-az * az / 0.048);
    const browRidge = 0.064 * Math.exp(-Math.pow(el - 0.215, 2) / 0.020) * Math.exp(-aaz * aaz / 0.34);
    const cheek = (girl ? 0.086 : 0.075) * Math.exp(-Math.pow(el + 0.21, 2) / 0.062) * Math.exp(-Math.pow(aaz - 0.56, 2) / 0.23);
    const zygoPlane = 0.012 * Math.exp(-Math.pow(el + 0.06, 2) / 0.042) * Math.exp(-Math.pow(aaz - 0.90, 2) / 0.13);
    const domeTaper = 0.034 * sstep(0.35, 0.92, up) * Math.sin(aaz);
    let r = 1 - orbital - nasion + browRidge + cheek - zygoPlane;
    if (face) {
      const c = d.dot(NOSE);
      if (c > 0.62) { const a = Math.acos(Math.min(1, c)); r += 0.088 * Math.exp(-a * a / 0.048); }
      const bridge = Math.exp(-Math.pow(el + 0.04, 2) / 0.026) * Math.exp(-az * az / 0.034);
      const ala = Math.exp(-Math.pow(el + 0.19, 2) / 0.012) * Math.exp(-Math.pow(aaz - 0.11, 2) / 0.008);
      const subNasal = Math.exp(-Math.pow(el + 0.255, 2) / 0.006) * Math.exp(-az * az / 0.036);
      const upperPillow = Math.exp(-Math.pow(el + 0.32, 2) / 0.016) * Math.exp(-az * az / 0.16);
      const lowerPillow = Math.exp(-Math.pow(el + 0.44, 2) / 0.018) * Math.exp(-az * az / 0.18);
      const mentoFold = Math.exp(-Math.pow(el + 0.56, 2) / 0.030) * Math.exp(-az * az / 0.22);
      r += 0.040 * bridge + 0.014 * ala - 0.016 * subNasal + 0.006 * upperPillow + 0.005 * lowerPillow - 0.004 * mentoFold;
    }
    const chinEminence = 0.058 * Math.exp(-Math.pow(el + 0.76, 2) / 0.068) * Math.exp(-az * az / 0.24);
    r += chinEminence;
    const jawTap = Math.pow(t, 1.32), frontMask = Math.exp(-aaz * aaz / 0.34), chinDrop = sstep(0.42, 0.96, t) * frontMask;
    const underJawCut = sstep(0.64, 0.98, t) * (1 - frontMask * 0.85) * 0.042;
    let sx = 0.908 * (1 - temple - domeTaper - (girl ? 0.175 : 0.155) * jawTap);
    let sy = lerp(0.885, 0.990, sstep(-0.18, 0.18, y)) - underJawCut;
    let sz = 0.946 * (1 - browFlat - 0.075 * t);
    if (chin === "pointed") {
      sx -= 0.064 * sstep(0.24, 0.90, t);
      sy += 0.040 * chinDrop;
      sz += 0.036 * chinDrop;
    } else if (chin === "square") {
      const jawCorner = Math.exp(-Math.pow(t - 0.56, 2) / 0.085) * Math.exp(-Math.pow(aaz - 0.82, 2) / 0.20);
      sx += 0.062 * jawTap + 0.068 * jawCorner;
      sz += 0.034 * jawCorner + 0.030 * chinDrop;
      sy -= 0.036 * sstep(0.70, 1.0, t) * Math.exp(-aaz * aaz / 0.48);
    } else if (chin === "wide") {
      sx += 0.084 * jawTap + 0.044 * Math.exp(-Math.pow(t - 0.42, 2) / 0.12) * Math.sin(aaz);
      sz += 0.036 * sstep(0.25, 0.90, t) * Math.cos(az * 0.5);
    } else {
      sz += 0.032 * chinDrop;
    }
    return d.set(x * sx * r, y * sy * r, z * sz * r).multiplyScalar(HR);
  }
  const skullPt = (out, th, ph, mult) => {
    const s = Math.sin(th), m = mult == null ? 1 : mult;
    return out.set(s * Math.sin(ph) * HRX * m, Math.cos(th) * HRY * m, s * Math.cos(ph) * HRZ * m);
  };
  const dir = (out, th, ph) => out.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
  const headGeo = (girl, chin) => {
    chin = chin || "round";
    return G("head" + girl + "." + chin, () => {
      if (LOD > 1) return surf(10, 6, (u, v, out) => { headPt(dir(out, v * Math.PI, (u - 0.5) * TAU), girl, true, chin); }, { raw: true });
      const nv = 24, vs = [];
      for (let j = 0; j <= nv; j++) {
        const t = j / nv;
        vs.push(t <= 0.5 ? t * 1.12 : 0.56 + (t - 0.5) * 0.88);
      }
      return surf(36, nv, (u, v, out) => { headPt(dir(out, v * Math.PI, (u - 0.5) * TAU), girl, true, chin); }, { vs });
    });
  };
  const faceGeo = (girl, chin) => { chin = chin || "round"; return G("face" + girl + "." + chin, () => surf(LOD > 1 ? 10 : 28, LOD > 1 ? 8 : 18, (u, v, out) => { headPt(dir(out, 0.85 + v * 1.35, (u - 0.5) * 1.54), girl, true, chin).multiplyScalar(1.018); })); };
  /* Sculpted plump ear: smooth rounded outer helix + warm concha + rounded plump ear lobe. */
  const earGeo = (s) => G("ear4." + s, () => E.merge([
    { g: ball(14, 10), c: 0xf7dfda, c2: 0xfff4f0, r: [0.06, -s * 0.20, 0], s: [1.06, 1.24, 0.96] },
    { g: ring("earHelix3", 0.62, 0.26, 1.22, 0, 16, 8), c: 0xf7e4df, c2: 0xfff6f2, p: [s * 0.14, 0.06, -0.04], r: [0.10, -s * 0.34, 0], s: [0.80, 1.06, 0.74] },
    { g: ball(9, 7), c: 0xdfa69e, c2: 0xf2ccc5, p: [s * 0.34, -0.02, 0.10], r: [0, -s * 0.20, 0], s: [0.46, 0.62, 0.48] },
    { g: ball(10, 7), c: 0xf7e3df, c2: 0xfff5f2, p: [s * 0.04, -0.72, 0.08], s: [0.80, 0.66, 0.66] }
  ]));
  /** Thin sculpted 3D curved eyebrow resting flush on the sculpted brow ridge. */
  const brow3dGeo = (style, girl, chin, s, wink) => G("brow3d3." + style + "." + girl + "." + (chin || "round") + "." + s + "." + (wink ? 1 : 0), () => {
    const half = girl ? 15.0 : 16.5, thick = style === "thick" || style === "bold" || style === "bushy";
    const rBase = (girl ? 0.0060 : 0.0072) * (
      style === "bushy" ? 1.52 :
      style === "bold" ? 1.34 :
      style === "thin" ? 0.62 :
      (style === "soft" || style === "gentle") ? 1.00 : 0.95
    );
    const archOffset = (t) => {
      if (wink) return 14.5 + (t - 0.5) * 7.5 + 1.2 * Math.sin(t * Math.PI);
      if (style === "ready") return lerp(3.2, -3.4, t) - 1.4 * Math.sin(t * Math.PI);
      if (style === "bold") return lerp(1.8, 2.0, t) - (girl ? 4.4 : 2.8) * Math.sin(t * Math.PI);
      if (style === "thin") return lerp(1.2, 1.6, t) - (girl ? 3.2 : 1.8) * Math.sin(t * Math.PI);
      if (style === "raised") return lerp(-4.2, -3.8, t) - (girl ? 6.5 : 5.2) * Math.sin(t * Math.PI);
      if (style === "arched" || style === "arch") return lerp(2.6, 2.2, t) - (girl ? 8.2 : 6.6) * Math.sin(Math.pow(t, 0.78) * Math.PI);
      if (style === "bushy") return lerp(1.4, 2.2, t) - 2.6 * Math.sin(t * Math.PI);
      if (style === "gentle" || style === "straight") return lerp(0.6, 1.8, t) - 1.2 * Math.sin(t * Math.PI);
      if (style === "curved") return lerp(2.8, 3.4, t) - (girl ? 6.8 : 5.4) * Math.sin(t * Math.PI);
      if (style === "angled") return t < 0.64 ? lerp(2.2, -4.6, t / 0.64) : lerp(-4.6, 0.8, (t - 0.64) / 0.36);
      if (style === "surprised") return -1.5 - 5.5 * Math.sin(t * Math.PI);
      if (style === "worried") return lerp(-4.2, 2.8, t);
      if (style === "flat") return 1.6;
      return lerp(1.6, 2.0, t) - (girl ? 5.2 : 3.4) * Math.sin(t * Math.PI);
    };
    const pt = (v, out) => {
      const t = s < 0 ? 1 - v : v;
      const dx = lerp(46 - half, 46 + half, t) * s, ph = (dx * 1.42 / 256) * 1.54;
      const th = 1.142 + archOffset(t) * 0.0073;
      return headPt(dir(out, th, ph), girl, true, chin).multiplyScalar(1.028);
    };
    const c = new V3(), a = new V3(), b = new V3(), n1 = new V3(), n2 = new V3(), tng = new V3();
    return surf(LOD ? 5 : 8, LOD ? 6 : 10, (u, v, out) => {
      const t = s < 0 ? 1 - v : v;
      pt(v, c); pt(Math.min(1, v + 0.015), a); pt(Math.max(0, v - 0.015), b);
      tng.subVectors(a, b).normalize();
      n1.copy(c).normalize();
      n2.crossVectors(tng, n1).normalize();
      const ph = u * TAU, env = Math.sin(Math.pow(t, 0.65) * Math.PI);
      const r = rBase * (0.28 + 0.72 * env) * (1 - 0.25 * t);
      out.copy(c).addScaledVector(n2, Math.cos(ph) * r * 1.10).addScaledVector(n1, Math.sin(ph) * r * 0.58);
    }, { center: [s * 0.09, 0.06, 0.24] });
  });

  /* ----- hair -----
     A style = a thick shell over the skull (its edge is the hairline, different all around the head) plus sculpted
     multi-lock shapes (bangs, curved tufts, waves, curls, puffs, locs, buns, braids, quiffs, cornrows). ph = around (0 = front), th = down from top. */
  function knots(x, K) {
    if (x <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) if (x <= K[i][0]) { const t = (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (1 - Math.cos(t * Math.PI)) / 2; }
    return K[K.length - 1][1];
  }
  const lumps = (ph, th) => Math.sin(ph * 7 + th * 5) * Math.sin(th * 9 + ph * 2) * Math.min(1, th * 2.5);
  const FULL_HATS = { beanie: 1, beanie_muffs: 1, bear: 1, ushanka: 1, wizard: 1, santa: 1, elf: 1 };
  const BAND_HATS = { earmuffs: 1, cat: 1, antlers: 1 };
  const HS = {
    short:     { e: [0.96, 1.13, 1.56, 1.48, 2.00, 2.22], t: [0.12, 0.17, 0.08, 0.10], k: 0.72, gr: [0.028, 10, 2.2], sweep: 0.08, scal: 0.016, partPh: -0.35 },
    buzz:      { e: [0.96, 1.12, 1.48, 1.42, 1.94, 2.18], t: [0.038, 0.044, 0.032, 0.036], k: 0.95, gr: [0.005, 14, 0], scal: 0.008 },
    spiky:     { e: [0.96, 1.11, 1.50, 1.44, 1.98, 2.20], t: [0.11, 0.13, 0.07, 0.09], k: 0.72, gr: [0.026, 9, 1.4], scal: 0.022 },
    curly:     { e: [0.96, 1.14, 1.54, 1.50, 2.00, 2.20], t: [0.16, 0.20, 0.15, 0.17], k: 0.80, gr: [0.018, 9, 2], lump: 0.065, scal: 0.018 },
    afro:      { e: [0.95, 1.20, 1.72, 1.80, 2.04, 2.18], t: [0.16, 0.26, 0.22, 0.24], k: 0.62, gr: [0, 1, 0], lump: 0.04, nu: 18, nS: 7 },
    long:      { e: [0.95, 1.17, 1.76, 1.95, 2.04, 2.12], t: [0.11, 0.15, 0.11, 0.12], k: 0.78, gr: [0.022, 9, 0.8], part: 1, drop: [0.38, 0.22, 0.82], curl: 0.13, flare: 0.07 },
    bob:       { e: [0.98, 1.15, 1.72, 1.92, 2.02, 2.10], t: [0.12, 0.16, 0.13, 0.14], k: 0.85, gr: [0.024, 10, 0], drop: [0.17, 0.02, 0.86], curl: 0.22, flare: 0.10, scal: 0.015 },
    ponytail:  { e: [0.96, 1.13, 1.54, 1.46, 2.00, 2.22], t: [0.10, 0.12, 0.07, 0.08], k: 0.76, gr: [0.024, 12, 0.5], sweep: 0.08, scal: 0.014, part: 1 },
    buns:      { e: [0.96, 1.14, 1.52, 1.44, 2.00, 2.20], t: [0.09, 0.11, 0.07, 0.08], k: 0.76, gr: [0.022, 11, 0], part: 1, scal: 0.012 },
    braids:    { e: [0.96, 1.16, 1.56, 1.52, 2.00, 2.16], t: [0.10, 0.12, 0.09, 0.09], k: 0.76, gr: [0.024, 11, 0.4], part: 1, scal: 0.012 },
    fluffy:    { e: [0.98, 1.16, 1.58, 1.48, 2.00, 2.20], t: [0.14, 0.18, 0.12, 0.13], k: 0.76, gr: [0.028, 9, 1.8], sweep: 0.07, scal: 0.022 },
    wavy:      { e: [0.96, 1.17, 1.74, 1.94, 2.04, 2.14], t: [0.11, 0.15, 0.12, 0.13], k: 0.80, gr: [0.024, 9, 1.2], part: 1, drop: [0.31, 0.14, 0.85], curl: 0.08, flare: 0.12, wave: 0.036 },
    puffs:     { e: [0.96, 1.14, 1.50, 1.42, 1.98, 2.18], t: [0.07, 0.09, 0.06, 0.07], k: 0.82, gr: [0.014, 12, 0], part: 1 },
    curls:     { e: [0.97, 1.15, 1.54, 1.48, 1.98, 2.16], t: [0.14, 0.18, 0.14, 0.15], k: 0.78, gr: [0.022, 9, 2], lump: 0.055, scal: 0.02 },
    fade:      { e: [0.96, 1.13, 1.50, 1.42, 1.96, 2.16], t: [0.045, 0.055, 0.026, 0.03], k: 0.92, gr: [0, 1, 0], scal: 0.008 },
    spacebuns: { e: [0.96, 1.16, 1.66, 1.82, 2.00, 2.12], t: [0.10, 0.12, 0.10, 0.11], k: 0.78, gr: [0.022, 10, 0], part: 1, drop: [0.31, 0.14, 0.94], curl: 0.14, flare: 0.06 },
    halfup:    { e: [0.96, 1.17, 1.70, 1.84, 2.02, 2.14], t: [0.10, 0.14, 0.11, 0.12], k: 0.78, gr: [0.022, 10, 0], part: 1, drop: [0.34, 0.17, 0.90], curl: 0.14, flare: 0.06 },
    locs:      { e: [0.96, 1.14, 1.52, 1.46, 1.98, 2.16], t: [0.09, 0.12, 0.08, 0.09], k: 0.78, gr: [0.026, 12, 0], part: 1 },
    sidepart:  { e: [0.96, 1.13, 1.54, 1.46, 2.00, 2.22], t: [0.095, 0.145, 0.068, 0.08], k: 0.78, gr: [0.026, 11, 1.8], sweep: 0.09, scal: 0.012, partPh: -0.44 },
    crew:      { e: [0.95, 1.12, 1.48, 1.42, 1.96, 2.20], t: [0.10, 0.125, 0.030, 0.034], k: 0.88, gr: [0.016, 16, 0.8], scal: 0.008, undercut: 0.35 },
    undercut:  { e: [0.95, 1.13, 1.50, 1.44, 1.98, 2.20], t: [0.14, 0.18, 0.026, 0.028], k: 0.86, gr: [0.022, 12, 1.2], scal: 0.010, undercut: 1 },
    shaggy:    { e: [0.97, 1.17, 1.62, 1.64, 2.02, 2.22], t: [0.13, 0.17, 0.13, 0.14], k: 0.74, gr: [0.028, 9, 2.2], sweep: 0.09, scal: 0.024 },
    pomp:      { e: [0.95, 1.12, 1.50, 1.44, 1.98, 2.20], t: [0.10, 0.14, 0.052, 0.064], k: 0.84, gr: [0.020, 12, 1.2], scal: 0.010 },
    cornrows:  { e: [0.96, 1.14, 1.48, 1.40, 1.96, 2.16], t: [0.036, 0.042, 0.030, 0.034], k: 0.92, gr: [0.005, 16, 0], scal: 0.008 }
  };
  /** How much of its length hanging hair keeps: a small body gets shorter hair (the head hardly shrinks, the body does), and with a
      backpack on, the back of it ends above the pack instead of burying it. Gives [sides, back]. */
  function hairLen(style, grade, pack) {
    const o = HS[style]; if (!o.drop) return [1, 1];
    const P = GRADE_PROFILES[clampGrade(grade)], room = ((NECK_Y - 1.79) * P.torsoScale + (HEAD_Y - NECK_Y) * (P.torsoScale + P.headScale) / 2) / P.headScale - 0.14;
    const side = Math.round(Math.min(1, P.torsoScale / 0.68) * 50) / 50; return [side, pack ? Math.min(side, Math.round(room / (o.drop[0] + o.drop[1]) * 50) / 50) : side];
  }
  const HAIR_MIN = 0.030, sk3 = new V3();   // the thinnest hair, as a share of the head's radius: below this the scalp shows through
  function shellGeo(style, girl, chin, len) {
    chin = chin || "round"; len = len || [1, 1];
    const o = HS[style];
    return G("hair2." + style + girl + "." + chin + (len[0] * len[1] === 1 ? "" : "." + len), () => {
      const K = [0, 0.8, 1.22, 1.57, 1.95, Math.PI].map((x, i) => [x, o.e[i]]), t = o.t;
      const edge = (ph) => knots(Math.abs(ph), K) + 0.042 * Math.exp(-Math.pow((Math.abs(ph) - 1.40) / 0.28, 2)) + (o.sweep ? o.sweep * Math.sin(ph * 1.7 + 0.4) * sstep(1.2, 0.3, Math.abs(ph)) : 0) + (o.scal ? o.scal * Math.sin(ph * 7) : 0);
      const drop = (ph) => lerp(len[0], len[1], sstep(1.5, 2.3, Math.abs(ph))) * (o.drop ? o.drop[0] * sstep(o.drop[2], o.drop[2] + 0.5, Math.abs(ph)) + o.drop[1] * sstep(1.9, 2.7, Math.abs(ph)) : 0);
      const far = LOD > 1, thinnest = far ? 0.065 : HAIR_MIN, nS = far ? 4 : LOD ? (o.nS ? Math.max(4, o.nS - 2) : (o.drop ? 8 : 9)) : (o.nS || (o.drop ? 10 : 12)), nH = o.drop ? (far ? 2 : LOD ? 4 : 6) : 1, vl = o.drop ? 0.6 : 0.88, vs = [];
      const nu = far ? 10 : LOD ? Math.min(24, o.nu || 24) : (o.nu || 36);
      for (let i = 0; i <= nS; i++) vs.push(i / nS * vl);
      for (let i = 1; i <= nH; i++) vs.push(vl + (1 - vl) * i / nH);
      return surf(nu, nS + nH, (u, v, out) => {
        const ph = (u - 0.5) * TAU, a = Math.abs(ph), k = Math.min(1, v / vl), th = k * edge(ph), s = v > vl ? (v - vl) / (1 - vl) : 0;
        const side = a < 0.8 ? lerp(t[0], t[2], sstep(0, 0.8, a)) : lerp(t[2], t[3], sstep(1.2, 2.4, a));
        let T = lerp(t[1], side, sstep(0.45, 1.35, th));
        if (o.undercut) {
          const topFade = (1 - sstep(0.54, 0.84, a)) * (1 - sstep(0.68, 0.98, th));
          T = lerp(T, lerp(t[2], t[1], topFade), o.undercut);
        }
        if (o.lump) T += o.lump * lumps(ph, th);
        const thin = Math.min(1, Math.max(0, T) / 0.06);   // grooves get shallower where the hair is short, or they would cut through to the skin
        T += o.gr[0] * thin * (1 - 0.55 * s) * Math.sin(ph * o.gr[1] + th * o.gr[2]) * Math.min(1, th * 2);
        if (o.part || o.partPh != null) {
          const pp = o.partPh || 0;
          T -= 0.048 * Math.exp(-Math.pow(ph - pp, 2) / 0.015) * sstep(0.06, 0.42, th);
          T += 0.020 * Math.sin((ph - pp) * 5 + th * 2.2) * sstep(0.10, 0.65, th) * (1 - 0.5 * s);
          T += 0.018 * Math.exp(-Math.pow(Math.abs(ph - pp) - 0.34, 2) / 0.08) * sstep(0.10, 0.55, th);
        } else if (style === "crew" || style === "pomp" || style === "undercut") {
          T += 0.018 * thin * Math.sin(ph * 8 + th * 1.4) * sstep(0.14, 0.68, th);
        }
        T *= 1 - (1 - o.k * 0.85) * k * k;
        if (a > 1.75 && !o.drop) T *= lerp(1, 0.34, sstep(0.68, 1, k) * sstep(1.75, 2.55, a));
        const dr = drop(ph), w = sstep(0, 0.12, dr);
        T *= 1 - s * (1 - w);
        if (s > 0.72 && dr > 0) T *= 1 - 0.65 * sstep(0.72, 1, s);
        headPt(dir(out, th, ph), girl, false, chin).multiplyScalar(1 + Math.max(thinnest, T));   // (the far kid's skull has big flat faces that stick out more)
        if (s > 0 && dr > 0) {
          let q = 1 + (o.flare || 0) * Math.sin(Math.PI * s) - (o.curl || 0) * s * s;
          if (o.wave) q += o.wave * Math.sin(s * Math.PI * 2.4 + Math.abs(ph) * 2.2);
          out.y -= dr * s; out.x *= q; out.z *= q;
          const r = out.length(), sk = headPt(sk3.copy(out).divideScalar(r), girl, false, chin).length() * (1 + thinnest);
          if (r < sk) out.multiplyScalar(sk / r);   // ends that curl in stop at the cheek
        }
        if (o.off) { out.x += o.off[0]; out.y += o.off[1]; out.z += o.off[2]; }
      }, { vs });
    });
  }
  /** A part sitting on the oval skull at direction (ph, th), r skull radii out, its y axis pointing outward (plus lean). */
  function onHead(geo, ph, th, r, scale, lean) {
    const d = dir(new V3(), th, ph), up = d.clone(), s = scale == null ? 1 : scale;
    if (lean) up.add(new V3(lean[0], lean[1], lean[2])).normalize();
    skullPt(d, th, ph, r);
    return { g: geo, m: new THREE.Matrix4().compose(d, new THREE.Quaternion().setFromUnitVectors(E.UP, up), typeof s === "number" ? new V3(s, s, s) : new V3(s[0], s[1], s[2])), o: [d.x, d.y, d.z] };
  }
  /** A hanging lock anchored at (ph, th) on the skull, -y pointing down, +z pointing away from the face/head. */
  function hangOnHead(geo, girl, ph, th, r, scale, out, sweep, chin) {
    const pos = headPt(dir(new V3(), th, ph), girl, false, chin).multiplyScalar(r == null ? 1.07 : r);
    const s = scale == null ? 1 : scale, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(out || 0), ph, sweep || 0, "YXZ"));
    return { g: geo, m: new THREE.Matrix4().compose(pos, q, typeof s === "number" ? new V3(s, s, s) : new V3(s[0], s[1], s[2])), o: [pos.x, pos.y, pos.z] };
  }
  function bakeLockShade(g, fn) {
    const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) {
      const k = fn(uv.getX(i), 1 - uv.getY(i));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }
  const tuftGeo = () => G("tuft", () => {
    const g = surf(LOD > 1 ? 4 : LOD ? 6 : 10, LOD > 1 ? 3 : LOD ? 4 : 7, (u, v, out) => {
      const ph = u * TAU, r = (0.040 + 0.058 * Math.sin(v * Math.PI * 0.82)) * Math.max(0.14, 1 - Math.pow(v, 1.45));
      const rib = 1 + 0.12 * Math.cos(ph * 2);
      out.set(Math.cos(ph) * r * 1.25 * rib, 0.155 * v - 0.016, Math.sin(ph) * r * 0.85 * rib + 0.048 * v * v);
    });
    return bakeLockShade(g, (u, v) => 0.78 + 0.24 * v + 0.06 * Math.sin(u * TAU));
  });
  const bangGeo = (side) => G("bang." + side, () => {
    const g = surf(LOD ? 5 : 10, LOD ? 4 : 8, (u, v, out) => {
      const ph = u * TAU, tip = Math.max(0.05, Math.pow(Math.sin(Math.pow(v, 0.68) * Math.PI), 0.84)), w = 0.056 * tip, thk = 0.013 * tip * (1 - 0.38 * v);
      const cx = side * 0.036 * sstep(0.08, 1, v), cy = -0.096 * v, cz = 0.008 * Math.sin(v * Math.PI * 0.85) - 0.006 * v * v;
      out.set(cx + Math.cos(ph) * w, cy, cz + Math.sin(ph) * thk);
    });
    return bakeLockShade(g, (u, v) => 0.84 + 0.16 * Math.sin(v * Math.PI) + 0.04 * Math.sin(u * TAU));
  });
  const waveLockGeo = (len, amp, side) => G("wlock." + len + "." + amp + "." + side, () => {
    const vs = LOD ? [0, 0.2, 0.4, 0.6, 0.78, 0.90, 1] : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78, 0.86, 0.93, 0.98, 1];
    const g = surf(LOD ? 4 : 9, vs.length - 1, (u, v, out) => {
      const ph = u * TAU, body = Math.max(0.22, Math.pow(Math.sin(Math.min(0.66, v * 0.78) * Math.PI), 0.46));
      const cap = v > 0.78 ? Math.sqrt(Math.max(0.0064, 1 - Math.pow((v - 0.78) / 0.22, 2))) : 1;
      const tip = body * cap, w = 0.052 * tip, thk = 0.031 * tip, ampFade = 1 - 0.35 * sstep(0.75, 1, v);
      const cx = side * 0.026 * sstep(0.2, 1, v) + amp * 0.7 * ampFade * Math.sin(v * Math.PI * 2.2), cy = -len * 0.74 * v, cz = amp * 0.5 * ampFade * Math.cos(v * Math.PI * 2.1) - amp * 0.28;
      out.set(cx + Math.cos(ph) * w, cy, cz + Math.sin(ph) * thk);
    }, { vs });
    return bakeLockShade(g, (u, v) => 0.80 + 0.16 * Math.sin(v * Math.PI) + 0.08 * Math.sin(v * Math.PI * 2.2) + 0.06 * Math.sin(u * TAU));
  });
  const curlGeo = () => G("curlCoil2", () => {
    const g = surf(LOD ? 5 : 10, LOD ? 6 : 12, (u, v, out) => {
      const ph = u * TAU, r = 0.036 * (0.48 + 0.56 * Math.sin(v * Math.PI * 0.92)) * (v > 0.92 ? 0.36 : 1);
      const rib = 1 + 0.10 * Math.cos(ph * 3 + v * 10);
      const a = v * 6.4, cx = 0.022 * Math.cos(a), cz = 0.022 * Math.sin(a), cy = -0.128 * v;
      out.set(cx + Math.cos(ph) * r * 1.12 * rib, cy, cz + Math.sin(ph) * r * 0.94 * rib);
    });
    return bakeLockShade(g, (u, v) => 0.78 + 0.22 * Math.sin(v * Math.PI) + 0.08 * Math.cos(u * TAU));
  });
  const braidCrownArchGeo = (girl, chin) => G("braidArch." + girl + "." + (chin || "round"), () => {
    const c = new V3(), a = new V3(), b = new V3(), up = new V3(), sideV = new V3(), norm = new V3();
    const archPt = (v, out) => {
      const ph = lerp(-1.32, 1.32, v), th = 0.62 - 0.10 * Math.cos(ph * 1.15);
      return headPt(dir(out, th, ph), girl, false, chin).multiplyScalar(1.032);
    };
    const g = surf(LOD > 1 ? 6 : LOD ? 8 : 12, LOD > 1 ? 10 : LOD ? 16 : 26, (u, v, out) => {
      archPt(v, c); archPt(Math.min(1, v + 0.015), a); archPt(Math.max(0, v - 0.015), b);
      up.subVectors(a, b).normalize();
      norm.copy(c).normalize();
      sideV.crossVectors(up, norm).normalize();
      const ph = u * TAU, env = Math.sin(Math.pow(v, 0.72) * Math.PI);
      const r = 0.036 * Math.max(0.24, env) * (1 + 0.14 * Math.cos(ph * 3 + v * 26));
      out.copy(c).addScaledVector(sideV, Math.cos(ph) * r * 1.15).addScaledVector(norm, Math.sin(ph) * r * 0.78);
    });
    return bakeLockShade(g, (u, v) => 0.80 + 0.20 * (0.5 + 0.5 * Math.cos(u * TAU * 3 + v * 26)) + 0.06 * Math.sin(v * Math.PI));
  });
  const puffGeo = () => G("puffCloud", () => {
    const g = surf(LOD > 1 ? 6 : LOD ? 8 : 14, LOD > 1 ? 4 : LOD ? 5 : 9, (u, v, out) => {
      const th = v * Math.PI, ph = (u - 0.5) * TAU, r = 1 + 0.14 * Math.sin(ph * 5 + th * 3) * Math.sin(th * 4);
      out.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)).multiplyScalar(r);
    });
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, y, z) || 1;
      const k = U.clamp(0.84 + (r - 1) * 0.9 + 0.12 * y, 0.72, 1.12);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });
  const highTopGeo = () => G("highTop", () => {
    const R = [[0.10, 0.185], [0.20, 0.228], [0.33, 0.238], [0.365, 0.232], [0.39, 0.192], [0.40, 0.105], [0.405, 0]], g = tube(LOD > 1 ? 8 : LOD ? 12 : 22, R, (p, ph) => {
      p.x *= 0.90; p.z *= 1.05;
      if (p.y > 0.18 && p.y < 0.38) { const k = 1 + 0.025 * Math.sin(ph * 12 + p.y * 55); p.x *= k; p.z *= k; }
    });
    return g;
  });
  const locGeo = (len) => G("loc." + len, () => {
    const g = surf(LOD > 1 ? 4 : LOD ? 5 : 8, LOD ? 5 : 11, (u, v, out) => {
      const ph = u * TAU, r = v > 0.96 ? 0.006 : 0.028 * (1 - 0.18 * v) * (1 + 0.16 * Math.abs(Math.sin(v * Math.PI * 7)));
      out.set(Math.cos(ph) * r, -len * 0.72 * v, Math.sin(ph) * r + 0.028 * v * v);
    });
    return bakeLockShade(g, (u, v) => 0.76 + 0.24 * Math.abs(Math.sin(v * Math.PI * 7)) + 0.06 * Math.sin(u * TAU));
  });
  const pompGeo = () => G("pompCrest", () => {
    const g = surf(LOD > 1 ? 6 : LOD ? 8 : 14, LOD > 1 ? 5 : LOD ? 7 : 12, (u, v, out) => {
      const ph = u * TAU, env = Math.max(0.06, Math.sin(Math.pow(v, 0.74) * Math.PI));
      const w = 0.114 * env, h = 0.068 * env, rib = 1 + 0.065 * Math.cos(ph * 5) * (Math.sin(ph) > 0 ? 1 : 0.2);
      const cy = lerp(-0.028, 0.007, v) + 0.118 * Math.sin(Math.pow(v, 0.65) * Math.PI * 0.92);
      const cz = lerp(0.165, -0.150, v) + 0.042 * Math.sin(v * Math.PI * 0.88);
      out.set(Math.cos(ph) * w * rib, cy + Math.sin(ph) * h * rib, cz);
    });
    return bakeLockShade(g, (u, v) => 0.78 + 0.24 * Math.sin(v * Math.PI) + 0.08 * Math.sin(u * TAU));
  });
  const cornrowGeo = (girl, chin, lat) => {
    chin = chin || "round";
    return G("cornrow." + girl + "." + chin + "." + lat, () => {
      const cl = Math.cos(lat), sl = Math.sin(lat), c = new V3(), n = new V3(), b = new V3();
      const g = surf(LOD > 1 ? 4 : LOD ? 5 : 7, LOD > 1 ? 8 : LOD ? 12 : 20, (u, v, out) => {
        const s = lerp(0.92, -1.82, v);
        n.set(sl, cl * Math.cos(s), cl * Math.sin(s)).normalize();
        c.copy(n);
        headPt(c, girl, false, chin).multiplyScalar(1.032);
        b.set(cl, -sl * Math.cos(s), -sl * Math.sin(s)).normalize();
        const ph = u * TAU, end = Math.min(1, Math.sin(v * Math.PI) * 3.8 + 0.08);
        const r = 0.017 * end * (1 + 0.26 * Math.abs(Math.sin(v * Math.PI * 13 + u * Math.PI)));
        out.copy(c).addScaledVector(b, Math.cos(ph) * r).addScaledVector(n, Math.sin(ph) * r * 0.85);
      });
      return bakeLockShade(g, (u, v) => 0.74 + 0.26 * Math.abs(Math.sin(v * Math.PI * 13 + u * Math.PI)) + 0.06 * Math.sin(u * TAU));
    });
  };
  /* The ponytail: 4 overlapping layered S-curve hair clumps from a sculpted scrunchie cuff. low: tucks cleanly behind neck/collar under a full hat. */
  const TAIL = [[0.205 * HSCL, -0.225 * HSCL], [0.225 * HSCL, -0.315 * HSCL], [0.015 * HSCL, -0.340 * HSCL], [-0.260 * HSCL, -0.255 * HSCL]];
  const TAIL_LOW = [[-0.095 * HSCL, -0.245 * HSCL], [-0.165 * HSCL, -0.300 * HSCL], [-0.295 * HSCL, -0.295 * HSCL], [-0.435 * HSCL, -0.225 * HSCL]];
  const tailAt = (low, v, out) => {
    const P = low ? TAIL_LOW : TAIL, m = 1 - v, b = (k) => m * m * m * P[0][k] + 3 * m * m * v * P[1][k] + 3 * m * v * v * P[2][k] + v * v * v * P[3][k];
    const x = low
      ? 0.007 + 0.092 * sstep(0.15, 0.95, v) + 0.011 * Math.sin(v * Math.PI * 1.4)
      : 0.007 + 0.080 * sstep(0.18, 0.90, v) + 0.012 * Math.sin(v * Math.PI * 1.5);
    return out.set(x, b(0), b(1));
  };
  const TAIL_CAP = 0.88;
  const tailR = (v) => (0.042 + 0.052 * sstep(0.01, 0.28, v)) * (1 - 0.56 * Math.pow(sstep(0.36, 1, v), 1.25)) * (v > TAIL_CAP ? Math.sqrt(Math.max(0, 1 - Math.pow((v - TAIL_CAP) / (1 - TAIL_CAP), 2))) : 1);
  const tailClumpGeo = (low, dx, dy, dz, sc, lenK, shadeBias) => {
    const c = new V3(), a = new V3(), b = new V3(), t = new V3(), nu = LOD > 1 ? 5 : LOD ? 7 : 12, nB = LOD > 1 ? 4 : LOD ? 6 : 11, vs = [];
    for (let i = 0; i <= nB; i++) vs.push(i / nB * TAIL_CAP);
    (LOD ? [0.95, 1] : [0.925, 0.97, 1]).forEach((v) => vs.push(v));
    const g = surf(nu, vs.length - 1, (u, v, out) => {
      v = U.clamp(v, 0, 1);
      const vv = Math.min(1, v * lenK);
      tailAt(low, vv, c); tailAt(low, Math.min(1, vv + 0.01), a); tailAt(low, Math.max(0, vv - 0.01), b); a.sub(b);
      const l = Math.hypot(a.y, a.z) || 1, ph = u * TAU, s = sstep(0.04, 0.72, v);
      const flute = LOD > 1 ? 1 : 1 + 0.095 * Math.cos(ph * 4 + dx * 18) * sstep(0.05, 0.25, v) * (1 - 0.45 * sstep(0.75, 1, v));
      const r = tailR(v) * sc * flute;
      t.set(0, -a.z / l, a.y / l);
      out.set(
        c.x + dx * s + Math.cos(ph) * r * 1.15,
        c.y + dy * s + Math.sin(ph) * r * 0.86 * t.y,
        c.z + dz * s + Math.sin(ph) * r * 0.86 * t.z
      );
    }, { vs });
    const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = 1 - uv.getY(i), s = Math.sin(u * TAU);
      const fluteSh = LOD > 1 ? 0 : 0.07 * Math.cos(u * TAU * 4 + dx * 18) * sstep(0.05, 0.25, v);
      const sheen = 0.22 * Math.exp(-Math.pow((v - 0.42) / 0.22, 2)) * Math.max(0, s);
      const rootSh = 0.88 + 0.12 * sstep(0, 0.18, v);
      const tipHi = 0.14 * sstep(0.64, 1, v);
      const k = U.clamp(((0.88 + 0.10 * s + sheen + fluteSh) * rootSh + tipHi) * shadeBias, 0.72, 1.18);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  };
  const tailGeo = (low) => G("tail6" + (low ? "L" : ""), () => {
    if (LOD > 1) return tailClumpGeo(low, 0, 0, 0, 1.0, 1.0, 1.0);
    return E.merge([
      { g: tailClumpGeo(low, 0.0, 0.010, -0.010, 0.88, 1.00, 1.02) },
      { g: tailClumpGeo(low, -0.036, -0.020, 0.018, 0.72, 0.90, 0.94) },
      { g: tailClumpGeo(low, 0.038, -0.014, 0.020, 0.70, 0.94, 0.96) },
      { g: tailClumpGeo(low, 0.008, -0.042, 0.034, 0.62, 0.80, 0.88) }
    ]);
  });
  const tailShellGeo = (girl, low, chin) => {
    chin = chin || "round";
    return G("hair.ponytail.sh" + girl + (low ? "L" : "") + "." + chin, () => {
      const g = shellGeo("ponytail", girl, chin).clone(), pos = g.attributes.position, col = new Float32Array(pos.count * 3), p = new V3(), c = new V3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i); let d = 9;
        for (let j = 1; j <= 12; j++) { const v = j / 12; d = Math.min(d, tailAt(low, v, c).distanceTo(p) - tailR(Math.min(v, TAIL_CAP)) * 1.08); }
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.72 + 0.28 * sstep(-0.02, 0.18, d);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return g;
    });
  };
  const braidGeo = (s) => G("braid2" + s, () => {
    const g = surf(LOD > 1 ? 4 : LOD ? 7 : 10, LOD > 1 ? 6 : LOD ? 10 : 16, (u, v, out) => {
      v = U.clamp(v, 0, 1);
      const ph = u * TAU, twist = ph * 3 + v * 28;
      const r = v > 0.98 ? 0.002 : 0.050 * (1 - 0.34 * v) * (1 + 0.24 * Math.cos(twist)) * (v > 0.86 ? 0.70 : 1);
      out.set(s * lerp(0.236, 0.202, v) * HSCL + Math.cos(ph) * r, lerp(-0.07, -0.54, v) * HSCL, lerp(-0.02, 0.14, v * v) * HSCL + Math.sin(ph) * r);
    });
    return bakeLockShade(g, (u, v) => 0.76 + 0.24 * (0.5 + 0.5 * Math.cos(u * TAU * 3 + v * 28)));
  });
  /** Everything of a hair style: [{g, m | p/s/r, o: offset, acc: trim color, sec: "tail" for moving ponytail}]. */
  const fullCap0 = (hat) => !!FULL_HATS[hat];
  function hairParts(style, girl, hat, chin, suit, len) {
    chin = chin || "round";
    const far = LOD > 1;
    if (suit && suit !== "none") {
      // Under an animal onesie hood, keep only a sleek close-fitting hairline shell (suppressed later inside the hood)
      return [{ g: shellGeo(style === "buzz" ? "buzz" : "crew", girl, chin) }];
    }
    const twin = fullCap0(hat) ? 0 : PERCH_HATS[hat] ? 2 : BAND_HATS[hat] ? 1 : 0;   // 1 = moved back behind a band, 2 = moved down beside a crown
    const nearBand = (ph, th) => BAND_HATS[hat] && (() => { const q = skullPt(new V3(), th, ph, 1.1), l = bandLean(hat, style); return q.y > 0 && Math.abs((q.z - BAND_Z) * Math.cos(l) - (q.y - BAND_Y) * Math.sin(l)) < 0.085; })();
    const wave = (l, amp, s, back) => waveLockGeo(len && HS[style].drop ? +(l * len[back ? 1 : 0]).toFixed(3) : l, amp, s);
    const a = [{ g: shellGeo(style, girl, chin, len) }], b7 = ball(7, 5), b6 = ball(6, 4), pf = puffGeo(), fullCap = fullCap0(hat);
    const hang = (geo, ph, th, r, s, out, sw) => !far && a.push(hangOnHead(geo, girl, ph, th, r, s, out, sw, chin));
    const bangs = (list) => list.forEach(([ph, th, side, s, out, sw]) => hang(bangGeo(side), ph, th, 1.018, s, out, sw));
    /* Two puffs or buns, [x, y, z, size], each with its hair tie between it and the head. vol: a band or a strap goes round them, not over them. */
    const twins = ([x, y, z, r], sy, tie) => [-1, 1].forEach((s) => {
      const bp = [s * x * HSCL, y * HSCL, z * HSCL], bs = r * HSCL, l = Math.hypot(x, y, z), k = (l - r * 0.62) / l;
      a.push({ g: pf, p: bp, s: [bs, bs * sy, bs], o: bp, vol: true });
      if (!far) a.push({ g: ring("tieUp", 1, 0.4, 1, 0, 7, 4), p: [bp[0] * k, bp[1] * k, bp[2] * k], q: new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(bp[0], bp[1], bp[2]).normalize()), s: tie * HSCL, acc: true, vol: true });
    });
    const sideTabs = () => !far && [-1, 1].forEach((s) => hang(bangGeo(s), s * 1.28, 1.32, 1.008, [0.46, 0.54, 0.58], 0.02, s * 0.06));
    if (style === "short") {
      bangs([
        [-0.46, 0.79, -1, [0.84, 0.62, 0.86], 0.18, -0.22],
        [-0.18, 0.76, 1, [0.92, 0.64, 0.88], 0.19, 0.26],
        [0.14, 0.76, 1, [0.92, 0.63, 0.88], 0.19, 0.24],
        [0.44, 0.79, 1, [0.82, 0.60, 0.84], 0.18, 0.22]
      ]);
      if (!fullCap) [[-0.22, 0.56, 1, [0.76, 0.56, 0.74], 0.09, 0.36], [0.12, 0.52, 1, [0.82, 0.58, 0.76], 0.10, 0.32], [0.46, 0.60, 1, [0.74, 0.54, 0.72], 0.09, 0.26]]
        .forEach(([ph, th, sd, sc, out, sw]) => hang(bangGeo(sd), ph, th, 1.012, sc, out, sw));
      sideTabs();
    }
    else if (style === "spiky") {
      const sp = [[0, 0.70, 1.08, 0.5], [0.58, 0.66, 1.0, 0.42], [-0.58, 0.66, 1.0, 0.42], [0, 0.28, 1.22, 0.3], [1.02, 0.42, 1.05, 0.2], [-1.02, 0.42, 1.05, 0.2],
        [1.58, 0.82, 0.92, 0], [-1.58, 0.82, 0.92, 0], [2.35, 0.58, 1.0, 0], [-2.35, 0.58, 1.0, 0], [Math.PI, 0.98, 0.92, 0], [Math.PI, 0.32, 1.08, 0], [2.7, 1.32, 0.82, 0], [-2.7, 1.32, 0.82, 0]];
      sp.forEach(([ph, th, s, fw], i) => {
        if ((fullCap && th < 0.72) || (PERCH_HATS[hat] && th < 0.6) || (BAND_HATS[hat] && Math.abs(ph) > 2 && th < 0.6) || nearBand(ph, th)) return;
        if (!far || i < 8 || i === 10) a.push(onHead(tuftGeo(), ph, th, 1.05, [1.04, s * (BAND_HATS[hat] ? 0.78 : PERCH_HATS[hat] ? 0.70 : 1.06), 1.04], [0, 0.2, fw + 0.25]));
      });
      bangs([[-0.28, 0.85, -1, [0.75, 0.68, 0.85], 0.22, -0.18], [0.28, 0.85, 1, [0.75, 0.68, 0.85], 0.22, 0.18]]);
      sideTabs();
    }
    else if (style === "curly" && !far) {
      [[-0.36, 0.78, 0.20, -0.22, 0.92], [0.10, 0.74, 0.22, 0.18, 0.94], [0.46, 0.80, 0.20, 0.24, 0.92],
       [-0.72, 0.94, 0.18, -0.16, 1.00], [0.72, 0.94, 0.18, 0.16, 1.00],
       [-1.02, 1.12, 0.16, -0.12, 1.06], [1.02, 1.12, 0.16, 0.12, 1.06], [-1.58, 1.24, 0.14, -0.08, 1.08], [1.58, 1.24, 0.14, 0.08, 1.08],
       [2.10, 1.18, 0.16, -0.06, 1.06], [-2.10, 1.18, 0.16, 0.06, 1.06], [2.45, 1.36, 0.16, 0, 1.10], [-2.45, 1.36, 0.16, 0, 1.10], [Math.PI, 1.32, 0.16, 0, 1.10]]
        .forEach(([ph, th, out, sw, sc]) => { if (!fullCap || th >= 0.86) hang(curlGeo(), ph, th, 1.06, sc, out, sw); });
      if (!fullCap) {
        a.push({ g: braidCrownArchGeo(girl, chin) });
        [[-0.32, 0.56, 0.16, -0.22, 0.86], [0.34, 0.58, 0.16, 0.20, 0.86]].forEach(([ph, th, out, sw, sc]) => hang(curlGeo(), ph, th, 1.04, sc, out, sw));
      }
    }
    else if (style === "afro") {
      if (fullCap) [[1.72, 1.86, 0.93, 0.118], [-1.72, 1.86, 0.93, 0.118], [2.25, 1.98, 0.95, 0.128], [-2.25, 1.98, 0.95, 0.128], [2.78, 2.04, 0.95, 0.128], [-2.78, 2.04, 0.95, 0.128]]    // a round mass under the cuff, the way big hair sits below a cap
        .forEach(([ph, th, r, s], i) => { if (i > 1 || (hat !== "ushanka" && hat !== "beanie_muffs")) a.push(Object.assign(onHead(pf, ph, th, r, s), { loose: true })); });
      else {
        [[0, 0.1, 0.98, 0.20], [0, 0.35, 0.97, 0.125], [0.64, 0.40, 0.96, 0.125], [-0.64, 0.40, 0.96, 0.125], [1.35, 0.8, 0.95, 0.18], [-1.35, 0.8, 0.95, 0.18],
          [1.75, 1.42, 0.93, 0.168], [-1.75, 1.42, 0.93, 0.168], [2.6, 0.8, 0.96, 0.195], [-2.6, 0.8, 0.96, 0.195], [2.6, 1.5, 0.93, 0.18], [-2.6, 1.5, 0.93, 0.18]]
          .forEach(([ph, th, r, s], i) => { if (!far || i === 0 || i > 3) a.push(onHead(pf, ph, th, r, s)); });
        if (!far) [[-0.72, 0.76, 0.058], [0.72, 0.76, 0.058]].forEach(([ph, th, s]) => a.push(onHead(pf, ph, th, 1.02, s)));
      }
    }
    else if (style === "long") {
      bangs([
        [-0.48, 0.80, -1, [0.88, 0.76, 0.90], 0.19, -0.36],
        [-0.20, 0.78, -1, [0.90, 0.74, 0.90], 0.20, -0.32],
        [0.20, 0.78, 1, [0.90, 0.74, 0.90], 0.20, 0.32],
        [0.48, 0.80, 1, [0.88, 0.76, 0.90], 0.19, 0.36]
      ]);
      [-1, 1].forEach((s) => hang(wave(0.54, 0.022, s), s * 0.98, 1.15, 1.06, [0.95, 1, 0.95], 0.18, s * 0.06));
      [-1, 0, 1].forEach((s) => hang(wave(0.50, 0.018, s, 1), Math.PI + s * 0.55, 1.38, 1.08, [1.1, 1, 1], 0.14, 0));
    }
    else if (style === "bob") {
      bangs([[-0.42, 0.80, -1, [0.86, 0.68, 0.88], 0.20, -0.14], [0.0, 0.77, 1, [0.92, 0.66, 0.90], 0.21, 0.06], [0.42, 0.80, 1, [0.86, 0.68, 0.88], 0.20, 0.14]]);
      [-1, 1].forEach((s) => hang(wave(0.32, 0.016, s), s * 1.08, 1.24, 1.07, [1, 1, 1], 0.04, -s * 0.12));
      [-1, 1].forEach((s) => hang(wave(0.28, 0.014, s, 1), Math.PI - s * 0.5, 1.48, 1.07, [1.05, 1, 1], 0.04, 0));
    }
    else if (style === "ponytail") {
      const low = fullCap, by = (low ? -0.095 : 0.236) * HSCL, dy = PERCH_HATS[hat] ? -0.045 * HSCL : 0, bz = (low ? -0.258 : -0.212) * HSCL + dy * 0.4;   // dy: a crown needs the place of the bow
      a[0] = { g: tailShellGeo(girl, low, chin) };
      a.push({ g: tailGeo(low), p: [0, dy, dy * 0.4], sec: "tail" });
      if (!far) a.push({ g: ring("tie", 0.056, 0.024, 1, 0, 9, 5), p: low ? [0.007, -0.100 * HSCL, -0.248 * HSCL] : [0.007, 0.205 * HSCL + dy, -0.228 * HSCL + dy * 0.4], r: [low ? -1.32 : -0.82, 0, 0], s: low ? 0.92 : 1, acc: true, sec: "tail" });
      [-1, 1].forEach((s) => a.push({ g: b7, p: [0.007 + s * (low ? 0.050 : 0.058), by + dy, bz], s: low ? [0.045, 0.035, 0.026] : [0.054, 0.042, 0.030], r: [low ? -0.25 : 0.25, s * (low ? 0.45 : 0.28), s * (low ? -0.18 : 0.36)], acc: true, sec: "tail" }));
      bangs([
        [-0.44, 0.80, -1, [0.86, 0.68, 0.88], 0.18, -0.24],
        [-0.14, 0.78, 1, [0.92, 0.68, 0.90], 0.19, 0.26],
        [0.18, 0.78, 1, [0.92, 0.68, 0.90], 0.19, 0.24],
        [0.45, 0.80, 1, [0.84, 0.66, 0.88], 0.18, 0.22]
      ]);
      sideTabs();
    }
    else if (style === "buns") {
      bangs([[-0.24, 0.85, -1, [0.82, 0.78, 0.88], 0.20, -0.35], [0.24, 0.85, 1, [0.82, 0.78, 0.88], 0.20, 0.35]]);
      twins(fullCap ? [0.215, -0.105, -0.150, 0.095] : [[0.178, 0.248, -0.042, 0.118], [0.180, 0.236, -0.135, 0.116], [0.262, 0.105, -0.150, 0.110]][twin], 0.92, fullCap ? 0.054 : 0.0615);
    }
    else if (style === "braids") {
      bangs([[-0.24, 0.85, -1, [0.82, 0.78, 0.88], 0.20, -0.35], [0.24, 0.85, 1, [0.82, 0.78, 0.88], 0.20, 0.35]]);
      if (!fullCap && !far) a.push({ g: braidCrownArchGeo(girl, chin) });
      [-1, 1].forEach((s) => {
        a.push({ g: braidGeo(s) });
        if (!far) a.push({ g: b6, p: [s * 0.208 * HSCL, -0.470 * HSCL, 0.102 * HSCL], s: [0.044, 0.028, 0.044], acc: true });
        if (!far) a.push({ g: bangGeo(s), p: [s * 0.204 * HSCL, -0.492 * HSCL, 0.116 * HSCL], r: [0.15, 0, s * 0.12], s: [0.55, 0.72, 1.1] });
      });
    }
    else if (style === "fluffy") {
      bangs([[-0.54, 0.87, -1, [0.92, 0.78, 0.98], 0.22, -0.28], [-0.20, 0.82, 1, [1.0, 0.80, 1.02], 0.23, 0.24], [0.18, 0.81, 1, [1.0, 0.80, 1.02], 0.24, 0.28], [0.54, 0.86, 1, [0.92, 0.78, 0.98], 0.22, 0.22]]);
      [-1, 1].forEach((s) => hang(bangGeo(s), s * 1.15, 1.14, 1.022, [0.88, 0.90, 0.95], 0.16, s * 0.12));
      sideTabs();
      if (!far) [[0.4, 0.45, 0.85], [-0.45, 0.45, 0.85], [1.4, 0.65, 0.85], [-1.4, 0.65, 0.85], [Math.PI, 0.75, 0.9]].forEach(([ph, th, s]) => {
        if ((!(fullCap || PERCH_HATS[hat]) || th >= 0.72) && !nearBand(ph, th)) a.push(onHead(tuftGeo(), ph, th, 1.05, [1.1, s, 1.1], [0, 0.15, 0.2]));
      });
    }
    else if (style === "wavy") {
      bangs([[-0.24, 0.84, -1, [0.88, 0.82, 0.92], 0.20, -0.38], [0.24, 0.84, 1, [0.88, 0.82, 0.92], 0.20, 0.38]]);
      [-1, 1].forEach((s) => hang(wave(0.46, 0.045, s), s * 0.96, 1.14, 1.07, [1.05, 1, 1.05], 0.2, s * 0.08));
      [-1, 0, 1].forEach((s) => hang(wave(0.44, 0.04, s, 1), Math.PI + s * 0.52, 1.38, 1.08, [1.15, 1, 1.05], 0.16, 0));
    }
    else if (style === "puffs") {
      twins(fullCap ? [0.215, -0.078, -0.150, 0.12] : [[0.198, 0.255, -0.028, 0.165], [0.206, 0.236, -0.165, 0.160], [0.292, 0.085, -0.150, 0.142]][twin], 0.96, fullCap ? 0.054 : 0.069);
      if (!far) [-1, 1].forEach((s) => a.push(onHead(pf, s * 0.56, 0.88, 1.03, 0.056)));
    }
    else if (style === "curls" && !far) {
      [[-0.36, 0.78, 0.24, -0.2, 0.94], [0.08, 0.74, 0.24, 0.15, 0.94], [0.44, 0.80, 0.22, 0.25, 0.94], [-0.95, 1.10, 0.22, -0.12, 1.14], [0.95, 1.10, 0.22, 0.12, 1.14],
        [-1.30, 0.96, 0.18, -0.12, 1.04], [1.30, 0.96, 0.18, 0.12, 1.04], [-1.55, 1.24, 0.2, -0.1, 1.16], [1.55, 1.24, 0.2, 0.1, 1.16], [2.4, 1.35, 0.18, 0, 1.16], [-2.4, 1.35, 0.18, 0, 1.16], [Math.PI, 1.38, 0.18, 0, 1.16], [-0.45, 0.42, 0.25, -0.2, 1.12], [0.5, 0.45, 0.25, 0.2, 1.12]]
        .forEach(([ph, th, out, sw, sc]) => { if (!fullCap || th >= 0.85) hang(curlGeo(), ph, th, 1.07, sc, out, sw); });
      if (!fullCap) a.push({ g: braidCrownArchGeo(girl, chin) });
    }
    else if (style === "fade") {
      if (!fullCap) {
        a.push({ g: highTopGeo(), p: [0, 0.01 * HSCL, -0.014 * HSCL], r: [-0.16, 0, 0], s: HSCL, o: [0, 0.26 * HSCL, 0] });
        if (!far) [[0, 0.32, 0.12], [-0.45, 0.5, 0.095], [0.45, 0.5, 0.095]].forEach(([ph, th, s]) => a.push(onHead(pf, ph, th, 1.22, s)));
      }
    }
    else if (style === "spacebuns") {
      bangs([[-0.25, 0.85, -1, [0.80, 0.78, 0.88], 0.20, -0.36], [0.25, 0.85, 1, [0.80, 0.78, 0.88], 0.20, 0.36]]);
      [-1, 1].forEach((s) => {
        hang(wave(0.38, 0.02, s), s * 1.02, 1.18, 1.07, [0.9, 1, 0.9], 0.14, s * 0.08);
        hang(wave(0.38, 0.02, s, 1), Math.PI - s * 0.45, 1.45, 1.07, [1.05, 1, 1], 0.12, 0);
      });
      twins(fullCap ? [0.210, -0.100, -0.150, 0.092] : [[0.154, 0.296, -0.014, 0.106], [0.150, 0.276, -0.125, 0.106], [0.262, 0.115, -0.140, 0.100]][twin], 0.94, fullCap ? 0.046 : 0.054);
    }
    else if (style === "halfup") {
      const low = fullCap;
      bangs([[-0.24, 0.84, -1, [0.86, 0.80, 0.90], 0.20, -0.38], [0.24, 0.84, 1, [0.86, 0.80, 0.90], 0.20, 0.38]]);
      [-1, 1].forEach((s) => hang(wave(0.42, 0.025, s), s * 0.98, 1.15, 1.07, [0.92, 1, 0.95], 0.18, s * 0.08));
      [-1, 1].forEach((s) => hang(wave(0.42, 0.02, s, 1), Math.PI - s * 0.42, 1.44, 1.08, [1.05, 1, 1], 0.14, 0));
      a.push({ g: tailGeo(low), p: low ? [0, 0.014 * HSCL, -0.040 * HSCL] : [0, -0.007 * HSCL, -0.026 * HSCL], s: 0.80, sec: "tail" });
      if (!far) a.push({ g: ring("tie", 0.052, 0.023, 1, 0, 8, 4), p: low ? [0.006, -0.068 * HSCL, -0.238 * HSCL] : [0.006, 0.162 * HSCL, -0.208 * HSCL], r: [low ? -1.32 : -0.82, 0, 0], s: 0.86, acc: true, sec: "tail" });
    }
    else if (style === "locs") {
      [[-0.68, 1.04, 0.42, 0.22, -0.12], [0.68, 1.04, 0.42, 0.22, 0.12], [-1.18, 1.16, 0.46, 0.16, -0.08], [1.18, 1.16, 0.46, 0.16, 0.08],
        [-1.68, 1.24, 0.50, 0.14, 0], [1.68, 1.24, 0.50, 0.14, 0], [-2.18, 1.32, 0.52, 0.14, 0], [2.18, 1.32, 0.52, 0.14, 0], [-2.68, 1.36, 0.54, 0.12, 0], [2.68, 1.36, 0.54, 0.12, 0]]
        .forEach(([ph, th, len, out, sw], i) => {
          if (far && i % 2 === 1) return;
          if (hat === "earmuffs" && Math.abs(ph) === 1.18) ph = Math.sign(ph) * 1.98;   // tucked behind the pad instead of hanging over it
          a.push(hangOnHead(locGeo(len), girl, ph, th, 1.07, 1, out, sw));
          if (!far && i < 4) a.push(hangOnHead(b6, girl, ph, th, 1.07, [0.030, 0.019, 0.030], out, sw));
        });
      [-1, 1].forEach((s) => !far && a.push({ g: b6, p: [s * 0.185 * HSCL, -0.170 * HSCL, 0.145 * HSCL], s: [0.032, 0.019, 0.032], acc: true }));
    }
    else if (style === "sidepart") {
      bangs([[-0.22, 0.78, 1, [0.86, 0.64, 0.88], 0.20, 0.40], [0.08, 0.77, 1, [0.90, 0.66, 0.88], 0.21, 0.34], [0.38, 0.80, 1, [0.80, 0.62, 0.86], 0.20, 0.28]]);
      if (!fullCap) [[-0.28, 0.54, 1, [0.78, 0.56, 0.74], 0.08, 0.42], [0.08, 0.50, 1, [0.86, 0.58, 0.78], 0.09, 0.38], [0.42, 0.58, 1, [0.76, 0.54, 0.74], 0.08, 0.30]]
        .forEach(([ph, th, sd, sc, out, sw]) => hang(bangGeo(sd), ph, th, 1.010, sc, out, sw));
      sideTabs();
    }
    else if (style === "crew") {
      bangs([[-0.32, 0.74, -1, [0.64, 0.38, 0.68], 0.14, -0.12], [0.0, 0.72, 1, [0.72, 0.40, 0.70], 0.15, 0.14], [0.32, 0.74, 1, [0.64, 0.38, 0.68], 0.14, 0.12]]);
      sideTabs();
    }
    else if (style === "undercut") {
      if (!fullCap) {
        a.push({ g: pompGeo(), p: [0.014 * HSCL, 0.242 * HSCL, 0.008 * HSCL], r: [-0.08, -0.22, -0.10], s: [0.88 * HSCL, 0.72 * HSCL, 0.98 * HSCL], o: [0, 0.242 * HSCL, 0], vol: !!BAND_HATS[hat] });
        if (!far) [[-0.20, 0.66, 1, [0.72, 0.56, 0.72], 0.12, 0.30], [0.14, 0.64, 1, [0.78, 0.58, 0.74], 0.13, 0.24], [0.44, 0.72, 1, [0.68, 0.52, 0.70], 0.12, 0.20]]
          .forEach(([ph, th, sd, sc, out, sw]) => hang(bangGeo(sd), ph, th, 1.015, sc, out, sw));
      }
      sideTabs();
    }
    else if (style === "shaggy") {
      bangs([[-0.50, 0.86, -1, [0.90, 0.72, 0.95], 0.21, -0.28], [-0.18, 0.82, 1, [0.94, 0.72, 0.95], 0.22, 0.22], [0.18, 0.82, -1, [0.94, 0.72, 0.95], 0.22, -0.22], [0.50, 0.86, 1, [0.90, 0.72, 0.95], 0.21, 0.28]]);
      sideTabs();
      [-1, 1].forEach((s) => {
        hang(wave(0.28, 0.022, s), s * 1.04, 1.14, 1.07, [0.92, 1, 0.95], 0.14, s * 0.08);
        hang(wave(0.26, 0.020, s), s * 1.48, 1.24, 1.07, [0.90, 1, 0.95], 0.12, s * 0.05);
      });
      [-1, 0, 1].forEach((s) => hang(wave(0.26, 0.022, s, 1), Math.PI + s * 0.48, 1.44, 1.08, [1.05, 1, 1.05], 0.24, 0));
      if (!fullCap && !far) [[-0.44, 0.58, -1, [0.82, 0.64, 0.82], 0.10, -0.24], [0.06, 0.54, 1, [0.86, 0.66, 0.84], 0.11, 0.22], [0.48, 0.58, 1, [0.82, 0.64, 0.82], 0.10, 0.26]]
        .forEach(([ph, th, sd, sc, out, sw]) => hang(bangGeo(sd), ph, th, 1.014, sc, out, sw));
    }
    else if (style === "pomp") {
      sideTabs();
      if (!fullCap) {
        a.push({ g: pompGeo(), p: [0, 0.220 * HSCL, 0.014 * HSCL], s: HSCL, o: [0, 0.220 * HSCL, 0.014 * HSCL], vol: !!BAND_HATS[hat] });
      }
    }
    else if (style === "cornrows") {
      const lats = far ? [-0.50, -0.25, 0, 0.25, 0.50] : [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72];
      lats.forEach((lat) => a.push({ g: cornrowGeo(girl, chin, lat) }));
      if (!far) [-0.44, 0, 0.44].forEach((ph) => {
        a.push(hangOnHead(locGeo(0.18), girl, Math.PI + ph, 1.56, 1.06, 0.85, 0.12, 0));
        a.push(hangOnHead(b6, girl, Math.PI + ph, 1.56, 1.06, [0.028, 0.019, 0.028], 0.12, 0));
      });
    }
    return a;
  }
  /** Vertex color for hair at a point in head space: darker roots/AO underneath, lock groove preservation, soft highlight band, faint strands. */
  function hairColor(hex, skin, mix) {
    const base = new THREE.Color(hex); if (skin) base.lerp(skin, mix == null ? 0.3 : mix);
    const hi = base.clone().lerp(WHITE, 0.32);
    return (o) => (c, x, y, z) => {
      const groove = c.r > 0.01 ? c.r : 1;
      if (o) { x += o[0]; y += o[1]; z += o[2]; }
      const r = Math.hypot(x, y, z) || 1, el = y / r, az = Math.atan2(x, z);
      const radN = Math.hypot(x / HRX, y / HRY, z / HRZ);
      const rootAo = 0.86 + 0.14 * sstep(0.96, 1.10, radN) * (0.4 + 0.6 * sstep(-0.35, 0.45, el));
      const band = Math.exp(-Math.pow((el - 0.5) / 0.17, 2)) * (0.55 + 0.45 * Math.cos(az - 0.5));
      c.copy(base).multiplyScalar(groove * rootAo * (0.74 + 0.24 * (el * 0.5 + 0.5) + 0.035 * Math.sin(az * 13 + y * 11))).lerp(hi, band * 0.55 * groove);
    };
  }

  /* ----- accessories: builders return E.merge parts in the space of an anchor (ACC.hat: kid.anchors.head,
     ACC.scarf: kid.anchors.neck, ACC.backpack: kid.anchors.back). ----- */
  const FLUFF = 0xf6f8fc, FLUFF_D = 0xd5dded, BEANIE_TILT = -0.38;
  const beanieGeo = () => G("beanie", () => {
    const R = [[1.46, 1.05], [1.46, 1.17], [1.3, 1.18], [1.15, 1.17], [1.12, 1.125], [0.85, 1.125], [0.3, 1.16], [0, 1.19]], n = R.length - 1;
    return surf(14, n, (u, v, out) => { const t = U.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i; skullPt(out, lerp(R[i][0], R[i + 1][0], f), (u - 0.5) * TAU, lerp(R[i][1], R[i + 1][1], f)); });
  });
  /** Sculpted folded-cuff knit beanie with fluted vertical ribs and stitch relief. */
  const knitBeanieGeo = () => G("knitBeanie", () => {
    if (LOD > 1) return beanieGeo();
    const R = [[1.48, 1.03], [1.49, 1.155], [1.38, 1.208], [1.27, 1.202], [1.16, 1.188], [1.10, 1.112], [1.00, 1.132], [0.78, 1.138], [0.50, 1.145], [0.24, 1.150], [0, 1.155]];
    const n = R.length - 1, nu = LOD ? 40 : 60;
    return surf(nu, n, (u, v, out) => {
      const t = U.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i;
      const ph = (u - 0.5) * TAU, wv = Math.cos(ph * 20);
      const cuffMask = sstep(0.06, 0.18, v) * (1 - sstep(0.42, 0.50, v));
      const crownMask = sstep(0.50, 0.62, v) * (1 - sstep(0.84, 1.0, v));
      const stitch = 0.0028 * Math.sin(v * Math.PI * 24) * sstep(0.08, 0.18, v) * (1 - sstep(0.88, 1.0, v));
      const rib = (0.024 * cuffMask + 0.011 * crownMask) * wv + stitch;
      skullPt(out, lerp(R[i][0], R[i + 1][0], f) * (1 - 0.055 * Math.max(0, Math.cos(ph))), ph, lerp(R[i][1], R[i + 1][1], f) + rib);   // the front of the cuff sits higher, so the eyebrows show
    }, { raw: true });
  });
  const catEarGeo = () => G("catEar", () => { const g = new THREE.ConeGeometry(0.080, 0.155, 4); g.rotateY(Math.PI / 4); g.scale(1.05, 1, 0.48); return g; });
  const antlerGeo = () => G("antler3", () => tube(8, [[0, 0.030], [0.085, 0.027, 0.027, 0.007, 0.015], [0.17, 0.021, 0.021, 0.014, 0.038], [0.245, 0.015, 0.015, 0.007, 0.058], [0.264, 0]]));
  const tineGeo = () => G("antlerTine3", () => tube(7, [[0, 0.021], [0.05, 0.017, 0.017, 0.014, 0], [0.094, 0.0115, 0.0115, 0.028, 0], [0.110, 0]]));
  const crownGeo = () => G("crown", () => surf(LOD > 1 ? 10 : 20, 3, (u, v, out) => {
    const ph = u * TAU, peak = Math.pow(Math.max(0, Math.cos(ph * 5)), 1.4), h = 0.068 + 0.068 * peak;
    const r = lerp(0.140, 0.172, v) + (v > 0.65 ? 0.007 * peak : 0), y = v < 0.15 ? 0 : v > 0.9 ? h : lerp(0.007, h, (v - 0.15) / 0.75);
    out.set(Math.sin(ph) * r, y, Math.cos(ph) * r * 1.05);
  }));
  const wizBrimGeo = () => G("wizBrim", () => surf(LOD > 1 ? 12 : 28, 6, (u, v, out) => {
    const ph = u * TAU;
    let r, dy;
    if (v <= 0.45) {
      const k = v / 0.45;
      r = lerp(0.258, 0.468, k);
      dy = 0.014 * Math.sin(ph * 4 + 0.5) * k - 0.018 * k + 0.010;
    } else if (v <= 0.55) {
      const k = (v - 0.45) / 0.10;
      r = 0.468 + 0.008 * Math.sin(k * Math.PI);
      dy = 0.014 * Math.sin(ph * 4 + 0.5) - 0.018 + lerp(0.010, -0.012, k);
    } else {
      const k = 1 - (v - 0.55) / 0.45;
      r = lerp(0.258, 0.468, k);
      dy = 0.014 * Math.sin(ph * 4 + 0.5) * k - 0.018 * k - 0.012;
    }
    out.set(Math.sin(ph) * r, dy, Math.cos(ph) * r * 1.06);
  }));
  const wizConeGeo = () => G("wizCone2", () => tube(LOD > 1 ? 8 : 14, [
    [0, 0.275, 0.292],
    [0.09, 0.220, 0.234, -0.010, 0.006],
    [0.16, 0.180, 0.190, -0.028, 0.018],
    [0.25, 0.132, 0.140, -0.062, 0.042],
    [0.35, 0.078, 0.082, -0.118, 0.082],
    [0.43, 0.038, 0.040, -0.185, 0.132],
    [0.47, 0.016, 0.016, -0.242, 0.178],
    [0.44, 0.004, 0.004, -0.275, 0.214]
  ]));
  const santaConeGeo = () => G("santaCone", () => tube(LOD > 1 ? 8 : 12, [[0.007, 0.278, 0.295, 0, 0], [0.12, 0.236, 0.250, -0.014, 0.02], [0.235, 0.165, 0.175, -0.055, 0.062], [0.32, 0.092, 0.098, -0.125, 0.122], [0.345, 0.038, 0.040, -0.20, 0.185], [0.30, 0.006, 0.006, -0.25, 0.212]]));
  const elfConeGeo = () => G("elfCone", () => tube(LOD > 1 ? 8 : 12, [[0.007, 0.280, 0.298, 0, 0], [0.15, 0.204, 0.216, -0.014, -0.014], [0.305, 0.120, 0.126, -0.062, -0.040], [0.448, 0.048, 0.050, -0.138, -0.082], [0.52, 0.006, 0.006, -0.215, -0.122]]));
  const elfCuffGeo = () => G("elfCuff", () => surf(LOD > 1 ? 16 : 24, 3, (u, v, out) => {
    const ph = (u - 0.5) * TAU, zig = Math.abs(((u * 8) % 1 + 1) % 1 - 0.5) * 2;
    const y = lerp(-0.007 - 0.052 * (1 - zig), 0.052, v), r = lerp(0.298, 0.284, v) + (v < 0.25 ? 0.008 : 0);
    out.set(Math.sin(ph) * r, y, Math.cos(ph) * r * 1.06);
  }));
  const caneGeo = () => G("candyCane3d", () => {
    const curve = (v, out) => {
      if (v <= 0.62) { const t = v / 0.62; return out.set(0, lerp(-0.34, 0.16, t), 0); }
      const th = Math.PI * (1 - (v - 0.62) / 0.38);
      return out.set(0.115 + Math.cos(th) * 0.115, 0.16 + Math.sin(th) * 0.115, 0);
    };
    const c = new V3(), pA = new V3(), pB = new V3();
    const g = surf(LOD > 1 ? 6 : 10, LOD > 1 ? 14 : 24, (u, v, out) => {
      curve(v, c); curve(Math.min(1, v + 0.01), pA); curve(Math.max(0, v - 0.01), pB); pA.sub(pB);
      const l = Math.hypot(pA.x, pA.y) || 1, nx = -pA.y / l, ny = pA.x / l, ph = u * TAU;
      const cap = v < 0.04 ? Math.sqrt(Math.max(0.04, v / 0.04)) : v > 0.96 ? Math.sqrt(Math.max(0.04, (1 - v) / 0.04)) : 1;
      const r = 0.046 * cap;
      out.set(c.x + nx * Math.cos(ph) * r, c.y + ny * Math.cos(ph) * r, Math.sin(ph) * r);
    });
    const uv = g.attributes.uv, col = new Float32Array(uv.count * 3), cA = new THREE.Color(0xd91c2c), cB = new THREE.Color(0xfafcff), tmp = new THREE.Color();
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = 1 - uv.getY(i), band = Math.sin((v * 14 + u * 2) * Math.PI);
      tmp.copy(band > 0 ? cA : cB).multiplyScalar(0.86 + 0.14 * Math.sin(u * TAU));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });
  const lolliDiscGeo = () => G("lolliDisc", () => { const g = new THREE.CylinderGeometry(0.23, 0.23, 0.062, LOD > 1 ? 12 : 22); g.rotateX(Math.PI / 2); return g; });
  const wingBladeGeo = () => G("wingBlade", () => surf(LOD > 1 ? 4 : 6, LOD > 1 ? 4 : 7, (u, v, out) => {
    const ph = u * TAU, taper = Math.sin(Math.pow(v, 0.62) * Math.PI), w = 0.068 * taper * (1 - 0.12 * v), th = 0.017 * taper;
    out.set(Math.cos(ph) * w, 0.42 * v, Math.sin(ph) * th - 0.036 * Math.sin(v * Math.PI));
  }));
  const snowglobeDomeGeo = () => G("sgDome", () => surf(LOD > 1 ? 10 : 18, LOD > 1 ? 6 : 10, (u, v, out) => {
    const ph = (u - 0.5) * TAU, psi = v * Math.PI * 0.58, r = 0.184;
    out.set(Math.sin(psi) * Math.sin(ph) * r, Math.sin(psi) * Math.cos(ph) * r, Math.cos(psi) * r);
  }));
  const starGeo = () => G("star3d", () => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.45 : 1; if (!i) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false }); g.center(); return g;
  });
  const starRingGeo = () => G("starRing2", () => {
    const s = new THREE.Shape(), h = new THREE.Path();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rO = i % 2 ? 0.54 : 1.02, rI = i % 2 ? 0.28 : 0.65;
      if (!i) { s.moveTo(Math.cos(a) * rO, Math.sin(a) * rO); h.moveTo(Math.cos(a) * rI, Math.sin(a) * rI); }
      else { s.lineTo(Math.cos(a) * rO, Math.sin(a) * rO); h.lineTo(Math.cos(a) * rI, Math.sin(a) * rI); }
    }
    s.closePath(); h.closePath(); s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false }); g.center(); return g;
  });
  const mustacheGeo = () => G("mustache3d2", () => {
    const spine = (t, out) => {
      const a = Math.abs(t), s = t < 0 ? -1 : 1;
      const x = s * (0.098 * Math.sin(a * Math.PI * 0.56) - 0.011 * Math.pow(sstep(0.68, 1.0, a), 1.3));
      const y = 0.004 - 0.036 * sstep(0.0, 0.62, a) + 0.022 * Math.pow(sstep(0.62, 1.0, a), 1.25);
      const z = -0.020 * a * a;
      return out.set(x, y, z);
    };
    const c = new V3(), pA = new V3(), pB = new V3();
    const g = surf(LOD > 1 ? 6 : LOD ? 9 : 12, LOD > 1 ? 10 : LOD ? 16 : 22, (u, v, out) => {
      const t = 2 * v - 1, a = Math.abs(t), ph = u * TAU;
      spine(t, c); spine(Math.min(1, t + 0.02), pA); spine(Math.max(-1, t - 0.02), pB); pA.sub(pB);
      const l = Math.hypot(pA.x, pA.y) || 1, nx = -pA.y / l, ny = pA.x / l;
      const tip = Math.pow(Math.max(0.002, 1 - Math.pow(a, 2.35)), 0.52);
      const mid = 0.66 + 0.44 * sstep(0.04, 0.30, a);
      const r = 0.0195 * tip * mid * (1 + 0.11 * Math.cos(ph * 4 + a * 6));
      const dx = Math.cos(ph) * r, dz = Math.sin(ph) * r * 0.78;
      out.set(c.x + nx * dx, c.y + ny * dx, c.z + dz);
    });
    return bakeLockShade(g, (u, v) => 0.78 + 0.22 * Math.sin(u * TAU) + 0.08 * Math.cos(u * TAU * 4) + 0.06 * Math.sin(v * Math.PI));
  });
  const beardGeo = () => G("beard3d7", () => {
    const g = surf(LOD > 1 ? 6 : 20, LOD > 1 ? 4 : 14, (u, v, out) => {
      const ang = (u - 0.5) * 2.52, a = Math.abs(ang), side = Math.cos(ang * 0.62);
      const cheek = sstep(0.30, 1.16, a), fullness = Math.sin(v * Math.PI * 0.78);
      const lockWave = (0.0110 * Math.sin(ang * 11 + v * 3.4) + 0.0060 * Math.cos(ang * 6 - v * 5.2)) * fullness;
      const chinTuck = 0.018 * Math.pow(sstep(0.55, 1.0, v), 1.4) * side;
      const r = 0.236 + 0.018 * side * fullness + lockWave - chinTuck - 0.010 * sstep(0.95, 1.26, a);
      const yTop = lerp(-0.012, 0.058, cheek);
      const lockPoint = 0.011 * Math.cos(ang * 7) * sstep(0.3, 1.0, v);
      const yBot = -0.165 * (0.28 + 0.72 * side) - lockPoint;
      const y = lerp(yTop, yBot, v);
      const z = r * Math.cos(ang) * 1.00 + 0.010 * side * Math.sin(v * Math.PI * 0.75) - 0.018 * Math.pow(sstep(0.55, 1.0, v), 1.3) * side;
      out.set(r * Math.sin(ang) * 0.89, y, z);
    }, { center: [0, -0.06, 0.16] });
    return bakeLockShade(g, (u, v) => {
      const ang = (u - 0.5) * 2.52;
      const lock = 0.09 * Math.sin(ang * 11 + v * 3.4) * Math.sin(v * Math.PI);
      return U.clamp(0.83 + 0.15 * (1 - v * 0.34) + lock, 0.70, 1.06);
    });
  });
  /* ----- how hats sit on hair -----
     Band hats (earmuffs, cat ears, antlers) and the goggle strap are pulled tight around the hair they are worn over, so
     they neither float over short hair nor sink into big hair. Bands go in front of puffs and buns (which move back a little) and
     around the back of tall tops. Crowns, the top hat and the halo are lifted onto the hair ("perch"). */
  const TWINS = { puffs: 1, buns: 1, spacebuns: 1 };
  const PERCH_HATS = { crown: 1, icecrown: 1, aurora_crown: 1, founder: 1, tophat: 1 };
  /** Which way a band leans over this hair: + = toward the forehead, - = toward the back of the head. */
  const BAND_LEAN = { puffs: 0.30, buns: 0.30, spacebuns: 0.30, undercut: -0.38, pomp: -0.38, fade: -0.95 };
  const EAR_LEAN = { fade: 0.05, undercut: -0.26, pomp: -0.26, spiky: 0.20 }, EAR_OUT = { undercut: 0.24, pomp: 0.24 };   // cat ears and antlers stay up where they can be seen
  const bandLean = (hat, style) => (hat !== "earmuffs" && EAR_LEAN[style] != null ? EAR_LEAN[style] : BAND_LEAN[style] != null ? BAND_LEAN[style] : -0.04);
  const BAND_Y = 0.008, BAND_Z = -0.010;
  /** A loop pulled tight around points: the outline (convex, like a stretched band) of everything within `slab` of the plane
      through (0, oy, oz) that holds the x axis and leans by `lean`. Gives r(angle), angle 0 = the side, a quarter turn = the
      top (or the front, for a strap). All shapes are the same left and right, so only |x| counts. */
  function loopFit(clouds, lean, oy, oz, slab, full, pad) {
    const cl = Math.cos(lean), sl = Math.sin(lean), P = [];
    clouds.forEach(([pos, k]) => {
      for (let i = 0; i < pos.count; i++) {
        const x = Math.abs(pos.getX(i)) * k, y = pos.getY(i) * k - oy, z = pos.getZ(i) * k - oz;
        if (Math.abs(z * cl - y * sl) > slab) continue;
        const h = y * cl + z * sl; if (full || h > -0.02) P.push([x, h], [-x, h]);
        if (!full && Math.abs(h) < 0.06) P.push([x, -0.04], [-x, -0.04]);   // the ends go straight down past the ears
      }
    });
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => { const H = []; list.forEach((q) => { while (H.length > 1 && (H[H.length - 1][0] - H[H.length - 2][0]) * (q[1] - H[H.length - 2][1]) - (H[H.length - 1][1] - H[H.length - 2][1]) * (q[0] - H[H.length - 2][0]) <= 0) H.pop(); H.push(q); }); return H; };
    const lo = half(P), hi = half(P.reverse()), hull = lo.concat(hi.slice(1)), N = 48;
    let R = [];
    for (let i = 0; i < N; i++) {      // where a ray at each angle leaves the outline
      const a = i / N * TAU, ca = Math.cos(a), sa = Math.sin(a); let best = 0;
      for (let j = 0; j + 1 < hull.length; j++) {
        const A = hull[j], B = hull[j + 1], ex = B[0] - A[0], ey = B[1] - A[1], d = ca * ey - sa * ex; if (Math.abs(d) < 1e-9) continue;
        const t = (A[0] * ey - A[1] * ex) / d, u = (A[0] * sa - A[1] * ca) / d; if (t > best && u >= -1e-6 && u <= 1 + 1e-6) best = t;
      }
      R.push(best);
    }
    if (!full) for (let i = N / 2 + 1; i < N; i++) R[i] = R[0];
    for (let n = 0; n < 2; n++) R = R.map((r, i) => Math.max(r * 0.985, (R[(i + N - 1) % N] + 2 * r + R[(i + 1) % N]) / 4));
    const r = (a) => { const t = ((a / TAU % 1) + 1) % 1 * N, i = Math.floor(t) % N; return lerp(R[i], R[(i + 1) % N], t - Math.floor(t)) + pad; };
    const at = (a, out, extra) => { const q = r(a) + (extra || 0), h = q * Math.sin(a); return out.set(q * Math.cos(a), oy + h * cl, oz + h * sl); };
    /** The band itself: w = half width along the head, t = half thickness. */
    const geo = (a0, a1, w, t, steps) => { const nx = -sl, nz = cl; return surf(LOD > 1 ? 3 : 6, LOD > 1 ? Math.ceil(steps / 3) : steps, (u, v, out) => {
      const ps = u * TAU; at(lerp(a0, a1, v), out, Math.cos(ps) * t); out.y += Math.sin(ps) * w * nx; out.z += Math.sin(ps) * w * nz;
    }, { raw: true, center: [0, oy, oz] }); };
    return { r, at, geo, lean };
  }
  /** Moves finished parts together: turned by r, then put at p. */
  const placed = (parts, p, r) => { const M = new THREE.Matrix4().compose(new V3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])), new V3(1, 1, 1));
    return parts.map((pt) => { const s = pt.s == null ? 1 : pt.s, q = pt.p || [0, 0, 0], e = pt.r || [0, 0, 0];
      return Object.assign({}, pt, { m: M.clone().multiply(new THREE.Matrix4().compose(new V3(q[0], q[1], q[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2])), typeof s === "number" ? new V3(s, s, s) : new V3(s[0], s[1], s[2]))) }); }); };
  /** How far a crown or top hat must rise to sit on this hair, and the hair pressed flat under it. Changes `pos`. */
  function perch(pos, hat, style) {
    const top = hat === "tophat", by = (hat === "aurora_crown" ? 0.244 : (hat === "crown" || hat === "founder") ? 0.250 : top ? 0.240 : 0.246) * HSCL, bz = 0.008 * HSCL, tl = -0.14, c = Math.cos(tl), sn = Math.sin(tl);
    const rim = (top ? 0.285 : 0.195) * HSCL, H = [];
    const hOf = (y, z) => (y - by) * c + (z - bz) * sn, rOf = (x, y, z) => Math.hypot(x, (z - bz) * c - (y - by) * sn);
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (y > 0.1 && rOf(x, y, z) < rim && rOf(x, y, z) > rim * 0.6) H.push(hOf(y, z)); }
    H.sort((a, b) => a - b);
    const soft = style === "spiky" || style === "fluffy";    // loose tips bend under a hat, they do not carry it
    const lift = Math.max(0, (H.length ? H[Math.floor((H.length - 1) * (soft || style === "pomp" || style === "undercut" ? 0.55 : style === "afro" ? 1 : 0.94))] : 0) - 0.012);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (y < 0.1) continue;
      const h = hOf(y, z) - lift, q = rOf(x, y, z), lim = top ? 0.004 : q < rim * 0.72 ? (style === "afro" ? 0.040 : 0.090) : 0.006;
      if (h > lim && q < rim * 1.22) { const d = (h - lim) * sstep(rim * 1.22, rim * 1.02, q); pos.setXYZ(i, x, y - d * c, z - d * sn); }
    }
    return lift;
  }

  const knitBeanieParts = (color, cuffCol) => {
    const cuff = new THREE.Color(cuffCol), body = new THREE.Color(color), top = HRY * 1.155 + 0.042;
    return [
      { g: knitBeanieGeo(), r: [BEANIE_TILT, 0, 0], f: (c, x, y, z) => {
        const ph = Math.atan2(x, z), wv = Math.cos(ph * 20);
        const stitch = 0.028 * Math.sin(y * 108 + (wv > 0 ? 0.55 : -0.55));
        if (y < 0.142) {
          const rim = 0.88 + 0.12 * sstep(0.04, 0.09, y) * (1 - 0.5 * sstep(0.118, 0.142, y));
          c.copy(cuff).multiplyScalar(rim * (0.90 + 0.13 * wv + stitch));
        } else {
          const crease = 0.78 + 0.22 * sstep(0.142, 0.184, y);
          const topFade = 1 - sstep(0.28, 0.33, y);
          const dart = 0.03 * Math.cos(ph * 10) * sstep(0.24, 0.32, y) * topFade;
          c.copy(body).multiplyScalar(crease * (0.90 + 0.18 * sstep(0.144, 0.33, y)) * (0.94 + 0.085 * wv * topFade + stitch * topFade + dart));
        }
      } },
      { g: pomGeo(), c: FLUFF_D, c2: FLUFF, p: [0, top * Math.cos(BEANIE_TILT), top * Math.sin(BEANIE_TILT)], s: 0.086, sec: "pom" }
    ];
  };
  const ACC = {
    hat: {
      beanie(color) {
        return knitBeanieParts(color, tint(color, 0.22));
      },
      earmuffs(color, _jk, fit) {
        const a = [{ g: fit.geo(0, Math.PI, 0.021, 0.015, 22), c: mul(color, 0.55) }], x = fit.r(0) - 0.004;
        [-1, 1].forEach((s) => { a.push({ g: fluffBall(), c: mul(color, 0.8), c2: tint(color, 0.15), p: [s * x, -0.030, -0.014], s: [0.058, 0.112, 0.112] }); });
        return a;
      },
      beanie_muffs(color, jacketColor) {
        const jk = jacketColor != null ? jacketColor : color;
        const same = jk === color, muffCol = same ? 0xf2f5fc : jk, cuffCol = same ? tint(color, 0.24) : jk;
        const a = knitBeanieParts(color, cuffCol);
        a.push({ g: G("muffBandCombo", () => (LOD > 1 ? new THREE.TorusGeometry(HRX * 1.22, 0.022, 3, 6, Math.PI) : new THREE.TorusGeometry(HRX * 1.22, 0.020, 5, 14, Math.PI))), c: mul(color, 0.68), c2: tint(color, 0.14), p: [0, -0.016, -0.02], r: [-0.20, 0, 0], s: [1, 1.04, 1] });
        [-1, 1].forEach((s) => {
          a.push({ g: fluffBall(), c: mul(muffCol, 0.82), c2: tint(muffCol, 0.18), p: [s * HRX * 1.18, -0.042, -0.015], s: [0.058, 0.108, 0.108] });
          a.push({ g: ball(6, 4), c: mul(color, 0.72), c2: color, p: [s * (HRX * 1.18 + 0.042), -0.042, -0.015], s: [0.018, 0.038, 0.038] });
        });
        return a;
      },
      bear(color) {
        const fur = new THREE.Color(0x8c5938), cuff = new THREE.Color(color), a = [
          { g: beanieGeo(), r: [-0.36, 0, 0], f: (c, x, y) => { if (y < 0.136 * HSCL) c.copy(cuff).multiplyScalar(0.9); else c.copy(fur).multiplyScalar(0.86 + 0.32 * (y - 0.136 * HSCL)); } }];
        [-1, 1].forEach((s) => {
          a.push({ g: fluffBall(), c: 0x6e4326, c2: 0x9b6541, p: [s * 0.192 * HSCL, 0.252 * HSCL, -0.028 * HSCL], r: [-0.22, 0, -s * 0.35], s: [0.092 * HSCL, 0.092 * HSCL, 0.052 * HSCL] });
          a.push({ g: ball(7, 5), c: 0xecd3b2, c2: 0xf9ebda, p: [s * 0.188 * HSCL, 0.248 * HSCL, 0.010 * HSCL], r: [-0.22, 0, -s * 0.35], s: [0.052 * HSCL, 0.052 * HSCL, 0.024 * HSCL] });
        });
        return a;
      },
      cat(color, _jk, fit) {
        const a = [{ g: fit.geo(0.04, Math.PI - 0.04, 0.019, 0.015, 22), c: mul(color, 0.65), c2: color }], q = fit.at(1.08 - fit.out, new V3(), 0.066);
        [-1, 1].forEach((s) => a.push.apply(a, placed([
          { g: catEarGeo(), c: mul(color, 0.72), c2: color, s: HSCL },
          { g: catEarGeo(), c: 0xff8db8, c2: 0xffc4db, p: [0, -0.006, 0.016], s: 0.56 * HSCL }
        ], [s * q.x, q.y, q.z], [Math.min(0.3, Math.max(-0.15, fit.lean)), -s * 0.14, -s * 0.42])));
        return a;
      },
      antlers(color, _jk, fit) {
        const a = [{ g: fit.geo(0.04, Math.PI - 0.04, 0.019, 0.015, 22), c: mul(color, 0.65), c2: color }], q = fit.at(1.18 - fit.out, new V3(), -0.016);
        [-1, 1].forEach((s) => a.push.apply(a, placed([
          { g: antlerGeo(), c: 0x6b4528, c2: 0xc2986b, r: [0.06, 0, -s * 0.24], s: [s * HSCL, HSCL, HSCL] },
          { g: tineGeo(), c: 0x7d5333, c2: 0xc8a074, p: [s * 0.035 * HSCL, 0.078 * HSCL, 0.012 * HSCL], r: [0.2, s * 0.3, -s * 0.18], s: HSCL },
          { g: tineGeo(), c: 0x7d5333, c2: 0xc8a074, p: [s * 0.070 * HSCL, 0.148 * HSCL, 0.020 * HSCL], r: [-0.15, -s * 0.25, -s * 0.42], s: 0.8 * HSCL },
          { g: ball(6, 4), c: color, p: [-s * 0.006 * HSCL, 0.012 * HSCL, 0.022 * HSCL], s: 0.029 * HSCL }
        ], [s * q.x, q.y, q.z], [Math.min(0.2, Math.max(-0.2, fit.lean)), 0, 0])));
        return a;
      },
      ushanka() {
        const body = new THREE.Color(0x2b436e), furD = 0xdad1c2, furL = 0xf6f0e4;
        const ushCuff = G("ushCuff2", () => surf(LOD > 1 ? 10 : 18, LOD > 1 ? 5 : 8, (u, v, out) => {
          const ang = (u - 0.5) * 1.92, env = Math.sin(v * Math.PI);
          const rx = (0.278 + 0.030 * env) * HSCL, rz = (0.296 + 0.038 * env) * HSCL;
          const y = lerp(0.068, 0.236, v) * HSCL + 0.014 * Math.cos(ang * 1.4) * v * HSCL;
          const plush = 1 + 0.025 * Math.sin(ang * 8 + v * 6) * env;
          out.set(Math.sin(ang) * rx * plush, y, Math.cos(ang) * rz * plush);
        }, { center: [0, 0.14, 0.12] }));
        const a = [
          { g: beanieGeo(), r: [-0.36, 0, 0], f: (c, x, y) => { if (y < 0.125) c.set(furD); else c.copy(body).multiplyScalar(0.76 + 0.34 * Math.max(0, y)); } },
          { g: ushCuff, c: furD, c2: furL, r: [-0.36, 0, 0], f: (c, x, y) => { c.multiplyScalar(0.92 + 0.08 * Math.cos(x * 16 + y * 18)); } },
          { g: ring("ushRim2", 0.278 * HSCL, 0.054 * HSCL, 1, 0.06, 16, 6), c: furD, c2: furL, p: [0, 0.098 * HSCL, -0.034 * HSCL], r: [-0.36, 0, 0], s: [1, 1, 1.06] }];
        [-1, 1].forEach((s) => {
          a.push({ g: ball(10, 7), c: 0x1e3052, c2: 0x385485, p: [s * HRX * 1.03, -0.062 * HSCL, -0.008], r: [0.06, -s * 0.14, s * 0.16], s: [0.054, 0.156, 0.104] });
          a.push({ g: ball(10, 7), c: furD, c2: furL, p: [s * HRX * 0.93, -0.072 * HSCL, 0.004], r: [0.06, -s * 0.14, s * 0.16], s: [0.052, 0.152, 0.098],
            f: (c, x, y) => { c.multiplyScalar(0.94 + 0.06 * Math.sin(x * 20 + y * 16)); } });
          a.push({ g: box(), c: 0x222836, p: [s * HRX * 0.89, -0.214 * HSCL, 0.014], r: [0, 0, s * 0.12], s: [0.015, 0.050, 0.015] });
        });
        return a;
      },
      crown(color) {
        const tilt = -0.14, by = 0.250 * HSCL, bz = 0.008 * HSCL;
        const a = [{ g: crownGeo(), c: 0xd99e1e, c2: 0xffe885, p: [0, by, bz], r: [tilt, 0, 0], s: HSCL, spec: true }];
        for (let i = 0; i < 5; i++) {
          const ph = i * TAU / 5, x = Math.sin(ph) * 0.172 * HSCL, lz = Math.cos(ph) * 0.178 * HSCL, dy = 0.136 * HSCL;
          a.push({ g: ball(6, 4), c: 0xffdf6b, c2: 0xfff4b0, p: [x, by + dy * Math.cos(tilt) - lz * Math.sin(tilt), bz + dy * Math.sin(tilt) + lz * Math.cos(tilt)], s: 0.023 * HSCL, spec: true });
        }
        [0, 1.25, -1.25].forEach((ph, i) => {
          const r = 0.158 * HSCL, x = Math.sin(ph) * r, lz = Math.cos(ph) * r * 1.05, dy = 0.044 * HSCL;
          a.push({ g: ball(6, 4), c: i ? 0x4aa3ff : 0xe8334a, p: [x, by + dy * Math.cos(tilt) - lz * Math.sin(tilt), bz + dy * Math.sin(tilt) + lz * Math.cos(tilt)], s: [0.020 * HSCL, 0.023 * HSCL, 0.015 * HSCL], spec: true });
        });
        return a;
      },
      wizard(color) {
        const tilt = -0.22, c0 = mul(color, 0.54), c1 = mul(color, 0.88);
        return [
          { g: wizBrimGeo(), c: c0, c2: mul(color, 0.82), p: [0, 0.132 * HSCL, -0.026 * HSCL], r: [tilt, 0, 0], s: HSCL },
          { g: ring("wizBand", 0.258 * HSCL, 0.032 * HSCL, 1.1, 0, 14, 4), c: 0xdca522, c2: 0xffe26a, p: [0, 0.156 * HSCL, -0.032 * HSCL], r: [tilt, 0, 0], s: [1, 1, 1.06] },
          { g: wizConeGeo(), c: c0, c2: c1, p: [0, 0.132 * HSCL, -0.026 * HSCL], r: [tilt, 0, 0], s: HSCL },
          { g: starGeo(), c: 0xf7c93e, c2: 0xfff0a0, p: [0.010 * HSCL, 0.314 * HSCL, 0.106 * HSCL], r: [tilt - 0.40, 0, 0.08], s: 0.068 * HSCL }];
      },
      santa() {
        const tilt = -0.29, py = 0.104 * HSCL, pz = -0.014 * HSCL, tx = 0.212 * HSCL, ty = 0.30 * HSCL, tz = -0.25 * HSCL;
        return [
          { g: santaConeGeo(), c: 0xa41624, c2: 0xe6293b, p: [0, py, pz], r: [tilt, 0, 0], s: HSCL },
          { g: ring("santaCuff", 0.280 * HSCL, 0.046 * HSCL, 1.0, 0.22, 14, 5), c: FLUFF_D, c2: FLUFF, p: [0, py + 0.008, pz], r: [tilt, 0, 0], s: [1, 1, 1.06] },
          { g: fluffBall(), c: FLUFF_D, c2: FLUFF, p: [tx, py + ty * Math.cos(tilt) - tz * Math.sin(tilt), pz + ty * Math.sin(tilt) + tz * Math.cos(tilt)], s: 0.074 * HSCL }
        ];
      },
      elf() {
        const tilt = -0.22, py = 0.088 * HSCL, pz = -0.014 * HSCL, tx = -0.122 * HSCL, ty = 0.52 * HSCL, tz = -0.215 * HSCL;
        const bx = tx, by = py + ty * Math.cos(tilt) - tz * Math.sin(tilt), bz = pz + ty * Math.sin(tilt) + tz * Math.cos(tilt);
        const a = [
          { g: elfConeGeo(), c: 0x157038, c2: 0x29ba5c, p: [0, py, pz], r: [tilt, 0, 0], s: HSCL },
          { g: elfCuffGeo(), c: 0xb01a28, c2: 0xe83344, p: [0, py + 0.008, pz], r: [tilt, 0, 0], s: HSCL },
          { g: ball(7, 5), c: 0xdca522, c2: 0xffe87a, p: [bx, by, bz], s: 0.044 * HSCL },
          { g: ring("elfBellRing", 0.018 * HSCL, 0.007 * HSCL, 1, 0, 8, 4), c: 0xc48b14, p: [bx, by + 0.039 * HSCL, bz] }
        ];
        for (let i = 0; i < 8; i++) {
          const ph = ((i + 0.5) / 8 - 0.5) * TAU, lx = Math.sin(ph) * 0.298 * HSCL, ly = -0.060 * HSCL, lz = Math.cos(ph) * 0.316 * HSCL;
          a.push({ g: ball(5, 4), c: 0xe0aa20, c2: 0xffe880, p: [lx, py + 0.008 + ly * Math.cos(tilt) - lz * Math.sin(tilt), pz + ly * Math.sin(tilt) + lz * Math.cos(tilt)], s: 0.016 * HSCL });
        }
        return a;
      },
      tophat() {
        const brim = G("thBrim", () => new THREE.CylinderGeometry(0.275, 0.282, 0.020, LOD > 1 ? 10 : 16));
        const cyl = G("thCrown", () => new THREE.CylinderGeometry(0.198, 0.170, 0.242, LOD > 1 ? 10 : 16));
        const band = G("thBand", () => new THREE.CylinderGeometry(0.178, 0.173, 0.046, LOD > 1 ? 10 : 16));
        const tilt = [-0.14, 0, -0.06], rx = -0.14, rz = -0.06;
        return [
          { g: brim, c: 0x1a202e, c2: 0x2e364c, p: [0.014, 0.247 * HSCL, 0.008], r: tilt, s: [HSCL, HSCL, 1.04 * HSCL] },
          { g: cyl, c: 0x171c28, c2: 0x313a52, p: [0.020, 0.368 * HSCL, -0.010], r: tilt, s: [HSCL, HSCL, 1.04 * HSCL] },
          { g: band, c: 0xb51c2c, c2: 0xeb3446, p: [0.015, 0.278 * HSCL, 0.002], r: tilt, s: [HSCL, HSCL, 1.04 * HSCL] },
          { g: catEarGeo(), c: 0x166d34, c2: 0x2aad54, p: [0.164 * HSCL, 0.279 * HSCL, 0.130 * HSCL], r: [rx + 0.4, 0.3, rz - 0.8], s: [0.52 * HSCL, 0.65 * HSCL, 0.3 * HSCL] },
          { g: catEarGeo(), c: 0x166d34, c2: 0x2aad54, p: [0.124 * HSCL, 0.314 * HSCL, 0.142 * HSCL], r: [rx + 0.3, 0.1, rz + 0.2], s: [0.48 * HSCL, 0.60 * HSCL, 0.3 * HSCL] },
          { g: ball(5, 4), c: 0xd91a2c, c2: 0xff5a68, p: [0.138 * HSCL, 0.282 * HSCL, 0.144 * HSCL], s: 0.017 * HSCL },
          { g: ball(5, 4), c: 0xd91a2c, c2: 0xff5a68, p: [0.156 * HSCL, 0.296 * HSCL, 0.128 * HSCL], s: 0.015 * HSCL },
          { g: ball(5, 4), c: 0xd91a2c, c2: 0xff5a68, p: [0.120 * HSCL, 0.296 * HSCL, 0.152 * HSCL], s: 0.014 * HSCL }
        ];
      },
      icecrown() {
        const tilt = -0.14, by = 0.258 * HSCL, bz = 0.008 * HSCL, spike = G("iceSpike", () => new THREE.ConeGeometry(0.036, 1, 4));
        const a = [
          { g: ring("iceBand", 0.166 * HSCL, 0.020 * HSCL, 1.15, 0, 14, 4), c: 0x6ec8f7, c2: 0xe8f9ff, p: [0, by, bz], r: [tilt, 0, 0], s: [1, 1, 1.05], spec: true }
        ];
        const n = 7;
        for (let i = 0; i < n; i++) {
          const ph = i * TAU / n, r = 0.168 * HSCL, h = (i === 0 ? 0.195 : (i === 1 || i === n - 1) ? 0.150 : 0.112) * HSCL;
          const x = Math.sin(ph) * r, lz = Math.cos(ph) * r * 1.05, dy = h * 0.44;
          a.push({ g: spike, c: 0x5cc4f8, c2: 0xf2fbff, p: [x * 1.02, by + dy * Math.cos(tilt) - lz * Math.sin(tilt), bz + dy * Math.sin(tilt) + lz * Math.cos(tilt)], r: [tilt + Math.cos(ph) * 0.14, ph, -Math.sin(ph) * 0.14], s: [0.95 * HSCL, h, 0.72 * HSCL], spec: true });
          const gz = lz * 1.04, gdy = 0.008 * HSCL;
          a.push({ g: ball(5, 4), c: 0x9ce3ff, c2: 0xffffff, p: [x * 1.04, by + gdy * Math.cos(tilt) - gz * Math.sin(tilt), bz + gdy * Math.sin(tilt) + gz * Math.cos(tilt)], s: [0.016 * HSCL, 0.020 * HSCL, 0.013 * HSCL], spec: true });
        }
        return a;
      },
      halo() {
        return [
          { g: ring("haloRing", 0.185 * HSCL, 0.020 * HSCL, 1, 0, 18, 5), c: 0xe6a818, c2: 0xfff2a6, p: [0, 0.438 * HSCL, -0.014], r: [-0.14, 0, 0], spec: true },
          { g: starGeo(), c: 0xf5bf24, c2: 0xfff8c4, p: [0, 0.462 * HSCL, 0.172 * HSCL], r: [-0.14, 0, 0], s: 0.048 * HSCL, spec: true }
        ];
      },
      aurora_crown() {
        const tilt = -0.14, by = 0.244 * HSCL, bz = 0.008 * HSCL, spike = G("iceSpike", () => new THREE.ConeGeometry(0.036, 1, 4));
        const sdy = 0.222 * HSCL, slz = 0.172 * 1.05 * HSCL;
        const a = [
          { g: ring("auroraBand", 0.174 * HSCL, 0.022 * HSCL, 1.15, 0, 16, 4), c: 0x2fd8b4, c2: 0xb68eff, p: [0, by, bz], r: [tilt, 0, 0], s: [1, 1, 1.05], spec: true },
          { g: starGeo(), c: 0xffe46b, c2: 0xffffff, p: [0, by + sdy * Math.cos(tilt) - slz * Math.sin(tilt), bz + sdy * Math.sin(tilt) + slz * Math.cos(tilt)], r: [tilt, 0, 0], s: 0.042 * HSCL, spec: true }
        ];
        const pal = [[0x38f2c2, 0xdcfaff], [0x46c4ff, 0xffffff], [0xb478ff, 0xf6ebff]];
        const n = 7;
        for (let i = 0; i < n; i++) {
          const ph = i * TAU / n, r = 0.172 * HSCL, h = (i === 0 ? 0.215 : (i === 1 || i === n - 1) ? 0.160 : 0.118) * HSCL;
          const x = Math.sin(ph) * r, lz = Math.cos(ph) * r * 1.05, dy = h * 0.44;
          const pc = pal[i % pal.length];
          a.push({ g: spike, c: pc[0], c2: pc[1], p: [x * 1.02, by + dy * Math.cos(tilt) - lz * Math.sin(tilt), bz + dy * Math.sin(tilt) + lz * Math.cos(tilt)], r: [tilt + Math.cos(ph) * 0.14, ph, -Math.sin(ph) * 0.14], s: [0.95 * HSCL, h, 0.72 * HSCL], spec: true });
          const gz = lz * 1.04, gdy = 0.008 * HSCL;
          a.push({ g: ball(5, 4), c: pc[1], c2: 0xffe885, p: [x * 1.04, by + gdy * Math.cos(tilt) - gz * Math.sin(tilt), bz + gdy * Math.sin(tilt) + gz * Math.cos(tilt)], s: [0.018 * HSCL, 0.022 * HSCL, 0.014 * HSCL], spec: true });
        }
        return a;
      },
      founder() {
        const tilt = -0.14, by = 0.250 * HSCL, bz = 0.008 * HSCL;
        const ct = Math.cos(tilt), st = Math.sin(tilt);
        const at = (x, dy, lz) => [x, by + dy * ct - lz * st, bz + dy * st + lz * ct];
        const a = [
          { g: ring("founderBand", 0.172 * HSCL, 0.022 * HSCL, 1.15, 0, 16, 4), c: 0xd99e1e, c2: 0xffe885, p: [0, by, bz], r: [tilt, 0, 0], s: [1, 1, 1.05], spec: true }
        ];
        const n = 6;
        for (let i = 0; i < n; i++) {
          const ph = i * TAU / n, r = 0.170 * HSCL;
          const x = Math.sin(ph) * r, lz = Math.cos(ph) * r * 1.05;
          const tipH = (i === 0 ? 0.128 : (i === 1 || i === n - 1) ? 0.096 : 0.078) * HSCL;
          const starS = (i === 0 ? 0.044 : (i === 1 || i === n - 1) ? 0.032 : 0.026) * HSCL;
          a.push({ g: ball(5, 4), c: 0xe2a822, c2: 0xfff0a8, p: at(x, tipH * 0.45, lz), s: [0.014 * HSCL, tipH * 0.48, 0.014 * HSCL], spec: true });
          a.push({ g: starGeo(), c: 0xf5be2e, c2: 0xfff6b8, p: at(x * 1.02, tipH, lz * 1.02), r: [tilt, ph, 0], s: starS, spec: true });
        }
        a.push({ g: ball(6, 4), c: 0x56ccf8, c2: 0xe8fbff, p: at(0, 0.022 * HSCL, 0.184 * HSCL), s: [0.024 * HSCL, 0.028 * HSCL, 0.018 * HSCL], spec: true });
        [-0.56, 0.56].forEach((ph) => {
          const r = 0.180 * HSCL;
          a.push({ g: ball(5, 4), c: 0x7fe0ff, c2: 0xffffff, p: at(Math.sin(ph) * r, 0.014 * HSCL, Math.cos(ph) * r * 1.05), s: [0.015 * HSCL, 0.018 * HSCL, 0.012 * HSCL], spec: true });
        });
        return a;
      }
    },
    scarf: {
      striped(color) { return scarfParts(color, true); },
      plain(color) { return scarfParts(color, false); }
    },
    backpack: {
      classic(color) {
        const c = mul(color, 0.92), c2 = tint(color, 0.14), cd = mul(color, 0.68), pip = mul(color, 0.56);
        return [
          { g: box(), c: cd, c2: c, p: [0, 0.01, -0.014], s: [0.23, 0.27, 0.048] },
          { g: ball(9, 6), c, c2, p: [0, 0.03, -0.080], s: [0.20, 0.23, 0.125] },
          { g: box(), c: pip, p: [-0.156, 0.02, -0.118], r: [0, 0.22, 0], s: [0.015, 0.26, 0.026] },
          { g: box(), c: pip, p: [0.156, 0.02, -0.118], r: [0, -0.22, 0], s: [0.015, 0.26, 0.026] },
          { g: ring("bpMainZipPip", 0.148, 0.008, 1.15, 0, 14, 4), c: pip, p: [0, 0.04, -0.132], r: [0.12, 0, 0], s: [1.02, 1.12, 0.7] },
          { g: ball(8, 5), c: 0x6e472b, c2: 0x91603c, p: [0, -0.12, -0.090], s: [0.195, 0.09, 0.125] },
          { g: ball(8, 5), c: cd, c2: c, p: [0, -0.04, -0.190], s: [0.152, 0.120, 0.058] },
          { g: box(), c: pip, p: [0, 0.035, -0.238], s: [0.195, 0.018, 0.020] },
          { g: box(), c: 0xd8e1ee, c2: 0xffffff, p: [-0.048, 0.168, -0.146], r: [0.18, 0, 0.24], s: [0.015, 0.030, 0.012], spec: true },
          { g: box(), c: 0xd8e1ee, c2: 0xffffff, p: [0.048, 0.168, -0.146], r: [0.18, 0, -0.24], s: [0.015, 0.030, 0.012], spec: true },
          { g: box(), c: 0xd8e1ee, c2: 0xffffff, p: [0.056, 0.026, -0.242], r: [0, 0, -0.16], s: [0.020, 0.036, 0.014], spec: true },
          { g: box(), c: 0xd8e1ee, c2: 0xffffff, p: [-0.140, -0.095, -0.068], r: [0, 0.18, 0], s: [0.022, 0.022, 0.016], spec: true },
          { g: box(), c: 0xd8e1ee, c2: 0xffffff, p: [0.140, -0.095, -0.068], r: [0, -0.18, 0], s: [0.022, 0.022, 0.016], spec: true },
          { g: box(), c: 0x6e472b, c2: 0x91603c, p: [0, 0.10, -0.204], r: [0, 0, Math.PI / 4], s: [0.052, 0.052, 0.018] },
          { g: ball(5, 4), c: 0xd9a830, c2: 0xfff09a, p: [0, 0.10, -0.214], s: [0.012, 0.012, 0.008], spec: true },
          { g: ring("bpHandle2", 0.056, 0.017, 1.15, 0, 10, 5), c: cd, c2: c, p: [0, 0.245, -0.068], r: [Math.PI * 0.42, 0, 0] }];
      },
      cat() {
        const fur = 0xe68438, furL = 0xffb66b, cream = 0xfff3e0, pink = 0xff82a8;
        const a = [
          { g: ball(9, 6), c: fur, c2: furL, p: [0, -0.02, -0.09], s: [0.195, 0.225, 0.130] },
          { g: ball(8, 6), c: 0xf4e3ca, c2: cream, p: [0, -0.04, -0.155], s: [0.132, 0.155, 0.088] },
          { g: ball(8, 5), c: 0xd92838, c2: 0xff5264, p: [0, 0.108, -0.105], s: [0.132, 0.028, 0.118] },
          { g: ball(5, 4), c: 0xdca522, c2: 0xffe885, p: [0, 0.092, -0.212], s: 0.024, spec: true },
          { g: ball(9, 6), c: fur, c2: furL, p: [0, 0.21, -0.10], s: [0.165, 0.148, 0.140] },
          { g: ball(7, 5), c: 0xf7e9d4, c2: cream, p: [0, 0.184, -0.224], s: [0.068, 0.042, 0.036] },
          { g: ball(6, 4), c: pink, c2: 0xffb6d0, p: [0, 0.196, -0.256], s: [0.024, 0.017, 0.016] },
          { g: ring("catPackTail", 0.082, 0.024, 1.0, 0, 10, 4), c: fur, c2: furL, p: [0.125, -0.105, -0.155], r: [0.35, -0.45, 0.30], s: [0.9, 1.15, 0.9] },
          { g: ball(5, 4), c: cream, p: [0.195, -0.055, -0.155], s: 0.028 }
        ];
        [-1, 1].forEach((s) => {
          a.push({ g: catEarGeo(), c: fur, c2: furL, p: [s * 0.098, 0.348, -0.105], r: [0.12, s * 0.18, -s * 0.34], s: 0.85 });
          a.push({ g: catEarGeo(), c: pink, c2: 0xffbfd6, p: [s * 0.098, 0.340, -0.118], r: [0.12, s * 0.18, -s * 0.34], s: 0.48 });
          a.push({ g: ball(5, 4), c: 0x161c2c, p: [s * 0.058, 0.236, -0.226], s: 0.020 });
          a.push({ g: ball(4, 3), c: 0xffffff, p: [s * 0.052, 0.244, -0.242], s: 0.008 });
          a.push({ g: ball(6, 4), c: fur, c2: furL, p: [s * 0.188, -0.01, -0.095], r: [0, 0, s * 0.42], s: [0.048, 0.115, 0.062] });
          a.push({ g: ball(6, 4), c: cream, c2: 0xffffff, p: [s * 0.088, -0.205, -0.132], s: [0.054, 0.036, 0.068] });
        });
        return a;
      },
      penguin() {
        const body = 0x26344a, belly = 0xf5f8ff, beak = 0xff9224;
        const a = [
          { g: ball(9, 6), c: body, c2: 0x3b4e6b, p: [0, -0.02, -0.09], s: [0.205, 0.235, 0.135] },
          { g: ball(8, 6), c: 0xe2eaf6, c2: belly, p: [0, -0.04, -0.16], s: [0.145, 0.165, 0.095] },
          { g: ball(9, 6), c: body, c2: 0x3f5475, p: [0, 0.20, -0.10], s: [0.155, 0.145, 0.135] },
          { g: ball(6, 4), c: beak, c2: 0xffb84d, p: [0, 0.18, -0.245], s: [0.052, 0.036, 0.06] }];
        [-1, 1].forEach((s) => {
          a.push({ g: ball(6, 4), c: belly, p: [s * 0.055, 0.225, -0.215], s: [0.038, 0.042, 0.028] });
          a.push({ g: ball(5, 4), c: 0x181c24, p: [s * 0.055, 0.23, -0.238], s: 0.018 });
          a.push({ g: ball(6, 4), c: body, c2: 0x3b4e6b, p: [s * 0.21, -0.01, -0.09], r: [0, 0, s * 0.45], s: [0.05, 0.125, 0.065] });
          a.push({ g: ball(6, 4), c: beak, p: [s * 0.092, -0.222, -0.112], s: [0.058, 0.032, 0.08] });
        });
        return a;
      },
      rocket(color) {
        const ac = color === 0xffffff ? 0xd93a48 : color, cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10)), cone = G("rCone", () => new THREE.ConeGeometry(1, 1, 10));
        const a = [{ g: box(), c: 0x454f60, c2: 0x627087, p: [0, 0.02, -0.03], s: [0.32, 0.30, 0.06] }];
        [-1, 1].forEach((s) => {
          const x = s * 0.115;
          a.push({ g: cyl, c: 0xdde5f2, c2: 0xffffff, p: [x, 0.01, -0.12], s: [0.074, 0.34, 0.074] });
          a.push({ g: cyl, c: mul(ac, 0.85), c2: ac, p: [x, -0.08, -0.12], s: [0.077, 0.07, 0.077] });
          a.push({ g: cone, c: mul(ac, 0.85), c2: tint(ac, 0.2), p: [x, 0.24, -0.12], s: [0.076, 0.13, 0.076] });
          a.push({ g: cone, c: 0x2e3440, p: [x, -0.18, -0.12], s: [0.062, 0.07, 0.062] });
          a.push({ g: cone, c: 0xffd84a, c2: 0xff5a1f, p: [x, -0.255, -0.12], r: [Math.PI, 0, 0], s: [0.048, 0.11, 0.048] });
          a.push({ g: box(), c: ac, p: [x + s * 0.078, -0.08, -0.12], r: [0, 0, -s * 0.35], s: [0.045, 0.12, 0.024] });
        });
        return a;
      },
      cocoa(color) {
        const mug = color === 0xffffff ? 0xd93a48 : color, cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10));
        const a = [
          { g: cyl, c: mul(mug, 0.82), c2: tint(mug, 0.12), p: [0, -0.02, -0.13], s: [0.165, 0.32, 0.165] },
          { g: cyl, c: 0xf7fbff, p: [0, -0.03, -0.13], s: [0.169, 0.07, 0.169] },
          { g: cyl, c: 0x452214, c2: 0x5c301c, p: [0, 0.13, -0.13], s: [0.145, 0.03, 0.145] },
          { g: G("mugHandle", () => new THREE.TorusGeometry(0.10, 0.026, 6, 10, Math.PI)), c: mul(mug, 0.85), c2: mug, p: [0.16, -0.02, -0.13], r: [0, 0, -Math.PI / 2] },
          { g: cyl, c: 0xffffff, c2: 0xd93a48, p: [0.06, 0.22, -0.15], r: [0.15, 0, -0.22], s: [0.02, 0.19, 0.02], f: (c, x, y) => { c.set(Math.floor((y + 0.5) * 6) % 2 ? 0xd93a48 : 0xffffff); } }];
        [[-0.055, -0.16, 0.046], [0.045, -0.09, 0.042], [-0.015, -0.06, 0.04]].forEach(([mx, mz, ms]) => a.push({ g: fluffBall(), c: FLUFF_D, c2: FLUFF, p: [mx, 0.16, mz], s: [ms, ms * 0.85, ms] }));
        return a;
      },
      present() {
        const bow = ring("bowLoop", 0.062, 0.022, 0.72, 0, 10, 4);
        const a = [
          { g: box(), c: 0x0f5c2d, c2: 0x157a3d, p: [0, -0.068, -0.020], s: [0.24, 0.28, 0.05] },
          { g: box(), c: 0x157a3d, c2: 0x24b45c, p: [0, -0.068, -0.094], r: [0.05, 0, 0], s: [0.34, 0.33, 0.21] },
          { g: box(), c: 0xb81a28, c2: 0xe43242, p: [0, 0.105, -0.086], r: [0.05, 0, 0], s: [0.365, 0.068, 0.235] },
          { g: box(), c: 0xd9a218, c2: 0xffe478, p: [0, -0.068, -0.094], r: [0.05, 0, 0], s: [0.065, 0.345, 0.222] },
          { g: box(), c: 0xd9a218, c2: 0xffe478, p: [0, -0.068, -0.094], r: [0.05, 0, 0], s: [0.352, 0.065, 0.222] },
          { g: box(), c: 0xd9a218, c2: 0xffe478, p: [0, 0.106, -0.086], r: [0.05, 0, 0], s: [0.072, 0.078, 0.246] },
          { g: box(), c: 0xd9a218, c2: 0xffe478, p: [0, 0.106, -0.086], r: [0.05, 0, 0], s: [0.376, 0.078, 0.072] },
          { g: ball(6, 4), c: 0xe6b422, c2: 0xfff09a, p: [0, 0.164, -0.084], s: 0.036 }
        ];
        [0.65, -0.65, 2.49, -2.49].forEach((ry) => a.push({ g: bow, c: 0xe0a81a, c2: 0xffe885, p: [Math.sin(ry) * 0.055, 0.184, -0.084 + Math.cos(ry) * 0.055], r: [0.32, ry, 0] }));
        return a;
      },
      candycane() {
        const bow = ring("bowLoop", 0.048, 0.016, 0.72, 0, 8, 4);
        return [
          { g: box(), c: 0x15783a, c2: 0x26b45c, p: [0, 0.0, -0.03], s: [0.16, 0.16, 0.04] },
          { g: caneGeo(), c: 0xffffff, p: [-0.04, 0.04, -0.09], r: [0, 0, -0.34], s: 1.08 },
          { g: ball(6, 4), c: 0x168040, c2: 0x26b45c, p: [-0.02, 0.01, -0.128], s: 0.032 },
          { g: bow, c: 0x15783a, c2: 0x28b85c, p: [-0.06, 0.02, -0.132], r: [0.3, 0.5, -0.2] },
          { g: bow, c: 0x15783a, c2: 0x28b85c, p: [0.02, 0.00, -0.132], r: [0.3, -0.5, 0.2] }
        ];
      },
      lollipop() {
        const cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10));
        const bow = ring("bowLoop", 0.044, 0.015, 0.72, 0, 8, 4);
        const pal = [0xee2e42, 0xffffff, 0xffd034, 0xffffff, 0x38d2b6, 0xffffff];
        return [
          { g: box(), c: 0xc81e30, c2: 0xe8485a, p: [0, -0.04, -0.03], s: [0.15, 0.14, 0.04] },
          { g: cyl, c: 0xeef3fa, c2: 0xffffff, p: [-0.01, -0.14, -0.08], r: [0, 0, -0.08], s: [0.021, 0.42, 0.021] },
          { g: lolliDiscGeo(), p: [0.01, 0.14, -0.09], r: [0, 0, -0.08], f: (c, x, y) => {
            const ang = Math.atan2(y, x), r = Math.hypot(x, y);
            const idx = Math.floor((((ang / TAU + 1) + r * 3.8) * 6) % 6 + 6) % 6;
            c.set(pal[idx]).multiplyScalar(0.92 + 0.08 * (1 - r / 0.24));
          } },
          { g: ring("lolliRim", 0.228, 0.019, 1, 0, 18, 4), c: 0xf4f8ff, c2: 0xffffff, p: [0.01, 0.14, -0.09], r: [Math.PI / 2, -0.08, 0] },
          { g: ball(5, 4), c: 0xd92438, p: [0.0, -0.09, -0.096], s: 0.028 },
          { g: bow, c: 0xc81e30, c2: 0xf24052, p: [-0.04, -0.09, -0.100], r: [0.2, 0.5, 0] },
          { g: bow, c: 0xc81e30, c2: 0xf24052, p: [0.04, -0.09, -0.100], r: [0.2, -0.5, 0] }
        ];
      },
      xmastree() {
        const cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10)), cone = G("rCone", () => new THREE.ConeGeometry(1, 1, 10));
        const snowTip = (c, x, y, z) => { if (y < -0.34 && Math.sin(Math.atan2(x, z) * 5) > 0.1) c.lerp(WHITE, 0.65); };
        const a = [
          { g: cyl, c: 0x704220, c2: 0x985b2e, p: [0, -0.22, -0.105], s: [0.075, 0.085, 0.075] },
          { g: cyl, c: 0xc22030, p: [0, -0.19, -0.105], s: [0.082, 0.024, 0.082] },
          { g: cone, c: 0x136430, c2: 0x249e4c, p: [0, -0.07, -0.105], s: [0.20, 0.21, 0.18], f: snowTip },
          { g: cone, c: 0x167236, c2: 0x28ae54, p: [0, 0.06, -0.105], s: [0.16, 0.19, 0.15], f: snowTip },
          { g: cone, c: 0x19803d, c2: 0x2ec05c, p: [0, 0.18, -0.105], s: [0.115, 0.16, 0.11], f: snowTip },
          { g: starGeo(), c: 0xf0bc22, c2: 0xfff59e, p: [0, 0.30, -0.105], s: 0.062 }
        ];
        [[-0.10, -0.09, -0.195, 0xf03048], [0.11, -0.07, -0.185, 0xffd23a], [0.01, -0.04, -0.235, 0x42c2ff],
         [-0.08, 0.05, -0.185, 0xff68b8], [0.07, 0.07, -0.175, 0xf03048], [0.0, 0.15, -0.175, 0xffd23a]].forEach(([bx, by, bz, bc]) => {
          a.push({ g: ball(5, 4), c: bc, c2: tint(bc, 0.25), p: [bx, by, bz], s: 0.027 });
        });
        return a;
      },
      gingerhouse() {
        const a = [
          { g: box(), c: 0x6b3818, c2: 0x864a22, p: [0, -0.06, -0.03], s: [0.22, 0.20, 0.05] },
          { g: box(), c: 0x864a22, c2: 0xb06834, p: [0, -0.06, -0.105], s: [0.29, 0.24, 0.18] },
          { g: box(), c: 0x723b18, p: [-0.09, 0.11, -0.105], r: [0, 0, 0.60], s: [0.21, 0.034, 0.21] },
          { g: box(), c: 0x723b18, p: [0.09, 0.11, -0.105], r: [0, 0, -0.60], s: [0.21, 0.034, 0.21] },
          { g: box(), c: 0xeef3fc, c2: 0xffffff, p: [-0.09, 0.132, -0.105], r: [0, 0, 0.60], s: [0.22, 0.028, 0.22] },
          { g: box(), c: 0xeef3fc, c2: 0xffffff, p: [0.09, 0.132, -0.105], r: [0, 0, -0.60], s: [0.22, 0.028, 0.22] },
          { g: box(), c: 0xd42838, c2: 0xf44656, p: [0.085, 0.19, -0.085], s: [0.052, 0.085, 0.052] },
          { g: box(), c: 0xffc630, c2: 0xfff29a, p: [0, -0.02, -0.197], s: [0.10, 0.10, 0.014] },
          { g: box(), c: 0xfaf3e8, p: [0, -0.02, -0.205], s: [0.108, 0.016, 0.012] },
          { g: box(), c: 0xfaf3e8, p: [0, -0.02, -0.205], s: [0.016, 0.108, 0.012] },
          { g: box(), c: 0x5c3018, p: [0, -0.13, -0.197], s: [0.075, 0.10, 0.014] }
        ];
        [[-0.12, 0.07, 0xe83348], [-0.04, 0.15, 0x34c472], [0.04, 0.15, 0xffcf38], [0.12, 0.07, 0xff6fae]].forEach(([gx, gy, gc]) => {
          a.push({ g: ball(5, 4), c: gc, c2: tint(gc, 0.25), p: [gx, gy, -0.205], s: 0.024 });
        });
        return a;
      },
      sleighbell() {
        const bow = ring("bowLoop", 0.06, 0.02, 0.72, 0, 10, 4);
        const a = [
          { g: box(), c: 0x5e1820, c2: 0x86222d, p: [0, 0.04, -0.05], s: [0.27, 0.16, 0.04] },
          { g: ball(6, 4), c: 0xc21e2e, c2: 0xf04050, p: [0, 0.13, -0.11], s: 0.036 },
          { g: bow, c: 0xba1c2c, c2: 0xed3b4c, p: [-0.06, 0.145, -0.12], r: [0.25, 0.4, 0.15] },
          { g: bow, c: 0xba1c2c, c2: 0xed3b4c, p: [0.06, 0.145, -0.12], r: [0.25, -0.4, -0.15] },
          { g: catEarGeo(), c: 0x1a7a3a, c2: 0x2cb056, p: [-0.09, 0.18, -0.11], r: [0.1, 0, 0.9], s: [0.45, 0.55, 0.25] },
          { g: catEarGeo(), c: 0x1a7a3a, c2: 0x2cb056, p: [0.09, 0.18, -0.11], r: [0.1, 0, -0.9], s: [0.45, 0.55, 0.25] }
        ];
        [-1, 1].forEach((s) => {
          const x = s * 0.125;
          a.push({ g: ball(9, 7), c: 0xd99e18, c2: 0xfff099, p: [x, -0.04, -0.13], s: 0.122, spec: true });
          a.push({ g: ring("bellLoop", 0.032, 0.011, 1, 0, 8, 4), c: 0xc48b12, p: [x, 0.080, -0.13], r: [Math.PI / 2, 0, 0], spec: true });
          a.push({ g: box(), c: 0x2a1d0e, p: [x, -0.055, -0.246], s: [0.14, 0.022, 0.015] });
          a.push({ g: box(), c: 0x2a1d0e, p: [x, -0.055, -0.246], s: [0.022, 0.14, 0.015] });
        });
        return a;
      },
      snowglobe() {
        const cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 12)), cone = G("rCone", () => new THREE.ConeGeometry(1, 1, 8));
        return [
          { g: cyl, c: 0x3b2214, c2: 0x623922, p: [0, -0.15, -0.11], s: [0.175, 0.10, 0.175] },
          { g: box(), c: 0xdca522, c2: 0xffe478, p: [0, -0.15, -0.278], s: [0.11, 0.042, 0.018], spec: true },
          { g: ball(8, 5), c: 0xdfecfb, c2: 0xffffff, p: [0, -0.09, -0.11], s: [0.152, 0.042, 0.152] },
          { g: snowglobeDomeGeo(), c: 0x66c4f8, c2: 0xeaf9ff, p: [0, 0.02, -0.10] },
          { g: ring("sgRim", 0.178, 0.015, 1, 0, 18, 4), c: 0xa4e2ff, c2: 0xffffff, p: [0, 0.02, -0.145], r: [Math.PI / 2, 0, 0] },
          { g: cone, c: 0x167438, c2: 0x32b860, p: [-0.058, 0.0, -0.115], s: [0.062, 0.145, 0.062] },
          { g: ball(6, 5), c: 0xe6f0fc, c2: 0xffffff, p: [0.055, -0.035, -0.105], s: 0.042 },
          { g: ball(6, 5), c: 0xe6f0fc, c2: 0xffffff, p: [0.055, 0.022, -0.105], s: 0.030 },
          { g: cone, c: 0xff7e20, p: [0.055, 0.022, -0.142], r: [-Math.PI / 2, 0, 0], s: [0.010, 0.032, 0.010] },
          { g: cyl, c: 0x1c202c, p: [0.055, 0.056, -0.105], s: [0.024, 0.028, 0.024] },
          { g: ball(4, 3), c: 0xffffff, p: [-0.08, 0.11, -0.12], s: 0.014 },
          { g: ball(4, 3), c: 0xffffff, p: [0.07, 0.13, -0.13], s: 0.013 },
          { g: ball(4, 3), c: 0xffffff, p: [0.0, 0.15, -0.09], s: 0.012 }
        ];
      },
      wings() {
        const blade = wingBladeGeo();
        const a = [{ g: ball(6, 4), c: 0x7ad6ff, c2: 0xffffff, p: [0, 0.02, -0.035], s: [0.055, 0.08, 0.035] }];
        [-1, 1].forEach((s) => {
          [
            [0.06, 0.06, -0.045, [0.16, s * 0.24, -s * 0.64], [1.05, 1.15, 1]],
            [0.10, 0.04, -0.065, [0.18, s * 0.30, -s * 1.02], [0.92, 0.96, 1]],
            [0.11, 0.01, -0.075, [0.18, s * 0.32, -s * 1.38], [0.80, 0.78, 1]],
            [0.08, -0.03, -0.065, [-0.14, s * 0.26, -s * 2.15], [0.85, 0.76, 1]],
            [0.05, -0.06, -0.055, [-0.16, s * 0.22, -s * 2.52], [0.75, 0.62, 1]]
          ].forEach(([px, py, pz, rot, sc]) => {
            a.push({ g: blade, c: 0x5cc4fa, c2: 0xf4fbff, p: [s * px, py, pz], r: rot, s: sc });
          });
        });
        return a;
      },
      galaxy_pack() {
        const cyl = G("rCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10)), cone = G("rCone", () => new THREE.ConeGeometry(1, 1, 10));
        const a = [
          { g: box(), c: 0x241d4d, c2: 0x4c3ca8, p: [0, 0.02, -0.04], s: [0.34, 0.30, 0.06] },
          { g: ball(7, 5), c: 0x3b2a7e, c2: 0x765cff, p: [0, 0.02, -0.10], s: [0.13, 0.16, 0.08] },
          { g: starGeo(), c: 0xffdf6b, c2: 0xffffff, p: [0, 0.04, -0.185], s: 0.062 }
        ];
        [-1, 1].forEach((s) => {
          const x = s * 0.12;
          a.push({ g: cyl, c: 0x26215c, c2: 0x5c4ad8, p: [x, 0.01, -0.13], s: [0.072, 0.34, 0.072] });
          a.push({ g: cyl, c: 0x3bf0d0, c2: 0xd8ffff, p: [x, 0.08, -0.13], s: [0.076, 0.055, 0.076] });
          a.push({ g: cone, c: 0x58c8ff, c2: 0xeafaff, p: [x, 0.25, -0.13], s: [0.074, 0.14, 0.074] });
          a.push({ g: cone, c: 0x1d1940, p: [x, -0.18, -0.13], s: [0.060, 0.07, 0.060] });
          a.push({ g: cone, c: 0x64f4ff, c2: 0xc28cff, p: [x, -0.26, -0.13], r: [Math.PI, 0, 0], s: [0.052, 0.125, 0.052] });
          a.push({ g: box(), c: 0x9c6cff, c2: 0x62e8ff, p: [x + s * 0.09, -0.02, -0.13], r: [0, 0, -s * 0.42], s: [0.09, 0.18, 0.022] });
        });
        return a;
      }
    }
  };
  const scarfSegGeo = (i, nSeg) => G("scarfSeg." + i + "." + nSeg, () => surf(2, 5, (u, v, out) => {
    const ph0 = (i / nSeg - 0.5) * TAU, ph1 = ((i + 1) / nSeg - 0.5) * TAU;
    const ph = lerp(ph0, ph1, u), ps = v * TAU, R = 0.148, t = 0.052;
    out.set((R + t * Math.cos(ps)) * Math.sin(ph), t * Math.sin(ps) * 0.90, (R + t * Math.cos(ps)) * Math.cos(ph));
  }));
  const scarfRibbonGeo = (w, h, d, curve) => G("scarfRib3." + w + "." + h + "." + curve, () => {
    const g = surf(LOD ? 4 : 8, LOD ? 7 : 12, (u, v, out) => {
      const ph = u * TAU, wi = lerp(w * 0.44, w * 0.56, v), di = lerp(d * 0.55, d * 0.34, v);
      const cx = curve * Math.sin(v * Math.PI * 1.35) * 0.50, cz = 0.044 * Math.sin(v * Math.PI * 1.15) + 0.014 * v;
      out.set(cx + Math.cos(ph) * wi, -h * v, cz + Math.sin(ph) * di);
    });
    return g;
  });
  function scarfParts(color, striped) {
    const A = new THREE.Color(color), B = new THREE.Color(striped ? (A.r + A.g + A.b > 2.5 ? 0xd93a48 : 0xfff3e0) : mul(color, 0.82));
    const cA = A.getHex(), cB = B.getHex();
    if (LOD > 1) {
      return [
        { g: ring("scarf", 0.148, 0.056, 0.90, 0, 12, 5), c: cA, p: [0, -0.022, 0.004], r: [0.1, 0, 0] },
        { g: box(), c: striped ? cB : cA, c2: cA, p: [-0.08, -0.18, 0.194], r: [-0.1, 0, 0.1], s: [0.092, 0.32, 0.032], sec: "scarfTail" }
      ];
    }
    const parts = [];
    const addFringes = (baseP, rot, w, h, d, col, curve) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
      const off = new V3(), cx = curve * Math.sin(Math.PI * 1.35) * 0.50, cz = 0.044 * Math.sin(Math.PI * 1.15) + 0.014;
      [-0.86, -0.43, 0, 0.43, 0.86].forEach((f, idx) => {
        off.set(cx + f * w * 0.48, -h - 0.028, cz).applyQuaternion(q);
        parts.push({ g: ball(4, 3), c: mul(col, 0.86), c2: tint(col, 0.08), p: [baseP[0] + off.x, baseP[1] + off.y, baseP[2] + off.z], r: [rot[0], rot[1], rot[2] + f * 0.14], s: [w * 0.062, 0.038 + (idx % 2) * 0.005, d * 0.34], sec: "scarfTail" });
      });
    };
    if (striped) {
      const nSeg = 10;
      for (let i = 0; i < nSeg; i++) {
        const col = i % 2 ? cB : cA;
        parts.push({ g: scarfSegGeo(i, nSeg), c: mul(col, 0.90), c2: tint(col, 0.06), p: [0, -0.022, 0.004], r: [0.1, 0, 0] });
      }
      parts.push({
        g: scarfRibbonGeo(0.088, 0.38, 0.030, -0.022), p: [-0.072, -0.034, 0.168], r: [0.06, 0, 0.06], sec: "scarfTail",
        f: (c, x, y) => { c.set(Math.floor(-y / 0.064) % 2 ? cB : cA).multiplyScalar(0.92 + 0.06 * sstep(-0.38, 0, y)); }
      });
      addFringes([-0.072, -0.034, 0.168], [0.06, 0, 0.06], 0.088, 0.38, 0.030, cB, -0.022);
      parts.push({
        g: scarfRibbonGeo(0.080, 0.28, 0.028, -0.034), p: [-0.118, -0.034, 0.158], r: [-0.08, 0.24, -0.30], sec: "scarfTail",
        f: (c, x, y) => { c.set(Math.floor(-y / 0.056) % 2 ? cA : cB).multiplyScalar(0.90 + 0.06 * sstep(-0.28, 0, y)); }
      });
      addFringes([-0.118, -0.034, 0.158], [-0.08, 0.24, -0.30], 0.080, 0.28, 0.028, cA, -0.034);
      return parts;
    }
    const wrap = (c, x, y, z) => { c.copy(Math.floor((Math.atan2(x, z) + Math.PI) * 24 / TAU) % 2 ? B : A).multiplyScalar(y < 0 ? 0.88 : 1); };
    parts.push({ g: ring("scarf", 0.148, 0.054, 0.90, 0, 12, 5), f: wrap, p: [0, -0.022, 0.004], r: [0.1, 0, 0] });
    parts.push({ g: scarfRibbonGeo(0.088, 0.38, 0.028, -0.022), c: mul(cA, 0.88), c2: tint(cA, 0.08), p: [-0.072, -0.034, 0.168], r: [0.06, 0, 0.06], sec: "scarfTail" });
    addFringes([-0.072, -0.034, 0.168], [0.06, 0, 0.06], 0.088, 0.38, 0.028, cA, -0.022);
    parts.push({ g: scarfRibbonGeo(0.078, 0.28, 0.026, -0.034), c: mul(cA, 0.86), c2: tint(cA, 0.06), p: [-0.118, -0.034, 0.158], r: [-0.08, 0.24, -0.30], sec: "scarfTail" });
    addFringes([-0.118, -0.034, 0.158], [-0.08, 0.24, -0.30], 0.078, 0.28, 0.026, cA, -0.034);
    return parts;
  }
  const googlyDomeGeo = () => G("googlyDome2", () => surf(LOD > 1 ? 8 : 14, LOD > 1 ? 5 : 8, (u, v, out) => {
    const ph = (u - 0.5) * TAU, psi = v * Math.PI * 0.5;
    out.set(Math.sin(psi) * Math.sin(ph) * 0.044, Math.sin(psi) * Math.cos(ph) * 0.044, Math.cos(psi) * 0.036);
  }, { center: [0, 0, 0] }));
  /** 3D merged face items attached in head space (0 extra draw calls at LOD 2; metallic/glossy tags split cleanly at LOD 0/1). */
  function faceItemParts(fi, hairHex, hat, suit, strap) {
    if (!fi || fi === "none" || fi === "stickers") return [];
    const far = LOD > 1, suited = !!(suit && suit !== "none"), fullCap = !suited && !!FULL_HATS[hat];
    if (far && (fi === "glasses" || fi === "monocle" || fi === "bandage" || fi === "googly")) return [];
    const a = [];
    const templeGeo = (s, y, zFront, flareX) => G("templeArm4." + s + "." + (y || 0) + "." + (flareX || 0), () => {
      const yy = (y != null ? y : -0.002) + 0.004, zf = (zFront || 0.306) - 0.008, fx = flareX || 0;
      const xH = 0.146 + fx * 0.35, xMid = 0.268 + fx * 0.12, xEar = 0.280 + fx * 0.10;
      const P = [
        new V3(s * xH, yy + 0.008, zf),
        new V3(s * xMid, yy + 0.016, 0.145),
        new V3(s * xEar, yy + 0.018, -0.010),
        new V3(s * (xEar - 0.002), yy + 0.004, -0.050),
        new V3(s * (xEar - 0.010), yy - 0.044, -0.066)
      ];
      const curve = (v, out) => {
        if (v <= 0.54) {
          const t = v / 0.54, m = 1 - t;
          return out.set(m * m * P[0].x + 2 * m * t * P[1].x + t * t * P[2].x, m * m * P[0].y + 2 * m * t * P[1].y + t * t * P[2].y, m * m * P[0].z + 2 * m * t * P[1].z + t * t * P[2].z);
        }
        const t = (v - 0.54) / 0.46, m = 1 - t;
        return out.set(m * m * P[2].x + 2 * m * t * P[3].x + t * t * P[4].x, m * m * P[2].y + 2 * m * t * P[3].y + t * t * P[4].y, m * m * P[2].z + 2 * m * t * P[3].z + t * t * P[4].z);
      };
      const c = new V3(), a = new V3(), b = new V3(), tng = new V3(), n1 = new V3(), n2 = new V3();
      return surf(6, 16, (u, v, out) => {
        curve(v, c); curve(Math.min(1, v + 0.01), a); curve(Math.max(0, v - 0.01), b); tng.subVectors(a, b).normalize();
        n1.set(0, 1, 0).cross(tng); if (n1.lengthSq() < 1e-4) n1.set(1, 0, 0).cross(tng); n1.normalize();
        n2.crossVectors(tng, n1).normalize();
        const ph = u * TAU, r = 0.0072 * (v > 0.92 ? 0.78 : 1);
        out.copy(c).addScaledVector(n1, Math.cos(ph) * r * 0.92).addScaledVector(n2, Math.sin(ph) * r * 1.08);
      });
    });
    const pushTemple = (s, col, y, zFront, flareX, isSpec) => {
      a.push({ g: templeGeo(s, y, zFront, flareX), c: col, spec: !!isSpec });
    };
    if (fi === "glasses" || fi === "shades") {
      const fr = fi === "shades" ? 0x1e2330 : 0x3b2c25, z = 0.306, ey = -0.002;
      [-1, 1].forEach((s) => {
        a.push({ g: ring("glRim", 0.058, 0.010, 1, 0, 14, 4), c: fr, p: [s * 0.090, ey, z], r: [Math.PI / 2, 0, -s * 0.14], spec: fi === "glasses" });
        a.push({ g: box(), c: fr, p: [s * 0.036, ey - 0.004, z - 0.006], s: [0.014, 0.010, 0.016], spec: fi === "glasses" });
        a.push({ g: ball(5, 4), c: 0xdce4ee, c2: 0xffffff, p: [s * 0.034, ey - 0.010, z - 0.010], s: [0.0075, 0.013, 0.007], spec: true });
        if (fi === "shades") a.push({ g: ball(8, 4), p: [s * 0.090, ey, z - 0.002], r: [0, s * 0.14, 0], s: [0.054, 0.052, 0.012], f: (c, x, y) => { const sh = Math.exp(-Math.pow((x - y * 0.7 - 0.15) * 4, 2)); c.set(0x141824).lerp(new THREE.Color(0x78c8ff), sh * 0.45); } });
        else if (!far) a.push({ g: ball(8, 4), c: 0xeef8ff, c2: 0xffffff, p: [s * 0.090, ey, z - 0.002], r: [0, s * 0.14, 0], s: [0.052, 0.050, 0.004], googly: true });
        if (!far) pushTemple(s, fr, ey, z, 0, fi === "glasses");
      });
      a.push({ g: box(), c: fr, p: [0, ey + 0.010, z + 0.008], s: [0.072, 0.013, 0.013], spec: fi === "glasses" });
    }
    else if (fi === "starglasses") {
      const fr = 0xe8a818, fr2 = 0xffe885, z = 0.306, ey = -0.002;
      [-1, 1].forEach((s) => {
        a.push({ g: starRingGeo(), c: fr, c2: fr2, p: [s * 0.088, ey, z], r: [0, s * 0.14, 0], s: 0.064, spec: true });
        a.push({ g: ball(5, 4), c: 0xe6d496, c2: 0xffffff, p: [s * 0.034, ey - 0.010, z - 0.010], s: [0.0075, 0.013, 0.007], spec: true });
        a.push({ g: ball(7, 4), c: 0xd8b4ff, c2: 0xffe99a, p: [s * 0.088, ey, z - 0.002], r: [0, s * 0.14, 0], s: [0.044, 0.044, 0.005], googly: true });
        if (!far) pushTemple(s, fr, ey, z, 0.006, true);
      });
      a.push({ g: box(), c: fr, c2: fr2, p: [0, ey + 0.010, z + 0.008], s: [0.082, 0.011, 0.012], spec: true });
    }
    else if (fi === "googly") {
      [-1, 1].forEach((s) => {
        const ang = s * 0.24, cx = s * 0.090, cy = 0.004, cz = 0.286;
        a.push({ g: ring("googlyOuterBezel", 0.052, 0.010, 1, 0, 14, 4), c: 0x1a1e2a, c2: 0x3b4458, p: [cx, cy, cz - 0.002], r: [Math.PI / 2, 0, -ang] });
        a.push({ g: ring("googlyCupRim", 0.047, 0.005, 1, 0, 14, 4), c: 0xffffff, c2: 0xffffff, p: [cx, cy, cz + 0.001], r: [Math.PI / 2, 0, -ang] });
        a.push({ g: ball(9, 6), c: 0xffffff, c2: 0xffffff, p: [cx, cy, cz], r: [0, ang, 0], s: [0.047, 0.047, 0.009] });
        const px = cx + s * 0.010, py = cy + (s < 0 ? 0.009 : -0.010), pz = cz + 0.010;
        a.push({ g: ball(7, 5), c: 0x050508, c2: 0x0b0b10, p: [px, py, pz], r: [0, ang, 0], s: [0.0225, 0.0225, 0.008] });
        a.push({ g: googlyDomeGeo(), c: 0xffffff, c2: 0xffffff, p: [cx, cy, cz + 0.004], r: [0, ang, 0], googly: true });
        a.push({ g: ball(4, 3), c: 0xffffff, c2: 0xffffff, p: [cx - 0.017, cy + 0.017, cz + 0.026], s: [0.0060, 0.0052, 0.0035], googly: true });
      });
    }
    else if (fi === "goggles") {
      const z = suited ? 0.334 : fullCap ? 0.322 : 0.294, y = suited ? 0.144 : fullCap ? 0.144 : 0.130, tilt = suited || fullCap ? -0.28 : -0.30;
      a.push({ g: box(), c: 0x262b38, c2: 0x3b4459, p: [0, y, z], r: [tilt, 0, 0], s: [0.276, 0.094, 0.064] });
      [-1, 1].forEach((s) => a.push({ g: box(), c: 0x262b38, c2: 0x3b4459, p: [s * 0.142, y - 0.004, z - 0.022], r: [tilt, s * 0.42, 0], s: [0.022, 0.088, 0.056] }));
      a.push({ g: box(), p: [0, y + 0.008, z + 0.024], r: [tilt, 0, 0], s: [0.244, 0.070, 0.024], f: (c, x, y0) => { const sh = Math.exp(-Math.pow((x * 1.4 - y0 - 0.1) * 3.5, 2)); c.set(0xff842b).lerp(new THREE.Color(0x5ae2ff), (x + 0.5)).lerp(WHITE, sh * 0.65); } });
      if (strap) a.push({ g: strap.geo(Math.PI / 2, Math.PI / 2 + TAU, 0.023, 0.010, 36), c: 0x2c3446 });   // under a suit's hood there is no strap to see
    }
    else if (fi === "monocle") {
      a.push({ g: ring("glRim", 0.060, 0.009, 1, 0, 14, 4), c: 0xe6b42e, c2: 0xffe47a, p: [0.092, -0.002, 0.308], r: [Math.PI / 2, 0, -0.14], spec: true });
      if (!far) a.push({ g: ball(7, 4), c: 0xeef8ff, c2: 0xffffff, p: [0.092, -0.002, 0.306], r: [0, 0.14, 0], s: [0.054, 0.054, 0.004], googly: true });
      const ch = G("monocleChain", () => {
        const P = [new V3(0.150, -0.006, 0.300), new V3(0.192, -0.068, 0.276), new V3(0.196, -0.132, 0.218)];
        const c = new V3(), aP = new V3(), bP = new V3(), tng = new V3(), n1 = new V3(), n2 = new V3();
        const pt = (v, out) => { const m = 1 - v; return out.set(m * m * P[0].x + 2 * m * v * P[1].x + v * v * P[2].x, m * m * P[0].y + 2 * m * v * P[1].y + v * v * P[2].y, m * m * P[0].z + 2 * m * v * P[1].z + v * v * P[2].z); };
        return surf(5, 10, (u, v, out) => {
          pt(v, c); pt(Math.min(1, v + 0.02), aP); pt(Math.max(0, v - 0.02), bP); tng.subVectors(aP, bP).normalize();
          n1.set(1, 0, 0).cross(tng); if (n1.lengthSq() < 1e-4) n1.set(0, 1, 0).cross(tng); n1.normalize();
          n2.crossVectors(tng, n1).normalize();
          const ph = u * TAU, r = 0.0055 * (1 + 0.22 * Math.sin(v * Math.PI * 16));
          out.copy(c).addScaledVector(n1, Math.cos(ph) * r).addScaledVector(n2, Math.sin(ph) * r);
        });
      });
      a.push({ g: ch, c: 0xdca522, c2: 0xffe47a, spec: true });
    }
    else if (fi === "mustache" || fi === "beard") {
      const col = fi === "beard" ? FLUFF : mul(hairHex, 0.85), colD = fi === "beard" ? FLUFF_D : mul(hairHex, 0.62);
      a.push({ g: mustacheGeo(), c: colD, c2: col, p: [0, -0.075, 0.304], s: [1.10, 1.04, 1.06] });
      if (fi === "beard") {
        a.push({ g: beardGeo(), c: FLUFF_D, c2: FLUFF, p: [0, -0.080, 0.016] });
      }
    }
    else if (fi === "bandage") {
      a.push({ g: box(), c: 0xf2e3ce, c2: 0xfbf5eb, p: [0, -0.036, 0.316], r: [-0.14, 0, -0.08], s: [0.068, 0.026, 0.014] });
      [-1, 1].forEach((s) => a.push({ g: box(), c: 0xead7be, c2: 0xfbf5eb, p: [s * 0.038, -0.036 - s * 0.003, 0.310], r: [-0.14, s * 0.38, -0.08], s: [0.030, 0.024, 0.010] }));
    }
    else if (fi === "clown") {
      a.push({ g: ball(8, 6), p: [0, -0.050, 0.318], s: 0.050, f: (c, x, y, z) => { const hi = Math.max(0, y * 0.5 + z * 0.6 - x * 0.3); c.set(0xd91c2c).lerp(new THREE.Color(0xff9aa4), Math.pow(hi, 2) * 0.7); } });
    }
    return a;
  }

  /* ----- Animal Costume Suits (onesie body + plush sculpted hood) ----- */
  const hoodGeo = (girl, chin) => {
    chin = chin || "round";
    return G("hood." + girl + "." + chin, () => {
      const g = surf(LOD > 1 ? 8 : LOD ? 14 : 24, LOD > 1 ? 5 : LOD ? 9 : 14, (u, v, out) => {
        const alpha = (u - 0.5) * TAU, ca = Math.cos(alpha);
        const psi0 = 0.77 - 0.13 * ca - 0.02 * ca * ca;
        const rimWave = Math.sin(Math.min(1, v / 0.18) * Math.PI);
        const psi = lerp(psi0 + 0.04, Math.PI, Math.pow(sstep(0.06, 1, v), 0.92)) - 0.045 * rimWave;
        const thick = v < 0.18 ? lerp(1.005, 1.135, sstep(0, 0.18, v)) : lerp(1.135, 1.148, sstep(0.18, 1, v));
        out.set(Math.sin(psi) * Math.sin(alpha), Math.cos(alpha) * Math.sin(psi), Math.cos(psi)).normalize();
        headPt(out, girl, false, chin).multiplyScalar(thick);
        out.y -= 0.066 * sstep(-0.10, -0.34, out.y) * sstep(0.28, 0.90, v);
        out.x *= 1 - 0.08 * sstep(-0.18, -0.38, out.y) * sstep(0.28, 0.90, v);
      }, { center: [0, 0, -0.05] });
      const uv = g.attributes.uv, pos = g.attributes.position, col = new Float32Array(uv.count * 3);
      for (let i = 0; i < uv.count; i++) {
        const v = 1 - uv.getY(i), y = pos.getY(i);
        const k = U.clamp(0.84 + 0.14 * sstep(0, 0.20, v) + 0.08 * (y / HR), 0.76, 1.06);
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return g;
    });
  };
  const bellyPatchGeo = (girl) => G("bellyPatch." + girl, () => surf(LOD > 1 ? 6 : 12, LOD > 1 ? 6 : 10, (u, v, out) => {
    const P = torsoProf("sweater", girl), y = lerp(1.90, 1.14, v), pr = P.at(y);
    const span = 0.04 + 0.68 * Math.pow(Math.sin(v * Math.PI), 0.72), ph = (u - 0.5) * 2 * span;
    const pil = 0.016 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI);
    out.set(pr[0] * Math.sin(ph), y, pr[1] * Math.cos(ph) + pil);
  }, { center: [0, 1.50, 0] }));
  const plushTailGeo = (key, pts, radFn) => G("suitTail." + key, () => {
    const P = pts, curve = (v, out) => {
      const m = 1 - v, m2 = m * m, v2 = v * v;
      return out.set(
        m2 * m * P[0][0] + 3 * m2 * v * P[1][0] + 3 * m * v2 * P[2][0] + v2 * v * P[3][0],
        m2 * m * P[0][1] + 3 * m2 * v * P[1][1] + 3 * m * v2 * P[2][1] + v2 * v * P[3][1],
        m2 * m * P[0][2] + 3 * m2 * v * P[1][2] + 3 * m * v2 * P[2][2] + v2 * v * P[3][2]
      );
    };
    const c = new V3(), a = new V3(), b = new V3(), n1 = new V3(), n2 = new V3();
    const g = surf(LOD > 1 ? 5 : 9, LOD > 1 ? 6 : 12, (u, v, out) => {
      curve(v, c); curve(Math.min(1, v + 0.01), a); curve(Math.max(0, v - 0.01), b); a.sub(b).normalize();
      n1.set(1, 0, 0).cross(a); if (n1.lengthSq() < 1e-4) n1.set(0, 1, 0).cross(a); n1.normalize();
      n2.crossVectors(a, n1).normalize();
      const ph = u * TAU, r = radFn(v);
      out.copy(c).addScaledVector(n1, Math.cos(ph) * r).addScaledVector(n2, Math.sin(ph) * r);
    });
    return bakeLockShade(g, (u, v) => 0.80 + 0.18 * Math.sin(u * TAU) + 0.08 * v);
  });
  const catTailGeo = () => plushTailGeo("cat", [[0, 0, 0], [0.08, -0.02, -0.22], [0.22, 0.22, -0.32], [0.16, 0.42, -0.24]], (v) => 0.036 * (1 - 0.2 * v) * (v > 0.9 ? Math.sqrt(Math.max(0.01, 1 - Math.pow((v - 0.9) / 0.1, 2))) : 1));
  const dogTailGeo = () => plushTailGeo("dog", [[0, 0, 0], [0.05, 0.06, -0.14], [0.11, 0.16, -0.20], [0.10, 0.24, -0.17]], (v) => (0.042 + 0.02 * Math.sin(v * Math.PI * 0.8)) * (v > 0.88 ? Math.sqrt(Math.max(0.01, 1 - Math.pow((v - 0.88) / 0.12, 2))) : 1));
  const foxTailGeo = () => plushTailGeo("fox", [[0, 0, 0], [0.08, 0.02, -0.20], [0.20, 0.16, -0.30], [0.22, 0.30, -0.22]], (v) => (0.045 + 0.072 * Math.sin(Math.pow(v, 0.72) * Math.PI)) * (v > 0.88 ? Math.sqrt(Math.max(0.01, 1 - Math.pow((v - 0.88) / 0.12, 2))) : 1));
  const huskyTailGeo = () => plushTailGeo("husky", [[0, 0, 0], [0.04, 0.10, -0.18], [0.08, 0.28, -0.16], [0.04, 0.26, -0.04]], (v) => (0.046 + 0.032 * Math.sin(v * Math.PI * 0.9)) * (v > 0.88 ? Math.sqrt(Math.max(0.01, 1 - Math.pow((v - 0.88) / 0.12, 2))) : 1));
  const wingGeo = (side) => G("suitWing." + side, () => surf(LOD > 1 ? 5 : 8, LOD > 1 ? 4 : 8, (u, v, out) => {
    const ph = u * TAU, env = Math.max(0.05, Math.sin(Math.pow(v, 0.65) * Math.PI));
    const scap = 1 + 0.10 * Math.sin(v * Math.PI * 5) * (v > 0.35 ? 1 : 0);
    const w = 0.034 * env, d = 0.092 * env * scap;
    out.set(side * (0.04 * v + Math.cos(ph) * w), -0.28 * v, -0.12 * v + Math.sin(ph) * d);
  }));
  const flopEarGeo = (side) => G("flopEar." + side, () => surf(LOD > 1 ? 5 : 8, LOD > 1 ? 5 : 9, (u, v, out) => {
    const ph = u * TAU, tip = Math.max(0.06, Math.sin(Math.pow(v, 0.72) * Math.PI));
    const w = 0.038 * tip, d = 0.086 * tip * (0.65 + 0.45 * v);
    out.set(side * (0.075 * Math.sin(v * Math.PI * 0.65) + Math.cos(ph) * w), -0.31 * v, Math.sin(ph) * d);
  }));
  const bunnyEarGeo = () => G("bunnyEar", () => surf(LOD > 1 ? 5 : 10, LOD > 1 ? 5 : 10, (u, v, out) => {
    const ph = u * TAU, tip = Math.max(0.05, Math.sin(Math.pow(v, 0.75) * Math.PI));
    const w = 0.066 * tip, thk = 0.032 * tip;
    out.set(Math.cos(ph) * w, 0.36 * v, Math.sin(ph) * thk + 0.025 * Math.sin(v * Math.PI));
  }));
  const SUIT_SPEC = {
    cat:      { body: 0xc2d1e8, body2: 0xf3f7ff, belly: 0xf4a6bf, belly2: 0xffd2e2, paw: 0xd6e2f5, paw2: 0xffffff, accent: 0xff7aae },
    dog:      { body: 0xc97b42, body2: 0xe69f62, belly: 0xf4e3ca, belly2: 0xfff8ee, paw: 0x724224, paw2: 0x8f5632, accent: 0x62361c },
    penguin:  { body: 0x22304a, body2: 0x394f75, belly: 0xe6eef9, belly2: 0xffffff, paw: 0xe87314, paw2: 0xffa438, accent: 0xff9224 },
    fox:      { body: 0xdbe6f6, body2: 0xf7fbff, belly: 0xbfe0fc, belly2: 0xeef7ff, paw: 0x334057, paw2: 0x4c5d7a, accent: 0x6ab4ff },
    owl:      { body: 0xd4e0f0, body2: 0xfafcff, belly: 0xf3ecdc, belly2: 0xfffcf5, paw: 0x8ca2c0, paw2: 0xb2c5de, accent: 0xeda024 },
    husky:    { body: 0x4b5c78, body2: 0x6f84a6, belly: 0xeaf1fb, belly2: 0xffffff, paw: 0xdce6f5, paw2: 0xffffff, accent: 0xffb8cc },
    snowman:  { body: 0xd4e4f7, body2: 0xffffff, belly: 0xe8f2fd, belly2: 0xffffff, paw: 0xd43040, paw2: 0xff5a68, accent: 0xd93040, scarfCol: 0xb5202e, scarfCol2: 0xeb3c4c },
    cardinal: { body: 0xbd1d2c, body2: 0xee4452, belly: 0xf48d97, belly2: 0xffc6cc, paw: 0x262934, paw2: 0x3c4152, accent: 0xf29f24 },
    yeti:     { body: 0x5aa8e6, body2: 0x9ed8ff, belly: 0xeaf2fe, belly2: 0xffffff, paw: 0xdce8f8, paw2: 0xffffff, accent: 0xf7dca6 },
    bunny:    { body: 0xeee4ec, body2: 0xffffff, belly: 0xffc8dd, belly2: 0xffeef5, paw: 0xf5dce6, paw2: 0xffffff, accent: 0xff92bc },
    bear:     { body: 0xe5dccb, body2: 0xfdf9f0, belly: 0xf8f0e2, belly2: 0xffffff, paw: 0x9a826c, paw2: 0xc2ab94, accent: 0x7e6652 },
    reindeer: { body: 0x7e4d30, body2: 0xa66b46, belly: 0xe8cfb0, belly2: 0xf9ebd8, paw: 0x422819, paw2: 0x5c3824, accent: 0xe82438 }
  };
  const SUIT_VARIANTS = {
    cat: {
      tabby_grey:   { body: 0x7a828e, body2: 0xa2aab6, belly: 0xd4dae4, belly2: 0xf3f6fa, paw: 0x626a78, paw2: 0x9aa2b0, accent: 0xff8ab4, stripe: 0x454c57, pat: "tabby" },
      tabby_orange: { body: 0xe67c2c, body2: 0xf7a45e, belly: 0xfce0c2, belly2: 0xfff6eb, paw: 0xd66a1e, paw2: 0xf49d56, accent: 0xff88aa, stripe: 0xb35112, pat: "tabby" },
      white:        { body: 0xe2eaf6, body2: 0xfafcff, belly: 0xf4b0c8, belly2: 0xffd8e6, paw: 0xe8effa, paw2: 0xffffff, accent: 0xff7aae },
      black:        { body: 0x262b38, body2: 0x434b5e, belly: 0x3b4254, belly2: 0x59637a, paw: 0x1a1e28, paw2: 0x32384a, accent: 0xf48eb0 },
      calico:       { body: 0xf6eedf, body2: 0xfffaf2, belly: 0xfaf2e8, belly2: 0xffffff, paw: 0xf5ecdc, paw2: 0xffffff, accent: 0xff88b0, patchA: 0xeb8334, patchB: 0x2b2f3a, pat: "calico" }
    },
    dog: {
      golden:    { body: 0xd8923a, body2: 0xf4be72, belly: 0xf9ebd4, belly2: 0xfff9ef, paw: 0xc97e2a, paw2: 0xebb060, accent: 0xb86e20 },
      chocolate: { body: 0x754428, body2: 0x9c6442, belly: 0xd6b08c, belly2: 0xf2d7bc, paw: 0x4e2b18, paw2: 0x73442a, accent: 0x57311b },
      dalmatian: { body: 0xeef2f9, body2: 0xffffff, belly: 0xf4f7fc, belly2: 0xffffff, paw: 0xe8edf6, paw2: 0xffffff, accent: 0xd42c3c, spot: 0x1d222e, pat: "dalmatian" },
      blacktan:  { body: 0x2c303d, body2: 0x454b5e, belly: 0xd68b45, belly2: 0xf2b472, paw: 0xc87c38, paw2: 0xeda862, accent: 0xd68b45, pat: "blacktan" }
    },
    husky: {
      classic: { body: 0x4b5c78, body2: 0x6f84a6, belly: 0xeaf1fb, belly2: 0xffffff, paw: 0xdce6f5, paw2: 0xffffff, accent: 0xffb8cc },
      copper:  { body: 0xb85632, body2: 0xdc7a54, belly: 0xf5ede2, belly2: 0xffffff, paw: 0xf0e4d6, paw2: 0xffffff, accent: 0xffb8cc },
      snow:    { body: 0xe4edf8, body2: 0xffffff, belly: 0xf4f8ff, belly2: 0xffffff, paw: 0xdce8f8, paw2: 0xffffff, accent: 0xffb8cc },
      silver:  { body: 0x252b38, body2: 0x434b5e, belly: 0xc9d2e0, belly2: 0xf0f4fa, paw: 0xb8c2d2, paw2: 0xe6ecf6, accent: 0xffb8cc }
    },
    fox: {
      arctic: { body: 0xdbe6f6, body2: 0xf7fbff, belly: 0xbfe0fc, belly2: 0xeef7ff, paw: 0x334057, paw2: 0x4c5d7a, accent: 0x6ab4ff },
      red:    { body: 0xd95b20, body2: 0xf48446, belly: 0xf9efe2, belly2: 0xffffff, paw: 0x2b2f3a, paw2: 0x464d5e, accent: 0x2b2f3a, pat: "fox_red" },
      silver: { body: 0x5c6678, body2: 0x8a95a8, belly: 0xdce4f0, belly2: 0xf8fbff, paw: 0x2b303c, paw2: 0x495264, accent: 0x8aa2c2, pat: "fox_red" },
      frost:  { body: 0x6eb6f5, body2: 0xaed8ff, belly: 0xe8f5ff, belly2: 0xffffff, paw: 0x4b8fd4, paw2: 0x8cc6ff, accent: 0xbbe2ff }
    },
    owl: {
      snowy:  { body: 0xd4e0f0, body2: 0xfafcff, belly: 0xf3ecdc, belly2: 0xfffcf5, paw: 0x8ca2c0, paw2: 0xb2c5de, accent: 0xeda024 },
      tawny:  { body: 0xa86e3e, body2: 0xcf9460, belly: 0xebd8be, belly2: 0xfff6e8, paw: 0x7a4c28, paw2: 0xa46d42, accent: 0xeda024 },
      horned: { body: 0x74543e, body2: 0x987458, belly: 0xd9c2a6, belly2: 0xf5e8d6, paw: 0x4f3624, paw2: 0x6e4e36, accent: 0xeda024, stripe: 0x483020, pat: "tabby" }
    },
    bunny: {
      white:    { body: 0xeee4ec, body2: 0xffffff, belly: 0xffc8dd, belly2: 0xffeef5, paw: 0xf5dce6, paw2: 0xffffff, accent: 0xff92bc },
      spotted:  { body: 0x3d4657, body2: 0x5c677e, belly: 0xf2f6fc, belly2: 0xffffff, paw: 0xf0f4fc, paw2: 0xffffff, accent: 0xff92bc, pat: "dutch" },
      cinnamon: { body: 0xc97b46, body2: 0xe8a472, belly: 0xf6e6d6, belly2: 0xfff8f0, paw: 0xb56834, paw2: 0xdc925e, accent: 0xff92bc },
      grey:     { body: 0x8e98a8, body2: 0xbac3d2, belly: 0xe4eaf2, belly2: 0xffffff, paw: 0x7c8696, paw2: 0xaab3c2, accent: 0xff92bc }
    },
    bear: {
      polar:   { body: 0xe5dccb, body2: 0xfdf9f0, belly: 0xf8f0e2, belly2: 0xffffff, paw: 0x9a826c, paw2: 0xc2ab94, accent: 0xd62e3e },
      grizzly: { body: 0x844f2e, body2: 0xa86d46, belly: 0xc9a07a, belly2: 0xe8caa8, paw: 0x5c361e, paw2: 0x7e4d2e, accent: 0x4a2a16 },
      panda:   { body: 0xf0f4fa, body2: 0xffffff, belly: 0xf5f8fd, belly2: 0xffffff, paw: 0x1f232c, paw2: 0x383f4f, accent: 0xd62e3e, patchB: 0x1f232c, pat: "panda" }
    },
    penguin: {
      classic: { body: 0x22304a, body2: 0x394f75, belly: 0xe6eef9, belly2: 0xffffff, paw: 0xe87314, paw2: 0xffa438, accent: 0xff9224 },
      royal:   { body: 0x255ab8, body2: 0x4882e8, belly: 0xecf3ff, belly2: 0xffffff, paw: 0xf28d18, paw2: 0xffb83d, accent: 0xffb02e },
      rosy:    { body: 0xd85e90, body2: 0xf28eb8, belly: 0xffebf3, belly2: 0xfff9fc, paw: 0xf29456, paw2: 0xffbe86, accent: 0xffa468 }
    },
    cardinal: {
      cardinal: { body: 0xbd1d2c, body2: 0xee4452, belly: 0xf48d97, belly2: 0xffc6cc, paw: 0x262934, paw2: 0x3c4152, accent: 0xf29f24 },
      parrot:   { body: 0x1aa04a, body2: 0x46c872, belly: 0xe03634, belly2: 0xff6e6a, paw: 0xf2c226, paw2: 0xffe678, accent: 0xf5b822, patchA: 0xe53935, patchB: 0xffd23f, pat: "parrot" },
      bluejay:  { body: 0x2876d6, body2: 0x589ef5, belly: 0xeef3fa, belly2: 0xffffff, paw: 0x232a38, paw2: 0x3e475c, accent: 0x589ef5, pat: "bluejay" },
      canary:   { body: 0xf2cc32, body2: 0xfff07c, belly: 0xfff7d4, belly2: 0xffffff, paw: 0xeb981c, paw2: 0xffbe48, accent: 0xf5a623 }
    },
    yeti: {
      glacier: { body: 0x5aa8e6, body2: 0x9ed8ff, belly: 0xeaf2fe, belly2: 0xffffff, paw: 0xdce8f8, paw2: 0xffffff, accent: 0xf7dca6 },
      snow:    { body: 0xdce7f7, body2: 0xffffff, belly: 0xf2f7ff, belly2: 0xffffff, paw: 0xc8daf0, paw2: 0xffffff, accent: 0xf7dca6 },
      berry:   { body: 0x8e62e6, body2: 0xc0a0ff, belly: 0xf2ebff, belly2: 0xffffff, paw: 0x6a3fd4, paw2: 0x9d7eff, accent: 0xf7dca6 },
      mint:    { body: 0x3ac89a, body2: 0x86f2ce, belly: 0xe8fff7, belly2: 0xffffff, paw: 0x249d76, paw2: 0x62dfba, accent: 0xf7dca6 }
    },
    snowman: {
      red:  { body: 0xd4e4f7, body2: 0xffffff, belly: 0xe8f2fd, belly2: 0xffffff, paw: 0xd43040, paw2: 0xff5a68, accent: 0xd93040, scarfCol: 0xb5202e, scarfCol2: 0xeb3c4c },
      blue: { body: 0xd4e4f7, body2: 0xffffff, belly: 0xe8f2fd, belly2: 0xffffff, paw: 0x267ee0, paw2: 0x5caeff, accent: 0x2b8ce0, scarfCol: 0x1e6ec4, scarfCol2: 0x4ba4ff },
      gold: { body: 0xd4e4f7, body2: 0xffffff, belly: 0xe8f2fd, belly2: 0xffffff, paw: 0xde9e14, paw2: 0xffcf48, accent: 0xe6a817, scarfCol: 0xc98b0e, scarfCol2: 0xffd044 }
    }
  };
  function getSuitSpec(suit, variantId) {
    const base = SUIT_SPEC[suit]; if (!base) return null;
    const v = variantId && variantId !== "default" && SUIT_VARIANTS[suit] && SUIT_VARIANTS[suit][variantId];
    return v ? Object.assign({}, base, v) : base;
  }
  function suitPatApply(sp, c, x, y, z, zone) {
    const p = sp && sp.pat; if (!p) return;
    if (p === "tabby") {
      const wave = zone === "head" ? Math.sin(x * 26 + y * 14) : zone === "limb" ? Math.sin(y * 28 + Math.sin(z * 16) * 1.1) : Math.sin(y * 24 + Math.sin(x * 15 + z * 8) * 1.3);
      if (wave > 0.25) c.lerp(new THREE.Color(sp.stripe), sstep(0.25, 0.72, wave) * 0.78);
    } else if (p === "calico") {
      const n1 = Math.sin(x * 7.8 + y * 5.6 + z * 4.4) + 0.35 * Math.cos(y * 11 - z * 6);
      const n2 = Math.cos(x * 6.9 - y * 6.4 + z * 5.2) + 0.32 * Math.sin(x * 10 + y * 9);
      if (n1 > 0.42) c.set(sp.patchA);
      else if (n2 > 0.48) c.set(sp.patchB);
    } else if (p === "dalmatian") {
      const s1 = Math.sin(x * 22 + 0.4) * Math.sin(y * 20 + 0.8) * Math.sin(z * 21 - 0.5);
      const s2 = Math.sin(x * 15 + 2.1) * Math.cos(y * 17 - 0.3) * Math.sin(z * 16 + 1.1);
      if (s1 > 0.28 || s2 > 0.38) c.set(sp.spot);
    } else if (p === "panda") {
      if (zone === "torso" && y > 1.70) c.set(sp.patchB);
      else if (zone === "limb") c.set(sp.patchB);
    } else if (p === "fox_red" && zone === "limb") {
      if (y < -TH - 0.14 || (y < -UA - 0.12 && y > -TH + 0.05)) c.set(sp.paw);
    } else if (p === "blacktan" && zone === "limb") {
      if (y < -TH - 0.28 || (y < -UA - 0.24 && y > -TH + 0.05)) c.set(sp.paw);
    } else if (p === "dutch" && zone === "limb") {
      if (y < -TH - 0.30 || (y < -UA - 0.25 && y > -TH + 0.05)) c.set(sp.paw);
    } else if (p === "parrot" && zone === "torso") {
      if (y > 1.76) c.set(sp.patchB);
      else if (y > 1.56 && Math.abs(x) < 0.20) c.set(sp.patchA);
    } else if (p === "bluejay" && zone === "torso") {
      if (y > 1.88 && y < 1.97) c.set(sp.paw);
    }
  }
  function suitTorsoParts(suit, girl, hasScarf, variant) {
    const sp = getSuitSpec(suit, variant); if (!sp) return [];
    const a = [{ g: bellyPatchGeo(girl), c: sp.belly, c2: sp.belly2, f: sp.pat === "dalmatian" ? (c, x, y, z) => suitPatApply(sp, c, x, y, z, "torso") : undefined }];
    if (suit === "cat") {
      a.push({ g: catTailGeo(), c: mul(sp.body, 0.86), c2: sp.body2, p: [0, 1.12, -0.18], f: (c, x, y, z) => { if (y > 0.34) c.set(sp.belly2); suitPatApply(sp, c, x, y, z, "limb"); } });
      if (!hasScarf) {
        a.push({ g: ring("catCol", 0.138, 0.028, 0.9, 0, 12, 4), c: 0xec86a8, c2: 0xffc6d8, p: [0, 2.00, 0.008], r: [0.14, 0, 0] });
        a.push({ g: ball(6, 4), c: 0xe6b422, c2: 0xfff09a, p: [0, 1.96, 0.146], s: 0.024 });
      }
    } else if (suit === "dog") {
      a.push({ g: dogTailGeo(), c: sp.accent, c2: sp.body2, p: [0, 1.13, -0.18], f: sp.pat === "dalmatian" ? (c, x, y, z) => suitPatApply(sp, c, x, y, z, "limb") : undefined });
      if (sp.pat === "dalmatian" && !hasScarf) {
        a.push({ g: ring("dalCol", 0.138, 0.028, 0.9, 0, 12, 4), c: 0xb82230, c2: 0xef4452, p: [0, 2.00, 0.008], r: [0.14, 0, 0] });
        a.push({ g: ball(6, 4), c: 0xe6b422, c2: 0xfff09a, p: [0, 1.96, 0.146], s: 0.022 });
      }
    } else if (suit === "fox") {
      a.push({ g: foxTailGeo(), c: sp.belly, c2: 0xffffff, p: [0, 1.12, -0.18], f: (c, x, y) => { if (y > 0.22) c.set(0xffffff); else if (y < 0.08) c.set(sp.body); } });
    } else if (suit === "husky") {
      a.push({ g: huskyTailGeo(), c: sp.body, c2: 0xffffff, p: [0, 1.13, -0.18], f: (c, x, y, z) => { if (z > -0.10 || y < 0.08) c.set(sp.belly2); } });
    } else if (suit === "bunny") {
      a.push({ g: puffGeo(), c: sp.belly2, c2: 0xffffff, p: [0, 1.12, -0.20], s: 0.098 });
    } else if (suit === "bear") {
      a.push({ g: fluffBall(), c: sp.pat === "panda" ? 0x1f232c : sp.belly, c2: sp.pat === "panda" ? 0x353b4a : 0xffffff, p: [0, 1.13, -0.195], s: 0.075 });
      if ((variant === "polar" || variant === "panda") && !hasScarf) {
        a.push({ g: ring("bearScarf", 0.142, 0.044, 0.88, 0, 12, 5), c: 0xb82030, c2: 0xeb3c4c, p: [0, 2.02, 0.008], r: [0.12, 0, 0] });
        a.push({ g: box(), c: 0xb82030, c2: 0xeb3c4c, p: [-0.070, 1.88, 0.180], r: [-0.12, 0, 0.12], s: [0.068, 0.17, 0.024] });
      }
    } else if (suit === "reindeer") {
      a.push({ g: ball(7, 5), c: sp.body, c2: sp.belly2, p: [0, 1.14, -0.19], r: [-0.5, 0, 0], s: [0.048, 0.070, 0.048] });
      if (!hasScarf) a.push({ g: ring("reinCol", 0.138, 0.034, 0.9, 0, 12, 4), c: 0xb82230, c2: 0xe83848, p: [0, 2.02, 0.008], r: [0.14, 0, 0] });
    } else if (suit === "owl" || suit === "cardinal" || suit === "penguin") {
      const wc = suit === "owl" ? sp.paw : sp.pat === "parrot" ? sp.patchA : sp.body, wc2 = sp.pat === "parrot" ? sp.patchB : sp.body2;
      [-1, 1].forEach((s) => a.push({ g: wingGeo(s), c: wc, c2: wc2, p: [s * 0.21, 1.75, -0.13], r: [0.12, -s * 0.42, s * 0.18] }));
      a.push({ g: box(), c: mul(sp.body, 0.85), c2: sp.body2, p: [0, 1.12, -0.195], r: [-0.95, 0, 0], s: suit === "penguin" ? [0.12, 0.12, 0.04] : [0.14, 0.17, 0.035] });
    } else if (suit === "snowman") {
      const P = torsoProf("sweater", girl), sc = sp.scarfCol || 0xb5202e, sc2 = sp.scarfCol2 || 0xeb3c4c;
      [1.76, 1.57, 1.38].forEach((by) => a.push({ g: ball(6, 5), c: 0x161a24, c2: 0x3b4459, p: [0, by, P.at(by)[1] + 0.018], s: [0.030, 0.030, 0.018] }));
      if (!hasScarf) {
        a.push({ g: ring("smScarf", 0.148, 0.052, 0.88, 0, 12, 5), c: sc, c2: sc2, p: [0, 2.03, 0.008], r: [0.12, 0, 0] });
        a.push({ g: box(), c: sc, c2: sc2, p: [-0.075, 1.87, 0.185], r: [-0.12, 0, 0.12], s: [0.080, 0.21, 0.028] });
      }
    } else if (suit === "yeti") {
      a.push({ g: ring("yetiRuff", 0.165, 0.056, 0.9, 0.22, 12, 5), c: sp.belly, c2: 0xffffff, p: [0, 2.02, -0.008], r: [0.16, 0, 0] });
      a.push({ g: fluffBall(), c: sp.belly, c2: 0xffffff, p: [0, 1.13, -0.195], s: 0.076 });
    }
    return a;
  }
  function suitHeadParts(suit, girl, chin, variant) {
    const sp = getSuitSpec(suit, variant); if (!sp) return [];
    const rimTint = suit === "husky" ? sp.belly2 : suit === "yeti" ? sp.belly2 : suit === "fox" ? sp.belly2 : (suit === "cardinal" && sp.pat !== "parrot") ? 0x222530 : null;
    const hoodPt = { g: hoodGeo(girl, chin), c: sp.body, c2: sp.body2 };
    if (rimTint || sp.pat) {
      hoodPt.f = (c, x, y, z) => {
        suitPatApply(sp, c, x, y, z, "head");
        if (rimTint && z > 0.135 * HSCL && Math.hypot(x, y) < 0.255 * HSCL) c.lerp(new THREE.Color(rimTint), sstep(0.12 * HSCL, 0.21 * HSCL, z));
      };
    }
    const a = [hoodPt];
    if (suit === "cat") {
      hoodPt.f = (c, x, y, z) => {
        suitPatApply(sp, c, x, y, z, "head");
        if (z > 0.125 * HSCL && Math.hypot(x, y) < 0.26 * HSCL) c.lerp(new THREE.Color(0xffc2dc), sstep(0.12 * HSCL, 0.21 * HSCL, z) * 0.45);
        else if (y < 0) c.multiplyScalar(0.92 + 0.08 * (y / HR + 1));
      };
      [-1, 1].forEach((s) => {
        const earCol = sp.pat === "calico" ? (s < 0 ? sp.patchA : sp.patchB) : mul(sp.body, 0.84);
        a.push({ g: catEarGeo(), c: earCol, c2: sp.pat === "calico" ? earCol : sp.body2, p: [s * 0.168 * HSCL, 0.320 * HSCL, 0.014 * HSCL], r: [-0.08, -s * 0.16, -s * 0.36], s: 1.06 * HSCL });
        a.push({ g: catEarGeo(), c: 0xff82b2, c2: 0xffc6dc, p: [s * 0.168 * HSCL, 0.314 * HSCL, 0.034 * HSCL], r: [-0.08, -s * 0.16, -s * 0.36], s: 0.56 * HSCL });
        a.push({ g: ball(6, 4), c: 0x18151d, p: [s * 0.066 * HSCL, 0.244 * HSCL, 0.252 * HSCL], s: 0.016 * HSCL });
        a.push({ g: ball(4, 3), c: 0xffffff, p: [s * 0.062 * HSCL, 0.249 * HSCL, 0.264 * HSCL], s: 0.005 * HSCL });
        a.push({ g: ball(7, 5), c: 0xe8effa, c2: 0xffffff, p: [s * 0.028 * HSCL, 0.194 * HSCL, 0.276 * HSCL], s: [0.040 * HSCL, 0.032 * HSCL, 0.038 * HSCL] });
        [-0.10, 0.04, 0.18].forEach((ang, wi) => a.push({ g: box(), c: 0x525e78, p: [s * 0.098 * HSCL, (0.190 + wi * 0.011) * HSCL, 0.284 * HSCL], r: [0, s * 0.28, s * ang], s: [0.066 * HSCL, 0.0055 * HSCL, 0.0055 * HSCL] }));
      });
      a.push({ g: ball(7, 5), c: 0xffc2dc, c2: 0xffeef6, p: [0, 0.178 * HSCL, 0.266 * HSCL], s: [0.034 * HSCL, 0.022 * HSCL, 0.026 * HSCL] });
      a.push({ g: ball(6, 5), c: 0xff5a96, c2: 0xff9ec2, p: [0, 0.208 * HSCL, 0.308 * HSCL], s: [0.023 * HSCL, 0.017 * HSCL, 0.019 * HSCL] });
    } else if (suit === "dog") {
      [-1, 1].forEach((s) => {
        const earC = sp.pat === "dalmatian" ? (s < 0 ? sp.spot : sp.body) : mul(sp.paw, 0.86);
        a.push({ g: flopEarGeo(s), c: earC, c2: sp.pat === "dalmatian" ? earC : sp.paw2, p: [s * 0.265 * HSCL, 0.170 * HSCL, 0.014 * HSCL], r: [-0.08, 0, s * 0.08], s: 0.72 * HSCL });
        a.push({ g: ball(6, 4), c: sp.belly, c2: sp.belly2, p: [s * 0.072 * HSCL, 0.228 * HSCL, 0.232 * HSCL], s: [0.028 * HSCL, 0.018 * HSCL, 0.017 * HSCL] });
      });
    } else if (suit === "penguin") {
      a.push({ g: ball(7, 5), c: sp.paw, c2: sp.paw2, p: [0, 0.228 * HSCL, 0.266 * HSCL], r: [0.22, 0, 0], s: [0.058 * HSCL, 0.030 * HSCL, 0.072 * HSCL] });
      a.push({ g: tuftGeo(), c: variant === "royal" ? sp.paw : sp.body, c2: variant === "royal" ? sp.paw2 : sp.body2, p: [0, 0.335 * HSCL, 0.014 * HSCL], r: [-0.25, 0, 0], s: [0.65 * HSCL, 0.52 * HSCL, 0.65 * HSCL] });
      [-1, 1].forEach((s) => a.push({ g: ball(6, 4), c: sp.belly2, p: [s * 0.072 * HSCL, 0.236 * HSCL, 0.232 * HSCL], s: [0.032 * HSCL, 0.018 * HSCL, 0.017 * HSCL] }));
    } else if (suit === "fox") {
      [-1, 1].forEach((s) => {
        const tipC = variant === "red" || variant === "silver" ? 0x222632 : 0x2d384f;
        a.push({ g: catEarGeo(), c: sp.body, c2: sp.body2, p: [s * 0.162 * HSCL, 0.334 * HSCL, 0.008 * HSCL], r: [-0.05, -s * 0.15, -s * 0.30], s: [1.06 * HSCL, 1.28 * HSCL, 0.98 * HSCL], f: (c, x, y) => { if (y > 0.03) c.set(tipC); } });
        a.push({ g: catEarGeo(), c: sp.belly, c2: 0xffffff, p: [s * 0.162 * HSCL, 0.320 * HSCL, 0.028 * HSCL], r: [-0.05, -s * 0.15, -s * 0.30], s: [0.55 * HSCL, 0.66 * HSCL, 0.52 * HSCL] });
      });
    } else if (suit === "owl") {
      a.push({ g: ball(7, 5), c: 0xd98614, c2: 0xffbd42, p: [0, 0.220 * HSCL, 0.266 * HSCL], r: [0.45, 0, 0], s: [0.030 * HSCL, 0.030 * HSCL, 0.052 * HSCL] });
      const tuftS = variant === "horned" ? 1.22 : 1;
      [-1, 1].forEach((s) => {
        a.push({ g: tuftGeo(), c: sp.paw, c2: sp.body2, p: [s * 0.156 * HSCL, 0.314 * HSCL, 0.042 * HSCL], r: [0.12, 0, -s * 0.42], s: [0.85 * tuftS * HSCL, 0.72 * tuftS * HSCL, 0.85 * HSCL] });
        a.push({ g: fluffBall(), c: sp.belly, c2: 0xffffff, p: [s * 0.084 * HSCL, 0.242 * HSCL, 0.226 * HSCL], r: [0, s * 0.2, -s * 0.22], s: [0.062 * HSCL, 0.024 * HSCL, 0.025 * HSCL] });
      });
    } else if (suit === "husky") {
      [-1, 1].forEach((s) => {
        a.push({ g: catEarGeo(), c: sp.body, c2: sp.body2, p: [s * 0.162 * HSCL, 0.328 * HSCL, 0.014 * HSCL], r: [-0.06, -s * 0.14, -s * 0.28], s: [1.02 * HSCL, 1.22 * HSCL, 0.98 * HSCL] });
        a.push({ g: catEarGeo(), c: 0xf4c2d0, c2: 0xfff0f5, p: [s * 0.162 * HSCL, 0.320 * HSCL, 0.034 * HSCL], r: [-0.06, -s * 0.14, -s * 0.28], s: [0.54 * HSCL, 0.64 * HSCL, 0.50 * HSCL] });
      });
    } else if (suit === "snowman") {
      const cyl = G("smHatCyl", () => new THREE.CylinderGeometry(0.88, 1.0, 1, 12));
      const brim = G("smHatBrim", () => new THREE.CylinderGeometry(1, 1, 1, 12));
      const tilt = [-0.14, 0, -0.16], sc = sp.scarfCol || 0xb5202e, sc2 = sp.scarfCol2 || 0xee4452;
      a.push({ g: brim, c: 0x1a1e28, c2: 0x2f3545, p: [0.040 * HSCL, 0.314 * HSCL, 0.014 * HSCL], r: tilt, s: [0.145 * HSCL, 0.016 * HSCL, 0.145 * HSCL] });
      a.push({ g: cyl, c: 0x1a1e28, c2: 0x353c4f, p: [0.050 * HSCL, 0.386 * HSCL, 0.004 * HSCL], r: tilt, s: [0.094 * HSCL, 0.135 * HSCL, 0.094 * HSCL] });
      a.push({ g: brim, c: sc, c2: sc2, p: [0.044 * HSCL, 0.336 * HSCL, 0.010 * HSCL], r: tilt, s: [0.098 * HSCL, 0.027 * HSCL, 0.098 * HSCL] });
      a.push({ g: ball(6, 4), c: sc2, p: [0.120 * HSCL, 0.342 * HSCL, 0.074 * HSCL], s: 0.018 * HSCL });
    } else if (suit === "cardinal") {
      const crestC = sp.pat === "parrot" ? sp.patchA : sp.body, crestC2 = sp.pat === "parrot" ? sp.patchB : sp.body2;
      a.push({ g: tuftGeo(), c: crestC, c2: crestC2, p: [0, 0.328 * HSCL, 0.042 * HSCL], r: [-0.42, 0, 0], s: [0.95 * HSCL, 0.92 * HSCL, 0.95 * HSCL] });
      a.push({ g: ball(7, 5), c: 0xd98614, c2: 0xffbd42, p: [0, 0.220 * HSCL, 0.266 * HSCL], r: [0.28, 0, 0], s: [0.036 * HSCL, 0.034 * HSCL, 0.060 * HSCL] });
    } else if (suit === "yeti") {
      a.push({ g: fluffBall(), c: sp.belly, c2: 0xffffff, p: [0, 0.300 * HSCL, 0.124 * HSCL], s: [0.098 * HSCL, 0.052 * HSCL, 0.062 * HSCL] });
      [-1, 1].forEach((s) => a.push({ g: tineGeo(), c: 0xe6c480, c2: 0xfff8e6, p: [s * 0.144 * HSCL, 0.308 * HSCL, 0.034 * HSCL], r: [0.16, 0, -s * 0.36], s: 1.35 * HSCL }));
    } else if (suit === "bunny") {
      [[-1, [-0.05, 0, 0.14]], [1, [0.10, 0, -0.24]]].forEach(([s, rot]) => {
        a.push({ g: bunnyEarGeo(), c: sp.body, c2: sp.body2, p: [s * 0.104 * HSCL, 0.314 * HSCL, 0.008 * HSCL], r: rot, s: 0.72 * HSCL });
        a.push({ g: bunnyEarGeo(), c: 0xff92bc, c2: 0xffd2e4, p: [s * 0.104 * HSCL, 0.314 * HSCL, 0.020 * HSCL], r: rot, s: [0.42 * HSCL, 0.56 * HSCL, 0.38 * HSCL] });
      });
    } else if (suit === "bear") {
      const earC = sp.pat === "panda" ? sp.patchB : sp.body, earC2 = sp.pat === "panda" ? sp.patchB : sp.body2;
      [-1, 1].forEach((s) => {
        a.push({ g: fluffBall(), c: earC, c2: earC2, p: [s * 0.198 * HSCL, 0.286 * HSCL, 0.008 * HSCL], r: [-0.08, 0, -s * 0.35], s: [0.092 * HSCL, 0.092 * HSCL, 0.052 * HSCL] });
        a.push({ g: ball(7, 5), c: sp.paw, c2: sp.pat === "panda" ? 0x3b4252 : sp.belly2, p: [s * 0.195 * HSCL, 0.282 * HSCL, 0.044 * HSCL], r: [-0.08, 0, -s * 0.35], s: [0.052 * HSCL, 0.052 * HSCL, 0.025 * HSCL] });
      });
      a.push({ g: fluffBall(), c: sp.belly, c2: 0xffffff, p: [0, 0.292 * HSCL, 0.110 * HSCL], s: [0.072 * HSCL, 0.038 * HSCL, 0.045 * HSCL] });
    } else if (suit === "reindeer") {
      [-1, 1].forEach((s) => {
        a.push({ g: ball(7, 5), c: sp.body, c2: sp.body2, p: [s * 0.212 * HSCL, 0.228 * HSCL, 0.0], r: [0, s * 0.2, -s * 0.55], s: [0.075 * HSCL, 0.044 * HSCL, 0.034 * HSCL] });
        a.push({ g: ball(6, 4), c: sp.belly, c2: sp.belly2, p: [s * 0.212 * HSCL, 0.222 * HSCL, 0.020 * HSCL], r: [0, s * 0.2, -s * 0.55], s: [0.044 * HSCL, 0.024 * HSCL, 0.019 * HSCL] });
        a.push({ g: antlerGeo(), c: 0xa6652c, c2: 0xc98b4e, p: [s * 0.124 * HSCL, 0.300 * HSCL, 0.014 * HSCL], r: [0.06, 0, -s * 0.24], s: [s * 1.34 * HSCL, 1.24 * HSCL, 1.34 * HSCL] });
        a.push({ g: tineGeo(), c: 0xaf6d34, c2: 0xd4965a, p: [s * 0.168 * HSCL, 0.394 * HSCL, 0.028 * HSCL], r: [0.2, s * 0.3, -s * 0.18], s: 1.36 * HSCL });
        a.push({ g: tineGeo(), c: 0xaf6d34, c2: 0xd4965a, p: [s * 0.210 * HSCL, 0.474 * HSCL, 0.034 * HSCL], r: [-0.15, -s * 0.25, -s * 0.42], s: 1.10 * HSCL });
        a.push({ g: ball(6, 4), c: 0x16141a, p: [s * 0.066 * HSCL, 0.268 * HSCL, 0.238 * HSCL], s: 0.0165 * HSCL });
        a.push({ g: ball(4, 3), c: 0xffffff, p: [s * 0.062 * HSCL, 0.273 * HSCL, 0.250 * HSCL], s: 0.005 * HSCL });
        a.push({ g: ball(7, 5), c: sp.belly, c2: sp.belly2, p: [s * 0.036 * HSCL, 0.210 * HSCL, 0.284 * HSCL], s: [0.048 * HSCL, 0.036 * HSCL, 0.042 * HSCL] });
      });
      a.push({ g: ball(8, 6), c: sp.belly, c2: sp.belly2, p: [0, 0.215 * HSCL, 0.268 * HSCL], r: [0.16, 0, 0], s: [0.104 * HSCL, 0.062 * HSCL, 0.072 * HSCL] });
      a.push({ g: ball(7, 5), c: 0xd41c2c, c2: 0xff7a88, p: [0, 0.228 * HSCL, 0.332 * HSCL], s: 0.038 * HSCL });
    }
    return a;
  }

  /* ----- body ----- */
  /* Torso outline [y, half width, half depth]: Pixar/Frozen youth proportions aligned to HIP = 1.14, SH_Y = 1.88, NECK_Y = 2.02. */
  function torsoProf(style, girl) {
    const sh = girl ? 0.246 : 0.268, ch = girl ? 0.248 : 0.270, wa = girl ? 0.205 : 0.232, he = girl ? 0.262 : 0.254;
    const bot = style === "parka" ? 0.97 : (style === "santa_coat" || style === "elf_tunic") ? 1.01 : 1.09;
    const K = [[2.05, 0.098, 0.096], [1.99, 0.168, 0.134], [1.92, sh + 0.016, 0.168], [1.85, sh + 0.010, 0.184], [1.74, ch, 0.194], [1.58, (ch + wa) / 2, 0.184], [1.41, wa, 0.174], [1.26, (wa + he) / 2, 0.184], [1.09, he, 0.196], [0.97, he + 0.012, 0.202]];
    return { sh, bot, at(y) { for (let i = 1; i < K.length; i++) if (y >= K[i][0]) { const f = (K[i - 1][0] - y) / (K[i - 1][0] - K[i][0]); return [lerp(K[i - 1][1], K[i][1], f), lerp(K[i - 1][2], K[i][2], f)]; } return [K[K.length - 1][1], K[K.length - 1][2]]; } };
  }
  const SEAMS = [1.77, 1.60, 1.43, 1.26];
  const quilted = (style) => style === "puffer" || style === "vest";
  const isCape = (style) => style === "cape" || style === "star_cloak" || style === "aurora_cape";
  function torsoGeo(style, girl) {
    return G("torso." + style + girl, () => {
      const P = torsoProf(style, girl); let ys = [2.05, 2.00, 1.94, 1.88];
      if (quilted(style)) ys = ys.concat([1.77, 1.74, 1.64, 1.60, 1.58, 1.47, 1.43, 1.41, 1.30, 1.26, 1.22, 1.15, 1.115, 1.09]);
      else if (style === "block") ys = ys.concat([1.74, 1.662, 1.658, 1.56, 1.41, 1.26, 1.128, 1.124, 1.09]);
      else if (style === "sporty") ys = ys.concat([1.74, 1.702, 1.698, 1.642, 1.638, 1.592, 1.588, 1.552, 1.548, 1.41, 1.26, 1.128, 1.124, 1.09]);
      else if (style === "sweater" || style === "snowflake_sweater") ys = ys.concat([1.84, 1.772, 1.768, 1.728, 1.724, 1.652, 1.582, 1.578, 1.542, 1.538, 1.48, 1.41, 1.26, 1.142, 1.136, 1.09]);
      else if (style === "hoodie") ys = ys.concat([1.77, 1.74, 1.65, 1.58, 1.54, 1.41, 1.26, 1.142, 1.135, 1.09]);
      else if (style === "santa_coat") ys = ys.concat([1.74, 1.58, 1.452, 1.448, 1.41, 1.372, 1.368, 1.26, 1.112, 1.108, 1.01]);
      else if (style === "elf_tunic") ys = ys.concat([1.74, 1.58, 1.448, 1.442, 1.41, 1.378, 1.372, 1.26, 1.12, 1.092, 1.088, 1.06, 1.01]);
      else if (style === "gingerbread" || style === "candy_coat") ys = ys.concat([1.77, 1.68, 1.58, 1.49, 1.41, 1.27, 1.14, 1.09]);
      else ys = ys.concat([1.74, 1.58, 1.43, 1.412, 1.408, 1.38, 1.26, 1.09, 0.97]);
      const R = ys.map((y) => { const p = P.at(y), puff = quilted(style) && y < 1.82 && y > 1.12 ? (SEAMS.includes(y) ? -0.007 : 0.017) : 0; return [y, p[0] + puff, p[1] + puff * 0.85]; });
      const b = P.at(P.bot); R.push([P.bot - 0.03, b[0] - 0.035, b[1] - 0.030]);
      const nSeg = (style === "sweater" || style === "snowflake_sweater" || style === "elf_tunic") && !LOD ? 24 : 14;
      return tube(nSeg, R);
    });
  }
  /* Winter cape shell: wraps snugly at shoulders and sweeps behind the arms down to a pleated flared back hem. */
  const capeGeo = (girl) => G("cape." + girl, () => {
    const sh = girl ? 0.256 : 0.278, R = [[2.03, 0.132, 0.126], [1.95, sh, 0.172, -0.008], [1.76, sh + 0.032, 0.205, -0.025], [1.50, sh + 0.052, 0.215, -0.052], [1.24, sh + 0.070, 0.232, -0.072], [1.07, sh + 0.084, 0.246, -0.082]];
    return tube(14, R, (p, ph) => {
      const front = Math.max(0, Math.cos(ph)), t = sstep(1.97, 1.08, p.y);
      p.y += front * 0.28 * t;
      if (Math.abs(Math.sin(ph)) > 0.4 && Math.cos(ph) > -0.25) p.x *= 1 - 0.16 * t * Math.max(0, Math.cos(ph) + 0.25);
      const fold = 1 + 0.045 * t * Math.sin(ph * 7); p.x *= fold; p.z *= fold;
    });
  });
  const pelvisGeo = () => G("pelvis", () => tube(12, [[1.24, 0.174, 0.138], [1.14, 0.176, 0.142], [1.06, 0.148, 0.122], [1.01, 0.092, 0.086], [0.98, 0, 0]]));
  const neckGeo = () => G("neck", () => tube(8, [[2.18, 0.084, 0.086], [2.04, 0.098, 0.098], [1.96, 0.132, 0.122]]));
  const collarGeo = () => G("collar", () => tube(12, [[2.01, 0.100], [2.075, 0.108], [2.080, 0.126, 0.120], [2.040, 0.146, 0.134], [1.990, 0.158, 0.140]]));
  /* Sculpted collapsed U-shaped draped fabric hood resting across upper back/shoulders with center pleat. */
  const hoodBackGeo = () => G("hoodBack", () => {
    const g = surf(LOD > 1 ? 8 : 14, LOD > 1 ? 5 : 8, (u, v, out) => {
      const ang = (u - 0.5) * 2.16, sideTap = Math.cos(ang * 0.65), arch = Math.sin(v * Math.PI);
      const pleat = 0.016 * Math.exp(-ang * ang / 0.16) * arch;
      const r = 0.140 + (0.105 * sideTap + 0.022) * Math.sin(v * Math.PI * 0.85) - pleat;
      const drop = -0.155 * sideTap * sstep(0.14, 0.86, v) - 0.020 * (1 - sideTap);
      out.set(r * Math.sin(ang) * 0.88, 0.02 + drop + 0.030 * arch * (1 - 0.35 * sideTap), -r * Math.cos(ang) * 0.80 - 0.012 * arch * sideTap);
    }, { center: [0, -0.04, -0.12] });
    return bakeLockShade(g, (u, v) => {
      const ang = (u - 0.5) * 2.16, hollow = 0.74 + 0.24 * Math.sin(v * Math.PI * 0.85);
      const crease = 0.08 * Math.exp(-ang * ang / 0.16) * Math.sin(v * Math.PI);
      return U.clamp(hollow - crease + 0.06 * sstep(0.35, 0.65, v), 0.70, 1.04);
    });
  });
  const hoodFurGeo = () => G("hoodFur", () => surf(LOD > 1 ? 8 : 12, LOD > 1 ? 4 : 5, (u, v, out) => {
    const ang = (u - 0.5) * 2.12, ps = v * TAU, sideTap = Math.cos(ang * 0.65);
    const r0 = 0.140 + 0.105 * sideTap + 0.020, y0 = -0.068 * sideTap + 0.030 * (1 - 0.35 * sideTap) - 0.016 * (1 - sideTap);
    const z0 = -r0 * Math.cos(ang) * 0.80 - 0.014 * sideTap, x0 = r0 * Math.sin(ang) * 0.88;
    const tt = 0.032 * (0.55 + 0.45 * sideTap) * (1 + 0.18 * Math.sin(ang * 10 + ps * 2));
    out.set(x0 + tt * Math.sin(ang) * Math.cos(ps), y0 + tt * Math.sin(ps), z0 - tt * Math.cos(ang) * Math.cos(ps));
  }, { center: [0, -0.04, -0.15] }));
  const zipGeo = (style, girl) => G("zip." + style + girl, () => { const P = torsoProf(style, girl), q = quilted(style) ? 0.022 : 0.010; return surf(2, 12, (u, v, out) => { const y = lerp(2.02, P.bot, U.clamp(v, 0, 1)); out.set((u - 0.5) * 0.044, y, P.at(y)[1] + q - Math.pow((u - 0.5) * 2, 2) * 0.008); }, { center: [0, 1.50, 0] }); });
  /** Contoured continuous 3D backpack strap hugging collarbone, chest, and lower pack side seam cleanly with piped edges (no outward ear tabs). */
  function backpackStrapGeo(style, girl, s) {
    const quilt = quilted(style);
    return G("bpStrap5." + style + "." + girl + "." + s, () => {
      const P = torsoProf(style, girl);
      const surfAt = (y) => {
        const pr = P.at(y);
        const puff = quilt && y < 1.92 && y > 1.08 ? lerp(0.012, 0.020, sstep(1.38, 1.62, y)) : 0.006;
        return [pr[0] + puff, pr[1] + puff * 0.90];
      };
      const pathPt = (t, out) => {
        let x, y, z;
        if (t < 0.30) {
          const k = t / 0.30, sk = sstep(0, 1, k);
          y = lerp(1.78, 1.94, k) + 0.068 * Math.sin(k * Math.PI);
          const [rx, rz] = surfAt(Math.min(2.04, y));
          const xEnd = Math.sin(0.62) * (rx * 0.96 + 0.004), zEnd = Math.cos(0.62) * (rz + 0.008);
          x = s * lerp(0.112, xEnd, sk);
          z = lerp(-(rz + 0.008), zEnd, sstep(0.05, 0.95, k));
        } else {
          const k = (t - 0.30) / 0.70;
          y = lerp(1.94, 1.44, Math.pow(k, 0.82));
          const [rx, rz] = surfAt(y);
          const ang = k <= 0.55 ? lerp(0.62, 0.72, sstep(0, 0.55, k)) : lerp(0.72, Math.PI * 0.95, sstep(0.55, 1.0, k));
          const wrapX = Math.sin(ang) * (rx * 0.96 + 0.004);
          x = s * lerp(wrapX, 0.112, sstep(0.60, 0.98, k));
          z = Math.cos(ang) * (rz + 0.008);
        }
        return out.set(x, y, z);
      };
      const c = new V3(), a = new V3(), b = new V3(), tangent = new V3(), normal = new V3(), sideV = new V3(), ctr = new V3(0, 1.68, 0);
      const nU = LOD > 1 ? 4 : 6, nV = LOD > 1 ? 10 : 22;
      const g = surf(nU, nV, (u, v, out) => {
        pathPt(v, c);
        pathPt(Math.min(1, v + 0.012), a);
        pathPt(Math.max(0, v - 0.012), b);
        tangent.subVectors(a, b).normalize();
        normal.copy(c).sub(ctr); normal.y *= 0.35; normal.normalize();
        sideV.crossVectors(tangent, normal).normalize();
        normal.crossVectors(sideV, tangent).normalize();
        const ph = u * TAU, hw = 0.022, ht = 0.0095;
        out.copy(c).addScaledVector(sideV, Math.cos(ph) * hw).addScaledVector(normal, Math.sin(ph) * ht);
      }, { center: [s * 0.12, 1.68, 0] });
      return bakeLockShade(g, (u) => {
        const edge = Math.abs(Math.cos(u * TAU));
        return edge > 0.72 ? 0.68 : U.clamp(0.88 + 0.16 * (1 - edge), 0.80, 1.04);
      });
    });
  }
  function bpChestStrapGeo(style, girl) {
    const quilt = quilted(style);
    return G("bpChest5." + style + "." + girl, () => {
      const P = torsoProf(style, girl), y0 = 1.67, pr = P.at(y0), puff = quilt ? 0.019 : 0.006;
      const rx = pr[0] * 0.97 + puff + 0.010, rz = pr[1] + puff * 0.90 + 0.012;
      return surf(LOD > 1 ? 4 : 6, LOD > 1 ? 8 : 12, (u, v, out) => {
        const ang = (v - 0.5) * 1.38, ph = u * TAU;
        const x = Math.sin(ang) * rx, z = Math.cos(ang) * rz;
        out.set(x, y0 + Math.sin(ph) * 0.012, z + Math.cos(ph) * 0.006);
      }, { center: [0, y0, 0] });
    });
  }
  /* Continuous skinned limb templates (0 hip/shoulder -> -TH / -UA joint -> boot sole / mitten) with smooth Hermite weight blending across joints. */
  function armSkinnedTubeGeo(style) {
    const cape = isCape(style), k = style === "vest" || cape ? 0.9 : 1;
    return G("armSkinned." + style, () => {
      let R;
      if (style === "vest" || cape) R = [[0.056, 0], [0.042, 0.050], [0.016, 0.070], [-0.030, 0.076], [-0.33, 0.068], [-UA, 0.067], [-0.55, 0.068]];
      else if (style === "puffer") R = [[0.080, 0], [0.064, 0.062], [0.036, 0.088], [0.0, 0.095], [-0.045, 0.094], [-0.13, 0.091], [-0.165, 0.082], [-0.20, 0.090], [-0.33, 0.084], [-UA, 0.079], [-0.55, 0.080], [-UA - 0.14, 0.082], [-UA - 0.18, 0.072], [-UA - 0.22, 0.080]];
      else if (style === "block") R = [[0.060, 0], [0.044, 0.058], [0.016, 0.080], [-0.032, 0.088], [-0.148, 0.088], [-0.152, 0.088], [-0.33, 0.078], [-UA, 0.075], [-0.55, 0.075]];
      else if (style === "sporty") R = [[0.060, 0], [0.044, 0.058], [0.016, 0.080], [-0.032, 0.088], [-0.118, 0.088], [-0.122, 0.088], [-0.198, 0.084], [-0.202, 0.084], [-0.33, 0.078], [-UA, 0.075], [-0.55, 0.075]];
      else R = [[0.060, 0], [0.044, 0.058], [0.016, 0.080], [-0.032, 0.088], [-0.20, 0.084], [-0.33, 0.078], [-UA, 0.075], [-0.55, 0.075]];
      if (style !== "puffer") R.push([-UA - 0.18, 0.074 * k]);
      R.push([-UA - 0.320, 0.066 * k], [-UA - 0.322, 0.078], [-UA - 0.368, 0.076], [-UA - 0.382, 0.054]);
      return tube(8, R);
    });
  }
  const legSkinnedTubeGeo = () => G("legSkinned", () => tube(10, [
    [0.086, 0], [0.032, 0.106], [-0.09, 0.118, 0.116], [-0.28, 0.108, 0.110, -0.002],
    [-0.41, 0.099, 0.101, 0.001], [-0.48, 0.095, 0.096, 0.002], [-TH, 0.093, 0.095, 0.003],
    [-0.62, 0.094, 0.096, 0.001], [-0.69, 0.093, 0.096, -0.002],
    [-TH - 0.33, 0.078, 0.080], [-TH - 0.356, 0.079], [-TH - 0.358, 0.110],
    [-TH - 0.392, 0.120], [-TH - 0.428, 0.112], [-TH - 0.432, 0.092], [-TH - 0.542, 0.098, 0.102, 0.005]
  ], (p, ph) => { if (p.y < -TH - 0.357 && p.y > -TH - 0.430) { const k = 1 + 0.07 * Math.sin(ph * 5 + p.y * 60); p.x *= k; p.z *= k; } }));
  const skinLimbGeo = (parts, boneLen, blendHalf, sx, sy, sz) => {
    const g = E.merge(parts), pos = g.attributes.position, nrm = g.attributes.normal, cnt = pos.count;
    const skinIdx = new Uint16Array(cnt * 4), skinWgt = new Float32Array(cnt * 4);
    const invX = 1 / sx, invY = 1 / sy, invZ = 1 / sz;
    for (let i = 0; i < cnt; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const w1 = sstep(-boneLen + blendHalf, -boneLen - blendHalf, y);
      skinIdx[i * 4] = 0; skinIdx[i * 4 + 1] = 1; skinIdx[i * 4 + 2] = 0; skinIdx[i * 4 + 3] = 0;
      skinWgt[i * 4] = 1 - w1; skinWgt[i * 4 + 1] = w1; skinWgt[i * 4 + 2] = 0; skinWgt[i * 4 + 3] = 0;
      pos.setXYZ(i, x * sx, y * sy, z * sz);
      const nx = nrm.getX(i) * invX, ny = nrm.getY(i) * invY, nz = nrm.getZ(i) * invZ, nl = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(i, nx / nl, ny / nl, nz / nl);
    }
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIdx, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWgt, 4));
    g.computeBoundingSphere();
    if (g.boundingSphere) g.boundingSphere.radius += 0.45 * sy;
    return g;
  };

  /* Far kid ({lod:2}) shapes: a few rings each, in the same joint spaces as the full shapes. */
  const RAW = { raw: true };
  function torso2Geo(style, girl) {
    return G("torso2." + style + girl, () => {
      const P = torsoProf(style, girl);
      const ys = style === "block" ? [2.05, 1.94, 1.88, 1.662, 1.658, 1.41, 1.128, P.bot]
        : style === "sporty" ? [2.05, 1.94, 1.88, 1.70, 1.64, 1.58, 1.41, P.bot]
        : (style === "sweater" || style === "snowflake_sweater") ? [2.05, 1.94, 1.77, 1.58, 1.14, P.bot]
        : [2.05, 1.94, 1.88, 1.41, 1.13, P.bot];
      const R = ys.map((y) => { const p = P.at(y); return [y, p[0] + 0.008, p[1] + 0.008]; }), b = P.at(P.bot); R.push([P.bot - 0.03, b[0] - 0.035, b[1] - 0.030]);
      return tube(8, R, null, RAW);
    });
  }
  const pelvis2Geo = () => G("pelvis2", () => tube(6, [[1.24, 0.174, 0.138], [1.14, 0.176, 0.142], [1.05, 0.140, 0.116], [0.98, 0, 0]], null, RAW));
  const neck2Geo = () => G("neck2", () => tube(5, [[2.18, 0.084, 0.086], [2.04, 0.098, 0.098], [1.96, 0.132, 0.122]], null, RAW));
  const upper2Geo = (slim) => G("upper2" + slim, () => { const k = slim ? 0.8 : 1; return tube(5, [[0.088, 0], [0.035, 0.086 * k], [-0.20, 0.088 * k], [-0.44, 0.076 * k], [-0.48, 0.056 * k]], null, RAW); });
  const fore2Geo = (slim) => G("fore2" + slim, () => { const k = slim ? 0.88 : 1; return tube(5, [[0.042, 0], [0.015, 0.074 * k], [-0.32, 0.068 * k], [-0.335, 0.078], [-0.445, 0.090, 0.076], [-0.545, 0]], null, RAW); });
  const thigh2Geo = () => G("thigh2", () => tube(5, [[0.075, 0], [0, 0.120], [-0.28, 0.114], [-0.55, 0.095], [-0.59, 0.070], [-0.60, 0]], null, RAW));
  const shin2Geo = () => G("shin2", () => tube(5, [[0.050, 0], [0.036, 0.072], [0.0, 0.095], [-0.34, 0.080], [-0.358, 0.118], [-0.430, 0.114], [-0.434, 0.096], [-0.580, 0.102]], null, RAW));
  const dotGeo = (half) => G("dot" + (half ? "H" : ""), () => { const g = half ? new THREE.CircleGeometry(1, 5, Math.PI, Math.PI) : new THREE.CircleGeometry(1, 6); g.rotateX(-Math.PI / 2); return g; });     // a flat spot, facing +y (onHead turns it outward)

  const kidMat = () => E.vmat({ side: THREE.DoubleSide, fabric: true, rim: 0.95, fill: 0.15, sparkle: false });
  const kidSkinnedMat = () => E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, skinning: true, side: THREE.DoubleSide }), { rim: 0.85, fill: 0.12, fabric: true, sparkle: false });
  const hairMat = () => E.vmat({ side: THREE.DoubleSide, hair: true, rim: 1.15, fill: 0.18, sparkle: false });
  const specMat = () => E.vmat({ side: THREE.DoubleSide, spec: 1.1, rim: 1.15, fill: 0.15, sparkle: false });
  const googlyMat = () => E.vmat({ gloss: 0.9, rim: 0.18, fill: 0, transparent: true, opacity: 0.15, depthWrite: false, sparkle: false });
  const plushMat = () => E.vmat({ side: THREE.DoubleSide, fabric: true, spec: 0.12, rim: 0.38, fill: 0.15, sparkle: false });
  const plushSkinnedMat = () => E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, skinning: true, side: THREE.DoubleSide }), { fabric: true, spec: 0.12, rim: 0.42, fill: 0.15, sparkle: false });
  /* Head (skin) and face: warm Pixar skin shader flags. */
  const SKIN_FX = { rim: 0.9, fill: 0.16, skin: true };
  /* On the plain-Lambert tier (Fastest, or "auto" after it gives up the shader) there is no skin shader, so skin glows
     a little instead (emissive = skin color x a small factor): even light from every side, no extra draw calls.
     Face: emissiveMap = the face texture itself (ink stays dark). Head: a 2-texel mask picked by UV (skin vs hair). */
  let maskTex = null;
  const skinMask = () => { if (!maskTex) { maskTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1, THREE.RGBAFormat); maskTex.magFilter = maskTex.minFilter = THREE.NearestFilter; maskTex.needsUpdate = true; maskTex.userData = { shared: true }; } return maskTex; };
  const headMat = () => E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissiveMap: skinMask(), emissive: 0x000000 }), SKIN_FX);

  const HOLIDAY_JK = { santa_coat: 0xb51929, elf_tunic: 0x1a783e, gingerbread: 0x9c5a2c, candy_coat: 0xd92234, star_cloak: 0x1d3878, aurora_cape: 0x164a5e };
  const BP_STRAP = { rocket: 0x3b4454, penguin: 0x26344a, cat: 0xd47634, cocoa: 0xd93a48, present: 0x157a3d, candycane: 0xc41e2e, lollipop: 0xee2e42, xmastree: 0x166d34, gingerhouse: 0x7a421e, sleighbell: 0x6e1a24, snowglobe: 0x3b2214, wings: 0x62b8e8, galaxy_pack: 0x3b2a78 };
  const bpStrapCol = (bp, acc) => (BP_STRAP[bp] != null ? BP_STRAP[bp] : mul(acc, 0.72));
  const holidayCuff = (st, cA, cD, trimDiff) => (
    (st === "santa_coat" || st === "candy_coat" || st === "snowflake_sweater") ? FLUFF
      : st === "gingerbread" ? 0xfaf3e8
      : st === "elf_tunic" ? 0xc42030
      : st === "star_cloak" ? 0xe6b422
      : st === "aurora_cape" ? 0x5ff5cf
      : st === "vest" ? cA.getHex()
      : (st === "sweater" || isCape(st)) ? trimDiff.getHex()
      : cD.getHex()
  );

  /* ---------- The Kid ---------- */
  const DUR = { cheer: 1.25, hop: 0.6, oops: 1.0, wave: 1.4, throw: 0.55, sad: 1.6, spin: 0.75, clap: 1.5, dance: 2.6, thumbsup: 1.5, snowangel: 3.2, backflip: 1.15, juggle: 2.2, waddle: 2.0, robot: 2.2, frostcomet: 1.6 };
  const EMOTE_PHRASES = {
    wave: "Hi there!",
    cheer: "Woohoo! Yeah!",
    clap: "Let's gooo!",
    hop: "Boing!",
    spin: "Wheee!",
    dance: "Let's dance!",
    thumbsup: "Alright!",
    snowangel: "Snow angel time!",
    backflip: "Ta-da!",
    juggle: "Watch this!",
    waddle: "Waddle, waddle!",
    robot: "Beep boop!",
    oops: "Whoa, whoops!",
    sad: "Aw, man.",
    throw: "Heads up!",
    frostcomet: "To the snow-stars!"
  };
  const EMOTE_LIST = [
    { id: "wave", name: "Wave", icon: "👋", price: 0, shop: false },
    { id: "cheer", name: "Cheer", icon: "🙌", price: 0, shop: false },
    { id: "clap", name: "Clap", icon: "👏", price: 0, shop: false },
    { id: "dance", name: "Dance", icon: "💃", price: 0, shop: false },
    { id: "thumbsup", name: "Thumbs up", icon: "👍", price: 0, shop: false },
    { id: "hop", name: "Hop", icon: "🐇", price: 0, shop: false },
    { id: "snowangel", name: "Snow angel", icon: "❄️", price: 0, shop: false },
    { id: "backflip", name: "Backflip", icon: "🤸", price: 30, shop: true },
    { id: "juggle", name: "Snowball juggle", icon: "🤹", price: 45, shop: true },
    { id: "waddle", name: "Penguin waddle", icon: "🐧", price: 35, shop: true },
    { id: "robot", name: "Robot", icon: "🤖", price: 50, shop: true },
    { id: "spin", name: "Sparkle spin", icon: "✨", price: 40, shop: true },
    { id: "frostcomet", name: "Frost Comet", icon: "☄️", price: 0, shop: false, secretReward: true, blurb: "A spinning cosmic snow-star flip!", key: "emote:frostcomet" }
  ];
  const EMOTES = EMOTE_LIST.map((e) => e.id);
  const ROBOT_REST = [0, 0, -0.07, 0.07, 0, 0, 0, 0, 0, 0];
  const ROBOT_POSES = [
    [-1.57, 0, -0.07, 0.07, 0, 0.65, 0, 0, 0, 0],
    [-1.57, -1.57, -1.57, 0.07, 0, -0.65, 0, 0.12, 0, 0],
    [0, 0, -1.57, 1.57, 0, 0, 0.26, 0, -0.42, 0.18],
    [-1.57, 0, -0.07, 1.57, 0, 0.5, -0.26, -0.12, 0.18, -0.42],
    [-1.57, -1.57, -0.07, 0.07, 0.22, 0, 0, 0, -0.28, -0.28],
    [-0.78, -0.78, -1.57, 1.57, -0.18, -0.45, 0, 0, 0, 0]
  ];
  const bendA = (a, b, d) => Math.acos(U.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  /* How far the foot is from the hip for a leg pointing a radians forward. crouch (0..1, kid.crouch) bends the knees more. */
  const legD = (a, crouch, hip) => lerp((hip || HIP) * (1 - 0.1 * Math.sin(U.clamp(a, 0, 1.2) * 1.3)) * (1 - 0.3 * (crouch || 0)), SEAT - 0.02, sstep(0.8, 1.2, a));
  /* The forward leg angle that keeps the boot flat on the ground (or on a ski / board) for a knee bend. */
  const flatA = (crouch, th, sh) => { th = th || TH; sh = sh || SHIN; let a = 0.3; for (let i = 0; i < 3; i++) a = bendA(sh, th, legD(a, crouch, th + sh)); return a; };
  const POLE_L = 1.32, POLE_X = 0.34;      // ski poles (SD.Rides builds them to these numbers): grip to tip, half the gap between them
  let kidShMat = null;
  function kidShadowMat() {
    if (kidShMat) return kidShMat;
    if (!E.canvasTex) return (kidShMat = E.blobMat());
    const t = E.canvasTex(96, 96, (g) => {
      const r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
      r.addColorStop(0, "rgba(255,255,255,1)");
      r.addColorStop(0.24, "rgba(255,255,255,0.88)");
      r.addColorStop(0.42, "rgba(255,255,255,0.62)");
      r.addColorStop(0.66, "rgba(255,255,255,0.26)");
      r.addColorStop(0.86, "rgba(255,255,255,0.07)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 96, 96);
    });
    t.userData = { shared: true };
    const col = E.shadowTint ? E.shadowTint.value.clone().multiplyScalar(0.52) : new THREE.Color(0x2d3a52);
    kidShMat = new THREE.MeshBasicMaterial({ color: col, map: t, transparent: true, opacity: E.ultra ? 0.22 : 0.54, depthWrite: false });
    kidShMat.userData.shared = true;
    return kidShMat;
  }

  class Kid {
    /** look: from LOOK options. opts.parent: where to add it (default the scene). opts.shadow: false = no blob shadow. */
    constructor(look, opts) {
      opts = opts || {};
      this.lod = opts.lod >= 2 ? 2 : opts.lod ? 1 : 0; const lod0 = LOD, far = this.lod > 1; LOD = this.lod;
      this.look = normLook(look);
      this.M = {};
      this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
      this.root.sdMats = this.M;   // so that E.dispose also frees the limbs' other material (cloth or plush suit), which no mesh wears right now
      /* rig: lowers the hips when the kid sits (see solve) and solves knees/elbows right before drawing, so poses a
         game sets after update() still get bent limbs. */
      this.rig = new THREE.Group(); this.body.add(this.rig);
      const kid = this, mat = kidMat();
      this.rig.updateMatrixWorld = function (force) { kid.solve(); THREE.Object3D.prototype.updateMatrixWorld.call(this, force); if (kid.far) kid.skin(); };
      const mesh = (p) => { if (far) return null; const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); p.add(o); return o; };
      /* far kid: the same rig (every joint is still there for poses, rides and anchors), but empty; one mesh shows it all */
      this.far = null; this.farM = null;
      if (far) { this.farM = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.body.add(this.farM); }
      const grp = (p, x, y, z) => { const o = new THREE.Group(); o.position.set(x || 0, y || 0, z || 0); p.add(o); return o; };
      // legs: legs[i] = the hip (games turn it); continuous skinned leg mesh across thigh/knee/shin + boot (far LOD uses empty groups for CPU skinning)
      const limbMat = far ? null : kidSkinnedMat();
      this.legs = []; this.legM = []; this.shinM = []; this.thighP = []; this.kneeP = [];
      [-1, 1].forEach((s) => {
        const hip = grp(this.rig, s * HIPX, HIP, 0);
        if (far) {
          const th = grp(hip), kn = grp(th, 0, -TH, 0);
          this.legs.push(hip); this.thighP.push(th); this.kneeP.push(kn); this.legM.push(null); this.shinM.push(null);
        } else {
          const th = new THREE.Bone(), kn = new THREE.Bone();
          kn.position.y = -TH; th.add(kn); hip.add(th);
          const lm = new THREE.SkinnedMesh(new THREE.BufferGeometry(), limbMat);
          lm.bind(new THREE.Skeleton([th, kn]), new THREE.Matrix4());
          lm.skeleton.boneInverses = [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(0, TH, 0)];
          hip.add(lm);
          this.legs.push(hip); this.thighP.push(th); this.kneeP.push(kn); this.legM.push(lm); this.shinM.push(null);
        }
      });
      this.torso = grp(this.rig); this.torsoM = mesh(this.torso);
      // arms: arms[i] = the shoulder (games turn it); continuous skinned arm mesh across upper arm/elbow/forearm + mitten
      this.arms = []; this.armM = []; this.foreM = []; this.upperP = []; this.elbowP = []; this.hands = {};
      [-1, 1].forEach((s) => {
        const sp = grp(this.torso, s * 0.25, SH_Y, 0);
        if (far) {
          const up = grp(sp), el = grp(up, 0, -UA, 0);
          this.arms.push(sp); this.upperP.push(up); this.elbowP.push(el); this.armM.push(null); this.foreM.push(null);
        } else {
          const up = new THREE.Bone(), el = new THREE.Bone();
          el.position.y = -UA; up.add(el); sp.add(up);
          const am = new THREE.SkinnedMesh(new THREE.BufferGeometry(), limbMat);
          am.bind(new THREE.Skeleton([up, el]), new THREE.Matrix4());
          am.skeleton.boneInverses = [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(0, UA, 0)];
          sp.add(am);
          this.arms.push(sp); this.upperP.push(up); this.elbowP.push(el); this.armM.push(am); this.foreM.push(null);
        }
        this.hands[s] = grp(sp, 0, -ARM, 0);
      });
      // head: one mesh for head + ears + hair + hat + face items, one for the face texture
      const head = grp(this.torso, 0, HEAD_Y, 0); this.head = head;
      this.headM = mesh(head); this.faceM = null; this.faceCv = null; this.faceTex = null;
      this.tailP = null; this.tailM = null; this.pomP = null; this.pomM = null; this.scarfP = null; this.scarfM = null; this.backP = null; this.backM = null;
      if (!far) {
        this.headM.material = headMat();
        this.M.kid = mat;
        this.M.limb = limbMat;
        this.M.hair = hairMat();
        this.M.spec = specMat();
        this.M.googly = googlyMat();
        this.M.plush = plushMat();
        this.M.limbPlush = plushSkinnedMat();
        this.faceS = this.lod ? 2 : FS;
        this.faceCv = document.createElement("canvas"); this.faceCv.width = FW * this.faceS; this.faceCv.height = FH * this.faceS;
        this.faceTex = new THREE.CanvasTexture(this.faceCv); this.faceTex.minFilter = THREE.LinearFilter; this.faceTex.generateMipmaps = false;
        this.faceTex.anisotropy = Math.min(4, (E.renderer && E.renderer.capabilities && E.renderer.capabilities.getMaxAnisotropy) ? E.renderer.capabilities.getMaxAnisotropy() : 4);
        this.M.face = E.soft(new THREE.MeshLambertMaterial({ map: this.faceTex, emissiveMap: this.faceTex, emissive: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SKIN_FX);
        this.M.head = this.headM.material;
        this.faceM = new THREE.Mesh(faceGeo(false), this.M.face); head.add(this.faceM);
        this.hairM = mesh(head); this.hairM.material = this.M.hair; this.hairM.visible = false;
        this.hatM = mesh(head); this.hatM.visible = false;
        this.specHeadM = mesh(head); this.specHeadM.material = this.M.spec; this.specHeadM.visible = false;
        this.googlyM = mesh(head); this.googlyM.material = this.M.googly; this.googlyM.visible = false;
        this.specTorsoM = mesh(this.torso); this.specTorsoM.material = this.M.spec; this.specTorsoM.visible = false;
        this.tailP = grp(head); this.tailM = mesh(this.tailP); this.tailM.material = this.M.hair; this.tailM.visible = false;
        this.pomP = grp(head); this.pomM = mesh(this.pomP); this.pomM.visible = false;
        this.scarfP = grp(this.torso, 0, NECK_Y - 0.042, 0.16); this.scarfM = mesh(this.scarfP); this.scarfM.visible = false;
        this.backP = grp(this.torso, 0, 1.66, -0.205); this.backM = mesh(this.backP); this.backM.visible = false;
        this.specBackM = mesh(this.backP); this.specBackM.material = this.M.spec; this.specBackM.visible = false;
      }
      this.shadow = opts.shadow !== false ? E.blobShadow(0.52) : null;
      if (this.shadow) { this.shadow.material = kidShadowMat(); this.shadow.position.y = 0.018; this.root.add(this.shadow); }
      this._baseShX = 0.52; this._baseShY = 0.52;
      // anchors for shop items (hats, scarves, backpacks...). A game that puts its own scarf on the neck hides ours.
      const back = grp(this.torso, 0, 1.63, -0.22), neck = grp(this.torso, 0, NECK_Y, 0);
      [neck, back].forEach((a) => ["add", "remove"].forEach((fn) => { a[fn] = function () { THREE.Object3D.prototype[fn].apply(this, arguments); kid.colorize(); return this; }; }));
      this.anchors = { head, neck, back, hand: this.hands[1] };
      // state & grade scaling cache
      this._gradeP = gradeProfile(this.look.grade);
      this._th = TH; this._sh = SHIN; this._hip = HIP; this._ua = UA; this._fa = FA; this._arm = ARM;
      this._armUp = 2.6; this._shY = SH_Y; this._neckY = NECK_Y; this._headY = HEAD_Y; this._hs = 1; this._as = 1; this._ls = 1; this._lw = 1; this._armX = 0.25; this.headY = HEAD_Y;
      this.t = Math.random() * 9; this.walk = 0; this.goal = null; this.speed = 3.4;
      this.facing = 0; this.faceTarget = 0; this.act = null; this.expr = null; this.joy = false; this.blink = false; this.blinkT = U.rand(1.5, 4); this.poseHook = null;
      this.held = null; this.holdK = 0;       // a pose that stays (see pose())
      this.shivering = false; this.onEmote = null;
      this.airY = 0; this.airVy = 0; this.landSquash = 0; this.rideAnim = null;
      this.sec = { y: 0, vy: 0, x: 0, vx: 0, z: 0, vz: 0, lastY: 0, lastF: 0, backZ: -0.205, backBaseY: 1.66 };
      /* ride (see setRide): id, paint preset key, its meshes, the knee bend it asks for, and how the kid really moves (speed, turn rate) */
      this.ride = null; this.ridePaint = ""; this.rideG = null; this.rideParts = []; this.rideFoot = []; this.poles = null; this.crouch = 0; this.crouchA = null; this.rv = { v: 0, om: 0, ph: 0, lift: 0, bob: 0, pitch: 0, env: 0, px: 0, pz: 0, pf: 0, h: 0, baseH: 0, lock: false };
      this._lzA = [0, 0]; this._crA = [0, 0]; this._armDA = [0, 0]; this._armRollA = [0, 0]; this._armD = null; this._legD = null; this._armRoll = null;
      this._pose = { leg: [0, 0], lz: 0, ax: [0, 0], az: [0, 0], y: 0, sq: 1, lean: 0, tz: 0, ty: 0, spin: 0, rx: 0, hx: 0, hy: 0, hz: 0, expr: null, joy: false, lzA: null, roll: 0, yaw: 0, bx: 0, bz: 0, cr: 0, crA: null, armD: null, legD: null, aroll: null };
      LOD = lod0;
      this.setGrade(this.look.grade);
      this._noKit = !!opts.noKit;
      this.colorize(); this.redrawFace(); this.solve();
      (opts.parent || E.scene).add(this.root);
      if (!this._noKit && SD.Kit && SD.Kit.enabled && SD.KitBridge && SD.KitBridge.attachKid) SD.KitBridge.attachKid(this);
    }
    /** Rebuild the merged, vertex-colored meshes that the current look changes (each mesh remembers what it shows). */
    colorize() { const p = LOD; LOD = this.lod; try { if (this.lod > 1) this.colorize2(); else this.colorize0(); } finally { LOD = p; } }
    colorize0() {
      const L = this.look, girl = L.type === "girl", st = L.jacketStyle, suit = L.suit && L.suit !== "none" ? L.suit : "", sv = L.suitVariant || "default", sp = suit ? getSuitSpec(suit, sv) : null;
      const P = torsoProf(suit ? "sweater" : st, girl), quilt = !sp && quilted(st);
      const skin = skinTone(L.skin), hair = LOOK.hairColors[L.hair], acc = LOOK.shirts[L.shirt], jk = LOOK.jackets[L.jacket], pants = LOOK.pants[L.pants], boot = LOOK.boots[L.boots], mit = LOOK.mittens[L.mittens];
      const jkD = mul(jk, 0.72), jkL = tint(jk, 0.14), cJ = new THREE.Color(jk), cA = new THREE.Color(acc), cD = new THREE.Color(jkD), cP = new THREE.Color(pants), cB = new THREE.Color(boot), cF = new THREE.Color(FLUFF), tmp = new THREE.Color();
      const GP = this._gradeP || gradeProfile(this.look.grade);
      const ls = this._ls || 1, lw = this._lw || 1, as = this._as || 1, aw = (GP && GP.armWidth) || 1;
      const set = (list, key, make) => { if (!list[0] || list[0].userData.key === key) return; const r = make(), g = r.isBufferGeometry ? r : E.merge(r); new Set(list.map((m) => m.geometry)).forEach((old) => old.dispose()); list.forEach((m) => { m.geometry = g; m.userData.key = key; }); };
      const seam = (c, y, list, w) => { let d = 9; for (let i = 0; i < list.length; i++) d = Math.min(d, Math.abs(y - list[i])); c.multiplyScalar(0.78 + 0.22 * sstep(0, w, d)); };
      if (this.M.plush && this.M.kid) this.torsoM.material = sp ? this.M.plush : this.M.kid;
      if (this.M.limbPlush && this.M.limb) {
        this.legM.forEach((m) => { if (m) m.material = sp ? this.M.limbPlush : this.M.limb; });
        this.armM.forEach((m) => { if (m) m.material = sp ? this.M.limbPlush : this.M.limb; });
      }
      // legs: continuous skinned leg mesh across hip -> knee (-TH) -> cuff & boot (zero knee seam, 1 draw call per leg)
      const glbBoot = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_kid_boots.glb");
      const glbBootParts = (bootCol, cuffCol, soleCol, laceCol) => [
        { g: SD.Assets.tintGeo(glbBoot.boot_shell, mul(bootCol, 0.84), tint(bootCol, 0.14)), p: [0, -TH, 0] },
        { g: SD.Assets.tintGeo(glbBoot.boot_sole, mul(soleCol, 0.72), soleCol), p: [0, -TH, 0] },
        { g: SD.Assets.tintGeo(glbBoot.boot_cuff, mul(cuffCol, 0.90), cuffCol), p: [0, -TH, 0] },
        { g: SD.Assets.tintGeo(glbBoot.boot_laces, mul(laceCol, 0.85), laceCol), p: [0, -TH, 0] }
      ];
      const legKey = [sp ? "lsuit:" + suit + ":" + sv : "l:" + pants + "|" + boot, ls.toFixed(3), lw.toFixed(3), glbBoot ? 1 : 0].join("|");
      set(this.legM, legKey, () => skinLimbGeo(sp ? (suit === "reindeer" ? [
        { g: legSkinnedTubeGeo(), f: (c, x, y) => {
          if (y > -TH - 0.357) c.set(sp.body).lerp(tmp.set(sp.body2), sstep(-TH - 0.357, 0.07, y)).multiplyScalar(0.93 + 0.07 * sstep(-TH - 0.357, 0.07, y));
          else if (y > -TH - 0.430) c.set(sp.belly).lerp(tmp.set(sp.belly2), sstep(-TH - 0.43, -TH - 0.36, y));
          else c.set(sp.paw).multiplyScalar(0.84);
        } },
        { g: ball(7, 5), c: mul(sp.paw, 0.72), c2: sp.paw2, p: [-0.036, -TH - 0.522, 0.064], r: [0, 0.08, 0], s: [0.052, 0.064, 0.168] },
        { g: ball(7, 5), c: mul(sp.paw, 0.72), c2: sp.paw2, p: [0.036, -TH - 0.522, 0.064], r: [0, -0.08, 0], s: [0.052, 0.064, 0.168] },
        { g: G("sole", () => new THREE.CylinderGeometry(1, 1, 1, 8)), c: mul(sp.paw, 0.44), p: [0, -TH - 0.574, 0.062], s: [0.107, 0.032, 0.178] }
      ] : [
        { g: legSkinnedTubeGeo(), f: (c, x, y, z) => {
          if (y > -TH - 0.357) { c.set(sp.body).lerp(tmp.set(sp.body2), sstep(-TH - 0.357, 0.07, y)).multiplyScalar(0.93 + 0.07 * sstep(-TH - 0.357, 0.07, y)); suitPatApply(sp, c, x, y, z, "limb"); }
          else if (y > -TH - 0.430) c.set(sp.belly).lerp(tmp.set(sp.belly2), sstep(-TH - 0.43, -TH - 0.36, y));
          else c.set(sp.paw).multiplyScalar(0.92);
        } }
      ].concat(glbBoot && glbBoot.boot_shell ? glbBootParts(sp.paw, sp.belly2, mul(sp.paw, 0.52), sp.paw2) : [
        { g: ball(8, 5), c: mul(sp.paw, 0.85), c2: sp.paw2, p: [0, -TH - 0.524, 0.062], s: [0.106, 0.064, 0.172] },
        { g: G("sole", () => new THREE.CylinderGeometry(1, 1, 1, 8)), c: mul(sp.paw, 0.52), p: [0, -TH - 0.574, 0.062], s: [0.107, 0.032, 0.178] }
      ])) : [
        { g: legSkinnedTubeGeo(), f: (c, x, y) => {
          if (y > -TH - 0.357) c.copy(cP).multiplyScalar(0.90 + 0.09 * sstep(-TH - 0.357, 0.07, y));
          else if (y > -TH - 0.430) c.copy(cF).multiplyScalar(0.9 + 0.1 * sstep(-TH - 0.43, -TH - 0.36, y));
          else c.copy(cB).multiplyScalar(0.92);
        } }
      ].concat(glbBoot && glbBoot.boot_shell ? glbBootParts(boot, FLUFF, mul(boot, 0.45), tint(boot, 0.58)) : [
        { g: ball(8, 5), c: mul(boot, 0.8), c2: tint(boot, 0.12), p: [0, -TH - 0.524, 0.062], s: [0.102, 0.064, 0.172] },
        { g: G("sole", () => new THREE.CylinderGeometry(1, 1, 1, 8)), c: mul(boot, 0.42), p: [0, -TH - 0.574, 0.062], s: [0.107, 0.032, 0.178] },
        { g: box(), c: tint(boot, 0.6), p: [0, -TH - 0.444, 0.122], r: [0.45, 0, 0], s: [0.082, 0.014, 0.025] }
      ]), TH, 0.14, lw, ls, lw));
      for (let i = 0; i < 2; i++) if (this.legM[i] && this.legM[i].skeleton) this.legM[i].skeleton.boneInverses[1].makeTranslation(0, this._th, 0);
      // torso: pelvis, neck, jacket by style (or plush onesie with belly patch & species tail/wings), scarf, backpack straps
      const scarf = L.scarf !== "none" && !this.anchors.neck.children.length;
      const bp = L.backpack !== "none" && !this.anchors.back.children.length ? L.backpack : "";
      const trimDiff = acc === jk ? cD : cA;
      const baseJk = HOLIDAY_JK[st] != null ? HOLIDAY_JK[st] : jk;
      const baseJkL = tint(baseJk, 0.14), baseJkD = mul(baseJk, 0.72);
      const jf = (c, x, y, z) => {
        if (quilt) {
          if (y < 1.120) c.copy(cD).multiplyScalar(0.92 + 0.06 * sstep(1.09, 1.120, y));
          else if (y < 1.82) {
            seam(c, y, SEAMS, 0.04);
            c.multiplyScalar(0.97 + 0.05 * (1 - Math.abs(Math.sin((y - 1.13) * 24))) + 0.03 * sstep(1.46, 1.94, y));
          }
          seam(c, y, [1.120], 0.028);
        }
        else if (st === "block") { if (y > 1.66) c.copy(cA).multiplyScalar(0.9 + 0.3 * (y - 1.66)); else if (y < 1.126) c.copy(cD); }
        else if (st === "sporty") { if (y < 1.70 && y > 1.64) c.copy(cA); else if (y < 1.59 && y > 1.55) c.copy(tmp.copy(cA).lerp(WHITE, 0.6)); else if (y < 1.126) c.copy(cD); }
        else if (st === "sweater") {
          const az = Math.atan2(x, z), rib = 0.94 + 0.05 * Math.cos(az * 24) + 0.02 * Math.cos(az * 24) * Math.sin(y * 30);
          if (y < 1.139) c.copy(trimDiff).multiplyScalar(0.88 * rib);
          else if ((y > 1.726 && y < 1.770) || (y > 1.540 && y < 1.580)) c.copy(trimDiff).multiplyScalar(rib);
          else if (y >= 1.580 && y <= 1.726) c.multiplyScalar(0.78 * rib);
          else c.multiplyScalar(rib);
        }
        else if (st === "snowflake_sweater") {
          const az = Math.atan2(x, z), rib = 0.94 + 0.05 * Math.cos(az * 24) + 0.02 * Math.cos(az * 24) * Math.sin(y * 30);
          if (y < 1.139 || (y > 1.726 && y < 1.770) || (y > 1.540 && y < 1.580)) c.set(0xf2f7ff).multiplyScalar(rib);
          else if (y >= 1.580 && y <= 1.726) c.copy(trimDiff).multiplyScalar(0.86 * rib);
          else c.multiplyScalar(rib);
        }
        else if (st === "santa_coat") {
          if (y < 1.11 || (z > 0.10 && Math.abs(x) < 0.056 && y < 1.96)) c.copy(cF).multiplyScalar(0.94 + 0.04 * Math.sin(x * 32 + y * 28));
          else if (y > 1.37 && y < 1.45) c.set(0x1c1f28);
        }
        else if (st === "elf_tunic") {
          if (y < 1.091) c.set(0xb81c2c);
          else if (y > 1.375 && y < 1.445) c.set(0x422614);
        }
        else if (st === "gingerbread") {
          const az = Math.atan2(x, z), wave = 0.028 * Math.sin(az * 8);
          if (y < 1.135 + wave || y > 1.90 + wave * 0.8) c.set(0xfaf3e8);
        }
        else if (st === "candy_coat") {
          if (y < 1.128) c.set(0xc41c2c);
          else {
            const ph = Math.atan2(x, z) * 3 + y * 8;
            c.set(Math.sin(ph) > 0 ? 0xd92234 : 0xf7fbff);
          }
        }
        else if (st === "star_cloak") { c.set(0x1b3370).multiplyScalar(0.9 + 0.12 * sstep(1.09, 1.94, y)); }
        else if (st === "aurora_cape") { const az = Math.atan2(x, z); c.set(0x164a5e).lerp(tmp.set(0x52429c), 0.5 + 0.5 * Math.sin(az * 2 + y * 3)).multiplyScalar(0.9 + 0.12 * sstep(1.09, 1.94, y)); }
        else if (st === "hoodie") { if (y < 1.138) c.copy(cD); seam(c, y, [1.138], 0.028); }
        else if (st === "cape") { c.copy(trimDiff).multiplyScalar(0.88 + 0.12 * sstep(1.09, 1.94, y)); }
        else if (y < 1.43 && y > 1.408) c.copy(cD);
        else if (st === "parka" && y < 1.025) c.multiplyScalar(0.86 + 0.14 * sstep(0.97, 1.025, y));
        if ((quilt || st === "parka" || st === "block" || st === "sporty") && z > 0.11 && Math.abs(x) < 0.048) c.multiplyScalar(0.93 + 0.07 * sstep(0.02, 0.048, Math.abs(x)));
        if (!quilt && st !== "sweater" && st !== "snowflake_sweater") c.multiplyScalar(0.97 + 0.03 * Math.cos(x * 38 + y * 42) + 0.03 * sstep(1.44, 1.96, y));
      };
      const scarfAll = scarf ? ACC.scarf[L.scarf](acc).map((pt) => { const p = (pt.p || [0, 0, 0]).slice(); p[1] += NECK_Y; return Object.assign({}, pt, { p }); }) : [];
      const splitHead = !this.lod, scarfNeck = splitHead ? scarfAll.filter((pt) => pt.sec !== "scarfTail") : scarfAll, scarfTails = splitHead ? scarfAll.filter((pt) => pt.sec === "scarfTail") : [];
      const torsoSpec = [];
      const torsoKey = [L.type, st, jk, acc, pants, L.skin, scarf ? L.scarf : "", bp, suit, sv].join("|");
      set([this.torsoM], torsoKey, () => {
        if (sp) {
          const tPat = sp.pat ? (c, x, y, z) => suitPatApply(sp, c, x, y, z, "torso") : undefined;
          const T = [
            { g: pelvisGeo(), c: mul(sp.body, 0.90), c2: sp.body, f: sp.pat && sp.pat !== "panda" ? tPat : undefined },
            { g: neckGeo(), c: tmp.copy(skin).multiplyScalar(0.9).getHex() },
            { g: torsoGeo("sweater", girl), c: sp.body, c2: sp.body2, f: tPat },
            { g: collarGeo(), c: sp.pat === "panda" ? sp.patchB : sp.body, c2: sp.pat === "panda" ? sp.patchB : sp.body2 }
          ];
          suitTorsoParts(suit, girl, scarf, sv).forEach((pt) => T.push(pt));
          if (bp) {
            const sc = bpStrapCol(bp, acc), scD = mul(sc, 0.72), puffB = 0.006;
            [-1, 1].forEach((s) => {
              T.push({ g: backpackStrapGeo("sweater", girl, s), c: scD, c2: sc });
              const pB = P.at(1.70), xB = (pB[0] * 0.97 + puffB + 0.010) * Math.sin(0.69), zB = (pB[1] + puffB * 0.9 + 0.012) * Math.cos(0.69) + 0.004;
              torsoSpec.push({ g: box(), c: 0xbac4d6, c2: 0xffffff, p: [s * xB, 1.70, zB], r: [0.06, s * 0.40, -s * 0.04], s: [0.048, 0.015, 0.014] });
            });
            T.push({ g: bpChestStrapGeo("sweater", girl), c: scD, c2: sc });
            const zC = P.at(1.67)[1] + puffB * 0.9 + 0.016;
            torsoSpec.push({ g: box(), c: 0x2f384a, c2: 0x5c6880, p: [0, 1.67, zC], s: [0.046, 0.030, 0.018] });
            torsoSpec.push({ g: box(), c: 0xcbd4e4, c2: 0xffffff, p: [-0.020, 1.67, zC + 0.002], s: [0.014, 0.026, 0.018] });
            torsoSpec.push({ g: box(), c: 0xcbd4e4, c2: 0xffffff, p: [0.020, 1.67, zC + 0.002], s: [0.014, 0.026, 0.018] });
          }
          scarfNeck.forEach((pt) => T.push(pt));
          return T;
        }
        const q = quilt ? 0.022 : 0.010, zipped = st === "puffer" || st === "parka" || st === "vest" || st === "block" || st === "sporty";
        const T = [
          { g: pelvisGeo(), c: mul(pants, 0.8), c2: pants },
          { g: neckGeo(), c: tmp.copy(skin).multiplyScalar(0.9).getHex() },
          { g: torsoGeo(isCape(st) ? "sweater" : st, girl), c: mul(baseJk, 0.86), c2: baseJkL, f: jf }];
        if (zipped) {
          T.push({ g: zipGeo(st, girl), c: baseJkD });
          torsoSpec.push({ g: box(), c: 0xd2dae6, c2: 0xffffff, p: [0, 1.96, P.at(1.96)[1] + q + 0.008], s: [0.026, 0.044, 0.015] });
        }
        if (st === "parka") {
          T.push({ g: ring("fur", 0.168, 0.052, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.99 : 2.02, -0.016], r: [0.2, 0, 0], s: scarf ? 1.16 : 1 });
          T.push({ g: hoodBackGeo(), c: mul(jk, 0.86), c2: jkL, p: [0, 2.01, -0.012] });
          T.push({ g: hoodFurGeo(), c: FLUFF_D, c2: FLUFF, p: [0, 2.01, -0.012] });
        } else if (st === "cape") {
          T.push({ g: capeGeo(girl), c: mul(jk, 0.84), c2: jkL, f: (c, x, y) => { if (y < 1.15) c.copy(trimDiff).multiplyScalar(0.94); } });
          T.push({ g: ring("fur", 0.165, 0.052, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.98 : 2.01, -0.012], r: [0.2, 0, 0], s: scarf ? 1.14 : 1 });
          torsoSpec.push({ g: ball(6, 4), c: 0xdca522, c2: 0xffe478, p: [0, 1.90, P.at(1.90)[1] + 0.020], s: [0.036, 0.024, 0.018] });
        } else if (st === "star_cloak") {
          T.push({ g: capeGeo(girl), c: 0x1b3a84, c2: 0x2e58b8, f: (c, x, y) => { if (y < 1.165) c.set(0xe6b422); } });
          T.push({ g: ring("fur", 0.165, 0.050, 0.9, 0.16, 12, 5), c: 0xdde8f8, c2: 0xffffff, p: [0, scarf ? 1.98 : 2.01, -0.012], r: [0.2, 0, 0], s: scarf ? 1.14 : 1 });
          torsoSpec.push({ g: starGeo(), c: 0xdca522, c2: 0xfff09a, p: [0, 1.89, P.at(1.89)[1] + 0.022], s: 0.038 });
        } else if (st === "aurora_cape") {
          T.push({ g: capeGeo(girl), c: 0x1c7874, c2: 0x5c4ac2, f: (c, x, y, z) => {
            if (y < 1.165) { c.set(0x88fff0); return; }
            const az = Math.atan2(x, z), wv = 0.5 + 0.5 * Math.sin(az * 2.5 + y * 3.4);
            c.set(0x28d6a8).lerp(tmp.set(0x3cb8ff), wv).lerp(new THREE.Color(0x9b68ff), sstep(1.2, 1.9, y) * 0.55);
          } });
          T.push({ g: ring("fur", 0.165, 0.050, 0.9, 0.16, 12, 5), c: 0xd8faf4, c2: 0xffffff, p: [0, scarf ? 1.98 : 2.01, -0.012], r: [0.2, 0, 0], s: scarf ? 1.14 : 1 });
          torsoSpec.push({ g: starGeo(), c: 0x7effe4, c2: 0xffffff, p: [0, 1.89, P.at(1.89)[1] + 0.022], s: 0.040 });
        } else if (st === "hoodie") {
          T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.11) c.copy(cA).multiplyScalar(0.82); else c.copy(cJ).lerp(WHITE, 0.12); } });
          T.push({ g: hoodBackGeo(), c: mul(jk, 0.84), c2: jkL, p: [0, 2.01, -0.012] });
          T.push({ g: box(), c: jkD, c2: jk, p: [0, 1.24, P.at(1.24)[1] + 0.012], s: [0.22, 0.140, 0.030] });
          [-1, 1].forEach((s) => T.push({ g: box(), c: acc, p: [s * 0.038, 1.85, P.at(1.85)[1] + 0.016], r: [-0.08, 0, -s * 0.06], s: [0.013, 0.19, 0.012] }));
        } else if (st === "santa_coat") {
          T.push({ g: ring("fur", 0.168, 0.052, 0.9, 0.22, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.99 : 2.02, -0.016], r: [0.2, 0, 0], s: scarf ? 1.14 : 1 });
          T.push({ g: ring("santaHem", 0.252, 0.032, 1.08, 0.14, 14, 5), c: FLUFF_D, c2: FLUFF, p: [0, 1.03, 0.004], s: [0.99, 1, 0.78] });
          T.push({ g: box(), c: FLUFF_D, c2: FLUFF, p: [0, 1.50, P.at(1.50)[1] + 0.014], s: [0.078, 0.86, 0.028] });
          T.push({ g: ring("santaBelt", 0.230, 0.028, 1.55, 0, 14, 4), c: 0x1a1d24, c2: 0x2f3440, p: [0, 1.41, 0.004], s: [1.01, 1, 0.78] });
          torsoSpec.push({ g: box(), c: 0xd99e18, c2: 0xffe478, p: [0, 1.41, P.at(1.41)[1] + 0.026], s: [0.094, 0.076, 0.022] });
          T.push({ g: box(), c: 0x1a1d24, p: [0, 1.41, P.at(1.41)[1] + 0.032], s: [0.054, 0.038, 0.018] });
        } else if (st === "elf_tunic") {
          for (let i = 0; i < 6; i++) {
            const ph = (i + 0.5) * TAU / 6, px = Math.sin(ph) * 0.165, pz = Math.cos(ph) * 0.145;
            T.push({ g: catEarGeo(), c: 0xb01a28, c2: 0xe83344, p: [px, 1.94, pz], r: [Math.cos(ph) * 1.15, ph, -Math.sin(ph) * 1.15], s: [0.95, 1.05, 0.45] });
            if (i === 0 || i === 5) torsoSpec.push({ g: ball(5, 4), c: 0xe6b422, c2: 0xfff099, p: [px * 1.35, 1.87, pz * 1.35], s: 0.019 });
          }
          const elfHem = G("elfHemSkirt", () => surf(LOD > 1 ? 16 : 28, 4, (u, v, out) => {
            const ph = (u - 0.5) * TAU, pet = Math.pow(Math.abs(Math.sin(ph * 4)), 1.35), pr = P.at(1.10);
            const rScale = lerp(1.01, 1.15, v) + 0.014 * pet * v;
            out.set(Math.sin(ph) * pr[0] * rScale, lerp(1.125, 1.032 - 0.055 * pet, v), Math.cos(ph) * pr[1] * rScale);
          }));
          T.push({ g: elfHem, c: 0xb21a28, c2: 0xe63244 });
          for (let i = 0; i < 8; i++) {
            const ph = (i + 0.5) * TAU / 8, pb = P.at(1.10);
            torsoSpec.push({ g: ball(5, 4), c: 0xdca522, c2: 0xfff099, p: [Math.sin(ph) * pb[0] * 1.16, 0.992, Math.cos(ph) * pb[1] * 1.16], s: 0.017 });
          }
          T.push({ g: ring("elfBelt", 0.230, 0.024, 1.4, 0, 14, 4), c: 0x422614, c2: 0x5c361e, p: [0, 1.41, 0.004], s: [1.01, 1, 0.78] });
          torsoSpec.push({ g: box(), c: 0xdca522, c2: 0xffe478, p: [0, 1.41, P.at(1.41)[1] + 0.024], s: [0.082, 0.068, 0.020] });
          [1.81, 1.66, 1.51].forEach((by) => torsoSpec.push({ g: ball(6, 4), c: 0xe0aa20, c2: 0xfff099, p: [0, by, P.at(by)[1] + 0.016], s: [0.022, 0.022, 0.016] }));
        } else if (st === "gingerbread") {
          T.push({ g: ring("icingCol", 0.154, 0.036, 0.9, 0.16, 12, 4), c: 0xf2e6d5, c2: 0xffffff, p: [0, scarf ? 1.98 : 2.01, -0.008], r: [0.16, 0, 0], s: scarf ? 1.12 : 1 });
          [[1.79, 0xe83348], [1.60, 0x34c472], [1.42, 0xffcf38]].forEach(([by, bc]) => T.push({ g: ball(7, 5), c: bc, c2: tint(bc, 0.28), p: [0, by, P.at(by)[1] + 0.018], s: [0.030, 0.030, 0.022] }));
        } else if (st === "candy_coat") {
          T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.11) c.set(0xc91e30); else c.set(0xf5f9ff); } });
          T.push({ g: box(), c: 0xc91e30, c2: 0xe62e40, p: [0, 1.55, P.at(1.55)[1] + 0.012], s: [0.042, 0.86, 0.020] });
          [1.80, 1.62, 1.44].forEach((by) => T.push({ g: ball(6, 4), c: 0xeaf0fa, c2: 0xffffff, p: [0, by, P.at(by)[1] + 0.020], s: [0.022, 0.022, 0.016] }));
        } else if (st === "snowflake_sweater") {
          T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.11) c.set(0xf2f7ff); else c.copy(trimDiff).multiplyScalar(0.95); } });
          const sy = 1.655, prS = P.at(sy);
          [0, Math.PI / 3, -Math.PI / 3].forEach((rz) => T.push({ g: box(), c: 0xeaf6ff, c2: 0xffffff, p: [0, sy, prS[1] + 0.014], r: [0, 0, rz], s: [0.016, 0.140, 0.014] }));
          T.push({ g: ball(5, 4), c: 0xd4edff, c2: 0xffffff, p: [0, sy, prS[1] + 0.018], s: [0.022, 0.022, 0.014] });
          for (let i = 0; i < 8; i++) {
            const ph = (i + 0.5) * TAU / 8;
            if (Math.abs(Math.sin(ph)) < 0.26 && Math.cos(ph) > 0) continue;
            const ry = Math.atan2(Math.sin(ph) / prS[0], Math.cos(ph) / prS[1]);
            T.push({ g: box(), c: 0xe6f3ff, c2: 0xffffff, p: [prS[0] * Math.sin(ph) * 1.006, sy, prS[1] * Math.cos(ph) * 1.006], r: [0, ry, Math.PI / 4], s: [0.034, 0.034, 0.014] });
          }
        } else if (st === "sweater") {
          T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.11) c.copy(trimDiff).multiplyScalar(0.95); else c.copy(cJ).lerp(WHITE, 0.14); } });
          const dy = 1.652, prD = P.at(dy), tdH = tint(trimDiff.getHex(), 0.28);
          for (let i = 0; i < 8; i++) {
            const ph = (i + 0.5) * TAU / 8, ry = Math.atan2(Math.sin(ph) / prD[0], Math.cos(ph) / prD[1]);
            T.push({ g: box(), c: 0xf0f4fc, c2: 0xffffff, p: [prD[0] * Math.sin(ph) * 1.006, dy, prD[1] * Math.cos(ph) * 1.006], r: [0, ry, Math.PI / 4], s: [0.044, 0.044, 0.014] });
            T.push({ g: box(), c: tdH, c2: 0xffffff, p: [prD[0] * Math.sin(ph) * 1.012, dy, prD[1] * Math.cos(ph) * 1.012], r: [0, ry, Math.PI / 4], s: [0.020, 0.020, 0.012] });
          }
        } else {
          T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.11 || st === "sweater") c.copy(trimDiff).multiplyScalar(st === "sweater" ? 0.95 : 0.8); else c.copy(cJ).lerp(WHITE, 0.14); } });
        }
        if (zipped) [-1, 1].forEach((s) => {
          const y = st === "parka" ? 1.20 : 1.30, p = P.at(y), ph = 0.62, x = p[0] * Math.sin(ph), z = p[1] * Math.cos(ph) + q - 0.002, ry = Math.atan2(Math.sin(ph) / p[0], Math.cos(ph) / p[1]);
          if (st === "parka") { T.push({ g: box(), c: jkL, p: [s * x, y, z], r: [0, s * ry, 0], s: [0.115, 0.085, 0.018] }); torsoSpec.push({ g: ball(7, 5), c: jkD, c2: jkL, p: [s * x * 1.02, y + 0.010, z + 0.010], s: 0.014 }); }
          else T.push({ g: box(), c: jkD, p: [s * x, y, z], r: [0, s * ry, -s * 0.32], s: [0.11, 0.020, 0.018] });
        });
        if (bp) {
          const sc = bpStrapCol(bp, acc), scD = mul(sc, 0.72), strapSt = isCape(st) ? "sweater" : st;
          const puffB = quilt ? 0.019 : 0.006;
          [-1, 1].forEach((s) => {
            T.push({ g: backpackStrapGeo(strapSt, girl, s), c: scD, c2: sc });
            const by = 1.72, pB = P.at(by), ang = 0.69, xB = (pB[0] * 0.97 + puffB + 0.010) * Math.sin(ang), zB = (pB[1] + puffB * 0.9 + 0.012) * Math.cos(ang) + 0.004;
            torsoSpec.push({ g: box(), c: 0xbac4d6, c2: 0xffffff, p: [s * xB, by, zB], r: [0.06, s * ang * 0.6, -s * 0.04], s: [0.048, 0.015, 0.014] });
          });
          T.push({ g: bpChestStrapGeo(strapSt, girl), c: scD, c2: sc });
          const zC = P.at(1.67)[1] + puffB * 0.9 + 0.016;
          torsoSpec.push({ g: box(), c: 0x2f384a, c2: 0x5c6880, p: [0, 1.67, zC], s: [0.046, 0.030, 0.018] });
          torsoSpec.push({ g: box(), c: 0xcbd4e4, c2: 0xffffff, p: [-0.020, 1.67, zC + 0.002], s: [0.014, 0.026, 0.018] });
          torsoSpec.push({ g: box(), c: 0xcbd4e4, c2: 0xffffff, p: [0.020, 1.67, zC + 0.002], s: [0.014, 0.026, 0.018] });
        }
        scarfNeck.forEach((pt) => T.push(pt));
        return T;
      });
      if (this.specTorsoM && this.specTorsoM.userData.key !== torsoKey) {
        this.specTorsoM.geometry.dispose();
        if (!torsoSpec.length) { this.specTorsoM.geometry = new THREE.BufferGeometry(); this.specTorsoM.visible = false; }
        else { this.specTorsoM.geometry = E.merge(torsoSpec); this.specTorsoM.visible = true; }
        this.specTorsoM.userData.key = torsoKey;
      }
      // dynamic scarf tails (secondary motion)
      const scKey = scarf && scarfTails.length ? [L.scarf, acc].join("|") : "none";
      if (this.scarfM.userData.key !== scKey) {
        this.scarfM.geometry.dispose();
        if (scKey === "none") { this.scarfM.geometry = new THREE.BufferGeometry(); this.scarfM.visible = false; }
        else { const g = E.merge(scarfTails); g.translate(0, -(NECK_Y - 0.042), -0.166); this.scarfM.geometry = g; this.scarfM.visible = true; }
        this.scarfM.userData.key = scKey;
      }
      // dynamic backpack (flush against jacket back for zero sky-gap)
      this.sec.backZ = (!sp && isCape(st) ? -0.208 : -0.168) * GP.torsoWidth;
      this.backP.position.z = this.sec.backZ;
      const bpKey = bp ? [bp, acc].join("|") : "none";
      if (this.backM.userData.key !== bpKey) {
        this.backM.geometry.dispose();
        if (this.specBackM) this.specBackM.geometry.dispose();
        if (bpKey === "none") {
          this.backM.geometry = new THREE.BufferGeometry(); this.backM.visible = false;
          if (this.specBackM) { this.specBackM.geometry = new THREE.BufferGeometry(); this.specBackM.visible = false; }
        } else {
          const allBp = ACC.backpack[bp](acc), baseBp = allBp.filter((pt) => !pt.spec), specBp = allBp.filter((pt) => pt.spec);
          if (baseBp.length) { this.backM.geometry = E.merge(baseBp); this.backM.visible = true; }
          else { this.backM.geometry = new THREE.BufferGeometry(); this.backM.visible = false; }
          if (this.specBackM) {
            if (specBp.length) { this.specBackM.geometry = E.merge(specBp); this.specBackM.visible = true; }
            else { this.specBackM.geometry = new THREE.BufferGeometry(); this.specBackM.visible = false; }
          }
        }
        this.backM.userData.key = bpKey;
      }
      // arms: continuous skinned sleeve across shoulder -> elbow (-UA) -> wrist cuff & sculpted mitten + thumb (zero elbow seam, 1 draw call per arm)
      const sleeve = sp ? tmp.set(sp.body) : HOLIDAY_JK[st] != null ? tmp.set(HOLIDAY_JK[st]) : st === "vest" ? cA : st === "cape" ? tmp.copy(cJ).multiplyScalar(0.88) : cJ;
      const cuffHex = holidayCuff(st, cA, cD, trimDiff);
      [-1, 1].forEach((s, i) => {
        const armKey = [sp ? "asuit:" + suit + ":" + sv : [st, jk, acc, mit].join("|"), as.toFixed(3), aw.toFixed(3), s].join("|");
        const catDefaultCuff = suit === "cat" && (sv === "default" || sv === "white");
        const mkThumb = (c, c2) => ({ g: ball(9, 7), c, c2, p: [-s * 0.056, -ARM + 0.034, 0.048], r: [-0.44, 0, -s * 0.36], s: [0.035, 0.058, 0.034] });
        set([this.armM[i]], armKey, () => skinLimbGeo(sp ? (suit === "reindeer" ? [
          { g: armSkinnedTubeGeo("sweater"), f: (c, x, y) => { if (y < -UA - 0.321) c.set(sp.belly).lerp(tmp.set(sp.belly2), 0.5); else c.set(sp.body).lerp(tmp.set(sp.body2), sstep(-UA - 0.32, 0.08, y) * 0.75); } },
          { g: ball(7, 5), c: sp.belly, c2: sp.belly2, p: [0, -UA - 0.345, 0], s: [0.090, 0.042, 0.086] },
          { g: ball(6, 4), c: mul(sp.paw, 0.70), c2: sp.paw2, p: [-s * 0.034, -ARM + 0.002, 0.006], r: [0, 0, s * 0.09], s: [0.044, 0.118, 0.072] },
          { g: ball(6, 4), c: mul(sp.paw, 0.72), c2: sp.paw2, p: [s * 0.034, -ARM + 0.002, 0.006], r: [0, 0, -s * 0.09], s: [0.044, 0.118, 0.072] },
          { g: ball(8, 6), c: mul(sp.paw, 0.84), c2: sp.paw2, p: [-s * 0.054, -ARM + 0.034, 0.046], r: [-0.42, 0, -s * 0.36], s: [0.034, 0.056, 0.033] }
        ] : suit === "cat" ? [
          { g: armSkinnedTubeGeo("sweater"), f: (c, x, y, z) => { if (y < -UA - 0.321) c.set(catDefaultCuff ? 0xf2a8bc : sp.belly).lerp(tmp.set(catDefaultCuff ? 0xffd0de : sp.belly2), 0.5); else { c.set(sp.body).lerp(tmp.set(sp.body2), sstep(-UA - 0.32, 0.08, y) * 0.75); suitPatApply(sp, c, x, y, z, "limb"); } } },
          { g: ball(10, 7), c: mul(sp.paw, 0.86), c2: sp.paw2, p: [0, -ARM + 0.005, 0.004], s: [0.086, 0.120, 0.074] },
          { g: ball(7, 5), c: catDefaultCuff ? 0xf498b2 : sp.accent, c2: catDefaultCuff ? 0xffc6d6 : sp.belly2, p: [0, -ARM + 0.006, 0.064], s: [0.042, 0.052, 0.022] },
          mkThumb(mul(sp.paw, 0.92), sp.paw2)
        ] : [
          { g: armSkinnedTubeGeo("sweater"), f: (c, x, y, z) => { if (y < -UA - 0.321) c.set(sp.belly).lerp(tmp.set(sp.belly2), 0.5); else { c.set(sp.body).lerp(tmp.set(sp.body2), sstep(-UA - 0.32, 0.08, y) * 0.75); suitPatApply(sp, c, x, y, z, "limb"); } } },
          { g: ball(10, 7), c: mul(sp.paw, 0.84), c2: sp.paw2, p: [0, -ARM + 0.005, 0.004], s: [0.086, 0.120, 0.074] },
          mkThumb(mul(sp.paw, 0.92), sp.paw2)
        ]) : [
          { g: armSkinnedTubeGeo(st), f: (c, x, y, z) => {
            if (y < -UA - 0.321) { c.set(cuffHex).multiplyScalar(st === "vest" ? 0.72 : 0.95); return; }
            if (st === "candy_coat") { c.set(Math.sin(y * 14 + Math.atan2(x, z) * 2) > 0 ? 0xd92234 : 0xf7fbff); return; }
            c.copy(sleeve).multiplyScalar((0.81 + 0.18 * sstep(-UA - 0.32, 0.08, y)) * (0.97 + 0.03 * Math.cos(x * 36 + y * 46)));
            if (st === "puffer") { seam(c, y, [-0.165, -UA - 0.18], 0.035); c.multiplyScalar(0.98 + 0.04 * (1 - Math.abs(Math.sin(y * 24)))); }
            else if (st === "block" && y > -0.15) c.copy(cA).multiplyScalar(0.95 + 0.1 * sstep(-0.15, 0.1, y));
            else if (st === "sporty" && y < -0.12 && y > -0.20) c.copy(cA);
          } },
          { g: ball(10, 7), c: mul(mit, 0.82), c2: tint(mit, 0.14), p: [0, -ARM + 0.005, 0.004], s: [0.086, 0.120, 0.074] },
          mkThumb(mul(mit, 0.90), tint(mit, 0.26))
        ], UA, 0.11, aw, as, aw));
        if (this.armM[i] && this.armM[i].skeleton) this.armM[i].skeleton.boneInverses[1].makeTranslation(0, this._ua, 0);
      });
      this.arms.forEach((a, i) => { a.position.set((i ? 1 : -1) * (P.sh - 0.042) * GP.torsoWidth, this._shY - 0.022 * GP.torsoScale, 0); });
      // head (skin + ears) + hair + hat/animal hood + face items (with dynamic tail/pom-pom & shader-matched layers at LOD 0/1)
      const headKey = [L.type, L.chin, L.skin, hair, L.hairStyle, L.brows, L.eyeStyle, L.hat, suit, sv, L.faceItem, acc, L.jacket, suit ? 1 : hairLen(L.hairStyle, L.grade, L.backpack !== "none")].join("|");
      if (this.headM.userData.key !== headKey) {
        const sec = splitHead ? { tail: [], pom: [], hair: [], hat: [], spec: [], googly: [] } : null, hg = this.buildHead(sec);
        this.headM.geometry.dispose(); this.headM.geometry = hg; this.headM.userData.key = headKey;
        const setLayer = (m, parts, uvVal) => {
          if (!m) return;
          m.geometry.dispose();
          if (!parts || !parts.length) { m.geometry = new THREE.BufferGeometry(); m.visible = false; return; }
          const sg = E.merge(parts), suv = sg.attributes.uv;
          if (uvVal != null && suv) for (let i = 0; i < suv.count; i++) suv.setXY(i, uvVal, 0.5);
          m.geometry = sg; m.visible = true;
        };
        const setSec = (m, pGrp, parts, piv) => {
          m.geometry.dispose();
          if (!parts.length) { m.geometry = new THREE.BufferGeometry(); m.visible = false; return; }
          const sg = E.merge(parts), suv = sg.attributes.uv;
          for (let i = 0; i < suv.count; i++) suv.setXY(i, 0.75, 0.5);
          sg.translate(-piv[0], -piv[1], -piv[2]); pGrp.position.set(piv[0], piv[1], piv[2]);
          m.geometry = sg; m.visible = true;
        };
        if (sec) {
          setLayer(this.hairM, sec.hair, 0.75);
          if (this.hatM && this.M.plush && this.M.kid) this.hatM.material = suit ? this.M.plush : this.M.kid;
          setLayer(this.hatM, sec.hat, 0.75);
          setLayer(this.specHeadM, sec.spec, 0.75);
          setLayer(this.googlyM, sec.googly, 0.75);
        }
        const low = !!FULL_HATS[L.hat];
        const tp = L.hairStyle === "halfup" ? (low ? [0.006, -0.068 * HSCL, -0.238 * HSCL] : [0.006, 0.162 * HSCL, -0.208 * HSCL]) : (low ? [0.007, -0.100 * HSCL, -0.248 * HSCL] : [0.007, 0.205 * HSCL, -0.228 * HSCL]);
        setSec(this.tailM, this.tailP, sec ? sec.tail : [], tp);
        const top = HRY * 1.155 + 0.042;
        setSec(this.pomM, this.pomP, sec ? sec.pom : [], [0, top * Math.cos(BEANIE_TILT) - 0.028, top * Math.sin(BEANIE_TILT)]);
      }
      const fg = faceGeo(girl, L.chin);
      if (this.faceM.geometry !== fg) this.faceM.geometry = fg;
      this.skinGlow();
    }
    /** The head as one merged geometry: skin (+ warm SSS + ears), hair, hat (or animal hood), 3D face items. A hat/hood presses the hair down. */
    buildHead(secOut) {
      const L = this.look, girl = L.type === "girl", chin = L.chin || "round", suit = L.suit && L.suit !== "none" ? L.suit : "";
      const skin = skinTone(L.skin), hair = LOOK.hairColors[L.hair], acc = LOOK.shirts[L.shirt], jkc = LOOK.jackets[L.jacket], tmp = new THREE.Color(), warmC = new THREE.Color(), shC = new THREE.Color();
      let nSkin = 0, nHair = 0;
      const sssWarm = skin.clone().lerp(new THREE.Color(0xf57e72), 0.40);
      const skinShade = (c, x, y, z) => {
        const len = Math.hypot(x, y, z) || 1, nx = x / len, ny = y / len, nz = z / len;
        const az = Math.atan2(nx, nz), aaz = Math.abs(az), el = Math.asin(U.clamp(ny, -1, 1));
        const cheekSSS = Math.exp(-Math.pow(el + 0.24, 2) / 0.055) * Math.exp(-Math.pow(aaz - 0.62, 2) / 0.18);
        const noseSSS = Math.exp(-Math.pow(el + 0.17, 2) / 0.018) * Math.exp(-az * az / 0.045);
        const earSSS = Math.exp(-Math.pow(aaz - 1.42, 2) / 0.16) * Math.exp(-Math.pow(el + 0.04, 2) / 0.12);
        const sss = Math.min(1, cheekSSS * (girl ? 0.88 : 0.62) + noseSSS * 0.68 + earSSS * 0.72);
        if (sss > 0.005) { warmC.copy(sssWarm); c.lerp(warmC, sss * 0.28); }
        const eyeAo = Math.exp(-Math.pow(el - 0.02, 2) / 0.024) * Math.exp(-Math.pow(aaz - 0.40, 2) / 0.045);
        const browAo = Math.exp(-Math.pow(el - 0.10, 2) / 0.012) * Math.exp(-az * az / 0.25);
        const noseAo = Math.exp(-Math.pow(el + 0.28, 2) / 0.008) * Math.exp(-az * az / 0.032);
        const jawAo = sstep(-0.42, -0.92, ny) * (0.65 + 0.35 * (1 - Math.max(0, nz)));
        const ao = U.clamp(eyeAo * 0.12 + browAo * 0.08 + noseAo * 0.11 + jawAo * 0.18, 0, 0.28);
        if (ao > 0.005) {
          shC.copy(c).multiplyScalar(0.84);
          shC.r = Math.min(1, shC.r * 1.03); shC.b *= 0.96;
          c.lerp(shC, ao);
        }
      };
      const hg = headGeo(girl, chin), Hd = [{ g: hg, c: skin.getHex(), f: skinShade }];
      const hairList = [], hatList = [], specList = [], googlyList = [];
      {
        const ears = LOD < 2 && !suit && HS[L.hairStyle].e[3] < 1.88 && L.hat !== "ushanka";
        let earVerts = 0;
        if (ears) [-1, 1].forEach((s) => {
          const ep = headPt(dir(new V3(), 1.66, s * 1.66), girl, false, chin), eg = earGeo(s);
          earVerts += eg.attributes.position.count;
          Hd.push({ g: eg, c: skin.getHex(), p: [ep.x * 1.01, -0.026, -0.024], r: [0.04, s * 0.38, -s * 0.06], s: [0.030, 0.062, 0.040] });
        });
        nSkin = hg.attributes.position.count + earVerts; nHair = nSkin;
        const pale = (h) => { const q = tmp.set(h); return Math.max(q.r, q.g, q.b) > 0.8 && Math.min(q.r, q.g, q.b) > 0.62; }, tie = !pale(acc) ? acc : !pale(jkc) ? jkc : 0xe8507a;
        const hf = hairColor(hair, (L.hairStyle === "buzz" || L.hairStyle === "cornrows") ? skin : null, L.hairStyle === "buzz" ? 0.14 : L.hairStyle === "cornrows" ? 0.22 : 0.3);
        const fitHairPos = (pos, start, end) => {
          const v = new V3(), lim2 = 1.16;
          if (suit) {
            for (let i = start; i < end; i++) {
              v.fromBufferAttribute(pos, i); const l = Math.hypot(v.x / HRX, v.y / HRY, v.z / HRZ) || 1;
              const psi = Math.acos(U.clamp((v.z / HRZ) / l, -1, 1)), alpha = Math.atan2(v.x / HRX, v.y / HRY), ca = Math.cos(alpha);
              const psi0 = 0.77 - 0.13 * ca - 0.02 * ca * ca;
              if (psi > psi0 - 0.06 && l > 0.99) v.multiplyScalar(lerp(1, 0.985 / l, sstep(psi0 - 0.08, psi0 + 0.02, psi)));
              pos.setXYZ(i, v.x, v.y, v.z);
            }
          } else if (FULL_HATS[L.hat]) for (let i = start; i < end; i++) {
            v.fromBufferAttribute(pos, i); const l = Math.hypot(v.x / HRX, v.y / HRY, v.z / HRZ);
            if (FULL_HATS[L.hat]) {
              const tilt = (L.hat === "beanie" || L.hat === "beanie_muffs") ? BEANIE_TILT : L.hat === "bear" ? -0.36 : L.hat === "elf" ? -0.22 : L.hat === "wizard" ? -0.24 : L.hat === "santa" ? -0.29 : -0.36;
              const ay = Math.cos(tilt), az = Math.sin(tilt), h0 = L.hat === "ushanka" ? -0.01 : (L.hat === "wizard" || L.hat === "santa" || L.hat === "elf") ? 0.03 : 0.015;
              const lim = LOD > 1 ? 0.84 : L.hat === "ushanka" ? 1.02 : 1.045;
              const h = v.y * ay + v.z * az;
              if (h > h0 && l > lim) v.multiplyScalar(lerp(1, lim / l, sstep(h0, h0 + 0.045, h)));
              else if (v.y > -0.045 && l > lim2) v.multiplyScalar((lim2 + (l - lim2) * 0.35) / l);
              if (L.hat === "ushanka" && v.y < 0.042 * HSCL && v.z < 0.095 * HSCL && Math.abs(v.x) > 0.235 * HSCL) v.x = Math.sign(v.x) * 0.235 * HSCL;
              if (L.hat === "beanie_muffs" && Math.hypot(v.y + 0.042, v.z + 0.014) < 0.120 && Math.abs(v.x) > 0.258 * HSCL) v.x = Math.sign(v.x) * 0.258 * HSCL;
            }
            pos.setXYZ(i, v.x, v.y, v.z);
          }
        };
        const worn = [], twinParts = [], looseParts = [];      // the hair a hat rests on, puffs or buns it goes round, and hair that hangs out below a cap unpressed
        hairParts(L.hairStyle, girl, L.hat, chin, suit, hairLen(L.hairStyle, L.grade, !suit && L.backpack !== "none")).forEach((pt) => {
          const item = pt.acc ? Object.assign({ c: mul(tie, 0.74), c2: tie }, pt) : Object.assign({ f: hf(pt.o || pt.p) }, pt);
          if (pt.q) item.m = new THREE.Matrix4().compose(new V3(pt.p[0], pt.p[1], pt.p[2]), pt.q, new V3(pt.s, pt.s, pt.s));
          if (secOut && pt.sec === "tail") secOut.tail.push(item);
          else (pt.loose ? looseParts : pt.vol || pt.sec === "tail" ? twinParts : worn).push(item);
        });
        const hairG = E.merge(worn), hairPos = hairG.attributes.position, twinG = twinParts.length ? E.merge(twinParts) : null, looseG = looseParts.length ? E.merge(looseParts) : null, slab = LOD > 1 ? 0.10 : LOD ? 0.06 : 0.042;
        fitHairPos(hairPos, 0, hairPos.count); if (twinG) fitHairPos(twinG.attributes.position, 0, twinG.attributes.position.count);
        let hatFit = null, lift = 0;
        if (!suit && BAND_HATS[L.hat]) {
          if (L.hat === "earmuffs") for (let i = 0; i < hairPos.count; i++) {   // hair under the pads is pressed in
            const d = Math.hypot(hairPos.getY(i) + 0.030, hairPos.getZ(i) + 0.014), x = hairPos.getX(i); if (d < 0.135 && Math.abs(x) > 0.300) hairPos.setX(i, Math.sign(x) * (0.300 + (Math.abs(x) - 0.300) * 0.35 * sstep(0.10, 0.135, d) + 0.02 * sstep(0, 0.1, Math.abs(x) - 0.300)));
          }
          hatFit = loopFit([[hairPos, 1], [hg.attributes.position, 1.03]], bandLean(L.hat, L.hairStyle), BAND_Y, BAND_Z, slab, false, 0.017); hatFit.out = EAR_OUT[L.hairStyle] || 0;
        } else if (!suit && PERCH_HATS[L.hat]) lift = perch(hairPos, L.hat, L.hairStyle);
        else if (!suit && L.hat === "halo") {
          let y = 0; [hairG, twinG].forEach((g) => { if (g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i)); } });
          lift = Math.max(0, y + 0.075 - 0.438 * HSCL);
        }
        [hairG, twinG, looseG].forEach((g) => { if (!g) return; if (secOut) hairList.push({ g }); else { nHair += g.attributes.position.count; Hd.push({ g }); } });
        const routeAcc = (pt) => {
          if (!secOut) { Hd.push(pt); return; }
          if (pt.googly) googlyList.push(pt);
          else if (pt.spec) specList.push(pt);
          else hatList.push(pt);
        };
        if (suit) {
          suitHeadParts(suit, girl, chin, L.suitVariant).forEach(routeAcc);
        } else if (L.hat !== "none") {
          let hatParts = ACC.hat[L.hat](acc, jkc, hatFit);
          if (lift) hatParts = placed(hatParts, L.hat === "halo" ? [0, lift, 0] : [0, lift * Math.cos(-0.14), lift * Math.sin(-0.14)], [0, 0, 0]);
          hatParts.forEach((pt) => {
            if (secOut && pt.sec === "pom") secOut.pom.push(pt);
            else routeAcc(pt);
          });
        }
        let strap = null;
        if (L.faceItem === "goggles" && !suit) {      // the strap goes round whatever is on the head there: hair, or the hat
          const over = [[hairPos, 1], [hg.attributes.position, 1.03]], low = FULL_HATS[L.hat]; if (low && !{ wizard: 1, elf: 1 }[L.hat]) over.push([E.merge(ACC.hat[L.hat](acc, jkc, hatFit).filter((pt) => pt.sec !== "pom")).attributes.position, 1]);
          strap = loopFit(over, Math.PI / 2 - (low ? 0.28 : 0.30), low ? 0.070 : 0.056, -0.010, slab * 0.7, true, 0.004);
        }
        faceItemParts(L.faceItem, hair, L.hat, suit, strap).forEach(routeAcc);
        if (secOut) {
          const hcC = new THREE.Color(hair), hLum = 0.299 * hcC.r + 0.587 * hcC.g + 0.114 * hcC.b;
          const skLum = 0.299 * skin.r + 0.587 * skin.g + 0.114 * skin.b;
          const bcCol = hcC.clone().multiplyScalar(hLum > 0.45 ? 0.50 : skLum < 0.28 ? 0.52 : 0.64);
          if (skLum < 0.28 && hLum < 0.22) bcCol.lerp(new THREE.Color(0x140d10), 0.35);
          const bcHex = bcCol.getHex(), bcHi = bcCol.clone().lerp(WHITE, 0.18).getHex();
          [-1, 1].forEach((s) => routeAcc({ g: brow3dGeo(L.brows, girl, chin, s, L.eyeStyle === "wink" && s > 0), c: bcHex, c2: bcHi }));
        }
        if (secOut) {
          if (hairList.length) {
            secOut.hair.push({ g: hairList.length > 1 ? E.merge(hairList) : hairG });
          }
          secOut.hat = hatList;
          secOut.spec = specList;
          secOut.googly = googlyList;
          const g = E.merge(Hd), uv = g.attributes.uv;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.25, 0.5);
          return g;
        }
        const g = E.merge(Hd);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, i < nSkin ? 0.25 : 0.75, 0.5);
        return g;
      }
    }
    /* ---------- The far kid ({lod:2}) ----------
       Everything the look shows in ONE vertex-colored mesh of ~800 triangles. */
    colorize2() {
      const L = this.look, girl = L.type === "girl", suit = L.suit && L.suit !== "none" ? L.suit : "", sv = L.suitVariant || "default", sp = suit ? getSuitSpec(suit, sv) : null;
      const st = sp ? "sweater" : L.jacketStyle, P = torsoProf(st, girl), cape = !sp && isCape(st), slim = !sp && (st === "vest" || cape), scarf = L.scarf !== "none" && !this.anchors.neck.children.length;
      const bp = L.backpack !== "none" && !this.anchors.back.children.length ? L.backpack : "";
      const GP = this._gradeP || gradeProfile(L.grade);
      const key = JSON.stringify(L) + scarf + bp; if (this.far && this.far.key === key) return;
      const skin = skinTone(L.skin), acc = LOOK.shirts[L.shirt], jk = LOOK.jackets[L.jacket], pants = LOOK.pants[L.pants], boot = LOOK.boots[L.boots], mit = LOOK.mittens[L.mittens];
      const baseJk = HOLIDAY_JK[st] != null ? HOLIDAY_JK[st] : jk;
      const cJ = new THREE.Color(jk), cA = new THREE.Color(acc), cD = new THREE.Color(mul(jk, 0.72)), cP = new THREE.Color(pants), cB = new THREE.Color(boot), cF = new THREE.Color(FLUFF), cM = new THREE.Color(mit);
      const sleeve = HOLIDAY_JK[st] != null ? new THREE.Color(HOLIDAY_JK[st]) : st === "vest" ? cA : cJ;
      const trimDiff = acc === jk ? cD : cA;
      let T;
      if (sp) {
        const tPat2 = sp.pat ? (c, x, y, z) => suitPatApply(sp, c, x, y, z, "torso") : undefined;
        T = [
          { g: pelvis2Geo(), c: mul(sp.body, 0.9), c2: sp.body, f: sp.pat && sp.pat !== "panda" ? tPat2 : undefined },
          { g: neck2Geo(), c: skin.clone().multiplyScalar(0.9).getHex() },
          { g: torso2Geo("sweater", girl), c: sp.body, c2: sp.body2, f: tPat2 }
        ];
        suitTorsoParts(suit, girl, scarf, sv).forEach((pt) => T.push(pt));
      } else {
        T = [{ g: pelvis2Geo(), c: mul(pants, 0.8), c2: pants }, { g: neck2Geo(), c: skin.clone().multiplyScalar(0.9).getHex() },
          { g: torso2Geo(cape ? "sweater" : st, girl), c: mul(baseJk, 0.86), c2: tint(baseJk, 0.14), f: (c, x, y, z) => {
            if (st === "santa_coat") { if (y < 1.11) c.copy(cF); else if (y > 1.37 && y < 1.45) c.set(0x1c1f28); }
            else if (st === "elf_tunic") { if (y < 1.09) c.set(0xb81c2c); else if (y > 1.90) c.set(0xb81c2c); else if (y > 1.37 && y < 1.45) c.set(0x422614); }
            else if (st === "gingerbread") { if (y < 1.13 || y > 1.90) c.set(0xfaf3e8); }
            else if (st === "candy_coat") { c.set(y < 1.128 ? 0xc41c2c : Math.sin(Math.atan2(x, z) * 3 + y * 8) > 0 ? 0xd92234 : 0xf7fbff); }
            else if (st === "snowflake_sweater") { if (y < 1.138 || (y > 1.71 && y < 1.83)) c.set(0xf5f9ff); }
            else if (st === "star_cloak") { c.set(0x1b3370); }
            else if (st === "aurora_cape") { c.set(0x164a5e); }
            else if (y > 2.00 && st !== "parka") c.copy(trimDiff).multiplyScalar(0.85);
            else if (st === "block") { if (y > 1.66) c.copy(cA).multiplyScalar(0.9 + 0.3 * (y - 1.66)); else if (y < 1.126) c.copy(cD); }
            else if (st === "sporty") { if (y < 1.70 && y > 1.58) c.copy(cA); else if (y < 1.126) c.copy(cD); }
            else if (st === "sweater") { if (y > 1.54 && y < 1.77) c.copy(trimDiff); else if (y < 1.138) c.copy(trimDiff).multiplyScalar(0.88); }
            else if (st === "cape") c.copy(trimDiff).multiplyScalar(0.88);
            else if (st !== "parka" && y < 1.12) c.copy(cD);
          } }];
        if (st === "parka") {
          T.push({ g: ring("fur", 0.168, 0.052, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.99 : 2.02, -0.016], r: [0.2, 0, 0], s: scarf ? 1.16 : 1 });
          T.push({ g: hoodBackGeo(), c: mul(jk, 0.84), c2: jk, p: [0, 2.01, -0.012] });
          T.push({ g: hoodFurGeo(), c: FLUFF_D, c2: FLUFF, p: [0, 2.01, -0.012] });
        } else if (st === "cape") {
          T.push({ g: capeGeo(girl), c: mul(jk, 0.84), c2: tint(jk, 0.12), f: (c, x, y) => { if (y < 1.15) c.copy(trimDiff); } });
        } else if (st === "star_cloak") {
          T.push({ g: capeGeo(girl), c: 0x1b3a84, c2: 0x2e58b8, f: (c, x, y) => { if (y < 1.165) c.set(0xe6b422); } });
        } else if (st === "aurora_cape") {
          T.push({ g: capeGeo(girl), c: 0x28d6a8, c2: 0x8d68ff, f: (c, x, y) => { if (y < 1.165) c.set(0x88fff0); } });
        } else if (st === "santa_coat") {
          T.push({ g: ring("fur", 0.168, 0.052, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.99 : 2.02, -0.016], r: [0.2, 0, 0], s: scarf ? 1.14 : 1 });
        } else if (st === "hoodie") {
          T.push({ g: hoodBackGeo(), c: mul(jk, 0.82), c2: jk, p: [0, 2.01, -0.012] });
        }
      }
      if (scarf) ACC.scarf[L.scarf](acc).forEach((pt) => { const p = pt.p.slice(); p[1] += NECK_Y; T.push(Object.assign({}, pt, { p })); });
      if (bp) {
        const bz = cape ? -0.28 : -0.24;
        if (bp === "wings") {
          [-1, 1].forEach((s) => T.push({ g: box(), c: 0x62cbff, c2: 0xf4fbff, p: [s * 0.19, 1.60, bz], r: [0.1, s * 0.2, -s * 0.45], s: [0.28, 0.20, 0.035] }));
        } else if (bp === "candycane") {
          T.push({ g: box(), c: 0xd91c2c, c2: 0xfafcff, p: [0, 1.60, bz], r: [0, 0, -0.34], s: [0.085, 0.38, 0.085] });
        } else if (bp === "xmastree") {
          T.push({ g: G("rCone", () => new THREE.ConeGeometry(1, 1, 10)), c: 0x167236, c2: 0x2ec05c, p: [0, 1.58, bz], s: [0.17, 0.37, 0.15] });
        } else {
          const bCol = BP_STRAP[bp] != null ? (bp === "rocket" ? 0xdde5f2 : bp === "sleighbell" ? 0xd99e18 : bp === "snowglobe" ? 0x76cfff : bp === "galaxy_pack" ? 0x463496 : BP_STRAP[bp]) : acc;
          T.push({ g: box(), c: bCol, c2: tint(bCol, 0.16), p: [0, 1.58, bz], s: [0.25, 0.28, 0.135] });
        }
      }
      const eye = LOOK.eyeColors[L.eyes], Hd = [{ g: this.buildHead() }];
      [-1, 1].forEach((s) => Hd.push(Object.assign(onHead(dotGeo(), s * 0.30, 1.54, 1.0, [0.030, 1, 0.042]), { c: new THREE.Color(INK).lerp(new THREE.Color(eye), 0.12).getHex() })));
      Hd.push(Object.assign(onHead(dotGeo(true), 0, 1.88, 0.99, [0.058, 1, 0.038]), { c: 0x5a2436 }));
      const thigh = [{ g: thigh2Geo(), c: sp ? sp.body : mul(pants, 0.89), c2: sp ? sp.body2 : pants, f: sp && sp.pat ? (c, x, y, z) => suitPatApply(sp, c, x, y, z, "limb") : undefined }];
      const shin = sp ? [
        { g: shin2Geo(), f: (c, x, y, z) => { if (y > -0.35) { c.set(sp.body); suitPatApply(sp, c, x, y - TH, z, "limb"); } else if (y > -0.432) c.set(sp.belly); else c.set(sp.paw).multiplyScalar(0.92); } },
        { g: box(), c: mul(sp.paw, 0.55), c2: sp.paw2, p: [0, -0.543, 0.065], s: [0.190, 0.094, 0.30] }
      ] : [
        { g: shin2Geo(), f: (c, x, y) => { if (y > -0.35) c.copy(cP).multiplyScalar(0.79 + 0.10 * sstep(-0.35, -0.05, y)); else if (y > -0.432) c.copy(cF).multiplyScalar(0.94); else c.copy(cB).multiplyScalar(0.92); } },
        { g: box(), c: mul(boot, 0.45), c2: tint(boot, 0.1), p: [0, -0.543, 0.065], s: [0.190, 0.094, 0.30] }];
      const upper = [{ g: upper2Geo(slim), f: sp ? (c, x, y, z) => { c.set(sp.body).lerp(new THREE.Color(sp.body2), sstep(-0.48, 0.08, y) * 0.7); suitPatApply(sp, c, x, y, z, "limb"); } : (c, x, y) => { c.copy(st === "block" && y > -0.15 ? cA : sleeve).multiplyScalar(0.86 + 0.14 * sstep(-0.48, 0.08, y)); } }];
      const fore = [{ g: fore2Geo(slim), f: sp ? (c, x, y, z) => { if (y < -0.32) c.set(sp.paw).multiplyScalar(y < -0.44 ? 0.85 : 1); else { c.set(sp.body); suitPatApply(sp, c, x, y - UA, z, "limb"); } } : (c, x, y) => { if (y < -0.32) c.copy(cM).multiplyScalar(y < -0.44 ? 0.82 : 1); else c.copy(sleeve).multiplyScalar(0.81 + 0.055 * sstep(-0.32, 0.04, y)); } }];
      const groups = [T, Hd, thigh, thigh, shin, shin, upper, upper, fore, fore], rng = []; let n = 0;
      groups.forEach((list) => { rng.push(n); list.forEach((pt) => { n += pt.g.attributes.position.count; }); rng.push(n); });
      const g = E.merge([].concat.apply([], groups));
      // Apply grade proportion scaling into far-LOD rest vertices per bone segment (head scales via this.head)
      const pa = g.attributes.position, na = g.attributes.normal, pArr = pa.array, nArr = na.array;
      const bScale = [
        [GP.torsoWidth, GP.torsoScale, GP.torsoWidth, HIP * (GP.legScale - GP.torsoScale)],
        null,
        [GP.limbWidth, GP.legScale, GP.limbWidth, 0], [GP.limbWidth, GP.legScale, GP.limbWidth, 0],
        [GP.limbWidth, GP.legScale, GP.limbWidth, 0], [GP.limbWidth, GP.legScale, GP.limbWidth, 0],
        [GP.armWidth, GP.armScale, GP.armWidth, 0], [GP.armWidth, GP.armScale, GP.armWidth, 0],
        [GP.armWidth, GP.armScale, GP.armWidth, 0], [GP.armWidth, GP.armScale, GP.armWidth, 0]
      ];
      for (let b = 0; b < bScale.length; b++) {
        const sc = bScale[b]; if (!sc) continue;
        const [sx, sy, sz, dy] = sc, i1 = rng[b * 2 + 1] * 3;
        for (let i = rng[b * 2] * 3; i < i1; i += 3) {
          pArr[i] *= sx; pArr[i + 1] = pArr[i + 1] * sy + dy; pArr[i + 2] *= sz;
          const nx = nArr[i] / sx, ny = nArr[i + 1] / sy, nz = nArr[i + 2] / sz, nl = Math.hypot(nx, ny, nz) || 1;
          nArr[i] = nx / nl; nArr[i + 1] = ny / nl; nArr[i + 2] = nz / nl;
        }
      }
      g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      g.boundingSphere = new THREE.Sphere(new V3(0, 1.55 * GP.stature, 0), 2.3 * GP.stature);
      this.farM.geometry.dispose(); this.farM.geometry = g;
      this.arms.forEach((a, i) => { a.position.set((i ? 1 : -1) * (P.sh - 0.042) * GP.torsoWidth, this._shY - 0.022 * GP.torsoScale, 0); });
      this.far = { key, geo: g, rng, P: g.attributes.position.array.slice(), N: g.attributes.normal.array.slice(), inv: new THREE.Matrix4(), m: new THREE.Matrix4(),
        bones: [this.torso, this.head, this.thighP[0], this.thighP[1], this.kneeP[0], this.kneeP[1], this.upperP[0], this.upperP[1], this.elbowP[0], this.elbowP[1]] };
      this.root.updateMatrixWorld(true);
    }
    /** Far kid: move every vertex with its joint. Runs by itself once a frame, when the scene updates the rig. */
    skin() {
      const F = this.far; if (!F || !this.root.visible) return;
      const inv = F.inv.copy(this.body.matrixWorld).invert(), pa = F.geo.attributes.position, na = F.geo.attributes.normal, p = pa.array, q = na.array, P = F.P, N = F.N;
      for (let b = 0; b < F.bones.length; b++) {
        const e = F.m.multiplyMatrices(inv, F.bones[b].matrixWorld).elements, i1 = F.rng[b * 2 + 1] * 3;
        for (let i = F.rng[b * 2] * 3; i < i1; i += 3) {
          const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], c = N[i + 1], d = N[i + 2];
          p[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          q[i] = e[0] * a + e[4] * c + e[8] * d; q[i + 1] = e[1] * a + e[5] * c + e[9] * d; q[i + 2] = e[2] * a + e[6] * c + e[10] * d;
        }
      }
      pa.needsUpdate = na.needsUpdate = true;
    }
    /** Plain tier: skin glows a little (less for light skin, so it never bleaches). Shader tier: no glow. */
    skinGlow() {
      this._fx = E.fx; if (!this.M.head) return;
      const c = skinTone(this.look.skin), e = E.fx ? 0 : 0.36 - 0.24 * Math.max(c.r, c.g, c.b);
      this.M.head.emissive.copy(c).multiplyScalar(e);
      this.M.face.emissive.setScalar(e);
    }
    buildHair() { this.colorize(); }
    redrawFace() { if (!this.faceCv) return; const g = this.faceCv.getContext("2d"), s = this.faceS; g.setTransform(s, 0, 0, s, 0, 0); drawFace(g, this.look, { blink: this.blink, expr: this.expr, joy: this.joy, far: !!this.lod, brows3d: !this.lod }); this.faceTex.needsUpdate = true; }
    /** Scale stature and proportions for grade 1..5 while keeping boot soles pinned at y=0. */
    setGrade(g) {
      const gr = clampGrade(g), prevLs = this._ls, prevLw = this._lw, prevAs = this._as, prevAw = (this._gradeP && this._gradeP.armWidth) || 1;
      this.look.grade = gr;
      const P = this._gradeP = gradeProfile(gr);
      const ls = P.legScale, lw = P.limbWidth, ts = P.torsoScale, tw = P.torsoWidth, as = P.armScale, aw = P.armWidth, hs = P.headScale, hx = hs * P.headRoundness;
      this._th = TH * ls; this._sh = SHIN * ls; this._hip = HIP * ls;
      this._ua = UA * as; this._fa = FA * as; this._arm = this._ua + this._fa;
      this._armUp = 2.6 - 1.7 * Math.max(0, 0.75 - as);   // short arms go up wider, past the ears and what is worn on them
      this._shY = P.shY; this._neckY = P.neckY; this._headY = P.headY; this._hs = hs; this._as = as; this._ls = ls; this._lw = lw;
      this.headY = this._headY;
      const girl = this.look.type === "girl", suit = this.look.suit && this.look.suit !== "none" ? this.look.suit : "";
      const prof = torsoProf(suit ? "sweater" : this.look.jacketStyle, girl);
      this._armX = (prof.sh - 0.042) * tw;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        this.legs[i].position.set(s * HIPX * lw, this._hip, 0);
        this.kneeP[i].position.y = -this._th;
        if (this.legM[i]) {
          if (this.legM[i].skeleton) this.legM[i].skeleton.boneInverses[1].makeTranslation(0, this._th, 0);
          else this.legM[i].scale.set(lw, ls, lw);
        }
        if (this.shinM[i]) this.shinM[i].scale.set(lw, ls, lw);
        this.arms[i].position.set(s * this._armX, this._shY - 0.022 * ts, 0);
        this.elbowP[i].position.y = -this._ua;
        if (this.armM[i]) {
          if (this.armM[i].skeleton) this.armM[i].skeleton.boneInverses[1].makeTranslation(0, this._ua, 0);
          else this.armM[i].scale.set(aw, as, aw);
        }
        if (this.foreM[i]) this.foreM[i].scale.set(aw, as, aw);
        this.hands[s].position.y = -this._arm;
      }
      if (this.rideFoot && this.rideFoot.length) {
        this.rideFoot.forEach((m) => { if (m) m.scale.set(lw, ls, lw); });
        if (this.ride === "skates" && this.rv && this.rv.baseH) this.rv.h = this.rv.baseH * ls;
      }
      if (this.poles) {
        const poleY = this._as || 1;
        this.poles.scale.y = poleY;
      }
      if (this.torsoM) {
        this.torsoM.position.y = HIP * (ls - ts);
        this.torsoM.scale.set(tw, ts, tw);
      }
      if (this.specTorsoM) {
        this.specTorsoM.position.y = HIP * (ls - ts);
        this.specTorsoM.scale.set(tw, ts, tw);
      }
      this.head.position.set(0, this._headY, 0);
      this.head.scale.set(hx, hs, hs);
      if (this.scarfP) {
        this.scarfP.position.set(0, this._neckY - 0.042 * ts, 0.172 * tw);
        this.scarfM.scale.set(tw, ts, tw);
      }
      this.sec.backBaseY = this._hip + (1.62 - HIP) * ts;
      this.sec.backZ = (!suit && isCape(this.look.jacketStyle) ? -0.208 : -0.168) * tw;
      if (this.backP) {
        this.backP.position.set(0, this.sec.backBaseY, this.sec.backZ);
        const bpS = 0.84 * Math.sqrt(ts * tw);
        this.backM.scale.set(bpS, bpS, bpS);
        if (this.specBackM) this.specBackM.scale.set(bpS, bpS, bpS);
      }
      if (this.anchors) {
        this.anchors.neck.position.set(0, this._neckY, 0);
        this.anchors.neck.scale.set(tw, ts, tw);
        this.anchors.back.position.set(0, this._hip + (1.63 - HIP) * ts, -0.22 * tw);
        this.anchors.back.scale.set(tw, ts, tw);
      }
      if (this.shadow && !this.ride) {
        this._baseShX = 0.52 * tw; this._baseShY = 0.52 * tw;
      }
      if (this.lod > 1 && this.far) this.colorize();
      else if (!this.far && this.legM[0] && this.legM[0].userData.key && (prevLs !== ls || prevLw !== lw || prevAs !== as || prevAw !== aw)) this.colorize();
      this.solve();
      return this;
    }
    /** Current grade-scaled head center Y (for floating name tags and portraits). */
    getHeadY() { return this._headY; }
    /** Change any part of the look. */
    setLook(l) {
      const prevG = this.look.grade;
      this.look = normLook(Object.assign({}, this.look, l));
      if (this.look.grade !== prevG) this.setGrade(this.look.grade);
      this.colorize(); this.redrawFace();
      if (this.look.grade === prevG) this.setGrade(this.look.grade);
      if (this._kit && SD.KitBridge && SD.KitBridge.syncKidLook) SD.KitBridge.syncKidLook(this);
    }
    /** Mouth override for a moment of feeling: "open", "o", "frown" or null. */
    setExpr(e) { if (this.expr !== e) { this.expr = e; this.redrawFace(); if (this._kit && SD.KitBridge && SD.KitBridge.syncKidFace) SD.KitBridge.syncKidFace(this); } }
    place(x, z, face) {
      this.goal = null; this.root.position.set(x, 0, z); this.facing = this.faceTarget = face || 0; this.root.rotation.y = this.facing;
      this.sec.x = this.sec.y = this.sec.z = this.sec.vx = this.sec.vy = this.sec.vz = this.sec.lastY = 0; this.sec.lastF = this.facing;
    }
    walkTo(x, z) { return new Promise((r) => { if (this.goal) this.goal.r(); this.goal = { x, z, r }; }); }
    faceTo(a) { this.faceTarget = a; }
    react(type, opts) { this.act = { type, p: 0 }; this.held = opts && opts.hold && type === "cheer" ? "armsUp" : null; }
    pose(name) { this.held = name === "armsUp" ? name : null; return this; }
    /** Play an emote by name (see SD.Kid.EMOTES). Invokes kid.onEmote(name, kid) when set. Returns false for unknown names. */
    emote(name) {
      if (EMOTES.indexOf(name) < 0) return false;
      this.react(name);
      if (this === (SD.App && SD.App.kid) || this.speakEmotes) {
        const gender = this.look && this.look.type === "girl" ? "girl" : "boy";
        if (name === "clap" && SD.A && SD.A.sfx && SD.A.sfx.clap) { this._lastClapSfxAt = Date.now(); SD.A.sfx.clap(); }
        if (SD.A && SD.A.playVoiceClip && EMOTE_PHRASES[name]) {
          this._lastEmoteVoiceAt = Date.now();
          SD.A.playVoiceClip("emote:" + name, gender, EMOTE_PHRASES[name]);
        }
        if (SD.Ach && typeof SD.Ach.track === "function") {
          try { SD.Ach.track("emote", { name }); } catch (e) {}
        }
      }
      if (this.onEmote) this.onEmote(name, this);
      return true;
    }
    /** Bend knees and elbows so feet and hands land where the hip / shoulder rotations point (see the file header). */
    solve() {
      const lg = this.legs, ar = this.arms, th = this._th, sh = this._sh, hip = this._hip, ua = this._ua, fa = this._fa, arm = this._arm;
      this.rig.position.y = -(hip - SEAT) * sstep(0.8, 1.2, -(lg[0].rotation.x + lg[1].rotation.x) / 2);
      const reachStraight = this.act && (this.act.type === "throw" || this.act.type === "cheer") ? 1 : 0;
      const baseReach = lerp(0.985, 0.9995, reachStraight), bendAmt = lerp(0.18, 0.06, reachStraight);
      for (let i = 0; i < 2; i++) {
        const a = -lg[i].rotation.x, d = this._legD != null ? U.clamp(this._legD, Math.abs(th - sh) + 0.01, th + sh - 0.004) : legD(a, this.crouchA ? this.crouchA[i] : this.crouch, hip);
        const k1 = bendA(th, sh, d); this.thighP[i].rotation.x = -k1; this.kneeP[i].rotation.x = k1 + bendA(sh, th, d);
        const s2 = Math.sin(U.clamp(-ar[i].rotation.x, 0, Math.PI));
        const da = this._armD && this._armD[i] ? U.clamp(this._armD[i], Math.abs(ua - fa) + 0.01, arm * 0.996) : arm * (baseReach - bendAmt * s2 * s2);
        const e1 = bendA(ua, fa, da);
        const roll = this._armRoll ? (this._armRoll[i] || 0) : 0;
        this.upperP[i].rotation.x = e1; this.upperP[i].rotation.y = roll * 0.45;
        this.elbowP[i].rotation.x = -(e1 + bendA(fa, ua, da)); this.elbowP[i].rotation.y = roll * 0.55;
        this.hands[i ? 1 : -1].position.y = -da;
      }
    }
    update(dt) {
      this.t += dt;
      const p = this.root.position;
      if (this.goal) {
        const dx = this.goal.x - p.x, dz = this.goal.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.03) { p.x = this.goal.x; p.z = this.goal.z; const r = this.goal.r; this.goal = null; r(); }
        else { const st = Math.min(d, this.speed * dt); p.x += dx / d * st; p.z += dz / d * st; this.faceTarget = Math.atan2(dx, dz); }
      }
      this.walk += ((this.goal ? 1 : 0) - this.walk) * Math.min(1, dt * 8);
      let da = this.faceTarget - this.facing; da = Math.atan2(Math.sin(da), Math.cos(da));
      this.facing += da * Math.min(1, dt * 8); this.root.rotation.y = this.facing;
      const w = this.walk, s = Math.sin(this.t * 9);
      if (w > 0.5 && !this.ride) { const step = Math.floor(this.t * 9 / Math.PI); if (step !== this.lastStep) { this.lastStep = step; SD.A.sfx.step(step & 1); } }
      const idle = 1 - w, br = Math.sin(this.t * 2.3), hip = this._hip || HIP, th = this._th || TH, sh = this._sh || SHIN;
      const pose = this._pose;
      // Living contrapposto idle: genuine asymmetry (bent relaxed knee 0.25, deeper G1/G5 hip weight shift, distinct per-kid relaxed arm pose)
      const lSeed = ((this.look.skin * 3 + this.look.hair * 5 + this.look.jacket * 7) % 11) / 11;
      const wSide = (lSeed < 0.5 ? -1 : 1), supp = wSide < 0 ? 0 : 1, rel = 1 - supp;
      const armStyle = (this.look.skin * 7 + this.look.hair * 3 + this.look.jacket * 11 + this.look.hat.length) % 3;
      const gW = this.look.grade <= 2 ? 1.24 : this.look.grade >= 4 ? 1.18 : 1.08;
      const swIdle = Math.sin(this.t * 0.72 + lSeed * TAU) * 0.16 + 0.84;
      const crIdle = this._crA;
      crIdle[supp] = 0.03 * idle; crIdle[rel] = 0.25 * swIdle * idle;
      const faIdle = flatA(0.25 * swIdle, th, sh);
      pose.leg[0] = s * 0.52 * w; pose.leg[1] = -s * 0.52 * w;
      pose.leg[supp] += -0.025 * idle; pose.leg[rel] += -faIdle * 0.60 * idle;
      pose.lz = 0;
      const lzIdle = this._lzA;
      lzIdle[supp] = 0.036 * idle; lzIdle[rel] = 0.112 * idle;
      pose.lzA = idle > 0.05 ? lzIdle : null;
      const lyIdle = this._lyA || (this._lyA = [0, 0]);
      lyIdle[supp] = 0.04 * idle; lyIdle[rel] = 0.21 * swIdle * idle;
      pose.lyA = idle > 0.05 ? lyIdle : null;
      pose.cr = 0; pose.crA = idle > 0.05 ? crIdle : null;
      pose.ax[0] = -s * 0.5 * w + (-0.08 + br * 0.018) * idle; pose.ax[1] = s * 0.5 * w + (-0.08 - br * 0.018) * idle;
      pose.az[0] = -0.178 - br * 0.016 * idle; pose.az[1] = 0.178 + br * 0.016 * idle;
      const relSign = rel ? 1 : -1;
      const armIdleD = this._armDA;
      if (idle > 0.05) {
        pose.ax[supp] += -0.05 * idle;
        pose.az[supp] = (supp ? 0.168 : -0.168) - 0.025 * wSide * idle;
        armIdleD[supp] = (this._arm || ARM) * 0.96;
        if (armStyle === 0) {
          pose.ax[rel] += -0.34 * idle; pose.az[rel] = relSign * 0.25 * idle;
          armIdleD[rel] = (this._arm || ARM) * 0.80;
        } else if (armStyle === 1) {
          pose.ax[rel] += -0.14 * idle; pose.az[rel] = relSign * 0.42 * idle;
          armIdleD[rel] = (this._arm || ARM) * 0.78;
        } else {
          pose.ax[rel] += 0.08 * idle; pose.az[rel] = relSign * 0.29 * idle;
          armIdleD[rel] = (this._arm || ARM) * 0.90;
        }
        pose.armD = armIdleD;
      } else pose.armD = null;
      pose.ay = null; pose.aroll = null;
      pose.y = Math.abs(Math.cos(this.t * 9)) * 0.07 * w - 0.016 * hip * idle;
      pose.sq = 1 + br * 0.016 * idle; pose.lean = 0.09 * w + (0.025 + br * 0.015) * idle;
      pose.tz = 0.088 * gW * wSide * swIdle * idle; pose.ty = s * 0.065 * w - 0.095 * gW * wSide * swIdle * idle;
      pose.spin = 0; pose.rx = 0;
      pose.hx = (0.02 + br * 0.022) * idle; pose.hy = (Math.sin(this.t * 0.47) * Math.sin(this.t * 0.21) * 0.22 + 0.09 * wSide) * idle; pose.hz = (Math.sin(this.t * 1.3) * 0.042 - 0.062 * wSide) * idle;
      pose.expr = null; pose.joy = false; pose.roll = 0; pose.yaw = 0; pose.bx = 0; pose.bz = 0; pose.legD = null;
      const RV = this.rv, riding = !!this.ride; let leg0L = 0, leg0R = 0, y0 = 0, cr0 = 0;
      if (riding) { pose.crA = null; pose.lzA = null; pose.lyA = null; pose.armD = null; this.ridePose(pose, dt); leg0L = pose.leg[0]; leg0R = pose.leg[1]; y0 = pose.y; cr0 = pose.cr; }
      RV.env = 0;
      const A = this.act;
      if (!A && !this.goal && !riding && !this.shivering && !this.held && !this.poseHook && !E.reduceMotion && idle > 0.05) {
        const cyc = this.t % 11.5;
        if (this.t > 5.0 && cyc > 1.8 && cyc < 4.4) {
          const rubE = Math.sin(((cyc - 1.8) / 2.6) * Math.PI) * idle, fr = Math.sin(this.t * 14) * 0.08 * rubE;
          pose.ax[0] += (-0.52 + fr - pose.ax[0]) * rubE; pose.ax[1] += (-0.52 - fr - pose.ax[1]) * rubE;
          pose.az[0] += (0.22 - pose.az[0]) * rubE; pose.az[1] += (-0.22 - pose.az[1]) * rubE;
          pose.armD = null;
          pose.hx += 0.06 * rubE; pose.tz += Math.sin(this.t * 3.5) * 0.015 * rubE;
        } else if (cyc > 5.2 && cyc < 7.4) {
          const bncE = Math.sin(((cyc - 5.2) / 2.2) * Math.PI) * idle, bnc = Math.abs(Math.sin(this.t * 7.2));
          pose.y += bnc * 0.042 * bncE; pose.sq -= (0.5 - bnc) * 0.03 * bncE;
          pose.az[0] -= 0.035 * bnc * bncE; pose.az[1] += 0.035 * bnc * bncE;
        } else if (cyc > 8.2 && cyc < 10.6) {
          const lookE = Math.sin(((cyc - 8.2) / 2.4) * Math.PI) * idle;
          pose.hy += 0.28 * lookE; pose.hz -= 0.11 * lookE; pose.ty += 0.055 * lookE;
        }
      }
      if (A) {
        const inChair = !!(this._kit && this._kit.wheelchair) || !!(this.look && (this.look.wheelchair === true || this.look.wheelchair === "wheelchair" || this.look.mobilityAid === "wheelchair"));
        A.p += dt / (DUR[A.type] || 1); const k = Math.min(1, A.p), env = Math.max(0, Math.min(1, k / 0.15, (1 - k) / 0.2)), bump = (a, b) => (k > a && k < b ? Math.sin((k - a) / (b - a) * Math.PI) : 0), T = this.t;
        pose.hy *= 1 - env; pose.ty *= 1 - env; pose.lyA = null; pose.armD = null; RV.env = env;
        if (A.type === "cheer") {
          const j = bump(0.12, 0.5) + bump(0.56, 0.84) * 0.6, jj = Math.sqrt(Math.max(0, j));
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
            pose.az[0] = -this._armUp * env; pose.az[1] = this._armUp * env;
            pose.ax[0] = Math.sin(T * 16) * 0.12 * env; pose.ax[1] = -Math.sin(T * 16) * 0.12 * env;
          } else {
            pose.y += j * 0.55; pose.sq += -0.16 * bump(0, 0.14) + 0.1 * j - 0.12 * bump(0.48, 0.58) - 0.08 * bump(0.84, 0.96);
            pose.az[0] = -this._armUp * env; pose.az[1] = this._armUp * env; pose.ax[0] = Math.sin(T * 16) * 0.12 * env; pose.ax[1] = -Math.sin(T * 16) * 0.12 * env;
            pose.crA = null; pose.cr = Math.max(pose.cr, 0.82 * jj);
            pose.leg[0] = -0.78 * jj; pose.leg[1] = 0.24 * jj;
            this._lzA[0] = 0.24 * j; this._lzA[1] = 0.24 * j; pose.lzA = this._lzA;
          }
          pose.hx = -0.18 * env; pose.expr = "open"; pose.joy = k > 0.1 && k < 0.9;
        }
        else if (A.type === "hop") {
          const j = bump(0.15, 0.85);
          if (inChair) { pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1; }
          else { pose.y += j * 0.36; pose.sq += -0.14 * bump(0, 0.18) + 0.09 * j - 0.1 * bump(0.84, 1); }
          pose.az[0] = -0.8 * env; pose.az[1] = 0.8 * env; pose.expr = "open";
        }
        else if (A.type === "spin") {
          const j = bump(0.05, 0.9), e = k * k * (3 - 2 * k);
          if (inChair) { pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1; }
          else { pose.spin = e * TAU; pose.y += j * 0.2; pose.sq += 0.05 * j - 0.08 * bump(0.88, 1); }
          pose.az[0] = -0.9 * env; pose.az[1] = 0.9 * env; pose.expr = "open"; pose.joy = env > 0.85;
        }
        else if (A.type === "oops") { pose.az[0] = -0.95 * env; pose.az[1] = 0.95 * env; pose.hz = 0.22 * env; pose.tz = Math.sin(k * Math.PI * 4) * 0.07 * env; pose.sq -= 0.05 * env; pose.expr = "o"; }
        else if (A.type === "sad") { pose.hx = 0.32 * env; pose.sq -= 0.04 * env; pose.az[0] = -0.08; pose.az[1] = 0.08; pose.lean += 0.08 * env; pose.expr = "frown"; }
        else if (A.type === "wave") {
          pose.ax[1] = -0.26 * env; pose.az[1] = (2.38 + Math.sin(T * 11.5) * 0.24) * env;
          pose.ax[0] = -0.22 * env; pose.az[0] = -0.44 * env;
          this._armDA[0] = this._arm * 0.84; this._armDA[1] = this._arm * 0.93; pose.armD = this._armDA;
          this._armRollA[0] = 0; this._armRollA[1] = 1.55 * env; pose.aroll = this._armRollA;
          pose.tz = -0.09 * env; pose.ty = 0.08 * env; pose.hz = -0.12 * env;
          pose.y += Math.abs(Math.sin(T * 6.5)) * 0.028 * env; pose.expr = "open";
        }
        else if (A.type === "throw") { const wind = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55; pose.ax[1] = k < 0.45 ? -2.6 * wind : -2.6 + 3.4 * (1 - wind); pose.ax[1] *= env > 0 ? 1 : 0; pose.lean += (k < 0.45 ? -0.14 * wind : 0.2 * wind); pose.sq += 0.04 * bump(0.4, 0.7); }
        else if (A.type === "clap") {
          const hit = Math.pow(0.5 - 0.5 * Math.cos(T * 15), 1.35);
          const axVal = lerp(-1.32, -1.16, hit), sCl = Math.sin(1.18);
          const armReach = Math.max(0.42, this._arm * (0.985 - 0.18 * sCl * sCl));
          const aw = (this._gradeP && this._gradeP.armWidth) || 1;
          const halfGap = 0.068 * aw;
          const hitAz = Math.asin(U.clamp((this._armX - halfGap) / armReach, 0.06, 0.44));
          const openAz = -0.82, asym = Math.sin(T * 7.5) * 0.14 * (1 - hit);
          const openL = openAz - asym * 0.55, openR = openAz + asym * 0.55;
          const azL = openL + (hitAz - openL) * hit, azR = openR + (hitAz - openR) * hit;
          pose.ax[0] = (axVal + asym * 0.8) * env; pose.ax[1] = (axVal - asym * 0.8) * env;
          pose.az[0] = lerp(-0.182, azL, env); pose.az[1] = lerp(0.182, -azR, env);
          const clapCr = (0.08 + 0.18 * hit) * env, clapA = flatA(clapCr, th, sh) * 0.78;
          const clapStep = Math.sin(T * 7.5);
          pose.crA = null; pose.cr = Math.max(pose.cr, clapCr);
          if (!riding) {
            pose.leg[0] = (-clapA - 0.08 + clapStep * 0.05) * env; pose.leg[1] = (-clapA + 0.08 - clapStep * 0.05) * env;
            pose.lzA = null; pose.lz = 0.045 * env;
            pose.y = legD(clapA, clapCr, hip) * Math.cos(clapA) - hip;
            pose.tz += clapStep * 0.048 * env; pose.ty -= clapStep * 0.055 * env;
          }
          pose.sq += (hit - 0.5) * 0.028 * env;
          pose.lean += 0.06 * env;
          pose.hz = Math.sin(T * 4) * 0.075 * env; pose.expr = "open"; pose.joy = hit > 0.7 && env > 0.9;
        }
        else if (A.type === "dance") {
          const b = Math.sin(T * 7), b2 = Math.sin(T * 3.5), phC = Math.cos(T * 3.5);
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
            pose.tz = b2 * 0.08 * env; pose.hz = -b2 * 0.10 * env;
            pose.az[0] = lerp(-0.18, -1.52 - 0.88 * b2, env); pose.az[1] = lerp(0.18, 1.52 - 0.88 * b2, env);
            pose.ax[0] = (-0.72 - 0.52 * phC) * env; pose.ax[1] = (-0.72 + 0.52 * phC) * env;
          } else {
            pose.y += Math.abs(b) * 0.1 * env; pose.tz = b2 * 0.13 * env; pose.hz = -b2 * 0.12 * env; pose.sq += 0.03 * b * env;
            pose.az[0] = lerp(-0.18, -1.52 - 0.88 * b2, env); pose.az[1] = lerp(0.18, 1.52 - 0.88 * b2, env);
            pose.ax[0] = (-0.72 - 0.52 * phC) * env; pose.ax[1] = (-0.72 + 0.52 * phC) * env;
            this._armDA[0] = this._arm * (0.86 + 0.08 * phC); this._armDA[1] = this._arm * (0.86 - 0.08 * phC); pose.armD = this._armDA;
            pose.leg[0] = 0.3 * b2 * env; pose.leg[1] = -0.3 * b2 * env; pose.spin = sstep(0.4, 0.75, k) * TAU;
          }
          pose.expr = "open"; pose.joy = env > 0.9;
        }
        else if (A.type === "thumbsup") {
          pose.ax[1] = -1.62 * env; pose.az[1] = 0.22 * env; pose.ax[0] = -0.35 * env; pose.az[0] = -0.58 * env;
          this._armDA[0] = this._arm * 0.78; this._armDA[1] = this._arm * 0.96; pose.armD = this._armDA;
          const ay = this._ayA || (this._ayA = [0, 0]); ay[0] = 0; ay[1] = 0.08 * env; pose.ay = ay;
          this._crA[0] = 0.03 * env; this._crA[1] = 0.20 * env; pose.crA = this._crA;
          pose.leg[0] = -0.03 * env; pose.leg[1] = -0.16 * env;
          pose.ty = -0.30 * env; pose.tz = -0.11 * env; pose.lean -= 0.08 * env; pose.cr = Math.max(pose.cr, 0.08 * env);
          pose.hz = -0.10 * env; pose.hy = -0.06 * env; pose.y += bump(0.1, 0.35) * 0.05; pose.expr = "open"; pose.joy = env > 0.9;
        }
        else if (A.type === "snowangel") {
          const sw = 0.5 - 0.5 * Math.cos(T * 4.2), dn = sstep(0, 0.16, k) * (1 - sstep(0.86, 1, k));
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
            pose.ax[0] = -0.25 * dn; pose.ax[1] = -0.25 * dn;
            pose.az[0] = -0.24 - (0.35 + 1.85 * sw) * dn; pose.az[1] = 0.24 + (0.35 + 1.85 * sw) * dn;
            pose.expr = "open"; pose.joy = dn > 0.9;
          } else {
            pose.rx = -Math.PI / 2 * dn; pose.y = (0.30 * (this._hs || 1)) * dn;
            pose.ax[0] = 0.08 * dn; pose.ax[1] = 0.08 * dn;
            pose.az[0] = -0.16 - (0.32 + 2.48 * sw) * dn; pose.az[1] = 0.16 + (0.32 + 2.48 * sw) * dn;
            pose.leg[0] = 0.05 * dn; pose.leg[1] = 0.05 * dn; pose.lzA = null; pose.crA = null; pose.cr = 0;
            pose.lz = 0.72 * sw * dn; pose.sq = 1; pose.expr = "open"; pose.joy = dn > 0.9;
          }
        }
        else if (A.type === "backflip") {
          const prep = bump(0, 0.18), j = bump(0.14, 0.8), e = sstep(0.16, 0.78, k), tk = bump(0.22, 0.72), land = bump(0.76, 0.96);
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
            pose.az[0] = -0.18 - 1.65 * j * env; pose.az[1] = 0.18 + 1.65 * j * env;
            pose.hx = -0.16 * j * env; pose.expr = "open"; pose.joy = k > 0.18 && k < 0.95;
          } else {
            pose.rx = -e * TAU; pose.y += ((this._hip || HIP) * 1.15) * (1 - Math.cos(pose.rx)) + j * 1.35;
            pose.sq += -0.16 * prep + 0.08 * j - 0.18 * land; pose.cr = Math.max(pose.cr, 0.55 * tk + 0.35 * prep);
            pose.lean += 0.22 * prep; pose.leg[0] = -0.7 * tk; pose.leg[1] = -0.7 * tk;
            pose.ax[0] = 0.65 * prep - 1.55 * j; pose.ax[1] = 0.65 * prep - 1.55 * j;
            pose.az[0] = -0.07 - (1.65 * j + 1.9 * land) * env; pose.az[1] = 0.07 + (1.65 * j + 1.9 * land) * env;
            pose.hx = (0.2 * prep - 0.25 * j) * env; pose.expr = "open"; pose.joy = k > 0.18 && k < 0.95;
          }
        }
        else if (A.type === "juggle") {
          const ph = k * Math.PI * 6, sL = Math.sin(ph), sR = -sL;
          pose.ax[0] = (-1.15 - 0.58 * Math.max(0, sL)) * env; pose.ax[1] = (-1.15 - 0.58 * Math.max(0, sR)) * env;
          pose.az[0] = -0.07 + (0.18 - 0.16 * sL) * env; pose.az[1] = 0.07 - (0.18 - 0.16 * sR) * env;
          pose.y += Math.abs(Math.sin(ph)) * 0.08 * env; pose.sq += 0.035 * Math.cos(ph * 2) * env;
          pose.tz = -sL * 0.07 * env; pose.hy = sL * 0.35 * env; pose.hx = (-0.18 - 0.1 * Math.abs(sL)) * env; pose.hz = -sL * 0.08 * env;
          pose.expr = "open"; pose.joy = env > 0.85;
        }
        else if (A.type === "waddle") {
          const ph = k * Math.PI * 6, sw = Math.sin(ph + 0.7);
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1; pose.tz = 0;
            pose.hz = -sw * 0.16 * env; pose.hy = sw * 0.14 * env; pose.lean = 0.06 * env;
            pose.ax[0] = (-0.22 + 0.12 * sw) * env; pose.ax[1] = (-0.22 - 0.12 * sw) * env;
            pose.az[0] = -0.18 - 0.14 * Math.max(0, sw) * env; pose.az[1] = 0.18 + 0.14 * Math.max(0, -sw) * env;
            pose.expr = "open"; pose.joy = env > 0.85;
          } else {
            const roll = sw * 0.34 * env;
            pose.roll = roll; pose.tz = sw * 0.40 * env; pose.hz = -sw * 0.28 * env; pose.hy = sw * 0.22 * env; pose.lean = 0.14 * env;
            const lL = Math.max(0, -sw), lR = Math.max(0, sw);
            pose.leg[0] = -lL * 0.56 * env; pose.leg[1] = -lR * 0.56 * env; pose.lz = 0;
            if (!riding) {
              this._lzA[0] = (0.08 + lL * 0.32) * env; this._lzA[1] = (0.08 + lR * 0.32) * env; pose.lzA = this._lzA;
              this._crA[0] = lL * 0.52 * env; this._crA[1] = lR * 0.52 * env; pose.crA = this._crA;
            }
            const armL = (0.96 + 0.30 * sw) * env, armR = (0.96 - 0.30 * sw) * env;
            pose.ax[0] = (-0.34 + 0.14 * sw) * env; pose.ax[1] = (-0.34 - 0.14 * sw) * env;
            pose.az[0] = pose.az[0] * (1 - env) - armL; pose.az[1] = pose.az[1] * (1 - env) + armR;
            const dropY = (HIPX * (this._lw || 1) * Math.sin(Math.abs(roll)) - (1 - Math.cos(roll)) * hip) * 0.65;
            pose.y = Math.max(0, pose.y + dropY); pose.sq += 0.05 * Math.cos(ph * 2) * env;
            pose.expr = "open"; pose.joy = env > 0.85;
          }
        }
        else if (A.type === "robot") {
          const N = ROBOT_POSES.length, u = k * N, step = Math.min(N - 1, Math.floor(u)), sub = u - step, snap = sstep(0, 0.26, sub);
          const p0 = step === 0 ? ROBOT_REST : ROBOT_POSES[step - 1], p1 = ROBOT_POSES[step];
          pose.ax[0] = lerp(p0[0], p1[0], snap) * env; pose.ax[1] = lerp(p0[1], p1[1], snap) * env;
          pose.az[0] = lerp(-0.07, lerp(p0[2], p1[2], snap), env); pose.az[1] = lerp(0.07, lerp(p0[3], p1[3], snap), env);
          pose.hx = lerp(p0[4], p1[4], snap) * env; pose.hy = lerp(p0[5], p1[5], snap) * env; pose.hz = lerp(p0[6], p1[6], snap) * env;
          pose.tz = lerp(p0[7], p1[7], snap) * env; pose.leg[0] = lerp(p0[8], p1[8], snap) * env; pose.leg[1] = lerp(p0[9], p1[9], snap) * env;
          pose.y += (sub < 0.26 ? Math.sin(sub / 0.26 * Math.PI) : 0) * 0.045 * env;
          pose.expr = "open"; pose.joy = env > 0.85;
        }
        else if (A.type === "frostcomet") {
          const prep = bump(0, 0.16), j = bump(0.12, 0.88), e = sstep(0.14, 0.84, k), land = bump(0.84, 0.98);
          if (inChair) {
            pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
            pose.ax[0] = -1.65 * j * env; pose.ax[1] = -1.65 * j * env;
            pose.az[0] = -0.22 - 1.15 * j * env; pose.az[1] = 0.22 + 1.15 * j * env;
            pose.hx = -0.18 * j * env; pose.expr = "open"; pose.joy = k > 0.14 && k < 0.95;
          } else {
            pose.y += j * 1.65; pose.spin = e * TAU * 2; pose.rx = -Math.sin(e * Math.PI) * 0.68;
            pose.sq += -0.15 * prep + 0.10 * j - 0.16 * land;
            pose.cr = Math.max(pose.cr, 0.42 * prep + 0.35 * bump(0.2, 0.78));
            pose.leg[0] = -0.52 * j; pose.leg[1] = 0.38 * j;
            pose.ax[0] = 0.55 * prep - 2.25 * j; pose.ax[1] = 0.55 * prep - 2.25 * j;
            pose.az[0] = -0.07 - (1.85 * j + 1.4 * land) * env; pose.az[1] = 0.07 + (1.85 * j + 1.4 * land) * env;
            pose.hx = (0.18 * prep - 0.24 * j) * env; pose.expr = "open"; pose.joy = k > 0.14 && k < 0.95;
          }
        }
        if (inChair) {
          pose.y = 0; pose.spin = 0; pose.rx = 0; pose.roll = 0; pose.sq = 1;
        }
        if (A.p >= 1) this.act = null;
        if (riding) {
          if (RV.lock) { pose.leg[0] = leg0L; pose.leg[1] = leg0R; pose.lz = 0; }
          if (pose.rx) { pose.rx = 0; pose.y = y0; pose.cr = cr0; }
          if (this.ride === "snowmobile" || this.ride === "reindeer") { pose.spin = 0; pose.y = y0 + (pose.y - y0) * 0.3; pose.sq = 1 + (pose.sq - 1) * 0.4; pose.armD = null; }
        }
      }
      if (this.airY > 0.06 && !this.act) {
        const airSq = U.clamp(this.airVy * 0.012, -0.04, 0.08);
        if (this.ride !== "reindeer" && this.ride !== "snowmobile") {
          pose.cr += 0.22;
          if (pose.crA) { pose.crA[0] += 0.22; pose.crA[1] += 0.22; }
          pose.leg[0] += -0.18; pose.leg[1] += 0.22;
          pose.az[0] -= 0.5; pose.az[1] += 0.5;
          pose.hx -= 0.1;
          pose.sq += airSq;
        } else if (this.ride === "snowmobile") {
          pose.hx -= 0.08;
          pose.sq += airSq;
        }
      }
      if (this.landSquash > 0.01) {
        pose.sq -= this.landSquash * 0.15;
        pose.cr += this.landSquash * 0.18;
        if (pose.crA) { pose.crA[0] += this.landSquash * 0.18; pose.crA[1] += this.landSquash * 0.18; }
        if (!riding) pose.y = Math.max(0, pose.y - this.landSquash * 0.045);
      }
      if (this.antic > 0.01) { const an = E.reduceMotion ? 0 : this.antic; pose.sq -= an * 0.1; pose.cr += an * 0.14; this.antic = Math.max(0, this.antic - dt * 7); }   // anticipation dip (SD.AAA.antic)
      if (this.shivering && !A && !riding && !this.held) {
        const sh = sstep(0.35, 0.05, w);
        if (sh > 0.01) {
          const tr = Math.sin(this.t * 34), tr2 = Math.sin(this.t * 38 + 1.1);
          pose.ax[0] += (-0.62 - pose.ax[0]) * sh; pose.ax[1] += (-0.62 - pose.ax[1]) * sh;
          pose.az[0] += (0.21 + tr * 0.025 - pose.az[0]) * sh; pose.az[1] += (-0.21 + tr * 0.025 - pose.az[1]) * sh;
          pose.tz += tr * 0.016 * sh; pose.hz += tr2 * 0.03 * sh; pose.hx += 0.08 * sh; pose.sq -= 0.022 * sh;
        }
      }
      this.holdK = U.clamp(this.holdK + (this.held ? dt : -dt) / 0.3, 0, 1);
      if (this.holdK > 0) {
        const e = this.holdK * this.holdK * (3 - 2 * this.holdK), wg = Math.sin(this.t * 16) * 0.12;
        pose.az[0] += (-this._armUp - pose.az[0]) * e; pose.az[1] += (this._armUp - pose.az[1]) * e; pose.ax[0] += (wg - pose.ax[0]) * e; pose.ax[1] += (-wg - pose.ax[1]) * e;
      }
      const armProtract = A && A.type === "clap" ? 0.068 * RV.env : 0;
      for (let i = 0; i < 2; i++) {
        this.legs[i].rotation.set(pose.leg[i], (i ? 1 : -1) * (pose.lyA ? pose.lyA[i] : 0), (i ? 1 : -1) * (pose.lz + (pose.lzA ? pose.lzA[i] : 0)));
        this.arms[i].rotation.set(pose.ax[i], pose.ay ? pose.ay[i] : 0, pose.az[i]);
        this.arms[i].position.z = armProtract;
      }
      this.crouch = pose.cr; this.crouchA = pose.crA; this._armD = pose.armD; this._legD = pose.legD; this._armRoll = pose.aroll;
      const sq = U.clamp(pose.sq, 0.7, 1.3), wd = 1 / Math.sqrt(sq);
      this.body.position.y = pose.y; this.body.scale.set(wd, sq, wd);
      this.body.rotation.set(pose.rx + (this.ride === "reindeer" ? (RV.pitch || 0) * 0.5 : 0), pose.spin, riding ? 0 : pose.roll);
      if (riding) {
        const g = this.rideG, jump = pose.y - y0;
        this.body.position.x = pose.bx; this.body.position.z = pose.bz; this.body.rotation.y += pose.yaw; this.body.rotation.z = pose.roll;
        g.position.y = RV.lock && this.ride !== "snowmobile" && this.ride !== "reindeer" ? jump : RV.bob || 0; g.rotation.set(RV.pitch || 0, pose.spin, pose.roll);
      }
      this.torso.rotation.set(pose.lean, pose.ty, pose.tz); this.torso.position.set(Math.sin(pose.tz) * this._hip, 0, -Math.sin(pose.lean) * this._hip);
      this.head.rotation.set(pose.hx + (this.gazeX || 0), pose.hy + (this.gazeY || 0), pose.hz);   // gaze bias: look into turns (aaa_boot.js)
      // secondary spring/lag bounce for ponytail, pom-pom, scarf tail & backpack
      const S = this.sec;
      if (!this.far) {
        if (dt > 1e-4) {
          const h = Math.min(0.05, dt), vy = (pose.y - S.lastY) / h;
          let df = this.facing - S.lastF; df = Math.atan2(Math.sin(df), Math.cos(df));
          const spd = riding ? RV.v * 0.045 : w * 0.22;
          const tx = U.clamp(spd + Math.max(0, -vy) * 0.03, -0.35, 0.55) * (1 - Math.min(1, Math.abs(pose.rx)));
          const tz = U.clamp(-df / h * 0.05 + (w * 0.06 * Math.sin(this.t * 4.5)), -0.35, 0.35);
          const ty = U.clamp(-vy * 0.018, -0.05, 0.05);
          S.vy += ((ty - S.y) * 140 - S.vy * 12) * h; S.y = U.clamp(S.y + S.vy * h, -0.06, 0.06);
          S.vx += ((tx - S.x) * 120 - S.vx * 11) * h; S.x = U.clamp(S.x + S.vx * h, -0.45, 0.65);
          S.vz += ((tz - S.z) * 110 - S.vz * 11) * h; S.z = U.clamp(S.z + S.vz * h, -0.45, 0.45);
        }
        const fast = riding ? U.clamp(RV.v / 8.6, 0, 1) : w;
        const sw = dt > 1e-4 ? Math.sin(this.t * 6.5) * 0.05 * w : 0;
        const flt = dt > 1e-4 ? Math.sin(this.t * 9) * (0.04 * w + 0.085 * fast) : 0;
        const flt2 = dt > 1e-4 ? Math.cos(this.t * 9 + 0.9) * (0.03 * w + 0.07 * fast) : 0;
        const tailLift = FULL_HATS[this.look.hat] ? 0.45 : 0.72;
        const jumpLift = A && A.type === "cheer" ? 0.35 * RV.env : 0;
        if (this.tailM && this.tailM.visible) { this.tailP.rotation.set(S.x * tailLift + flt2 * 0.6 + jumpLift * 0.6, 0, S.z * 0.85 + flt * 0.8); }
        if (this.pomM && this.pomM.visible) { this.pomP.rotation.set(S.x * 0.9, 0, S.z * 0.9); this.pomP.scale.setScalar(1 + S.y * 1.4); }
        if (this.scarfM && this.scarfM.visible) { this.scarfP.rotation.set(-0.14 + S.x * 1.15 + Math.abs(flt) * 0.45 + jumpLift, 0, S.z * 0.8 + sw + flt); }
        if (this.backM && this.backM.visible) { this.backP.position.y = (S.backBaseY || 1.62) + S.y * 0.85; this.backP.rotation.set(-S.x * 0.25, 0, S.z * 0.16); }
      }
      S.lastY = pose.y; S.lastF = this.facing;
      if (pose.joy !== this.joy) { this.joy = pose.joy; this.redrawFace(); }
      this.blinkT -= dt;
      if (this.blinkT < 0 && !this.blink) { this.blink = true; this.blinkT = 0.13; this.redrawFace(); }
      else if (this.blink && this.blinkT < 0) { this.blink = false; this.blinkT = U.rand(2, 5); this.redrawFace(); }
      if (pose.expr !== this.expr) this.setExpr(pose.expr);
      if (this._fx !== E.fx) this.skinGlow();
      if (this.poseHook) this.poseHook(this, dt);
      if (this.poles) this.syncPoles();
      if (this.shadow) {
        const air = Math.max(0, this.airY || 0), sAir = 1 / (1 + air * 0.26);
        this.shadow.position.y = -air + 0.018;
        this.shadow.scale.set(this._baseShX * sAir, this._baseShY * sAir, 0.56);
      }
      if (this._kit && SD.KitBridge && SD.KitBridge.updateKid) SD.KitBridge.updateKid(this, dt);
      this.solve();
    }
    /* ---------- Rides (catalog and models: SD.Rides in rides.js) ---------- */
    /** Put the kid on a ride: "skates" | "skis" | "snowboard" | "snowmobile". "boots" / null / undefined = on foot again
        (nothing of the ride is left behind). The ride swaps the walk and idle pose for its own; kid.ride = the current id or null. */
    setRide(id, opts) {
      const R = SD.Rides, want = id && id !== "boots" && R && R.get(id) && R.build ? id : null;
      const paintKey = want === "snowmobile" && opts && opts.paint ? String(opts.paint) : "";
      if (want === this.ride && paintKey === this.ridePaint) return this.ride;
      this.rideParts.forEach((m) => { if (m.parent) m.parent.remove(m); }); this.rideParts = []; this.rideFoot = [];
      if (this.rideG) this.root.remove(this.rideG);
      this.rideG = null; this.poles = null; this.ride = null; this.ridePaint = ""; this.rideAnim = null; this.crouch = 0; this.crouchA = null;
      this.body.position.set(0, 0, 0); this.body.rotation.order = "XYZ"; this.body.rotation.set(0, 0, 0);
      const tw = (this._gradeP && this._gradeP.torsoWidth) || 1;
      const ls = this._ls || 1, lw = this._lw || 1, as = this._as || 1;
      this._baseShX = 0.52 * tw; this._baseShY = 0.52 * tw;
      if (this.shadow) this.shadow.scale.setScalar(this._baseShX);
      const b = want ? R.build(want, opts) : null;
      if (b) {
        const g = this.rideG = new THREE.Group(), p = this.root.position, rv = this.rv; g.rotation.order = "ZXY"; this.root.add(g);
        this.body.rotation.order = "ZXY";
        (b.root || []).forEach((m) => { g.add(m); this.rideParts.push(m); });
        if (b.foot) this.kneeP.forEach((k) => { const m = b.foot(); m.scale.set(lw, ls, lw); k.add(m); this.rideParts.push(m); this.rideFoot.push(m); });
        if (b.poles) { this.poles = b.poles; this.poles.scale.y = as; this.root.add(b.poles); this.rideParts.push(b.poles); }
        this.rideAnim = b.anim || null;
        if (this.shadow && b.shadow) {
          this._baseShX = 0.52 * tw * b.shadow[0]; this._baseShY = 0.52 * tw * b.shadow[1];
          this.shadow.scale.set(this._baseShX, this._baseShY, 0.52);
        }
        this.ride = want; this.ridePaint = paintKey; rv.v = rv.om = rv.ph = rv.lift = rv.bob = rv.pitch = 0; rv.px = p.x; rv.pz = p.z; rv.pf = this.facing; rv.baseH = b.h || 0; rv.h = want === "skates" ? rv.baseH * ls : rv.baseH; rv.lock = want !== "skates";
      }
      this.update(0);
      return this.ride;
    }
    ridePose(pose, dt) {
      const R = this.rv, id = this.ride, p = this.root.position, w = this.walk, idle = 1 - w, t = this.t;
      const th = this._th, sh = this._sh, hip = this._hip, ts = (this._gradeP && this._gradeP.torsoScale) || 1;
      if (dt > 1e-4) {
        const d = Math.hypot(p.x - R.px, p.z - R.pz), k = Math.min(1, dt * 6); let df = this.facing - R.pf; df = Math.atan2(Math.sin(df), Math.cos(df));
        R.v += ((d < 2.5 ? Math.min(24, d / dt) : 0) - R.v) * k; R.om += (U.clamp(df / dt, -4, 4) - R.om) * k;
      }
      R.px = p.x; R.pz = p.z; R.pf = this.facing;
      const v = R.v, fast = U.clamp(v / (id === "reindeer" ? 14.0 : 8.6), 0, 1), turn = U.clamp(-R.om * 0.13, -0.3, 0.3) * U.clamp(v / 2.5, 0, 1), br = Math.sin(t * 2.3);
      const reach = (i) => { const a = -pose.leg[i]; return legD(a, pose.crA ? pose.crA[i] : pose.cr, hip) * Math.cos(a) * Math.cos(pose.lzA[i]); };
      pose.lean = 0; pose.y = 0; pose.ty = 0; R.lift = 0; R.bob = 0; R.pitch = 0;
      const lzA = this._lzA, crA = this._crA;
      const aimArm = (i, tx, ty, tz, rigY) => {
        const s = i ? 1 : -1, as = this._as || 1, q = this._gripQ || (this._gripQ = { v: new V3(), q: new THREE.Quaternion(), e: new THREE.Euler() });
        // the target as the shoulder sees it: undo where the pose puts the chest (its lean, twist and tilt)
        q.v.set(tx - Math.sin(pose.tz) * hip, ty - pose.y - rigY, tz - pose.bz + Math.sin(pose.lean) * hip).applyQuaternion(q.q.setFromEuler(q.e.set(pose.lean, pose.ty, pose.tz)).invert());
        const lx = q.v.x - s * this._armX, ly = q.v.y - (this._shY - 0.022 * ts), lz = q.v.z;
        const da = U.clamp(Math.hypot(lx, ly, lz) + 0.015 * as, Math.abs(this._ua - this._fa) + 0.015, this._arm * 0.995);
        this._armDA[i] = da;
        pose.az[i] = Math.asin(U.clamp(lx / da, -0.96, 0.96));
        pose.ax[i] = -Math.atan2(lz, -ly);
      };
      if (id === "skates") {
        R.ph += dt * (2.6 + 0.45 * v) * (w > 0.03 ? 1 : 0);
        const s = Math.sin(R.ph), sw = Math.sin(t * 1.3) * idle;
        const cg = 0.10 + (0.14 + 0.06 * fast) * w, fa = flatA(cg, th, sh);
        const k0 = Math.max(0, -s) * w, k1 = Math.max(0, s) * w;
        crA[0] = cg * (1 - k0 * 0.72); crA[1] = cg * (1 - k1 * 0.72); pose.crA = crA;
        pose.leg[0] = -fa + k0 * (0.58 + fa); pose.leg[1] = -fa + k1 * (0.58 + fa);
        lzA[0] = 0.05 + k0 * 0.24; lzA[1] = 0.05 + k1 * 0.24; pose.lzA = lzA;
        pose.ax[0] = s * 0.58 * w - 0.14; pose.ax[1] = -s * 0.58 * w - 0.14;
        pose.az[0] = -0.36 - 0.08 * w - sw * 0.03; pose.az[1] = 0.36 + 0.08 * w - sw * 0.03;
        this._armDA[0] = this._arm * (0.91 - 0.05 * w); this._armDA[1] = this._arm * (0.91 - 0.05 * w); pose.armD = this._armDA;
        pose.bz = -0.55 * legD(fa, cg, hip) * Math.sin(fa);
        pose.lean = 0.16 + (0.03 + 0.07 * fast) * w;   // the hips sit back over the blades, so even standing still the chest comes forward
        pose.ty = -s * 0.14 * w;
        pose.tz = s * 0.07 * w + sw * 0.02 + turn * 0.65;
        pose.roll = (turn * 0.95 + s * 0.09) * w;
        pose.bx = -s * 0.04 * w;
        pose.hz = -s * 0.04 * w + pose.hz;
      } else if (id === "skis") {
        R.ph += dt * (2.3 + 0.38 * v) * (w > 0.03 ? 1 : 0);
        const q = 0.5 - 0.5 * Math.cos(R.ph), a = lerp(-0.95 - br * 0.02, lerp(-1.12, -0.28, q), w), carve = Math.sin(R.ph) * 0.10 * w;
        pose.cr = 0.44 + (0.14 * q + 0.08 * fast) * w; const fa = flatA(pose.cr, th, sh);
        pose.leg[0] = -fa; pose.leg[1] = -fa; lzA[0] = 0.02; lzA[1] = 0.02; pose.lzA = lzA;
        pose.ax[0] = a + carve; pose.ax[1] = a - carve; pose.az[0] = -0.24; pose.az[1] = 0.24; pose.bz = -0.6 * legD(fa, pose.cr, hip) * Math.sin(fa);
        pose.lean = 0.36 + (0.14 * q + 0.08 * fast) * w + 0.03 * Math.sin(t * 2.1) * idle;
        pose.tz = turn * 0.55 + Math.sin(R.ph) * 0.04 * w; pose.ty = -turn * 0.28 + Math.sin(R.ph) * 0.05 * w;
        pose.roll = turn * 0.82; pose.hx = pose.hx - (0.18 + 0.12 * q) * w;
        R.lift = 0.42 * Math.max(0, -Math.sin(R.ph)) * w + 0.20 * w;
      } else if (id === "snowboard") {
        const YAW = 1.42, sway = Math.sin(t * 1.6), pump = Math.sin(t * 3.2 + 0.8);
        pose.cr = 0.36 + (0.10 + 0.05 * pump + 0.08 * fast) * w; const fa = flatA(pose.cr, th, sh) * 0.34, f = legD(fa, pose.cr, hip) * Math.sin(fa);
        pose.leg[0] = -fa; pose.leg[1] = -fa; lzA[0] = 0.38; lzA[1] = 0.38; pose.lzA = lzA;
        pose.yaw = YAW; pose.bx = -f * Math.sin(YAW); pose.bz = -f * Math.cos(YAW);
        pose.ax[0] = -0.14 - 0.14 * w; pose.ax[1] = -0.14 + 0.08 * w; pose.az[0] = -0.96 - (0.32 + 0.1 * sway) * w - br * 0.04 * idle; pose.az[1] = 0.96 + (0.32 - 0.1 * sway) * w + br * 0.04 * idle;
        pose.lean = 0.16 + 0.08 * w; pose.ty = -0.14 * w; pose.tz = (0.03 * br * idle + 0.06 * sway * w); pose.roll = (sway * 0.08 + turn * 1.25) * w;
        pose.hy = -1.08 + pose.hy * 0.4; pose.hz *= 0.5;
      } else if (id === "reindeer") {
        pose.lean = 0.20 + 0.12 * fast * w; pose.roll = turn; pose.tz = turn * 0.35;
        pose.hy = pose.hy * 0.6 - R.om * 0.08 * w; pose.hx = pose.hx - (0.06 + 0.06 * fast) * w;
        if (fast > 0.55 || this.airY > 0.08) { pose.expr = "open"; pose.joy = true; }
        const legs = this.rideAnim && this.rideAnim.legs;
        if (this.airY > 0.08) {
          R.pitch = -U.clamp(this.airVy * 0.038, -0.22, 0.30);
          if (legs && legs.length === 4) {
            legs[0].rotation.x = -0.65; legs[1].rotation.x = -0.65;
            legs[2].rotation.x = 0.58; legs[3].rotation.x = 0.58;
          }
        } else {
          R.ph += dt * (5.2 + 0.78 * v) * (w > 0.03 ? 1 : 0);
          const baseLegs = [-0.20, 0.14, 0.18, -0.16];
          const amp = (0.52 + 0.30 * fast) * w, idleSway = Math.sin(t * 2.1) * 0.028 * idle;
          if (legs && legs.length === 4) {
            const g0 = -amp * Math.sin(R.ph) - 0.10 * fast * w;
            const g1 = -amp * Math.sin(R.ph + 0.65) - 0.10 * fast * w;
            const g2 = -amp * Math.sin(R.ph + Math.PI + 0.15);
            const g3 = -amp * Math.sin(R.ph + Math.PI + 0.80);
            legs[0].rotation.x = lerp(baseLegs[0] + idleSway, g0, w);
            legs[1].rotation.x = lerp(baseLegs[1] - idleSway, g1, w);
            legs[2].rotation.x = lerp(baseLegs[2] - idleSway, g2, w);
            legs[3].rotation.x = lerp(baseLegs[3] + idleSway, g3, w);
          }
          R.bob = Math.sin(t * 2.3) * 0.006 * idle + Math.abs(Math.sin(R.ph)) * (0.045 + 0.045 * fast) * w;
          R.pitch = -Math.cos(R.ph) * (0.04 + 0.05 * fast) * w;
        }
        pose.y = R.h + R.bob + (0.69 - (hip - 0.18 * ts)); pose.bz = -0.06; pose.sq = 1;
        // Exact stirrup IK: boots seated cleanly inside brass U-stirrups [±0.29, 0.90, 0.19] across G1..G5
        const hipWorldY = pose.y + hip, ldx = 0.29 - HIPX * (this._lw || 1), ldy = 0.905 - (hipWorldY - R.bob), ldz = 0.16 - pose.bz;
        const lDist = U.clamp(Math.hypot(ldx, ldy, ldz), Math.abs(th - sh) + 0.02, th + sh - 0.008);
        const legAng = Math.atan2(ldz, -ldy), legZ = Math.asin(U.clamp(ldx / lDist, 0, 0.65));
        pose.leg[0] = pose.leg[1] = -legAng;
        lzA[0] = lzA[1] = legZ; pose.lzA = lzA;
        pose.legD = lDist;
        // Exact rein IK: BOTH G1 and G5 mittens cleanly gripping curved rein targets [±0.22, 1.44, 0.24]
        const rigY = -(hip - SEAT) * sstep(0.8, 1.2, legAng);
        aimArm(0, -0.22, 1.44 + R.bob, 0.24, rigY);
        aimArm(1, 0.22, 1.44 + R.bob, 0.24, rigY);
        pose.armD = this._armDA;
        return;
      } else {
        pose.leg[0] = -0.96; pose.leg[1] = -0.96; lzA[0] = 0.30; lzA[1] = 0.30; pose.lzA = lzA;
        pose.lean = 0.34 + (1 - ts) * 0.16 + 0.09 * fast * w; pose.roll = turn * 1.15; pose.tz = turn * 0.65; pose.ty = -turn * 0.25; if (this.rideTilt) { pose.lean += this.rideTilt.fwd; pose.tz += this.rideTilt.side; }   // a game leans its rider here, so the hands stay on the bars
        pose.hy = pose.hy * 0.6 - R.om * 0.08 * w; pose.hx = pose.hx - (0.08 + 0.06 * fast * w);
        R.bob = Math.sin(t * 34) * 0.004 + Math.sin(t * 2.3) * 0.004 * idle + Math.sin(t * 12) * 0.012 * w;
        const sitHip = hip - (hip - SEAT) * sstep(0.8, 1.2, 0.96), rigY = sitHip - hip;
        const g1Lift = (1 - sstep(0.50, 0.74, ts)) * 0.11;
        pose.y = R.h + R.bob + g1Lift + (0.63 - (sitHip - 0.12 * ts)); pose.bz = -0.36; pose.sq = 1;
        // Exact handlebar IK: rider leans actively forward gripping handlebars at [±0.28, 0.845, 0.06]
        aimArm(0, -0.28, 0.845 + R.bob, 0.06 - turn * 0.04, rigY);
        aimArm(1, 0.28, 0.845 + R.bob, 0.06 + turn * 0.04, rigY);
        pose.armD = this._armDA;
        return;
      }
      pose.y = R.h + Math.max(reach(0), reach(1)) - hip;
    }
    syncPoles() {
      const P = this.poles, ar = this.arms, R = this.rv, e = R.env, b = this.body, poleL = POLE_L * (this._as || 1);
      const ax = (ar[0].rotation.x + ar[1].rotation.x) / 2, az = (ar[1].rotation.z - ar[0].rotation.z) / 2, L = this.torso.rotation.x;
      const s2 = Math.sin(U.clamp(-ax, 0, Math.PI)), da = this._arm * (0.9978 - 0.18 * s2 * s2) + 0.02;
      const hx = ar[1].position.x + da * Math.sin(az), y0 = this._shY - da * Math.cos(az) * Math.cos(ax), z0 = -da * Math.cos(az) * Math.sin(ax);
      const y = (y0 * Math.cos(L) - z0 * Math.sin(L)) * b.scale.y + b.position.y, z = y0 * Math.sin(L) + z0 * Math.cos(L) - Math.sin(L) * this._hip + b.position.z + 0.03;
      const th = Math.max(0.61, Math.acos(U.clamp(y / poleL, 0.3, 1))) + R.lift * 0.72;
      P.position.set(0, lerp(y, poleL * 0.94, e), lerp(z, 0.12, e)); P.scale.x = lerp(hx, 0.56, e) / POLE_X; P.rotation.x = lerp(th, 0.05, e);
    }
    dispose() { if (this._kit && SD.KitBridge && SD.KitBridge.detachKid) SD.KitBridge.detachKid(this); E.dispose(this.root); if (this.faceTex) this.faceTex.dispose(); }
  }

  let angelTex = null;   // the soft edge: the same picture for every angel
  /** Sculpted 1-draw-call snow-angel ground impression with smooth radial alpha-feathered snow-berm and glacier-blue trough. */
  function makeSnowAngelMesh() {
    const X0 = -1.24, X1 = 1.24, Z0 = -1.32, Z1 = 1.18;
    const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
    const sdSeg = (px, pz, ax, az, bx, bz) => {
      const pax = px - ax, paz = pz - az, bax = bx - ax, baz = bz - az;
      const h = U.clamp((pax * bax + paz * baz) / (bax * bax + baz * baz), 0, 1);
      return Math.hypot(pax - bax * h, paz - baz * h);
    };
    const sdAngel = (x, z) => {
      const ax = Math.abs(x), dHead = Math.hypot(x, z + 0.78) - 0.31, dNeck = sdSeg(x, z, 0, -0.50, 0, -0.05) - 0.17;
      const t = U.clamp((z + 0.16) / 1.0, 0, 1), w = 0.15 + 0.42 * t;
      const dSkirt = Math.max(ax - w, -0.16 - z, z - 0.84) - 0.05;
      const dLegs = sdSeg(ax, z, 0.09, 0.06, 0.45, 0.78) - 0.11;
      const dx = ax - 0.13, dz = z + 0.22, r = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
      const dWing = Math.max(r - 0.86, -0.52 - ang, ang - 0.56, 0.05 - ax) - 0.04;
      return smin(dHead, smin(smin(dNeck, Math.min(dSkirt, dLegs), 0.08), dWing, 0.07), 0.06);
    };
    const geo = E.geo("snowAngelMesh3", () => {
      const N = 40, P = [], C = [], UV = [], I = [], col = new THREE.Color();
      const cDeep = new THREE.Color(0x8bb4e8), cFloor = new THREE.Color(0xb8d7f8), cRim = new THREE.Color(0xffffff), cEdge = new THREE.Color(0xf6faff);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = i / N, v = j / N, x = lerp(X0, X1, u), z = lerp(Z0, Z1, v), d = sdAngel(x, z);
        const tex = 0.965 + 0.035 * Math.sin(x * 38 + z * 42) * Math.cos(z * 31 - x * 29);
        let y = -0.018;
        if (d < 0) {
          const ax = Math.abs(x), ang = Math.atan2(z + 0.22, ax - 0.13), r = Math.hypot(ax - 0.13, z + 0.22);
          const feather = 0.007 * Math.sin(ang * 16) * sstep(0.16, 0.72, r) * sstep(0, -0.06, d);
          const ridge = 0.014 * Math.exp(-x * x / 0.014) * sstep(0.25, 0.85, z);
          y = 0.002 + Math.max(0, feather + ridge);
          const k = sstep(-0.22, -0.01, d);
          col.copy(cFloor).lerp(cDeep, k * 0.78 + 0.16 * (1 - sstep(-0.08, 0, d))).multiplyScalar(tex);
        } else if (d <= 0.10) {
          y = lerp(0.002, 0.042, sstep(0, 0.10, d));
          col.copy(cDeep).lerp(cRim, sstep(0.01, 0.09, d)).multiplyScalar(tex);
        } else if (d <= 0.34) {
          y = lerp(0.042, -0.018, sstep(0.10, 0.34, d));
          col.copy(cRim).lerp(cEdge, sstep(0.10, 0.24, d)).multiplyScalar(0.98 + 0.02 * tex);
        } else {
          col.copy(cEdge);
        }
        P.push(x, y, z); C.push(col.r, col.g, col.b); UV.push(u, v);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const A = j * (N + 1) + i, B = A + N + 1;
        I.push(A, B, A + 1, A + 1, B, B + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex(I); g.computeVertexNormals();
      return g;
    });
    const alphaTex = angelTex || (angelTex = E.canvasTex(128, 128, (g, S) => {
      const img = g.createImageData(S, S), data = img.data;
      for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
        const u = (px + 0.5) / S, v = 1 - (py + 0.5) / S, d = sdAngel(lerp(X0, X1, u), lerp(Z0, Z1, v));
        const a = Math.round(255 * (1 - sstep(0.14, 0.36, d)));
        const idx = (py * S + px) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = a; data[idx + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }));
    alphaTex.userData = { shared: true };
    const mat = E.soft(new THREE.MeshLambertMaterial({
      vertexColors: true, alphaMap: alphaTex, transparent: true, depthWrite: false, emissive: 0x000000
    }), { rim: 0, fill: 0, sparkle: false, snow: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.005; m.renderOrder = 2;
    return m;
  }

  /* ---------- Pictures of a kid (player cards, the name chip, the option buttons) ----------
     Rendered from the real 3D kid with the game's own renderer into a small off-screen target, then cached. */
  const FRAMES = { bust: [2.18, 2.86, 0.32], head: [2.35, 2.26, 0.40, 0.06], torso: [1.59, 3.14, 0.38, 0.08], body: [1.34, 7.25, 0.34], feet: [0.32, 2.15, 0.60], hands: [1.18, 2.95, 0.35], back: [1.61, 1.90, 2.78, 0.06] };   // [look-at height, distance, turn, tilt]
  let studio = null; const snapCache = new Map(), snapQ = [];
  function getStudio() {
    if (studio) return studio;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40), S = 256;
    E.scene.traverse((o) => { if (o.isLight) { const l = o.clone(); l.position.copy(o.position); scene.add(l); if (l.target) scene.add(l.target); } });
    const kid = new Kid({}, { parent: scene, shadow: false, noKit: true }), rt = new THREE.WebGLRenderTarget(S, S);
    const raw = document.createElement("canvas"); raw.width = raw.height = S;
    return (studio = { scene, cam, kid, rt, raw, S, buf: new Uint8Array(S * S * 4), col: new THREE.Color() });
  }
  /** Draw the kid with this look onto a new canvas (size x size). frame: "bust" | "head" | "torso" | "body" | "feet" | "hands" | "back". */
  function snapNow(look, frame, size) {
    const st0 = getStudio(), S = size || 128, R = E.renderer, F = FRAMES[frame] || FRAMES.bust, fKey = FRAMES[frame] ? frame : "bust";
    if (S > 192 && !st0.big) { const B = 512, raw = document.createElement("canvas"); raw.width = raw.height = B; st0.big = Object.assign({}, st0, { rt: new THREE.WebGLRenderTarget(B, B), raw, S: B, buf: new Uint8Array(B * B * 4) }); }
    const st = S > 192 ? st0.big : st0, k = st.kid;
    k.look = normLook(look); k.blink = false; k.expr = null; k.joy = false; k.act = null; k.t = 0; k.blinkT = 9;
    k.setGrade(k.look.grade); k.colorize(); k.redrawFace();
    k.place(0, 0, F[2]); k.update(0); k.head.rotation.set(0, 0, 0);
    const P = k._gradeP || gradeProfile(k.look.grade);
    let fy = F[0], fd = F[1];
    if (fKey === "head") { fy = k._headY + 0.03 * k._hs; fd = F[1] * k._hs; }
    else if (fKey === "bust") { fy = k._headY - 0.18 * k._hs; fd = F[1] * (0.5 * k._hs + 0.5 * P.stature); }
    else if (fKey === "torso" || fKey === "back") { fy = k._hip + (F[0] - HIP) * P.torsoScale; fd = F[1] * P.torsoScale; }
    else if (fKey === "feet") { fy = F[0] * P.legScale; fd = F[1] * P.legScale; }
    else if (fKey === "hands") { fy = k._shY - (SH_Y - F[0]) * P.armScale; fd = F[1] * P.armScale; }
    else { fy = F[0] * P.stature; fd = F[1] * P.stature; }
    const tilt = F[3] != null ? F[3] : 0.07;
    st.cam.position.set(0, fy + fd * tilt, fd); st.cam.lookAt(0, fy, 0);
    const oldT = R.getRenderTarget(), oldA = R.getClearAlpha(); R.getClearColor(st.col);
    /* three.js refreshes bones and changed shapes once per frame number, and the main loop counts the frames: without a new
       number the second picture in a frame would show this kid with the arms and legs of the first */
    R.info.render.frame++;
    R.setRenderTarget(st.rt); R.setClearColor(0x000000, 0); R.clear(); R.render(st.scene, st.cam);
    R.readRenderTargetPixels(st.rt, 0, 0, st.S, st.S, st.buf);
    R.setRenderTarget(oldT); R.setClearColor(st.col, oldA);
    const rg = st.raw.getContext("2d"), img = rg.createImageData(st.S, st.S), row = st.S * 4;
    for (let y = 0; y < st.S; y++) img.data.set(st.buf.subarray((st.S - 1 - y) * row, (st.S - y) * row), y * row);
    rg.putImageData(img, 0, 0);
    const c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d"), bg = g.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, "#a9d8fb"); bg.addColorStop(1, "#eef8ff");
    g.fillStyle = bg; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = "high"; g.drawImage(st.raw, 0, 0, S, S);
    return c;
  }
  const snapKey = (look, frame, size) => frame + size + JSON.stringify(normLook(look));
  function snapCached(look, frame, size) {
    const key = snapKey(look, frame, size); let c = snapCache.get(key);
    if (!c) { if (snapCache.size > 400) snapCache.clear(); c = snapNow(look, frame, size); snapCache.set(key, c); }
    return c;
  }
  /** Fill a canvas with a picture of the kid: at once when it is cached, otherwise a moment later (two per frame). */
  function snapInto(canvas, look, frame, size) {
    const S = size || 128, key = snapKey(look, frame, S), hit = snapCache.get(key);
    canvas.width = canvas.height = S;
    if (hit) { canvas.getContext("2d").drawImage(hit, 0, 0); return; }
    snapQ.push({ canvas, look, frame, S });
    if (snapQ.length === 1) requestAnimationFrame(pump);
  }
  function pump() {
    const vh = window.innerHeight || 800;
    for (let n = 0; n < 4 && snapQ.length; ) {
      let pick = -1;
      for (let i = 0; i < snapQ.length; ) {
        const c = snapQ[i].canvas;
        if (!c.isConnected) { snapQ.splice(i, 1); continue; }
        const r = c.getBoundingClientRect ? c.getBoundingClientRect() : null;
        if (r && r.width > 0 && r.bottom >= -80 && r.top <= vh + 80) { pick = i; break; }
        i++;
      }
      if (!snapQ.length) break;
      const q = snapQ.splice(pick >= 0 ? pick : 0, 1)[0];
      try { q.canvas.getContext("2d").drawImage(snapCached(q.look, q.frame, q.S), 0, 0); } catch (e) { /* no picture; the button still has its label */ }
      n++;
    }
    if (snapQ.length) requestAnimationFrame(pump);
  }
  /** Head-and-shoulders portrait for player cards and the name chip. Returns a data URL. */
  function portrait(look, size) {
    try { const c = snapCached(look, "bust", size || 128); return c._url || (c._url = c.toDataURL("image/png")); }
    catch (e) { return faceThumb(look, {}, size || 128).toDataURL("image/png"); }
  }
  const SUITS_BY = {};
  SUITS.forEach((s) => { SUITS_BY[s.id] = s; });
  /** Cached PNG data URL of a suit id (e.g. thumb("cat", 160)) or a full look object (thumb(look, frame, size)). */
  function thumb(lookOrSuit, frameOrSize, size) {
    const isId = typeof lookOrSuit === "string";
    const frame = typeof frameOrSize === "string" ? frameOrSize : isId ? "body" : "bust";
    const S = Math.round(U.clamp(+(typeof frameOrSize === "number" ? frameOrSize : size) || (isId ? 160 : 128), 32, 512));
    const look = isId ? { suit: SUITS_BY[lookOrSuit] ? lookOrSuit : "none", eyeStyle: "sparkle", mouth: "grin", hat: "none", scarf: "none", backpack: "none", faceItem: "none" } : lookOrSuit;
    try {
      const c = snapCached(look, frame, S);
      return c._url || (c._url = c.toDataURL("image/png"));
    } catch (e) {
      if (isId) {
        const entry = SUITS_BY[lookOrSuit] || SUITS_BY.none, c = document.createElement("canvas");
        c.width = c.height = S;
        const g = c.getContext("2d"), bg = g.createLinearGradient(0, 0, 0, S);
        bg.addColorStop(0, "#a9d8fb"); bg.addColorStop(1, "#eef8ff");
        g.fillStyle = bg; g.fillRect(0, 0, S, S);
        g.font = Math.round(S * 0.54) + "px system-ui, sans-serif";
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(entry.icon, S / 2, S * 0.54);
        return c.toDataURL("image/png");
      }
      return faceThumb(look, {}, S).toDataURL("image/png");
    }
  }

  Kid.gradeProfile = gradeProfile;
  SD.LOOK = LOOK;
  SD.Kid = { Kid, LOOK, SUITS, GEAR_SHOP, getSuitSpec, normLook, randomLook, gradeProfile, drawFace, faceThumb, portrait, thumb, snapInto, snapNow, HEAD_Y, EMOTES, EMOTE_LIST, EMOTE_PHRASES, ACC, TYPE_DEFAULTS, POLE: [POLE_L, POLE_X], makeSnowAngelMesh };
})(window.SD);
