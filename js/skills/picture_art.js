/* Snow Day: the pictures of the picture questions (js/skills/pictures.js). Drawn for this game: flat, dark outline, 100 x 100.
   Loaded only for a child who gets those questions.
     SD.PicArt.draw(name, o)        one picture as an <svg>, o.h = height in px, o.say = its name for screen readers
     SD.PicArt.group(name, n, o)    n of them in rows of five; o.gone = how many of the last ones are crossed out
     SD.PicArt.glyph(text, o)       a big letter or number
     SD.PicArt.names                every picture there is */
(function (SD) {
  "use strict";
  const INK = "#1d2b4f", RED = "#d93a48", GREEN = "#2f8a57", LEAF = "#5bb974", SUN = "#ffcf4a", SKY = "#8ecdf5", ICE = "#dff1ff",
    WOOD = "#b9783f", DARK = "#7a4a2e", TAN = "#f0c48a", GREY = "#b8c3d6", PINK = "#ffa9bd", SKIN = "#f3c19a", ORANGE = "#f28c38", WHITE = "#ffffff", PURPLE = "#8f6fd1";
  const p = (d, f, x) => `<path d="${d}" fill="${f || "none"}"${x || ""}/>`;
  const c = (x, y, r, f, e) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${e || ""}/>`;
  const e = (x, y, rx, ry, f, t) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${t ? ` transform="rotate(${t} ${x} ${y})"` : ""}/>`;
  const r = (x, y, w, h, f, q) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${q == null ? 3 : q}" fill="${f}"/>`;
  const eye = (x, y, s) => c(x, y, s || 3, INK, ' stroke="none"');
  const thin = (d) => p(d, "none", ' stroke-width="2.5"');

  const ART = {
    /* ---- first sounds ---- */
    ball: c(50, 50, 40, RED) + p("M12 38Q50 60 88 38M12 62Q50 84 88 62", "none") + p("M12 38Q50 60 88 38L90 50Q88 58 88 62Q50 84 12 62Q10 50 12 38Z", WHITE),
    bed: r(8, 22, 8, 62, WOOD) + r(84, 42, 8, 42, WOOD) + r(16, 54, 68, 18, WHITE) + p("M38 50H84V72H38Z", SKY) + r(17, 42, 20, 14, WHITE, 6),
    book: p("M50 26Q30 14 8 22V78Q30 70 50 82Q70 70 92 78V22Q70 14 50 26Z", WHITE) + p("M50 26V82") + thin("M17 34Q30 31 41 37M17 46Q30 43 41 49M17 58Q30 55 41 61M83 34Q70 31 59 37M83 46Q70 43 59 49M83 58Q70 55 59 61") + p("M8 22L4 26V84Q30 76 50 88Q70 76 96 84V26L92 22V78Q70 70 50 82Q30 70 8 78Z", RED),
    bus: r(5, 24, 90, 50, SUN, 9) + r(13, 33, 15, 16, ICE) + r(33, 33, 15, 16, ICE) + r(53, 33, 15, 16, ICE) + r(74, 33, 14, 34, ICE) + p("M5 58H74") + c(26, 76, 10, INK) + c(26, 76, 3.5, GREY) + c(72, 76, 10, INK) + c(72, 76, 3.5, GREY),
    cat: p("M22 46L20 12L42 28Q50 26 58 28L80 12L78 46Q86 82 50 86Q14 82 22 46Z", ORANGE) + p("M26 32L25 21L34 28ZM74 32L75 21L66 28Z", PINK, ' stroke="none"') + eye(37, 50, 4.5) + eye(63, 50, 4.5) + p("M45 61H55L50 67Z", PINK) + thin("M50 67Q46 75 39 72M50 67Q54 75 61 72M30 62L8 57M30 68L9 71M70 62L92 57M70 68L91 71"),
    cup: p("M70 38Q92 34 90 54Q88 70 66 66", "none", ' stroke-width="7"') + p("M16 28H74L68 82Q67 88 60 88H30Q23 88 22 82Z", SKY) + p("M19 50H71L69 66H21Z", WHITE),
    key: c(27, 50, 20, SUN) + c(27, 50, 8, WHITE) + p("M46 45H92V64H83V55H76V66H67V55H46Z", SUN),
    car: p("M6 66V52Q8 46 22 45L34 28Q36 25 41 25H63Q68 25 71 29L81 45Q94 47 94 56V66Q94 70 90 70H10Q6 70 6 66Z", RED) + p("M31 45L40 32H51V45ZM56 32H64L73 45H56Z", ICE) + c(27, 70, 11, INK) + c(27, 70, 4, GREY) + c(74, 70, 11, INK) + c(74, 70, 4, GREY),
    dog: p("M28 26Q50 14 72 26Q80 50 72 68Q62 88 50 88Q38 88 28 68Q20 50 28 26Z", TAN) + p("M28 26Q10 24 8 48Q8 66 20 66Q28 58 28 26ZM72 26Q90 24 92 48Q92 66 80 66Q72 58 72 26Z", DARK) + eye(39, 45, 4.5) + eye(61, 45, 4.5) + e(50, 60, 8, 6, INK) + thin("M50 66V72M50 72Q44 78 38 74M50 72Q56 78 62 74") + p("M45 76H55V83Q50 90 45 83Z", PINK),
    duck: p("M56 48Q60 44 58 40A18 18 0 1 0 28 42Q20 50 16 62Q14 84 44 86H62Q88 84 92 50Q78 60 56 48Z", SUN) + p("M27 30L6 35Q8 44 27 42Z", ORANGE) + eye(39, 27, 4) + p("M44 62Q58 78 76 62", "none"),
    door: r(22, 6, 56, 88, WOOD) + r(30, 14, 40, 30, TAN) + r(30, 52, 40, 34, TAN) + c(66, 49, 4.5, SUN),
    fish: p("M66 50L92 28Q86 50 92 72Z", ORANGE) + p("M8 50Q36 14 72 50Q36 86 8 50Z", SKY) + eye(25, 45, 4.5) + p("M40 34Q50 50 40 66", "none") + p("M44 55Q54 50 58 58Q50 64 44 55Z", ORANGE),
    fan: p("M50 62V84", "none", ' stroke-width="8"') + r(28, 84, 44, 9, SKY) + c(50, 40, 34, ICE) + e(50, 24, 9, 15, SKY) + e(64, 48, 9, 15, SKY, 120) + e(36, 48, 9, 15, SKY, 240) + c(50, 40, 6, RED),
    fork: p("M32 8V34Q32 46 44 48V88Q44 94 50 94Q56 94 56 88V48Q68 46 68 34V8H61V32H54V8H46V32H39V8Z", GREY),
    hat: p("M30 58V22Q50 12 70 22V58Z", PURPLE) + p("M30 46Q50 54 70 46V60Q50 68 30 60Z", SUN) + p("M6 64Q24 54 30 58Q50 68 70 58Q76 54 94 64Q90 82 50 82Q10 82 6 64Z", PURPLE),
    house: p("M16 46H84V90H16Z", TAN) + p("M6 48L50 10L94 48Z", RED) + r(42, 62, 18, 28, WOOD) + r(22, 54, 14, 14, ICE) + r(66, 54, 13, 14, ICE),
    hand: p("M30 58L16 44Q10 36 17 33Q22 31 27 38L33 46V18Q33 11 39 11Q45 11 45 18V40V12Q45 5 51 5Q57 5 57 12V40V16Q57 9 63 9Q69 9 69 16V44V26Q69 20 74 20Q80 20 80 26V62Q80 92 54 92Q38 92 30 58Z", SKIN) + thin("M45 40V46M57 40V46M69 44V48"),
    heart: p("M50 88Q8 58 10 34Q12 14 30 14Q44 14 50 30Q56 14 70 14Q88 14 90 34Q92 58 50 88Z", RED),
    leaf: p("M14 86Q8 28 88 12Q88 82 28 74Z", LEAF) + p("M12 90Q36 54 72 28M36 60L32 42M50 46L47 30M38 58L58 60M52 44L72 46"),
    lion: c(50, 50, 42, ORANGE) + p("M50 8V20M20 20L28 28M80 20L72 28M8 50H18M92 50H82M20 80L28 72M80 80L72 72", "none") + c(29, 28, 8, TAN) + c(71, 28, 8, TAN) + c(50, 52, 28, SUN) + eye(40, 46, 4) + eye(60, 46, 4) + p("M44 56H56L50 63Z", DARK) + thin("M50 63V67M50 67Q44 74 38 69M50 67Q56 74 62 69"),
    lemon: p("M6 52Q12 46 18 44Q32 20 56 24Q76 28 82 46Q90 48 95 54Q90 60 82 62Q72 82 48 80Q26 78 18 60Q12 58 6 52Z", SUN) + p("M56 24Q60 8 80 12Q78 26 56 24Z", LEAF) + p("M30 44Q38 34 48 34", "none", ' stroke="#fff" stroke-width="5"'),
    moon: p("M62 8A43 43 0 1 0 90 66A36 36 0 0 1 62 8Z", SUN),
    mouse: p("M78 74Q98 74 92 50", "none", ' stroke="#e07a94" stroke-width="5"') + p("M8 68Q20 40 44 40Q82 40 82 80H22Q10 78 8 68Z", GREY) + c(38, 34, 15, GREY) + c(38, 34, 8, PINK) + eye(27, 58, 4) + c(9, 68, 5, PINK) + thin("M20 68L8 56M20 72L8 82") + p("M34 80V86M66 80V86", "none", ' stroke-width="5"'),
    mushroom: p("M38 52H62Q60 74 68 88H32Q40 74 38 52Z", WHITE) + p("M8 54Q10 12 50 12Q90 12 92 54Q50 64 8 54Z", RED) + c(32, 36, 8, WHITE) + c(58, 26, 7, WHITE) + c(73, 44, 7, WHITE),
    nest: e(35, 42, 12, 16, SKY) + e(52, 38, 12, 16, SKY) + e(68, 42, 12, 16, SKY) + p("M6 48Q50 62 94 48Q92 86 50 88Q8 86 6 48Z", WOOD) + p("M14 60L44 68M30 78L62 64M56 80L86 60M18 72L34 60M66 74L80 72M42 82L52 72", "none"),
    nose: p("M54 6Q48 32 32 54Q18 72 32 80Q40 84 46 78Q56 92 68 80Q86 82 82 64Q76 50 74 6", SKIN) + p("M36 72Q42 66 46 74M62 78Q66 70 72 74", "none"),
    pig: p("M22 36L16 12L40 22ZM78 36L84 12L60 22Z", "#f58ca6") + c(50, 54, 37, PINK) + eye(35, 44, 4) + eye(65, 44, 4) + e(50, 62, 16, 12, "#f58ca6") + e(44, 62, 3, 5, INK) + e(56, 62, 3, 5, INK) + thin("M40 80Q50 86 60 80"),
    pizza: p("M8 24Q50 2 92 24L50 94Z", SUN) + p("M8 24Q50 2 92 24L87 34Q50 14 13 34Z", WOOD) + c(38, 42, 8, RED) + c(62, 44, 8, RED) + c(50, 66, 7, RED),
    ring: c(50, 62, 30, SUN) + c(50, 62, 20, WHITE) + p("M34 14H66L76 26L50 46L24 26Z", SKY) + p("M24 26H76M40 26L50 46L60 26L50 14Z", "none", ' stroke-width="2.5"'),
    robot: p("M50 16V6", "none") + c(50, 6, 4, RED) + r(26, 16, 48, 32, GREY, 6) + c(39, 30, 6, SUN) + c(61, 30, 6, SUN) + p("M38 41H62") + r(30, 52, 40, 28, SKY, 4) + r(12, 54, 12, 22, GREY, 5) + r(76, 54, 12, 22, GREY, 5) + r(34, 80, 11, 14, GREY) + r(55, 80, 11, 14, GREY) + c(42, 66, 4, RED) + c(56, 66, 4, SUN),
    sun: p("M50 3L57 20L72 9L73 27L91 23L83 39L98 48L83 57L91 74L73 71L72 89L57 79L50 97L43 79L28 89L27 71L9 74L17 57L2 48L17 39L9 23L27 27L28 9L43 20Z", ORANGE) + c(50, 49, 27, SUN) + eye(41, 45, 3.5) + eye(59, 45, 3.5) + thin("M39 56Q50 67 61 56"),
    sock: p("M34 8H68V50Q68 58 62 63L38 86Q26 94 16 84Q8 72 20 62L34 50Z", RED) + p("M34 8H68V22H34Z", WHITE) + p("M36 48L34 50L20 62Q8 72 16 84Q22 90 30 88Q34 70 22 61Z", WHITE) + p("M34 32H68M34 42H68", "none", ' stroke="#fff" stroke-width="4"'),
    tent: p("M50 14L94 84H6Z", GREEN) + p("M50 14L64 84H36Z", INK) + p("M50 14L36 84L24 84Z", LEAF) + p("M50 14V5M2 84H98"),
    turtle: p("M70 60Q74 44 86 44Q98 46 94 58Q90 68 70 70Z", LEAF) + eye(87, 53, 3.5) + p("M18 66L8 76M22 66H36V82H22ZM56 66H70V82H56Z", LEAF) + p("M10 66Q14 24 44 24Q72 24 78 66Z", GREEN) + p("M10 66H78M30 66L36 46H54L60 66M36 46L28 30M54 46L62 32", "none"),
    table: p("M18 44H27V88H18ZM73 44H82V88H73Z", WOOD) + r(5, 32, 90, 13, WOOD),
    window: r(12, 8, 76, 78, WOOD) + r(20, 16, 27, 28, SKY) + r(53, 16, 27, 28, SKY) + r(20, 50, 27, 28, SKY) + r(53, 50, 27, 28, SKY) + r(6, 84, 88, 9, WOOD),
    worm: p("M10 80Q22 50 36 70Q50 92 60 66Q66 40 80 30", "none", ' stroke-width="23"') + p("M10 80Q22 50 36 70Q50 92 60 66Q66 40 80 30", "none", ' stroke="#f58ca6" stroke-width="16"') + eye(76, 28, 3) + eye(85, 31, 3) + thin("M76 38Q80 41 84 38"),
    apple: p("M50 32Q34 20 20 32Q6 48 20 74Q32 96 50 86Q68 96 80 74Q94 48 80 32Q66 20 50 32Z", RED) + p("M50 32Q48 18 54 8") + p("M54 20Q62 6 80 10Q76 26 54 20Z", LEAF),
    egg: p("M50 8Q80 24 80 60Q78 92 50 92Q22 92 20 60Q20 24 50 8Z", "#fff6e3") + p("M34 40Q38 28 46 24", "none", ' stroke="#f0dcb8" stroke-width="5"'),
    igloo: p("M6 82Q8 24 48 24Q86 24 90 82Z", ICE) + p("M14 54H82M8 70H30M24 36H72M34 36V54M62 36V54M22 54V70M78 54V70M48 24V36", "none", ' stroke-width="2.5"') + p("M30 82V66Q32 48 48 48Q64 48 66 66V82Z", SKY) + p("M38 82V68Q40 57 48 57Q56 57 58 68V82Z", INK),
    octopus: p("M24 56Q8 60 12 80M36 62Q24 74 30 90M64 62Q76 74 70 90M76 56Q92 60 88 80M50 64V92", "none", ' stroke-width="13"') + p("M24 56Q8 60 12 80M36 62Q24 74 30 90M64 62Q76 74 70 90M76 56Q92 60 88 80M50 64V92", "none", ' stroke="#8f6fd1" stroke-width="7"') + p("M20 42Q20 8 50 8Q80 8 80 42Q80 68 50 68Q20 68 20 42Z", PURPLE) + c(39, 38, 7, WHITE) + c(61, 38, 7, WHITE) + eye(40, 39, 3.5) + eye(60, 39, 3.5) + thin("M42 53Q50 60 58 53"),
    umbrella: p("M50 46V82Q50 92 60 92Q69 92 69 82", "none", ' stroke-width="5"') + p("M6 52Q10 12 50 12Q90 12 94 52Q86 44 78 52Q70 44 64 52Q56 44 50 52Q44 44 36 52Q28 44 22 52Q14 44 6 52Z", RED) + p("M36 52Q36 26 50 12Q64 26 64 52Q56 44 50 52Q44 44 36 52Z", SUN) + p("M50 12V5"),
    /* ---- only for counting ---- */
    star: p("M50 6L63 36L95 39L71 61L78 93L50 76L22 93L29 61L5 39L37 36Z", SUN),
    mitten: p("M30 70V34Q32 8 54 8Q76 8 76 36V70Z", RED) + p("M32 62Q8 56 12 38Q18 26 32 44Z", RED) + r(26, 68, 54, 20, WHITE, 6),
    snowball: c(50, 52, 38, "#d6ebfb") + p("M26 40Q34 26 48 24", "none", ' stroke="#fff" stroke-width="7"') + p("M74 62Q68 76 54 80", "none", ' stroke="#a9cdea" stroke-width="5"')
  };

  const G = (inner, x) => `<g stroke="${INK}" stroke-width="${x ? 5.5 : 4}" stroke-linejoin="round" stroke-linecap="round"${x || ""}>${inner}</g>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[x]));
  const svg = (w, h, inner, o) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${Math.round(w * o.h / h)}" height="${o.h}" ${o.say ? `role="img" aria-label="${esc(o.say)}"` : 'aria-hidden="true"'}>${inner}</svg>`;

  SD.PicArt = {
    names: Object.keys(ART),
    draw: (name, o) => svg(100, 100, G(ART[name]), Object.assign({ h: 130 }, o)),
    group(name, n, o) {
      o = Object.assign({ h: 0, gone: 0, cols: 5, rows: 0 }, o);
      const cols = o.wide || Math.min(o.cols, n), rows = Math.max(o.rows, Math.ceil(n / o.cols)), S = 62, W = cols * S, H = rows * S;
      let s = "";
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / o.cols), inRow = Math.min(o.cols, n - row * o.cols), x = (W - inRow * S) / 2 + (i % o.cols) * S + 2, y = (H - Math.ceil(n / o.cols) * S) / 2 + row * S + 2, gone = i >= n - o.gone;
        s += G(ART[name], ` transform="translate(${x} ${y}) scale(.58)"${gone ? ' opacity=".35"' : ""}`);
        if (gone) s += `<path d="M${x + 7} ${y + 7}l44 44M${x + 51} ${y + 7}l-44 44" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`;
      }
      return svg(W, H, s, { h: o.h || rows * 66, say: o.say });
    },
    glyph: (t, o) => svg(t.length > 1 ? 110 : 90, 100, `<text x="50%" y="76" font-size="90" font-weight="700" fill="${INK}" text-anchor="middle" font-family="Andika, Century Gothic, Trebuchet MS, sans-serif">${esc(t)}</text>`, Object.assign({ h: 120 }, o))
  };
})(window.SD);
