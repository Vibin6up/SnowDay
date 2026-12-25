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

      // Optional live multiplayer session handed off from SD.NeighborhoodUI.openSnowballDoors()
      const pendingMp = ctx.mp || (SD.Games && SD.Games._pendingSnowball) || null;
      if (SD.Games && SD.Games._pendingSnowball) SD.Games._pendingSnowball = null;
      const mpSession = (pendingMp && !pendingMp.solo && pendingMp.session) ? pendingMp.session : null;
      const isMp = !!mpSession;
      const mpRequestedMode = isMp && pendingMp.mode === "versus" ? "versus" : "coop";

      let mpSeats = null;
      if (isMp) {
        const localName = (SD.save && SD.save.player && SD.save.player.name) ? String(SD.save.player.name).slice(0, 14) : "You";
        mpSeats = [{ id: "self", name: localName, isBot: false, calmMode: calm }];
        const rawPeers = Array.isArray(pendingMp.players) && pendingMp.players.length
          ? pendingMp.players
          : ((mpSession.getState && mpSession.getState().seats) || []);
        const seen = new Set(["self"]);
        for (let i = 0; i < rawPeers.length && mpSeats.length < 4; i++) {
          const p = rawPeers[i];
          if (!p || p.isSelf) continue;
          const sid = p.slot != null ? ("rt-" + p.slot) : (p.id != null ? String(p.id) : ("peer-" + i));
          if (seen.has(sid)) continue;
          seen.add(sid);
          mpSeats.push({
            id: sid,
            slot: p.slot != null ? p.slot : (i + 1),
            name: p.name ? String(p.name).slice(0, 14) : ("Pal " + (i + 1)),
            isBot: !!p.buddyActive,
            calmMode: !!p.calmMode
          });
        }
      }

      // Pure deterministic state (solo remains 100% identical when mp_snowball is off or solo door selected)
      const matchCfg = {
        mode: isMp ? mpRequestedMode : "coop",
        round1Sec: ROUND1,
        qCount: QN,
        grade,
        young,
        calmMode: calm,
        timeScale: TS,
        seed: (Date.now() ^ 0x5f3759df) >>> 0
      };
      if (isMp && mpSeats) {
        matchCfg.seats = mpSeats;
        matchCfg.localSeat = "self";
      }
      const state = Rules.createMatch(matchCfg);

      const view = View.create(ctx, state, { calmFx, selfAim });
      const input = Input.create(ctx, view, { selfAim, initialState: state });

      let hitStop = 0, roundDone = null, buildDone = null, goTimer = null;
      const wait = (s) => ctx.wait(s / TS);

      // Live multiplayer bridge (active strictly when isMp === true)
      const mp = isMp ? createMpBridge() : null;
      const report = (extra) => {
        if (!HOOK) return;
        const snap = Rules.snapshot(state, extra);
        if (mp) snap.mp = mp.snapshot();
        HOOK.state = snap;
      };

      function createMpBridge() {
        const STATE_FLAGS = mpSession.STATE_FLAGS || { DUCK: 1, SHIELD: 2, PACK: 4, SNOWY: 8, READY: 16, BUDDY: 32 };
        const MATCH_PHASE = mpSession.MATCH_PHASE || { LOBBY: 0, BUILD: 1, ROUND1: 2, BREAK: 3, BONUS: 4, END: 5, DONE: 6 };
        const HIT_WHAT = mpSession.MATCH_HIT_WHAT || { KID: 0, WALL: 1, DECOY: 2, BUDDY: 3 };
        const peers = new Map();
        const unsubs = [];
        const teammateKids = [];
        const TEAMMATE_X = [-2.25, 2.25];
        let stateSyncT = 0;
        let sentThrows = 0, recvThrows = 0, recvHits = 0, recvPhases = 0, recvLobbies = 0;
        let pillEl = null;
        let cleaned = false;

        function seatMetaFor(slot) {
          const id = "rt-" + slot;
          for (let i = 0; i < state.seats.length; i++) {
            if (state.seats[i].id === id) return state.seats[i];
          }
          return null;
        }

        function ensurePeer(slot, info) {
          const sNum = Number(slot);
          if (!Number.isFinite(sNum)) return null;
          const selfSl = mpSession.getState ? mpSession.getState().selfSlot : 0;
          if (sNum === selfSl) return null;
          let p = peers.get(sNum);
          if (!p) {
            const seat = seatMetaFor(sNum);
            const side = seat ? seat.side : (state.mode === "versus" ? (peers.size % 2 === 0 ? (state.localSide === "A" ? "B" : "A") : state.localSide) : state.localSide);
            const isTeammate = state.mode === "coop" || side === state.localSide;
            const foeIdx = isTeammate ? -1 : (peers.size % state.foes.length);
            const teamIdx = isTeammate ? teammateKids.length : -1;
            p = {
              slot: sNum,
              name: (info && info.name) || (seat && seat.name) || ("Pal " + (peers.size + 1)),
              side,
              isTeammate,
              foeIdx,
              teamIdx,
              x: isTeammate ? (TEAMMATE_X[teamIdx % TEAMMATE_X.length] || 0) : (state.foes[foeIdx] ? state.foes[foeIdx].x : 0),
              duck: false,
              shield: false,
              buddy: !!(info && info.buddyActive),
              kid: null
            };
            if (isTeammate && teamIdx >= 0 && teamIdx < 2 && SD.Kid && typeof SD.Kid.Kid === "function" && typeof ctx.add === "function") {
              try {
                const kLook = SD.Kid.randomLook ? SD.Kid.randomLook() : null;
                const tk = new SD.Kid.Kid(kLook, { lod: 1 });
                tk.place(p.x, C.KID_Z + 0.25, Math.PI);
                ctx.add(tk.root);
                p.kid = tk;
                teammateKids.push(tk);
              } catch (e) { /* headless or optional */ }
            }
            peers.set(sNum, p);
          }
          if (info) {
            if (info.name) p.name = String(info.name).slice(0, 14);
            if (info.buddyActive != null) p.buddy = !!info.buddyActive;
          }
          return p;
        }

        function mountPill() {
          if (typeof document === "undefined" || !document.body) return;
          pillEl = document.createElement("div");
          pillEl.className = "sb-mp-pill";
          pillEl.setAttribute("role", "status");
          pillEl.setAttribute("aria-live", "polite");
          pillEl.style.cssText = "position:fixed;top:62px;left:14px;z-index:25;display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px;padding:6px 12px;border-radius:999px;border:2.5px solid #1d2b4f;background:rgba(253,248,236,.94);color:#1d2b4f;font:700 13px/1.1 var(--display,system-ui,sans-serif);box-shadow:0 3px 0 #1d2b4f;pointer-events:none;max-width:60vw;";
          document.body.appendChild(pillEl);
          renderPill();
        }

        function renderPill() {
          if (!pillEl) return;
          const modeIcon = state.mode === "versus" ? "⛄" : "🤝";
          const modeLabel = state.mode === "versus" ? "Friendly Fort Toss" : "Snow Pals Co-op";
          const parts = [modeIcon + " " + modeLabel];
          const shielded = mpSession.isShielded && mpSession.isShielded();
          parts.push("You" + (shielded ? " 🛡️" : ""));
          peers.forEach((p) => {
            const tag = p.buddy ? "Snow Buddy" : p.name;
            const roleIcon = p.isTeammate ? "★" : "❄";
            parts.push(roleIcon + " " + tag + (p.shield ? " 🛡️" : ""));
          });
          pillEl.textContent = parts.join(" · ");
        }

        function spawnRemoteBall(own, x0, y0, z0, tx, ty, tz, mega, owner, throwId) {
          let idx = -1;
          for (let i = 0; i < state.balls.length; i++) {
            if (!state.balls[i].on) { idx = i; break; }
          }
          if (idx < 0) idx = 0;
          const b = state.balls[idx];
          const dist = Math.hypot(tx - x0, tz - z0);
          const fT = U.clamp(0.36 + dist * 0.03, 0.42, 0.78);
          b.on = true;
          b.own = own;
          b.mega = !!mega;
          b.x0 = x0; b.y0 = y0; b.z0 = z0;
          b.vx = (tx - x0) / fT;
          b.vy = (ty - y0 + 0.5 * C.GRAV * fT * fT) / fT;
          b.vz = (tz - z0) / fT;
          b.t = 0; b.x = x0; b.y = y0; b.z = z0;
          b.remoteOwner = owner;
          b.remoteThrowId = throwId;
          return b;
        }

        function on(kind, fn) {
          if (typeof mpSession.on === "function") {
            mpSession.on(kind, fn);
            unsubs.push(() => { if (typeof mpSession.off === "function") mpSession.off(kind, fn); });
          }
        }

        // Seed initial peers from launch list
        if (Array.isArray(pendingMp.players)) {
          for (let i = 0; i < pendingMp.players.length; i++) {
            const pl = pendingMp.players[i];
            if (pl && pl.slot != null) ensurePeer(pl.slot, pl);
          }
        }
        mountPill();

        on("throw", (msg) => {
          if (cleaned || !msg || msg.own || !msg.arc) return;
          recvThrows++;
          const arc = msg.arc;
          const peer = ensurePeer(msg.owner);
          const isTeammate = peer ? peer.isTeammate : (state.mode === "coop");
          if (!isTeammate && state.calm) return; // Calm Mode never throws at local player
          const own = isTeammate ? 0 : 1;
          const sx = U.clamp(Number(arc.x0) || 0, -C.XMAX, C.XMAX);
          const sy = U.clamp(Number(arc.y0) || 1.5, 0.6, 3.0);
          const sz = isTeammate ? (C.KID_Z - 0.1) : (C.FOE_Z + 0.4);
          const tx = U.clamp(Number(arc.tx) || 0, -C.XMAX, C.XMAX);
          const ty = U.clamp(Number(arc.ty) || 1.5, 0.3, 3.5);
          const tz = isTeammate ? (C.FOE_Z + 0.1) : C.KID_Z;
          spawnRemoteBall(own, sx, sy, sz, tx, ty, tz, !!arc.mega, msg.owner, arc.id);
          if (peer && peer.kid && typeof peer.kid.react === "function") peer.kid.react("throw");
          const ev = { t: "throw", own, foe: peer && peer.foeIdx >= 0 ? peer.foeIdx : 0, x: sx, y: sy, z: sz, tx, ty, tz, mega: !!arc.mega };
          view.sync(state, [ev], 0);
          report("remoteThrow");
        });

        on("hit", (msg) => {
          if (cleaned || !msg || msg.own) return;
          recvHits++;
          if (msg.what === HIT_WHAT.KID && state.foes.length) {
            const peer = ensurePeer(msg.defender);
            const idx = peer && peer.foeIdx >= 0 ? peer.foeIdx : (Math.abs(Number(msg.defender) || 0) % state.foes.length);
            const f = state.foes[idx];
            if (f && f.st !== "hit") {
              f.st = "up"; f.y = Math.max(f.y, C.UP_Y);
              const evs = [];
              const hy = Rules.headY(f) - 0.3;
              Rules.hitFoe(state, f, f.x, hy, C.FOE_Z + 0.3, false, evs);
              flushEvents(evs, 0);
            }
          }
          report("remoteHit");
        });

        on("phase", (msg) => {
          if (cleaned || !msg) return;
          recvPhases++;
          if (Array.isArray(msg.roster)) {
            for (let i = 0; i < msg.roster.length; i++) {
              const r = msg.roster[i];
              if (r && r.slot !== 0x3f && r.slot !== 0xff) ensurePeer(r.slot);
            }
          }
          if (msg.bonusS > 0) state.bonusSecs = msg.bonusS;
          if (msg.phaseEndsAtMs > 0 && typeof mpSession.remainingSec === "function" && state._clock) {
            const rem = mpSession.remainingSec();
            if (rem > 0) {
              state.phaseEndsAtMs = state._clock.now() + rem * 1000 / TS;
              if (state.phase === "build") state.buildLeft = rem;
              else if (state.phase === "fight") state.timeLeft = rem;
            }
          }
          if (msg.phase === MATCH_PHASE.ROUND1 && state.phase === "build") {
            finishBuild();
          } else if ((msg.phase === MATCH_PHASE.BREAK || msg.phase === MATCH_PHASE.END || msg.phase === MATCH_PHASE.DONE) && state.phase === "fight") {
            if (roundDone) { const r = roundDone; roundDone = null; r(); }
          }
          renderPill();
          report("remotePhase");
        });

        on("lobby", (msg) => {
          if (cleaned || !msg) return;
          recvLobbies++;
          if (Array.isArray(msg.slots)) {
            for (let i = 0; i < msg.slots.length; i++) {
              if (msg.slots[i] !== 0xff) ensurePeer(msg.slots[i]);
            }
          }
          if (!state.calm && (msg.resolvedMode === "coop" || msg.resolvedMode === "versus")) {
            state.mode = msg.resolvedMode;
          }
          renderPill();
          report("remoteLobby");
        });

        on("state", (msg) => {
          if (cleaned || !msg) return;
          const peer = ensurePeer(msg.slot);
          if (!peer) return;
          peer.x = U.clamp(Number(msg.x) || 0, -C.XMAX, C.XMAX);
          peer.duck = (msg.flags & STATE_FLAGS.DUCK) !== 0;
          peer.shield = (msg.flags & STATE_FLAGS.SHIELD) !== 0;
          if (!peer.isTeammate && peer.foeIdx >= 0 && state.foes[peer.foeIdx]) {
            const f = state.foes[peer.foeIdx];
            f.x = U.clamp(peer.x, -3.3, 3.3);
            if (state.phase === "fight" && f.st !== "hit") {
              f.st = peer.duck ? "down" : "up";
            }
          }
          renderPill();
        });

        on("seatUpdate", (msg) => {
          if (cleaned || !msg) return;
          const peer = ensurePeer(msg.slot, msg);
          if (peer) peer.buddy = !!msg.buddyActive;
          renderPill();
        });

        on("fallback", (msg) => {
          if (cleaned) return;
          peers.forEach((p) => { p.buddy = true; });
          renderPill();
          if (msg && msg.notice && SD.UI && typeof SD.UI.toast === "function") {
            SD.UI.toast(msg.notice);
          }
        });

        on("shield", (msg) => {
          if (cleaned) return;
          renderPill();
          if (msg && msg.active && SD.UI && typeof SD.UI.toast === "function") {
            SD.UI.toast("🛡️ Snow Shield!");
          }
        });

        function onLocalEvents(events) {
          if (cleaned || !events || !events.length) return;
          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            if (ev.t === "throw" && ev.own === 0 && typeof mpSession.sendThrow === "function") {
              sentThrows++;
              mpSession.sendThrow({
                x0: ev.x, y0: ev.y, z0: ev.z,
                tx: ev.tx, ty: ev.ty, tz: ev.tz,
                mega: !!ev.mega
              });
            } else if (ev.t === "pack" && ev.kind === "block" && typeof mpSession.sendBlock === "function") {
              const col = state.mine.cols[ev.col];
              mpSession.sendBlock(ev.col, Math.max(0, (col ? col.length : 1) - 1), state.mine.hp);
            } else if (ev.t === "buildDone" && typeof mpSession.sendReady === "function") {
              mpSession.sendReady(MATCH_PHASE.ROUND1, 0, 0);
            } else if (ev.t === "hitPlayer" && typeof mpSession.registerSelfHit === "function") {
              if (mpSession.isShielded && mpSession.isShielded()) {
                state.snowyT = 0;
              } else {
                const hitBall = state.balls.find((b) => b.remoteOwner != null && Math.abs(b.z - C.KID_Z) < 1.2);
                mpSession.registerSelfHit({
                  throwId: hitBall ? hitBall.remoteThrowId : 0,
                  thrower: hitBall ? hitBall.remoteOwner : 1,
                  what: HIT_WHAT.KID,
                  cell: 0
                });
              }
            }
          }
        }

        function tick(rdt) {
          if (cleaned) return;
          if (typeof mpSession.tick === "function") mpSession.tick();
          stateSyncT += rdt;
          if (stateSyncT >= 0.1 && typeof mpSession.sendState === "function") {
            stateSyncT = 0;
            let fl = 0;
            if (state.ducking) fl |= STATE_FLAGS.DUCK;
            if (state.snowyT > 0) fl |= STATE_FLAGS.SNOWY;
            if (mpSession.isShielded && mpSession.isShielded()) fl |= STATE_FLAGS.SHIELD;
            mpSession.sendState(state.px, fl);
          }
          peers.forEach((p) => {
            if (!p.kid) return;
            p.kid.root.position.x += (p.x - p.kid.root.position.x) * Math.min(1, rdt * 8);
            p.kid.root.position.y = p.duck ? -0.45 : 0;
            p.kid.update(rdt);
          });
        }

        function onQuizDone(correct, total) {
          if (cleaned) return;
          if (typeof mpSession.markQuestionBreakDone === "function") {
            mpSession.markQuestionBreakDone(correct, total);
          } else if (typeof mpSession.sendQProg === "function") {
            mpSession.sendQProg(correct, total);
          }
        }

        function destroy() {
          if (cleaned) return;
          cleaned = true;
          for (let i = 0; i < unsubs.length; i++) {
            try { unsubs[i](); } catch (e) { /* ignore */ }
          }
          unsubs.length = 0;
          try { if (typeof mpSession.sendLobby === "function") mpSession.sendLobby("LEAVE"); } catch (e) { /* ignore */ }
          try { if (typeof mpSession.destroy === "function") mpSession.destroy(); } catch (e) { /* ignore */ }
          for (let i = 0; i < teammateKids.length; i++) {
            try { if (teammateKids[i] && typeof teammateKids[i].dispose === "function") teammateKids[i].dispose(); } catch (e) { /* ignore */ }
          }
          teammateKids.length = 0;
          if (pillEl && pillEl.parentNode) pillEl.parentNode.removeChild(pillEl);
          pillEl = null;
          peers.clear();
        }

        return {
          onLocalEvents,
          tick,
          onQuizDone,
          destroy,
          snapshot: () => ({
            active: !cleaned,
            mode: state.mode,
            autoSteered: state.autoSteered,
            peers: peers.size,
            sentThrows,
            recvThrows,
            recvHits,
            recvPhases,
            recvLobbies
          })
        };
      }

      function flushEvents(events, rdt) {
        view.sync(state, events, rdt);
        if (mp) mp.onLocalEvents(events);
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
        if (mp) mp.tick(rdt);
        if (HOOK && Math.floor(state.T * 4) !== Math.floor(prevT * 4)) report();
      });

      async function flow() {
        Rules.startBuild(state);
        view.placePlus(state);
        view.chips(state);
        report("build");
        view.stepCam(0, true, state);
        if (isMp && (state.autoSteered || (pendingMp && pendingMp.notice)) && SD.UI && typeof SD.UI.toast === "function") {
          SD.UI.toast(state.modeNotice || pendingMp.notice);
        }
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
        if (mp) mp.onQuizDone(r.correct || 0, r.total || QN);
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
        if (mp) mp.destroy();
        input.destroy();
        view.destroy();
      };
      return flow();
    },
    exit(ctx) { if (ctx.snowballCleanup) { ctx.snowballCleanup(); ctx.snowballCleanup = null; } }
  });
})(window.SD);
