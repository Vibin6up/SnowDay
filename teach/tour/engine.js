/* The tour itself: it goes to the page of a step, opens the window the step is in, puts the light on the real control and a card
   beside it. It runs only in a page opened with ?tour=, where every class is made up (backend.js). */
import { render } from "../js/vendor/preact.js";
import { S, dropToasts, loadClasses, set } from "../js/state.js";
import { openRoom } from "../js/room.js";
import { Button, html } from "../js/ui.js";
import { chaptersFor } from "./steps.js";
import { reset, who } from "./backend.js";
import { leave, looksReady, tick } from "./kit.js";

const root = Object.assign(document.createElement("div"), { id: "tour" });
let now = null;                 // the step on screen: { chapter, i, step, end, lost }
let turn = 0;                   // goes up with every move, so that an older one stops
let busy = false;               // on the way to a step: nothing can be pressed
let gone = 0;                   // since when the control of this step is missing
const IDLE = 30 * 60000;        // unused for so long, the sample goes away by itself
let used = Date.now();

const chapters = () => chaptersFor(who);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(look, ms) { for (const end = Date.now() + ms; ;) { const got = look(); if (got || Date.now() > end) return got || null; await pause(40); } }
const top = () => [...document.querySelectorAll("dialog[open]")].pop() || null;
const all = (name) => [...document.querySelectorAll(`[data-tour="${name}"]`)];
/** The control of a step: the first one that can be seen, in the window on top when one is open. */
const find = (name) => { const d = top(); return all(name).find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && (!d || d.contains(e))) || null; };
/** What a screen reader says is lit: its own name, or its words one by one, or the name of the button in it. */
function nameOf(e) {
  const words = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) words.push(w.currentNode.data.trim());
  return (e.getAttribute("aria-label") || e.placeholder || words.filter(Boolean).join(" ") || e.querySelector("[aria-label]")?.getAttribute("aria-label") || "").slice(0, 80);
}
/** What a person would press in it: the button itself, or a choice that is not taken yet. */
const press = (e) => (e.matches("button,a") ? e : e.querySelector("input:not(:checked)") || e.querySelector("button,a,summary") || e).click();

async function closeWindows() {
  for (let n = 0; n < 4 && top(); n++) { const d = top(), x = d.querySelector('.big-close,[aria-label="Close"]'); if (!x) return; x.click(); await until(() => !d.isConnected || !d.open, 1500); }
}
/** Standing still: the same place three looks in a row, and nothing sliding in. */
async function still(name) {
  let was = "", n = 0;
  return until(() => {
    const e = find(name); if (!e) { n = 0; return null; }
    const r = e.getBoundingClientRect(), at = `${r.left},${r.top},${r.width},${r.height}`, d = top();
    n = at === was && !(d && d.getAnimations().some((a) => a.playState === "running")) ? n + 1 : 0; was = at;
    return n >= 3 ? e : null;
  }, 8000);
}

async function show(chapter, i, pressed = false) {
  const mine = ++turn, step = chapter.steps[i], old = now && now.step;
  busy = true; gone = 0;
  if (!step) {
    await closeWindows();
    if (mine === turn) { tick(chapter.id); now = { chapter, i, end: true }; busy = false; home(); draw(); address("1"); card()?.focus({ preventScroll: true }); }
    return;
  }
  if (top() && !(step.window && (pressed || find(step.on) || old && old.window === step.window))) await closeWindows();
  // "replace", so that Back leaves the tour and does not walk through its steps.
  if ((location.hash || "#/") !== step.at) location.replace(step.at);
  let e = step.first ? null : await until(() => find(step.on), 10000);
  if (step.first) {
    if (pressed) await until(() => find(step.on), 5000);
    const opener = await until(() => find(step.on) || find(step.first), 10000);
    if (opener && !find(step.on)) press(opener);
    e = await until(() => find(step.on), 10000);
  }
  if (mine !== turn) return;
  if (e) { await bring(step); if (mine !== turn) return; }
  dropToasts();
  now = { chapter, i, step, lost: !find(step.on), points: find(step.on) ? nameOf(find(step.on)) : "" };
  if (now.lost) console.warn(`tour: nothing to point at for "${step.on}"`);
  busy = false; home(); draw(); fit();
  address(chapter.id + (i ? "-" + (i + 1) : ""));
  card()?.focus({ preventScroll: true });
}
async function bring(step) {
  if (!await still(step.on)) return;
  const e = find(step.on), r = e.getBoundingClientRect();
  if (scroller(e) || r.top < free(e) || r.bottom > innerHeight - 24) roll(e, "center");
  await still(step.on);
}
/** What stands in the address: a reload then opens the same card again. */
const address = (id) => history.replaceState(null, "", "?tour=" + id + location.hash);

// ---------- moving about ----------
const next = (pressed) => { if (now && !busy) show(now.chapter, now.i + 1, pressed); };
/** "Next" on a "Try it" step presses the control for whoever would rather watch. */
function onward() {
  const t = target(); if (!now || busy) return;
  if (t && !t.disabled) { pressedIt(); press(t); } else next(false);
}
/** The page needs a moment for what a press began. */
function pressedIt() { busy = true; const mine = turn; setTimeout(() => { if (mine !== turn) return; busy = false; next(true); }, 200); }
const back = () => { if (now && !busy && now.i > 0) show(now.chapter, now.i - 1); };
function stop() { turn++; busy = false; now = null; draw(); address("1"); }
const after = () => { const list = chapters(); return list[list.findIndex((c) => c.id === now.chapter.id) + 1]; };
/** No tick for a chapter that was skipped: "Go on" offers it again. */
const skip = () => { const to = after(); if (busy) return; if (to) play(to.id); else { stop(); location.replace("#/tour"); } };
/** One chapter, always from the same sample. */
export async function play(id, at = 0) {
  const chapter = chapters().find((c) => c.id === id) || chapters()[0];
  turn++; busy = true;
  await looksReady();
  await closeWindows();
  reset(); set({ drafts: {}, child: null, undo: null }); dropToasts();
  if (!document.fullscreenElement) scrollTo(0, 0);
  try { await loadClasses(); if (S.room) await openRoom("sample"); } catch { /* made-up classes always answer */ }
  now = null;
  await show(chapter, Math.min(at, chapter.steps.length - 1));
}

// ---------- the card ----------
const card = () => root.querySelector(".tour-card");
function Card() {
  if (!now) return html`<div class="tour-bar" role="region" aria-label="Tour"><p>Look around. Nothing here is saved.</p><a class="btn" href="#/tour">Chapters</a><${Button} onClick=${leave}>Leave the tour</${Button}></div>`;
  const { chapter, i, step, end, lost, points } = now, to = after();
  const frame = (at, title, text, foot) => html`<section class="card tour-card" key="card" role="dialog" aria-modal=${step && step.act ? null : "true"} aria-labelledby="tour-title" aria-describedby="tour-text" tabindex="-1">
    <div class="tour-top"><p class="small">${at}</p>${!end && html`<button type="button" class="link" onClick=${leave}>Leave the tour</button>`}</div><h2 id="tour-title">${title}</h2><div id="tour-text">${text}</div><div class="row">${foot}</div></section>`;
  if (end) return html`<i class="tour-shade"></i><i class="tour-ring dark"></i>${frame(chapter.title, to ? "That is this chapter" : "That is the whole tour", html`<p>${to ? `Next comes “${to.title}”. You can also stop here and go on another day.` : "You can see it again at any time: “Tour” is in your own menu at the top right. The made-up class goes away now."}</p>`,
    to ? html`<button type="button" class="link" onClick=${leave}>Stop here</button><span class="grow"></span><${Button} kind="main" onClick=${() => play(to.id)}>Next chapter</${Button}>` : html`<a class="btn" href="#/tour" onClick=${stop}>Chapters</a><span class="grow"></span><${Button} kind="main" onClick=${leave}>Go to my classes</${Button}>`)}`;
  return html`${["a", "b", "c", "d"].map((k) => html`<i class="tour-shade" key=${k}></i>`)}${!step.act && !lost && html`<i class="tour-cover" key="cover"></i>`}<i class=${"tour-ring" + (lost ? " dark" : step.act ? " act" : "")} key="ring"></i>
    ${frame(`${chapter.title} · ${i + 1} of ${chapter.steps.length}`, step.title, html`<p>${step.text}</p>${step.act && html`<p class="tour-act"><b>Try it:</b> ${step.act}</p>`}${points && html`<p class="sr">The light is on: ${points}. The right and left arrow keys go on and back, Escape leaves the tour.</p>`}`,
    html`<button type="button" class="link" onClick=${skip}>Skip chapter</button><span class="grow"></span>${i > 0 && html`<${Button} onClick=${back}>Back</${Button}>`}<${Button} kind="main" onClick=${onward}>Next</${Button}>`)}`;
}
function draw() { render(html`<${Card} />`, root); place(); }

const put = (e, x, y, w, h) => { const css = `left:${x}px;top:${y}px;right:auto;bottom:auto;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; if (e.dataset.at !== css) { e.dataset.at = css; e.style.cssText = css; } };
/** What sticks to the top of the page and would lie over a control. */
function free(e) {
  if (top()) return 4;
  return Math.max(4, ...[...document.querySelectorAll(".top,.strip,.roster thead th")].map((x) => { const c = getComputedStyle(x); return c.position === "sticky" && !x.contains(e) && !e.closest(".top") && x.offsetHeight && (x.localName !== "th" || e.closest("tbody")) ? parseFloat(c.top) + x.offsetHeight : 0; }));
}
/** The part of a window that scrolls with the control in it, or null for the page itself. */
function scroller(e) {
  for (let box = e.parentElement; box && box !== document.body && box.localName !== "dialog"; box = box.parentElement) if (/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1) return box;
  return null;
}
/** Scrolls the page, or that part of a window. Nothing else may move, or a view without scroll bars is pushed away. */
function roll(e, to) {
  const box = scroller(e) || (top() ? null : document.scrollingElement); if (!box) return;
  const r = e.getBoundingClientRect(), page = box === document.scrollingElement, b = page ? { top: 0, bottom: innerHeight } : box.getBoundingClientRect(), y0 = Math.max(b.top, free(e)) + 10, y1 = Math.min(b.bottom, innerHeight) - 14;
  box.scrollBy({ top: to === "end" ? r.bottom - y1 : to === "center" && r.height < y1 - y0 ? r.top - (y0 + y1 - r.height) / 2 : r.top - y0, behavior: "instant" });
}
/** Tries the card as it is, then a low and wide one, each with the control higher or lower; at last only the upper part is lit. */
function fit() {
  const c = card(), e = now && now.step && !now.lost && find(now.step.on); if (!c || !e) return;
  now.part = false;
  for (const low of [false, true]) {
    c.classList.toggle("low", low);
    for (const to of ["", "center", "start", "end"]) { if (to) roll(e, to); if (place()) return; }
  }
  roll(e, "start"); now.part = true; place();
}
/** The light on the control, the card beside it. @returns false when the card would lie on the control, or something else does */
function place() {
  const c = card(); if (!c) return true;
  const W = innerWidth, H = innerHeight, w = c.offsetWidth, h = c.offsetHeight, e = now.step && !now.lost ? find(now.step.on) : null;
  const move = (x, y) => { c.style.left = Math.round(x) + "px"; c.style.top = Math.round(y) + "px"; };
  const ring = root.querySelector(".tour-ring"), shades = root.querySelectorAll(".tour-shade");
  if (!e) { put(ring, W / 2, H / 2, 0, 0); if (shades[0]) put(shades[0], 0, 0, W, H); move((W - w) / 2, (H - h) / 2); return true; }
  const G = 14, M = 8, r = e.getBoundingClientRect(), P = 6, x0 = Math.max(4, r.left - P), y0 = Math.max(4, r.top - P), x1 = Math.min(W - 4, r.right + P), y1 = Math.min(H - 4, r.bottom + P, now.part ? H - h - M - G : H);
  put(ring, x0, y0, x1 - x0, y1 - y0);
  [[0, 0, W, y0], [0, y1, W, H - y1], [0, y0, x0, y1 - y0], [x1, y0, W - x1, y1 - y0]].forEach((s, i) => put(shades[i], ...s));
  const cover = root.querySelector(".tour-cover"); if (cover) put(cover, x0, y0, x1 - x0, y1 - y0);
  const clampX = (x) => Math.min(Math.max(x, M), W - w - M), clampY = (y) => Math.min(Math.max(y, M), H - h - M);
  if (now.part) { move(clampX(x0), H - h - M); return true; }
  const spot = [[x1 + G, clampY(y0)], [x0 - G - w, clampY(y0)], [clampX(x0), y1 + G], [clampX(x0), y0 - G - h]].find(([x, y]) => x >= M && x + w <= W - M + 1 && y >= M && y + h <= H - M + 1);
  if (spot) move(...spot); else move(clampX(x0), H - y1 > y0 ? H - h - M : M);
  const box = scroller(e)?.getBoundingClientRect() || { top: 0, bottom: H };
  return !!spot && r.top >= Math.max(box.top, free(e)) - 1 && r.bottom <= Math.min(box.bottom, H) + 1;
}

// ---------- always ----------
const resting = () => !!S.asking || !S.me || S.screen !== "in";
/** Windows of the page make everything outside them dead, so the tour moves into the one on top. */
function home() {
  const to = !resting() && top() || document.body;
  root.hidden = resting() || !now && !!top();
  if (root.parentNode !== to) { to.append(root); if (now && !busy) card()?.focus({ preventScroll: true }); }
}
/** A look now and then is enough: scrolling and a new size are heard at once (begin). */
function look() {
  home();
  if (now && now.step && !busy && !resting()) {
    if (!now.lost && !find(now.step.on)) {
      gone ||= Date.now();
      // The person closed the window the step was in: go on. Anything else: find the way back to the step.
      if (Date.now() - gone > 700) { if (now.step.window && !top()) next(false); else show(now.chapter, now.i); }
    } else { gone = 0; place(); }
  }
  setTimeout(look, busy ? 50 : 250);
}
const target = () => (now && now.step && now.step.act ? find(now.step.on) : null);
const off = () => !now || !!S.asking;
function keys(e) {
  if (off() || e.ctrlKey || e.metaKey || e.altKey) return;
  const halt = () => { e.preventDefault(); e.stopImmediatePropagation(); }, t = target(), inside = t && t.contains(document.activeElement);
  if (e.key === "Escape") { halt(); leave(); }
  else if (busy) halt();
  else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !(inside && t.querySelector("input"))) { halt(); if (e.key === "ArrowLeft") back(); else if (!now.end) onward(); }
  else if (e.key === "Tab") {
    halt();
    const can = (box) => (box ? [box, ...box.querySelectorAll("button,a,input")].filter((x) => x.matches("button,a[href],input") && !x.disabled) : []), list = [...can(t), ...can(card())];
    const at = list.indexOf(document.activeElement); (list[at < 0 ? (e.shiftKey ? list.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + list.length) % list.length])?.focus();
  }
}

/** Called once, by the back end of the tour, while the page is still opening. */
export async function begin() {
  await looksReady();
  await until(() => S.me && S.screen === "in" && S.classes, 3600000);
  addEventListener("keydown", keys, true);
  // Before the page hears of it: a moment later the control may lie under the window it opened.
  document.addEventListener("click", (e) => { const t = target(); if (t && !busy && !root.contains(e.target) && t.contains(e.target)) pressedIt(); }, true);
  document.addEventListener("focusin", (e) => { if (off() || root.contains(e.target) || target()?.contains(e.target)) return; card()?.focus({ preventScroll: true }); });
  for (const what of ["pointerdown", "keydown", "wheel"]) addEventListener(what, () => { used = Date.now(); }, { passive: true, capture: true });
  setInterval(() => { if (Date.now() - used > IDLE) leave(); }, 10000);
  addEventListener("scroll", () => { if (now && !busy) place(); }, { passive: true, capture: true });
  addEventListener("resize", () => { if (now && !busy) { if (now.step) fit(); else place(); } });
  document.documentElement.classList.add("touring");
  const [id, n] = (new URLSearchParams(location.search).get("tour") || "").split("-"), known = chapters().some((c) => c.id === id);
  if (!known) { history.replaceState(null, "", "?tour=1#/tour"); dispatchEvent(new Event("hashchange")); }
  tick(null);
  draw(); look();
  if (known) play(id, Math.max(0, (parseInt(n, 10) || 1) - 1));
}
