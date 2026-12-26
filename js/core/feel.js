/* Snow Day core: zero-forced-reflow tactile UI micro-feedback via Web Animations API. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const active = new WeakMap();
  const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

  /** Return true when reduced motion is active via engine setting, calmMode, sensoryCalm, or OS preference. */
  function isReduced() {
    if (SD.E && SD.E.reduceMotion) return true;
    if (SD.save && SD.save.settings && SD.save.settings.calmMode) return true;
    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    try {
      const mq = typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia(REDUCE_QUERY)
        : (typeof matchMedia === "function" ? matchMedia(REDUCE_QUERY) : null);
      return !!(mq && mq.matches);
    } catch (_) {
      return false;
    }
  }

  /** Run a compositor-only WAAPI animation without forcing layout or overlapping prior anims. */
  function runAnim(el, keyframes, options) {
    if (!el || typeof el.animate !== "function" || isReduced()) return null;
    const prev = active.get(el);
    if (prev && typeof prev.cancel === "function") {
      try { prev.cancel(); } catch (_) {}
    }
    try {
      const anim = el.animate(keyframes, options);
      if (anim) active.set(el, anim);
      return anim || null;
    } catch (_) {
      return null;
    }
  }

  const PRESS_KF = [
    { transform: "scale(1)", offset: 0 },
    { transform: "scale(0.95)", offset: 0.35 },
    { transform: "scale(1.02)", offset: 0.75 },
    { transform: "scale(1)", offset: 1 }
  ];
  const PRESS_OPTS = { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

  const CHIP_KINDS = {
    pop: {
      kf: [
        { transform: "scale(1)" },
        { transform: "scale(1.16)", offset: 0.4 },
        { transform: "scale(1)" }
      ],
      opts: { duration: 280, easing: "ease-out" }
    },
    bonus: {
      kf: [
        { transform: "scale(1)" },
        { transform: "scale(1.2)", offset: 0.4 },
        { transform: "scale(1)" }
      ],
      opts: { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    },
    warn: {
      kf: [
        { transform: "scale(1)" },
        { transform: "scale(1.1) translateX(-2px)", offset: 0.3 },
        { transform: "scale(1.1) translateX(2px)", offset: 0.65 },
        { transform: "scale(1)" }
      ],
      opts: { duration: 260, easing: "ease-out" }
    }
  };

  const TICK_WARN_KF = [
    { transform: "scale(1)" },
    { transform: "scale(1.08)", offset: 0.35 },
    { transform: "scale(1)" }
  ];
  const TICK_WARN_OPTS = { duration: 180, easing: "ease-out" };

  const TOAST_KF = [
    { transform: "translateY(4px) scale(0.97)", opacity: 0.85 },
    { transform: "translateY(-1px) scale(1.02)", offset: 0.65 },
    { transform: "translateY(0) scale(1)", opacity: 1 }
  ];
  const TOAST_OPTS = { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

  /** Tactile 70 ms 0.95 dip followed by a light spring back. */
  function press(el) {
    return runAnim(el, PRESS_KF, PRESS_OPTS);
  }

  /** Pulse a HUD chip without triggering a forced synchronous reflow. */
  function pulseChip(el, kind) {
    const spec = CHIP_KINDS[kind] || CHIP_KINDS.pop;
    return runAnim(el, spec.kf, spec.opts);
  }

  /** Subtle scale bump on the final 5 seconds of a wall-clock countdown. */
  function tickWarn(el, secsLeft) {
    const s = Number(secsLeft);
    if (!Number.isFinite(s) || s <= 0 || s > 5) return null;
    return runAnim(el, TICK_WARN_KF, TICK_WARN_OPTS);
  }

  /** Crisp upward bump for toast or banner appearances. */
  function toastBump(el) {
    return runAnim(el, TOAST_KF, TOAST_OPTS);
  }

  function findMatch(target, root, selector) {
    if (!target) return null;
    if (!selector) return target;
    if (typeof target.closest === "function") {
      const hit = target.closest(selector);
      if (!hit) return null;
      if (typeof root.contains === "function" && !root.contains(hit)) return null;
      return hit;
    }
    if (typeof target.matches === "function" && target.matches(selector)) return target;
    return null;
  }

  function isDisabled(el) {
    if (el.disabled) return true;
    return typeof el.getAttribute === "function" && el.getAttribute("aria-disabled") === "true";
  }

  /** Attach delegated pointerdown tactile press feedback; returns an unbind function. */
  function bindPress(root, selector) {
    if (!root || typeof root.addEventListener !== "function") return () => {};
    const onPointerDown = (e) => {
      if (e && typeof e.button === "number" && e.button !== 0) return;
      const hit = findMatch(e && e.target, root, selector);
      if (!hit || isDisabled(hit)) return;
      press(hit);
    };
    root.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      if (typeof root.removeEventListener === "function") {
        root.removeEventListener("pointerdown", onPointerDown);
      }
    };
  }

  SD.Feel = {
    isReduced,
    press,
    pulseChip,
    tickWarn,
    toastBump,
    bindPress
  };
})(window.SD);
