/* Snow Day core: Interactive Math Accommodations (1–100 Hundreds Chart, 1–12×12 Multiplication Table)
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
  let activeTool = null; // "hundreds" | "mult" | null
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

  /* ---------- DOM Creation & Positioning ---------- */
  function ensureDock() {
    if (typeof document === "undefined" || !document.body) return null;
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
        '  </div>',
        '</div>'
      ].join("\n");

      buildHundredsGrid();
      buildMultGrid();

      const clearBtn = $("mtClearMarksBtn");
      if (clearBtn) {
        clearBtn.onclick = (e) => {
          e.stopPropagation();
          if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
          clearHundredsMarks(true);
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
    if (kind !== "hundreds" && kind !== "mult" || allowed(kind) === false) return false;
    const dock = ensureDock();
    if (!dock) return false;
    activeTool = kind;
    // it can open by itself during a game: then only its title bar, so it never covers an answer
    collapsed = inScene() && !SD.Whiteboard.isOpen();

    const title = $("mtTitle");
    const hcGrid = $("mtHundredsGrid");
    const mtGrid = $("mtMultGrid");
    const clearBtn = $("mtClearMarksBtn");

    if (kind === "hundreds") {
      if (title) title.textContent = "💯 Hundreds Chart";
      if (hcGrid) hcGrid.hidden = false;
      if (mtGrid) mtGrid.hidden = true;
      if (clearBtn) clearBtn.hidden = false;
      setChipText("1–100");
    } else {
      if (title) title.textContent = "✖️ Times Table";
      if (hcGrid) hcGrid.hidden = true;
      if (mtGrid) mtGrid.hidden = false;
      if (clearBtn) clearBtn.hidden = true;
      setChipText("Tap any row, column, or box");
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
    if (activeTool === kind) MathTools.close(kind);
    else { MathTools.open(kind); pauseForChart(); collapsed = false; syncCollapseUI(); MathTools.positionDock(); }
  };
  /** Older name, with the older ids, still used by the buttons in the cocoa order bubble. */
  MathTools.toggleTool = (id) => MathTools.toggle({ hundredsChart: "hundreds", multTable: "mult" }[id] || id);

  MathTools.isOpen = function (kind) {
    return kind ? activeTool === kind : !!activeTool;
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
