/* Tests for teach/js/reports/digest.js 1-page positive Family Progress Note print CSS & formatting. */
import { test } from "node:test";
import assert from "node:assert/strict";

const _origSetInterval = globalThis.setInterval;
globalThis.self ??= {};
globalThis.location ??= { hash: "", search: "", href: "https://school.example/", hostname: "school.example", protocol: "https:" };
const appended = [];
globalThis.document ??= {
  hidden: false,
  addEventListener() {},
  getElementById(id) { return appended.find((el) => el.id === id) || null; },
  createElement(tag) { return { tagName: tag.toUpperCase(), id: "", textContent: "" }; },
  head: { appendChild(el) { appended.push(el); return el; } }
};
globalThis.addEventListener ??= () => {};
globalThis.setInterval = () => 0;

const {
  DIGEST_PRINT_CSS,
  ensureDigestPrintStyles,
  formatFamilyNoteText
} = await import("../teach/js/reports/digest.js");
globalThis.setInterval = _origSetInterval;

test("DIGEST_PRINT_CSS defines clean 1-page print layout for Family Progress Note", () => {
  assert.match(DIGEST_PRINT_CSS, /@media print/);
  assert.match(DIGEST_PRINT_CSS, /@page\s*\{\s*size:\s*letter portrait/);
  assert.match(DIGEST_PRINT_CSS, /\.rp-digest-note/);
  assert.match(DIGEST_PRINT_CSS, /break-inside:\s*avoid/);
  assert.match(DIGEST_PRINT_CSS, /\.rp-notpaper\s*\{\s*display:\s*none\s*!important/);
  assert.equal(ensureDigestPrintStyles(), true);
  assert.equal(ensureDigestPrintStyles(), true);
  assert.equal(appended.filter((el) => el.id === "sdDigestPrintStyle").length, 1);
});

test("formatFamilyNoteText formats positive student note cleanly", () => {
  const txt = formatFamilyNoteText({
    student: { name: "Alex" },
    class: { name: "Room 4" },
    range: { from: "2026-12-14", to: "2026-12-18" },
    greeting: "Hello!",
    summary: "Great curiosity this week.",
    effort: { effort_highlights: ["Practiced 4 days"] },
    strengths: [{ name: "Addition", highlight: "Confident mental math" }],
    skills_practiced: [{ name: "Patterns", subject: "math", note: "Explored repeating shapes" }],
    home_activity: { title: "Snowflake Count", minutes: "5 min", prompt: "Count paper snowflakes together." },
    closing: "Thank you for supporting learning at home!"
  });
  assert.match(txt, /Family Progress Note — Alex/);
  assert.match(txt, /Great curiosity this week\./);
  assert.match(txt, /Snowflake Count/);
  assert.match(txt, /Thank you for supporting learning at home!/);
});
