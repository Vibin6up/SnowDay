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
   Performance: <45 draw calls (static cabin/stage/bench in 1 merged mesh, 5 xylophone bars,
   1 sleigh drum head, 1 glow mesh, 1 halo mesh, 1 Points burst, S.ground, S.mountains, S.forest).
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
#sdStudioLayer .bs-pill[aria-pressed="true"]{background:linear-gradient(180deg,#ffe998,#ffcf4a);box-shadow:0 3px 0 var(--ink,#1d2b4f),0 0 0 3px rgba(255,207,74,.45)}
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
#sdStudioLayer .bs-rlbl:active{transform:scale(.97)}
#sdStudioLayer .bs-dot{flex:none;width:16px;height:16px;border-radius:50%;border:2.5px solid var(--ink,#1d2b4f);background:var(--rc,#ffcf4a)}
#sdStudioLayer .bs-rlbl.perc{background:#fff8db}
#sdStudioLayer .bs-cell{
  position:relative;height:clamp(32px,4.2vh,44px);padding:0;border-radius:11px;
  border:2.5px solid rgba(29,43,79,.26);background:#f6faff;
  box-shadow:inset 0 -3px 0 rgba(143,190,240,.26);display:grid;place-items:center;
  transition:transform .08s,background .1s,border-color .1s,box-shadow .1s;
}
#sdStudioLayer .bs-cell.bar{background:#eef6ff;border-color:rgba(29,43,79,.42)}
#sdStudioLayer .bs-cell::after{
  content:"";width:7px;height:7px;border-radius:50%;background:rgba(29,43,79,.16);transition:transform .1s,background .1s;
}
#sdStudioLayer .bs-cell[aria-pressed="true"]{
  border:3px solid var(--ink,#1d2b4f);
  background:linear-gradient(180deg,var(--c1,#ffe588),var(--c2,#ffcf4a));
  box-shadow:0 3px 0 var(--ink,#1d2b4f),inset 0 2px 0 rgba(255,255,255,.55);
}
#sdStudioLayer .bs-cell[aria-pressed="true"]::after{
  width:12px;height:12px;background:#fff;box-shadow:0 0 0 2px rgba(29,43,79,.45);
}
#sdStudioLayer .bs-cell.perc[aria-pressed="true"]::after{
  content:"🔔";width:auto;height:auto;background:none;box-shadow:none;font-size:clamp(14px,1.8vh,18px);line-height:1;
}
#sdStudioLayer .bs-cell.now{box-shadow:0 0 0 3px #ffcf4a,0 3px 0 var(--ink,#1d2b4f);border-color:var(--ink,#1d2b4f)}
#sdStudioLayer .bs-cell[aria-pressed="true"].now{transform:scale(1.06)}
#sdStudioLayer .bs-cell:active{transform:translateY(2px)}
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
  /* a message stands in the top bar for its few seconds, in place of the two boxes there: below it every spot is a button */
  body:has(#sdStudioLayer) .banner{top:calc(env(safe-area-inset-top,0px) + 8px);max-width:calc(100vw - 390px);padding:3px 12px;font-size:16px;line-height:1.15}
  body:has(#sdStudioLayer):has(.banner.show) #gameChips{visibility:hidden}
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
@media (prefers-reduced-motion:reduce){
  #sdStudioLayer .bs-dock{animation:none}
  #sdStudioLayer .bs-pill,#sdStudioLayer .bs-cell,#sdStudioLayer .bs-rlbl{transition:none}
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

  /* ---------- Cozy Music Cabin 3D Scene (< 45 draw calls total incl. kid) ---------- */
  function buildStudioScene(ctx) {
    const THREE = ctx.THREE, E = ctx.E, S = ctx.Scenery, U = ctx.U;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8);
    const ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 8);
    const torus = (r, t, sr, st) => new THREE.TorusGeometry(r, t, sr || 6, st || 14);
    const VM = () => E.vmat({ sparkle: false, rim: 0.9, fill: 0.16 });
    const GLOW = () => (S.glowMat ? S.glowMat() : E.basic(0xffffff, { vertexColors: true }));
    const HALO = () => (S.haloMat ? S.haloMat() : E.basic(0xffd282, { transparent: true, opacity: 0.2, depthWrite: false }));

    // 1. Snow clearing, distant peaks & framing evergreens outside cabin windows (4 draw calls)
    ctx.add(S.ground(80));
    const mtn = S.mountains({ arc: 1.4, foothills: true });
    mtn.position.set(0, 0, -10);
    ctx.add(mtn);
    ctx.add(S.forest([
      [-8.5, -5.0, 1.15, 0], [-10.8, -1.5, 1.25, 2], [-7.2, -9.5, 1.4, 3],
      [-3.4, -7.2, 1.1, 1], [3.6, -7.4, 1.15, 0], [8.5, -4.8, 1.2, 1],
      [10.8, -1.4, 1.3, 2], [7.4, -9.6, 1.45, 3], [0.2, -11.5, 1.5, 0]
    ]));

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
    [[-4.7, 0.6], [4.7, 0.6], [-4.4, 2.4], [4.4, 2.4], [0, 2.95]].forEach(([sx, sz], i) => {
      P.push({ g: new THREE.SphereGeometry(0.55, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc2d8f2, c2: 0xf4f9ff, p: [sx, 0, sz], s: [i === 4 ? 3.8 : 1.3, 0.38, 0.85] });
    });

    // Cozy woven circular studio rug under the kid
    P.push(
      { g: cyl(1.38, 1.42, 0.03, 22), c: 0xb83546, c2: 0xd94858, p: [KID_POS.x, STAGE_Y + 0.025, KID_POS.z] },
      { g: cyl(1.06, 1.06, 0.036, 20), c: 0xf4e8d2, c2: 0xfff8ec, p: [KID_POS.x, STAGE_Y + 0.028, KID_POS.z] },
      { g: cyl(0.68, 0.68, 0.04, 18), c: 0x357863, c2: 0x489a7f, p: [KID_POS.x, STAGE_Y + 0.03, KID_POS.z] }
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

    ctx.add(E.mesh(E.merge(P, { groundAo: true }), VM()));
    ctx.add(E.mesh(E.merge(L), GLOW()));
    const haloMesh = E.mesh(E.merge(HL.map(([x, y, z, s, c]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s }))), HALO());
    haloMesh.renderOrder = 3;
    ctx.add(haloMesh);

    // Subtle frosty pane tint across the 2 back windows (1 draw call)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.16, depthWrite: false });
    const glassGeo = E.merge([
      { g: new THREE.PlaneGeometry(1.98, 1.62), p: [-2.9, 2.4, wz + 0.02] },
      { g: new THREE.PlaneGeometry(1.98, 1.62), p: [2.9, 2.4, wz + 0.02] }
    ]);
    const glassMesh = E.mesh(glassGeo, glassMat);
    glassMesh.renderOrder = 2;
    ctx.add(glassMesh);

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
      bars.push({ mesh: m, baseY, hit: 0, hex: row.hex });
    });

    // 4. 1 Animated Sleigh Drum Head (1 draw call)
    const drumMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xfff5db }), { rim: 0.8, fill: 0.2 });
    const drumHead = E.mesh(cyl(0.43, 0.43, 0.05, 16), drumMat, dx0, STAGE_Y + 1.07, dz0 + 0.07);
    drumHead.rotation.set(0.34, 0, -0.15);
    drumHead.userData.isDrum = true;
    ctx.add(drumHead);
    const drumState = { mesh: drumHead, baseY: STAGE_Y + 1.07, hit: 0 };

    // 5. Musical Note / Star Sparkles (THREE.Points, 1 draw call)
    const NP = 36;
    const pPos = new Float32Array(NP * 3);
    const pCol = new Float32Array(NP * 3);
    const pVel = new Float32Array(NP * 3);
    const pLife = new Float32Array(NP);
    for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -9999;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
    const starTex = E.canvasTex(64, 64, (g) => {
      g.translate(32, 32);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 11 : 27;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = "rgba(29,43,79,0.75)";
      g.stroke();
    });
    const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.34, map: starTex, transparent: true, depthWrite: false, vertexColors: true, alphaTest: 0.04 }));
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    ctx.add(pts);
    let pCursor = 0, pActive = 0;
    const tmpCol = new THREE.Color();

    function spawnSpark(x, y, z, hex) {
      if (E.reduceMotion) return;
      tmpCol.setHex(hex || 0xffcf4a);
      for (let k = 0; k < 2; k++) {
        const i = pCursor;
        pCursor = (pCursor + 1) % NP;
        pPos[i * 3] = x + U.rand(-0.08, 0.08);
        pPos[i * 3 + 1] = y + 0.06;
        pPos[i * 3 + 2] = z + U.rand(-0.08, 0.08);
        pVel[i * 3] = U.rand(-0.45, 0.45);
        pVel[i * 3 + 1] = U.rand(1.1, 1.9);
        pVel[i * 3 + 2] = U.rand(-0.25, 0.35);
        pLife[i] = 0.72;
        pCol[i * 3] = tmpCol.r;
        pCol[i * 3 + 1] = tmpCol.g;
        pCol[i * 3 + 2] = tmpCol.b;
      }
      pActive = 2;
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
    }

    function pulseBar(deg) {
      const b = bars[deg];
      if (!b) return;
      b.hit = 1;
      spawnSpark(b.mesh.position.x, b.baseY + 0.08, bz, b.hex);
    }

    function pulseDrum() {
      drumState.hit = 1;
      spawnSpark(dx0, drumState.baseY + 0.08, dz0, 0xffd34d);
    }

    function stepEffects(dt) {
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (b.hit > 0) {
          b.hit = Math.max(0, b.hit - dt * 4.5);
          const e = b.hit * b.hit;
          b.mesh.position.y = b.baseY + Math.sin(e * Math.PI) * 0.11;
          b.mesh.scale.set(1 + e * 0.08, 1 + e * 0.25, 1 + e * 0.06);
          b.mesh.material.emissive.setHex(b.hex).multiplyScalar(e * 0.55);
        }
      }
      if (drumState.hit > 0) {
        drumState.hit = Math.max(0, drumState.hit - dt * 5.0);
        const e = drumState.hit * drumState.hit;
        drumState.mesh.position.y = drumState.baseY - Math.sin(e * Math.PI) * 0.035;
        drumState.mesh.scale.set(1 + e * 0.09, 1, 1 + e * 0.09);
        drumState.mesh.material.emissive.setHex(0xffd34d).multiplyScalar(e * 0.5);
      }
      if (pActive) {
        let any = false;
        for (let i = 0; i < NP; i++) {
          if (pLife[i] <= 0) continue;
          pLife[i] -= dt;
          any = true;
          const j = i * 3;
          pVel[j + 1] -= 0.7 * dt;
          pPos[j] += pVel[j] * dt;
          pPos[j + 1] += pVel[j + 1] * dt;
          pPos[j + 2] += pVel[j + 2] * dt;
          if (pLife[i] <= 0) pPos[j + 1] = -9999;
        }
        pGeo.attributes.position.needsUpdate = true;
        if (!any) pActive--;
      }
    }

    return {
      hitObjects: bars.map((b) => b.mesh).concat([drumState.mesh]),
      pulseBar,
      pulseDrum,
      stepEffects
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

    // Build scene (<45 draw calls)
    const sceneFx = buildStudioScene(ctx);
    E.snowAt(0, -4);
    E.env("afternoon");
    kid.place(KID_POS.x, KID_POS.z, KID_POS.face);
    kid.root.position.y = STAGE_Y;
    ctx.camera(CAM_POS, CAM_LOOK, true);

    // Beat-synced kid dance groove via poseHook
    let dancePhase = 0;
    kid.poseHook = (k, dt) => {
      if (k.act) return; // never interrupt explicit cheer / hop / dance / oops reactions
      if (playing) {
        dancePhase += dt * (bpm / 60) * Math.PI;
        const bounce = Math.abs(Math.sin(dancePhase));
        const sway = Math.sin(dancePhase * 0.5);
        k.body.position.y += bounce * 0.095;
        const sq = 1 + (bounce - 0.5) * 0.055;
        k.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        k.torso.rotation.z += sway * 0.085;
        k.head.rotation.z -= sway * 0.075;
        k.head.rotation.x += Math.sin(dancePhase * 2) * 0.04;
        k.arms[0].rotation.z -= 0.32 + Math.max(0, sway) * 0.45;
        k.arms[1].rotation.z += 0.32 + Math.max(0, -sway) * 0.45;
        k.arms[0].rotation.x -= 0.25 + bounce * 0.22;
        k.arms[1].rotation.x -= 0.25 + bounce * 0.22;
        k.legs[0].rotation.x += sway * 0.12;
        k.legs[1].rotation.x -= sway * 0.12;
      } else if (phase === "compose") {
        const idle = Math.sin(k.t * 2.2);
        k.torso.rotation.z += idle * 0.02;
        k.head.rotation.y += Math.sin(k.t * 1.1) * 0.06;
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
        } else {
          A.sfx.tap();
        }
      } else {
        const deg = Math.max(0, Math.min(4, +rowKey));
        melGrid[deg][col] = !melGrid[deg][col];
        if (melGrid[deg][col]) {
          auditionNote(A, deg, inst, false);
          sceneFx.pulseBar(deg);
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
      // 5 pentatonic melody rows (top-to-bottom: La, So, Mi, Re, Do)
      MEL_ROWS.forEach((row) => {
        const lbl = document.createElement("button");
        lbl.type = "button";
        lbl.className = "bs-rlbl";
        lbl.style.setProperty("--rc", row.c1);
        lbl.innerHTML = `<span class="bs-dot" aria-hidden="true"></span><span>${row.sol} <small style="opacity:.65">${row.note}</small></span>`;
        lbl.onclick = () => {
          A.unlock();
          auditionNote(A, row.deg, inst, false);
          sceneFx.pulseBar(row.deg);
        };
        grid.appendChild(lbl);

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
      };
      grid.appendChild(pLbl);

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
      dom = { el, grid, beats, cells, instBtns, stepBtn, tempoBtn, soundBtn, playBtn, ideaBtn, undoBtn, clearBtn, saveBtn };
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

    // Per-frame loop: playhead sync, 3D bar/drum animation
    let heldForLeave = false;
    ctx.every((dt) => {
      sceneFx.stepEffects(dt);

      // the music stops while the Leave window is up, and carries on if the child stays
      const leaving = !document.getElementById("confirm").hidden;
      if (leaving && playing) { setPlaying(false); heldForLeave = true; }
      else if (!leaving && heldForLeave) { heldForLeave = false; if (!saving) setPlaying(true); }
      if (dom && A.mixerState) dom.soundBtn.hidden = A.mixerState().sfxOn;

      if (playing && activePattern) {
        const stepDur = 60 / bpm / 2;
        const ctxRunning = !!(A.ctx && A.ctx.state === "running");
        if (ctxRunning && !lastCtxRunning) {
          playAnchorCtx = A.ctx.currentTime - Math.max(0, (performance.now() - playAnchorMs) / 1000);
        }
        lastCtxRunning = ctxRunning;
        const elapsed = ctxRunning ? Math.max(0, A.ctx.currentTime - playAnchorCtx) : Math.max(0, (performance.now() - playAnchorMs) / 1000);
        const stepIdx = Math.floor(elapsed / stepDur) % stepCount;
        if (stepIdx !== curPlayStep) {
          curPlayStep = stepIdx;
          refreshPlayheadUI(curPlayStep);
        }
        const absStep = Math.floor(elapsed / stepDur);
        if (absStep !== lastTriggeredStep) {
          lastTriggeredStep = absStep;
          if (phase === "compose" && fresh > 0) { fresh--; ctx.work(1); }
          for (let d = 0; d < 5; d++) {
            if (melGrid[d][stepIdx]) sceneFx.pulseBar(d);
          }
          if (percGrid[stepIdx]) sceneFx.pulseDrum();
        }
      }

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
    if (correct === 3) {
      kid.react("cheer");
      A.sfx.win();
      ctx.banner("3/3! All 5 voices!", 3200, "Awesome! You unlocked all 5 instruments!");
    } else if (correct >= 1) {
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
      if (SD.A && SD.A.porchJingle) SD.A.porchJingle(null);
      if (SD.A && SD.A.autoMusic) SD.A.autoMusic(true);
      const el = (ctx && ctx.studioOverlay) || document.getElementById("sdStudioLayer");
      if (el && el.parentNode) el.parentNode.removeChild(el);
      if (ctx && ctx.kid) {
        ctx.kid.poseHook = null;
        if (typeof ctx.kid.pose === "function") ctx.kid.pose(null);
        if (ctx.kid.root) ctx.kid.root.position.y = 0;
      }
      if (window.SD_STUDIO_TEST && window.SD_STUDIO_TEST.state) {
        window.SD_STUDIO_TEST.state.phase = "exited";
      }
    }
  });
})(window.SD);
