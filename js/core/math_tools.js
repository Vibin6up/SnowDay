/* Snow Day core: Interactive Math Accommodations (1–100 Hundreds Chart, 1–12×12 Multiplication Table),
   Workspace Kit Set 2 Manipulatives (Interactive Number Line, Fraction Bars, Ten-Frame Winter Counters),
   and Automatic Struggling-Learner Scaffolding (SD.MathTools). */
(function (SD) {
  "use strict";
  const U = SD.U || {};
  const $ = U.$ || ((id) => (typeof document !== "undefined" ? document.getElementById(id) : null));

  const DEFAULT_SCAFFOLD = {
    addSubMiss: 0,
    addSubHit: 0,
    forcedHundreds: false,
    hundredsGuideLeft: 0,
    multDivMiss: 0,
    multDivHit: 0,
    forcedMult: false,
    multGuideLeft: 0
  };

  let memoryScaffold = Object.assign({}, DEFAULT_SCAFFOLD);
  let activeTool = null; // "hundreds" | "mult" | "numline" | "fracbars" | "tenframe" | "clock" | "coins" | "array" | "fraccircles" | null
  let collapsed = false;
  let curQ = null;
  let lastShownQ = null;
  let animToken = 0;
  let animTimer = null;

  let dockEl = null;
  let hcCells = []; // 1-indexed [1..100]
  let mtCells = []; // [r][c] for 0..12
  let selectedHdrRow = null;
  let selectedHdrCol = null;
  let accessUnsub = null;

  const SET2_TOOLS = ["numline", "fracbars", "tenframe"];
  const SET2B_TOOLS = ["clock", "coins", "array", "fraccircles"];
  const TOOL_ALIASES = {
    hundredsChart: "hundreds",
    multTable: "mult",
    numberLine: "numline",
    numberline: "numline",
    fractionBars: "fracbars",
    fractionbars: "fracbars",
    fractions: "fracbars",
    tenFrame: "tenframe",
    tenframe: "tenframe",
    gearedClock: "clock",
    gearedclock: "clock",
    analogClock: "clock",
    coinTray: "coins",
    cointray: "coins",
    coinsBills: "coins",
    money: "coins",
    bills: "coins",
    areaGrid: "array",
    areagrid: "array",
    arrayGrid: "array",
    arraygrid: "array",
    area: "array",
    fractionCircles: "fraccircles",
    fractioncircles: "fraccircles",
    fracCircles: "fraccircles",
    fraccircle: "fraccircles",
    pie: "fraccircles"
  };
  const normKind = (k) => TOOL_ALIASES[k] || k;
  const isSet2 = (k) => SET2_TOOLS.indexOf(k) >= 0;
  const isManip = (k) => isSet2(k) || SET2B_TOOLS.indexOf(k) >= 0;

  /* ---------- Set 2 Manipulative States ---------- */
  const nlState = { min: 0, max: 20, step: 2, start: null, hops: [] };
  const FRAC_DENOMS = [1, 2, 3, 4, 6, 8];
  const FRAC_META = {
    1: { label: "1", word: "one whole", bg: "#dbeafe", accent: "#2563eb", ink: "#123468" },
    2: { label: "1/2", word: "one-half", bg: "#fef3c7", accent: "#d97706", ink: "#5e3500" },
    3: { label: "1/3", word: "one-third", bg: "#d1fae5", accent: "#059669", ink: "#0b4631" },
    4: { label: "1/4", word: "one-fourth", bg: "#fee2e2", accent: "#dc2626", ink: "#691414" },
    6: { label: "1/6", word: "one-sixth", bg: "#ede9fe", accent: "#7c3aed", ink: "#3c1a78" },
    8: { label: "1/8", word: "one-eighth", bg: "#cffafe", accent: "#0891b2", ink: "#104556" },
    10: { label: "1/10", word: "one-tenth", bg: "#fce7f3", accent: "#db2777", ink: "#6b153c" },
    12: { label: "1/12", word: "one-twelfth", bg: "#ecfccb", accent: "#65a30d", ink: "#2b4206" }
  };
  const fbState = { rows: [[], []], activeRow: 0, history: [] };
  const tfState = { frames: 1, color: "blue", cells: new Array(20).fill(null) };

  /* ---------- M11 L-33 Manipulative States ---------- */
  const clkState = { totalMin: 0, showTime: false }; // 0 = 12:00, 0..719
  const COIN_DENOMS = [1, 5, 10, 25, 100, 500];
  const COIN_META = {
    1: { cents: 1, label: "1¢", name: "Penny", kind: "coin", bg: "#f3c7a7", border: "#9a5024", ink: "#4a220b" },
    5: { cents: 5, label: "5¢", name: "Nickel", kind: "coin", bg: "#e2e8f0", border: "#64748b", ink: "#1e293b" },
    10: { cents: 10, label: "10¢", name: "Dime", kind: "coin", bg: "#dbeafe", border: "#475569", ink: "#1e293b" },
    25: { cents: 25, label: "25¢", name: "Quarter", kind: "coin", bg: "#cbd5e1", border: "#334155", ink: "#0f172a" },
    100: { cents: 100, label: "$1", name: "One dollar bill", kind: "bill", bg: "#bbf7d0", border: "#15803d", ink: "#14532d" },
    500: { cents: 500, label: "$5", name: "Five dollar bill", kind: "bill", bg: "#86efac", border: "#166534", ink: "#052e16" }
  };
  const coinState = { mat: [], nextId: 1, showTotal: false };
  const arrState = { rows: 3, cols: 4, showCount: false };
  const FC_DENOMS = [2, 3, 4, 6, 8, 10, 12];
  const fcState = {
    compare: false,
    circles: [
      { denom: 4, shaded: [false, false, false, false] },
      { denom: 8, shaded: [false, false, false, false, false, false, false, false] }
    ]
  };

  /* ---------- Persistence & Classification Helpers ---------- */
  function getPlayer() {
    return (SD.save && SD.save.player) || null;
  }

  function ensureScaffold(player) {
    const p = player || getPlayer();
    const target = p ? (p.mathScaffold && typeof p.mathScaffold === "object" ? p.mathScaffold : (p.mathScaffold = {})) : memoryScaffold;
    target.addSubMiss = Math.max(0, Math.floor(+target.addSubMiss || 0));
    target.addSubHit = Math.max(0, Math.floor(+target.addSubHit || 0));
    target.forcedHundreds = !!target.forcedHundreds;
    target.hundredsGuideLeft = Math.max(0, Math.floor(+target.hundredsGuideLeft || 0));
    target.multDivMiss = Math.max(0, Math.floor(+target.multDivMiss || 0));
    target.multDivHit = Math.max(0, Math.floor(+target.multDivHit || 0));
    target.forcedMult = !!target.forcedMult;
    target.multGuideLeft = Math.max(0, Math.floor(+target.multGuideLeft || 0));
    return target;
  }

  function persistScaffold() {
    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (_) {}
    }
  }

  function questionGrade(q) {
    if (q && q.grade != null) return Math.round(+q.grade);
    const p = getPlayer();
    if (p && p.grade >= 1 && p.grade <= 5) return p.grade;
    if (SD.Q && typeof SD.Q.grade === "function") return SD.Q.grade();
    return 3;
  }

  /* What kind of practice each skill is, for the miss counters and the helper charts. A skill that is not here counts
     as neither. This belongs on the skill itself (`family` in js/skills/math.js), which wins as soon as it is there. */
  const FAMILY = {
    m1_add20: "addsub", m1_sub20: "addsub", m2_add100: "addsub", m2_sub100: "addsub", m3_addsub: "addsub", m4_addsub: "addsub",
    m2_arrays: "multdiv", m3_mult: "multdiv", m3_div: "multdiv", m4_mult: "multdiv", m4_divrem: "multdiv", m4_factors: "multdiv",
    m5_mult: "multdiv", m5_div: "multdiv",
    m1_tensones: "none", m1_compare: "none", m1_time: "none", m1_coins: "none", m1_shapes: "none", m2_skip: "none",
    m2_placevalue: "none", m2_time5: "none", m2_coins: "none", m3_round: "none", m3_fractions: "none", m3_area: "none",
    m3_perimeter: "none", m3_time1: "none", m4_fracEquiv: "none", m4_fracCompare: "none", m4_fracAddLike: "none",
    m4_decimals: "none", m4_angles: "none", m5_fracUnlike: "none", m5_fracWhole: "none", m5_decPlace: "none",
    m5_decOps: "none", m5_order: "none", m5_volume: "none", m5_convert: "none"
  };
  function familyOf(id) {
    const spec = SD.Q && SD.Q.realSkills && SD.Q.realSkills().find((k) => k.id === id);
    return (spec && spec.family) || FAMILY[id] || "none";
  }

  function classifyQuestion(q) {
    if (!q || q.subject !== "math") return { isAddSub: false, isMultDiv: false };
    const g = questionGrade(q), family = familyOf(q.skill);
    return { isAddSub: g >= 2 && g <= 3 && family === "addsub", isMultDiv: g >= 3 && g <= 5 && family === "multdiv" };
  }

  function stopPtrLeak(el) {
    if (!el || el._mtPtrGuarded) return;
    el._mtPtrGuarded = true;
    ["pointerdown", "pointerup", "mousedown", "touchstart"].forEach((evt) => {
      el.addEventListener(evt, (e) => e.stopPropagation());
    });
  }

  function notifyCalm(msg) {
    if (!msg) return;
    if (SD.UI && typeof SD.UI.toast === "function") SD.UI.toast(msg);
    if (SD.Access && typeof SD.Access.announce === "function") SD.Access.announce(msg);
    if (SD.A && typeof SD.A.say === "function" && SD.A.on !== false) {
      try { SD.A.say(msg); } catch (_) {}
    }
  }

  function playStepSound(isTen, isFinal) {
    const A = SD.A;
    if (!A || A.on === false) return;
    if (isFinal) {
      if (A.sfx && A.sfx.chime) { A.sfx.chime(); return; }
      if (A.tone) A.tone("sine", 784, 1047, 0.22, 0.08);
      return;
    }
    if (A.tone && A.live && A.live()) {
      A.tone("sine", isTen ? 523 : 659, isTen ? 587 : 698, 0.09, 0.055);
    } else if (A.sfx && A.sfx.tap) {
      A.sfx.tap();
    }
  }

  /* ---------- Injected Set 2 Styles (idempotent, reduceMotion & high-contrast safe) ---------- */
  function ensureSet2Styles() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("mtSet2Styles")) return;
    const style = document.createElement("style");
    style.id = "mtSet2Styles";
    style.textContent = [
      ".mt-s2{display:flex;flex-direction:column;gap:8px;padding:4px 2px;height:100%;box-sizing:border-box;font-family:var(--read,Andika,sans-serif);color:var(--ink,#1d2b4f);}",
      ".mt-s2[hidden]{display:none !important;}",
      ".mt-s2-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;}",
      ".mt-s2-group{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;}",
      ".mt-s2-lbl{font-family:var(--display,Fredoka,sans-serif);font-size:13px;font-weight:700;color:#41547d;margin-right:2px;}",
      ".mt-s2-btn{min-width:44px;min-height:44px;padding:4px 10px;border:2px solid var(--ink,#1d2b4f);border-radius:12px;background:#fff;color:var(--ink,#1d2b4f);font-family:var(--display,Fredoka,sans-serif);font-weight:700;font-size:14px;line-height:1.1;cursor:pointer;box-shadow:0 2px 0 var(--ink,#1d2b4f);}",
      ".mt-s2-btn:active{transform:translateY(1px);box-shadow:0 1px 0 var(--ink,#1d2b4f);}",
      ".mt-s2-btn[aria-pressed='true']{background:var(--sun,#ffd452);box-shadow:inset 0 0 0 2px #fff,0 2px 0 var(--ink,#1d2b4f);}",
      ".mt-s2-btn:disabled{opacity:.45;cursor:default;}",
      ".mt-s2-btn.is-blue[aria-pressed='true']{background:#cfe8ff;}",
      ".mt-s2-btn.is-gold[aria-pressed='true']{background:#ffe599;}",
      ".mt-s2-note{margin:0;padding:6px 10px;border-radius:12px;background:#eef6ff;border:2px solid rgba(29,43,79,.22);font-size:14px;font-weight:700;line-height:1.25;font-variant-numeric:tabular-nums;}",
      /* Number Line */
      ".nl-stage{position:relative;flex:1 1 auto;min-height:140px;display:flex;flex-direction:column;justify-content:center;padding:8px 6px 4px;border:2px solid rgba(29,43,79,.22);border-radius:14px;background:linear-gradient(180deg,#f7fbff 0%,#ffffff 100%);overflow:hidden;}",
      ".nl-svg{display:block;width:100%;height:auto;overflow:visible;}",
      ".nl-ticks{display:flex;justify-content:space-between;align-items:stretch;gap:2px;margin-top:4px;width:100%;}",
      ".nl-tick{flex:1 1 0;min-width:0;min-height:44px;padding:2px 0;border:2px solid rgba(29,43,79,.26);border-radius:8px;background:#fff;color:var(--ink,#1d2b4f);font-family:var(--read,Andika,sans-serif);font-weight:700;font-size:11.5px;font-variant-numeric:tabular-nums;cursor:pointer;display:flex;align-items:center;justify-content:center;}",
      ".nl-tick:hover{border-color:var(--ink,#1d2b4f);}",
      ".nl-tick.is-start{background:#7dc4ff;border-color:var(--ink,#1d2b4f);color:#0f1d3d;}",
      ".nl-tick.is-end{background:#6be59d;border-color:#0f4f2b;color:#0b2f1c;box-shadow:0 0 0 2px #0f4f2b;}",
      ".nl-tick.is-via{background:#fff1b3;border-color:#b87d00;}",
      /* Fraction Bars */
      ".fb-tray{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0;overflow:auto;padding:8px;border:2px solid rgba(29,43,79,.22);border-radius:14px;background:#f8fbff;}",
      ".fb-ref{position:relative;height:36px;border:2.5px solid var(--ink,#1d2b4f);border-radius:10px;background:#dbeafe;color:#123468;font-weight:800;font-size:15px;display:flex;align-items:center;justify-content:center;}",
      ".fb-guides{position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,transparent calc(25% - 1px),rgba(29,43,79,.16) 25%,transparent calc(25% + 1px),transparent calc(50% - 1px),rgba(29,43,79,.28) 50%,transparent calc(50% + 1px),transparent calc(75% - 1px),rgba(29,43,79,.16) 75%,transparent calc(75% + 1px));}",
      ".fb-row-wrap{display:flex;flex-direction:column;gap:4px;}",
      ".fb-row-head{display:flex;align-items:center;justify-content:space-between;gap:6px;}",
      ".fb-row-sel{min-height:36px;padding:2px 10px;border:2px solid rgba(29,43,79,.35);border-radius:999px;background:#fff;color:var(--ink,#1d2b4f);font-family:var(--display,Fredoka,sans-serif);font-size:13px;font-weight:700;cursor:pointer;}",
      ".fb-row-sel[aria-pressed='true']{background:var(--sun,#ffd452);border-color:var(--ink,#1d2b4f);}",
      ".fb-row-sum{font-weight:800;font-size:14px;font-variant-numeric:tabular-nums;color:#1c5faf;}",
      ".fb-track{position:relative;min-height:46px;display:flex;align-items:stretch;border:2.5px dashed rgba(29,43,79,.35);border-radius:10px;background:#fff;overflow:hidden;box-sizing:border-box;}",
      ".fb-track.is-active{border-style:solid;border-color:#1c5faf;box-shadow:0 0 0 2px rgba(28,95,175,.18);}",
      ".fb-tile{flex:0 0 auto;min-height:42px;border:0;border-right:2px solid var(--ink,#1d2b4f);padding:0 2px;font-family:var(--read,Andika,sans-serif);font-weight:800;font-size:14px;font-variant-numeric:tabular-nums;cursor:pointer;display:flex;align-items:center;justify-content:center;box-sizing:border-box;}",
      ".fb-tile:focus-visible{outline:3px solid #1c5faf;outline-offset:-3px;}",
      ".fb-empty{margin:auto;font-size:13px;color:#5b6b92;font-weight:600;padding:0 8px;}",
      ".fb-palette{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;}",
      ".fb-add{min-height:46px;padding:4px 2px;border:2.5px solid var(--ink,#1d2b4f);border-radius:12px;font-family:var(--read,Andika,sans-serif);font-weight:800;font-size:15px;font-variant-numeric:tabular-nums;cursor:pointer;box-shadow:0 2px 0 var(--ink,#1d2b4f);}",
      ".fb-add:active{transform:translateY(1px);box-shadow:0 1px 0 var(--ink,#1d2b4f);}",
      /* Ten-Frame Winter Counters */
      ".tf-frames{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;justify-content:center;}",
      ".tf-frame{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));justify-items:center;gap:6px;padding:8px;border:3px solid var(--ink,#1d2b4f);border-radius:16px;background:linear-gradient(180deg,#eef7ff 0%,#dff0ff 100%);}",
      ".tf-cell{width:100%;max-width:68px;min-height:48px;aspect-ratio:1 / 1;max-height:68px;border:2.5px solid rgba(29,43,79,.45);border-radius:12px;background:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:4px;box-sizing:border-box;}",
      ".tf-cell:hover{border-color:var(--ink,#1d2b4f);}",
      ".tf-cell.is-blue{background:#d9eeff;border-color:#1c5faf;}",
      ".tf-cell.is-gold{background:#fff2c2;border-color:#b87600;}",
      ".tf-cell svg{width:30px;height:30px;display:block;}",
      /* Geared Clock */
      ".clk-stage{flex:1 1 auto;min-height:170px;display:flex;align-items:center;justify-content:center;padding:6px;border:2px solid rgba(29,43,79,.22);border-radius:14px;background:linear-gradient(180deg,#f7fbff 0%,#ffffff 100%);}",
      ".clk-svg{width:100%;max-width:220px;height:auto;display:block;}",
      /* Coins & Bills Tray */
      ".cn-palette{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}",
      ".cn-add{min-width:44px;min-height:48px;padding:4px 8px;border:2.5px solid var(--ink,#1d2b4f);border-radius:12px;font-family:var(--display,Fredoka,sans-serif);font-weight:800;font-size:15px;font-variant-numeric:tabular-nums;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:4px;box-shadow:0 2px 0 var(--ink,#1d2b4f);}",
      ".cn-add.is-coin{border-radius:999px;}",
      ".cn-add.is-bill{border-radius:10px;}",
      ".cn-add:active{transform:translateY(1px);box-shadow:0 1px 0 var(--ink,#1d2b4f);}",
      ".cn-mat{flex:1 1 auto;min-height:110px;max-height:240px;overflow:auto;display:flex;flex-wrap:wrap;align-content:flex-start;gap:8px;padding:10px;border:2.5px dashed rgba(29,43,79,.38);border-radius:14px;background:#f8fbff;}",
      ".cn-empty{margin:auto;font-size:13.5px;color:#5b6b92;font-weight:600;text-align:center;}",
      ".cn-item{min-width:48px;min-height:48px;padding:4px 10px;border:2.5px solid var(--ink,#1d2b4f);font-family:var(--display,Fredoka,sans-serif);font-weight:800;font-size:14px;font-variant-numeric:tabular-nums;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 0 rgba(29,43,79,.28);}",
      ".cn-item.is-coin{border-radius:999px;}",
      ".cn-item.is-bill{min-width:60px;border-radius:8px;}",
      /* Array & Area Grid */
      ".ar-wrap{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:6px;border:2px solid rgba(29,43,79,.22);border-radius:14px;background:#f8fbff;overflow:auto;}",
      ".ar-top-row{display:flex;align-items:center;gap:4px;width:100%;max-width:390px;}",
      ".ar-corner{width:46px;flex:none;text-align:center;font-family:var(--display,Fredoka,sans-serif);font-size:12px;font-weight:800;color:#1c5faf;}",
      ".ar-top-br{flex:1 1 auto;display:grid;grid-template-columns:repeat(10,minmax(0,1fr));font-size:11px;font-weight:800;color:#1c5faf;text-align:center;}",
      ".ar-top-bar{height:16px;display:flex;align-items:center;justify-content:center;border-bottom:2.5px solid #1c5faf;border-left:2px solid #1c5faf;border-right:2px solid #1c5faf;border-radius:0 0 4px 4px;background:#e3f1ff;color:#123468;font-size:11.5px;font-weight:800;white-space:nowrap;overflow:hidden;}",
      ".ar-mid{display:flex;align-items:stretch;gap:4px;width:100%;max-width:390px;}",
      ".ar-side-br{width:46px;flex:none;display:grid;grid-template-rows:repeat(10,minmax(0,1fr));font-size:11px;font-weight:800;color:#059669;text-align:center;}",
      ".ar-side-bar{display:flex;align-items:center;justify-content:center;border-right:2.5px solid #059669;border-top:2px solid #059669;border-bottom:2px solid #059669;border-radius:4px 0 0 4px;background:#d1fae5;color:#0b4631;font-size:11.5px;font-weight:800;padding:0 2px;line-height:1.1;}",
      ".ar-grid{flex:1 1 auto;display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:2px;}",
      ".ar-cell{width:100%;aspect-ratio:1 / 1;min-height:24px;min-width:20px;padding:0;border:1.5px solid rgba(29,43,79,.32);border-radius:5px;background:#fff;cursor:pointer;box-sizing:border-box;}",
      ".ar-cell.is-on{background:#7dc4ff;border-color:#1c5faf;box-shadow:inset 0 0 0 1px rgba(255,255,255,.55);}",
      ".ar-cell:hover{border-color:var(--ink,#1d2b4f);}",
      ".ar-cell:focus-visible{outline:2.5px solid #1c5faf;outline-offset:-1px;}",
      /* Fraction Circles */
      ".fc-stage{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-wrap:wrap;align-items:stretch;justify-content:center;gap:8px;padding:6px;border:2px solid rgba(29,43,79,.22);border-radius:14px;background:#f8fbff;}",
      ".fc-card{flex:1 1 170px;min-width:150px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:6px;border:2px solid rgba(29,43,79,.18);border-radius:12px;background:#fff;}",
      ".fc-card-head{display:flex;align-items:center;justify-content:space-between;width:100%;gap:4px;}",
      ".fc-card-lbl{font-family:var(--display,Fredoka,sans-serif);font-size:13px;font-weight:700;color:#41547d;}",
      ".fc-card-val{font-weight:800;font-size:14px;font-variant-numeric:tabular-nums;color:#1c5faf;}",
      ".fc-svg{width:100%;max-width:156px;height:auto;display:block;}",
      ".fc-wedge{cursor:pointer;}",
      ".fc-wedge:focus-visible{outline:2.5px solid #1c5faf;}",
      ".fc-denoms{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;width:100%;}",
      ".fc-den-btn{min-width:44px;min-height:44px;padding:2px 6px;border:2px solid rgba(29,43,79,.45);border-radius:10px;background:#fff;color:var(--ink,#1d2b4f);font-family:var(--read,Andika,sans-serif);font-weight:800;font-size:12.5px;cursor:pointer;}",
      ".fc-den-btn[aria-pressed='true']{background:var(--sun,#ffd452);border-color:var(--ink,#1d2b4f);}",
      "@media (prefers-reduced-motion:no-preference){body:not(.a11y-calm) .tf-cell.is-blue svg,body:not(.a11y-calm) .tf-cell.is-gold svg,body:not(.a11y-calm) .clk-hand{transition:transform .14s ease-out;}}",
      "body.a11y-contrast .mt-s2-btn,body.a11y-contrast .nl-tick,body.a11y-contrast .fb-add,body.a11y-contrast .tf-cell,body.a11y-contrast .cn-add,body.a11y-contrast .cn-item,body.a11y-contrast .fc-den-btn,body.a11y-contrast .ar-cell{border-color:#0b1224;color:#0b1224;}",
      "body.ws-low .mt-s2{gap:4px;padding:2px;} body.ws-low .mt-s2-btn{min-height:38px;padding:2px 7px;font-size:12px;} body.ws-low .tf-cell{min-height:38px;} body.ws-low .nl-stage{min-height:110px;padding:4px;} body.ws-low .clk-svg{max-width:155px;} body.ws-low .fc-svg{max-width:118px;}"
    ].join("\n");
    document.head.appendChild(style);
  }

  /* ---------- DOM Creation & Positioning ---------- */
  function ensureDock() {
    if (typeof document === "undefined" || !document.body) return null;
    ensureSet2Styles();
    if (dockEl && dockEl.isConnected) return dockEl;

    let existing = $("mathToolsDock");
    if (!existing) {
      existing = document.createElement("aside");
      existing.id = "mathToolsDock";
      existing.setAttribute("aria-label", "Math helper charts");
      existing.hidden = true;
      document.body.appendChild(existing);
    }
    dockEl = existing;
    stopPtrLeak(dockEl);

    if (!dockEl.querySelector(".mt-panel")) {
      dockEl.innerHTML = [
        '<div class="mt-panel" role="region" aria-label="Math helper chart">',
        '  <div class="mt-head">',
        '    <span class="mt-title" id="mtTitle">Math Helper</span>',
        '    <span class="mt-chip" id="mtChip"></span>',
        '    <div class="mt-actions">',
        '      <button type="button" class="mt-btn" id="mtClearMarksBtn" hidden>Clear Marks</button>',
        '      <button type="button" class="mt-btn" id="mtCollapseBtn" aria-label="Collapse helper chart" aria-expanded="true">▾ Tuck</button>',
        '      <button type="button" class="mt-btn mt-close" id="mtCloseBtn" aria-label="Close helper chart">✕</button>',
        '    </div>',
        '  </div>',
        '  <div class="mt-body" id="mtBody">',
        '    <div class="hc-grid" id="mtHundredsGrid" hidden></div>',
        '    <div class="mt-grid" id="mtMultGrid" hidden></div>',
        '    <div class="mt-s2" id="mtNumLine" role="region" aria-label="Interactive number line" hidden></div>',
        '    <div class="mt-s2" id="mtFracBars" role="region" aria-label="Fraction bars" hidden></div>',
        '    <div class="mt-s2" id="mtTenFrame" role="region" aria-label="Ten-frame winter counters" hidden></div>',
        '    <div class="mt-s2" id="mtClock" role="region" aria-label="Geared analog clock" hidden></div>',
        '    <div class="mt-s2" id="mtCoins" role="region" aria-label="Coins and bills tray" hidden></div>',
        '    <div class="mt-s2" id="mtArray" role="region" aria-label="Array and area grid" hidden></div>',
        '    <div class="mt-s2" id="mtFracCircles" role="region" aria-label="Fraction circles" hidden></div>',
        '  </div>',
        '</div>'
      ].join("\n");

      buildHundredsGrid();
      buildMultGrid();
      renderNumLine();
      renderFracBars();
      renderTenFrame();
      renderClock();
      renderCoins();
      renderArray();
      renderFracCircles();

      const clearBtn = $("mtClearMarksBtn");
      if (clearBtn) {
        clearBtn.onclick = (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          if (activeTool === "hundreds") clearHundredsMarks(true);
          else if (activeTool === "numline") MathTools.resetNumberLine();
          else if (activeTool === "fracbars") MathTools.clearFractionBars();
          else if (activeTool === "tenframe") MathTools.clearTenFrame();
          else if (activeTool === "clock") MathTools.resetClock();
          else if (activeTool === "coins") MathTools.clearCoins();
          else if (activeTool === "array") MathTools.resetArrayGrid();
          else if (activeTool === "fraccircles") MathTools.clearFractionCircles();
        };
      }
      const colBtn = $("mtCollapseBtn");
      if (colBtn) {
        colBtn.onclick = (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          collapsed = !collapsed;
          syncCollapseUI();
          if (!collapsed) pauseForChart();
          MathTools.positionDock();
        };
      }
      const closeBtn = $("mtCloseBtn");
      if (closeBtn) {
        closeBtn.onclick = (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          MathTools.close();
        };
      }

      if (typeof window !== "undefined" && !window._mtResizeWired) {
        window._mtResizeWired = true;
        window.addEventListener("resize", () => {
          if (activeTool) MathTools.positionDock();
        });
      }
    }

    return dockEl;
  }

  function buildHundredsGrid() {
    const grid = $("mtHundredsGrid");
    if (!grid || grid.childElementCount === 100) return;
    grid.innerHTML = "";
    hcCells = new Array(101);
    for (let n = 1; n <= 100; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hc-cell" + (n % 10 === 0 ? " is-tens-col" : "");
      btn.dataset.num = String(n);
      btn.textContent = String(n);
      btn.setAttribute("aria-label", String(n));
      btn.setAttribute("aria-pressed", "false");
      btn.onclick = (e) => {
        e.stopPropagation();
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        const next = !btn.classList.contains("is-marked");
        btn.classList.toggle("is-marked", next);
        btn.setAttribute("aria-pressed", String(next));
      };
      hcCells[n] = btn;
      grid.appendChild(btn);
    }
  }

  function buildMultGrid() {
    const grid = $("mtMultGrid");
    if (!grid || grid.childElementCount === 169) return;
    grid.innerHTML = "";
    mtCells = [];
    for (let r = 0; r <= 12; r++) {
      mtCells[r] = [];
      for (let c = 0; c <= 12; c++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        if (r === 0 && c === 0) {
          btn.className = "mt-cell is-hdr is-corner";
          btn.textContent = "×";
          btn.setAttribute("aria-label", "Clear table highlight");
          btn.onclick = (e) => {
            e.stopPropagation();
            if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
            clearMultHighlights();
            setChipText("Tap any row, column, or box");
          };
        } else if (r === 0 || c === 0) {
          const val = r === 0 ? c : r;
          btn.className = "mt-cell is-hdr";
          btn.textContent = String(val);
          btn.setAttribute("aria-label", r === 0 ? `Column ${val}` : `Row ${val}`);
          btn.onclick = (e) => {
            e.stopPropagation();
            if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
            if (r === 0) selectedHdrCol = val;
            else selectedHdrRow = val;
            if (selectedHdrRow && selectedHdrCol) {
              selectMultProduct(selectedHdrRow, selectedHdrCol, false);
            } else {
              highlightRowOrCol(r === 0 ? 0 : val, c === 0 ? 0 : val);
              setChipText(r === 0 ? `Column ${val}` : `Row ${val}`);
            }
          };
        } else {
          const prod = r * c;
          btn.className = "mt-cell";
          btn.textContent = String(prod);
          btn.setAttribute("aria-label", `${r} times ${c} equals ${prod}`);
          btn.onclick = (e) => {
            e.stopPropagation();
            if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
            selectedHdrRow = r;
            selectedHdrCol = c;
            selectMultProduct(r, c, false);
          };
        }
        mtCells[r][c] = btn;
        grid.appendChild(btn);
      }
    }
  }

  function announcePolite(msg) {
    if (!msg) return;
    if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (_) {}
    }
  }

  function tapSfx() {
    if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
  }

  function bumpSfx() {
    if (SD.A && SD.A.sfx && SD.A.sfx.bump) SD.A.sfx.bump();
  }

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b) { const t = a % b; a = b; b = t; }
    return a || 1;
  }

  /* ---------- Set 2A: Interactive Number Line ---------- */
  function nlCurrent() {
    return nlState.hops.length ? nlState.hops[nlState.hops.length - 1].to : nlState.start;
  }

  function nlEquationText() {
    if (nlState.start == null) return `Tap a number (${nlState.min}–${nlState.max})`;
    if (!nlState.hops.length) return `Start at ${nlState.start}`;
    let eq = String(nlState.start);
    for (let i = 0; i < nlState.hops.length; i++) {
      const d = nlState.hops[i].delta;
      eq += (d >= 0 ? " + " : " − ") + Math.abs(d);
    }
    return eq + " = " + nlCurrent();
  }

  function nlTickValues() {
    const span = nlState.max - nlState.min;
    const stride = span <= 20 ? 1 : span <= 50 ? 5 : 10;
    const out = [];
    for (let v = nlState.min; v <= nlState.max; v += stride) out.push(v);
    return out;
  }

  function nlBuildSvg() {
    const W = 420, H = 118, x0 = 18, x1 = 402, span = Math.max(1, nlState.max - nlState.min), baseY = 92;
    const px = (v) => x0 + ((v - nlState.min) / span) * (x1 - x0);
    const ticks = nlTickValues();
    let parts = [
      `<svg class="nl-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">`,
      `<line x1="${x0 - 8}" y1="${baseY}" x2="${x1 + 8}" y2="${baseY}" stroke="#1d2b4f" stroke-width="3.5" stroke-linecap="round"/>`,
      `<polygon points="${x0 - 11},${baseY} ${x0 - 3},${baseY - 5} ${x0 - 3},${baseY + 5}" fill="#1d2b4f"/>`,
      `<polygon points="${x1 + 11},${baseY} ${x1 + 3},${baseY - 5} ${x1 + 3},${baseY + 5}" fill="#1d2b4f"/>`
    ];
    for (let i = 0; i < ticks.length; i++) {
      const v = ticks[i], x = px(v), major = (v % 5 === 0) || span <= 10;
      parts.push(`<line x1="${x.toFixed(1)}" y1="${baseY - (major ? 9 : 6)}" x2="${x.toFixed(1)}" y2="${baseY + (major ? 9 : 6)}" stroke="#1d2b4f" stroke-width="${major ? 2.6 : 1.8}"/>`);
      if (span <= 10 || v % 2 === 0 || span > 20) {
        parts.push(`<text x="${x.toFixed(1)}" y="${baseY + 22}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d2b4f">${v}</text>`);
      }
    }
    for (let i = 0; i < nlState.hops.length; i++) {
      const h = nlState.hops[i];
      const xa = px(h.from), xb = px(h.to), mid = (xa + xb) / 2;
      const dx = Math.abs(xb - xa);
      const lift = Math.min(62, Math.max(26, dx * 0.44 + (i % 2) * 9));
      const ctrlY = baseY - lift * 1.65;
      const apexY = Math.max(14, baseY - lift * 0.88);
      const col = h.delta >= 0 ? "#1c5faf" : "#c22a3a";
      const fill = h.delta >= 0 ? "#e3f1ff" : "#ffe4e7";
      const lbl = (h.delta >= 0 ? "+" : "−") + Math.abs(h.delta);
      const dir = xb >= xa ? 1 : -1;
      parts.push(`<path d="M ${xa.toFixed(1)} ${baseY - 3} Q ${mid.toFixed(1)} ${ctrlY.toFixed(1)} ${xb.toFixed(1)} ${baseY - 5}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/>`);
      parts.push(`<polygon points="${xb.toFixed(1)},${baseY - 3} ${(xb - dir * 7).toFixed(1)},${baseY - 12} ${(xb + dir * 2).toFixed(1)},${baseY - 13}" fill="${col}"/>`);
      const pw = Math.max(26, lbl.length * 8 + 10);
      parts.push(`<rect x="${(mid - pw / 2).toFixed(1)}" y="${(apexY - 11).toFixed(1)}" width="${pw}" height="20" rx="10" fill="${fill}" stroke="${col}" stroke-width="2"/>`);
      parts.push(`<text x="${mid.toFixed(1)}" y="${(apexY + 3).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${col}">${lbl}</text>`);
    }
    if (nlState.start != null) {
      const sx = px(nlState.start);
      parts.push(`<circle cx="${sx.toFixed(1)}" cy="${baseY}" r="6.5" fill="#7dc4ff" stroke="#1d2b4f" stroke-width="2.5"/>`);
    }
    if (nlState.hops.length) {
      const ex = px(nlCurrent());
      parts.push(`<circle cx="${ex.toFixed(1)}" cy="${baseY}" r="7.5" fill="#28995a" stroke="#0f4f2b" stroke-width="2.5"/>`);
    }
    parts.push("</svg>");
    return parts.join("");
  }

  function renderNumLine() {
    const host = $("mtNumLine");
    if (!host) return;
    const eq = nlEquationText();
    if (activeTool === "numline") setChipText(eq);
    host.innerHTML = "";

    const topBar = document.createElement("div");
    topBar.className = "mt-s2-bar";
    const rangeGrp = document.createElement("div");
    rangeGrp.className = "mt-s2-group";
    rangeGrp.setAttribute("role", "group");
    rangeGrp.setAttribute("aria-label", "Number line range");
    const rLbl = document.createElement("span");
    rLbl.className = "mt-s2-lbl";
    rLbl.textContent = "Range:";
    rangeGrp.appendChild(rLbl);
    [10, 20, 50, 100].forEach((mx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mt-s2-btn";
      b.textContent = `0–${mx}`;
      b.dataset.nlMax = String(mx);
      b.setAttribute("aria-pressed", String(nlState.max === mx));
      b.setAttribute("aria-label", `Number line from 0 to ${mx}`);
      b.onclick = (e) => {
        e.stopPropagation();
        tapSfx();
        MathTools.setNumberLine({ min: 0, max: mx, start: null, hops: [] });
        announcePolite(`Number line set to 0 through ${mx}`);
      };
      rangeGrp.appendChild(b);
    });
    topBar.appendChild(rangeGrp);
    host.appendChild(topBar);

    const stepBar = document.createElement("div");
    stepBar.className = "mt-s2-bar";
    const stepGrp = document.createElement("div");
    stepGrp.className = "mt-s2-group";
    stepGrp.setAttribute("role", "group");
    stepGrp.setAttribute("aria-label", "Hop step size");
    const sLbl = document.createElement("span");
    sLbl.className = "mt-s2-lbl";
    sLbl.textContent = "Hop:";
    stepGrp.appendChild(sLbl);
    [1, 2, 5, 10].forEach((st) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mt-s2-btn";
      b.textContent = `±${st}`;
      b.dataset.nlStep = String(st);
      b.setAttribute("aria-pressed", String(nlState.step === st));
      b.setAttribute("aria-label", `Hop by ${st}`);
      b.onclick = (e) => {
        e.stopPropagation();
        tapSfx();
        nlState.step = st;
        renderNumLine();
      };
      stepGrp.appendChild(b);
    });
    stepBar.appendChild(stepGrp);

    const actGrp = document.createElement("div");
    actGrp.className = "mt-s2-group";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "mt-s2-btn";
    backBtn.dataset.nlAct = "back";
    backBtn.textContent = `−${nlState.step}`;
    backBtn.setAttribute("aria-label", `Hop back ${nlState.step}`);
    backBtn.onclick = (e) => { e.stopPropagation(); MathTools.hopNumberLine(-nlState.step); };

    const fwdBtn = document.createElement("button");
    fwdBtn.type = "button";
    fwdBtn.className = "mt-s2-btn";
    fwdBtn.dataset.nlAct = "fwd";
    fwdBtn.textContent = `+${nlState.step}`;
    fwdBtn.setAttribute("aria-label", `Hop forward ${nlState.step}`);
    fwdBtn.onclick = (e) => { e.stopPropagation(); MathTools.hopNumberLine(nlState.step); };

    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "mt-s2-btn";
    undoBtn.dataset.nlAct = "undo";
    undoBtn.textContent = "Undo";
    undoBtn.disabled = !nlState.hops.length && nlState.start == null;
    undoBtn.setAttribute("aria-label", "Undo last hop");
    undoBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.undoNumberLineHop(); };

    actGrp.appendChild(backBtn);
    actGrp.appendChild(fwdBtn);
    actGrp.appendChild(undoBtn);
    stepBar.appendChild(actGrp);
    host.appendChild(stepBar);

    const stage = document.createElement("div");
    stage.className = "nl-stage";
    stage.innerHTML = nlBuildSvg();

    const tickRow = document.createElement("div");
    tickRow.className = "nl-ticks";
    tickRow.setAttribute("role", "group");
    tickRow.setAttribute("aria-label", "Number line ticks");
    const cur = nlCurrent();
    const viaSet = {};
    nlState.hops.forEach((h) => { viaSet[h.to] = true; });
    const ticks = nlTickValues();
    ticks.forEach((v) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nl-tick";
      if (nlState.start === v) b.classList.add("is-start");
      if (nlState.hops.length && cur === v) b.classList.add("is-end");
      else if (viaSet[v]) b.classList.add("is-via");
      b.dataset.nlVal = String(v);
      b.textContent = String(v);
      b.setAttribute("aria-pressed", String(cur === v));
      b.setAttribute("aria-label", nlState.start == null ? `Start at ${v}` : `Hop to ${v}`);
      b.onclick = (e) => {
        e.stopPropagation();
        if (nlState.start == null) {
          tapSfx();
          nlState.start = v;
          renderNumLine();
          announcePolite(`Started at ${v}`);
        } else {
          const from = nlCurrent();
          if (v === from) { tapSfx(); return; }
          MathTools.hopNumberLine(v - from);
        }
      };
      tickRow.appendChild(b);
    });
    stage.appendChild(tickRow);
    host.appendChild(stage);

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.setAttribute("aria-live", "polite");
    note.textContent = eq;
    host.appendChild(note);
  }

  /* ---------- Set 2B: Fraction Bars ---------- */
  function rowSum24(row) {
    let s = 0;
    for (let i = 0; i < row.length; i++) s += Math.round(24 / row[i]);
    return s;
  }

  function formatFracSum(row) {
    const s24 = rowSum24(row);
    if (!s24) return "0";
    const g = gcd(s24, 24), num = s24 / g, den = 24 / g;
    const simp = den === 1 ? String(num) : `${num}/${den}`;
    if (row.length > 1) {
      const same = row.every((d) => d === row[0]);
      if (same && row[0] !== den) return `${row.length}/${row[0]} = ${simp}`;
    }
    return simp;
  }

  function compareFracRows() {
    const s0 = rowSum24(fbState.rows[0] || []);
    const s1 = rowSum24(fbState.rows[1] || []);
    if (!s0 && !s1) return "Tap fractions to compare";
    const t0 = formatFracSum(fbState.rows[0]);
    const t1 = formatFracSum(fbState.rows[1]);
    if (s0 && !s1) return `Row 1: ${t0}`;
    if (!s0 && s1) return `Row 2: ${t1}`;
    if (s0 === s1) return `Row 1 (${t0}) = Row 2 (${t1})`;
    return s0 > s1 ? `Row 1 (${t0}) > Row 2 (${t1})` : `Row 1 (${t0}) < Row 2 (${t1})`;
  }

  function renderFracBars() {
    const host = $("mtFracBars");
    if (!host) return;
    const summary = compareFracRows();
    if (activeTool === "fracbars") setChipText(summary);
    host.innerHTML = "";

    const tray = document.createElement("div");
    tray.className = "fb-tray";

    const ref = document.createElement("div");
    ref.className = "fb-ref";
    ref.setAttribute("aria-label", "Reference bar: 1 whole");
    ref.innerHTML = '<span>1 Whole</span><i class="fb-guides" aria-hidden="true"></i>';
    tray.appendChild(ref);

    fbState.rows.forEach((row, rIdx) => {
      const wrap = document.createElement("div");
      wrap.className = "fb-row-wrap";

      const head = document.createElement("div");
      head.className = "fb-row-head";
      const selBtn = document.createElement("button");
      selBtn.type = "button";
      selBtn.className = "fb-row-sel";
      selBtn.dataset.fbRow = String(rIdx);
      selBtn.textContent = `Row ${rIdx + 1}`;
      selBtn.setAttribute("aria-pressed", String(fbState.activeRow === rIdx));
      selBtn.setAttribute("aria-label", `Select Row ${rIdx + 1} for adding fraction strips`);
      selBtn.onclick = (e) => {
        e.stopPropagation();
        tapSfx();
        MathTools.setFractionActiveRow(rIdx);
      };

      const sumEl = document.createElement("span");
      sumEl.className = "fb-row-sum";
      sumEl.textContent = formatFracSum(row);

      head.appendChild(selBtn);
      head.appendChild(sumEl);
      wrap.appendChild(head);

      const track = document.createElement("div");
      track.className = "fb-track" + (fbState.activeRow === rIdx ? " is-active" : "");
      track.dataset.fbTrack = String(rIdx);
      track.setAttribute("role", "group");
      track.setAttribute("aria-label", `Fraction Row ${rIdx + 1}: total ${formatFracSum(row)}`);

      const guides = document.createElement("i");
      guides.className = "fb-guides";
      guides.setAttribute("aria-hidden", "true");
      track.appendChild(guides);

      if (!row.length) {
        const empty = document.createElement("span");
        empty.className = "fb-empty";
        empty.textContent = fbState.activeRow === rIdx ? "Tap a fraction below to snap it here" : "Tap Row " + (rIdx + 1) + " to compare";
        track.appendChild(empty);
      } else {
        row.forEach((den, tIdx) => {
          const meta = FRAC_META[den] || FRAC_META[1];
          const tile = document.createElement("button");
          tile.type = "button";
          tile.className = "fb-tile";
          tile.dataset.fbDen = String(den);
          tile.style.width = (100 / den).toFixed(4) + "%";
          tile.style.background = meta.bg;
          tile.style.color = meta.ink;
          tile.style.boxShadow = `inset 0 -4px 0 ${meta.accent}`;
          tile.textContent = meta.label;
          tile.setAttribute("aria-label", `Remove ${meta.word} from Row ${rIdx + 1}`);
          tile.onclick = (e) => {
            e.stopPropagation();
            tapSfx();
            MathTools.removeFractionTile(rIdx, tIdx);
          };
          track.appendChild(tile);
        });
      }
      wrap.appendChild(track);
      tray.appendChild(wrap);
    });
    host.appendChild(tray);

    const pal = document.createElement("div");
    pal.className = "fb-palette";
    pal.setAttribute("role", "group");
    pal.setAttribute("aria-label", "Add fraction strips");
    FRAC_DENOMS.forEach((den) => {
      const meta = FRAC_META[den];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fb-add";
      b.dataset.fbAdd = String(den);
      b.style.background = meta.bg;
      b.style.color = meta.ink;
      b.textContent = meta.label;
      b.setAttribute("aria-label", `Snap ${meta.word} bar to Row ${fbState.activeRow + 1}`);
      b.onclick = (e) => {
        e.stopPropagation();
        MathTools.addFractionTile(den, fbState.activeRow);
      };
      pal.appendChild(b);
    });
    host.appendChild(pal);

    const foot = document.createElement("div");
    foot.className = "mt-s2-bar";
    const addRowBtn = document.createElement("button");
    addRowBtn.type = "button";
    addRowBtn.className = "mt-s2-btn";
    addRowBtn.dataset.fbAct = "addrow";
    addRowBtn.textContent = fbState.rows.length < 3 ? "+ Row" : "2 Rows";
    addRowBtn.setAttribute("aria-label", fbState.rows.length < 3 ? "Add a third comparison row" : "Show two comparison rows");
    addRowBtn.onclick = (e) => {
      e.stopPropagation();
      tapSfx();
      if (fbState.rows.length < 3) {
        fbState.rows.push([]);
        fbState.activeRow = fbState.rows.length - 1;
      } else {
        fbState.rows.pop();
        if (fbState.activeRow >= fbState.rows.length) fbState.activeRow = fbState.rows.length - 1;
      }
      renderFracBars();
    };
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "mt-s2-btn";
    undoBtn.dataset.fbAct = "undo";
    undoBtn.textContent = "Undo";
    undoBtn.disabled = !fbState.history.length;
    undoBtn.setAttribute("aria-label", "Undo last fraction strip");
    undoBtn.onclick = (e) => {
      e.stopPropagation();
      if (!fbState.history.length) return;
      tapSfx();
      const prev = fbState.history.pop();
      fbState.rows = prev.rows;
      fbState.activeRow = Math.min(prev.activeRow, fbState.rows.length - 1);
      renderFracBars();
    };
    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.style.flex = "1 1 auto";
    note.setAttribute("aria-live", "polite");
    note.textContent = summary;

    foot.appendChild(addRowBtn);
    foot.appendChild(undoBtn);
    foot.appendChild(note);
    host.appendChild(foot);
  }

  /* ---------- Set 2C: Ten-Frame Winter Counters ---------- */
  function snowflakeSvg(color) {
    const stroke = color === "gold" ? "#b87600" : "#1c5faf";
    const fill = color === "gold" ? "#ffd452" : "#7dc4ff";
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"><line x1="16" y1="3" x2="16" y2="29"/><line x1="4.7" y1="9.5" x2="27.3" y2="22.5"/><line x1="27.3" y1="9.5" x2="4.7" y2="22.5"/><path d="M13 6l3 3 3-3M13 26l3-3 3 3M6 13l4-1-1-4M26 19l-4 1 1 4M26 13l-4-1 1-4M6 19l4 1-1 4" fill="none" stroke-width="2"/></g><circle cx="16" cy="16" r="4" fill="${fill}" stroke="${stroke}" stroke-width="2"/></svg>`;
  }

  function tfCounts() {
    const limit = tfState.frames * 10;
    let blue = 0, gold = 0;
    for (let i = 0; i < limit; i++) {
      if (tfState.cells[i] === "blue") blue++;
      else if (tfState.cells[i] === "gold") gold++;
    }
    const total = blue + gold;
    return { blue, gold, total, limit, toTen: total <= 10 ? 10 - total : 20 - total };
  }

  function tfSummaryText() {
    const c = tfCounts();
    if (!c.total) return `0 snowflakes (${c.limit} open)`;
    if (c.blue && c.gold) return `${c.blue} blue + ${c.gold} gold = ${c.total}`;
    const word = c.total === 1 ? "snowflake" : "snowflakes";
    if (c.total <= 10) return `${c.total} ${word} (${10 - c.total} to 10)`;
    return `${c.total} ${word} (10 + ${c.total - 10})`;
  }

  function renderTenFrame() {
    const host = $("mtTenFrame");
    if (!host) return;
    const summary = tfSummaryText();
    if (activeTool === "tenframe") setChipText(summary);
    host.innerHTML = "";

    const bar = document.createElement("div");
    bar.className = "mt-s2-bar";

    const blueBtn = document.createElement("button");
    blueBtn.type = "button";
    blueBtn.className = "mt-s2-btn is-blue";
    blueBtn.dataset.tfColor = "blue";
    blueBtn.textContent = "❄️ Blue";
    blueBtn.setAttribute("aria-pressed", String(tfState.color === "blue"));
    blueBtn.setAttribute("aria-label", "Use blue snowflake counters");
    blueBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); tfState.color = "blue"; renderTenFrame(); };

    const goldBtn = document.createElement("button");
    goldBtn.type = "button";
    goldBtn.className = "mt-s2-btn is-gold";
    goldBtn.dataset.tfColor = "gold";
    goldBtn.textContent = "✨ Gold";
    goldBtn.setAttribute("aria-pressed", String(tfState.color === "gold"));
    goldBtn.setAttribute("aria-label", "Use gold snowflake counters");
    goldBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); tfState.color = "gold"; renderTenFrame(); };

    const plusBtn = document.createElement("button");
    plusBtn.type = "button";
    plusBtn.className = "mt-s2-btn";
    plusBtn.dataset.tfAct = "add1";
    plusBtn.textContent = "+1";
    plusBtn.setAttribute("aria-label", "Add one snowflake counter");
    plusBtn.onclick = (e) => { e.stopPropagation(); MathTools.addTenFrameCounter(); };

    const fill5Btn = document.createElement("button");
    fill5Btn.type = "button";
    fill5Btn.className = "mt-s2-btn";
    fill5Btn.dataset.tfAct = "fill5";
    fill5Btn.textContent = "Fill 5";
    fill5Btn.setAttribute("aria-label", "Fill five snowflake counters");
    fill5Btn.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setTenFrameCount(tfState.color === "blue" ? 5 : 0, tfState.color === "gold" ? 5 : 0); };

    const modeBtn = document.createElement("button");
    modeBtn.type = "button";
    modeBtn.className = "mt-s2-btn";
    modeBtn.dataset.tfAct = "frames";
    modeBtn.textContent = tfState.frames === 1 ? "20 Mode" : "10 Mode";
    modeBtn.setAttribute("aria-pressed", String(tfState.frames === 2));
    modeBtn.setAttribute("aria-label", tfState.frames === 1 ? "Switch to double ten-frame for 20" : "Switch to single ten-frame for 10");
    modeBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setTenFrameMode(tfState.frames === 1 ? 2 : 1); };

    bar.appendChild(blueBtn);
    bar.appendChild(goldBtn);
    bar.appendChild(plusBtn);
    bar.appendChild(fill5Btn);
    bar.appendChild(modeBtn);
    host.appendChild(bar);

    const framesWrap = document.createElement("div");
    framesWrap.className = "tf-frames";
    for (let f = 0; f < tfState.frames; f++) {
      const grid = document.createElement("div");
      grid.className = "tf-frame";
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", tfState.frames === 1 ? "Ten-frame grid, 2 rows of 5" : `Ten-frame ${f + 1}, 2 rows of 5`);
      for (let i = 0; i < 10; i++) {
        const idx = f * 10 + i;
        const val = tfState.cells[idx];
        const row = i < 5 ? 1 : 2;
        const col = (i % 5) + 1;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "tf-cell" + (val ? " is-" + val : "");
        cell.dataset.tfIdx = String(idx);
        cell.setAttribute("aria-pressed", String(!!val));
        cell.setAttribute("aria-label", `Slot ${idx + 1}, row ${row} column ${col}: ${val ? val + " snowflake" : "empty"}`);
        if (val) cell.innerHTML = snowflakeSvg(val);
        cell.onclick = (e) => {
          e.stopPropagation();
          MathTools.toggleTenFrameCell(idx);
        };
        grid.appendChild(cell);
      }
      framesWrap.appendChild(grid);
    }
    host.appendChild(framesWrap);

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.setAttribute("aria-live", "polite");
    note.textContent = summary;
    host.appendChild(note);
  }

  /* ---------- M11 L-33A: Geared Clock ---------- */
  function clkRead() {
    const t = ((Math.round(clkState.totalMin) % 720) + 720) % 720;
    const h0 = Math.floor(t / 60);
    const hour = h0 === 0 ? 12 : h0;
    const minute = t % 60;
    const hourAngle = (hour % 12) * 30 + minute * 0.5;
    const minuteAngle = minute * 6;
    const timeText = `${hour}:${minute < 10 ? "0" + minute : minute}`;
    return { totalMin: t, hour, minute, hourAngle, minuteAngle, showTime: clkState.showTime, timeText, displayText: clkState.showTime ? timeText : "Time hidden" };
  }

  function clkBuildSvg(st) {
    const cx = 110, cy = 110, R = 96;
    const parts = [
      `<svg class="clk-svg" viewBox="0 0 220 220" role="img" aria-label="${st.showTime ? "Analog clock showing " + st.timeText : "Analog clock, digital time hidden"}">`,
      `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#fff" stroke="#1d2b4f" stroke-width="5"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${R - 6}" fill="#f8fbff" stroke="#cfe4ff" stroke-width="2"/>`
    ];
    for (let i = 0; i < 60; i++) {
      const ang = (i * 6 - 90) * Math.PI / 180;
      const major = i % 5 === 0;
      const r1 = major ? R - 16 : R - 11;
      const r2 = R - 6;
      const x1 = cx + r1 * Math.cos(ang), y1 = cy + r1 * Math.sin(ang);
      const x2 = cx + r2 * Math.cos(ang), y2 = cy + r2 * Math.sin(ang);
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${major ? "#1d2b4f" : "#64748b"}" stroke-width="${major ? 3 : 1.4}" stroke-linecap="round"/>`);
    }
    for (let h = 1; h <= 12; h++) {
      const ang = (h * 30 - 90) * Math.PI / 180;
      const nr = R - 30;
      const nx = cx + nr * Math.cos(ang), ny = cy + nr * Math.sin(ang) + 6;
      parts.push(`<text x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" text-anchor="middle" font-size="16" font-weight="800" fill="#1d2b4f">${h}</text>`);
    }
    parts.push(`<g class="clk-hand" transform="rotate(${st.hourAngle.toFixed(2)} ${cx} ${cy})"><line x1="${cx}" y1="${cy + 10}" x2="${cx}" y2="${cy - 48}" stroke="#c22a3a" stroke-width="7.5" stroke-linecap="round"/></g>`);
    parts.push(`<g class="clk-hand" transform="rotate(${st.minuteAngle.toFixed(2)} ${cx} ${cy})"><line x1="${cx}" y1="${cy + 12}" x2="${cx}" y2="${cy - 72}" stroke="#1c5faf" stroke-width="4.5" stroke-linecap="round"/></g>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="7" fill="#ffd452" stroke="#1d2b4f" stroke-width="3"/>`);
    parts.push("</svg>");
    return parts.join("");
  }

  function renderClock() {
    const host = $("mtClock");
    if (!host) return;
    const st = clkRead();
    if (activeTool === "clock") setChipText(st.showTime ? st.timeText : "Move the hands");
    host.innerHTML = "";

    const bar = document.createElement("div");
    bar.className = "mt-s2-bar";
    const stepDefs = [
      [-5, "−5m", "Back 5 minutes"],
      [-1, "−1m", "Back 1 minute"],
      [1, "+1m", "Forward 1 minute"],
      [5, "+5m", "Forward 5 minutes"],
      [60, "+1h", "Forward 1 hour"]
    ];
    stepDefs.forEach(([delta, label, aria]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mt-s2-btn";
      b.dataset.clkStep = String(delta);
      b.textContent = label;
      b.setAttribute("aria-label", aria);
      b.onclick = (e) => { e.stopPropagation(); MathTools.stepClock(delta); };
      bar.appendChild(b);
    });
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "mt-s2-btn";
    resetBtn.dataset.clkAct = "reset";
    resetBtn.textContent = "Reset";
    resetBtn.setAttribute("aria-label", "Reset clock to 12:00 and hide time");
    resetBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.resetClock(); };
    bar.appendChild(resetBtn);
    host.appendChild(bar);

    const stage = document.createElement("div");
    stage.className = "clk-stage";
    stage.innerHTML = clkBuildSvg(st);
    host.appendChild(stage);

    const foot = document.createElement("div");
    foot.className = "mt-s2-bar";
    const tog = document.createElement("button");
    tog.type = "button";
    tog.className = "mt-s2-btn";
    tog.dataset.clkAct = "toggle";
    tog.textContent = st.showTime ? "Hide Time" : "Show Time";
    tog.setAttribute("aria-pressed", String(st.showTime));
    tog.setAttribute("aria-label", st.showTime ? "Hide digital time" : "Show digital time");
    tog.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setClockShowTime(!clkState.showTime); };

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.style.flex = "1 1 auto";
    note.setAttribute("aria-live", "polite");
    note.textContent = st.displayText;

    foot.appendChild(tog);
    foot.appendChild(note);
    host.appendChild(foot);
  }

  /* ---------- M11 L-33B: Coins & Bills Tray ---------- */
  function formatCents(c) {
    const n = Math.max(0, Math.round(+c || 0));
    const d = Math.floor(n / 100);
    const r = n % 100;
    return `$${d}.${r < 10 ? "0" + r : r}`;
  }

  function coinTotalCents() {
    let total = 0;
    for (let i = 0; i < coinState.mat.length; i++) total += coinState.mat[i].cents;
    return total;
  }

  function renderCoins() {
    const host = $("mtCoins");
    if (!host) return;
    const total = coinTotalCents();
    const count = coinState.mat.length;
    const formatted = formatCents(total);
    const chip = coinState.showTotal ? formatted : (count ? `${count} ${count === 1 ? "item" : "items"}` : "Tap coins & bills");
    if (activeTool === "coins") setChipText(chip);
    host.innerHTML = "";

    const pal = document.createElement("div");
    pal.className = "cn-palette";
    pal.setAttribute("role", "group");
    pal.setAttribute("aria-label", "Add coins and bills");
    COIN_DENOMS.forEach((cents) => {
      const m = COIN_META[cents];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cn-add is-" + m.kind;
      b.dataset.cnAdd = String(cents);
      b.style.background = m.bg;
      b.style.borderColor = m.border;
      b.style.color = m.ink;
      b.textContent = m.label;
      b.setAttribute("aria-label", `Add ${m.name} (${m.label}) to mat`);
      b.onclick = (e) => { e.stopPropagation(); MathTools.addCoin(cents); };
      pal.appendChild(b);
    });
    host.appendChild(pal);

    const mat = document.createElement("div");
    mat.className = "cn-mat";
    mat.setAttribute("role", "group");
    mat.setAttribute("aria-label", "Counting mat");
    if (!coinState.mat.length) {
      const empty = document.createElement("span");
      empty.className = "cn-empty";
      empty.textContent = "Tap a coin or bill above to place it here. Tap an item to remove it.";
      mat.appendChild(empty);
    } else {
      coinState.mat.forEach((item, idx) => {
        const m = COIN_META[item.cents];
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cn-item is-" + m.kind;
        b.dataset.cnIdx = String(idx);
        b.dataset.cnCents = String(item.cents);
        b.style.background = m.bg;
        b.style.borderColor = m.border;
        b.style.color = m.ink;
        b.textContent = m.label;
        b.setAttribute("aria-label", `Remove ${m.name} (${m.label}) from mat`);
        b.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.removeCoin(idx); };
        mat.appendChild(b);
      });
    }
    host.appendChild(mat);

    const foot = document.createElement("div");
    foot.className = "mt-s2-bar";
    const tog = document.createElement("button");
    tog.type = "button";
    tog.className = "mt-s2-btn";
    tog.dataset.cnAct = "toggle";
    tog.textContent = coinState.showTotal ? "Hide Total" : "Show Total";
    tog.setAttribute("aria-pressed", String(coinState.showTotal));
    tog.setAttribute("aria-label", coinState.showTotal ? "Hide money total" : "Show money total");
    tog.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setCoinsShowTotal(!coinState.showTotal); };

    const clr = document.createElement("button");
    clr.type = "button";
    clr.className = "mt-s2-btn";
    clr.dataset.cnAct = "clear";
    clr.textContent = "Clear";
    clr.setAttribute("aria-label", "Clear counting mat");
    clr.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.clearCoins(); };

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.style.flex = "1 1 auto";
    note.setAttribute("aria-live", "polite");
    note.textContent = coinState.showTotal ? formatted : "Total hidden";

    foot.appendChild(tog);
    foot.appendChild(clr);
    foot.appendChild(note);
    host.appendChild(foot);
  }

  /* ---------- M11 L-33C: Array & Area Grid ---------- */
  function renderArray() {
    const host = $("mtArray");
    if (!host) return;
    const rows = arrState.rows, cols = arrState.cols, total = rows * cols;
    const baseLbl = `${rows} × ${cols}`;
    const displayText = arrState.showCount ? `${baseLbl} = ${total}` : baseLbl;
    if (activeTool === "array") setChipText(displayText);
    host.innerHTML = "";

    const ctrl = document.createElement("div");
    ctrl.className = "mt-s2-bar";
    const mkGrp = (lbl, decAct, incAct, decAria, incAria, fn) => {
      const g = document.createElement("div");
      g.className = "mt-s2-group";
      const sp = document.createElement("span");
      sp.className = "mt-s2-lbl";
      sp.textContent = lbl;
      const bDec = document.createElement("button");
      bDec.type = "button"; bDec.className = "mt-s2-btn"; bDec.dataset.arAct = decAct;
      bDec.textContent = "−"; bDec.setAttribute("aria-label", decAria);
      bDec.disabled = (decAct === "r-" ? rows : cols) <= 1;
      bDec.onclick = (e) => { e.stopPropagation(); tapSfx(); fn(-1); };
      const bInc = document.createElement("button");
      bInc.type = "button"; bInc.className = "mt-s2-btn"; bInc.dataset.arAct = incAct;
      bInc.textContent = "+"; bInc.setAttribute("aria-label", incAria);
      bInc.disabled = (incAct === "r+" ? rows : cols) >= 10;
      bInc.onclick = (e) => { e.stopPropagation(); tapSfx(); fn(1); };
      g.appendChild(sp); g.appendChild(bDec); g.appendChild(bInc);
      return g;
    };
    ctrl.appendChild(mkGrp(`Rows: ${rows}`, "r-", "r+", "Decrease rows", "Increase rows", MathTools.stepArrayRows));
    ctrl.appendChild(mkGrp(`Cols: ${cols}`, "c-", "c+", "Decrease columns", "Increase columns", MathTools.stepArrayCols));
    host.appendChild(ctrl);

    const wrap = document.createElement("div");
    wrap.className = "ar-wrap";

    const topRow = document.createElement("div");
    topRow.className = "ar-top-row";
    const corner = document.createElement("span");
    corner.className = "ar-corner";
    corner.textContent = baseLbl;
    const topBr = document.createElement("div");
    topBr.className = "ar-top-br";
    const topBar = document.createElement("div");
    topBar.className = "ar-top-bar";
    topBar.style.gridColumn = `1 / span ${cols}`;
    topBar.textContent = `${cols}`;
    topBr.appendChild(topBar);
    topRow.appendChild(corner);
    topRow.appendChild(topBr);
    wrap.appendChild(topRow);

    const mid = document.createElement("div");
    mid.className = "ar-mid";
    const sideBr = document.createElement("div");
    sideBr.className = "ar-side-br";
    const sideBar = document.createElement("div");
    sideBar.className = "ar-side-bar";
    sideBar.style.gridRow = `1 / span ${rows}`;
    sideBar.textContent = `${rows}`;
    sideBr.appendChild(sideBar);

    const grid = document.createElement("div");
    grid.className = "ar-grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", `Array grid, ${rows} rows by ${cols} columns`);
    for (let r = 1; r <= 10; r++) {
      for (let c = 1; c <= 10; c++) {
        const on = r <= rows && c <= cols;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "ar-cell" + (on ? " is-on" : "");
        cell.dataset.arR = String(r);
        cell.dataset.arC = String(c);
        cell.setAttribute("aria-pressed", String(on));
        cell.setAttribute("aria-label", `Set array to ${r} rows by ${c} columns`);
        cell.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setArrayGrid(r, c); };
        grid.appendChild(cell);
      }
    }
    mid.appendChild(sideBr);
    mid.appendChild(grid);
    wrap.appendChild(mid);
    host.appendChild(wrap);

    const foot = document.createElement("div");
    foot.className = "mt-s2-bar";
    const tog = document.createElement("button");
    tog.type = "button";
    tog.className = "mt-s2-btn";
    tog.dataset.arAct = "toggle";
    tog.textContent = arrState.showCount ? "Hide Count" : "Show Count";
    tog.setAttribute("aria-pressed", String(arrState.showCount));
    tog.setAttribute("aria-label", arrState.showCount ? "Hide total count" : "Show total count");
    tog.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setArrayShowCount(!arrState.showCount); };

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.style.flex = "1 1 auto";
    note.setAttribute("aria-live", "polite");
    note.textContent = arrState.showCount ? displayText : `${baseLbl} (count hidden)`;

    foot.appendChild(tog);
    foot.appendChild(note);
    host.appendChild(foot);
  }

  /* ---------- M11 L-33D: Fraction Circles ---------- */
  function fcStats(cIdx) {
    const c = fcState.circles[cIdx];
    const num = c.shaded.reduce((acc, v) => acc + (v ? 1 : 0), 0);
    const den = c.denom;
    const g = num ? gcd(num, den) : 1;
    const rn = num ? num / g : 0;
    const rd = num ? den / g : 1;
    const valueLabel = `${num}/${den}`;
    const reducedLabel = rd === 1 ? String(rn) : `${rn}/${rd}`;
    return { denom: den, shaded: c.shaded.slice(), num, rn, rd, valueLabel, reducedLabel };
  }

  function fcCompareSummary() {
    const a = fcStats(0);
    if (!fcState.compare) return `Circle 1: ${a.valueLabel}${a.num && a.reducedLabel !== a.valueLabel ? " = " + a.reducedLabel : ""}`;
    const b = fcStats(1);
    if (!a.num && !b.num) return "Shade wedges to compare";
    const lhs = a.num * b.denom;
    const rhs = b.num * a.denom;
    const rel = lhs === rhs ? "=" : lhs > rhs ? ">" : "<";
    return `Circle 1 (${a.valueLabel}) ${rel} Circle 2 (${b.valueLabel})`;
  }

  function fcWedgePath(cx, cy, r, idx, denom) {
    const startDeg = (idx * 360) / denom - 90;
    const endDeg = ((idx + 1) * 360) / denom - 90;
    const a1 = startDeg * Math.PI / 180;
    const a2 = endDeg * Math.PI / 180;
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const largeArc = 360 / denom > 180 ? 1 : 0;
    return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
  }

  function renderFracCircles() {
    const host = $("mtFracCircles");
    if (!host) return;
    const summary = fcCompareSummary();
    if (activeTool === "fraccircles") setChipText(summary);
    host.innerHTML = "";

    const topBar = document.createElement("div");
    topBar.className = "mt-s2-bar";
    const cmpBtn = document.createElement("button");
    cmpBtn.type = "button";
    cmpBtn.className = "mt-s2-btn";
    cmpBtn.dataset.fcAct = "compare";
    cmpBtn.textContent = fcState.compare ? "1 Circle" : "Compare 2";
    cmpBtn.setAttribute("aria-pressed", String(fcState.compare));
    cmpBtn.setAttribute("aria-label", fcState.compare ? "Show one fraction circle" : "Compare two fraction circles side by side");
    cmpBtn.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setFractionCircleCompare(!fcState.compare); };
    topBar.appendChild(cmpBtn);
    host.appendChild(topBar);

    const stage = document.createElement("div");
    stage.className = "fc-stage";
    const count = fcState.compare ? 2 : 1;
    for (let cIdx = 0; cIdx < count; cIdx++) {
      const c = fcState.circles[cIdx];
      const st = fcStats(cIdx);
      const meta = FRAC_META[c.denom] || FRAC_META[4];
      const card = document.createElement("div");
      card.className = "fc-card";
      card.dataset.fcCircle = String(cIdx);

      const head = document.createElement("div");
      head.className = "fc-card-head";
      const lbl = document.createElement("span");
      lbl.className = "fc-card-lbl";
      lbl.textContent = `Circle ${cIdx + 1}`;
      const val = document.createElement("span");
      val.className = "fc-card-val";
      val.textContent = st.valueLabel + (st.num && st.reducedLabel !== st.valueLabel ? ` = ${st.reducedLabel}` : "");
      head.appendChild(lbl);
      head.appendChild(val);
      card.appendChild(head);

      const svgHtml = [
        `<svg class="fc-svg" viewBox="0 0 180 180" role="group" aria-label="Fraction circle ${cIdx + 1}: ${st.num} out of ${st.denom} shaded">`,
        `<circle cx="90" cy="90" r="80" fill="#eef4ff" stroke="#1d2b4f" stroke-width="3"/>`
      ];
      for (let w = 0; w < c.denom; w++) {
        const on = !!c.shaded[w];
        const dPath = fcWedgePath(90, 90, 80, w, c.denom);
        svgHtml.push(
          `<path class="fc-wedge${on ? " is-shaded" : ""}" d="${dPath}" fill="${on ? meta.accent : "#ffffff"}" stroke="#1d2b4f" stroke-width="2.2" role="button" tabindex="0" data-fc-c="${cIdx}" data-fc-w="${w}" aria-pressed="${on}" aria-label="Circle ${cIdx + 1} wedge ${w + 1} of ${c.denom}, ${on ? "shaded" : "not shaded"}"/>`
        );
      }
      svgHtml.push(`<circle cx="90" cy="90" r="3" fill="#1d2b4f"/></svg>`);
      const svgWrap = document.createElement("div");
      svgWrap.style.width = "100%";
      svgWrap.style.display = "flex";
      svgWrap.style.justifyContent = "center";
      svgWrap.innerHTML = svgHtml.join("");
      svgWrap.querySelectorAll(".fc-wedge").forEach((wedgeEl) => {
        const wIdx = +wedgeEl.dataset.fcW;
        wedgeEl.onclick = (e) => { e.stopPropagation(); MathTools.toggleFractionCircleWedge(cIdx, wIdx); };
        wedgeEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); MathTools.toggleFractionCircleWedge(cIdx, wIdx); }
        });
      });
      card.appendChild(svgWrap);

      const denRow = document.createElement("div");
      denRow.className = "fc-denoms";
      denRow.setAttribute("role", "group");
      denRow.setAttribute("aria-label", `Circle ${cIdx + 1} slices`);
      FC_DENOMS.forEach((d) => {
        const dm = FRAC_META[d] || FRAC_META[4];
        const b = document.createElement("button");
        b.type = "button";
        b.className = "fc-den-btn";
        b.dataset.fcDen = `${cIdx}:${d}`;
        b.textContent = `1/${d}`;
        b.setAttribute("aria-pressed", String(c.denom === d));
        b.setAttribute("aria-label", `Split Circle ${cIdx + 1} into ${d} ${dm.word.replace("one-", "")} slices`);
        b.onclick = (e) => { e.stopPropagation(); tapSfx(); MathTools.setFractionCircleDenom(cIdx, d); };
        denRow.appendChild(b);
      });
      card.appendChild(denRow);
      stage.appendChild(card);
    }
    host.appendChild(stage);

    const note = document.createElement("p");
    note.className = "mt-s2-note";
    note.setAttribute("aria-live", "polite");
    note.textContent = summary;
    host.appendChild(note);
  }

  function setChipText(text) {
    const chip = $("mtChip");
    if (!chip) return;
    chip.textContent = text || "";
    chip.hidden = !text;
  }

  function syncCollapseUI() {
    const body = $("mtBody");
    const colBtn = $("mtCollapseBtn");
    const panel = dockEl && dockEl.querySelector(".mt-panel");
    if (body) body.hidden = collapsed;
    if (panel) panel.classList.toggle("is-collapsed", collapsed);
    if (colBtn) {
      colBtn.textContent = collapsed ? "▴ Open" : "▾ Tuck";
      colBtn.setAttribute("aria-expanded", String(!collapsed));
    }
  }

  function clearHundredsMarks(includeUser) {
    for (let n = 1; n <= 100; n++) {
      const el = hcCells[n];
      if (!el) continue;
      el.classList.remove("is-start", "is-step", "is-ans");
      if (includeUser) {
        el.classList.remove("is-marked");
        el.setAttribute("aria-pressed", "false");
      }
    }
  }

  function clearMultHighlights() {
    selectedHdrRow = null;
    selectedHdrCol = null;
    for (let r = 0; r <= 12; r++) {
      if (!mtCells[r]) continue;
      for (let c = 0; c <= 12; c++) {
        const el = mtCells[r][c];
        if (el) el.classList.remove("is-rowcol", "is-step", "is-ans", "is-pulse");
      }
    }
  }

  function highlightRowOrCol(rowIdx, colIdx) {
    for (let r = 0; r <= 12; r++) {
      if (!mtCells[r]) continue;
      for (let c = 0; c <= 12; c++) {
        const el = mtCells[r][c];
        if (!el) continue;
        el.classList.remove("is-rowcol", "is-step", "is-ans", "is-pulse");
        const inRow = rowIdx >= 1 && r === rowIdx && c >= 0;
        const inCol = colIdx >= 1 && c === colIdx && r >= 0;
        if (inRow || inCol) el.classList.add("is-rowcol");
      }
    }
  }

  function selectMultProduct(r, c, pulseMode) {
    highlightRowOrCol(r, c);
    if (r >= 1 && r <= 12 && c >= 1 && c <= 12 && mtCells[r] && mtCells[r][c]) {
      const cell = mtCells[r][c];
      cell.classList.add(pulseMode ? "is-step" : "is-ans");
      if (pulseMode) {
        void cell.offsetWidth;
        cell.classList.add("is-pulse");
      }
      setChipText(`${r} × ${c} = ${r * c}`);
    } else if (r >= 1 && r <= 12) {
      setChipText(`Row ${r}`);
    } else if (c >= 1 && c <= 12) {
      setChipText(`Column ${c}`);
    } else {
      setChipText("Tap any row, column, or box");
    }
  }

  /** The question is out in a moving game, not on the card. */
  const inScene = () => !!(SD.Whiteboard && SD.Whiteboard.mode && SD.Whiteboard.mode() === "world");
  /** In a moving game an open chart would hide the answers, so it opens beside the whiteboard, which pauses the game. */
  function pauseForChart() {
    const wb = SD.Whiteboard;
    if (inScene() && !wb.isOpen()) wb.open();
  }

  /* ---------- Tool Bar Sync (#qTools & #bannerTools) ---------- */
  function renderToolButtonsInto(container, list, btnClass) {
    if (!container) return;
    container.innerHTML = "";
    if (!list.length) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    const META = {
      hundreds: { icon: "💯", label: "100s", full: "Hundreds Chart (1–100)" },
      mult: { icon: "✖️", label: "× Table", full: "Multiplication Table (1–12)" }
    };
    list.forEach((id) => {
      const m = META[id];
      if (!m) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = btnClass;
      b.dataset.mathTool = id;
      b.textContent = `${m.icon} ${m.label}`;
      b.setAttribute("aria-label", m.full);
      b.setAttribute("aria-pressed", String(activeTool === id));
      stopPtrLeak(b);
      b.onclick = (e) => {
        e.stopPropagation();
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        MathTools.toggle(id);
      };
      container.appendChild(b);
    });
  }

  function syncToolButtons(q) {
    const targetQ = q !== undefined ? q : curQ;
    const tools = MathTools.toolsForQuestion(targetQ);
    const card = $("qCard");
    const cardOpen = !!(card && card.classList.contains("open"));
    const bannerShown = !!(SD.Whiteboard && SD.Whiteboard.canShowBanner && SD.Whiteboard.canShowBanner());

    const qToolsEl = $("qTools");
    if (qToolsEl) {
      renderToolButtonsInto(qToolsEl, targetQ ? tools : [], "btn white small q-tool-btn");
    }

    const bToolsEl = $("bannerTools");
    if (bToolsEl) {
      const showBannerTools = !!(targetQ && !cardOpen && bannerShown && tools.length);
      renderToolButtonsInto(bToolsEl, showBannerTools ? tools : [], "banner-tool-btn");
    }
  }

  /* ---------- Public API ---------- */
  const MathTools = {};

  MathTools.getState = function (player) {
    return Object.assign({}, ensureScaffold(player));
  };

  /** The teacher's switch for a chart: true, false, or undefined for a guest (then only the child's own needs decide). */
  const allowed = (kind) => ((SD.save && SD.save.settings) || {})[kind === "mult" ? "toolMult" : "toolHundreds"];
  /** Never by itself, and no button, when the teacher has switched it off. */
  const wants = (kind, flag) => allowed(kind) !== false && !!(allowed(kind) || (SD.Access && SD.Access.is && SD.Access.is(flag)));

  MathTools.toolsForQuestion = function (q) {
    if (!q || q.subject !== "math" || q.pics && allowed("hundreds") != null) return [];
    const sc = ensureScaffold();
    const out = [];
    if (wants("hundreds", "hundredsChart") || sc.forcedHundreds && allowed("hundreds") !== false) out.push("hundreds");
    if (wants("mult", "multTable") || sc.forcedMult && allowed("mult") !== false) out.push("mult");
    return out;
  };

  /** Workspace Kit Set 2 manipulatives available for math questions in the full-screen workspace. */
  MathTools.manipulativesForQuestion = function (q) {
    if (!q || q.subject !== "math") return [];
    return SET2_TOOLS.slice();
  };

  /** M11 L-33 manipulatives (Geared Clock, Coins & Bills, Array/Area Grid, Fraction Circles) for math questions. */
  MathTools.manipulativesV2ForQuestion = function (q) {
    if (!q || q.subject !== "math") return [];
    return SET2B_TOOLS.slice();
  };

  /** All interactive dockable manipulatives (Set 2 + M11 L-33) for math questions. */
  MathTools.allManipulativesForQuestion = function (q) {
    if (!q || q.subject !== "math") return [];
    return SET2_TOOLS.concat(SET2B_TOOLS);
  };

  /** The open chart, for the one placement routine (Whiteboard.positionBoard). Null when none is open. */
  MathTools.dock = function () {
    if (!activeTool || !dockEl) return null;
    return {
      kind: activeTool, collapsed,
      place(r) {
        const panel = dockEl.querySelector(".mt-panel");
        dockEl.style.cssText = `left:${Math.round(r.x)}px;top:${Math.round(r.y)}px;width:${Math.round(r.w)}px`;
        if (panel) panel.style.height = collapsed ? "" : Math.round(r.h) + "px";
        if (panel) panel.classList.toggle("is-short", r.h < 260);
      }
    };
  };

  /** The Board and chart buttons on the banner depend on what the banner says (UI.banner calls this). */
  MathTools.syncButtons = function () { syncToolButtons(); };

  MathTools.positionDock = function () {
    if (!dockEl) return;
    if (!activeTool) { dockEl.hidden = true; return; }
    if (SD.Whiteboard && SD.Whiteboard.positionBoard && SD.Whiteboard.positionBoard()) return;
    // a game is running with no board: tucked away under the banner, at the right edge
    const b = $("banner"), hud = $("hud"), shown = b && b.classList.contains("show");
    const y = Math.max(76, hud && !hud.hidden ? hud.getBoundingClientRect().bottom + 10 : 0, shown ? b.offsetTop + b.offsetHeight + 12 : 0);
    const w = Math.min(collapsed ? 300 : 400, window.innerWidth - 24);
    MathTools.dock().place({ x: window.innerWidth - w - 12, y, w, h: Math.max(180, Math.min(420, window.innerHeight - y - 120)) });
  };

  MathTools.open = function (kind) {
    kind = normKind(kind);
    const valid = kind === "hundreds" || kind === "mult" || isManip(kind);
    if (!valid || (!isManip(kind) && allowed(kind) === false)) return false;
    const dock = ensureDock();
    if (!dock) return false;
    activeTool = kind;
    // it can open by itself during a game: then only its title bar, so it never covers an answer
    collapsed = inScene() && !SD.Whiteboard.isOpen();

    const title = $("mtTitle");
    const hcGrid = $("mtHundredsGrid");
    const mtGrid = $("mtMultGrid");
    const nlEl = $("mtNumLine");
    const fbEl = $("mtFracBars");
    const tfEl = $("mtTenFrame");
    const clkEl = $("mtClock");
    const cnEl = $("mtCoins");
    const arEl = $("mtArray");
    const fcEl = $("mtFracCircles");
    const clearBtn = $("mtClearMarksBtn");

    if (hcGrid) hcGrid.hidden = kind !== "hundreds";
    if (mtGrid) mtGrid.hidden = kind !== "mult";
    if (nlEl) nlEl.hidden = kind !== "numline";
    if (fbEl) fbEl.hidden = kind !== "fracbars";
    if (tfEl) tfEl.hidden = kind !== "tenframe";
    if (clkEl) clkEl.hidden = kind !== "clock";
    if (cnEl) cnEl.hidden = kind !== "coins";
    if (arEl) arEl.hidden = kind !== "array";
    if (fcEl) fcEl.hidden = kind !== "fraccircles";

    if (kind === "hundreds") {
      if (title) title.textContent = "💯 Hundreds Chart";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Clear Marks"; }
      setChipText("1–100");
    } else if (kind === "mult") {
      if (title) title.textContent = "✖️ Times Table";
      if (clearBtn) clearBtn.hidden = true;
      setChipText("Tap any row, column, or box");
    } else if (kind === "numline") {
      if (title) title.textContent = "📏 Number Line";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Reset"; }
      renderNumLine();
    } else if (kind === "fracbars") {
      if (title) title.textContent = "🧩 Fraction Bars";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Clear"; }
      renderFracBars();
    } else if (kind === "tenframe") {
      if (title) title.textContent = "❄️ Ten-Frame";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Clear"; }
      renderTenFrame();
    } else if (kind === "clock") {
      if (title) title.textContent = "🕐 Geared Clock";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Reset"; }
      renderClock();
    } else if (kind === "coins") {
      if (title) title.textContent = "🪙 Coins & Bills";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Clear"; }
      renderCoins();
    } else if (kind === "array") {
      if (title) title.textContent = "▦ Array Grid";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Reset"; }
      renderArray();
    } else if (kind === "fraccircles") {
      if (title) title.textContent = "◔ Fraction Circles";
      if (clearBtn) { clearBtn.hidden = false; clearBtn.textContent = "Clear"; }
      renderFracCircles();
    }

    syncCollapseUI();
    dock.hidden = false;
    dock.classList.add("open");
    MathTools.positionDock();
    syncToolButtons();
    requestAnimationFrame(() => { if (activeTool) MathTools.positionDock(); });     // the card may still be opening
    return true;
  };

  MathTools.close = function (kind) {
    if (kind) kind = normKind(kind);
    if (kind && activeTool && activeTool !== kind) return;
    stopHundredsAnimationOnly();
    activeTool = null;
    if (dockEl) {
      dockEl.classList.remove("open");
      dockEl.hidden = true;
    }
    if (SD.Whiteboard && SD.Whiteboard.positionBoard) SD.Whiteboard.positionBoard();
    syncToolButtons();
  };

  MathTools.toggle = function (kind) {
    kind = normKind(kind);
    if (activeTool === kind) MathTools.close(kind);
    else if (MathTools.open(kind)) { pauseForChart(); collapsed = false; syncCollapseUI(); MathTools.positionDock(); }
  };
  /** Older name, with the older ids, still used by the buttons in the cocoa order bubble. */
  MathTools.toggleTool = (id) => MathTools.toggle(normKind(id));

  MathTools.isOpen = function (kind) {
    return kind ? activeTool === normKind(kind) : !!activeTool;
  };

  /* ---------- Set 2 Manipulative Public APIs ---------- */
  MathTools.setNumberLine = function (opts) {
    opts = opts || {};
    if (opts.min != null) nlState.min = Math.round(+opts.min) || 0;
    if (opts.max != null) nlState.max = Math.max(nlState.min + 1, Math.round(+opts.max) || 20);
    if (opts.step != null) nlState.step = Math.max(1, Math.round(+opts.step) || 1);
    if ("start" in opts) {
      nlState.start = opts.start == null ? null : Math.max(nlState.min, Math.min(nlState.max, Math.round(+opts.start)));
    }
    if (Array.isArray(opts.hops)) {
      nlState.hops = opts.hops.map((h) => ({
        from: Math.max(nlState.min, Math.min(nlState.max, Math.round(+h.from))),
        to: Math.max(nlState.min, Math.min(nlState.max, Math.round(+h.to))),
        delta: Math.round(+h.delta)
      }));
    }
    renderNumLine();
    return MathTools.getNumberLineState();
  };

  MathTools.hopNumberLine = function (delta) {
    const d = Math.round(+delta || 0);
    if (!d) return false;
    if (nlState.start == null) nlState.start = d > 0 ? nlState.min : nlState.max;
    const from = nlCurrent();
    const to = from + d;
    if (to < nlState.min || to > nlState.max) {
      bumpSfx();
      announcePolite(`Cannot hop past ${to < nlState.min ? nlState.min : nlState.max}`);
      return false;
    }
    tapSfx();
    nlState.hops.push({ from, to, delta: d });
    renderNumLine();
    announcePolite(`Hopped ${d > 0 ? "forward" : "back"} ${Math.abs(d)} to ${to}`);
    return true;
  };

  MathTools.undoNumberLineHop = function () {
    if (nlState.hops.length) nlState.hops.pop();
    else nlState.start = null;
    renderNumLine();
    return MathTools.getNumberLineState();
  };

  MathTools.resetNumberLine = function () {
    nlState.start = null;
    nlState.hops = [];
    renderNumLine();
    announcePolite("Number line cleared");
    return MathTools.getNumberLineState();
  };

  MathTools.getNumberLineState = function () {
    return {
      min: nlState.min,
      max: nlState.max,
      step: nlState.step,
      start: nlState.start,
      current: nlCurrent(),
      hops: nlState.hops.map((h) => Object.assign({}, h)),
      equation: nlEquationText()
    };
  };

  MathTools.setFractionActiveRow = function (rowIdx) {
    const idx = Math.max(0, Math.min(fbState.rows.length - 1, Math.round(+rowIdx || 0)));
    fbState.activeRow = idx;
    renderFracBars();
    return idx;
  };

  MathTools.addFractionTile = function (denom, rowIdx) {
    const d = Math.round(+denom || 0);
    if (FRAC_DENOMS.indexOf(d) < 0) return false;
    const r = rowIdx == null ? fbState.activeRow : Math.max(0, Math.min(fbState.rows.length - 1, Math.round(+rowIdx || 0)));
    const row = fbState.rows[r];
    if (rowSum24(row) + Math.round(24 / d) > 24) {
      bumpSfx();
      announcePolite(`One-${d === 1 ? "whole" : FRAC_META[d].word.replace("one-", "")} does not fit in Row ${r + 1}`);
      return false;
    }
    fbState.history.push({ rows: fbState.rows.map((x) => x.slice()), activeRow: fbState.activeRow });
    if (fbState.history.length > 50) fbState.history.shift();
    fbState.activeRow = r;
    row.push(d);
    tapSfx();
    renderFracBars();
    announcePolite(`Added ${FRAC_META[d].word} to Row ${r + 1}, now ${formatFracSum(row)}`);
    return true;
  };

  MathTools.removeFractionTile = function (rowIdx, tileIdx) {
    const r = Math.round(+rowIdx || 0);
    const t = Math.round(+tileIdx || 0);
    if (!fbState.rows[r] || t < 0 || t >= fbState.rows[r].length) return false;
    fbState.history.push({ rows: fbState.rows.map((x) => x.slice()), activeRow: fbState.activeRow });
    if (fbState.history.length > 50) fbState.history.shift();
    const removed = fbState.rows[r].splice(t, 1)[0];
    renderFracBars();
    announcePolite(`Removed ${FRAC_META[removed].word} from Row ${r + 1}`);
    return true;
  };

  MathTools.clearFractionBars = function () {
    if (fbState.rows.some((r) => r.length)) {
      fbState.history.push({ rows: fbState.rows.map((x) => x.slice()), activeRow: fbState.activeRow });
    }
    fbState.rows = fbState.rows.map(() => []);
    renderFracBars();
    announcePolite("Fraction bars cleared");
    return MathTools.getFractionBarsState();
  };

  MathTools.getFractionBarsState = function () {
    const sums = fbState.rows.map((row) => {
      const s24 = rowSum24(row);
      const g = gcd(s24, 24);
      return { num: s24 ? s24 / g : 0, den: s24 ? 24 / g : 1, twentyFourths: s24, label: formatFracSum(row) };
    });
    const s0 = sums[0] ? sums[0].twentyFourths : 0;
    const s1 = sums[1] ? sums[1].twentyFourths : 0;
    const relation = !s0 || !s1 ? null : s0 === s1 ? "=" : s0 > s1 ? ">" : "<";
    return {
      denoms: FRAC_DENOMS.slice(),
      activeRow: fbState.activeRow,
      rows: fbState.rows.map((r) => r.slice()),
      sums,
      relation,
      summary: compareFracRows()
    };
  };

  MathTools.toggleTenFrameCell = function (idx, color) {
    const i = Math.round(+idx);
    const limit = tfState.frames * 10;
    if (i < 0 || i >= limit) return false;
    const c = color === "gold" || color === "blue" ? color : tfState.color;
    tfState.cells[i] = tfState.cells[i] ? null : c;
    tapSfx();
    renderTenFrame();
    announcePolite(tfSummaryText());
    return !!tfState.cells[i];
  };

  MathTools.addTenFrameCounter = function (color) {
    const limit = tfState.frames * 10;
    const c = color === "gold" || color === "blue" ? color : tfState.color;
    for (let i = 0; i < limit; i++) {
      if (!tfState.cells[i]) {
        tfState.cells[i] = c;
        tapSfx();
        renderTenFrame();
        announcePolite(tfSummaryText());
        return i;
      }
    }
    bumpSfx();
    announcePolite(`All ${limit} slots are full`);
    return -1;
  };

  MathTools.setTenFrameMode = function (frames) {
    tfState.frames = frames === 2 ? 2 : 1;
    if (tfState.frames === 1) {
      for (let i = 10; i < 20; i++) tfState.cells[i] = null;
    }
    renderTenFrame();
    announcePolite(tfState.frames === 2 ? "Double ten-frame for 20" : "Single ten-frame for 10");
    return MathTools.getTenFrameState();
  };

  MathTools.setTenFrameCount = function (blueCount, goldCount) {
    const limit = tfState.frames * 10;
    const b = Math.max(0, Math.min(limit, Math.round(+blueCount || 0)));
    const g = Math.max(0, Math.min(limit - b, Math.round(+goldCount || 0)));
    for (let i = 0; i < 20; i++) {
      tfState.cells[i] = i < b ? "blue" : i < b + g ? "gold" : null;
    }
    renderTenFrame();
    return MathTools.getTenFrameState();
  };

  MathTools.clearTenFrame = function () {
    for (let i = 0; i < 20; i++) tfState.cells[i] = null;
    renderTenFrame();
    announcePolite("Ten-frame cleared");
    return MathTools.getTenFrameState();
  };

  MathTools.getTenFrameState = function () {
    const c = tfCounts();
    return {
      frames: tfState.frames,
      color: tfState.color,
      cells: tfState.cells.slice(0, c.limit),
      blue: c.blue,
      gold: c.gold,
      total: c.total,
      toTen: c.toTen,
      summary: tfSummaryText()
    };
  };

  /* ---------- M11 L-33 Manipulative Public APIs ---------- */
  MathTools.setClock = function (hour, minute) {
    const h = Math.round(+hour || 12);
    const m = Math.round(+minute || 0);
    clkState.totalMin = ((((h % 12) * 60) + m) % 720 + 720) % 720;
    renderClock();
    return clkRead();
  };

  MathTools.stepClock = function (deltaMinutes) {
    const d = Math.round(+deltaMinutes || 0);
    if (!d) return clkRead();
    tapSfx();
    clkState.totalMin = ((clkState.totalMin + d) % 720 + 720) % 720;
    renderClock();
    const st = clkRead();
    announcePolite(st.showTime ? `Clock set to ${st.timeText}` : `Moved clock hands ${d > 0 ? "forward" : "back"} ${Math.abs(d)} minutes`);
    return st;
  };

  MathTools.setClockShowTime = function (on) {
    clkState.showTime = !!on;
    renderClock();
    const st = clkRead();
    announcePolite(st.showTime ? `Showing time: ${st.timeText}` : "Digital time hidden");
    return st.showTime;
  };

  MathTools.resetClock = function () {
    clkState.totalMin = 0;
    clkState.showTime = false;
    renderClock();
    announcePolite("Clock reset to 12:00, time hidden");
    return clkRead();
  };

  MathTools.getClockState = function () {
    return clkRead();
  };

  MathTools.addCoin = function (cents) {
    const c = Math.round(+cents || 0);
    if (COIN_DENOMS.indexOf(c) < 0) return false;
    coinState.mat.push({ id: coinState.nextId++, cents: c });
    tapSfx();
    renderCoins();
    announcePolite(`Added ${COIN_META[c].name} to mat`);
    return true;
  };

  MathTools.removeCoin = function (index) {
    const idx = Math.round(+index);
    if (idx < 0 || idx >= coinState.mat.length) return false;
    const removed = coinState.mat.splice(idx, 1)[0];
    renderCoins();
    announcePolite(`Removed ${COIN_META[removed.cents].name} from mat`);
    return true;
  };

  MathTools.setCoinsShowTotal = function (on) {
    coinState.showTotal = !!on;
    renderCoins();
    const total = coinTotalCents();
    announcePolite(coinState.showTotal ? `Total is ${formatCents(total)}` : "Total hidden");
    return coinState.showTotal;
  };

  MathTools.clearCoins = function () {
    coinState.mat = [];
    coinState.showTotal = false;
    renderCoins();
    announcePolite("Counting mat cleared");
    return MathTools.getCoinsState();
  };

  MathTools.getCoinsState = function () {
    const totalCents = coinTotalCents();
    const totalFormatted = formatCents(totalCents);
    return {
      denoms: COIN_DENOMS.slice(),
      items: coinState.mat.map((it) => Object.assign({}, it)),
      count: coinState.mat.length,
      totalCents,
      totalFormatted,
      showTotal: coinState.showTotal,
      displayText: coinState.showTotal ? totalFormatted : "Total hidden"
    };
  };

  MathTools.setArrayGrid = function (rows, cols) {
    arrState.rows = Math.max(1, Math.min(10, Math.round(+rows || 1)));
    arrState.cols = Math.max(1, Math.min(10, Math.round(+cols || 1)));
    renderArray();
    announcePolite(`${arrState.rows} by ${arrState.cols} array`);
    return MathTools.getArrayGridState();
  };

  MathTools.stepArrayRows = function (delta) {
    return MathTools.setArrayGrid(arrState.rows + Math.round(+delta || 0), arrState.cols);
  };

  MathTools.stepArrayCols = function (delta) {
    return MathTools.setArrayGrid(arrState.rows, arrState.cols + Math.round(+delta || 0));
  };

  MathTools.setArrayShowCount = function (on) {
    arrState.showCount = !!on;
    renderArray();
    const st = MathTools.getArrayGridState();
    announcePolite(st.showCount ? st.displayText : "Count hidden");
    return st.showCount;
  };

  MathTools.resetArrayGrid = function () {
    arrState.rows = 1;
    arrState.cols = 1;
    arrState.showCount = false;
    renderArray();
    announcePolite("Array grid reset");
    return MathTools.getArrayGridState();
  };

  MathTools.getArrayGridState = function () {
    const rows = arrState.rows, cols = arrState.cols, total = rows * cols;
    const label = `${rows} × ${cols}`;
    return {
      rows, cols, total,
      showCount: arrState.showCount,
      label,
      displayText: arrState.showCount ? `${label} = ${total}` : label
    };
  };

  MathTools.setFractionCircleDenom = function (circleIdx, denom) {
    const cIdx = Math.round(+circleIdx || 0);
    const d = Math.round(+denom || 0);
    if (!fcState.circles[cIdx] || FC_DENOMS.indexOf(d) < 0) return false;
    fcState.circles[cIdx].denom = d;
    fcState.circles[cIdx].shaded = new Array(d).fill(false);
    renderFracCircles();
    announcePolite(`Circle ${cIdx + 1} split into ${d} equal parts`);
    return true;
  };

  MathTools.toggleFractionCircleWedge = function (circleIdx, wedgeIdx) {
    const cIdx = Math.round(+circleIdx || 0);
    const wIdx = Math.round(+wedgeIdx || 0);
    const c = fcState.circles[cIdx];
    if (!c || wIdx < 0 || wIdx >= c.denom) return false;
    c.shaded[wIdx] = !c.shaded[wIdx];
    tapSfx();
    renderFracCircles();
    const st = fcStats(cIdx);
    announcePolite(`Circle ${cIdx + 1} is now ${st.valueLabel}`);
    return c.shaded[wIdx];
  };

  MathTools.setFractionCircleShadedCount = function (circleIdx, count) {
    const cIdx = Math.round(+circleIdx || 0);
    const c = fcState.circles[cIdx];
    if (!c) return false;
    const n = Math.max(0, Math.min(c.denom, Math.round(+count || 0)));
    c.shaded = c.shaded.map((_, i) => i < n);
    renderFracCircles();
    return true;
  };

  MathTools.setFractionCircleCompare = function (on) {
    fcState.compare = !!on;
    renderFracCircles();
    announcePolite(fcState.compare ? "Comparing two fraction circles" : "Showing one fraction circle");
    return fcState.compare;
  };

  MathTools.clearFractionCircles = function () {
    fcState.circles.forEach((c) => { c.shaded = new Array(c.denom).fill(false); });
    renderFracCircles();
    announcePolite("Fraction circles cleared");
    return MathTools.getFractionCirclesState();
  };

  MathTools.getFractionCirclesState = function () {
    const c0 = fcStats(0);
    const c1 = fcStats(1);
    const lhs = c0.num * c1.denom;
    const rhs = c1.num * c0.denom;
    const relation = !fcState.compare || (!c0.num && !c1.num) ? null : lhs === rhs ? "=" : lhs > rhs ? ">" : "<";
    const equivalent = !!(fcState.compare && c0.num > 0 && c1.num > 0 && lhs === rhs);
    return {
      denoms: FC_DENOMS.slice(),
      compare: fcState.compare,
      circles: [c0, c1],
      relation,
      equivalent,
      summary: fcCompareSummary()
    };
  };

  function stopHundredsAnimationOnly() {
    animToken++;
    clearTimeout(animTimer);
    animTimer = null;
    clearHundredsMarks(false);
  }

  MathTools.stopAnimations = function () {
    stopHundredsAnimationOnly();
    if (SD.Whiteboard && typeof SD.Whiteboard.stopAnimation === "function") {
      SD.Whiteboard.stopAnimation();
    }
  };

  MathTools.hideAll = function () {
    lastShownQ = null;
    curQ = null;
    MathTools.stopAnimations();
    MathTools.close();
    syncToolButtons(null);
  };

  /**
   * Highlight (r, c) on the 1–12 × 1–12 multiplication table with row/col guides and a bright pulse.
   */
  MathTools.highlightMultCell = function (r, c) {
    if (typeof document !== "undefined") {
      if (activeTool !== "mult") MathTools.open("mult");
      else if (collapsed) { collapsed = false; syncCollapseUI(); MathTools.positionDock(); }
      selectMultProduct(Math.round(+r || 0), Math.round(+c || 0), true);
    }
  };

  /**
   * Non-blocking Hundreds Chart walkthrough: highlights start in golden-blue, jumps by tens (±10),
   * hops by ones (±1) with gentle chimes and step narration, and pulses emerald on the answer.
   */
  MathTools.animateHundredsSolution = function (start, delta, opts) {
    stopHundredsAnimationOnly();
    if (curQ) return Promise.resolve();        // it ends on the answer: never while a question is up
    opts = opts || {};
    const myToken = animToken;
    const s = Math.max(1, Math.min(100, Math.round(+start || 1)));
    const d = Math.round(+delta || 0);
    const target = Math.max(1, Math.min(100, s + d));

    if (typeof document !== "undefined") {
      MathTools.open("hundreds");
      clearHundredsMarks(false);
      if (hcCells[s]) hcCells[s].classList.add("is-start");
      setChipText(`Start at ${s}`);
    }

    const tensCount = Math.trunc(d / 10);
    const tensStep = d >= 0 ? 10 : -10;
    const onesRem = d - tensCount * 10;
    const onesStep = d >= 0 ? 1 : -1;

    const tenPoints = [];
    let cur = s;
    for (let i = 0; i < Math.abs(tensCount); i++) {
      const nxt = cur + tensStep;
      if (nxt < 1 || nxt > 100) break;
      cur = nxt;
      tenPoints.push(cur);
    }

    const onePoints = [];
    for (let i = 0; i < Math.abs(onesRem); i++) {
      const nxt = cur + onesStep;
      if (nxt < 1 || nxt > 100) break;
      cur = nxt;
      onePoints.push(cur);
    }

    // Build natural spoken narration
    const parts = [`Start at ${s}.`];
    if (tenPoints.length) {
      const dirWord = d >= 0 ? "down" : "up";
      parts.push(`Jump ${dirWord} ${tenPoints.length} ${tenPoints.length === 1 ? "ten" : "tens"}: ${tenPoints.join(", ")}.`);
    }
    if (onePoints.length) {
      const dirWord = d >= 0 ? "hop" : "hop back";
      parts.push(`Now ${dirWord} ${onePoints.length} ${onePoints.length === 1 ? "one" : "ones"}: ${onePoints.join(", ")}!`);
    }
    if (!tenPoints.length && !onePoints.length) {
      parts.push(`Answer is ${cur}.`);
    }
    const narration = parts.join(" ");

    if (opts.speak !== false && SD.A && typeof SD.A.say === "function" && SD.A.on !== false) {
      try { SD.A.say(narration, !!opts.forceSpeak); } catch (_) {}
    }

    const allSteps = tenPoints.map((v) => ({ val: v, isTen: true }))
      .concat(onePoints.map((v) => ({ val: v, isTen: false })));

    const calm = !!(SD.Access && SD.Access.is && SD.Access.is("sensoryCalm"));
    const stepWait = (isTen) => (calm ? (isTen ? 680 : 500) : (isTen ? 540 : 380));

    const sleepStep = (ms) => new Promise((resolve) => {
      if (myToken !== animToken) { resolve(false); return; }
      animTimer = setTimeout(() => resolve(myToken === animToken), ms);
    });

    const run = async () => {
      if (!(await sleepStep(420))) return;
      for (let i = 0; i < allSteps.length; i++) {
        if (myToken !== animToken) return;
        const step = allSteps[i];
        const isLast = i === allSteps.length - 1;
        if (typeof document !== "undefined" && hcCells[step.val]) {
          hcCells[step.val].classList.add(isLast ? "is-ans" : "is-step");
        }
        setChipText(isLast ? `${s} ${d >= 0 ? "+" : "−"} ${Math.abs(d)} = ${step.val}` : `At ${step.val}…`);
        playStepSound(step.isTen, isLast);
        if (!(await sleepStep(stepWait(step.isTen)))) return;
      }
      if (!allSteps.length && typeof document !== "undefined" && hcCells[target]) {
        hcCells[target].classList.add("is-ans");
        setChipText(`${s} = ${target}`);
        playStepSound(false, true);
      }
      if (myToken === animToken && typeof opts.onDone === "function") {
        opts.onDone(cur, narration);
      }
    };

    const p = run();
    p.stop = stopHundredsAnimationOnly;
    return p;
  };

  /* ---------- Struggling-Learner Scaffolding Lifecycle ---------- */
  /**
   * Update scaffolding state when student finishes a question (firstTry correct = true/false).
   */
  MathTools.onAnswer = function (q, correct) {
    const sc = ensureScaffold();
    const { isAddSub, isMultDiv } = classifyQuestion(q);
    let changed = false;

    if (isAddSub) {
      changed = true;
      if (correct === false) {
        sc.addSubHit = 0;
        sc.addSubMiss++;
        if (!sc.forcedHundreds && sc.addSubMiss >= 5 && allowed("hundreds") !== false) {
          sc.forcedHundreds = true;
          sc.addSubMiss = 0;
          sc.addSubHit = 0;
          persistScaffold();
          MathTools.open("hundreds");
          notifyCalm("Here's a Hundreds Chart helper while you practice!");
          syncToolButtons(q);
          return MathTools.getState();
        } else if (sc.forcedHundreds && sc.addSubMiss >= 5) {
          sc.hundredsGuideLeft = 3;
          sc.addSubMiss = 0;
        }
      } else if (correct === true) {
        sc.addSubHit++;
        if (sc.forcedHundreds && sc.addSubHit >= 5) {
          sc.forcedHundreds = false;
          sc.addSubHit = 0;
          sc.addSubMiss = 0;
        }
      }
    } else if (isMultDiv) {
      changed = true;
      if (correct === false) {
        sc.multDivHit = 0;
        sc.multDivMiss++;
        if (!sc.forcedMult && sc.multDivMiss >= 5 && allowed("mult") !== false) {
          sc.forcedMult = true;
          sc.multDivMiss = 0;
          sc.multDivHit = 0;
          persistScaffold();
          MathTools.open("mult");
          notifyCalm("Here's a Multiplication Table helper while you practice!");
          syncToolButtons(q);
          return MathTools.getState();
        } else if (sc.forcedMult && sc.multDivMiss >= 3) {
          sc.multGuideLeft = 3;
          sc.multDivMiss = 0;
        }
      } else if (correct === true) {
        sc.multDivHit++;
        if (sc.forcedMult && sc.multDivHit >= 5) {
          sc.forcedMult = false;
          sc.multDivHit = 0;
          sc.multDivMiss = 0;
        }
      }
    }

    if (changed) {
      persistScaffold();
      syncToolButtons(q);
    }
    return MathTools.getState();
  };

  /**
   * Respond to a newly displayed question: sync buttons, auto-open forced charts,
   * and keep the chart open while hundredsGuideLeft / multGuideLeft > 0. The guided walkthroughs themselves are off:
   * they end on the answer, so they belong after the child has answered.
   */
  MathTools.onQuestionShow = function (q) {
    if (!q || q.subject !== "math") {
      MathTools.hideAll();
      return;
    }
    if (q === lastShownQ) {
      syncToolButtons(q);
      if (activeTool) MathTools.positionDock();
      return;
    }
    lastShownQ = q;
    curQ = q;
    MathTools.stopAnimations();

    const sc = ensureScaffold();
    const { isAddSub, isMultDiv } = classifyQuestion(q);
    syncToolButtons(q);

    if (isAddSub) {
      if (sc.hundredsGuideLeft > 0) {
        sc.hundredsGuideLeft--;
        persistScaffold();
        MathTools.open("hundreds");
        return;
      }
      if (sc.forcedHundreds) {
        MathTools.open("hundreds");
        return;
      }
    }

    if (isMultDiv) {
      if (sc.multGuideLeft > 0) {
        sc.multGuideLeft--;
        persistScaffold();
        MathTools.open("mult");
        return;
      }
      if (sc.forcedMult) {
        MathTools.open("mult");
        return;
      }
    }

    // Close auto-opened helper if no longer forced on this question type
    if (activeTool === "hundreds" && !sc.forcedHundreds && !wants("hundreds", "hundredsChart")) {
      MathTools.close("hundreds");
    } else if (activeTool === "mult" && !sc.forcedMult && !wants("mult", "multTable")) {
      MathTools.close("mult");
    } else if (isManip(activeTool)) {
      MathTools.close();
    } else if (activeTool) {
      MathTools.positionDock();
    }
  };

  if (SD.Access && typeof SD.Access.onChange === "function") {
    accessUnsub = SD.Access.onChange(() => {
      if (curQ) syncToolButtons(curQ);
    });
  }

  SD.MathTools = MathTools;
})(window.SD = window.SD || {});
