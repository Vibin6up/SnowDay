/* Snow Day: app flow. Title → (new player) → front door → the town (SD.Town; mode "hub") → mini-game → results → back at that game's entrance. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, UI = SD.UI, A = SD.A, $ = U.$;
  if (!E.ok) { $("noThree").hidden = false; return; }

  SD.save.load();
  if (!SD.save.canSave) $("saveNote").hidden = false;
  let kid = null, mode = "title";
  /** SD.App.mode ("title" | "create" | "hub" | "closet" | "game"), SD.App.kid (the player's Kid, or null), SD.App.startGame(id). */
  const App = { get mode() { return mode; }, get kid() { return kid; } };
  SD.App = App;

  // The kid keeps breathing and reacting (hop, cheer, oops) while a question card holds game time still.
  let lastT = performance.now();
  E.onUpdate((dt) => {
    const now = performance.now(), real = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    if (kid) kid.update(E.paused && SD.Q.isOpen() && !kid.goal ? real : dt);
  });
  // load the clear-digits font early so canvas text (signs, gates) can use it too
  if (document.fonts && document.fonts.load) document.fonts.load('800 24px "SDDigits"', "0123456789").catch(() => {});
  function getKid(look) { if (!kid) kid = new SD.Kid.Kid(look); else kid.setLook(look); return kid; }
  /** Camera for the dress-up panel: kid on the left, panel on the right. */
  function closeup() {
    const p = kid.root.position, wide = window.innerWidth / window.innerHeight > 1.15;
    if (wide) E.setCamera([p.x + 1.7, 2.0, p.z + 6.4], [p.x + 1.7, 1.45, p.z]);
    else E.setCamera([p.x, 2.6, p.z + 6.8], [p.x, 0.3, p.z]);
    kid.faceTo(0);
  }

  /* ---------- Title ---------- */
  async function goTitle(fade) {
    if (fade) await UI.fade(true);
    UI.hideAll(); SD.Town.exit(); SD.Hub.exit(); SD.save.player = null; mode = "title";
    // the kid on the title is the player who played last (a random kid on a new computer)
    const lastP = SD.save.players.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    getKid(lastP ? lastP.look : SD.Kid.randomLook());
    SD.Hub.enter(kid, () => {}, { noSigns: true }); E.pointerHandler = null;
    titleCamera();
    UI.renderTitle(enterHub); $("title").hidden = false;
    if (fade) await UI.fade(false);
    setTimeout(() => kid && mode === "title" && kid.react("wave"), 600);
  }
  /** Title view: the card is on the left, so the camera looks left of the kid: kid and house show on the right. */
  function titleCamera() {
    const wide = window.innerWidth / window.innerHeight > 1.15;
    if (wide) { kid.place(TITLE_KID[0], TITLE_KID[1], -0.27); E.setCamera([-2.2, 4.4, 13.2], [-2.2, 2.9, -4], true); }
    else E.setCamera([0, 5.2, 12], [0, 3.6, -4], true);
  }
  const TITLE_KID = [1.75, 2];
  window.addEventListener("resize", () => { if (mode === "title" && kid) titleCamera(); });
  UI.onPlayersChanged = () => { if (mode === "title") UI.renderTitle(enterHub); };
  UI.onGradeChanged = (p) => { if (mode === "hub") kid.react("hop"); };

  $("newBtn").onclick = () => {
    A.unlock(); A.sfx.tap(); mode = "create"; UI.hideAll();
    getKid(SD.Kid.randomLook()); kid.place(SD.Hub.KID_HOME[0], SD.Hub.KID_HOME[1], 0); closeup();
    UI.openCreator({
      kid,
      onDone(d) {
        const p = SD.save.normPlayer({ name: d.name.trim(), look: d, grade: d.grade, subject: d.subject });
        SD.save.players.push(p); SD.save.persist(); kid.react("cheer"); A.sfx.cheer();
        setTimeout(() => enterHub(p), 700);
      },
      onCancel() { goTitle(false); }
    });
    A.say("Tap the letters to type your name.");
  };

  /* ---------- The town (mode "hub") ---------- */
  /** at: a game id = come back at that game's entrance; "home" = by the front gate, no door scene; nothing = leave the front door. */
  async function enterHub(p, noFade, at) {
    A.unlock();
    if (!noFade) await UI.fade(true);
    UI.hideAll(); mode = "hub"; SD.save.player = p;
    getKid(p.look); SD.Hub.exit();
    SD.Town.enter(kid, { player: p, at: at || null, intro: !at, onPlay: startGame, onCloset: openCloset });
    UI.setPlayerChip(p); UI.setCoins(p.coins); UI.chips(null); UI.setGradePill(p);
    $("hud").hidden = false; $("dock").hidden = false;
    if (!noFade) await UI.fade(false);
    if (at) A.say(at === "home" || at === "rideshop" ? "Looking good!" : "Where to next?");
  }
  /* Change clothes: a quick trip back to the front yard (the dress-up view), then out by the gate again.
     startTab: a closet tab id ("rides" from the Ride Shop: the kid comes back out at the shop). */
  async function openCloset(startTab) {
    if (mode !== "hub") return; mode = "closet";
    const p = SD.save.player, back = startTab === "rides" && SD.Town.PLACES.rideshop ? "rideshop" : "home";
    startTab = typeof startTab === "string" ? startTab : undefined;
    await UI.fade(true);
    SD.Town.exit(); $("dock").hidden = true; $("hud").hidden = true; UI.setGradePill(null);
    SD.Hub.enter(kid, () => {}, { noSigns: true }); E.pointerHandler = null;
    kid.place(SD.Hub.KID_HOME[0], SD.Hub.KID_HOME[1], 0); closeup();
    UI.openCreator({
      kid, player: p, startTab,
      onDone(d) { p.look = SD.Kid.normLook(d); SD.save.persist(); kid.react("cheer"); UI.toast("Looking good!"); setTimeout(() => enterHub(p, false, back), 600); },
      onCancel() { kid.setLook(p.look); enterHub(p, false, back); }
    });
    await UI.fade(false);
    A.say(startTab === "rides" ? UI.ridesSay() : "Pick your clothes.");
  }

  /* ---------- Games ---------- */
  async function startGame(id) {
    if (mode !== "hub" || !SD.Games.get(id)) return;
    mode = "game"; await UI.fade(true);
    SD.Town.exit(); SD.Hub.exit(); $("dock").hidden = true; $("hud").hidden = false; UI.setGradePill(null);
    SD.Games.start(id, kid, () => enterHub(SD.save.player, false, id));
    await UI.fade(false);
  }
  App.startGame = startGame;

  $("homeBtn").onclick = async () => {
    A.sfx.tap();
    if (mode === "game") {
      // game time stands still while the kid decides
      const was = E.paused; E.paused = true;
      const leave = await UI.confirm("Leave this game?", "You keep the coins you’ve already earned.", "Leave");
      if (leave) SD.Games.quit(); else if (SD.Games.running()) E.paused = was;
    }
    else if (mode === "hub") goTitle(true);
  };
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("pointerdown", () => A.unlock(), { once: true });

  /* PLAYTEST CHEAT (Michael 12-04): type "snowtest" anywhere outside a text box for +100 coins.
     Not counted in the teacher's daily earned-coins stats. Set TEST_CHEATS = false before classroom use. */
  const TEST_CHEATS = true, CHEAT_WORD = "snowtest";
  let cheatBuf = "";
  if (TEST_CHEATS) document.addEventListener("keydown", (e) => {
    const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (!e.key || e.key.length !== 1) return;
    cheatBuf = (cheatBuf + e.key.toLowerCase()).slice(-CHEAT_WORD.length);
    if (cheatBuf !== CHEAT_WORD) return;
    cheatBuf = "";
    const p = SD.save.player;
    if (!p) { UI.toast("Pick a player first, then type it again."); return; }
    p.coins += 100; p.updatedAt = Date.now(); SD.save.persist();
    UI.setCoins(p.coins, true); A.sfx.coin(); UI.toast("Test coins! +100 (now " + p.coins + ")");
  });

  E.start();
  goTitle(false);
})(window.SD);
