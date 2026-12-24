/* Mini-game: Cabin Cookie Bakery (id: "bakery").
   Cozy Winter Cabin Bakery (< 55 draw calls, Chromebook-lean):
     - Warm cabin counter, brick oven with animated hearth glow, cookie sheet tray, 3 icing piping bowls,
       frosted mullioned window looking out onto falling snow, pine forest (S.forest), & mountains (S.mountains).
     - Big central 3D Cookie Plate on a tilted display stand where 5 winter cookie shapes
       (Snowflake, Star, Pine Tree, Gingerbread, Mittens) get real 3D frosting coats, custom piped icing
       swirls, and 3D instanced toppings (Rainbow Sprinkles, Candy Stars, Marshmallow Drops, Sugar Pearls).
   Academic + Creative Loop (5 Cookie Orders):
     - Each round: solve an academic bakery question (ctx.ask({ count: 1 })) to bake a warm batch.
     - Each cookie starts in its order's shape. Every child frosts and sprinkles it (big buttons, or tap the
       3D plate / baking tray); a right answer adds the premium toppings.
     - Tap "Box It! ✨" to pack the cookie into a festive ribbon gift box, and make the kid cheer. Right answers pay at once;
       boxed cookies and finishing pay a little at the end.
     - Finish all 5 orders with a celebratory "Bakery Box Showcase" and ctx.finish(...).
   Test hook (harmless when unset): window.SD_BAKERY_TEST = { time, skipQuestions, auto }. */
(function (SD) {
  "use strict";

  const TOTAL_ORDERS = 5;
  const COUNTER_Y = 1.06;
  const DECK_Y = 0.28;
  const KID_POS = { x: -1.95, z: -0.78, face: 0.28 };
  const PLATE_POS = [0.35, COUNTER_Y + 0.30, 0.34];
  const PLATE_TILT = 0.24;
  const TRAY_POS = [-1.45, COUNTER_Y + 0.025, 0.46];
  const BOX_POS = [2.05, COUNTER_Y + 0.01, 0.48];
  const OVEN_POS = [-3.35, 1.32, -1.25];
  const CAM_POS = [0.15, 3.35, 7.5];
  const CAM_LOOK = [0.15, 1.48, -0.3];
  const CAM_LOOK_SHORT = [0.15, 0.3, -0.3];   // a phone on its side: the plate moves up, clear of the buttons
  const isShort = () => window.innerHeight <= 480;

  // the one topping every cookie gets; the others are the reward for a right answer
  const BASIC_TOPPING = "sprinkles";
  const UNDO_STEPS = 10;

  const ORDERS = [
    { id: "snowflake", name: "Snowflake Crunch", icon: "❄️", hint: "Snowflake Batch" },
    { id: "star", name: "Starlight Sugar", icon: "⭐", hint: "Starlight Batch" },
    { id: "tree", name: "Evergreen Pine", icon: "🎄", hint: "Pine Tree Batch" },
    { id: "gingerbread", name: "Gingerbread Joy", icon: "🍪", hint: "Gingerbread Batch" },
    { id: "mittens", name: "Cozy Mittens", icon: "🧤", hint: "Mitten Batch" }
  ];

  const SHAPES = [
    { id: "snowflake", label: "Snowflake", icon: "❄️" },
    { id: "star", label: "Star", icon: "⭐" },
    { id: "tree", label: "Pine", icon: "🎄" },
    { id: "gingerbread", label: "Ginger", icon: "🍪" },
    { id: "mittens", label: "Mittens", icon: "🧤" }
  ];

  const FROSTINGS = [
    { id: "vanilla", name: "Vanilla Snow", hex: 0xfff5e4, accent: 0xffd596, css: "#fff6e5", ring: "#e5c38b" },
    { id: "pink", name: "Peppermint Pink", hex: 0xff8cb8, accent: 0xfff2f7, css: "#ff8cb8", ring: "#d45384" },
    { id: "blue", name: "Sky Blue", hex: 0x6ec4ff, accent: 0xe8f6ff, css: "#6ec4ff", ring: "#328ad0" },
    { id: "mint", name: "Mint Green", hex: 0x6de0ae, accent: 0xe8fff5, css: "#6de0ae", ring: "#2ca372" },
    { id: "cocoa", name: "Cocoa", hex: 0x7d4a2d, accent: 0xf4d2aa, css: "#7d4a2d", ring: "#4f2c17" }
  ];

  const TOPPINGS = [
    { id: "sprinkles", label: "Rainbow Sprinkles", short: "Sprinkles", icon: "🌈", max: 36, perTap: 6, sfx: "pop",
      colors: [0xff5a6e, 0xffcf4a, 0x4fd18b, 0x57b8ff, 0xc78cff, 0xffffff] },
    { id: "stars", label: "Candy Stars", short: "Candy Stars", icon: "⭐", max: 20, perTap: 3, sfx: "sparkle",
      colors: [0xffd34a, 0xfff099, 0xff879d, 0x8ad6ff] },
    { id: "mallows", label: "Marshmallow Drops", short: "Mallows", icon: "🍡", max: 20, perTap: 3, sfx: "marshmallow",
      colors: [0xfffaf4, 0xffd6e6, 0xd7faea] },
    { id: "pearls", label: "Sugar Pearls", short: "Sugar Pearls", icon: "🫧", max: 28, perTap: 5, sfx: "pop",
      colors: [0xffffff, 0xffe7a8, 0xffc2db, 0xc9ecff] }
  ];

  const CSS = `
#sdBakeryLayer{position:fixed;inset:0;pointer-events:none;z-index:22;overflow:hidden}
#sdBakeryLayer .bk-bar{
  position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);
  transform:translate(-50%,130%);opacity:0;pointer-events:none;
  width:min(1180px,calc(100vw - 24px));
  display:flex;flex-direction:column;gap:clamp(6px,.9vh,10px);
  padding:clamp(9px,1.1vh,13px) clamp(12px,1.3vw,18px);
  background:var(--paper,linear-gradient(180deg,#fff,#f3f9ff));
  border:4px solid var(--ink,#1d2b4f);border-radius:26px;
  box-shadow:0 7px 0 var(--ink,#1d2b4f),var(--soft,0 14px 26px rgba(22,40,92,.24)),var(--hi,inset 0 3px 0 rgba(255,255,255,.75));
  transition:transform .38s cubic-bezier(.2,1.28,.4,1),opacity .22s;
}
#sdBakeryLayer .bk-bar.open{transform:translate(-50%,0);opacity:1;pointer-events:auto}
#sdBakeryLayer .bk-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
#sdBakeryLayer .bk-title-wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
#sdBakeryLayer .bk-order-pill{
  display:inline-flex;align-items:center;gap:7px;padding:4px 13px;border-radius:999px;
  background:linear-gradient(180deg,#fff6de,#ffe4a4);border:3px solid var(--ink,#1d2b4f);
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.18vw,19px);color:var(--ink,#1d2b4f);
}
#sdBakeryLayer .bk-streak{
  display:inline-flex;align-items:center;gap:4px;padding:4px 11px;border-radius:999px;
  background:#fff1d6;border:2.5px solid #d96b1f;color:#8a3600;
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(13px,1.02vw,16px);
}
#sdBakeryLayer .bk-tip{font-size:clamp(13px,1.05vw,16px);font-weight:700;color:var(--ink-2,#4a5b85)}
#sdBakeryLayer .bk-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-left:auto}
#sdBakeryLayer .bk-mini-btn{
  min-height:clamp(38px,4.6vh,46px);padding:0 clamp(11px,1vw,16px);font-size:clamp(14px,1.08vw,17px);
  box-shadow:0 3.5px 0 var(--ink,#1d2b4f),var(--hi);
}
#sdBakeryLayer .bk-box-btn{
  min-height:clamp(42px,5.2vh,52px);padding:0 clamp(16px,1.5vw,24px);font-size:clamp(16px,1.3vw,21px);
  box-shadow:0 4.5px 0 var(--ink,#1d2b4f),var(--soft);
}
#sdBakeryLayer .bk-groups{
  display:grid;grid-template-columns:1.15fr .92fr 1.25fr;gap:clamp(8px,.9vw,14px);align-items:stretch;
}
#sdBakeryLayer .bk-grp{
  display:flex;flex-direction:column;gap:5px;padding:7px 10px 9px;border-radius:18px;
  background:#eef5fd;border:2.5px solid rgba(29,43,79,.16);min-width:0;
}
#sdBakeryLayer .bk-lbl{
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.95vw,15px);
  letter-spacing:.03em;text-transform:uppercase;color:var(--ink-2,#4a5b85);padding-left:2px;
  display:flex;align-items:center;justify-content:space-between;
}
#sdBakeryLayer .bk-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#sdBakeryLayer .bk-shape{
  flex:1 1 auto;min-width:56px;min-height:clamp(40px,4.8vh,50px);padding:3px 2px;
  border:3px solid var(--ink,#1d2b4f);border-radius:14px;background:#fff;
  box-shadow:0 3px 0 var(--ink,#1d2b4f),var(--hi);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.05vw,16px);line-height:1;
  transition:transform .08s,background .12s;
}
#sdBakeryLayer .bk-shape span:first-child{font-size:clamp(17px,2vh,22px);line-height:1}
#sdBakeryLayer .bk-shape[aria-pressed="true"]{background:linear-gradient(180deg,#ffe998,#ffcf4a);transform:translateY(-1px)}
#sdBakeryLayer .bk-shape:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdBakeryLayer .bk-frosts{padding-top:6px}
#sdBakeryLayer .bk-frost{
  position:relative;width:clamp(36px,4.5vh,46px);height:clamp(36px,4.5vh,46px);padding:0;
  border-radius:50%;border:3.5px solid var(--ink,#1d2b4f);
  box-shadow:0 3px 0 var(--ink,#1d2b4f),inset 0 4px 0 rgba(255,255,255,.55),inset 0 -4px 0 rgba(0,0,0,.12);
  transition:transform .1s,box-shadow .1s;flex:none;
}
#sdBakeryLayer .bk-frost.pulse{animation:bkPulse 1.15s ease-in-out infinite}
#sdBakeryLayer .bk-frost[aria-pressed="true"]{
  transform:scale(1.13);
  box-shadow:0 0 0 3px #fff,0 0 0 6px var(--ink,#1d2b4f),0 5px 0 2px rgba(29,43,79,.24),inset 0 4px 0 rgba(255,255,255,.55);
}
#sdBakeryLayer .bk-frost[aria-pressed="true"]::after{
  content:"✓";position:absolute;inset:0;display:grid;place-items:center;
  font:900 18px/1 sans-serif;color:#1d2b4f;text-shadow:0 0 4px #fff,0 0 4px #fff;
}
#sdBakeryLayer .bk-top{
  position:relative;flex:1 1 0;min-width:68px;min-height:clamp(40px,4.8vh,50px);padding:3px 7px;
  border:3px solid var(--ink,#1d2b4f);border-radius:14px;background:#fff;
  box-shadow:0 3px 0 var(--ink,#1d2b4f),var(--hi);
  display:flex;align-items:center;justify-content:center;gap:5px;
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.92vw,15px);line-height:1.05;
  transition:transform .08s,background .12s;
}
#sdBakeryLayer .bk-top[aria-pressed="true"]{background:linear-gradient(180deg,#e9f8ff,#cceaff);border-color:#2367a8}
#sdBakeryLayer .bk-top:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdBakeryLayer .bk-cnt{
  position:absolute;top:-8px;right:-6px;z-index:1;
  display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:999px;
  background:#ffcf4a;border:2px solid var(--ink,#1d2b4f);font-size:11px;font-weight:800;
}
#sdBakeryLayer .bk-more{flex:3 1 0;min-width:0;font-weight:700;font-size:clamp(13px,1.05vw,16px);line-height:1.2;color:var(--ink-2,#4a5b85)}
#sdBakeryLayer .bk-tray-hint{
  position:absolute;left:0;top:0;transform:translate(-50%,-50%);
  padding:5px 14px;border-radius:999px;background:var(--sun,#ffcf4a);border:3px solid var(--ink,#1d2b4f);
  box-shadow:0 4px 0 var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;
  font-size:clamp(14px,1.2vw,18px);color:var(--ink,#1d2b4f);white-space:nowrap;
  opacity:0;transition:opacity .2s;pointer-events:none;
}
#sdBakeryLayer .bk-tray-hint.show{opacity:1;animation:bkBob 1.1s ease-in-out infinite}
#sdBakeryLayer .bk-showcase{
  position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:18px;
  background:radial-gradient(circle at 50% 45%,rgba(255,241,196,.38),rgba(24,36,72,.58) 78%);
  opacity:0;transition:opacity .35s;
}
#sdBakeryLayer .bk-showcase.show{opacity:1}
#sdBakeryLayer .bk-sc-card{
  position:relative;width:min(920px,96vw);max-height:92vh;overflow:auto;
  padding:clamp(18px,2.6vh,28px) clamp(18px,2.6vw,34px) clamp(18px,2.4vh,26px);
  background:linear-gradient(180deg,#fffef8 0%,#fff3db 55%,#ffe9c6 100%);
  border:5px solid var(--ink,#1d2b4f);border-radius:32px;
  box-shadow:0 10px 0 var(--ink,#1d2b4f),0 24px 48px rgba(20,30,62,.42),inset 0 4px 0 rgba(255,255,255,.85);
  text-align:center;transform:scale(.88);transition:transform .48s cubic-bezier(.2,1.4,.4,1);
}
#sdBakeryLayer .bk-showcase.show .bk-sc-card{transform:scale(1)}
#sdBakeryLayer .bk-sc-ribbon{
  display:inline-flex;align-items:center;gap:8px;padding:5px 18px;border-radius:999px;
  background:linear-gradient(180deg,#ff7b82,#d93a48);border:3px solid var(--ink,#1d2b4f);
  color:#fff;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.15vw,18px);
  box-shadow:0 3px 0 var(--ink,#1d2b4f);margin-bottom:8px;
}
#sdBakeryLayer .bk-sc-card h2{
  margin:2px 0 4px;font-family:var(--display,sans-serif);font-weight:800;
  font-size:clamp(28px,3vw,44px);line-height:1.05;color:var(--ink,#1d2b4f);
}
#sdBakeryLayer .bk-sc-sub{margin:0 0 14px;font-weight:700;font-size:clamp(15px,1.2vw,19px);color:var(--ink-2,#4a5b85)}
#sdBakeryLayer .bk-sc-box{
  display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(8px,1vw,14px);
  padding:14px;border-radius:24px;
  background:linear-gradient(180deg,#fff8ec,#fbe5c4);
  border:4px dashed #c86d44;box-shadow:inset 0 4px 12px rgba(130,68,26,.12);
  margin-bottom:14px;
}
#sdBakeryLayer .bk-sc-slot{
  display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 8px;
  border-radius:18px;background:#fff;border:3px solid var(--ink,#1d2b4f);
  box-shadow:0 4px 0 rgba(29,43,79,.22);
}
#sdBakeryLayer .bk-sc-pic{
  width:100%;aspect-ratio:1;max-width:128px;border-radius:14px;overflow:hidden;
  background:radial-gradient(circle at 50% 42%,#fffef9 0%,#f1e2cf 100%);
  border:2.5px solid rgba(29,43,79,.2);display:grid;place-items:center;
}
#sdBakeryLayer .bk-sc-pic img,#sdBakeryLayer .bk-sc-pic svg{width:100%;height:100%;object-fit:cover;display:block}
#sdBakeryLayer .bk-sc-name{font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(13px,1.05vw,16px);line-height:1.1;color:var(--ink,#1d2b4f)}
#sdBakeryLayer .bk-sc-stats{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:14px}
#sdBakeryLayer .bk-stat-pill{
  padding:6px 14px;border-radius:999px;background:#fff;border:3px solid var(--ink,#1d2b4f);
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.15vw,18px);color:var(--ink,#1d2b4f);
}
.bk-fly{position:fixed;left:0;top:0;z-index:26;font-size:44px;pointer-events:none;transition:transform .72s cubic-bezier(.45,-0.35,.6,1),opacity .2s .6s}
.bk-pop{position:fixed;left:0;top:0;z-index:27;padding:5px 13px;border-radius:999px;background:#fff7d1;border:3px solid #9a6000;box-shadow:0 3px 0 #9a6000;font-family:var(--display,sans-serif);font-weight:800;font-size:21px;color:#5a3200;pointer-events:none;white-space:nowrap;transition:transform .9s ease-out,opacity .35s .55s}
@keyframes bkBob{0%,100%{transform:translate(-50%,-50%)}50%{transform:translate(-50%,calc(-50% - 8px))}}
@keyframes bkPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.11)}}
@media (max-width:940px){
  #sdBakeryLayer .bk-groups{grid-template-columns:1fr;gap:6px}
  #sdBakeryLayer .bk-sc-box{grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}
}
@media (max-width:520px) and (min-height:481px){ #sdBakeryLayer .bk-bar{max-height:calc(100vh - 142px);overflow-y:auto;touch-action:pan-y} }   /* never up into the top bar */
/* fingers: nothing under 44 px (js/core/phone.js, tools/test_touch.py) */
@media (any-pointer:coarse){
  #sdBakeryLayer .bk-mini-btn,#sdBakeryLayer .bk-box-btn,#sdBakeryLayer .bk-shape,#sdBakeryLayer .bk-top{min-height:46px}
  #sdBakeryLayer .bk-frost{width:46px;height:46px}
}
/* a phone on its side: the buttons stay in one row on top, the choices scroll under them, the cookie stays in sight above */
@media (max-height:480px){
  #sdBakeryLayer .bk-bar{max-height:56vh;bottom:calc(env(safe-area-inset-bottom,0px) + 6px);gap:6px;padding:6px 10px 8px;border-radius:20px}
  #sdBakeryLayer .bk-head{flex:none;flex-wrap:nowrap}
  #sdBakeryLayer .bk-tip,#sdBakeryLayer .bk-streak{display:none}
  #sdBakeryLayer .bk-actions{flex-wrap:nowrap}
  #sdBakeryLayer .bk-mini-btn,#sdBakeryLayer .bk-box-btn{min-height:44px;padding:0 10px;font-size:14px;white-space:nowrap}
  #sdBakeryLayer .bk-groups{grid-template-columns:1fr 1fr 1fr;min-height:0;overflow-y:auto;touch-action:pan-y}
  #sdBakeryLayer .bk-grp{padding:5px 7px 8px}
  #sdBakeryLayer .bk-frost{width:44px;height:44px}
  #sdBakeryLayer .bk-shape,#sdBakeryLayer .bk-top{min-height:44px}
}
@media (max-height:480px),(max-width:520px){ .banner.show ~ #sdBakeryLayer .bk-tray-hint{opacity:0} }   /* no room for both */
@media (prefers-reduced-motion:reduce){
  #sdBakeryLayer .bk-bar,#sdBakeryLayer .bk-sc-card,.bk-fly,.bk-pop{transition:opacity .15s}
  #sdBakeryLayer .bk-tray-hint.show,#sdBakeryLayer .bk-frost.pulse{animation:none}
}
`;

  function injectCss() {
    if (document.getElementById("sdBakeryCss")) return;
    const s = document.createElement("style");
    s.id = "sdBakeryCss";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* ---------- 2D Cookie Shape Outlines & Polygon Helpers ---------- */
  function chaikin(pts, keepEnds) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (keepEnds && keepEnds.has(i)) {
        out.push([a[0], a[1]]);
      } else {
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    return out;
  }

  function getShapePoints(id) {
    const pts = [];
    if (id === "snowflake") {
      const step = Math.PI / 3;
      for (let k = 0; k < 6; k++) {
        const a0 = k * step - Math.PI / 2;
        const addP = (ang, r) => pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
        addP(a0 - step * 0.5, 0.31);
        addP(a0 - step * 0.21, 0.43);
        addP(a0 - step * 0.13, 0.63);
        addP(a0, 0.7);
        addP(a0 + step * 0.13, 0.63);
        addP(a0 + step * 0.21, 0.43);
      }
      return pts;
    }
    if (id === "star") {
      for (let k = 0; k < 10; k++) {
        const a = Math.PI / 2 + (k * Math.PI) / 5;
        const r = k % 2 === 0 ? 0.71 : 0.37;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return chaikin(pts);
    }
    if (id === "tree") {
      return [
        [-0.14, -0.62], [0.14, -0.62], [0.14, -0.44],
        [0.6, -0.44], [0.27, -0.14],
        [0.48, -0.14], [0.19, 0.16],
        [0.34, 0.16], [0.0, 0.67],
        [-0.34, 0.16], [-0.19, 0.16],
        [-0.48, -0.14], [-0.27, -0.14],
        [-0.6, -0.44], [-0.14, -0.44]
      ];
    }
    if (id === "gingerbread") {
      const right = [
        [0.0, -0.25], [0.1, -0.32], [0.14, -0.52], [0.24, -0.61], [0.36, -0.57],
        [0.33, -0.32], [0.25, -0.1], [0.52, -0.04], [0.62, 0.08], [0.55, 0.21],
        [0.22, 0.22], [0.17, 0.27], [0.27, 0.39], [0.24, 0.54], [0.12, 0.62]
      ];
      right.forEach((p) => pts.push(p));
      pts.push([0.0, 0.64]);
      for (let i = right.length - 1; i >= 1; i--) {
        pts.push([-right[i][0], right[i][1]]);
      }
      return chaikin(pts);
    }
    // mittens
    const raw = [
      [-0.34, -0.6], [0.26, -0.6], [0.28, -0.38], [0.24, -0.24],
      [0.44, -0.14], [0.58, 0.02], [0.52, 0.18], [0.32, 0.14],
      [0.28, 0.36], [0.16, 0.56], [-0.06, 0.62], [-0.28, 0.54],
      [-0.38, 0.32], [-0.38, -0.06], [-0.34, -0.38]
    ];
    return chaikin(raw, new Set([0, 1]));
  }

  function makeThreeShape(pts, scale) {
    const s = scale == null ? 1 : scale;
    const sh = new window.THREE.Shape();
    sh.moveTo(pts[0][0] * s, pts[0][1] * s);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0] * s, pts[i][1] * s);
    sh.closePath();
    return sh;
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const hit = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (hit) inside = !inside;
    }
    return inside;
  }

  /* Note: rotateX(-PI/2) maps (x, y, z) -> (x, z, -y), so 2D poly point (px, py) sits at 3D local (px, y, -py). */
  function clampCookieXZ(lx, lz, poly) {
    if (pointInPoly(lx, -lz, poly)) return [lx, lz];
    for (let k = 0.85; k >= 0.15; k -= 0.15) {
      if (pointInPoly(lx * k, -lz * k, poly)) return [lx * k, lz * k];
    }
    return [0, 0];
  }

  function sampleInPoly(poly) {
    for (let tries = 0; tries < 28; tries++) {
      const x = (Math.random() * 2 - 1) * 0.56;
      const y = (Math.random() * 2 - 1) * 0.56;
      if (pointInPoly(x, y, poly)) return [x, -y];
    }
    return [(Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14];
  }

  /* ---------- Crisp 2D SVG Cookie Art (Showcase Fallback & Icon Polish) ---------- */
  function cookieSvg(recipe) {
    const shapeId = recipe.shape || "snowflake";
    const pts = getShapePoints(shapeId);
    const polyStr = pts.map(([x, y]) => `${(50 + x * 56).toFixed(1)},${(50 - y * 56).toFixed(1)}`).join(" ");
    const frostPts = pts.map(([x, y]) => `${(50 + x * 47).toFixed(1)},${(50 - y * 47).toFixed(1)}`).join(" ");
    const fr = FROSTINGS.find((f) => f.id === recipe.frosting);
    const frostFill = fr ? fr.css : "none";
    const strokeCol = fr ? fr.ring : "#9a5d2a";
    let dots = "";
    const t = recipe.toppings || {};
    const addDots = (n, col, r) => {
      for (let i = 0; i < Math.min(n, 8); i++) {
        const a = i * 2.3 + (r * 3);
        const rad = 8 + (i % 3) * 8;
        dots += `<circle cx="${(50 + Math.cos(a) * rad).toFixed(1)}" cy="${(50 + Math.sin(a) * rad).toFixed(1)}" r="${r}" fill="${col}"/>`;
      }
    };
    if (t.sprinkles) addDots(t.sprinkles, "#ff5a6e", 2.1);
    if (t.stars) addDots(t.stars, "#ffd34a", 2.7);
    if (t.mallows) addDots(t.mallows, "#ffffff", 3.1);
    if (t.pearls) addDots(t.pearls, "#e4f4ff", 2.2);
    return `<svg viewBox="0 0 100 100" aria-hidden="true">
      <polygon points="${polyStr}" fill="#e2a860" stroke="#8a5224" stroke-width="4" stroke-linejoin="round"/>
      ${fr ? `<polygon points="${frostPts}" fill="${frostFill}" stroke="${strokeCol}" stroke-width="2.5" stroke-linejoin="round"/>` : ""}
      ${dots}
    </svg>`;
  }

  /* ---------- 3D Geometry Builders (cached via E.geo for instant replays) ---------- */
  function buildCookieBaseGeo(E, THREE, shapeId) {
    return E.geo("bk.cookie." + shapeId, () => {
      const pts = getShapePoints(shapeId);
      const g = new THREE.ExtrudeGeometry(makeThreeShape(pts, 1), {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.026,
        bevelSize: 0.026,
        bevelSegments: 2,
        curveSegments: 8
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.026, 0);
      const warmEdge = new THREE.Color(0xc47e39);
      return E.merge([{
        g,
        c: 0xebb66e,
        c2: 0xf7cf8a,
        f(col, x, y, z) {
          const edge = Math.min(1, Math.max(0, (Math.hypot(x, z) - 0.32) / 0.38));
          col.lerp(warmEdge, edge * 0.55);
          if (y < 0.03) col.multiplyScalar(0.86);
        }
      }]);
    });
  }

  function buildFrostGeo(E, THREE, shapeId) {
    return E.geo("bk.frost." + shapeId, () => {
      const pts = getShapePoints(shapeId);
      const g = new THREE.ExtrudeGeometry(makeThreeShape(pts, 0.85), {
        depth: 0.034,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.018,
        bevelSegments: 2,
        curveSegments: 8
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.132, 0);
      return g;
    });
  }

  function buildSwirlGeo(E, THREE, shapeId) {
    return E.geo("bk.swirl." + shapeId, () => {
      const pts = getShapePoints(shapeId);
      const parts = [];
      const pipeY = 0.186;
      const addTube = (arr, radius, closed) => {
        const vecs = arr.map(([x, y]) => new THREE.Vector3(x, pipeY, -y));
        const curve = new THREE.CatmullRomCurve3(vecs, !!closed);
        parts.push({ g: new THREE.TubeGeometry(curve, Math.max(12, arr.length * 2), radius, 6, !!closed), c: 0xffffff });
      };

      // Outer piped border along cookie edge (inset 0.72)
      const border = [];
      const step = Math.max(1, Math.floor(pts.length / 28));
      for (let i = 0; i < pts.length; i += step) {
        border.push([pts[i][0] * 0.72, pts[i][1] * 0.72]);
      }
      addTube(border, 0.021, true);

      // Shape-specific artisan icing details
      if (shapeId === "snowflake") {
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 - Math.PI / 2;
          addTube([[0, 0], [Math.cos(a) * 0.42, Math.sin(a) * 0.42]], 0.017, false);
        }
        parts.push({ g: new THREE.SphereGeometry(0.055, 8, 6), c: 0xffffff, p: [0, pipeY + 0.01, 0], s: [1, 0.55, 1] });
      } else if (shapeId === "star") {
        const inner = [];
        for (let k = 0; k < 10; k++) {
          const a = Math.PI / 2 + (k * Math.PI) / 5;
          const r = k % 2 === 0 ? 0.3 : 0.16;
          inner.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        addTube(inner, 0.016, true);
        parts.push({ g: new THREE.SphereGeometry(0.052, 8, 6), c: 0xffffff, p: [0, pipeY + 0.01, 0], s: [1, 0.55, 1] });
      } else if (shapeId === "tree") {
        addTube([[-0.32, -0.34], [0.0, -0.25], [0.32, -0.34]], 0.018, false);
        addTube([[-0.22, -0.06], [0.0, 0.02], [0.22, -0.06]], 0.018, false);
        addTube([[-0.12, 0.22], [0.0, 0.28], [0.12, 0.22]], 0.016, false);
        parts.push({ g: new THREE.OctahedronGeometry(0.058, 0), c: 0xffffff, p: [0, pipeY + 0.015, -0.48], s: [1, 0.5, 1] });
      } else if (shapeId === "gingerbread") {
        // Cute icing face, chest buttons & piped wrist/ankle squiggles
        [[-0.075, -0.45], [0.075, -0.45]].forEach(([ex, ez]) => {
          parts.push({ g: new THREE.SphereGeometry(0.028, 7, 5), c: 0xffffff, p: [ex, pipeY + 0.008, ez], s: [1, 0.6, 1] });
        });
        addTube([[-0.08, 0.39], [0, 0.34], [0.08, 0.39]], 0.014, false);
        [0.06, -0.04, -0.14].forEach((py) => {
          parts.push({ g: new THREE.SphereGeometry(0.032, 7, 5), c: 0xffffff, p: [0, pipeY + 0.01, -py], s: [1, 0.6, 1] });
        });
      } else {
        // Mittens: cozy cuff zigzag + little heart dot
        addTube([[-0.26, -0.42], [-0.13, -0.35], [0.0, -0.42], [0.13, -0.35], [0.21, -0.42]], 0.018, false);
        parts.push({ g: new THREE.SphereGeometry(0.055, 8, 6), c: 0xffffff, p: [-0.05, pipeY + 0.01, -0.08], s: [1.1, 0.55, 1.1] });
      }
      return E.merge(parts);
    });
  }

  function buildToppingGeo(E, THREE, id) {
    return E.geo("bk.top." + id, () => {
      if (id === "sprinkles") {
        const g = new THREE.CylinderGeometry(0.018, 0.018, 0.078, 6);
        g.rotateZ(Math.PI / 2);
        return g;
      }
      if (id === "stars") {
        const sh = new THREE.Shape();
        for (let k = 0; k < 10; k++) {
          const a = Math.PI / 2 + (k * Math.PI) / 5;
          const r = k % 2 === 0 ? 0.052 : 0.024;
          if (k === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false });
        g.rotateX(-Math.PI / 2);
        return g;
      }
      if (id === "mallows") {
        return new THREE.CylinderGeometry(0.042, 0.044, 0.058, 8);
      }
      // pearls
      return new THREE.SphereGeometry(0.032, 8, 6);
    });
  }

  /* ---------- Cozy Cabin Bakery 3D World (< 55 draw calls total) ---------- */
  function buildBakeryScene(ctx) {
    const THREE = ctx.THREE, E = ctx.E, S = ctx.Scenery;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8);
    const ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 8);
    const torus = (r, t, sr, st) => new THREE.TorusGeometry(r, t, sr || 6, st || 14);
    const VM = () => E.vmat({ sparkle: false, rim: 0.85, fill: 0.16 });
    const GLOW = () => (S.glowMat ? S.glowMat() : E.basic(0xffffff, { vertexColors: true }));
    const HALO = () => (S.haloMat ? S.haloMat() : E.basic(0xffd282, { transparent: true, opacity: 0.2, depthWrite: false }));

    // 1. Snow clearing, distant peaks & pine backdrop seen through frosted window (4 draw calls)
    ctx.add(S.ground(80));
    const mtn = S.mountains({ arc: 1.45, foothills: true });
    mtn.position.set(0, 0, -10);
    ctx.add(mtn);
    ctx.add(S.forest([
      [-8.2, -5.2, 1.15, 0], [-10.5, -1.8, 1.25, 2], [-5.5, -8.5, 1.35, 3],
      [-2.1, -6.5, 1.1, 1], [0.4, -7.2, 1.22, 0], [2.7, -6.4, 1.15, 2],
      [5.4, -8.2, 1.4, 3], [8.5, -5.0, 1.2, 1], [10.8, -1.6, 1.3, 0]
    ]));

    // 2. Merged static Cabin Bakery shell, counter, brick oven, baking tray & piping bowls (1 draw call)
    const P = [], L = [], HL = [];
    const wz = -2.25;
    const logLo = [0x6f4222, 0x7c4b28, 0x653a1e];
    const logHi = [0x9e683a, 0xab7343, 0x905b32];
    const addLog = (x0, x1, y, idx) => {
      P.push({ g: cyl(0.19, 0.19, x1 - x0, 7), c: logLo[idx % 3], c2: logHi[idx % 3], p: [(x0 + x1) * 0.5, y, wz], r: [0, 0, Math.PI / 2] });
    };

    // Baker's wooden floor deck + snow skirts outside
    P.push(
      { g: box(9.4, DECK_Y, 4.8), c: 0x6b4022, c2: 0x966338, ao: 0.22, p: [0, DECK_Y * 0.5, -0.35] },
      { g: box(9.6, 0.08, 5.0), c: 0x573219, c2: 0x804f2a, p: [0, DECK_Y - 0.03, -0.35] }
    );
    [[-4.9, -0.2], [4.9, -0.2], [-4.5, 2.2], [4.5, 2.2]].forEach(([sx, sz]) => {
      P.push({ g: new THREE.SphereGeometry(0.58, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc2d8f2, c2: 0xf4f9ff, p: [sx, 0, sz], s: [1.3, 0.36, 0.9] });
    });

    // Log cabin back wall with panoramic bakery window cutout (x: -1.15 .. 2.85, y: 1.45 .. 3.35)
    for (let i = 0; i < 10; i++) {
      const y = 0.45 + i * 0.39;
      if (y < 1.45 || y > 3.38) {
        addLog(-5.5, 5.5, y, i);
      } else {
        addLog(-5.5, -1.18, y, i);
        addLog(2.88, 5.5, y, i + 1);
      }
    }
    // Corner posts, cabin header beam & warm pitched gable
    [-5.35, 5.35].forEach((cx) => {
      P.push(
        { g: box(0.38, 4.3, 0.38), c: 0x4b2a16, c2: 0x764726, p: [cx, 2.15, wz + 0.06] },
        { g: box(0.32, 3.6, 0.32), c: 0x58331a, c2: 0x84522d, p: [cx * 0.86, 1.8, 1.5] }
      );
    });
    P.push(
      { g: box(11.4, 0.32, 0.4), c: 0x4b2a16, c2: 0x784826, p: [0, 4.28, wz + 0.1] },
      { g: box(11.4, 0.22, 0.26), c: 0x5d361c, c2: 0x8b5730, p: [0, 3.98, -0.4] }
    );
    const gTri = new THREE.Shape();
    gTri.moveTo(-5.5, 0); gTri.lineTo(5.5, 0); gTri.lineTo(0, 2.1); gTri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(gTri, { depth: 0.28, bevelEnabled: false }), c: 0x704223, c2: 0x9b6236, p: [0, 4.25, wz - 0.14] });

    // Wide frosted bakery window frame, mullions & snowy outer sill
    const winX = 0.85, winY = 2.42, winW = 4.02, winH = 1.9;
    P.push(
      { g: box(winW + 0.28, 0.15, 0.44), c: 0x4d2c17, c2: 0x7c4b28, p: [winX, winY - winH * 0.5 - 0.05, wz + 0.04] },
      { g: box(winW + 0.24, 0.14, 0.36), c: 0x4d2c17, c2: 0x7c4b28, p: [winX, winY + winH * 0.5 + 0.04, wz + 0.02] },
      { g: box(0.16, winH + 0.16, 0.36), c: 0x4d2c17, c2: 0x7c4b28, p: [winX - winW * 0.5 - 0.05, winY, wz + 0.02] },
      { g: box(0.16, winH + 0.16, 0.36), c: 0x4d2c17, c2: 0x7c4b28, p: [winX + winW * 0.5 + 0.05, winY, wz + 0.02] },
      { g: box(0.08, winH, 0.16), c: 0x62391d, c2: 0x8c5832, p: [winX - 0.67, winY, wz + 0.02] },
      { g: box(0.08, winH, 0.16), c: 0x62391d, c2: 0x8c5832, p: [winX + 0.67, winY, wz + 0.02] },
      { g: box(winW, 0.08, 0.16), c: 0x62391d, c2: 0x8c5832, p: [winX, winY + 0.12, wz + 0.02] },
      { g: ball(0.4, 8, 4), c: 0xc2d8f2, c2: 0xf7fbff, p: [winX, winY - winH * 0.5 + 0.02, wz - 0.22], s: [5.0, 0.24, 0.55] }
    );

    // Cozy Brick & Cast-Iron Bakery Oven on the left behind counter
    const ox = OVEN_POS[0], oz = OVEN_POS[2];
    P.push(
      { g: box(1.85, 1.32, 1.32), c: 0x8f4c3c, c2: 0xb5654e, ao: 0.25, p: [ox, DECK_Y + 0.66, oz] },
      { g: box(1.98, 0.14, 1.44), c: 0x5c667a, c2: 0x8995ab, p: [ox, DECK_Y + 1.36, oz] },
      { g: box(1.52, 1.12, 1.15), c: 0x945040, c2: 0xb86a54, p: [ox, DECK_Y + 1.98, oz - 0.05] },
      { g: cyl(0.75, 0.75, 1.16, 12), c: 0x945040, c2: 0xbd6e58, p: [ox, DECK_Y + 2.48, oz - 0.05], r: [Math.PI / 2, 0, 0] },
      // Chimney flue pipe
      { g: cyl(0.2, 0.24, 1.8, 10), c: 0x2c3447, c2: 0x45506b, p: [ox, DECK_Y + 3.45, oz - 0.1] },
      // Cast-iron arched oven mouth frame + hearth ledge
      { g: box(1.06, 0.1, 0.36), c: 0x2a3142, c2: 0x444f68, p: [ox, DECK_Y + 1.42, oz + 0.58] },
      { g: box(0.92, 0.72, 0.14), c: 0x262c3b, p: [ox, DECK_Y + 1.82, oz + 0.52] },
      { g: box(0.74, 0.56, 0.12), c: 0x4a2016, p: [ox, DECK_Y + 1.79, oz + 0.55] },
      // Flour tin & rolling pin on top of oven ledge
      { g: cyl(0.17, 0.17, 0.32, 10), c: 0xf4efe4, c2: 0xffffff, p: [ox + 0.56, DECK_Y + 1.58, oz + 0.25] },
      { g: cyl(0.18, 0.18, 0.05, 10), c: 0xd93a48, p: [ox + 0.56, DECK_Y + 1.76, oz + 0.25] }
    );
    // Warm glowing hearth interior + oven glow pool
    L.push({ g: box(0.68, 0.44, 0.08), c: 0xff9d3b, c2: 0xffe885, p: [ox, DECK_Y + 1.76, oz + 0.61] });
    HL.push([ox, DECK_Y + 1.76, oz + 0.74, 2.2, 0xffa842]);

    // Cozy Wooden Bakery Counter (cream paneling, red scalloped trim, warm oak top)
    const cw = 6.9, cx0 = 0.25, cz0 = 0.46;
    P.push(
      { g: box(cw, COUNTER_Y - 0.12, 1.32), c: 0xf2dfc4, c2: 0xfff5e4, ao: 0.2, p: [cx0, (COUNTER_Y - 0.12) * 0.5, cz0] },
      { g: box(cw + 0.26, 0.13, 1.52), c: 0xa46837, c2: 0xd19458, p: [cx0, COUNTER_Y - 0.06, cz0] },
      { g: box(cw + 0.08, 0.14, 0.07), c: 0xc93b47, c2: 0xe65662, p: [cx0, COUNTER_Y - 0.19, cz0 + 0.67] },
      { g: box(cw + 0.08, 0.11, 0.07), c: 0x764726, p: [cx0, 0.055, cz0 + 0.67] }
    );
    for (let i = 0; i < 12; i++) {
      P.push({
        g: box(0.46, 0.62, 0.04),
        c: i % 2 ? 0xd9a166 : 0xe6b57d,
        p: [cx0 - 3.05 + i * 0.555, 0.44, cz0 + 0.67]
      });
    }
    // Pine garland + berries along counter front
    for (let i = 0; i < 24; i++) {
      const k = i / 23;
      const gx = cx0 - 3.2 + k * 6.4;
      const gy = COUNTER_Y - 0.12 - Math.abs(Math.sin(k * Math.PI * 4)) * 0.06;
      P.push({ g: new THREE.IcosahedronGeometry(0.068, 0), c: i % 2 ? 0x2a7d50 : 0x3b9b66, p: [gx, gy, cz0 + 0.72], s: [1.5, 0.8, 0.8] });
      if (i % 4 === 2) P.push({ g: ball(0.038, 6, 4), c: 0xe03a48, p: [gx, gy - 0.02, cz0 + 0.78] });
    }

    // Cookie Sheet Tray on the left counter (brushed tin + parchment paper)
    P.push(
      { g: box(1.48, 0.045, 1.04), c: 0x9aa6ba, c2: 0xd4deed, p: [TRAY_POS[0], COUNTER_Y + 0.022, TRAY_POS[2]], r: [0, 0.14, 0] },
      { g: box(1.32, 0.052, 0.88), c: 0xf7ecd7, c2: 0xfffaf0, p: [TRAY_POS[0], COUNTER_Y + 0.025, TRAY_POS[2]], r: [0, 0.14, 0] },
      // Wooden rolling pin beside tray
      { g: cyl(0.065, 0.065, 0.62, 10), c: 0xc28a52, c2: 0xe2af76, p: [-2.42, COUNTER_Y + 0.065, 0.55], r: [Math.PI / 2, 0, -0.35] },
      { g: cyl(0.03, 0.03, 0.86, 8), c: 0x8d5730, p: [-2.42, COUNTER_Y + 0.065, 0.55], r: [Math.PI / 2, 0, -0.35] }
    );

    // 3 Ceramic Icing Piping Bowls on the right counter (vanilla, peppermint pink, sky blue)
    const bowlSpecs = [
      [1.92, 0.18, 0xf2e4ce, 0xfff5e4, 0],
      [2.56, 0.28, 0xffc0d6, 0xff8cb8, 1],
      [2.28, 0.74, 0xb8e2ff, 0x6ec4ff, 2]
    ];
    bowlSpecs.forEach(([bx, bz, bowlCol, icingCol, idx]) => {
      P.push(
        { g: new THREE.SphereGeometry(0.28, 14, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c: bowlCol, p: [bx, COUNTER_Y + 0.23, bz], s: [1, 0.85, 1] },
        { g: torus(0.28, 0.024, 6, 16), c: 0xffffff, p: [bx, COUNTER_Y + 0.23, bz], r: [Math.PI / 2, 0, 0] },
        { g: new THREE.SphereGeometry(0.255, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), c: icingCol, p: [bx, COUNTER_Y + 0.21, bz], s: [1, 0.34, 1] },
        // Wooden piping spoon sticking out
        { g: cyl(0.018, 0.022, 0.36, 6), c: 0x9b6434, c2: 0xc89056, p: [bx + 0.08, COUNTER_Y + 0.32, bz - 0.05], r: [0.35, idx * 0.6, -0.45] }
      );
    });

    // Hanging warm copper pendant lamps & festive fairy bulbs along header beam
    [-1.4, 2.2].forEach((lx) => {
      P.push(
        { g: cyl(0.02, 0.02, 0.75, 6), c: 0x2c3447, p: [lx, 4.02, 0.35] },
        { g: cone(0.32, 0.22, 12), c: 0xc86b3a, c2: 0xeb945d, p: [lx, 3.62, 0.35] }
      );
      L.push({ g: ball(0.11, 8, 6), c: 0xffe49e, p: [lx, 3.5, 0.35] });
      HL.push([lx, 3.45, 0.42, 1.5, 0xffd27a]);
    });
    const lightCols = [0xff6b7a, 0xffd34d, 0x5ad48a, 0x57b8ff, 0xff9ad0];
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      const fx = -4.3 + u * 8.6;
      const fy = 3.92 - Math.sin(u * Math.PI) * 0.28;
      L.push({ g: new THREE.OctahedronGeometry(0.085, 0), c: lightCols[i % 5], p: [fx, fy, wz + 0.22] });
      HL.push([fx, fy, wz + 0.32, 0.62, lightCols[i % 5]]);
    }

    ctx.add(E.mesh(E.merge(P, { groundAo: true }), VM()));
    ctx.add(E.mesh(E.merge(L), GLOW()));
    const haloMesh = E.mesh(E.merge(HL.map(([x, y, z, s, c]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s }))), HALO());
    haloMesh.renderOrder = 3;
    ctx.add(haloMesh);

    // Frosted window pane (1 draw call, lets falling snow & forest shine through)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.14, depthWrite: false });
    const glassMesh = E.mesh(new THREE.PlaneGeometry(winW - 0.08, winH - 0.08), glassMat, winX, winY, wz + 0.01);
    glassMesh.renderOrder = 2;
    ctx.add(glassMesh);

    // 3. Bakery Sign on cabin header beam (1 draw call)
    const sign = S.sign("🍪", "Cookie Bakery", 0xffe8cc, 2.25, 1.25);
    sign.position.set(-2.35, 3.98, wz + 0.3);
    ctx.add(sign);

    // 4. Warm animated Oven Hearth Glow overlay (1 draw call)
    const ovenGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const ovenGlow = E.mesh(new THREE.CircleGeometry(0.42, 16), ovenGlowMat, ox, DECK_Y + 1.76, oz + 0.63);
    ovenGlow.renderOrder = 3;
    ctx.add(ovenGlow);

    // 5. Batch cookies on the Cookie Sheet Tray (1 InstancedMesh = 1 draw call)
    const trayCookieGeo = E.geo("bk.traycookie", () => {
      const g = new THREE.CylinderGeometry(0.18, 0.19, 0.055, 14);
      g.translate(0, 0.028, 0);
      return g;
    });
    const trayCookieMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xebb66e }), { rim: 0.85, fill: 0.2 });
    const trayCookies = new THREE.InstancedMesh(trayCookieGeo, trayCookieMat, TOTAL_ORDERS);
    trayCookies.frustumCulled = false;
    const traySlots = [[-0.36, -0.18], [0.02, -0.22], [0.36, -0.16], [-0.18, 0.18], [0.22, 0.2]];
    const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3(1, 1, 1);
    traySlots.forEach(([dx, dz], i) => {
      const ca = Math.cos(-0.14), sa = Math.sin(-0.14);
      const wx = TRAY_POS[0] + dx * ca - dz * sa;
      const wz2 = TRAY_POS[2] + dx * sa + dz * ca;
      te.set(0, i * 0.9, 0);
      tq.setFromEuler(te);
      tv.set(wx, TRAY_POS[1] + 0.032, wz2);
      tm.compose(tv, tq, ts);
      trayCookies.setMatrixAt(i, tm);
      trayCookies.setColorAt(i, new THREE.Color(i % 2 ? 0xebb66e : 0xf4c77f));
    });
    trayCookies.instanceMatrix.needsUpdate = true;
    if (trayCookies.instanceColor) trayCookies.instanceColor.needsUpdate = true;
    trayCookies.count = 0;
    trayCookies.visible = false;
    ctx.add(trayCookies);

    // Invisible click target over the baking tray
    const trayHit = new THREE.Mesh(box(1.55, 0.45, 1.15), new THREE.MeshBasicMaterial());
    trayHit.position.set(TRAY_POS[0], COUNTER_Y + 0.2, TRAY_POS[2]);
    trayHit.rotation.y = 0.14;
    trayHit.visible = false;
    trayHit.userData.hitKind = "tray";
    ctx.add(trayHit);

    // Invisible click targets over the 3 icing bowls
    const bowlHits = bowlSpecs.map(([bx, bz], idx) => {
      const h = new THREE.Mesh(box(0.65, 0.6, 0.65), new THREE.MeshBasicMaterial());
      h.position.set(bx, COUNTER_Y + 0.25, bz);
      h.visible = false;
      h.userData.hitKind = "bowl";
      h.userData.frostIdx = idx;
      ctx.add(h);
      return h;
    });

    // 6. Central Hero Display Stand & Cookie Plate (1 merged mesh = 1 draw call)
    const plateGrp = new THREE.Group();
    plateGrp.position.set(PLATE_POS[0], PLATE_POS[1], PLATE_POS[2]);
    plateGrp.rotation.set(PLATE_TILT, -0.06, 0);
    ctx.add(plateGrp);

    const plateMesh = E.mesh(E.geo("bk.plate", () => E.merge([
      { g: cyl(0.24, 0.38, 0.32, 16), c: 0x7c4a26, c2: 0xa66e3d, p: [0, -0.16, 0] },
      { g: cyl(0.98, 0.78, 0.07, 26), c: 0xf0f6ff, c2: 0xffffff, p: [0, 0.01, 0] },
      { g: torus(0.95, 0.048, 8, 26), c: 0x6ec4ff, c2: 0x99d9ff, p: [0, 0.036, 0], r: [Math.PI / 2, 0, 0] },
      { g: new THREE.CircleGeometry(0.84, 24), c: 0xfff8ec, p: [0, 0.048, 0], r: [-Math.PI / 2, 0, 0] }
    ])), VM());
    plateGrp.add(plateMesh);

    const plateHit = new THREE.Mesh(cyl(1.02, 1.02, 0.24, 16), new THREE.MeshBasicMaterial());
    plateHit.position.set(0, 0.12, 0);
    plateHit.visible = false;
    plateHit.userData.hitKind = "plate";
    plateGrp.add(plateHit);

    // 7. Central Cookie Assembly (3 meshes: base, frosting, piping swirl + up to 4 instanced toppings)
    const cookieGrp = new THREE.Group();
    cookieGrp.position.set(0, 0.046, 0);
    cookieGrp.visible = false;
    plateGrp.add(cookieGrp);

    const baseGeoMap = {};
    const frostGeoMap = {};
    const swirlGeoMap = {};
    SHAPES.forEach((s) => {
      baseGeoMap[s.id] = buildCookieBaseGeo(E, THREE, s.id);
      frostGeoMap[s.id] = buildFrostGeo(E, THREE, s.id);
      swirlGeoMap[s.id] = buildSwirlGeo(E, THREE, s.id);
    });

    const cookieBaseMat = E.vmat({ sparkle: false, rim: 0.85, fill: 0.2 });
    const frostMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xfff5e4 }), { rim: 0.9, fill: 0.22 });
    const swirlMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xffd596 }), { rim: 0.9, fill: 0.25 });

    const baseMesh = new THREE.Mesh(baseGeoMap.snowflake, cookieBaseMat);
    baseMesh.userData.hitKind = "cookie";
    cookieGrp.add(baseMesh);

    const frostMesh = new THREE.Mesh(frostGeoMap.snowflake, frostMat);
    frostMesh.visible = false;
    frostMesh.userData.hitKind = "cookie";
    cookieGrp.add(frostMesh);

    const swirlMesh = new THREE.Mesh(swirlGeoMap.snowflake, swirlMat);
    swirlMesh.visible = false;
    swirlMesh.userData.hitKind = "cookie";
    cookieGrp.add(swirlMesh);

    // 4 InstancedMesh topping layers
    const toppingInst = {};
    TOPPINGS.forEach((top) => {
      const mat = E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff }), { rim: 0.8, fill: 0.25 });
      const im = new THREE.InstancedMesh(buildToppingGeo(E, THREE, top.id), mat, top.max);
      im.frustumCulled = false;
      const c = new THREE.Color();
      for (let i = 0; i < top.max; i++) {
        tm.makeTranslation(0, -10, 0);
        im.setMatrixAt(i, tm);
        c.setHex(top.colors[i % top.colors.length]);
        im.setColorAt(i, c);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.count = 0;
      im.visible = false;
      cookieGrp.add(im);
      toppingInst[top.id] = im;
    });

    // 8. Festive Ribbon Gift Box (2 meshes: base + hinged ribbon lid, hidden until boxing/showcase)
    const giftGrp = new THREE.Group();
    giftGrp.position.set(BOX_POS[0], BOX_POS[1], BOX_POS[2]);
    giftGrp.rotation.y = -0.25;
    giftGrp.visible = false;
    ctx.add(giftGrp);

    const boxBase = E.mesh(E.geo("bk.boxbase", () => E.merge([
      { g: box(1.38, 0.38, 1.38), c: 0xfff4e0, c2: 0xffffff, p: [0, 0.19, 0] },
      { g: box(1.42, 0.36, 0.24), c: 0xd93a48, c2: 0xf25764, p: [0, 0.19, 0] },
      { g: box(0.24, 0.36, 1.42), c: 0xd93a48, c2: 0xf25764, p: [0, 0.19, 0] },
      { g: box(1.22, 0.04, 1.22), c: 0xf8e2c4, p: [0, 0.36, 0] }
    ])), VM());
    giftGrp.add(boxBase);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.38, -0.7);
    giftGrp.add(lidPivot);
    const boxLid = E.mesh(E.geo("bk.boxlid", () => E.merge([
      { g: box(1.48, 0.14, 1.48), c: 0xd93a48, c2: 0xf0515e, p: [0, 0.05, 0.7] },
      { g: box(1.52, 0.16, 0.24), c: 0xffcf4a, c2: 0xffe588, p: [0, 0.06, 0.7] },
      { g: box(0.24, 0.16, 1.52), c: 0xffcf4a, c2: 0xffe588, p: [0, 0.06, 0.7] },
      // Festive golden bow loops on top
      { g: torus(0.14, 0.04, 6, 12), c: 0xffcf4a, c2: 0xffe998, p: [-0.14, 0.2, 0.7], r: [0.4, 0.4, 0] },
      { g: torus(0.14, 0.04, 6, 12), c: 0xffcf4a, c2: 0xffe998, p: [0.14, 0.2, 0.7], r: [0.4, -0.4, 0] },
      { g: ball(0.075, 7, 5), c: 0xffb824, c2: 0xffe588, p: [0, 0.18, 0.7] }
    ])), VM());
    lidPivot.add(boxLid);

    // 9. Bakery Sparkles & Warm Steam Puffs (THREE.Points, 1 draw call)
    const NP = 64;
    const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3);
    const pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pMax = new Float32Array(NP);
    for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -999;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
    const starTex = E.canvasTex(64, 64, (g) => {
      g.translate(32, 32);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 10 : 27;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
    });
    const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({
      size: 0.34, map: starTex, transparent: true, depthWrite: false, vertexColors: true, alphaTest: 0.04
    }));
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    ctx.add(pts);

    let pCursor = 0, pActive = 0;
    const tmpCol = new THREE.Color();
    function burst(x, y, z, hex, n, spread) {
      if (E.reduceMotion) return;
      tmpCol.setHex(hex || 0xffcf4a);
      const count = n || 10, sp = spread || 1;
      for (let k = 0; k < count; k++) {
        const i = pCursor;
        pCursor = (pCursor + 1) % NP;
        const a = Math.random() * Math.PI * 2;
        const spd = (0.35 + Math.random() * 0.7) * sp;
        pPos[i * 3] = x + (Math.random() - 0.5) * 0.25 * sp;
        pPos[i * 3 + 1] = y + 0.05;
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25 * sp;
        pVel[i * 3] = Math.cos(a) * spd;
        pVel[i * 3 + 1] = 0.8 + Math.random() * 1.4 * sp;
        pVel[i * 3 + 2] = Math.sin(a) * spd;
        pLife[i] = pMax[i] = 0.65 + Math.random() * 0.35;
        pCol[i * 3] = k % 3 === 0 ? 1 : tmpCol.r;
        pCol[i * 3 + 1] = k % 3 === 0 ? 1 : tmpCol.g;
        pCol[i * 3 + 2] = k % 3 === 0 ? 1 : tmpCol.b;
      }
      pActive = 2;
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
    }

    function stepParticles(dt) {
      if (!pActive) return;
      let any = false;
      for (let i = 0; i < NP; i++) {
        if (pLife[i] <= 0) continue;
        pLife[i] -= dt;
        any = true;
        const j = i * 3;
        pVel[j + 1] -= 1.2 * dt;
        pPos[j] += pVel[j] * dt;
        pPos[j + 1] += pVel[j + 1] * dt;
        pPos[j + 2] += pVel[j + 2] * dt;
        if (pLife[i] <= 0) pPos[j + 1] = -999;
      }
      pGeo.attributes.position.needsUpdate = true;
      if (!any) pActive--;
    }

    return {
      ovenGlow, ovenGlowMat, trayCookies, plateGrp, cookieGrp,
      baseMesh, frostMesh, swirlMesh, baseGeoMap, frostGeoMap, swirlGeoMap,
      frostMat, swirlMat, toppingInst, giftGrp, lidPivot,
      hitTargets: [baseMesh, frostMesh, plateHit, trayHit].concat(bowlHits),
      burst, stepParticles
    };
  }

  /* ---------- Main Game Flow ---------- */
  async function run(ctx) {
    const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, UI = ctx.UI, kid = ctx.kid;
    const HOOK = window.SD_BAKERY_TEST || null;
    const TS = HOOK && +HOOK.time > 0 ? +HOOK.time : 1;
    const wait = (s) => ctx.wait(s / TS);
    const sfx = (n, ...args) => { try { if (A && A.sfx && A.sfx[n]) A.sfx[n](...args); } catch (e) {} };
    const say = (t, force) => { try { if (A && A.say && t) A.say(t, force); } catch (e) {} };

    const kidSpeed0 = kid.speed;
    const tweens = [];
    const tween = (dur, fn) => new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.01, dur / TS), fn, res }));
    const easeOutBack = (k) => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
    const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

    let phase = "intro";
    let roundIdx = 0;
    let rightCount = 0;
    let streak = 0;
    let bestStreak = 0;
    let totalToppingsPlaced = 0;
    let lastHadStreak = false;
    let ovenFlare = 0;

    let premium = false;          // this order was answered right
    let undoStack = [];
    let curShape = "snowflake";
    let curFrosting = null;      // null until frosted, or frosting id
    let activeFrostBrush = "vanilla";
    let activeToppingBrush = "sprinkles";
    const toppingList = { sprinkles: [], stars: [], mallows: [], pearls: [] };
    const boxedCookies = [];
    let resolveDecorate = null;
    let resolveShowcase = null;

    // Build 3D bakery scene (< 55 draw calls)
    E.snowAt(0, -4);
    E.env("afternoon");
    if (A && A.ambient) A.ambient("fireplace", 0.28);
    const scene = buildBakeryScene(ctx);

    kid.place(KID_POS.x, KID_POS.z, KID_POS.face);
    // a small baker stands on a step stool, so the hands reach the counter (a 5th grader needs none)
    const stoolH = Math.max(0, SD.Kid.gradeProfile(5).shY - (kid._shY || 9));
    if (stoolH > 0.02) {
      const st = (x, y, z, w, h, d, c, c2) => ({ g: new THREE.BoxGeometry(w, h, d), c, c2, p: [x, y, z] });
      const stool = new THREE.Mesh(E.merge([
        st(0, stoolH - 0.03, 0, 0.78, 0.06, 0.62, 0xa46837, 0xd19458),
        st(-0.33, (stoolH - 0.06) / 2, 0, 0.07, stoolH - 0.06, 0.54, 0x764726, 0x9e683a), st(0.33, (stoolH - 0.06) / 2, 0, 0.07, stoolH - 0.06, 0.54, 0x764726, 0x9e683a),
        st(0, (stoolH - 0.06) * 0.45, 0, 0.62, 0.05, 0.08, 0xc93b47, 0xe65662)
      ]), E.vmat());
      stool.position.set(KID_POS.x, DECK_Y, KID_POS.z); stool.rotation.y = KID_POS.face; ctx.add(stool);
    }
    kid.root.position.y = DECK_Y + stoolH;
    let short = isShort();
    ctx.camera(CAM_POS, short ? CAM_LOOK_SHORT : CAM_LOOK, true);

    kid.poseHook = (k, dt) => {
      if (k.act) return;
      if (phase === "decorate") {
        const bob = Math.sin(k.t * 2.6);
        k.torso.rotation.z += bob * 0.03;
        k.head.rotation.y += (0.34 - k.head.rotation.y) * Math.min(1, dt * 4);
      } else if (phase === "showcase") {
        k.head.rotation.y += Math.sin(k.t * 2) * 0.08;
      }
    };

    // Build HTML overlay
    injectCss();
    const oldLayer = document.getElementById("sdBakeryLayer");
    if (oldLayer) oldLayer.remove();
    const layer = document.createElement("div");
    layer.id = "sdBakeryLayer";
    layer.innerHTML = `<div class="bk-tray-hint">👆 Tap cookie to decorate!</div><div class="bk-bar"></div>`;
    document.body.appendChild(layer);
    const barEl = layer.querySelector(".bk-bar");
    const hintEl = layer.querySelector(".bk-tray-hint");
    const flyers = [];
    let showcaseEl = null;

    ctx.bakeryCleanup = () => {
      if (A && A.ambient) A.ambient("fireplace", 0);
      if (A && A.hush) A.hush();
      layer.remove();
      flyers.forEach((f) => f.remove());
      flyers.length = 0;
      kid.poseHook = null;
      if (kid.pose) kid.pose(null);
      if (kid.root) kid.root.position.y = 0;
      kid.speed = kidSpeed0;
    };

    const fmtDelta = (n) => (SD.Currency ? SD.Currency.formatDelta(n, ctx.grade) : (n >= 0 ? "+" + n : String(n)));
    const fmtTotal = (n) => (SD.Currency ? SD.Currency.format(n, ctx.grade) : String(n));

    function updateChips() {
      const hasStreak = streak >= 2;
      if (hasStreak !== lastHadStreak) {
        lastHadStreak = hasStreak;
        if (!hasStreak) ctx.chips(null);
      }
      const list = [
        { id: "orders", icon: "🍪", value: `${boxedCookies.length}/${TOTAL_ORDERS}`, label: "boxed" },
        { id: "coins", icon: "🪙", value: fmtTotal(ctx.earned()), label: "earned" }
      ];
      if (hasStreak) {
        list.push({ id: "streak", icon: streak >= 3 ? "🔥" : "⭐", value: `${streak}x`, label: "streak" });
      }
      ctx.chips(list);
    }

    function toppingCountTotal() {
      return TOPPINGS.reduce((sum, t) => sum + toppingList[t.id].length, 0);
    }

    function syncHook() {
      if (!HOOK) return;
      HOOK.state = {
        phase,
        order: Math.min(TOTAL_ORDERS, roundIdx + 1),
        totalOrders: TOTAL_ORDERS,
        right: rightCount,
        streak,
        bestStreak,
        coins: ctx.earned(),
        frostingUnlocked: phase === "decorate", // every cookie can be frosted
        premium,
        undoSteps: undoStack.length,
        orderShape: (ORDERS[roundIdx] || ORDERS[0]).id,
        shape: curShape,
        frosting: curFrosting,
        activeBrush: activeToppingBrush,
        toppings: {
          sprinkles: toppingList.sprinkles.length,
          stars: toppingList.stars.length,
          mallows: toppingList.mallows.length,
          pearls: toppingList.pearls.length
        },
        boxedCount: boxedCookies.length,
        draws: E.renderer && E.renderer.info ? E.renderer.info.render.calls : 0
      };
    }

    /* ---------- 3D Cookie Manipulation ---------- */
    const instM = new THREE.Matrix4(), instQ = new THREE.Quaternion(), instE = new THREE.Euler();
    const instV = new THREE.Vector3(), instS = new THREE.Vector3(), instC = new THREE.Color();

    function syncToppingInst(id) {
      const top = TOPPINGS.find((t) => t.id === id);
      const im = scene.toppingInst[id];
      const list = toppingList[id];
      im.count = list.length;
      im.visible = list.length > 0;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const y = curFrosting ? 0.195 : 0.14;
        instE.set(it.rx, it.ry, it.rz);
        instQ.setFromEuler(instE);
        instV.set(it.x, y + (id === "mallows" ? 0.025 : 0.01), it.z);
        instS.setScalar(it.s);
        instM.compose(instV, instQ, instS);
        im.setMatrixAt(i, instM);
        instC.setHex(top.colors[it.ci % top.colors.length]);
        im.setColorAt(i, instC);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }

    function syncAllToppings() {
      TOPPINGS.forEach((t) => syncToppingInst(t.id));
    }

    function applyShape(shapeId, animate) {
      curShape = shapeId;
      scene.baseMesh.geometry = scene.baseGeoMap[shapeId];
      scene.frostMesh.geometry = scene.frostGeoMap[shapeId];
      scene.swirlMesh.geometry = scene.swirlGeoMap[shapeId];
      const poly = getShapePoints(shapeId).map(([x, y]) => [x * 0.76, y * 0.76]);
      TOPPINGS.forEach((t) => {
        toppingList[t.id].forEach((it) => {
          const [cx, cz] = clampCookieXZ(it.x, it.z, poly);
          it.x = cx;
          it.z = cz;
        });
      });
      syncAllToppings();
      if (animate) {
        sfx("pop");
        scene.cookieGrp.scale.set(0.84, 0.84, 0.84);
        tween(0.24, (k) => {
          const s = 0.84 + 0.16 * easeOutBack(k);
          scene.cookieGrp.scale.set(s, s, s);
        });
      }
      syncHook();
    }

    function applyFrosting(frostId, animate) {
      const fr = FROSTINGS.find((f) => f.id === frostId);
      if (!fr) return;
      curFrosting = frostId;
      activeFrostBrush = frostId;
      scene.frostMat.color.setHex(fr.hex);
      scene.swirlMat.color.setHex(fr.accent);
      scene.frostMesh.visible = true;
      scene.swirlMesh.visible = true;
      syncAllToppings();
      if (animate) {
        sfx("pour");
        sfx("pop");
        scene.frostMesh.scale.set(0.86, 0.05, 0.86);
        scene.swirlMesh.scale.set(0.86, 0.05, 0.86);
        scene.plateGrp.updateMatrixWorld(true);
        const wp = scene.cookieGrp.getWorldPosition(new THREE.Vector3());
        scene.burst(wp.x, wp.y + 0.18, wp.z, fr.hex, 12, 0.9);
        tween(0.28, (k) => {
          const e = easeOutBack(k);
          const xz = 0.86 + 0.14 * e;
          const sy = Math.max(0.05, e);
          scene.frostMesh.scale.set(xz, sy, xz);
          scene.swirlMesh.scale.set(xz, sy, xz);
        });
      } else {
        scene.frostMesh.scale.set(1, 1, 1);
        scene.swirlMesh.scale.set(1, 1, 1);
      }
      hintEl.classList.remove("show");
      syncHook();
    }

    function addToppingCluster(topId, localX, localZ) {
      const top = TOPPINGS.find((t) => t.id === topId);
      if (!top || (!premium && topId !== BASIC_TOPPING)) return false;
      if (!curFrosting) applyFrosting(activeFrostBrush, true);
      const list = toppingList[topId];
      const poly = getShapePoints(curShape).map(([x, y]) => [x * 0.74, y * 0.74]);
      const count = Math.min(top.perTap, top.max - list.length);
      if (count <= 0) {
        sfx("pop");
        UI.toast(`Lots of ${top.short}! Try another topping or Box It!`);
        return false;
      }
      for (let i = 0; i < count; i++) {
        let px, pz;
        if (localX != null && localZ != null) {
          const a = Math.random() * Math.PI * 2;
          const r = i === 0 ? 0 : 0.06 + Math.random() * 0.12;
          [px, pz] = clampCookieXZ(localX + Math.cos(a) * r, localZ + Math.sin(a) * r, poly);
        } else {
          [px, pz] = sampleInPoly(poly);
        }
        list.push({
          x: px, z: pz,
          rx: topId === "sprinkles" ? (Math.random() - 0.5) * 0.25 : 0,
          ry: Math.random() * Math.PI * 2,
          rz: topId === "sprinkles" ? (Math.random() - 0.5) * 0.25 : 0,
          s: 0.88 + Math.random() * 0.28,
          ci: list.length % top.colors.length
        });
        totalToppingsPlaced++;
      }
      syncToppingInst(topId);
      sfx(top.sfx);
      scene.plateGrp.updateMatrixWorld(true);
      const wp = scene.cookieGrp.getWorldPosition(new THREE.Vector3());
      scene.burst(wp.x, wp.y + 0.24, wp.z, top.colors[0], 8, 0.75);
      scene.cookieGrp.scale.set(1.06, 0.94, 1.06);
      tween(0.16, (k) => {
        const s = 1 + (1 - k) * 0.05;
        scene.cookieGrp.scale.set(s, 1 / s, s);
      });
      hintEl.classList.remove("show");
      syncHook();
      return true;
    }

    function clearDecorations() {
      TOPPINGS.forEach((t) => { toppingList[t.id].length = 0; });
      syncAllToppings();
      sfx("tap");
      syncHook();
    }

    function surpriseDecorate() {
      const fr = U.pick(FROSTINGS).id;
      applyShape(ORDERS[roundIdx].id, false); // the cookie stays the one on the ticket
      applyFrosting(fr, true);
      TOPPINGS.forEach((t) => { toppingList[t.id].length = 0; });
      const picks = premium ? U.shuffle(TOPPINGS.slice()).slice(0, 2) : TOPPINGS.filter((t) => t.id === BASIC_TOPPING);
      picks.forEach((t) => addToppingCluster(t.id));
      sfx("sparkle");
      kid.react("hop");
      renderBar();
      syncHook();
    }

    /* ---------- Undo (one button, last 10 changes to this cookie) ---------- */
    function snapshotCookie() {
      const toppings = {};
      TOPPINGS.forEach((t) => { toppings[t.id] = toppingList[t.id].map((it) => Object.assign({}, it)); });
      return { shape: curShape, frosting: curFrosting, placed: totalToppingsPlaced, toppings };
    }

    // run one tap's worth of changes, remembering what the cookie looked like before it
    function step(change) {
      const before = snapshotCookie();
      const result = change();
      if (JSON.stringify(before) !== JSON.stringify(snapshotCookie())) {
        undoStack.push(before);
        if (undoStack.length > UNDO_STEPS) undoStack.shift();
      }
      syncHook();
      return result;
    }

    function undo() {
      const prev = undoStack.pop();
      if (!prev) return false;
      TOPPINGS.forEach((t) => { toppingList[t.id] = prev.toppings[t.id]; });
      totalToppingsPlaced = prev.placed;
      applyShape(prev.shape, false);
      if (prev.frosting) applyFrosting(prev.frosting, false);
      else {
        curFrosting = null;
        scene.frostMesh.visible = false;
        scene.swirlMesh.visible = false;
        syncAllToppings();
      }
      sfx("tap");
      syncHook();
      return true;
    }

    function resetPlateCookie(shapeId) {
      curShape = shapeId;
      undoStack = [];
      curFrosting = null;
      TOPPINGS.forEach((t) => { toppingList[t.id].length = 0; });
      scene.baseMesh.geometry = scene.baseGeoMap[curShape];
      scene.frostMesh.geometry = scene.frostGeoMap[curShape];
      scene.swirlMesh.geometry = scene.swirlGeoMap[curShape];
      scene.frostMesh.visible = false;
      scene.swirlMesh.visible = false;
      syncAllToppings();
      scene.cookieGrp.position.set(0, 0.046, 0);
      scene.cookieGrp.rotation.set(0, 0, 0);
      scene.cookieGrp.scale.setScalar(0.01);
      scene.cookieGrp.visible = true;
      tween(0.32, (k) => {
        scene.cookieGrp.scale.setScalar(Math.max(0.01, easeOutBack(k)));
      });
      syncHook();
    }

    /* ---------- Cookie Frosting Bar UI ---------- */
    function renderBar() {
      const order = ORDERS[roundIdx] || ORDERS[0];
      const streakBadge = streak >= 2
        ? `<span class="bk-streak">${streak >= 3 ? "🔥" : "⭐"} ${streak}x Streak</span>`
        : "";
      const shapeBtns = SHAPES.map((s) => `
        <button type="button" class="bk-shape" data-shape="${s.id}" aria-pressed="${curShape === s.id}" aria-label="${U.esc(s.label)} shape">
          <span aria-hidden="true">${s.icon}</span><span>${U.esc(s.label)}</span>
        </button>`).join("");

      const frostBtns = FROSTINGS.map((f) => `
        <button type="button" class="bk-frost${!curFrosting ? " pulse" : ""}" data-frost="${f.id}"
          aria-pressed="${curFrosting === f.id}" aria-label="${U.esc(f.name)} frosting" title="${U.esc(f.name)}"
          style="background:${f.css};border-color:${f.id === "vanilla" ? "#8a5a32" : "#1d2b4f"}"></button>`).join("");

      const topBtns = TOPPINGS.filter((t) => premium || t.id === BASIC_TOPPING).map((t) => {
        const n = toppingList[t.id].length;
        return `<button type="button" class="bk-top" data-top="${t.id}" aria-pressed="${activeToppingBrush === t.id}" aria-label="Add ${U.esc(t.label)}">
          <span aria-hidden="true">${t.icon}</span><span>${U.esc(t.short)}</span>${n ? `<span class="bk-cnt">${n}</span>` : ""}
        </button>`;
      }).join("") + (premium ? "" : `<span class="bk-more">Right answers add stars, mallows &amp; pearls.</span>`);

      const old = barEl.querySelector(".bk-groups"), at = old ? old.scrollTop : 0;   // on a low screen the choices scroll: stay there
      barEl.innerHTML = `
        <div class="bk-head">
          <div class="bk-title-wrap">
            <span class="bk-order-pill">${order.icon} Order ${roundIdx + 1}/${TOTAL_ORDERS} · ${U.esc(order.name)}</span>
            ${streakBadge}
            <span class="bk-tip">Tap tray or buttons to frost & sprinkle!</span>
          </div>
          <div class="bk-actions">
            <button type="button" class="btn white bk-mini-btn" data-act="undo"${undoStack.length ? "" : " disabled"}>↩️ Undo</button>
            <button type="button" class="btn white bk-mini-btn" data-act="clear">🧹 Clear</button>
            <button type="button" class="btn bk-mini-btn" data-act="surprise">🎲 Surprise!</button>
            <button type="button" class="btn green bk-box-btn" data-act="box">Box It! ✨</button>
          </div>
        </div>
        <div class="bk-groups">
          <div class="bk-grp"><div class="bk-lbl"><span>Cookie Shape</span></div><div class="bk-row">${shapeBtns}</div></div>
          <div class="bk-grp"><div class="bk-lbl"><span>Frosting</span><span>${U.esc(curFrosting ? (FROSTINGS.find((f) => f.id === curFrosting) || {}).name : "Pick flavor")}</span></div><div class="bk-row bk-frosts">${frostBtns}</div></div>
          <div class="bk-grp"><div class="bk-lbl"><span>${premium ? "3D Toppings" : "Topping"}</span><span>Tap plate too!</span></div><div class="bk-row">${topBtns}</div></div>
        </div>`;
      if (at) barEl.querySelector(".bk-groups").scrollTop = at;

      barEl.querySelectorAll("[data-shape]").forEach((b) => {
        b.onclick = () => {
          if (phase !== "decorate") return;
          step(() => applyShape(b.dataset.shape, true));
          renderBar();
        };
      });
      barEl.querySelectorAll("[data-frost]").forEach((b) => {
        b.onclick = () => {
          if (phase !== "decorate") return;
          step(() => applyFrosting(b.dataset.frost, true));
          renderBar();
        };
      });
      barEl.querySelectorAll("[data-top]").forEach((b) => {
        b.onclick = () => {
          if (phase !== "decorate") return;
          activeToppingBrush = b.dataset.top;
          step(() => addToppingCluster(b.dataset.top));
          renderBar();
        };
      });
      barEl.querySelector('[data-act="undo"]').onclick = () => {
        if (phase !== "decorate") return;
        undo();
        renderBar();
      };
      barEl.querySelector('[data-act="clear"]').onclick = () => {
        if (phase !== "decorate") return;
        step(clearDecorations);
        renderBar();
      };
      barEl.querySelector('[data-act="surprise"]').onclick = () => {
        if (phase !== "decorate") return;
        step(surpriseDecorate);
        renderBar();
      };
      barEl.querySelector('[data-act="box"]').onclick = () => {
        if (phase !== "decorate" || !resolveDecorate) return;
        if (!curFrosting) {
          sfx("tap");
          UI.toast("Pick a frosting flavor first (or tap Surprise!)");
          return;
        }
        sfx("tap");
        resolveDecorate();
      };
    }

    /* ---------- Pointer Interaction directly on 3D Cookie / Tray / Bowls ---------- */
    const localPt = new THREE.Vector3();
    ctx.onPointer((e) => {
      if (e.type !== "down" || phase !== "decorate") return;
      const h = e.hit(scene.hitTargets);
      if (!h || !h.object) return;
      const kind = h.object.userData.hitKind;
      if (kind === "bowl") {
        const fr = FROSTINGS[h.object.userData.frostIdx];
        if (fr) {
          step(() => applyFrosting(fr.id, true));
          renderBar();
        }
        return;
      }
      if (kind === "cookie" || kind === "plate") {
        scene.cookieGrp.worldToLocal(localPt.copy(h.point));
        step(() => {
          if (!curFrosting) applyFrosting(activeFrostBrush, true);
          else addToppingCluster(activeToppingBrush, localPt.x, localPt.z);
        });
        renderBar();
        return;
      }
      if (kind === "tray") {
        step(() => {
          if (!curFrosting) applyFrosting(activeFrostBrush, true);
          else addToppingCluster(activeToppingBrush);
        });
        renderBar();
      }
    });

    /* ---------- Snapshot + Coin Flyers ---------- */
    const projV = new THREE.Vector3(), sp = { x: 0, y: 0, behind: false };
    function captureCookieSnapshot() {
      try {
        if (!E.renderer || !E.renderer.domElement) return "";
        E.renderer.render(E.scene, E.camera);
        const src = E.renderer.domElement;
        if (!src.width || !src.height) return "";
        scene.plateGrp.updateMatrixWorld(true);
        scene.cookieGrp.getWorldPosition(projV);
        E.toScreen(projV, sp);
        const dpr = src.width / Math.max(1, window.innerWidth);
        const side = Math.round(Math.min(src.width, src.height) * 0.34);
        const cx = Math.round(sp.x * dpr);
        const cy = Math.round(sp.y * dpr);
        const sx = U.clamp(cx - Math.round(side * 0.5), 0, Math.max(0, src.width - side));
        const sy = U.clamp(cy - Math.round(side * 0.5), 0, Math.max(0, src.height - side));
        const c2 = document.createElement("canvas");
        c2.width = c2.height = 180;
        c2.getContext("2d").drawImage(src, sx, sy, side, side, 0, 0, 180, 180);
        return c2.toDataURL("image/jpeg", 0.84);
      } catch (e) {
        return "";
      }
    }

    /** Coins fly from a spot in the kitchen to the coin counter. */
    function flyCoins(gain, from) {
      projV.set(from[0], from[1] + 0.55, from[2]);
      E.toScreen(projV, sp);
      const chip = document.getElementById("coinChip");
      const r = chip ? chip.getBoundingClientRect() : { left: window.innerWidth - 120, top: 20, height: 60 };
      const fx = sp.x - 20, fy = sp.y - 20;
      const nCoins = Math.min(4, Math.max(1, gain));
      for (let i = 0; i < nCoins; i++) {
        const el = document.createElement("span");
        el.className = "coin bk-fly";
        el.style.transform = `translate(${fx + (i % 2) * 18 - 9}px,${fy}px)`;
        document.body.appendChild(el);
        flyers.push(el);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          el.style.transitionDelay = i * 0.1 + "s";
          el.style.transform = `translate(${r.left + 14}px,${r.top + r.height / 2 - 20}px) scale(.72)`;
          el.style.opacity = "0";
        }));
        setTimeout(() => { el.remove(); const k = flyers.indexOf(el); if (k >= 0) flyers.splice(k, 1); }, 1100 + i * 100);
      }
      const pop = document.createElement("span");
      pop.className = "bk-pop";
      pop.textContent = streak >= 3 ? `🔥 ${fmtDelta(gain)}!` : `${fmtDelta(gain)} 🪙`;
      pop.style.transform = `translate(${Math.round(sp.x - 42)}px,${Math.round(sp.y - 16)}px) scale(.85)`;
      document.body.appendChild(pop);
      flyers.push(pop);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        pop.style.transform = `translate(${Math.round(sp.x - 42)}px,${Math.round(sp.y - 76)}px) scale(1.06)`;
        pop.style.opacity = "0";
      }));
      setTimeout(() => { pop.remove(); const k = flyers.indexOf(pop); if (k >= 0) flyers.splice(k, 1); }, 1050);
    }

    /* ---------- Per-frame animation ---------- */
    const hintV = new THREE.Vector3(), hintSp = { x: 0, y: 0, behind: false };
    let lastHintX = -1, lastHintY = -1;
    ctx.every((dt, t) => {
      for (let i = tweens.length - 1; i >= 0; i--) {
        const w = tweens[i];
        w.t += dt;
        const k = Math.min(1, w.t / w.dur);
        w.fn(k);
        if (k >= 1) { tweens.splice(i, 1); w.res(); }
      }
      scene.stepParticles(dt);
      if (ovenFlare > 0) ovenFlare = Math.max(0, ovenFlare - dt * 1.4);
      scene.ovenGlowMat.opacity = 0.42 + 0.14 * Math.sin(t * 7.5) + ovenFlare * 0.42;
      scene.ovenGlow.scale.setScalar(1 + 0.08 * Math.sin(t * 9.2) + ovenFlare * 0.35);

      if (short !== isShort()) { short = !short; ctx.camera(CAM_POS, short ? CAM_LOOK_SHORT : CAM_LOOK, true); }   // the phone was turned
      if (phase === "decorate" && hintEl.classList.contains("show")) {
        hintV.set(PLATE_POS[0], PLATE_POS[1] + 0.78, PLATE_POS[2]);
        E.toScreen(hintV, hintSp);
        const hx = Math.round(hintSp.x), hy = Math.min(Math.round(hintSp.y), window.innerHeight - barEl.offsetHeight - 42);   // never behind the buttons
        if (hx !== lastHintX || hy !== lastHintY) {
          lastHintX = hx; lastHintY = hy;
          hintEl.style.left = hx + "px";
          hintEl.style.top = hy + "px";
        }
      }
    });

    /* ---------- Test Hook API ---------- */
    if (HOOK) {
      HOOK.api = {
        setShape(id) {
          if (phase !== "decorate" || !SHAPES.some((s) => s.id === id)) return false;
          step(() => applyShape(id, true));
          renderBar();
          return true;
        },
        setFrosting(id) {
          if (phase !== "decorate" || !FROSTINGS.some((f) => f.id === id)) return false;
          step(() => applyFrosting(id, true));
          renderBar();
          return true;
        },
        addTopping(id, lx, lz) {
          if (phase !== "decorate") return false;
          activeToppingBrush = id;
          const ok = step(() => addToppingCluster(id, lx, lz));
          renderBar();
          return ok;
        },
        clearToppings() {
          if (phase !== "decorate") return false;
          step(clearDecorations);
          renderBar();
          return true;
        },
        undo() {
          if (phase !== "decorate") return false;
          const ok = undo();
          renderBar();
          return ok;
        },
        surprise() {
          if (phase !== "decorate") return false;
          step(surpriseDecorate);
          renderBar();
          return true;
        },
        boxCookie() {
          if (phase !== "decorate" || !resolveDecorate) return false;
          if (!curFrosting) applyFrosting("vanilla", false);
          resolveDecorate();
          return true;
        },
        finishShowcase() {
          if (phase !== "showcase" || !resolveShowcase) return false;
          resolveShowcase();
          return true;
        }
      };
      syncHook();
    }

    function skipQuestionResult(idx) {
      const sq = HOOK.skipQuestions;
      if (Array.isArray(sq)) return sq[idx] !== false;
      if (typeof sq === "number") return idx < sq;
      return sq !== false;
    }

    /* ---------- Intro + 5 Bakery Orders Loop ---------- */
    phase = "intro";
    updateChips();
    syncHook();
    ctx.banner("Welcome to the Cookie Bakery! Bake 5 cozy orders!", 2800, true);
    kid.react("wave");
    await wait(0.65);
    if (!ctx.alive) return;

    for (roundIdx = 0; roundIdx < TOTAL_ORDERS; roundIdx++) {
      if (!ctx.alive) return;
      const order = ORDERS[roundIdx];
      phase = "ask";
      premium = false;
      scene.cookieGrp.visible = false;
      barEl.classList.remove("open");
      hintEl.classList.remove("show");
      syncHook();

      ctx.banner(`Order ${roundIdx + 1} of ${TOTAL_ORDERS}: ${order.name}! Solve to bake!`, 2600, true);
      await wait(0.55);
      if (!ctx.alive) return;

      let ok = false;
      if (HOOK && HOOK.skipQuestions != null) {
        const q = ctx.Q.next({ inWorld: true });
        ok = skipQuestionResult(roundIdx);
        ctx.Q.record(q, ok, 420);
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
      } else {
        const res = await ctx.ask({ count: 1 });
        if (!ctx.alive) return;
        ok = (res.correct || 0) >= 1;
      }

      // Oven bakes the batch!
      ovenFlare = 1;
      sfx("pour");
      scene.burst(OVEN_POS[0] + 0.2, OVEN_POS[1] + 0.45, OVEN_POS[2] + 0.7, ok ? 0xffd34a : 0xfff0d4, 14, 1.0);
      scene.trayCookies.visible = true;
      scene.trayCookies.count = roundIdx + 1;
      scene.burst(TRAY_POS[0], TRAY_POS[1] + 0.15, TRAY_POS[2], 0xfff5e4, 8, 0.8);

      if (ok) {
        rightCount++;
        streak++;
        if (streak > bestStreak) bestStreak = streak;
        premium = true;
        sfx("right");
        if (streak >= 2) sfx("combo", streak);
        kid.react(streak >= 3 ? "cheer" : "hop");
        flyCoins(ctx.gain(), OVEN_POS);
        ctx.banner("Fresh out of the oven! Frost & decorate your cookie!", 2800, true);
      } else {
        streak = 0;
        activeToppingBrush = BASIC_TOPPING;
        kid.react("oops");
        ctx.banner("Nice try! You can still frost it and add sprinkles!", 2800, true);
      }
      updateChips();

      // Cookie pops onto the central plate
      phase = "decorate";
      resetPlateCookie(order.id);
      renderBar();
      barEl.classList.add("open");
      hintEl.classList.add("show");
      syncHook();

      if (HOOK && HOOK.auto) {
        wait(0.25).then(() => {
          if (!ctx.alive || phase !== "decorate") return;
          surpriseDecorate();
          wait(0.2).then(() => { if (ctx.alive && phase === "decorate" && resolveDecorate) resolveDecorate(); });
        });
      }

      await new Promise((res) => { resolveDecorate = res; });
      resolveDecorate = null;
      if (!ctx.alive) return;

      // Capture snapshot right before boxing
      phase = "box";
      barEl.classList.remove("open");
      hintEl.classList.remove("show");
      syncHook();

      const snap = captureCookieSnapshot();
      const recipe = {
        orderName: order.name,
        shape: curShape,
        frosting: curFrosting,
        premium,
        toppings: {
          sprinkles: toppingList.sprinkles.length,
          stars: toppingList.stars.length,
          mallows: toppingList.mallows.length,
          pearls: toppingList.pearls.length
        },
        img: snap
      };
      boxedCookies.push(recipe);
      if (curFrosting || toppingCountTotal()) ctx.pickup("cookie");

      // Animate Festive Gift Box opening & cookie arcing in
      scene.giftGrp.visible = true;
      scene.giftGrp.scale.setScalar(0.01);
      scene.lidPivot.rotation.x = 0;
      await tween(0.24, (k) => scene.giftGrp.scale.setScalar(Math.max(0.01, easeOutBack(k))));
      if (!ctx.alive) return;
      await tween(0.24, (k) => { scene.lidPivot.rotation.x = -1.65 * easeInOut(k); });
      if (!ctx.alive) return;

      // Detach cookie temporarily into world space for smooth arc into box
      scene.plateGrp.updateMatrixWorld(true);
      const startW = scene.cookieGrp.getWorldPosition(new THREE.Vector3());
      const startQ = scene.cookieGrp.getWorldQuaternion(new THREE.Quaternion());
      E.world.add(scene.cookieGrp);
      scene.cookieGrp.position.copy(startW);
      scene.cookieGrp.quaternion.copy(startQ);
      sfx("whoosh");
      await tween(0.45, (k) => {
        const e = easeInOut(k);
        scene.cookieGrp.position.set(
          U.lerp(startW.x, BOX_POS[0], e),
          U.lerp(startW.y, BOX_POS[1] + 0.34, e) + Math.sin(k * Math.PI) * 0.95,
          U.lerp(startW.z, BOX_POS[2], e)
        );
        scene.cookieGrp.rotation.y = k * Math.PI * 2;
        scene.cookieGrp.scale.setScalar(1 - 0.25 * e);
      });
      if (!ctx.alive) return;

      scene.cookieGrp.visible = false;
      scene.plateGrp.add(scene.cookieGrp);
      scene.cookieGrp.rotation.set(0, 0, 0);
      scene.cookieGrp.scale.setScalar(1);

      // Close ribbon lid with joyful bounce
      await tween(0.24, (k) => { scene.lidPivot.rotation.x = -1.65 * (1 - easeInOut(k)); });
      if (!ctx.alive) return;
      sfx("jingle");
      sfx("sparkle");
      scene.burst(BOX_POS[0], BOX_POS[1] + 0.55, BOX_POS[2], 0xffcf4a, 16, 1.15);
      tween(0.2, (k) => {
        const s = 1 + Math.sin(k * Math.PI) * 0.12;
        scene.giftGrp.scale.set(s, 1 / s, s);
      });

      if (premium) {
        kid.react("cheer");
        sfx("cheer");
        ctx.banner(streak >= 3 ? `🔥 ${streak}x Streak! Boxed!` : "✨ Cookie boxed!", 2200);
      } else {
        kid.react("wave");
        ctx.banner("Cookie packed! Ready for the next order!", 1800);
      }
      updateChips();
      await wait(0.95);
      if (!ctx.alive) return;

      await tween(0.22, (k) => scene.giftGrp.scale.setScalar(Math.max(0.01, 1 - k)));
      scene.giftGrp.visible = false;
    }

    /* ---------- Celebratory Bakery Box Showcase ---------- */
    phase = "showcase";
    syncHook();
    scene.giftGrp.visible = true;
    scene.giftGrp.scale.setScalar(1);
    scene.lidPivot.rotation.x = -1.35;
    kid.react("cheer", { hold: true });
    sfx("win");
    sfx("sparkle");
    scene.burst(BOX_POS[0], BOX_POS[1] + 0.7, BOX_POS[2], 0xffcf4a, 24, 1.3);
    // spoken, not bannered: a banner would sit on the showcase's own title
    ctx.banner("");
    ctx.chips(null); // the HUD counters would cover the top of the card; its own pills repeat them
    say("Bakery Box Showcase! Look at your 5 cookies!");

    const pname = (ctx.player && ctx.player.name) || "Baker";
    const cardsHtml = boxedCookies.map((ck, idx) => {
      const sh = SHAPES.find((s) => s.id === ck.shape) || SHAPES[0];
      const pic = ck.img ? `<img alt="${U.esc(sh.label)} cookie" src="${ck.img}">` : cookieSvg(ck);
      return `<div class="bk-sc-slot">
        <div class="bk-sc-pic">${pic}</div>
        <div class="bk-sc-name">${sh.icon} #${idx + 1} ${U.esc(sh.label)}</div>
      </div>`;
    }).join("");

    showcaseEl = document.createElement("div");
    showcaseEl.className = "bk-showcase";
    showcaseEl.innerHTML = `<div class="bk-sc-card">
      <div class="bk-sc-ribbon">🎀 Festive Bakery Box</div>
      <h2>Bakery Box Showcase!</h2>
      <p class="bk-sc-sub">${U.esc(pname)}’s 5 Cozy Winter Cookies</p>
      <div class="bk-sc-box">${cardsHtml}</div>
      <div class="bk-sc-stats">
        <span class="bk-stat-pill">🍪 ${rightCount} of ${TOTAL_ORDERS} Orders Right</span>
        <span class="bk-stat-pill">🪙 ${U.esc(fmtDelta(ctx.earned()))} for right orders</span>
        ${bestStreak >= 2 ? `<span class="bk-stat-pill">🔥 Best Streak: ${bestStreak}x</span>` : ""}
      </div>
      <button type="button" class="btn green" data-act="done">Collect Rewards! ✨</button>
    </div>`;
    layer.appendChild(showcaseEl);
    requestAnimationFrame(() => { if (showcaseEl) showcaseEl.classList.add("show"); });

    if (HOOK && HOOK.auto) {
      wait(0.45).then(() => { if (ctx.alive && phase === "showcase" && resolveShowcase) resolveShowcase(); });
    }

    await new Promise((res) => {
      resolveShowcase = res;
      showcaseEl.querySelector('[data-act="done"]').onclick = () => {
        sfx("tap");
        res();
      };
    });
    resolveShowcase = null;
    if (!ctx.alive) return;

    showcaseEl.remove();
    showcaseEl = null;
    phase = "done";
    syncHook();

    ctx.finish({
      title: rightCount === TOTAL_ORDERS ? "Master Cookie Baker!" : rightCount >= 3 ? "Cozy Cookie Chef!" : "Sweet Baking!",
      lines: [
        `Cookies baked & boxed: ${TOTAL_ORDERS} of ${TOTAL_ORDERS}`,
        `Orders right: ${rightCount} of ${TOTAL_ORDERS}`,
        bestStreak >= 2 ? `Best streak: ${bestStreak}x in a row!` : "Every cookie looked delicious!"
      ],
      right: rightCount,
      total: TOTAL_ORDERS,
      score: rightCount * 20 + totalToppingsPlaced * 2 + bestStreak * 5
    });
  }

  SD.Games.register({
    id: "bakery",
    name: "Cookie Bakery",
    icon: "🍪",
    color: 0xffe8cc,
    status: "ready",
    blurb: "Answer cozy bakery orders and frost your own winter cookies!",
    unlock: { price: 55, label: "Unlock at the Lodge!" },
    enter(ctx) {
      return run(ctx);
    },
    exit(ctx) {
      if (ctx && ctx.bakeryCleanup) {
        ctx.bakeryCleanup();
        ctx.bakeryCleanup = null;
      } else {
        if (SD.A && SD.A.ambient) SD.A.ambient("fireplace", 0);
        const el = document.getElementById("sdBakeryLayer");
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }
      if (window.SD_BAKERY_TEST && window.SD_BAKERY_TEST.state) {
        window.SD_BAKERY_TEST.state.phase = "exited";
      }
    }
  });
})(window.SD);
