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

  let tool = "pen"; // "pen" | "eraser"
  let penColor = COLORS[0].hex;
  let strokes = []; // [{ erase:bool, color:string, width:number, pts:[[x,y], ...] }]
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
      ":where(#mathBoard){position:fixed;z-index:45;left:50%;transform:translateX(-50%);width:min(960px,calc(100vw - 24px));display:flex;flex-direction:column;background:#ffffff;border:4px solid #1d2b4f;border-radius:24px;box-shadow:0 8px 0 #1d2b4f,0 18px 34px rgba(22,40,92,.28);overflow:hidden}",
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

  function hasAnotherOp(str) {
    if (!str) return false;
    return /[+−×*÷]/.test(str) ||
      /\d\s*-\s*\d/.test(str) ||
      /\d\s+\/\s+\d/.test(str) ||
      /\b\d[\d,.]*\s+(?:plus|minus|times|multiplied\s+by|divided\s+by)\s+\d/i.test(str);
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

  function extractBinary(text) {
    if (!text) return null;
    const OPND = "(?:\\$\\s*)?(?:\\d+\\s*/\\s*\\d+|\\d{1,3}(?:,\\d{3})*(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
    const OP = "(?:[+\\-−×*÷]|\\s\\/\\s|\\sx\\s|\\s+(?:plus|minus|times|multiplied\\s+by|divided\\s+by)\\s+)";
    const re = new RegExp(`(${OPND})\\s*(${OP})\\s*(${OPND})`, "i");
    const m = re.exec(text);
    if (!m) return null;

    const before = text.slice(0, m.index).trim();
    const after = text.slice(m.index + m[0].length).trim();
    // Guard against multi-operation expressions like "3 + 4 × 5" or "200 + 30 + 5"
    if (hasAnotherOp(before) || hasAnotherOp(after)) return null;

    return makeParsedBinary(m[1], m[2], m[3]);
  }

  function extractWordProblem(text) {
    if (!text) return null;
    const s = String(text);
    // Avoid confusing clock times (3:15), fractions (3/4), or non-arithmetic comparison/rounding prompts
    if (/\d\s*[:\/]\s*\d/.test(s)) return null;
    if (/\b(compare|round|nearest|skip\s*count|count\s*by|prime|factor|multiple|perimeter|volume|sequence|pattern)\b/i.test(s)) {
      return null;
    }

    // Remove ordinals like 1st, 2nd, 3rd, 4th before extracting operand numbers
    const stripped = s.replace(/\b\d+(?:st|nd|rd|th)\b/gi, " ");
    const nums = stripped.match(/\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\b|\b\d+(?:\.\d+)?\b/g);
    if (!nums || nums.length !== 2) return null;

    const aStr = nums[0];
    const bStr = nums[1];
    const aNum = parseFloat(aStr.replace(/,/g, ""));
    const bNum = parseFloat(bStr.replace(/,/g, ""));
    if (!Number.isFinite(aNum) || !Number.isFinite(bNum)) return null;

    const lower = s.toLowerCase();
    const hasGroupsMul = /\b(groups?\s+of|rows?\s+of|columns?\s+of|times\s+as\s+many|multiplied\s+by)\b/.test(lower) ||
      (/\beach\b/.test(lower) && /\b(altogether|in\s+all|total|how\s+many\s+(?:in\s+all|altogether|total)|boxes?|bags?|packs?|baskets?|rows?|shelves?|trays?|crates?)\b/.test(lower) &&
        !/\b(shared|share|equally|split|divided|divide|each\s+(?:kid|child|person|friend|student|box|bag|group)\s+get|how\s+many\s+(?:each|in\s+each))\b/.test(lower));

    if (hasGroupsMul) {
      return makeParsedBinary(aStr, "×", bStr);
    }

    const hasDiv = /\b(shared|share\s+equally|split\s+equally|divided|divide|how\s+many\s+(?:each|in\s+each)|each\s+(?:kid|child|person|friend|student|team|group)\s+gets?)\b/.test(lower);
    if (hasDiv && bNum !== 0) {
      const dividend = aNum >= bNum ? aStr : bStr;
      const divisor = aNum >= bNum ? bStr : aStr;
      if (parseFloat(divisor.replace(/,/g, "")) > 0) {
        return makeParsedBinary(dividend, "÷", divisor);
      }
    }

    const hasSub = /\b(gives?|gave|left|remain(?:s|ing)?|spent|spend|ate|eat(?:s|en)?|lost|lose|fewer|take\s+away|took\s+away|away|difference|how\s+many\s+more|how\s+much\s+more|shorter|older|younger|less\s+than)\b/.test(lower);
    if (hasSub) {
      // For comparison ("how many more") or "gives ... left", ensure larger operand is on top for vertical subtraction
      const top = aNum >= bNum ? aStr : bStr;
      const bot = aNum >= bNum ? bStr : aStr;
      return makeParsedBinary(top, "−", bot);
    }

    const hasAdd = /\b(altogether|in\s+all|total|combined|sum|plus|buys?|bought|gets?|got|finds?|found|adds?|added|collects?|collected|more)\b/.test(lower);
    if (hasAdd) {
      return makeParsedBinary(aStr, "+", bStr);
    }

    return null;
  }

  /**
   * Parse a question's body (stripping tags), title, and speak text to extract a vertical math problem,
   * long-division layout, word-problem arithmetic, or clean prompt statement for the scratchpad header.
   */
  function parseVerticalMath(q) {
    if (!q) return { kind: "prompt", text: "Math Scratchpad" };
    const bodyText = cleanHtml(q.body || "");
    const titleText = cleanHtml(q.title || "");
    const speakText = cleanHtml(q.speak || "");

    const fromBody = extractBinary(bodyText);
    if (fromBody) return fromBody;

    const fromTitle = extractBinary(titleText);
    if (fromTitle) return fromTitle;

    const fromSpeak = extractBinary(speakText);
    if (fromSpeak) return fromSpeak;

    const fromWord = extractWordProblem(titleText) || extractWordProblem(bodyText) || extractWordProblem(speakText);
    if (fromWord) return fromWord;

    const prompt = titleText || bodyText.replace(/\?$/, "").trim() || speakText.replace(/\?$/, "").trim() || "Math Scratchpad";
    return { kind: "prompt", text: prompt };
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
    const sa = splitDecimal(p.a);
    const sb = splitDecimal(p.b);
    const anyDot = sa.hasDot || sb.hasDot;
    const maxFrac = anyDot ? Math.max(sa.fracPart.length, sb.fracPart.length) : 0;
    const prodLen = p.op === "×" && !anyDot
      ? String(Math.abs(parseInt(sa.intPart || "0", 10) * parseInt(sb.intPart || "0", 10))).length
      : 0;
    const sumLen = p.op === "+" && !anyDot
      ? String(Math.abs(parseInt(sa.intPart || "0", 10) + parseInt(sb.intPart || "0", 10))).length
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
    g.fillText(extraRows ? "Guided Partial Products" : "Scratchpad · Line up places", 14, 10);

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

  function drawStrokeOn(g, s) {
    if (!s || !s.pts || !s.pts.length) return;
    g.save();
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
    const h = Math.max(140, Math.round(r.height || 240));
    const nextDpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
    if (!force && w === viewW && h === viewH && nextDpr === dpr && cv.width === Math.round(w * nextDpr)) return;
    viewW = w;
    viewH = h;
    dpr = nextDpr;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ensureOffscreen(w, h, dpr);
    renderBackground();
    renderAnimLayer();
    renderInk();
    composite();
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
  }

  function stopPtrLeak(el) {
    if (!el || el._mbPtrLeakGuarded) return;
    el._mbPtrLeakGuarded = true;
    ["pointerdown", "pointerup", "mousedown", "touchstart"].forEach((evt) => {
      el.addEventListener(evt, (e) => { e.stopPropagation(); });
    });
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

      board.querySelectorAll("[data-mb-color],[data-color],[data-col]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          penColor = btn.dataset.mbColor || btn.dataset.color || btn.dataset.col || COLORS[0].hex;
          tool = "pen";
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
          if (isOpenState) { Whiteboard.positionBoard(); resizeCanvases(); }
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

  Whiteboard.canShow = function (q) {
    if (!q || q.subject !== "math") return false;
    const g = q.grade != null ? +q.grade : ((SD.Q && typeof SD.Q.grade === "function" && SD.Q.grade()) || 3);
    return g >= 2;
  };

  Whiteboard.canShowBanner = function () {
    return !!(curQ && curMode === "world" && Whiteboard.canShow(curQ));
  };

  /**
   * Position #mathBoard without covering #qCard answers (in card mode) or #banner (in world mode),
   * and share the top band side-by-side when SD.MathTools is open.
   */
  Whiteboard.positionBoard = function () {
    const board = $("mathBoard");
    if (!board) return;
    const card = $("qCard");
    const cardOpen = !!(card && card.classList.contains("open"));
    const mt = SD.MathTools;
    const winW = (typeof window !== "undefined" && window.innerWidth) || 1280;
    const toolsOpen = !!(mt && typeof mt.isOpen === "function" && mt.isOpen());
    const sideBySide = toolsOpen && winW >= 880;
    const sideInfo = sideBySide && typeof mt.getReservedWidth === "function" ? mt.getReservedWidth() : 0;

    board.style.position = "fixed";
    if (sideBySide) {
      const mtW = Math.min(480, Math.max(320, sideInfo || Math.round(winW * 0.40)));
      const availW = Math.max(300, Math.min(620, winW - mtW - 36));
      board.style.left = "12px";
      board.style.right = "";
      board.style.transform = "none";
      board.style.width = availW + "px";
    } else {
      board.style.left = "50%";
      board.style.right = "";
      board.style.transform = "translateX(-50%)";
      board.style.width = "min(960px, calc(100vw - 24px))";
    }

    if (cardOpen) {
      const winH = (typeof window !== "undefined" && window.innerHeight) || 768;
      const hud = $("hud");
      const hudBottom = (hud && !hud.hidden) ? hud.getBoundingClientRect().bottom : 0;
      const topPx = hudBottom > 12 ? Math.round(hudBottom + 8) : 8;
      const qRect = card.getBoundingClientRect();
      const estTop = winH - Math.min(card.offsetHeight || 360, Math.round(winH * 0.62)) - 18;
      const safeTop = qRect.top > winH - 60 ? estTop : Math.min(qRect.top, estTop + 40);
      const h = Math.max(196, Math.min(370, Math.round(safeTop - topPx - 10)));
      board.style.top = topPx + "px";
      board.style.height = h + "px";
    } else {
      const b = $("banner");
      const bRect = b && b.classList.contains("show") ? b.getBoundingClientRect() : null;
      const topPx = bRect && bRect.bottom > 20 ? Math.round(bRect.bottom + 10) : 92;
      const winH = (typeof window !== "undefined" && window.innerHeight) || 768;
      const h = Math.max(200, Math.min(400, Math.round(winH - topPx - 20)));
      board.style.top = topPx + "px";
      board.style.height = h + "px";
    }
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
      if (inkCanvas) renderInk();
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

    isOpenState = true;
    board.hidden = false;
    board.classList.add("open");
    Whiteboard.positionBoard();
    resizeCanvases(true);
    if (SD.MathTools && typeof SD.MathTools.positionDock === "function") {
      SD.MathTools.positionDock();
    }
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (isOpenState) {
          Whiteboard.positionBoard();
          resizeCanvases();
          if (SD.MathTools && typeof SD.MathTools.positionDock === "function") SD.MathTools.positionDock();
        }
      });
    }
    setTimeout(() => {
      if (isOpenState) {
        Whiteboard.positionBoard();
        resizeCanvases();
        if (SD.MathTools && typeof SD.MathTools.positionDock === "function") SD.MathTools.positionDock();
      }
    }, 480);
    return true;
  };

  Whiteboard.close = function () {
    Whiteboard.stopAnimation();
    const board = $("mathBoard");
    const wasOpen = isOpenState;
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
    if (SD.MathTools && typeof SD.MathTools.positionDock === "function") {
      SD.MathTools.positionDock();
    }
  };

  Whiteboard.toggle = function () {
    if (isOpenState) Whiteboard.close();
    else Whiteboard.open();
  };

  Whiteboard.undo = function () {
    if (!strokes.length) return;
    strokes.pop();
    renderInk();
    composite();
  };

  Whiteboard.clear = function () {
    Whiteboard.stopAnimation();
    strokes = [];
    activeStroke = null;
    renderInk();
    composite();
  };

  Whiteboard.isOpen = () => isOpenState;
  Whiteboard.isAnimating = () => animActive;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireTriggerButtons);
    else wireTriggerButtons();
  }

  SD.Whiteboard = Whiteboard;
})(window.SD = window.SD || {});
