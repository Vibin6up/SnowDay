/* Mini-game: Porch Jingle Beat Studio (id: "studio").
   Creative + Academic loop:
     Phase 1 — Earn Studio Time & Instruments: 3-question round via ctx.ask({ count: 3 }).
      Right answers unlock instruments (celesta, marimba, synth, bass, sleigh); 3/3 unlocks all 5. The instrument of the
      saved jingle is always unlocked. No composing timer: the class session timer does that job.
       Coins: right answers pay at once; the first jingle of the day that the child changed pays a bonus. So does every round,
       for work on the tune: beats heard while it is new (each change makes the next 16 beats new). Waiting earns nothing.
     Phase 2 — Interactive Pentatonic Beat Grid Overlay:
       8-step (grades 1-2) or 16-step (grades 3-5, toggleable 8/16) step sequencer:
         - 5 pentatonic melody rows (degrees 4,3,2,1,0 -> La, So, Mi, Re, Do)
         - 1 Sleigh-Bell / Drum percussion row (inst: "perc")
       Controls: instrument pills, tempo toggle (Slow 88 / Cozy 112 / Peppy 136 BPM),
       Play/Stop, Cozy Idea, Undo, Clear, and Save to My Porch! (SD.save.setPorch({ jingle })).
   Performance: 27 draw calls (<= budget callsMax 28; static cabin/stage/bench in 1 merged mesh, 5 xylophone bars,
   1 sleigh drum head, 1 glow mesh, 1 unified stage-FX/halo/glass mesh, 1 Points note/sparkle atlas, S.ground, S.mountains, S.forest).
   Test hook (harmless when unset): window.SD_STUDIO_TEST = { skipQuestions, auto }. */
(function (SD) {
  "use strict";

  const STAGE_Y = 0.34;
  const KID_POS = { x: -1.85, z: 0.45, face: 0.24 };
  const BENCH_POS = { x: 1.35, z: 0.45 };
  const DRUM_POS = { x: 3.35, z: 0.55 };
  const CAM_POS = [0, 3.55, 10.6];
  const CAM_LOOK = [0, -0.35, 0];

  const NEW_BEATS = 16;   // how many beats a change to the tune stays new
  const PENT = [0, 2, 4, 7, 9]; // major pentatonic semitones from root (MIDI 72 = C5)
  const TEMPOS = [
    { bpm: 88, label: "Slow", icon: "🐢" },
    { bpm: 112, label: "Cozy", icon: "☕" },
    { bpm: 136, label: "Peppy", icon: "⚡" }
  ];
  const INSTRUMENTS = [
    { id: "celesta", label: "Celesta Bells", short: "Celesta", icon: "✨", req: 0 },
    { id: "marimba", label: "Cozy Marimba", short: "Marimba", icon: "🪵", req: 1 },
    { id: "synth", label: "Snow Synth", short: "Synth", icon: "❄️", req: 1 },
    { id: "bass", label: "Warm Bass", short: "Bass", icon: "🎸", req: 2 },
    { id: "sleigh", label: "Sleigh Bells", short: "Sleigh", icon: "🔔", req: 3 }
  ];
  // Top-to-bottom rows: high La (4) down to Do (0), matching xylophone bars left-to-right (0..4)
  const MEL_ROWS = [
    { deg: 4, sol: "La", note: "A5", c1: "#cfa4ff", c2: "#9e68f0", hex: 0xb788ff },
    { deg: 3, sol: "So", note: "G5", c1: "#8cd4ff", c2: "#3f9be8", hex: 0x57b8ff },
    { deg: 2, sol: "Mi", note: "E5", c1: "#7be6a6", c2: "#32ab68", hex: 0x5ad48a },
    { deg: 1, sol: "Re", note: "D5", c1: "#ffd37a", c2: "#f09928", hex: 0xffb84d },
    { deg: 0, sol: "Do", note: "C5", c1: "#ff95a1", c2: "#e0495d", hex: 0xff6b7a }
  ];

  const CSS = `
#sdStudioLayer{position:fixed;inset:0;pointer-events:none;z-index:23}
#sdStudioLayer .bs-dock{
  position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);transform:translateX(-50%);
  width:min(1320px,calc(100vw - 24px));max-height:calc(100vh - 295px);overflow:hidden;pointer-events:auto;
  display:flex;flex-direction:column;gap:clamp(6px,.85vh,10px);padding:clamp(9px,1.2vh,14px) clamp(10px,1.4vw,18px);
  background:var(--paper,linear-gradient(180deg,#fff,#e8f3fe));border:4px solid var(--ink,#1d2b4f);border-radius:26px;
  box-shadow:0 7px 0 var(--ink,#1d2b4f),var(--soft,0 14px 26px rgba(22,40,92,.24)),var(--hi,inset 0 3px 0 rgba(255,255,255,.75));
  animation:bsSlideUp .38s cubic-bezier(.2,1.25,.4,1) both;
}
#sdStudioLayer .bs-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
#sdStudioLayer .bs-insts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#sdStudioLayer .bs-pill{
  display:inline-flex;align-items:center;gap:6px;min-height:clamp(34px,4.2vh,44px);padding:0 clamp(10px,.9vw,14px);
  border:3px solid var(--ink,#1d2b4f);border-radius:999px;background:var(--paper,#fff);
  box-shadow:0 3px 0 var(--ink,#1d2b4f),var(--hi,inset 0 2px 0 rgba(255,255,255,.75));
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(13px,1.02vw,16px);line-height:1;
  color:var(--ink,#1d2b4f);white-space:nowrap;transition:transform .08s,box-shadow .08s,filter .12s;
}
#sdStudioLayer .bs-pill:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdStudioLayer .bs-pill[aria-pressed="true"]{background:linear-gradient(180deg,#ffe998,#ffcf4a);box-shadow:0 3px 0 var(--ink,#1d2b4f),0 0 0 3px rgba(255,207,74,.45),0 0 12px rgba(255,207,74,.38)}
#sdStudioLayer .bs-pill.locked{background:#edf2f8;border-color:#8b98b5;color:#5d6c8c;box-shadow:0 2px 0 #8b98b5;opacity:.82}
#sdStudioLayer .bs-opts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#sdStudioLayer .bs-sound{background:#ffe0e3}
#sdStudioLayer .bs-sound[hidden]{display:none}
#sdStudioLayer .bs-btn:disabled{opacity:.5}
#sdStudioLayer .bs-grid-wrap{overflow-x:auto;overflow-y:hidden;padding:2px 2px 3px}
#sdStudioLayer .bs-grid{
  display:grid;grid-template-columns:clamp(84px,8vw,116px) repeat(var(--cols,8),minmax(0,1fr));
  gap:clamp(4px,.45vw,6px);align-items:center;min-width:min(100%,calc(var(--cols,8) * 34px + 94px));
}
#sdStudioLayer .bs-corner{
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.9vw,14px);color:var(--ink-2,#4a5b85);
  text-align:center;letter-spacing:.03em;text-transform:uppercase;
}
#sdStudioLayer .bs-beat{
  text-align:center;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.95vw,15px);
  color:var(--ink-2,#4a5b85);padding:2px 0;border-radius:999px;border:2px solid transparent;line-height:1.1;
}
#sdStudioLayer .bs-beat.bar{color:var(--ink,#1d2b4f);background:rgba(143,190,240,.2)}
#sdStudioLayer .bs-beat.now{background:var(--sun,#ffcf4a);color:var(--ink,#1d2b4f);border-color:var(--ink,#1d2b4f);box-shadow:0 2px 0 var(--ink,#1d2b4f)}
#sdStudioLayer .bs-rlbl{
  display:flex;align-items:center;gap:6px;height:clamp(32px,4.2vh,44px);padding:0 10px 0 7px;
  border:3px solid var(--ink,#1d2b4f);border-radius:13px;background:#fff;
  box-shadow:0 3px 0 rgba(29,43,79,.22);font-family:var(--display,sans-serif);font-weight:800;
  font-size:clamp(13px,1.02vw,16px);color:var(--ink,#1d2b4f);text-align:left;transition:transform .08s;
}
#sdStudioLayer .bs-rlbl:active{transform:scale(.95) translateY(1px)}
#sdStudioLayer .bs-rlbl.hit{transform:scale(1.05);box-shadow:0 0 0 3px var(--rc,#ffcf4a),0 0 14px var(--rc,#ffcf4a),0 3px 0 var(--ink,#1d2b4f)}
#sdStudioLayer .bs-dot{flex:none;width:16px;height:16px;border-radius:50%;border:2.5px solid var(--ink,#1d2b4f);background:var(--rc,#ffcf4a);transition:transform .09s cubic-bezier(.2,1.6,.4,1),box-shadow .12s}
#sdStudioLayer .bs-rlbl.hit .bs-dot{transform:scale(1.18);box-shadow:0 0 8px var(--rc,#ffcf4a)}
#sdStudioLayer .bs-rlbl.perc{background:#fff8db}
#sdStudioLayer .bs-cell{
  position:relative;height:clamp(32px,4.2vh,44px);padding:0;border-radius:11px;
  border:2.5px solid rgba(29,43,79,.26);background:#f6faff;
  box-shadow:inset 0 -3px 0 rgba(143,190,240,.26);display:grid;place-items:center;
  transition:transform .09s cubic-bezier(.2,1.55,.4,1),background .1s,border-color .1s,box-shadow .12s,filter .12s;
}
#sdStudioLayer .bs-cell.bar{background:#eef6ff;border-color:rgba(29,43,79,.42)}
#sdStudioLayer .bs-cell::after{
  content:"";width:7px;height:7px;border-radius:50%;background:rgba(29,43,79,.16);transition:transform .1s cubic-bezier(.2,1.5,.4,1),background .1s;
}
#sdStudioLayer .bs-cell[aria-pressed="true"]{
  border:3px solid var(--ink,#1d2b4f);
  background:linear-gradient(180deg,var(--c1,#ffe588),var(--c2,#ffcf4a));
  box-shadow:0 3px 0 var(--ink,#1d2b4f),inset 0 2px 0 rgba(255,255,255,.68),0 0 8px -2px var(--c2,#ffcf4a);
}
#sdStudioLayer .bs-cell[aria-pressed="true"]::after{
  width:12px;height:12px;background:#fff;box-shadow:0 0 0 2px rgba(29,43,79,.45);
}
#sdStudioLayer .bs-cell.perc[aria-pressed="true"]::after{
  content:"🔔";width:auto;height:auto;background:none;box-shadow:none;font-size:clamp(14px,1.8vh,18px);line-height:1;
}
#sdStudioLayer .bs-cell.now{box-shadow:0 0 0 3px #ffcf4a,0 0 12px rgba(255,207,74,.45),0 3px 0 var(--ink,#1d2b4f);border-color:var(--ink,#1d2b4f)}
#sdStudioLayer .bs-cell[aria-pressed="true"].now{transform:scale(1.06)}
#sdStudioLayer .bs-cell.hit{
  transform:scale(1.11) translateY(-1px);filter:brightness(1.1);
  border-color:var(--ink,#1d2b4f);
  box-shadow:0 0 0 3px #fff,0 0 15px var(--c1,#ffe588),0 4px 0 var(--ink,#1d2b4f);
}
#sdStudioLayer .bs-cell.hit::after{transform:scale(1.22)}
#sdStudioLayer .bs-cell:active{transform:scale(.94) translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdStudioLayer .bs-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:2px}
#sdStudioLayer .bs-tr{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#sdStudioLayer .bs-btn{
  min-height:clamp(42px,5.2vh,52px);padding:0 clamp(14px,1.4vw,22px);font-size:clamp(16px,1.25vw,20px);
  box-shadow:0 4px 0 var(--ink,#1d2b4f),var(--hi,inset 0 3px 0 rgba(255,255,255,.75));
}
#sdStudioLayer .bs-btn.playing{background:linear-gradient(180deg,#ffd7d9,#ff8b96);color:var(--ink,#1d2b4f)}
#sdStudioLayer .bs-save{
  min-height:clamp(44px,5.4vh,56px);padding:0 clamp(18px,1.8vw,28px);font-size:clamp(17px,1.35vw,22px);
  box-shadow:0 5px 0 var(--ink,#1d2b4f),var(--soft,0 10px 20px rgba(22,40,92,.2));
}
@keyframes bsSlideUp{0%{opacity:0;transform:translate(-50%,26px)}100%{opacity:1;transform:translate(-50%,0)}}
@media (max-height:780px){
  #sdStudioLayer .bs-dock{max-height:calc(100vh - 280px);gap:5px;padding:8px 12px}
  #sdStudioLayer .bs-cell,#sdStudioLayer .bs-rlbl{height:32px}
}
@media (max-width:520px) and (orientation:portrait){   /* a phone held upright has the height for all six rows */
  #sdStudioLayer .bs-dock{max-height:calc(100vh - 110px);overflow-y:auto}
  #sdStudioLayer .bs-grid-wrap{flex:none;overflow-x:auto;touch-action:pan-x pan-y}
  #sdStudioLayer .bs-grid{min-width:max(100%,calc(var(--cols,8) * 32px + 94px))}
  #sdStudioLayer .bs-btn{padding:0 10px}
}
/* a phone on its side: the note squares get the height, in a box that scrolls both ways; voices and buttons one row each */
@media (max-height:480px){
  #sdStudioLayer .bs-dock{max-height:none;top:calc(env(safe-area-inset-top,0px) + 76px);bottom:calc(env(safe-area-inset-bottom,0px) + 6px);gap:4px;padding:5px 8px 7px;border-radius:18px;border-width:3px}
  #sdStudioLayer .bs-top,#sdStudioLayer .bs-foot{flex:none;flex-wrap:nowrap;overflow-x:auto;touch-action:pan-x;padding-bottom:3px}
  #sdStudioLayer .bs-insts,#sdStudioLayer .bs-opts,#sdStudioLayer .bs-tr{flex:none;flex-wrap:nowrap}
  #sdStudioLayer .bs-pill{min-height:44px}
  #sdStudioLayer .bs-btn,#sdStudioLayer .bs-save{min-height:44px;padding:0 12px;font-size:15px;white-space:nowrap;flex:none}
  #sdStudioLayer .bs-grid-wrap{flex:1 1 auto;min-height:0;overflow:auto;touch-action:pan-x pan-y}
  #sdStudioLayer .bs-grid{min-width:max(100%,calc(var(--cols,8) * 48px + 94px))}
  #sdStudioLayer .bs-cell,#sdStudioLayer .bs-rlbl{height:38px}
}
/* fingers: nothing under 44 px. What does not fit scrolls, and the names of the notes stay in sight on the left. */
@media (any-pointer:coarse){
  #sdStudioLayer .bs-pill,#sdStudioLayer .bs-btn{min-height:44px}
  #sdStudioLayer .bs-cell,#sdStudioLayer .bs-rlbl{height:44px}
  #sdStudioLayer .bs-rlbl{position:sticky;left:0;z-index:2}
  #sdStudioLayer .bs-grid{min-width:max(100%,calc(var(--cols,8) * 50px + 94px))}
  #sdStudioLayer .bs-grid-wrap{overflow:auto;touch-action:pan-x pan-y}
}
@media (any-pointer:coarse) and (min-height:481px){
  #sdStudioLayer .bs-dock{max-height:calc(100vh - 100px);overflow-y:auto;touch-action:pan-y}
  #sdStudioLayer .bs-grid-wrap{flex:none}
}
@media (max-width:520px) and (min-height:481px){ #sdStudioLayer .bs-dock{max-height:calc(100vh - 136px)}
  #sdStudioLayer .bs-insts,#sdStudioLayer .bs-opts{width:100%;flex-wrap:nowrap;overflow-x:auto;touch-action:pan-x;padding-bottom:4px} #sdStudioLayer .bs-pill{flex:none} }   /* the top bar may have two rows */
#sdStudioLayer.bs-calm .bs-dock{animation:none}
#sdStudioLayer.bs-calm .bs-cell,#sdStudioLayer.bs-calm .bs-rlbl,#sdStudioLayer.bs-calm .bs-dot,#sdStudioLayer.bs-calm .bs-pill{transition:none}
#sdStudioLayer.bs-calm .bs-cell.hit,#sdStudioLayer.bs-calm .bs-cell[aria-pressed="true"].now,#sdStudioLayer.bs-calm .bs-rlbl.hit{transform:none;filter:none;box-shadow:0 0 0 2px var(--c1,#ffe588),0 3px 0 var(--ink,#1d2b4f)}
#sdStudioLayer.bs-calm .bs-rlbl.hit .bs-dot{transform:none}
@media (prefers-reduced-motion:reduce){
  #sdStudioLayer .bs-dock{animation:none}
  #sdStudioLayer .bs-pill,#sdStudioLayer .bs-cell,#sdStudioLayer .bs-rlbl,#sdStudioLayer .bs-dot{transition:none}
  #sdStudioLayer .bs-cell.hit,#sdStudioLayer .bs-cell[aria-pressed="true"].now,#sdStudioLayer .bs-rlbl.hit{transform:none;filter:none}
  #sdStudioLayer .bs-rlbl.hit .bs-dot{transform:none}
}
`;

  function injectCss() {
    if (document.getElementById("sdStudioCss")) return;
    const s = document.createElement("style");
    s.id = "sdStudioCss";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* ---------- Direct Web Audio single-note preview (respects SD.A.live()) ---------- */
  function noteFreq(deg, root) {
    const oct = Math.floor(deg / 5);
    const idx = ((deg % 5) + 5) % 5;
    const midi = (root || 72) + oct * 12 + PENT[idx];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function auditionNote(A, deg, instId, isPerc) {
    if (!A || !A.live || !A.live() || !A.ctx || !A.out) return;
    const c = A.ctx;
    const out = A.out;
    const t = c.currentTime + 0.005;
    const k = isPerc ? "perc" : (instId || "celesta");
    const env = (g, att, v, dur) => {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    };
    const fmNote = (f, dur, v, ratio, idx) => {
      const o = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      o.type = "sine"; m.type = "sine";
      o.frequency.setValueAtTime(f, t);
      m.frequency.setValueAtTime(f * ratio, t);
      mg.gain.setValueAtTime(f * idx, t);
      mg.gain.exponentialRampToValueAtTime(f * idx * 0.03 + 0.01, t + Math.min(dur, 0.6));
      m.connect(mg); mg.connect(o.frequency);
      env(g, 0.004, v, dur);
      o.connect(g); g.connect(out);
      o.start(t); m.start(t);
      o.stop(t + dur + 0.04); m.stop(t + dur + 0.04);
    };
    if (k === "sleigh" || k === "perc") {
      fmNote(2600 + (((deg % 5) + 5) % 5) * 220, 0.18, 0.15, 1.47, 2.5);
    } else if (k === "marimba") {
      fmNote(noteFreq(deg, 72), 0.28, 0.22, 1, 0.7);
    } else if (k === "synth" || k === "snow") {
      const f = noteFreq(deg, 72), dur = 0.36;
      const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(f, t);
      lp.type = "lowpass"; lp.Q.value = 1.2;
      lp.frequency.setValueAtTime(2000, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 120), t + dur * 0.5);
      env(g, 0.005, 0.2, dur);
      o.connect(lp); lp.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.04);
    } else if (k === "bass") {
      const f = noteFreq(deg, 72) * 0.5, dur = 0.34;
      const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(f, t);
      lp.type = "lowpass"; lp.frequency.value = 700;
      env(g, 0.008, 0.26, dur);
      o.connect(lp); lp.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.04);
    } else {
      fmNote(noteFreq(deg, 72), 0.45, 0.22, 4, 1.0);
    }
  }

  /* ---------- Cozy Music Cabin 3D Scene (27 draw calls total incl. kid, <= callsMax 28) ---------- */
  function buildStudioScene(ctx) {
    const THREE = ctx.THREE, E = ctx.E, S = ctx.Scenery, U = ctx.U;
    const isCalm = () => !!(ctx.settings && ctx.settings.calmMode);
    const isReduce = () => !!E.reduceMotion;
    const isLite = () => !!E.lite;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8);
    const ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 8);
    const torus = (r, t, sr, st) => new THREE.TorusGeometry(r, t, sr || 6, st || 14);
    const VM = () => E.vmat({ sparkle: false, rim: 0.9, fill: 0.16 });
    const GLOW = () => (S.glowMat ? S.glowMat() : E.basic(0xffffff, { vertexColors: true }));

    // Snapshot global scene lights so exit restores them cleanly
    const origSunCol = E.sun && E.sun.color ? E.sun.color.clone() : null;
    const origSunInt = E.sun && typeof E.sun.intensity === "number" ? E.sun.intensity : 0;
    const origHemiCol = E.hemi && E.hemi.color ? E.hemi.color.clone() : null;
    const origHemiInt = E.hemi && typeof E.hemi.intensity === "number" ? E.hemi.intensity : 0;

    // 1. Snow clearing, distant peaks & framing evergreens outside cabin windows (4 draw calls; ?kit=1 sculpted pines/stage props/pet)
    const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
    const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
    const kitHandles = [];
    let kitPet = null;
    ctx.add(S.ground(80));
    const mtn = S.mountains({ arc: 1.4, foothills: true });
    mtn.position.set(0, 0, -10);
    ctx.add(mtn);
    const studioTrees = [
      [-8.5, -5.0, 1.15, 0], [-10.8, -1.5, 1.25, 2], [-7.2, -9.5, 1.4, 3],
      [-3.4, -7.2, 1.1, 1], [3.6, -7.4, 1.15, 0], [8.5, -4.8, 1.2, 1],
      [10.8, -1.4, 1.3, 2], [7.4, -9.6, 1.45, 3], [0.2, -11.5, 1.5, 0]
    ];
    if (kitOn) {
      const kitPines = SD.KitGames.mountPineForest(kitRoot, studioTrees, { lod: 1, name: "sd_kit_studio_pines" });
      if (kitPines) kitHandles.push(kitPines);
      const kitLanterns = SD.KitGames.mountProp(kitRoot, "prop_lantern", {
        lod: 1,
        name: "sd_kit_studio_lanterns",
        instances: [
          { x: -4.15, y: STAGE_Y, z: 1.55, ry: 0.35, scale: 1.18 },
          { x: 4.15, y: STAGE_Y, z: 1.55, ry: -0.35, scale: 1.18 }
        ]
      });
      if (kitLanterns) kitHandles.push(kitLanterns);
      const kitGifts = SD.KitGames.mountProp(kitRoot, "prop_giftbox", {
        lod: 0,
        name: "sd_kit_studio_gifts",
        pal: { main: "#D93A48", hat: "#F56572", accent: "#FFC54D", trim: "#FFF0D8" },
        instances: [
          { x: -3.55, y: STAGE_Y, z: -0.95, ry: 0.42, scale: 0.72 },
          { x: 3.85, y: STAGE_Y, z: -0.95, ry: -0.38, scale: 0.68 }
        ]
      });
      if (kitGifts) kitHandles.push(kitGifts);
      kitPet = SD.KitGames.mountCompanionPet(kitRoot, {
        x: -0.25, y: STAGE_Y, z: 0.85, ry: 0.14, scale: 1.08,
        player: ctx.player,
        name: "sd_kit_studio_pet"
      });
      if (kitPet) kitHandles.push(kitPet);
    } else {
      ctx.add(S.forest(studioTrees));
    }

    // 2. Merged static cabin studio, wooden stage, music bench & sleigh drum stand (1 draw call)
    const P = [], L = [], HL = [];
    const lightCols = [0xff6b7a, 0xffd34d, 0x5ad48a, 0x57b8ff, 0xc78cff];

    // Raised wooden studio stage deck + front step + soft snow skirt
    P.push(
      { g: box(8.8, STAGE_Y, 4.6), c: 0x6f4324, c2: 0x9b683b, ao: 0.25, p: [0, STAGE_Y * 0.5, 0.2] },
      { g: box(9.05, 0.09, 4.85), c: 0x58331a, c2: 0x82512c, p: [0, STAGE_Y - 0.03, 0.2] },
      { g: box(3.4, 0.17, 0.65), c: 0x7d4e2a, c2: 0xa67042, p: [0, 0.085, 2.75] }
    );
    for (let px = -4.0; px <= 4.0; px += 0.8) {
      P.push({ g: box(0.04, 0.012, 4.6), c: 0x4f2c15, p: [px, STAGE_Y + 0.012, 0.2] });
    }
    [[-4.7, 0.6], [4.7, 0.6], [-4.4, 2.4], [4.4, 2.4], [0, 3.24]].forEach(([sx, sz], i) => {
      P.push({ g: new THREE.SphereGeometry(0.55, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc2d8f2, c2: 0xf4f9ff, p: [sx, 0, sz], s: i === 4 ? [3.6, 0.21, 0.72] : [1.3, 0.38, 0.85] });
    });

    // Cozy woven circular studio rug under the kid (20/18/16 segs saves 24 tris vs old 22/20/18)
    P.push(
      { g: cyl(1.38, 1.42, 0.03, 20), c: 0xb83546, c2: 0xd94858, p: [KID_POS.x, STAGE_Y + 0.025, KID_POS.z] },
      { g: cyl(1.06, 1.06, 0.036, 18), c: 0xf4e8d2, c2: 0xfff8ec, p: [KID_POS.x, STAGE_Y + 0.028, KID_POS.z] },
      { g: cyl(0.68, 0.68, 0.04, 16), c: 0x357863, c2: 0x489a7f, p: [KID_POS.x, STAGE_Y + 0.03, KID_POS.z] }
    );

    // Back timber cabin wall (z = -2.1) with two panoramic windows (x = +/-2.95)
    const wz = -2.15, logLo = [0x6e4122, 0x7a4927, 0x64391d], logHi = [0x9c6538, 0xa87041, 0x8e5930];
    const addLog = (x0, x1, y, idx) => {
      P.push({ g: cyl(0.2, 0.2, x1 - x0, 7), c: logLo[idx % 3], c2: logHi[idx % 3], p: [(x0 + x1) * 0.5, y, wz], r: [0, 0, Math.PI / 2] });
    };
    for (let i = 0; i < 10; i++) {
      const y = 0.52 + i * 0.4;
      if (y < 1.55 || y > 3.25) {
        addLog(-5.8, 5.8, y, i);
      } else {
        addLog(-5.8, -3.95, y, i);
        addLog(-1.85, 1.85, y, i + 1);
        addLog(3.95, 5.8, y, i + 2);
      }
    }
    // Corner timber posts & top studio beam + pitched cabin rafters
    [-5.6, 5.6].forEach((cx) => {
      P.push(
        { g: box(0.38, 4.3, 0.38), c: 0x4b2a16, c2: 0x764726, p: [cx, 2.15, wz + 0.08] },
        { g: box(0.32, 3.6, 0.32), c: 0x56321a, c2: 0x824f2c, p: [cx * 0.85, 1.8, 1.7] }
      );
    });
    P.push(
      { g: box(11.8, 0.32, 0.38), c: 0x4b2a16, c2: 0x764726, p: [0, 4.28, wz + 0.12] },
      { g: box(11.8, 0.24, 0.28), c: 0x5b341b, c2: 0x88542e, p: [0, 4.05, -0.5] }
    );
    const gTri = new THREE.Shape();
    gTri.moveTo(-5.8, 0); gTri.lineTo(5.8, 0); gTri.lineTo(0, 2.3); gTri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(gTri, { depth: 0.3, bevelEnabled: false }), c: 0x6f4122, c2: 0x9b6236, p: [0, 4.25, wz - 0.15] });

    // Two panoramic windows with frames, mullions & outer snowy sills
    [-2.9, 2.9].forEach((wx) => {
      const wy = 2.4, ww = 2.05, wh = 1.68;
      P.push(
        { g: box(ww + 0.28, 0.16, 0.46), c: 0x4b2a16, c2: 0x784826, p: [wx, wy - wh * 0.5 - 0.05, wz + 0.04] },
        { g: box(ww + 0.24, 0.14, 0.38), c: 0x4b2a16, c2: 0x784826, p: [wx, wy + wh * 0.5 + 0.04, wz + 0.02] },
        { g: box(0.16, wh + 0.16, 0.38), c: 0x4b2a16, c2: 0x784826, p: [wx - ww * 0.5 - 0.05, wy, wz + 0.02] },
        { g: box(0.16, wh + 0.16, 0.38), c: 0x4b2a16, c2: 0x784826, p: [wx + ww * 0.5 + 0.05, wy, wz + 0.02] },
        { g: box(0.08, wh, 0.18), c: 0x5b341b, c2: 0x875430, p: [wx, wy, wz + 0.02] },
        { g: box(ww, 0.08, 0.18), c: 0x5b341b, c2: 0x875430, p: [wx, wy + 0.12, wz + 0.02] },
        { g: ball(0.32, 7, 4), c: 0xc2d8f2, c2: 0xf7fbff, p: [wx, wy - wh * 0.5 + 0.02, wz - 0.22], s: [3.4, 0.22, 0.55] }
      );
    });

    // Center Studio Music Plaque & decorative evergreen garland
    P.push(
      { g: box(2.5, 1.15, 0.12), c: 0x4f2c15, c2: 0x7c4b28, p: [0, 2.65, wz + 0.22] },
      { g: box(2.22, 0.88, 0.14), c: 0x225a4b, c2: 0x357863, p: [0, 2.65, wz + 0.23] },
      { g: box(0.14, 0.56, 0.08), c: 0xffcf4a, p: [-0.25, 2.68, wz + 0.32] },
      { g: box(0.14, 0.56, 0.08), c: 0xffcf4a, p: [0.25, 2.75, wz + 0.32] },
      { g: box(0.64, 0.14, 0.08), c: 0xffcf4a, p: [0, 2.94, wz + 0.32], r: [0, 0, 0.12] },
      { g: ball(0.14, 7, 5), c: 0xffcf4a, p: [-0.32, 2.4, wz + 0.32] },
      { g: ball(0.14, 7, 5), c: 0xffcf4a, p: [0.18, 2.47, wz + 0.32] }
    );

    // Wall lantern sconces flanking the center wall + hanging string light bulbs
    [-1.4, 1.4].forEach((lx) => {
      const ly = 2.65;
      P.push(
        { g: box(0.1, 0.22, 0.16), c: 0x2c3447, p: [lx, ly, wz + 0.24] },
        { g: cone(0.16, 0.12, 4), c: 0x2c3447, p: [lx, ly + 0.18, wz + 0.32], r: [0, Math.PI / 4, 0] }
      );
      L.push({ g: cyl(0.1, 0.08, 0.22, 4), c: 0xffcb68, c2: 0xfff4d0, p: [lx, ly + 0.02, wz + 0.32], r: [0, Math.PI / 4, 0] });
      HL.push([lx, ly + 0.02, wz + 0.44, 1.35, 0xffcb68]);
    });
    for (let i = 0; i < 13; i++) {
      const u = i / 12, x = -4.9 + u * 9.8, sag = Math.sin(u * Math.PI) * 0.42, y = 4.02 - sag, col = lightCols[i % 5];
      P.push({ g: cyl(0.03, 0.03, 0.09, 5), c: 0x2c3447, p: [x, y + 0.08, wz + 0.26] });
      L.push({ g: new THREE.OctahedronGeometry(0.1, 0), c: col, p: [x, y - 0.02, wz + 0.26] });
      HL.push([x, y - 0.02, wz + 0.36, 0.72, col]);
    }

    // Wooden Xylophone Bench (centered at BENCH_POS)
    const bx = BENCH_POS.x, bz = BENCH_POS.z;
    [[-1.08, -0.36], [1.08, -0.36], [-1.08, 0.36], [1.08, 0.36]].forEach(([dx, dz]) => {
      P.push({ g: box(0.14, 0.74, 0.14), c: 0x5c361d, c2: 0x865430, p: [bx + dx, STAGE_Y + 0.37, bz + dz] });
    });
    P.push(
      { g: box(2.35, 0.1, 0.12), c: 0x6f4324, p: [bx, STAGE_Y + 0.22, bz] },
      { g: box(2.65, 0.1, 1.05), c: 0x9b683b, c2: 0xc28a52, p: [bx, STAGE_Y + 0.76, bz] },
      // Dark walnut resonator tray for the 5 xylophone bars
      { g: box(2.34, 0.16, 0.84), c: 0x4f2c15, c2: 0x6f4324, p: [bx, STAGE_Y + 0.88, bz] },
      // Resting wooden mallets at front edge of bench
      { g: cyl(0.02, 0.02, 0.56, 6), c: 0xd8a86a, p: [bx - 0.45, STAGE_Y + 0.83, bz + 0.45], r: [0, 0.25, Math.PI / 2] },
      { g: ball(0.055, 7, 5), c: 0xffcf4a, p: [bx - 0.18, STAGE_Y + 0.84, bz + 0.38] },
      { g: cyl(0.02, 0.02, 0.56, 6), c: 0xd8a86a, p: [bx + 0.45, STAGE_Y + 0.83, bz + 0.45], r: [0, -0.25, Math.PI / 2] },
      { g: ball(0.055, 7, 5), c: 0xff6b7a, p: [bx + 0.18, STAGE_Y + 0.84, bz + 0.38] }
    );

    // Sleigh-Bell & Drum Stand (at DRUM_POS)
    const dx0 = DRUM_POS.x, dz0 = DRUM_POS.z;
    [0, 2.09, 4.18].forEach((a) => {
      P.push({ g: cyl(0.035, 0.045, 0.78, 6), c: 0x2c3447, p: [dx0 + Math.cos(a) * 0.22, STAGE_Y + 0.34, dz0 + Math.sin(a) * 0.22], r: [Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32] });
    });
    P.push(
      { g: cyl(0.46, 0.42, 0.42, 16), c: 0xc23040, c2: 0xe64d5e, p: [dx0, STAGE_Y + 0.86, dz0], r: [0.34, 0, -0.15] },
      { g: torus(0.47, 0.04, 6, 18), c: 0xf2b82e, c2: 0xffe07d, p: [dx0, STAGE_Y + 1.05, dz0 + 0.07], r: [Math.PI / 2 + 0.34, -0.15, 0] }
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      P.push({ g: ball(0.055, 6, 5), c: 0xffdf6b, p: [dx0 + Math.cos(a) * 0.48, STAGE_Y + 0.88 + Math.sin(a) * 0.14, dz0 + Math.sin(a) * 0.44] });
    }

    const staticMesh = E.mesh(E.merge(P, { groundAo: true }), VM());
    const glowMesh = E.mesh(E.merge(L), GLOW());
    ctx.add(staticMesh);
    ctx.add(glowMesh);

    // Unified single-draw-call atmospheric FX mesh (replaces BOTH haloMesh + glassMesh => -1 draw call!):
    // kind 0 = frosted window glass, kind 1 = lantern/bulb halos, kind 2 = beat-synced sound-stage floor rings,
    // kind 3 = warm overhead spotlight washes shifting color on harmony/streak moments.
    // Premultiplied alpha NormalBlending handles normal glass (a>0) and pure additive glow (a=0) in 1 pass.
    const FX_QUADS = 2 + HL.length + 1 + 3; // 21 quads = 42 tris
    const fxPos = new Float32Array(FX_QUADS * 4 * 3);
    const fxUv = new Float32Array(FX_QUADS * 4 * 2);
    const fxCol = new Float32Array(FX_QUADS * 4 * 3);
    const fxInfo = new Float32Array(FX_QUADS * 4 * 4);
    const fxIdx = new Uint16Array(FX_QUADS * 6);
    const fxColorTmp = new THREE.Color();
    let fxQi = 0;

    function pushFxQuad(p0, p1, p2, p3, hex, kind, phase, param, alpha) {
      const vb = fxQi * 4, ib = fxQi * 6;
      fxColorTmp.setHex(hex);
      const pts = [p0, p1, p2, p3];
      const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
      for (let k = 0; k < 4; k++) {
        fxPos[(vb + k) * 3] = pts[k][0];
        fxPos[(vb + k) * 3 + 1] = pts[k][1];
        fxPos[(vb + k) * 3 + 2] = pts[k][2];
        fxUv[(vb + k) * 2] = uvs[k * 2];
        fxUv[(vb + k) * 2 + 1] = uvs[k * 2 + 1];
        fxCol[(vb + k) * 3] = fxColorTmp.r;
        fxCol[(vb + k) * 3 + 1] = fxColorTmp.g;
        fxCol[(vb + k) * 3 + 2] = fxColorTmp.b;
        fxInfo[(vb + k) * 4] = kind;
        fxInfo[(vb + k) * 4 + 1] = phase;
        fxInfo[(vb + k) * 4 + 2] = param;
        fxInfo[(vb + k) * 4 + 3] = alpha;
      }
      fxIdx[ib] = vb;
      fxIdx[ib + 1] = vb + 1;
      fxIdx[ib + 2] = vb + 2;
      fxIdx[ib + 3] = vb;
      fxIdx[ib + 4] = vb + 2;
      fxIdx[ib + 5] = vb + 3;
      fxQi++;
    }

    function pushBillboardQuad(cx, cy, cz, hw, hh, hex, kind, phase, param, alpha) {
      pushFxQuad(
        [cx - hw, cy - hh, cz],
        [cx + hw, cy - hh, cz],
        [cx + hw, cy + hh, cz],
        [cx - hw, cy + hh, cz],
        hex, kind, phase, param, alpha
      );
    }

    // 2 frosted window panes (kind 0)
    pushBillboardQuad(-2.9, 2.4, wz + 0.02, 0.99, 0.81, 0xdff2ff, 0, 0, 0, 0.16);
    pushBillboardQuad(2.9, 2.4, wz + 0.02, 0.99, 0.81, 0xdff2ff, 0, 1, 0, 0.16);
    // 15 lantern & fairy-light halos (kind 1)
    HL.forEach(([x, y, z, s, c], i) => {
      pushBillboardQuad(x, y, z, s * 0.5, s * 0.5, c, 1, i * 0.71, i < 2 ? 1.0 : 0.0, i < 2 ? 0.34 : 0.30);
    });
    // 1 full-stage sound-stage floor rings plane (kind 2, facing +Y, x in [-4.4, 4.4], z in [-2.1, 2.5])
    const fy = STAGE_Y + 0.052;
    pushFxQuad([-4.4, fy, 2.5], [4.4, fy, 2.5], [4.4, fy, -2.1], [-4.4, fy, -2.1], 0xffcf4a, 2, 0, 0, 1.0);
    // 3 warm volumetric overhead spotlight washes (kind 3)
    pushBillboardQuad(KID_POS.x, 2.38, -0.55, 1.72, 1.98, 0xffdf96, 3, 0.0, 0.0, 1.0);
    pushBillboardQuad(BENCH_POS.x, 2.38, -0.55, 1.82, 1.98, 0xffc67a, 3, 1.0, 1.0, 1.0);
    pushBillboardQuad(0.0, 2.58, -1.70, 3.05, 1.65, 0xffd584, 3, 2.0, 0.5, 0.85);

    const stageFxGeo = new THREE.BufferGeometry();
    stageFxGeo.setAttribute("position", new THREE.BufferAttribute(fxPos, 3));
    stageFxGeo.setAttribute("aUv", new THREE.BufferAttribute(fxUv, 2));
    stageFxGeo.setAttribute("aCol", new THREE.BufferAttribute(fxCol, 3));
    stageFxGeo.setAttribute("aFx", new THREE.BufferAttribute(fxInfo, 4));
    stageFxGeo.setIndex(new THREE.BufferAttribute(fxIdx, 1));

    const stageFxU = {
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uBeatPulse: { value: 0 },
      uBarPulse: { value: 0 },
      uBarCol: { value: new THREE.Color(0xffcf4a) },
      uDrumPulse: { value: 0 },
      uHarmony: { value: 0 },
      uPlaying: { value: 0 },
      uSpotColA: { value: new THREE.Color(0xffdf96) },
      uSpotColB: { value: new THREE.Color(0xffc070) },
      uCalm: { value: isCalm() ? 1 : 0 },
      uReduce: { value: isReduce() ? 1 : 0 },
      uLite: { value: isLite() ? 1 : 0 }
    };

    const stageFxMat = new THREE.ShaderMaterial({
      uniforms: stageFxU,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: [
        "attribute vec2 aUv;",
        "attribute vec3 aCol;",
        "attribute vec4 aFx;",
        "varying vec2 vUv;",
        "varying vec3 vCol;",
        "varying vec4 vFx;",
        "void main(){",
        "  vUv = aUv; vCol = aCol; vFx = aFx;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform float uBeat;",
        "uniform float uBeatPulse;",
        "uniform float uBarPulse;",
        "uniform vec3 uBarCol;",
        "uniform float uDrumPulse;",
        "uniform float uHarmony;",
        "uniform float uPlaying;",
        "uniform vec3 uSpotColA;",
        "uniform vec3 uSpotColB;",
        "uniform float uCalm;",
        "uniform float uReduce;",
        "uniform float uLite;",
        "varying vec2 vUv;",
        "varying vec3 vCol;",
        "varying vec4 vFx;",
        "void main(){",
        "  float kind = vFx.x;",
        "  if (kind < 0.5) {",
        // Frosted window panes (normal premultiplied blend)
        "    float sheen = smoothstep(0.0, 1.0, vUv.y) * 0.04;",
        "    float edge = smoothstep(0.42, 0.50, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));",
        "    float a = clamp(vFx.w + edge * 0.045, 0.0, 0.28);",
        "    vec3 gc = vCol + uSpotColA * (uHarmony * 0.08 + sheen);",
        "    gl_FragColor = vec4(gc * a, a);",
        "  } else if (kind < 1.5) {",
        // Lantern & string-light additive halos
        "    float d = length(vUv - 0.5);",
        "    float m = clamp(1.0 - d * 2.0, 0.0, 1.0);",
        "    float soft = m * m;",
        "    float mov = (1.0 - uReduce) * (1.0 - uCalm * 0.65);",
        "    float tw = 0.88 + 0.12 * sin(uTime * 3.1 + vFx.y) * mov;",
        "    float boost = 1.0 + uBeatPulse * 0.48 * mov + uHarmony * 0.55;",
        "    vec3 hc = mix(vCol, uSpotColA, 0.18 + uHarmony * 0.28);",
        "    float inten = vFx.w * soft * tw * boost * mix(1.0, 0.72, uLite);",
        "    gl_FragColor = vec4(hc * inten, 0.0);",
        "  } else if (kind < 2.5) {",
        // Beat-synced glowing sound-stage floor rings
        "    vec2 p = vec2(mix(-4.4, 4.4, vUv.x), mix(2.5, -2.1, vUv.y));",
        "    float ex = smoothstep(0.0, 0.09, min(vUv.x, 1.0 - vUv.x));",
        "    float ez = smoothstep(0.0, 0.12, min(vUv.y, 1.0 - vUv.y));",
        "    float emask = ex * ez;",
        "    float mov = (1.0 - uReduce) * (1.0 - uCalm * 0.6);",
        // Kid rug rim + expanding beat wave
        "    float rk = length(p - vec2(-1.85, 0.45));",
        "    float rimK = (1.0 - smoothstep(0.0, 0.24, abs(rk - 1.40))) * (0.20 + uPlaying * 0.16 + uBeatPulse * 0.26 * mov);",
        "    float waveR = mix(0.60, 2.08, uBeat);",
        "    float waveK = (1.0 - smoothstep(0.0, 0.16, abs(rk - waveR))) * (1.0 - uBeat) * uPlaying * 0.34 * mov * (1.0 - uLite);",
        "    vec3 kidRingCol = mix(uSpotColA, uBarCol, 0.35 + uHarmony * 0.35);",
        // Xylophone bench harmonic halo
        "    vec2 bp = (p - vec2(1.35, 0.45)) * vec2(0.72, 1.28);",
        "    float rb = length(bp);",
        "    float rimB = (1.0 - smoothstep(0.0, 0.28, abs(rb - 1.02))) * (0.14 + uBarPulse * 0.56);",
        "    float fillB = (1.0 - smoothstep(0.2, 1.10, rb)) * uBarPulse * 0.16;",
        // Sleigh drum golden percussion shockwave
        "    float rd = length(p - vec2(3.35, 0.55));",
        "    float dWaveR = mix(0.46, 1.22, 1.0 - uDrumPulse);",
        "    float rimD = (1.0 - smoothstep(0.0, 0.16, abs(rd - dWaveR))) * uDrumPulse * 0.52 * (1.0 - uLite * 0.4);",
        "    vec3 fc = kidRingCol * (rimK + waveK) + uBarCol * (rimB + fillB) + vec3(1.0, 0.85, 0.38) * rimD;",
        "    gl_FragColor = vec4(fc * emask, 0.0);",
        "  } else {",
        // Warm joyful overhead spotlight washes (tapered soft cone beams)
        "    float mov = (1.0 - uReduce) * (1.0 - uCalm * 0.72);",
        "    float sway = sin(uTime * 0.72 + vFx.y * 2.15) * 0.06 * (1.0 - vUv.y) * mov;",
        "    float hw = mix(0.46, 0.14, vUv.y);",
        "    float horiz = 1.0 - smoothstep(hw * 0.16, hw, abs(vUv.x - 0.5 + sway));",
        "    float vert = smoothstep(0.0, 0.30, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));",
        "    float shape = horiz * vert * vFx.w;",
        "    vec3 sc = mix(uSpotColA, uSpotColB, clamp(vFx.z, 0.0, 1.0));",
        "    float baseA = 0.075 + uPlaying * 0.055 + uHarmony * 0.125 + uBeatPulse * 0.05 * mov;",
        "    float calmCap = mix(1.0, 0.62, uCalm);",
        "    float liteCap = mix(1.0, 0.55, uLite);",
        "    gl_FragColor = vec4(sc * (shape * baseA * calmCap * liteCap), 0.0);",
        "  }",
        "}"
      ].join("\n")
    });
    const stageFxMesh = new THREE.Mesh(stageFxGeo, stageFxMat);
    stageFxMesh.renderOrder = 3;
    ctx.add(stageFxMesh);

    // 3. 5 Animated Xylophone Bars (left-to-right low Do -> high La = degrees 0..4, 5 draw calls)
    const bars = [];
    const barDefs = MEL_ROWS.slice().reverse(); // [Do, Re, Mi, So, La]
    barDefs.forEach((row, i) => {
      const x = bx - 0.86 + i * 0.43;
      const len = 0.72 - i * 0.055;
      const baseY = STAGE_Y + 1.01;
      const mat = E.soft(new THREE.MeshLambertMaterial({ color: row.hex }), { rim: 0.9, fill: 0.18 });
      const m = E.mesh(box(0.32, 0.08, len), mat, x, baseY, bz);
      m.userData.barIdx = i;
      m.userData.deg = row.deg;
      ctx.add(m);
      bars.push({ mesh: m, baseY, y: 0, vy: 0, tilt: 0, vtilt: 0, glow: 0, hex: row.hex });
    });

    // 4. 1 Animated Sleigh Drum Head (1 draw call)
    const drumMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xfff5db }), { rim: 0.8, fill: 0.2 });
    const drumHead = E.mesh(cyl(0.43, 0.43, 0.05, 16), drumMat, dx0, STAGE_Y + 1.07, dz0 + 0.07);
    drumHead.rotation.set(0.34, 0, -0.15);
    drumHead.userData.isDrum = true;
    ctx.add(drumHead);
    const drumState = { mesh: drumHead, baseY: STAGE_Y + 1.07, y: 0, vy: 0, tilt: 0, vtilt: 0, glow: 0 };

    // 5. Buoyant Pooled Music-Note & Sparkle Burst Particles (1 draw call, 1 single 2x2 atlas texture!)
    const NP = 56;
    const pPos = new Float32Array(NP * 3);
    const pCol = new Float32Array(NP * 3);
    const pVel = new Float32Array(NP * 3);
    const pLife = new Float32Array(NP);
    const pMax = new Float32Array(NP);
    const pSeed = new Float32Array(NP);
    const pTile = new Float32Array(NP);
    const pSize = new Float32Array(NP);
    const pAlpha = new Float32Array(NP);
    const pRot = new Float32Array(NP);
    for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -9999;

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("aCol", new THREE.BufferAttribute(pCol, 3));
    pGeo.setAttribute("aTile", new THREE.BufferAttribute(pTile, 1));
    pGeo.setAttribute("aSize", new THREE.BufferAttribute(pSize, 1));
    pGeo.setAttribute("aAlpha", new THREE.BufferAttribute(pAlpha, 1));
    pGeo.setAttribute("aRot", new THREE.BufferAttribute(pRot, 1));

    const atlasTex = E.canvasTex(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      g.lineJoin = "round";
      g.lineCap = "round";
      // Tile 0 (top-left): plump 5-point sparkle star
      g.save();
      g.translate(32, 32);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 9.5 : 21;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = "rgba(29,43,79,0.78)";
      g.stroke();
      g.restore();

      // Tile 1 (top-right): buoyant single eighth note
      g.save();
      g.translate(96, 32);
      g.strokeStyle = "rgba(29,43,79,0.82)";
      g.fillStyle = "#ffffff";
      g.lineWidth = 4.5;
      g.beginPath();
      g.moveTo(-2, 11);
      g.lineTo(-2, -16);
      g.quadraticCurveTo(13, -15, 14, -2);
      g.stroke();
      g.beginPath();
      g.ellipse(-8, 12, 9.5, 7, -0.35, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(-2, 9);
      g.lineTo(-2, -15);
      g.quadraticCurveTo(12, -14, 13, -3);
      g.stroke();
      g.restore();

      // Tile 2 (bottom-left): bouncy beamed pair of eighth notes
      g.save();
      g.translate(32, 96);
      g.strokeStyle = "rgba(29,43,79,0.82)";
      g.fillStyle = "#ffffff";
      g.lineWidth = 4.5;
      g.beginPath();
      g.moveTo(-9, 10); g.lineTo(-9, -15); g.lineTo(13, -19); g.lineTo(13, 6);
      g.stroke();
      g.beginPath(); g.ellipse(-14, 12, 7.5, 5.5, -0.3, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(8, 8, 7.5, 5.5, -0.3, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 4.2;
      g.beginPath();
      g.moveTo(-9, 8); g.lineTo(-9, -14); g.lineTo(13, -18); g.lineTo(13, 4);
      g.stroke();
      g.restore();

      // Tile 3 (bottom-right): 4-point diamond glint
      g.save();
      g.translate(96, 96);
      g.beginPath();
      g.moveTo(0, -21);
      g.quadraticCurveTo(4, -4, 21, 0);
      g.quadraticCurveTo(4, 4, 0, 21);
      g.quadraticCurveTo(-4, 4, -21, 0);
      g.quadraticCurveTo(-4, -4, 0, -21);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.lineWidth = 3.5;
      g.strokeStyle = "rgba(29,43,79,0.72)";
      g.stroke();
      g.restore();
    });

    const pScaleU = E.uPointScale || { value: 520 };
    const pMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: atlasTex }, uScale: pScaleU },
      transparent: true,
      depthWrite: false,
      vertexShader: [
        "uniform float uScale;",
        "attribute vec3 aCol;",
        "attribute float aTile;",
        "attribute float aSize;",
        "attribute float aAlpha;",
        "attribute float aRot;",
        "varying vec3 vCol;",
        "varying float vTile;",
        "varying float vAlpha;",
        "varying float vRot;",
        "void main(){",
        "  vCol = aCol; vTile = aTile; vAlpha = aAlpha; vRot = aRot;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.5), 0.0, 96.0);",
        "  gl_Position = projectionMatrix * mv;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uMap;",
        "varying vec3 vCol;",
        "varying float vTile;",
        "varying float vAlpha;",
        "varying float vRot;",
        "void main(){",
        "  if (vAlpha < 0.02) discard;",
        "  vec2 pc = gl_PointCoord - 0.5;",
        "  float c = cos(vRot);",
        "  float s = sin(vRot);",
        "  vec2 rp = vec2(pc.x * c - pc.y * s, pc.x * s + pc.y * c) + 0.5;",
        "  if (rp.x < 0.0 || rp.x > 1.0 || rp.y < 0.0 || rp.y > 1.0) discard;",
        "  rp.y = 1.0 - rp.y;",
        "  float ti = floor(vTile + 0.5);",
        "  float tx = mod(ti, 2.0);",
        "  float ty = floor(ti * 0.5);",
        "  vec2 uv = vec2((tx + clamp(rp.x, 0.03, 0.97)) * 0.5, (1.0 - ty + clamp(rp.y, 0.03, 0.97)) * 0.5);",
        "  vec4 tex = texture2D(uMap, uv);",
        "  if (tex.a < 0.04) discard;",
        "  gl_FragColor = vec4(tex.rgb * vCol, tex.a * vAlpha);",
        "}"
      ].join("\n")
    });
    const pts = new THREE.Points(pGeo, pMat);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    ctx.add(pts);

    // Pre-allocated state & scratch colors (zero per-frame allocations)
    let pCursor = 0, pActive = 0, fxTime = 0;
    let beatPulse = 0, barPulse = 0, drumPulse = 0;
    let harmony = 0, harmonyGoal = 0, playFade = 0;
    const tmpCol = new THREE.Color();
    const targetBarCol = new THREE.Color(0xffcf4a);
    const baseSpotA = new THREE.Color(0xffdf96);
    const baseSpotB = new THREE.Color(0xffbe72);
    const peachSpotA = new THREE.Color(0xffcf6a);
    const peachSpotB = new THREE.Color(0xffa46a);
    const joySpotA = new THREE.Color(0xffa6df);
    const joySpotB = new THREE.Color(0x7be8ff);
    const tmpSpotA = new THREE.Color();
    const tmpSpotB = new THREE.Color();
    const sunHarmCol = new THREE.Color(0xffe0c4);
    const sunJoyCol = new THREE.Color(0xffd2e6);
    const hemiHarmCol = new THREE.Color(0xffe4f0);
    const drumGoldHex = 0xffd34d;
    const barEmCol = new THREE.Color();
    const drumEmCol = new THREE.Color();
    const noteCols = [0xff6b7a, 0xffb84d, 0x5ad48a, 0x57b8ff, 0xb788ff, 0xffcf4a];

    function emitParticle(x, y, z, hex, tile, speedScale, sizeBase) {
      const i = pCursor;
      pCursor = (pCursor + 1) % NP;
      const j = i * 3;
      tmpCol.setHex(hex || 0xffcf4a);
      pPos[j] = x + U.rand(-0.14, 0.14);
      pPos[j + 1] = y + U.rand(0.02, 0.12);
      pPos[j + 2] = z + U.rand(-0.12, 0.12);
      pVel[j] = U.rand(-0.55, 0.55) * speedScale;
      pVel[j + 1] = U.rand(1.05, 1.85) * speedScale;
      pVel[j + 2] = U.rand(-0.22, 0.34) * speedScale;
      const life = isCalm() ? 1.15 : 0.96 + U.rand(0, 0.25);
      pLife[i] = life;
      pMax[i] = life;
      pSeed[i] = U.rand(0, 6.283);
      pTile[i] = tile;
      pSize[i] = sizeBase;
      pAlpha[i] = 0.01;
      pRot[i] = U.rand(-0.24, 0.24);
      pCol[j] = tmpCol.r;
      pCol[j + 1] = tmpCol.g;
      pCol[j + 2] = tmpCol.b;
    }

    function spawnSpark(x, y, z, hex, count) {
      if (isReduce()) return;
      const calm = isCalm();
      const lite = isLite();
      const n = Math.max(1, calm ? Math.ceil((count || 3) * 0.5) : lite ? Math.min(2, count || 2) : (count || 3));
      const spd = calm ? 0.58 : 1.0;
      for (let k = 0; k < n; k++) {
        const tile = k === 0 ? ((Math.random() < 0.55) ? 1 : 2) : (Math.random() < 0.5 ? 0 : 3);
        const sz = tile === 1 || tile === 2 ? U.rand(0.42, 0.52) : U.rand(0.30, 0.42);
        emitParticle(x, y, z, hex || 0xffcf4a, tile, spd, sz);
      }
      pActive = 2;
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.aCol.needsUpdate = true;
      pGeo.attributes.aTile.needsUpdate = true;
      pGeo.attributes.aSize.needsUpdate = true;
      pGeo.attributes.aAlpha.needsUpdate = true;
      pGeo.attributes.aRot.needsUpdate = true;
    }

    function pulseHarmony(strength) {
      if (kitPet && (strength || 0) >= 0.7) kitPet.celebrate("right_answer");
      const cap = isCalm() ? 0.4 : 1.0;
      harmonyGoal = Math.min(cap, Math.max(harmonyGoal, strength || 0.7));
      if (!isReduce() && !isLite()) {
        const n = isCalm() ? 2 : 5;
        for (let k = 0; k < n; k++) {
          const sx = (k / Math.max(1, n - 1) - 0.5) * 3.4;
          const col = noteCols[(k + ((fxTime * 3) | 0)) % noteCols.length];
          emitParticle(sx, STAGE_Y + 1.05, 0.35, col, k % 2 ? 2 : 1, isCalm() ? 0.55 : 1.05, U.rand(0.42, 0.56));
        }
        pActive = 2;
        pGeo.attributes.position.needsUpdate = true;
        pGeo.attributes.aCol.needsUpdate = true;
        pGeo.attributes.aTile.needsUpdate = true;
        pGeo.attributes.aSize.needsUpdate = true;
        pGeo.attributes.aAlpha.needsUpdate = true;
        pGeo.attributes.aRot.needsUpdate = true;
      }
    }

    function pulseBeat(strength) {
      beatPulse = Math.max(beatPulse, strength == null ? 1.0 : strength);
      if (kitPet) kitPet.pulseBeat(strength);
    }

    function pulseBar(deg) {
      const b = bars[deg];
      if (!b) return;
      b.glow = 1.0;
      if (!isReduce()) {
        b.vy = isCalm() ? -1.4 : -3.1;
        b.vtilt = isCalm() ? 0 : (Math.random() < 0.5 ? 1 : -1) * 1.45;
      }
      targetBarCol.setHex(b.hex);
      barPulse = 1.0;
      spawnSpark(b.mesh.position.x, b.baseY + 0.1, bz, b.hex, 3);
    }

    function pulseDrum() {
      drumState.glow = 1.0;
      if (!isReduce()) {
        drumState.vy = isCalm() ? -1.5 : -3.4;
        drumState.vtilt = isCalm() ? 0 : (Math.random() < 0.5 ? 1 : -1) * 1.1;
      }
      drumPulse = 1.0;
      spawnSpark(dx0, drumState.baseY + 0.1, dz0, drumGoldHex, 3);
    }

    function setMood(isPlaying, beatFrac, streakNorm, harmBoost) {
      stageFxU.uPlaying.value = isPlaying ? 1 : 0;
      stageFxU.uBeat.value = beatFrac;
      const cap = isCalm() ? 0.38 : 1.0;
      const target = Math.min(cap, Math.max(streakNorm * 0.62, harmBoost || 0));
      if (target > harmonyGoal) harmonyGoal = target;
    }

    function stepEffects(dt) {
      const sdt = Math.min(Math.max(dt, 0), 0.033);
      fxTime += sdt;
      if (kitPet) kitPet.update(sdt);
      const reduce = isReduce();
      const calm = isCalm();
      const lite = isLite();

      // Damped spring integration for each xylophone bar (press down -> crisp bounce!)
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (b.glow > 0 || Math.abs(b.y) > 0.0008 || Math.abs(b.vy) > 0.005 || Math.abs(b.tilt) > 0.001) {
          b.glow = Math.max(0, b.glow - sdt * (calm ? 2.6 : 4.2));
          if (!reduce) {
            const k = calm ? 120 : 185;
            const c = calm ? 16 : 14.5;
            b.vy += (-k * b.y - c * b.vy) * sdt;
            b.y += b.vy * sdt;
            b.vtilt += (-110 * b.tilt - 13 * b.vtilt) * sdt;
            b.tilt += b.vtilt * sdt;
          } else {
            b.y = 0; b.vy = 0; b.tilt = 0; b.vtilt = 0;
          }
          const press = Math.max(-0.08, Math.min(0.08, b.y));
          const squash = -press * 2.4;
          b.mesh.position.y = b.baseY + press;
          b.mesh.rotation.z = b.tilt;
          b.mesh.scale.set(1 + squash * 0.08 + b.glow * 0.04, 1 - squash * 0.20 + b.glow * 0.14, 1 + squash * 0.06);
          barEmCol.setHex(b.hex).multiplyScalar(b.glow * b.glow * (calm ? 0.35 : 0.68));
          b.mesh.material.emissive.copy(barEmCol);
        }
      }

      // Damped spring thump for sleigh drum head
      if (drumState.glow > 0 || Math.abs(drumState.y) > 0.0008 || Math.abs(drumState.vy) > 0.005 || Math.abs(drumState.tilt) > 0.001) {
        drumState.glow = Math.max(0, drumState.glow - sdt * (calm ? 2.8 : 4.5));
        if (!reduce) {
          const k = calm ? 125 : 195;
          const c = calm ? 16 : 15;
          drumState.vy += (-k * drumState.y - c * drumState.vy) * sdt;
          drumState.y += drumState.vy * sdt;
          drumState.vtilt += (-120 * drumState.tilt - 14 * drumState.vtilt) * sdt;
          drumState.tilt += drumState.vtilt * sdt;
        } else {
          drumState.y = 0; drumState.vy = 0; drumState.tilt = 0; drumState.vtilt = 0;
        }
        const press = Math.max(-0.07, Math.min(0.07, drumState.y));
        const stretch = -press * 2.0 + drumState.glow * 0.08;
        drumState.mesh.position.y = drumState.baseY + press;
        drumState.mesh.rotation.set(0.34, 0, -0.15 + drumState.tilt);
        drumState.mesh.scale.set(1 + stretch, Math.max(0.75, 1 - stretch * 0.6), 1 + stretch);
        drumEmCol.setHex(drumGoldHex).multiplyScalar(drumState.glow * drumState.glow * (calm ? 0.3 : 0.56));
        drumState.mesh.material.emissive.copy(drumEmCol);
      }

      // Decay stage pulses & harmony spotlight shift smoothly
      beatPulse = Math.max(0, beatPulse - sdt * (calm ? 2.4 : 3.6));
      barPulse = Math.max(0, barPulse - sdt * (calm ? 2.0 : 2.8));
      drumPulse = Math.max(0, drumPulse - sdt * (calm ? 2.2 : 3.2));
      harmonyGoal = Math.max(0, harmonyGoal - sdt * (calm ? 0.35 : 0.28));
      const hRate = calm ? 1.4 : 2.8;
      harmony += (harmonyGoal - harmony) * Math.min(1, sdt * hRate);
      playFade += (stageFxU.uPlaying.value - playFade) * Math.min(1, sdt * 4.0);

      // Update unified shader uniforms (zero allocations)
      stageFxU.uTime.value = fxTime;
      stageFxU.uBeatPulse.value = reduce ? 0 : beatPulse;
      stageFxU.uBarPulse.value = barPulse;
      stageFxU.uBarCol.value.lerp(targetBarCol, Math.min(1, sdt * 10));
      stageFxU.uDrumPulse.value = drumPulse;
      stageFxU.uHarmony.value = harmony;
      stageFxU.uCalm.value = calm ? 1 : 0;
      stageFxU.uReduce.value = reduce ? 1 : 0;
      stageFxU.uLite.value = lite ? 1 : 0;

      // Smooth warm-amber -> peach-gold -> joyful rose/mint spotlight shift
      const shift = reduce ? harmony * 0.35 : harmony;
      if (shift < 0.5) {
        const u = shift * 2.0;
        tmpSpotA.copy(baseSpotA).lerp(peachSpotA, u);
        tmpSpotB.copy(baseSpotB).lerp(peachSpotB, u);
      } else {
        const u = Math.min(1, (shift - 0.5) * 2.0);
        tmpSpotA.copy(peachSpotA).lerp(joySpotA, u * (calm ? 0.35 : 0.72));
        tmpSpotB.copy(peachSpotB).lerp(joySpotB, u * (calm ? 0.35 : 0.68));
      }
      stageFxU.uSpotColA.value.copy(tmpSpotA);
      stageFxU.uSpotColB.value.copy(tmpSpotB);

      // Subtle matching key-light warmth (zero draw calls, zero shader recompiles)
      if (E.sun && origSunCol) {
        const glowAmt = harmony * (calm ? 0.14 : 0.28) + (reduce ? 0 : beatPulse * 0.08 * playFade);
        E.sun.color.copy(origSunCol).lerp(shift > 0.55 ? sunJoyCol : sunHarmCol, Math.min(0.45, glowAmt));
        E.sun.intensity = origSunInt + glowAmt * 0.22;
      }
      if (E.hemi && origHemiCol) {
        E.hemi.color.copy(origHemiCol).lerp(hemiHarmCol, Math.min(0.28, harmony * (calm ? 0.1 : 0.2)));
        E.hemi.intensity = origHemiInt + harmony * 0.06;
      }

      // Buoyant pooled music-note / sparkle particle update
      if (pActive) {
        let any = false;
        for (let i = 0; i < NP; i++) {
          if (pLife[i] <= 0) continue;
          pLife[i] -= sdt;
          any = true;
          const j = i * 3;
          if (pLife[i] <= 0) {
            pPos[j + 1] = -9999;
            pAlpha[i] = 0;
            continue;
          }
          const u = 1.0 - pLife[i] / Math.max(0.01, pMax[i]);
          const seed = pSeed[i];
          // Buoyant lift settles into cozy upward float with gentle sinusoidal sway
          const sway = Math.sin(fxTime * 3.8 + seed) * (calm ? 0.28 : 0.68);
          pVel[j + 1] += (0.55 - pVel[j + 1]) * Math.min(1, sdt * 1.6);
          pPos[j] += (pVel[j] + sway) * sdt;
          pPos[j + 1] += pVel[j + 1] * sdt;
          pPos[j + 2] += pVel[j + 2] * sdt;
          // Soft pop-in, bright cruise, graceful fade-out
          const fadeIn = Math.min(1, u * 6.5);
          const fadeOut = Math.max(0, 1.0 - Math.max(0, u - 0.45) / 0.55);
          pAlpha[i] = fadeIn * fadeOut;
          pRot[i] = Math.sin(fxTime * 3.2 + seed) * (calm ? 0.08 : 0.22);
        }
        pGeo.attributes.position.needsUpdate = true;
        pGeo.attributes.aAlpha.needsUpdate = true;
        pGeo.attributes.aRot.needsUpdate = true;
        if (!any) pActive--;
      }
    }

    function dispose() {
      if (kitOn) SD.KitGames.disposeAll(kitHandles);
      // Restore global lights
      if (E.sun && origSunCol) {
        E.sun.color.copy(origSunCol);
        E.sun.intensity = origSunInt;
      }
      if (E.hemi && origHemiCol) {
        E.hemi.color.copy(origHemiCol);
        E.hemi.intensity = origHemiInt;
      }
      // Explicitly dispose every geometry, material, and texture created here (double-dispose safe)
      if (staticMesh.geometry && !staticMesh.geometry.userData.shared) staticMesh.geometry.dispose();
      if (glowMesh.geometry && !glowMesh.geometry.userData.shared) glowMesh.geometry.dispose();
      stageFxGeo.dispose();
      stageFxMat.dispose();
      for (let i = 0; i < bars.length; i++) {
        if (bars[i].mesh.geometry) bars[i].mesh.geometry.dispose();
        if (bars[i].mesh.material) bars[i].mesh.material.dispose();
      }
      if (drumHead.geometry) drumHead.geometry.dispose();
      if (drumHead.material) drumHead.material.dispose();
      pGeo.dispose();
      pMat.dispose();
      atlasTex.dispose();
    }

    return {
      hitObjects: bars.map((b) => b.mesh).concat([drumState.mesh]),
      pulseBar,
      pulseDrum,
      pulseBeat,
      pulseHarmony,
      setMood,
      stepEffects,
      dispose
    };
  }

  /* ---------- Cozy Idea Generator (musical pentatonic motif + sleigh beat) ---------- */
  function makeCozyIdea(len) {
    const mel = Array.from({ length: 5 }, () => new Array(16).fill(false));
    const perc = new Array(16).fill(false);
    const motifs = [
      [0, -1, 2, -1, 3, -1, 4, 3, 2, -1, 3, -1, 2, 1, 0, -1],
      [2, -1, 3, 2, 4, -1, 3, -1, 2, -1, 1, -1, 0, 1, 2, -1],
      [0, 2, 3, -1, 4, -1, 3, 2, 1, -1, 2, 3, 2, -1, 0, -1],
      [4, -1, 3, -1, 2, 0, 2, -1, 3, -1, 4, 3, 2, -1, 0, -1]
    ];
    const base = motifs[(Math.random() * motifs.length) | 0];
    const shift = Math.random() < 0.35 ? 1 : 0;
    for (let i = 0; i < len; i++) {
      let d = base[i % 16];
      if (d >= 0) {
        if (i % 4 !== 0 && Math.random() < 0.25) {
          d = Math.max(0, Math.min(4, d + (Math.random() < 0.5 ? 1 : -1)));
        } else if (shift && i % 4 !== 0) {
          d = Math.min(4, d + shift);
        }
        mel[d][i] = true;
        // Occasional warm harmony dyad on strong phrase starts
        if ((i === 0 || i === 8) && Math.random() < 0.5) {
          mel[(d + 2) % 5][i] = true;
        }
      } else if (i % 2 === 0 && Math.random() < 0.28) {
        mel[(Math.random() * 5) | 0][i] = true;
      }
      // Sleigh bell groove on off-beats + light shimmer
      if (i % 4 === 2 || (i % 8 === 6 && Math.random() < 0.7) || (i === 0 && Math.random() < 0.4)) {
        perc[i] = true;
      }
    }
    // Ensure downbeat & end sound resolved
    if (!mel.some((row) => row[0])) mel[0][0] = true;
    return { mel, perc };
  }

  /* ---------- Main Game Flow ---------- */
  async function run(ctx) {
    const E = ctx.E, U = ctx.U, A = ctx.A, UI = ctx.UI, kid = ctx.kid;
    const HOOK = window.SD_STUDIO_TEST || null;
    let phase = "intro";
    let layer = null;
    let correct = 0;
    let saving = false;
    let playing = false;
    let bpm = 112;
    let inst = "celesta";
    let stepCount = ctx.grade <= 2 ? 8 : 16;
    let curPlayStep = -1;
    let lastTriggeredStep = -1;
    let playAnchorCtx = 0;
    let playAnchorMs = 0;
    let activePattern = null;

    const melGrid = Array.from({ length: 5 }, () => new Array(16).fill(false));
    const percGrid = new Array(16).fill(false);
    let startPattern = "";      // the saved jingle as it was loaded (all of it: notes, speed, instrument)
    const history = [];         // grids before the last changes, for Undo
    let startTune = "", fresh = 0, played = false;   // the notes as they were when composing began; beats still new since the last change; music was started

    // 0: celesta, 1: +marimba +synth, 2: +bass, 3: +sleigh
    const unlocked = new Set(["celesta"]);
    function applyUnlocks(n) {
      unlocked.clear();
      unlocked.add("celesta");
      if (n >= 1) { unlocked.add("marimba"); unlocked.add("synth"); }
      if (n >= 2) unlocked.add("bass");
      if (n >= 3) unlocked.add("sleigh");
    }

    // Build scene (27 draw calls, <= budget callsMax 28)
    const sceneFx = buildStudioScene(ctx);
    ctx._studioDispose = sceneFx.dispose;
    E.snowAt(0, -4);
    E.env("afternoon");
    kid.place(KID_POS.x, KID_POS.z, KID_POS.face);
    kid.root.position.y = STAGE_Y;
    ctx.camera(CAM_POS, CAM_LOOK, true);

    const isCalm = () => !!(ctx.settings && ctx.settings.calmMode);
    if (SD.CoopGames && typeof SD.CoopGames.mount === "function") {
      SD.CoopGames.mount("studio", { reduceMotion: !!E.reduceMotion, calm: isCalm() });
    }
    let beatStreak = 0;
    let beatFrac = 0;
    let nodPulse = 0;
    let padHitActive = 0;
    const padHitT = new Float32Array(6 * 16);
    const rowHitT = new Float32Array(6);

    function flashPad(rowIdx, col) {
      if (!dom || rowIdx < 0 || rowIdx > 5 || col < 0 || col >= 16) return;
      const cell = dom.cells[rowIdx][col];
      if (!cell) return;
      cell.classList.add("hit");
      padHitT[rowIdx * 16 + col] = isCalm() ? 0.16 : 0.13;
      padHitActive = 1;
    }

    function flashRow(rowIdx) {
      if (!dom || !dom.rowLbls || rowIdx < 0 || rowIdx > 5) return;
      const lbl = dom.rowLbls[rowIdx];
      if (!lbl) return;
      lbl.classList.add("hit");
      rowHitT[rowIdx] = 0.15;
      padHitActive = 1;
    }

    function degToRowIdx(deg) {
      return Math.max(0, Math.min(4, 4 - deg));
    }

    // Synchronized beat-locked kid rhythmic head-bob / bounce via poseHook (reduceMotion & calmMode safe)
    let dancePhase = 0;
    kid.poseHook = (k, dt) => {
      if (k.act) return; // never interrupt explicit cheer / hop / dance / oops reactions
      const reduce = !!E.reduceMotion;
      const calm = isCalm();
      if (reduce) {
        if (nodPulse > 0) nodPulse = 0;
        return; // zero bounce, sway, or head-bob when reduceMotion is active
      }
      if (nodPulse > 0) {
        nodPulse = Math.max(0, nodPulse - dt * 4.5);
        if (k.head && k.head.rotation) k.head.rotation.x += Math.sin(nodPulse * Math.PI) * (calm ? 0.06 : 0.14);
      }
      if (playing) {
        // Lock groove phase tightly to sequencer quarter-note beatFrac when advancing
        const targetPhase = beatFrac * Math.PI;
        dancePhase += dt * (bpm / 60) * Math.PI;
        const diff = Math.atan2(Math.sin(2 * (targetPhase - dancePhase)), Math.cos(2 * (targetPhase - dancePhase))) * 0.5;
        dancePhase += diff * Math.min(1, dt * 10);
        const bounce = Math.abs(Math.sin(dancePhase));
        const sway = Math.sin(dancePhase * 0.5);
        const energy = calm ? 0.25 : (1.0 + Math.min(0.28, beatStreak * 0.035));
        if (calm) {
          if (k.torso && k.torso.rotation) k.torso.rotation.z += sway * 0.025;
          if (k.head && k.head.rotation) {
            k.head.rotation.z -= sway * 0.022;
            k.head.rotation.x += Math.sin(dancePhase * 2) * 0.02;
          }
        } else {
          if (k.body && k.body.position) k.body.position.y += bounce * 0.095 * energy;
          const sq = 1 + (bounce - 0.5) * 0.06 * energy;
          if (k.body && k.body.scale) k.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
          if (k.torso && k.torso.rotation) k.torso.rotation.z += sway * 0.09 * energy;
          if (k.head && k.head.rotation) {
            k.head.rotation.z -= sway * 0.08 * energy;
            k.head.rotation.x += (bounce - 0.35) * 0.11 * energy;
          }
          if (k.arms && k.arms[0] && k.arms[1]) {
            k.arms[0].rotation.z -= 0.30 + Math.max(0, sway) * 0.45 * energy;
            k.arms[1].rotation.z += 0.30 + Math.max(0, -sway) * 0.45 * energy;
            k.arms[0].rotation.x -= 0.22 + bounce * 0.24 * energy;
            k.arms[1].rotation.x -= 0.22 + bounce * 0.24 * energy;
          }
          if (k.legs && k.legs[0] && k.legs[1]) {
            k.legs[0].rotation.x += sway * 0.12 * energy;
            k.legs[1].rotation.x -= sway * 0.12 * energy;
          }
        }
      } else if (phase === "compose") {
        const amp = calm ? 0.45 : 1.0;
        const idle = Math.sin(k.t * 2.2);
        if (k.torso && k.torso.rotation) k.torso.rotation.z += idle * 0.02 * amp;
        if (k.head && k.head.rotation) {
          k.head.rotation.y += Math.sin(k.t * 1.1) * 0.06 * amp;
          k.head.rotation.x += Math.sin(k.t * 2.2) * 0.025 * amp;
        }
      }
    };

    function stepValue(col) {
      const notes = [];
      for (let d = 0; d < 5; d++) {
        if (melGrid[d][col]) notes.push(d);
      }
      const hasPerc = !!percGrid[col];
      if (!notes.length && !hasPerc) return null;
      if (notes.length === 1 && !hasPerc) return notes[0];
      const arr = notes.slice();
      if (hasPerc) arr.push({ d: col % 5, inst: "perc", v: 0.85 });
      return arr.length === 1 ? arr[0] : arr;
    }

    function buildStepsArray(len) {
      const steps = [];
      for (let i = 0; i < len; i++) steps.push(stepValue(i));
      return steps;
    }

    function buildPattern() {
      return { bpm, inst, root: 72, steps: buildStepsArray(stepCount) };
    }

    /** The notes only (no speed, instrument or empty end), to tell whether the child changed the tune. */
    function tuneKey(p) {
      const s = p.steps.slice();
      while (s.length && s[s.length - 1] == null) s.pop();
      return JSON.stringify(s);
    }

    function hasAnyNotes() {
      for (let i = 0; i < stepCount; i++) {
        if (percGrid[i]) return true;
        for (let d = 0; d < 5; d++) if (melGrid[d][i]) return true;
      }
      return false;
    }

    function countActiveNotes() {
      let c = 0;
      for (let i = 0; i < stepCount; i++) {
        if (percGrid[i]) c++;
        for (let d = 0; d < 5; d++) if (melGrid[d][i]) c++;
      }
      return c;
    }

    function loadPattern(j) {
      if (!j || !Array.isArray(j.steps) || !j.steps.length) return false;
      for (let d = 0; d < 5; d++) melGrid[d].fill(false);
      percGrid.fill(false);
      const len = j.steps.length > 8 ? 16 : 8;
      stepCount = len;
      const jb = +j.bpm || 112;
      bpm = TEMPOS.reduce((best, t) => (Math.abs(t.bpm - jb) < Math.abs(best - jb) ? t.bpm : best), 112);
      // the child's own tune keeps its instrument, whatever today's quiz unlocked
      inst = INSTRUMENTS.some((x) => x.id === j.inst) ? j.inst : "celesta";
      unlocked.add(inst);

      for (let i = 0; i < Math.min(16, j.steps.length); i++) {
        const st = j.steps[i];
        const items = Array.isArray(st) ? st : [st];
        items.forEach((it) => {
          if (it == null || it === false || it === -1) return;
          if (typeof it === "object") {
            if (it.inst === "perc") { percGrid[i] = true; return; }
            const d = it.d != null ? it.d : it.n != null ? it.n : it.note;
            if (d != null && isFinite(+d)) melGrid[((Math.round(+d) % 5) + 5) % 5][i] = true;
          } else if (typeof it === "number" && isFinite(it)) {
            melGrid[((Math.round(it) % 5) + 5) % 5][i] = true;
          }
        });
      }
      return hasAnyNotes();
    }

    let lastCtxRunning = !!(A.ctx && A.ctx.state === "running");

    function syncAnchor() {
      playAnchorCtx = A.ctx ? A.ctx.currentTime + 0.05 : 0;
      playAnchorMs = performance.now() + 50;
      lastCtxRunning = !!(A.ctx && A.ctx.state === "running");
      lastTriggeredStep = -1;
    }

    function syncAudio(restartLoop) {
      if (!playing) {
        if (A.porchJingle) A.porchJingle(null);
        curPlayStep = -1;
        lastTriggeredStep = -1;
        return;
      }
      if (A.autoMusic) A.autoMusic(false);
      if (A.music) A.music(null);
      if (!activePattern || restartLoop) {
        activePattern = buildPattern();
        syncAnchor();
      } else {
        activePattern.bpm = bpm;
        activePattern.inst = inst;
        for (let i = 0; i < stepCount; i++) activePattern.steps[i] = stepValue(i);
      }
      if (A.porchJingle) A.porchJingle(activePattern, 1.0);
    }

    // UI references for live refresh
    let dom = null;

    function refreshPlayheadUI(step) {
      if (!dom) return;
      dom.beats.forEach((el, i) => el.classList.toggle("now", i === step));
      for (let r = 0; r < 6; r++) {
        const row = dom.cells[r];
        for (let c = 0; c < 16; c++) row[c].classList.toggle("now", c === step);
      }
    }

    function refreshAllUI() {
      if (!dom) return;
      dom.grid.style.setProperty("--cols", String(stepCount));
      dom.instBtns.forEach((btn) => {
        const id = btn.dataset.inst;
        const ok = unlocked.has(id);
        const info = INSTRUMENTS.find((x) => x.id === id);
        btn.classList.toggle("locked", !ok);
        btn.setAttribute("aria-pressed", String(id === inst));
        btn.innerHTML = `<span aria-hidden="true">${ok ? info.icon : "🔒"}</span><span>${info.label}</span>`;
      });
      dom.stepBtn.textContent = stepCount === 16 ? "📏 16 Steps" : "📏 8 Steps";
      const tInfo = TEMPOS.find((t) => t.bpm === bpm) || TEMPOS[1];
      dom.tempoBtn.textContent = `${tInfo.icon} ${tInfo.label} ${tInfo.bpm} BPM`;
      dom.playBtn.innerHTML = playing ? "⏹ Stop" : "▶ Play";
      dom.playBtn.classList.toggle("playing", playing);
      dom.beats.forEach((el, c) => { el.hidden = c >= stepCount; });
      for (let r = 0; r < 5; r++) {
        const deg = MEL_ROWS[r].deg;
        for (let c = 0; c < 16; c++) {
          const cell = dom.cells[r][c];
          cell.hidden = c >= stepCount;
          cell.setAttribute("aria-pressed", String(!!melGrid[deg][c]));
        }
      }
      for (let c = 0; c < 16; c++) {
        const cell = dom.cells[5][c];
        cell.hidden = c >= stepCount;
        cell.setAttribute("aria-pressed", String(!!percGrid[c]));
      }
      refreshPlayheadUI(curPlayStep);
      syncHook();
    }

    function setPlaying(on) {
      playing = !!on;
      if (playing) {
        played = true;
        A.unlock();
        syncAudio(true);
      } else {
        beatStreak = 0;
        beatFrac = 0;
        sceneFx.setMood(false, 0, 0, 0);
        syncAudio(false);
        refreshPlayheadUI(-1);
      }
      if (dom) {
        dom.playBtn.innerHTML = playing ? "⏹ Stop" : "▶ Play";
        dom.playBtn.classList.toggle("playing", playing);
      }
      syncHook();
    }

    function toggleCell(rowKey, col) {
      if (saving || col < 0 || col >= stepCount) return;
      remember();
      fresh = NEW_BEATS;
      A.unlock();
      if (rowKey === "perc") {
        percGrid[col] = !percGrid[col];
        if (percGrid[col]) {
          auditionNote(A, col % 5, "perc", true);
          sceneFx.pulseDrum();
          flashPad(5, col);
          nodPulse = 1.0;
        } else {
          A.sfx.tap();
        }
      } else {
        const deg = Math.max(0, Math.min(4, +rowKey));
        melGrid[deg][col] = !melGrid[deg][col];
        if (melGrid[deg][col]) {
          auditionNote(A, deg, inst, false);
          sceneFx.pulseBar(deg);
          flashPad(degToRowIdx(deg), col);
          nodPulse = 1.0;
        } else {
          A.sfx.tap();
        }
      }
      if (playing) syncAudio(false);
      else if (!played && phase === "compose") setPlaying(true);      // the first note starts the music, so every change is heard; Stop still stops it
      refreshAllUI();
    }

    function remember() {
      history.push({ mel: melGrid.map((row) => row.slice()), perc: percGrid.slice() });
      if (history.length > 10) history.shift();
      if (dom) dom.undoBtn.disabled = false;
    }

    /** Back one change. It does not count as new music: nothing is earned by undoing. */
    function undo() {
      if (saving || !history.length) return;
      A.unlock();
      A.sfx.tap();
      const was = history.pop();
      was.mel.forEach((row, d) => row.forEach((on, c) => { melGrid[d][c] = on; }));
      was.perc.forEach((on, c) => { percGrid[c] = on; });
      if (playing) syncAudio(false);
      refreshAllUI();
    }

    function applyIdea() {
      if (saving) return;
      remember();
      fresh = NEW_BEATS;
      A.unlock();
      A.sfx.sparkle();
      const idea = makeCozyIdea(stepCount);
      for (let d = 0; d < 5; d++) {
        for (let c = 0; c < 16; c++) melGrid[d][c] = c < stepCount && idea.mel[d][c];
      }
      for (let c = 0; c < 16; c++) percGrid[c] = c < stepCount && idea.perc[c];
      kid.react("hop");
      setPlaying(true);
      refreshAllUI();
    }

    function clearGrid() {
      if (saving) return;
      remember();
      A.unlock();
      A.sfx.tap();
      for (let d = 0; d < 5; d++) melGrid[d].fill(false);
      percGrid.fill(false);
      if (playing) setPlaying(false);
      else refreshAllUI();
    }

    function updateChips() {
      if (phase !== "compose" || saving) return;
      ctx.chips([
        { id: "inst", icon: "🎹", value: `${unlocked.size}/5`, label: "Voices" },
        { id: "work", icon: "🎶", value: `${Math.floor(ctx.worked() * 100)}%`, label: "New music" }
      ]);
    }

    function syncHook() {
      if (!HOOK) return;
      HOOK.state = {
        phase,
        correct,
        total: 3,
        work: ctx.worked(),
        stepCount,
        playing,
        inst,
        bpm,
        unlocked: Array.from(unlocked),
        noteCount: countActiveNotes(),
        savedPattern: ctx.player && ctx.player.porch ? ctx.player.porch.jingle : null,
        draws: E.renderer && E.renderer.info ? E.renderer.info.render.calls : 0
      };
    }

    async function saveAndFinish() {
      if (saving || !ctx.alive) return;
      const pat = buildPattern();

      if (!hasAnyNotes()) {
        A.sfx.tap();
        UI.toast("Tap a few note squares or Cozy Idea first!");
        return;
      }

      saving = true;
      phase = "saving";
      // nothing is written over the saved jingle unless the child changed it
      const savedNew = JSON.stringify(pat) !== startPattern;
      if (savedNew && SD.save && typeof SD.save.setPorch === "function") {
        SD.save.setPorch({ jingle: pat });
      }
      if (dom && dom.saveBtn) dom.saveBtn.disabled = true;

      if (A.autoMusic) A.autoMusic(false);
      if (A.music) A.music(null);
      if (pat && hasAnyNotes()) {
        playing = true;
        activePattern = pat;
        syncAnchor();
        if (A.porchJingle) A.porchJingle(pat, 1.0);
      }

      A.sfx.sparkle();
      sceneFx.pulseHarmony(1.0);
      kid.react("dance");
      const msg = savedNew ? "Saved to your porch! Walk by home in town to hear it!" : "Your Porch Jingle is still on your porch!";
      ctx.banner(msg, 3000, false);
      syncHook();

      await ctx.wait(1.85);
      if (!ctx.alive) return;

      const voiceNames = INSTRUMENTS.find((x) => x.id === pat.inst);
      const vLabel = voiceNames ? voiceNames.label : "Celesta Bells";
      // a day's first new tune pays; saving the same one again does not
      const bonus = savedNew && tuneKey(pat) !== startTune ? ctx.daily("jingle", 3) : 0;
      const lines = [
        `Quiz warm-up: ${correct} of 3 right`,
        savedNew ? `Porch Jingle saved (${pat.steps.length} steps · ${pat.bpm} BPM · ${vLabel})!` : "Your Porch Jingle stayed just as it was.",
        correct === 3 ? "All 5 instruments unlocked!" : `Unlocked ${unlocked.size} of 5 studio instruments!`
      ];
      if (bonus) lines.push(`New jingle of the day: ${ctx.money(bonus)}!`);
      ctx.finish({
        title: savedNew ? "Porch Jingle Saved!" : "Nice Jamming!",
        lines,
        score: Math.max(1, countActiveNotes() + correct * 3),
        right: correct,
        total: 3
      });
    }

    function buildOverlay() {
      injectCss();
      const old = document.getElementById("sdStudioLayer");
      if (old) old.remove();

      const el = document.createElement("div");
      el.id = "sdStudioLayer";
      if (isCalm() || E.reduceMotion) el.classList.add("bs-calm");
      el.setAttribute("role", "region");
      el.setAttribute("aria-label", "Porch Jingle Beat Studio");

      const dock = document.createElement("div");
      dock.className = "bs-dock";
      el.appendChild(dock);

      // 1. Top Bar: Instrument pills + 8/16 Step toggle + Tempo toggle
      const top = document.createElement("div");
      top.className = "bs-top";
      dock.appendChild(top);

      const instBox = document.createElement("div");
      instBox.className = "bs-insts";
      top.appendChild(instBox);

      const instBtns = INSTRUMENTS.map((info) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bs-pill";
        b.dataset.inst = info.id;
        b.onclick = () => {
          if (saving) return;
          A.unlock();
          if (!unlocked.has(info.id)) {
            A.sfx.tap();
            UI.toast(`🔒 Answer ${info.req}+ right in warm-up to unlock ${info.label}!`);
            return;
          }
          inst = info.id;
          auditionNote(A, 2, inst, false);
          sceneFx.pulseBar(2);
          if (playing) syncAudio(true);
          refreshAllUI();
        };
        instBox.appendChild(b);
        return b;
      });

      const opts = document.createElement("div");
      opts.className = "bs-opts";
      top.appendChild(opts);

      // the jingle is silent with Effects off: say so, with the way back
      const soundBtn = document.createElement("button");
      soundBtn.type = "button";
      soundBtn.className = "bs-pill bs-sound";
      soundBtn.textContent = "🔇 Sound is off - turn on";
      soundBtn.hidden = true;
      soundBtn.onclick = () => {
        A.unlock();
        const m = A.mixerState();
        if (m.sfxVolume <= 0) A.sfxVolume(0.9);
        A.setSfxMuted(false);
        if (SD.save.persist) SD.save.persist();
        if (playing) syncAudio(true);
      };
      opts.appendChild(soundBtn);

      const stepBtn = document.createElement("button");
      stepBtn.type = "button";
      stepBtn.className = "bs-pill";
      stepBtn.setAttribute("aria-label", "Toggle 8 or 16 steps");
      stepBtn.onclick = () => {
        if (saving) return;
        A.unlock();
        A.sfx.tap();
        stepCount = stepCount === 16 ? 8 : 16;
        if (playing) syncAudio(true);
        refreshAllUI();
      };
      opts.appendChild(stepBtn);

      const tempoBtn = document.createElement("button");
      tempoBtn.type = "button";
      tempoBtn.className = "bs-pill";
      tempoBtn.setAttribute("aria-label", "Change tempo");
      tempoBtn.onclick = () => {
        if (saving) return;
        A.unlock();
        A.sfx.tap();
        const idx = TEMPOS.findIndex((t) => t.bpm === bpm);
        bpm = TEMPOS[(idx + 1) % TEMPOS.length].bpm;
        if (playing) syncAudio(true);
        refreshAllUI();
      };
      opts.appendChild(tempoBtn);

      // 2. Step Sequencer Grid
      const gridWrap = document.createElement("div");
      gridWrap.className = "bs-grid-wrap";
      dock.appendChild(gridWrap);

      const grid = document.createElement("div");
      grid.className = "bs-grid";
      gridWrap.appendChild(grid);

      const corner = document.createElement("div");
      corner.className = "bs-corner";
      corner.textContent = "Beat";
      grid.appendChild(corner);

      const beats = [];
      for (let c = 0; c < 16; c++) {
        const b = document.createElement("div");
        b.className = "bs-beat" + (c % 4 === 0 ? " bar" : "");
        b.textContent = String(c + 1);
        grid.appendChild(b);
        beats.push(b);
      }

      const cells = [];
      const rowLbls = [];
      // 5 pentatonic melody rows (top-to-bottom: La, So, Mi, Re, Do)
      MEL_ROWS.forEach((row, rIdx) => {
        const lbl = document.createElement("button");
        lbl.type = "button";
        lbl.className = "bs-rlbl";
        lbl.style.setProperty("--rc", row.c1);
        lbl.innerHTML = `<span class="bs-dot" aria-hidden="true"></span><span>${row.sol} <small style="opacity:.65">${row.note}</small></span>`;
        lbl.onclick = () => {
          A.unlock();
          auditionNote(A, row.deg, inst, false);
          sceneFx.pulseBar(row.deg);
          flashRow(rIdx);
          nodPulse = 1.0;
        };
        grid.appendChild(lbl);
        rowLbls.push(lbl);

        const rowCells = [];
        for (let c = 0; c < 16; c++) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "bs-cell" + (c % 4 === 0 ? " bar" : "");
          btn.style.setProperty("--c1", row.c1);
          btn.style.setProperty("--c2", row.c2);
          btn.setAttribute("aria-label", `${row.sol} beat ${c + 1}`);
          btn.setAttribute("aria-pressed", "false");
          btn.onclick = () => toggleCell(row.deg, c);
          grid.appendChild(btn);
          rowCells.push(btn);
        }
        cells.push(rowCells);
      });

      // 6th row: Sleigh-Bell / Drum percussion row
      const pLbl = document.createElement("button");
      pLbl.type = "button";
      pLbl.className = "bs-rlbl perc";
      pLbl.style.setProperty("--rc", "#ffd24a");
      pLbl.innerHTML = `<span class="bs-dot" aria-hidden="true"></span><span>🔔 Sleigh</span>`;
      pLbl.onclick = () => {
        A.unlock();
        auditionNote(A, 2, "perc", true);
        sceneFx.pulseDrum();
        flashRow(5);
        nodPulse = 1.0;
      };
      grid.appendChild(pLbl);
      rowLbls.push(pLbl);

      const percCells = [];
      for (let c = 0; c < 16; c++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bs-cell perc" + (c % 4 === 0 ? " bar" : "");
        btn.style.setProperty("--c1", "#ffe688");
        btn.style.setProperty("--c2", "#f4b426");
        btn.setAttribute("aria-label", `Sleigh bell beat ${c + 1}`);
        btn.setAttribute("aria-pressed", "false");
        btn.onclick = () => toggleCell("perc", c);
        grid.appendChild(btn);
        percCells.push(btn);
      }
      cells.push(percCells);

      // 3. Bottom Transport + Primary Save Button
      const foot = document.createElement("div");
      foot.className = "bs-foot";
      dock.appendChild(foot);

      const tr = document.createElement("div");
      tr.className = "bs-tr";
      foot.appendChild(tr);

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "btn white bs-btn";
      playBtn.onclick = () => setPlaying(!playing);
      tr.appendChild(playBtn);

      const ideaBtn = document.createElement("button");
      ideaBtn.type = "button";
      ideaBtn.className = "btn bs-btn";
      ideaBtn.textContent = "🎲 Cozy Idea";
      ideaBtn.onclick = applyIdea;
      tr.appendChild(ideaBtn);

      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "btn white bs-btn";
      undoBtn.textContent = "↩ Undo";
      undoBtn.disabled = true;
      undoBtn.onclick = undo;
      tr.appendChild(undoBtn);

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn white bs-btn";
      clearBtn.textContent = "🧹 Clear";
      clearBtn.onclick = clearGrid;
      tr.appendChild(clearBtn);

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn green bs-save";
      saveBtn.textContent = "🏠 Save to My Porch!";
      saveBtn.onclick = () => saveAndFinish();
      foot.appendChild(saveBtn);

      document.body.appendChild(el);
      layer = el;
      ctx.studioOverlay = el;
      dom = { el, grid, beats, cells, rowLbls, instBtns, stepBtn, tempoBtn, soundBtn, playBtn, ideaBtn, undoBtn, clearBtn, saveBtn };
    }

    // 3D tapping on xylophone bars & sleigh drum
    ctx.onPointer((e) => {
      if (e.type !== "down" || saving) return;
      const h = e.hit(sceneFx.hitObjects);
      if (!h || !h.object) return;
      A.unlock();
      if (h.object.userData.isDrum) {
        auditionNote(A, 2, "perc", true);
        sceneFx.pulseDrum();
      } else if (h.object.userData.deg != null) {
        const d = h.object.userData.deg;
        auditionNote(A, d, inst, false);
        sceneFx.pulseBar(d);
      }
    });

    // Per-frame loop: playhead sync, beat-ring mood, tactile pad fade, 3D bar/drum spring animation
    let heldForLeave = false;
    ctx.every((dt) => {
      const sdt = Math.min(Math.max(dt, 0), 0.05);
      // Clear expired tactile pad hit classes without setTimeout timers or reflows
      if (padHitActive && dom) {
        let anyHit = false;
        for (let r = 0; r < 6; r++) {
          if (rowHitT[r] > 0) {
            rowHitT[r] -= sdt;
            if (rowHitT[r] <= 0 && dom.rowLbls[r]) dom.rowLbls[r].classList.remove("hit");
            else anyHit = true;
          }
          const base = r * 16;
          for (let c = 0; c < 16; c++) {
            const idx = base + c;
            if (padHitT[idx] > 0) {
              padHitT[idx] -= sdt;
              if (padHitT[idx] <= 0) dom.cells[r][c].classList.remove("hit");
              else anyHit = true;
            }
          }
        }
        if (!anyHit) padHitActive = 0;
      }

      // the music stops while the Leave window is up, and carries on if the child stays
      const leaving = !document.getElementById("confirm").hidden;
      if (leaving && playing) { setPlaying(false); heldForLeave = true; }
      else if (!leaving && heldForLeave) { heldForLeave = false; if (!saving) setPlaying(true); }
      if (dom) {
        dom.el.classList.toggle("bs-calm", isCalm() || !!E.reduceMotion);
        if (A.mixerState) dom.soundBtn.hidden = A.mixerState().sfxOn;
      }

      if (playing && activePattern) {
        const stepDur = 60 / bpm / 2;
        const ctxRunning = !!(A.ctx && A.ctx.state === "running");
        if (ctxRunning && !lastCtxRunning) {
          playAnchorCtx = A.ctx.currentTime - Math.max(0, (performance.now() - playAnchorMs) / 1000);
        }
        lastCtxRunning = ctxRunning;
        const elapsed = ctxRunning ? Math.max(0, A.ctx.currentTime - playAnchorCtx) : Math.max(0, (performance.now() - playAnchorMs) / 1000);
        const stepF = elapsed / stepDur;
        const stepIdx = Math.floor(stepF) % stepCount;
        beatFrac = (stepF * 0.5) % 1;
        if (stepIdx !== curPlayStep) {
          curPlayStep = stepIdx;
          refreshPlayheadUI(curPlayStep);
        }
        const absStep = Math.floor(stepF);
        let harmStep = 0;
        if (absStep !== lastTriggeredStep) {
          lastTriggeredStep = absStep;
          if (phase === "compose" && fresh > 0) {
            fresh--;
            ctx.work(1);
            if (fresh % 4 === 0 && SD.CoopGames && typeof SD.CoopGames.tick === "function") SD.CoopGames.tick(1);
          }
          if (stepIdx % 2 === 0) sceneFx.pulseBeat(stepIdx % 4 === 0 ? 1.0 : 0.72);
          let melCount = 0;
          for (let d = 0; d < 5; d++) {
            if (melGrid[d][stepIdx]) {
              melCount++;
              sceneFx.pulseBar(d);
              flashPad(degToRowIdx(d), stepIdx);
            }
          }
          const hasPerc = !!percGrid[stepIdx];
          if (hasPerc) {
            sceneFx.pulseDrum();
            flashPad(5, stepIdx);
          }
          if (melCount > 0 || hasPerc) {
            beatStreak = Math.min(16, beatStreak + 1);
            if (melCount >= 2) {
              harmStep = 0.85;
              sceneFx.pulseHarmony(0.85);
            } else if (melCount >= 1 && hasPerc && beatStreak >= 4) {
              harmStep = 0.55;
            }
          } else {
            beatStreak = Math.max(0, beatStreak - 1);
          }
        }
        sceneFx.setMood(true, beatFrac, Math.min(1, beatStreak / 8), harmStep);
      } else {
        sceneFx.setMood(false, 0, 0, 0);
      }

      sceneFx.stepEffects(dt);
      syncHook();
    });

    // Test hook helpers
    if (HOOK) {
      HOOK.api = {
        toggle(row, col) { toggleCell(row, col); },
        setInst(id) {
          if (!unlocked.has(id)) return false;
          inst = id;
          if (playing) syncAudio(true);
          refreshAllUI();
          return true;
        },
        setBpm(val) {
          const t = TEMPOS.find((x) => x.bpm === +val);
          if (!t) return false;
          bpm = t.bpm;
          if (playing) syncAudio(true);
          refreshAllUI();
          return true;
        },
        setSteps(n) {
          stepCount = +n === 16 ? 16 : 8;
          if (playing) syncAudio(true);
          refreshAllUI();
          return stepCount;
        },
        play(on) { setPlaying(on !== false); },
        idea() { applyIdea(); },
        clear() { clearGrid(); },
        undo() { undo(); },
        save() { return saveAndFinish(); }
      };
      syncHook();
    }

    /* ---------- Phase 1: Earn Studio Time & Instruments ---------- */
    phase = "ask";
    syncHook();
    ctx.banner("Answer 3 questions to unlock new instruments!", 2800, true);
    await ctx.wait(0.8);
    if (!ctx.alive) return;

    let res;
    if (HOOK && HOOK.skipQuestions != null) {
      correct = U.clamp(Math.round(+HOOK.skipQuestions) || 0, 0, 3);
      res = { correct, total: 3, results: [] };
    } else {
      res = await ctx.ask({ count: 3 });
      if (!ctx.alive) return;
      correct = U.clamp(res.correct || 0, 0, 3);
    }

    applyUnlocks(correct);
    if (correct > 0 && SD.CoopGames && typeof SD.CoopGames.tick === "function") SD.CoopGames.tick(correct);
    if (correct === 3) {
      sceneFx.pulseHarmony(1.0);
      kid.react("cheer");
      A.sfx.win();
      if (A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) A.playVoiceClip("npc:studio_cheer_" + U.randi(0, 2), "narrator", "");
      ctx.banner("3/3! All 5 voices!", 3200, "Awesome! You unlocked all 5 instruments!");
    } else if (correct >= 1) {
      sceneFx.pulseHarmony(0.5);
      kid.react("hop");
      A.sfx.right();
      ctx.banner(`${correct}/3 right! New voices unlocked!`, 2800, true);
    } else {
      kid.react("wave");
      ctx.banner("Time to compose your Porch Jingle!", 2600, true);
    }

    await ctx.wait(1.0);
    if (!ctx.alive) return;

    /* ---------- Phase 2: Interactive Beat Studio ---------- */
    phase = "compose";
    if (A.autoMusic) A.autoMusic(false);
    if (A.music) A.music(null);

    // Load saved Porch Jingle if present, else seed a cheerful 4-note starter chime
    const saved = ctx.player && ctx.player.porch && ctx.player.porch.jingle;
    if (!loadPattern(saved)) {
      melGrid[0][0] = true;
      melGrid[2][2] = true;
      melGrid[3][4] = true;
      melGrid[2][6] = true;
      percGrid[2] = true;
      percGrid[6] = true;
    }

    startTune = tuneKey(buildPattern());
    startPattern = saved && hasAnyNotes() ? JSON.stringify(buildPattern()) : "";
    buildOverlay();
    refreshAllUI();
    updateChips();
    ctx.banner("Tap the colorful squares to compose your Porch Jingle!", 2600, false);

    if (HOOK && HOOK.auto) {
      applyIdea();
      await ctx.wait(0.6);
      if (ctx.alive) saveAndFinish();
    }
  }

  SD.Games.register({
    id: "studio",
    name: "Beat Studio",
    icon: "🎵",
    color: 0xffe0f2,
    status: "ready",
    blurb: "Answer questions to unlock instruments and compose your own Porch Jingle!",
    unlock: { price: 40, label: "Unlock at the Lodge!" },
    enter(ctx) {
      return run(ctx);
    },
    exit(ctx) {
      if (SD.CoopGames && typeof SD.CoopGames.unmount === "function") SD.CoopGames.unmount("studio");
      if (SD.A && SD.A.porchJingle) SD.A.porchJingle(null);
      if (SD.A && SD.A.autoMusic) SD.A.autoMusic(true);
      if (ctx && typeof ctx._studioDispose === "function") {
        ctx._studioDispose();
        ctx._studioDispose = null;
      }
      const el = (ctx && ctx.studioOverlay) || document.getElementById("sdStudioLayer");
      if (el && el.parentNode) el.parentNode.removeChild(el);
      if (ctx) ctx.studioOverlay = null;
      if (ctx && ctx.kid) {
        ctx.kid.poseHook = null;
        if (typeof ctx.kid.pose === "function") ctx.kid.pose(null);
        if (ctx.kid.root) ctx.kid.root.position.y = 0;
        if (ctx.kid.body) {
          if (ctx.kid.body.scale) ctx.kid.body.scale.set(1, 1, 1);
          if (ctx.kid.body.position) ctx.kid.body.position.y = 0;
        }
        if (ctx.kid.torso && ctx.kid.torso.rotation) ctx.kid.torso.rotation.set(0, 0, 0);
        if (ctx.kid.head && ctx.kid.head.rotation) ctx.kid.head.rotation.set(0, 0, 0);
        if (ctx.kid.arms) for (let i = 0; i < 2; i++) if (ctx.kid.arms[i] && ctx.kid.arms[i].rotation) ctx.kid.arms[i].rotation.set(0, 0, 0);
        if (ctx.kid.legs) for (let i = 0; i < 2; i++) if (ctx.kid.legs[i] && ctx.kid.legs[i].rotation) ctx.kid.legs[i].rotation.set(0, 0, 0);
      }
      if (window.SD_STUDIO_TEST && window.SD_STUDIO_TEST.state) {
        window.SD_STUDIO_TEST.state.phase = "exited";
      }
    }
  });
})(window.SD);
