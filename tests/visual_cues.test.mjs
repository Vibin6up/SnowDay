/* Tests for js/core/visual_cues.js (zero-reading animated SVG control cues). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SRC_PATH = new URL("../js/core/visual_cues.js", import.meta.url);
const SRC = fs.readFileSync(SRC_PATH, "utf8");

function makeSessionStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear()
  };
}

function loadCues(extraWindow = {}) {
  const window = { SD: {}, ...extraWindow };
  vm.runInNewContext(SRC, { window });
  return { VC: window.SD.VisualCues, window };
}

function assertValidSvgStructure(svg, label) {
  assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>[\s\S]*<\/svg>$/, `${label}: valid root svg`);
  assert.match(svg, /viewBox="0 0 120 120"/, `${label}: viewBox`);
  assert.ok(!/<text\b/i.test(svg), `${label}: zero text elements required`);
  assert.ok(!/<script\b/i.test(svg), `${label}: no script elements`);
  // Inspect actual tag attribute names (ignoring quoted attribute values) for event handlers.
  const tags = svg.match(/<[a-zA-Z][a-zA-Z0-9]*\b[^>]*>/g) || [];
  for (const tag of tags) {
    const withoutValues = tag.replace(/"[^"]*"/g, '""');
    assert.ok(!/\son[a-z]+\s*=/i.test(withoutValues), `${label}: no inline event handlers in ${tag}`);
  }
  // Check tag balance (self-closing ignored).
  const tokens = svg.match(/<\/?[a-zA-Z][a-zA-Z0-9]*\b[^>]*\/?>/g) || [];
  const stack = [];
  for (const tok of tokens) {
    if (tok.startsWith("</")) {
      const name = tok.slice(2, -1).trim();
      assert.equal(stack.pop(), name, `${label}: mismatched closing tag </${name}>`);
    } else if (!tok.endsWith("/>")) {
      const name = /^<([a-zA-Z][a-zA-Z0-9]*)/.exec(tok)[1];
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed tags`);
}

test("exposes 6 primary actions (plus wasd) and 4 input modes", () => {
  const { VC } = loadCues();
  assert.deepEqual([...VC.ACTIONS], ["tap", "drag", "hold", "arrows", "space", "switch_tap"]);
  assert.deepEqual([...VC.ALL_ACTIONS], ["tap", "drag", "hold", "arrows", "wasd", "space", "switch_tap"]);
  assert.deepEqual([...VC.MODES], ["touch", "mouse", "keyboard", "switch"]);
});

test("all 6 actions (+ wasd) x 4 modes render distinct, valid animated SVGs with zero text", () => {
  const { VC } = loadCues();
  VC.setReduceMotion(false);
  VC.setCalm(false);

  const seenAll = new Set();
  for (const action of VC.ALL_ACTIONS) {
    const modeSvgs = new Set();
    for (const mode of VC.MODES) {
      const svg = VC.svgFor(action, mode);
      const tag = `${action}/${mode}`;
      assertValidSvgStructure(svg, tag);
      assert.match(svg, new RegExp(`data-action="${action}"`), tag);
      assert.match(svg, new RegExp(`data-mode="${mode}"`), tag);
      assert.match(svg, /data-motion="animated"/, tag);
      assert.match(svg, /data-contrast="normal"/, tag);
      assert.match(svg, /aria-hidden="true"/, tag);
      assert.match(svg, /<(?:animate|animateTransform|animateMotion)\b/, `${tag}: animated SVG node`);
      assert.ok(!modeSvgs.has(svg), `${tag}: distinct per mode`);
      assert.ok(!seenAll.has(svg), `${tag}: distinct globally`);
      modeSvgs.add(svg);
      seenAll.add(svg);
    }
  }
  assert.equal(seenAll.size, VC.ALL_ACTIONS.length * VC.MODES.length);
});

test("XSS-safe escaping and strict option sanitization", () => {
  const { VC } = loadCues();
  const payload = `<img src=x onerror="alert(1)"> & 'quotes'`;
  const svg = VC.svgFor("tap", "touch", {
    label: payload,
    title: `</title><script>alert(2)</script>`,
    color: `red" onload="alert(3)`,
    accent: `url(javascript:alert(4))`,
    ink: `<script>bad</script>`,
    className: `ok-cls bad"onclick="x`,
    size: "9999"
  });
  assertValidSvgStructure(svg, "xss");
  assert.ok(!svg.includes("<img"), "label HTML escaped");
  assert.ok(!svg.includes("<script"), "title/color script escaped");
  assert.ok(!svg.includes('onload="'), "color cannot inject attrs");
  assert.ok(!svg.includes('onclick="'), "className cannot inject attrs");
  assert.ok(!svg.includes("javascript:"), "url(javascript:) rejected");
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; &#39;quotes&#39;"/);
  assert.match(svg, /<title>&lt;\/title&gt;&lt;script&gt;alert\(2\)&lt;\/script&gt;<\/title>/);
  assert.match(svg, /class="[^"]*\bok-cls\b[^"]*"/);
  assert.match(svg, /width="512" height="512"/, "size clamped safely");
});

test("detectMode prioritizes switch, then explicit mode, touch, mouse, and keyboard fallback", () => {
  const { VC } = loadCues();
  assert.equal(VC.detectMode({ switchScan: 2500, navigator: { maxTouchPoints: 5 } }), "switch");
  assert.equal(VC.detectMode({ access: { switchScan: 1500 }, hasTouch: true }), "switch");
  assert.equal(VC.detectMode({ lastInput: "keyboard", navigator: { maxTouchPoints: 2 } }), "keyboard");
  assert.equal(VC.detectMode({ navigator: { maxTouchPoints: 5 } }), "touch");
  assert.equal(VC.detectMode({ matchMedia: (q) => ({ matches: q === "(pointer: coarse)" }) }), "touch");
  assert.equal(VC.detectMode({ matchMedia: (q) => ({ matches: q === "(pointer: fine)" }) }), "mouse");
  assert.equal(VC.detectMode({ pointer: "none" }), "keyboard");
  assert.equal(VC.detectMode({}), "mouse");

  // Access global switchScan auto-selected when svgFor omits mode.
  const withAccess = loadCues({
    SD: { Access: { is: (f) => f === "switchScan" } }
  }).VC;
  assert.equal(withAccess.detectMode(), "switch");
  assert.match(withAccess.svgFor("tap"), /data-mode="switch"/);
});

test("setReduceMotion and setCalm replace loops with static high-contrast SVG cues", () => {
  const { VC } = loadCues();
  VC.setReduceMotion(true);
  assert.equal(VC.isReduceMotion(), true);
  assert.equal(VC.isCalm(), false);

  for (const action of VC.ALL_ACTIONS) {
    for (const mode of VC.MODES) {
      const svg = VC.svgFor(action, mode);
      const tag = `reduce/${action}/${mode}`;
      assertValidSvgStructure(svg, tag);
      assert.match(svg, /data-motion="static"/, tag);
      assert.match(svg, /data-contrast="high"/, tag);
      assert.match(svg, /data-calm="false"/, tag);
      assert.ok(!/<(?:animate|animateTransform|animateMotion)\b|@keyframes|animation:/i.test(svg), `${tag}: no animations`);
      assert.match(svg, /#0b1224/, `${tag}: high-contrast ink`);
    }
  }

  VC.setReduceMotion(false);
  VC.setCalm(true);
  assert.equal(VC.isReduceMotion(), false);
  assert.equal(VC.isCalm(), true);
  const calmSvg = VC.svgFor("hold", "touch");
  assertValidSvgStructure(calmSvg, "calm/hold/touch");
  assert.match(calmSvg, /data-motion="static"/);
  assert.match(calmSvg, /data-contrast="high"/);
  assert.match(calmSvg, /data-calm="true"/);
  assert.ok(!/<(?:animate|animateTransform|animateMotion)\b/i.test(calmSvg));

  // Per-call override works cleanly without mutating global flags.
  const animOverride = VC.svgFor("hold", "touch", { calm: false, reduceMotion: false });
  assert.match(animOverride, /data-motion="animated"/);
  assert.equal(VC.isCalm(), true);

  VC.setCalm(false);
  assert.match(VC.svgFor("tap", "touch"), /data-motion="animated"/);
});

test("dismissAfterSuccess persists per session and ignores invalid actions", () => {
  const sessionStorage = makeSessionStorage();
  const { VC } = loadCues({ sessionStorage });

  assert.equal(VC.isDismissed("tap"), false);
  assert.equal(VC.shouldShow("tap"), true);
  assert.equal(VC.dismissAfterSuccess("tap"), true);
  assert.equal(VC.dismissAfterSuccess("tap"), false, "second dismissal returns false");
  assert.equal(VC.dismissAfterSuccess("wasd"), true);
  assert.equal(VC.dismissAfterSuccess("<script>"), false, "unknown action rejected");
  assert.equal(VC.isDismissed("tap"), true);
  assert.equal(VC.shouldShow("tap"), false);
  assert.deepEqual([...VC.getDismissed()], ["tap", "wasd"]);

  // Reloading in the same session restores dismissed hints.
  const { VC: VC2 } = loadCues({ sessionStorage });
  assert.equal(VC2.isDismissed("tap"), true);
  assert.equal(VC2.isDismissed("wasd"), true);
  assert.equal(VC2.isDismissed("drag"), false);

  VC2.resetDismissed();
  assert.equal(VC2.isDismissed("tap"), false);
  assert.deepEqual([...VC2.getDismissed()], []);

  // Reloading after reset stays empty.
  const { VC: VC3 } = loadCues({ sessionStorage });
  assert.equal(VC3.isDismissed("tap"), false);
});

test("dismissAfterSuccess falls back to memory when sessionStorage throws", () => {
  const brokenStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("quota"); },
    removeItem() { throw new Error("blocked"); }
  };
  const { VC } = loadCues({ sessionStorage: brokenStorage });
  assert.equal(VC.dismissAfterSuccess("space"), true);
  assert.equal(VC.isDismissed("space"), true);
  VC.resetDismissed();
  assert.equal(VC.isDismissed("space"), false);
});

test("unknown action and mode gracefully fall back to valid SVG", () => {
  const { VC } = loadCues();
  const svg = VC.svgFor("bogus", "telepathy");
  assertValidSvgStructure(svg, "fallback");
  assert.match(svg, /data-action="tap"/);
  assert.match(svg, /data-mode="mouse"/);
});

test("auto-detects sensoryCalm from SD.Access and reduced motion from matchMedia", () => {
  const calmVC = loadCues({ SD: { Access: { is: (f) => f === "sensoryCalm" } } }).VC;
  assert.equal(calmVC.isCalm(), true);
  assert.match(calmVC.svgFor("tap", "touch"), /data-motion="static"/);

  const mqVC = loadCues({ matchMedia: (q) => ({ matches: q === "(prefers-reduced-motion: reduce)" }) }).VC;
  assert.equal(mqVC.isReduceMotion(), true);
  assert.match(mqVC.svgFor("drag", "mouse"), /data-motion="static"/);
});
