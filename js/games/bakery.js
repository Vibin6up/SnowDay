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
#sdBakeryLayer .bk-shape.bk-just-popped{animation:bkBtnPop .34s cubic-bezier(.22,1.55,.36,1)}
#sdBakeryLayer .bk-shape:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdBakeryLayer .bk-frosts{padding-top:6px}
#sdBakeryLayer .bk-frost{
  position:relative;width:clamp(36px,4.5vh,46px);height:clamp(36px,4.5vh,46px);padding:0;
  border-radius:50%;border:3.5px solid var(--ink,#1d2b4f);overflow:visible;
  box-shadow:0 3px 0 var(--ink,#1d2b4f),inset 0 4px 0 rgba(255,255,255,.55),inset 0 -4px 0 rgba(0,0,0,.12);
  transition:transform .16s cubic-bezier(.22,1.4,.36,1),box-shadow .14s;flex:none;
}
#sdBakeryLayer .bk-frost::before{
  content:"";position:absolute;inset:2px;border-radius:50%;pointer-events:none;opacity:.45;
  background:radial-gradient(circle at 32% 28%,rgba(255,255,255,.85) 0 18%,transparent 48%),
    conic-gradient(from 0deg,rgba(255,255,255,.55),transparent 28%,rgba(255,255,255,.4) 55%,transparent 82%,rgba(255,255,255,.55));
  transform:rotate(0deg) scale(.92);
}
#sdBakeryLayer .bk-frost.pulse{animation:bkPulse 1.15s ease-in-out infinite}
#sdBakeryLayer .bk-frost[aria-pressed="true"]{
  transform:scale(1.13);
  box-shadow:0 0 0 3px #fff,0 0 0 6px var(--ink,#1d2b4f),0 5px 0 2px rgba(29,43,79,.24),inset 0 4px 0 rgba(255,255,255,.55);
}
#sdBakeryLayer .bk-frost[aria-pressed="true"]::before{opacity:.78;animation:bkSwirlSpin 5.5s linear infinite}
#sdBakeryLayer .bk-frost.bk-just-popped{animation:bkFrostSwirl .44s cubic-bezier(.2,1.55,.35,1)}
#sdBakeryLayer .bk-frost[aria-pressed="true"]::after{
  content:"✓";position:absolute;inset:0;display:grid;place-items:center;
  font:900 18px/1 sans-serif;color:#1d2b4f;text-shadow:0 0 4px #fff,0 0 4px #fff;
}
#sdBakeryLayer .bk-frost.bk-just-popped[aria-pressed="true"]::after{animation:bkCheckPop .32s cubic-bezier(.22,1.6,.36,1)}
#sdBakeryLayer .bk-top{
  position:relative;flex:1 1 0;min-width:68px;min-height:clamp(40px,4.8vh,50px);padding:3px 7px;
  border:3px solid var(--ink,#1d2b4f);border-radius:14px;background:#fff;overflow:visible;
  box-shadow:0 3px 0 var(--ink,#1d2b4f),var(--hi);
  display:flex;align-items:center;justify-content:center;gap:5px;
  font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.92vw,15px);line-height:1.05;
  transition:transform .12s cubic-bezier(.22,1.4,.36,1),background .12s;
}
#sdBakeryLayer .bk-top::before,#sdBakeryLayer .bk-top::after{
  content:"";position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;
  pointer-events:none;opacity:0;z-index:2;
  background-repeat:no-repeat;transform:scale(.35);
}
#sdBakeryLayer .bk-top::before{
  background-image:
    radial-gradient(circle at 18% 22%,#ff5a6e 0 3.2px,transparent 3.8px),
    radial-gradient(circle at 82% 20%,#ffcf4a 0 3.2px,transparent 3.8px),
    radial-gradient(circle at 50% 8%,#4fd18b 0 3px,transparent 3.6px);
}
#sdBakeryLayer .bk-top::after{
  background-image:
    radial-gradient(circle at 14% 78%,#57b8ff 0 3px,transparent 3.6px),
    radial-gradient(circle at 86% 74%,#c78cff 0 3.2px,transparent 3.8px),
    radial-gradient(circle at 50% 92%,#ff98c3 0 2.9px,transparent 3.5px);
}
#sdBakeryLayer .bk-top[aria-pressed="true"]{background:linear-gradient(180deg,#e9f8ff,#cceaff);border-color:#2367a8}
#sdBakeryLayer .bk-top.bk-just-popped{animation:bkSprinklePop .38s cubic-bezier(.2,1.65,.34,1)}
#sdBakeryLayer .bk-top.bk-just-popped::before{animation:bkConfettiA .52s ease-out forwards}
#sdBakeryLayer .bk-top.bk-just-popped::after{animation:bkConfettiB .56s ease-out forwards}
#sdBakeryLayer .bk-top:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#sdBakeryLayer .bk-cnt{
  position:absolute;top:-8px;right:-6px;z-index:1;
  display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:999px;
  background:#ffcf4a;border:2px solid var(--ink,#1d2b4f);font-size:11px;font-weight:800;
}
#sdBakeryLayer .bk-top.bk-just-popped .bk-cnt{animation:bkBadgePop .38s cubic-bezier(.2,1.7,.35,1)}
#sdBakeryLayer .bk-box-btn{position:relative;overflow:hidden}
#sdBakeryLayer .bk-box-btn::after{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:0;
  background:linear-gradient(110deg,transparent 25%,rgba(255,252,210,.55) 50%,transparent 75%);
  transform:translateX(-110%);
}
#sdBakeryLayer .bk-box-btn.bk-ready::after{opacity:1;animation:bkSheen 2.4s ease-in-out infinite}
#sdBakeryLayer .bk-celebrate{
  position:absolute;left:50%;top:18%;z-index:24;pointer-events:none;
  padding:8px 20px;border-radius:999px;
  background:linear-gradient(180deg,#fff9d9 0%,#ffe07d 100%);
  border:3.5px solid #8a4c00;
  box-shadow:0 5px 0 #8a4c00,0 12px 24px rgba(255,190,64,.45);
  font-family:var(--display,sans-serif);font-weight:800;
  font-size:clamp(16px,1.7vw,24px);color:#5c2f00;white-space:nowrap;
  opacity:0;transform:translate(-50%,12px) scale(.78);
  transition:transform .34s cubic-bezier(.2,1.55,.35,1),opacity .26s ease;
}
#sdBakeryLayer .bk-celebrate.show{opacity:1;transform:translate(-50%,0) scale(1)}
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
  position:relative;overflow:hidden;
  display:inline-flex;align-items:center;gap:8px;padding:5px 18px;border-radius:999px;
  background:linear-gradient(180deg,#ff7b82,#d93a48);border:3px solid var(--ink,#1d2b4f);
  color:#fff;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.15vw,18px);
  box-shadow:0 3px 0 var(--ink,#1d2b4f);margin-bottom:8px;
}
#sdBakeryLayer .bk-sc-ribbon::after{
  content:"";position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(110deg,transparent 25%,rgba(255,246,196,.48) 50%,transparent 75%);
  transform:translateX(-110%);
}
#sdBakeryLayer .bk-showcase.show .bk-sc-ribbon::after{animation:bkSheen 2.8s ease-in-out infinite}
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
  opacity:0;transform:translateY(14px) scale(.86);
}
#sdBakeryLayer .bk-showcase.show .bk-sc-slot{
  animation:bkSlotPop .46s cubic-bezier(.2,1.55,.35,1) forwards;
  animation-delay:calc(var(--i,0) * .07s + .12s);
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
@keyframes bkSwirlSpin{0%{transform:rotate(0deg) scale(.92)}100%{transform:rotate(360deg) scale(.92)}}
@keyframes bkFrostSwirl{0%{transform:scale(.84) rotate(-22deg)}45%{transform:scale(1.24) rotate(12deg)}75%{transform:scale(1.09) rotate(-4deg)}100%{transform:scale(1.13) rotate(0deg)}}
@keyframes bkCheckPop{0%{transform:scale(.3) rotate(-20deg);opacity:0}100%{transform:scale(1) rotate(0deg);opacity:1}}
@keyframes bkBtnPop{0%{transform:scale(.92)}50%{transform:scale(1.1) translateY(-2px)}100%{transform:scale(1) translateY(-1px)}}
@keyframes bkSprinklePop{0%{transform:scale(.9)}42%{transform:scale(1.12) translateY(-3px) rotate(-1.5deg)}72%{transform:scale(.98) rotate(1deg)}100%{transform:scale(1) rotate(0deg)}}
@keyframes bkBadgePop{0%{transform:scale(.55)}50%{transform:scale(1.38)}100%{transform:scale(1)}}
@keyframes bkConfettiA{0%{opacity:1;transform:scale(.45) translateY(0) rotate(0deg)}100%{opacity:0;transform:scale(1.42) translateY(-18px) rotate(16deg)}}
@keyframes bkConfettiB{0%{opacity:1;transform:scale(.45) translateY(0) rotate(0deg)}100%{opacity:0;transform:scale(1.48) translateY(-10px) rotate(-14deg)}}
@keyframes bkSheen{0%,55%{transform:translateX(-110%)}100%{transform:translateX(120%)}}
@keyframes bkSlotPop{0%{opacity:0;transform:translateY(14px) scale(.84)}100%{opacity:1;transform:translateY(0) scale(1)}}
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
@media (max-height:480px),(max-width:520px){ .banner.show ~ #sdBakeryLayer .bk-tray-hint{visibility:hidden;transition:none} }
#sdBakeryLayer.sd-calm .bk-frost[aria-pressed="true"]::before,#sdBakeryLayer.sd-calm .bk-box-btn.bk-ready::after,#sdBakeryLayer.sd-calm .bk-showcase.show .bk-sc-ribbon::after{animation-duration:7.5s}
#sdBakeryLayer.sd-calm .bk-top.bk-just-popped::before,#sdBakeryLayer.sd-calm .bk-top.bk-just-popped::after{opacity:.5}
#sdBakeryLayer.sd-reduce .bk-bar,#sdBakeryLayer.sd-reduce .bk-sc-card,#sdBakeryLayer.sd-reduce .bk-celebrate{transition:opacity .15s}
#sdBakeryLayer.sd-reduce .bk-tray-hint.show,#sdBakeryLayer.sd-reduce .bk-frost.pulse,#sdBakeryLayer.sd-reduce .bk-frost[aria-pressed="true"]::before,#sdBakeryLayer.sd-reduce .bk-frost.bk-just-popped,#sdBakeryLayer.sd-reduce .bk-frost.bk-just-popped[aria-pressed="true"]::after,#sdBakeryLayer.sd-reduce .bk-shape.bk-just-popped,#sdBakeryLayer.sd-reduce .bk-top.bk-just-popped,#sdBakeryLayer.sd-reduce .bk-top.bk-just-popped::before,#sdBakeryLayer.sd-reduce .bk-top.bk-just-popped::after,#sdBakeryLayer.sd-reduce .bk-top.bk-just-popped .bk-cnt,#sdBakeryLayer.sd-reduce .bk-box-btn.bk-ready::after,#sdBakeryLayer.sd-reduce .bk-showcase.show .bk-sc-ribbon::after{animation:none}
#sdBakeryLayer.sd-reduce .bk-showcase.show .bk-sc-slot{animation:none;opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){
  #sdBakeryLayer .bk-bar,#sdBakeryLayer .bk-sc-card,#sdBakeryLayer .bk-celebrate,.bk-fly,.bk-pop{transition:opacity .15s}
  #sdBakeryLayer .bk-tray-hint.show,#sdBakeryLayer .bk-frost.pulse,#sdBakeryLayer .bk-frost[aria-pressed="true"]::before,#sdBakeryLayer .bk-frost.bk-just-popped,#sdBakeryLayer .bk-frost.bk-just-popped[aria-pressed="true"]::after,#sdBakeryLayer .bk-shape.bk-just-popped,#sdBakeryLayer .bk-top.bk-just-popped,#sdBakeryLayer .bk-top.bk-just-popped::before,#sdBakeryLayer .bk-top.bk-just-popped::after,#sdBakeryLayer .bk-top.bk-just-popped .bk-cnt,#sdBakeryLayer .bk-box-btn.bk-ready::after,#sdBakeryLayer .bk-showcase.show .bk-sc-ribbon::after{animation:none}
  #sdBakeryLayer .bk-showcase.show .bk-sc-slot{animation:none;opacity:1;transform:none}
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
    const ownedGeos = [];
    const ownedMats = [];
    const trackGeo = (g) => { if (g && !(g.userData && g.userData.shared)) ownedGeos.push(g); return g; };
    const trackMat = (m) => { if (m && !(m.userData && m.userData.shared)) ownedMats.push(m); return m; };
    const isCalmInit = () => !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
    const mergeWithTwinkle = (parts, tags) => {
      const counts = parts.map((p) => (p.g && p.g.attributes && p.g.attributes.position ? p.g.attributes.position.count : 0));
      const merged = E.merge(parts);
      const total = merged.attributes && merged.attributes.position ? merged.attributes.position.count : 0;
      const tw = new Float32Array(total * 2);
      let off = 0;
      for (let i = 0; i < counts.length; i++) {
        const tag = tags[i] || [0, 0];
        const ph = tag[0], kind = tag[1];
        for (let v = 0; v < counts[i] && off + 1 < tw.length; v++) {
          tw[off++] = ph;
          tw[off++] = kind;
        }
      }
      merged.setAttribute("aTwinkle", new THREE.BufferAttribute(tw, 2));
      return trackGeo(merged);
    };

    // 1. Snow clearing, distant peaks & pine backdrop seen through frosted window (4 draw calls; ?kit=1 sculpted pines/gifts/pet)
    const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
    const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
    const kitHandles = [];
    let kitPet = null;
    ctx.add(S.ground(80));
    const mtn = S.mountains({ arc: 1.45, foothills: true });
    mtn.position.set(0, 0, -10);
    ctx.add(mtn);
    const bakeryTrees = [
      [-8.2, -5.2, 1.15, 0], [-10.5, -1.8, 1.25, 2], [-5.5, -8.5, 1.35, 3],
      [-2.1, -6.5, 1.1, 1], [0.4, -7.2, 1.22, 0], [2.7, -6.4, 1.15, 2],
      [5.4, -8.2, 1.4, 3], [8.5, -5.0, 1.2, 1], [10.8, -1.6, 1.3, 0]
    ];
    if (kitOn) {
      const kitPines = SD.KitGames.mountPineForest(kitRoot, bakeryTrees, { lod: 1, name: "sd_kit_bakery_pines" });
      if (kitPines) kitHandles.push(kitPines);
      const kitGifts = SD.KitGames.mountProp(kitRoot, "prop_giftbox", {
        lod: 0,
        name: "sd_kit_bakery_gifts",
        pal: { main: "#D93A48", hat: "#F56572", accent: "#FFC54D", trim: "#FFF0D8" },
        instances: [
          { x: 3.18, y: COUNTER_Y, z: 0.42, ry: -0.35, scale: 0.62 },
          { x: -2.98, y: COUNTER_Y, z: 0.45, ry: 0.42, scale: 0.56 }
        ]
      });
      if (kitGifts) kitHandles.push(kitGifts);
      kitPet = SD.KitGames.mountCompanionPet(kitRoot, {
        x: 3.15, y: DECK_Y, z: 1.65, ry: -0.58, scale: 1.12,
        player: ctx.player,
        name: "sd_kit_bakery_pet"
      });
      if (kitPet) kitHandles.push(kitPet);
    } else {
      ctx.add(S.forest(bakeryTrees));
    }

    // 2. Merged static Cabin Bakery shell, counter, brick oven, baking tray & piping bowls (1 draw call)
    const P = [], L = [], LT = [], HL = [], HLT = [];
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
    LT.push([0.0, 2.0]);
    HL.push([ox, DECK_Y + 1.76, oz + 0.74, 2.35, 0xffad42]);
    HLT.push([0.0, 2.0]);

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
    [-1.4, 2.2].forEach((lx, idx) => {
      P.push(
        { g: cyl(0.02, 0.02, 0.75, 6), c: 0x2c3447, p: [lx, 4.02, 0.35] },
        { g: cone(0.32, 0.22, 12), c: 0xc86b3a, c2: 0xeb945d, p: [lx, 3.62, 0.35] }
      );
      L.push({ g: ball(0.11, 8, 6), c: 0xffe49e, p: [lx, 3.5, 0.35] });
      LT.push([idx * 1.7 + 0.4, 0.0]);
      HL.push([lx, 3.45, 0.42, 1.55, 0xffd27a]);
      HLT.push([idx * 1.7 + 0.4, 0.0]);
    });
    const lightCols = [0xff6b7a, 0xffd34d, 0x5ad48a, 0x57b8ff, 0xff9ad0];
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      const fx = -4.3 + u * 8.6;
      const fy = 3.92 - Math.sin(u * Math.PI) * 0.28;
      L.push({ g: new THREE.OctahedronGeometry(0.085, 0), c: lightCols[i % 5], p: [fx, fy, wz + 0.22] });
      LT.push([i * 1.17 + 0.3, 1.0]);
      HL.push([fx, fy, wz + 0.32, 0.72, lightCols[i % 5]]);
      HLT.push([i * 1.17 + 0.3, 1.0]);
    }

    const staticGeo = trackGeo(E.merge(P, { groundAo: true }));
    ctx.add(E.mesh(staticGeo, VM()));

    const lightUniforms = {
      uTime: { value: 0 },
      uFlare: { value: 0 },
      uCalm: { value: isCalmInit() ? 1 : 0 },
      uReduce: { value: E.reduceMotion ? 1 : 0 }
    };
    const glowGeo = mergeWithTwinkle(L, LT);
    const glowMat = trackMat(new THREE.ShaderMaterial({
      uniforms: lightUniforms,
      vertexShader: [
        "uniform float uTime; uniform float uFlare; uniform float uCalm; uniform float uReduce;",
        "attribute vec3 color; attribute vec2 aTwinkle;",
        "varying vec3 vColor; varying float vBoost;",
        "void main(){",
        "  vColor = color;",
        "  float ph = aTwinkle.x; float kind = aTwinkle.y;",
        "  float spd = uCalm > 0.5 ? 0.45 : 1.0;",
        "  float b = 1.0;",
        "  if (kind > 1.5) {",
        "    float op = uReduce > 0.5 ? 0.0 : (sin(uTime * 5.2 * spd) * 0.12 + sin(uTime * 9.7 * spd) * 0.06);",
        "    float fa = uCalm > 0.5 ? 0.5 : 0.85;",
        "    b = 0.96 + op + uFlare * fa;",
        "  } else if (kind > 0.5) {",
        "    if (uReduce < 0.5) {",
        "      float tw = 0.5 + 0.5 * sin(uTime * 2.8 * spd + ph);",
        "      float sp = pow(max(tw, 0.0), 3.0);",
        "      b = uCalm > 0.5 ? (0.86 + 0.22 * tw) : (0.72 + 0.34 * tw + 0.38 * sp);",
        "    }",
        "  } else {",
        "    b = uReduce > 0.5 ? 1.0 : (0.94 + 0.06 * sin(uTime * 3.4 * spd + ph));",
        "  }",
        "  vBoost = b;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying float vBoost;",
        "void main(){",
        "  vec3 warm = mix(vColor, vec3(1.0, 0.97, 0.84), clamp((vBoost - 1.0) * 0.85, 0.0, 0.65));",
        "  gl_FragColor = vec4(clamp(warm * vBoost, 0.0, 1.0), 1.0);",
        "}"
      ].join("\n"),
      fog: false
    }));
    ctx.add(E.mesh(glowGeo, glowMat));

    const haloGeo = mergeWithTwinkle(HL.map(([x, y, z, s, c]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s })), HLT);
    const haloMat = trackMat(new THREE.ShaderMaterial({
      uniforms: lightUniforms,
      vertexShader: [
        "uniform float uTime; uniform float uFlare; uniform float uCalm; uniform float uReduce;",
        "attribute vec3 color; attribute vec2 aTwinkle;",
        "varying vec3 vColor; varying vec2 vUv; varying float vGlow;",
        "void main(){",
        "  vColor = color; vUv = uv;",
        "  float ph = aTwinkle.x; float kind = aTwinkle.y;",
        "  float spd = uCalm > 0.5 ? 0.45 : 1.0;",
        "  float g = 0.22;",
        "  if (kind > 1.5) {",
        "    float op = uReduce > 0.5 ? 0.0 : (sin(uTime * 5.2 * spd) * 0.08 + sin(uTime * 9.7 * spd) * 0.04);",
        "    float fa = uCalm > 0.5 ? 0.14 : 0.28;",
        "    g = 0.30 + op + uFlare * fa;",
        "  } else if (kind > 0.5) {",
        "    float tw = uReduce > 0.5 ? 0.5 : (0.5 + 0.5 * sin(uTime * 2.8 * spd + ph));",
        "    float sp = pow(max(tw, 0.0), 2.4);",
        "    g = uCalm > 0.5 ? (0.14 + 0.08 * tw) : (0.10 + 0.12 * tw + 0.16 * sp);",
        "  } else {",
        "    g = uReduce > 0.5 ? 0.22 : (0.20 + 0.04 * sin(uTime * 3.4 * spd + ph));",
        "  }",
        "  vGlow = clamp(g, 0.0, 0.72);",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying vec2 vUv; varying float vGlow;",
        "void main(){",
        "  vec2 d = (vUv - 0.5) * 2.0;",
        "  float fall = (1.0 - smoothstep(0.0, 1.0, length(d)));",
        "  fall = fall * fall;",
        "  gl_FragColor = vec4(vColor, fall * vGlow);",
        "}"
      ].join("\n"),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    const haloMesh = E.mesh(haloGeo, haloMat);
    haloMesh.renderOrder = 3;
    ctx.add(haloMesh);

    // Frosted window pane (1 draw call, lets falling snow & forest shine through)
    const glassMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.14, depthWrite: false }));
    const glassGeo = trackGeo(new THREE.PlaneGeometry(winW - 0.08, winH - 0.08));
    const glassMesh = E.mesh(glassGeo, glassMat, winX, winY, wz + 0.01);
    glassMesh.renderOrder = 2;
    ctx.add(glassMesh);

    // 3. Bakery Sign on the right cabin wall beside the window (unobstructed by beam, lamps & top HUD)
    const sign = S.sign("🍪", "Cookie Bakery", 0xffe8cc, 1.98, 1.1);
    sign.position.set(4.02, 2.75, wz + 0.28);
    ctx.add(sign);

    // 4. Warm volumetric animated Oven Hearth Glow overlay (1 draw call, 0 textures, WebGL1-safe)
    const ovenGlowMat = trackMat(new THREE.ShaderMaterial({
      uniforms: {
        uTime: lightUniforms.uTime,
        uFlare: lightUniforms.uFlare,
        uCalm: lightUniforms.uCalm,
        uReduce: lightUniforms.uReduce,
        uLite: { value: E.lite ? 1 : 0 }
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "uniform float uTime; uniform float uFlare; uniform float uCalm; uniform float uReduce; uniform float uLite;",
        "varying vec2 vUv;",
        "void main(){",
        "  vec2 d = (vUv - 0.5) * 2.0;",
        "  float r = length(d);",
        "  float spd = uCalm > 0.5 ? 0.5 : 1.0;",
        "  float pulse = uReduce > 0.5 ? 0.0 : (sin(uTime * 5.2 * spd) * 0.09 + sin(uTime * 11.1 * spd) * 0.045);",
        "  float shimmer = (uReduce > 0.5 || uLite > 0.5) ? 0.0 : (sin(d.x * 5.5 + uTime * 3.8 * spd) * sin(d.y * 4.2 - uTime * 6.4 * spd) * 0.06);",
        "  float flareAmp = uCalm > 0.5 ? 0.58 : 1.0;",
        "  float heat = clamp(0.84 + pulse + shimmer + uFlare * 0.42 * flareAmp, 0.3, 1.5);",
        "  float core = (1.0 - smoothstep(0.0, 1.0, r));",
        "  float fall = core * core;",
        "  float inner = (1.0 - smoothstep(0.0, 0.58, r));",
        "  vec3 ember = vec3(0.92, 0.36, 0.12);",
        "  vec3 gold = vec3(1.0, 0.72, 0.24);",
        "  vec3 cream = vec3(1.0, 0.95, 0.72);",
        "  vec3 col = mix(ember, gold, clamp(core * 1.25, 0.0, 1.0));",
        "  col = mix(col, cream, clamp(inner * (0.65 + uFlare * 0.35 * flareAmp), 0.0, 1.0));",
        "  float alpha = clamp(fall * (0.58 + uFlare * 0.36 * flareAmp) * heat, 0.0, 0.92);",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n"),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    const ovenGlowGeo = trackGeo(new THREE.CircleGeometry(0.46, 16));
    const ovenGlow = E.mesh(ovenGlowGeo, ovenGlowMat, ox, DECK_Y + 1.76, oz + 0.63);
    ovenGlow.renderOrder = 3;
    ctx.add(ovenGlow);

    // 5. Batch cookies on the Cookie Sheet Tray (1 InstancedMesh = 1 draw call, silky spring slide-in)
    const trayCookieGeo = E.geo("bk.traycookie", () => {
      const g = new THREE.CylinderGeometry(0.18, 0.19, 0.055, 14);
      g.translate(0, 0.028, 0);
      return g;
    });
    const trayCookieMat = trackMat(E.soft(new THREE.MeshLambertMaterial({ color: 0xebb66e }), { rim: 0.85, fill: 0.2 }));
    const trayCookies = new THREE.InstancedMesh(trayCookieGeo, trayCookieMat, TOTAL_ORDERS);
    trayCookies.frustumCulled = false;
    const traySlots = [[-0.36, -0.18], [0.02, -0.22], [0.36, -0.16], [-0.18, 0.18], [0.22, 0.2]];
    const trayWX = new Float32Array(TOTAL_ORDERS), trayWZ = new Float32Array(TOTAL_ORDERS);
    const traySlide = new Float32Array(TOTAL_ORDERS);
    let traySlideActive = false;
    const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3(1, 1, 1);
    const caTray = Math.cos(-0.14), saTray = Math.sin(-0.14);
    traySlots.forEach(([dx, dz], i) => {
      trayWX[i] = TRAY_POS[0] + dx * caTray - dz * saTray;
      trayWZ[i] = TRAY_POS[2] + dx * saTray + dz * caTray;
      traySlide[i] = 1;
      te.set(0, i * 0.9, 0);
      tq.setFromEuler(te);
      tv.set(trayWX[i], TRAY_POS[1] + 0.032, trayWZ[i]);
      tm.compose(tv, tq, ts);
      trayCookies.setMatrixAt(i, tm);
      trayCookies.setColorAt(i, new THREE.Color(i % 2 ? 0xebb66e : 0xf4c77f));
    });
    trayCookies.instanceMatrix.needsUpdate = true;
    if (trayCookies.instanceColor) trayCookies.instanceColor.needsUpdate = true;
    trayCookies.count = 0;
    trayCookies.visible = false;
    ctx.add(trayCookies);

    function setTrayCookieMatrix(i, k) {
      let prog = 1, lift = 0, sc = 1, tilt = 0;
      if (k < 1) {
        // silky underdamped spring curve sliding out from oven side
        const inv = 1 - k;
        const spring = 1 - Math.exp(-5.4 * k) * Math.cos(k * 9.5);
        prog = spring;
        lift = Math.sin(k * Math.PI) * 0.09 * inv;
        sc = 0.72 + 0.28 * Math.min(1.12, spring);
        tilt = Math.sin(k * Math.PI * 2) * 0.14 * inv;
      }
      const offX = (1 - prog) * -0.95;
      const offZ = (1 - prog) * -0.35;
      te.set(tilt, i * 0.9 + (1 - prog) * 0.4, tilt * 0.5);
      tq.setFromEuler(te);
      tv.set(trayWX[i] + offX, TRAY_POS[1] + 0.032 + lift, trayWZ[i] + offZ);
      ts.set(sc, sc > 1 ? 1 / Math.sqrt(sc) : sc, sc);
      tm.compose(tv, tq, ts);
      trayCookies.setMatrixAt(i, tm);
    }

    function slideInTrayCookie(idx) {
      if (idx < 0 || idx >= TOTAL_ORDERS) return;
      if (E.reduceMotion) {
        traySlide[idx] = 1;
        setTrayCookieMatrix(idx, 1);
      } else {
        traySlide[idx] = 0;
        traySlideActive = true;
        setTrayCookieMatrix(idx, 0);
      }
      trayCookies.instanceMatrix.needsUpdate = true;
    }

    function stepTraySlide(dt) {
      if (!traySlideActive) return;
      let any = false;
      const speed = isCalmInit() ? 1.55 : 2.1;
      for (let i = 0; i < TOTAL_ORDERS; i++) {
        if (traySlide[i] >= 1) continue;
        traySlide[i] = Math.min(1, traySlide[i] + dt * speed);
        setTrayCookieMatrix(i, traySlide[i]);
        if (traySlide[i] < 1) any = true;
      }
      trayCookies.instanceMatrix.needsUpdate = true;
      traySlideActive = any;
    }

    // Invisible click target over the baking tray
    const trayHitGeo = trackGeo(box(1.55, 0.45, 1.15));
    const trayHitMat = trackMat(new THREE.MeshBasicMaterial());
    const trayHit = new THREE.Mesh(trayHitGeo, trayHitMat);
    trayHit.position.set(TRAY_POS[0], COUNTER_Y + 0.2, TRAY_POS[2]);
    trayHit.rotation.y = 0.14;
    trayHit.visible = false;
    trayHit.userData.hitKind = "tray";
    ctx.add(trayHit);

    // Invisible click targets over the 3 icing bowls
    const bowlHits = bowlSpecs.map(([bx, bz], idx) => {
      const h = new THREE.Mesh(trackGeo(box(0.65, 0.6, 0.65)), trackMat(new THREE.MeshBasicMaterial()));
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

    const plateHit = new THREE.Mesh(trackGeo(cyl(1.02, 1.02, 0.24, 16)), trackMat(new THREE.MeshBasicMaterial()));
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

    const cookieBaseMat = trackMat(E.vmat({ sparkle: false, rim: 0.85, fill: 0.2 }));
    const frostMat = trackMat(E.soft(new THREE.MeshLambertMaterial({ color: 0xfff5e4 }), { rim: 0.9, fill: 0.22 }));
    const swirlMat = trackMat(E.soft(new THREE.MeshLambertMaterial({ color: 0xffd596 }), { rim: 0.9, fill: 0.25 }));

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
      const mat = trackMat(E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff }), { rim: 0.8, fill: 0.25 }));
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

    // 9. Pooled Bakery Sparkles & Freshly-Baked Aroma Wisps (THREE.Points, 1 draw call, 0 textures, zero per-frame allocs)
    const SPARKLE_MAX = 64;
    const WISP_START = 64;
    const WISP_MAX = 32;
    const NP = SPARKLE_MAX + WISP_MAX;
    const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3);
    const pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pMax = new Float32Array(NP);
    const pSize = new Float32Array(NP), pKind = new Float32Array(NP), pAlpha = new Float32Array(NP);
    const pRot = new Float32Array(NP), pPhase = new Float32Array(NP);
    for (let i = 0; i < NP; i++) {
      pPos[i * 3 + 1] = -999;
      pKind[i] = i >= WISP_START ? 1 : 0;
      pSize[i] = i >= WISP_START ? 0.56 : 0.36;
    }
    const pGeo = trackGeo(new THREE.BufferGeometry());
    const attrPos = new THREE.BufferAttribute(pPos, 3);
    const attrCol = new THREE.BufferAttribute(pCol, 3);
    const attrSize = new THREE.BufferAttribute(pSize, 1);
    const attrKind = new THREE.BufferAttribute(pKind, 1);
    const attrAlpha = new THREE.BufferAttribute(pAlpha, 1);
    const attrRot = new THREE.BufferAttribute(pRot, 1);
    pGeo.setAttribute("position", attrPos);
    pGeo.setAttribute("color", attrCol);
    pGeo.setAttribute("aSize", attrSize);
    pGeo.setAttribute("aKind", attrKind);
    pGeo.setAttribute("aAlpha", attrAlpha);
    pGeo.setAttribute("aRot", attrRot);

    const ptsUniforms = {
      uScale: E.uPointScale || { value: Math.max(240, Math.min(820, (window.innerHeight || 720) * 0.72)) },
      uTime: lightUniforms.uTime,
      uReduce: lightUniforms.uReduce
    };
    const ptsMat = trackMat(new THREE.ShaderMaterial({
      uniforms: ptsUniforms,
      vertexShader: [
        "uniform float uScale; uniform float uTime; uniform float uReduce;",
        "attribute vec3 color; attribute float aSize; attribute float aKind; attribute float aAlpha; attribute float aRot;",
        "varying vec3 vColor; varying float vKind; varying float vAlpha; varying float vRot; varying float vTwinkle;",
        "void main(){",
        "  vColor = color; vKind = aKind; vAlpha = aAlpha; vRot = aRot;",
        "  vTwinkle = uReduce > 0.5 ? 1.0 : (0.72 + 0.28 * sin(uTime * 11.0 + aRot * 5.0));",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 2.0, 92.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying float vKind; varying float vAlpha; varying float vRot; varying float vTwinkle;",
        "void main(){",
        "  if (vAlpha <= 0.005) discard;",
        "  vec2 p = gl_PointCoord - 0.5;",
        "  if (vKind < 0.5) {",
        "    float c = cos(vRot); float s = sin(vRot);",
        "    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);",
        "    vec2 ap = abs(rp); float dist = length(rp);",
        "    float starA = max(0.0, 1.0 - (ap.x * 2.2 + pow(max(ap.y, 0.0), 0.72) * 3.8));",
        "    float starB = max(0.0, 1.0 - (ap.y * 2.2 + pow(max(ap.x, 0.0), 0.72) * 3.8));",
        "    float core = (1.0 - smoothstep(0.0, 0.32, dist));",
        "    float halo = (1.0 - smoothstep(0.0, 0.5, dist)) * 0.45;",
        "    float a = clamp(max(max(starA, starB), core) + halo, 0.0, 1.0) * vAlpha * vTwinkle;",
        "    if (a <= 0.01) discard;",
        "    vec3 col = mix(vColor, vec3(1.0, 0.99, 0.92), clamp(core * 0.85, 0.0, 1.0));",
        "    gl_FragColor = vec4(col, a);",
        "  } else {",
        "    float r = length(p) * 2.0;",
        "    float puff1 = (1.0 - smoothstep(0.12, 1.0, r));",
        "    float puff2 = (1.0 - smoothstep(0.05, 0.76, length(p - vec2(0.12, -0.1)) * 2.2));",
        "    float a = clamp(puff1 * 0.72 + puff2 * 0.35, 0.0, 1.0) * vAlpha;",
        "    if (a <= 0.01) discard;",
        "    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.93), (1.0 - smoothstep(0.0, 0.8, r)) * 0.55);",
        "    gl_FragColor = vec4(col, a);",
        "  }",
        "}"
      ].join("\n"),
      transparent: true, depthWrite: false, fog: false
    }));
    const pts = new THREE.Points(pGeo, ptsMat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    ctx.add(pts);

    let pCursor = 0, wCursor = 0, pActive = 0, wispTimer = 0.25, activeWisps = 0;
    const tmpCol = new THREE.Color();
    function burst(x, y, z, hex, n, spread) {
      if (E.reduceMotion) return;
      const calm = isCalmInit();
      tmpCol.setHex(hex || 0xffcf4a);
      const rawCount = n || 10;
      const count = E.lite ? Math.max(4, Math.ceil(rawCount * 0.55)) : rawCount;
      const sp = (spread || 1) * (calm ? 0.72 : 1);
      for (let k = 0; k < count; k++) {
        const i = pCursor;
        pCursor = (pCursor + 1) % SPARKLE_MAX;
        const a = Math.random() * Math.PI * 2;
        const spd = (0.35 + Math.random() * 0.7) * sp;
        pPos[i * 3] = x + (Math.random() - 0.5) * 0.25 * sp;
        pPos[i * 3 + 1] = y + 0.05;
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25 * sp;
        pVel[i * 3] = Math.cos(a) * spd;
        pVel[i * 3 + 1] = (0.85 + Math.random() * 1.4) * sp;
        pVel[i * 3 + 2] = Math.sin(a) * spd;
        pLife[i] = pMax[i] = (0.68 + Math.random() * 0.36) * (calm ? 1.15 : 1);
        pSize[i] = 0.32 + Math.random() * 0.24;
        pKind[i] = 0;
        pAlpha[i] = 1;
        pRot[i] = Math.random() * Math.PI * 2;
        pPhase[i] = (Math.random() - 0.5) * 3.0;
        pCol[i * 3] = k % 3 === 0 ? 1 : tmpCol.r;
        pCol[i * 3 + 1] = k % 3 === 0 ? 0.96 : tmpCol.g;
        pCol[i * 3 + 2] = k % 3 === 0 ? 0.78 : tmpCol.b;
      }
      pActive = 2;
      attrPos.needsUpdate = true;
      attrCol.needsUpdate = true;
      attrSize.needsUpdate = true;
      attrKind.needsUpdate = true;
      attrAlpha.needsUpdate = true;
      attrRot.needsUpdate = true;
    }

    function spawnWisp(x, y, z, scale) {
      if (E.reduceMotion) return;
      const maxWisps = E.lite ? 10 : 24;
      if (activeWisps >= maxWisps) return;
      const calm = isCalmInit();
      const i = WISP_START + wCursor;
      wCursor = (wCursor + 1) % WISP_MAX;
      if (pLife[i] <= 0) activeWisps++;
      const s = scale || 1;
      pPos[i * 3] = x + (Math.random() - 0.5) * 0.34 * s;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.24 * s;
      pVel[i * 3] = (Math.random() - 0.5) * 0.08;
      pVel[i * 3 + 1] = (0.34 + Math.random() * 0.16) * (calm ? 0.62 : 1);
      pVel[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
      pLife[i] = pMax[i] = (2.1 + Math.random() * 0.95) * (calm ? 1.25 : 1);
      pSize[i] = (0.48 + Math.random() * 0.24) * s;
      pKind[i] = 1;
      pAlpha[i] = 0.01;
      pRot[i] = 0;
      pPhase[i] = Math.random() * Math.PI * 2;
      pCol[i * 3] = 1.0;
      pCol[i * 3 + 1] = 0.94 + Math.random() * 0.05;
      pCol[i * 3 + 2] = 0.84 + Math.random() * 0.08;
      pActive = 2;
      attrPos.needsUpdate = true;
      attrCol.needsUpdate = true;
      attrSize.needsUpdate = true;
      attrKind.needsUpdate = true;
      attrAlpha.needsUpdate = true;
    }

    function stepParticles(dt, t) {
      if (kitPet) kitPet.update(dt);
      if (!E.reduceMotion) {
        wispTimer -= dt;
        if (wispTimer <= 0) {
          wispTimer = E.lite ? 0.95 : (isCalmInit() ? 0.72 : 0.44);
          spawnWisp(OVEN_POS[0] + 0.05, OVEN_POS[1] + 0.62, OVEN_POS[2] + 0.68, 1.15);
          if (trayCookies.visible && !E.lite) {
            spawnWisp(TRAY_POS[0], TRAY_POS[1] + 0.14, TRAY_POS[2], 0.88);
          }
          if (cookieGrp.visible) {
            spawnWisp(PLATE_POS[0], PLATE_POS[1] + 0.28, PLATE_POS[2], 0.76);
          }
        }
      }
      if (!pActive) return;
      const calm = isCalmInit();
      const swayAmp = calm ? 0.1 : 0.2;
      let any = false, wisps = 0;
      for (let i = 0; i < NP; i++) {
        if (pLife[i] <= 0) continue;
        pLife[i] -= dt;
        const j = i * 3;
        if (pLife[i] <= 0) {
          pPos[j + 1] = -999;
          pAlpha[i] = 0;
          continue;
        }
        any = true;
        const age = 1 - pLife[i] / Math.max(0.01, pMax[i]);
        if (pKind[i] < 0.5) {
          pVel[j + 1] -= 1.25 * dt;
          pPos[j] += pVel[j] * dt;
          pPos[j + 1] += pVel[j + 1] * dt;
          pPos[j + 2] += pVel[j + 2] * dt;
          pRot[i] += pPhase[i] * dt;
          pAlpha[i] = age < 0.18 ? age / 0.18 : Math.max(0, 1 - (age - 0.18) / 0.82);
        } else {
          wisps++;
          const curl = Math.sin(t * (calm ? 1.1 : 1.75) + pPhase[i] + age * 4.0) * swayAmp;
          pPos[j] += (pVel[j] + curl) * dt;
          pPos[j + 1] += pVel[j + 1] * dt;
          pPos[j + 2] += pVel[j + 2] * dt;
          pSize[i] += 0.18 * dt;
          const fadeIn = age < 0.22 ? age / 0.22 : 1;
          const fadeOut = age > 0.55 ? Math.max(0, 1 - (age - 0.55) / 0.45) : 1;
          pAlpha[i] = fadeIn * fadeOut * (calm ? 0.18 : 0.27);
        }
      }
      activeWisps = wisps;
      attrPos.needsUpdate = true;
      attrAlpha.needsUpdate = true;
      attrSize.needsUpdate = true;
      attrRot.needsUpdate = true;
      if (!any) pActive--;
    }

    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (kitOn) SD.KitGames.disposeAll(kitHandles);
      for (let i = 0; i < ownedGeos.length; i++) {
        const g = ownedGeos[i];
        if (g && !(g.userData && g.userData.shared) && typeof g.dispose === "function") g.dispose();
      }
      for (let i = 0; i < ownedMats.length; i++) {
        const m = ownedMats[i];
        if (m && !(m.userData && m.userData.shared) && typeof m.dispose === "function") m.dispose();
      }
      ownedGeos.length = 0;
      ownedMats.length = 0;
    }

    return {
      ovenGlow, ovenGlowMat, lightUniforms, trayCookies, slideInTrayCookie, stepTraySlide,
      plateGrp, cookieGrp,
      baseMesh, frostMesh, swirlMesh, baseGeoMap, frostGeoMap, swirlGeoMap,
      frostMat, swirlMat, toppingInst, giftGrp, lidPivot, kitPet,
      hitTargets: [baseMesh, frostMesh, plateHit, trayHit].concat(bowlHits),
      burst, spawnWisp, stepParticles, dispose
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
    let bakerBounce = 0;
    let lastPop = null;
    let lastCalm = null;
    let lastLite = null;
    let lastReduce = null;
    let showcaseSparkleT = 0;
    let celebrateTimer = null;
    let stoolGeo = null;
    const isCalm = () => !!(SD.save && SD.save.settings && SD.save.settings.calmMode);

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
      stoolGeo = E.merge([
        st(0, stoolH - 0.03, 0, 0.78, 0.06, 0.62, 0xa46837, 0xd19458),
        st(-0.33, (stoolH - 0.06) / 2, 0, 0.07, stoolH - 0.06, 0.54, 0x764726, 0x9e683a), st(0.33, (stoolH - 0.06) / 2, 0, 0.07, stoolH - 0.06, 0.54, 0x764726, 0x9e683a),
        st(0, (stoolH - 0.06) * 0.45, 0, 0.62, 0.05, 0.08, 0xc93b47, 0xe65662)
      ]);
      const stool = new THREE.Mesh(stoolGeo, E.vmat());
      stool.position.set(KID_POS.x, DECK_Y, KID_POS.z); stool.rotation.y = KID_POS.face; ctx.add(stool);
    }
    const baseKidY = DECK_Y + stoolH;
    kid.root.position.y = baseKidY;
    let short = isShort();
    ctx.camera(CAM_POS, short ? CAM_LOOK_SHORT : CAM_LOOK, true);

    kid.poseHook = (k, dt) => {
      if (k.act) return;
      const calm = isCalm();
      const reduce = !!E.reduceMotion;
      if (phase === "decorate") {
        if (k.head && k.head.rotation) k.head.rotation.y += (0.34 - k.head.rotation.y) * Math.min(1, dt * 4);
        if (!reduce) {
          const amp = calm ? 0.5 : 1;
          const bob = Math.sin(k.t * (calm ? 1.9 : 3.2));
          if (k.torso && k.torso.rotation) {
            k.torso.rotation.z += bob * 0.032 * amp;
            k.torso.rotation.x += Math.abs(bob) * 0.015 * amp;
          }
          if (k.root) k.root.position.y = baseKidY + Math.max(0, bob) * 0.024 * amp + bakerBounce * 0.14 * amp;
        } else if (k.root) {
          k.root.position.y = baseKidY;
        }
      } else if (phase === "box") {
        if (k.head && k.head.rotation) k.head.rotation.y += (0.46 - k.head.rotation.y) * Math.min(1, dt * 5);
        if (!reduce && k.root) {
          const amp = calm ? 0.5 : 1;
          k.root.position.y = baseKidY + Math.abs(Math.sin(k.t * 4.5)) * 0.035 * amp;
        }
      } else if (phase === "showcase") {
        if (!reduce) {
          const amp = calm ? 0.5 : 1;
          if (k.head && k.head.rotation) k.head.rotation.y += Math.sin(k.t * (calm ? 1.4 : 2.4)) * 0.08 * amp;
          if (k.root) k.root.position.y = baseKidY + Math.abs(Math.sin(k.t * (calm ? 2.2 : 4.2))) * 0.045 * amp;
        } else if (k.root) {
          k.root.position.y = baseKidY;
        }
      } else if (k.root) {
        k.root.position.y = baseKidY;
      }
    };

    // Build HTML overlay
    injectCss();
    const oldLayer = document.getElementById("sdBakeryLayer");
    if (oldLayer) oldLayer.remove();
    const layer = document.createElement("div");
    layer.id = "sdBakeryLayer";
    layer.innerHTML = `<div class="bk-tray-hint">👆 Tap cookie to decorate!</div><div class="bk-celebrate" aria-hidden="true"></div><div class="bk-bar"></div>`;
    document.body.appendChild(layer);
    const barEl = layer.querySelector(".bk-bar");
    const hintEl = layer.querySelector(".bk-tray-hint");
    const celebrateEl = layer.querySelector(".bk-celebrate");
    const flyers = [];
    let showcaseEl = null;
    let barDirty = true;
    let lastBarH = 220;
    const onResize = () => { barDirty = true; };
    window.addEventListener("resize", onResize);

    function syncLayerModes() {
      const calm = isCalm();
      const reduce = !!E.reduceMotion;
      const lite = !!E.lite;
      if (calm !== lastCalm) { lastCalm = calm; layer.classList.toggle("sd-calm", calm); }
      if (reduce !== lastReduce) { lastReduce = reduce; layer.classList.toggle("sd-reduce", reduce); }
      if (lite !== lastLite) { lastLite = lite; layer.classList.toggle("sd-lite", lite); }
    }
    syncLayerModes();

    function showCelebrate(text) {
      if (!celebrateEl) return;
      if (celebrateTimer) { clearTimeout(celebrateTimer); celebrateTimer = null; }
      celebrateEl.textContent = text;
      celebrateEl.classList.add("show");
      celebrateTimer = setTimeout(() => {
        if (celebrateEl) celebrateEl.classList.remove("show");
        celebrateTimer = null;
      }, E.reduceMotion ? 1100 : 1450);
    }

    ctx.bakeryCleanup = () => {
      if (celebrateTimer) { clearTimeout(celebrateTimer); celebrateTimer = null; }
      window.removeEventListener("resize", onResize);
      if (A && A.ambient) A.ambient("fireplace", 0);
      if (A && A.hush) A.hush();
      if (scene && scene.dispose) scene.dispose();
      if (stoolGeo && !(stoolGeo.userData && stoolGeo.userData.shared) && typeof stoolGeo.dispose === "function") {
        stoolGeo.dispose();
      }
      stoolGeo = null;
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
        lastPop = { kind: "shape", id: shapeId };
        if (!E.reduceMotion) {
          bakerBounce = Math.max(bakerBounce, 0.55);
          scene.cookieGrp.scale.set(0.84, 0.84, 0.84);
          tween(0.24, (k) => {
            const s = 0.84 + 0.16 * easeOutBack(k);
            scene.cookieGrp.scale.set(s, s, s);
          });
        } else {
          scene.cookieGrp.scale.set(1, 1, 1);
        }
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
        lastPop = { kind: "frost", id: frostId };
        if (!E.reduceMotion) {
          bakerBounce = Math.max(bakerBounce, 0.72);
          scene.frostMesh.scale.set(0.84, 0.05, 0.84);
          scene.swirlMesh.scale.set(0.82, 0.05, 0.82);
          scene.swirlMesh.rotation.y = -0.34;
          scene.plateGrp.updateMatrixWorld(true);
          const wp = scene.cookieGrp.getWorldPosition(new THREE.Vector3());
          scene.burst(wp.x, wp.y + 0.18, wp.z, fr.hex, 12, 0.9);
          scene.spawnWisp(wp.x, wp.y + 0.22, wp.z, 0.72);
          const twistAmp = isCalm() ? 0.14 : 0.34;
          tween(0.32, (k) => {
            const e = easeOutBack(k);
            const xz = 0.84 + 0.16 * e;
            const sy = Math.max(0.05, e);
            scene.frostMesh.scale.set(xz, sy, xz);
            scene.swirlMesh.scale.set(xz, sy, xz);
            scene.swirlMesh.rotation.y = -twistAmp * (1 - Math.min(1, k * 1.15));
          });
        } else {
          scene.frostMesh.scale.set(1, 1, 1);
          scene.swirlMesh.scale.set(1, 1, 1);
          scene.swirlMesh.rotation.y = 0;
        }
      } else {
        scene.frostMesh.scale.set(1, 1, 1);
        scene.swirlMesh.scale.set(1, 1, 1);
        scene.swirlMesh.rotation.y = 0;
      }
      hintEl.classList.remove("show");
      hintEl.style.visibility = "";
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
      lastPop = { kind: "top", id: topId };
      if (!E.reduceMotion) {
        bakerBounce = Math.max(bakerBounce, 0.45);
        scene.plateGrp.updateMatrixWorld(true);
        const wp = scene.cookieGrp.getWorldPosition(new THREE.Vector3());
        scene.burst(wp.x, wp.y + 0.24, wp.z, top.colors[0], 8, 0.75);
        const sq = isCalm() ? 0.03 : 0.055;
        scene.cookieGrp.scale.set(1 + sq, 1 - sq, 1 + sq);
        tween(0.18, (k) => {
          const s = 1 + (1 - k) * sq;
          scene.cookieGrp.scale.set(s, 1 / s, s);
        });
      }
      hintEl.classList.remove("show");
      hintEl.style.visibility = "";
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
      scene.swirlMesh.rotation.y = 0;
      scene.cookieGrp.visible = true;
      if (E.reduceMotion) {
        scene.cookieGrp.scale.setScalar(1);
      } else {
        // silky slide-spring onto the display plate from the warm baking tray
        const slideMul = isCalm() ? 0.5 : 1;
        scene.cookieGrp.position.set(-0.78 * slideMul, 0.24 * slideMul, 0.1 * slideMul);
        scene.cookieGrp.scale.setScalar(0.32);
        tween(0.42, (k) => {
          const e = easeOutBack(k);
          const settle = 1 - Math.min(1, e);
          scene.cookieGrp.position.set(-0.78 * slideMul * settle, 0.046 + 0.2 * slideMul * Math.sin(k * Math.PI), 0.1 * slideMul * settle);
          scene.cookieGrp.rotation.z = 0.14 * slideMul * (1 - k) * Math.sin(k * Math.PI * 2);
          scene.cookieGrp.scale.setScalar(Math.max(0.01, 0.32 + 0.68 * e));
        });
      }
      syncHook();
    }

    /* ---------- Cookie Frosting Bar UI ---------- */
    function renderBar() {
      const order = ORDERS[roundIdx] || ORDERS[0];
      const streakBadge = streak >= 2
        ? `<span class="bk-streak">${streak >= 3 ? "🔥" : "⭐"} ${streak}x Streak</span>`
        : "";
      const pop = lastPop;
      lastPop = null;
      const shapeBtns = SHAPES.map((s) => `
        <button type="button" class="bk-shape${pop && pop.kind === "shape" && pop.id === s.id ? " bk-just-popped" : ""}" data-shape="${s.id}" aria-pressed="${curShape === s.id}" aria-label="${U.esc(s.label)} shape">
          <span aria-hidden="true">${s.icon}</span><span>${U.esc(s.label)}</span>
        </button>`).join("");

      const frostBtns = FROSTINGS.map((f) => `
        <button type="button" class="bk-frost${!curFrosting ? " pulse" : ""}${pop && pop.kind === "frost" && pop.id === f.id ? " bk-just-popped" : ""}" data-frost="${f.id}"
          aria-pressed="${curFrosting === f.id}" aria-label="${U.esc(f.name)} frosting" title="${U.esc(f.name)}"
          style="background:${f.css};border-color:${f.id === "vanilla" ? "#8a5a32" : "#1d2b4f"}"></button>`).join("");

      const topBtns = TOPPINGS.filter((t) => premium || t.id === BASIC_TOPPING).map((t) => {
        const n = toppingList[t.id].length;
        return `<button type="button" class="bk-top${pop && pop.kind === "top" && pop.id === t.id ? " bk-just-popped" : ""}" data-top="${t.id}" aria-pressed="${activeToppingBrush === t.id}" aria-label="Add ${U.esc(t.label)}">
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
            <button type="button" class="btn green bk-box-btn${curFrosting ? " bk-ready" : ""}" data-act="box">Box It! ✨</button>
          </div>
        </div>
        <div class="bk-groups">
          <div class="bk-grp"><div class="bk-lbl"><span>Cookie Shape</span></div><div class="bk-row">${shapeBtns}</div></div>
          <div class="bk-grp"><div class="bk-lbl"><span>Frosting</span><span>${U.esc(curFrosting ? (FROSTINGS.find((f) => f.id === curFrosting) || {}).name : "Pick flavor")}</span></div><div class="bk-row bk-frosts">${frostBtns}</div></div>
          <div class="bk-grp"><div class="bk-lbl"><span>${premium ? "3D Toppings" : "Topping"}</span><span>Tap plate too!</span></div><div class="bk-row">${topBtns}</div></div>
        </div>`;
      if (at) barEl.querySelector(".bk-groups").scrollTop = at;
      barDirty = true;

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
    const hudEl = document.getElementById("hud");
    let lastHintX = -1, lastHintY = -1;
    ctx.every((dt, t) => {
      for (let i = tweens.length - 1; i >= 0; i--) {
        const w = tweens[i];
        w.t += dt;
        const k = Math.min(1, w.t / w.dur);
        w.fn(k);
        if (k >= 1) { tweens.splice(i, 1); w.res(); }
      }
      scene.stepParticles(dt, t);
      scene.stepTraySlide(dt);
      const calm = isCalm();
      const reduce = !!E.reduceMotion;
      const lite = !!E.lite;
      syncLayerModes();
      if (ovenFlare > 0) ovenFlare = Math.max(0, ovenFlare - dt * (calm ? 1.0 : 1.3));
      if (bakerBounce > 0) bakerBounce = Math.max(0, bakerBounce - dt * 3.4);
      const lu = scene.lightUniforms;
      lu.uTime.value = t;
      lu.uFlare.value = ovenFlare;
      lu.uCalm.value = calm ? 1 : 0;
      lu.uReduce.value = reduce ? 1 : 0;
      scene.ovenGlowMat.uniforms.uLite.value = lite ? 1 : 0;
      const flareScale = reduce ? 1 : (1 + 0.055 * Math.sin(t * (calm ? 4.5 : 8.2)) + ovenFlare * (calm ? 0.16 : 0.3));
      scene.ovenGlow.scale.setScalar(flareScale);

      if (phase === "showcase" && !reduce) {
        showcaseSparkleT -= dt;
        if (showcaseSparkleT <= 0) {
          showcaseSparkleT = calm ? 2.6 : 1.35;
          scene.burst(BOX_POS[0], BOX_POS[1] + 0.72, BOX_POS[2], 0xffd34a, calm ? 8 : 14, calm ? 0.9 : 1.25);
        }
      }

      if (short !== isShort()) { short = !short; barDirty = true; ctx.camera(CAM_POS, short ? CAM_LOOK_SHORT : CAM_LOOK, true); }   // the phone was turned
      if (phase === "decorate" && hintEl.classList.contains("show")) {
        if (barDirty) { lastBarH = barEl.offsetHeight || lastBarH; barDirty = false; }
        hintV.set(PLATE_POS[0], PLATE_POS[1] + 0.78, PLATE_POS[2]);
        E.toScreen(hintV, hintSp);
        const hx = Math.round(hintSp.x);
        const baseMinY = window.innerWidth <= 520 ? 96 : (window.innerHeight <= 480 ? 98 : 64);
        let hudBottom = 0;
        if (hudEl && !hudEl.hidden) {
          const chips = hudEl.querySelectorAll(".chip");
          for (let i = 0; i < chips.length; i++) {
            const cr = chips[i].getBoundingClientRect();
            if (cr.width > 0 && cr.height > 0 && cr.bottom > hudBottom) hudBottom = cr.bottom;
          }
        }
        const halfHintH = Math.ceil((hintEl.offsetHeight || 40) * 0.5);
        const minY = Math.max(baseMinY, hudBottom > 0 ? Math.ceil(hudBottom + halfHintH + 16) : 0);   // clear wrapped HUD chips + 8px bkBob + padding
        const liveBarH = barEl.offsetHeight || lastBarH;
        const barTop = barEl.classList.contains("open")
          ? Math.min(barEl.getBoundingClientRect().top, window.innerHeight - liveBarH - 16)
          : (window.innerHeight - liveBarH - 16);
        const maxY = Math.floor(barTop - halfHintH - 10);   // clear open tray bar even after viewport resize
        const noRoom = minY > maxY;
        hintEl.style.visibility = noRoom ? "hidden" : "";
        const hy = noRoom ? minY : Math.max(minY, Math.min(Math.round(hintSp.y), maxY));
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
      hintEl.style.visibility = "";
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
      bakerBounce = Math.max(bakerBounce, 0.9);
      sfx("pour");
      scene.burst(OVEN_POS[0] + 0.2, OVEN_POS[1] + 0.45, OVEN_POS[2] + 0.7, ok ? 0xffd34a : 0xfff0d4, 14, 1.0);
      scene.spawnWisp(OVEN_POS[0] + 0.1, OVEN_POS[1] + 0.65, OVEN_POS[2] + 0.72, 1.25);
      scene.trayCookies.visible = true;
      scene.trayCookies.count = roundIdx + 1;
      scene.slideInTrayCookie(roundIdx);
      scene.burst(TRAY_POS[0], TRAY_POS[1] + 0.15, TRAY_POS[2], 0xfff5e4, 8, 0.8);
      scene.spawnWisp(TRAY_POS[0], TRAY_POS[1] + 0.18, TRAY_POS[2], 1.0);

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
      hintEl.style.visibility = "";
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

      // Close ribbon lid with joyful bounce + golden sparkle celebration
      await tween(0.24, (k) => { scene.lidPivot.rotation.x = -1.65 * (1 - easeInOut(k)); });
      if (!ctx.alive) return;
      sfx("jingle");
      sfx("sparkle");
      ovenFlare = Math.max(ovenFlare, 0.42);
      bakerBounce = 1.0;
      scene.burst(BOX_POS[0], BOX_POS[1] + 0.55, BOX_POS[2], 0xffcf4a, 18, 1.18);
      scene.burst(BOX_POS[0], BOX_POS[1] + 0.68, BOX_POS[2], 0xfff2b2, 12, 0.92);
      if (premium) {
        scene.burst(BOX_POS[0], BOX_POS[1] + 0.62, BOX_POS[2], 0xffb69e, 10, 1.05);
        showCelebrate(streak >= 3 ? `✨ ${streak}x Golden Streak!` : "✨ Order Complete!");
      } else {
        showCelebrate("🎁 Cookie Boxed!");
      }
      tween(0.2, (k) => {
        const s = E.reduceMotion ? 1 : (1 + Math.sin(k * Math.PI) * 0.12);
        scene.giftGrp.scale.set(s, 1 / s, s);
      });

      if (premium) {
        kid.react("cheer");
        if (scene.kitPet) scene.kitPet.celebrate("right_answer");
        sfx("cheer");
        if (A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) A.playVoiceClip("npc:bakery_yum_" + U.randi(0, 3), "narrator", "");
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
    showcaseSparkleT = isCalm() ? 2.6 : 1.35;
    syncHook();
    scene.giftGrp.visible = true;
    scene.giftGrp.scale.setScalar(1);
    scene.lidPivot.rotation.x = -1.35;
    kid.react("cheer", { hold: true });
    if (scene.kitPet) scene.kitPet.celebrate("streak");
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
      return `<div class="bk-sc-slot" style="--i:${idx}">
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
