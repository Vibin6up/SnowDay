/* Input layer for Snowball Fight (SD.SnowInput).
   Captures pointer, keyboard, switch-scan, Duck button, and SD_SNOW_TEST.auto autoplay,
   producing an immutable per-frame intent object matching snowball.js. */
(function (SD) {
  "use strict";

  var C = (SD.SnowRules && SD.SnowRules.CONST) || {
    XMAX: 3.4, AMMO_MAX: 6, BUILD_BLOCKS: 14, BUILD_ORDER: [3, 2, 4, 1, 5, 0, 6]
  };
  var clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };

  function create(ctx, view, opts) {
    opts = opts || {};
    var A = ctx.A, U = ctx.U;
    var selfAim = !!opts.selfAim;
    var stateRef = opts.initialState || null;
    var W = function () { return window.innerWidth; };
    var H = function () { return window.innerHeight; };

    var keys = { l: false, r: false, duck: false, al: false, ar: false, au: false, ad: false };
    var btnDuck = false, ptr = null, toldAim = false;
    var spot = { x: -1, y: -1, on: false, held: 0 };
    var aim = { x: 0, y: 1.5, z: -4.85, foe: -1, show: 0 };
    var pendingThrow = false, pendingSelf = false, pendingReady = false, pendingPackCol = -1, pendingSlideX = null;
    var autoT = 0, autoDuck = false;

    function setSpot(x, y) {
      spot.x = clamp(x / W(), 0.04, 0.96);
      spot.y = clamp(y / H(), 0.1, 0.8);
    }

    function aimAtSpot(st) {
      if (spot.x < 0) {
        var p = view.toScreen(1.3, 1.7, -4.85);
        setSpot(p.x, p.y);
      }
      var res = view.aimAt(view.rayAt(spot.x * W(), spot.y * H()), st);
      aim.x = res.x; aim.y = res.y; aim.z = res.z; aim.foe = res.foe;
    }

    function isDuckingNow(st, hook) {
      if (!st || (st.phase !== "fight" && st.phase !== "pre")) return false;
      if (hook && hook.duck != null) return !!hook.duck;
      return keys.duck || btnDuck;
    }

    function letGo() {
      for (var k in keys) keys[k] = false;
      btnDuck = false;
      ptr = null;
    }

    var onKey = function (e) {
      var st = stateRef;
      var down = e.type === "keydown", k = e.key;
      var arrow = { ArrowLeft: "al", ArrowRight: "ar", ArrowUp: "au", ArrowDown: "ad" }[k];
      if (arrow && !selfAim) {
        keys[arrow] = down;
        if (down && st && st.phase === "fight") spot.on = true;
        e.preventDefault();
      } else if (k === "ArrowLeft" || k === "a" || k === "A") {
        keys.l = down; e.preventDefault();
      } else if (k === "ArrowRight" || k === "d" || k === "D") {
        keys.r = down; e.preventDefault();
      } else if (k === "ArrowDown" || k === "s" || k === "S") {
        keys.duck = down; e.preventDefault();
      } else if ((k === " " || k === "ArrowUp" || k === "w" || k === "W") && down && !e.repeat) {
        e.preventDefault();
        if (!st) return;
        if (st.phase === "fight" && selfAim) {
          pendingSelf = true; pendingThrow = true;
        } else if (st.phase === "fight") {
          if (spot.x < 0 && !toldAim) {
            toldAim = true;
            view.hint("Aim with the arrow keys!", true);
          }
          aimAtSpot(st);
          pendingSelf = false; pendingThrow = true;
        } else if (st.phase === "build" && k === " ") {
          pendingReady = true;
        }
      }
    };

    var duckOn = function (e) {
      e.preventDefault();
      if (A && A.unlock) A.unlock();
      btnDuck = true;
      try { view.duckBtn.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
    };
    var duckOff = function () { btnDuck = false; };
    var noMenu = function (e) { e.preventDefault(); };

    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", letGo);
    if (view.duckBtn) {
      view.duckBtn.addEventListener("pointerdown", duckOn);
      view.duckBtn.addEventListener("pointerup", duckOff);
      view.duckBtn.addEventListener("pointercancel", duckOff);
      view.duckBtn.addEventListener("lostpointercapture", duckOff);
      view.duckBtn.addEventListener("contextmenu", noMenu);
    }

    if (ctx.onPointer) {
      ctx.onPointer(function (e) {
        var st = stateRef;
        if (!st) return;
        if (st.phase === "build") {
          if (e.type === "down") {
            var col = view.tapBuildCol(e.x, e.y, st);
            if (col >= 0) pendingPackCol = col;
            else if (st.blocksLeft > 0) view.hint("Tap a green + to pack a block.");
          }
          return;
        }
        if (st.phase !== "fight" && st.phase !== "pre") { ptr = null; return; }
        if (e.y <= H() * 0.8 && !(ptr && ptr.slide)) {
          setSpot(e.x, e.y);
          if (!selfAim) spot.on = false;
        }
        if (e.type === "down") {
          if (e.y > H() * 0.8) {
            ptr = { slide: true, x: e.x, px0: st.pxT };
          } else {
            ptr = { slide: false };
            var a0 = view.aimAt(e, st);
            aim.x = a0.x; aim.y = a0.y; aim.z = a0.z; aim.foe = a0.foe; aim.show = 99;
            view.drawAim(aim, st.megaReady, aim.show, 0);
          }
        } else if (e.type === "move" && ptr) {
          if (ptr.slide) {
            pendingSlideX = clamp(ptr.px0 + (e.x - ptr.x) * (2 * C.XMAX) / (0.45 * W()), -C.XMAX, C.XMAX);
          } else {
            var a1 = view.aimAt(e, st);
            aim.x = a1.x; aim.y = a1.y; aim.z = a1.z; aim.foe = a1.foe;
            view.drawAim(aim, st.megaReady, aim.show, 0);
          }
        } else if (e.type === "up" && ptr) {
          if (!ptr.slide) {
            var a2 = view.aimAt(e, st);
            aim.x = a2.x; aim.y = a2.y; aim.z = a2.z; aim.foe = a2.foe;
            view.drawAim(aim, st.megaReady, aim.show, 0);
            aim.show = 0;
            if (st.phase === "fight") { pendingSelf = false; pendingThrow = true; }
          }
          ptr = null;
        }
      });
    }

    function autoplay(st, dt) {
      autoT -= dt;
      if (st.phase === "build") {
        if (autoT <= 0) {
          autoT = 0.25;
          if (st.blocksLeft > 0) {
            var order = [3, 2, 4, 1, 5, 0, 6, 3, 2, 4, 1, 5, 3, 2];
            pendingPackCol = order[C.BUILD_BLOCKS - st.blocksLeft];
          } else {
            pendingReady = true;
          }
        }
        return;
      }
      if (st.phase !== "fight") return;
      if (st.ammo === 0) autoDuck = true;
      else if (st.ammo >= C.AMMO_MAX) autoDuck = false;
      keys.duck = autoDuck;
      if (!autoDuck && autoT <= 0) {
        autoT = U.rand(0.55, 1.0);
        if (SD.SnowRules && SD.SnowRules.autoAim) {
          var aa = SD.SnowRules.autoAim(st);
          aim.x = aa.x; aim.y = aa.y; aim.z = aa.z; aim.foe = aa.foe;
        }
        if (aim.foe >= 0 || Math.random() < 0.3) {
          aim.y += U.rand(-0.3, 0.3);
          view.drawAim(aim, st.megaReady, 1, 0);
          aim.show = 0;
          pendingSelf = false;
          pendingThrow = true;
        }
      }
    }

    function poll(st, dt, rdt, hook) {
      stateRef = st;
      if (hook && hook.auto) autoplay(st, dt);

      var ducking = isDuckingNow(st, hook);
      if (st.phase === "fight") {
        var kxSpot = (keys.ar ? 1 : 0) - (keys.al ? 1 : 0);
        var kySpot = (keys.ad ? 1 : 0) - (keys.au ? 1 : 0);
        if (kxSpot || kySpot) {
          if (spot.x < 0) aimAtSpot(st);
          spot.held += dt;
          var v = Math.min(0.95, 0.3 + spot.held * 1.3) * H() * dt;
          setSpot(spot.x * W() + kxSpot * v, spot.y * H() + kySpot * v);
        } else {
          spot.held = 0;
        }
        if (spot.on && !ptr && st.throwQ < 0 && !ducking) {
          aimAtSpot(st);
          aim.show = 1.2;
        }
      }

      if (aim.show > 0 && st.throwQ < 0 && (!st.playerBallInAir || spot.on)) {
        aim.show = Math.max(0, aim.show - dt);
        view.drawAim(aim, st.megaReady, aim.show, rdt);
      } else if (aim.show > 0) {
        aim.show = 0;
        view.hideAim();
      }

      var moveX = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
      var aimWorld = Object.freeze({ x: aim.x, y: aim.y, z: aim.z, foe: aim.foe });
      var intent = Object.freeze({
        slideX: pendingSlideX,
        moveX: moveX,
        duck: ducking,
        throwReq: pendingThrow && !pendingSelf,
        selfAimReq: pendingThrow && pendingSelf,
        aimWorld: aimWorld,
        aimShow: aim.show > 0,
        packCol: pendingPackCol,
        readyReq: pendingReady,
        handPos: Object.freeze(view.getHandPos())
      });

      pendingThrow = false;
      pendingSelf = false;
      pendingReady = false;
      pendingPackCol = -1;
      pendingSlideX = null;
      return intent;
    }

    function destroy() {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", letGo);
      if (view.duckBtn) {
        view.duckBtn.removeEventListener("pointerdown", duckOn);
        view.duckBtn.removeEventListener("pointerup", duckOff);
        view.duckBtn.removeEventListener("pointercancel", duckOff);
        view.duckBtn.removeEventListener("lostpointercapture", duckOff);
        view.duckBtn.removeEventListener("contextmenu", noMenu);
      }
      letGo();
    }

    return {
      poll: poll,
      letGo: letGo,
      clearSpot: function () { spot.on = false; aim.show = 0; view.hideAim(); },
      aimScreen: function (x, y, st) {
        stateRef = st;
        var res = view.aimAt(view.rayAt(x, y), st);
        aim.x = res.x; aim.y = res.y; aim.z = res.z; aim.foe = res.foe; aim.show = 99;
        view.showHeldAimBall(st);
        view.drawAim(aim, st.megaReady, aim.show, 0);
        return aim.foe;
      },
      throwScreen: function (x, y, st) {
        stateRef = st;
        var res = view.aimAt(view.rayAt(x, y), st);
        aim.x = res.x; aim.y = res.y; aim.z = res.z; aim.foe = res.foe;
        view.drawAim(aim, st.megaReady, 1, 0);
        aim.show = 0;
        pendingSelf = false;
        pendingThrow = true;
      },
      spot: function () { return { x: spot.x * W(), y: spot.y * H(), foe: aim.foe, on: spot.on }; },
      autoplay: autoplay,
      destroy: destroy
    };
  }

  SD.SnowInput = { create: create };
})(window.SD);
