/* Snow Day core: Universal Grade 2–5 Math Whiteboard scratchpad (offscreen background layer, animation layer, and student ink layer). */
(function (SD) {
  "use strict";
  const U = SD.U || {};
  const $ = U.$ || ((id) => (typeof document !== "undefined" ? document.getElementById(id) : null));

  const COLORS = [
    { id: "navy", label: "Navy", hex: "#1d2b4f" },
    { id: "red", label: "Red", hex: "#d93a48" },
    { id: "green", label: "Green", hex: "#217a49" }
  ];

  let curQ = null;
  let curMode = null; // "card" | "world" | null
  let parsed = null;
  let isOpenState = false;
  let prevPaused = null;
  let bannerHiddenByBoard = false;

  let tool = "pen"; // "pen" | "eraser" | "type"
  let penColor = COLORS[0].hex;
  let strokes = []; // [{ erase:bool, color:string, width:number, pts:[[x,y], ...], text?:string, size?:px }]
  let activeStroke = null;
  let activePtrId = null;

  let domReady = false;
  let bgCanvas = null;
  let animCanvas = null;
  let inkCanvas = null;
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;

  // Partial-product / division animation state
  let animToken = 0;
  let animTimer = null;
  let animProblem = null; // { kind:"vertical"|"division", a, b, op, extraRows, renderState }
  let animActive = false;

  function ensureFallbackStyles() {
    if (typeof document === "undefined" || !document.head || document.getElementById("sdWhiteboardFallback")) return;
    const st = document.createElement("style");
    st.id = "sdWhiteboardFallback";
    st.textContent = [
      ":where(#mathBoard){position:fixed;z-index:44;display:flex;flex-direction:column;background:#ffffff;border:4px solid #1d2b4f;border-radius:24px;box-shadow:0 8px 0 #1d2b4f,0 18px 34px rgba(22,40,92,.28);overflow:hidden}",
      ":where(#mathBoard[hidden]){display:none}",
      ":where(.mb-tools){display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;background:#eef6ff;border-bottom:3px solid #1d2b4f;flex:none}",
      ":where(.mb-title){font-weight:800;font-size:15px;color:#1d2b4f;margin-right:auto;white-space:nowrap}",
      ":where(.mb-swatch){width:34px;height:34px;border-radius:50%;border:3px solid #1d2b4f;padding:0;cursor:pointer}",
      ":where(.mb-swatch[aria-pressed='true']){outline:3px solid #ffcf4a;outline-offset:2px;transform:scale(1.08)}",
      ":where(.mb-btn){min-height:36px;padding:0 12px;border-radius:999px;border:3px solid #1d2b4f;background:#ffffff;color:#1d2b4f;font-weight:700;font-size:15px;cursor:pointer}",
      ":where(.mb-btn[aria-pressed='true']){background:#ffcf4a}",
      ":where(.mb-btn.done){background:#2f8a57;color:#ffffff}",
      ":where(.mb-canvas-wrap){position:relative;flex:1 1 auto;min-height:0;width:100%}",
      ":where(#mbCanvas){display:block;width:100%;height:100%;touch-action:none;cursor:crosshair}"
    ].join("\n");
    document.head.appendChild(st);
  }

  /* ---------- HTML cleaning & binary / word-problem math expression parser ---------- */
  function cleanHtml(html) {
    if (!html) return "";
    let s = String(html);
    // Drop inline SVGs (number lines, ten frames, shapes) so tick labels aren't mistaken for equations
    s = s.replace(/<svg[\s\S]*?<\/svg>/gi, " ");
    // Preserve stacked SD.Vis fractions as a/b before stripping tags
    s = s.replace(/<span[^>]*flex-direction:column[^>]*>\s*<span[^>]*>([^<]+)<\/span>\s*<span[^>]*border-top[^>]*><\/span>\s*<span[^>]*>([^<]+)<\/span>\s*<\/span>/gi, " $1/$2 ");
    // one digit in a colour of its own is still part of its number: 98<span>4</span>, <span>6</span>.135
    s = s.replace(/([\d.,])<span[^>]*>(?=[\d.])/g, "$1").replace(/(\d)<\/span>(?=[\d.,])/g, "$1");
    s = s.replace(/<\/(?:span|div|p|td|th|li|br)[^>]*>/gi, " ");
    s = s.replace(/<[^>]+>/g, " ");
    s = s
      .replace(/&minus;|&#8722;|&ndash;/gi, "−")
      .replace(/&times;|&#215;/gi, "×")
      .replace(/&divide;|&#247;/gi, "÷")
      .replace(/&nbsp;/gi, " ")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&amp;/gi, "&");
    return s.replace(/\s+/g, " ").trim();
  }

  function normOp(op) {
    if (!op) return "+";
    const c = String(op).trim().toLowerCase();
    if (c === "-" || c === "−" || c === "minus") return "−";
    if (c === "*" || c === "×" || c === "x" || c === "times" || c === "multiplied by") return "×";
    if (c === "/" || c === "÷" || c === "divided by") return "÷";
    return "+";
  }

  function cleanOperand(raw) {
    return String(raw || "").replace(/\$\s+/, "$").replace(/\s+/g, "").trim();
  }

  function makeParsedBinary(aRaw, opRaw, bRaw) {
    const a = cleanOperand(aRaw);
    const b = cleanOperand(bRaw);
    const op = normOp(opRaw);
    const label = `${a} ${op} ${b}`;
    if (a.includes("/") || b.includes("/")) {
      return { kind: "fraction", a, b, op, text: label };
    }
    if (op === "÷") {
      return { kind: "division", dividend: a, divisor: b, op: "÷", text: label };
    }
    return { kind: "vertical", a, b, op, text: label };
  }

  /* A number: 3/4, 1,240, $3.50. An operation: a sign, a hyphen or slash between numbers, or the word. */
  const NUM = "(?:\\$\\s*)?(?:\\d+\\s*/\\s*\\d+|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
  const OP = /[+−×*÷]|-(?=\s*\d)|\s\/\s(?=\d)|x(?=\s\d)|\b(?:plus|minus|times|multiplied\s+by|divided\s+by)\b/gi;
  /* What must stand before a hyphen, slash or x to make it an operation. Checked by hand: a lookbehind in the pattern is a
     syntax error on iPads before iOS 16.4, and then no question opens at all. */
  const BEFORE = { "-": /\d\s*$/, "/": /\d$/, x: /\d\s$/ };
  const countNum = (text) => (text.match(new RegExp(NUM, "gi")) || []).length;
  /** Every operation in a text: [{ at, op }]. */
  function findOps(text) {
    const found = [];
    let m; OP.lastIndex = 0;
    while ((m = OP.exec(text))) {
      const need = BEFORE[m[0].trim().toLowerCase()];
      if (need && !need.test(text.slice(0, m.index))) OP.lastIndex = m.index + 1;
      else found.push({ at: m.index, op: m[0] });
    }
    return found;
  }

  /** The set-up in a text that holds exactly one operation on exactly two numbers; null for anything else. */
  function extractBinary(text) {
    const ops = findOps(text);
    if (ops.length !== 1 || countNum(text) !== 2) return null;
    const { at, op } = ops[0];
    const a = new RegExp(`(${NUM})\\s*$`, "i").exec(text.slice(0, at)), b = new RegExp(`^\\s*(${NUM})`, "i").exec(text.slice(at + op.length));
    return a && b ? makeParsedBinary(a[1], op, b[1]) : null;
  }

  /** The number an answer choice stands for ("1,240", "$3.50", "3/4", "1 1/2", "24 cm"), or NaN. */
  function numOf(raw) {
    const s = cleanHtml(raw).replace(/,(?=\d{3})/g, "");
    let m = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) return (+m[1] || 0) + m[2] / m[3];
    m = /^\$?\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:¢|[a-z]+(?: [a-z]+)*)?$/i.exec(s);
    return m ? parseFloat(m[1]) : NaN;
  }

  /** True only when working the set-up out gives the question's own right answer. */
  function leadsToAnswer(p, q) {
    const right = (q.answers || []).find((a) => a.correct);
    if (!p || !right) return false;
    const said = cleanHtml(right.text != null && right.text !== "" ? right.text : right.html);
    const a = numOf(p.kind === "division" ? p.dividend : p.a), b = numOf(p.kind === "division" ? p.divisor : p.b);
    if (!Number.isFinite(a) || !Number.isFinite(b) || (p.op === "÷" && !b) || (p.op === "−" && a < b)) return false;
    const rem = /^(\d+)\s*(?:R|remainder)\s*(\d+)$/i.exec(said);
    if (rem) return p.op === "÷" && Math.floor(a / b) === +rem[1] && a % b === +rem[2];
    const want = numOf(said), got = p.op === "+" ? a + b : p.op === "−" ? a - b : p.op === "×" ? a * b : a / b;
    return Number.isFinite(want) && Math.abs(got - want) < 1e-6;
  }

  /**
   * What the board draws for a question: a sum in columns, long division, or just the question's words.
   * Only the body and title are read (the read-aloud text spells out multi-step problems in a way that looks like one
   * step), and a set-up is used only if it gives the right answer. Anything else shows the plain question.
   */
  function parseVerticalMath(q) {
    if (!q) return { kind: "prompt", text: "Math Scratchpad" };
    const title = cleanHtml(q.title), body = cleanHtml(q.body);
    // two steps, or a question about the numbers and not their exact result: only its words
    const plain = [title, body].some((t) => findOps(t).length > 1) || /\b(?:estimat\w*|round\w*|nearest|about|almost|clos\w+|compar\w+)\b/i.test(title + " " + body);
    const p = !plain && [extractBinary(body), extractBinary(title)].find((x) => leadsToAnswer(x, q));
    if (p) return p;
    const squash = (t) => t.toLowerCase().replace(/[\s?=_]+/g, ""), words = (t) => t.toLowerCase().match(/[a-z0-9.]*[a-z0-9]/g) || [], known = words(title);
    const more = squash(title).includes(squash(body)) || words(body).every((w) => known.includes(w)) ? "" : body;     // a body that only repeats the title is left out
    return { kind: "prompt", text: [title, more].filter(Boolean).join("  ") || "Math Scratchpad" };
  }

  /* ---------- Digit / column alignment & background drawing ---------- */
  function splitDecimal(numStr) {
    const clean = String(numStr).trim().replace(/[$,]/g, "");
    const dot = clean.indexOf(".");
    if (dot < 0) return { intPart: clean, fracPart: "", hasDot: false };
    return { intPart: clean.slice(0, dot), fracPart: clean.slice(dot + 1), hasDot: true };
  }

  function ensureOffscreen(w, h, scale) {
    if (typeof document === "undefined") return;
    if (!bgCanvas) bgCanvas = document.createElement("canvas");
    if (!animCanvas) animCanvas = document.createElement("canvas");
    if (!inkCanvas) inkCanvas = document.createElement("canvas");
    const pw = Math.max(1, Math.round(w * scale));
    const ph = Math.max(1, Math.round(h * scale));
    [bgCanvas, animCanvas, inkCanvas].forEach((c) => {
      if (c.width !== pw || c.height !== ph) {
        c.width = pw;
        c.height = ph;
      }
    });
  }

  function drawDotGrid(g, w, h) {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);

    const step = 24;
    g.fillStyle = "rgba(116, 174, 232, 0.45)";
    for (let y = step; y < h - 8; y += step) {
      for (let x = step; x < w - 8; x += step) {
        g.beginPath();
        g.arc(x, y, 1.35, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  function drawLinedGrid(g, w, h, topY) {
    const startY = Math.max(48, Math.round(topY || 56)) + 24;
    const rowStep = 28;
    const colStep = 28;
    g.save();
    g.strokeStyle = "rgba(116, 174, 232, 0.24)";
    g.lineWidth = 1;
    for (let x = colStep; x < w - 12; x += colStep) {
      g.beginPath();
      g.moveTo(x, startY - 18);
      g.lineTo(x, h - 10);
      g.stroke();
    }
    g.strokeStyle = "rgba(92, 160, 224, 0.42)";
    g.lineWidth = 1.25;
    for (let y = startY; y < h - 10; y += rowStep) {
      g.beginPath();
      g.moveTo(14, y);
      g.lineTo(w - 14, y);
      g.stroke();
    }
    g.restore();
  }

  function getVerticalLayout(w, h, p, extraRows) {
    // + and − line up on the decimal point; × lines up on the last digit, so there the point is just one more character
    const split = (n) => (p.op === "×" ? { intPart: String(n).replace(/[$,]/g, ""), fracPart: "", hasDot: false } : splitDecimal(n));
    const sa = split(p.a);
    const sb = split(p.b);
    const anyDot = sa.hasDot || sb.hasDot;
    const maxFrac = anyDot ? Math.max(sa.fracPart.length, sb.fracPart.length) : 0;
    const prodLen = p.op === "×" && !anyDot
      ? sa.intPart.length + sb.intPart.length
      : 0;      // the most digits the answer can have, never how many it does have
    const sumLen = p.op === "+" && !anyDot
      ? Math.max(sa.intPart.length, sb.intPart.length) + 1
      : 0;
    const maxInt = Math.max(sa.intPart.length, sb.intPart.length, prodLen, sumLen);
    const totalCols = maxInt + (anyDot ? 1 + maxFrac : 0);

    const extra = Math.max(0, extraRows || 0);
    let fs = Math.max(26, Math.min(44, Math.floor(h * 0.16)));
    let topBaseline = Math.max(58, Math.round(h * 0.27));
    if (extra > 0) {
      const totalRows = 2.4 + extra;
      const avail = Math.max(120, h - 38);
      const maxRowStep = avail / totalRows;
      fs = Math.max(16, Math.min(34, Math.floor(maxRowStep * 0.82)));
      topBaseline = Math.max(36, Math.round(32 + fs * 0.88));
    }
    const rowStep = Math.round(fs * 1.16);
    const botBaseline = topBaseline + rowStep;
    const barY = botBaseline + Math.round(fs * 0.24);
    const colW = Math.round(fs * 0.68);
    const opGap = Math.round(colW * 1.15);
    const blockW = opGap + totalCols * colW;
    const shiftLeft = extra > 0 ? Math.min(44, Math.round(w * 0.08)) : 0;
    const leftX = Math.max(20, Math.round((w - blockW) / 2) - shiftLeft);
    const opX = leftX + Math.round(opGap * 0.35);
    const digitsStartX = leftX + opGap;
    const dotCol = maxInt;

    return {
      sa, sb, anyDot, maxFrac, maxInt, totalCols,
      fs, rowStep, topBaseline, botBaseline, barY,
      colW, opGap, blockW, leftX, opX, digitsStartX, dotCol
    };
  }

  function drawVerticalProblem(g, w, h, p, extraRows) {
    const L = getVerticalLayout(w, h, p, extraRows);

    // Faint vertical place-value column guides for neat alignment & carry headroom
    g.save();
    g.strokeStyle = "rgba(116, 174, 232, 0.28)";
    g.lineWidth = 1;
    g.setLineDash([4, 4]);
    for (let c = 0; c <= L.totalCols; c++) {
      const gx = L.digitsStartX + c * L.colW;
      g.beginPath();
      g.moveTo(gx, 14);
      g.lineTo(gx, h - 12);
      g.stroke();
    }
    g.restore();

    // Subtle helper hint in top-left corner
    g.fillStyle = "#6c7fa3";
    g.font = '700 13px "Andika", "Trebuchet MS", sans-serif';
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText(extraRows ? "Guided Partial Products" : p.op === "×" ? "Scratchpad" : "Scratchpad · Line up places", 14, 10);

    g.fillStyle = "#1d2b4f";
    g.font = `700 ${L.fs}px "Andika", "SFMono-Regular", Consolas, monospace`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";

    const drawNum = (sp, y) => {
      for (let i = 0; i < sp.intPart.length; i++) {
        const ch = sp.intPart[sp.intPart.length - 1 - i];
        const col = L.dotCol - 1 - i;
        g.fillText(ch, L.digitsStartX + (col + 0.5) * L.colW, y);
      }
      if (sp.hasDot) {
        g.fillText(".", L.digitsStartX + (L.dotCol + 0.5) * L.colW, y);
        for (let i = 0; i < sp.fracPart.length; i++) {
          const col = L.dotCol + 1 + i;
          g.fillText(sp.fracPart[i], L.digitsStartX + (col + 0.5) * L.colW, y);
        }
      }
    };

    drawNum(L.sa, L.topBaseline);
    drawNum(L.sb, L.botBaseline);

    // Operator to the left of the bottom number
    g.fillStyle = "#d93a48";
    g.fillText(p.op, L.opX, L.botBaseline);

    // Solid dark navy equals bar
    g.strokeStyle = "#1d2b4f";
    g.lineWidth = 3.5;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(L.leftX - 4, L.barY);
    g.lineTo(L.digitsStartX + L.totalCols * L.colW + 8, L.barY);
    g.stroke();
  }

  function getDivisionLayout(w, h, p, compact) {
    const divisor = String(p.divisor).replace(/,/g, "");
    const dividend = String(p.dividend).replace(/,/g, "");
    const fs = compact
      ? Math.max(18, Math.min(30, Math.floor(h * 0.115)))
      : Math.max(26, Math.min(42, Math.floor(h * 0.155)));
    const charW = Math.round(fs * 0.64);
    const divW = Math.max(charW, divisor.length * charW);
    const endW = Math.max(charW, dividend.length * charW);
    const padX = Math.max(16, Math.round(fs * 0.45));
    const totalW = divW + padX + endW + 44;
    const startX = Math.max(24, Math.round((w - totalW) / 2));
    const topBarY = compact ? Math.max(44, Math.round(fs * 1.9)) : Math.max(58, Math.round(h * 0.27));
    const numBaseline = topBarY + Math.round(fs * 0.96);
    const bracketX = startX + divW + Math.round(padX * 0.55);
    const dividendX = bracketX + Math.round(padX * 0.45);
    return { divisor, dividend, fs, charW, divW, endW, padX, startX, topBarY, numBaseline, bracketX, dividendX };
  }

  function drawDivisionProblem(g, w, h, p, compact) {
    const D = getDivisionLayout(w, h, p, compact);
    g.fillStyle = "#6c7fa3";
    g.font = '700 13px "Andika", "Trebuchet MS", sans-serif';
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText(compact ? "Guided Division" : "Long Division Scratchpad", 14, 10);

    g.font = `700 ${D.fs}px "Andika", "SFMono-Regular", Consolas, monospace`;
    g.fillStyle = "#1d2b4f";
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillText(D.divisor, D.startX, D.numBaseline);
    for (let i = 0; i < D.dividend.length; i++) {
      g.textAlign = "center";
      g.fillText(D.dividend[i], D.dividendX + (i + 0.5) * D.charW, D.numBaseline);
    }

    // Long-division curved bracket + top vinculum bar
    g.strokeStyle = "#1d2b4f";
    g.lineWidth = 3.5;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(D.bracketX - 3, D.numBaseline + 6);
    g.quadraticCurveTo(D.bracketX + 8, (D.topBarY + D.numBaseline) * 0.5, D.bracketX + 2, D.topBarY);
    g.lineTo(D.dividendX + D.endW + 22, D.topBarY);
    g.stroke();
  }

  function drawPromptHeader(g, w, h, text) {
    const pad = 16;
    const fs = Math.max(17, Math.min(24, Math.round(h * 0.09)));
    g.font = `700 ${fs}px "Andika", "Trebuchet MS", sans-serif`;

    // Word-wrap up to 2 lines cleanly
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const maxW = Math.max(120, w - pad * 2);
    const lines = [];
    let cur = "";
    words.forEach((word) => {
      const cand = cur ? cur + " " + word : word;
      if (g.measureText(cand).width <= maxW || !cur) cur = cand;
      else { lines.push(cur); cur = word; }
    });
    if (cur) lines.push(cur);
    const show = lines.slice(0, 2);
    if (lines.length > 2) show[1] = show[1].replace(/\s*\S*$/, "") + "…";

    const barH = Math.max(42, show.length * (fs * 1.26) + 12);
    g.fillStyle = "rgba(223, 241, 255, 0.88)";
    g.fillRect(0, 0, w, barH);
    g.strokeStyle = "#8ecdf5";
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(0, barH);
    g.lineTo(w, barH);
    g.stroke();

    g.fillStyle = "#1d2b4f";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const startY = show.length === 1 ? barH / 2 : barH / 2 - fs * 0.62;
    show.forEach((ln, idx) => g.fillText(ln, w / 2, startY + idx * fs * 1.24));

    drawLinedGrid(g, w, h, barH);
  }

  function renderBackground() {
    if (!bgCanvas || !viewW || !viewH) return;
    const g = bgCanvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDotGrid(g, viewW, viewH);

    const p = animProblem || parsed || parseVerticalMath(curQ);
    if (p.kind === "vertical") drawVerticalProblem(g, viewW, viewH, p, animProblem ? animProblem.extraRows : 0);
    else if (p.kind === "division") drawDivisionProblem(g, viewW, viewH, p, !!animProblem);
    else drawPromptHeader(g, viewW, viewH, p.text);
  }

  function renderAnimLayer() {
    if (!animCanvas || !viewW || !viewH) return;
    const g = animCanvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, viewW, viewH);
    if (!animProblem || !animProblem.renderState) return;

    const st = animProblem.renderState;
    if (animProblem.kind === "vertical") {
      const L = getVerticalLayout(viewW, viewH, animProblem, animProblem.extraRows || 0);
      // Highlight active digits in top (ai) and bottom (bi) factors
      if (st.hiA != null) {
        const col = L.dotCol - 1 - st.hiA;
        const hx = L.digitsStartX + col * L.colW + 2;
        const hy = L.topBaseline - L.fs * 0.86;
        g.fillStyle = "rgba(255, 207, 74, 0.55)";
        g.strokeStyle = "#d99b26";
        g.lineWidth = 2;
        g.fillRect(hx, hy, L.colW - 4, L.fs * 1.04);
        g.strokeRect(hx, hy, L.colW - 4, L.fs * 1.04);
      }
      if (st.hiB != null) {
        const col = L.dotCol - 1 - st.hiB;
        const hx = L.digitsStartX + col * L.colW + 2;
        const hy = L.botBaseline - L.fs * 0.86;
        g.fillStyle = "rgba(74, 163, 255, 0.36)";
        g.strokeStyle = "#2b7de9";
        g.lineWidth = 2;
        g.fillRect(hx, hy, L.colW - 4, L.fs * 1.04);
        g.strokeRect(hx, hy, L.colW - 4, L.fs * 1.04);
      }

      // Draw partial products right-aligned in place-value columns
      g.font = `700 ${L.fs}px "Andika", "SFMono-Regular", Consolas, monospace`;
      g.textBaseline = "alphabetic";
      const rows = st.rows || [];
      let curY = L.barY + Math.round(L.fs * 1.04);
      rows.forEach((row, idx) => {
        const s = String(row.val);
        const isLast = idx === rows.length - 1;
        g.fillStyle = row.isFinal ? "#217a49" : (isLast && !st.finalVal ? "#d93a48" : "#1d2b4f");
        g.textAlign = "center";
        for (let i = 0; i < s.length; i++) {
          const ch = s[s.length - 1 - i];
          const col = L.dotCol - 1 - i;
          g.fillText(ch, L.digitsStartX + (col + 0.5) * L.colW, curY);
        }
        if (row.note) {
          g.save();
          g.font = `700 ${Math.max(12, Math.round(L.fs * 0.52))}px "Andika", "Trebuchet MS", sans-serif`;
          g.fillStyle = "#4d6796";
          g.textAlign = "left";
          g.fillText(row.note, L.digitsStartX + L.totalCols * L.colW + 14, curY - Math.round(L.fs * 0.12));
          g.restore();
        }
        curY += L.rowStep;
      });

      if (st.showSumBar && st.finalVal != null) {
        const sumBarY = curY - Math.round(L.rowStep * 0.72);
        g.fillStyle = "#217a49";
        g.textAlign = "center";
        g.fillText("+", L.opX, curY - L.rowStep);
        g.strokeStyle = "#1d2b4f";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(L.leftX - 4, sumBarY);
        g.lineTo(L.digitsStartX + L.totalCols * L.colW + 8, sumBarY);
        g.stroke();

        const fsStr = String(st.finalVal);
        const ansY = sumBarY + Math.round(L.fs * 1.04);
        g.fillStyle = "#217a49";
        for (let i = 0; i < fsStr.length; i++) {
          const ch = fsStr[fsStr.length - 1 - i];
          const col = L.dotCol - 1 - i;
          g.fillText(ch, L.digitsStartX + (col + 0.5) * L.colW, ansY);
        }
      }
    } else if (animProblem.kind === "division") {
      const D = getDivisionLayout(viewW, viewH, animProblem, true);
      const qTopY = D.topBarY - Math.round(D.fs * 0.24);
      g.font = `700 ${D.fs}px "Andika", "SFMono-Regular", Consolas, monospace`;
      g.textBaseline = "alphabetic";
      g.textAlign = "center";

      if (st.quotientChars) {
        g.fillStyle = "#217a49";
        st.quotientChars.forEach((qc) => {
          g.fillText(qc.ch, D.dividendX + (qc.col + 0.5) * D.charW, qTopY);
        });
      }
      if (st.remText) {
        g.fillStyle = "#d93a48";
        g.textAlign = "left";
        g.fillText(st.remText, D.dividendX + D.dividend.length * D.charW + 10, qTopY);
      }
      if (st.steps && st.steps.length) {
        let y = D.numBaseline + Math.round(D.fs * 1.02);
        const stepH = Math.round(D.fs * 1.02);
        st.steps.forEach((ds) => {
          g.textAlign = "right";
          const rightEdge = D.dividendX + (ds.col + 1) * D.charW;
          g.fillStyle = "#d93a48";
          g.fillText("−" + ds.sub, rightEdge, y);
          g.strokeStyle = "#1d2b4f";
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(D.dividendX - 4, y + 5);
          g.lineTo(rightEdge + 6, y + 5);
          g.stroke();
          y += stepH;
          g.fillStyle = "#1d2b4f";
          g.fillText(ds.remStr, rightEdge + (ds.brought ? D.charW : 0), y);
          y += stepH;
        });
      }
      if (st.factNote) {
        g.font = `700 ${Math.max(14, Math.round(D.fs * 0.62))}px "Andika", "Trebuchet MS", sans-serif`;
        g.fillStyle = "#217a49";
        g.textAlign = "center";
        g.fillText(st.factNote, viewW / 2, Math.min(viewH - 18, D.numBaseline + Math.round(D.fs * 1.65)));
      }
    }
  }

  const typeFont = (px) => `700 ${px}px "Andika", "Trebuchet MS", sans-serif`;

  /** Where the drawn problem sits, and how big it is, so the child's work can move with it when the board changes size. */
  function anchor() {
    const p = animProblem || parsed || parseVerticalMath(curQ);
    if (p.kind === "vertical") { const L = getVerticalLayout(viewW, viewH, p, 0); return [L.digitsStartX, L.topBaseline, L.fs]; }
    if (p.kind === "division") { const D = getDivisionLayout(viewW, viewH, p, false); return [D.dividendX, D.numBaseline, D.fs]; }
    return [0, 0, Math.min(viewW / 900, viewH / 240)];
  }

  function drawStrokeOn(g, s) {
    if (!s || !s.pts || !s.pts.length) return;
    g.save();
    if (s.text) {
      g.font = typeFont(s.size); g.fillStyle = s.color; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText(s.text, s.pts[0][0], s.pts[0][1]);
      g.restore();
      return;
    }
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = s.width;
    if (s.erase) {
      g.globalCompositeOperation = "destination-out";
      g.strokeStyle = "rgba(0,0,0,1)";
      g.fillStyle = "rgba(0,0,0,1)";
    } else {
      g.globalCompositeOperation = "source-over";
      g.strokeStyle = s.color;
      g.fillStyle = s.color;
    }
    const pts = s.pts;
    if (pts.length === 1) {
      g.beginPath();
      g.arc(pts[0][0], pts[0][1], s.width * 0.5, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
        g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      g.lineTo(last[0], last[1]);
      g.stroke();
    }
    g.restore();
  }

  function renderInk() {
    if (!inkCanvas || !viewW || !viewH) return;
    const g = inkCanvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, viewW, viewH);
    strokes.forEach((s) => drawStrokeOn(g, s));
  }

  function composite() {
    const cv = $("mbCanvas");
    if (!cv || !bgCanvas || !inkCanvas || !viewW || !viewH) return;
    const g = cv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(bgCanvas, 0, 0);
    if (animCanvas) g.drawImage(animCanvas, 0, 0);
    g.drawImage(inkCanvas, 0, 0);
  }

  function resizeCanvases(force) {
    const cv = $("mbCanvas");
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const w = Math.max(240, Math.round(r.width || 640));
    const h = Math.max(60, Math.round(r.height || 240));
    const nextDpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
    if (!force && w === viewW && h === viewH && nextDpr === dpr && cv.width === Math.round(w * nextDpr)) return;
    const was = (strokes.length || typer) && viewW ? anchor() : null;
    viewW = w;
    viewH = h;
    dpr = nextDpr;
    const open = typer && { text: typer.el.value, had: document.activeElement === typer.el };
    if (typer) { typer.el.value = ""; endTyping(); }
    if (was) {
      const now = anchor(), k = now[2] / was[2];
      strokes.forEach((st) => {
        st.pts = st.pts.map((q) => [now[0] + (q[0] - was[0]) * k, now[1] + (q[1] - was[1]) * k]);
        if (st.size) st.size *= k;
      });
      if (open && spot) spot = [now[0] + (spot[0] - was[0]) * k, now[1] + (spot[1] - was[1]) * k];
    }
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ensureOffscreen(w, h, dpr);
    renderBackground();
    renderAnimLayer();
    renderInk();
    composite();
    if (open) {
      const f = document.activeElement;
      startTyping(spot[0], spot[1], open.text);
      if (!open.had && f && f !== document.body) f.focus({ preventScroll: true });
    }
  }

  /* ---------- Toolbar & Canvas Wiring ---------- */
  function syncToolUI() {
    const board = $("mathBoard");
    if (!board) return;
    board.querySelectorAll("[data-mb-color],[data-color],[data-col]").forEach((btn) => {
      const c = btn.dataset.mbColor || btn.dataset.color || btn.dataset.col;
      btn.setAttribute("aria-pressed", String(tool === "pen" && c === penColor));
    });
    const er = board.querySelector('[data-mb-tool="eraser"],[data-tool="eraser"],[data-tool="erase"],#mbErase');
    if (er) er.setAttribute("aria-pressed", String(tool === "eraser"));
    const ty = $("mbType");
    if (ty) ty.setAttribute("aria-pressed", String(tool === "type"));
    if (tool !== "type") endTyping();
    else if (!typer) startTyping.apply(null, spot || [Math.min(28, viewW * 0.05), viewH * 0.55]);
  }

  function stopPtrLeak(el) {
    if (!el || el._mbPtrLeakGuarded) return;
    el._mbPtrLeakGuarded = true;
    ["pointerdown", "pointerup", "mousedown", "touchstart"].forEach((evt) => {
      el.addEventListener(evt, (e) => { e.stopPropagation(); });
    });
  }

  /* ---------- Typing: click a spot, type, Enter goes to the next line ---------- */
  let typer = null, spot = null;      // the open text box, and where the next one goes
  function endTyping() {
    if (!typer) return;
    const t = typer; typer = null;
    const text = t.el.value.trim();
    if (text) strokes.push({ text, color: t.color, size: t.size, width: 1, pts: [[t.x, t.y]] });
    t.el.remove();
    renderInk();
    composite();
  }
  const typedWidth = (text, size) => { const g = inkCanvas.getContext("2d"); g.save(); g.font = typeFont(size); const w = g.measureText(text).width; g.restore(); return w; };
  function startTyping(x, y, text) {
    endTyping();
    const size = Math.max(22, Math.min(32, Math.round(viewH * 0.12))), el = document.createElement("input");
    y = Math.max(size * 0.7, Math.min(viewH - size * 0.7, y));
    x = Math.max(4, Math.min(viewW - 150, x));
    spot = [x, y];
    const room = viewW - x - 12;
    el.type = "text"; el.className = "mb-typer"; el.autocomplete = "off"; el.spellcheck = false; el.value = text || "";
    el.setAttribute("aria-label", "Type numbers and signs on the board. Enter goes to the next line.");
    el.style.cssText = `left:${x - 4}px;top:${y - size * 0.7}px;width:${Math.min(300, room + 8)}px;height:${size * 1.4}px;font:${typeFont(size)};color:${penColor}`;
    let last = el.value;
    el.addEventListener("input", () => {
      const at = el.selectionStart, v = el.value.replace(/[*x]/gi, "×").replace(/-/g, "−");
      const fits = typedWidth(v, size) <= room;        // at the right edge typing stops
      el.value = last = fits ? v : last;
      el.setSelectionRange(fits ? at : last.length, fits ? at : last.length);
      el.style.width = Math.max(Math.min(300, room + 8), Math.min(room + 8, typedWidth(last, size) + 16)) + "px";
    });
    typer = { el, x, y, size, color: penColor };
    $("mbCanvas").parentNode.appendChild(el);
    el.focus({ preventScroll: true });
  }
  /** Enter: the next line, or the top of the next column when the board is full. An empty line stays where it is. */
  function nextLine() {
    const t = typer, v = t.el.value.trim();
    if (!v) return;
    const down = t.y + t.size * 1.3, w = typedWidth(v, t.size);
    if (down <= viewH - t.size * 0.7) startTyping(t.x, down);
    else if (t.x + w + 24 <= viewW - 150) startTyping(t.x + w + 24, t.size * 2);
  }
  /**
   * While the Type tool is on, the keyboard writes on the board and does nothing else: no answer picked, no Next, no
   * steering. This file loads before the card and the games, so this listener hears each key first. Tab still moves
   * between the buttons, and a button that has the focus still works.
   */
  function typingKey(e) {
    if (!isOpenState || tool !== "type" || e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab") return;
    if (["confirm", "settings", "accessModal", "pinPad"].some((id) => $(id) && !$(id).hidden)) return;
    e.stopImmediatePropagation();
    const at = e.target, button = at && at.closest && at.closest("button");
    if (e.type !== "keydown") return;
    if (e.key === "Escape") { e.preventDefault(); tool = "pen"; syncToolUI(); const b = $("mbType"); if (b) b.focus({ preventScroll: true }); return; }
    if (button && (e.key === "Enter" || e.key === " ")) return;
    if (!typer) syncToolUI();
    if (e.key === "Enter") { e.preventDefault(); if (!e.repeat) nextLine(); }
    if (typer && document.activeElement !== typer.el) typer.el.focus({ preventScroll: true });     // the key lands in the box
  }

  function initDom() {
    const board = $("mathBoard");
    if (!board) return false;
    ensureFallbackStyles();
    stopPtrLeak(board);

    let cv = $("mbCanvas") || board.querySelector("canvas");
    if (!cv) {
      cv = document.createElement("canvas");
      cv.id = "mbCanvas";
      board.appendChild(cv);
    }
    cv.style.touchAction = "none";

    // Build toolbar cleanly if #mathBoard is minimal (only canvas or empty)
    const hasTools = !!board.querySelector("[data-mb-tool],[data-tool],[data-mb-color],[data-color],[data-col],#mbClear,#mbClose,#mbDone");
    if (!hasTools) {
      const bar = document.createElement("div");
      bar.className = "mb-tools";
      bar.innerHTML = '<span class="mb-title">✏️ Math Scratchpad</span>' +
        COLORS.map((c) => `<button type="button" class="mb-swatch" data-mb-color="${c.hex}" aria-label="${c.label} marker" style="background:${c.hex}"></button>`).join("") +
        '<button type="button" class="mb-btn" data-mb-tool="eraser" aria-label="Eraser">Eraser</button>' +
        '<button type="button" class="mb-btn" data-mb-tool="undo" aria-label="Undo last stroke">Undo</button>' +
        '<button type="button" class="mb-btn" data-mb-tool="clear" aria-label="Clear ink">Clear</button>' +
        '<button type="button" class="mb-btn done" data-mb-tool="close" aria-label="Close scratchpad">Done</button>';
      let wrap = board.querySelector(".mb-canvas-wrap");
      if (!wrap) {
        wrap = document.createElement("div");
        wrap.className = "mb-canvas-wrap";
        if (cv.parentNode) cv.parentNode.insertBefore(wrap, cv);
        else board.appendChild(wrap);
        wrap.appendChild(cv);
      }
      board.insertBefore(bar, wrap);
    }

    if (!domReady) {
      domReady = true;

      // One row of tools (the room goes to the canvas), a Type button, a row for the question and its choices in the
      // in-world games, and a place for the question's picture beside the canvas.
      const head = board.querySelector(".mb-head"), bar = board.querySelector(".mb-bar"), wrap = board.querySelector(".mb-wrap"), er = board.querySelector('[data-tool="erase"]');
      if (head && bar && wrap) {
        head.appendChild(bar);
        if ($("mbClose")) $("mbClose").hidden = true;       // Done, in the same corner, does the same
        const row = document.createElement("div"), pic = document.createElement("div"), ask = document.createElement("div");
        row.className = "mb-row"; pic.className = "mb-pic"; pic.id = "mbPic"; ask.className = "mb-ask"; ask.id = "mbAsk";
        board.insertBefore(ask, wrap); board.insertBefore(row, wrap); row.appendChild(pic); row.appendChild(wrap);
      }
      if (er) {
        const ty = er.cloneNode(false);
        ty.removeAttribute("data-tool"); ty.id = "mbType"; ty.textContent = "Type";
        ty.setAttribute("aria-label", "Type on the board: pick a spot, then use the keyboard");
        er.before(ty);
        ty.addEventListener("click", (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          tool = tool === "type" ? "pen" : "type";
          syncToolUI();
        });
      }

      board.querySelectorAll("[data-mb-color],[data-color],[data-col]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          penColor = btn.dataset.mbColor || btn.dataset.color || btn.dataset.col || COLORS[0].hex;
          if (tool !== "type") tool = "pen";
          else if (typer) { typer.color = penColor; typer.el.style.color = penColor; typer.el.focus({ preventScroll: true }); }
          syncToolUI();
        });
      });

      const wire = (sel, fn) => {
        board.querySelectorAll(sel).forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); fn(); }));
      };
      wire('[data-mb-tool="eraser"],[data-tool="eraser"],[data-tool="erase"],#mbErase', () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        tool = tool === "eraser" ? "pen" : "eraser";
        syncToolUI();
      });
      wire('[data-mb-tool="undo"],[data-tool="undo"],#mbUndo', () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        Whiteboard.undo();
      });
      wire('[data-mb-tool="clear"],[data-tool="clear"],#mbClear', () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        Whiteboard.clear();
      });
      wire('[data-mb-tool="close"],[data-tool="close"],#mbClose,#mbDone,.mb-close', () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        Whiteboard.close();
      });

      const pt = (e) => {
        const r = cv.getBoundingClientRect();
        return [
          Math.max(0, Math.min(viewW || r.width, e.clientX - r.left)),
          Math.max(0, Math.min(viewH || r.height, e.clientY - r.top))
        ];
      };

      cv.addEventListener("pointerdown", (e) => {
        if (e.button != null && e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        e.stopPropagation();
        if (tool === "type") { startTyping.apply(null, pt(e)); return; }
        if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
        activePtrId = e.pointerId;
        const p = pt(e);
        activeStroke = {
          erase: tool === "eraser",
          color: penColor,
          width: tool === "eraser" ? 20 : 4.2,
          pts: [p]
        };
        strokes.push(activeStroke);
        if (inkCanvas) {
          const g = inkCanvas.getContext("2d");
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawStrokeOn(g, activeStroke);
          composite();
        }
      });

      cv.addEventListener("pointermove", (e) => {
        if (!activeStroke || e.pointerId !== activePtrId) return;
        e.preventDefault();
        const p = pt(e);
        const pts = activeStroke.pts;
        const prev = pts[pts.length - 1];
        if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1.5) return;
        pts.push(p);
        if (inkCanvas) {
          const g = inkCanvas.getContext("2d");
          g.save();
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          g.lineCap = "round";
          g.lineJoin = "round";
          g.lineWidth = activeStroke.width;
          if (activeStroke.erase) {
            g.globalCompositeOperation = "destination-out";
            g.strokeStyle = "rgba(0,0,0,1)";
          } else {
            g.globalCompositeOperation = "source-over";
            g.strokeStyle = activeStroke.color;
          }
          g.beginPath();
          if (pts.length >= 3) {
            const p0 = pts[pts.length - 3];
            const p1 = pts[pts.length - 2];
            const m0x = (p0[0] + p1[0]) * 0.5, m0y = (p0[1] + p1[1]) * 0.5;
            const m1x = (p1[0] + p[0]) * 0.5, m1y = (p1[1] + p[1]) * 0.5;
            g.moveTo(m0x, m0y);
            g.quadraticCurveTo(p1[0], p1[1], m1x, m1y);
          } else {
            g.moveTo(prev[0], prev[1]);
            g.lineTo(p[0], p[1]);
          }
          g.stroke();
          g.restore();
          composite();
        }
      });

      const endPtr = (e) => {
        if (!activeStroke || (e && e.pointerId !== undefined && e.pointerId !== activePtrId)) return;
        activeStroke = null;
        activePtrId = null;
        if (cv.releasePointerCapture && e && e.pointerId !== undefined) { try { cv.releasePointerCapture(e.pointerId); } catch (_) {} }
      };
      cv.addEventListener("pointerup", endPtr);
      cv.addEventListener("pointercancel", endPtr);

      if (typeof window !== "undefined") {
        window.addEventListener("resize", () => {
          if (isOpenState) Whiteboard.positionBoard();
        });
        window.addEventListener("keydown", (e) => {
          if (isOpenState && e.key === "Escape") { e.preventDefault(); Whiteboard.close(); }
        });
      }
    }

    syncToolUI();
    return true;
  }

  function wireTriggerButtons() {
    const qBtn = $("qBoardBtn");
    if (qBtn && !qBtn._mbWired) {
      qBtn._mbWired = true;
      stopPtrLeak(qBtn);
      qBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (SD.A && SD.A.unlock) SD.A.unlock();
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        Whiteboard.toggle();
      });
    }
    const bBtn = $("bannerBoard");
    if (bBtn && !bBtn._mbWired) {
      bBtn._mbWired = true;
      stopPtrLeak(bBtn);
      bBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (SD.A && SD.A.unlock) SD.A.unlock();
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        Whiteboard.toggle();
      });
    }
  }

  /* ---------- Animated Partial-Products & Division Solver ---------- */
  function waitStep(token, ms, waitForSpeech) {
    return new Promise((resolve) => {
      if (token !== animToken) { resolve(false); return; }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(animTimer);
        animTimer = null;
        resolve(token === animToken);
      };
      if (waitForSpeech && SD.A && typeof SD.A.onIdleSpeech === "function" && SD.A.isSpeaking && SD.A.isSpeaking()) {
        SD.A.onIdleSpeech(() => {
          if (token === animToken) setTimeout(done, 240);
          else done();
        });
      }
      animTimer = setTimeout(done, ms);
    });
  }

  function buildMultSteps(aNum, bNum) {
    if (aNum === 0 || bNum === 0) {
      return [{
        ai: 0, bi: 0, r: bNum, c: aNum, prod: 0,
        note: `(${bNum} × ${aNum})`,
        label: `${bNum} × ${aNum} = 0`,
        narration: `Any number times 0 is 0. ${bNum} times ${aNum} equals 0.`
      }];
    }
    if (aNum <= 12 && bNum <= 12) {
      const prod = aNum * bNum;
      return [{
        ai: 0, bi: 0, r: bNum, c: aNum, prod,
        note: `(${bNum} × ${aNum})`,
        label: `${bNum} × ${aNum} = ${prod}`,
        narration: `${bNum} times ${aNum} equals ${prod}.`
      }];
    }

    const aStr = String(aNum);
    const bStr = String(bNum);
    const steps = [];
    for (let bi = 0; bi < bStr.length; bi++) {
      const db = +bStr[bStr.length - 1 - bi];
      if (db === 0) continue;
      const valB = db * Math.pow(10, bi);
      for (let ai = 0; ai < aStr.length; ai++) {
        const da = +aStr[aStr.length - 1 - ai];
        if (da === 0) continue;
        const valA = da * Math.pow(10, ai);
        const prod = valB * valA;
        const placeA = ai === 0 ? "ones" : ai === 1 ? "tens" : ai === 2 ? "hundreds" : "thousands";
        const placeB = bi === 0 ? "ones" : bi === 1 ? "tens" : "hundreds";
        const isOnes = ai === 0 && bi === 0;
        const narration = isOnes
          ? `Multiply the ones: ${db} times ${da} equals ${prod}.`
          : `Multiply ${db} ${placeB} by ${da} ${placeA}: ${db} times ${da} is ${db * da}, so ${valB} times ${valA} equals ${prod}.`;
        steps.push({
          ai, bi, r: db, c: da, prod,
          note: `(${valB} × ${valA})`,
          label: `${valB} × ${valA} = ${prod}`,
          narration
        });
      }
    }
    return steps;
  }

  function speakStep(text, hooks) {
    if (!text || (hooks && hooks.speak === false) || (hooks && hooks.noSpeak)) return false;
    if (!SD.A || typeof SD.A.say !== "function" || SD.A.on === false) return false;
    try {
      const tok = SD.A.say(text, !!(hooks && hooks.forceSpeak));
      return !!tok;
    } catch (_) {
      return false;
    }
  }

  /* ---------- Public API ---------- */
  const Whiteboard = { parseVerticalMath };

  /** Every math question, except in blind mode: a board to look at is no help there and nothing would explain it. */
  Whiteboard.canShow = function (q) {
    return !!q && q.subject === "math" && !q.pics && !(SD.Access && SD.Access.is && SD.Access.is("blind"));
  };

  /** The banner gets the Board button only while it shows the question itself, not on "Tap the bowl!" and the like. */
  Whiteboard.canShowBanner = function (text) {
    if (text === undefined) { const b = $("banner"), t = $("bannerText"); text = b && t && b.classList.contains("show") ? t.textContent : ""; }
    return !!(curQ && curMode === "world" && curQ.title && String(text).includes(curQ.title) && Whiteboard.canShow(curQ));
  };

  /* ---------- Placement ----------
     On the card: while the board or a chart is open the card takes the window below the HUD (class "work"): one line of
     title, the tools, then the answers at full size. The board and the chart share the middle, so they cover nothing.
     The numbers go in --w* variables, so what layoutCard() in questions.js chose is still there afterwards.
     When that middle is too small (zoomed in, large print) the board fills the window and carries the question itself;
     its "Answers" button goes back to the card, with the work kept.
     In a game: the board takes everything below the question banner (the game is paused) and lists the choices. */
  const SMALL = 240;                // less than this leaves a canvas under 160 px: the board takes the whole window instead
  let wasAnswered = false;
  const WANT = 300;                 // px between title and answers that give a canvas of 220 or more
  const cardIsOpen = () => { const c = $("qCard"); return !!(c && c.classList.contains("open")); };
  const later = () => requestAnimationFrame(() => Whiteboard.positionBoard());

  function stopWork() {
    const card = $("qCard");
    if (!card || !card.classList.contains("work")) return;
    card.classList.remove("work", "work-board", "work-idle", "work-wrap");
    const q = curQ;
    // the card lays itself out again when the window changes size
    requestAnimationFrame(() => { if (cardIsOpen() && curQ === q && !card.classList.contains("work")) window.dispatchEvent(new Event("resize")); });
  }

  /** Give the card its work layout and return the free space between title and answers. */
  function cardSlot(hudBottom) {
    const card = $("qCard"), box = $("qAnswers"), title = $("qTitle"), feed = $("qFeed"), next = $("qNext");
    const W = window.innerWidth, H = window.innerHeight, n = box.children.length || 1, long = /long|rows/.test(box.dataset.size || "");
    const set = (k, v) => card.style.setProperty(k, v);
    card.classList.remove("dock-fix");
    card.classList.add("work");
    card.classList.toggle("work-board", isOpenState);
    card.classList.toggle("work-idle", !(feed && feed.textContent.trim()) && !(next && !next.hidden));
    set("--wcols", long || W < 700 ? Math.min(2, n) : n);
    const texts = Array.from(box.querySelectorAll(".ans-t")), lp = parseFloat(getComputedStyle(card).getPropertyValue("--lp")) || 1;
    const below = hudBottom > 12 && H >= 560 ? hudBottom + 8 : 8;
    let slot = null;
    for (const [top, k] of [[below, 1], [8, 1], [8, 0.85], [8, 0.7]]) {
      set("--wh", Math.round(H - top - 14) + "px");
      set("--wk", k);
      card.classList.remove("work-wrap");
      let px = Math.max(20, Math.min(34, Math.max(22, W * 0.022) * lp) * k);
      const fits = () => { set("--wt", px + "px"); return title.scrollWidth <= title.clientWidth + 1; };
      while (!fits() && px > 16) px = Math.max(16, px - 1);
      if (!fits()) { px = 18; card.classList.add("work-wrap"); set("--wt", "18px"); }     // too long for one line at a size that can be read
      texts.forEach((t) => (t.style.fontSize = ""));
      let a = texts.length ? parseFloat(getComputedStyle(texts[0]).fontSize) : 0;
      while (a > 16 && texts.some((t) => t.scrollWidth > t.clientWidth + 1)) { a = Math.max(16, a * 0.93); texts.forEach((t) => (t.style.fontSize = a + "px")); }
      const h = card.querySelector(".q-head").getBoundingClientRect(), b = box.getBoundingClientRect();
      slot = { x: h.left, y: h.bottom + 6, w: h.width, h: b.top - 8 - h.bottom - 6 };
      if (slot.h >= WANT) break;
    }
    return slot;
  }

  /** Beside a chart the picture stays on the card: make it fit what the chart leaves. */
  function fitPicture(right) {
    const card = $("qCard"), b = $("qBody"), kid = b.firstElementChild;
    card.style.setProperty("--wdock", right + "px");
    for (let z = 1.3; z >= 0.4; z -= 0.1) {
      card.style.setProperty("--wbz", z.toFixed(2));
      if (!kid || (kid.getBoundingClientRect().height <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)) return;
    }
  }

  /** The question and its choices on the board, for games whose answers are out in the scene behind it. */
  function fillAsk(withTitle, choices) {
    const ask = $("mbAsk");
    if (!ask) return;
    ask.textContent = "";
    if (!curQ) return;
    // a cocoa order that is counted in marshmallows has no choices to show
    const list = curQ.answers || [];      // with more than four, the game shows only some of them
    if (choices && list.length <= 4 && !document.querySelector("#coLayer .co-mode")) list.forEach((a) => {
      const c = document.createElement("span");
      if (a.html) c.innerHTML = a.html; else c.textContent = a.text;
      ask.appendChild(c);
    });
    if (!withTitle) return;
    const t = document.createElement("b"); t.textContent = curQ.title; ask.prepend(t);
    for (let px = 22; px >= 16; px--) { t.style.fontSize = px + "px"; if (t.scrollWidth <= t.clientWidth + 1) return; }
    t.style.whiteSpace = "normal";
  }

  /** The question's picture sits beside the canvas. */
  function fillPicture(boardW) {
    const pic = $("mbPic");
    if (!pic) return;
    // when the words alone cannot be answered ("What is the area?") it gives way last
    const inner = boardW - 26, w = inner < 620 ? 170 : Math.max(200, Math.min(330, inner - 930)), least = parsed && parsed.kind !== "prompt" ? 400 : 230;
    const show = !!(curQ && curQ.body && /<svg|<img/i.test(curQ.body) && inner - w >= least);
    pic.hidden = !show;
    if (!show) { pic.textContent = ""; pic._q = null; return; }
    pic.style.width = w + "px";
    if (pic._q !== curQ) { pic._q = curQ; pic.innerHTML = curQ.body; }
    const kid = pic.firstElementChild;
    for (let z = 1.2; kid && z >= 0.3; z -= 0.1) {
      kid.style.zoom = z;
      const r = kid.getBoundingClientRect();
      if (r.height <= pic.clientHeight + 1 && pic.scrollWidth <= pic.clientWidth + 1) break;
    }
  }

  /** Place the board and the open chart (math_tools.js calls this too). */
  Whiteboard.positionBoard = function () {
    const board = $("mathBoard"), dock = SD.MathTools && SD.MathTools.dock ? SD.MathTools.dock() : null;
    const onCard = cardIsOpen();
    if (!board || !(isOpenState || (onCard && dock))) { stopWork(); return false; }
    const W = window.innerWidth, H = window.innerHeight, hud = $("hud"), banner = $("banner");
    const hudBottom = hud && !hud.hidden ? hud.getBoundingClientRect().bottom : 0;
    let slot, full = false;
    if (onCard) {
      const card = $("qCard"), answered = !!card.querySelector("#qAnswers .right, #qAnswers .wrong"), fresh = !card.classList.contains("work");
      slot = cardSlot(hudBottom);
      const now = answered && !wasAnswered && !fresh;
      wasAnswered = answered;
      if (now && slot.h < SMALL) {         // the reason needs the room: show the card. The work is kept.
        if (isOpenState) Whiteboard.close();
        if (dock) SD.MathTools.close();
        return true;
      }
      full = isOpenState && slot.h < SMALL;
      if (full) slot = { x: 8, y: 8, w: W - 16, h: H - 16 };
    } else {
      stopWork();
      const keep = H >= 520 && Whiteboard.canShowBanner();     // the question banner stays when there is room for it
      if (banner && !keep && !bannerHiddenByBoard) { bannerHiddenByBoard = true; banner.style.visibility = "hidden"; }
      const y = keep ? banner.offsetTop + banner.offsetHeight + 12 : hudBottom > 12 && H >= 560 ? hudBottom + 8 : 8, w = Math.min(1360, W - 24);
      slot = { x: (W - w) / 2, y, w, h: H - y - 14 };
      full = !keep;
    }
    const beside = !!dock && slot.w >= 640;
    const dockW = !dock ? 0 : Math.min(dock.collapsed ? 300 : dock.kind === "mult" ? 470 : 400, beside ? slot.w * 0.46 : slot.w);
    if (dock) dock.place({ x: slot.x + slot.w - dockW, y: slot.y, w: dockW, h: slot.h });
    if (!isOpenState) { if (onCard) fitPicture(beside ? dockW + 10 : 0); return true; }
    const w = slot.w - (beside ? dockW + 8 : 0);
    board.style.cssText = `left:${slot.x}px;top:${slot.y}px;width:${w}px;height:${slot.h}px`;
    board.classList.toggle("mb-narrow", w < 960);
    if (onCard) $("mbDone").textContent = full ? "Answers" : "Done ✓";
    const wrap = $("mbCanvas").parentNode;
    fillAsk(full, full || !onCard);
    if (wrap.clientHeight < 160) fillAsk(full, false);         // room to write comes before the list of choices
    fillPicture(w);
    resizeCanvases();
    return true;
  };

  Whiteboard.stopAnimation = function () {
    animToken++;
    clearTimeout(animTimer);
    animTimer = null;
    animActive = false;
    if (animProblem) {
      animProblem = null;
      if (isOpenState) {
        renderBackground();
        renderAnimLayer();
        composite();
      }
    } else if (animCanvas && viewW && viewH) {
      const g = animCanvas.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, viewW, viewH);
      composite();
    }
  };

  /**
   * Open #mathBoard and animate solving a × b (partial products by place value)
   * or a ÷ b (inverse multiplication factor / long-division steps).
   */
  Whiteboard.animateMultSolution = function (a, b, op, hooks) {
    Whiteboard.stopAnimation();
    if (curQ) return Promise.resolve();        // it writes the answer on the board: never while a question is up
    hooks = hooks || {};
    const myToken = animToken;
    const norm = normOp(op || "×");
    const numA = Math.abs(Math.round(Number(String(a).replace(/,/g, "")) || 0));
    const numB = Math.abs(Math.round(Number(String(b).replace(/,/g, "")) || 0));

    if (!curQ || !Whiteboard.canShow(curQ)) {
      curQ = { subject: "math", grade: 4, title: `${numA} ${norm} ${numB}` };
      curMode = curMode || "card";
      parsed = parseVerticalMath(curQ);
    }

    const steps = norm === "÷" ? [] : buildMultSteps(numA, numB);
    const extraRows = norm === "÷"
      ? 3
      : (steps.length > 1 ? steps.length + 1.6 : 1.4);

    animProblem = norm === "÷"
      ? { kind: "division", dividend: String(numA), divisor: String(Math.max(1, numB)), op: "÷", extraRows, renderState: { quotientChars: [], steps: [] } }
      : { kind: "vertical", a: String(numA), b: String(numB), op: "×", extraRows, renderState: { rows: [], hiA: null, hiB: null, showSumBar: false, finalVal: null } };
    animActive = true;

    if (!isOpenState) Whiteboard.open();
    else {
      Whiteboard.positionBoard();
      resizeCanvases();
    }
    renderBackground();
    renderAnimLayer();
    composite();

    const calm = !!(SD.Access && SD.Access.is && SD.Access.is("sensoryCalm"));
    const stepDelay = calm ? 1500 : 1200;

    const run = async () => {
      if (norm === "÷") {
        const div = Math.max(1, numB);
        const qFull = Math.floor(numA / div);
        const rem = numA % div;
        if (div <= 12 && qFull <= 12 && rem === 0) {
          const n1 = `Think multiplication: what times ${div} equals ${numA}?`;
          if (typeof hooks.onCell === "function") hooks.onCell(div, qFull, `${div} × ${qFull} = ${numA}`, n1);
          const spoke1 = speakStep(n1, hooks);
          if (!(await waitStep(myToken, spoke1 ? 2600 : stepDelay, spoke1))) return;

          const qStr = String(qFull);
          const qOffset = String(numA).length - qStr.length;
          animProblem.renderState.quotientChars = qStr.split("").map((ch, idx) => ({ ch, col: qOffset + idx }));
          animProblem.renderState.factNote = `${div} × ${qFull} = ${numA}`;
          renderAnimLayer();
          composite();

          const n2 = `${div} times ${qFull} equals ${numA}, so ${numA} divided by ${div} is ${qFull}!`;
          const spoke2 = speakStep(n2, hooks);
          if (!(await waitStep(myToken, spoke2 ? 2600 : stepDelay, spoke2))) return;
        } else {
          const dStr = String(numA);
          let curVal = 0;
          let started = false;
          for (let idx = 0; idx < dStr.length; idx++) {
            curVal = curVal * 10 + (+dStr[idx]);
            if (curVal < div && !started && idx < dStr.length - 1) continue;
            started = true;
            const qd = Math.floor(curVal / div);
            const sub = qd * div;
            const nextRem = curVal - sub;
            const nar = `${div} goes into ${curVal}, ${qd} times. ${div} times ${qd} equals ${sub}.`;
            if (typeof hooks.onCell === "function") {
              hooks.onCell(div <= 12 ? div : 0, qd, `${div} × ${qd} = ${sub}`, nar);
            }
            animProblem.renderState.quotientChars.push({ ch: String(qd), col: idx });
            const hasNext = idx + 1 < dStr.length;
            const remStr = String(nextRem) + (hasNext ? dStr[idx + 1] : "");
            animProblem.renderState.steps.push({ col: idx, sub: String(sub), remStr, brought: hasNext });
            renderAnimLayer();
            composite();
            const spoke = speakStep(nar, hooks);
            if (!(await waitStep(myToken, spoke ? 2800 : stepDelay, spoke))) return;
            curVal = nextRem;
          }
          if (rem > 0) {
            animProblem.renderState.remText = `R${rem}`;
            renderAnimLayer();
            composite();
          }
          const finalAns = rem > 0 ? `${qFull} remainder ${rem}` : `${qFull}`;
          const spokeEnd = speakStep(`${numA} divided by ${div} equals ${finalAns}!`, hooks);
          if (!(await waitStep(myToken, spokeEnd ? 2200 : 900, spokeEnd))) return;
        }
        animActive = false;
        if (myToken === animToken && typeof hooks.onDone === "function") {
          hooks.onDone(rem > 0 ? `${qFull} R${rem}` : qFull);
        }
        return;
      }

      // Multiplication partial-products animation
      for (let i = 0; i < steps.length; i++) {
        if (myToken !== animToken) return;
        const s = steps[i];
        animProblem.renderState.hiA = s.ai;
        animProblem.renderState.hiB = s.bi;
        if (typeof hooks.onCell === "function") {
          hooks.onCell(s.r, s.c, s.label, s.narration);
        }
        animProblem.renderState.rows.push({
          val: s.prod,
          note: steps.length > 1 ? s.note : "",
          isFinal: steps.length === 1
        });
        renderAnimLayer();
        composite();
        const spoke = speakStep(s.narration, hooks);
        if (!(await waitStep(myToken, spoke ? 2800 : stepDelay, spoke))) return;
      }

      if (myToken !== animToken) return;
      const total = numA * numB;
      animProblem.renderState.hiA = null;
      animProblem.renderState.hiB = null;
      if (steps.length > 1) {
        animProblem.renderState.showSumBar = true;
        animProblem.renderState.finalVal = total;
        renderAnimLayer();
        composite();
        const sumNar = `Add the partial products: ${steps.map((s) => s.prod).join(" plus ")} equals ${total}!`;
        const spokeSum = speakStep(sumNar, hooks);
        if (!(await waitStep(myToken, spokeSum ? 2800 : stepDelay, spokeSum))) return;
      }
      animActive = false;
      if (myToken === animToken && typeof hooks.onDone === "function") {
        hooks.onDone(total);
      }
    };

    const p = run();
    p.stop = Whiteboard.stopAnimation;
    return p;
  };

  Whiteboard.setQuestion = function (q, mode) {
    wireTriggerButtons();
    const changed = curQ !== q || curMode !== mode;
    curQ = q || null;
    curMode = mode || (q ? "card" : null);
    parsed = curQ ? parseVerticalMath(curQ) : null;

    if (changed) {
      Whiteboard.stopAnimation();
      strokes = [];
      activeStroke = null;
      if (typer) { typer.el.value = ""; endTyping(); }
      tool = "pen"; spot = null; syncToolUI();
      if (inkCanvas) renderInk();
      if (typeof requestAnimationFrame === "function") later();        // the card has the new question by then
    }

    if (!curQ && SD.MathTools && typeof SD.MathTools.hideAll === "function") {
      SD.MathTools.hideAll();
    }

    const qBtn = $("qBoardBtn");
    if (qBtn) qBtn.hidden = !(curMode === "card" && Whiteboard.canShow(curQ));

    const bBtn = $("bannerBoard");
    if (bBtn) bBtn.hidden = !Whiteboard.canShowBanner();

    if (isOpenState) {
      if (!Whiteboard.canShow(curQ)) {
        Whiteboard.close();
      } else {
        renderBackground();
        renderAnimLayer();
        composite();
      }
    }
  };

  let focusBack = null;           // what had the focus before the board opened
  Whiteboard.open = function () {
    wireTriggerButtons();
    if (!initDom()) return false;
    const board = $("mathBoard");
    if (!board) return false;
    if (!Whiteboard.canShow(curQ)) return false;

    const card = $("qCard");
    const cardOpen = !!(card && card.classList.contains("open"));
    const banner = $("banner");

    const titleEl = $("mbTitle");
    const doneEl = $("mbDone");
    if (cardOpen) {
      if (banner && banner.classList.contains("show") && !bannerHiddenByBoard) {
        bannerHiddenByBoard = true;
        banner.style.visibility = "hidden";
      }
      if (titleEl) titleEl.textContent = "Math Whiteboard";
      if (doneEl) doneEl.textContent = "Done ✓";
    } else if (!isOpenState && SD.E) {
      prevPaused = !!SD.E.paused;
      SD.E.paused = true;
      if (SD.A && SD.A.rideAudio) SD.A.rideAudio(null, 0);
      if (SD.A && SD.A.ambient) SD.A.ambient(null, 0);
      if (titleEl) titleEl.textContent = "Math Whiteboard · Game Paused";
      if (doneEl) doneEl.textContent = "Done & Resume ✓";
    } else if (!cardOpen) {
      if (titleEl) titleEl.textContent = "Math Whiteboard · Game Paused";
      if (doneEl) doneEl.textContent = "Done & Resume ✓";
    }

    if (!isOpenState) focusBack = document.activeElement;
    isOpenState = true;
    board.hidden = false;
    board.classList.add("open");
    board.tabIndex = -1;
    if (!board.contains(document.activeElement)) board.focus({ preventScroll: true });
    Whiteboard.positionBoard();
    resizeCanvases(true);
    later();
    return true;
  };

  Whiteboard.close = function () {
    Whiteboard.stopAnimation();
    endTyping();
    tool = tool === "type" ? "pen" : tool;
    syncToolUI();
    const board = $("mathBoard");
    const wasOpen = isOpenState;
    const f = wasOpen && document.activeElement, hadFocus = !!f && (f === document.body || board.contains(f));
    isOpenState = false;
    activeStroke = null;
    activePtrId = null;
    if (board) {
      board.classList.remove("open");
      board.hidden = true;
    }
    if (bannerHiddenByBoard) {
      bannerHiddenByBoard = false;
      const banner = $("banner");
      if (banner) banner.style.visibility = "";
    }
    if (wasOpen && prevPaused !== null && SD.E) {
      SD.E.paused = prevPaused;
    }
    prevPaused = null;
    const titleEl = $("mbTitle");
    if (titleEl) titleEl.textContent = "Math Whiteboard";
    const doneEl = $("mbDone");
    if (doneEl) doneEl.textContent = "Done ✓";
    // in a game a chart is opened with the board, over the scene, so it goes away with it
    if (wasOpen && !cardIsOpen() && SD.MathTools && SD.MathTools.close) SD.MathTools.close();
    Whiteboard.positionBoard();
    if (hadFocus && focusBack && focusBack.isConnected && focusBack.getClientRects().length) focusBack.focus({ preventScroll: true });
    if (wasOpen) focusBack = null;
  };

  Whiteboard.toggle = function () {
    if (isOpenState) Whiteboard.close();
    else Whiteboard.open();
  };

  Whiteboard.undo = function () {
    if (typer && typer.el.value) { typer.el.value = ""; typer.el.focus({ preventScroll: true }); return; }
    if (!strokes.length) return;
    strokes.pop();
    renderInk();
    composite();
  };

  Whiteboard.clear = function () {
    Whiteboard.stopAnimation();
    strokes = [];
    activeStroke = null;
    if (typer) typer.el.value = "";
    renderInk();
    composite();
  };

  Whiteboard.isOpen = () => isOpenState;
  Whiteboard.mode = () => curMode;
  Whiteboard.isAnimating = () => animActive;

  if (typeof document !== "undefined") {
    // The card's layout changes under the open board when feedback appears, a font arrives or the window is resized.
    const watch = () => { if (cardIsOpen() && $("qCard").classList.contains("work")) later(); };
    if ($("qFeed") && typeof MutationObserver !== "undefined") new MutationObserver(watch).observe($("qFeed"), { childList: true, attributes: true, attributeFilter: ["class"] });
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", watch);
      window.addEventListener("keydown", typingKey, true);
      window.addEventListener("keyup", typingKey, true);
    }
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", watch);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireTriggerButtons);
    else wireTriggerButtons();
  }

  SD.Whiteboard = Whiteboard;
})(window.SD = window.SD || {});
