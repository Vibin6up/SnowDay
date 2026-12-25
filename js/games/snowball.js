/* Mini-game: Snowball Fight (thin orchestrator over SD.SnowRules, SD.SnowView, SD.SnowInput).
   Spec: DESIGN.md "Game 1: Snowball Fight" + DESIGN_v2 "Game 1".
   Question pattern: TIME BANK. Build the fort (~30 s) -> round 1 (teacher setting 60/90/120 s) -> question break
   (ctx.settings.qCount questions, one try each) -> bonus round of 2 minutes x share right, 20 s at least -> results.

   Controls: tap the field to throw in an arc (0.5 s cooldown; press-and-drag shows the aim and the arc first).
   Hold the big Duck button (or S) to hide behind the wall: while ducking the kid packs a snowball every 0.6 s
   (up to 6). Drag along the bottom of the screen (or A/D) to slide along the fort. The arrow keys move the aim and
   Space / W throws there, with the same aim assist as a tap (a mouse sets the aim, too). In Calm Mode, with switch
   scanning and in grades 1-2 Space finds the nearest kid by itself, once per 0.9 s; there the arrows slide and duck.
   Ducking blocks hits when the wall in front has 2 or more blocks. 5 blocked snowballs earn a Mega Power Snowball.
   A hit on the player: 0.8 s of shaking off snow (no throwing, no packing) and the hit streak ends.
   Calm Mode (ctx.settings.calmMode): the other kids pop up as targets but never throw.
   Coins and stars come from the questions; hits and decoys are pickups (SD.Games.REWARDS). 10 hits = the "Sharp Thrower" ribbon.

   Test hook (harmless when unset): window.SD_SNOW_TEST = { time: 4, auto: true, duck: true|false|undefined }
     time = game-clock multiplier, auto = autoplay (packs the fort, throws, ducks for snowballs),
     duck = force ducking on/off. The game writes progress to SD_SNOW_TEST.state and puts helpers on
     SD_SNOW_TEST.api: hitMe(), hitFoe(i), decoyUp(), mega(on), aim(x, y), throwAt(x, y), foeAt(i),
     spot(), foeUp(i), headPx(i), ammo(n), ready(), end(). */
(function (SD) {
  "use strict";

  const Rules = SD.SnowRules;
  const View = SD.SnowView;
  const Input = SD.SnowInput;
  const RULES = Rules.RULES;
  const C = Rules.CONST;
  const bonusSeconds = Rules.bonusSeconds;

  SD.Games.register({
    id: "snowball", name: "Snowball Fight", icon: "❄️", color: 0xbfe0f7, status: "ready",
    blurb: "Build a fort, then win the snowball fight!",
    bonusSeconds, RULES,
    enter(ctx) {
      const E = ctx.E, U = ctx.U, A = ctx.A;
      const HOOK = window.SD_SNOW_TEST || null, TS = (HOOK && +HOOK.time) || 1;
      const set = ctx.settings || {}, grade = ctx.grade || 3, young = grade <= 2, calm = !!set.calmMode, maxStars = young ? 3 : 5;
      const ROUND1 = [60, 90, 120].indexOf(+set.fightRound) >= 0 ? +set.fightRound : RULES.round1;
      const QN = U.clamp(+set.qCount || 5, 3, 5);
      const calmFx = !!(E.reduceMotion || calm);
      const selfAim = calm || young || !!(SD.Access && SD.Access.is && SD.Access.is("switchScan"));
      const sfx = (n, arg) => { const f = A && A.sfx && A.sfx[n]; if (f) try { f(arg); } catch (e) { /* audio is optional */ } };

      // Pure deterministic state (solo; mp_snowball flag remains OFF by default)
      const state = Rules.createMatch({
        mode: "coop",
        round1Sec: ROUND1,
        qCount: QN,
        grade,
        young,
        calmMode: calm,
        timeScale: TS,
        seed: (Date.now() ^ 0x5f3759df) >>> 0
      });

      const view = View.create(ctx, state, { calmFx, selfAim });
      const input = Input.create(ctx, view, { selfAim, initialState: state });

      let hitStop = 0, roundDone = null, buildDone = null, goTimer = null;
      const wait = (s) => ctx.wait(s / TS);
      const report = (extra) => { if (HOOK) HOOK.state = Rules.snapshot(state, extra); };

      function flushEvents(events, rdt) {
        view.sync(state, events, rdt);
        const hs = view.consumeHitStop();
        if (hs > 0) hitStop = hs;
        if (!events || !events.length) return;
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (ev.t === "buildDone") {
            ctx.actions([]);
            if (buildDone) { const r = buildDone; buildDone = null; r(ev.extra || 0); }
          } else if (ev.t === "phaseEnd" && ev.phase === "fight") {
            if (roundDone) { const r = roundDone; roundDone = null; r(); }
          } else if (ev.t === "pack" && ev.kind === "ammo") {
            report("pack");
          } else if (ev.t === "fortify") {
            report("fortify");
          } else if (ev.t === "throwStart") {
            report("throw");
          } else if (ev.t === "block") {
            report("blocked");
          } else if (ev.t === "hitFoe") {
            if (ev.splash) report("hitFoe");
          } else if (ev.t === "hitDecoy") {
            report("hitTarget");
          } else if (ev.t === "hitPlayer") {
            report("hitMe");
          } else if (ev.t === "streak") {
            report(ev.tag || (ev.mega ? "megaHit" : "hit"));
          } else if (ev.t === "streakBreak") {
            report("miss");
          }
        }
      }

      function finishBuild() {
        if (state.phase !== "build") return;
        const events = [];
        Rules.finishBuild(state, events);
        flushEvents(events, 0);
      }

      function endRound() {
        const bn = document.getElementById("banner");
        if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
        input.letGo();
        input.clearSpot();
        state.snowyT = 0;
        state.decoy.st = "down";
        state.decoy.t = 99;
        view.endRoundVisuals(state);
      }

      function clearGoBanner() {
        if (goTimer) { clearTimeout(goTimer); goTimer = null; }
        view.clearGoBanner();
      }

      function fight(secs, isBonus) {
        clearGoBanner();
        const events = [];
        Rules.startFight(state, secs, isBonus, events);
        flushEvents(events, 0);
        report("fight");
        return new Promise((r) => { roundDone = r; });
      }

      async function countdown() {
        const bn = document.getElementById("banner");
        if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
        for (const n of ["3", "2", "1"]) { ctx.banner(n, 650); sfx("tick"); await wait(0.75); }
        if (bn) { bn.style.transition = "none"; bn.style.opacity = ""; }
        ctx.banner("Go!", 360); sfx("ding");
        goTimer = setTimeout(() => { goTimer = null; if (ctx.alive && state.phase !== "fight") clearGoBanner(); }, 360);
      }

      if (HOOK) {
        HOOK.api = {
          hitMe: () => {
            const evs = [];
            Rules.playerHit(state, state.px, 1.9, C.KID_Z - 0.3, evs);
            flushEvents(evs, 0);
          },
          hitFoe: (i) => {
            input.clearSpot();
            const f = state.foes[i || 0];
            f.st = "up"; f.y = C.UP_Y;
            const evs = [];
            const hy = Rules.headY(f) - 0.3;
            Rules.hitFoe(state, f, f.x, hy, C.FOE_Z + 0.3, false, evs);
            Rules.onPlayerHitSuccess(state, false, f.x, hy, C.FOE_Z + 0.3, f, null, "hitFoe", evs);
            flushEvents(evs, 0);
          },
          decoyUp: () => {
            state.decoy.st = "up"; state.decoy.t = 6; state.decoy.y = C.UP_Y + 0.14;
            flushEvents([{ t: "decoyUp", x: state.decoy.x, y: C.UP_Y + 1.6, z: C.FOE_Z + 0.2 }], 0);
          },
          mega: (on) => { state.megaReady = on !== false; view.chips(state); },
          aim: (x, y) => input.aimScreen(x, y, state),
          throwAt: (x, y) => { input.throwScreen(x, y, state); },
          foeAt: (i) => view.foeAt(i, state),
          spot: () => input.spot(),
          foeUp: (i) => { const f = state.foes[i || 0]; f.st = "up"; f.t = 6; f.thrown = true; f.wind = -1; },
          headPx: (i) => view.headPx(i, state),
          ammo: (n) => { state.ammo = n; view.chips(state); },
          ready: () => finishBuild(),
          end: () => {
            state.timeLeft = Math.min(state.timeLeft, 0.05);
            state.buildLeft = Math.min(state.buildLeft, 0.05);
            if (state.phaseEndsAtMs > 0 && state._clock) {
              state.phaseEndsAtMs = Math.min(state.phaseEndsAtMs, state._clock.now() + 50 / TS);
            }
          }
        };
      }

      ctx.every((rdt) => {
        if (state.ended) return;
        let simDt = rdt;
        if (hitStop > 0) { hitStop -= rdt; simDt *= 0.06; }
        const prevT = state.T;
        const intent = input.poll(state, simDt * TS, rdt, HOOK);
        const events = Rules.step(state, simDt, intent);
        flushEvents(events, rdt);
        if (HOOK && Math.floor(state.T * 4) !== Math.floor(prevT * 4)) report();
      });

      async function flow() {
        Rules.startBuild(state);
        view.placePlus(state);
        view.chips(state);
        report("build");
        view.stepCam(0, true, state);
        ctx.banner("Tap the green + to build!", 4200, "Build your snow fort! Tap a green plus to pack a block.");
        ctx.actions([{ label: "Ready!", kind: "green", onClick: () => finishBuild() }]);
        const extra = await new Promise((r) => { buildDone = r; if (state.phase !== "build") r(0); });
        sfx("cheer"); ctx.kid.react("cheer");
        ctx.banner("Great fort!", 2000, extra ? "We packed your last blocks for you. Great fort!" : true);
        await wait(1.8);
        view.showDuck(true);
        ctx.banner(
          calm ? "Tap a kid to throw!" : "Tap to throw! Duck to hide.",
          4000,
          calm
            ? "Tap a kid to throw! The other kids won't throw back."
            : `Tap to throw! Hold Duck to hide and make snowballs. Block ${RULES.blocksPerMega} snowballs for a Mega Snowball!`
        );
        await wait(3.8);
        await countdown();
        await fight(ROUND1, false);
        endRound();
        ctx.banner("Time’s up! Question break!", 2600, "Time's up! Question break! The more you get right, the longer the bonus round.");
        await wait(2.8);
        view.showDuck(false);
        state.phase = "quiz";
        view.clearChips();
        report("quiz");
        const r = await ctx.ask({ count: QN, retry: false });
        const qEvs = [];
        Rules.endQuiz(state, r.correct || 0, r.total || 0, qEvs);
        flushEvents(qEvs, 0);
        report("bonus");
        const bonusEv = qEvs.find((e) => e.t === "bonusReady");
        const fixed = bonusEv ? bonusEv.fixed : 0;
        ctx.banner(`${state.correct} right! ${state.bonusSecs} bonus seconds!`, 3200, `${state.correct} right! Bonus round: ${state.bonusSecs} seconds!`);
        await wait(3.3);
        view.showDuck(true);
        ctx.banner(
          fixed ? "Fort fortified! Get ready!" : "Get ready!",
          2400,
          fixed
            ? (calm ? "Your fort is fixed with ice blocks! Get ready!" : "Your fort is fixed with ice blocks! They throw faster now!")
            : (calm ? "Get ready!" : "They throw faster now!")
        );
        await wait(2.4);
        await countdown();
        await fight(state.bonusSecs, true);
        endRound();
        Rules.finishMatch(state);
        view.startWinCelebration();
        ctx.banner(state.hits >= 10 ? "What a snowball champ!" : "Great snowball fight!", 2400);
        await wait(2.8);
        report("results");
        const finalStars = SD.Games.starsFor(state.correct, state.total, maxStars);
        if (SD.Ach && SD.Ach.track) {
          try {
            SD.Ach.track("snowball_win", {
              hits: state.hits, bonusPts: state.bonusPts, bestStreak: state.bestStreak,
              stars: finalStars, maxStars, correct: state.correct, total: state.total, won: state.hits >= 5
            });
          } catch (e) {}
        }
        ctx.finish({
          title: state.hits >= 10 ? "Snowball champ!" : state.hits >= 5 ? "Great throwing!" : "Nice snowball fight!",
          lines: [
            state.total ? `Questions right: ${state.correct} of ${state.total}` : "",
            state.hits >= C.SHARP_HITS ? `🎀 Sharp Thrower ribbon: ${state.hits} hits!` : `Hits: ${state.hits} (${C.SHARP_HITS} hits = Sharp Thrower ribbon)`,
            state.bonusPts > 0 ? `Bonus points: +${state.bonusPts}` + (state.targetsHit > 0 ? ` (${state.targetsHit} bonus target${state.targetsHit === 1 ? "" : "s"})` : "") : "",
            state.bestStreak >= 2 ? `Best hit streak: ${state.bestStreak} in a row` : "",
            `Bonus round: ${state.bonusSecs} seconds`,
            calm ? "Calm Mode was on" : `Snowballs blocked by your fort: ${state.blocked}`
          ].filter(Boolean),
          score: (state.hits + state.bonusPts) * 10 + state.correct * 20,
          right: state.correct,
          total: state.total
        });
      }

      ctx.snowballCleanup = () => {
        if (goTimer) { clearTimeout(goTimer); goTimer = null; }
        input.destroy();
        view.destroy();
      };
      return flow();
    },
    exit(ctx) { if (ctx.snowballCleanup) { ctx.snowballCleanup(); ctx.snowballCleanup = null; } }
  });
})(window.SD);
