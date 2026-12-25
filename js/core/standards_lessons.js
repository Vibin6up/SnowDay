/* Snow Day core: Indiana Academic Standard-aligned refresher mini-lessons (SD.Lessons).
   Provides a tailored, kid-friendly mini-lesson and crisp HTML/SVG visual model for every skill
   in js/skills/math.js (45) and js/skills/ela.js (40). Zero external dependencies. */
(function (SD) {
  "use strict";

  const INK = "#1d2b4f", INK2 = "#4a5b85", SNOW = "#f7fbff", ICE = "#dff1ff", SKY = "#8ecdf5",
    RED = "#d93a48", GREEN = "#2f8a57", SUN = "#ffcf4a", GOLD_BG = "#fff4c9", GREEN_BG = "#dff5e7";
  const FONT = "Andika, Century Gothic, Trebuchet MS, Verdana, sans-serif";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const r2 = (n) => Math.round(n * 100) / 100;
  const V = () => SD.Vis || null;

  /* =========================================================================
     Standard codes (SD.Standards). Teacher-facing only: students never see them.
     One code per skill and question grade, checked against the IDOE 2023 grade documents.
     The exact code where one exists; otherwise the nearest one, listed in CLOSEST with a NOTE saying what it
     leaves out; null where nothing is near.
     The 2026 math set (from 2027-28) is not here; it will be a second table under its own version.
     It lives in this file because the skill files need it and this is already loaded before them.
     ========================================================================= */
  const CODES = {
    m1_add20: { 1: "1.CA.1", 2: "1.CA.1" },
    m1_sub20: { 1: "1.CA.1", 2: "1.CA.1" },
    m1_tensones: { 1: "1.NS.2" },
    m1_compare: { 1: "1.NS.4", 2: "2.NS.5" },
    m1_time: { 1: "1.M.2" },
    m1_coins: { 1: "1.M.3" },
    m1_shapes: { 1: "1.G.1" },
    m2_add100: { 2: "2.CA.2" },
    m2_sub100: { 2: "2.CA.2" },
    m2_skip: { 2: "2.NS.1" },
    m2_placevalue: { 2: "2.NS.4" },
    m2_time5: { 2: "2.M.4" },
    m2_coins: { 2: "2.M.6" },
    m2_arrays: { 2: "2.G.3", 3: "3.CA.3" },
    m3_addsub: { 3: "3.CA.1" },
    m3_mult: { 3: "3.CA.6", 4: "3.CA.6" },
    m3_div: { 3: "3.CA.6", 4: "3.CA.6" },
    m3_round: { 3: "3.NS.6", 4: "4.NS.7" },
    m3_fractions: { 3: "3.NS.2" },
    m3_area: { 3: "3.M.5", 4: "4.M.4" },
    m3_perimeter: { 3: "3.M.6", 4: "4.M.4" },
    m3_time1: { 3: "3.M.3" },
    m4_addsub: { 4: "3.CA.1", 5: "3.CA.1" },
    m4_mult: { 4: "4.CA.1" },
    m4_divrem: { 4: "4.CA.2" },
    m4_factors: { 4: "4.CA.4", 5: "4.CA.4" },
    m4_fracEquiv: { 4: "4.NS.3", 5: "4.NS.3" },
    m4_fracCompare: { 4: "4.NS.4" },
    m4_fracAddLike: { 4: "4.CA.6" },
    m4_decimals: { 4: "4.NS.5" },
    m4_angles: { 4: "4.G.2", 5: "4.G.2" },
    m5_mult: { 5: "5.CA.2" },
    m5_div: { 5: "5.CA.1" },
    m5_fracUnlike: { 5: "5.CA.3" },
    m5_fracWhole: { 5: "5.CA.5" },
    m5_decPlace: { 5: "5.NS.1" },
    m5_decOps: { 5: "5.CA.9" },
    m5_order: { 5: null },
    m5_volume: { 5: "5.M.4" },
    m5_convert: { 4: "4.M.2", 5: "5.M.1" },
    m1_words: { 1: "1.CA.2" },
    m2_words: { 2: "2.CA.1" },
    m3_words: { 3: "3.CA.7" },
    m4_words: { 4: "4.M.3" },
    m5_words: { 5: "5.CA.2" },
    e1_begin: { 1: "1.RF.3" },
    e1_ending: { 1: "1.RF.3" },
    e1_blends: { 1: "1.RF.2", 2: "2.W.8" },
    e1_vowels: { 1: "1.RF.5", 2: "2.RF.2" },
    e1_rhyme: { 1: null },
    e1_sight: { 1: "1.W.8" },
    e1_punctuation: { 1: "1.W.8", 2: "2.W.8" },
    e1_synonyms: { 1: "1.RC.10", 2: "2.RC.12" },
    e2_vowelteams: { 2: "2.RF.2" },
    e2_rcontrolled: { 2: "2.W.8", 3: "3.RF.1" },
    e2_compound: { 2: "2.RF.3" },
    e2_contractions: { 2: "2.RF.3", 3: "3.RF.4" },
    e2_plurals: { 2: "2.W.7", 3: "3.W.8" },
    e2_affixmeaning: { 2: "2.RF.3" },
    e2_affixwords: { 2: "2.RF.3" },
    e2_wordtypes: { 2: "2.W.7" },
    e2_keydetail: { 2: "2.RC.1", 3: "3.RC.1" },
    e3_partsofspeech: { 3: "3.W.7", 4: "4.W.6" },
    e3_homophones: { 3: "3.W.8", 4: "4.W.7", 5: "5.W.7" },
    e3_irregularpast: { 3: "3.W.7", 4: "3.W.7" },
    e3_affixes: { 3: "3.RC.13" },
    e3_affixwords: { 3: "3.RC.13", 4: "4.RC.12" },
    e3_contextclues: { 3: "3.RC.11", 4: "4.RC.10", 5: "5.RC.11" },
    e3_causeeffect: { 3: "3.RC.6" },
    e3_mainidea: { 3: "3.RC.5", 4: "4.RC.5" },
    e4_roots: { 4: "4.RC.12", 5: "5.RC.13" },
    e4_figurative: { 4: "4.RC.13" },
    e4_idioms: { 4: "4.RC.13", 5: "5.RC.14" },
    e4_agreement: { 4: "4.W.6", 5: "5.W.6" },
    e4_commas: { 4: "4.W.7", 5: "5.W.7" },
    e4_shades: { 4: "4.RC.11", 5: "5.RC.12" },
    e4_inference: { 4: "4.RC.1", 5: "5.RC.1" },
    e5_morphology: { 5: "5.RC.13" },
    e5_affixes: { 5: "5.RC.13" },
    e5_tense: { 5: "5.W.6" },
    e5_conjunctions: { 5: "4.W.6" },
    e5_figurative: { 5: "5.RC.14" },
    e5_tone: { 5: "5.RC.14" },
    e5_evidence: { 5: "5.RC.6" },
    e5_theme: { 5: "5.RC.2" },
  };
  // Skills (or skill:grade) whose code is only the nearest one. Each needs a note saying what the code leaves out.
  const CLOSEST = [
    "m1_add20:2",
    "m1_sub20:2",
    "m2_arrays:2",
    "m3_mult:4",
    "m3_div:4",
    "m4_addsub",
    "m4_factors:5",
    "m4_fracEquiv:5",
    "m4_angles:5",
    "m5_mult",
    "m5_decPlace",
    "e1_sight",
    "e2_affixmeaning",
    "e2_affixwords",
    "e3_partsofspeech:4",
    "e3_homophones:5",
    "e3_irregularpast:4",
    "e4_agreement",
    "e4_commas:4",
    "e5_conjunctions",
    "e5_tone",
  ];
  // What a teacher should know about a code: the lettered part it means, or why it is only the closest. Same keys.
  const NOTES = {
    "m1_add20:2": "grade 2 has no within-20 standard",
    "m1_sub20:2": "grade 2 has no within-20 standard",
    "m2_arrays:2": "equal groups (about 40% of draws) are not in 2.G.3, which is rows and columns of squares",
    "m3_mult:4": "grade 4 has no facts standard",
    "m3_div:4": "grade 4 has no facts standard",
    "m4_addsub": "no grade 4 or 5 whole-number add/subtract standard",
    "m4_factors:5": "no grade 5 factors standard",
    "m4_fracEquiv:5": "no grade 5 equivalent-fraction standard",
    "m4_angles:5": "no grade 5 angle standard",
    m3_words: "the adding and subtracting problems are 3.CA.2",
    m4_words: "the times-as-many problems are 4.CA.5",
    m5_words: "the problems with money and decimals are 5.CA.10, the one that changes units is 5.M.1",
    "m5_mult": "no grade 5 standard for computing products; this one is word problems",
    "m5_decPlace": "5.NS.1 is comparing and ordering: digit value (about 55% of draws) and rounding decimals are not covered",
    "m5_order": "order of operations is not in the 2023 list",
    "e1_blends:2": "part c.I",
    "e1_rhyme": "rhyme is not in the 2023 grade 1 list",
    "e1_sight": "part c.III; the standard is about spelling these words",
    "e1_punctuation:1": "part b.I",
    "e1_punctuation:2": "part b.I",
    "e2_rcontrolled:2": "part c.I",
    "e2_plurals:2": "part a",
    "e2_plurals:3": "part c.I",
    "e2_affixmeaning": "2.RF.3 is about decoding these words, not their meaning",
    "e2_affixwords": "2.RF.3 is about decoding these words, not their meaning",
    "e2_wordtypes": "parts a to c",
    "e3_partsofspeech:3": "parts a to c",
    "e3_partsofspeech:4": "parts a to d; covers parts of speech in writing, not naming them",
    "e3_homophones:3": "part c.II",
    "e3_homophones:4": "part c",
    "e3_homophones:5": "part c; grade 5 names spelling patterns, not homophones",
    "e3_irregularpast:3": "part b",
    "e3_irregularpast:4": "part b of the grade 3 standard; grade 4 does not name irregular verbs",
    "e4_agreement": "agreement is not named",
    "e4_commas:4": "part b.II; 5 of the 8 sentence patterns are not named in 4.W.7",
    "e4_commas:5": "part b.II",
    "e5_tense": "part a.I",
    "e5_conjunctions": "part e of a grade 4 standard; grade 5 names correlative conjunctions",
    "e5_tone": "tone and mood are not named; 5.RC.14 is about how words give meaning",
  };
  // Short wording copied from the standard, for teacher screens and for checking the table. … marks a skip.
  const TEXT = {
    "1.CA.1": "Demonstrate fluency with addition facts and the corresponding subtraction facts within 20.",
    "1.G.1": "Distinguish between defining attributes of two- and three-dimensional shapes",
    "1.CA.2": "Solve real-world problems involving addition and subtraction within 20 in situations of adding to, taking from, putting together, taking apart, and comparing",
    "2.CA.1": "Solve real-world problems involving addition and subtraction within 100 in situations of adding to, taking from, putting together, taking apart, and comparing",
    "3.CA.7": "Solve real-world problems involving whole number multiplication and division within 100 in situations involving equal groups, arrays, and measurement quantities",
    "4.M.3": "Use the four operations to solve real-world problems involving distances, intervals of time, volumes, masses of objects, and money.",
    "1.M.2": "Tell and write time to the nearest half-hour and relate time to events",
    "1.M.3": "Identify the value of a penny, nickel, dime, and a collection of pennies, nickels, and dimes.",
    "1.NS.2": "Model place value concepts of two-digit numbers, multiples of 10, and equivalent forms of whole numbers using objects and drawings.",
    "1.NS.4": "Use place value understanding to compare two two-digit numbers based on meanings of the tens and ones digits",
    "1.RC.10": "Define and sort words into categories (e.g., antonyms, living things, synonyms).",
    "1.RF.2": "Blend sounds, including consonant blends, to produce single- and multi-syllable words.",
    "1.RF.3": "Identify and produce beginning, middle (medial), and final sounds in single-syllable words.",
    "1.RF.5": "Use letter-sound knowledge of single consonants (hard and soft sounds), short and long vowels",
    "1.W.8": "Demonstrate command of capitalization, punctuation, and spelling … Correctly using a period, question mark, and exclamation mark at the end of a sentence. … Correctly spelling common irregularly-spelled, grade-appropriate words",
    "2.CA.2": "Using number sense and place value strategies, add and subtract within 1,000, including composing and decomposing tens and hundreds.",
    "2.G.3": "Partition a rectangle into rows and columns of same-size (unit) squares and count to find the total number of same-size squares.",
    "2.M.4": "Tell and write time to the nearest five minutes from analog clocks, using a.m. and p.m.",
    "2.M.6": "Find the value of a collection of pennies, nickels, dimes, quarters, and dollars.",
    "2.NS.1": "Count by ones, twos, fives, tens, and hundreds up to at least 1,000 from any given number.",
    "2.NS.4": "Model place value concepts of three-digit numbers, multiples of 100, and equivalent forms of whole numbers using objects and drawings.",
    "2.NS.5": "Use place value understanding to compare two three-digit numbers based on meanings of the hundreds, tens, and ones digits",
    "2.RC.1": "Ask and answer questions about the main idea and key details in a text to demonstrate comprehension.",
    "2.RC.12": "Identify relationships among words, including common synonyms and antonyms",
    "2.RF.2": "Apply knowledge of short and long vowels (including vowel teams) when reading regularly-spelled, one-syllable words.",
    "2.RF.3": "Decode multisyllabic words composed of base, prefixes, and suffixes; read contractions",
    "2.W.7": "Demonstrate command of English grammar and usage … irregular plural nouns",
    "2.W.8": "Demonstrate command of capitalization, punctuation, and spelling … Correctly using a period, question mark, or exclamation mark at the end of a sentence. … Correctly spelling words with short and long vowel sounds, r-controlled vowels, and consonant-blend patterns.",
    "3.CA.1": "Fluently add and subtract multi-digit whole numbers using strategies and algorithms based on place value",
    "3.CA.3": "Model the concept of multiplication of whole numbers using equal-sized groups, arrays, area models, and equal intervals on a number line.",
    "3.CA.6": "Demonstrate fluency with mastery of multiplication facts and corresponding division facts of 0 to 10.",
    "3.M.3": "Tell and write time to the nearest minute and measure time intervals in minutes.",
    "3.M.5": "Find the area of a rectangle with whole-number side lengths by modeling with unit squares",
    "3.M.6": "Find perimeters of polygons given the side lengths or given an unknown side length.",
    "3.NS.2": "Model unit fractions as the quantity formed by 1 part when a whole is partitioned into equal parts",
    "3.NS.6": "Use place value understanding to round two- and three-digit whole numbers to the nearest 10 or 100.",
    "3.RC.1": "Ask and answer questions to demonstrate comprehension of a text, referring explicitly to the text",
    "3.RC.5": "Determine the main idea of a text; recount the key details and explain how they support the main idea.",
    "3.RC.6": "Describe the relationship between a series of historical events, scientific ideas or concepts, or steps in processes",
    "3.RC.11": "Apply context clues (e.g., word, phrase, and sentence-level context)",
    "3.RC.13": "Use a known word as a clue to the meaning of an unknown word with the same root, and identify when an affix is added to a known root word.",
    "3.RF.1": "Understand the six major syllable patterns (CVC, CVr, V, VV, VCe, Cle) to aid in decoding unknown words.",
    "3.RF.4": "Read multisyllabic words composed of roots and related prefixes and suffixes; read irregular contractions",
    "3.W.7": "Demonstrate command of English grammar and usage … Writing sentences that use regular and irregular verbs",
    "3.W.8": "Demonstrate command of capitalization, punctuation, and spelling … for adding affixes to base words … homophones/ homographs",
    "4.CA.1": "Multiply a whole number of up to four digits by a one-digit whole number and multiply two two-digit numbers",
    "4.CA.2": "Find whole-number quotients and remainders with up to four-digit dividends and one-digit divisors",
    "4.CA.4": "Investigate the mathematical relationship between factors and multiples for whole numbers from 1-100",
    "4.CA.6": "Add and subtract fractions with common denominators using visual fraction models.",
    "4.G.2": "Identify, describe, and draw rays, angles (right, acute, obtuse), and perpendicular and parallel lines",
    "4.M.2": "Within given measurement systems, convert larger units to smaller units",
    "4.M.4": "Apply the area and perimeter formulas for rectangles to solve real-world and other mathematical problems.",
    "4.NS.3": "Use fraction models to represent two equivalent fractions with attention to how the number and size of the parts differ",
    "4.NS.4": "Compare two fractions with different numerators and different denominators",
    "4.NS.5": "Write tenths and hundredths in decimal and fraction notations.",
    "4.NS.7": "Use place value understanding to round multi-digit whole numbers to any given place value.",
    "4.RC.1": "Refer to details and examples in a text when explaining what a text says explicitly and when drawing inferences",
    "4.RC.5": "Determine the main idea of a text and explain how it is supported by key details; summarize the text.",
    "4.RC.10": "Apply context clues (e.g., word, phrase, sentence, and paragraph context)",
    "4.RC.11": "Identify relationships among words, including more complex homographs, homonyms, synonyms, antonyms, and multiple meanings.",
    "4.RC.12": "Apply knowledge of word structure elements (e.g., suffixes, prefixes, common Greek and Latin affixes and roots)",
    "4.RC.13": "Determine how words and phrases provide meaning to works of literature, including figurative language",
    "4.W.6": "Demonstrate command of English grammar and usage … using coordinating and subordinating conjunctions (e.g., yet, nor, so) correctly.",
    "4.W.7": "Demonstrate command of capitalization, punctuation, and spelling … Correctly using quotation marks and commas to mark direct speech. … homophones/homographs",
    "5.CA.1": "Find whole-number quotients and remainders with up to four-digit dividends and two-digit divisors",
    "5.CA.2": "Solve real-world problems involving multiplication and division of whole numbers",
    "5.CA.3": "Add and subtract fractions and mixed numbers with unlike denominators using strategies or the standard algorithm.",
    "5.CA.5": "Use visual fraction models to multiply a fraction by a fraction or a whole number.",
    "5.CA.9": "Add, subtract, multiply, and divide decimals to hundredths, using models or drawings",
    "5.M.1": "Convert among different-sized standard measurement units within a given measurement system",
    "5.M.4": "Find the volume of a right rectangular prism with whole-number side lengths by packing it with unit cubes",
    "5.NS.1": "Use a number line to compare and order fractions, mixed numbers, and decimals to thousandths.",
    "5.RC.1": "Quote accurately from a text when explaining what a text says explicitly and when drawing inferences",
    "5.RC.2": "Determine the theme of a story, play, or poem from details in the text",
    "5.RC.6": "Determine two or more main ideas of a text and explain how they are supported by key details",
    "5.RC.11": "Select and apply context clues",
    "5.RC.12": "Identify relationships among words, including multiple meanings, synonyms and antonyms, homographs, metaphors, similes, and analogies.",
    "5.RC.13": "Apply knowledge of word structure elements, known words, and word patterns to determine meaning (e.g., word origins, common Greek and Latin affixes and roots, parts of speech).",
    "5.RC.14": "Determine how words and phrases provide meaning to works of literature, including imagery, symbolism, and figurative language",
    "5.W.6": "Demonstrate command of English grammar and usage … Writing sentences that use the correct (e.g., I have walked, I had walked, I will have walked) verb tenses.",
    "5.W.7": "Demonstrate command of capitalization, punctuation, and spelling … Using a comma for appositives … Applying correct spelling patterns and generalizations in writing.",
  };

  SD.Standards = {
    version: "IN-2023",
    CODES, CLOSEST, NOTES, TEXT,
    /** The note for a skill at a question grade, and whether its code is only the nearest one. */
    note(skillId, grade) { return NOTES[`${skillId}:${grade}`] || NOTES[skillId] || ""; },
    closest(skillId, grade) { return CLOSEST.includes(`${skillId}:${grade}`) || CLOSEST.includes(skillId); },
    /** "IN 2.NS.5" for a skill at a question grade (nearest grade the skill has; lowest if none given), or "". */
    code(skillId, grade) {
      const byGrade = CODES[skillId];
      if (!byGrade) return "";
      const have = Object.keys(byGrade).map(Number);
      const want = Number(grade) || have[0];
      const g = have.reduce((best, x) => (Math.abs(x - want) < Math.abs(best - want) ? x : best));
      return byGrade[g] ? "IN " + byGrade[g] : "";
    },
    /** The fields a skill registers with. */
    fields(skillId) {
      return { standard: this.code(skillId), standards: CODES[skillId] || {}, standardsVersion: this.version };
    }
  };

  function svgWrap(w, h, inner, label) {
    return `<svg class="sl-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img"${label ? ` aria-label="${esc(label)}"` : ' aria-hidden="true"'} font-family="${FONT}">${inner}</svg>`;
  }

  function svgTxt(x, y, text, size, o) {
    o = o || {};
    return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size || 18}" font-weight="${o.weight || 700}" fill="${o.fill || INK}" text-anchor="${o.anchor || "middle"}" dominant-baseline="central">${esc(text)}</text>`;
  }

  /* =========================================================================
     Visual Diagram Renderer (14 Math types + 10 ELA types)
     ========================================================================= */
  const VISUAL_TYPES = [
    // Math
    "tenframe", "numberbond", "base10", "numberline", "array", "placevalue",
    "fractionbar", "clock", "coins", "shape", "area_grid", "pattern_row", "bar_graph", "symmetry",
    // ELA
    "sound_boxes", "vowel_pair", "syllable_split", "morpheme_blocks", "contraction_bridge",
    "sentence_highlight", "clue_highlight", "cause_effect_arrows", "punctuation_badges", "figurative_pair"
  ];

  function renderMathTenFrame(v) {
    const vis = V(), a = v.a | 0, b = v.b | 0, cross = v.cross | 0;
    let body = "";
    if (vis && vis.tenFrame && vis.tenFrames) {
      body = b > 0 || a > 10 ? vis.tenFrames(Math.min(10, a), b > 0 ? b : Math.max(0, a - 10), { cross, same: !!v.same, h: 132 })
        : vis.tenFrame(a, { cross, h: 78 });
    } else {
      const cells = [];
      for (let i = 0; i < 10; i++) {
        const x = 6 + (i % 5) * 34, y = 6 + Math.floor(i / 5) * 34;
        cells.push(`<rect x="${x}" y="${y}" width="34" height="34" fill="#fff" stroke="${INK}" stroke-width="2.2"/>`);
        if (i < a + b) {
          const fill = i < a ? RED : SKY;
          cells.push(`<circle cx="${x + 17}" cy="${y + 17}" r="11" fill="${fill}" stroke="${INK}" stroke-width="2"/>`);
          if (cross && i >= a + b - cross) {
            cells.push(`<path d="M${x + 8} ${y + 8}L${x + 26} ${y + 26}M${x + 26} ${y + 8}L${x + 8} ${y + 26}" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`);
          }
        }
      }
      body = svgWrap(182, 80, cells.join(""), v.caption || "Ten frame");
    }
    return `<div class="sl-vis sl-vis-math">${body}${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderNumberBond(v) {
    const whole = v.whole != null ? v.whole : "?";
    const p1 = v.part1 != null ? v.part1 : "?";
    const p2 = v.part2 != null ? v.part2 : "?";
    const unk = v.unknown || "";
    const cStyle = (who) => unk === who ? `fill="${GOLD_BG}" stroke="${RED}" stroke-dasharray="5 3"` : `fill="#fff" stroke="${INK}"`;
    const inner = [
      `<line x1="140" y1="42" x2="72" y2="112" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
      `<line x1="140" y1="42" x2="208" y2="112" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
      `<circle cx="140" cy="40" r="28" ${cStyle("whole")} stroke-width="3.5"/>`,
      svgTxt(140, 40, whole, 22, { fill: unk === "whole" ? RED : INK }),
      `<circle cx="70" cy="114" r="25" ${cStyle("part1")} stroke-width="3.5"/>`,
      svgTxt(70, 114, p1, 20, { fill: unk === "part1" ? RED : INK }),
      `<circle cx="210" cy="114" r="25" ${cStyle("part2")} stroke-width="3.5"/>`,
      svgTxt(210, 114, p2, 20, { fill: unk === "part2" ? RED : INK }),
      svgTxt(140, 114, v.op || "+", 22, { fill: GREEN })
    ].join("");
    return `<div class="sl-vis sl-vis-math">${svgWrap(280, 148, inner, `Number bond ${whole} from ${p1} and ${p2}`)}${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderBase10(v) {
    const vis = V(), h = v.hundreds | 0, t = v.tens | 0, o = v.ones | 0;
    let body = "";
    if (vis && vis.base10) {
      body = vis.base10(h, t, o, { h: 108 });
    } else {
      let s = "", x = 6;
      for (let i = 0; i < h; i++) { s += `<rect x="${x}" y="8" width="54" height="54" fill="${SKY}" stroke="${INK}" stroke-width="2.5"/>`; x += 62; }
      for (let i = 0; i < t; i++) { s += `<rect x="${x}" y="8" width="12" height="54" fill="${SUN}" stroke="${INK}" stroke-width="2.2"/>`; x += 18; }
      for (let i = 0; i < o; i++) { s += `<rect x="${x}" y="${48 - (i % 4) * 14}" width="11" height="11" fill="${RED}" stroke="${INK}" stroke-width="2"/>`; if (i % 4 === 3) x += 16; }
      body = svgWrap(Math.max(120, x + 20), 70, s, "Base-10 blocks");
    }
    const chips = [];
    if (h) chips.push(`<span class="sl-pill sky">${h} hundred${h === 1 ? "" : "s"}</span>`);
    if (t || h) chips.push(`<span class="sl-pill sun">${t} ten${t === 1 ? "" : "s"}</span>`);
    chips.push(`<span class="sl-pill red">${o} one${o === 1 ? "" : "s"}</span>`);
    return `<div class="sl-vis sl-vis-math">${body}<div class="sl-pills">${chips.join("")}</div></div>`;
  }

  function renderNumberLine(v) {
    const vis = V();
    const min = v.min != null ? v.min : 0, max = v.max != null ? v.max : 10, step = v.step || 1;
    let body = "";
    if (vis && vis.numberLine) {
      body = vis.numberLine(min, max, step, v.mark != null ? v.mark : null, {
        labels: v.labels, labelEvery: v.labelEvery, markLabel: v.markLabel, jumps: v.jumps, ask: v.ask, fmt: v.fmt, h: 120, w: 540
      });
    } else {
      const W = 420, y = 64, pad = 28;
      const X = (val) => pad + ((val - min) / Math.max(1e-6, max - min)) * (W - pad * 2);
      let s = `<line x1="12" y1="${y}" x2="${W - 12}" y2="${y}" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
      const cnt = Math.max(1, Math.round((max - min) / step));
      for (let i = 0; i <= cnt; i++) {
        const val = min + i * step, x = X(val);
        s += `<line x1="${r2(x)}" y1="${y - 9}" x2="${r2(x)}" y2="${y + 9}" stroke="${INK}" stroke-width="2.5"/>`;
        s += svgTxt(x, y + 26, Math.round(val * 100) / 100, 14);
      }
      if (v.mark != null) {
        const mx = X(v.mark);
        s += `<circle cx="${r2(mx)}" cy="${y}" r="7" fill="${RED}" stroke="${INK}" stroke-width="2.5"/>`;
      }
      body = svgWrap(W, 108, s, "Number line");
    }
    return `<div class="sl-vis sl-vis-math">${body}${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderArray(v) {
    const vis = V(), rows = v.rows || 3, cols = v.cols || 4;
    let body = "";
    if (vis && vis.array) {
      body = vis.array(rows, cols, { emoji: v.emoji, groups: !!v.groups, h: 126 });
    } else {
      const s = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        s.push(`<circle cx="${20 + c * 30}" cy="${20 + r * 30}" r="10" fill="${RED}" stroke="${INK}" stroke-width="2"/>`);
      }
      body = svgWrap(cols * 30 + 12, rows * 30 + 12, s.join(""), `${rows} by ${cols} array`);
    }
    return `<div class="sl-vis sl-vis-math">${body}${v.equation ? `<div class="sl-cap"><strong>${esc(v.equation)}</strong></div>` : ""}</div>`;
  }

  function renderPlaceValue(v) {
    const cols = (v.digits || []).map((d) => {
      const hi = d.highlight ? " is-hi" : "";
      return `<div class="sl-pv-col${hi}"><div class="sl-pv-lbl">${esc(d.label)}</div><div class="sl-pv-dig">${esc(d.digit)}</div>` +
        (d.value != null ? `<div class="sl-pv-val">${esc(d.value)}</div>` : "") + `</div>`;
    }).join("");
    return `<div class="sl-vis sl-vis-math"><div class="sl-pv-grid">${cols}</div>${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderFractionBar(v) {
    const vis = V(), bars = v.bars || [{ n: v.n || 1, d: v.d || 2, label: v.label }];
    const rows = bars.map((b) => {
      let svgHtml = "";
      if (vis && vis.fractionBar) {
        svgHtml = vis.fractionBar(b.n, b.d, { h: 42, w: 280, color: b.color || SKY });
      } else {
        const W = 260, pw = (W - 8) / Math.max(1, b.d);
        let s = "";
        for (let i = 0; i < b.d; i++) s += `<rect x="${r2(4 + i * pw)}" y="4" width="${r2(pw)}" height="32" fill="${i < b.n ? (b.color || SKY) : "#fff"}" stroke="${INK}" stroke-width="2"/>`;
        svgHtml = svgWrap(W, 40, s, `${b.n} out of ${b.d}`);
      }
      return `<div class="sl-frac-row">${svgHtml}${b.label ? `<span class="sl-frac-lbl">${esc(b.label)}</span>` : ""}</div>`;
    }).join("");
    return `<div class="sl-vis sl-vis-math"><div class="sl-frac-stack">${rows}</div>${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderClock(v) {
    const vis = V(), h = v.h != null ? v.h : 3, m = v.m != null ? v.m : 30;
    let body = "";
    if (vis && vis.clock) {
      body = vis.clock(h, m, { h: 132 });
    } else {
      const ha = ((h % 12) + m / 60) * 30 * Math.PI / 180, ma = m * 6 * Math.PI / 180;
      const hx = 60 + 28 * Math.sin(ha), hy = 60 - 28 * Math.cos(ha);
      const mx = 60 + 42 * Math.sin(ma), my = 60 - 42 * Math.cos(ma);
      body = svgWrap(120, 120,
        `<circle cx="60" cy="60" r="54" fill="#fff" stroke="${INK}" stroke-width="4"/>` +
        `<line x1="60" y1="60" x2="${r2(hx)}" y2="${r2(hy)}" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>` +
        `<line x1="60" y1="60" x2="${r2(mx)}" y2="${r2(my)}" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>` +
        `<circle cx="60" cy="60" r="4" fill="${SUN}" stroke="${INK}" stroke-width="2"/>`, `Clock ${h}:${String(m).padStart(2, "0")}`);
    }
    return `<div class="sl-vis sl-vis-math">${body}${v.label ? `<div class="sl-cap"><strong>${esc(v.label)}</strong></div>` : ""}</div>`;
  }

  function renderCoins(v) {
    const vis = V(), list = v.list || ["d", "n", "p"];
    const names = { p: "1¢", n: "5¢", d: "10¢", q: "25¢", $: "$1" };
    let body = "";
    if (vis && vis.coins) {
      body = vis.coins(list, { h: 86 });
    } else {
      let x = 28, s = "";
      list.forEach((k) => {
        s += `<circle cx="${x}" cy="34" r="22" fill="${k === "p" ? "#d98b52" : "#dfe5ec"}" stroke="${INK}" stroke-width="2.5"/>` + svgTxt(x, 34, names[k] || k, 13);
        x += 52;
      });
      body = svgWrap(Math.max(100, x), 68, s, "Coins");
    }
    const run = (v.counts || []).map((c) => `<span class="sl-pill sun">${esc(c)}</span>`).join('<span class="sl-arrow">→</span>');
    return `<div class="sl-vis sl-vis-math">${body}${run ? `<div class="sl-pills">${run}</div>` : ""}</div>`;
  }

  function renderShape(v) {
    const vis = V();
    let body = "";
    if (v.angleDeg != null) {
      if (vis && vis.angle) body = vis.angle(v.angleDeg, { h: 112 });
      else body = svgWrap(160, 100, `<path d="M120 24 L40 80 L135 80" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`, "Angle");
    } else if (vis && vis.shape) {
      body = vis.shape(v.name || "triangle", { h: 112 });
    } else {
      body = svgWrap(120, 110, `<polygon points="60,12 108,96 12,96" fill="${SKY}" stroke="${INK}" stroke-width="4"/>`, v.name || "Shape");
    }
    const tags = [];
    if (v.sides != null) tags.push(`<span class="sl-pill sky">${v.sides} sides</span>`);
    if (v.corners != null) tags.push(`<span class="sl-pill sun">${v.corners} corners</span>`);
    if (v.label) tags.push(`<span class="sl-pill green">${esc(v.label)}</span>`);
    return `<div class="sl-vis sl-vis-math">${body}${tags.length ? `<div class="sl-pills">${tags.join("")}</div>` : ""}</div>`;
  }

  function renderAreaGrid(v) {
    const vis = V(), w = v.w || 4, h = v.h || 3, d = v.d || 2;
    let body = "";
    if (v.mode === "volume" && vis && vis.prism) {
      body = vis.prism(w, d, h, { labels: true, h: 136 });
    } else if (vis && vis.rectArea) {
      body = vis.rectArea(w, h, { grid: v.grid !== false, labels: true, unit: v.unit || "", h: 124 });
    } else {
      body = svgWrap(w * 28 + 20, h * 28 + 20, `<rect x="10" y="10" width="${w * 28}" height="${h * 28}" fill="${ICE}" stroke="${INK}" stroke-width="3"/>`, "Rectangle grid");
    }
    return `<div class="sl-vis sl-vis-math">${body}${v.formula ? `<div class="sl-cap"><strong>${esc(v.formula)}</strong></div>` : ""}</div>`;
  }

  function renderPatternRow(v) {
    const items = v.items || [];
    const html = items.map((it, idx) => {
      const box = `<span class="sl-pat-box${it.highlight ? " is-hi" : ""}">${esc(it.text != null ? it.text : it)}</span>`;
      if (idx === items.length - 1) return box;
      const step = v.stepLabel ? `<span class="sl-pat-step">${esc(v.stepLabel)}</span>` : "→";
      return `${box}<span class="sl-pat-join">${step}</span>`;
    }).join("");
    return `<div class="sl-vis sl-vis-math"><div class="sl-pat-row">${html}</div>${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderBarGraph(v) {
    const bars = v.bars || [], maxVal = Math.max(1, ...bars.map((b) => +b.value || 1));
    const W = 300, H = 136, bw = Math.min(48, Math.floor(220 / Math.max(1, bars.length)));
    const gap = Math.floor((240 - bw * bars.length) / (bars.length + 1));
    let s = `<line x1="36" y1="14" x2="36" y2="104" stroke="${INK}" stroke-width="2.5"/><line x1="36" y1="104" x2="286" y2="104" stroke="${INK}" stroke-width="2.5"/>`;
    bars.forEach((b, i) => {
      const x = 40 + gap + i * (bw + gap);
      const bh = Math.max(10, Math.round(((+b.value || 0) / maxVal) * 78));
      const y = 104 - bh;
      s += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="4" fill="${b.color || SKY}" stroke="${INK}" stroke-width="2"/>`;
      s += svgTxt(x + bw / 2, y - 10, b.display != null ? b.display : b.value, 12);
      s += svgTxt(x + bw / 2, 120, b.label, 12);
    });
    return `<div class="sl-vis sl-vis-math">${svgWrap(W, H, s, v.title || "Comparison chart")}${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderSymmetry(v) {
    const s = [
      `<polygon points="100,14 176,84 100,154 24,84" fill="${ICE}" stroke="${INK}" stroke-width="3.5"/>`,
      `<line x1="100" y1="6" x2="100" y2="162" stroke="${RED}" stroke-width="3" stroke-dasharray="6 5"/>`,
      svgTxt(100, 174, "Line of symmetry", 13, { fill: RED })
    ].join("");
    return `<div class="sl-vis sl-vis-math">${svgWrap(200, 188, s, "Line of symmetry")}</div>`;
  }

  /* ---------- ELA Visual Renderers ---------- */
  function renderSoundBoxes(v) {
    const boxes = (v.boxes || []).map((b) =>
      `<div class="sl-sbox${b.highlight ? " is-hi" : ""}"><span class="sl-sbox-ch">${esc(b.text)}</span>${b.role ? `<span class="sl-sbox-role">${esc(b.role)}</span>` : ""}</div>`
    ).join("");
    return `<div class="sl-vis sl-vis-ela">${v.emoji ? `<div class="sl-em">${esc(v.emoji)}</div>` : ""}<div class="sl-sboxes">${boxes}</div>${v.caption ? `<div class="sl-cap">${esc(v.caption)}</div>` : ""}</div>`;
  }

  function renderVowelPair(v) {
    const cards = (v.pairs || []).map((p) =>
      `<div class="sl-vpair${p.highlight ? " is-hi" : ""}">` +
      `<div class="sl-vp-kind">${esc(p.kind)}</div>` +
      `<div class="sl-vp-word">${esc(p.before || "")}<mark>${esc(p.mark || "")}</mark>${esc(p.after || "")}</div>` +
      `<div class="sl-vp-cue">${esc(p.cue)}</div></div>`
    ).join("");
    return `<div class="sl-vis sl-vis-ela"><div class="sl-vpairs">${cards}</div></div>`;
  }

  function renderSyllableSplit(v) {
    const parts = (v.parts || []).map((p, i) =>
      `<span class="sl-syl-part">${esc(p)}${v.meanings && v.meanings[i] ? `<small>${esc(v.meanings[i])}</small>` : ""}</span>`
    ).join('<span class="sl-plus">+</span>');
    return `<div class="sl-vis sl-vis-ela"><div class="sl-syl-row">${parts}${v.result ? `<span class="sl-eq">=</span><span class="sl-syl-res">${esc(v.result)}</span>` : ""}</div></div>`;
  }

  function renderMorphemeBlocks(v) {
    const blocks = (v.blocks || []).map((b) =>
      `<div class="sl-mblock role-${esc(b.role || "root")}">` +
      `<span class="sl-mb-tag">${esc(b.role || "part")}</span>` +
      `<span class="sl-mb-txt">${esc(b.text)}</span>` +
      `<span class="sl-mb-mean">“${esc(b.meaning)}”</span></div>`
    ).join('<span class="sl-plus">+</span>');
    return `<div class="sl-vis sl-vis-ela"><div class="sl-mblocks">${blocks}</div>${v.combinedMeaning ? `<div class="sl-cap"><strong>${esc(v.word || "")}</strong> = ${esc(v.combinedMeaning)}</div>` : ""}</div>`;
  }

  function renderContractionBridge(v) {
    return `<div class="sl-vis sl-vis-ela"><div class="sl-cbridge">` +
      `<div class="sl-cb-step"><span class="sl-cb-lbl">Two words</span><span class="sl-cb-word">${esc(v.left)} ${esc(v.right)}</span></div>` +
      `<span class="sl-arrow">→</span>` +
      `<div class="sl-cb-step"><span class="sl-cb-lbl">Drop “${esc(v.dropped)}”</span><span class="sl-cb-word sl-cb-drop">${esc(v.left)}${esc(v.right).replace(v.dropped, `<s>${esc(v.dropped)}</s>`)}</span></div>` +
      `<span class="sl-arrow">→</span>` +
      `<div class="sl-cb-step is-hi"><span class="sl-cb-lbl">Add ’</span><span class="sl-cb-word">${esc(v.result)}</span></div>` +
      `</div></div>`;
  }

  function renderSentenceHighlight(v) {
    const toks = (v.tokens || []).map((t) =>
      t.highlight ? `<span class="sl-tok is-hi">${esc(t.text)}${t.tag ? `<small>${esc(t.tag)}</small>` : ""}</span>`
        : `<span class="sl-tok">${esc(t.text)}</span>`
    ).join(" ");
    return `<div class="sl-vis sl-vis-ela"><div class="sl-sent-box">${toks}</div>${v.note ? `<div class="sl-cap">${esc(v.note)}</div>` : ""}</div>`;
  }

  function renderClueHighlight(v) {
    const clues = (v.clues || []).map((c) => `<span class="sl-pill green">Clue: ${esc(c)}</span>`).join("");
    return `<div class="sl-vis sl-vis-ela"><div class="sl-clue-card">${esc(v.before || "")} <mark>${esc(v.target || "")}</mark> ${esc(v.after || "")}</div>` +
      `<div class="sl-pills">${clues}${v.meaning ? `<span class="sl-pill sun">Meaning: ${esc(v.meaning)}</span>` : ""}</div></div>`;
  }

  function renderCauseEffectArrows(v) {
    return `<div class="sl-vis sl-vis-ela"><div class="sl-ce-row">` +
      `<div class="sl-ce-box cause"><span class="sl-ce-tag">CAUSE (Why)</span><div class="sl-ce-txt">${esc(v.cause)}</div></div>` +
      `<div class="sl-ce-mid">${v.signal ? `<span class="sl-ce-sig">${esc(v.signal)}</span>` : ""}<span>➜</span></div>` +
      `<div class="sl-ce-box effect"><span class="sl-ce-tag">EFFECT (What happened)</span><div class="sl-ce-txt">${esc(v.effect)}</div></div>` +
      `</div></div>`;
  }

  function renderPunctuationBadges(v) {
    const items = (v.items || []).map((it) =>
      `<div class="sl-pbadge${it.highlight ? " is-hi" : ""}">` +
      `<span class="sl-pb-mark">${esc(it.mark)}</span>` +
      `<div class="sl-pb-info"><strong>${esc(it.name)}</strong><span>${esc(it.example)}</span></div></div>`
    ).join("");
    return `<div class="sl-vis sl-vis-ela"><div class="sl-pbadges">${items}</div></div>`;
  }

  function renderFigurativePair(v) {
    return `<div class="sl-vis sl-vis-ela"><div class="sl-fig-card">` +
      `<div class="sl-fig-head"><span class="sl-pill sun">${esc(v.kind || "Figurative Language")}</span><span class="sl-fig-phrase">“${esc(v.phrase)}”</span></div>` +
      `<div class="sl-fig-cols">` +
      `<div class="sl-fig-col"><strong>Words say</strong><span>${esc(v.literal)}</span></div>` +
      `<div class="sl-fig-col is-hi"><strong>Really means</strong><span>${esc(v.actual)}</span></div>` +
      `</div></div></div>`;
  }

  const RENDERERS = {
    tenframe: renderMathTenFrame,
    numberbond: renderNumberBond,
    base10: renderBase10,
    numberline: renderNumberLine,
    array: renderArray,
    placevalue: renderPlaceValue,
    fractionbar: renderFractionBar,
    clock: renderClock,
    coins: renderCoins,
    shape: renderShape,
    area_grid: renderAreaGrid,
    pattern_row: renderPatternRow,
    bar_graph: renderBarGraph,
    symmetry: renderSymmetry,
    sound_boxes: renderSoundBoxes,
    vowel_pair: renderVowelPair,
    syllable_split: renderSyllableSplit,
    morpheme_blocks: renderMorphemeBlocks,
    contraction_bridge: renderContractionBridge,
    sentence_highlight: renderSentenceHighlight,
    clue_highlight: renderClueHighlight,
    cause_effect_arrows: renderCauseEffectArrows,
    punctuation_badges: renderPunctuationBadges,
    figurative_pair: renderFigurativePair
  };

  function renderVisual(visualSpec) {
    if (!visualSpec || typeof visualSpec !== "object") return "";
    const fn = RENDERERS[visualSpec.type];
    if (!fn) return `<div class="sl-vis"><div class="sl-cap">${esc(visualSpec.caption || "")}</div></div>`;
    return fn(visualSpec);
  }

  /* =========================================================================
     All 80 Standard-Aligned Refresher Mini-Lessons (40 Math + 40 ELA)
     ========================================================================= */
  /** The lesson of a word problem skill: a story, and its steps one after the other. */
  const story = (skillId, prompt, items, answer) => ({ [skillId]: {
    skillId, title: "Word Problems", whatItMeans: "A word problem is a little story with a question at the end.",
    steps: ["Read the story. What happens in it?", "Read the question again. What do you need to find?", items.length > 1 ? "Is there something to find first? Do that step, then the last one." : "Do the numbers go together, or is something taken away?"],
    example: { prompt, visual: { type: "pattern_row", items: items.map((text, i) => ({ text, highlight: i === items.length - 1 })), stepLabel: "then" }, answer, summary: `${items.length > 1 ? "First " : ""}${items.join(", then ")}.` }
  } });

  const ALL = {
    /* -------------------- MATH (40) -------------------- */
    m1_add20: {
      skillId: "m1_add20", title: "Adding Within 20 (Make a 10!)", gradeBand: "Grades 1–2",
      whatItMeans: "When we add two numbers, we put their amounts together to find the total.",
      steps: [
        "Step 1: Start with the bigger number in the first ten-frame.",
        "Step 2: Move counters from the second number to fill up 10.",
        "Step 3: Count 10 plus the leftover counters to get your answer."
      ],
      example: {
        prompt: "What is 8 + 5?",
        visual: { type: "tenframe", a: 8, b: 5, caption: "8 red + 2 blue fills 10, with 3 left over!" },
        highlight: "8 + 2 = 10, then 10 + 3 = 13",
        answer: "13",
        summary: "Making 10 turns 8 + 5 into 10 + 3, which is 13."
      }
    },
    m1_sub20: {
      skillId: "m1_sub20", title: "Subtracting Within 20", gradeBand: "Grades 1–2",
      whatItMeans: "Subtracting means taking away part of a group and counting how many are left.",
      steps: [
        "Step 1: Show the starting number on the ten-frames.",
        "Step 2: Cross out the number you are taking away from the end.",
        "Step 3: Count the counters that are not crossed out."
      ],
      example: {
        prompt: "What is 14 − 6?",
        visual: { type: "tenframe", a: 10, b: 4, cross: 6, same: true, caption: "Cross out 4 to get to 10, then cross out 2 more." },
        highlight: "14 − 4 = 10, then 10 − 2 = 8",
        answer: "8",
        summary: "Take away 4 to reach 10, then 2 more leaves 8."
      }
    },
    m1_tensones: {
      skillId: "m1_tensones", title: "Tens and Ones", gradeBand: "Grade 1",
      whatItMeans: "In a two-digit number, the left digit tells how many groups of ten, and the right digit tells how many extra ones.",
      steps: [
        "Step 1: Count the tall ten-rods (each rod is worth 10).",
        "Step 2: Count the single one-cubes (each cube is worth 1).",
        "Step 3: Put the tens digit first and the ones digit second."
      ],
      example: {
        prompt: "3 tens and 4 ones make what number?",
        visual: { type: "base10", hundreds: 0, tens: 3, ones: 4 },
        highlight: "30 + 4 = 34",
        answer: "34",
        summary: "3 tens is 30, and 4 ones makes 34."
      }
    },
    m1_compare: {
      skillId: "m1_compare", title: "Comparing Numbers (<, >, =)", gradeBand: "Grades 1–2",
      whatItMeans: "We compare two numbers to see which is smaller (<), bigger (>), or the same (=).",
      steps: [
        "Step 1: Look at the biggest place first (tens for 2-digit, hundreds for 3-digit).",
        "Step 2: If the biggest places match, move right to the next place.",
        "Step 3: Open the wide mouth of < or > toward the bigger number."
      ],
      example: {
        prompt: "Compare 47 and 52.",
        visual: { type: "placevalue", digits: [{ label: "47 Tens", digit: "4", value: "40" }, { label: "52 Tens", digit: "5", value: "50", highlight: true }], caption: "5 tens (50) is more than 4 tens (40)." },
        highlight: "47 < 52",
        answer: "<",
        summary: "4 tens is less than 5 tens, so 47 < 52."
      }
    },
    m1_time: {
      skillId: "m1_time", title: "Time to the Hour & Half Hour", gradeBand: "Grade 1",
      whatItMeans: "An analog clock uses a short red hour hand and a long minute hand to show the time.",
      steps: [
        "Step 1: Look at the long minute hand: 12 means :00 (o'clock), and 6 means :30 (half past).",
        "Step 2: Look at the short hour hand to find the hour.",
        "Step 3: If it is between two numbers, pick the number it just passed."
      ],
      example: {
        prompt: "What time does the clock show?",
        visual: { type: "clock", h: 4, m: 30, label: "Long hand on 6 = :30, short hand past 4" },
        highlight: "4 o'clock + 30 minutes = 4:30",
        answer: "4:30",
        summary: "The short hand is past 4 and the long hand is on 6, so it is 4:30."
      }
    },
    m1_coins: {
      skillId: "m1_coins", title: "Pennies, Nickels, and Dimes", gradeBand: "Grade 1",
      whatItMeans: "Each coin has its own value: a penny is 1¢, a nickel is 5¢, and a dime is 10¢.",
      steps: [
        "Step 1: Start with the biggest-value coins first (dimes = 10¢).",
        "Step 2: Count on by 5s for each nickel.",
        "Step 3: Count on by 1s for each penny."
      ],
      example: {
        prompt: "How much are 2 dimes, 1 nickel, and 1 penny?",
        visual: { type: "coins", list: ["d", "d", "n", "p"], counts: ["10¢", "20¢", "25¢", "26¢"] },
        highlight: "10 → 20 → 25 → 26¢",
        answer: "26¢",
        summary: "Count 10, 20, 25, 26 — that makes 26¢."
      }
    },
    m1_shapes: {
      skillId: "m1_shapes", title: "2D Shape Attributes", gradeBand: "Grade 1",
      whatItMeans: "Flat 2D shapes are named by counting their straight sides and corners (vertices).",
      steps: [
        "Step 1: Check if the shape has straight sides or is curved like a circle.",
        "Step 2: Count the sides carefully (3 = triangle, 4 = quadrilateral, 5 = pentagon, 6 = hexagon, 8 = octagon).",
        "Step 3: For 4-sided shapes, check if all sides are equal (square/rhombus) or if it has 4 square corners (square/rectangle)."
      ],
      example: {
        prompt: "What shape has 6 sides and 6 corners?",
        visual: { type: "shape", name: "hexagon", sides: 6, corners: 6, label: "Hexagon" },
        highlight: "6 straight sides = hexagon",
        answer: "hexagon",
        summary: "A hexagon always has 6 straight sides and 6 corners."
      }
    },
    m2_add100: {
      skillId: "m2_add100", title: "Adding Within 100", gradeBand: "Grade 2",
      whatItMeans: "Add two-digit numbers by adding the tens and ones, and regrouping 10 ones into 1 ten when needed.",
      steps: [
        "Step 1: Add the ones digits together first.",
        "Step 2: If the ones make 10 or more, trade 10 ones for 1 extra ten.",
        "Step 3: Add all the tens together and combine with the leftover ones."
      ],
      example: {
        prompt: "What is 37 + 25?",
        visual: { type: "numberbond", whole: "62", part1: "37", part2: "25", op: "+", caption: "7 + 5 = 12 (1 ten and 2 ones), plus 30 + 20 = 50 → 62" },
        highlight: "50 + 12 = 62",
        answer: "62",
        summary: "30 + 20 = 50 and 7 + 5 = 12, so 50 + 12 = 62."
      }
    },
    m2_sub100: {
      skillId: "m2_sub100", title: "Subtracting Within 100", gradeBand: "Grade 2",
      whatItMeans: "Subtract two-digit numbers by taking away ones and tens—and trading 1 ten for 10 ones if the top ones digit is smaller.",
      steps: [
        "Step 1: Look at the ones column first.",
        "Step 2: If you can't subtract the ones, trade 1 ten for 10 ones.",
        "Step 3: Subtract the ones, then subtract the remaining tens."
      ],
      example: {
        prompt: "What is 52 − 18?",
        visual: { type: "numberbond", whole: "52", part1: "18", part2: "34", op: "−", unknown: "part2", caption: "Trade 1 ten: 12 − 8 = 4 ones, and 4 tens − 1 ten = 3 tens" },
        highlight: "4 tens − 1 ten = 3 tens; 12 − 8 = 4",
        answer: "34",
        summary: "Trading 1 ten turns 52 into 4 tens and 12 ones, giving 34."
      }
    },
    m2_skip: {
      skillId: "m2_skip", title: "Skip Counting Patterns", gradeBand: "Grade 2",
      whatItMeans: "Skip counting adds the exact same jump every single step along a number pattern.",
      steps: [
        "Step 1: Find how much the pattern jumps from the first number to the second.",
        "Step 2: Check that the next jump adds the same amount.",
        "Step 3: Add that same jump to the last number to find what comes next."
      ],
      example: {
        prompt: "Count by 5s: 25, 30, 35, ?",
        visual: { type: "pattern_row", items: ["25", "30", "35", { text: "40", highlight: true }], stepLabel: "+5", caption: "Every jump adds 5!" },
        highlight: "35 + 5 = 40",
        answer: "40",
        summary: "Each step adds 5, so 35 + 5 = 40."
      }
    },
    m2_placevalue: {
      skillId: "m2_placevalue", title: "3-Digit Place Value", gradeBand: "Grade 2",
      whatItMeans: "Every digit in a 3-digit number sits in the hundreds, tens, or ones place, which decides what it is worth.",
      steps: [
        "Step 1: Read the places from left to right: Hundreds, Tens, Ones.",
        "Step 2: Multiply the digit by its place (×100, ×10, or ×1).",
        "Step 3: Put the values together in expanded form to check the number."
      ],
      example: {
        prompt: "What is 2 hundreds, 4 tens, and 5 ones?",
        visual: { type: "placevalue", digits: [{ label: "Hundreds", digit: "2", value: "200", highlight: true }, { label: "Tens", digit: "4", value: "40" }, { label: "Ones", digit: "5", value: "5" }] },
        highlight: "200 + 40 + 5 = 245",
        answer: "245",
        summary: "2 hundreds (200) + 4 tens (40) + 5 ones (5) = 245."
      }
    },
    m2_time5: {
      skillId: "m2_time5", title: "Time to 5 Minutes", gradeBand: "Grade 2",
      whatItMeans: "Each big number on the clock stands for 5 minutes for the long minute hand.",
      steps: [
        "Step 1: Look at the short red hand to see which hour it has passed.",
        "Step 2: Point to the 12 and count by 5s around the clock until you reach the long hand.",
        "Step 3: Write the hour, a colon, and the two-digit minutes."
      ],
      example: {
        prompt: "Long hand on 7, short hand past 2.",
        visual: { type: "clock", h: 2, m: 35, label: "7 × 5 = 35 minutes → 2:35" },
        highlight: "Hour = 2, Minutes = 7 × 5 = 35",
        answer: "2:35",
        summary: "Counting by 5s to the 7 gives 35 minutes, so it is 2:35."
      }
    },
    m2_coins: {
      skillId: "m2_coins", title: "Counting Coins Up to $1", gradeBand: "Grade 2",
      whatItMeans: "Count mixed coins smoothly by starting with quarters (25¢) and working down to pennies (1¢).",
      steps: [
        "Step 1: Line up coins from biggest value to smallest: quarters (25¢), dimes (10¢), nickels (5¢), pennies (1¢).",
        "Step 2: Count on as you touch each coin.",
        "Step 3: If the total reaches 100¢, that equals $1.00."
      ],
      example: {
        prompt: "1 quarter, 2 dimes, 1 nickel = ?",
        visual: { type: "coins", list: ["q", "d", "d", "n"], counts: ["25¢", "35¢", "45¢", "50¢"] },
        highlight: "25 + 10 + 10 + 5 = 50¢",
        answer: "50¢",
        summary: "Count on from 25¢: 35¢, 45¢, 50¢."
      }
    },
    m2_arrays: {
      skillId: "m2_arrays", title: "Equal Groups and Arrays", gradeBand: "Grades 2–3",
      whatItMeans: "An array arranges objects into equal rows so we can count by the same group size each row.",
      steps: [
        "Step 1: Count how many equal rows there are.",
        "Step 2: Count how many items sit in each row.",
        "Step 3: Add that row amount once for every row (repeated addition)."
      ],
      example: {
        prompt: "3 rows of 4 snowflakes. How many in all?",
        visual: { type: "array", rows: 3, cols: 4, emoji: "❄️", groups: true, equation: "4 + 4 + 4 = 12" },
        highlight: "3 rows × 4 in each row = 12",
        answer: "12",
        summary: "Three equal rows of 4 make 4 + 4 + 4 = 12."
      }
    },
    m3_addsub: {
      skillId: "m3_addsub", title: "Add & Subtract Within 1,000", gradeBand: "Grade 3",
      whatItMeans: "Line up ones, tens, and hundreds vertically and work from right to left, regrouping when needed.",
      steps: [
        "Step 1: Start in the ones column on the right.",
        "Step 2: Carry 1 to the next column when adding makes 10+, or borrow 10 when subtracting from a smaller digit.",
        "Step 3: Repeat for the tens and hundreds columns."
      ],
      example: {
        prompt: "What is 264 + 158?",
        visual: { type: "base10", hundreds: 4, tens: 2, ones: 2, caption: "4 + 8 = 12 (carry 1 ten), 6 + 5 + 1 = 12 tens (carry 1 hundred) → 422" },
        highlight: "264 + 158 = 422",
        answer: "422",
        summary: "Regrouping ones to tens and tens to hundreds gives 422."
      }
    },
    m3_mult: {
      skillId: "m3_mult", title: "Multiplication Facts (0–10)", gradeBand: "Grades 3–4",
      whatItMeans: "Multiplication is fast adding of equal groups: a × b means a groups of b.",
      steps: [
        "Step 1: Picture equal rows or groups (e.g., 4 rows of 6).",
        "Step 2: Skip count or use a friendly fact you know (like ×2, ×5, or ×10).",
        "Step 3: Remember: anything × 0 is 0, and anything × 1 stays itself."
      ],
      example: {
        prompt: "What is 4 × 6?",
        visual: { type: "array", rows: 4, cols: 6, equation: "4 rows of 6 = 6 + 6 + 6 + 6 = 24" },
        highlight: "4 × 6 = 24",
        answer: "24",
        summary: "Four equal rows of 6 make 24."
      }
    },
    m3_div: {
      skillId: "m3_div", title: "Division Facts", gradeBand: "Grades 3–4",
      whatItMeans: "Division splits a total into equal groups—it is the opposite (inverse) of multiplication.",
      steps: [
        "Step 1: Read total ÷ groups.",
        "Step 2: Think of the matching multiplication fact: groups × ? = total.",
        "Step 3: Check by multiplying your answer back by the divisor."
      ],
      example: {
        prompt: "What is 24 ÷ 4?",
        visual: { type: "numberbond", whole: "24", part1: "4 groups", part2: "6 each", op: "×", unknown: "part2", caption: "Think: 4 × ? = 24 → 4 × 6 = 24" },
        highlight: "4 × 6 = 24, so 24 ÷ 4 = 6",
        answer: "6",
        summary: "Because 4 × 6 = 24, splitting 24 among 4 gives 6 each."
      }
    },
    m3_round: {
      skillId: "m3_round", title: "Rounding to 10, 100, or 1,000", gradeBand: "Grades 3–4",
      whatItMeans: "Rounding finds which friendly benchmark number (ten, hundred, or thousand) a number is closest to.",
      steps: [
        "Step 1: Underline the rounding place and look one digit to its right.",
        "Step 2: If that neighbor digit is 4 or less, round down (keep the underlined digit).",
        "Step 3: If it is 5 or more, round up by 1, then turn digits to the right into zeros."
      ],
      example: {
        prompt: "Round 370 to the nearest 100.",
        visual: { type: "numberline", min: 300, max: 400, step: 10, mark: 370, markLabel: "370", labels: [300, 350, 400], caption: "370 is past the halfway mark (350), closer to 400!" },
        highlight: "Tens digit is 7 (≥ 5) → round up to 400",
        answer: "400",
        summary: "370 is closer to 400 than 300, so it rounds to 400."
      }
    },
    m3_fractions: {
      skillId: "m3_fractions", title: "Fractions on Bars & Number Lines", gradeBand: "Grade 3",
      whatItMeans: "A fraction names equal parts of one whole: the bottom (denominator) is total equal parts, and the top (numerator) is parts counted.",
      steps: [
        "Step 1: Count ALL equal parts in the whole shape or between 0 and 1 → bottom number.",
        "Step 2: Count ONLY the shaded parts or jumps from 0 → top number.",
        "Step 3: Write top / bottom."
      ],
      example: {
        prompt: "What fraction of the bar is shaded?",
        visual: { type: "fractionbar", bars: [{ n: 3, d: 4, label: "3 shaded out of 4 equal parts = 3/4" }] },
        highlight: "3 shaded / 4 total parts = 3/4",
        answer: "3/4",
        summary: "Four equal parts total with 3 shaded makes 3/4."
      }
    },
    m3_area: {
      skillId: "m3_area", title: "Area of Rectangles", gradeBand: "Grades 3–4",
      whatItMeans: "Area measures how many square units cover the inside of a flat shape.",
      steps: [
        "Step 1: Find the length (how many squares across) and width (how many rows down).",
        "Step 2: Multiply length × width to count all the squares inside quickly.",
        "Step 3: Label your answer in square units."
      ],
      example: {
        prompt: "What is the area of a 5 by 3 rectangle?",
        visual: { type: "area_grid", w: 5, h: 3, mode: "area", formula: "Area = 5 × 3 = 15 square units" },
        highlight: "3 rows of 5 = 15 squares",
        answer: "15 square units",
        summary: "Multiply length × width: 5 × 3 = 15 square units."
      }
    },
    m3_perimeter: {
      skillId: "m3_perimeter", title: "Perimeter Around a Shape", gradeBand: "Grades 3–4",
      whatItMeans: "Perimeter is the total distance all the way around the outside edge of a shape.",
      steps: [
        "Step 1: Write down the length of every side around the outside.",
        "Step 2: For a rectangle, opposite sides match (2 lengths + 2 widths).",
        "Step 3: Add all four side lengths together."
      ],
      example: {
        prompt: "Find the perimeter of a 6 cm by 4 cm rectangle.",
        visual: { type: "area_grid", w: 6, h: 4, unit: "cm", grid: false, mode: "perimeter", formula: "Perimeter = 6 + 4 + 6 + 4 = 20 cm" },
        highlight: "6 + 4 + 6 + 4 = 20",
        answer: "20 cm",
        summary: "Walk all four edges: 6 + 4 + 6 + 4 = 20 cm."
      }
    },
    m3_time1: {
      skillId: "m3_time1", title: "Time to the Exact Minute", gradeBand: "Grade 3",
      whatItMeans: "Count by 5s to the big hour mark, then count single tiny tick marks to tell time to the exact minute.",
      steps: [
        "Step 1: Read the short hour hand (the number it just passed).",
        "Step 2: Count by 5s from 12 to the last number the long hand passed.",
        "Step 3: Count on 1 by 1 for each tiny tick mark up to the minute hand."
      ],
      example: {
        prompt: "Short hand past 7, long hand 2 ticks past the 4.",
        visual: { type: "clock", h: 7, m: 22, label: "4 = 20 min, + 2 ticks = 22 min → 7:22" },
        highlight: "20 + 2 = 22 minutes → 7:22",
        answer: "7:22",
        summary: "20 minutes at the 4 plus 2 extra ticks makes 7:22."
      }
    },
    m4_addsub: {
      skillId: "m4_addsub", title: "Multi-Digit Add & Subtract", gradeBand: "Grades 4–5",
      whatItMeans: "Line up numbers by place value—ones under ones, thousands under thousands—and regroup across columns.",
      steps: [
        "Step 1: Line up the ones place carefully on the right.",
        "Step 2: Work right to left, carrying 10s when adding or trading from the next place when subtracting.",
        "Step 3: Estimate by rounding to make sure your answer is sensible."
      ],
      example: {
        prompt: "What is 4,350 − 1,280?",
        visual: { type: "placevalue", digits: [{ label: "Th", digit: "3", value: "4−1" }, { label: "H", digit: "0", value: "2−2" }, { label: "T", digit: "7", value: "15−8", highlight: true }, { label: "O", digit: "0", value: "0−0" }], caption: "Trade 1 hundred for 10 tens: 15 − 8 = 7 tens → 3,070" },
        highlight: "4,350 − 1,280 = 3,070",
        answer: "3,070",
        summary: "Trading 1 hundred into the tens place gives 3,070."
      }
    },
    m4_mult: {
      skillId: "m4_mult", title: "Multi-Digit Multiplication", gradeBand: "Grade 4",
      whatItMeans: "Break big numbers apart by place value, multiply each part, and add the partial products together.",
      steps: [
        "Step 1: Split the big number into tens and ones (e.g., 24 = 20 + 4).",
        "Step 2: Multiply each part separately by the other number.",
        "Step 3: Add your partial products to get the final answer."
      ],
      example: {
        prompt: "What is 24 × 6?",
        visual: { type: "bar_graph", title: "Partial Products", bars: [{ label: "20 × 6", value: 120, color: SKY }, { label: "4 × 6", value: 24, color: SUN }, { label: "Total", value: 144, color: GREEN }], caption: "120 + 24 = 144" },
        highlight: "20×6 = 120 and 4×6 = 24 → 120 + 24 = 144",
        answer: "144",
        summary: "Breaking 24 into 20 + 4 gives 120 + 24 = 144."
      }
    },
    m4_divrem: {
      skillId: "m4_divrem", title: "Division with Remainders", gradeBand: "Grade 4",
      whatItMeans: "When a total doesn't split evenly into equal groups, the leftover amount (smaller than the divisor) is the remainder.",
      steps: [
        "Step 1: Find the closest multiple of the divisor without going over.",
        "Step 2: Subtract that product from the total to find what is left over.",
        "Step 3: Write the quotient and R for remainder (check that R < divisor)."
      ],
      example: {
        prompt: "What is 29 ÷ 4?",
        visual: { type: "numberline", min: 0, max: 32, step: 4, mark: 29, markLabel: "29", jumps: [[0, 28, "4×7=28"], [28, 29, "R1"]], caption: "7 equal jumps of 4 reach 28, with 1 left over!" },
        highlight: "4 × 7 = 28, and 29 − 28 = 1",
        answer: "7 R1",
        summary: "4 goes into 29 seven times (28) with 1 left over: 7 R1."
      }
    },
    m4_factors: {
      skillId: "m4_factors", title: "Factors, Multiples & Primes", gradeBand: "Grades 4–5",
      whatItMeans: "Factors multiply together to make a number; multiples are skip-counts of a number; primes have only 1 and themselves as factors.",
      steps: [
        "Step 1: Factors divide a number evenly (2 × 6 = 12 → 2 and 6 are factors of 12).",
        "Step 2: Multiples come from multiplying by 1, 2, 3... (multiples of 4: 4, 8, 12...).",
        "Step 3: A prime number (>1) has exactly two factors: 1 and itself."
      ],
      example: {
        prompt: "Which numbers multiply to make 12?",
        visual: { type: "array", rows: 3, cols: 4, equation: "Factors of 12: 1, 2, 3, 4, 6, 12" },
        highlight: "3 × 4 = 12 → 3 and 4 are factors of 12",
        answer: "3 and 4",
        summary: "Because 3 × 4 = 12, both 3 and 4 are factors of 12."
      }
    },
    m4_fracEquiv: {
      skillId: "m4_fracEquiv", title: "Equivalent Fractions", gradeBand: "Grades 4–5",
      whatItMeans: "Equivalent fractions name the exact same amount of a whole using different-sized pieces.",
      steps: [
        "Step 1: Check how the denominator changed (multiplied or divided by what number?).",
        "Step 2: Multiply or divide the numerator by that EXACT SAME number.",
        "Step 3: Picture the bars: both cover the exact same length."
      ],
      example: {
        prompt: "Which fraction equals 2/3?",
        visual: { type: "fractionbar", bars: [{ n: 2, d: 3, label: "2/3", color: SKY }, { n: 4, d: 6, label: "4/6 (×2 top & bottom)", color: SUN }], caption: "Same shaded length!" },
        highlight: "2×2 = 4 and 3×2 = 6 → 4/6",
        answer: "4/6",
        summary: "Multiplying top and bottom of 2/3 by 2 gives 4/6."
      }
    },
    m4_fracCompare: {
      skillId: "m4_fracCompare", title: "Comparing Fractions", gradeBand: "Grade 4",
      whatItMeans: "To compare two fractions fairly, compare them using the same denominator, same numerator, or benchmark 1/2.",
      steps: [
        "Step 1: If denominators match, the bigger numerator is greater.",
        "Step 2: If numerators match, smaller denominator means BIGGER pieces.",
        "Step 3: Otherwise, make a common denominator (or cross-multiply) to compare."
      ],
      example: {
        prompt: "Compare 2/3 and 3/5.",
        visual: { type: "fractionbar", bars: [{ n: 10, d: 15, label: "2/3 = 10/15", color: SKY }, { n: 9, d: 15, label: "3/5 = 9/15", color: SUN }], caption: "10/15 > 9/15" },
        highlight: "10/15 > 9/15, so 2/3 > 3/5",
        answer: ">",
        summary: "With 15ths as the common denominator, 10/15 > 9/15, so 2/3 > 3/5."
      }
    },
    m4_fracAddLike: {
      skillId: "m4_fracAddLike", title: "Add & Subtract Like Fractions", gradeBand: "Grade 4",
      whatItMeans: "When denominators match, the pieces are the same size—so add or subtract ONLY the numerators and keep the denominator!",
      steps: [
        "Step 1: Check that both fractions have the exact same denominator.",
        "Step 2: Add or subtract the top numbers (numerators).",
        "Step 3: Keep the bottom number (denominator) the same."
      ],
      example: {
        prompt: "What is 2/6 + 3/6?",
        visual: { type: "fractionbar", bars: [{ n: 2, d: 6, label: "2/6", color: SKY }, { n: 3, d: 6, label: "+ 3/6", color: SUN }, { n: 5, d: 6, label: "= 5/6", color: GREEN }] },
        highlight: "(2 + 3)/6 = 5/6",
        answer: "5/6",
        summary: "2 sixths + 3 sixths = 5 sixths (5/6)."
      }
    },
    m4_decimals: {
      skillId: "m4_decimals", title: "Decimals to Hundredths", gradeBand: "Grade 4",
      whatItMeans: "Tenths (/10) sit one place after the decimal point; hundredths (/100) sit two places after the decimal point.",
      steps: [
        "Step 1: Tenths = 1 digit after the dot (3/10 = 0.3 = 0.30).",
        "Step 2: Hundredths = 2 digits after the dot (45/100 = 0.45, 7/100 = 0.07).",
        "Step 3: To compare decimals, compare tenths first, then hundredths."
      ],
      example: {
        prompt: "Write 35/100 as a decimal.",
        visual: { type: "placevalue", digits: [{ label: "Ones", digit: "0" }, { label: ".", digit: "." }, { label: "Tenths", digit: "3", value: "3/10", highlight: true }, { label: "Hundredths", digit: "5", value: "5/100", highlight: true }], caption: "35 out of 100 = 0.35" },
        highlight: "3 tenths + 5 hundredths = 0.35",
        answer: "0.35",
        summary: "35 hundredths has 3 in the tenths and 5 in the hundredths: 0.35."
      }
    },
    m4_angles: {
      skillId: "m4_angles", title: "Acute, Right & Obtuse Angles", gradeBand: "Grades 4–5",
      whatItMeans: "Compare how wide an angle opens against a 90° square corner (like the corner of a book).",
      steps: [
        "Step 1: Right angle = exact square corner (90°).",
        "Step 2: Acute angle = smaller/sharper than a square corner (< 90°).",
        "Step 3: Obtuse = wider than a square corner (> 90°); Straight = flat line (180°)."
      ],
      example: {
        prompt: "What kind of angle is 45°?",
        visual: { type: "shape", angleDeg: 45, label: "Smaller than 90° = Acute" },
        highlight: "45° < 90° → acute angle",
        answer: "acute",
        summary: "Because 45° is smaller than a 90° square corner, it is acute."
      }
    },
    m5_mult: {
      skillId: "m5_mult", title: "Multi-Digit Multiplication", gradeBand: "Grade 5",
      whatItMeans: "Multiply by the ones digit first, then multiply by the tens digit (putting a 0 placeholder!), and add both rows.",
      steps: [
        "Step 1: Multiply the top number by the bottom ones digit.",
        "Step 2: Write a 0 placeholder, then multiply the top number by the bottom tens digit.",
        "Step 3: Add both rows together carefully."
      ],
      example: {
        prompt: "What is 124 × 23?",
        visual: { type: "bar_graph", title: "Two Rows Added", bars: [{ label: "124 × 3", value: 372, color: SKY }, { label: "124 × 20", value: 2480, color: SUN }, { label: "Sum", value: 2852, color: GREEN }], caption: "372 + 2,480 = 2,852" },
        highlight: "372 + 2,480 = 2,852",
        answer: "2,852",
        summary: "Multiply by 3 (372), multiply by 20 (2,480), then add to get 2,852."
      }
    },
    m5_div: {
      skillId: "m5_div", title: "Multi-Digit Division", gradeBand: "Grade 5",
      whatItMeans: "Break the dividend apart chunk by chunk (Estimate → Multiply → Subtract → Bring down).",
      steps: [
        "Step 1: Look at the first digits big enough to hold the divisor.",
        "Step 2: Estimate how many times the divisor fits, multiply, and subtract.",
        "Step 3: Bring down the next digit (put a 0 in the quotient if it doesn't fit yet!)."
      ],
      example: {
        prompt: "What is 864 ÷ 12?",
        visual: { type: "numberbond", whole: "864", part1: "12 × 70 (840)", part2: "12 × 2 (24)", op: "+", caption: "70 + 2 = 72" },
        highlight: "12 × 70 = 840, 24 ÷ 12 = 2 → 72",
        answer: "72",
        summary: "840 ÷ 12 = 70 and 24 ÷ 12 = 2, so 864 ÷ 12 = 72."
      }
    },
    m5_fracUnlike: {
      skillId: "m5_fracUnlike", title: "Add & Subtract Unlike Fractions", gradeBand: "Grade 5",
      whatItMeans: "Before adding or subtracting fractions with different denominators, rewrite them with a common denominator.",
      steps: [
        "Step 1: Find a common multiple of both denominators.",
        "Step 2: Convert each fraction so both have that same bottom number.",
        "Step 3: Add or subtract the tops and simplify if needed."
      ],
      example: {
        prompt: "What is 1/2 + 1/3?",
        visual: { type: "fractionbar", bars: [{ n: 3, d: 6, label: "1/2 = 3/6", color: SKY }, { n: 2, d: 6, label: "1/3 = 2/6", color: SUN }, { n: 5, d: 6, label: "Total = 5/6", color: GREEN }] },
        highlight: "3/6 + 2/6 = 5/6",
        answer: "5/6",
        summary: "Change to sixths: 3/6 + 2/6 = 5/6."
      }
    },
    m5_fracWhole: {
      skillId: "m5_fracWhole", title: "Multiply a Fraction by a Whole", gradeBand: "Grade 5",
      whatItMeans: "Multiplying a whole number times a fraction repeats that fraction (or takes that fraction OF the whole).",
      steps: [
        "Step 1: Multiply the whole number by the numerator (top).",
        "Step 2: Keep the denominator (bottom) the same.",
        "Step 3: If finding a fraction OF a number (like 2/3 of 12), divide by the bottom then multiply by the top."
      ],
      example: {
        prompt: "What is 3 × 2/5?",
        visual: { type: "fractionbar", bars: [{ n: 2, d: 5, label: "2/5", color: SKY }, { n: 2, d: 5, label: "2/5", color: SKY }, { n: 2, d: 5, label: "2/5 → 6/5", color: SUN }] },
        highlight: "(3 × 2)/5 = 6/5",
        answer: "6/5",
        summary: "Three copies of 2/5 gives 6/5."
      }
    },
    m5_decPlace: {
      skillId: "m5_decPlace", title: "Decimal Place Value & Rounding", gradeBand: "Grade 5",
      whatItMeans: "Places to the right of the decimal point go tenths (0.1), hundredths (0.01), thousandths (0.001).",
      steps: [
        "Step 1: Count places right of the decimal point: 1st = tenths, 2nd = hundredths, 3rd = thousandths.",
        "Step 2: To round, underline the target place and check the digit to its right.",
        "Step 3: 5 or higher rounds up; 4 or lower stays the same (drop trailing digits)."
      ],
      example: {
        prompt: "Round 4.372 to the nearest tenth.",
        visual: { type: "placevalue", digits: [{ label: "Ones", digit: "4" }, { label: ".", digit: "." }, { label: "Tenths", digit: "3", highlight: true }, { label: "Hundredths", digit: "7", value: "≥ 5 → up!" }, { label: "Thousandths", digit: "2" }] },
        highlight: "7 hundredths ≥ 5 → 4.4",
        answer: "4.4",
        summary: "Because the hundredths digit is 7 (5 or more), 4.372 rounds up to 4.4."
      }
    },
    m5_decOps: {
      skillId: "m5_decOps", title: "Decimal Operations", gradeBand: "Grade 5",
      whatItMeans: "Add/subtract decimals by lining up the decimal points; multiply/divide by ×10/100/1,000 by shifting digits.",
      steps: [
        "Step 1: Adding or subtracting? Line up the decimal points and fill empty places with 0.",
        "Step 2: Multiplying by 10, 100, 1,000 shifts the decimal point right 1, 2, or 3 places.",
        "Step 3: Dividing by 10 shifts the decimal point left 1 place."
      ],
      example: {
        prompt: "What is 2.4 + 0.35?",
        visual: { type: "placevalue", digits: [{ label: "2.40", digit: "2.40" }, { label: "+", digit: "+" }, { label: "0.35", digit: "0.35" }, { label: "=", digit: "2.75", highlight: true }], caption: "Line up the dots: 2.40 + 0.35 = 2.75" },
        highlight: "2.40 + 0.35 = 2.75",
        answer: "2.75",
        summary: "Write 2.4 as 2.40 so places line up, then add to get 2.75."
      }
    },
    m5_order: {
      skillId: "m5_order", title: "Order of Operations", gradeBand: "Grade 5",
      whatItMeans: "Math expressions follow a strict order so everyone gets the same answer.",
      steps: [
        "Step 1: Parentheses ( ) FIRST — solve everything inside them.",
        "Step 2: Multiply × and Divide ÷ NEXT, working left to right.",
        "Step 3: Add + and Subtract − LAST, working left to right."
      ],
      example: {
        prompt: "What is 3 + 4 × 5?",
        visual: { type: "pattern_row", items: ["3 + (4 × 5)", "3 + 20", { text: "23", highlight: true }], stepLabel: "→", caption: "Multiply 4 × 5 BEFORE adding 3!" },
        highlight: "4 × 5 = 20, then 3 + 20 = 23",
        answer: "23",
        summary: "Multiply first (4 × 5 = 20), then add 3 to get 23."
      }
    },
    m5_volume: {
      skillId: "m5_volume", title: "Volume of Rectangular Prisms", gradeBand: "Grade 5",
      whatItMeans: "Volume counts how many unit cubes fill a 3D box inside.",
      steps: [
        "Step 1: Find the cubes in the bottom layer: length × width.",
        "Step 2: Count how many layers high the box is (height).",
        "Step 3: Multiply length × width × height to get cubic units."
      ],
      example: {
        prompt: "Find the volume of a 4 × 2 × 3 prism.",
        visual: { type: "area_grid", w: 4, d: 2, h: 3, mode: "volume", formula: "V = 4 × 2 × 3 = 24 cubic units" },
        highlight: "Bottom layer = 8 cubes × 3 layers = 24",
        answer: "24 cubic units",
        summary: "Multiply length × width × height: 4 × 2 × 3 = 24 cubic units."
      }
    },
    m5_convert: {
      skillId: "m5_convert", title: "Measurement Conversions", gradeBand: "Grades 4–5",
      whatItMeans: "Converting changes a measurement from bigger units to smaller units (×) or smaller units to bigger units (÷).",
      steps: [
        "Step 1: Recall how many small units fit in 1 big unit (e.g., 1 ft = 12 in, 1 m = 100 cm, 1 hr = 60 min).",
        "Step 2: Big unit → Small unit: MULTIPLY (more small pieces!).",
        "Step 3: Small unit → Big unit: DIVIDE (fewer big units!)."
      ],
      example: {
        prompt: "3 feet = how many inches?",
        visual: { type: "pattern_row", items: ["1 ft = 12 in", "2 ft = 24 in", { text: "3 ft = 36 in", highlight: true }], stepLabel: "+12", caption: "Big to small → multiply by 12" },
        highlight: "3 × 12 = 36 inches",
        answer: "36",
        summary: "1 foot is 12 inches, so 3 feet = 3 × 12 = 36 inches."
      }
    },

    ...story("m1_words", "Tess has 8 red mittens and 5 blue mittens. How many mittens does Tess have in all?", ["8 + 5 = 13"], "13"),
    ...story("m2_words", "Leo makes 15 snowballs. Then 6 of them melt. Then Leo makes 4 more. How many snowballs does Leo have now?", ["15 − 6 = 9", "9 + 4 = 13"], "13"),
    ...story("m3_words", "Nia bakes 4 trays with 6 cookies on each tray. The skaters eat 9 cookies. How many cookies are left?", ["4 × 6 = 24", "24 − 9 = 15"], "15"),
    ...story("m4_words", "Omar buys 3 hats for $12 each. Omar pays with $50. How much money does Omar get back?", ["3 × $12 = $36", "$50 − $36 = $14"], "$14"),
    ...story("m5_words", "Zoe buys 4 tickets for $5.25 each and a map for $2.50. How much does Zoe pay in all?", ["4 × $5.25 = $21", "$21 + $2.50 = $23.50"], "$23.50"),

    /* -------------------- ELA (40) -------------------- */
    e1_begin: {
      skillId: "e1_begin", title: "Beginning Sounds", gradeBand: "Grade 1",
      whatItMeans: "Listen to the very first sound your mouth makes when you say a word out loud.",
      steps: [
        "Step 1: Say the picture word slowly out loud.",
        "Step 2: Stretch out the VERY FIRST sound you hear.",
        "Step 3: Say each answer choice and match the exact same starting sound."
      ],
      example: {
        prompt: "Which word starts like “sun”?",
        visual: { type: "sound_boxes", emoji: "☀️", boxes: [{ text: "s", highlight: true, role: "start" }, { text: "u" }, { text: "n" }], caption: "“sun” and “sock” both start with /s/!" },
        highlight: "/s/ in sun = /s/ in sock",
        answer: "sock",
        summary: "Both “sun” and “sock” begin with the /s/ sound."
      }
    },
    e1_ending: {
      skillId: "e1_ending", title: "Ending Sounds", gradeBand: "Grade 1",
      whatItMeans: "Listen closely to the very last sound you hear at the end of a word.",
      steps: [
        "Step 1: Say the word slowly and tap the last sound.",
        "Step 2: Notice what your tongue and lips do at the very end.",
        "Step 3: Find the choice that finishes with that exact same sound."
      ],
      example: {
        prompt: "Which word ends like “hat”?",
        visual: { type: "sound_boxes", emoji: "🎩", boxes: [{ text: "h" }, { text: "a" }, { text: "t", highlight: true, role: "end" }], caption: "“hat” and “boat” both end with /t/!" },
        highlight: "/t/ at the end of hat = /t/ at the end of boat",
        answer: "boat",
        summary: "Both “hat” and “boat” finish with the /t/ sound."
      }
    },
    e1_blends: {
      skillId: "e1_blends", title: "Consonant Blends", gradeBand: "Grades 1–2",
      whatItMeans: "A consonant blend is two consonants right next to each other where you still hear BOTH sounds smoothly.",
      steps: [
        "Step 1: Say the word slowly and listen to the first two consonant sounds.",
        "Step 2: Match each sound to its letter (like /s/ + /l/ = sl).",
        "Step 3: Blend them together to check that they spell the start of the word."
      ],
      example: {
        prompt: "🛷 __ed: which letters start “sled”?",
        visual: { type: "sound_boxes", emoji: "🛷", boxes: [{ text: "s", highlight: true, role: "1st" }, { text: "l", highlight: true, role: "2nd" }, { text: "e" }, { text: "d" }], caption: "s + l blend together into “sl”!" },
        highlight: "s + l = sl → sled",
        answer: "sl",
        summary: "Hear both /s/ and /l/ at the start of “sled”: sl."
      }
    },
    e1_vowels: {
      skillId: "e1_vowels", title: "Short and Long Vowels", gradeBand: "Grades 1–2",
      whatItMeans: "A short vowel makes a quick sound (hat, bed); a long vowel says its own letter name (cake, bike).",
      steps: [
        "Step 1: Say the word out loud and listen to the middle vowel sound.",
        "Step 2: Does the vowel say its alphabet name (A, E, I, O, U)? That is LONG.",
        "Step 3: Is it a quick sound like /ă/ in cat or /ĭ/ in pig? That is SHORT."
      ],
      example: {
        prompt: "Short a or long a in “cake” vs. “cat”?",
        visual: { type: "vowel_pair", pairs: [{ kind: "Short a", before: "c", mark: "a", after: "t", cue: "quick /ă/" }, { kind: "Long a", before: "c", mark: "a", after: "ke", cue: "says its name “A”", highlight: true }] },
        highlight: "In “cake”, the a says “A” (long a)",
        answer: "long a",
        summary: "Silent e helps the a say its name in “cake” — that is a long a."
      }
    },
    e1_rhyme: {
      skillId: "e1_rhyme", title: "Rhyming Words", gradeBand: "Grade 1",
      whatItMeans: "Rhyming words sound the same from the vowel to the very end of the word.",
      steps: [
        "Step 1: Say the word and listen to its ending chunk (like -ow in snow).",
        "Step 2: Ignore the first sound and keep the ending sound.",
        "Step 3: Pick the word that shares the same ending sound."
      ],
      example: {
        prompt: "Which word rhymes with “snow”?",
        visual: { type: "vowel_pair", pairs: [{ kind: "Word", before: "sn", mark: "ow", after: "", cue: "ends in /ō/" }, { kind: "Rhyme!", before: "gl", mark: "ow", after: "", cue: "ends in /ō/", highlight: true }] },
        highlight: "sn-ow and gl-ow share the same ending sound",
        answer: "glow",
        summary: "“Snow” and “glow” both end with /ō/, so they rhyme."
      }
    },
    e1_sight: {
      skillId: "e1_sight", title: "Sight Words", gradeBand: "Grade 1",
      whatItMeans: "Sight words pop up everywhere in books—some have tricky spellings you know by looking closely at every letter.",
      steps: [
        "Step 1: Read the sentence and think about what word makes sense.",
        "Step 2: Check every letter from left to right (watch out for look-alikes like was/saw or where/were!).",
        "Step 3: Re-read the whole sentence to make sure it sounds right."
      ],
      example: {
        prompt: "Dad ___ it is cold. (said / sad / sand)",
        visual: { type: "sentence_highlight", tokens: [{ text: "Dad" }, { text: "said", highlight: true, tag: "s-a-i-d" }, { text: "it" }, { text: "is" }, { text: "cold." }], note: "Check every letter: s-a-i-d spells “said”!" },
        highlight: "s-a-i-d = said",
        answer: "said",
        summary: "“Said” has a-i in the middle and fits the sentence."
      }
    },
    e1_punctuation: {
      skillId: "e1_punctuation", title: "End Punctuation (. ? !)", gradeBand: "Grades 1–2",
      whatItMeans: "Every sentence ends with a mark that matches its job: telling (.), asking (?), or big feeling (!).",
      steps: [
        "Step 1: Does it tell a fact or calm idea? Use a period (.).",
        "Step 2: Does it ask something (who, what, where, can, do)? Use a question mark (?).",
        "Step 3: Does it show excitement or warning? Use an exclamation mark (!)."
      ],
      example: {
        prompt: "Where is my hat ___",
        visual: { type: "punctuation_badges", items: [{ mark: ".", name: "Period", example: "It is cold." }, { mark: "?", name: "Question", example: "Where is my hat?", highlight: true }, { mark: "!", name: "Exclamation", example: "Hooray, snow!" }] },
        highlight: "Asks something → question mark ?",
        answer: "?",
        summary: "“Where is my hat?” asks a question, so it ends with ?."
      }
    },
    e1_synonyms: {
      skillId: "e1_synonyms", title: "Synonyms and Antonyms", gradeBand: "Grades 1–2",
      whatItMeans: "Synonyms mean almost the SAME thing; antonyms mean complete OPPOSITES.",
      steps: [
        "Step 1: Check the question: does it ask for SAME (synonym) or OPPOSITE (antonym)?",
        "Step 2: Picture the word in your head (like chilly or happy).",
        "Step 3: Test each choice in a sentence to see if it matches or flips the meaning."
      ],
      example: {
        prompt: "Synonym for “chilly” / Antonym for “hot”",
        visual: { type: "symmetry", line: true },
        highlight: "Same = synonym (chilly ≈ cold); Opposite = antonym (hot ↔ cold)",
        answer: "cold",
        summary: "Synonyms share meanings (big = large); antonyms are opposites (hot ↔ cold)."
      }
    },
    e2_vowelteams: {
      skillId: "e2_vowelteams", title: "Vowel Teams", gradeBand: "Grade 2",
      whatItMeans: "Two vowels (or vowel + letter) team up to make one vowel sound, like ai in rain or oa in boat.",
      steps: [
        "Step 1: Say the word slowly and listen for the vowel sound in the middle.",
        "Step 2: Remember common teams: ai/ay = long a, ee/ea = long e, oa/ow = long o, oo = /oo/.",
        "Step 3: Look at the spelled word to be sure the team looks right."
      ],
      example: {
        prompt: "⛵ b__t: which vowel team makes long o?",
        visual: { type: "vowel_pair", pairs: [{ kind: "Team oa", before: "b", mark: "oa", after: "t", cue: "long o", highlight: true }, { kind: "Team ai", before: "r", mark: "ai", after: "n", cue: "long a" }] },
        highlight: "b-oa-t uses “oa” for the long o sound",
        answer: "oa",
        summary: "The vowel team “oa” spells the long o sound in “boat”."
      }
    },
    e2_rcontrolled: {
      skillId: "e2_rcontrolled", title: "R-Controlled Vowels (Bossy R)", gradeBand: "Grades 2–3",
      whatItMeans: "When R comes right after a vowel (ar, or, er, ir, ur), the R bosses the vowel into a new sound.",
      steps: [
        "Step 1: Hear /ar/ like car? Spell it ar. Hear /or/ like fork? Spell it or.",
        "Step 2: Hear /er/ like bird, turtle, tiger? It is er, ir, or ur.",
        "Step 3: Picture the word in print so you pick the right spelling (er/ir/ur)."
      ],
      example: {
        prompt: "⭐ st__: which letters finish “star”?",
        visual: { type: "vowel_pair", pairs: [{ kind: "ar", before: "st", mark: "ar", after: "", cue: "/ar/ like car", highlight: true }, { kind: "or", before: "c", mark: "or", after: "n", cue: "/or/ like fork" }] },
        highlight: "st + ar = star",
        answer: "ar",
        summary: "The /ar/ sound in “star” is spelled with “ar”."
      }
    },
    e2_compound: {
      skillId: "e2_compound", title: "Compound Words", gradeBand: "Grade 2",
      whatItMeans: "A compound word glues two real smaller words together to make one new word.",
      steps: [
        "Step 1: Split the big word right between the two smaller words.",
        "Step 2: Check that BOTH halves are real words on their own (snow + man = snowman).",
        "Step 3: Use both small meanings to understand the compound word."
      ],
      example: {
        prompt: "What two words make “snowman”?",
        visual: { type: "syllable_split", word: "snowman", parts: ["snow", "man"], meanings: ["frozen flakes", "person"], result: "snowman" },
        highlight: "snow + man = snowman",
        answer: "snow + man",
        summary: "Both “snow” and “man” are real words that join into “snowman”."
      }
    },
    e2_contractions: {
      skillId: "e2_contractions", title: "Contractions", gradeBand: "Grades 2–3",
      whatItMeans: "A contraction squishes two words together using an apostrophe (’) to stand in for dropped letters.",
      steps: [
        "Step 1: Keep the first word (except will not → won't).",
        "Step 2: Drop the letter(s) from the second word (like o in not, or a in am).",
        "Step 3: Put the apostrophe (’) right where the missing letter(s) used to sit."
      ],
      example: {
        prompt: "What is the contraction for “do not”?",
        visual: { type: "contraction_bridge", left: "do", right: "not", dropped: "o", result: "don't" },
        highlight: "do not → drop o → don't",
        answer: "don't",
        summary: "The apostrophe replaces the missing “o” in “not”: don't."
      }
    },
    e2_plurals: {
      skillId: "e2_plurals", title: "Singular & Plural Nouns", gradeBand: "Grades 2–3",
      whatItMeans: "Singular means one; plural means more than one, and endings change depending on the word.",
      steps: [
        "Step 1: Most nouns just add -s (sled → sleds).",
        "Step 2: Words ending in s, x, ch, sh add -es (box → boxes); consonant + y changes y to -ies (puppy → puppies).",
        "Step 3: Watch out for irregular plurals (foot → feet, mouse → mice, leaf → leaves, sheep → sheep)."
      ],
      example: {
        prompt: "One puppy, three ___?",
        visual: { type: "syllable_split", word: "puppies", parts: ["pupp", "y → i", "es"], meanings: ["base", "swap y", "more than 1"], result: "puppies" },
        highlight: "Drop y, add -ies → puppies",
        answer: "puppies",
        summary: "For consonant + y, change y to i and add -es: puppies."
      }
    },
    e2_affixmeaning: {
      skillId: "e2_affixmeaning", title: "Prefixes & Suffixes (Meaning)", gradeBand: "Grade 2",
      whatItMeans: "Adding a prefix (un-, re-) to the front or a suffix (-ful) to the back changes the base word's meaning.",
      steps: [
        "Step 1: Split the word into its affix and base word.",
        "Step 2: Remember: un- = NOT, re- = AGAIN, -ful = FULL OF.",
        "Step 3: Put the affix meaning together with the base word."
      ],
      example: {
        prompt: "What does “reread” mean?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "re-", role: "prefix", meaning: "again" }, { text: "read", role: "root", meaning: "look at words" }], word: "reread", combinedMeaning: "read again" },
        highlight: "re- (again) + read = read again",
        answer: "read again",
        summary: "Because “re-” means again, “reread” means to read again."
      }
    },
    e2_affixwords: {
      skillId: "e2_affixwords", title: "Building Words with un-, re-, -ful", gradeBand: "Grade 2",
      whatItMeans: "Pick the right prefix or suffix to match the meaning you want to say.",
      steps: [
        "Step 1: Look for the clue word in the meaning: “not” → un-, “again” → re-, “full of” → -ful.",
        "Step 2: Find the base word.",
        "Step 3: Attach the affix in the right spot (prefixes go in front, suffixes at the end)."
      ],
      example: {
        prompt: "Which word means “not safe”?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "un-", role: "prefix", meaning: "not" }, { text: "safe", role: "root", meaning: "protected" }], word: "unsafe", combinedMeaning: "not safe" },
        highlight: "not + safe = unsafe",
        answer: "unsafe",
        summary: "Put “un-” (not) in front of “safe” to make “unsafe”."
      }
    },
    e2_wordtypes: {
      skillId: "e2_wordtypes", title: "Nouns, Verbs & Adjectives", gradeBand: "Grade 2",
      whatItMeans: "Words have different jobs in a sentence: naming things (nouns), showing action (verbs), or describing (adjectives).",
      steps: [
        "Step 1: Noun = person, place, or thing (snowman, hill).",
        "Step 2: Verb = action word you can do (skate, melt).",
        "Step 3: Adjective = describing word telling what kind or how many (fluffy, icy)."
      ],
      example: {
        prompt: "Spot the noun, verb, and adjective in “Fluffy snow falls.”",
        visual: { type: "sentence_highlight", tokens: [{ text: "Fluffy", highlight: true, tag: "adjective" }, { text: "snow", highlight: true, tag: "noun" }, { text: "falls.", highlight: true, tag: "verb" }] },
        highlight: "Fluffy (describes) · snow (thing) · falls (action)",
        answer: "adjective / noun / verb",
        summary: "Nouns name, verbs show action, and adjectives describe nouns."
      }
    },
    e2_keydetail: {
      skillId: "e2_keydetail", title: "Key Details in a Story", gradeBand: "Grades 2–3",
      whatItMeans: "Key details answer Who, What, Where, When, and Why right inside the story.",
      steps: [
        "Step 1: Read the question word first (Who? Where? What color? What did they do?).",
        "Step 2: Go back and scan the story sentences for the exact matching fact.",
        "Step 3: Pick the answer that the story directly states—never guess!"
      ],
      example: {
        prompt: "Mia put on her blue coat and went to the pond to skate.",
        visual: { type: "clue_highlight", before: "Mia put on her blue coat and went to", target: "the pond", after: "to skate.", clues: ["Question: Where?"], meaning: "the pond" },
        highlight: "Story directly says “went to the pond”",
        answer: "the pond",
        summary: "Looking right back at the text shows she went to the pond."
      }
    },
    e3_partsofspeech: {
      skillId: "e3_partsofspeech", title: "Parts of Speech", gradeBand: "Grades 3–4",
      whatItMeans: "Tell whether a highlighted word is a noun, verb, adjective, adverb, or pronoun by its job in the sentence.",
      steps: [
        "Step 1: Noun = names a person/place/thing; Pronoun = replaces a noun (he, she, they, we).",
        "Step 2: Verb = action; Adjective = describes a noun.",
        "Step 3: Adverb = tells HOW, when, or where an action happens (often ends in -ly)."
      ],
      example: {
        prompt: "The puppy ran quickly.",
        visual: { type: "sentence_highlight", tokens: [{ text: "The" }, { text: "puppy", tag: "noun" }, { text: "ran", tag: "verb" }, { text: "quickly.", highlight: true, tag: "adverb (how)" }] },
        highlight: "“quickly” tells HOW the puppy ran → adverb",
        answer: "adverb",
        summary: "“Quickly” describes the verb “ran” and ends in -ly, so it is an adverb."
      }
    },
    e3_homophones: {
      skillId: "e3_homophones", title: "Homophones (to/too/two, there/their/they're)", gradeBand: "Grades 3–5",
      whatItMeans: "Homophones sound identical when spoken, so you must check the meaning in the sentence to choose the right spelling.",
      steps: [
        "Step 1: Look at apostrophes first: they're = they are, you're = you are, it's = it is.",
        "Step 2: Check ownership: their, your, its belong to someone/something.",
        "Step 3: Check to/too/two: two = 2, too = also or extra, to = direction/action; there = place."
      ],
      example: {
        prompt: "The kids lost ___ hats.",
        visual: { type: "sentence_highlight", tokens: [{ text: "The" }, { text: "kids" }, { text: "lost" }, { text: "their", highlight: true, tag: "belongs to them" }, { text: "hats." }], note: "Try “they are hats” — nope! It means belonging to them → their." },
        highlight: "Belongs to the kids = their",
        answer: "their",
        summary: "“Their” shows the hats belong to them."
      }
    },
    e3_irregularpast: {
      skillId: "e3_irregularpast", title: "Irregular Past Tense Verbs", gradeBand: "Grades 3–4",
      whatItMeans: "Some verbs don't add -ed for the past—they change their spelling completely (run → ran, go → went).",
      steps: [
        "Step 1: Spot the past time clue (Yesterday, Last night, Earlier).",
        "Step 2: Say the sentence out loud—does adding -ed sound wrong (like “goed” or “runned”)?",
        "Step 3: Choose the true irregular past form (went, ran, saw, caught, wrote)."
      ],
      example: {
        prompt: "Yesterday Leo ___ to the bus stop. (run)",
        visual: { type: "vowel_pair", pairs: [{ kind: "Today", before: "", mark: "run", after: "", cue: "present" }, { kind: "Yesterday", before: "", mark: "ran", after: "", cue: "irregular past", highlight: true }] },
        highlight: "Not “runned” — past of run is “ran”",
        answer: "ran",
        summary: "“Run” changes vowel in the past tense to “ran”."
      }
    },
    e3_affixes: {
      skillId: "e3_affixes", title: "Prefixes & Suffixes (Meaning)", gradeBand: "Grade 3",
      whatItMeans: "Prefixes and suffixes carry fixed meanings that unlock unfamiliar words.",
      steps: [
        "Step 1: Separate the prefix or suffix from the base word.",
        "Step 2: Recall the affix meaning (un-/dis- = not, mis- = wrongly, pre- = before, -less = without, -able = can be).",
        "Step 3: Combine the affix meaning with the base word."
      ],
      example: {
        prompt: "What does “fearless” mean?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "fear", role: "root", meaning: "being scared" }, { text: "-less", role: "suffix", meaning: "without" }], word: "fearless", combinedMeaning: "without fear" },
        highlight: "-less = without → without fear",
        answer: "without fear",
        summary: "Because “-less” means without, “fearless” means without fear."
      }
    },
    e3_affixwords: {
      skillId: "e3_affixwords", title: "Build Words with Prefixes & Suffixes", gradeBand: "Grades 3–4",
      whatItMeans: "Match a definition to the word built from the right prefix or suffix plus its base.",
      steps: [
        "Step 1: Find the clue phrase: “before” → pre-, “wrongly” → mis-, “not” → un-/dis-, “person who” → -er.",
        "Step 2: Pair that affix with the base word.",
        "Step 3: Read the new word to verify it matches the meaning."
      ],
      example: {
        prompt: "Which word means “heat before”?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "pre-", role: "prefix", meaning: "before" }, { text: "heat", role: "root", meaning: "warm up" }], word: "preheat", combinedMeaning: "heat before" },
        highlight: "pre- (before) + heat = preheat",
        answer: "preheat",
        summary: "“Pre-” means before, so “preheat” means heat before."
      }
    },
    e3_contextclues: {
      skillId: "e3_contextclues", title: "Context Clues", gradeBand: "Grades 3–5",
      whatItMeans: "Nearby words and examples in a sentence act like clues to reveal what a tricky word means.",
      steps: [
        "Step 1: Re-read the whole sentence (and the sentence before or after).",
        "Step 2: Circle nearby clue words (causes, examples, or opposites).",
        "Step 3: Plug each answer choice into the blank in place of the word to see what makes sense."
      ],
      example: {
        prompt: "The path was slick with ice, so we held the railing.",
        visual: { type: "clue_highlight", before: "The path was", target: "slick", after: "with ice, so we held the railing.", clues: ["ice", "held the railing"], meaning: "slippery" },
        highlight: "Ice + holding railing → “slick” means slippery",
        answer: "slippery",
        summary: "“Ice” and “held the railing” show that “slick” means slippery."
      }
    },
    e3_causeeffect: {
      skillId: "e3_causeeffect", title: "Cause and Effect", gradeBand: "Grade 3",
      whatItMeans: "The CAUSE is WHY something happened; the EFFECT is WHAT happened because of it.",
      steps: [
        "Step 1: Ask: Is the question asking WHY (the Cause) or WHAT HAPPENED (the Effect)?",
        "Step 2: Look for signal words like because, so, since, and then.",
        "Step 3: Check the order: Cause happens first → Effect happens as a result."
      ],
      example: {
        prompt: "Mia forgot her mittens. Her hands got very cold. Why did her hands get cold?",
        visual: { type: "cause_effect_arrows", cause: "Mia forgot her mittens.", signal: "so / because", effect: "Her hands got very cold." },
        highlight: "Why? → Cause = She forgot her mittens.",
        answer: "She forgot her mittens.",
        summary: "Forgetting her mittens caused her hands to get cold."
      }
    },
    e3_mainidea: {
      skillId: "e3_mainidea", title: "Main Idea vs. Details", gradeBand: "Grades 3–4",
      whatItMeans: "The main idea is the big umbrella idea the WHOLE passage is about—not just one small fact.",
      steps: [
        "Step 1: Read all the sentences and ask: what topic connects EVERY sentence?",
        "Step 2: Eliminate answers that only mention one tiny detail or are off-topic.",
        "Step 3: Pick the big idea that covers the whole paragraph."
      ],
      example: {
        prompt: "Penguins can't fly, use wings like flippers, and dive deep to catch fish.",
        visual: { type: "sentence_highlight", tokens: [{ text: "Main Idea:", highlight: true, tag: "umbrella" }, { text: "Penguins are birds that swim instead of fly." }], note: "Details underneath: wings like flippers · dive for fish" },
        highlight: "Covers ALL sentences = Penguins swim instead of fly",
        answer: "Penguins are birds that swim instead of fly.",
        summary: "Every detail supports the main idea about how penguins swim."
      }
    },
    e4_roots: {
      skillId: "e4_roots", title: "Greek & Latin Roots", gradeBand: "Grades 4–5",
      whatItMeans: "Many big English words share ancient Greek or Latin root pieces that carry a steady meaning.",
      steps: [
        "Step 1: Spot the highlighted root inside the word (like tele, bio, therm, port).",
        "Step 2: Think of another familiar word with the same root (telephone, telescope → far).",
        "Step 3: Match the shared meaning across all those words."
      ],
      example: {
        prompt: "In “thermometer”, what does “therm” mean?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "therm", role: "root", meaning: "heat" }, { text: "meter", role: "root", meaning: "measure" }], word: "thermometer", combinedMeaning: "tool that measures heat" },
        highlight: "therm = heat (like thermos, thermal)",
        answer: "heat",
        summary: "“Therm” means heat, so a thermometer measures heat."
      }
    },
    e4_figurative: {
      skillId: "e4_figurative", title: "Simile, Metaphor & Idiom", gradeBand: "Grade 4",
      whatItMeans: "Writers use figurative comparisons and sayings to paint vivid pictures instead of plain literal words.",
      steps: [
        "Step 1: Look for “like” or “as” comparing two things → SIMILE.",
        "Step 2: Does it say one thing IS another without like/as? → METAPHOR.",
        "Step 3: Is it a familiar saying whose words mean something totally different? → IDIOM."
      ],
      example: {
        prompt: "“The ice was as smooth as glass.”",
        visual: { type: "figurative_pair", kind: "Simile (uses “as”)", phrase: "as smooth as glass", literal: "two different things compared with “as”", actual: "very smooth ice" },
        highlight: "Uses “as ... as” to compare → simile",
        answer: "simile",
        summary: "Comparing two things with “like” or “as” makes a simile."
      }
    },
    e4_idioms: {
      skillId: "e4_idioms", title: "Understanding Idioms", gradeBand: "Grades 4–5",
      whatItMeans: "An idiom is a colorful expression whose true meaning is different from what the single words literally say.",
      steps: [
        "Step 1: Notice that the literal picture would be silly (cats and dogs falling from clouds!).",
        "Step 2: Think about the situation when people say that phrase.",
        "Step 3: Pick the real-life meaning that fits the situation."
      ],
      example: {
        prompt: "“The spelling test was a piece of cake.”",
        visual: { type: "figurative_pair", kind: "Idiom", phrase: "a piece of cake", literal: "dessert on a plate", actual: "very easy to do" },
        highlight: "“piece of cake” really means very easy",
        answer: "very easy",
        summary: "Saying something is “a piece of cake” means it is very easy."
      }
    },
    e4_agreement: {
      skillId: "e4_agreement", title: "Subject–Verb Agreement", gradeBand: "Grades 4–5",
      whatItMeans: "A singular subject (1) takes a singular verb (often ends in -s); a plural subject (2+) takes a plural verb (no -s).",
      steps: [
        "Step 1: Find the TRUE subject (ignore extra phrases like “of mittens”).",
        "Step 2: Count: is the subject ONE (she, dog, each) or MORE THAN ONE (they, kids, A and B)?",
        "Step 3: Match: 1 → verb with -s / is / has; 2+ → base verb / are / have."
      ],
      example: {
        prompt: "The box of mittens ___ heavy. (is / are)",
        visual: { type: "sentence_highlight", tokens: [{ text: "The" }, { text: "box", highlight: true, tag: "1 box (singular)" }, { text: "of mittens" }, { text: "is", highlight: true, tag: "singular verb" }, { text: "heavy." }] },
        highlight: "Subject is “box” (1), not “mittens” → is",
        answer: "is",
        summary: "There is only one box, so use the singular verb “is”."
      }
    },
    e4_commas: {
      skillId: "e4_commas", title: "Commas & Quotation Marks", gradeBand: "Grades 4–5",
      whatItMeans: "Commas separate items in a list, dates, cities/states, opening words, and spoken quotes.",
      steps: [
        "Step 1: Put commas between 3+ items in a list, between day and year, and after city/state.",
        "Step 2: Put a comma after opening words (Yes,) or a name you are talking to (Mia,).",
        "Step 3: In dialogue, put commas and end marks INSIDE the quotation marks."
      ],
      example: {
        prompt: "How do you punctuate spoken words?",
        visual: { type: "punctuation_badges", items: [{ mark: "“ , ”", name: "Quote First", example: "“It is cold,” said Leo.", highlight: true }, { mark: ", “ . ”", name: "Speaker First", example: "Leo said, “It is cold.”" }] },
        highlight: "Comma/period stays INSIDE the quotation marks",
        answer: "“It is cold,” said Leo.",
        summary: "Keep commas and end marks tucked inside the closing quotation marks."
      }
    },
    e4_shades: {
      skillId: "e4_shades", title: "Shades of Meaning", gradeBand: "Grades 4–5",
      whatItMeans: "Words with similar meanings can range from mild/weak to very strong/intense.",
      steps: [
        "Step 1: Line the words up on a thermometer from mildest to strongest.",
        "Step 2: Check whether the question asks for the MOST (strongest) or LEAST (weakest).",
        "Step 3: Pick the word at that end of the scale."
      ],
      example: {
        prompt: "Which word means the coldest: cool, cold, or freezing?",
        visual: { type: "pattern_row", items: ["cool (mild)", "cold (medium)", { text: "freezing (strongest)", highlight: true }], stepLabel: "→", caption: "Intensity rises from left to right!" },
        highlight: "cool < cold < freezing",
        answer: "freezing",
        summary: "“Freezing” is the strongest and coldest word in the group."
      }
    },
    e4_inference: {
      skillId: "e4_inference", title: "Making Inferences", gradeBand: "Grades 4–5",
      whatItMeans: "An inference combines clues the author gives with what you already know to figure out what isn't directly stated.",
      steps: [
        "Step 1: Notice the clues in the character's actions, face, or setting.",
        "Step 2: Connect those clues to real life (Schema: clues + what I know).",
        "Step 3: Pick the conclusion that ALL the clues point toward."
      ],
      example: {
        prompt: "Leo stamped snow off his boots and warmed his red cheeks by the fire.",
        visual: { type: "cause_effect_arrows", cause: "Snow on boots + red cheeks", signal: "+ I know", effect: "Leo was outside in the snow" },
        highlight: "Clues + background knowledge = inference",
        answer: "outside in the snow",
        summary: "Snowy boots and cold cheeks show he had just been outside in the snow."
      }
    },
    e5_morphology: {
      skillId: "e5_morphology", title: "Roots & Affixes (Word Meaning)", gradeBand: "Grade 5",
      whatItMeans: "Decode big multi-part words by breaking them into prefix + root + suffix and combining each part's meaning.",
      steps: [
        "Step 1: Break the word into its prefix, root, and suffix pieces.",
        "Step 2: Translate each piece (e.g., trans = across, port = carry).",
        "Step 3: Blend the meanings into a clear phrase."
      ],
      example: {
        prompt: "What does “transport” mean?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "trans-", role: "prefix", meaning: "across" }, { text: "port", role: "root", meaning: "carry" }], word: "transport", combinedMeaning: "to carry across" },
        highlight: "trans (across) + port (carry) = carry across",
        answer: "to carry across",
        summary: "Putting “trans” (across) and “port” (carry) together means to carry across."
      }
    },
    e5_affixes: {
      skillId: "e5_affixes", title: "Prefixes, Suffixes & Roots", gradeBand: "Grade 5",
      whatItMeans: "Prefixes attach to the start, suffixes to the end, and roots hold the core meaning of a word family.",
      steps: [
        "Step 1: Check whether you're looking at a prefix (front-), suffix (-back), or root.",
        "Step 2: Think of a real example word that uses it (bicycle → bi = two; audible → aud = hear).",
        "Step 3: Match the part to its exact meaning."
      ],
      example: {
        prompt: "What does the root “aud” mean?",
        visual: { type: "morpheme_blocks", blocks: [{ text: "aud", role: "root", meaning: "hear" }, { text: "-ible", role: "suffix", meaning: "able to be" }], word: "audible", combinedMeaning: "able to be heard" },
        highlight: "aud = hear (audio, audience, audible)",
        answer: "hear",
        summary: "Words like “audio” and “audience” show that “aud” means hear."
      }
    },
    e5_tense: {
      skillId: "e5_tense", title: "Verb Tenses & Tense Shifts", gradeBand: "Grade 5",
      whatItMeans: "Verb tenses show WHEN an action happens (past, present, future, or perfect), and sentences shouldn't shift tenses without reason.",
      steps: [
        "Step 1: Find time clue words (yesterday, right now, tomorrow, by the time).",
        "Step 2: Pick the matching tense (had + past = before another past event; will have = before future).",
        "Step 3: Keep both verbs in the same sentence in the same time frame."
      ],
      example: {
        prompt: "By the time the bus came, we ___ our snowman.",
        visual: { type: "sentence_highlight", tokens: [{ text: "By the time the bus came," }, { text: "we" }, { text: "had finished", highlight: true, tag: "earlier past" }, { text: "our snowman." }], note: "Finished FIRST (had finished) before the bus came (past)." },
        highlight: "Done before another past action → had finished",
        answer: "had finished",
        summary: "Use “had” + past participle for an action completed before another past event."
      }
    },
    e5_conjunctions: {
      skillId: "e5_conjunctions", title: "Conjunctions", gradeBand: "Grade 5",
      whatItMeans: "Conjunctions connect ideas and show HOW they relate—contrast (but), cause (because), result (so), or time (until).",
      steps: [
        "Step 1: Read both halves of the sentence carefully.",
        "Step 2: Decide the relationship: contrast (but), reason (because), result (so), choice (or), condition (unless), or time (until/while).",
        "Step 3: Read the sentence with your chosen conjunction to verify it makes sense."
      ],
      example: {
        prompt: "Mia wanted to sled, ___ the hill was closed.",
        visual: { type: "cause_effect_arrows", cause: "Wanted to sled", signal: "BUT (contrast)", effect: "Hill was closed" },
        highlight: "Opposite/surprise idea → “but”",
        answer: "but",
        summary: "“But” signals a contrast or surprise between the two halves."
      }
    },
    e5_figurative: {
      skillId: "e5_figurative", title: "Figurative Language", gradeBand: "Grade 5",
      whatItMeans: "Authors use similes, metaphors, personification, and hyperbole to make descriptions vivid and memorable.",
      steps: [
        "Step 1: Simile = compares using like/as; Metaphor = says one thing IS another.",
        "Step 2: Personification = gives human actions/feelings to a non-human thing (wind whispered).",
        "Step 3: Hyperbole = huge, impossible exaggeration (waited forever, weighs a ton)."
      ],
      example: {
        prompt: "“The snowflakes danced in the streetlight.”",
        visual: { type: "figurative_pair", kind: "Personification", phrase: "snowflakes danced", literal: "snow cannot really dance like a person", actual: "flakes swirled gracefully" },
        highlight: "Human action (“danced”) given to snow → personification",
        answer: "personification",
        summary: "Giving human actions to snow is personification."
      }
    },
    e5_tone: {
      skillId: "e5_tone", title: "Tone and Mood", gradeBand: "Grade 5",
      whatItMeans: "Tone is the author's attitude, shown through word choices and details. Mood is the feeling a passage gives you as you read it.",
      steps: [
        "Step 1: Underline strong descriptive words and verbs (creaked, roared, grinned, sighed).",
        "Step 2: Ask: how do those words make the scene feel?",
        "Step 3: Pick the mood/tone adjective that matches the whole passage."
      ],
      example: {
        prompt: "“The fire popped softly. Everyone sipped cocoa under thick blankets.”",
        visual: { type: "clue_highlight", before: "The fire", target: "popped softly.", after: "Everyone sipped cocoa under thick blankets.", clues: ["popped softly", "cocoa", "thick blankets"], meaning: "cozy" },
        highlight: "Soft fire + cocoa + blankets → cozy mood",
        answer: "cozy",
        summary: "Warm, gentle details create a cozy mood."
      }
    },
    e5_evidence: {
      skillId: "e5_evidence", title: "Main Idea & Supporting Evidence", gradeBand: "Grade 5",
      whatItMeans: "Evidence is the exact sentence or fact from the text that PROVES a claim or supports the main idea.",
      steps: [
        "Step 1: Read the claim carefully so you know what needs proving.",
        "Step 2: Check each sentence in the passage—which one gives direct proof for THAT exact claim?",
        "Step 3: Reject true-sounding sentences that talk about a different detail."
      ],
      example: {
        prompt: "Which sentence proves “the hare's body helps it move in deep snow”?",
        visual: { type: "clue_highlight", before: "The hare is built for winter.", target: "Its huge back feet spread out like snowshoes, so it can run on top of deep snow.", after: "", clues: ["huge back feet", "run on top of deep snow"], meaning: "Direct evidence!" },
        highlight: "Mentions feet + running on deep snow",
        answer: "Its huge back feet spread out like snowshoes...",
        summary: "That sentence gives the exact proof matching the claim."
      }
    },
    e5_theme: {
      skillId: "e5_theme", title: "Theme and Inference", gradeBand: "Grade 5",
      whatItMeans: "The theme is the big life lesson or message the character learns—true for anyone, not just one story detail.",
      steps: [
        "Step 1: Look at the problem the character faced and how they changed or solved it.",
        "Step 2: Ask: what big lesson can readers take into their own lives?",
        "Step 3: Pick a universal lesson (not a plot summary like “Snow forts are fun”)."
      ],
      example: {
        prompt: "Leo kept falling on the ice, got up every day, and finally skated a circle.",
        visual: { type: "cause_effect_arrows", cause: "Fell down → kept trying every day", signal: "Lesson", effect: "If you keep trying, you will improve." },
        highlight: "Universal message = Keep trying and you'll improve",
        answer: "If you keep trying, you will improve.",
        summary: "The story's events teach that persistence leads to improvement."
      }
    }
  };

  /** Retrieve the tailored mini-lesson for a skillId (with safe fallback if an unknown/fallback ID is passed). */
  function get(skillId) {
    if (!skillId) return null;
    if (ALL[skillId]) return ALL[skillId];
    const sk = SD.Q && SD.Q.byId && SD.Q.byId[skillId];
    const isEla = (sk && sk.subject === "ela") || String(skillId).startsWith("e");
    return isEla ? ALL.e1_rhyme : ALL.m1_add20;
  }

  // every lesson carries its skill's code at its lowest grade
  Object.keys(ALL).forEach((id) => { ALL[id].standard = SD.Standards.code(id); });

  SD.Lessons = {
    ALL,
    VISUAL_TYPES,
    get,
    renderVisual
  };
})(window.SD = window.SD || {});
