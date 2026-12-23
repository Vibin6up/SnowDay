/* Snow Day core: small helpers shared by every file. Everything lives on window.SD. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";
  const U = {};
  U.$ = (id) => document.getElementById(id);
  U.rand = (a, b) => a + Math.random() * (b - a);
  U.randi = (a, b) => Math.floor(U.rand(a, b + 1));
  U.pick = (a) => a[Math.floor(Math.random() * a.length)];
  U.shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  U.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  U.hex = (n) => "#" + n.toString(16).padStart(6, "0");
  U.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  U.cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /** Promise that resolves after ms. Use SD.E.wait(seconds) inside games instead, so pausing works. */
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  SD.U = U;
  /* F-09 hook: the speed numbers (js/core/perf.js) are fetched only for ?perf=1 or ?perf=lap in the address, here, before
     save.js runs, or from a button behind the teacher PIN (ui.js). A child without either never loads that file. */
  U.speed = (row) => {
    const m = document.querySelector('meta[name="snowday-build"]'), src = "js/core/perf.js" + (m ? "?v=" + m.content : "");
    if (!row) return document.write(`<script src="${src}"></script>`);
    const add = (text, fn) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = text; b.onclick = fn; row.appendChild(b); };
    add("Speed numbers on or off", () => { if (SD.Perf) return SD.Perf.toggle(); const s = document.createElement("script"); s.src = src; document.body.appendChild(s); });
    add("Speed lap (7 minutes)", () => location.assign("?perf=lap"));
  };
  if (window.location && /[?&]perf=(1|lap)\b/.test(location.search)) U.speed();
})(window.SD);
