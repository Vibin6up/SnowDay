/* Snow Day: naming a pet by picking from the big list (js/core/pet_names.js, D104). Nothing is typed, so nothing opens a keyboard
   or zooms the page. Fetched with the list when a child first taps the name button in the closet (js/core/ui.js).
   SD.PetPicker.open({ pic: html, kind: "Fox", name: "Mochi", onPick(name), onClose() })   a tap on a name keeps it at once.
   Twelve names at a time: few enough for a switch, big enough for a finger. */
(function (SD) {
  "use strict";
  const A = SD.A, U = SD.U, PAGE = 12, NAMES = SD.PET_NAMES, PAGES = Math.ceil(NAMES.length / PAGE);
  const CSS = `
#petNames{z-index:55}
.pn-card{width:min(860px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;padding:14px 18px 18px}
.pn-head{display:flex;align-items:center;gap:14px}
.pn-pic{flex:none;width:72px;height:72px;border-radius:20px;border:3px solid var(--ink);background:var(--ice);overflow:hidden;display:grid;place-items:center}
.pn-pic img{width:100%;height:100%;object-fit:cover}
.pn-head h2{flex:1;min-width:0;margin:0;font:700 clamp(24px,3.4vw,38px)/1.1 var(--display);overflow-wrap:anywhere}
.pn-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;min-height:0;overflow-y:auto;touch-action:pan-y;padding:3px 3px 7px}
.pn-name{min-height:58px;padding:4px 6px;border:3px solid var(--ink);border-radius:18px;background:var(--paper);box-shadow:0 4px 0 var(--ink),var(--hi);font:600 clamp(16px,2vw,23px)/1.05 var(--display);color:var(--ink)}
.pn-name:active{transform:translateY(3px);box-shadow:0 1px 0 var(--ink)}
.pn-name[aria-pressed="true"]{background:linear-gradient(180deg,#ffe998,#ffcf4a);box-shadow:0 4px 0 var(--ink),0 0 0 4px rgba(255,207,74,.6)}
.pn-foot{display:flex;align-items:center;justify-content:center;gap:10px}
.pn-foot .btn{padding:0 18px;white-space:nowrap}
.pn-foot .pn-done{margin-left:auto}
@media (max-width:620px){.pn-card{padding:12px 10px 16px}.pn-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pn-name{min-height:52px;padding:4px 2px;font-size:15px}.pn-foot{gap:8px;flex-wrap:wrap}.pn-foot .btn.small{padding:0 14px}}
@media (max-height:480px){#petNames{padding-top:8px;padding-bottom:12px}.pn-card{gap:6px;padding:8px 12px 12px}.pn-pic{width:46px;height:46px;border-radius:14px}.pn-head h2{font-size:23px}.pn-grid{grid-template-columns:repeat(6,minmax(0,1fr))}.pn-name{min-height:50px;font-size:15px;padding:4px 2px}.pn-foot .btn.small{min-height:46px;font-size:17px}}
`;
  let box = null, o = null, page = 0, back = null;
  const $q = (s) => box.querySelector(s);
  function build() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    box = document.createElement("section"); box.className = "screen dim"; box.id = "petNames"; box.hidden = true;
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "pnHead");
    box.innerHTML = `<div class="card pn-card"><div class="pn-head"><span class="pn-pic" aria-hidden="true"></span><h2 id="pnHead" aria-live="polite"></h2></div>
      <div class="pn-grid"></div>
      <div class="pn-foot"><button type="button" class="btn white small pn-prev" aria-label="Names before these">◀</button><button type="button" class="btn small pn-mix">🎲 Surprise me!</button><button type="button" class="btn white small pn-next" aria-label="More names">▶</button><button type="button" class="btn green small pn-done">Done</button></div></div>`;
    document.body.appendChild(box);
    const turn = (d) => () => { A.unlock(); A.sfx.tap(); page = (page + d + PAGES) % PAGES; draw(); if (d < 0) $q(".pn-prev").focus({ preventScroll: true }); else $q(".pn-next").focus({ preventScroll: true }); };
    $q(".pn-prev").onclick = turn(-1); $q(".pn-next").onclick = turn(1);
    $q(".pn-mix").onclick = () => {
      let n; do n = NAMES[Math.floor(Math.random() * NAMES.length)]; while (n === o.name);
      page = Math.floor(NAMES.indexOf(n) / PAGE); pick(n); $q(".pn-mix").focus({ preventScroll: true });
    };
    $q(".pn-done").onclick = () => { A.unlock(); A.sfx.tap(); close(); };
    // the closet behind must not hear these keys (A and D turn the child there)
    window.addEventListener("keydown", (e) => {
      if (box.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      const all = Array.from(box.querySelectorAll("button")), at = all.indexOf(document.activeElement);
      const cols = getComputedStyle($q(".pn-grid")).gridTemplateColumns.split(" ").length, by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab" || by) { e.preventDefault(); const d = by || (e.shiftKey ? -1 : 1); all[by && Math.abs(by) > 1 ? U.clamp(at + d, 0, all.length - 1) : (at + d + all.length) % all.length].focus(); }
      else if (e.key === "Enter" || e.key === " ") { if (at >= 0) return; e.preventDefault(); }
      e.stopPropagation();
    }, true);
  }
  function title() { $q("#pnHead").textContent = o.name ? o.name : `Name your ${o.kind}!`; }
  function draw() {
    const g = $q(".pn-grid"); g.innerHTML = "";
    NAMES.slice(page * PAGE, page * PAGE + PAGE).forEach((n) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "pn-name"; b.textContent = n;
      b.setAttribute("aria-pressed", String(n === o.name)); b.onclick = () => pick(n); g.appendChild(b);
    });
    title(); scan();
  }
  function pick(n) {
    A.unlock(); A.sfx.tap(); o.name = n; o.onPick(n); A.say(n, true); draw();
    const b = Array.from(box.querySelectorAll(".pn-name")).find((x) => x.textContent === n); if (b) b.focus({ preventScroll: true });
  }
  /** One switch: the scanner goes round the buttons, "Done" and "Surprise me!" first. */
  function scan() {
    const Acc = SD.Access; if (!Acc || !Acc.is("switchScan") || box.hidden) return;
    Acc.startScan([$q(".pn-mix"), $q(".pn-done")].concat(Array.from(box.querySelectorAll(".pn-name")), $q(".pn-next"), $q(".pn-prev")), (b) => { b.click(); if (!box.hidden && !Acc.isScanning()) scan(); });
  }
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true; if (SD.Access) SD.Access.stopScan();
    if (back && back.isConnected) back.focus({ preventScroll: true }); if (o.onClose) o.onClose(); o = back = null;
  }
  SD.PetPicker = {
    open(opts) {
      if (!box) build();
      o = Object.assign({}, opts); back = document.activeElement;
      const i = NAMES.indexOf(o.name); page = i >= 0 ? Math.floor(i / PAGE) : Math.floor(Math.random() * PAGES);
      $q(".pn-pic").innerHTML = o.pic || ""; box.hidden = false; draw(); $q(".pn-mix").focus({ preventScroll: true });
      A.say(o.name ? `${o.name}. Pick a new name, or tap Done.` : `Pick a name for your ${o.kind}!`, true);
    },
    close, isOpen: () => !!box && !box.hidden
  };
})(window.SD);
