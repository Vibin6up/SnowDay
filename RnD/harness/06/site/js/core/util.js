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
})(window.SD);
