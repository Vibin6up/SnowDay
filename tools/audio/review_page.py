"""The page he listens on: one self-contained HTML file next to the clips, opened by double-click. No network."""
import json
from plan import PART_NAMES

def build(report):
    data = {"items": report["items"], "missing": report["missing"], "parts": PART_NAMES, "made": report["made"],
            "files": [f for f in report["files"] if f["trouble"]]}
    # "<" is written as an escape so no text in the data can end the script block.
    return PAGE.replace("/*DATA*/", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c"))

PAGE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Listen to your clips</title><link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}
body{margin:0;font:18px/1.45 system-ui,sans-serif;background:#eef4fa;color:#14263a}
header,main,footer{max-width:1000px;margin:auto;padding:14px 18px}
h1{margin:6px 0;font-size:30px} h2{margin:26px 0 8px;font-size:23px}
button{font:inherit;font-weight:600;min-height:48px;padding:8px 18px;border:2px solid #2b5c8a;border-radius:12px;background:#fff;color:#14263a;cursor:pointer}
button:hover{background:#e2eefa} button:focus-visible,textarea:focus-visible{outline:4px solid #f0a020;outline-offset:2px}
.big{font-size:21px;min-height:60px;background:#1f5f99;color:#fff} .big:hover{background:#174a78}
#bar{position:sticky;top:0;z-index:2;background:#d5e5f4;border-bottom:2px solid #9dbdd9}
#bar div{max-width:1000px;margin:auto;padding:10px 18px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.card{background:#fff;border:3px solid #cfdeeb;border-radius:16px;padding:12px 16px;margin:10px 0;scroll-margin:110px}
.card.ok{background:#eefaf0} .card.redo{background:#fff0ec}
.card.now{border-color:#f0a020;box-shadow:0 0 0 3px #f8d79a}
.top{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline} .code{font-size:26px;font-weight:800;min-width:62px}
.title{font-size:21px;font-weight:600} .how{color:#46586b}
.row{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;align-items:center}
.take small{font-weight:400} .take.on{background:#1f5f99;color:#fff}
.k.on{background:#1f7a3d;color:#fff;border-color:#1f7a3d} .r.on{background:#b23a1d;color:#fff;border-color:#b23a1d}
.warn{margin:8px 0 0;padding:0 0 0 22px;color:#7a4300} .guess{background:#fff3cf;border-radius:10px;padding:8px 12px;margin-top:8px}
textarea{font:inherit;flex:1;min-width:220px;height:48px;padding:8px;border:2px solid #9db3c7;border-radius:10px}
table{border-collapse:collapse;background:#fff;width:100%} td,th{border-bottom:1px solid #d5e0ea;padding:4px 10px;text-align:left}
td button{min-height:40px;padding:4px 14px} kbd{background:#fff;border:1px solid #888;border-radius:5px;padding:0 7px}
#msg{color:#a02010;font-weight:600}
</style></head><body>
<header><h1>Listen to your clips</h1>
<p>Play each one and ask: <b>would a five-year-old hear exactly the right sound?</b> Press <b>OK</b> or <b>Redo</b>. You can pick a different take.
Your marks are kept on this computer while you work. When you are done, press <b>Save my marks</b> at the bottom.</p>
<p><kbd>Space</kbd> play &nbsp; <kbd>&larr;</kbd> <kbd>&rarr;</kbd> previous, next &nbsp; <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> pick a take &nbsp;
<kbd>K</kbd> OK &nbsp; <kbd>R</kbd> redo</p></header>
<div id="bar"><div><button class="big" id="all">&#9654; Play all in order</button><button class="big" id="sounds">&#9654; Play all letter sounds only</button>
<button class="big" id="stop">&#9632; Stop</button><span id="count" role="status"></span><span id="msg" role="alert"></span></div></div>
<main id="list"></main>
<footer><button class="big" id="save">Save my marks</button><p>This downloads a small file called <b>marks.json</b>. Hand it to your helper session.</p></footer>
<script>
"use strict";
const D = /*DATA*/;
const $ = id => document.getElementById(id), KEEP = "snowday-clip-marks";
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let kept = {}; try { kept = JSON.parse(localStorage.getItem(KEEP)) || {}; } catch (e) {}
const S = D.items.map(it => {                       // a kept mark only counts while the takes are the same recordings
  const k = kept[it.code] && kept[it.code].sig === it.sig ? kept[it.code] : null;
  const n = k ? it.takes.findIndex(t => t.id === k.take) : -1;
  return { it, take: n >= 0 ? n : it.chosen - 1, mark: k ? k.mark : it.mark, note: k ? k.note : it.note };
});
let now = 0, audio = new Audio(), run = 0;
const marks = () => Object.fromEntries(S.map(s => [s.it.code, { sig: s.it.sig, take: s.it.takes[s.take].id, mark: s.mark, note: s.note }]));
function keep() { try { localStorage.setItem(KEEP, JSON.stringify(Object.assign({}, kept, marks()))); } catch (e) {} }
function sound(file, done) {
  audio.pause(); audio = new Audio(file); $("msg").textContent = "";
  const mine = audio;
  audio.onended = () => { if (mine === audio && done) done(); };
  audio.onerror = () => { $("msg").textContent = "I cannot find " + file + ". Keep this page in the same folder as the clips."; };
  const p = audio.play(); if (p) p.catch(() => {});
}
function stop() { run++; audio.pause(); }
function play(i) { run++; go(i, true); sound(S[i].it.takes[S[i].take].file); }
function playAll(which) {
  const mine = ++run, q = S.map((s, i) => i).filter(i => which(S[i].it));
  (function next() {
    if (mine !== run || !q.length) return;
    const i = q.shift(); go(i, true);
    sound(S[i].it.takes[S[i].take].file, () => setTimeout(next, 700));
  })();
}
function go(i, scroll) {
  if (i < 0 || i >= S.length) return;
  S[now].card.classList.remove("now"); now = i; S[i].card.classList.add("now");
  if (scroll) S[i].card.scrollIntoView({ block: "nearest" });
}
function mark(i, m) { S[i].mark = S[i].mark === m ? "" : m; draw(i); keep(); }
function pick(i, n) { if (n < S[i].it.takes.length) { S[i].take = n; draw(i); keep(); play(i); } }
function draw(i) {
  const s = S[i];
  s.card.classList.toggle("ok", s.mark === "ok"); s.card.classList.toggle("redo", s.mark === "redo");
  s.ok.classList.toggle("on", s.mark === "ok"); s.redo.classList.toggle("on", s.mark === "redo");
  s.ok.setAttribute("aria-pressed", s.mark === "ok"); s.redo.setAttribute("aria-pressed", s.mark === "redo");
  s.btns.forEach((b, n) => { b.classList.toggle("on", n === s.take); b.setAttribute("aria-pressed", n === s.take); });
  s.warn.replaceChildren(...s.it.takes[s.take].warnings.concat(s.it.count || []).map(w => el("li", "", w)));
  const n = m => S.filter(x => x.mark === m).length;
  $("count").textContent = `${n("ok")} OK, ${n("redo")} to redo, ${S.length - n("ok") - n("redo")} to go`;
}
const list = $("list"); let part = "";
if (D.missing.length) list.append(el("p", "guess", "There is no clip yet for: " + D.missing.join(", ")));
S.forEach((s, i) => {
  const it = s.it;
  if (it.part !== part) { part = it.part; list.append(el("h2", "", `Part ${part}: ${D.parts[part]}`)); }
  const c = s.card = el("section", "card"); c.id = "item-" + it.code; c.setAttribute("aria-label", it.code + " " + it.title);
  const top = el("div", "top"); top.append(el("span", "code", it.code), el("span", "title", it.title), el("span", "how", it.how)); c.append(top);
  if (it.unsure) c.append(el("div", "guess", `I am not sure these are the right pieces (${it.unsure}). If this really is ${it.code}, press OK. If not, see the list at the bottom.`));
  const row = el("div", "row"), big = el("button", "big", "\u25B6 Play"); big.onclick = () => play(i); row.append(big);
  s.btns = it.takes.map((t, n) => { const b = el("button", "take", `Take ${n + 1} `); b.append(el("small", "", `${t.sound_seconds.toFixed(1)} s${n === it.suggested - 1 ? ", suggested" : ""}`));
    b.onclick = () => pick(i, n); row.append(b); return b; });
  c.append(row);
  s.warn = el("ul", "warn"); c.append(s.warn);
  const r2 = el("div", "row"); s.ok = el("button", "k", "\u2714 OK"); s.redo = el("button", "r", "\u21BA Redo");
  s.ok.onclick = () => { go(i); mark(i, "ok"); }; s.redo.onclick = () => { go(i); mark(i, "redo"); };
  const note = el("textarea"); note.placeholder = "Note (if you like)"; note.maxLength = 500; note.value = s.note || ""; note.setAttribute("aria-label", "Note for " + it.code);
  note.oninput = () => { s.note = note.value; keep(); }; note.onfocus = () => go(i);
  r2.append(s.ok, s.redo, note); c.append(r2); list.append(c); draw(i);
});
D.files.forEach(f => {
  list.append(el("h2", "", "Everything I heard in " + f.name));
  list.append(el("p", "", "The number of sounds did not fit the plan here. A cough or a repeat is enough for that. Find the odd one and tell your helper session its number, for example \"drop utterance 14\"."));
  f.notes.forEach(n => list.append(el("p", "guess", n)));
  const t = el("table"), h = el("tr"); ["", "Number", "Time", "Length", "What I think it is"].forEach(x => h.append(el("th", "", x))); t.append(h);
  f.utterances.forEach(u => { const r = el("tr"), b = el("button", "", "\u25B6"), td = el("td"), sec = Math.floor(u.start); b.setAttribute("aria-label", "Play utterance " + u.n);
    b.onclick = () => { run++; sound(u.file); }; td.append(b);
    r.append(td, el("td", "", u.n), el("td", "", `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`), el("td", "", u.dur.toFixed(2) + " s"), el("td", "", u.role)); t.append(r); });
  list.append(t);
});
if (S.length) go(0);
$("all").onclick = () => playAll(() => true); $("sounds").onclick = () => playAll(it => it.part === "A"); $("stop").onclick = stop;
$("save").onclick = () => {
  const a = el("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, page: D.made, items: marks() }, null, 1)], { type: "application/json" }));
  a.download = "marks.json"; document.body.append(a); a.click(); a.remove();
};
document.addEventListener("click", e => { const b = e.target.closest("button"); if (b && e.detail) b.blur(); });   // so Space plays, not re-clicks
document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === "TEXTAREA" || !S.length) return;
  const k = e.key.toLowerCase();
  if (k === " " && e.target.tagName === "BUTTON") return;                              // keyboard users still press buttons
  if (k === " ") play(now); else if (k === "arrowright") { stop(); go(now + 1, true); } else if (k === "arrowleft") { stop(); go(now - 1, true); }
  else if (k === "k") mark(now, "ok"); else if (k === "r") mark(now, "redo"); else if (/^[1-9]$/.test(k)) pick(now, k - 1); else return;
  e.preventDefault();
});
</script></body></html>
"""
