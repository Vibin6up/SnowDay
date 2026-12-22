/* Snow Day: Pure-JS English Text Normalization & Grapheme-to-Phoneme (G2P) for Piper VITS (en_US-amy-low).
 * Exports SD.G2P:
 *   normalize(text)                -> normalized English string (numbers, math symbols, currency, contractions)
 *   wordToIpa(word)                -> IPA string (eSpeak US English phoneme set matching Piper)
 *   toPhonemes(text)               -> full IPA string with punctuation & spaces
 *   toIds(text, phonemeIdMap?)     -> array of integer Piper phoneme IDs (^, _, ..., $)
 *   DEFAULT_ID_MAP                 -> fallback phoneme_id_map matching en_US-amy-low.onnx.json
 */
(function (SD) {
  "use strict";

  const DEFAULT_ID_MAP = {
    "_": [0], "^": [1], "$": [2], " ": [3], "!": [4], "'": [5], "(": [6], ")": [7],
    ",": [8], "-": [9], ".": [10], ":": [11], ";": [12], "?": [13],
    "a": [14], "b": [15], "c": [16], "d": [17], "e": [18], "f": [19], "h": [20],
    "i": [21], "j": [22], "k": [23], "l": [24], "m": [25], "n": [26], "o": [27],
    "p": [28], "q": [29], "r": [30], "s": [31], "t": [32], "u": [33], "v": [34],
    "w": [35], "x": [36], "y": [37], "z": [38], "æ": [39], "ð": [41], "ŋ": [44],
    "ɑ": [51], "ɔ": [54], "ə": [59], "ɚ": [60], "ɛ": [61], "ɜ": [62], "ɡ": [66],
    "ɪ": [74], "ɫ": [75], "ɹ": [88], "ʃ": [96], "ʊ": [100], "ʌ": [102], "ʒ": [108],
    "ˈ": [120], "ˌ": [121], "ː": [122], "˞": [124], "θ": [126], "ᵻ": [128]
  };

  /* ---------- Number, math & text normalizer ---------- */
  const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const ORD_MAP = {
    1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth",
    6: "sixth", 7: "seventh", 8: "eighth", 9: "ninth", 10: "tenth",
    11: "eleventh", 12: "twelfth", 13: "thirteenth", 14: "fourteenth", 15: "fifteenth",
    16: "sixteenth", 17: "seventeenth", 18: "eighteenth", 19: "nineteenth", 20: "twentieth",
    30: "thirtieth", 40: "fortieth", 50: "fiftieth", 60: "sixtieth", 70: "seventieth",
    80: "eightieth", 90: "ninetieth", 100: "hundredth"
  };

  function intToWords(n) {
    n = Math.floor(Math.abs(n));
    if (n < 20) return ONES[n];
    if (n < 100) {
      const t = Math.floor(n / 10), r = n % 10;
      return r ? TENS[t] + " " + ONES[r] : TENS[t];
    }
    if (n < 1000) {
      const h = Math.floor(n / 100), r = n % 100;
      return ONES[h] + " hundred" + (r ? " " + intToWords(r) : "");
    }
    if (n < 1000000) {
      const k = Math.floor(n / 1000), r = n % 1000;
      return intToWords(k) + " thousand" + (r ? " " + intToWords(r) : "");
    }
    return String(n).split("").map((d) => ONES[+d] || d).join(" ");
  }

  function ordinalToWords(n) {
    if (ORD_MAP[n]) return ORD_MAP[n];
    if (n > 20 && n < 100) {
      const t = Math.floor(n / 10) * 10, r = n % 10;
      return r ? TENS[t / 10] + " " + (ORD_MAP[r] || intToWords(r) + "th") : ORD_MAP[t];
    }
    const w = intToWords(n);
    if (w.endsWith("y")) return w.slice(0, -1) + "ieth";
    if (w.endsWith("e")) return w.slice(0, -1) + "th";
    return w + "th";
  }

  const FRAC_DEN = {
    2: "half", 3: "third", 4: "quarter", 5: "fifth", 6: "sixth",
    8: "eighth", 10: "tenth", 12: "twelfth"
  };

  function normalize(input) {
    if (!input) return "";
    let s = String(input)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, ", ")
      .replace(/\u2026/g, "...")
      .replace(/×/g, " times ")
      .replace(/÷/g, " divided by ")
      .replace(/≤/g, " is less than or equal to ")
      .replace(/≥/g, " is greater than or equal to ")
      .replace(/≠/g, " does not equal ")
      .replace(/\+/g, " plus ")
      .replace(/=/g, " equals ")
      .replace(/</g, " is less than ")
      .replace(/>/g, " is greater than ")
      .replace(/%/g, " percent ");

    // Currency: $4.25 or $5
    s = s.replace(/\$(\d+)(?:\.(\d{1,2}))?/g, (_, d, c) => {
      const dl = +d;
      let out = intToWords(dl) + (dl === 1 ? " dollar" : " dollars");
      if (c != null) {
        const cv = +(c.length === 1 ? c + "0" : c);
        if (cv > 0) out += " and " + intToWords(cv) + (cv === 1 ? " cent" : " cents");
      }
      return out;
    });

    // Blank / missing number placeholders like ___ or ? in equations
    s = s.replace(/_{2,}/g, " blank ");

    // Subtraction / negative sign between numbers or before digits
    s = s.replace(/(\d|\bblank\b)\s*-\s*(\d|\bblank\b)/g, "$1 minus $2");
    s = s.replace(/(^|\s)-(\d+)/g, "$1negative $2");

    // Multiplication * or x between numbers
    s = s.replace(/(\d)\s*[*xX]\s*(\d)/g, "$1 times $2");

    // Simple fractions like 1/2, 3/4
    s = s.replace(/\b(\d+)\s*\/\s*(\d+)\b/g, (_, a, b) => {
      const na = +a, nb = +b;
      const den = FRAC_DEN[nb] || ordinalToWords(nb);
      return intToWords(na) + " " + (na === 1 ? den : (den === "half" ? "halves" : den + "s"));
    });

    // Ordinals: 1st, 2nd, 3rd, 4th...
    s = s.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_, n) => ordinalToWords(+n));

    // Decimals: 3.14
    s = s.replace(/\b(\d+)\.(\d+)\b/g, (_, a, b) => {
      const frac = b.split("").map((d) => ONES[+d] || d).join(" ");
      return intToWords(+a) + " point " + frac;
    });

    // Plain integers
    s = s.replace(/\b(\d+)\b/g, (_, n) => intToWords(+n));

    // Clean leftover symbols
    s = s.replace(/[&]/g, " and ").replace(/\s+/g, " ").trim();
    return s;
  }

  /* ---------- Lexicon (eSpeak US IPA matching en_US-amy-low.onnx.json) ---------- */
  const LEX = {
    // Function words & contractions
    "a": "ə", "an": "æn", "the": "ðə", "and": "ænd", "or": "ˈɔːɹ", "but": "bʌt",
    "in": "ɪn", "on": "ˈɑːn", "at": "æt", "to": "tuː", "for": "fɔːɹ", "of": "ʌv",
    "with": "wɪð", "from": "fɹʌm", "by": "baɪ", "as": "æz", "is": "ɪz", "are": "ɑːɹ",
    "was": "wʌz", "were": "wɜːɹ", "be": "biː", "been": "bɪn", "am": "æm",
    "have": "hæv", "has": "hæz", "had": "hæd", "do": "duː", "does": "dʌz", "did": "dɪd",
    "can": "kæn", "could": "kʊd", "will": "wɪl", "would": "wʊd", "should": "ʃʊd",
    "may": "meɪ", "might": "maɪt", "must": "mʌst", "not": "nˈɑːt",
    "i": "ˈaɪ", "you": "juː", "he": "hiː", "she": "ʃiː", "it": "ɪt", "we": "wiː", "they": "ðeɪ",
    "me": "miː", "him": "hɪm", "her": "hɜːɹ", "us": "ʌs", "them": "ðɛm",
    "my": "maɪ", "your": "jʊɹ", "his": "hɪz", "its": "ɪts", "our": "ˈaʊɚ", "their": "ðɛɹ",
    "this": "ðɪs", "that": "ðæt", "these": "ðiːz", "those": "ðoʊz",
    "what": "wˈʌt", "which": "wˈɪtʃ", "who": "hˈuː", "where": "wˈɛɹ", "when": "wˈɛn", "why": "wˈaɪ", "how": "hˈaʊ",
    "here": "hˈɪɹ", "there": "ðˈɛɹ", "now": "nˈaʊ", "then": "ðˈɛn", "so": "sˈoʊ", "too": "tˈuː",
    "very": "vˈɛɹi", "just": "dʒˈʌst", "only": "ˈoʊnli", "also": "ˈɔːlsoʊ", "well": "wˈɛl",
    "all": "ˈɔːl", "some": "sˈʌm", "any": "ˈɛni", "many": "mˈɛni", "more": "mˈɔːɹ", "most": "mˈoʊst",
    "no": "nˈoʊ", "yes": "jˈɛs", "yeah": "jˈɛə", "oh": "ˈoʊ", "ooh": "ˈuː", "ah": "ˈɑː",
    "hi": "hˈaɪ", "hey": "hˈeɪ", "bye": "bˈaɪ", "hello": "hɛlˈoʊ",
    "out": "ˈaʊt", "up": "ˈʌp", "down": "dˈaʊn", "off": "ˈɔːf", "into": "ˈɪntuː", "over": "ˈoʊvɚ",
    "under": "ˈʌndɚ", "again": "əɡˈɛn", "back": "bˈæk", "away": "əwˈeɪ", "around": "ɚˈaʊnd",
    "about": "əbˈaʊt", "after": "ˈæftɚ", "before": "bɪfˈɔːɹ", "between": "bɪtwˈiːn",
    "each": "ˈiːtʃ", "every": "ˈɛvɹi", "both": "bˈoʊθ", "other": "ˈʌðɚ", "another": "ənˈʌðɚ",
    "i'm": "aɪm", "you're": "jʊɹ", "he's": "hiːz", "she's": "ʃiːz", "it's": "ɪts",
    "we're": "wɪɹ", "they're": "ðɛɹ", "that's": "ðæts", "what's": "wʌts", "there's": "ðɛɹz",
    "here's": "hɪɹz", "let's": "lɛts", "don't": "doʊnt", "doesn't": "dˈʌzənt", "didn't": "dˈɪdənt",
    "can't": "kænt", "won't": "woʊnt", "isn't": "ˈɪzənt", "aren't": "ɑːɹnt", "wasn't": "wˈʌzənt",
    "i'll": "aɪl", "you'll": "juːl", "we'll": "wiːl", "i've": "aɪv", "you've": "juːv", "we've": "wiːv",

    // Numbers & ordinals
    "zero": "zˈɪɹoʊ", "one": "wˈʌn", "two": "tˈuː", "three": "θɹˈiː", "four": "fˈɔːɹ",
    "five": "fˈaɪv", "six": "sˈɪks", "seven": "sˈɛvən", "eight": "ˈeɪt", "nine": "nˈaɪn",
    "ten": "tˈɛn", "eleven": "ɪlˈɛvən", "twelve": "twˈɛlv", "thirteen": "θɜːɹtˈiːn",
    "fourteen": "fɔːɹtˈiːn", "fifteen": "fɪftˈiːn", "sixteen": "sɪkstˈiːn",
    "seventeen": "sɛvəntˈiːn", "eighteen": "eɪtˈiːn", "nineteen": "naɪntˈiːn",
    "twenty": "twˈɛnti", "thirty": "θˈɜːɹti", "forty": "fˈɔːɹti", "fifty": "fˈɪfti",
    "sixty": "sˈɪksti", "seventy": "sˈɛvənti", "eighty": "ˈeɪti", "ninety": "nˈaɪnti",
    "hundred": "hˈʌndɹəd", "thousand": "θˈaʊzənd", "million": "mˈɪljən",
    "first": "fˈɜːɹst", "second": "sˈɛkənd", "third": "θˈɜːɹd", "fourth": "fˈɔːɹθ",
    "fifth": "fˈɪfθ", "sixth": "sˈɪksθ", "seventh": "sˈɛvənθ", "eighth": "ˈeɪtθ",
    "ninth": "nˈaɪnθ", "tenth": "tˈɛnθ", "eleventh": "ɪlˈɛvənθ", "twelfth": "twˈɛlfθ",
    "half": "hˈæf", "halves": "hˈævz", "quarter": "kwˈɔːɹtɚ", "quarters": "kwˈɔːɹtɚz",

    // Math, money, ELA & classroom vocabulary
    "plus": "plˈʌs", "minus": "mˈaɪnəs", "times": "tˈaɪmz", "divided": "dɪvˈaɪdɪd",
    "equals": "ˈiːkwəlz", "equal": "ˈiːkwəl", "blank": "blˈæŋk", "point": "pˈɔɪnt",
    "number": "nˈʌmbɚ", "numbers": "nˈʌmbɚz", "count": "kˈaʊnt", "counting": "kˈaʊntɪŋ",
    "add": "ˈæd", "adding": "ˈædɪŋ", "addition": "ədˈɪʃən",
    "subtract": "səbtɹˈækt", "subtraction": "səbtɹˈækʃən",
    "multiply": "mˈʌltɪplaɪ", "multiplication": "mʌltɪplɪkˈeɪʃən",
    "divide": "dɪvˈaɪd", "division": "dɪvˈɪʒən",
    "fraction": "fɹˈækʃən", "fractions": "fɹˈækʃənz", "decimal": "dˈɛsɪməl",
    "greater": "ɡɹˈeɪtɚ", "less": "lˈɛs", "than": "ðæn", "sum": "sˈʌm", "total": "tˈoʊtəl",
    "product": "pɹˈɑːdʌkt", "difference": "dˈɪfɚəns", "answer": "ˈænsɚ",
    "question": "kwˈɛstʃən", "questions": "kwˈɛstʃənz", "problem": "pɹˈɑːbləm",
    "problems": "pɹˈɑːbləmz", "solve": "sˈɑːlv", "together": "təɡˈɛðɚ",
    "dollar": "dˈɑːlɚ", "dollars": "dˈɑːlɚz", "cent": "sˈɛnt", "cents": "sˈɛnts",
    "penny": "pˈɛni", "pennies": "pˈɛniz", "nickel": "nˈɪkəl", "dime": "dˈaɪm",
    "coin": "kˈɔɪn", "coins": "kˈɔɪnz", "money": "mˈʌni", "change": "tʃˈeɪndʒ",
    "hour": "ˈaʊɚ", "hours": "ˈaʊɚz", "minute": "mˈɪnɪt", "minutes": "mˈɪnɪts",
    "clock": "klˈɑːk", "time": "tˈaɪm", "shape": "ʃˈeɪp", "shapes": "ʃˈeɪps",
    "circle": "sˈɜːɹkəl", "square": "skwˈɛɹ", "triangle": "tɹˈaɪæŋɡəl",
    "rectangle": "ɹˈɛktæŋɡəl", "cube": "kjˈuːb", "sphere": "sfˈɪɹ",
    "word": "wˈɜːɹd", "words": "wˈɜːɹdz", "letter": "lˈɛtɚ", "letters": "lˈɛtɚz",
    "sound": "sˈaʊnd", "sounds": "sˈaʊndz", "rhyme": "ɹˈaɪm", "rhymes": "ɹˈaɪmz",
    "vowel": "vˈaʊəl", "vowels": "vˈaʊəlz", "syllable": "sˈɪləbəl",
    "noun": "nˈaʊn", "verb": "vˈɜːɹb", "adjective": "ˈædʒɪktɪv", "sentence": "sˈɛntəns",
    "read": "ɹˈiːd", "reading": "ɹˈiːdɪŋ", "spell": "spˈɛl", "meaning": "mˈiːnɪŋ",
    "opposite": "ˈɑːpəzɪt", "synonym": "sˈɪnənɪm", "antonym": "ˈæntənɪm",
    "prefix": "pɹˈiːfɪks", "suffix": "sˈʌfɪks", "plural": "plˈʊɹəl",
    "grade": "ɡɹˈeɪd", "practice": "pɹˈæktɪs", "pick": "pˈɪk", "choose": "tʃˈuːz",

    // Snow Day world, games, characters, emotes, rewards
    "snow": "snˈoʊ", "day": "dˈeɪ", "snowball": "snˈoʊbɔːl", "snowman": "snˈoʊmæn",
    "snowmen": "snˈoʊmɛn", "snowflake": "snˈoʊfleɪk", "snowflakes": "snˈoʊfleɪks",
    "snowmobile": "snˈoʊmoʊbiːl", "sled": "slˈɛd", "sledding": "slˈɛdɪŋ",
    "skate": "skˈeɪt", "skates": "skˈeɪts", "skating": "skˈeɪtɪŋ", "ski": "skˈiː", "skis": "skˈiːz",
    "winter": "wˈɪntɚ", "ice": "ˈaɪs", "icy": "ˈaɪsi", "cold": "kˈoʊld", "warm": "wˈɔːɹm",
    "cozy": "kˈoʊzi", "cocoa": "kˈoʊkoʊ", "chocolate": "tʃˈɔːklət", "chocolatey": "tʃˈɔːkləti",
    "marshmallow": "mˈɑːɹʃmɛloʊ", "marshmallows": "mˈɑːɹʃmɛloʊz", "cup": "kˈʌp", "mug": "mˈʌɡ",
    "lodge": "lˈɑːdʒ", "timber": "tˈɪmbɚ", "village": "vˈɪlɪdʒ", "neighborhood": "nˈeɪbɚhʊd",
    "town": "tˈaʊn", "yard": "jˈɑːɹd", "porch": "pˈɔːɹtʃ", "bakery": "bˈeɪkɚi",
    "cookie": "kˈʊki", "cookies": "kˈʊkiz", "fish": "fˈɪʃ", "fishing": "fˈɪʃɪŋ",
    "penguin": "pˈɛŋɡwɪn", "reindeer": "ɹˈeɪndɪɹ", "husky": "hˈʌski", "cardinal": "kˈɑːɹdənəl",
    "bunny": "bˈʌni", "puppy": "pˈʌpi", "cat": "kˈæt", "dog": "dˈɔːɡ", "bear": "bˈɛɹ",
    "fox": "fˈɑːks", "owl": "ˈaʊl", "yeti": "jˈɛti", "santa": "sˈæntə", "sleigh": "slˈeɪ",
    "holiday": "hˈɑːlɪdeɪ", "gift": "ɡˈɪft", "golden": "ɡˈoʊldən", "star": "stˈɑːɹ", "stars": "stˈɑːɹz",
    "nice": "nˈaɪs", "great": "ɡɹˈeɪt", "good": "ɡˈʊd", "awesome": "ˈɔːsəm", "amazing": "əmˈeɪzɪŋ",
    "best": "bˈɛst", "cool": "kˈuːl", "fun": "fˈʌn", "happy": "hˈæpi", "yay": "jˈeɪ",
    "woohoo": "wˈuːhuː", "wheee": "wˈiː", "boing": "bˈɔɪŋ", "beep": "bˈiːp", "boop": "bˈuːp",
    "waddle": "wˈɑːdəl", "dance": "dˈæns", "cheer": "tʃˈɪɹ", "clap": "klˈæp", "wave": "wˈeɪv",
    "hop": "hˈɑːp", "spin": "spˈɪn", "juggle": "dʒˈʌɡəl", "backflip": "bˈækflɪp",
    "angel": "ˈeɪndʒəl", "robot": "ɹˈoʊbɑːt", "whoops": "wˈʊps", "whoa": "wˈoʊ",
    "awesome": "ˈɔːsəm", "magical": "mˈædʒɪkəl", "delicious": "dɪlˈɪʃəs", "yum": "jˈʌm",
    "yummy": "jˈʌmi", "cheers": "tʃˈɪɹz", "thank": "θˈæŋk", "thanks": "θˈæŋks",
    "please": "plˈiːz", "welcome": "wˈɛlkəm", "sorry": "sˈɔːɹi", "worries": "wˈɜːɹiz",
    "try": "tɹˈaɪ", "again": "əɡˈɛn", "right": "ɹˈaɪt", "wrong": "ɹˈɔːŋ", "almost": "ˈɔːlmoʊst",
    "quite": "kwˈaɪt", "close": "klˈoʊs", "look": "lˈʊk", "looking": "lˈʊkɪŋ", "looks": "lˈʊks",
    "play": "plˈeɪ", "playing": "plˈeɪɪŋ", "game": "ɡˈeɪm", "games": "ɡˈeɪmz",
    "win": "wˈɪn", "won": "wˈʌn", "ready": "ɹˈɛdi", "go": "ɡˈoʊ", "going": "ɡˈoʊɪŋ",
    "come": "kˈʌm", "coming": "kˈʌmɪŋ", "see": "sˈiː", "soon": "sˈuːn", "today": "tədˈeɪ",
    "morning": "mˈɔːɹnɪŋ", "friend": "fɹˈɛnd", "friends": "fɹˈɛndz", "player": "plˈeɪɚ",
    "color": "kˈʌlɚ", "red": "ɹˈɛd", "blue": "blˈuː", "green": "ɡɹˈiːn", "yellow": "jˈɛloʊ",
    "orange": "ˈɔːɹɪndʒ", "purple": "pˈɜːɹpəl", "pink": "pˈɪŋk", "white": "wˈaɪt", "black": "blˈæk",
    "brown": "bɹˈaʊn", "big": "bˈɪɡ", "small": "smˈɔːl", "little": "lˈɪtəl", "tall": "tˈɔːl",
    "fast": "fˈæst", "slow": "slˈoʊ", "slower": "slˈoʊɚ", "faster": "fˈæstɚ",
    "make": "mˈeɪk", "made": "mˈeɪd", "take": "tˈeɪk", "get": "ɡˈɛt", "got": "ɡˈɑːt",
    "give": "ɡˈɪv", "gave": "ɡˈeɪv", "find": "fˈaɪnd", "found": "fˈaʊnd",
    "know": "nˈoʊ", "think": "θˈɪŋk", "want": "wˈɑːnt", "need": "nˈiːd", "like": "lˈaɪk",
    "love": "lˈʌv", "help": "hˈɛlp", "work": "wˈɜːɹk", "works": "wˈɜːɹks",
    "complete": "kəmplˈiːt", "unlock": "ʌnlˈɑːk", "unlocked": "ʌnlˈɑːkt",
    "reward": "ɹɪwˈɔːɹd", "goal": "ɡˈoʊl", "brand": "bɹˈænd", "new": "nˈuː",
    "head": "hˈɛd", "heads": "hˈɛdz", "people": "pˈiːpəl", "water": "wˈɔːtɚ",
    "school": "skˈuːl", "house": "hˈaʊs", "home": "hˈoʊm", "book": "bˈʊk", "books": "bˈʊks",
    "apple": "ˈæpəl", "apples": "ˈæpəlz", "bird": "bˈɜːɹd", "birds": "bˈɜːɹdz",
    "tree": "tɹˈiː", "trees": "tɹˈiːz", "night": "nˈaɪt", "light": "lˈaɪt",
    "bright": "bɹˈaɪt", "high": "hˈaɪ", "fly": "flˈaɪ", "flying": "flˈaɪɪŋ",
    "throw": "θɹˈoʊ", "dodge": "dˈɑːdʒ", "hit": "hˈɪt", "miss": "mˈɪs", "missed": "mˈɪst",
    "incoming": "ˈɪnkʌmɪŋ", "champs": "tʃˈæmps", "fight": "fˈaɪt", "brrr": "bˈɜːɹ",
    "alright": "ɔːlɹˈaɪt", "watch": "wˈɑːtʃ", "ever": "ˈɛvɚ", "order": "ˈɔːɹdɚ", "ordered": "ˈɔːɹdɚd",
    "toasted": "tˈoʊstɪd", "bunch": "bˈʌntʃ", "spot": "spˈɑːt", "hits": "hˈɪts",
    "keep": "kˈiːp", "real": "ɹˈiːl", "quick": "kwˈɪk", "sure": "ʃˈʊɹ", "kind": "kˈaɪnd",
    "way": "wˈeɪ", "still": "stˈɪl", "next": "nˈɛkst", "done": "dˈʌn", "finish": "fˈɪnɪʃ",
    "earn": "ˈɜːɹn", "earned": "ˈɜːɹnd", "earning": "ˈɜːɹnɪŋ",
    "learn": "lˈɜːɹn", "learned": "lˈɜːɹnd", "learning": "lˈɜːɹnɪŋ",
    "early": "ˈɜːɹli", "earth": "ˈɜːɹθ", "heard": "hˈɜːɹd", "heart": "hˈɑːɹt",

    // Character creator, clothing & common everyday irregular words
    "girl": "ɡˈɜːl", "girls": "ɡˈɜːlz", "boy": "bˈɔɪ", "boys": "bˈɔɪz",
    "eye": "ˈaɪ", "eyes": "ˈaɪz", "eyebrow": "ˈaɪbɹaʊ", "eyebrows": "ˈaɪbɹaʊz",
    "brow": "bɹˈaʊ", "brows": "bɹˈaʊz", "skin": "skˈɪn", "hair": "hˈɛɹ",
    "face": "fˈeɪs", "nose": "nˈoʊz", "mouth": "mˈaʊθ", "chin": "tʃˈɪn",
    "ear": "ˈɪɹ", "ears": "ˈɪɹz", "clothes": "klˈoʊðz", "jacket": "dʒˈækɪt",
    "parka": "pˈɑːɹkə", "puffer": "pˈʌfɚ", "sweater": "swˈɛtɚ", "hoodie": "hˈʊdi",
    "vest": "vˈɛst", "scarf": "skˈɑːɹf", "beanie": "bˈiːni", "hat": "hˈæt", "hats": "hˈæts",
    "pants": "pˈænts", "boots": "bˈuːts", "mittens": "mˈɪtənz", "backpack": "bˈækpæk",
    "glasses": "ɡlˈæsɪz", "goggles": "ɡˈɑːɡəlz", "googly": "ɡˈuːɡli",
    "mustache": "mˈʌstæʃ", "beard": "bˈɪɹd", "whiteboard": "wˈaɪtbɔːɹd",
    "name": "nˈeɪm", "type": "tˈaɪp", "tap": "tˈæp", "click": "klˈɪk", "style": "stˈaɪl",
    "smile": "smˈaɪl", "grin": "ɡɹˈɪn", "teeth": "tˈiːθ", "tongue": "tˈʌŋ",
    "wink": "wˈɪŋk", "button": "bˈʌtən", "cute": "kjˈuːt", "round": "ɹˈaʊnd",
    "wide": "wˈaɪd", "short": "ʃˈɔːɹt", "long": "lˈɔːŋ", "curly": "kˈɜːli",
    "wavy": "wˈeɪvi", "braids": "bɹˈeɪdz", "ponytail": "pˈoʊniteɪl", "buns": "bˈʌnz",
    "gift": "ɡˈɪft", "gear": "ɡˈɪɹ", "giggle": "ɡˈɪɡəl", "begin": "bɪɡˈɪn",
    "finger": "fˈɪŋɡɚ", "tiger": "tˈaɪɡɚ", "target": "tˈɑːɹɡɪt", "forget": "fɚɡˈɛt",
    "wear": "wˈɛɹ", "pear": "pˈɛɹ", "break": "bɹˈeɪk", "bread": "bɹˈɛd",
    "weather": "wˈɛðɚ", "feather": "fˈɛðɚ", "measure": "mˈɛʒɚ", "treasure": "tɹˈɛʒɚ",
    "through": "θɹˈuː", "though": "ðˈoʊ", "thought": "θˈɔːt", "enough": "ɪnˈʌf",
    "tough": "tˈʌf", "rough": "ɹˈʌf", "laugh": "lˈæf", "walk": "wˈɔːk", "talk": "tˈɔːk",
    "move": "mˈuːv", "lose": "lˈuːz", "shoe": "ʃˈuː", "shoes": "ʃˈuːz",
    "whole": "hˈoʊl", "whose": "hˈuːz", "once": "wˈʌns", "none": "nˈʌn",
    "glove": "ɡlˈʌv", "above": "əbˈʌv", "mother": "mˈʌðɚ", "father": "fˈɑːðɚ",
    "brother": "bɹˈʌðɚ", "nothing": "nˈʌθɪŋ", "something": "sˈʌmθɪŋ",
    "everyone": "ˈɛvɹiwʌn", "anyone": "ˈɛniwʌn"
  };

  /* ---------- Rule-based English G2P fallback ---------- */
  function isVowelCh(ch) {
    return ch === "a" || ch === "e" || ch === "i" || ch === "o" || ch === "u" || ch === "y";
  }

  function rulesToIpa(raw) {
    let w = raw.toLowerCase().replace(/[^a-z']/g, "");
    if (!w) return "";
    if (LEX[w]) return LEX[w];

    // Strip common apostrophe endings cleanly
    let apSuffix = "";
    if (w.endsWith("'s")) {
      const stem = w.slice(0, -2);
      const base = LEX[stem] || rulesToIpa(stem);
      const last = base.slice(-1);
      if ("szʃʒ".includes(last) || base.endsWith("tʃ") || base.endsWith("dʒ")) return base + "ɪz";
      if ("ptkfθ".includes(last)) return base + "s";
      return base + "z";
    }
    if (w.endsWith("'")) w = w.slice(0, -1);

    // Strip suffixes recursively when helpful
    if (w.length > 5 && w.endsWith("tion")) return rulesToIpa(w.slice(0, -4)) + "ʃən";
    if (w.length > 5 && w.endsWith("sion")) return rulesToIpa(w.slice(0, -4)) + "ʒən";
    if (w.length > 5 && w.endsWith("ture")) return rulesToIpa(w.slice(0, -4)) + "tʃɚ";
    if (w.length > 5 && w.endsWith("ness")) return rulesToIpa(w.slice(0, -4)) + "nəs";
    if (w.length > 5 && w.endsWith("ment")) return rulesToIpa(w.slice(0, -4)) + "mənt";
    if (w.length > 4 && w.endsWith("ful")) return rulesToIpa(w.slice(0, -3)) + "fʊl";
    if (w.length > 5 && w.endsWith("less")) return rulesToIpa(w.slice(0, -4)) + "ləs";
    if (w.length > 4 && w.endsWith("ly") && !w.endsWith("lly")) return rulesToIpa(w.slice(0, -2)) + "li";
    if (w.length > 5 && w.endsWith("ing")) {
      const stem = w.slice(0, -3);
      return rulesToIpa(stem) + "ɪŋ";
    }
    if (w.length > 4 && w.endsWith("ed") && !/[aeiou]ed$/.test(w)) {
      const stem = w.slice(0, -2);
      const base = LEX[stem] || rulesToIpa(stem);
      const last = base.slice(-1);
      if (last === "t" || last === "d") return base + "ɪd";
      if ("pkfʃsθ".includes(last) || base.endsWith("tʃ")) return base + "t";
      return base + "d";
    }
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) {
      const stem = w.slice(0, -1);
      const base = LEX[stem] || (stem.endsWith("e") && stem.length > 2 ? LEX[stem] : null);
      if (base) {
        const last = base.slice(-1);
        if ("szʃʒ".includes(last) || base.endsWith("tʃ") || base.endsWith("dʒ")) return base + "ɪz";
        if ("ptkfθ".includes(last)) return base + "s";
        return base + "z";
      }
    }

    let out = "";
    let i = 0;
    const n = w.length;

    // Silent trailing 'e' check for Magic-E (VCe)
    const hasSilentE = n >= 3 && w[n - 1] === "e" && !isVowelCh(w[n - 2]) && !/[aeiou]/.test(w[n - 2]) &&
      !w.endsWith("le") && !w.endsWith("the") && isVowelCh(w[n - 3]);

    while (i < n) {
      const c = w[i];
      const next = w[i + 1] || "";
      const next2 = w[i + 2] || "";
      const rem = w.slice(i);

      // Silent final 'e'
      if (i === n - 1 && c === "e" && n > 2 && !/[aeiou]e$/.test(w)) { i++; continue; }

      // Multi-char patterns
      if (rem.startsWith("igh")) { out += "aɪ"; i += 3; continue; }
      if (rem.startsWith("ough")) { out += "oʊ"; i += 4; continue; }
      if (rem.startsWith("augh")) { out += "ɔː"; i += 4; continue; }
      if (rem.startsWith("ould")) { out += "ʊd"; i += 4; continue; }
      if (rem.startsWith("tch")) { out += "tʃ"; i += 3; continue; }
      if (rem.startsWith("dge")) { out += "dʒ"; i += 3; continue; }
      if (rem.startsWith("sch")) { out += "sk"; i += 3; continue; }
      if (rem.startsWith("air") || rem.startsWith("are") && i + 3 === n) { out += "ɛɹ"; i += 3; continue; }
      if (rem.startsWith("ear") || rem.startsWith("eer")) { out += "ɪɹ"; i += 3; continue; }
      if (rem.startsWith("ire")) { out += "aɪɚ"; i += 3; continue; }
      if (rem.startsWith("ore")) { out += "ɔːɹ"; i += 3; continue; }
      if (i === 0 && (rem.startsWith("kn") || rem.startsWith("gn") || rem.startsWith("wr"))) {
        out += rem.startsWith("wr") ? "ɹ" : "n"; i += 2; continue;
      }
      if (rem.startsWith("sh")) { out += "ʃ"; i += 2; continue; }
      if (rem.startsWith("ch")) { out += "tʃ"; i += 2; continue; }
      if (rem.startsWith("th")) { out += (i === 0 && (w === "the" || w.startsWith("th"))) ? "θ" : "θ"; i += 2; continue; }
      if (rem.startsWith("ph")) { out += "f"; i += 2; continue; }
      if (rem.startsWith("wh")) { out += "w"; i += 2; continue; }
      if (rem.startsWith("qu")) { out += "kw"; i += 2; continue; }
      if (rem.startsWith("ck")) { out += "k"; i += 2; continue; }
      if (rem.startsWith("ng")) { out += "ŋ"; i += 2; continue; }
      if (rem.startsWith("nk")) { out += "ŋk"; i += 2; continue; }
      if (rem.startsWith("gh")) { i += 2; continue; }
      if (rem.startsWith("mb") && i + 2 === n) { out += "m"; i += 2; continue; }
      if (rem.startsWith("le") && i + 2 === n && i > 0 && !isVowelCh(w[i - 1])) { out += "əl"; i += 2; continue; }

      // Vowel digraphs & r-controlled vowels
      if (rem.startsWith("ee") || rem.startsWith("ea")) { out += "iː"; i += 2; continue; }
      if (rem.startsWith("oo")) { out += (next2 === "k" || next2 === "d") ? "ʊ" : "uː"; i += 2; continue; }
      if (rem.startsWith("ou") || rem.startsWith("ow")) {
        out += (rem.startsWith("ow") && i + 2 === n && n > 3) ? "oʊ" : "aʊ";
        i += 2; continue;
      }
      if (rem.startsWith("oa") || rem.startsWith("oe")) { out += "oʊ"; i += 2; continue; }
      if (rem.startsWith("ai") || rem.startsWith("ay")) { out += "eɪ"; i += 2; continue; }
      if (rem.startsWith("au") || rem.startsWith("aw")) { out += "ɔː"; i += 2; continue; }
      if (rem.startsWith("oi") || rem.startsWith("oy")) { out += "ɔɪ"; i += 2; continue; }
      if (rem.startsWith("ie")) { out += (i + 2 === n) ? "aɪ" : "iː"; i += 2; continue; }
      if (rem.startsWith("ei") || rem.startsWith("ey")) { out += (rem === "ey" && i > 1) ? "i" : "eɪ"; i += 2; continue; }
      if (rem.startsWith("ew") || rem.startsWith("ue") || rem.startsWith("ui")) { out += "uː"; i += 2; continue; }
      if (rem.startsWith("ar")) { out += "ɑːɹ"; i += 2; continue; }
      if (rem.startsWith("or")) { out += "ɔːɹ"; i += 2; continue; }
      if (rem.startsWith("er") || rem.startsWith("ir") || rem.startsWith("ur")) {
        out += (i + 2 === n) ? "ɚ" : (next2 === "r" ? "ɜː" : "ɜːɹ");
        i += 2; continue;
      }

      // Double consonants -> single phoneme
      if (c === next && !isVowelCh(c)) { i++; continue; }

      // Single vowels (with Magic-E check)
      const isMagic = hasSilentE && i === n - 3;
      if (c === "a") {
        if (next === "l" && (next2 === "l" || next2 === "k" || next2 === "t")) out += "ɔː";
        else if (isMagic) out += "eɪ";
        else if (i === n - 1 && n > 2) out += "ə";
        else out += "æ";
        i++; continue;
      }
      if (c === "e") {
        if (isMagic || (i === n - 1 && n <= 3)) out += "iː";
        else out += "ɛ";
        i++; continue;
      }
      if (c === "i") {
        if (isMagic) out += "aɪ";
        else if (i === n - 1) out += "i";
        else out += "ɪ";
        i++; continue;
      }
      if (c === "o") {
        if (isMagic) out += "oʊ";
        else if (i === n - 1) out += "oʊ";
        else out += "ɑː";
        i++; continue;
      }
      if (c === "u") {
        if (isMagic) out += "uː";
        else out += "ʌ";
        i++; continue;
      }
      if (c === "y") {
        if (i === 0) out += "j";
        else if (i === n - 1) out += (n <= 3 ? "aɪ" : "i");
        else out += "ɪ";
        i++; continue;
      }

      // Single consonants
      if (c === "c") { out += (next === "e" || next === "i" || next === "y") ? "s" : "k"; i++; continue; }
      if (c === "g") {
        const softG = /^g(?:en|em|ym|iant|iraffe|entle|eneral|eorg)/i.test(rem) || (i > 0 && rem === "ge");
        out += softG ? "dʒ" : "ɡ";
        i++; continue;
      }
      if (c === "j") { out += "dʒ"; i++; continue; }
      if (c === "q") { out += "k"; i++; continue; }
      if (c === "r") { out += "ɹ"; i++; continue; }
      if (c === "x") { out += (i === 0) ? "z" : "ks"; i++; continue; }
      if (c === "s") {
        const prev = w[i - 1] || "";
        const voicedEnd = i === n - 1 && n > 2 && (isVowelCh(prev) || "bdɡlmnɹv".includes(prev));
        out += voicedEnd ? "z" : "s";
        i++; continue;
      }
      if ("bdfhklmnptvwz".includes(c)) { out += c; i++; continue; }
      i++;
    }

    // Add primary stress near the first vowel if missing
    if (out && !out.includes("ˈ")) {
      const m = out.match(/[aeiouæɑɔəɚɛɜɪʊʌ]/);
      if (m && m.index != null) out = out.slice(0, m.index) + "ˈ" + out.slice(m.index);
    }
    return out + apSuffix;
  }

  let espeakFn = null;

  function setPhonemizer(fn) {
    espeakFn = typeof fn === "function" ? fn : null;
  }

  function hasEspeak() {
    return !!espeakFn;
  }

  function wordToIpa(word) {
    if (!word) return "";
    const low = String(word).toLowerCase();
    return LEX[low] || rulesToIpa(low);
  }

  function cleanIpa(ipa) {
    return String(ipa || "").replace(/\u0361/g, "").replace(/g/g, "ɡ").trim();
  }

  function toPhonemes(text) {
    const norm = normalize(text);
    if (!norm) return "";
    if (espeakFn) {
      try {
        const res = espeakFn(norm);
        if (Array.isArray(res) && res.length) {
          const joined = res
            .map((r) => cleanIpa(r && r.phonemes) + (r && r.terminator ? r.terminator : ""))
            .filter(Boolean)
            .join(" ")
            .trim();
          if (joined) return joined;
        } else if (typeof res === "string" && res.trim()) {
          return cleanIpa(res);
        }
      } catch (e) {}
    }
    // Tokenize into words, punctuation, and whitespace
    const tokens = norm.match(/[a-zA-Z']+|[,.;:!?()-]|\s+/g) || [];
    let ipa = "";
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^\s+$/.test(tok)) {
        if (ipa && !ipa.endsWith(" ")) ipa += " ";
      } else if (/^[,.;:!?()-]$/.test(tok)) {
        ipa += tok;
      } else {
        ipa += wordToIpa(tok);
      }
    }
    return cleanIpa(ipa);
  }

  function toIds(text, phonemeIdMap) {
    const map = phonemeIdMap || DEFAULT_ID_MAP;
    const rawIpa = toPhonemes(text);
    const ipa = rawIpa && rawIpa.normalize ? rawIpa.normalize("NFD") : rawIpa;
    const BOS = (map["^"] && map["^"][0]) != null ? map["^"][0] : 1;
    const EOS = (map["$"] && map["$"][0]) != null ? map["$"][0] : 2;
    const PAD = (map["_"] && map["_"][0]) != null ? map["_"][0] : 0;

    const ids = [BOS, PAD];
    // Iterate code points cleanly, skipping tie bars
    for (const ch of ipa) {
      if (ch === "\u0361") continue;
      const mapped = map[ch];
      if (mapped && mapped.length) {
        for (let k = 0; k < mapped.length; k++) {
          ids.push(mapped[k], PAD);
        }
      }
    }
    ids.push(EOS);
    return ids;
  }

  SD.G2P = {
    DEFAULT_ID_MAP,
    normalize,
    wordToIpa,
    toPhonemes,
    toIds,
    setPhonemizer,
    hasEspeak
  };
})(window.SD = window.SD || {});
