/* Mini-game: Snowman Workshop.  Spec: DESIGN.md, "Game 2: Snowman Workshop" (+ DESIGN_v2 "Game 2").
   Question pattern: UNLOCKS. 2 free decoration picks + 1 per right answer in one question break.
   Flow: optional Workshop Theme Request -> roll snowballs (drag; they grow, spin and leave a track)
   -> stack 2-5 on the stand (a dotted ring shows the size that fits; Squish / Take one off) -> "Ready to decorate" -> question break -> decorate from the tray
   -> photo moment -> results.
   Coins (SD.Games.REWARDS): right answers pay at once; a matched theme and using every pick are pickups (paid at the end, never announced as
   coins: what they pay depends on the whole round).
   Stars come from right answers, like in every game.
   Test hook (harmless): set window.SD_SNOWMAN_TEST = {} before starting; it gets .phase, .ball(), .stand(), .at(x,z), .grow(r), .info(). */
(function (SD) {
  "use strict";
  /** Example snowman from a list of ball sizes (kept for other code that wants a quick snowman). */
  function snowman(ctx, radii) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group(), ball = E.geo("sm.ball", () => new THREE.SphereGeometry(1, 18, 14));
    let y = 0;
    radii.forEach((r, i) => { y += r * (i ? 0.85 : 1); const b = E.mesh(ball, E.mat(0xf8fbff), 0, y, 0); b.scale.setScalar(r); g.add(b); y += r * 0.85; });
    return g;
  }

  /* ---------- layout ---------- */
  const STAND = { x: 4.6, z: -1.3 }, STAND_R = 1.5, STAND_TOP = 0.36, ZONE = STAND_R + 0.75;
  const FIELD = { x0: -10.5, x1: 9.5, z0: -6.0, z1: 5.6 };
  const TRACK = { x0: -12.5, z0: -7.8, w: 24.5, d: 15.6 };
  const R0 = 0.45, RMAX = 1.25, MIN_STACK = 0.55, BOTTOM_MIN = 0.75, GROW = 0.024, SPEED = 6.5, MAX_BALLS = 5, QCOUNT = 4;
  const WORKBENCH = { x: 1.35, z: -3.55, ry: 0.22 }, CRATE = { x: -1.05, z: -2.75, ry: -0.35 };
  const PILE = { x: -4.7, z: -2.0, ry: 0.55 }, SLED = { x: -5.9, z: 1.2, ry: 0.75 };
  const PROPS = [[WORKBENCH.x, WORKBENCH.z, 1.55], [CRATE.x, CRATE.z, 1.1], [PILE.x, PILE.z, 1.15], [SLED.x, SLED.z, 1.0]];
  const SPAWNS = [[-1.35, 1.85], [-3.0, 0.65], [0.25, 2.35], [-2.7, 2.55], [1.35, 0.95]];
  const REF_HEAD = 0.66, REF_BODY = 0.9;   // ball sizes of a typical 3-ball snowman: decorations never get smaller than 0.75x of that
  const featK = (r, ref) => Math.max(1, 0.75 * ref / r);
  /* Which sizes can go on top of `below` (null = the stand). Every limit is a share of the ball underneath, so a
     squished ball (0.8x) always fits and no stack can reach a state with no legal next ball. */
  const minFit = (below) => (below ? Math.min(MIN_STACK, below.r * 0.72) : BOTTOM_MIN);
  const maxFit = (below) => (below ? below.r * 0.96 : RMAX);
  const fitOf = (r, below) => (r < minFit(below) ? -1 : r > maxFit(below) ? 1 : 0);   // -1 too small, 0 fits, 1 too big
  const goalR = (below) => (below ? below.r * 0.8 : BOTTOM_MIN);                       // the size the dotted ring shows

  /* ---------- optional workshop theme requests (at most 2 items so any round can finish it) ---------- */
  const THEMES = [
    { id: "royal", icon: "👑", name: "Royal Frosty", reqLabel: "Crown", req: [{ k: "hat", s: "crown", label: "Crown" }] },
    { id: "cozy", icon: "🧣", name: "Cozy Snowman", reqLabel: "Beanie + Scarf", req: [{ k: "hat", s: "beanie", label: "Beanie" }, { k: "scarf", s: "*", label: "Any Scarf" }] },
    { id: "classic", icon: "🎩", name: "Classic Frosty", reqLabel: "Top Hat + Carrot", req: [{ k: "hat", s: "top", label: "Top hat" }, { k: "nose", s: "carrot", label: "Carrot nose" }] },
    { id: "silly", icon: "🌈", name: "Silly Buddy", reqLabel: "Rainbow Buttons + Earmuffs", req: [{ k: "buttons", s: "rainbow", label: "Rainbow buttons" }, { k: "muffs", s: "pink", label: "Earmuffs" }] },
    { id: "starry", icon: "⭐", name: "Starry Frosty", reqLabel: "Star Buttons + Scarf", req: [{ k: "buttons", s: "star", label: "Star buttons" }, { k: "scarf", s: "*", label: "Any Scarf" }] }
  ];
  let lastThemeId = null;

  /* ---------- tray ---------- */
  const svg = (inner, vb) => `<svg viewBox="${vb || "0 0 48 48"}" aria-hidden="true">${inner}</svg>`;
  const ICON = {
    eyes: svg('<circle cx="15" cy="24" r="8" fill="#232838"/><circle cx="33" cy="24" r="8" fill="#232838"/><circle cx="17.5" cy="21" r="2.6" fill="#fff"/><circle cx="35.5" cy="21" r="2.6" fill="#fff"/>'),
    mouth: svg([[8, 20], [14, 27], [21, 31], [28, 31], [35, 27], [41, 20]].map(([x, y]) => `<circle cx="${x - 0.5}" cy="${y}" r="3.6" fill="#232838"/>`).join("")),
    btnCoal: svg('<circle cx="24" cy="10" r="5.5" fill="#232838"/><circle cx="24" cy="24" r="5.5" fill="#232838"/><circle cx="24" cy="38" r="5.5" fill="#232838"/>'),
    btnRainbow: svg('<circle cx="24" cy="10" r="5.5" fill="#d93a48"/><circle cx="24" cy="24" r="5.5" fill="#ffcf4a"/><circle cx="24" cy="38" r="5.5" fill="#3f8fe0"/>'),
    btnStar: svg('<path d="M24 3l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L24 31.7l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="#ffc83a" stroke="#b47a10" stroke-width="2.5" stroke-linejoin="round"/>'),
    sticks: svg('<path d="M6 40L40 10M30 19l2-11M33 16l9 1M18 30l-7-6" stroke="#7a4a2e" stroke-width="4.5" stroke-linecap="round" fill="none"/>'),
    beanie: svg('<path d="M8 33C8 19 15 11 24 11s16 8 16 22z" fill="#2bb3a3"/><path d="M11 22h26M9 28h30" stroke="#fff" stroke-width="3.5"/><rect x="6" y="31" width="36" height="9" rx="4.5" fill="#1f8f83"/><circle cx="24" cy="9" r="6" fill="#fff" stroke="#d6e4f2" stroke-width="2"/>'),
    muffs: svg('<path d="M10 28C10 12 38 12 38 28" stroke="#6b7a99" stroke-width="4.5" fill="none"/><ellipse cx="10" cy="30" rx="7" ry="9" fill="#ff8fb8"/><ellipse cx="38" cy="30" rx="7" ry="9" fill="#ff8fb8"/><ellipse cx="8" cy="27" rx="2.5" ry="3.5" fill="#ffd0e2"/><ellipse cx="36" cy="27" rx="2.5" ry="3.5" fill="#ffd0e2"/>'),
    scarf: (c, c2) => svg(`<path d="M8 16c8 6 24 6 32 0v8c-8 6-24 6-32 0z" fill="${c}"/><path d="M28 22h9l-3 20h-9z" fill="${c}"/><path d="M14 18.6v8M22 20v8M30 19.6v8M26 30h9.5M25.4 35h9.6" stroke="${c2}" stroke-width="3"/>`)
  };
  const emo = (e) => `<span class="ic">${e}</span>`;
  const SCARF = { red: [0xd93a48, "#d93a48"], blue: [0x3f8fe0, "#3f8fe0"], green: [0x2f9a5f, "#2f9a5f"] };
  const CATS = [
    { k: "eyes", label: "Eyes", opts: [{ s: "coal", name: "Coal eyes", icon: ICON.eyes }] },
    { k: "nose", label: "Nose", opts: [{ s: "carrot", name: "Carrot nose", icon: emo("🥕") }] },
    { k: "mouth", label: "Mouth", opts: [{ s: "smile", name: "Coal smile", icon: ICON.mouth }] },
    { k: "buttons", label: "Buttons", opts: [{ s: "coal", name: "Coal buttons", icon: ICON.btnCoal }, { s: "rainbow", name: "Rainbow buttons", icon: ICON.btnRainbow }, { s: "star", name: "Gold star buttons", icon: ICON.btnStar }] },
    { k: "arms", label: "Arms", opts: [{ s: "sticks", name: "Stick arms", icon: ICON.sticks }] },
    { k: "hat", label: "Hat", opts: [{ s: "top", name: "Top hat", icon: emo("🎩") }, { s: "beanie", name: "Beanie", icon: ICON.beanie }, { s: "crown", name: "Crown", icon: emo("👑") }] },
    { k: "scarf", label: "Scarf", opts: [{ s: "red", name: "Red scarf", icon: ICON.scarf("#d93a48", "#fff") }, { s: "blue", name: "Blue scarf", icon: ICON.scarf("#3f8fe0", "#fff") }, { s: "green", name: "Green scarf", icon: ICON.scarf("#2f9a5f", "#ffe7a3") }] },
    { k: "muffs", label: "Earmuffs", opts: [{ s: "pink", name: "Earmuffs", icon: ICON.muffs }] }
  ];
  const NAMES = {
    crown: ["King Frosty", "Queen Flurry", "Princess Sparkle", "Prince Snowflake"],
    top: ["Mr. Frosty", "Sir Snowball", "Professor Chill", "Lord Flurry"],
    beanie: ["Frosty Jr.", "Captain Chill", "Snowy McFlake", "Little Flurry"],
    none: ["Mr. Frosty", "Snowy", "Chilly Willy", "Flurry the Snowman"]
  };

  const CSS = `
#smLayer{position:fixed;inset:0;pointer-events:none;z-index:23}
body:has(#smLayer) .actions{width:max-content;max-width:calc(100vw - 32px)}   /* keeps Stack, Take one off and Ready on one row */
#smLayer .sm-hint{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:2px;transform:translate(-50%,8%);opacity:0;transition:opacity .25s;font-size:58px;filter:drop-shadow(0 4px 0 rgba(29,43,79,.3))}
#smLayer .sm-hint.show{opacity:1}
#smLayer .sm-hint span{display:block;animation:smPoke 1.1s ease-in-out infinite}
#smLayer .sm-hint b{font-family:var(--display,sans-serif);font-size:clamp(20px,1.6vw,26px);background:var(--sun,#ffcf4a);border:4px solid var(--ink,#1d2b4f);border-radius:999px;padding:4px 18px;box-shadow:0 4px 0 var(--ink,#1d2b4f);white-space:nowrap}
#smLayer .sm-tray{position:absolute;left:16px;top:calc(env(safe-area-inset-top,0px) + 96px);max-height:calc(100% - env(safe-area-inset-top,0px) - 112px);overflow:hidden;width:clamp(330px,30vw,470px);pointer-events:auto;display:flex;flex-direction:column;gap:8px;padding:12px 12px 14px;background:var(--paper,#fff);border:4px solid var(--ink,#1d2b4f);border-radius:28px;box-shadow:0 6px 0 var(--ink,#1d2b4f),var(--soft),var(--hi);transform:translateX(-120%);transition:transform .5s cubic-bezier(.3,1.35,.5,1)}
#smLayer .sm-tray.open{transform:none}
#smLayer .sm-picks{display:flex;align-items:center;gap:10px;padding:5px 12px 5px 6px;border-radius:999px;background:#fff6d2;border:3px solid var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(20px,1.5vw,28px);line-height:1.1;flex:none}
#smLayer .sm-picks .n{min-width:1.55em;height:1.55em;padding:0 .3em;border-radius:999px;background:var(--sun,#ffcf4a);color:var(--ink,#1d2b4f);border:3px solid var(--ink,#1d2b4f);display:grid;place-items:center;font-size:1.05em;box-shadow:0 3px 0 var(--ink,#1d2b4f)}
#smLayer .sm-picks .t{white-space:nowrap}
#smLayer .sm-picks .dots{margin-left:auto;letter-spacing:1px;color:#f0b414;font-size:18px;line-height:1;white-space:nowrap;-webkit-text-stroke:1px #a8740c}
#smLayer .sm-picks .dots i{font-style:normal;color:#d5e0ee;-webkit-text-stroke:1px #aebdd2}
#smLayer .sm-picks.bump{animation:smBump .35s ease-out}
#smLayer .sm-tip.note{color:#b8202f;animation:smBump .35s ease-out}
#smLayer .sm-tip{font-size:clamp(15px,1.05vw,18px);font-weight:700;color:var(--ink-2,#4a5b85);text-align:center;flex:none;margin:-2px 0 -1px}
#smLayer .sm-theme{position:absolute;left:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 18px);max-width:min(295px,28vw);display:flex;align-items:center;gap:10px;padding:8px 14px 8px 10px;background:linear-gradient(180deg,#fffef6 0%,#fff3cc 100%);border:4px solid var(--ink,#1d2b4f);border-radius:20px;box-shadow:0 5px 0 var(--ink,#1d2b4f),var(--soft),var(--hi);opacity:0;transform:translateY(14px);transition:opacity .3s,transform .35s cubic-bezier(.2,1.4,.4,1)}
#smLayer .sm-theme.show{opacity:1;transform:none}
#smLayer .sm-theme .th-ic{flex:none;width:44px;height:44px;border-radius:14px;background:#fff;border:3px solid var(--ink,#1d2b4f);display:grid;place-items:center;font-size:26px;box-shadow:0 2px 0 rgba(29,43,79,.2)}
#smLayer .sm-theme .th-txt{min-width:0;display:flex;flex-direction:column;gap:2px}
#smLayer .sm-theme .th-k{font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#8a5d10;line-height:1}
#smLayer .sm-theme .th-name{font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(16px,1.25vw,20px);color:var(--ink,#1d2b4f);line-height:1.1}
#smLayer .sm-theme .th-sub{font-size:clamp(13px,.95vw,15px);font-weight:700;color:var(--ink-2,#4a5b85);line-height:1.15}
#smLayer .sm-theme .th-tag{display:inline-block;margin-left:4px;padding:1px 7px;border-radius:999px;background:var(--sun,#ffcf4a);border:2px solid var(--ink,#1d2b4f);color:var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:12px;vertical-align:1px}
#smLayer .sm-req{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:6px 10px;border-radius:16px;background:linear-gradient(180deg,#fffdf0,#fff0c2);border:3px solid var(--ink,#1d2b4f);box-shadow:0 3px 0 rgba(29,43,79,.16);flex:none}
#smLayer .sm-req.done{background:linear-gradient(180deg,#e9fbf0,#c6f2d8);border-color:#217a49}
#smLayer .sm-req-h{display:flex;align-items:center;gap:6px;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.05vw,17px);line-height:1.1;color:var(--ink,#1d2b4f)}
#smLayer .sm-req-pills{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
#smLayer .sm-req-p{padding:2px 8px;border-radius:999px;background:#fff;border:2px solid var(--ink,#1d2b4f);font-size:clamp(12px,.9vw,14px);font-weight:700;color:var(--ink,#1d2b4f);line-height:1.2}
#smLayer .sm-req-p.ok{background:#2f9a5f;border-color:#1c663e;color:#fff}
#smLayer .sm-req-b{padding:2px 8px;border-radius:999px;background:var(--sun,#ffcf4a);border:2px solid var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(12px,.9vw,14px);color:var(--ink,#1d2b4f);white-space:nowrap}
#smLayer .sm-req.done .sm-req-b{background:#2f9a5f;border-color:#1c663e;color:#fff}
#smLayer .sm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-height:0;overflow-y:auto;padding:4px 2px 2px}
#smLayer .sm-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;align-content:start;padding:6px 8px 9px;border-radius:18px;background:#edf4fd;min-width:0}
#smLayer .sm-lbl{grid-column:1/-1;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(18px,1.3vw,24px);line-height:1.05;white-space:nowrap;padding-left:4px}
#smLayer .sm-row.one .sm-opt{grid-column:1/-1}
#smLayer .sm-opt{width:100%;height:clamp(46px,min(6.4vh,4.1vw),74px);padding:0;border:4px solid var(--ink,#1d2b4f);border-radius:16px;background:#fff;box-shadow:0 4px 0 var(--ink,#1d2b4f),var(--hi);display:grid;place-items:center;position:relative;transition:transform .12s}
#smLayer .sm-opt:active{transform:translateY(3px)}
#smLayer .sm-opt svg{width:clamp(30px,min(3vw,5.4vh),52px);height:clamp(30px,min(3vw,5.4vh),52px)}
#smLayer .sm-opt .ic{font-size:clamp(24px,min(2.3vw,4.2vh),40px);line-height:1}
#smLayer .sm-opt.req:not(.on){border-color:#c98a10;background:#fffbe8;box-shadow:0 4px 0 #c98a10,var(--hi)}
#smLayer .sm-opt.req:not(.on)::after{content:"★";position:absolute;right:-8px;top:-8px;width:24px;height:24px;border-radius:50%;background:var(--sun,#ffcf4a);color:var(--ink,#1d2b4f);font:900 13px/18px sans-serif;text-align:center;border:3px solid var(--ink,#1d2b4f);box-shadow:0 2px 0 rgba(29,43,79,.3)}
#smLayer .sm-opt.on{background:#d3f2df;border-color:#217a49;box-shadow:0 4px 0 #217a49,var(--hi)}
#smLayer .sm-opt.on::after{content:"✓";position:absolute;right:-9px;top:-9px;width:26px;height:26px;border-radius:50%;background:#2f9a5f;color:#fff;font:900 15px/20px sans-serif;text-align:center;border:3px solid #fff;box-shadow:0 2px 0 rgba(29,43,79,.35)}
#smLayer .sm-row.locked .sm-opt{opacity:.38;filter:saturate(.4)}
#smLayer .sm-opt.shake{animation:smShake .4s}
#smLayer .sm-opt.pop{animation:smOptPop .34s cubic-bezier(.25,1.6,.4,1)}
#smLayer .sm-flash{position:absolute;inset:0;background:#fff;opacity:0}
#smLayer .sm-flash.go{animation:smFlash .8s ease-out}
#smLayer .sm-photo{position:absolute;inset:0;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(18px,3vh,34px);background:radial-gradient(circle at 50% 45%,rgba(255,236,160,.28),rgba(29,43,79,.5) 75%);opacity:0;transition:opacity .35s}
#smLayer .sm-photo.show{opacity:1}
#smLayer .sm-pol{position:relative;text-align:center;background:#fffdf7;padding:16px 16px 0;border-radius:6px;box-shadow:0 18px 40px rgba(20,30,62,.45);transform:rotate(-3deg) scale(.5);transition:transform .7s cubic-bezier(.3,1.5,.5,1)}
#smLayer .sm-photo.show .sm-pol{transform:rotate(-3deg) scale(1)}
#smLayer .sm-pol::before{content:"";position:absolute;left:50%;top:-16px;width:130px;height:34px;transform:translateX(-50%) rotate(3deg);background:rgba(255,231,140,.85);box-shadow:0 2px 4px rgba(0,0,0,.15)}
#smLayer .sm-pol img{display:block;width:min(48vh,440px);height:min(48vh,440px);object-fit:cover;background:#cfe4fb}
#smLayer .sm-cap{font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(30px,3.1vw,50px);text-align:center;padding:8px 0 0;color:var(--ink,#1d2b4f);line-height:1.1}
#smLayer .sm-by{text-align:center;font-weight:700;color:var(--ink-2,#4a5b85);padding:4px 0 14px;font-size:clamp(15px,1.25vw,20px)}
#smLayer .sm-bonus{margin:-4px auto 14px;display:inline-block;padding:4px 14px;border-radius:999px;background:linear-gradient(180deg,#ffe588,#ffcf4a);border:3px solid var(--ink,#1d2b4f);box-shadow:0 3px 0 var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(14px,1.2vw,18px);color:var(--ink,#1d2b4f);animation:smBump .45s ease-out}
@media (max-width: 1500px), (max-aspect-ratio: 23/20){#smLayer .sm-theme{bottom:calc(env(safe-area-inset-bottom,0px) + 98px);max-width:min(300px,82vw)}}
@keyframes smPoke{0%,100%{transform:translateY(0)}50%{transform:translateY(14px)}}
@keyframes smBump{0%{transform:scale(1.12)}100%{transform:scale(1)}}
@keyframes smShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
@keyframes smOptPop{0%{transform:scale(.88)}55%{transform:scale(1.09)}100%{transform:scale(1)}}
@keyframes smFlash{0%{opacity:0}6%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion: reduce){#smLayer .sm-hint span,#smLayer .sm-picks.bump,#smLayer .sm-opt.shake,#smLayer .sm-opt.pop,#smLayer .sm-bonus{animation:none}#smLayer .sm-tray,#smLayer .sm-pol,#smLayer .sm-theme{transition:none}}
`;
  function injectCss() {
    if (document.getElementById("smCss")) return;
    const s = document.createElement("style"); s.id = "smCss"; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ---------- geometry ---------- */
  function geoKit(THREE, E, U) {
    const ball = (r, w, h) => new THREE.SphereGeometry(r, w || 10, h || 8);
    const cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 12);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 10);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const m4 = () => new THREE.Matrix4(), mx = new THREE.Matrix4();
    /** Matrix that puts local +z along the outward normal of a ball at (az, el), at distance out*r from center c. */
    function orient(c, r, az, el, out, s) {
      const ce = Math.cos(el), m = m4().makeRotationY(az).multiply(mx.makeRotationX(-el));
      if (s) m.scale(s.isVector3 ? s : new THREE.Vector3(s[0], s[1], s[2]));
      m.setPosition(Math.sin(az) * ce * r * out, c + Math.sin(el) * r * out, Math.cos(az) * ce * r * out);
      return m;
    }
    const COAL = 0x262b3b, COAL2 = 0x4a5268;
    const coal = (r) => ({ g: ball(r, 8, 6), c: COAL, c2: COAL2 });
    const G = {
      /** Lumpy snowball: patchy vertex colors so you can see it roll. */
      ball: () => E.geo("smw.ball", () => {
        const g = new THREE.SphereGeometry(1, 22, 16), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.028 * Math.sin(x * 6.3 + z * 2.9) * Math.sin(y * 5.1 + 1.3) + 0.018 * Math.sin(z * 8.7 - x * 3.1 + y * 2.2);
          p.setXYZ(i, x * k, y * k, z * k);
        }
        g.computeVertexNormals();
        const blue = new THREE.Color(0xd0e1f6);
        return E.merge([{ g, c: 0xf4f8fe, f(c, x, y, z) { const n = Math.sin(x * 4.6 + y * 1.9) * Math.sin(y * 4.1 - z * 3.3) * Math.sin(z * 5.2 + x * 1.7); c.lerp(blue, U.clamp((n - 0.05) * 4, 0, 0.85)); } }]);
      }),
      stand: () => E.geo("smw.stand", () => {
        const P = [{ g: cyl(STAND_R + 0.12, STAND_R + 0.2, 0.18, 28), c: 0x5f3d24, c2: 0x7d5230, p: [0, 0.09, 0] },
          { g: cyl(STAND_R, STAND_R + 0.05, 0.18, 28), c: 0x9a6a3e, c2: 0xc08a52, p: [0, 0.27, 0], f(c, x) { if (Math.abs(((x + 3) * 2.2) % 1) < 0.08) c.multiplyScalar(0.78); } }];
        for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, rr = STAND_R + 0.12; P.push({ g: new THREE.SphereGeometry(0.34, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc8dbf2, c2: 0xf4f8fe, p: [Math.sin(a) * rr, 0, Math.cos(a) * rr], s: [1.3, 0.5, 1] }); }
        return E.merge(P, { groundAo: true });
      }),
      bench: () => E.geo("smw.bench", () => {
        const P = [{ g: box(3.0, 0.16, 1.3), c: 0x9a6a3e, c2: 0xc08a52, p: [0, 1.0, 0] }, { g: box(2.7, 0.1, 0.12), c: 0x7d5230, p: [0, 0.3, 0.45] },
          { g: box(2.8, 0.14, 0.1), c: 0x8d5c36, c2: 0xb07c4b, p: [0, 1.48, -0.58] }];
        [[-1.35, -0.5], [1.35, -0.5], [-1.35, 0.5], [1.35, 0.5]].forEach(([x, z], idx) => P.push({ g: box(0.14, idx < 2 ? 1.56 : 1.0, 0.14), c: 0x5f3d24, c2: 0x8d5c36, p: [x, idx < 2 ? 0.78 : 0.5, z] }));
        P.push({ g: box(3.0, 0.08, 0.3), c: 0xd6e6f8, c2: 0xf4f8fe, p: [0, 1.12, -0.52] });
        P.push({ g: box(2.84, 0.07, 0.14), c: 0xd6e6f8, c2: 0xf4f8fe, p: [0, 1.58, -0.58] });
        // coal pile, carrots, top hat, folded scarf, sticks
        for (let i = 0; i < 9; i++) P.push(Object.assign(coal(0.09), { p: [-1.05 + (i % 3) * 0.16 + (i > 5 ? 0.08 : 0), 1.14 + (i > 5 ? 0.12 : 0), -0.1 + Math.floor(i / 3) * 0.12 - (i > 5 ? 0.24 : 0)] }));
        [[-0.45, 0.25, 0.4], [-0.32, 0.1, 0.1]].forEach(([x, z, r]) => P.push({ g: cone(0.08, 0.5, 8), c: 0xff7a2a, c2: 0xffa14d, p: [x, 1.16, z], r: [Math.PI / 2, r, 0] }));
        P.push({ g: cyl(0.42, 0.42, 0.05, 16), c: 0x262b3b, p: [0.35, 1.11, -0.15] }, { g: cyl(0.27, 0.29, 0.44, 16), c: 0x262b3b, c2: 0x3a4157, p: [0.35, 1.35, -0.15] }, { g: cyl(0.295, 0.295, 0.09, 16), c: 0xd93a48, p: [0.35, 1.18, -0.15] });
        P.push({ g: box(0.6, 0.14, 0.45), c: 0x3f8fe0, p: [1.0, 1.15, 0.2], f(c, x) { if (Math.abs(x) % 0.2 < 0.05) c.setRGB(1, 1, 1); } });
        P.push({ g: cyl(0.025, 0.035, 1.0, 5), c: 0x6b4426, p: [0.55, 1.12, 0.45], r: [0, 0, Math.PI / 2 - 0.1] }, { g: cyl(0.025, 0.035, 0.9, 5), c: 0x7a4a2e, p: [0.6, 1.15, 0.38], r: [0.1, 0.3, Math.PI / 2] });
        return E.merge(P, { groundAo: true });
      }),
      /** Cozy wooden supply crate + open toolbox with carrots, beanie, folded scarf & coal bucket (1 draw call). */
      crate: () => E.geo("smw.crate", () => {
        const P = [{ g: box(1.26, 0.08, 0.86), c: 0x6b4326, c2: 0x8a5834, p: [0, 0.04, 0] },
          { g: box(1.3, 0.06, 0.52), c: 0x7a4c2b, c2: 0xa67142, p: [0, 0.67, -0.17] },
          { g: box(1.24, 0.06, 0.38), c: 0xd3e3f6, c2: 0xf4f8fe, p: [0, 0.72, -0.22] }];
        [[-0.58, -0.38], [0.58, -0.38], [-0.58, 0.38], [0.58, 0.38]].forEach(([x, z]) => P.push({ g: box(0.11, 0.66, 0.11), c: 0x5c3920, c2: 0x7d4e2d, p: [x, 0.33, z] }));
        [0.2, 0.46].forEach((y) => {
          [-0.41, 0.41].forEach((z) => P.push({ g: box(1.22, 0.2, 0.05), c: 0x8d5c36, c2: 0xb57f4b, p: [0, y, z] }));
          [-0.61, 0.61].forEach((x) => P.push({ g: box(0.05, 0.2, 0.8), c: 0x7a4c2b, c2: 0xa36e3f, p: [x, y, 0] }));
        });
        // open red toolbox on the crate with carrots & sticks peeking out
        P.push({ g: box(0.56, 0.18, 0.34), c: 0xb5323e, c2: 0xd94552, p: [-0.22, 0.74, 0.12], r: [0, 0.22, 0] },
          { g: box(0.05, 0.22, 0.05), c: 0x7d5230, p: [-0.46, 0.83, 0.17], r: [0, 0.22, 0] },
          { g: box(0.05, 0.22, 0.05), c: 0x7d5230, p: [0.02, 0.83, 0.07], r: [0, 0.22, 0] },
          { g: cyl(0.024, 0.024, 0.54, 6), c: 0xa67142, p: [-0.22, 0.93, 0.12], r: [0, 0.22, Math.PI / 2] });
        [[-0.32, 0.18, 0.2, -0.35], [-0.18, 0.1, 0.05, -0.15], [-0.08, 0.14, -0.15, 0.25]].forEach(([x, z, rx, rz]) => {
          P.push({ g: cone(0.055, 0.36, 7), c: 0xff7a2a, c2: 0xffa64d, p: [x, 0.86, z], r: [Math.PI / 2 + rx, 0, rz] });
          P.push({ g: cone(0.03, 0.09, 5), c: 0x2f9a5f, p: [x - Math.sin(rz) * 0.17, 0.89, z - Math.cos(rx) * 0.17], r: [-Math.PI / 2, 0, rz] });
        });
        // teal beanie + draped red scarf on the crate
        P.push({ g: new THREE.SphereGeometry(0.24, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), c: 0x2bb3a3, c2: 0x4fd1c2, p: [0.34, 0.7, -0.16] },
          { g: new THREE.TorusGeometry(0.23, 0.045, 6, 14), c: 0x1f8f83, p: [0.34, 0.71, -0.16], r: [Math.PI / 2, 0, 0] },
          { g: ball(0.065, 7, 5), c: 0xeef5fd, p: [0.34, 0.95, -0.16] });
        P.push({ g: box(0.32, 0.08, 0.26), c: 0xd93a48, p: [0.32, 0.67, 0.28], r: [0.1, -0.15, 0] },
          { g: box(0.16, 0.3, 0.05), c: 0xd93a48, p: [0.36, 0.5, 0.42], r: [-0.08, -0.15, 0], f(c, x, y) { if (Math.abs(y) < 0.05) c.setRGB(0.97, 0.97, 1); } });
        // little wooden bucket of spare coal beside the crate + snow skirt
        P.push({ g: cyl(0.24, 0.19, 0.32, 10), c: 0x7d5230, c2: 0xa67142, p: [0.85, 0.16, 0.15] });
        [[0.79, 0.34, 0.11], [0.91, 0.33, 0.13], [0.85, 0.35, 0.22], [0.84, 0.41, 0.15]].forEach(([x, y, z]) => P.push(Object.assign(coal(0.072), { p: [x, y, z] })));
        [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]].forEach(([x, z]) => P.push({ g: new THREE.SphereGeometry(0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc8dbf2, c2: 0xf4f8fe, p: [x, 0, z], s: [1.3, 0.36, 1.1] }));
        return E.merge(P, { groundAo: true });
      }),
      /** Rolled starter snow pile + leaning wooden snow shovel (1 draw call). */
      snowPile: () => E.geo("smw.pile", () => {
        const P = [
          { g: new THREE.SphereGeometry(0.9, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc5daf2, c2: 0xf4f8fe, p: [0, 0, 0], s: [1.15, 0.62, 0.95] },
          { g: new THREE.SphereGeometry(0.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xcde0f5, c2: 0xf5f9ff, p: [0.55, 0, 0.35], s: [1.0, 0.55, 0.95] },
          { g: ball(0.24, 10, 8), c: 0xd3e4f7, c2: 0xf4f8fe, p: [0.78, 0.2, 0.45] },
          { g: ball(0.22, 10, 8), c: 0xd3e4f7, c2: 0xf4f8fe, p: [0.48, 0.19, 0.68] },
          { g: ball(0.2, 10, 8), c: 0xd8e8fa, c2: 0xf5f9ff, p: [0.64, 0.44, 0.54] },
          // wooden snow shovel leaning into the snow mound
          { g: box(0.42, 0.36, 0.045), c: 0xc23845, c2: 0xe65662, p: [-0.36, 0.36, 0.44], r: [0.34, 0.35, -0.22] },
          { g: cyl(0.028, 0.032, 1.15, 6), c: 0x7d5230, c2: 0xa67142, p: [-0.46, 0.88, 0.62], r: [0.34, 0.35, -0.22] },
          { g: box(0.18, 0.055, 0.05), c: 0xc23845, p: [-0.57, 1.41, 0.79], r: [0.34, 0.35, -0.22] }
        ];
        return E.merge(P, { groundAo: true });
      }),
      /* Face parts are built per snowman (on tap, never per frame): k >= 1 grows the parts on a small head
         while they stay on its surface (positions are on the unit sphere, the mesh is scaled by the head radius). */
      eyes: (k) => { const P = [], r = 0.165 * k; [-1, 1].forEach((s) => { P.push(Object.assign(coal(r), { m: orient(0, 1, s * (0.33 + 0.05 * k), 0.24, 1 - r * 0.25) }), { g: ball(0.32 * r, 6, 4), c: 0xffffff, m: orient(0, 1, s * (0.33 + 0.05 * k) + 0.3 * r, 0.24 + 0.42 * r, 1 + r * 0.55) }); }); return E.merge(P); },
      nose: (k) => {      // a carrot that points a little to the side, so it reads as a carrot from the front too
        const w = 0.16 * k, L = 0.82 * Math.min(1.25, k), M = (y) => m4().makeTranslation(0, -0.02, 0.9).multiply(mx.makeRotationY(0.32)).multiply(m4().makeRotationX(Math.PI / 2 + 0.14)).multiply(m4().makeTranslation(0, y, 0));
        const P = [{ g: cone(w, L, 10), c: 0xff7a2a, c2: 0xffa14d, m: M(L / 2) }];
        [0.25, 0.5].forEach((d) => P.push({ g: new THREE.TorusGeometry(w * (1 - d) - 0.008, 0.017 * k, 4, 10), c: 0xd85a18, m: M(d * L).multiply(m4().makeRotationX(-Math.PI / 2)) }));
        return E.merge(P);
      },
      mouth: (k) => { const P = [], r = 0.08 * k; for (let i = 0; i < 7; i++) { const t = (i - 3) / 3; P.push(Object.assign(coal(r), { m: orient(0, 1, t * 0.46, -0.24 - 0.13 * (1 - t * t), 1 - r * 0.1) })); } return E.merge(P); },
      top: () => E.geo("smw.top", () => E.merge([{ g: cyl(0.66, 0.66, 0.07, 22), c: 0x262b3b, c2: 0x323a52, p: [0, 0.02, 0] }, { g: cyl(0.42, 0.45, 0.78, 22), c: 0x262b3b, c2: 0x3d4561, p: [0, 0.42, 0] }, { g: cyl(0.455, 0.46, 0.16, 22), c: 0xd93a48, p: [0, 0.14, 0] },
        { g: ball(0.07, 7, 5), c: 0xe2323f, p: [0.3, 0.2, 0.35] }, { g: ball(0.07, 7, 5), c: 0xe2323f, p: [0.39, 0.16, 0.27] }, { g: ball(0.15, 6, 3), c: 0x2f9a5f, p: [0.22, 0.2, 0.42], s: [1, 0.35, 0.6], r: [0, 0.5, 0.5] }, { g: ball(0.15, 6, 3), c: 0x2f9a5f, p: [0.45, 0.2, 0.2], s: [1, 0.35, 0.6], r: [0, -0.9, -0.4] }])),
      beanie: () => E.geo("smw.beanie", () => {
        const teal = new THREE.Color(0x2bb3a3), white = new THREE.Color(0xffffff);
        return E.merge([{ g: new THREE.SphereGeometry(1.05, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.36), c: 0x2bb3a3, f(c, x, y) { if (Math.floor(y * 9) % 2) c.copy(white).lerp(teal, 0.12); } },
          { g: new THREE.TorusGeometry(0.97, 0.14, 8, 26), c: 0x1f8f83, c2: 0x25a596, p: [0, 0.48, 0], r: [Math.PI / 2, 0, 0], f(c, x, y) { if (Math.abs(Math.sin(Math.atan2(y, x) * 26)) > 0.75) c.multiplyScalar(0.85); } },
          { g: ball(0.24, 10, 8), c: 0xeaf2fc, c2: 0xffffff, p: [0, 1.12, 0] }]);
      }),
      crown: () => E.geo("smw.crown", () => {
        const gold = 0xf5b72e, gold2 = 0xffe48a, P = [{ g: cyl(0.5, 0.47, 0.3, 18), c: gold, c2: gold2, p: [0, 0.12, 0] }, { g: cyl(0.52, 0.52, 0.06, 18), c: 0xe0a020, p: [0, -0.01, 0] }];
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; P.push({ g: cone(0.12, 0.34, 6), c: gold, c2: gold2, p: [Math.sin(a) * 0.46, 0.43, Math.cos(a) * 0.46] }, { g: ball(0.06, 6, 5), c: 0xfff3c4, p: [Math.sin(a) * 0.46, 0.62, Math.cos(a) * 0.46] }); }
        [[0, 0xe2323f], [0.7, 0x3f8fe0], [-0.7, 0x2f9a5f]].forEach(([a, c]) => P.push({ g: ball(0.075, 8, 6), c, p: [Math.sin(a) * 0.5, 0.13, Math.cos(a) * 0.5], s: [1, 1, 0.6], r: [0, a, 0] }));
        return E.merge(P);
      }),
      muffs: () => E.geo("smw.muffs", () => {
        const pink = new THREE.Color(0xff8fb8), lite = new THREE.Color(0xffc6dc), P = [{ g: new THREE.TorusGeometry(1.07, 0.065, 6, 22, Math.PI), c: 0x6b7a99, c2: 0x8e9cba, r: [-0.6, 0, 0] }];
        [-1, 1].forEach((s) => P.push({ g: ball(0.32, 12, 10), c: 0xff8fb8, p: [s * 1.0, 0, 0], s: [0.55, 1, 1], f(c, x, y, z) { c.lerp(lite, U.clamp(0.5 + 0.5 * Math.sin(x * 40 + y * 31) * Math.sin(z * 37), 0, 1) * 0.6); } }));
        return E.merge(P);
      }),
      /** Buttons on one or two body balls (relative to the first ball's center). */
      buttons(style, list) {
        const P = [], rain = [0xd93a48, 0xffcf4a, 0x3f8fe0, 0x2f9a5f, 0xff8fb8];
        list.forEach((b, bi) => [0.42, 0.1, -0.22].forEach((el, i) => {
          const s = U.clamp(b.r * 0.12, 0.085, 0.15) * featK(b.r, REF_BODY), c = b.y - list[0].y;
          if (style === "star") { const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + Math.PI / 2, rr = k % 2 ? 0.45 : 1; if (k) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
            P.push({ g: new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false }), c: 0xf5b72e, c2: 0xffe48a, m: orient(c, b.r, 0, el, 1 - s * 0.08 / b.r, [s * 1.3, s * 1.3, s]) }); }
          else P.push({ g: ball(1, 10, 8), c: style === "coal" ? COAL : rain[(bi * 3 + i) % rain.length], c2: style === "coal" ? COAL2 : null, m: orient(c, b.r, 0, el, 1 + s * 0.12 / b.r, [s, s, s * 0.62]) });
        }));
        return E.merge(P);
      },
      /** Stick arms on a body ball (relative to its center). */
      arms(b) {
        const P = [], L = U.clamp(0.8 + b.r * 0.55, 1.0, 1.55);
        [-1, 1].forEach((s) => {
          const up = s > 0 ? 0.5 : 0.32, dx = s * Math.cos(up), dy = Math.sin(up), x0 = s * b.r * 0.82, y0 = b.r * 0.3;
          const stick = (x, y, ddx, ddy, len, w) => P.push({ g: cyl(w * 0.7, w, len, 5), c: 0x6b4426, c2: 0x8d5c36, p: [x + ddx * len / 2, y + ddy * len / 2, 0], r: [0, 0, Math.atan2(-ddx, ddy)] });
          stick(x0, y0, dx, dy, L, 0.05);
          const ex = x0 + dx * L, ey = y0 + dy * L;
          [[0.65, 0.3], [-0.55, 0.26]].forEach(([da, len]) => { const a = Math.atan2(dy, dx) + da; stick(ex - dx * 0.04, ey - dy * 0.04, Math.cos(a), Math.sin(a), len, 0.028); });
          const a2 = Math.atan2(dy, dx) + 0.75 * s; stick(x0 + dx * L * 0.55, y0 + dy * L * 0.55, Math.cos(a2), Math.sin(a2), 0.24, 0.026);
        });
        return E.merge(P);
      },
      /** Scarf around the neck (relative to the neck point). */
      scarf(color, H, B) {
        // ring sits where head and body meet (outside both), tails lie flat on the body to the right of the buttons
        const R = H.r, base = new THREE.Color(color), stripe = new THREE.Color(0xffffff).lerp(base, 0.1), tube = Math.max(R, 0.75 * REF_HEAD) * 0.2, yr = H.y - R * 0.62;
        const hc = Math.sqrt(Math.max(0, R * R - (yr - H.y) * (yr - H.y))), bc = Math.sqrt(Math.max(0, B.r * B.r - (yr - B.y) * (yr - B.y))), rr = Math.max(hc, bc) + tube * 0.3;
        const strip = (c, v) => (Math.floor(v) % 3 === 1 ? c.copy(stripe) : c);
        const P = [{ g: new THREE.TorusGeometry(rr, tube, 8, 28), c: color, r: [Math.PI / 2, 0, 0], s: [1, 1, 0.85], f(c, x, y) { const a = Math.atan2(y, x); if (Math.abs(Math.sin(a * 9)) > 0.86) c.multiplyScalar(0.84); } }];
        const tl = R * 0.9 + 0.3, tw = Math.max(0.2, R * 0.36), cB = B.y - yr, elR = Math.asin(U.clamp((yr - B.y) / B.r, -1, 1)), az = 0.5;
        const elM = elR - (tl / 2 + tube * 0.4) / B.r, elE = elR - (tl + tube * 0.4) / B.r;
        P.push({ g: box(tw, tl, 0.07), c: color, m: orient(cB, B.r, az, elM, 1.0, [1, 1, 1]).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.05)), f: (c, x, y) => strip(c, (y + tl) * 6) });
        for (let k = 0; k < 4; k++) P.push({ g: box(tw * 0.16, 0.13, 0.05), c: color, m: orient(cB, B.r, az + (k - 1.5) * tw * 0.27 / B.r, elE - 0.06 / B.r, 1.0, [1, 1, 1]).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.05)) });
        return E.merge(P);
      }
    };
    G.box = box; G.cyl = cyl; G.orient = orient;
    return G;
  }

  /* ---------- sparkles + snow puffs: one Points object, ring buffer ---------- */
  function makeFx(THREE, E, U) {
    const N = 160, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), al = new Float32Array(N), sz = new Float32Array(N), vel = new Float32Array(N * 3), age = new Float32Array(N), life = new Float32Array(N), grav = new Float32Array(N), size0 = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(pos, 3), aC = new THREE.BufferAttribute(col, 3), aA = new THREE.BufferAttribute(al, 1), aS = new THREE.BufferAttribute(sz, 1);
    [aP, aC, aA, aS].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("position", aP); geo.setAttribute("aC", aC); geo.setAttribute("aA", aA); geo.setAttribute("aS", aS);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: E.uPointScale }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uScale; attribute vec3 aC; attribute float aA; attribute float aS; varying vec3 vC; varying float vA; varying float vK;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(180.0, abs(aS) * uScale / max(0.1, -mv.z)); vC = aC; vA = aA; vK = aS > 0.0 ? 1.0 : 0.0; }",
      fragmentShader: "varying vec3 vC; varying float vA; varying float vK;\nvoid main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a;\n if (vK > 0.5) { float core = 1.0 - smoothstep(0.0, 0.42, r); float cr = max(0.0, 1.0 - abs(d.x) * 10.0) * (1.0 - smoothstep(0.1, 1.0, abs(d.y) * 2.0)) + max(0.0, 1.0 - abs(d.y) * 10.0) * (1.0 - smoothstep(0.1, 1.0, abs(d.x) * 2.0)); a = clamp(core + cr, 0.0, 1.0); }\n else { a = (1.0 - smoothstep(0.3, 1.0, r)) * 0.92; }\n a *= vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }"
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 6;
    let next = 0, live = 0; const c = new THREE.Color(), c2 = new THREE.Color();
    /** kind "spark" (stars that float up) or "puff" (snow that falls). */
    function burst(x, y, z, n, color, kind, spread) {
      const sp = kind === "spark"; c.set(color); c2.set(sp ? 0xffffff : 0xdbe8f8);
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % N;
        const a = U.rand(0, Math.PI * 2), u = U.rand(-0.2, 1), sp2 = (spread || 1) * U.rand(0.5, 1.2) * (sp ? 2.0 : 2.6);
        pos[i * 3] = x + U.rand(-0.1, 0.1); pos[i * 3 + 1] = y + U.rand(-0.1, 0.1); pos[i * 3 + 2] = z + U.rand(-0.1, 0.1);
        vel[i * 3] = Math.cos(a) * sp2 * Math.sqrt(1 - u * u); vel[i * 3 + 1] = u * sp2 + (sp ? 0.8 : 1.4); vel[i * 3 + 2] = Math.sin(a) * sp2 * Math.sqrt(1 - u * u);
        const m = k % 3 === 0 ? c2 : c; col[i * 3] = m.r; col[i * 3 + 1] = m.g; col[i * 3 + 2] = m.b;
        age[i] = 0; life[i] = U.rand(0.55, 1.0) * (sp ? 1.1 : 0.9); grav[i] = sp ? -1.2 : 6.5; size0[i] = (sp ? U.rand(0.22, 0.4) : -U.rand(0.35, 0.6)) * (spread || 1);
      }
      live = N;
    }
    function update(dt) {
      if (!live || !dt) return;
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (age[i] >= life[i]) { if (al[i]) { al[i] = 0; sz[i] = 0; } continue; }
        age[i] += dt; n++;
        const k = age[i] / life[i], drag = 1 - Math.min(0.9, dt * 2.2);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag - grav[i] * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        al[i] = k < 0.1 ? k * 10 : 1 - (k - 0.1) / 0.9; sz[i] = size0[i] * (size0[i] > 0 ? 1 + Math.sin(k * 9) * 0.25 : 1 + k * 0.8);
      }
      live = n; aP.needsUpdate = aC.needsUpdate = aA.needsUpdate = aS.needsUpdate = true;
    }
    function dispose() {
      geo.dispose(); mat.dispose();
      if (pts.parent) pts.parent.remove(pts);
    }
    return { pts, burst, update, dispose };
  }

  /* ---------- plush snow-packing puff rings: one pooled InstancedMesh, 0 textures, 0 per-frame allocs ---------- */
  function makePuffRings(THREE, E) {
    const POOL = 12;
    const geo = new THREE.PlaneGeometry(2, 2);
    const lifeBuf = new Float32Array(POOL * 3);
    const aLife = new THREE.InstancedBufferAttribute(lifeBuf, 3);
    aLife.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aLife", aLife);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "attribute vec3 aLife; varying vec2 vUv; varying vec3 vLife;\nvoid main(){ vUv = uv; vLife = aLife; vec4 mvPos = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n mvPos = instanceMatrix * mvPos;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * mvPos; }",
      fragmentShader: "varying vec2 vUv; varying vec3 vLife;\nvoid main(){ vec2 d = vUv - 0.5; float r = length(d) * 2.0; float t = clamp(vLife.x, 0.0, 1.0);\n float ang = atan(d.y, d.x); float scallop = 0.065 * sin(ang * 7.0 + vLife.z) + 0.032 * cos(ang * 11.0 - vLife.z * 1.4);\n float rr = r + scallop * (0.45 + 0.55 * t);\n float mid = mix(0.42, 0.78, t); float halfW = mix(0.26, 0.16, t);\n float ring = 1.0 - smoothstep(0.0, halfW, abs(rr - mid));\n float innerSoft = smoothstep(0.12, 0.34, rr); float outerCut = 1.0 - smoothstep(0.88, 1.0, r);\n float fadeIn = smoothstep(0.0, 0.14, t); float fadeOut = 1.0 - smoothstep(0.28, 1.0, t);\n float a = ring * innerSoft * outerCut * fadeIn * fadeOut * vLife.y;\n if (a < 0.015) discard;\n float shade = smoothstep(0.18, 0.85, rr) * 0.55 + 0.45;\n float sunRim = clamp(0.5 + 0.5 * (d.x * -0.55 + d.y * 0.83), 0.0, 1.0);\n vec3 cool = vec3(0.76, 0.87, 0.99); vec3 warm = vec3(1.0, 0.995, 0.97);\n vec3 col = mix(cool, warm, clamp(shade * 0.7 + sunRim * 0.35, 0.0, 1.0));\n gl_FragColor = vec4(col, a); }"
    });
    const mesh = new THREE.InstancedMesh(geo, mat, POOL);
    mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 4;
    const px = new Float32Array(POOL), py = new Float32Array(POOL), pz = new Float32Array(POOL);
    const r0 = new Float32Array(POOL), r1 = new Float32Array(POOL), age = new Float32Array(POOL);
    const dur = new Float32Array(POOL), amp = new Float32Array(POOL), ph = new Float32Array(POOL);
    const m4 = new THREE.Matrix4(), vPos = new THREE.Vector3(), vScale = new THREE.Vector3();
    const flatQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    let seed = 0, alive = 0;
    function emit(x, y, z, startR, endR, duration, alpha) {
      let idx = -1, oldest = -1;
      for (let i = 0; i < POOL; i++) {
        if (dur[i] <= 0) { idx = i; break; }
        const k = age[i] / dur[i];
        if (k > oldest) { oldest = k; idx = i; }
      }
      if (idx < 0) return;
      px[idx] = x; py[idx] = y; pz[idx] = z;
      r0[idx] = startR; r1[idx] = endR; age[idx] = 0;
      dur[idx] = Math.max(0.18, duration || 0.5);
      amp[idx] = alpha == null ? 0.72 : alpha;
      ph[idx] = (seed = (seed + 1.93) % 6.28318);
      alive = 1;
    }
    function update(dt, calm, reduceMotion) {
      if (!alive || !dt) return;
      let w = 0;
      const calmK = calm ? 0.65 : 1.0;
      for (let i = 0; i < POOL; i++) {
        if (dur[i] <= 0) continue;
        age[i] += dt;
        const k = age[i] / dur[i];
        if (k >= 1) { dur[i] = 0; continue; }
        const ease = reduceMotion ? 0.35 : (1 - (1 - k) * (1 - k));
        const rad = r0[i] + (r1[i] - r0[i]) * ease;
        vPos.set(px[i], py[i] + k * 0.04, pz[i]);
        vScale.set(rad, rad, 1);
        m4.compose(vPos, flatQ, vScale);
        mesh.setMatrixAt(w, m4);
        lifeBuf[w * 3] = k;
        lifeBuf[w * 3 + 1] = amp[i] * calmK;
        lifeBuf[w * 3 + 2] = ph[i];
        w++;
      }
      mesh.count = w;
      mesh.visible = w > 0;
      alive = w;
      if (w > 0) { mesh.instanceMatrix.needsUpdate = true; aLife.needsUpdate = true; }
    }
    function reset() {
      for (let i = 0; i < POOL; i++) dur[i] = 0;
      mesh.count = 0; mesh.visible = false; alive = 0;
    }
    function dispose() {
      reset(); geo.dispose(); mat.dispose();
      if (mesh.dispose) mesh.dispose();
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    return { mesh, emit, update, reset, dispose };
  }

  /* ---------- golden snow-glitter halo celebration: 1 additive shader billboard, 0 textures ---------- */
  function makeGlitterHalo(THREE) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const uniforms = { uTime: { value: 0 }, uAlpha: { value: 0 }, uMotion: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      vertexShader: "varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uTime; uniform float uAlpha; uniform float uMotion; varying vec2 vUv;\nvoid main(){ vec2 d = vUv - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard;\n float ang = atan(d.y, d.x); float t = uTime * uMotion;\n float core = exp(-r * r * 4.2) * 0.62;\n float rays = (0.5 + 0.5 * sin(ang * 8.0 + t * 0.45)) * (0.65 + 0.35 * cos(ang * 4.0 - t * 0.25));\n float rayMask = smoothstep(0.18, 0.5, r) * (1.0 - smoothstep(0.45, 0.98, r));\n float rayGlow = rays * rayMask * 0.28;\n float ring = (1.0 - smoothstep(0.0, 0.14, abs(r - 0.62))) * 0.34;\n float s1 = sin(ang * 16.0 + t * 0.7) * cos(r * 26.0 - 16.1);\n float s2 = sin(ang * 23.0 - t * 0.95 + 1.7) * cos(r * 34.0 - 21.8);\n float tw1 = smoothstep(0.86, 0.985, s1) * (1.0 - smoothstep(0.0, 0.18, abs(r - 0.62)));\n float tw2 = smoothstep(0.88, 0.99, s2) * (1.0 - smoothstep(0.0, 0.2, abs(r - 0.76)));\n float sparkle = (tw1 + tw2 * 0.85) * 0.9;\n float edge = 1.0 - smoothstep(0.82, 1.0, r);\n float glow = (core + rayGlow + ring + sparkle) * edge * uAlpha;\n if (glow < 0.008) discard;\n vec3 gold = vec3(1.0, 0.84, 0.40); vec3 ivory = vec3(1.0, 0.97, 0.84);\n vec3 col = mix(gold, ivory, clamp(core * 0.9 + sparkle * 1.1, 0.0, 1.0));\n gl_FragColor = vec4(col, clamp(glow, 0.0, 1.0)); }"
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false; mesh.renderOrder = 2; mesh.frustumCulled = false;
    const dir = new THREE.Vector3();
    let target = 0, cur = 0, pulsePeak = 0, pulseAge = 0, pulseDur = 0;
    function setIntensity(v) { target = Math.max(0, v); }
    function triggerPulse(peak, dur) { pulsePeak = Math.max(pulsePeak, peak || 0.55); pulseAge = 0; pulseDur = Math.max(0.3, dur || 1.3); }
    function update(dt, camPos, x, y, z, scale, backOffset, calm, reduceMotion) {
      let pulse = 0;
      if (pulseDur > 0) {
        pulseAge += dt;
        const k = pulseAge / pulseDur;
        if (k >= 1) { pulseDur = 0; pulsePeak = 0; }
        else pulse = pulsePeak * Math.sin(Math.PI * k);
      }
      const cap = (calm || reduceMotion) ? 0.44 : 0.88;
      const goal = Math.min(cap, target + pulse);
      cur += (goal - cur) * Math.min(1, dt * 4.5);
      uniforms.uMotion.value = (calm || reduceMotion) ? 0.0 : 1.0;
      if (!reduceMotion && !calm) uniforms.uTime.value += dt;
      uniforms.uAlpha.value = cur;
      mesh.visible = cur > 0.006;
      if (!mesh.visible) return;
      dir.set(x - camPos.x, 0, z - camPos.z);
      const len = Math.hypot(dir.x, dir.z);
      if (len > 0.001) { dir.x /= len; dir.z /= len; } else { dir.set(0, 0, -1); }
      mesh.position.set(x + dir.x * backOffset, y, z + dir.z * backOffset);
      const breath = (calm || reduceMotion) ? 1.0 : (1.0 + 0.03 * Math.sin(uniforms.uTime.value * 1.4));
      mesh.scale.setScalar(scale * breath);
      mesh.lookAt(camPos);
    }
    function dispose() {
      mesh.visible = false; geo.dispose(); mat.dispose();
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    return { mesh, setIntensity, triggerPulse, update, dispose };
  }

  /* ---------- living snowman blink + warm rosy-cheek glow (assembled head) ---------- */
  function makeLivingFace(THREE, E, G, U, sm, lidMat) {
    let headRef = null, kH = 1, cheekGeo = null, cheekMat = null, cheekMesh = null, lidGeo = null, lidMesh = null, eyeOut = 1;
    const eyeEl = 0.24;
    let blinkNext = 2.6, blinkAge = -1, blinkDur = 0.17, doubleLeft = 0, blushCur = 0, blushTime = 0, forceOpen = false;
    const cheekUniforms = { uBlush: { value: 0 } };
    function buildCheekGeo(k) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(24), uv = new Float32Array(16), idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
      const v = new THREE.Vector3(), hw = 0.22 * k, hh = 0.16 * k;
      [-1, 1].forEach((side, qi) => {
        const m = G.orient(0, 1, side * (0.56 + 0.04 * k), 0.015, 1.045);
        const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
        const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
        corners.forEach(([cx, cy], ci) => {
          v.set(cx, cy, 0).applyMatrix4(m);
          const o = (qi * 4 + ci) * 3, uo = (qi * 4 + ci) * 2;
          pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
          uv[uo] = uvs[ci][0]; uv[uo + 1] = uvs[ci][1];
        });
      });
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      return geo;
    }
    function buildLidGeo(k) {
      const r = 0.165 * k, azBase = 0.33 + 0.05 * k;
      eyeOut = 1 - r * 0.25;
      const eyeY = Math.sin(eyeEl) * eyeOut;
      const P = [];
      [-1, 1].forEach((s) => {
        const az = s * azBase;
        const m = G.orient(0, 1, az, eyeEl, eyeOut + r * 0.22, [1.16, 1.10, 0.88]);
        m.elements[13] -= eyeY;
        P.push({ g: new THREE.SphereGeometry(r, 10, 6), c: 0xf4f8fe, c2: 0xe6effb, m });
        // Cute smiling lash crescent along lower front rim of each eyelid
        for (let i = 0; i < 5; i++) {
          const t = (i - 2) / 2;
          const lm = G.orient(0, 1, az, eyeEl, eyeOut + r * 0.98);
          lm.elements[13] -= eyeY;
          const off = new THREE.Matrix4().makeTranslation(t * r * 0.72, (-0.16 + t * t * 0.22) * r, r * 0.12);
          lm.multiply(off);
          P.push({ g: new THREE.SphereGeometry(r * 0.17, 6, 4), c: 0x262b3b, m: lm });
        }
      });
      return E.merge(P);
    }
    function dispose() {
      if (cheekMesh && cheekMesh.parent) cheekMesh.parent.remove(cheekMesh);
      if (lidMesh && lidMesh.parent) lidMesh.parent.remove(lidMesh);
      if (cheekGeo) { cheekGeo.dispose(); cheekGeo = null; }
      if (cheekMat) { cheekMat.dispose(); cheekMat = null; }
      if (lidGeo) { lidGeo.dispose(); lidGeo = null; }
      cheekMesh = null; lidMesh = null; headRef = null;
    }
    function ensure(head, k) {
      if (!head) return;
      if (headRef === head && Math.abs(k - kH) < 0.001 && cheekMesh && lidMesh) return;
      dispose();
      headRef = head; kH = k;
      cheekGeo = buildCheekGeo(k);
      cheekMat = new THREE.ShaderMaterial({
        uniforms: cheekUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: "varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform float uBlush; varying vec2 vUv;\nvoid main(){ vec2 d = (vUv - 0.5) * 2.0; float r2 = d.x * d.x + d.y * d.y; if (r2 >= 1.0) discard;\n float soft = exp(-r2 * 3.8) * (1.0 - smoothstep(0.65, 1.0, r2)); float a = soft * uBlush;\n if (a < 0.01) discard; vec3 pink = vec3(1.0, 0.49, 0.56); vec3 peach = vec3(1.0, 0.72, 0.68);\n vec3 col = mix(pink, peach, 1.0 - clamp(r2, 0.0, 1.0)); gl_FragColor = vec4(col, a); }"
      });
      cheekMesh = new THREE.Mesh(cheekGeo, cheekMat);
      cheekMesh.renderOrder = 3; cheekMesh.visible = false;
      sm.add(cheekMesh);
      lidGeo = buildLidGeo(k);
      lidMesh = new THREE.Mesh(lidGeo, lidMat);
      lidMesh.visible = false;
      sm.add(lidMesh);
    }
    function triggerBlink(isDouble) {
      if (forceOpen) return;
      blinkAge = 0; blinkDur = 0.19; doubleLeft = isDouble ? 1 : 0;
    }
    function setForceOpen(on) {
      forceOpen = !!on;
      if (forceOpen) { blinkAge = -1; doubleLeft = 0; if (lidMesh) lidMesh.visible = false; }
    }
    function update(dt, head, headSy, headW, headDy, hasEyes, blushGoal, calm, reduceMotion) {
      if (!head || !cheekMesh || !lidMesh) return;
      blushTime += dt;
      const pulse = (calm || reduceMotion) ? 0 : 0.06 * Math.sin(blushTime * 2.1);
      const goal = blushGoal > 0 ? Math.max(0, blushGoal + pulse) : 0;
      blushCur += (goal - blushCur) * Math.min(1, dt * 3.2);
      cheekUniforms.uBlush.value = blushCur;
      cheekMesh.visible = blushCur > 0.012;
      if (cheekMesh.visible) {
        cheekMesh.position.set(0, head.y + headDy, 0);
        cheekMesh.scale.set(head.r * headW, head.r * headSy, head.r * headW);
      }
      if (!hasEyes || reduceMotion || forceOpen) {
        lidMesh.visible = false;
        return;
      }
      if (blinkAge >= 0) {
        blinkAge += dt;
        const k = blinkAge / blinkDur;
        if (k >= 1) {
          if (doubleLeft > 0) { doubleLeft--; blinkAge = 0; blinkDur = 0.16; }
          else { blinkAge = -1; blinkNext = (calm ? 1.55 : 1.0) * U.rand(3.0, 5.4); }
        }
      } else if ((blinkNext -= dt) <= 0) {
        blinkAge = 0; blinkDur = calm ? 0.22 : 0.17;
        doubleLeft = (!calm && Math.random() < 0.22) ? 1 : 0;
      }
      const bk = blinkAge >= 0 ? Math.sin(Math.PI * Math.min(1, blinkAge / blinkDur)) : 0;
      lidMesh.visible = bk > 0.06;
      if (lidMesh.visible) {
        lidMesh.position.set(0, head.y + headDy + head.r * Math.sin(eyeEl) * eyeOut, 0);
        lidMesh.scale.set(head.r, head.r * Math.max(0.06, bk * 1.12), head.r);
      }
    }
    return { ensure, triggerBlink, setForceOpen, update, dispose };
  }

  /* ---------- the game ---------- */
  async function run(ctx) {
    const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, S = ctx.Scenery, kid = ctx.kid, UI = ctx.UI;
    const T = window.SD_SNOWMAN_TEST || null;
    const isCalm = () => !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
    const sfxBank = () => (A && A.sfx) || (SD.A && SD.A.sfx) || null;
    const sfx = (n, ...args) => { try { const b = sfxBank(), fn = b && (b[n] || b.tap); if (typeof fn === "function") fn.apply(b, args); } catch (e) { /* audio is optional */ } };
    const sfxOpt = (n, ...args) => { try { const b = sfxBank(), fn = b && b[n]; if (typeof fn === "function") fn.apply(b, args); } catch (e) { /* audio is optional */ } };
    const say = (t) => { try { if (A && A.say && t) A.say(t, { force: true, noFallback: true }); } catch (e) { /* optional */ } };
    const G = geoKit(THREE, E, U), fx = makeFx(THREE, E, U), puffRings = makePuffRings(THREE, E), halo = makeGlitterHalo(THREE);
    const disposables = [];
    const own = (r) => { if (r) disposables.push(r); return r; };
    let livingFace = null;
    const themePool = THEMES.filter((t) => t.id !== lastThemeId);
    const theme = (T && T.theme && THEMES.find((t) => t.id === T.theme)) || U.pick(themePool.length ? themePool : THEMES);
    lastThemeId = theme.id;
    let phase = "intro", tipT = 0, cheerT = 0;
    const setPhase = (p) => { phase = p; if (T) T.phase = p; };

    /* ----- HTML layer ----- */
    injectCss();
    const layer = document.createElement("div"); layer.id = "smLayer";
    layer.innerHTML = `<div class="sm-hint"><span>👆</span><b>Tap or drag!</b></div>` +
      `<div class="sm-theme" role="status" aria-live="polite"><span class="th-ic" aria-hidden="true">${theme.icon}</span><div class="th-txt"><span class="th-k">Workshop Request <span class="th-tag">✨</span></span><span class="th-name">${U.esc(theme.name)}</span><span class="th-sub">${U.esc(theme.reqLabel)}</span></div></div>` +
      `<div class="sm-tray"></div><div class="sm-flash"></div>`;
    document.body.appendChild(layer);
    const hintEl = layer.querySelector(".sm-hint"), themeEl = layer.querySelector(".sm-theme"), trayEl = layer.querySelector(".sm-tray"), flashEl = layer.querySelector(".sm-flash");
    const kidSpeed = kid.speed;
    ctx.snowman = { cleanup() {
      clearTimeout(tipT); clearInterval(cheerT); layer.remove();
      kid.speed = kidSpeed; kid.goal = null; kid.poseHook = null; E.camSpeed = 3;
      if (livingFace) { livingFace.dispose(); livingFace = null; }
      puffRings.dispose(); halo.dispose(); fx.dispose();
      for (let i = 0; i < disposables.length; i++) { const d = disposables[i]; try { if (d && d.dispose) d.dispose(); } catch (e) { /* already freed */ } }
      disposables.length = 0;
    } };

    /* ----- world ----- */
    ctx.add(S.ground(80)); ctx.add(S.mountains());
    const trees = [];
    for (let i = 0; i < 26; i++) { const a = -1.75 + i * 0.135 + U.rand(-0.04, 0.04), r = U.rand(17, 24); trees.push([Math.sin(a) * r * 1.15, -Math.cos(a) * r * 0.85 - 1.5, U.rand(0.95, 1.5)]); }
    [[-14.8, 3.2, 1.1], [15.5, 2.8, 1.2], [-17.5, 6.5, 1.3], [18, 7, 1.0], [-13.5, -7.5, 1.0], [14.2, -7.8, 1.15]].forEach((t) => trees.push(t));
    ctx.add(S.forest(trees));
    ctx.add(S.drifts([[-12.5, -7.8, 2.6, 0.7, 1.4], [-6.8, -8.3, 2.0, 0.55, 1.1], [7.8, -8.0, 2.4, 0.6, 1.2], [12.5, -3.5, 1.8, 0.5, 1.4], [-13.0, 0.5, 1.6, 0.45, 2.2], [12.6, 3.8, 1.5, 0.4, 1.3], [-10.8, 7.4, 2.2, 0.35, 1.0], [1.5, -8.4, 1.8, 0.5, 1.0], [-6.2, -7.4, 2.0, 0.48, 1.2], [4.2, -7.8, 2.1, 0.5, 1.15], [-12.2, -1.6, 1.7, 0.42, 1.5]]));
    const fence = S.fence(7.5); fence.position.set(-5.8, 0, -7.8); ctx.add(fence);
    const fence2 = S.fence(5); fence2.position.set(11.8, 0, -5.8); fence2.rotation.y = -0.5; ctx.add(fence2);
    const lamp = S.lamp(); lamp.position.set(-11.4, 0, -5.8); ctx.add(lamp);
    const sign = S.signpost("☃️", "Snowman Workshop", 0xffffff); sign.position.set(-0.7, 0, -7.9); sign.scale.setScalar(0.85); ctx.add(sign);
    const bush = S.bush(1.1); bush.position.set(-11.8, 0, -2.4); ctx.add(bush);
    const rock = S.rock(0.9); rock.position.set(11.4, 0, 2.5); ctx.add(rock);
    const sled = S.sled(); sled.position.set(SLED.x, 0, SLED.z); sled.rotation.y = SLED.ry; ctx.add(sled);
    const birds = S.birds(3); birds.position.set(-2, 8, -16); ctx.add(birds);
    const stand = E.mesh(G.stand(), E.vmat({ sparkle: true })); stand.position.set(STAND.x, 0, STAND.z); ctx.add(stand);
    const bench = E.mesh(G.bench(), E.vmat({ sparkle: false })); bench.position.set(WORKBENCH.x, 0, WORKBENCH.z); bench.rotation.y = WORKBENCH.ry; ctx.add(bench);
    const crate = E.mesh(G.crate(), E.vmat({ sparkle: false })); crate.position.set(CRATE.x, 0, CRATE.z); crate.rotation.y = CRATE.ry; ctx.add(crate);
    const snowPile = E.mesh(G.snowPile(), E.vmat({ sparkle: true })); snowPile.position.set(PILE.x, 0, PILE.z); snowPile.rotation.y = PILE.ry; ctx.add(snowPile);
    ctx.add(S.shadows([[STAND.x, STAND.z, STAND_R + 0.7], [WORKBENCH.x, WORKBENCH.z, 1.9, 1.1], [CRATE.x, CRATE.z, 1.35, 0.95], [PILE.x, PILE.z, 1.4, 1.0], [SLED.x, SLED.z, 1.0, 0.7]]));
    // drop zone ring (pulses while a ball is ready to stack)
    const ringMat = own(new THREE.MeshBasicMaterial({ color: 0xffb21e, transparent: true, opacity: 0, depthWrite: false }));
    const ringGeo = own(new THREE.RingGeometry(STAND_R + 0.35, STAND_R + 0.6, 48));
    const ring = E.mesh(ringGeo, ringMat, STAND.x, 0.03, STAND.z); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; ctx.add(ring);
    // the trampled track: a canvas texture we paint into. It reads as a carved groove: a light packed center
    // (drawn on top), darker walls and a thin white rim (drawn BEHIND what is already there, so a new stamp never
    // paints its dark edge across the groove it just left).
    const tcw = E.quality === "low" ? 640 : 1024, tch = Math.round(tcw * TRACK.d / TRACK.w);
    const trackCv = document.createElement("canvas"); trackCv.width = tcw; trackCv.height = tch;
    const tg = trackCv.getContext("2d");
    const trackTex = own(new THREE.CanvasTexture(trackCv)); trackTex.minFilter = THREE.LinearFilter; trackTex.generateMipmaps = false;
    const trackGeo = own(new THREE.PlaneGeometry(TRACK.w, TRACK.d));
    const trackMat = own(new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, opacity: 0.9 }));
    const track = E.mesh(trackGeo, trackMat, TRACK.x0 + TRACK.w / 2, 0.012, TRACK.z0 + TRACK.d / 2);
    track.rotation.x = -Math.PI / 2; track.renderOrder = 1; ctx.add(track);
    let trackDirty = false, trackT = 0;
    const TK = tcw / TRACK.w;
    const SOFT = "filter" in tg;   // feathered strokes (no hard, hairy groove edges); plain strokes where canvas filters are missing
    function seg(b, x, y, op, col, w, blur) { tg.globalCompositeOperation = op; tg.strokeStyle = col; tg.lineWidth = w; if (SOFT) tg.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : "none"; tg.beginPath(); tg.moveTo(b.lx, b.ly); tg.lineTo(x, y); tg.stroke(); }
    /** Subtle morning boot prints & packed snow rings in the workshop yard (0 extra draw calls). */
    function paintYardTracks() {
      const splineAt = (pts, t) => {
        const u = U.clamp(t, 0, 1) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(u)), f = u - k;
        const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(pts.length - 1, k + 2)];
        return [
          0.5 * ((2 * b[0]) + (-a[0] + c[0]) * f + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * f * f + (-a[0] + 3 * b[0] - 3 * c[0] + d[0]) * f * f * f),
          0.5 * ((2 * b[1]) + (-a[1] + c[1]) * f + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * f * f + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * f * f * f)
        ];
      };
      const boot = (wx, wz, dx, dz, side) => {
        const len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
        const px = (wx + nx * side * 0.14 - TRACK.x0) * TK, py = (wz + nz * side * 0.14 - TRACK.z0) * TK;
        tg.save(); tg.translate(px, py); tg.rotate(Math.atan2(-ux, uz));
        tg.fillStyle = "rgba(255,255,255,0.48)"; tg.beginPath(); tg.ellipse(0, 0, 0.135 * TK, 0.205 * TK, 0, 0, 7); tg.fill();
        tg.fillStyle = "rgba(154,182,222,0.45)"; tg.beginPath(); tg.ellipse(0, 0.015 * TK, 0.1 * TK, 0.17 * TK, 0, 0, 7); tg.fill();
        tg.restore();
      };
      const trail = (pts, n) => {
        for (let i = 0; i < n; i++) {
          const t = i / Math.max(1, n - 1), p0 = splineAt(pts, t), p1 = splineAt(pts, Math.min(1, t + 0.02));
          const dx = t < 0.98 ? p1[0] - p0[0] : p0[0] - splineAt(pts, t - 0.02)[0];
          const dz = t < 0.98 ? p1[1] - p0[1] : p0[1] - splineAt(pts, t - 0.02)[1];
          boot(p0[0], p0[1], dx, dz, i % 2 ? 1 : -1);
        }
      };
      // soft trampled apron around workbench/crate and stand
      [
        [STAND.x, STAND.z, 2.05, 0.12],
        [WORKBENCH.x - 0.1, WORKBENCH.z + 1.05, 1.55, 0.1],
        [CRATE.x + 0.1, CRATE.z + 0.75, 1.15, 0.09]
      ].forEach(([wx, wz, wr, al]) => {
        const cx = (wx - TRACK.x0) * TK, cy = (wz - TRACK.z0) * TK, rr = wr * TK;
        const gr = tg.createRadialGradient(cx, cy, rr * 0.2, cx, cy, rr);
        gr.addColorStop(0, `rgba(176,200,234,${al})`); gr.addColorStop(1, "rgba(176,200,234,0)");
        tg.fillStyle = gr; tg.beginPath(); tg.arc(cx, cy, rr, 0, 7); tg.fill();
      });
      trail([[-4.9, -4.6], [-3.2, -3.4], [-2.1, -1.6], [-2.35, 0.7]], 11);
      trail([[1.2, -2.7], [2.1, -2.0], [3.15, -1.35]], 6);
      trail([[-1.0, -1.9], [0.2, -1.0], [1.4, -0.5], [2.9, -0.8]], 8);
      trackTex.needsUpdate = true;
    }
    paintYardTracks();
    /** Carve the groove from the ball's last painted point to where it is now (round-capped strokes, no gradients). */
    function paint(b) {
      const p = b.holder.position, x = (p.x - TRACK.x0) * TK, y = (p.z - TRACK.z0) * TK, w = b.r * TK;
      if (b.lx == null) { b.lx = x; b.ly = y + 0.01; }
      tg.lineCap = "round";
      seg(b, x, y, "source-over", "#cddcf3", w * 1.2, w * 0.05);              // packed center
      seg(b, x, y, "destination-over", "#9fb7de", w * 1.34, w * 0.07);        // shaded wall
      seg(b, x, y, "destination-over", "#bccdea", w * 1.46, w * 0.09);        // wall top
      seg(b, x, y, "destination-over", "rgba(255,255,255,0.85)", w * 1.66, w * 0.14);   // soft white rim, fading into the snow
      tg.globalCompositeOperation = "source-over"; if (SOFT) tg.filter = "none";
      b.lx = x; b.ly = y; trackDirty = true;
    }
    // size meter: a flat ring around the rolling ball that fills up and turns green at "perfect size"
    // (also the sparkly "start here" ring before the first drag). One mesh, one draw call, no per-frame allocation.
    const meterU = { uFill: { value: 0 }, uCol: { value: new THREE.Color(0x6fb8ff) }, uA: { value: 0 } };
    const meterGeo = own(new THREE.PlaneGeometry(2, 2));
    const meterMat = own(new THREE.ShaderMaterial({
      uniforms: meterU, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uFill; uniform vec3 uCol; uniform float uA; varying vec2 vUv;\nvoid main(){ vec2 d = vUv - 0.5; float r = length(d) * 2.0; if (r < 0.70 || r > 1.0) discard;\n float a = atan(d.x, -d.y) / 6.2831853 + 0.5; float on = step(a, uFill);\n float line = 1.0 - smoothstep(0.73, 0.76, r) + smoothstep(0.94, 0.97, r);\n vec3 c = mix(mix(vec3(0.93, 0.96, 1.0), uCol, on), vec3(0.11, 0.17, 0.31), line);\n float al = mix(mix(0.55, 1.0, on), 0.85, line) * smoothstep(1.0, 0.985, r) * smoothstep(0.70, 0.715, r);\n gl_FragColor = vec4(c, al * uA); }"
    }));
    const meter = E.mesh(meterGeo, meterMat, 0, 0.035, 0);
    meter.rotation.x = -Math.PI / 2; meter.renderOrder = 3; meter.visible = false; ctx.add(meter);
    // dotted ring where the next ball will sit, drawn at the size that fits (turns green when the rolling ball does)
    const ringCv = document.createElement("canvas"); ringCv.width = ringCv.height = 256;
    { const c = ringCv.getContext("2d"); c.lineCap = "round"; c.setLineDash([20, 27.1]); c.strokeStyle = "#fff"; c.lineWidth = 11; c.beginPath(); c.arc(128, 128, 120, 0, Math.PI * 2); c.stroke(); }
    const fitTex = own(new THREE.CanvasTexture(ringCv));
    const fitMat = own(new THREE.SpriteMaterial({ map: fitTex, transparent: true, depthTest: false, depthWrite: false }));
    const fitRing = new THREE.Sprite(fitMat); fitRing.renderOrder = 5; fitRing.visible = false; ctx.add(fitRing);
    // green glow around the rolling ball while it fits (its own mesh: the snow material is shared with the stack)
    const glowGeo = own(new THREE.SphereGeometry(1, 20, 14));
    const glowMat = own(new THREE.MeshBasicMaterial({ color: 0x34cf68, transparent: true, opacity: 0.34, depthWrite: false }));
    const glow = E.mesh(glowGeo, glowMat); glow.visible = false; ctx.add(glow);
    ctx.add(fx.pts);
    ctx.add(puffRings.mesh);
    ctx.add(halo.mesh);
    const sm = new THREE.Group(); sm.position.set(STAND.x, 0, STAND.z); ctx.add(sm);   // the snowman being built

    /* ----- balls + joyful squash-stretch spring state (zero per-frame allocs) ----- */
    const ballGeo = G.ball(), ballMat = E.vmat({ sparkle: true });
    livingFace = makeLivingFace(THREE, E, G, U, sm, ballMat);
    const balls = [];       // stacked: { holder, mesh, r, y, sqY, sqV }
    const smWobble = { rx: 0, rxV: 0, rz: 0, rzV: 0, t: 0 };
    function impulseStack(fromIdx, amp, vel, wx, wz) {
      const k = (E.reduceMotion || isCalm()) ? 0.38 : 1.0;
      const n = balls.length;
      for (let i = 0; i < n; i++) {
        const dist = fromIdx < 0 ? 0 : Math.abs(i - fromIdx);
        const w = dist === 0 ? 1.0 : Math.max(0.22, 1.0 / (1.0 + dist * 0.72));
        balls[i].sqY = Math.max(-0.34, Math.min(0.34, balls[i].sqY + amp * w * k));
        balls[i].sqV += vel * w * k;
      }
      if (!E.reduceMotion) {
        const wk = isCalm() ? 0.4 : 1.0;
        if (wx) smWobble.rxV += wx * wk;
        if (wz) smWobble.rzV += wz * wk;
      }
    }
    let cur = null;         // rolling: { holder, mesh, r, ... }
    const ballShadow = E.blobShadow(1); ctx.add(ballShadow); ballShadow.visible = false;
    const target = new THREE.Vector3(), dirS = new THREE.Vector3(0.72, 0, 0.69), axis = new THREE.Vector3(), q = new THREE.Quaternion(), tmpV = new THREE.Vector3();
    const kg = { x: 0, z: 0, r() {} };       // reused walk goal for the kid (no per-frame allocation)
    let dragging = false, spawnI = 0, fitPop = 0;
    function newBall(x, z, r) {
      const holder = new THREE.Group(), mesh = E.mesh(ballGeo, ballMat); mesh.scale.setScalar(r); mesh.rotation.set(U.rand(0, 6), U.rand(0, 6), 0);
      holder.add(mesh); holder.position.set(x, r * 0.95, z); ctx.add(holder);
      return rolling(holder, mesh, r);
    }
    function rolling(holder, mesh, r) { return { holder, mesh, r, r0: Math.min(r, R0), busy: false, crunch: 0, packAcc: 0, paintAcc: 0, sprayAcc: 0, ringAcc: 0, lx: null, ly: 0, said: false, warned: false, stackOnArrive: false, moving: false }; }
    const under = () => balls[balls.length - 1];

    /* ----- tiny tween system (driven by ctx.every, so it stops when the game ends) ----- */
    const tweens = [];
    function tween(dur, fn) { return new Promise((res) => tweens.push({ t: 0, dur, fn, res })); }
    const easeBack = (k) => { const s = 1.9, x = k - 1; return 1 + (s + 1) * x * x * x + s * x * x; };

    /* ----- HUD helpers ----- */
    const ballChip = () => { ctx.chips(null); ctx.chips([{ id: "balls", icon: "☃️", value: `${balls.length}/${MAX_BALLS}`, label: "snowballs" }]); };
    function rollActions() {
      if (phase !== "roll") return;
      const list = [];
      if (cur && !cur.busy && fitOf(cur.r, under()) > 0) list.push({ label: "🤏 Squish it smaller", kind: "white", onClick: squish });
      else if (cur && !cur.busy && cur.r >= (balls.length ? minFit(under()) : MIN_STACK)) list.push({ label: "⬆️ Stack it", kind: "white", onClick: () => tryStack() });
      if (cur && !cur.busy && balls.length) list.push({ label: "↩️ Take one off", kind: "white", onClick: unstack });
      if (balls.length >= 2) list.push({ label: "✨ Ready to decorate", kind: "green", onClick: () => endRoll() });
      ctx.actions(list);
    }

    /* ----- camera ----- */
    function stackTop() { const t = balls[balls.length - 1]; return t ? t.y + t.r : STAND_TOP; }
    const camP = [0, 0, 0], camL = [0, 0, 0]; let camFx = -0.5;
    /** Rolling view: low and close behind the field, drifting a little toward the ball. */
    function rollCam(snap) {
      const h = Math.max(0, stackTop() - 2.2);
      camP[0] = -0.1 + camFx; camP[1] = 7.2 + h * 0.55; camP[2] = 12.6 + h * 0.65;
      camL[0] = 0.35 + camFx * 1.05; camL[1] = 0.55 + h * 0.75; camL[2] = -1.0;
      ctx.camera(camP, camL, snap);
    }
    const fv = new THREE.Vector3(), fr = new THREE.Vector3(), fu = new THREE.Vector3(), fc = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
    /** Put a box (x0..x1 wide, y0..y1 tall, at depth z) into a screen region (fractions, y from the top),
        seen from angle az around Y (0 = from +z) and elevation el. */
    function frame(x0, x1, z, y0, y1, rx0, rx1, ry0, ry1, az, el, snap) {
      const tn = Math.tan(E.camera.fov * Math.PI / 360), asp = window.innerWidth / window.innerHeight;
      const hw = (x1 - x0) / 2, d = Math.max((y1 - y0) / (2 * tn * (ry1 - ry0)), hw / (tn * asp * (rx1 - rx0))) + hw * 0.35;
      const vh = 2 * d * tn, vw = vh * asp, ox = (0.5 - (rx0 + rx1) / 2) * vw, oy = ((ry0 + ry1) / 2 - 0.5) * vh;
      fv.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      fr.crossVectors(UPV, fv).normalize(); fu.crossVectors(fv, fr);
      fc.set((x0 + x1) / 2, (y0 + y1) / 2, z).addScaledVector(fr, ox).addScaledVector(fu, oy);
      camL[0] = fc.x; camL[1] = fc.y; camL[2] = fc.z; camP[0] = fc.x + fv.x * d; camP[1] = fc.y + fv.y * d; camP[2] = fc.z + fv.z * d;
      ctx.camera(camP, camL, snap);
    }
    const maxR = () => balls.reduce((m, b) => Math.max(m, b.r), 0.6);
    /* ----- kid walks around the stand, never through the snowman ----- */
    let route = 0;
    function kidTo(x, z) {
      const id = ++route, p = kid.root.position, R = STAND_R + 0.9, pts = [];
      const dx = x - p.x, dz = z - p.z, L2 = dx * dx + dz * dz || 1, t = U.clamp(((STAND.x - p.x) * dx + (STAND.z - p.z) * dz) / L2, 0, 1);
      if (Math.hypot(p.x + dx * t - STAND.x, p.z + dz * t - STAND.z) < R) {    // go round the front of the stand
        const a0 = Math.atan2(p.x - STAND.x, p.z - STAND.z), a1 = Math.atan2(x - STAND.x, z - STAND.z);
        [a0 * 0.5, 0, a1 * 0.5].forEach((a) => pts.push(STAND.x + Math.sin(a) * R, STAND.z + Math.cos(a) * R));
      }
      pts.push(x, z);
      let i = 0;
      const next = () => { if (id !== route || !ctx.alive) return Promise.resolve(); const px = pts[i], pz = pts[i + 1]; i += 2; return kid.walkTo(px, pz).then(() => (i < pts.length ? next() : undefined)); };
      return next();
    }

    /* ----- roll ----- */
    let endRollRes = null;
    function spawn() {
      const [x, z] = SPAWNS[spawnI++ % SPAWNS.length];
      cur = newBall(x, z, balls.length ? Math.min(R0, under().r * 0.72) : R0); target.set(x, 0, z);   // small stacks start with a small ball
      cur.mesh.scale.setScalar(0.01);
      const b = cur; b.busy = true;
      tween(0.4, (k) => b.mesh.scale.setScalar(b.r * Math.max(0.01, easeBack(k)))).then(() => { b.busy = false; rollActions(); });
      fx.burst(x, 0.3, z, 12, 0xffffff, "puff", 0.7);
      puffRings.emit(x, 0.04, z, 0.22, 0.92, 0.48, 0.68);
      sfx("pop"); sfxOpt("snowPack");
      ballShadow.visible = true; meter.visible = true; meterU.uA.value = 0;
    }
    function clampField(v) { v.x = U.clamp(v.x, FIELD.x0, FIELD.x1); v.z = U.clamp(v.z, FIELD.z0, FIELD.z1); return v; }
    const inZone = (x, z) => Math.hypot(x - STAND.x, z - STAND.z) < ZONE;
    ctx.onPointer((e) => {
      if (phase !== "roll" || !cur) return;
      if (e.type === "down") { const g = e.ground(0); if (!g) return; dragging = true; startGlow = false; if (!cur.busy) { target.copy(clampField(g)); cur.stackOnArrive = false; } hintEl.classList.remove("show"); }
      else if (e.type === "move" && dragging && !cur.busy) { const g = e.ground(0); if (g) target.copy(clampField(g)); }
      else if (e.type === "up" && dragging) {
        dragging = false; if (cur.busy) return;
        const p = cur.holder.position;
        if (inZone(p.x, p.z)) tryStack(); else if (inZone(target.x, target.z)) cur.stackOnArrive = true;
      }
    });
    function pushOutProps(pt, pad) {
      for (let i = 0; i < PROPS.length; i++) {
        const pr = PROPS[i], ox = pt.x - pr[0], oz = pt.z - pr[1], od = Math.hypot(ox, oz), mn = pr[2] + pad;
        if (od < mn) { const k = mn / Math.max(od, 0.001); pt.x = pr[0] + (od > 0.001 ? ox * k : 0); pt.z = pr[1] + (od > 0.001 ? oz * k : mn); }
      }
    }
    function rollStep(dt) {
      const b = cur, p = b.holder.position, dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.02) { if (b.moving) { b.moving = false; if (b.stackOnArrive) { b.stackOnArrive = false; tryStack(); } } return; }
      b.moving = true;
      const step = Math.min(d, Math.min(SPEED, 1.5 + d * 4) * dt), mx = dx / d * step, mz = dz / d * step;
      p.x += mx; p.z += mz;
      // don't roll through the snowman or workshop props: nudge gently around them
      if (balls.length && !b.stackOnArrive && !dragging) { const ox = p.x - STAND.x, oz = p.z - STAND.z, od = Math.hypot(ox, oz), min = STAND_R + b.r * 0.8; if (od < min && od > 0.001) { p.x = STAND.x + ox / od * min; p.z = STAND.z + oz / od * min; } }
      pushOutProps(p, b.r * 0.8);
      axis.set(mz, 0, -mx).normalize(); q.setFromAxisAngle(axis, step / b.r); b.mesh.quaternion.premultiply(q);
      if (b.r < RMAX) {
        const was = b.r, below = under();
        // A ball that fits stops at the biggest size that fits while it is being dragged or is bound for the stand,
        // so it can't outgrow the stack on the way. (A drag counts from the start: its end point isn't known yet.)
        const held = below && was <= maxFit(below) && (dragging || b.stackOnArrive || inZone(target.x, target.z));
        b.r = Math.min(held ? maxFit(below) : RMAX, b.r + step * GROW); b.mesh.scale.setScalar(b.r); p.y = b.r * 0.95;
        const fit = fitOf(b.r, below);
        if (fit !== fitOf(was, below) || (!below && was < MIN_STACK && b.r >= MIN_STACK)) rollActions();
        if (fit > 0 && !b.warned) { b.warned = true; sfx("bump"); ctx.banner("Now it’s too big. Tap Squish!", 3000, true); }
        b.packAcc += step; if (b.packAcc > 2.2) { b.packAcc = 0; sfx("snowPack"); }
        if (b.r >= RMAX) { fx.burst(p.x, p.y + b.r, p.z, 10, 0xffe48a, "spark"); sfx("ding"); sfx("snowPack"); if (fit <= 0) ctx.banner("That’s as big as it gets!", 2200); }
      }
      if (!b.said) sizeHint(b);
      b.paintAcc += step; if (b.paintAcc > 0.07) { b.paintAcc = 0; paint(b); }
      // snow spray kicked off the back and sides of the rolling ball
      b.sprayAcc += step; if (b.sprayAcc > 0.16 && step > 0.02) { b.sprayAcc = 0; const ux = mx / step, uz = mz / step, side = (Math.random() - 0.5) * 1.6 * b.r; fx.burst(p.x - ux * b.r * 0.75 - uz * side, 0.08, p.z - uz * b.r * 0.75 + ux * side, 2, 0xffffff, "puff", 0.32 + b.r * 0.22); }
      // plush snow-packing puff rings along the roll path (skipped in E.lite for speed)
      b.ringAcc += step;
      const ringGap = isCalm() ? 0.68 : 0.44;
      if (!E.lite && b.ringAcc > ringGap && step > 0.015) {
        b.ringAcc = 0;
        const ux = mx / step, uz = mz / step;
        puffRings.emit(p.x - ux * b.r * 0.48, 0.032, p.z - uz * b.r * 0.48, b.r * 0.48, b.r * 1.28, 0.52, isCalm() ? 0.38 : 0.52);
      }
      b.crunch += step; if (b.crunch > 1.15) { b.crunch = 0; sfx("crunch"); }
      // the kid walks behind the ball, pushing it
      dirS.x += (mx / step - dirS.x) * Math.min(1, dt * 7); dirS.z += (mz / step - dirS.z) * Math.min(1, dt * 7); dirS.y = 0; dirS.normalize();
      kg.x = U.clamp(p.x - dirS.x * (b.r + 0.55), FIELD.x0 - 1, FIELD.x1 + 1); kg.z = U.clamp(p.z - dirS.z * (b.r + 0.55), FIELD.z0 - 1, FIELD.z1 + 1.5);
      { const ox = kg.x - STAND.x, oz = kg.z - STAND.z, od = Math.hypot(ox, oz), mn = STAND_R + 0.55; if (od < mn) { const k = mn / Math.max(od, 0.001); kg.x = STAND.x + (od > 0.001 ? ox * k : -mn); kg.z = STAND.z + (od > 0.001 ? oz * k : 0); } }   // never on the stand
      pushOutProps(kg, 0.45);
      kid.goal = kg;
    }
    function sizeHint(b) {
      const below = under();
      if (fitOf(b.r, below) !== 0) return;
      b.said = true; perfect(b);
      ctx.banner(below ? "Just right! Tap the stand to stack it." : "Big enough for the bottom! Tap the stand.", 3200, true);
    }
    let startGlow = true;
    function perfect(b) {
      const p = b.holder.position;
      fx.burst(p.x, 0.25, p.z, 14, 0x7dffa8, "spark", 0.8 + b.r * 0.4);
      puffRings.emit(p.x, 0.04, p.z, b.r * 0.65, b.r * 1.65, 0.55, 0.6);
      fitPop = 1;
      sfx("chime");
    }
    /** Change the rolling ball's size in place, with a squash so it reads as packing or squishing. */
    function resize(b, r1) {
      const r0 = b.r, p = b.holder.position;
      fx.burst(p.x, p.y, p.z, 18, 0xffffff, "puff", 0.9);
      puffRings.emit(p.x, 0.04, p.z, r0 * 0.55, Math.max(r0, r1) * 1.58, 0.56, 0.78);
      return tween(0.5, (k) => { const r = r0 + (r1 - r0) * k, s = 1 - Math.sin(Math.PI * k) * 0.3, w = 1 / Math.sqrt(s); b.r = r; b.mesh.scale.setScalar(r); b.holder.scale.set(w, s, w); p.y = r * 0.95 * s; })
        .then(() => { b.holder.scale.set(1, 1, 1); });
    }
    async function tryStack() {
      const b = cur; if (!b || b.busy || phase !== "roll") return;
      const below = under(), fit = fitOf(b.r, below);
      if (below && fit < 0) { ctx.banner("Roll it a little bigger first!", 2400, true); kid.react("oops"); return; }
      if (fit > 0) return tooBig(b);   // same size or bigger: a column, not a snowman
      b.busy = true; ctx.actions([]); hintEl.classList.remove("show"); meter.visible = false;
      const packed = fit < 0;          // a small bottom ball is grown for the kid, never refused
      if (packed) { dragging = false; sfx("snowPack"); ctx.banner("Make a big one for the bottom! Packing on more snow.", 2400, true); await resize(b, BOTTOM_MIN); await ctx.wait(0.4); if (phase !== "roll") return; }
      const p = b.holder.position, x0 = p.x, z0 = p.z, y0 = p.y;
      const y1 = below ? below.y + below.r * 0.78 + b.r * 0.8 : STAND_TOP + b.r * 0.9, x1 = STAND.x, z1 = STAND.z, lift = 1.1 + Math.max(0, y1 - y0) * 0.35;
      kid.speed = 5; kid.walkTo(STAND.x - STAND_R - 1.7, STAND.z + 1.2).then(() => kid.faceTo(Math.atan2(STAND.x - kid.root.position.x, STAND.z - kid.root.position.z)));
      sfx("whoosh");
      await tween(0.6, (k) => { const e = k * k * (3 - 2 * k); p.set(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e + Math.sin(Math.PI * k) * lift, z0 + (z1 - z0) * e); b.mesh.rotation.x += 0.08; });
      sm.add(b.holder); b.holder.position.set(0, y1, 0); ballShadow.visible = false;
      const ball = { holder: b.holder, mesh: b.mesh, r: b.r, y: y1, sqY: 0, sqV: 0 }; balls.push(ball); cur = null;
      sfx("bump"); sfx("snowPack"); sfx("combo", balls.length);
      if (balls.length >= 3) tween(0.14, () => {}).then(() => { if (ctx.alive) { sfxOpt("chime"); sfx("sparkle"); } });
      fx.burst(STAND.x, y1 - b.r * 0.85, STAND.z + 0.2, 16, 0xffffff, "puff", 0.6 + b.r * 0.5);
      puffRings.emit(STAND.x, y1 - b.r * 0.78, STAND.z, b.r * 0.52, b.r * 1.92, 0.6, 0.84);
      puffRings.emit(STAND.x, 0.04, STAND.z, STAND_R * 0.62, STAND_R * 1.52, 0.66, 0.58);
      kid.react(balls.length === 1 ? "cheer" : "hop");
      ballChip();
      impulseStack(balls.length - 1, -0.26, -1.35, 0.14, (balls.length % 2 ? 1 : -1) * 0.24);
      rollCam(false);
      const n = balls.length;
      if (n >= MAX_BALLS) { await ctx.wait(0.8); ctx.banner("Five snowballs! What a tall snowman!", 2600, true); await ctx.wait(1.2); endRoll(); return; }
      ctx.banner(n === 1 ? (packed ? "A big bottom! Now roll a smaller one for on top." : "Now roll a smaller one for on top!") : n === 2 ? "A snowman! Add more, or tap Ready to decorate." : `${n} snowballs! Keep going, or decorate.`, 3200, true);
      await ctx.wait(0.8); if (phase !== "roll") return; kid.speed = 7.5; spawn();
    }
    async function tooBig(b) {
      b.busy = true; b.stackOnArrive = false; dragging = false; ctx.actions([]);
      ctx.banner("Too big for on top! Tap Squish.", 3800, true); sfx("bump"); kid.react("oops");
      // bounce away from the stand toward the middle of the field (never into the bench), two hops, rolling as it goes
      const p = b.holder.position, x0 = p.x, z0 = p.z, cx = -0.6, cz = 0.9, vx = cx - STAND.x, vz = cz - STAND.z, vd = Math.hypot(vx, vz), dd = ZONE + b.r + 1.1;
      const x1 = U.clamp(STAND.x + vx / vd * dd, FIELD.x0, FIELD.x1), z1 = U.clamp(STAND.z + vz / vd * dd, FIELD.z0, FIELD.z1);
      kid.goal = null; kid.speed = 6; kid.walkTo(STAND.x - 0.2, STAND.z + STAND_R + 1.25).then(() => { if (ctx.alive && cur === b) kid.faceTo(Math.atan2(p.x - kid.root.position.x, p.z - kid.root.position.z)); });
      axis.set(z1 - z0, 0, -(x1 - x0)).normalize(); const spin = Math.hypot(x1 - x0, z1 - z0) / b.r / 30;
      await tween(0.75, (k) => { const e = 1 - (1 - k) * (1 - k); p.x = x0 + (x1 - x0) * e; p.z = z0 + (z1 - z0) * e; p.y = b.r * 0.95 + (k < 0.55 ? Math.sin(Math.PI * k / 0.55) * 0.55 : Math.sin(Math.PI * (k - 0.55) / 0.45) * 0.2); q.setFromAxisAngle(axis, spin * (1 - k)); b.mesh.quaternion.premultiply(q); if (k > 0.54 && k < 0.58) { fx.burst(p.x, 0.1, p.z, 6, 0xffffff, "puff", 0.5); puffRings.emit(p.x, 0.04, p.z, b.r * 0.42, b.r * 1.18, 0.42, 0.58); } });
      fx.burst(p.x, 0.1, p.z, 8, 0xffffff, "puff", 0.6); puffRings.emit(p.x, 0.04, p.z, b.r * 0.45, b.r * 1.35, 0.48, 0.68); sfx("snowPack");
      target.set(p.x, 0, p.z); b.lx = null; b.busy = false; kid.speed = 7.5; rollActions();
    }
    async function squish() {
      const b = cur, below = under(); if (!b || b.busy || !below) return;
      b.busy = true; b.stackOnArrive = false; dragging = false; ctx.actions([]); sfx("snowPack");
      await resize(b, goalR(below));
      const p = b.holder.position; target.set(p.x, 0, p.z); b.said = true; b.warned = false; b.busy = false; sfx("pop"); perfect(b);   // stay put, or it rolls on and outgrows the fit again
      ctx.banner("Now it fits! Tap the stand to stack it.", 2600, true); rollActions();
    }
    /** Undo a stack: the top ball hops back down and is the rolling ball again (the unused one goes away). */
    async function unstack() {
      const old = cur; if (!old || old.busy || phase !== "roll" || !balls.length) return;
      dragging = false; ctx.actions([]); sfx("whoosh");
      const op = old.holder.position; fx.burst(op.x, op.y, op.z, 14, 0xffffff, "puff", 0.7); puffRings.emit(op.x, 0.04, op.z, old.r * 0.45, old.r * 1.25, 0.45, 0.6); E.dispose(old.holder);
      const o = balls.pop(), b = rolling(o.holder, o.mesh, o.r); cur = b; b.busy = true; b.said = true;
      const p = b.holder.position, [x1, z1] = SPAWNS[0], y0 = o.y, y1 = b.r * 0.95;
      ctx.add(b.holder); b.holder.scale.set(1, 1, 1); p.set(STAND.x, y0, STAND.z); target.set(x1, 0, z1);
      ballChip(); ballShadow.visible = true; meter.visible = true; meterU.uA.value = 0;
      if (balls.length) impulseStack(balls.length - 1, 0.14, 0.9, -0.08, 0);
      await tween(0.6, (k) => { const e = k * k * (3 - 2 * k); p.set(STAND.x + (x1 - STAND.x) * e, y0 + (y1 - y0) * e + Math.sin(Math.PI * k) * 1.4, STAND.z + (z1 - STAND.z) * e); b.mesh.rotation.x -= 0.08; });
      b.busy = false; sfx("snowPack"); puffRings.emit(x1, 0.04, z1, b.r * 0.45, b.r * 1.32, 0.48, 0.65); rollActions();
      ctx.banner("Took one off! Roll it, or tap the stand to put it back.", 3000, true);
    }
    function endRoll() {
      if (phase !== "roll" || balls.length < 2) return;
      setPhase("ready"); ctx.actions([]); dragging = false; meter.visible = false;
      if (cur) { const b = cur, p = b.holder.position; cur = null; fx.burst(p.x, p.y, p.z, 20, 0xffffff, "puff", 1 + b.r * 0.5); sfx("whoosh"); ballShadow.visible = false; tween(0.3, (k) => b.holder.scale.setScalar(Math.max(0.01, 1 - k))).then(() => E.dispose(b.holder)); }
      if (endRollRes) endRollRes();
    }

    /* ----- question view: snowman + kid sit fully above the question card. Game time is paused while the card is
       open (dt = 0), so this polls on wall-clock time and reframes when the card's top edge moves (each question's
       card can be a different height). ----- */
    let askTop = -1, askPoll = 0;
    function askFrame() {
      const now = performance.now(); if (now - askPoll < 250) return; askPoll = now;
      const c = document.getElementById("qCard"), H = window.innerHeight;
      if (!c || !c.classList.contains("open")) return;
      const top = c.getBoundingClientRect().top;
      if (!(top > 0) || Math.abs(top - askTop) < 14) return;
      askTop = top;
      const KX = STAND.x + STAND_R + 0.95;
      frame(STAND.x - Math.max(maxR(), 1.2), KX + 0.5, STAND.z, -0.4, stackTop() + 0.25, 0.2, 0.8, 0.12, U.clamp(top / H - 0.04, 0.3, 0.6), 0.12, 0.2, false);
    }

    /* ----- per-frame ----- */
    const scr = new THREE.Vector3(); let ringT = 0, glowT = 0, zoomT = 0, zoomBack = null, celebSparkT = 0;
    const placed = {}, meshes = {};
    const DECO_KEYS = ["eyes", "nose", "mouth", "muffs", "hat", "scarf", "buttons", "arms"];
    ctx.every((dt) => {
      const calm = isCalm(), rm = !!E.reduceMotion;
      for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(k); if (k >= 1) { tweens.splice(i, 1); tw.res(); } }
      fx.update(dt);
      puffRings.update(dt, calm, rm);
      // update joyful squash-stretch springs on stacked snowballs (zero per-frame allocs)
      if (balls.length) {
        const dtC = Math.min(dt, 0.05);
        smWobble.t += dtC;
        const assembled = balls.length >= 2 && phase !== "roll";
        const breathAmp = (assembled && !rm) ? (calm ? 0.008 : 0.015) : 0;
        const stiff = 165, damp = 10.5;
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i];
          if (b.sqY !== 0 || b.sqV !== 0) {
            const acc = -stiff * b.sqY - damp * b.sqV;
            b.sqV += acc * dtC; b.sqY += b.sqV * dtC;
            if (Math.abs(b.sqY) < 0.0008 && Math.abs(b.sqV) < 0.004) { b.sqY = 0; b.sqV = 0; }
          }
          const breath = breathAmp ? breathAmp * Math.sin(smWobble.t * 2.15 - i * 0.45) : 0;
          const sy = Math.max(0.62, Math.min(1.42, 1 + b.sqY + breath));
          const w = 1 / Math.sqrt(sy);
          b.holder.scale.set(w, sy, w);
          b.holder.position.y = b.y - b.r * (1 - sy);
        }
        if (smWobble.rx !== 0 || smWobble.rxV !== 0 || smWobble.rz !== 0 || smWobble.rzV !== 0) {
          const ws = 95, wd = 7.8;
          smWobble.rxV += (-ws * smWobble.rx - wd * smWobble.rxV) * dtC;
          smWobble.rx += smWobble.rxV * dtC;
          smWobble.rzV += (-ws * smWobble.rz - wd * smWobble.rzV) * dtC;
          smWobble.rz += smWobble.rzV * dtC;
          if (Math.abs(smWobble.rx) < 0.0005 && Math.abs(smWobble.rxV) < 0.003) { smWobble.rx = 0; smWobble.rxV = 0; }
          if (Math.abs(smWobble.rz) < 0.0005 && Math.abs(smWobble.rzV) < 0.003) { smWobble.rz = 0; smWobble.rzV = 0; }
          sm.rotation.x = rm ? 0 : Math.max(-0.075, Math.min(0.075, smWobble.rx));
          sm.rotation.z = rm ? 0 : Math.max(-0.075, Math.min(0.075, smWobble.rz));
        }
        // accessories follow torso/head squash offset + spring snap-in
        const headB = balls[balls.length - 1], bodyB = balls.length >= 2 ? balls[balls.length - 2] : headB;
        const headDy = headB.holder.position.y - headB.y;
        const bodyDy = bodyB.holder.position.y - bodyB.y;
        for (let i = 0; i < DECO_KEYS.length; i++) {
          const k = DECO_KEYS[i], d = meshes[k];
          if (!d || d.removing) continue;
          const fdy = (k === "buttons" || k === "arms") ? bodyDy : k === "scarf" ? (headDy + bodyDy) * 0.5 : headDy;
          d.mesh.position.y = d.baseY + fdy;
          if (d.popped && (d.sq !== 0 || d.sqV !== 0)) {
            const acc = -215 * d.sq - 13.5 * d.sqV;
            d.sqV += acc * dtC; d.sq += d.sqV * dtC;
            if (Math.abs(d.sq) < 0.001 && Math.abs(d.sqV) < 0.005) { d.sq = 0; d.sqV = 0; }
            const sy = Math.max(0.2, 1 + d.sq), w = 1 / Math.sqrt(sy);
            d.mesh.scale.set(d.s0 * w, d.s0 * sy, d.s0 * w);
          }
        }
        // living blink + warm rosy cheeks when assembled
        if (assembled && livingFace) {
          livingFace.ensure(headB, featK(headB.r, REF_HEAD));
          const hasFace = !!(placed.eyes || placed.nose || placed.mouth);
          const blushGoal = (phase === "photo" || phase === "done") ? 0.78 : phase === "decorate" ? (hasFace ? 0.6 : 0.36) : 0.24;
          const headSy = headB.holder.scale.y, headW = headB.holder.scale.x;
          livingFace.update(dtC, headB, headSy, headW, headDy, !!placed.eyes, blushGoal, calm, rm);
        }
        // golden snow-glitter halo behind the snowman
        const hMid = (stackTop() + STAND_TOP) * 0.5;
        const hScale = Math.max(4.4, (stackTop() - STAND_TOP) * 2.15 + 2.0);
        halo.update(dt, E.camera.position, STAND.x, hMid, STAND.z, hScale, Math.max(0.55, maxR() * 0.7), calm, rm);
        if ((phase === "photo" || phase === "done") && !E.lite && !rm && !calm) {
          celebSparkT += dt;
          if (celebSparkT > 0.65) {
            celebSparkT = 0;
            const a = Math.random() * 6.283, rr = maxR() * 1.15 + 0.45;
            fx.burst(STAND.x + Math.cos(a) * rr, hMid + (Math.random() - 0.5) * 1.5, STAND.z + Math.sin(a) * 0.4, 2, 0xffdf7a, "spark", 0.55);
          }
        }
      }
      if (phase === "roll" && cur) {
        if (!cur.busy) rollStep(dt);
        if (fitPop > 0) {
          fitPop = Math.max(0, fitPop - dt * 3.8);
          if (!cur.busy && !rm) {
            const p0 = Math.sin(Math.PI * fitPop) * 0.14;
            const sy = 1 + p0, w = 1 / Math.sqrt(sy);
            cur.holder.scale.set(w, sy, w);
          }
        }
        const p = cur.holder.position; ballShadow.position.set(p.x, 0.02, p.z); ballShadow.scale.setScalar(cur.r * 0.95);
        if (!cur.moving && !kid.goal && !cur.busy) { const kp = kid.root.position; kid.faceTo(Math.atan2(p.x - kp.x, p.z - kp.z)); }
        if (hintEl.classList.contains("show")) { scr.set(p.x, p.y + cur.r * 0.2, p.z).project(E.camera); hintEl.style.left = ((scr.x + 1) / 2 * window.innerWidth).toFixed(0) + "px"; hintEl.style.top = Math.min((1 - scr.y) / 2 * window.innerHeight, window.innerHeight - hintEl.offsetHeight * 1.08 - 6).toFixed(0) + "px"; }
        ringT += dt;
        const below = under(), fit = fitOf(cur.r, below), fits = fit === 0 && !cur.busy;
        glow.visible = fits; if (fits) { glow.position.copy(p); glow.scale.setScalar(cur.r * 1.08); }
        { const rf = goalR(below), y = below ? below.y + below.r * 0.78 + rf * 0.8 : STAND_TOP + rf * 0.9;
          fitRing.visible = true; fitRing.position.set(STAND.x, y, STAND.z); fitRing.scale.setScalar(rf * 2.15); fitMat.color.setHex(fits ? 0x1fa750 : 0x1d2b4f); }
        const ready = fit === 0, near = inZone(p.x, p.z) || (dragging && inZone(target.x, target.z));
        ringMat.opacity = ready ? (near ? 1 : 0.6 + 0.3 * Math.sin(ringT * 4)) : 0;
        if (meter.visible) {
          const lo = minFit(below), big = fit > 0;
          const fill = big || startGlow || fit === 0 ? 1 : U.clamp((cur.r - cur.r0) / Math.max(0.01, lo - cur.r0), 0, 1), good = !big && !startGlow && fit === 0;
          meterU.uFill.value += (fill - meterU.uFill.value) * Math.min(1, dt * 10);
          meterU.uCol.value.setHex(startGlow ? 0xffc93a : big ? 0xff6a3d : good ? 0x34cf68 : 0x5aaeff);
          meterU.uA.value = Math.min(startGlow ? 0.85 + 0.15 * Math.sin(ringT * 5) : 1, meterU.uA.value + dt * 3);
          meter.position.set(p.x, 0.035, p.z); meter.scale.setScalar((cur.r * 1.45 + 0.22) * (good ? 1 + 0.04 * Math.sin(ringT * 8) : 1));
          if (startGlow && (glowT += dt) > 0.45) { glowT = 0; const a = Math.random() * 6.283, R = cur.r * 1.45 + 0.2; fx.burst(p.x + Math.cos(a) * R, 0.12, p.z + Math.sin(a) * R, 2, 0xffe48a, "spark", 0.45); }
        }
      } else {
        fitRing.visible = glow.visible = false;
        if (ringMat.opacity) ringMat.opacity = Math.max(0, ringMat.opacity - dt * 2);
      }
      if (phase === "roll" && cur) { camFx += (U.clamp((cur.holder.position.x - 0.4) * 0.25, -1.5, 1.2) - camFx) * Math.min(1, dt * 1.2); rollCam(false); }
      if (phase === "ask") askFrame();
      if (zoomT > 0 && (zoomT -= dt) <= 0 && zoomBack) zoomBack();
      trackT += dt; if (trackDirty && trackT > 0.09) { trackDirty = false; trackT = 0; trackTex.needsUpdate = true; }
    });

    /* ----- test hook ----- */
    const isReqItem = (r) => (r.s === "*" ? !!placed[r.k] : placed[r.k] === r.s);
    const isThemeMatched = () => theme.req.every(isReqItem);
    const isReqOpt = (k, s) => theme.req.some((r) => r.k === k && (r.s === "*" || r.s === s));
    const toScr = (x, y, z) => { tmpV.set(x, y, z).project(E.camera); return { x: Math.round((tmpV.x + 1) / 2 * window.innerWidth), y: Math.round((1 - tmpV.y) / 2 * window.innerHeight) }; };
    if (T) Object.assign(T, {
      phase, theme: theme.id, themeMatched: isThemeMatched,
      at: (x, z) => toScr(x, 0, z), stand: () => toScr(STAND.x, 0.3, STAND.z),
      ball: () => (cur ? toScr(cur.holder.position.x, cur.holder.position.y, cur.holder.position.z) : null),
      grow: (r) => { if (cur) { cur.r = r; cur.mesh.scale.setScalar(r); cur.holder.position.y = r * 0.95; rollActions(); } },
      info: () => ({ phase, theme: theme.id, themeMatched: isThemeMatched(), balls: balls.map((b) => +b.r.toFixed(2)), cur: cur ? +cur.r.toFixed(2) : 0, fit: cur ? fitOf(cur.r, under()) : null, calls: E.renderer.info.render.calls, tris: E.renderer.info.render.triangles })
    });

    /* ===== 1. intro + rolling ===== */
    kid.speed = 7.5; kid.place(-2.35, 0.9, 0.81);
    rollCam(true);
    ballChip();
    await ctx.wait(0.5);
    setPhase("roll"); spawn();
    themeEl.classList.add("show");
    ctx.banner("Tap the snow or drag the ball to roll it. It gets bigger!", 4200, true);
    await ctx.wait(0.45); hintEl.classList.add("show");
    await new Promise((r) => { endRollRes = r; });

    /* ===== 2. question break ===== */
    themeEl.classList.remove("show");
    kid.speed = 3.4; hintEl.classList.remove("show"); ringMat.opacity = 0;
    const KID_DX = STAND.x + STAND_R + 0.95, KID_DZ = STAND.z + 0.6;     // kid's spot: right of the stand, outside the zoom camera
    kidTo(KID_DX, KID_DZ).then(() => { if (ctx.alive) kid.faceTo(-1.15); });
    // the whole snowman centered below the banner, kid beside it
    const introCam = (y0, y1) => frame(STAND.x - Math.max(maxR(), 1.2), KID_DX + 0.5, STAND.z, -0.4, stackTop() + 0.25, 0.2, 0.8, y0, y1, 0.12, 0.2, false);
    introCam(window.innerWidth / window.innerHeight > 1.15 ? 0.3 : 0.26, 0.9);
    ctx.chips(null);          // the snowball count is done; nothing of the game HUD should sit over the question card
    ctx.banner("Answer questions to unlock decorations!", 0, "Answer questions to unlock more decorations! You already have 2 free picks.");
    await ctx.wait(1.9);
    // banner off well before the card opens (no faded ghost behind it), camera already gliding to the question view
    ctx.banner("");
    introCam(0.12, 0.46);
    await ctx.wait(0.7);
    setPhase("ask");
    const qr = await ctx.ask({ count: SD.Q.breakCount(QCOUNT) });
    const correct = qr.correct || 0, total = qr.total || 0, picksTotal = 2 + correct;

    /* ===== 3. decorate ===== */
    setPhase("decorate");
    const head = balls[balls.length - 1], body = balls[balls.length - 2];
    let picksLeft = T && T.picks ? T.picks : picksTotal;
    const used = () => Object.keys(placed).length;
    ctx.chips(null);         // picks are shown once, in the tray header
    trayEl.innerHTML = `<div class="sm-picks"><span class="n"></span><span class="t"></span><span class="dots"></span></div>` +
      `<div class="sm-req"><span class="sm-req-h">${theme.icon} ${U.esc(theme.name)}</span><div class="sm-req-pills"></div><span class="sm-req-b">✨</span></div>` +
      `<div class="sm-tip">Tap to add. Tap again to take it off.</div><div class="sm-grid">` +
      CATS.map((c) => `<div class="sm-row${c.opts.length === 1 ? " one" : ""}" data-cat="${c.k}"><span class="sm-lbl">${c.label}</span>${c.opts.map((o) => `<button class="sm-opt${isReqOpt(c.k, o.s) ? " req" : ""}" data-k="${c.k}" data-s="${o.s}" aria-label="${o.name}" title="${o.name}">${o.icon}</button>`).join("")}</div>`).join("") + "</div>";
    const picksEl = trayEl.querySelector(".sm-picks"), reqEl = trayEl.querySelector(".sm-req"), reqPillsEl = reqEl.querySelector(".sm-req-pills"), reqBadgeEl = reqEl.querySelector(".sm-req-b");
    function renderTray(bump) {
      picksEl.querySelector(".n").textContent = picksLeft;
      picksEl.querySelector(".t").textContent = picksLeft === 1 ? "pick left" : "picks left";
      picksEl.querySelector(".dots").innerHTML = "★".repeat(picksLeft) + `<i>${"★".repeat(used())}</i>`;
      if (bump) { picksEl.classList.remove("bump"); void picksEl.offsetWidth; picksEl.classList.add("bump"); }
      const matched = isThemeMatched();
      reqEl.classList.toggle("done", matched);
      reqPillsEl.innerHTML = theme.req.map((r) => { const ok = isReqItem(r); return `<span class="sm-req-p${ok ? " ok" : ""}">${ok ? "✓ " : ""}${U.esc(r.label)}</span>`; }).join("");
      reqBadgeEl.textContent = matched ? "✓ ✨" : "✨";
      trayEl.querySelectorAll(".sm-opt").forEach((b) => b.classList.toggle("on", placed[b.dataset.k] === b.dataset.s));
      trayEl.querySelectorAll(".sm-row").forEach((r) => r.classList.toggle("locked", !picksLeft && !placed[r.dataset.cat]));
    }
    const tipEl = trayEl.querySelector(".sm-tip"), TIP = tipEl.textContent;
    function note(t) { tipEl.textContent = t; tipEl.classList.remove("note"); void tipEl.offsetWidth; tipEl.classList.add("note"); say(t); clearTimeout(tipT); tipT = setTimeout(() => { tipEl.textContent = TIP; tipEl.classList.remove("note"); }, 3600); }
    renderTray(false);
    trayEl.addEventListener("click", (e) => { const b = e.target.closest(".sm-opt"); if (b && phase === "decorate") choose(b.dataset.k, b.dataset.s, b); });

    /** Build a decoration mesh, placed and scaled on the snowman. Returns { mesh, s0, wx, wy, wz } (world spot for sparkles). */
    function buildDeco(k, s) {
      const H = head, B = body, kH = featK(H.r, REF_HEAD); let geo, pos, s0 = 1, rotZ = 0;
      const mat = E.vmat({ sparkle: false });
      if (k === "eyes") { geo = G.eyes(kH); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "nose") { geo = G.nose(kH); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "mouth") { geo = G.mouth(kH); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "muffs") { geo = G.muffs(); pos = [0, H.y + H.r * 0.05, 0]; s0 = H.r; }
      else if (k === "hat") {
        if (s === "beanie") { geo = G.beanie(); pos = [0, H.y, 0]; s0 = H.r; rotZ = 0.08; }
        else { geo = s === "crown" ? G.crown() : G.top(); pos = [0, H.y + H.r * 0.8, 0]; s0 = H.r * (s === "crown" ? 1.12 : 1.2) * Math.min(1.25, kH); rotZ = 0.12; }
      }
      else if (k === "buttons") { const list = balls.length >= 4 ? [B, balls[balls.length - 3]] : [B]; geo = G.buttons(s, list); pos = [0, B.y, 0]; }
      else if (k === "arms") { geo = G.arms(B); pos = [0, B.y, 0]; }
      else if (k === "scarf") { geo = G.scarf(SCARF[s][0], H, B); pos = [0, H.y - H.r * 0.62, 0]; }
      const mesh = E.mesh(geo, mat, pos[0], pos[1], pos[2]); mesh.rotation.z = rotZ; mesh.scale.setScalar(0.001); sm.add(mesh);
      const wy = k === "hat" ? pos[1] + H.r * 0.5 : k === "buttons" || k === "arms" ? B.y + B.r * 0.3 : pos[1];
      return { mesh, s0, baseY: pos[1], sq: 0, sqV: 0, popped: false, removing: false, k, wx: STAND.x, wy, wz: STAND.z + (k === "arms" ? 0 : (k === "buttons" ? B.r : H.r) * 0.9) };
    }
    function removeDeco(k) {
      const d = meshes[k]; if (!d) return; delete meshes[k]; d.removing = true;
      tween(0.22, (t) => d.mesh.scale.setScalar(Math.max(0.001, d.s0 * (1 - t)))).then(() => E.dispose(d.mesh));
    }
    /* decorate camera: the whole snowman (and the kid) right of the tray; a tap zooms to the part being dressed,
       then the camera eases back after ~1.2 s */
    const trayR = () => Math.min(0.46, (trayEl.offsetLeft + trayEl.offsetWidth + 18) / window.innerWidth);
    function decoCam(snap) {
      const hatH = placed.hat ? head.r * (placed.hat === "beanie" ? 0.5 : 1.3) : 0.15, armW = placed.arms ? body.r * 0.82 + 1.3 : 0, w = Math.max(maxR(), armW);
      frame(STAND.x - w, Math.max(KID_DX + 0.5, STAND.x + w), STAND.z, 0, stackTop() + hatH, trayR(), 0.98, 0.12, 0.86, 0.1, 0.2, snap);
    }
    function zoomTo(k) {
      const H = head, B = body; let w, y0, y1;
      if (k === "buttons" || k === "arms") {
        const lowB = k === "buttons" && balls.length >= 4 ? balls[balls.length - 3] : B;
        w = k === "arms" ? B.r * 0.82 + 1.45 : B.r * 1.2; y0 = lowB.y - lowB.r * (k === "buttons" ? 0.8 : 0.9); y1 = B.y + B.r * (k === "arms" ? 1.7 : 1.05);
      } else { w = H.r * (k === "muffs" ? 1.7 : k === "scarf" ? 1.8 : 1.5); y0 = H.y - H.r * (k === "scarf" ? 2.0 : 1.5); y1 = H.y + H.r * (k === "hat" ? 2.7 : 1.6); }
      frame(STAND.x - w, STAND.x + w, STAND.z, y0, y1, trayR(), 0.98, 0.17, 0.83, 0.04, k === "buttons" || k === "arms" ? 0.2 : 0.12, false);
      zoomT = 1.55;
    }
    // the kid looks up at the snowman and claps for every decoration (pose hook: no kid.update replacement)
    const CLAP = 0.95; let clapT = 0, lookUp = 0;
    kid.poseHook = (kk, dt) => {
      lookUp += ((phase === "decorate" ? 1 : 0) - lookUp) * Math.min(1, dt * 3);
      if (!kk.act && kk.head && kk.head.rotation) kk.head.rotation.x -= 0.34 * lookUp;
      if (clapT > 0) {
        clapT = Math.max(0, clapT - dt);
        if (kk.arms && kk.arms[0] && kk.arms[1]) {
          const env = Math.min(1, (CLAP - clapT) / 0.12, clapT / 0.18), c = 0.12 + 0.34 * (0.5 + 0.5 * Math.sin(kk.t * 24)), a0 = kk.arms[0].rotation, a1 = kk.arms[1].rotation;
          a0.x += (-1.2 - a0.x) * env; a1.x += (-1.2 - a1.x) * env; a0.z += (c - a0.z) * env; a1.z += (-c - a1.z) * env;
        }
      }
    };
    function choose(k, s, btn) {
      const opt = CATS.find((c) => c.k === k).opts.find((o) => o.s === s);
      if (btn) { btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
      if (placed[k] === s) {      // take it off, get the pick back
        delete placed[k]; picksLeft++; removeDeco(k); sfx("whoosh"); impulseStack(balls.length - 1, 0.08, 0.55, 0, 0); renderTray(true); return;
      }
      const wasMatched = isThemeMatched();
      if (!placed[k]) {
        if (picksLeft <= 0) { btn.classList.remove("shake"); void btn.offsetWidth; btn.classList.add("shake"); sfx("wrong"); note("No picks left! Tap one you used to take it off."); return; }
        picksLeft--;
      } else removeDeco(k);        // swapping a style in the same group is free
      placed[k] = s;
      const nowMatched = isThemeMatched(), streak = Math.min(8, used());
      const d = buildDeco(k, s); meshes[k] = d;
      zoomTo(k);
      tween(E.reduceMotion ? 0.01 : 0.25, () => {}).then(() => {     // pop in once the camera is on its way
        if (meshes[k] !== d || !ctx.alive) return;
        d.popped = true;
        if (E.reduceMotion) { d.sq = 0; d.sqV = 0; d.mesh.scale.setScalar(d.s0); }
        else { d.sq = -0.52; d.sqV = 6.8; d.mesh.scale.set(d.s0 * 1.44, d.s0 * 0.48, d.s0 * 1.44); }
        // joyful squash-stretch reaction on torso/head when each accessory snaps in
        const topI = balls.length - 1, bodyI = Math.max(0, topI - 1);
        if (k === "hat") { impulseStack(topI, -0.22, -1.1, 0.08, (Math.random() - 0.5) * 0.24); puffRings.emit(STAND.x, head.y + head.r * 0.72, STAND.z, head.r * 0.35, head.r * 1.35, 0.48, 0.55); sfxOpt("chime"); if (livingFace) livingFace.triggerBlink(false); }
        else if (k === "nose") { impulseStack(topI, -0.1, -0.6, -0.22, 0); if (livingFace) livingFace.triggerBlink(false); }
        else if (k === "scarf") { impulseStack(bodyI, -0.14, -0.8, 0, 0.14); impulseStack(topI, 0.08, 0.4, 0, 0); sfxOpt("whoosh"); }
        else if (k === "buttons") { impulseStack(bodyI, 0.12, 0.75, 0.1, 0); }
        else if (k === "arms") { impulseStack(bodyI, -0.12, -0.7, 0, 0.18); sfxOpt("whoosh"); }
        else { impulseStack(topI, -0.12, -0.65, 0, 0.1); if (livingFace && (k === "eyes" || k === "muffs")) livingFace.triggerBlink(false); }
        sfx("pop"); fx.burst(d.wx, d.wy, d.wz, 16, k === "hat" && s === "crown" ? 0xffd34a : 0xffe48a, "spark", 0.9);
        tween(0.12, () => {}).then(() => {
          if (!ctx.alive) return;
          sfx("combo", streak); sfx("sparkle");
          if (!wasMatched && nowMatched) {
            fx.burst(STAND.x, head.y + head.r * 0.4, STAND.z + 0.35, 22, 0xffcf4a, "spark", 1.15);
            halo.triggerPulse(0.72, 1.55);
            impulseStack(topI, 0.16, 1.5, 0.14, 0.22);
            if (livingFace) livingFace.triggerBlink(true);
            tween(0.16, () => {}).then(() => { if (ctx.alive) { sfxOpt("chime"); sfx("combo", Math.min(11, streak + 3)); sfx("sparkle"); } });
          }
        });
      });
      renderTray(true);
      if (!wasMatched && nowMatched) { kid.react("hop"); note(`✨ ${theme.name}! You matched the request!`); }
      else { say(opt.name); if (!picksLeft) note("All picks used! Take a photo when you’re ready. 📸"); }
    }

    await ctx.wait(0.4);
    E.camSpeed = 4; decoCam(false);
    zoomBack = () => { decoCam(false); clapT = CLAP; };     // camera eases back and the kid claps for the new decoration
    kidTo(KID_DX, KID_DZ).then(() => { if (ctx.alive) kid.faceTo(-1.15); });
    trayEl.classList.add("open");
    const pickMsg = correct ? `${correct} right! ${picksTotal} picks!` : `${picksTotal} picks. Let’s decorate!`;
    ctx.banner(pickMsg, 3600, `${correct ? `You got ${correct} right, so you` : "You"} get ${picksTotal} decoration picks. Optional goal: ${theme.name}, ${theme.reqLabel}!`);
    if (correct >= 2) { sfx("cheer"); kid.react("cheer"); }
    await new Promise((res) => {
      ctx.actions([{ label: "📸 Take a photo", kind: "green", onClick: () => { if (!used()) { note("Pick a decoration first!"); return; } res(); } }]);
    });

    /* ===== 4. photo moment ===== */
    setPhase("photo"); ctx.actions([]); trayEl.classList.remove("open"); ctx.banner("Say cheese!", 2200, true);
    zoomT = 0; zoomBack = null; E.camSpeed = 3;
    const themeMatched = isThemeMatched();
    halo.setIntensity(themeMatched ? 0.84 : 0.72);
    halo.triggerPulse(0.35, 1.4);
    impulseStack(balls.length - 1, 0.14, 1.2, 0.1, 0.16);
    const hatS = placed.hat || "none", name = themeMatched ? theme.name : U.pick(NAMES[hatS] || NAMES.none), KID_PX = STAND.x + STAND_R + 0.55, KID_PZ = STAND.z + 0.9;
    let atSpot = false, cheered = false;
    kid.speed = 3.4; kidTo(KID_PX, KID_PZ).then(() => { if (ctx.alive) { atSpot = true; kid.faceTo(0); } });
    const faceCam = () => { const kp = kid.root.position, cp = E.camera.position; kid.faceTo(Math.atan2(cp.x - kp.x, cp.z - kp.z)); };
    const top = stackTop() + 0.9, mid = (top + STAND_TOP) / 2 + 0.1, dist = Math.max(7.8, (top + 1) / (2 * Math.tan(21 * Math.PI / 180)) * 1.12 + 1.2);
    const cx = STAND.x + 0.6, cpos = [0, 0, 0], clook = [cx, mid, STAND.z];
    const orbit = (a, dd) => { cpos[0] = cx + Math.sin(a) * dd; cpos[1] = mid + dd * 0.22; cpos[2] = STAND.z + Math.cos(a) * dd; ctx.camera(cpos, clook, true); };
    const a0 = -2.4, dur = E.reduceMotion ? 0.6 : 3.4;
    // the kid turns to the camera as it swings round and starts cheering before the shutter
    await tween(dur, (k) => {
      const e = k * k * (3 - 2 * k); orbit(a0 * (1 - e), dist * (1.15 - 0.15 * e)); if (k > 0.3 && k < 0.32) sfx("whoosh");
      if (atSpot && k > 0.45) faceCam();
      if (atSpot && !cheered && k > 0.62) { cheered = true; kid.react("cheer"); }
    });
    faceCam(); kid.react("cheer"); sfx("cheer");
    await ctx.wait(0.45);
    // snap: render once and copy the canvas right away (works without preserveDrawingBuffer)
    if (livingFace) livingFace.setForceOpen(true);
    let photo = "";
    try {
      E.renderer.render(E.scene, E.camera);
      const src = E.renderer.domElement, side = Math.round(Math.min(src.width, src.height) * 0.8), c2 = document.createElement("canvas"); c2.width = c2.height = 440;
      c2.getContext("2d").drawImage(src, Math.round((src.width - side) / 2), Math.round((src.height - side) / 2 - src.height * 0.02), side, side, 0, 0, 440, 440);
      photo = c2.toDataURL("image/jpeg", 0.86);
    } catch (e) { photo = ""; }
    if (livingFace) { livingFace.setForceOpen(false); livingFace.triggerBlink(true); }
    halo.triggerPulse(0.42, 1.1);
    fx.burst(STAND.x, head.y + head.r * 0.4, STAND.z + 0.35, 22, 0xffdf7a, "spark", 1.1);
    flashEl.classList.remove("go"); void flashEl.offsetWidth; flashEl.classList.add("go"); sfx("pop"); sfx("ding"); sfxOpt("chime"); sfx("sparkle");
    await ctx.wait(0.7);
    const pname = (ctx.player && ctx.player.name) || "you";
    const nDeco = used();
    if (themeMatched) ctx.pickup("theme");
    if (picksLeft <= 0) ctx.pickup("allPicks");
    const photoEl = document.createElement("div"); photoEl.className = "sm-photo";
    const bonusHtml = themeMatched ? `<div class="sm-bonus">✨ ${U.esc(theme.name)} · Request matched!</div>` : "";
    photoEl.innerHTML = `<div class="sm-pol">${photo ? `<img alt="Photo of your snowman" src="${photo}">` : `<img alt="">`}<div class="sm-cap">${U.esc(name)}</div><div class="sm-by">built by ${U.esc(pname)} · ${balls.length} snowballs</div>${bonusHtml}</div><button class="btn green">Yay! 🎉</button>`;
    layer.appendChild(photoEl); void photoEl.offsetWidth; photoEl.classList.add("show");
    ctx.chips(null);
    // the kid stands behind the polaroid: step out to its right (fully in view), or stay hidden if there is no room
    let kidHidden = false;
    try {
      const pol = photoEl.querySelector(".sm-pol"), kp = kid.root.position, r = pol.offsetLeft + pol.offsetWidth + 24;
      const a = E.toScreen(new THREE.Vector3(kp.x, kp.y + 0.8, kp.z)), b = E.toScreen(new THREE.Vector3(kp.x + 1, kp.y + 0.8, kp.z)), ppu = b.x - a.x, half = 0.5 * ppu;
      if (a.x + half > pol.offsetLeft - 24 && ppu > 1) {
        const want = r + half;
        if (want + half < window.innerWidth - 8) { kid.goal = null; kid.speed = 4; kid.walkTo(kp.x + (want - a.x) / ppu, kp.z).then(() => { if (ctx.alive) { faceCam(); kid.react("cheer"); } }); }
        else { kid.root.visible = false; kidHidden = true; }
      }
    } catch (e) { /* framing only */ }
    say(themeMatched ? `Meet ${name}! You matched the workshop request!` : `Meet ${name}!`);
    sfx("jingle");
    if (themeMatched) tween(0.2, () => {}).then(() => { if (ctx.alive) { sfx("combo", 6); sfx("sparkle"); } });
    if (SD.A && SD.A.playVoiceClip && !(SD.A.isSpeaking && SD.A.isSpeaking())) SD.A.playVoiceClip("npc:snowman_cheer_" + U.randi(0, 3), "narrator", "");
    await new Promise((res) => { photoEl.querySelector("button").onclick = () => { sfx("tap"); res(); }; });
    photoEl.remove();
    if (kidHidden) kid.root.visible = true;
    setPhase("done");
    halo.setIntensity(themeMatched ? 0.86 : 0.68);
    impulseStack(balls.length - 1, 0.12, 0.9, 0.05, 0.1);
    // results: the snowman stays the hero. Frame snowman + kid left of the results card (core keeps our camera).
    {
      const W = window.innerWidth, Hh = window.innerHeight, hatH = placed.hat ? head.r * (placed.hat === "beanie" ? 0.5 : 1.3) : 0.15;
      const x0 = STAND.x - maxR() - 0.2, x1 = KID_PX + 0.85, y1 = stackTop() + hatH + 0.1;
      if (W / Hh > 23 / 20) { const cardL = (W - U.clamp(W * 0.05, 18, 110) - Math.min(760, W * 0.6)) / W; frame(x0, x1, STAND.z, -0.2, y1, 0.03, cardL - 0.03, 0.14, 0.95, 0.02, 0.16, false); }
      else frame(x0, x1, STAND.z, -0.2, y1, 0.12, 0.88, 0.1, 0.44, 0.02, 0.16, false);
      kid.goal = null; kid.place(KID_PX, KID_PZ, -0.2); kid.faceTo(-0.2); kid.react("cheer");
    }
    const lines = [`You built a snowman with ${balls.length} snowballs.`, `${nDeco} decoration${nDeco === 1 ? "" : "s"}`];
    if (total) lines.push(`${correct} of ${total} answers right`);
    if (themeMatched) lines.push(`${theme.icon} ${theme.name}: you matched the request!`);
    if (correct < total) lines.push("More right answers = more stars!");
    cheerT = setInterval(() => { try { kid.react("cheer", { hold: true }); } catch (e) { /* kid gone */ } }, 2400);
    const fin = ctx.finish({ title: `${name} is ready!`, lines, score: correct * 10 + nDeco + (themeMatched ? 2 : 0), right: correct, total, camera: false });
    // after finish(): arms stay up through the results (no arms-out frames); the held cheers above keep them up.
    if (kid.pose) kid.pose("armsUp");
    const done = () => { clearInterval(cheerT); if (kid.pose) kid.pose(null); };
    Promise.resolve(fin).then(done, done);
  }

  SD.Games.register({
    id: "snowman", name: "Snowman Workshop", icon: "☃️", color: 0xffffff, status: "ready",
    blurb: "Roll the snow, stack it up, and dress your snowman!",
    snowman,
    enter(ctx) { return run(ctx); },
    exit(ctx) { if (ctx.snowman) { ctx.snowman.cleanup(); ctx.snowman = null; } }
  });
})(window.SD);
