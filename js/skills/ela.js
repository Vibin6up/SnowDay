/* Snow Day: ELA skills for grades 1-5 (DESIGN_v2 6.2, 7, 8). Card C3.
   Plug-in for SD.Q (js/core/questions.js): every skill is SD.Q.addSkill({id:"e<grade>_<name>", subject:"ela", ...}).
   - All word banks and passages are original, written for this game (winter / school / family themes).
   - inWorld:true skills keep every answer text <= 8 characters and put the whole question in the title, so games can
     show them on sled gates, fish and cocoa mugs. Passage skills are card-only.
   - Spelling / homophone / punctuation items set speakChoices:false so read-aloud never gives the answer away.
   - Passages and sentences use the .ela-* classes below (injected once as a <style>; Andika via var(--read)). */
(function (SD) {
  "use strict";
  if (!SD || !SD.Q || !SD.Q.addSkill) return;
  const Q = SD.Q;

  /* ---------- styles for sentence / passage cards ---------- */
  (function addCss() {
    if (typeof document === "undefined" || !document.head || document.getElementById("elaCss")) return;
    const st = document.createElement("style"); st.id = "elaCss";
    st.textContent = [
      ".ela-col{display:flex;flex-direction:column;align-items:center;gap:.15em;max-width:100%}",
      ".ela-word{font-family:var(--read);font-weight:700;font-size:clamp(44px,7.4vh,90px);line-height:1.1;text-align:center;white-space:nowrap}",
      ".ela-word .ela-em{margin-right:.2em}",
      ".ela-word mark,.ela-sent mark,.ela-card mark{background:#ffe27a;color:inherit;border-radius:.18em;padding:0 .08em}",
      ".ela-parts{font-family:var(--read);font-weight:700;font-size:clamp(20px,3vh,32px);color:var(--ink-2,#4a5b85)}",
      ".ela-sent{font-family:var(--read);font-weight:700;font-size:clamp(26px,4.3vh,48px);line-height:1.25;text-align:center;max-width:100%}",
      ".ela-card{font-family:var(--read);font-size:clamp(19px,2.9vh,31px);line-height:1.36;text-align:left;max-width:min(920px,100%);" +
        "padding:.4em .8em;background:#fffdf3;border:3px solid var(--ink,#1d2b4f);border-radius:18px;box-shadow:0 4px 0 rgba(29,43,79,.2)}",
      ".ela-card b{color:#1d4fa8}",
      ".qcard.g-low .ela-card{font-size:clamp(21px,3.3vh,34px)}",
      ".ela-sent .qbox,.ela-word .qbox,.ela-card .qbox{min-width:1.6em}",
      ".ela-punct{font-family:var(--read);font-weight:700;font-size:1.6em;line-height:.8}"
    ].join("\n");
    document.head.appendChild(st);
  })();

  /* ---------- helpers ---------- */
  const rnd = (n) => Math.floor(Math.random() * n);
  const pick = (a) => a[rnd(a.length)];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const sample = (a, n) => shuffle(a.slice()).slice(0, n);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const an = (w) => (/^[aeiou]/.test(w) ? "an " : "a ") + w;
  const strip = (h) => String(h).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const QB = '<span class="qbox" data-fill>?</span>';
  const blankHtml = (s) => s.replace("___", QB);
  const blankSay = (s) => s.replace(/_{3,}/g, "blank");
  const sent = (html) => `<div class="ela-sent">${html}</div>`;
  const card = (html) => `<div class="ela-card">${html}</div>`;
  const word = (html, em, parts) => `<div class="ela-col"><div class="ela-word">${em ? `<span class="ela-em">${em}</span>` : ""}${html}</div>` +
    (parts ? `<div class="ela-parts">${parts}</div>` : "") + "</div>";
  const keyOf = (a) => String(a.text).toLowerCase().trim();
  /** mk(correct, [likely mistakes in order of preference], n) -> n shuffled answers, exactly one correct, unique texts. */
  function mk(correct, wrongs, n) {
    const c = typeof correct === "object" ? Object.assign({}, correct) : { text: String(correct) };
    c.correct = true;
    const out = [c], seen = new Set([keyOf(c)]);
    for (const w0 of wrongs) {
      if (out.length >= (n || 3)) break;
      if (w0 == null || w0 === "") continue;
      const w = typeof w0 === "object" ? Object.assign({}, w0) : { text: String(w0) };
      delete w.correct;
      const k = keyOf(w); if (seen.has(k)) continue;
      seen.add(k); out.push(w);
    }
    return shuffle(out);
  }
  const nFor = (g) => (g <= 2 ? 3 : 4);
  /** pick() that avoids the last ~20 items it gave out for this bank (smaller banks: the last 60%), so a run of questions doesn't repeat. */
  const recent = {};
  function fresh(tag, arr) {
    const r = recent[tag] || (recent[tag] = []), keep = Math.min(20, Math.max(1, arr.length - 5));
    let i, g = 0;
    do { i = rnd(arr.length); } while (r.includes(i) && g++ < 60);
    r.push(i); while (r.length > keep) r.shift();
    return arr[i];
  }

  const KIDS = [["Mia", "f"], ["Leo", "m"], ["Ava", "f"], ["Noah", "m"], ["Zoe", "f"], ["Sam", "m"], ["Maya", "f"], ["Eli", "m"],
    ["Ruby", "f"], ["Omar", "m"], ["Lily", "f"], ["Jack", "m"], ["Nora", "f"], ["Ben", "m"], ["Aria", "f"], ["Max", "m"], ["Ella", "f"],
    ["Luis", "m"], ["Ivy", "f"], ["Kai", "m"], ["Grace", "f"], ["Theo", "m"], ["Hana", "f"], ["Owen", "m"], ["Sofia", "f"], ["Jamal", "m"],
    ["Priya", "f"], ["Diego", "m"], ["Chloe", "f"], ["Finn", "m"], ["Amara", "f"], ["Ezra", "m"], ["Rosa", "f"], ["Milo", "m"], ["Lena", "f"], ["Caleb", "m"]];
  /** Returns a filler: F("{N} put on {his} hat") with a random kid ({N}), two more kids ({A}, {B}) and matching pronouns. */
  function kids() {
    const [a, b, c] = sample(KIDS, 3), f = a[1] === "f";
    const map = { N: a[0], A: b[0], B: c[0], he: f ? "she" : "he", him: f ? "her" : "him", his: f ? "her" : "his",
      He: f ? "She" : "He", Him: f ? "Her" : "Him", His: f ? "Her" : "His" };
    const F = (s) => String(s).replace(/\{(N|A|B|he|him|his|He|Him|His)\}/g, (m, t) => map[t]);
    F.kid = a[0];
    return F;
  }
  const skill = (o) => Q.addSkill(Object.assign({ subject: "ela" }, SD.Standards.fields(o.id), o));

  const EM = { bat: "🦇", bed: "🛏️", bus: "🚌", bell: "🔔", bear: "🐻", book: "📖", boot: "👢", box: "📦", bug: "🐛", bike: "🚲", bee: "🐝",
    ball: "⚽", dog: "🐶", duck: "🦆", door: "🚪", deer: "🦌", doll: "🪆", fish: "🐟", fox: "🦊", feet: "🦶", fork: "🍴", fire: "🔥", goat: "🐐",
    gift: "🎁", girl: "👧", hat: "🎩", hen: "🐔", hill: "⛰️", horse: "🐴", home: "🏠", juice: "🧃", jar: "🫙", log: "🪵", leaf: "🍃",
    lion: "🦁", lips: "👄", map: "🗺️", moon: "🌕", milk: "🥛", mitten: "🧤", mug: "☕", mouse: "🐭", nest: "🪺", nose: "👃", nut: "🥜",
    pig: "🐷", pen: "🖊️", pan: "🍳", pie: "🥧", pear: "🍐", rain: "🌧️", ring: "💍", rock: "🪨", sun: "☀️", sock: "🧦", seal: "🦭",
    soap: "🧼", tent: "⛺", toy: "🧸", web: "🕸️", wind: "🌬️", cat: "🐱", coat: "🧥", cap: "🧢", cup: "🥤", ship: "🚢", sled: "🛷",
    bird: "🐦", hand: "✋", road: "🛣️", cloud: "☁️", drum: "🥁", broom: "🧹", frog: "🐸", flag: "🚩", snack: "🍿", owl: "🦉", shell: "🐚",
    dress: "👗", grass: "🌱", boat: "⛵", train: "🚂", jeep: "🚙", toad: "🐸", cake: "🎂", snake: "🐍", tree: "🌲", kite: "🪁",
    five: "5️⃣", nine: "9️⃣", ten: "🔟", six: "6️⃣", ice: "🧊", snow: "❄️", star: "⭐", glove: "🧤", bone: "🦴", cube: "🧊", rope: "🪢",
    cone: "🍦", sheep: "🐑", game: "🎲", plate: "🍽️", skate: "⛸️", light: "💡", night: "🌙", smile: "😊", flute: "🪈",
    glue: "🧴", pot: "🍲", top: "🔝", net: "🥅", sack: "🎒", lock: "🔒", pool: "🏊", ham: "🍖", gum: "🍬", arm: "💪",
    room: "🚪", van: "🚐", bun: "🍞", hut: "🛖", jet: "✈️", wig: "💇", bag: "👜", rug: "🧶", wax: "🕯️", ox: "🐂",
    kiss: "💋", glass: "🥛", swim: "🏊", lip: "👄", hug: "🤗", sit: "🪑", fan: "🪭", mop: "🧽", jam: "🍓", vest: "🦺", egg: "🥚" };

  /* ===================================================================== GRADE 1 */
  const BEGIN = { b: ["bat", "bed", "bus", "bell", "bear", "book", "boot", "box", "bug", "bike", "bee", "ball"],
    d: ["dog", "duck", "door", "doll", "deer", "dig", "desk", "dot", "dime"], f: ["fish", "fox", "fan", "feet", "fork", "fire", "fun", "fog"],
    g: ["goat", "gum", "gift", "game", "girl", "gate", "goose"], h: ["hat", "hen", "hill", "hug", "horse", "home", "hop", "hot"],
    j: ["jam", "jet", "jump", "juice", "jar", "jog"], l: ["log", "leaf", "lamp", "lion", "lake", "lips"],
    m: ["map", "mop", "moon", "milk", "mitten", "mug", "mouse"], n: ["nest", "net", "nose", "nut", "nine"],
    p: ["pig", "pen", "pan", "pie", "pup", "pot", "pear", "park"], r: ["rug", "rain", "ring", "red", "rope", "rock", "run"],
    s: ["sun", "sock", "sand", "seal", "six", "soap", "sip"], t: ["top", "tent", "toe", "tub", "ten", "toy", "tail"],
    w: ["web", "wig", "wind", "win", "wagon", "wet"] };
  const BEGIN_NEAR = { b: ["d", "p"], d: ["b", "t"], p: ["b", "t"], t: ["d", "p"], m: ["n", "w"], n: ["m", "h"], g: ["j", "d"], j: ["g", "h"],
    f: ["h", "s"], s: ["f", "t"], h: ["f", "w"], l: ["r", "w"], r: ["l", "w"], w: ["r", "l"] };
  const END = { t: ["hat", "cat", "net", "boat", "coat", "foot", "nut", "bat", "pot", "jet", "hut", "mitt"],
    d: ["bed", "red", "sled", "bird", "hand", "toad", "road", "cloud", "pond", "sand"],
    g: ["dog", "bag", "pig", "log", "rug", "mug", "frog", "bug", "flag", "wig"],
    n: ["sun", "pan", "hen", "fan", "ten", "van", "pen", "bun", "train", "moon"],
    p: ["cap", "map", "cup", "top", "mop", "ship", "lip", "jeep", "soap"], m: ["drum", "ham", "gum", "broom", "jam", "swim", "room", "arm"],
    k: ["duck", "sock", "rock", "book", "sack", "lock", "milk", "desk", "snack"], l: ["bell", "ball", "hill", "doll", "seal", "owl", "pool", "shell"],
    x: ["box", "fox", "six", "wax", "ox"], s: ["bus", "dress", "glass", "grass", "kiss", "mess"] };
  const END_NEAR = { t: ["d", "p"], d: ["t", "g"], g: ["k", "d"], k: ["g", "t"], n: ["m", "l"], m: ["n", "p"], p: ["t", "m"], l: ["n", "d"], s: ["t", "k"], x: ["k", "g"] };
  // "fox" ends in the sounds /k/ + /s/, so it also ends like "bus": x and s words are never offered against each other
  const END_SAME = { s: "x", x: "s" };

  function soundQ(groups, near, where) {
    const L = pick(Object.keys(groups)), [w, c] = sample(groups[L], 2);
    const others = Object.keys(groups).filter((k) => k !== L && !(where === "end" && k === END_SAME[L]));
    const nearL = near[L].filter((k) => groups[k]);
    const wrongs = [pick(groups[pick(nearL)]), pick(groups[pick(others)]), pick(groups[pick(others)]), pick(groups[pick(others)])];
    const sound = L === "x" ? "ks" : L;
    return {
      title: `Which word ${where}s like “${w}”?`,
      speak: `Which word ${where}s with the same sound as ${w}?`,
      body: word(w, EM[w]),
      answers: mk(c, wrongs, 3),
      explain: `“${w}” and “${c}” both ${where} with the “${sound}” sound.`
    };
  }
  skill({ id: "e1_begin", name: "Beginning sounds", grades: [1], group: "Reading Foundations: Phonics",
    inWorld: true, make: () => soundQ(BEGIN, BEGIN_NEAR, "start") });
  skill({ id: "e1_ending", name: "Ending sounds", grades: [1], group: "Reading Foundations: Phonics",
    inWorld: true, make: () => soundQ(END, END_NEAR, "end") });

  const BLENDS = [["sl", "ed", "🛷"], ["sl", "ide", "🛝"], ["sl", "oth", "🦥"], ["sl", "eep", "😴"], ["sn", "ow", "❄️"], ["sn", "ail", "🐌"],
    ["sn", "ake", "🐍"], ["sn", "eeze", "🤧"], ["sn", "owman", "⛄"], ["st", "ar", "⭐"], ["st", "op", "🛑"], ["st", "orm", "⛈️"], ["st", "one", "🪨"],
    ["sk", "ate", "⛸️"], ["sk", "i", "🎿"], ["sk", "unk", "🦨"], ["sp", "oon", "🥄"], ["sp", "ider", "🕷️"], ["sp", "onge", "🧽"],
    ["fr", "og", "🐸"], ["fr", "ies", "🍟"], ["fr", "own", "☹️"], ["tr", "ee", "🌲"], ["tr", "uck", "🚚"], ["tr", "ain", "🚂"], ["tr", "ophy", "🏆"],
    ["dr", "um", "🥁"], ["dr", "ess", "👗"], ["dr", "agon", "🐉"], ["dr", "op", "💧"], ["gr", "apes", "🍇"], ["gr", "in", "😁"], ["gr", "ass", "🌱"],
    ["br", "ead", "🍞"], ["br", "oom", "🧹"], ["br", "ick", "🧱"], ["br", "idge", "🌉"], ["br", "ain", "🧠"], ["cr", "ab", "🦀"], ["cr", "own", "👑"],
    ["cr", "ayon", "🖍️"], ["bl", "ue", "💙"], ["bl", "ack", "⬛"], ["cl", "ock", "🕰️"], ["cl", "oud", "☁️"], ["cl", "own", "🤡"], ["cl", "ap", "👏"],
    ["fl", "ag", "🚩"], ["fl", "ower", "🌸"], ["fl", "amingo", "🦩"], ["gl", "ove", "🧤"], ["gl", "asses", "👓"], ["gl", "obe", "🌍"],
    ["pl", "ane", "✈️"], ["pl", "ate", "🍽️"], ["pl", "ant", "🪴"], ["pl", "ug", "🔌"]];
  const ALL_BLENDS = [...new Set(BLENDS.map((b) => b[0]))];
  skill({ id: "e1_blends", name: "Consonant blends", grades: [1, 2], group: "Reading Foundations: Phonics", inWorld: true,
    make() {
      const [b, rest, em] = fresh("BLENDS", BLENDS), w = b + rest;
      const near = shuffle(ALL_BLENDS.filter((x) => x !== b && (x[0] === b[0] || x[1] === b[1])));
      return {
        title: `${em} __${rest}: which letters start it?`,
        speak: `Listen: ${w}. Which two letters make the sound at the start of ${w}?`,
        speakChoices: false,
        body: word(QB + rest, em),
        answers: mk(b, near.concat(shuffle(ALL_BLENDS.slice())), 3),
        explain: `“${w}” starts with “${b}”: ${b[0]} and ${b[1]} blend together.`
      };
    } });

  const VOW = {
    short: { a: ["cat", "hat", "map", "bag", "fan", "jam", "hand", "flag", "sack"], e: ["bed", "red", "ten", "hen", "sled", "pet", "net", "vest", "web", "egg"],
      i: ["pig", "sit", "fish", "mitt", "hill", "kid", "win", "six", "lip", "wig"], o: ["dog", "pot", "sock", "fox", "top", "hop", "log", "mop", "box", "frog"],
      u: ["bus", "cup", "sun", "rug", "duck", "mud", "hug", "bug", "drum", "nut"] },
    long: { a: ["cake", "snake", "rain", "gate", "plate", "skate", "game", "tail", "day", "train"], e: ["tree", "feet", "leaf", "bee", "sheep", "meat", "team", "seal", "green", "three"],
      i: ["kite", "bike", "nine", "ice", "slide", "five", "pie", "light", "night", "smile"], o: ["boat", "snow", "coat", "rope", "nose", "home", "cone", "toast", "bone", "goat"],
      u: ["cube", "mule", "cute", "huge", "flute", "glue", "tube", "use"] } };
  let vowBag = [];
  /** "long" or "short", dealt from a small shuffled bag so both come up equally often. */
  const nextLen = () => { if (!vowBag.length) vowBag = shuffle(["long", "long", "short", "short"]); return vowBag.pop(); };
  // before n, many speakers say short e and short i the same (pen / pin), so those words never get the other one as a choice
  const vowMixes = (w, v, x) => /n$/.test(w) && (v === "e" || v === "i") && (x === "e" || x === "i");
  /** The long u in glue, flute and tube says "oo", not its name. */
  const longWhy = (v, ...ws) => (ws.some((w) => ["glue", "flute", "tube"].includes(w)) ? `the ${v} makes its long sound` : `the ${v} says its name`);
  skill({ id: "e1_vowels", name: "Short and long vowels", grades: [1, 2], group: "Reading Foundations: Phonics", inWorld: true,
    make(grade) {
      const v = pick(["a", "e", "i", "o", "u"]), len = nextLen(), other = len === "long" ? "short" : "long";
      if (Math.random() < 0.3) {                     // name the sound: right letter + wrong length, and right length + wrong letter
        const w = fresh(len + v, VOW[len][v]), v2 = pick(["a", "e", "i", "o", "u"].filter((x) => x !== v && !(len === "short" && vowMixes(w, v, x))));
        return { title: `Which vowel sound is in “${w}”?`, speak: `Listen: ${w}. Which vowel sound do you hear in ${w}?`,
          body: word(w, EM[w]), answers: mk(`${len} ${v}`, [`${other} ${v}`, `${len} ${v2}`], 3),
          explain: len === "long" ? `In “${w}” ${longWhy(v, w)}, so it is a long ${v}.` : `In “${w}” the ${v} is quick, like in “${VOW.short[v].find((x) => x !== w)}”. That is a short ${v}.` };
      }
      const [ex, c] = sample(VOW[len][v], 2);
      return { title: `Which word has a ${len} ${v}, like “${ex}”?`, speak: `Which word has the ${len} ${v} sound, like in ${ex}?`,
        body: word(ex, EM[ex]), answers: mk(c, sample(VOW[other][v], 2), 3),
        explain: len === "long" ? `“${c}” has a long ${v}: ${longWhy(v, c, ex)}, like in “${ex}”.` : `“${c}” has a short ${v}, like in “${ex}”.` };
    } });

  const RHYME = [["cat", "hat", "bat", "mat", "flat", "sat"], ["dog", "log", "frog", "fog", "jog"], ["snow", "glow", "blow", "slow", "grow", "show"],
    ["sled", "red", "bed", "fed", "shed"], ["cake", "lake", "snake", "flake", "bake", "shake"], ["ice", "mice", "nice", "rice", "slice"],
    ["hill", "fill", "chill", "still", "spill"], ["bug", "mug", "hug", "rug", "plug"], ["hot", "pot", "dot", "spot", "got"],
    ["sing", "ring", "king", "wing", "swing"], ["tree", "bee", "see", "free", "three"], ["boat", "coat", "goat", "float"], ["sun", "fun", "run", "bun"],
    ["top", "hop", "mop", "stop", "drop"], ["cap", "map", "nap", "clap", "snap"], ["star", "car", "jar", "far"], ["fish", "dish", "wish"],
    ["cold", "gold", "hold", "fold"], ["night", "light", "bright", "kite"], ["bear", "pear", "chair", "hair"], ["pen", "hen", "ten", "men"]];
  const vowel1 = (w) => (w.match(/[aeiou]/) || [""])[0];
  skill({ id: "e1_rhyme", name: "Rhyming words", grades: [1], group: "Reading Foundations: Phonological Awareness", inWorld: true,
    make() {
      const fam = fresh("RHYME", RHYME), [w, r] = sample(fam, 2);
      const pool = [...new Set(RHYME.filter((f) => !f.includes(w)).flat())].filter((x) => !fam.includes(x));
      const score = (x) => (x[0] === w[0] ? 2 : 0) + (vowel1(x) === vowel1(w) ? 1 : 0) + (x.slice(0, 2) === r.slice(0, 2) ? 1 : 0) + Math.random() * 1.5;
      const near = pool.sort((a, b) => score(b) - score(a)).slice(0, 4);
      return { title: `Which word rhymes with “${w}”?`, speak: `Which word rhymes with ${w}?`, body: word(w, EM[w]),
        answers: mk(r, shuffle(near.slice(0, 2)).concat(near.slice(2)), 3), explain: `“${w}” and “${r}” rhyme. They end with the same sound.` };
    } });

  const SIGHT_SETS = [["said", "sad", "sand"], ["was", "saw", "way"], ["the", "then", "they"], ["they", "then", "them"], ["where", "were", "there"],
    ["come", "came", "cone"], ["what", "that", "want"], ["of", "off", "for"], ["you", "your", "yes"], ["went", "want", "when"], ["have", "hive", "gave"],
    ["from", "form", "frog"], ["could", "cloud", "cold"], ["here", "her", "herd"], ["who", "how", "why"], ["does", "goes", "dose"], ["one", "own", "on"],
    ["play", "pay", "plan"], ["look", "took", "lock"], ["like", "lake", "bike"], ["some", "same", "come"], ["many", "man", "may"], ["friend", "fried", "find"],
    ["very", "every", "ever"], ["put", "but", "pot"], ["said", "sail", "slid"], ["again", "gain", "agent"], ["because", "became", "beside"], ["give", "five", "gave"]];
  const SIGHT_SENT = [["We ___ to the park.", "went", ["want", "when"]], ["___ is my sled?", "Where", ["Were", "There"]], ["Can you ___ tag with me?", "play", ["pay", "clay"]],
    ["___ at the big snowman!", "Look", ["Took", "Lock"]], ["Dad ___ it is cold.", "said", ["sad", "sand"]], ["The cat ___ on the mat.", "was", ["saw", "way"]],
    ["Do you ___ hot cocoa?", "like", ["lake", "bike"]], ["I have ___ sled.", "one", ["own", "on"]], ["Please ___ here.", "come", ["came", "cone"]],
    ["___ is your name?", "What", ["That", "Want"]], ["I am ___ happy!", "very", ["every", "ever"]], ["Can I have ___ cookies?", "some", ["same", "come"]],
    ["Thank ___ for the gift.", "you", ["your", "yes"]], ["This is ___ coat.", "my", ["me", "may"]], ["Is this ___ hat?", "your", ["you", "yes"]],
    ["___ is a fox!", "There", ["Where", "Three"]], ["We ___ going home.", "are", ["our", "ate"]], ["I ___ a red sled.", "have", ["hive", "half"]],
    ["He ___ to school.", "goes", ["does", "dose"]], ["___ wants cocoa?", "Who", ["How", "Why"]], ["Put the box ___.", "down", ["dawn", "own"]],
    ["Look ___ the window.", "out", ["our", "oat"]], ["Come ___ me!", "with", ["wish", "white"]], ["My mom and I ___ friends.", "are", ["art", "ear"]],
    ["I can ___ the bus!", "see", ["sea", "she"]], ["The dog ran ___ the hill.", "up", ["us", "cup"]], ["She ___ me a hug.", "gave", ["have", "game"]]];
  // "I can ___ the bus" uses "sea" as a spelling trap; speakChoices is false so the sound never gives it away.
  skill({ id: "e1_sight", name: "Sight words", grades: [1], group: "Reading Foundations: Word Recognition", inWorld: true,
    make() {
      if (Math.random() < 0.25) {
        const set = fresh("SIGHT_SETS", SIGHT_SETS), w = set[0];
        return { title: `Find the word: “${w}”`, speak: `Find the word ${w}.`, speakChoices: false,
          answers: mk(w, set.slice(1), 3), explain: `This is the word “${w}”. Look at every letter.` };
      }
      const [s, w, wr] = fresh("SIGHT_SENT", SIGHT_SENT);
      return { title: s, speak: `Which word fits? ${blankSay(s)}`, speakChoices: false, body: sent(blankHtml(s)),
        answers: mk(w, wr, 3), explain: `“${s.replace("___", w)}” The word is “${w}”.` };
    } });

  const P_Q = ["Do you like snow", "Can we go sledding", "Where is my hat", "Is it cold outside", "Will {A} come too", "What time is it", "Who made this snowman",
    "Are your boots wet", "Can I have more cocoa", "Why is the bus late", "How many sleds are there", "Did {N} find the mitten", "Is school closed today",
    "May I go outside", "Where did the dog go", "Do you want to build a fort"];
  // every one opens with a strong-feeling word: a plain statement like We won the race could also end with a period
  const P_E = ["Wow, look at all that snow", "Oh no, watch out for the ice", "Hooray, it is a snow day", "Yikes, that is cold", "Eek, look out", "Oh no, my cocoa spilled",
    "Help, I am stuck in the snow", "Wow, that sled is fast", "Hooray, we won the race", "Yay, {A} is here", "Stop, the bus is coming", "Ouch, that snowball hurt"];
  const P_S = ["{N} has a red sled", "The snow is soft", "We made a snowman", "My mittens are wet", "The bus is yellow", "I like hot cocoa", "{A} is my friend",
    "It is cold today", "The dog ran in the snow", "Mom made soup", "The cat is asleep", "We read a book at school", "{N} lives on my street", "The hat is blue"];
  const PUNCT = [{ text: ".", html: '<span class="ela-punct">.</span>', say: "period" }, { text: "?", html: '<span class="ela-punct">?</span>', say: "question mark" },
    { text: "!", html: '<span class="ela-punct">!</span>', say: "exclamation mark" }];
  skill({ id: "e1_punctuation", name: "End punctuation . ? !", grades: [1, 2], group: "Writing: Conventions", inWorld: false,
    make() {
      const F = kids(), k = rnd(3), s = F(fresh("P" + k, [P_S, P_Q, P_E][k]));
      const why = ["It tells something, so it ends with a period.", "It asks something, so it ends with a question mark.", "It shows a strong feeling, so it ends with an exclamation mark."][k];
      return { title: "Which mark goes at the end?", speak: `Which mark goes at the end? ${s}`, speakChoices: true,
        body: sent(`${s}${QB}`), answers: mk(PUNCT[k], PUNCT.filter((p, i) => i !== k), 3), explain: why };
    } });

  const SYN = [["big", "large", "small"], ["little", "small", "big"], ["happy", "glad", "sad"], ["cold", "chilly", "hot"], ["fast", "quick", "slow"],
    ["yell", "shout", "whisper"], ["start", "begin", "end"], ["shut", "close", "open"], ["mad", "angry", "calm"], ["sick", "ill", "well"],
    ["sleepy", "tired", "awake"], ["quiet", "silent", "loud"], ["wet", "damp", "dry"], ["kind", "nice", "mean"], ["laugh", "giggle", "cry"],
    ["scared", "afraid", "brave"], ["near", "close", "far"], ["tiny", "little", "huge"], ["end", "finish", "start"], ["toss", "throw", "catch"],
    ["smile", "grin", "frown"], ["gift", "present", ""], ["rock", "stone", ""], ["jump", "hop", ""], ["road", "street", ""], ["shout", "holler", "whisper"],
    ["pretty", "lovely", ""], ["rich", "wealthy", "poor"], ["hurry", "rush", "wait"], ["look", "see", ""], ["sad", "upset", "happy"]];
  const ANT = [["hot", "cold", "warm"], ["up", "down", "high"], ["big", "small", "large"], ["wet", "dry", "damp"], ["open", "shut", ""], ["day", "night", "noon"],
    ["fast", "slow", "quick"], ["happy", "sad", "glad"], ["in", "out", "inside"], ["top", "bottom", ""], ["full", "empty", "stuffed"], ["loud", "quiet", "noisy"],
    ["soft", "hard", "fluffy"], ["first", "last", "early"], ["go", "stop", "run"], ["old", "new", ""], ["win", "lose", ""], ["give", "take", "share"],
    ["push", "pull", "shove"], ["laugh", "cry", "giggle"], ["over", "under", "above"], ["early", "late", ""], ["short", "tall", "little"], ["sink", "float", ""],
    ["awake", "asleep", ""], ["before", "after", ""], ["smile", "frown", "grin"], ["near", "far", "close"], ["dark", "light", "dim"], ["clean", "dirty", "neat"],
    ["front", "back", ""], ["left", "right", ""], ["thick", "thin", ""], ["empty", "full", "bare"]];
  const SYN_WORDS = [...new Set(SYN.flat().concat(ANT.flat()).filter(Boolean))];
  // words that mean nearly the same; a random distractor never comes from the answer's or the target's cluster
  const CLUSTERS = [["big", "large", "huge", "tall"], ["small", "little", "tiny", "short"], ["happy", "glad"], ["sad", "upset"], ["cold", "chilly"],
    ["hot", "warm"], ["fast", "quick"], ["slow"], ["yell", "shout", "holler", "loud", "noisy"], ["whisper", "quiet", "silent"], ["start", "begin", "first", "early", "go"],
    ["end", "finish", "last", "late", "stop"], ["shut", "close"], ["open"], ["mad", "angry"], ["calm"], ["sick", "ill"], ["well"], ["sleepy", "tired", "asleep"],
    ["awake"], ["wet", "damp"], ["dry"], ["kind", "nice", "share", "give"], ["mean"], ["laugh", "giggle", "smile", "grin"], ["cry", "frown"],
    ["scared", "afraid"], ["brave"], ["near", "close"], ["far"], ["toss", "throw"], ["catch"], ["gift", "present"], ["rock", "stone"], ["jump", "hop"],
    ["road", "street"], ["pretty", "lovely"], ["rich", "wealthy"], ["poor"], ["hurry", "rush", "run"], ["wait"], ["look", "see"],
    ["up", "over", "above", "top", "high"], ["down", "under", "below", "bottom"], ["in", "inside"], ["out"], ["soft", "fluffy"], ["hard"],
    ["full", "stuffed"], ["empty", "bare"], ["dark", "dim"], ["light"], ["clean", "neat"], ["dirty"], ["push", "shove"], ["pull"], ["thick"], ["thin"],
    ["day", "noon"], ["night"], ["new"], ["old"], ["win"], ["lose"], ["take"], ["before"], ["after"], ["sink"], ["float"], ["front"], ["back"], ["left"], ["right"],
    // looser matches that would still be a fair answer to the same question ("soft" is also the opposite of "loud")
    ["mad", "angry", "upset"], ["sad", "mad", "angry", "cry", "frown"], ["soft", "quiet", "silent", "calm"], ["hard", "loud", "noisy"], ["yell", "shout", "holler", "cry"],
    ["end", "finish", "close"], ["hurry", "rush", "fast", "quick", "run"], ["pretty", "lovely", "nice"], ["stop", "wait"], ["tall", "high"]];
  const related = (x, y) => x === y || CLUSTERS.some((c) => c.includes(x) && c.includes(y));
  const isOpp = (x, y) => ANT.some((p) => (p[0] === x && p[1] === y) || (p[1] === x && p[0] === y)) || SYN.some((p) => (p[0] === x && p[2] === y) || (p[2] === x && p[0] === y));
  skill({ id: "e1_synonyms", name: "Synonyms and antonyms", grades: [1, 2], group: "Reading Comprehension: Vocabulary", inWorld: true,
    make() {
      if (Math.random() < 0.5) {
        const [w, s, a] = fresh("SYN", SYN), ok = (x) => !related(x, w) && !related(x, s) && x !== a;
        return { title: `Which word means almost the same as “${w}”?`, speak: `Which word means almost the same as ${w}?`, body: word(w),
          answers: mk(s, [a].concat(shuffle(SYN_WORDS.filter(ok))), 3), explain: `“${w}” and “${s}” mean almost the same thing.` };
      }
      const [w, o, n] = fresh("ANT", ANT), ok = (x) => !related(x, w) && !related(x, o) && !isOpp(x, w) && x !== n;
      return { title: `Which word means the opposite of “${w}”?`, speak: `Which word means the opposite of ${w}?`, body: word(w),
        answers: mk(o, [n].concat(shuffle(SYN_WORDS.filter(ok))), 3), explain: `“${w}” and “${o}” are opposites.` };
    } });

  /* ===================================================================== GRADE 2 */
  // [word, vowel team, emoji]
  const TEAMS = [["rain", "ai", "🌧️"], ["snail", "ai", "🐌"], ["mail", "ai", "📬"], ["paint", "ai", "🎨"], ["train", "ai", "🚂"], ["chain", "ai", "⛓️"],
    ["nail", "ai", "💅"], ["crayon", "ay", "🖍️"], ["hay", "ay", "🌾"], ["play", "ay", "🛝"], ["day", "ay", "🌞"], ["tree", "ee", "🌲"], ["feet", "ee", "🦶"],
    ["sheep", "ee", "🐑"], ["bee", "ee", "🐝"], ["cheese", "ee", "🧀"], ["wheel", "ee", "🛞"], ["sleep", "ee", "😴"], ["green", "ee", "🟢"],
    ["leaf", "ea", "🍃"], ["seal", "ea", "🦭"], ["peach", "ea", "🍑"], ["beach", "ea", "🏖️"], ["tea", "ea", "🍵"], ["meat", "ea", "🍖"], ["eagle", "ea", "🦅"],
    ["boat", "oa", "⛵"], ["coat", "oa", "🧥"], ["goat", "oa", "🐐"], ["road", "oa", "🛣️"], ["soap", "oa", "🧼"], ["toast", "oa", "🍞"],
    ["snow", "ow", "❄️"], ["bowl", "ow", "🥣"], ["window", "ow", "🪟"], ["rainbow", "ow", "🌈"], ["light", "igh", "💡"], ["night", "igh", "🌙"],
    ["flashlight", "igh", "🔦"], ["pie", "ie", "🥧"], ["tie", "ie", "👔"], ["fries", "ie", "🍟"], ["moon", "oo", "🌕"], ["spoon", "oo", "🥄"],
    ["boot", "oo", "👢"], ["broom", "oo", "🧹"], ["pool", "oo", "🏊"], ["tooth", "oo", "🦷"], ["stew", "ew", "🍲"], ["news", "ew", "📰"], ["blue", "ue", "💙"]];
  const TEAM_SOUND = { ai: "A", ay: "A", ee: "E", ea: "E", oa: "O", ow: "O", igh: "I", ie: "I", oo: "U", ew: "U", ue: "U" };
  const SOUND_NAME = { A: "long a", E: "long e", O: "long o", I: "long i", U: "oo" };
  skill({ id: "e2_vowelteams", name: "Vowel teams", grades: [2], group: "Reading Foundations: Phonics", inWorld: true,
    make() {
      const [w, t, em] = fresh("TEAMS", TEAMS), at = w.lastIndexOf(t), pre = w.slice(0, at), post = w.slice(at + t.length);
      const wrongs = shuffle(Object.keys(TEAM_SOUND).filter((x) => TEAM_SOUND[x] !== TEAM_SOUND[t]));
      return { title: `${em} ${pre}__${post}: which letters go in?`, speak: `Listen: ${w}. Which vowel team finishes the word ${w}?`, speakChoices: false,
        body: word(pre + QB + post, em), answers: mk(t, wrongs, 3), explain: `“${w}” is spelled ${w.split("").join("-")}. The “${t}” team makes the ${SOUND_NAME[TEAM_SOUND[t]]} sound.` };
    } });

  const RCTL = [["car", "ar", "🚗"], ["star", "ar", "⭐"], ["jar", "ar", "🫙"], ["scarf", "ar", "🧣"], ["shark", "ar", "🦈"], ["farm", "ar", "🚜"],
    ["guitar", "ar", "🎸"], ["arm", "ar", "💪"], ["cart", "ar", "🛒"], ["yarn", "ar", "🧶"], ["corn", "or", "🌽"], ["fork", "or", "🍴"], ["horn", "or", "📯"],
    ["storm", "or", "⛈️"], ["horse", "or", "🐴"], ["unicorn", "or", "🦄"], ["popcorn", "or", "🍿"], ["spider", "er", "🕷️"], ["tiger", "er", "🐯"],
    ["water", "er", "💧"], ["letter", "er", "✉️"], ["flower", "er", "🌸"], ["bird", "ir", "🐦"], ["girl", "ir", "👧"], ["shirt", "ir", "👕"],
    ["circle", "ir", "⭕"], ["first", "ir", "🥇"], ["turtle", "ur", "🐢"], ["purse", "ur", "👛"], ["burger", "ur", "🍔"], ["surf", "ur", "🏄"],
    ["church", "ur", "⛪"], ["purple", "ur", "🟣"]];
  const ERISH = ["er", "ir", "ur"];
  skill({ id: "e2_rcontrolled", name: "R-controlled vowels", grades: [2, 3], group: "Reading Foundations: Phonics", inWorld: true,
    make() {
      const [w, r, em] = fresh("RCTL", RCTL), at = w.indexOf(r), pre = w.slice(0, at), post = w.slice(at + 2);
      const same = ERISH.includes(r) ? pick(ERISH.filter((x) => x !== r)) : (r === "ar" ? "or" : "ar");
      const other = ERISH.includes(r) ? pick(["ar", "or"]) : pick(ERISH);
      return { title: `${em} ${pre}__${post}: which letters go in?`, speak: `Listen: ${w}. Which letters finish the word ${w}?`, speakChoices: false,
        body: word(pre + QB + post, em), answers: mk(r, [same, other], 3),
        explain: ERISH.includes(r) ? `“${w}” is spelled with “${r}”. Er, ir, and ur can sound the same, so remember the spelling.` : `“${w}” is spelled with “${r}”, like in “${r === "ar" ? "car" : "corn"}”.` };
    } });

  const COMPOUND = [["snow", "man"], ["snow", "ball"], ["snow", "flake"], ["cup", "cake"], ["pop", "corn"], ["sun", "shine"], ["rain", "bow"], ["bed", "time"],
    ["back", "pack"], ["foot", "ball"], ["mail", "box"], ["dog", "house"], ["gold", "fish"], ["pan", "cake"], ["bath", "tub"], ["rain", "coat"], ["snow", "suit"],
    ["fire", "place"], ["sail", "boat"], ["star", "fish"], ["birth", "day"], ["home", "work"], ["lunch", "box"], ["ear", "muffs"], ["sun", "flower"],
    ["tooth", "brush"], ["play", "ground"], ["butter", "fly"], ["moon", "light"], ["sea", "shell"], ["base", "ball"], ["hair", "cut"], ["note", "book"],
    ["door", "bell"], ["sand", "box"], ["blue", "berry"], ["pine", "cone"], ["snow", "plow"], ["ice", "berg"], ["head", "band"]];
  const NOT_COMPOUND = ["winter", "mitten", "kitten", "jacket", "pencil", "happy", "rabbit", "pocket", "yellow", "puppy", "candle", "sister", "chilly",
    "snowy", "sleepy", "frosty", "skating", "sledding", "muffin", "hammer", "basket", "circle", "purple", "jumping", "freezing", "teacher", "silly", "cozy"];
  skill({ id: "e2_compound", name: "Compound words", grades: [2], group: "Reading Foundations: Word Analysis", inWorld: false,
    make() {
      const [a, b] = fresh("COMPOUND", COMPOUND), w = a + b, k = rnd(3);
      if (k === 0) {
        const wr = sample(NOT_COMPOUND, 2);
        return { title: "Which word is a compound word?", speak: "Which word is a compound word, made of two smaller words?",
          answers: mk(w, wr, 3), explain: `“${w}” is made of two words: ${a} + ${b}.` };
      }
      const firstPart = k === 1, others = shuffle(COMPOUND.map((p) => p[firstPart ? 0 : 1]));
      const eq = firstPart ? `${QB} + ${b} = ${w}` : `${a} + ${QB} = ${w}`;
      const say = firstPart ? `What word plus ${b} makes ${w}?` : `${a} plus what word makes ${w}?`;
      return { title: firstPart ? `___ + ${b} = ${w}` : `${a} + ___ = ${w}`, speak: say, body: sent(eq),
        answers: mk(firstPart ? a : b, others, 3), explain: `${a} + ${b} = ${w}.` };
    } });

  const CONTR = [["do not", "don't"], ["cannot", "can't"], ["is not", "isn't"], ["I am", "I'm"], ["it is", "it's"], ["we are", "we're"], ["they are", "they're"],
    ["you are", "you're"], ["she is", "she's"], ["he is", "he's"], ["I will", "I'll"], ["we will", "we'll"], ["did not", "didn't"], ["was not", "wasn't"],
    ["are not", "aren't"], ["have not", "haven't"], ["does not", "doesn't"], ["could not", "couldn't"], ["let us", "let's"], ["I have", "I've"],
    ["will not", "won't"], ["she will", "she'll"], ["they will", "they'll"], ["were not", "weren't"], ["has not", "hasn't"], ["you will", "you'll"], ["would not", "wouldn't"]];
  const LOOKALIKE = { "we're": "were", "it's": "its", "we'll": "well", "she'll": "shell", "let's": "lets", "you're": "your", "they're": "their", "won't": "want" };
  /** How many letters the apostrophe replaces: "they will" -> "they'll" drops 2. */
  const dropped = (long, short) => long.replace(/ /g, "").length - short.replace("'", "").length;
  function badApostrophe(s) {
    const out = [s.replace("'", "")], p = s.indexOf("'"), bare = out[0];
    if (p - 1 >= 1) out.push(bare.slice(0, p - 1) + "'" + bare.slice(p - 1));
    if (s === "won't") out.push("willn't");
    return out;
  }
  skill({ id: "e2_contractions", name: "Contractions", grades: [2, 3], group: "Reading Foundations: Word Analysis", inWorld: true,
    make(grade) {
      const it = fresh("CONTR", CONTR), [long, short] = it, n = nFor(grade), first = long.split(" ")[0], second = long.split(" ")[1];
      const rel = shuffle(CONTR.filter((c) => c !== it && (c[0].split(" ")[0] === first || c[0].split(" ")[1] === second)));
      const wr = [LOOKALIKE[short]].concat(rel.map((c) => c[0])).filter((x) => x && x.length <= 8);
      if (Math.random() < 0.65 || long.length > 8 || wr.length < 2) {
        return { title: `Which is the contraction for “${long}”?`, speak: `Which is the short way to write ${long}?`, speakChoices: false,
          body: word(`${long} → ${QB}`), answers: mk(short, shuffle(badApostrophe(short)).concat(rel.map((c) => c[1])), n),
          explain: `“${long}” becomes “${short}”. The apostrophe takes the place of the missing letter${dropped(long, short) > 1 ? "s" : ""}.${short === "won't" ? " The spelling changes too: will turns into wo." : ""}` };
      }
      return { title: `What does “${short}” mean?`, speak: `What does the contraction ${short} mean?`, speakChoices: false,
        body: word(`${short} → ${QB}`), answers: mk(long, wr, n), explain: `“${short}” is short for “${long}”.` };
    } });

  // [one, many, wrong, wrong]
  const PLURAL = [["mitten", "mittens", "mittenes"], ["sled", "sleds", "sledes"], ["boot", "boots", "bootes"], ["hat", "hats", "hates"], ["tree", "trees", "treess"],
    ["box", "boxes", "boxs"], ["fox", "foxes", "foxs"], ["dish", "dishes", "dishs"], ["brush", "brushes", "brushs"], ["lunch", "lunches", "lunchs"],
    ["bench", "benches", "benchs"], ["wish", "wishes", "wishs"], ["peach", "peaches", "peachs"], ["inch", "inches", "inchs"], ["glass", "glasses", "glasss"],
    ["puppy", "puppies", "puppys"], ["bunny", "bunnies", "bunnys"], ["berry", "berries", "berrys"], ["baby", "babies", "babys"], ["pony", "ponies", "ponys"],
    ["story", "stories", "storys"], ["penny", "pennies", "pennys"], ["cherry", "cherries", "cherrys"], ["mouse", "mice", "mouses"], ["child", "children", "childs"],
    ["foot", "feet", "foots"], ["tooth", "teeth", "tooths"], ["goose", "geese", "gooses"], ["man", "men", "mans"], ["woman", "women", "womans"],
    ["leaf", "leaves", "leafs"], ["wolf", "wolves", "wolfs"], ["knife", "knives", "knifes"], ["elf", "elves", "elfs"], ["snowman", "snowmen", "snowmans"],
    ["sheep", "sheep", "sheeps"], ["deer", "deer", "deers"], ["moose", "moose", "mooses"]];
  const PL_EM = { mitten: "🧤", sled: "🛷", boot: "👢", hat: "🎩", tree: "🌲", box: "📦", fox: "🦊", dish: "🍽️", brush: "🖌️", lunch: "🥪", wish: "🌠",
    peach: "🍑", glass: "🥛", puppy: "🐶", bunny: "🐰", berry: "🍓", baby: "👶", pony: "🐴", story: "📖", penny: "🪙", cherry: "🍒", mouse: "🐭",
    child: "🧒", foot: "🦶", tooth: "🦷", goose: "🪿", man: "👨", woman: "👩", leaf: "🍃", wolf: "🐺", knife: "🔪", elf: "🧝", snowman: "⛄",
    sheep: "🐑", deer: "🦌", moose: "🫎" };
  skill({ id: "e2_plurals", name: "Singular and plural nouns", grades: [2, 3], group: "Writing: Conventions", inWorld: true,
    make(grade) {
      const [one, many, bad] = fresh("PLURAL", PLURAL), num = pick(["two", "three", "four", "five", "six"]);
      const wr = [bad, one, one + "s", one + "es", one.replace(/y$/, "ies")].filter((x) => x !== many && x.length <= 8);
      return { title: `One ${one}, ${num} ___?`, speak: `One ${one}. ${cap(num)} what? Which word means more than one ${one}?`, speakChoices: false,
        body: sent(`one ${PL_EM[one] || ""} ${one} → ${num} ${QB}`), answers: mk(many, wr, nFor(grade)),
        explain: many === one ? `“${one}” stays the same: one ${one}, ${num} ${many}.` : `One ${one}, ${num} ${many}.` +
          (/ies$/.test(many) ? " Change y to i and add -es." : /es$/.test(many) && !/ves$/.test(many) ? " Add -es after s, x, ch, or sh." : many.endsWith("s") && !/ves$/.test(many) ? "" : " This word changes in a special way.") };
    } });

  const A2 = {
    un: ["happy", "kind", "fair", "safe", "even", "sure", "real", "tidy", "lucky", "wise", "true", "clean", "done", "seen"],
    re: ["read", "paint", "fill", "build", "tell", "write", "play", "start", "heat", "wrap", "pack", "use", "do", "make", "count", "tie", "visit", "check", "plant", "wash"],
    ful: ["care", "joy", "hope", "fear", "cheer", "color", "peace", "power", "play", "rest", "thank"]
  };
  const A2_MEAN = { un: (b) => `not ${b}`, re: (b) => `${b} again`, ful: (b) => `full of ${b === "thank" ? "thanks" : b}` };
  const A2_WORD = { un: (b) => "un" + b, re: (b) => "re" + b, ful: (b) => b + "ful" };
  skill({ id: "e2_affixmeaning", name: "Prefixes and suffixes un- re- -ful (meaning)", grades: [2], group: "Reading Foundations: Word Analysis",
    inWorld: false,
    make() {
      const af = pick(["un", "re", "ful"]), b = fresh("a2" + af, A2[af]), w = A2_WORD[af](b);
      const wrong = af === "un" ? [`${b} again`, `very ${b}`] : af === "re" ? [`not ${b}`, `${b} one time`] : [`${b} again`, `no ${b}`];
      const marked = af === "ful" ? `${b}<mark>ful</mark>` : `<mark>${af}</mark>${b}`;
      return { title: `What does “${w}” mean?`, speak: `What does ${w} mean?`, body: word(marked, "", af === "ful" ? `${b} + ful` : `${af} + ${b}`),
        answers: mk(A2_MEAN[af](b), wrong, 3),
        explain: { un: `“Un-” means not. “${w}” means not ${b}.`, re: `“Re-” means again. “${w}” means ${b} again.`, ful: `“-ful” means full of. “${w}” means ${A2_MEAN.ful(b)}.` }[af] };
    } });
  skill({ id: "e2_affixwords", name: "Prefixes and suffixes un- re- -ful (words)", grades: [2], group: "Reading Foundations: Word Analysis",
    inWorld: true,
    make() {
      for (let t = 0; t < 20; t++) {
        const af = pick(["un", "re", "ful"]), b = fresh("a2" + af, A2[af]), w = A2_WORD[af](b);
        const wr = ["un", "re", "ful"].filter((x) => x !== af).map((x) => A2_WORD[x](b)).filter((x) => x.length <= 8);
        if (w.length > 8 || wr.length < 2) continue;
        const m = A2_MEAN[af](b);
        return { title: `Which word means “${m}”?`, speak: `Which word means ${m}?`, speakChoices: false, body: word(`“${m}”`),
          answers: mk(w, wr, 3), explain: `“${w}” means ${m}. ${{ un: "Un- means not.", re: "Re- means again.", ful: "-ful means full of." }[af]}` };
      }
      return { title: "Which word means “not happy”?", speak: "Which word means not happy?", speakChoices: false, body: word("“not happy”"),
        answers: mk("unhappy", ["rehappy", "happyful"], 3), explain: "“Unhappy” means not happy. Un- means not." };
    } });

  const W2 = { noun: ["mitten", "snowman", "hill", "teacher", "window", "sister", "cookie", "pencil", "kitten", "carrot", "pizza", "apple", "rabbit", "igloo",
      "penguin", "mailbox", "puppy", "sweater", "blanket", "tree", "lunchbox", "grandma", "zebra", "robot", "backpack", "cupcake", "library"],
    verb: ["sing", "build", "eat", "write", "bring", "sit", "carry", "chase", "find", "make", "give", "take", "wiggle", "hurry", "throw", "think", "choose",
      "sweep", "listen", "grow", "freeze", "melt", "borrow", "stir", "juggle"],
    adj: ["happy", "tall", "fluffy", "icy", "little", "cozy", "sleepy", "funny", "slippery", "bright", "soft", "shiny", "tiny", "loud", "frosty", "huge",
      "sticky", "chilly", "silly", "gentle"] };
  const W2_ASK = { noun: ["Which word is a noun (a person, place, or thing)?", "Which word is a noun? A noun is a person, place, or thing.", "A noun names a person, place, or thing."],
    verb: ["Which word is a verb (an action word)?", "Which word is a verb? A verb is an action word.", "A verb is an action word: you can do it."],
    adj: ["Which word is an adjective (it describes)?", "Which word is an adjective? An adjective describes a noun.", "An adjective tells what something is like."] };
  skill({ id: "e2_wordtypes", name: "Nouns, verbs, adjectives", grades: [2], group: "Writing: Grammar", inWorld: true,
    make() {
      const t = pick(["noun", "verb", "adj"]), c = fresh("w2" + t, W2[t]), others = ["noun", "verb", "adj"].filter((x) => x !== t).map((x) => pick(W2[x]));
      return { title: W2_ASK[t][0], speak: W2_ASK[t][1], answers: mk(c, others, 3), explain: `“${c}” is ${t === "adj" ? "an adjective" : "a " + t}. ${W2_ASK[t][2]}` };
    } });

  const KD = { color: ["red", "blue", "green", "purple", "yellow", "orange"], item: ["hat", "scarf", "coat", "jacket", "sweater"],
    place: [["big hill", "went sledding"], ["pond", "went ice skating"], ["park", "built a snowman"], ["woods", "looked for animal tracks"],
      ["school yard", "had a snowball fight"], ["farm", "fed the horses"], ["ice rink", "skated in circles"], ["library", "read winter books"]],
    comp: ["Grandpa", "Grandma", "Uncle Ray", "Aunt Lucy", "{his} big sister", "{his} little brother", "{his} friend {A}", "a dog named Pip"],
    snack: ["hot cocoa", "tomato soup", "warm cookies", "popcorn", "pancakes", "apple slices"] };
  // Original short multi-sentence winter reading stories for key details (L-24).
  const KD_STORIES = [
    ["{N} and {A} carried two paper lanterns down the snowy path to the frozen pond. Bright stars reflected off the smooth ice like tiny dots. After three laps around the edge, they shared warm spiced cider on the wooden bench.",
      [["What did {N} and {A} carry to the pond?", "paper lanterns", ["flashlights", "sleds", "shovels"]],
       ["Where did they drink warm spiced cider?", "on the wooden bench", ["inside the cabin", "on the bus", "at the library"]],
       ["How many laps did they take around the edge?", "three", ["five", "two", "six"]]]],
    ["Early Saturday morning, {N} spotted a bright blue mitten hanging from a low pine branch. Paw prints wound in circles right beneath the tree. {N} left the mitten on the porch railing, and a happy neighbor picked it up before noon.",
      [["What color was the lost mitten?", "blue", ["yellow", "green", "purple"]],
       ["Where did {N} first spot the mitten?", "on a low pine branch", ["under the sled", "by the pond", "on the sidewalk"]],
       ["When did the neighbor pick up the mitten?", "before noon", ["at midnight", "the next week", "in the evening"]]]],
    ["After the big snow, Grandpa brought out two tin buckets and a bundle of wooden pegs. He tapped the sugar maple trees beside the stone fence. By late afternoon, clear sap dripped steadily into both buckets.",
      [["What kind of trees did Grandpa tap?", "sugar maple trees", ["tall oak trees", "apple trees", "pine trees"]],
       ["What did Grandpa bring out besides tin buckets?", "wooden pegs", ["paint brushes", "warm blankets", "ice skates"]],
       ["What dripped into the buckets by late afternoon?", "clear sap", ["melting snow", "warm cider", "rainwater"]]]],
    ["A tiny brown sparrow hopped onto the snowy windowsill outside {N}'s kitchen. {N} mixed sunflower seeds with dry oats and scooped them into a shallow pie tin. Five minutes later, three more sparrows fluttered down to share the feast.",
      [["What kind of bird hopped onto the windowsill?", "a brown sparrow", ["a snowy owl", "a penguin", "a blue jay"]],
       ["What did {N} mix with the sunflower seeds?", "dry oats", ["bread crumbs", "apple slices", "walnuts"]],
       ["How many more sparrows flew down to share?", "three", ["two", "six", "ten"]]]],
    ["While wind swirled across the backyard, {N} and {A} dragged heavy cardboard boxes beside the shed. They taped thick plastic bags to the bottom so the sled would glide quickly. On the very first push, their cardboard toboggan zoomed past the mailbox.",
      [["What did {N} and {A} tape to the bottom of the boxes?", "thick plastic bags", ["wool scarves", "silver foil", "wooden sticks"]],
       ["Where did they drag the heavy cardboard boxes?", "beside the shed", ["onto the roof", "into the garage", "by the gate"]],
       ["What did the toboggan zoom past on its first push?", "the mailbox", ["the fence", "the pond", "the porch"]]]],
    ["During the quiet snowstorm, Mom slid a tray of cinnamon rolls into the warm oven. Sweet smells drifted through every room while {N} painted paper snowflakes at the table. Just as the kitchen timer chimed, Dad opened the door with rosy cheeks.",
      [["What did Mom bake during the snowstorm?", "cinnamon rolls", ["blueberry pie", "garlic bread", "banana cake"]],
       ["What did {N} do at the table while waiting?", "painted paper snowflakes", ["built a block tower", "read a map", "sorted coins"]],
       ["Who opened the door when the timer chimed?", "Dad", ["Grandma", "Uncle Ray", "{A}"]]]],
    ["Every evening in January, {N}'s family froze colored water inside plastic bowls to make glowing ice lanterns. They added cranberries and tiny cedar twigs before setting each bowl outside overnight. When the sun set, they lined the front steps with sparkling red and green light.",
      [["What did the family place inside the bowls besides water?", "cranberries and cedar twigs", ["pinecones and stones", "buttons and ribbons", "marbles and sand"]],
       ["Where did they line up the finished ice lanterns?", "on the front steps", ["around the pond", "in the bedroom", "along the fence"]],
       ["When did they set the bowls outside to freeze?", "overnight", ["at lunchtime", "on Sunday morning", "after dinner only"]]]],
    ["Before dawn, a snowy owl perched silently on the red barn roof. Its round yellow eyes scanned the quiet meadow for moving shadows. When a gentle breeze rustled the tall grass, the owl spread its wide white wings and glided into the pines.",
      [["Where did the snowy owl perch before dawn?", "on the red barn roof", ["on the wooden bridge", "in the apple tree", "by the stone well"]],
       ["What color were the owl's eyes?", "yellow", ["green", "blue", "brown"]],
       ["Where did the owl glide at the end?", "into the pines", ["over the river", "onto the porch", "down the road"]]]]
  ];
  skill({ id: "e2_keydetail", name: "Key details in a story", grades: [2, 3], group: "Reading Comprehension: Literature", inWorld: false,
    make(grade) {
      const F = kids(), n = nFor(grade);
      if (Math.random() < 0.6) {
        const [rawP, qs] = fresh("KD_STORIES", KD_STORIES);
        const text = F(rawP);
        const [rawQ, rawC, rawWs] = pick(qs);
        const qq = F(rawQ), c = F(rawC), wr = rawWs.map(F);
        return { title: qq, speak: `${text} ${qq}`, body: card(text), answers: mk(c, shuffle(wr), n),
          explain: `The story tells us the answer is ${c}.` };
      }
      const color = pick(KD.color), item = pick(KD.item), [place, act] = fresh("KD.place", KD.place), comp = F(pick(KD.comp)), snack = pick(KD.snack);
      const text = F(`{N} put on {his} ${color} ${item} and went to the ${place} with ${comp}. They ${act} all morning. When they got home, they had ${snack}.`);
      const qs = [
        [F("Who went with {N}?"), cap(comp), KD.comp.map((c) => cap(F(c)))],
        [F(`What color was {N}'s ${item}?`), color, KD.color],
        [F("Where did {N} go?"), `the ${place}`, KD.place.map((p) => `the ${p[0]}`)],
        [`What did they do at the ${place}?`, act, KD.place.map((p) => p[1])],
        ["What did they have when they got home?", snack, KD.snack]];
      const [qq, c, pool] = pick(qs);
      return { title: qq, speak: `${text} ${qq}`, body: card(text), answers: mk(c, shuffle(pool.slice()), n),
        explain: `The story says: “${text.split(". ")[[0, 0, 0, 1, 2][qs.findIndex((x) => x[0] === qq)]].replace(/\.$/, "")}.”` };
    } });

  /* ===================================================================== GRADE 3 */
  const POS = { adj: ["fluffy", "tall", "icy", "cozy", "tiny", "huge", "frosty", "sleepy", "shiny", "gentle", "noisy", "happy", "brave", "chilly"],
    noun: ["puppy", "kitten", "rabbit", "penguin", "squirrel", "robin", "teacher", "snowplow", "goat", "baby"],
    verbI: ["ran", "slid", "jumped", "waddled", "giggled", "raced", "played", "rolled", "danced", "hopped", "wandered", "skated", "shivered"],
    verbT: ["built", "found", "painted", "made", "carried", "pulled", "drew", "fixed", "wrapped", "shared"],
    obj: ["snowman", "fort", "sled", "picture", "card", "igloo", "castle", "kite", "scarf", "present"],
    adv: ["quickly", "slowly", "happily", "quietly", "loudly", "carefully", "gently", "bravely", "softly", "proudly", "sleepily"],
    pron: ["She", "He", "They", "We", "I"] };
  const POS_NAME = { adj: "adjective", noun: "noun", name: "noun", verbI: "verb", verbT: "verb", obj: "noun", adv: "adverb", pron: "pronoun" };
  const POS_WHY = { noun: "A noun names a person, place, or thing.", verb: "A verb is an action word.", adjective: "An adjective describes a noun.",
    adverb: "An adverb tells how something happens. Many adverbs end in -ly.", pronoun: "A pronoun takes the place of a noun." };
  const POS_T = [
    () => [["The"], ["adj"], ["noun"], ["verbI"], ["adv"]],
    () => [["pron"], ["verbT"], ["a"], ["adj"], ["obj"]],
    () => [["pron"], ["adv"], ["verbT"], ["the"], ["obj"]],
    () => [["The"], ["noun"], ["verbI"], ["adv"], ["across the"], ["adj"], ["pond"]],
    () => [["name"], ["verbT"], ["a"], ["adj"], ["obj"], ["adv"]],
    () => [["name"], ["and"], ["pron2"], ["verbI"], ["adv"], ["in the snow"]]];
  skill({ id: "e3_partsofspeech", name: "Parts of speech", grades: [3, 4], group: "Writing: Grammar", inWorld: false,
    make() {
      const F = kids();
      const toks = pick(POS_T)().map(([t]) => {
        if (t === "name") return [F.kid, "name"];
        if (t === "pron2") return ["I", "pron"];
        return POS[t] ? [pick(POS[t]), t] : [t, null];
      });
      toks.forEach((t, i) => { if (t[0] === "a" && /^[aeiou]/.test(toks[i + 1][0])) t[0] = "an"; });   // "an icy kite"
      const tagged = toks.map((t, i) => i).filter((i) => toks[i][1]);
      const ti = pick(tagged), target = toks[ti][0], kind = POS_NAME[toks[ti][1]];
      const text = toks.map((t) => t[0]).join(" ") + ".";
      const html = toks.map((t, i) => (i === ti ? `<mark>${t[0]}</mark>` : t[0])).join(" ") + ".";
      const set = kind === "pronoun" ? ["pronoun", "noun", "verb", "adjective"] : ["noun", "verb", "adjective", "adverb"];
      return { title: `What part of speech is “${target}”?`, speak: `${text} What part of speech is the word ${target}?`, body: sent(html),
        answers: mk(kind, shuffle(set.filter((x) => x !== kind)), 4), explain: `“${target}” is ${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}. ${POS_WHY[kind]}` };
    } });

  // [sentence, answer, set]
  const HOMO = { to: ["to", "too", "two"], there: ["there", "their", "they're"], your: ["your", "you're", "youre"], its: ["its", "it's", "its'"] };
  const HOMO_S = [["{N} wants ___ go sledding.", "to"], ["We walked ___ the bus stop.", "to"], ["Give the cocoa ___ Grandma.", "to"], ["It is time ___ build a snowman.", "to"],
    ["{N} has ___ red mittens.", "two"], ["I see ___ birds on the fence.", "two"], ["We made ___ snow angels.", "two"], ["There are ___ sleds by the door.", "two"],
    ["The cocoa is ___ hot to drink.", "too"], ["Can I come sledding, ___?", "too"], ["{N} wants a cookie, ___.", "too"], ["My boots are ___ small now.", "too"],
    ["Put your wet boots over ___.", "there"], ["___ is a fox in the yard!", "there"], ["Look! ___ goes the snowplow.", "there"], ["Is ___ any cocoa left?", "there"],
    ["The kids lost ___ hats.", "their"], ["My cousins built ___ own fort.", "their"], ["The birds puffed up ___ feathers.", "their"], ["{A} and {B} put on ___ boots.", "their"],
    ["___ going to the big hill.", "they're"], ["{A} and {B} said ___ cold.", "they're"], ["I hope ___ ready for the race.", "they're"], ["The ducks quack because ___ hungry.", "they're"],
    ["Is this ___ scarf?", "your"], ["Don't forget ___ mittens!", "your"], ["___ my best friend.", "you're"], ["I think ___ really fast on skates.", "you're"],
    ["The dog wagged ___ tail.", "its"], ["___ snowing again!", "it's"], ["The bird hurt ___ wing.", "its"], ["I think ___ time for cocoa.", "it's"]];
  const HOMO_WHY = { to: "“To” goes with an action or a place: to go, to the bus.", two: "“Two” is the number 2.", too: "“Too” means also, or more than enough.",
    there: "“There” tells where, or starts a sentence like “There is…”.", their: "“Their” means it belongs to them.", "they're": "“They're” is short for “they are”.",
    your: "“Your” means it belongs to you.", "you're": "“You're” is short for “you are”.", its: "“Its” means it belongs to it.", "it's": "“It's” is short for “it is”." };
  skill({ id: "e3_homophones", name: "Homophones to/too/two, there/their/they're", grades: [3, 4, 5], group: "Writing: Conventions", inWorld: true,
    make() {
      const F = kids(), [s0, c] = fresh("HOMO_S", HOMO_S), s = F(s0), set = Object.values(HOMO).find((x) => x.includes(c)), start = s.indexOf("___") === 0;
      const fix = (w) => (start ? cap(w) : w);
      return { title: s, speak: `Which word fits? ${blankSay(s)}`, speakChoices: false, body: sent(blankHtml(s)),
        answers: mk(fix(c), set.filter((x) => x !== c).map(fix), 3), explain: HOMO_WHY[c] };
    } });

  // [base, past, regularized mistake, other mistake, sentence]
  const IRR = [["run", "ran", "runned", "runs", "Yesterday {N} ___ to the bus stop."], ["go", "went", "goed", "gone", "Last night we ___ to Grandma's house."],
    ["eat", "ate", "eated", "eaten", "After sledding yesterday, {N} ___ a warm muffin."], ["see", "saw", "seed", "seen", "Yesterday morning I ___ a deer in the snow."],
    ["swim", "swam", "swimmed", "swum", "Last summer {N} ___ in the lake."], ["sing", "sang", "sung", "sings", "Yesterday the class ___ a winter song."],
    ["sit", "sat", "sitted", "sits", "Last night {N} ___ by the fire."], ["take", "took", "taked", "taken", "Yesterday {N} ___ a picture of the snowman."],
    ["make", "made", "maked", "makes", "Last week we ___ paper snowflakes."], ["write", "wrote", "writed", "written", "Yesterday {N} ___ a letter to Grandpa."],
    ["ride", "rode", "rided", "ridden", "Yesterday we ___ the bus to school."], ["freeze", "froze", "freezed", "frozen", "Last night the pond ___ solid."],
    ["throw", "threw", "throwed", "thrown", "Yesterday {N} ___ a snowball at the tree."], ["grow", "grew", "growed", "grown", "Last spring the flowers ___ tall."],
    ["blow", "blew", "blowed", "blown", "Last night the wind ___ hard."], ["draw", "drew", "drawed", "drawn", "Yesterday {N} ___ a picture of a penguin."],
    ["fly", "flew", "flyed", "flown", "Yesterday a hawk ___ over our house."], ["catch", "caught", "catched", "catches", "Last winter {N} ___ a snowflake on {his} tongue."],
    ["bring", "brought", "bringed", "brang", "Yesterday {N} ___ cookies to school."], ["think", "thought", "thinked", "thinks", "Last night I ___ about our snow fort."],
    ["buy", "bought", "buyed", "buys", "Yesterday Dad ___ new boots."], ["teach", "taught", "teached", "teaches", "Last year Grandma ___ me to knit."],
    ["sleep", "slept", "sleeped", "sleeps", "Last night the puppy ___ by the fire."], ["keep", "kept", "keeped", "keeps", "Yesterday {N} ___ {his} hands warm in mittens."],
    ["feel", "felt", "feeled", "feels", "Yesterday I ___ cold at the bus stop."], ["find", "found", "finded", "finds", "Yesterday morning {N} ___ a lost mitten."],
    ["give", "gave", "gived", "given", "Yesterday {N} ___ a scarf to the snowman."], ["come", "came", "comed", "comes", "Last night the snowplow ___ down our street."],
    ["drink", "drank", "drinked", "drinks", "After sledding yesterday, we ___ hot cocoa."], ["begin", "began", "beginned", "begun", "Yesterday it ___ to snow at lunch."],
    ["fall", "fell", "falled", "fallen", "Last night a lot of snow ___."], ["hold", "held", "holded", "holds", "Yesterday {N} ___ the sled rope tight."],
    ["wear", "wore", "weared", "worn", "Yesterday {N} ___ a fuzzy hat."], ["break", "broke", "breaked", "broken", "Yesterday an icicle ___ off the roof."],
    ["build", "built", "builded", "builds", "Last weekend we ___ a snow fort."], ["dig", "dug", "digged", "digs", "Yesterday {N} ___ a tunnel in the snow."],
    ["stand", "stood", "standed", "stands", "Yesterday we ___ in line for the sled hill."], ["tell", "told", "telled", "tells", "Last night Grandpa ___ us a funny story."],
    ["win", "won", "winned", "wins", "Yesterday {N} ___ the sled race."], ["shake", "shook", "shaked", "shaken", "Yesterday the dog ___ snow off its fur."],
    ["hide", "hid", "hided", "hidden", "Yesterday {N} ___ behind the snow fort."], ["slide", "slid", "slided", "slides", "Yesterday {N} ___ down the icy hill."]];
  skill({ id: "e3_irregularpast", name: "Irregular past tense verbs", grades: [3, 4], group: "Writing: Grammar", inWorld: true,
    make() {
      const F = kids(), [base, past, reg, other, s0] = fresh("IRR", IRR), s = F(s0);
      return { title: `${s} (${base})`, speak: `${blankSay(s)} Use the word ${base}. Which word fits?`, body: sent(blankHtml(s) + ` <span style="opacity:.6">(${base})</span>`),
        answers: mk(past, [reg, other, base], 4), explain: `“${base}” is a tricky verb. In the past it becomes “${past}”, not “${reg}”.` };
    } });

  const AFX = { un: (b) => `not ${b}`, dis: (b) => `not ${b}`, re: (b) => `${b} again`, mis: (b) => `${b} wrongly`, pre: (b) => `${b} before`,
    less: (b) => `without ${b}`, ful: (b) => `full of ${b}`, er: (b) => `a person who ${/(ch|sh|s|x)$/.test(b) ? b + "es" : b + "s"}`, ly: (b) => `in ${/^(?:[aeiou]|hon)/.test(b) ? "an" : "a"} ${b} way`,
    able: (b, pp) => `can be ${pp}` };
  const AFX_FIT = { adj: ["un", "ly", "very", "re"], verb: ["re", "mis", "pre", "er", "dis", "able"], noun: ["less", "ful", "re", "pre"] };   // no "not X" beside "without X": "not fear" is a fair reading of fearless
  const AFX_W = [["unkind", "un", "kind", "adj"], ["unsafe", "un", "safe", "adj"], ["unfair", "un", "fair", "adj"], ["unlucky", "un", "lucky", "adj"],
    ["untidy", "un", "tidy", "adj"], ["unsure", "un", "sure", "adj"], ["dishonest", "dis", "honest", "adj"], ["disloyal", "dis", "loyal", "adj"],
    ["disagree", "dis", "agree", "verb"], ["disobey", "dis", "obey", "verb"], ["reread", "re", "read", "verb"], ["rebuild", "re", "build", "verb"],
    ["refill", "re", "fill", "verb"], ["retell", "re", "tell", "verb"], ["rewrite", "re", "write", "verb"], ["reheat", "re", "heat", "verb"], ["replay", "re", "play", "verb"],
    ["misspell", "mis", "spell", "verb"], ["misread", "mis", "read", "verb"], ["miscount", "mis", "count", "verb"], ["misplace", "mis", "place", "verb"],
    ["preheat", "pre", "heat", "verb"], ["prepay", "pre", "pay", "verb"], ["preview", "pre", "view", "verb"], ["pretest", "pre", "test", "verb"],
    ["careless", "less", "care", "noun"], ["fearless", "less", "fear", "noun"], ["spotless", "less", "spot", "noun"], ["harmless", "less", "harm", "noun"],
    ["endless", "less", "end", "noun"], ["useless", "less", "use", "noun"], ["sleepless", "less", "sleep", "noun"], ["careful", "ful", "care", "noun"],
    ["hopeful", "ful", "hope", "noun"], ["joyful", "ful", "joy", "noun"], ["playful", "ful", "play", "noun"], ["helpful", "ful", "help", "noun"],
    ["teacher", "er", "teach", "verb"], ["painter", "er", "paint", "verb"], ["baker", "er", "bake", "verb"], ["singer", "er", "sing", "verb"],
    ["skater", "er", "skate", "verb"], ["farmer", "er", "farm", "verb"], ["helper", "er", "help", "verb"], ["builder", "er", "build", "verb"],
    ["quickly", "ly", "quick", "adj"], ["softly", "ly", "soft", "adj"], ["loudly", "ly", "loud", "adj"], ["bravely", "ly", "brave", "adj"],
    ["kindly", "ly", "kind", "adj"], ["neatly", "ly", "neat", "adj"], ["proudly", "ly", "proud", "adj"], ["washable", "able", "wash", "verb", "washed"],
    ["breakable", "able", "break", "verb", "broken"], ["foldable", "able", "fold", "verb", "folded"], ["fixable", "able", "fix", "verb", "fixed"],
    ["bendable", "able", "bend", "verb", "bent"]];
  const AFX_SAYS = { un: "Un- means not.", dis: "Dis- means not.", re: "Re- means again.", mis: "Mis- means wrongly.", pre: "Pre- means before.",
    less: "-less means without.", ful: "-ful means full of.", er: "-er can mean a person who does something.", ly: "-ly means in a certain way.", able: "-able means can be." };
  const isPre = (a) => ["un", "dis", "re", "mis", "pre"].includes(a);
  const glue = (a, b) => (isPre(a) ? a + b : (/e$/.test(b) && /^[aeiou]/.test(a) ? b.slice(0, -1) : b) + a);
  const markAffix = (w, a) => (isPre(a) ? `<mark>${a}</mark>${w.slice(a.length)}` : `${w.slice(0, w.length - a.length)}<mark>${w.slice(-a.length)}</mark>`);
  skill({ id: "e3_affixes", name: "Prefixes and suffixes (meaning)", grades: [3], group: "Reading Foundations: Word Analysis", inWorld: false,
    make() {
      const [w, a, b, t, pp] = fresh("AFX_W", AFX_W), mean = AFX[a](b, pp);
      const wrongs = shuffle(AFX_FIT[t].filter((x) => x !== a && (x !== "able" || pp))).map((x) => (x === "very" ? `very ${b}` : AFX[x](b, pp)));
      return { title: `What does “${w}” mean?`, speak: `What does the word ${w} mean?`, body: word(markAffix(w, a)),
        answers: mk(mean, wrongs, 4), explain: `${AFX_SAYS[a]} “${w}” means ${mean}.` };
    } });
  skill({ id: "e3_affixwords", name: "Prefixes and suffixes (build the word)", grades: [3, 4], group: "Reading Foundations: Word Analysis",
    inWorld: true,
    make() {
      const NEG = ["un", "dis", "less"];      // all three say "not / without": when the answer uses one, the other two are not offered
      for (let k = 0; k < 30; k++) {
        const [w, a, b, t, pp] = fresh("AFX_W", AFX_W);
        if (w.length > 8) continue;
        const wr = shuffle(["un", "dis", "re", "mis", "pre", "less", "ful", "ly"].filter((x) => x !== a && !(NEG.includes(a) && NEG.includes(x)) && AFX[x](b) !== AFX[a](b, pp)))
          .map((x) => glue(x, b)).filter((x) => x.length <= 8 && x !== w);
        if (wr.length < 3) continue;
        const mean = AFX[a](b, pp);
        return { title: `Which word means “${mean}”?`, speak: `Which word means ${mean}?`, speakChoices: false, body: word(`“${mean}”`),
          answers: mk(w, wr, 4), explain: `${AFX_SAYS[a]} So “${w}” means ${mean}.` };
      }
      return { title: "Which word means “without fear”?", speak: "Which word means without fear?", speakChoices: false, body: word("“without fear”"),
        answers: mk("fearless", ["fearful", "careless", "harmless"], 4), explain: "-less means without. So “fearless” means without fear." };
    } });

  // [sentence with <b>word</b>, correct meaning, wrong, wrong, wrong]
  const CTX = [["The snow was so <b>dense</b> that {N} could not see the trees across the yard.", "thick", "light", "warm", "sparkly"],
    ["{N} was <b>famished</b> after sledding, so {he} ate two bowls of soup.", "very hungry", "very sleepy", "very cold", "very silly"],
    ["The <b>timid</b> puppy hid behind the couch when guests came.", "shy", "brave", "noisy", "hungry"],
    ["The path was <b>slick</b> with ice, so we held the railing.", "slippery", "bumpy", "dusty", "dry"],
    ["{N} gave a <b>weary</b> yawn after the long walk home.", "tired", "angry", "silly", "proud"],
    ["The tiny bird's egg looked <b>fragile</b>, so we did not touch it.", "easy to break", "very heavy", "very loud", "hard to see"],
    ["The <b>fierce</b> wind pushed the sled all the way across the yard.", "strong and wild", "soft and quiet", "warm and gentle", "slow and calm"],
    ["{N} was <b>elated</b> when school was canceled for snow.", "very happy", "very upset", "bored", "scared"],
    ["The lake was so <b>vast</b> that we could not see the other side.", "very big", "very small", "very dirty", "very loud"],
    ["Grandpa <b>assembled</b> the new sled by putting all the pieces together.", "built", "broke", "painted", "sold"],
    ["The cocoa was <b>scalding</b>, so {N} waited for it to cool.", "very hot", "very sweet", "very cold", "very thick"],
    ["The hallway was <b>silent</b>; nobody made a sound.", "quiet", "crowded", "bright", "long"],
    ["{N} <b>trudged</b> through the deep snow with slow, heavy steps.", "walked slowly and hard", "ran very fast", "skipped happily", "slid on a sled"],
    ["The snowman began to <b>dwindle</b> as the sun melted it.", "get smaller", "get taller", "get colder", "get brighter"],
    ["We <b>huddled</b> close together to stay warm at the bus stop.", "crowded together", "ran apart", "sang loudly", "sat alone"],
    ["The icicles <b>glistened</b> in the morning sun like tiny diamonds.", "sparkled", "melted", "broke", "hid"],
    ["{N} was <b>reluctant</b> to leave {his} warm bed on the cold morning.", "not wanting to", "very excited to", "too short to", "in a hurry to"],
    ["The old sled was <b>sturdy</b>; it did not wobble or break.", "strong", "broken", "tiny", "shiny"],
    ["My little brother was <b>drowsy</b>, so he took a nap.", "sleepy", "thirsty", "noisy", "excited"],
    ["The coach was <b>furious</b> when the bus left without the team.", "very angry", "very calm", "very proud", "very cold"],
    ["The rabbit <b>darted</b> across the snow and into the bushes.", "moved fast", "moved slowly", "fell asleep", "dug a hole"],
    ["{N} found an <b>enormous</b> pinecone, bigger than {his} hand.", "huge", "tiny", "sticky", "soft"],
    ["{N} was <b>cautious</b> on the ice and took tiny steps.", "careful", "careless", "sleepy", "speedy"],
    ["After the storm, the yard was <b>buried</b> under two feet of snow.", "covered", "cleaned", "painted", "lit up"],
    ["The class was <b>eager</b> to go outside for recess.", "excited and ready", "afraid", "too tired", "not allowed"],
    ["The field was <b>barren</b>, with no trees or plants at all.", "empty", "crowded", "green", "noisy"],
    ["We <b>gazed</b> at the bright stars for a long time.", "looked", "yelled", "threw", "ran"],
    ["The stew had a <b>savory</b> smell that made {N}'s mouth water.", "tasty", "awful", "cold", "loud"],
    ["The <b>brisk</b> morning air made our cheeks turn pink.", "cool and fresh", "hot and sticky", "dark and quiet", "wet and muddy"],
    ["{N} tried to <b>conceal</b> the gift by hiding it under {his} coat.", "hide", "open", "break", "wrap"],
    ["The puppy was so <b>frisky</b> that it ran in circles all morning.", "playful", "sleepy", "grumpy", "sick"],
    ["We had to <b>postpone</b> the class party until after the snowstorm.", "move to a later time", "cancel forever", "start early", "make bigger"],
    ["A <b>muffled</b> thump echoed outside because thick snow soaked up the sound.", "softened and quiet", "sharp and loud", "bright and clear", "fast and wild"],
    ["The thin icicle was <b>brittle</b> and snapped as soon as a bird landed on it.", "snaps easily", "bends smoothly", "feels very warm", "never breaks"],
    ["A sudden <b>gust</b> of wind blew snow right across the wooden porch.", "strong burst", "soft song", "tiny drop", "quiet pause"],
    ["Deer found <b>shelter</b> beneath the wide cedar branches during the sleet.", "a safe place to hide", "a loud whistle", "a frozen pond", "a steep hill"],
    ["The warm February sun helped the driveway ice <b>thaw</b> into puddles.", "melt", "freeze", "harden", "vanish"],
    ["{N} built a <b>nimble</b> paper plane that turned and zipped smoothly across the room.", "quick and light", "heavy and slow", "wet and torn", "noisy and bent"],
    ["Tall snow <b>drifts</b> curled beside the barn door where the wind had piled them.", "heaps blown by wind", "tiny rain drops", "green pine needles", "flat wooden boards"],
    ["Morning light <b>glinted</b> off the frost, making the grass shine like silver.", "sparkled brightly", "sank quietly", "grew thicker", "turned dark"],
    ["The hiker followed a faint <b>trail</b> of fox tracks winding through the pines.", "path", "cloud", "storm", "bench"]];
  skill({ id: "e3_contextclues", name: "Context clues", grades: [3, 4, 5], group: "Reading Comprehension: Vocabulary", inWorld: false,
    make(grade) {
      const F = kids(), [s0, c, ...wr] = fresh("CTX", CTX), s = F(s0), wd = s.match(/<b>(.*?)<\/b>/)[1];
      return { title: `What does “${wd}” mean?`, speak: `${strip(s)} What does the word ${wd} mean?`, body: card(s.replace(/<b>/, "<mark><b>").replace(/<\/b>/, "</b></mark>")),
        answers: mk(c, shuffle(wr), nFor(grade)), explain: `The other words in the sentence are clues: “${wd}” means ${c}.` };
    } });

  // [passage, question, correct, wrong, wrong, wrong]
  const CE = [["{N} left the gate open. The puppy ran out into the snow.", "Why did the puppy get out?", "The gate was open.", "It was snowing.", "The puppy was hungry.", "{N} called the puppy."],
    ["It snowed all night long. School was closed the next day.", "Why was school closed?", "It snowed all night.", "The bus was late.", "It was a holiday.", "The teacher was sick."],
    ["{N} forgot {his} mittens. {His} hands got very cold at recess.", "What happened because {N} forgot {his} mittens?", "{His} hands got cold.", "{He} won a race.", "{He} lost {his} hat.", "Recess ended early."],
    ["The sun came out and warmed the yard. Our snowman began to melt.", "Why did the snowman melt?", "The sun warmed it.", "The wind blew hard.", "A dog knocked it over.", "It was very cold."],
    ["{N} practiced skating every day. By winter break, {he} could skate backward.", "What happened because {N} practiced?", "{He} could skate backward.", "{He} fell down.", "{He} got new skates.", "{He} quit skating."],
    ["The road was covered with ice. Dad drove very slowly.", "Why did Dad drive slowly?", "The road was icy.", "He was tired.", "The car was new.", "He was early."],
    ["{N} didn't eat breakfast. By ten o'clock, {his} tummy was growling.", "Why was {N}'s tummy growling?", "{He} skipped breakfast.", "{He} ate too much.", "{He} was cold.", "{He} was singing."],
    ["The power went out during the storm. We lit candles and played cards.", "Why did we light candles?", "The power went out.", "It was a birthday.", "We were cold.", "We wanted to play cards."],
    ["{N} shared {his} cocoa with a new friend. The friend smiled and said thank you.", "What happened because {N} shared?", "The friend smiled.", "The cocoa spilled.", "The friend left.", "{N} got a cookie."],
    ["The pond froze solid. The town opened it for skating.", "Why did the town open the pond?", "It froze solid.", "It was summer.", "It had fish.", "It was full of water."],
    ["{N} stayed up late reading. In the morning, {he} was very sleepy.", "Why was {N} sleepy?", "{He} stayed up late.", "{He} ran a race.", "{He} ate a big lunch.", "{He} woke up early on purpose."],
    ["A big branch fell across the path. We had to walk around it.", "Why did we walk around?", "A branch blocked the path.", "The path was too short.", "We were lost.", "It was raining."],
    ["The bird feeder was empty. The birds flew away to find food.", "Why did the birds fly away?", "The feeder was empty.", "A cat chased them.", "It was night.", "They were full."],
    ["{N} wore {his} snow pants. {He} stayed dry while making snow angels.", "Why did {N} stay dry?", "{He} wore snow pants.", "It was sunny.", "{He} stayed inside.", "The snow was warm."],
    ["The bus got stuck in a snowdrift. Everyone was late for school.", "What happened because the bus got stuck?", "Everyone was late.", "School closed.", "The bus got new tires.", "Everyone walked home."],
    ["The wind blew hard all day. Snow piled up against the door.", "Why did snow pile up against the door?", "The wind blew it there.", "Someone shoveled it there.", "The door was open.", "It was warm."],
    ["{N} left a chocolate bar next to the fireplace. It turned soft and gooey.", "Why did the chocolate get soft?", "It was near the fire.", "It was old.", "It was in the snow.", "{N} sat on it."],
    ["We forgot to close the window. The room got very cold.", "Why did the room get cold?", "The window was open.", "The lights were off.", "The door was shut.", "We had a fire."],
    ["{N} spilled water on the front step. It froze into a slippery patch.", "Why was the step slippery?", "The water froze.", "It was painted.", "It was sunny.", "It was dusty."],
    ["The baby heard a loud clap of thunder. She began to cry.", "Why did the baby cry?", "She heard thunder.", "She was hungry.", "She was sleepy.", "She dropped a toy."],
    ["{N} studied {his} spelling words every night. {He} got every word right on the test.", "What happened because {N} studied?", "{He} got every word right.", "{He} missed the test.", "{He} lost {his} list.", "{He} was late."],
    ["The snowplow cleared our street. The school buses could drive again.", "What happened because the snowplow cleared the street?", "The buses could drive again.", "It snowed more.", "School closed.", "The street got icy."],
    ["{N}'s sled had a hole in the bottom. Snow kept getting in, so {he} borrowed {A}'s sled.", "Why did {N} borrow a sled?", "{His} sled had a hole.", "{His} sled was too fast.", "{A} asked {him} to.", "{He} lost {his} sled."],
    ["The library had a reading contest with a pizza prize. {N} read twelve books that month.", "Why did {N} read so many books?", "{He} wanted to win the contest.", "{His} TV was broken.", "{He} was sick.", "It was summer."],
    ["The kitchen grew warm while soup simmered on the stove. Soon, fog covered the cold window glass.", "Why did fog cover the window glass?", "Warm air met cold glass.", "The soup burned.", "Someone splashed water.", "The window was open."],
    ["Water dripped slowly from the roof on a sunny afternoon. When night fell and temperatures plunged, a long icicle formed.", "What happened when the dripping water froze?", "An icicle formed.", "The roof melted.", "Snow blew away.", "The sun got brighter."],
    ["{N} forgot to set wet mittens near the heater overnight. The next morning, the mittens were still damp and chilly.", "Why were the mittens still damp?", "{N} forgot to dry them.", "It rained inside.", "They were brand new.", "{A} washed them."],
    ["Deep fresh powder covered the sled hill overnight. Sleds sank down and moved much slower than usual.", "What happened because the snow was deep powder?", "Sleds moved slower.", "Sleds turned to ice.", "The hill disappeared.", "Everyone went home."],
    ["Evergreen trees have narrow, waxy needles instead of wide leaves. Heavy snow slides off more easily so branches are less likely to snap.", "Why are evergreen branches less likely to snap under snow?", "Snow slides off their needles.", "They lose all branches in fall.", "They grow only indoors.", "They have huge flat leaves."],
    ["{N} scattered cracked corn along the back fence before dusk. At sunrise, wild turkeys gathered to peck at the grain.", "Why did wild turkeys gather by the fence?", "{N} put out food.", "The fence was painted.", "A dog barked.", "The sun set early."]];
  skill({ id: "e3_causeeffect", name: "Cause and effect", grades: [3], group: "Reading Comprehension: Informational", inWorld: false,
    make() {
      const F = kids(), [p, qq, c, ...wr] = fresh("CE", CE).map(F);
      return { title: qq, speak: `${p} ${qq}`, body: card(p), answers: mk(c, shuffle(wr), 4), explain: `The passage tells us: ${c} That is the ${/^Why/.test(qq) ? "cause" : "effect"}.` };
    } });

  // [passage, main idea, detail, detail, off-topic]
  const MAIN3 = [["Penguins are birds that cannot fly. They use their wings like flippers to swim fast. Penguins can dive deep to catch fish.", "Penguins are birds that swim instead of fly.", "Penguins catch fish.", "Penguins have wings.", "Birds build nests in trees."],
    ["Every snowflake starts as a tiny drop of water in a cloud. The drop freezes and grows into an ice crystal. Most snowflakes have six sides.", "How snowflakes form", "Snowflakes have six sides.", "Clouds hold water.", "How rain makes puddles"],
    ["Polar bears live in the icy Arctic. Thick fur and a layer of fat keep them warm. Their big paws help them walk on snow.", "How polar bears live in the cold Arctic", "Polar bears have big paws.", "Polar bears have fur.", "Bears like to eat honey."],
    ["Some animals sleep through most of the winter. Bears, bats, and chipmunks all hibernate. Their bodies slow down to save energy until spring.", "Some animals sleep through the winter.", "Bats are animals.", "Spring comes after winter.", "Chipmunks gather nuts in summer."],
    ["Hot cocoa is made from milk and cocoa powder. Some people add whipped cream or marshmallows. It is a warm treat on a cold day.", "Hot cocoa is a warm winter treat.", "Some people add marshmallows.", "Cocoa uses milk.", "Lemonade is good in summer."],
    ["Sledding is fun, but it is important to stay safe. Always sled feet first. Pick a hill with no trees, rocks, or roads at the bottom.", "How to sled safely", "Sled feet first.", "Sledding is fun.", "How to build a sled"],
    ["Mittens keep all your fingers together in one pocket. Your fingers help warm each other. That is why mittens are often warmer than gloves.", "Why mittens keep hands warm", "Gloves have five fingers.", "Mittens have one pocket.", "How to knit a hat"],
    ["Some birds stay north all winter. They puff up their feathers to trap warm air. Bird feeders help them find food when snow covers the ground.", "How some birds get through the winter", "Feathers can puff up.", "Snow covers the ground.", "Why birds sing in spring"],
    ["An igloo is a shelter made of snow blocks. The blocks are stacked in a circle that gets smaller at the top. Packed snow keeps the cold wind out.", "How an igloo is built", "Igloos are round.", "Wind is cold.", "How to make a snow angel"],
    ["Ice skates have thin metal blades. The blades glide over the ice with very little rubbing. That is why skaters can move so fast.", "How skates help skaters glide fast", "Blades are made of metal.", "Ice is smooth.", "Why ice hockey is popular"],
    ["When a big storm comes, snowplows go to work. They push snow off the roads and spread salt. This helps cars and buses drive safely.", "How snowplows keep roads safe", "Snowplows spread salt.", "Storms can be big.", "Why buses are yellow"],
    ["The arctic fox changes color with the seasons. In summer its fur is brown. In winter it turns white to hide in the snow.", "The arctic fox changes color to hide.", "In summer the fox is brown.", "Foxes have fur.", "Foxes live in dens."],
    ["Squirrels get ready for winter in the fall. They gather nuts and bury them in many places. When food is hard to find, they dig the nuts back up.", "How squirrels save food for winter", "Squirrels dig holes.", "Fall comes before winter.", "Squirrels have bushy tails."],
    ["On cold nights, water in the air freezes on windows. It makes feathery patterns called frost. By the afternoon, the sun melts it away.", "How frost forms on windows", "The sun melts frost.", "Windows are glass.", "How to wash a window"],
    ["To build a snowman, start with a small snowball. Roll it across the snow until it grows big. Then stack two smaller balls on top.", "How to build a snowman", "Snowballs grow when rolled.", "Snow is white.", "How to have a snowball fight"],
    ["Sea otters live in cold ocean water. They have the thickest fur of any animal. The fur traps air and keeps them warm.", "How sea otters stay warm", "Otters live in the ocean.", "Fur can trap air.", "Otters like to eat clams."],
    ["Our school library has more than two thousand books. Students can borrow two books each week. The librarian helps kids find books they will love.", "What our school library offers", "Students borrow two books.", "There is a librarian.", "How to write a book report"],
    ["Moose are the biggest kind of deer. A grown moose can be taller than a person. Their long legs help them walk through deep snow.", "Moose are huge deer built for snow.", "Moose have long legs.", "Moose are deer.", "Deer eat leaves and grass."],
    ["Pinecones hold the seeds of pine trees. In cold, wet weather, pinecones close up tight. On warm, dry days they open and let their seeds fall.", "How pinecones protect and drop seeds", "Pinecones close when it is wet.", "Pine trees are tall.", "How to paint a pinecone"],
    ["Cocoa beans grow inside big pods on cacao trees. Farmers dry and roast the beans. Then the beans are ground up to make chocolate and cocoa powder.", "How cocoa and chocolate are made", "Farmers roast the beans.", "Cacao trees have pods.", "How to bake a birthday cake"],
    ["Snowmobiles are machines that ride on top of snow. They have skis in the front and a moving track in the back. People use them to travel where cars cannot go.", "What snowmobiles are and how people use them", "Snowmobiles have skis.", "Cars cannot go everywhere.", "Why sleds are made of plastic"],
    ["Our class made a bird feeder from a pinecone. We spread peanut butter on it and rolled it in seeds. Then we hung it outside our classroom window.", "How our class made a pinecone bird feeder", "We used peanut butter.", "Our classroom has a window.", "Why some birds fly south"],
    ["Wearing layers is the best way to stay warm outside. A thin shirt goes next to your skin. A sweater goes on top, and a coat blocks the wind.", "How to dress in layers to stay warm", "A coat blocks the wind.", "Shirts can be thin.", "How to pick a swimsuit"],
    ["Owls are skilled night hunters. Their huge eyes help them see in the dark. Soft feathers let them fly without making a sound.", "Owls have features that help them hunt at night.", "Owls have soft feathers.", "Owls have big eyes.", "Robins eat worms in spring."],
    ["Snow days are busy at our house. First we shovel the driveway together. Then we build a fort, and later we warm up with soup.", "Our family does a lot on snow days.", "We eat soup.", "We shovel the driveway.", "School is fun on Mondays."],
    ["In winter, sunlight hits our part of Earth at a lower angle. The sun rises later and sets earlier each day. That is why winter afternoons grow dark so quickly.", "Why winter days are shorter and darker", "The sun rises later in winter.", "Winter follows autumn.", "How clouds make summer rain"],
    ["Evergreen trees keep their green needles all year long. A shiny waxy coating seals water inside each needle. This lets them survive freezing winds without dropping their leaves.", "How evergreens keep their needles in winter", "Needles have a waxy coating.", "Some trees are very tall.", "Why maple leaves turn red in October"],
    ["Wool sweaters keep people warm even on damp, windy days. Curly wool fibers trap tiny pockets of air close to your skin. Those trapped air pockets slow down heat from escaping.", "How wool traps air to keep you warm", "Wool fibers are curly.", "People wear sweaters on windy days.", "How cotton grows in warm fields"],
    ["Sleds with curved wooden runners can carve across packed snow. Leaning slightly left or right presses one runner deeper. That helps a sledder steer smoothly down the hill.", "How sled runners help people steer", "Runners can be made of wood.", "Hills are covered with snow.", "How to build a backyard bench"],
    ["Maple syrup begins inside sugar maple trees in late winter. Daytime warmth makes sap rise upward, and chilly nights pull it back down. People collect the watery sap and boil it until it turns sweet and thick.", "How maple sap becomes syrup", "Sap is collected in buckets.", "Nights are chilly in winter.", "Why honeybees live in hives"],
    ["Shoveling heavy snow takes care and steady pacing. Pushing small scoops instead of lifting huge piles protects your back. Taking short water breaks helps workers stay safe and strong.", "How to shovel snow safely", "Take small scoops of snow.", "Water breaks are helpful.", "How plows clear wide highways"],
    ["On clear winter nights, look south to find the constellation Orion. Three bright stars line up neatly to form Orion's belt. Stargazers often use that belt as a guide to spot nearby stars.", "How to spot Orion in the winter sky", "Orion has three belt stars.", "Winter nights can be clear.", "How rockets travel to Mars"],
    ["Some people build small wooden houses called shanties right on thick frozen lakes. Inside, a tiny bench and lantern keep fishers out of the wind. They drill a round hole through the ice to drop their lines.", "How people fish comfortably on frozen lakes", "Shanties are made of wood.", "Fishers drill a round hole.", "How to row a canoe in July"]];
  skill({ id: "e3_mainidea", name: "Main idea", grades: [3, 4], group: "Reading Comprehension: Informational", inWorld: false,
    make() {
      const [p, m, d1, d2, off] = fresh("MAIN3", MAIN3);
      return { title: "What is this mostly about?", speak: `${p} What is this mostly about?`, body: card(p), answers: mk(m, [d1, d2, off], 4),
        explain: `The main idea is what the whole passage is about: ${m.charAt(0).toLowerCase() + m.slice(1).replace(/\.$/, "")}. The other answers are details or off topic.` };
    } });

  /* ===================================================================== GRADE 4 */
  // [root, meaning, example words]
  const ROOTS = [["tele", "far", ["telescope", "telephone", "television"]], ["scope", "see", ["microscope", "telescope", "periscope"]],
    ["photo", "light", ["photograph", "photocopy"]], ["graph", "write", ["autograph", "paragraph", "photograph"]], ["phon", "sound", ["telephone", "microphone", "phonics"]],
    ["micro", "small", ["microscope", "microphone", "microwave"]], ["bio", "life", ["biology", "biography"]], ["geo", "earth", ["geography", "geology"]],
    ["therm", "heat", ["thermometer", "thermos"]], ["auto", "self", ["autograph", "automatic"]], ["port", "carry", ["transport", "portable", "export"]],
    ["rupt", "break", ["erupt", "interrupt"]], ["dict", "say", ["predict", "dictate"]], ["aud", "hear", ["audio", "audience", "auditorium"]],
    ["struct", "build", ["construct", "structure"]], ["tract", "pull", ["tractor", "subtract", "attract"]], ["ject", "throw", ["project", "eject", "reject"]],
    ["aqua", "water", ["aquarium", "aquatic"]], ["astro", "star", ["astronaut", "astronomy"]], ["cycl", "circle", ["bicycle", "cyclone", "recycle"]],
    ["ped", "foot", ["pedal", "pedestrian"]], ["meter", "measure", ["thermometer", "centimeter"]], ["tri", "three", ["triangle", "tricycle", "tripod"]],
    ["cent", "hundred", ["century", "percent", "centipede"]], ["uni", "one", ["unicorn", "unicycle", "uniform"]], ["terr", "land", ["territory", "terrain"]]];
  // meanings too close to tell apart: never offered against each other (used by e4_roots and e5_affixes)
  const NEAR_MEAN = [["see", "look"], ["hear", "sound"], ["earth", "land"], ["above", "too much"]];
  const nearMean = (x, y) => NEAR_MEAN.some((p) => p.includes(x) && p.includes(y));
  skill({ id: "e4_roots", name: "Greek and Latin roots", grades: [4, 5], group: "Reading Foundations: Word Analysis", inWorld: true,
    make(grade) {
      const [r, m, exs] = fresh("ROOTS", ROOTS), ex = pick(exs), at = ex.indexOf(r);
      const wr = shuffle(ROOTS.filter((x) => x[1] !== m && !nearMean(x[1], m) && !ex.includes(x[0])).map((x) => x[1]));
      return { title: `In “${ex}”, what does “${r}” mean?`, speak: `In the word ${ex}, what does the root ${r} mean?`,
        body: word(ex.slice(0, at) + `<mark>${r}</mark>` + ex.slice(at + r.length)), answers: mk(m, wr, nFor(grade)),
        explain: `The root “${r}” means ${m}. Other words with it: ${exs.join(", ")}.` };
    } });

  const FIG4 = {
    simile: ["The snow was as soft as a pillow.", "{N} ran like the wind.", "The ice was as smooth as glass.", "{N}'s cheeks were as red as apples.",
      "The stars sparkled like diamonds.", "The wind howled like a wolf.", "The frozen pond shone like a mirror.", "The hot cocoa was as sweet as candy.",
      "The sled flew down the hill like a rocket.", "The snowman was as round as a beach ball.", "{N}'s hands were as cold as ice cubes.", "The fog was like a gray blanket."],
    metaphor: ["The frozen pond was a mirror.", "{N} is a shining star on the ice.", "The snow was a white blanket over the town.", "The classroom was a zoo after recess.",
      "The icicles were daggers hanging from the roof.", "Grandpa's lap is a warm nest.", "The moon was a silver coin in the sky.", "{N}'s room is a toy store.",
      "The falling snow was a curtain.", "My little brother is a whirlwind.", "The bus was an oven on the warm day.", "The hill was a giant slide."],
    // no "X is Y" idioms here (piece of cake, all ears, same boat): they also fit "a metaphor says one thing IS another"
    idiom: ["It's raining cats and dogs!", "{N} spilled the beans about the surprise.", "{N} got cold feet before the race.", "Let's break the ice with a game.",
      "I'm feeling under the weather today.", "Hold your horses, the bus isn't here yet.", "{N} let the cat out of the bag about the party.", "Grandpa loves to pull my leg.",
      "Don't cry over spilled milk.", "That new sled cost an arm and a leg.", "Time to hit the hay.", "The snowstorm came out of the blue."] };
  const FIG_WHY = { simile: "A simile compares two things using “like” or “as”.", metaphor: "A metaphor says one thing IS another thing, without “like” or “as”.",
    idiom: "An idiom is a saying that means something different from its words.", personification: "Personification gives human actions or feelings to a thing.",
    hyperbole: "Hyperbole is a huge exaggeration that is not meant to be taken as true." };
  skill({ id: "e4_figurative", name: "Simile, metaphor, idiom", grades: [4], group: "Reading Comprehension: Vocabulary", inWorld: false,
    make() {
      const F = kids(), kind = pick(["simile", "metaphor", "idiom"]), s = F(fresh("f4" + kind, FIG4[kind]));
      return { title: "Is this a simile, a metaphor, or an idiom?", speak: `${s} Is this a simile, a metaphor, or an idiom?`, body: card(s),
        answers: mk(kind, ["simile", "metaphor", "idiom"], 3), explain: FIG_WHY[kind] };
    } });

  const IDIOMS = [["It's raining cats and dogs!", "raining very hard", "animals are falling", "a little cloudy", "pets want to go out"],
    ["The spelling test was a piece of cake.", "very easy", "a sweet treat", "very hard", "very long"],
    ["{N} got cold feet before the school play.", "felt nervous", "{his} toes froze", "got new socks", "fell asleep"],
    ["Let's play a game to break the ice.", "help people feel comfortable", "smash the frozen pond", "end the party", "make ice cubes"],
    ["I'm feeling under the weather.", "a little sick", "standing in the rain", "very happy", "very cold"],
    ["Hold your horses!", "wait a moment", "grab the reins", "go faster", "feed the horses"],
    ["{N} let the cat out of the bag.", "told a secret", "opened a pet carrier", "lost a pet", "went shopping"],
    ["Don't cry over spilled milk.", "don't be upset about small things", "clean up messes fast", "never drink milk", "be careful with cups"],
    ["{N} is on cloud nine.", "very happy", "flying in a plane", "very sleepy", "lost in the fog"],
    ["That jacket cost an arm and a leg.", "cost a lot of money", "hurt to wear", "was free", "was too small"],
    ["It's time to hit the hay.", "go to bed", "play in the barn", "do chores", "feed the animals"],
    ["{N} was all ears.", "listening closely", "had big ears", "could not hear", "was wearing earmuffs"],
    ["We're in hot water now!", "in trouble", "taking a bath", "warming up", "making soup"],
    ["Keep your chin up.", "stay hopeful", "look at the sky", "sit up straight", "stop talking"],
    ["{N} has butterflies in {his} stomach.", "feels nervous", "ate a bug", "is hungry", "feels sick from food"],
    ["Break a leg in the show tonight!", "good luck", "be careful", "dance a lot", "go home early"],
    ["{N} is feeling blue today.", "sad", "cold", "painted", "sleepy"],
    ["Don't bite off more than you can chew.", "don't take on too much", "eat slowly", "chew with your mouth closed", "share your food"],
    ["Who spilled the beans about the party?", "told the secret", "made a mess", "cooked dinner", "forgot the snacks"],
    ["We only go to the city once in a blue moon.", "very rarely", "every night", "at bedtime", "when it is cold"],
    ["Cut it out, you two!", "stop doing that", "use scissors", "make a craft", "share it"],
    ["Grandpa likes to pull my leg.", "joke with me", "trip me", "help me stand up", "stretch my legs"],
    ["The snowstorm came out of the blue.", "suddenly, with no warning", "from the sky", "very slowly", "in the night"],
    ["Zip your lip during the movie.", "stop talking", "close your coat", "smile big", "eat quietly"],
    ["{N} and {A} see eye to eye on games.", "agree", "stare at each other", "wear glasses", "argue a lot"],
    ["The new puzzle drove {N} up the wall.", "made {him} very annoyed", "made {him} climb", "made {him} sleepy", "made {him} laugh"]];
  skill({ id: "e4_idioms", name: "Idioms", grades: [4, 5], group: "Reading Comprehension: Vocabulary", inWorld: false,
    make(grade) {
      const F = kids(), [s, c, ...wr] = fresh("IDIOMS", IDIOMS).map(F);
      return { title: "What does this idiom mean?", speak: `${s} What does this idiom mean?`, body: card(`<b>${s}</b>`), answers: mk(c, shuffle(wr), nFor(grade)),
        explain: `An idiom does not mean exactly what its words say. Here it means “${c}”.` };
    } });

  // [subject, head word, singular?, kind: p person, a animal, t thing]
  const SV_SUB = [["{N}", "{N}", 1, "p"], ["The dog", "dog", 1, "a"], ["My sister", "sister", 1, "p"], ["Each kid", "Each", 1, "p"], ["Our teacher", "teacher", 1, "p"],
    ["Everyone", "Everyone", 1, "p"], ["The box of mittens", "box", 1, "t"], ["One of the girls", "One", 1, "p"], ["Grandpa", "Grandpa", 1, "p"],
    ["{A} and {B}", "two people", 0, "p"], ["The kids", "kids", 0, "p"], ["My cousins", "cousins", 0, "p"], ["The penguins", "penguins", 0, "a"], ["We", "We", 0, "p"],
    ["They", "They", 0, "p"], ["The boys on the team", "boys", 0, "p"], ["Mom and Dad", "two people", 0, "p"]];
  // [plural verb, singular verb, -ing form, rest of the sentence, kinds of subject that can do it]
  const SV_V = [["skate", "skates", "skating", "on the pond after school", "p"], ["build", "builds", "building", "snow forts on weekends", "p"],
    ["drink", "drinks", "drinking", "cocoa after sledding", "p"], ["play", "plays", "playing", "in the snow at recess", "p"], ["ride", "rides", "riding", "the bus every morning", "p"],
    ["wear", "wears", "wearing", "warm boots in the snow", "p"], ["love", "loves", "loving", "snow days", "pa"], ["read", "reads", "reading", "before bed each night", "p"],
    ["watch", "watches", "watching", "the snow fall at night", "pa"], ["carry", "carries", "carrying", "the sleds up the hill", "p"], ["feed", "feeds", "feeding", "the birds every winter", "p"],
    ["clear", "clears", "clearing", "the walk after a storm", "p"], ["catch", "catches", "catching", "the bus at eight o'clock", "p"], ["make", "makes", "making", "snow angels in the yard", "p"],
    ["sing", "sings", "singing", "songs on the way to school", "p"], ["is", "is", "are", "ready for the snow", "pat"], ["has", "has", "have", "a new red sled", "p"],
    ["run", "runs", "running", "across the snow", "a"], ["eat", "eats", "eating", "a snack every morning", "a"], ["slide", "slides", "sliding", "on the ice", "a"],
    ["sit", "sits", "sitting", "by the front door", "t"], ["look", "looks", "looking", "full", "t"], ["stay", "stays", "staying", "in the closet", "t"], ["has", "has", "have", "a red lid", "t"]];
  skill({ id: "e4_agreement", name: "Subject-verb agreement", grades: [4, 5], group: "Writing: Grammar", inWorld: true,
    make() {
      const F = kids(), [sub0, head0, one, kind] = pick(SV_SUB), sub = F(sub0), head = F(head0), v = pick(SV_V.filter((x) => x[4].includes(kind)));
      let c, wr;
      if (v[0] === "is") { c = one ? "is" : "are"; wr = [one ? "are" : "is", "am", "be"]; }
      else if (v[0] === "has") { c = one ? "has" : "have"; wr = [one ? "have" : "has", "having"]; }
      else { c = one ? v[1] : v[0]; wr = [one ? v[0] : v[1], v[2]]; }
      const s = `${sub} ___ ${v[3]}.`;
      return { title: s, speak: `Which verb fits? ${blankSay(s)}`, body: sent(blankHtml(s)), answers: mk(c, wr, 3),
        explain: one ? `“${head}” is just one, so use “${c}”.` : head === "two people" ? `“${sub}” means two people, so use “${c}”.` : `“${head}” means more than one, so use “${c}”.` };
    } });

  const CITIES = ["Fort Wayne", "Evansville", "South Bend", "Bloomington", "Carmel", "Lafayette", "Muncie", "Terre Haute", "Kokomo", "Gary", "Columbus"];
  const MONTHS = ["January", "February", "March", "November", "December"];
  const LISTS = [["mittens", "hats", "scarves"], ["cocoa", "cookies", "popcorn"], ["sleds", "shovels", "snow boots"], ["pencils", "glue", "paper"],
    ["apples", "cheese", "crackers"], ["blankets", "pillows", "books"], ["carrots", "buttons", "sticks"]];
  const QUOTES_S = ["Let's go sledding", "It is snowing again", "I found my mitten", "Please pass the cocoa", "We can build a fort", "My boots are wet"];
  const QUOTES_Q = ["Can I come too", "Where is my scarf", "Do you want to skate", "Is school closed today"];
  skill({ id: "e4_commas", name: "Commas and quotation marks", grades: [4, 5], group: "Writing: Conventions", inWorld: false,
    make(grade) {
      const F = kids(), N = F.kid, k = rnd(8);
      let c, wr, why;
      if (k === 0) { const [x, y, z] = shuffle(fresh("LISTS", LISTS).slice()), v = pick(["packed", "bought", "found", "carried"]);
        c = `We ${v} ${x}, ${y}, and ${z}.`; wr = [`We ${v} ${x} ${y}, and ${z}.`, `We ${v}, ${x}, ${y} and ${z}.`, `We ${v} ${x}, ${y}, and, ${z}.`];
        why = "Use commas to separate three or more things in a list."; }
      else if (k === 1) { const m = pick(MONTHS), d = 1 + rnd(28), y = 2014 + rnd(8);
        c = `${N} was born on ${m} ${d}, ${y}.`; wr = [`${N} was born on ${m}, ${d} ${y}.`, `${N} was born on ${m} ${d} ${y}.`, `${N} was born, on ${m} ${d} ${y}.`];
        why = "In a date, put a comma between the day and the year."; }
      else if (k === 2) { const city = pick(CITIES);
        c = `We drove to ${city}, Indiana, to see Grandma.`; wr = [`We drove to ${city} Indiana to see Grandma.`, `We drove to, ${city} Indiana, to see Grandma.`, `We drove to ${city} Indiana, to see Grandma.`];
        why = "Put a comma between a city and its state."; }
      else if (k === 3) { const [iw, rest] = pick([["Yes", "I would like some cocoa."], ["No", "the bus is not here yet."], ["Well", "we could build a fort."], ["Wow", "that hill is steep!"]]);
        c = `${iw}, ${rest}`; wr = [`${iw} ${rest}`, `${iw} ${rest.replace(" ", ", ")}`];
        why = `Put a comma after an opening word like “${iw}”.`; }
      else if (k === 4) { const rest = pick(["please close the door.", "your sled is ready.", "come inside for dinner.", "can you help me shovel?"]);
        c = `${N}, ${rest}`; wr = [`${N} ${rest}`, `${N} ${rest.replace(" ", ", ")}`];
        why = "Use a comma after the name of the person you are talking to."; }
      else if (k === 5) { const q = fresh("QUOTES_S", QUOTES_S);
        c = `“${q},” said ${N}.`; wr = [`“${q}” said ${N}.`, `“${q}”, said ${N}.`, `${q}, said ${N}.`];
        why = "The comma goes inside the quotation marks, before the speaker's name."; }
      else if (k === 6) { const q = fresh("QUOTES_S", QUOTES_S);
        c = `${N} said, “${q}.”`; wr = [`${N} said “${q}.”`, `${N} said, “${q}”.`, `${N} said, ${q}.`];
        why = "Put a comma after “said”, and keep the end mark inside the quotation marks."; }
      else { const q = fresh("QUOTES_Q", QUOTES_Q);
        c = `“${q}?” asked ${N}.`; wr = [`“${q}”? asked ${N}.`, `“${q}?,” asked ${N}.`, `${q}? asked ${N}.`];
        why = "The question mark goes inside the quotation marks."; }
      return { title: "Which sentence is written correctly?", speak: "Which sentence uses commas and quotation marks correctly? Read each one carefully.",
        speakChoices: false, answers: mk(c, shuffle(wr), nFor(grade)), explain: why };
    } });

  // [weakest -> strongest, "the most" phrase, "the least" phrase]
  const SHADES = [[["cool", "cold", "freezing"], "the coldest", "the least cold"], [["warm", "hot", "boiling"], "the hottest", "the least hot"],
    [["damp", "wet", "soaked"], "the wettest", "the least wet"], [["big", "huge", "gigantic"], "the biggest", "the least big"],
    [["walk", "jog", "sprint"], "moving the fastest", "moving the slowest"], [["nibble", "eat", "gobble"], "eating the fastest", "eating the slowest"],
    [["like", "love", "adore"], "liking something the most", "liking something the least"], [["whisper", "talk", "shout"], "the loudest", "the quietest"],
    [["annoyed", "angry", "furious"], "the angriest", "the least angry"], [["dim", "bright", "blinding"], "the brightest", "the least bright"],
    [["sip", "drink", "gulp"], "drinking the fastest", "drinking the slowest"], [["tap", "knock", "pound"], "hitting the hardest", "hitting the softest"],
    [["toss", "throw", "hurl"], "throwing the hardest", "throwing the softest"], [["good", "great", "amazing"], "the best", "the least good"],
    [["drizzle", "rain", "downpour"], "the most rain", "the least rain"], [["chuckle", "laugh", "roar"], "laughing the most", "laughing the least"]];
  skill({ id: "e4_shades", name: "Shades of meaning", grades: [4, 5], group: "Reading Comprehension: Vocabulary", inWorld: true,
    make() {
      const [ws, most, least] = fresh("SHADES", SHADES), strong = Math.random() < 0.6, c = strong ? ws[ws.length - 1] : ws[0];
      return { title: `Which word means ${strong ? most : least}?`, speak: `Which word means ${strong ? most : least}?`, answers: mk(c, ws.filter((x) => x !== c), 3),
        explain: `From weakest to strongest: ${ws.join(", ")}. “${c}” is ${strong ? "the strongest" : "the weakest"}.` };
    } });

  // [passage, question, correct, wrong, wrong, wrong]
  const INF = [["{N}'s cheeks were bright red. {He} stamped snow off {his} boots and held {his} hands near the fire.", "Where had {N} probably been?", "outside in the snow", "at the beach", "asleep in bed", "in the bathtub"],
    ["Dad looked out the window and sighed. He pulled on his boots, zipped his coat, and grabbed the shovel.", "What is Dad about to do?", "shovel snow", "go to sleep", "cook dinner", "go swimming"],
    ["The kitchen smelled sweet. A tray of warm cookies sat on the counter, and Grandma was washing a mixing bowl.", "What did Grandma just do?", "bake cookies", "plant a garden", "wash the car", "go shopping"],
    ["{N} tiptoed past the couch. {His} little brother was curled up under a blanket with his eyes closed.", "Why did {N} tiptoe?", "{His} brother was sleeping.", "The floor was wet.", "{His} socks were new.", "The couch was broken."],
    ["The bus pulled away just as {N} ran out the door. {He} waved {his} arms and shouted, but the bus kept going.", "What happened?", "{N} missed the bus.", "{N} drove the bus.", "The bus waited.", "{N} stayed home sick."],
    ["Everyone in the gym was cheering. {N} held a shiny trophy high above {his} head.", "How does {N} feel?", "proud and happy", "bored", "scared", "sleepy"],
    ["The sidewalk was wet and covered with puddles. People were closing their umbrellas and looking up at the clouds.", "What just happened?", "It stopped raining.", "It started snowing.", "The sun set.", "A parade began."],
    ["{N} looked at {his} empty bowl and then at the pot on the stove. {He} held up {his} spoon and smiled at Mom.", "What does {N} want?", "more soup", "to wash dishes", "to go outside", "to take a nap"],
    ["Leaves crunched under our feet, and the trees were orange and red. We needed light jackets.", "What season is it?", "fall", "summer", "spring", "winter"],
    ["The dog stood by the door and whined. He looked at his leash on the hook, then back at {N}.", "What does the dog want?", "to go for a walk", "a bath", "a nap", "a new toy"],
    ["{N} opened the present and gasped. {He} hugged the box and jumped up and down.", "How does {N} feel about the gift?", "thrilled", "disappointed", "angry", "worried"],
    ["The lights flickered and went out. Outside, the wind howled and branches cracked.", "What made the lights go out?", "the storm", "the sunrise", "a barking dog", "the oven"],
    ["{N} kept looking at the clock. {He} had {his} coat on and {his} backpack zipped, waiting by the door.", "What is {N} waiting for?", "time to leave", "dinner", "bedtime", "a bath"],
    ["Mom put a thermometer under {N}'s tongue. Then she brought soup, tissues, and a blanket to the couch.", "What is happening?", "{N} is sick.", "It is {N}'s birthday.", "{N} is going to school.", "Mom is cleaning."],
    ["The ice on the pond had cracks, and water seeped up around the edges. A sign said KEEP OFF.", "Why is the sign there?", "The ice is not safe.", "Skating is free.", "The pond is new.", "The fish are asleep."],
    ["{N} raised {his} hand, then slowly lowered it. {He} stared at {his} desk as {his} face turned pink.", "How does {N} probably feel?", "shy or nervous", "angry", "sleepy", "bored"],
    ["Tiny footprints led from the woods to the garden. Half of the carrots were gone, and the rest had little bite marks.", "Who probably ate the carrots?", "a rabbit", "a fish", "a snowman", "the mail carrier"],
    ["{N} stepped onto the stage. {His} knees shook, and {he} took a deep breath before {he} began to sing.", "How does {N} feel?", "nervous", "bored", "sleepy", "angry"],
    ["The parking lot was full, and a long line of people waited at the door. A big banner said GRAND OPENING.", "What is happening?", "A new store is opening.", "The store is closing.", "It is midnight.", "The store is empty."],
    ["Grandpa took off his glasses and rubbed his eyes. He yawned and closed his book.", "What will Grandpa probably do next?", "go to sleep", "go jogging", "start a new book", "cook breakfast"],
    ["{N}'s boots were muddy, and {his} jeans had grass stains on the knees. {He} was holding a soccer ball.", "What did {N} probably do?", "play soccer outside", "take a bath", "read a book", "bake bread"],
    ["Snow covered every car, and the streets were quiet. No school buses drove by all morning.", "What can you tell?", "School was canceled.", "It was summer.", "It was a busy day.", "The buses were early."],
    ["The baby pointed at the cookie jar and said, “More!” Crumbs covered her chin.", "What did the baby already have?", "a cookie", "a nap", "a bath", "a carrot"],
    ["{N} packed sunscreen, sunglasses, a towel, and a pail and shovel.", "Where is {N} going?", "the beach", "the ice rink", "the library", "bed"],
    ["{N} looked at the broken vase on the floor and then at the cat. The cat licked its paw and looked away.", "What probably happened?", "The cat knocked over the vase.", "{N} bought a new vase.", "The vase was a gift.", "The cat was asleep all day."],
    ["Fresh narrow tracks led from the pine woods straight to the chicken coop, circled it twice, and vanished back into the trees.", "What was probably looking for food?", "a fox", "a penguin", "a whale", "a goldfinch"],
    ["Two steaming mugs waited beside a plate of gingersnaps. Grandpa pulled a second rocking chair close to the fireplace.", "What is Grandpa expecting?", "someone to join him", "a summer picnic", "a snowstorm inside", "bedtime right now"],
    ["{N} pulled a damp striped scarf over the warm radiator and set two soggy boots on the boot tray.", "What did {N} just finish doing?", "playing outside in the snow", "painting a picture", "riding a bicycle in July", "baking muffins"],
    ["The street outside sounded strangely hushed. Every mailbox wore a tall white cap, and even the mail truck stayed parked at the corner.", "What happened overnight?", "A heavy snow fell.", "A thunderstorm passed.", "A parade marched by.", "Leaves turned yellow."],
    ["The ground under the bird feeder was dusted with dozens of cracked sunflower shells, yet the feeder tray itself was completely bare.", "What happened at the feeder?", "Birds ate all the seeds.", "Wind painted the ground.", "Seeds never fell out.", "A snowman hid them."],
    ["Mom scraped thick white frost from the windshield while the car engine hummed steadily and white puffs drifted from the tailpipe.", "What is the weather like?", "freezing cold", "hot and sunny", "rainy and humid", "warm and breezy"],
    ["{N} leaned the sled against the workbench beside a wooden clamp, wood glue, and a cracked runner.", "What is {N} planning to do?", "fix the broken sled", "buy a brand-new bicycle", "paint the porch door", "wash the dishes"],
    ["Four pairs of boots sat lined up by size on the hall mat, from giant hiking boots down to tiny polka-dot snow boots.", "Who probably lives in this house?", "a family with adults and kids", "only one person", "only pet dogs", "no one at all"]];
  skill({ id: "e4_inference", name: "Making inferences", grades: [4, 5], group: "Reading Comprehension: Literature", inWorld: false,
    make() {
      const F = kids(), [p, qq, c, ...wr] = fresh("INF", INF).map(F);
      return { title: qq, speak: `${p} ${qq}`, body: card(p), answers: mk(c, shuffle(wr), 4),
        explain: `The passage does not say it, but the clues show it: ${c.replace(/\.$/, "")}.` };
    } });

  /* ===================================================================== GRADE 5 */
  // [word, "parts", meaning, wrong, wrong, wrong]
  const MORPH = [["export", "ex + port", "to carry out", "to carry in", "to throw out", "to break out"],
    ["import", "im + port", "to carry in", "to carry out", "to pull in", "to say in"],
    ["transport", "trans + port", "to carry across", "to carry back", "to look across", "to build across"],
    ["predict", "pre + dict", "to say before", "to say after", "to look before", "to write before"],
    ["inspect", "in + spect", "to look into", "to throw into", "to look away", "to carry into"],
    ["spectator", "spect + ator", "a person who watches", "a person who speaks", "a person who builds", "a person who carries"],
    ["interrupt", "inter + rupt", "to break in between", "to break apart forever", "to say in between", "to pull between"],
    ["erupt", "e + rupt", "to break out", "to break in", "to throw back", "to pull out"],
    ["subtract", "sub + tract", "to pull away", "to add on", "to throw away", "to pull toward"],
    ["attract", "at + tract", "to pull toward", "to push away", "to pull apart", "to throw toward"],
    ["project", "pro + ject", "to throw forward", "to throw back", "to pull forward", "to carry forward"],
    ["reject", "re + ject", "to throw back", "to throw forward", "to carry back", "to look back"],
    ["submarine", "sub + marine", "a ship that goes under the sea", "a ship that sails above the sea", "a fish that lives in a river", "a tool that measures the sea"],
    ["unbreakable", "un + break + able", "not able to be broken", "able to be broken", "broken again", "broken before"],
    ["reusable", "re + use + able", "able to be used again", "not able to be used", "used before", "full of uses"],
    ["misunderstand", "mis + understand", "to understand wrongly", "to understand again", "to understand before", "to understand fully"],
    ["disagreement", "dis + agree + ment", "a time when people do not agree", "a time when people agree again", "a person who agrees", "agreeing before"],
    ["fearlessness", "fear + less + ness", "the state of having no fear", "the state of being full of fear", "a person who is afraid", "fearing again"],
    ["preview", "pre + view", "to see before", "to see again", "to see wrongly", "to not see"],
    ["uncomfortable", "un + comfort + able", "not comfortable", "very comfortable", "comfortable again", "full of comfort"],
    ["thermometer", "therm + meter", "a tool that measures heat", "a tool that measures sound", "a tool that writes", "a tool that sees far"],
    ["biography", "bio + graph + y", "writing about a person's life", "a map of the earth", "the study of rocks", "a tool that measures life"],
    ["geology", "geo + logy", "the study of the earth", "the study of life", "the study of stars", "the study of sound"],
    ["audible", "aud + ible", "able to be heard", "able to be seen", "not able to be heard", "able to be carried"],
    ["visible", "vis + ible", "able to be seen", "able to be heard", "not able to be seen", "able to be moved"],
    ["portable", "port + able", "able to be carried", "able to be heard", "not able to be carried", "able to be broken"],
    ["invisible", "in + vis + ible", "not able to be seen", "able to be seen", "able to be heard", "seen again"],
    ["construction", "con + struct + ion", "the act of building", "the act of breaking", "the act of pulling", "the act of carrying"],
    ["microscope", "micro + scope", "a tool for seeing very small things", "a tool for hearing sounds", "a tool for seeing far away", "a tool for measuring heat"],
    ["telescope", "tele + scope", "a tool for seeing things far away", "a tool for seeing tiny things", "a tool for hearing far away", "a tool for writing"],
    ["incredible", "in + cred + ible", "hard to believe", "easy to believe", "believed again", "full of belief"],
    ["autograph", "auto + graph", "a name written by the person", "a picture of a car", "a machine that writes", "a list of names"]];
  skill({ id: "e5_morphology", name: "Roots and affixes (word meaning)", grades: [5], group: "Reading Foundations: Word Analysis", inWorld: false,
    make() {
      const [w, parts, c, ...wr] = fresh("MORPH", MORPH);
      return { title: `What does “${w}” mean?`, speak: `What does the word ${w} mean? Think about its parts: ${parts.replace(/\+/g, ",")}.`, body: word(w, "", parts),
        answers: mk(c, shuffle(wr), 4), explain: `${parts}: “${w}” means ${c}.` };
    } });

  const AFF5 = { prefix: [["pre", "before"], ["re", "again"], ["mis", "wrongly"], ["sub", "under"], ["trans", "across"], ["inter", "between"], ["un", "not"],
      ["ex", "out"], ["co", "together"], ["tri", "three"], ["bi", "two"], ["uni", "one"], ["semi", "half"], ["over", "too much"], ["anti", "against"],
      ["post", "after"], ["super", "above"]],
    suffix: [["less", "without"], ["ful", "full of"], ["able", "can be"], ["er", "one who"], ["ness", "state of"], ["ology", "study of"], ["est", "most"], ["ish", "a bit"]],
    root: [["port", "carry"], ["spect", "look"], ["dict", "say"], ["rupt", "break"], ["tract", "pull"], ["ject", "throw"], ["struct", "build"], ["aud", "hear"],
      ["vis", "see"], ["graph", "write"], ["phon", "sound"], ["therm", "heat"], ["geo", "earth"], ["bio", "life"]] };
  skill({ id: "e5_affixes", name: "Prefixes, suffixes, and roots", grades: [5], group: "Reading Foundations: Word Analysis", inWorld: true,
    make() {
      const kind = pick(["prefix", "suffix", "root"]), list = AFF5[kind], [a, m] = fresh("x" + kind, list);
      const show = (x) => (kind === "prefix" ? x + "-" : kind === "suffix" ? "-" + x : x);
      const others = shuffle(list.filter((x) => x[1] !== m && x[0] !== a && !nearMean(x[1], m)));
      if (Math.random() < 0.5) {
        return { title: `Which ${kind} means “${m}”?`, speak: `Which ${kind} means ${m}?`, speakChoices: false, body: word(`“${m}”`),
          answers: mk(show(a), others.map((x) => show(x[0])), 4), explain: `The ${kind} “${show(a)}” means ${m}.` };
      }
      return { title: `What does the ${kind} “${show(a)}” mean?`, speak: `What does the ${kind} ${a} mean?`, body: word(show(a)),
        answers: mk(m, others.map((x) => x[1]), 4), explain: `The ${kind} “${show(a)}” means ${m}.` };
    } });

  const TENSE = [["By the time the bus came, we ___ our snowman.", "had finished", ["have finished", "will finish", "finish"], "Use “had” for something done before another past event."],
    ["Right now, {N} ___ hot cocoa.", "is drinking", ["was drinking", "drank", "will drink"], "“Right now” means it is happening at this moment."],
    ["Tomorrow, the class ___ the science museum.", "will visit", ["visited", "has visited", "was visiting"], "“Tomorrow” tells us to use the future tense."],
    ["{N} ___ down the hill when {his} hat flew off.", "was sliding", ["is sliding", "will slide", "slides"], "Both things happened in the past, so use “was sliding”."],
    ["{N} ___ in Indiana since {he} was born.", "has lived", ["lived", "will live", "is living"], "“Since” goes with “has” or “have”: has lived."],
    ["Last winter, we ___ to see Grandma every Sunday.", "went", ["go", "will go", "are going"], "“Last winter” is in the past, so use “went”."],
    ["By next Friday, I ___ all my library books.", "will have read", ["had read", "have read", "was reading"], "“By next Friday” looks ahead, so use “will have read”."],
    ["When Mom called us, we ___ dinner.", "were eating", ["are eating", "will eat", "eat"], "Mom called in the past, so use “were eating”."],
    ["Yesterday, the wind ___ so hard that the trees bent.", "blew", ["blows", "will blow", "is blowing"], "“Yesterday” tells us to use the past tense."],
    ["Next week, {N} ___ in the winter concert.", "will sing", ["sang", "has sung", "was singing"], "“Next week” tells us to use the future tense."],
    ["These days, {N} ___ the dog every morning.", "walks", ["walk", "was walking", "had walked"], "“These days” means now, and “every morning” means again and again: walks."]];
  const TS = [["opened", "opens", "the door"], ["saw", "sees", "the fresh snow"], ["grabbed", "grabs", "{his} sled"], ["ran", "runs", "outside"],
    ["put", "puts", "on {his} boots"], ["laughed", "laughs", "at the puppy"], ["slipped", "slips", "on the ice"], ["picked", "picks", "up the shovel"],
    ["cleared", "clears", "the walk"], ["called", "calls", "{his} friend"], ["made", "makes", "a snow angel"], ["drank", "drinks", "warm cocoa"]];
  skill({ id: "e5_tense", name: "Verb tenses and tense shifts", grades: [5], group: "Writing: Grammar", inWorld: false,
    make() {
      const F = kids();
      if (Math.random() < 0.4) {
        const [a, b] = sample(TS, 2), past = Math.random() < 0.5, N = F.kid;
        const one = (x, p) => `${p ? x[0] : x[1]} ${F(x[2])}`;
        const c = `${N} ${one(a, past)} and ${one(b, past)}.`;
        return { title: "Which sentence keeps the same tense?", speak: "Which sentence keeps the verbs in the same tense?", speakChoices: false,
          answers: mk(c, [`${N} ${one(a, past)} and ${one(b, !past)}.`, `${N} ${one(a, !past)} and ${one(b, past)}.`], 3),
          explain: `Both verbs should be in the ${past ? "past" : "present"} tense: “${c}”` };
      }
      const [s0, c, wr, why] = fresh("TENSE", TENSE), s = F(s0);
      return { title: s, speak: `Which verb fits? ${blankSay(s)}`, body: sent(blankHtml(s)), answers: mk(c, shuffle(wr.slice()), 4), explain: why };
    } });

  const CONJ = [["{N} wanted to sled, ___ the hill was closed.", "but", ["so", "because", "or"]], ["We wore our warmest coats ___ it was freezing outside.", "because", ["but", "or", "until"]],
    ["It snowed all night, ___ school was canceled.", "so", ["because", "or", "unless"]], ["Do you want marshmallows ___ whipped cream?", "or", ["so", "because", "until"]],
    ["We can't skate ___ the ice is thick enough.", "until", ["so", "or", "because"]], ["Put on your hat, ___ your ears will get cold.", "or", ["so", "because", "until"]],
    ["{N} stayed inside ___ {he} had a bad cold.", "because", ["but", "or", "until"]], ["{N} shoveled the walk, ___ Dad salted the steps.", "and", ["or", "because", "unless"]],
    ["We will build a snowman ___ the snow is too powdery.", "unless", ["because", "so", "and"]], ["{N} practiced every day, ___ {he} won the spelling bee.", "so", ["but", "or", "unless"]],
    ["I like to skate, ___ my sister likes to ski.", "but", ["so", "because", "until"]], ["Wait inside ___ the bus comes.", "until", ["so", "but", "or"]],
    ["The road was icy, ___ Dad drove slowly.", "so", ["but", "or", "until"]], ["{N} was tired, ___ {he} kept skiing.", "but", ["so", "because", "or"]],
    ["You can have soup ___ a sandwich for lunch.", "or", ["so", "because", "until"]], ["The pond looked frozen, ___ the ice was really thin.", "but", ["so", "because", "or"]],
    ["{N} won't go outside ___ {he} finds {his} other boot.", "until", ["so", "but", "or"]], ["The birds came back ___ we filled the feeder.", "because", ["but", "or", "until"]],
    ["Hurry, ___ we will miss the bus!", "or", ["because", "until", "so"]], ["We finished our snow fort ___ it got dark.", "before", ["unless", "or", "so"]],
    ["{N} read a book ___ {he} waited for the bus.", "while", ["but", "or", "so"]], ["We stayed out ___ our noses turned pink.", "until", ["but", "or", "because"]]];
  const CONJ_WHY = { but: "“But” shows a surprise or a change.", because: "“Because” gives a reason.", so: "“So” tells what happened as a result.", or: "“Or” gives a choice.",
    and: "“And” adds another idea.", until: "“Until” tells up to what time.", unless: "“Unless” means “except if”.", before: "“Before” tells which came first.", while: "“While” means at the same time." };
  skill({ id: "e5_conjunctions", name: "Conjunctions", grades: [5], group: "Writing: Grammar", inWorld: true,
    make() {
      const F = kids(), [s0, c, wr] = fresh("CONJ", CONJ), s = F(s0);
      return { title: s, speak: `Which word fits? ${blankSay(s)}`, body: sent(blankHtml(s)), answers: mk(c, shuffle(wr.slice()), 4), explain: CONJ_WHY[c] };
    } });

  const FIG5 = { simile: FIG4.simile, metaphor: FIG4.metaphor,
    personification: ["The wind whispered through the trees.", "The old car groaned up the snowy hill.", "The snowflakes danced in the streetlight.",
      "The sun smiled down on the frozen lake.", "The alarm clock screamed at six o'clock.", "The fire gobbled up the dry logs.", "The icy branches waved hello.",
      "The stars winked at us from the dark sky.", "My warm bed begged me to come back.", "The snow hugged the little cabin.", "The hungry furnace roared to life."],
    hyperbole: ["I'm so hungry I could eat a whole moose!", "This backpack weighs a ton.", "I've told you a million times to wear your hat.",
      "It was so cold that my words froze in the air.", "{N} waited forever for the bus.", "The snowdrift was taller than a skyscraper.",
      "My little brother has a zillion toys.", "That sled went faster than a rocket.", "{N}'s cocoa was hotter than the sun.", "We walked a thousand miles to school today."] };
  skill({ id: "e5_figurative", name: "Figurative language", grades: [5], group: "Reading Comprehension: Vocabulary", inWorld: false,
    make() {
      const F = kids(), kind = pick(Object.keys(FIG5)), s = F(fresh("f5" + kind, FIG5[kind]));
      return { title: "What kind of figurative language is this?", speak: `${s} What kind of figurative language is this?`, body: card(s),
        answers: mk(kind, ["simile", "metaphor", "personification", "hyperbole"], 4), explain: FIG_WHY[kind] };
    } });

  // [passage, feeling, wrong, wrong, wrong]
  const MOOD = [["Gray clouds hung low over the empty playground. A cold rain fell, and the swings creaked back and forth with no one on them.", "gloomy", "cheerful", "excited", "proud"],
    ["The lake was still and quiet. Soft snow drifted down, and a single owl hooted in the pines.", "peaceful", "angry", "nervous", "silly"],
    ["{N} checked the clock again. Mom was an hour late, and the snow was getting deeper. Where could she be?", "worried", "cheerful", "proud", "silly"],
    ["“Who took my sled?” {N} shouted, stomping {his} boots. “I told everyone not to touch it!”", "angry", "calm", "cheerful", "sleepy"],
    ["{N} held up the blue ribbon and grinned. All those early mornings of practice had finally paid off.", "proud", "gloomy", "scared", "bored"],
    ["What made those strange tracks in the snow? {N} bent down and followed them toward the woods, wondering what {he} would find.", "curious", "angry", "sleepy", "gloomy"],
    ["The kitchen was warm and bright. Grandma hummed while the cookies baked, and everyone laughed at Grandpa's jokes.", "cheerful", "gloomy", "worried", "angry"],
    ["The house was dark and silent. A floorboard creaked somewhere upstairs, and {N} pulled the blanket over {his} head.", "scary", "cheerful", "proud", "bored"],
    ["Our team lost the game by one point. Nobody said a word on the long bus ride home.", "sad", "thrilled", "silly", "proud"],
    ["The puppy chased its tail around and around until it flopped into a pile of snow, looking very surprised.", "funny", "gloomy", "angry", "worried"],
    ["Only five more minutes until the winter concert! {N}'s heart pounded as {he} peeked out at the crowd.", "nervous", "bored", "angry", "sleepy"],
    ["{N} stared out the window at the rain. Another indoor recess. There was nothing to do, again.", "bored", "excited", "proud", "scared"],
    ["The new girl smiled when {N} saved her a seat. “Thank you,” she whispered, her eyes shining.", "heartwarming", "angry", "bored", "gloomy"],
    ["Snow sparkled on every branch like sugar. The sky was bright blue, and the whole world seemed new.", "joyful", "gloomy", "angry", "nervous"],
    ["The storm roared all night. Branches snapped, and the wind rattled the windows like an angry giant.", "scary", "peaceful", "silly", "cheerful"],
    ["{N} tore open the envelope. Inside was an invitation to the ice-skating party! {He} danced all around the kitchen.", "excited", "gloomy", "bored", "scared"],
    ["The classroom felt strange today. {N}'s best friend had moved away, and the seat next to {him} stayed empty all day.", "sad", "cheerful", "silly", "angry"],
    ["Why did the lights in the old barn turn on by themselves? {N} crept closer to the window to find out.", "curious", "bored", "sleepy", "angry"],
    ["Thunder boomed, and the bus slid on the icy road. {N} gripped the seat in front of {him} and held {his} breath.", "nervous", "peaceful", "silly", "bored"],
    ["The whole family sat around the table, passing warm bread and laughing about the day.", "cheerful", "gloomy", "angry", "scary"],
    ["The fire popped softly in the cabin. Everyone sipped cocoa under thick blankets as snow fell outside.", "cozy", "angry", "scary", "nervous"]];
  // the narrator's own voice is loud and clear in these, so they ask about tone; scenes ask about mood
  const TONE = [["Hooray! The first snow is here! {N} raced outside, laughing and catching flakes on {his} tongue.", "excited", "gloomy", "angry", "worried"],
    ["Grandpa told the same silly joke for the tenth time. Everyone groaned, and then everyone laughed anyway.", "playful", "gloomy", "scary", "angry"],
    ["Our snowman wore Dad's old tie and a pancake for a hat. Even the mail carrier stopped to laugh.", "funny", "gloomy", "scary", "angry"]];
  const FEEL = MOOD.map((x) => ["mood"].concat(x)).concat(TONE.map((x) => ["tone"].concat(x)));
  skill({ id: "e5_tone", name: "Tone and mood", grades: [5], group: "Reading Comprehension: Literature", inWorld: false,
    make() {
      const F = kids(), [ask, p, c, ...wr] = fresh("FEEL", FEEL).map(F);
      const qq = ask === "mood" ? "What is the mood (feeling) of this passage?" : "What is the narrator's tone (attitude)?";
      return { title: qq, speak: `${p} ${ask === "mood" ? "What is the mood, or feeling, of this passage?" : "What is the narrator's tone, or attitude?"}`, body: card(p),
        answers: mk(c, shuffle(wr), 4),
        explain: ask === "mood" ? `Mood is the feeling a passage gives you. The details here give it ${an(c)} feeling.` : `Tone is the narrator's attitude. The words here have ${an(c)} tone.` };
    } });

  // {p: sentences, main, claim, ev: index of the sentence that supports the claim, off: an outside sentence,
  //  no: passage sentences that clearly do NOT support the claim, the only ones offered as wrong evidence,
  //  det: only where a sentence says the main idea again: the details that may stand beside it}
  const EVID = [{ p: ["The snowshoe hare is built for winter.", "Its huge back feet spread out like snowshoes, so it can run on top of deep snow.", "In fall, its brown fur turns white to blend in.", "When plants are buried, it eats twigs and bark."],
      main: "The snowshoe hare has features that help it survive winter.", claim: "the hare's body helps it move in deep snow", ev: 1, no: [2, 3], off: "Rabbits make good pets for many families." },
    { p: ["Cities spread salt on icy roads in winter.", "Salt lowers the temperature at which water freezes.", "That means ice can melt even when it is below freezing.", "However, too much salt can harm plants and streams near the road."],
      main: "Salt melts ice on roads, but it can also cause harm.", claim: "road salt can be bad for nature", ev: 3, no: [1, 2], off: "Sand is made of tiny bits of rock." },
    { p: ["Northern cardinals do not fly south for the winter.", "They stay in Indiana all year long.", "In fact, the cardinal is Indiana's state bird.", "Their bright red feathers are easy to spot against white snow."],
      main: "Cardinals are birds that stay in Indiana all year.", claim: "cardinals are easy to see in winter", ev: 3, no: [2], det: [2, 3], off: "Many robins fly south when it gets cold." },
    { p: ["Some towns near Lake Michigan get much more snow than towns farther away.", "Cold wind blows across the warmer lake and picks up moisture.", "When the wind reaches land, the moisture falls as heavy snow.", "This is called lake-effect snow."],
      main: "Lake Michigan can cause heavy snow in nearby towns.", claim: "the wind picks up water from the lake", ev: 1, no: [3], det: [1, 3], off: "Lake Michigan is popular for swimming in summer." },
    { p: ["Sled dogs are amazing athletes.", "A team can pull a sled more than one hundred miles in a single day.", "Their thick double coats keep them warm even far below zero.", "Mushers protect the dogs' paws with little booties."],
      main: "Sled dogs are strong, tough animals.", claim: "sled dogs can handle extreme cold", ev: 2, no: [1], off: "Cats can sleep for more than twelve hours a day." },
    { p: ["Our school started a recycling program in January.", "Each classroom now has a blue bin for paper and plastic.", "In the first month, we kept forty bags of trash out of the landfill.", "The principal says she is proud of every student."],
      main: "The school's new recycling program is working.", claim: "the program cut down on trash", ev: 2, no: [1, 3], off: "Some landfills are far away from town." },
    { p: ["Black bears spend much of the winter in dens.", "During this time, their heart rate can drop from about fifty beats a minute to under ten.", "They may go months without eating or drinking.", "They live off the fat they stored up in the fall."],
      main: "Black bears survive winter by slowing their bodies down.", claim: "a bear's body slows down in winter", ev: 1, no: [3], off: "Bears are very good at climbing trees." },
    { p: ["People have ice skated for thousands of years.", "The first skates were made from animal bones tied to boots.", "Later, people added metal blades, which glided much faster.", "Today, skating is an Olympic sport."],
      main: "Ice skating has changed a lot over time.", claim: "early skates were very different from skates today", ev: 1, no: [3], off: "Hockey pucks are made of hard rubber." },
    { p: ["Snow might seem cold, but it can actually help keep things warm.", "Fresh snow is full of tiny pockets of air.", "These pockets trap heat, like a fluffy blanket.", "Mice and voles live in tunnels under the snow all winter."],
      main: "Snow can act like a warm blanket.", claim: "some animals make a winter home in the snow", ev: 3, no: [1, 2], det: [1, 3], off: "Some people like to shovel snow early in the morning." },
    { p: ["Ms. Rivera's class wanted to read one thousand books by spring.", "Students kept a chart on the wall and added a star for each book.", "Some kids read at lunch, and others read to younger students.", "By March, every square on the chart was full of stars."],
      main: "The class worked hard to reach a big reading goal.", claim: "the class reached its goal", ev: 3, no: [1, 2], off: "Stars are giant balls of hot gas." },
    { p: ["Frostbite happens when skin freezes in very cold weather.", "Fingers, toes, ears, and noses are most at risk.", "Wearing layers, hats, and mittens helps prevent it.", "If skin turns pale or numb, go inside right away."],
      main: "Frostbite is dangerous, but you can prevent it.", claim: "you can protect yourself from frostbite", ev: 2, no: [1], off: "Some animals change color in winter." },
    { p: ["Wilson Bentley was a Vermont farmer who loved snow.", "In 1885, he became the first person to photograph a single snowflake.", "He took more than five thousand snowflake pictures in his life.", "His photos showed that snowflakes have amazing, detailed shapes."],
      main: "Wilson Bentley's photos showed the beauty of snowflakes.", claim: "Bentley worked on his photos for many years", ev: 2, no: [1, 3], det: [1, 2], off: "Vermont is famous for maple syrup." },
    { p: ["Emperor penguins raise their chicks in one of the coldest places on Earth.", "The father holds the egg on his feet for about two months.", "During that time, he eats nothing at all.", "The fathers huddle in big groups to share warmth."],
      main: "Emperor penguin fathers work hard to keep their eggs safe.", claim: "penguin fathers give up a lot for their eggs", ev: 2, no: [3], off: "Most penguins live south of the equator." },
    { p: ["Gardeners get ready for winter in the fall.", "They cover flower beds with a thick layer of leaves or straw.", "This layer, called mulch, protects roots from freezing.", "In spring, the mulch breaks down and feeds the soil."],
      main: "Mulch helps protect gardens through the winter.", claim: "mulch is still useful after winter ends", ev: 3, no: [1, 2], det: [1, 3], off: "Tomatoes grow best in hot summer weather." },
    { p: ["Northern lights, or auroras, glow in winter skies near the North Pole.", "Tiny charged particles from the sun rush toward Earth.", "When those particles meet gases high in our air, they shine in ribbons of green and purple.", "Clear dark nights far from city lights offer the best view."],
      main: "Solar particles create glowing auroras in dark winter skies.", claim: "city lights can make auroras harder to see", ev: 3, no: [1, 2], det: [1, 3], off: "Most constellations shift positions each season." },
    { p: ["A quinzhee is a simple snow shelter campers sometimes build.", "First, builders pile loose snow into a large mound and let it settle.", "Once the snow packs tightly together, they hollow out a small doorway and sleeping space inside.", "Thick snow walls block fierce wind and help trap body warmth."],
      main: "A quinzhee uses packed snow walls to shelter campers from winter wind.", claim: "campers wait for the snow pile to pack before digging", ev: 2, no: [0, 3], det: [1, 3], off: "Tents often come with lightweight aluminum poles." },
    { p: ["Many evergreen trees grow in tall cone shapes.", "The sloped branches point downward rather than straight out.", "Heavy winter snow slides off those slopes before piling too deep.", "Because of this shape, fewer evergreen branches snap during blizzards."],
      main: "Cone-shaped evergreen trees shed heavy winter snow to protect their branches.", claim: "the tree's shape helps prevent broken branches", ev: 3, no: [0, 1], det: [1, 3], off: "Palm trees grow well on sunny coastal beaches." },
    { p: ["Winter roads often develop potholes by early spring.", "Rain or melted snow slips down into tiny cracks in the pavement.", "When temperatures plunge at night, the trapped water freezes and expands.", "Over many freeze-and-thaw cycles, bits of road break loose and form holes."],
      main: "Repeated freezing and melting water causes potholes in winter roads.", claim: "freezing water grows larger inside road cracks", ev: 2, no: [0, 1], det: [1, 2], off: "Bridges require fresh paint every few summers." },
    { p: ["Communities often post safety signs near frozen ponds and rivers.", "Moving water under a river stays thinner than still water in a small pond.", "Snow resting on top of ice can hide weak spots and cracks from view.", "Officials always measure ice thickness carefully before allowing skaters on."],
      main: "Ice safety depends on thickness, moving water, and hidden weak spots.", claim: "snow can make dangerous ice harder to spot", ev: 2, no: [0, 3], det: [1, 2], off: "Ice hockey games include three twenty-minute periods." }];
  skill({ id: "e5_evidence", name: "Main idea and supporting evidence", grades: [5], group: "Reading Comprehension: Informational", inWorld: false,
    make() {
      const it = fresh("EVID", EVID), text = it.p.join(" ");
      if (Math.random() < 0.5) {
        const det = (it.det || [1, 2, 3].filter((i) => i !== it.ev)).map((i) => it.p[i]);
        return { title: "What is the main idea?", speak: `${text} What is the main idea?`, body: card(text), answers: mk(it.main, det.concat([it.off]), 3),
          explain: `The main idea is what all the sentences are about: ${it.main}` };
      }
      const wrong = [it.p[pick(it.no)], it.off];
      return { title: `Which sentence best shows that ${it.claim}?`, speak: `${text} Which sentence best supports the idea that ${it.claim}?`,
        body: card(text), answers: mk(it.p[it.ev], wrong, 3), explain: `“${it.p[it.ev]}” gives the evidence that ${it.claim}.` };
    } });

  // [passage, theme, wrong, wrong, wrong, inference? [question, correct, wrong, wrong, wrong]]
  const THEME = [["{N} wanted to win the snow-fort contest alone, but {his} walls kept falling down. When {he} finally asked {his} friends to help, they built the biggest fort on the block.",
      "Working together helps us do more.", "Snow forts are fun to build.", "It is best to work alone.", "Winter is the best season.", ["Why did the walls stop falling?", "Friends helped build them.", "The snow got softer.", "{N} gave up.", "It stopped snowing."]],
    ["Every day, {N} fell on the ice. Every day, {he} got up and tried again. By the end of winter, {he} could skate a perfect circle.",
      "If you keep trying, you will improve.", "Ice is very slippery.", "Skating is easy for everyone.", "Give up when something is hard.", ["What kind of person is {N}?", "determined", "lazy", "careless", "shy"]],
    ["{N} found a wallet on the sidewalk with twenty dollars inside. {He} could have kept it, but {he} turned it in at the office. The owner was so thankful that she cried.",
      "Being honest is the right thing to do.", "Money is useful.", "Finders keepers.", "Always look at the sidewalk.", ["How did the owner feel?", "very grateful", "angry", "bored", "confused"]],
    ["A new student, {B}, ate lunch alone. {N} sat with her and asked about her old school. By Friday, they were best friends.",
      "Being kind to someone new can start a friendship.", "Lunch is the best part of school.", "New students like to be alone.", "Friday is a fun day.", ["How did {B} probably feel at first?", "lonely", "excited", "angry", "silly"]],
    ["{N} bragged that {he} was the fastest sledder. {He} didn't bother to steer and crashed into a snowbank while slower kids zoomed past {him}.",
      "Being too proud can lead to mistakes.", "Snowbanks are soft.", "Fast is always best.", "Never go sledding.", ["Why did {N} crash?", "{He} didn't steer.", "The hill was too short.", "{His} sled broke.", "Someone pushed {him}."]],
    ["All fall, the squirrel gathered nuts while the blue jay played. When snow covered the ground, the squirrel had plenty to eat, but the jay went hungry.",
      "Planning ahead pays off.", "Squirrels like nuts.", "Playing is better than working.", "Blue jays are pretty birds.", ["Why was the jay hungry?", "It did not save food.", "It ate too much.", "It was sick.", "The squirrel took its food."]],
    ["{N} was afraid to sing alone in the winter concert. {His} teacher said, “Just try one line.” {N} sang it, and the crowd cheered.",
      "Facing your fears can lead to good things.", "Concerts are long.", "Teachers like music.", "Never sing alone.", ["How did {N} feel after the crowd cheered?", "proud", "angry", "bored", "sleepy"]],
    ["{N} broke Grandma's snow globe and hid the pieces. {He} felt awful all week. When {he} finally told her, she hugged {him} and said, “Thank you for telling me.”",
      "Telling the truth is better than hiding a mistake.", "Snow globes break easily.", "Grandmas give hugs.", "Hide things you break.", ["Why did {N} feel awful all week?", "{He} was keeping a secret.", "{He} had a cold.", "{He} lost a game.", "{He} missed the bus."]],
    ["Two brothers argued over one sled all morning and never went down the hill. At last they rode it together and had the best run of the day.",
      "Sharing can be better than fighting.", "Sleds are expensive.", "Hills are steep.", "Brothers always fight.", ["What did the brothers waste by arguing?", "their morning", "their money", "their snacks", "their sled"]],
    ["{N}'s snowman was small and lopsided. {He} felt silly until a little kid walked by and said, “That's the best snowman ever!” {N} smiled all the way home.",
      "Something doesn't have to be perfect to be special.", "Snowmen melt.", "Little kids like snow.", "Only build big snowmen.", ["How did {N} feel at first?", "embarrassed", "proud", "angry", "sleepy"]],
    ["Every snowy night, old Mr. Diaz shoveled the sidewalk for the whole street. Few people thanked him. One morning, the children left him a giant thank-you card.",
      "We should thank people who help us.", "Shoveling is hard work.", "Old people like snow.", "Never shovel at night.", ["Why did the children make a card?", "to thank Mr. Diaz", "for a school project", "because it was his birthday", "to sell it"]],
    ["{N} wanted a new sled right away, but {he} saved {his} allowance for three months. When {he} finally bought it, {he} took extra good care of it.",
      "Things we work for mean more to us.", "Sleds cost money.", "Spend money as soon as you get it.", "Winter lasts three months.", ["Why did {N} take good care of the sled?", "{He} worked hard to get it.", "It was a gift.", "It was old.", "{His} mom told {him} to."]],
    ["A tiny mouse chewed through a net to free a trapped owl. Weeks later, the owl hooted a warning when a fox crept near the mouse's nest.",
      "Kindness can come back to you.", "Owls hunt at night.", "Foxes are sneaky.", "Small animals can't help big ones.", ["Why did the owl warn the mouse?", "The mouse had helped it.", "The owl was hungry.", "The fox asked it to.", "The owl was lost."]],
    ["{N} laughed when a classmate slipped on the ice. The next day, {N} slipped, and nobody laughed. They helped {him} up instead, and {N} felt ashamed.",
      "Treat others the way you want to be treated.", "Ice is slippery.", "Laughing is healthy.", "Always walk carefully.", ["Why did {N} feel ashamed?", "{He} had laughed at someone.", "{He} fell down.", "{He} lost a mitten.", "{He} was late."]],
    ["The neighbors on Maple Street each shoveled only their own sidewalk, so the corners stayed icy. One Saturday, everyone shoveled together, and the whole street was clear by noon.",
      "Working together helps everyone.", "Saturdays are for chores.", "Ice is dangerous.", "Shovel only your own walk.", ["What changed on Saturday?", "Everyone worked together.", "It stopped snowing.", "A snowplow came.", "The ice melted."]],
    ["{N} wanted to quit piano because the new song was hard. {He} practiced a little every day anyway. At the spring recital, {he} played it without a single mistake.",
      "Practice helps you get better.", "Piano songs are hard.", "Quit when things get hard.", "Recitals happen in spring.", ["How did {N} feel at the recital?", "proud", "bored", "angry", "scared"]],
    ["When the snowstorm closed the town library, neighbors placed favorite books inside a dry porch cabinet. By Friday, ten families had traded stories and discovered new authors.",
      "Communities can solve problems by sharing.", "Cabinets belong on porches.", "Storms always happen on Fridays.", "Libraries never reopen.", ["What did neighbors do to help each other?", "traded books", "sold scarves", "built a sled", "shoveled roofs"]],
    ["{N} was eager to race down the steep hill, but noticed a younger child wobbling nervously on skates nearby. {N} spent twenty minutes guiding the child gently along the railing until she beamed with pride.",
      "Helping someone else can feel as good as winning.", "Railings are slippery.", "Races are always boring.", "Never skate in winter.", ["Why did {N} skip the race?", "to help a younger skater", "because the hill melted", "to go home early", "to look for mittens"]],
    ["When {N}'s favorite mitten tore at the thumb, {he} almost threw it in the trash. Instead, Grandma taught {him} neat stitches with bright yarn, making it warmer and stronger than before.",
      "Taking care to fix things can be better than replacing them.", "Trash cans are full.", "Yarn is only for scarves.", "Mittens never rip.", ["How did the mitten end up after mending?", "warmer and stronger", "smaller and wet", "lost in the snow", "ready for summer"]],
    ["While racing to catch a snowball, {N} bumped right into {A}'s carefully sculpted ice lantern and cracked its edge. {N} immediately owned up to the mistake and helped pack fresh snow to repair it.",
      "Apologizing and making amends builds trust.", "Ice lanterns are weak.", "Never play catch in winter.", "Run away after mistakes.", ["What did {N} do right after cracking the lantern?", "told the truth and helped fix it", "blamed the wind", "hid behind a tree", "went straight to bed"]],
    ["Every weekend, {N} wished for a beach vacation until a power outage forced the family to camp beside the fireplace with board games and toasted apples. They laughed so hard that no one missed the television.",
      "Good company can turn a setback into a favorite memory.", "Beaches are never fun.", "Televisions break every storm.", "Apples taste best cold.", ["What helped the family enjoy the power outage?", "spending fun time together", "buying a new TV", "going to the mall", "driving to the beach"]]];
  skill({ id: "e5_theme", name: "Theme and inference", grades: [5], group: "Reading Comprehension: Literature", inWorld: false,
    make() {
      const F = kids(), it = fresh("THEME", THEME), p = F(it[0]);
      if (Math.random() < 0.35 && it[5]) {
        const [qq, c, ...wr] = it[5].map(F);
        return { title: qq, speak: `${p} ${qq}`, body: card(p), answers: mk(c, shuffle(wr), 4), explain: `Use the clues in the story: ${c.replace(/\.$/, "")}.` };
      }
      return { title: "What is the theme (lesson) of this story?", speak: `${p} What is the lesson of this story?`, body: card(p),
        answers: mk(it[1], shuffle(it.slice(2, 5)), 4), explain: `The theme is the big lesson: ${it[1]}` };
    } });

  /* ---------- Winter Reading Passage Library (Grades 1-5, L-24) ----------
     Original short winter passages across all five grades covering main idea,
     key detail, inference, and vocabulary in context (zero grade labels in prompts). */
  const WINTER_PASSAGES = {
    1: [
      { id: "wp1_sled", title: "The Red Sled", text: "Sam has a red sled. He pulls it up the big hill. Zip! Sam slides fast down the snow.",
        qs: [
          { skill: "key_detail", q: "What color is Sam's sled?", c: "red", w: ["blue", "green"], ex: "The story says Sam has a red sled." },
          { skill: "main_idea", q: "What is this story mostly about?", c: "Sam riding his sled down a hill", w: ["Sam baking warm soup", "Sam swimming in a lake"], ex: "The story is about Sam riding his sled down a hill." },
          { skill: "inference", q: "How does Sam probably feel?", c: "happy and excited", w: ["sleepy and bored", "sad and lonely"], ex: "Sliding fast down the hill shows Sam feels happy and excited." },
          { skill: "vocab", q: "What does “zip” show about the sled?", c: "It moves fast", w: ["It sits still", "It is heavy"], ex: "“Zip” shows it moves fast." }
        ] },
      { id: "wp1_cocoa", title: "Hot Cocoa", text: "Snow falls on the porch. Mia drinks warm cocoa in a big blue mug. Three soft marshmallows float on top.",
        qs: [
          { skill: "key_detail", q: "How many marshmallows are in the mug?", c: "three", w: ["one", "six"], ex: "The story says three soft marshmallows float on top." },
          { skill: "main_idea", q: "What is this story mostly about?", c: "Mia enjoying hot cocoa on a snowy day", w: ["Mia painting a wooden boat", "Mia looking for shells"], ex: "It is about Mia enjoying hot cocoa on a snowy day." },
          { skill: "inference", q: "What is the weather like outside?", c: "cold and snowy", w: ["hot and sunny", "windy and dusty"], ex: "Snow falling on the porch tells us it is cold and snowy." },
          { skill: "vocab", q: "What does “float” mean here?", c: "stay on top", w: ["sink down", "fall out"], ex: "The marshmallows float, so they stay on top." }
        ] },
      { id: "wp1_hat", title: "The Lost Hat", text: "Leo drops his warm hat by the gate. Pip the dog sniffs the snow and picks it up. Pip runs back to Leo with the hat.",
        qs: [
          { skill: "key_detail", q: "Who picks up the hat?", c: "Pip the dog", w: ["a little bird", "Leo's dad"], ex: "Pip the dog picks up the hat." },
          { skill: "main_idea", q: "What is this story mostly about?", c: "A dog helping find a lost hat", w: ["A cat napping on a bed", "A bus ride to school"], ex: "The story is about a dog helping find a lost hat." },
          { skill: "inference", q: "How does Leo feel when Pip brings the hat back?", c: "glad", w: ["mad", "tired"], ex: "Leo would feel glad to get his warm hat back." },
          { skill: "vocab", q: "What does “sniffs” mean?", c: "smells with a nose", w: ["jumps very high", "sings a song"], ex: "When a dog sniffs, it smells with a nose." }
        ] },
      { id: "wp1_den", title: "The Warm Den", text: "Cold wind blows in the woods. A small fox curls up in a cozy den under a tree. Thick fur keeps the fox warm.",
        qs: [
          { skill: "key_detail", q: "Where is the fox's den?", c: "under a tree", w: ["on a pond", "by a road"], ex: "The fox is in a den under a tree." },
          { skill: "main_idea", q: "What is this story mostly about?", c: "How a fox stays warm in winter", w: ["How birds build nests", "How fish swim fast"], ex: "It tells how a fox stays warm in winter." },
          { skill: "inference", q: "Why does the fox stay inside the den?", c: "to stay safe from the cold wind", w: ["to play in the sun", "to look for bugs"], ex: "Cold wind blows outside, so the fox rests to stay safe from the cold wind." },
          { skill: "vocab", q: "What does “cozy” mean?", c: "warm and comfy", w: ["wet and icy", "loud and wild"], ex: "A cozy den feels warm and comfy." }
        ] }
    ],
    2: [
      { id: "wp2_tracks", title: "Snowy Tracks", text: "Maya walked to the park after fresh snow fell. Tiny bird tracks crisscrossed beside the bench, and bigger dog prints led toward the gate. Maya sprinkled crumbs near the oak tree for the hungry birds.",
        qs: [
          { skill: "key_detail", q: "Where did Maya sprinkle the crumbs?", c: "near the oak tree", w: ["on the slide", "inside the car"], ex: "Maya sprinkled crumbs near the oak tree." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "Spotting tracks in the snow and feeding birds", w: ["Learning how to ice skate", "Shoveling the front porch"], ex: "The passage is about spotting tracks in the snow and feeding birds." },
          { skill: "inference", q: "Why were the tracks so easy to see?", c: "Fresh snow had just fallen", w: ["The grass was dry", "It was nighttime"], ex: "Fresh snow had just fallen, leaving clear prints." },
          { skill: "vocab", q: "What does “crisscrossed” mean?", c: "crossed back and forth", w: ["went straight up", "melted away"], ex: "Crisscrossed means crossed back and forth." }
        ] },
      { id: "wp2_bridge", title: "Frost on the Bridge", text: "Early in the morning, thin white frost sparkled across the wooden bridge. Ava tapped one rail carefully because the boards looked slick. She held Grandpa's hand and took slow, steady steps across.",
        qs: [
          { skill: "key_detail", q: "Who walked across the bridge with Ava?", c: "Grandpa", w: ["Aunt Lucy", "her brother"], ex: "Ava walked across with Grandpa by holding his hand." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "Crossing a frosty bridge carefully", w: ["Building a wooden bridge", "Playing tag in the yard"], ex: "The passage is about crossing a frosty bridge carefully." },
          { skill: "inference", q: "Why did Ava take slow, steady steps?", c: "She did not want to slip on the frost", w: ["She was carrying heavy books", "She was looking for shells"], ex: "The boards looked slick, so she did not want to slip on the frost." },
          { skill: "vocab", q: "What does “slick” mean?", c: "slippery", w: ["bumpy", "sticky"], ex: "Slick means slippery." }
        ] },
      { id: "wp2_fort", title: "The Snow Fort", text: "Owen and Nora packed wet snow into neat square bricks. Together they stacked a curving wall to block the brisk wind. Once it was tall enough, they giggled inside and planned their afternoon snowball toss.",
        qs: [
          { skill: "key_detail", q: "What shape were the snow bricks?", c: "square", w: ["round", "triangle"], ex: "They packed snow into neat square bricks." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "Two friends building a snow fort together", w: ["Washing muddy winter boots", "Baking cinnamon bread"], ex: "The passage is about two friends building a snow fort together." },
          { skill: "inference", q: "Why was wet snow good for building the fort?", c: "It packed together neatly", w: ["It melted very fast", "It blew away easily"], ex: "Wet snow works well because it packed together neatly." },
          { skill: "vocab", q: "What does “brisk” mean?", c: "cool and fresh", w: ["hot and dry", "slow and muddy"], ex: "A brisk wind feels cool and fresh." }
        ] }
    ],
    3: [
      { id: "wp3_bell", title: "The Sleigh Bell", text: "Each December, the neighborhood park hung brass bells along the sledding fence. Whenever a gust swept across the ridge, the bells chimed softly over the snow. Kids listened for that cheerful signal to know the hill was breezy and fast.",
        qs: [
          { skill: "key_detail", q: "Where were the brass bells hung?", c: "along the sledding fence", w: ["on the library roof", "inside the cabin", "across the river"], ex: "The bells were hung along the sledding fence." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "How brass bells chimed in winter wind at the park", w: ["How sleds are painted", "Why deer shed antlers", "How to bake apple pie"], ex: "It describes how brass bells chimed in winter wind at the park." },
          { skill: "inference", q: "What made the bells chime softly?", c: "gusts of wind", w: ["heavy traffic", "bright sunshine", "falling leaves"], ex: "When a gust swept across the ridge, gusts of wind made the bells ring." },
          { skill: "vocab", q: "What does “chimed” mean?", c: "rang with a musical sound", w: ["froze into ice", "sank into snow", "broke in half"], ex: "Chimed means rang with a musical sound." }
        ] },
      { id: "wp3_cardinal", title: "Red on White", text: "While many songbirds travel south for warmth, northern cardinals stay through icy winters. Males flash bright red feathers that stand out vividly against fresh white snow. They crack tough sunflower seeds with strong beaks to keep up their energy.",
        qs: [
          { skill: "key_detail", q: "What helps cardinals crack tough seeds?", c: "strong beaks", w: ["long tails", "thick claws", "soft feathers"], ex: "They use strong beaks to crack tough sunflower seeds." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "How northern cardinals handle cold winters", w: ["Why robins sing in May", "How ducks migrate south", "How trees grow tall"], ex: "It tells how northern cardinals handle cold winters." },
          { skill: "inference", q: "Why are male cardinals easy to spot in January?", c: "Red feathers contrast with white snow", w: ["They live indoors", "They never fly", "They glow at night"], ex: "Bright red feathers contrast with white snow." },
          { skill: "vocab", q: "What does “vividly” mean?", c: "brightly and clearly", w: ["darkly and faintly", "quietly and slowly", "roughly and badly"], ex: "Vividly means brightly and clearly." }
        ] }
    ],
    4: [
      { id: "wp4_sap", title: "The Sugar House", text: "Toward the end of winter, sunny afternoons and frosty nights wake the sugar maples. Sap begins flowing beneath the bark, carrying trace sugars from the roots upward. In the steamy sugar house, farmers boil down forty gallons of clear sap to make just one gallon of rich maple syrup.",
        qs: [
          { skill: "key_detail", q: "About how many gallons of sap make one gallon of syrup?", c: "forty", w: ["ten", "four", "hundred"], ex: "Farmers boil down forty gallons of sap for one gallon of syrup." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "Turning maple sap into thick syrup in late winter", w: ["Planting corn in hot weather", "Building wooden barns", "Gathering acorns in October"], ex: "The main idea is turning maple sap into thick syrup in late winter." },
          { skill: "inference", q: "Why is the sugar house steamy?", c: "Boiling sap sends water vapor into the air", w: ["It is filled with snowdrifts", "Windows are made of ice", "Wind blows dust inside"], ex: "Boiling sap sends water vapor into the air, making the room steamy." },
          { skill: "vocab", q: "What does “trace” mean in “trace sugars”?", c: "very small amounts", w: ["loud noises", "bright colors", "heavy boxes"], ex: "Trace means very small amounts." }
        ] },
      { id: "wp4_subnivean", title: "Life Under the Snow", text: "Although a snowy meadow looks deserted, a hidden world hums beneath the surface. Meadow voles carve winding tunnels right along the frozen ground where air pockets trap gentle warmth. Protected from icy gusts and prowling hawks, the tiny rodents munch on stored grasses until spring.",
        qs: [
          { skill: "key_detail", q: "What do meadow voles eat in their tunnels?", c: "stored grasses", w: ["fresh berries", "pine cones", "frozen fish"], ex: "They munch on stored grasses until spring." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "How snow tunnels shelter voles through winter", w: ["How hawks hunt in summer", "Why wind knocks down fences", "How farmers harvest wheat"], ex: "It explains how snow tunnels shelter voles through winter." },
          { skill: "inference", q: "Why is it safer for voles beneath the snow?", c: "Hawks and cold wind cannot reach them easily", w: ["Snow is hotter than summer", "Food grows faster underground", "Rivers stop flowing"], ex: "The tunnels keep them safe because hawks and cold wind cannot reach them easily." },
          { skill: "vocab", q: "What does “deserted” mean?", c: "empty and lifeless", w: ["crowded and noisy", "sunny and green", "bright and warm"], ex: "Deserted means empty and lifeless." }
        ] }
    ],
    5: [
      { id: "wp5_quinzhee", title: "The Snow Shelter", text: "Before setting off across the northern ridge, the winter hikers reviewed how to pack a quinzhee. Loose powder contains abundant air, so shoveling it into a mound and waiting allows crystals to bond firmly. Once hollowed out, the domed ceiling reflects body heat, keeping the interior far warmer than the howling gale outside.",
        qs: [
          { skill: "key_detail", q: "What allows loose snow crystals in the mound to bond?", c: "waiting after piling it up", w: ["pouring boiling water", "flattening it with skis", "sprinkling dry leaves"], ex: "Crystals bond firmly by waiting after piling it up into a mound." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "Why packed snow domes protect hikers from extreme cold", w: ["How to map a mountain trail", "Why hikers avoid bright lanterns", "How compasses point north"], ex: "The main idea is why packed snow domes protect hikers from extreme cold." },
          { skill: "inference", q: "Why is the inside warmer than the outside?", c: "The dome blocks wind and traps body heat", w: ["Campfires burn through the roof", "Snow absorbs sunlight all night", "Trees grow inside"], ex: "The dome blocks wind and traps body heat." },
          { skill: "vocab", q: "What does “abundant” mean?", c: "plentiful", w: ["scarce", "invisible", "heavy"], ex: "Abundant means plentiful." }
        ] },
      { id: "wp5_aurora", title: "Ribbons in the Dark", text: "On crisp cloudless nights near the polar circle, travelers sometimes witness shifting curtains of green and violet light. This aurora begins millions of miles away when charged particles stream off the sun. As those particles collide with gases high above Earth, they release glowing energy that ripples silently across the stars.",
        qs: [
          { skill: "key_detail", q: "Where do the charged particles come from?", c: "the sun", w: ["the ocean", "mountain tops", "city lamps"], ex: "The particles stream off the sun." },
          { skill: "main_idea", q: "What is this passage mostly about?", c: "How solar particles form glowing northern lights", w: ["How telescopes magnify planets", "Why clouds bring heavy sleet", "How pilots read weather maps"], ex: "It explains how solar particles form glowing northern lights." },
          { skill: "inference", q: "Which night is best for spotting an aurora?", c: "a clear night away from bright clouds", w: ["a foggy afternoon", "a stormy noon", "a rainy dusk"], ex: "A clear night away from bright clouds gives the best view." },
          { skill: "vocab", q: "What does “collide” mean?", c: "crash into each other", w: ["drift apart slowly", "freeze into ice", "glow without moving"], ex: "Collide means crash into each other." }
        ] }
    ]
  };

  function makeWinterPassage(grade, opts) {
    opts = opts || {};
    const g = Math.max(1, Math.min(5, Number(grade) || 3));
    const list = WINTER_PASSAGES[g] || WINTER_PASSAGES[3];
    const passage = opts.id ? (list.find((p) => p.id === opts.id) || fresh("WP" + g, list)) : fresh("WP" + g, list);
    const qPool = opts.skill ? passage.qs.filter((x) => x.skill === opts.skill) : passage.qs;
    const item = qPool.length ? pick(qPool) : pick(passage.qs);
    return {
      subject: "ela",
      group: "Reading Comprehension",
      inWorld: false,
      passageId: passage.id,
      passageTitle: passage.title,
      skillType: item.skill,
      title: item.q,
      speak: `${passage.title}. ${passage.text} ${item.q}`,
      body: card(`<b>${passage.title}</b><br>${passage.text}`),
      answers: mk(item.c, shuffle(item.w.slice()), nFor(g)),
      explain: item.ex
    };
  }

  SD.WinterPassages = {
    all: WINTER_PASSAGES,
    make: makeWinterPassage
  };
})(window.SD);
