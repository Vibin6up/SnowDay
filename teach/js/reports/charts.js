/* The drawings of the reports, by hand in SVG. Colour never says anything alone: there is always a number, a word or a shape
   beside it. Every chart works with the arrow keys and has its numbers as a table. */
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/hooks.js";
import { html, plural } from "../ui.js";
import { BANDS, TRENDS, bandWord, num } from "./data.js";

/** The width a drawing has. Text in it keeps its size, whatever the window. */
export function useWidth(first = 700) {
  const box = useRef(), [w, setW] = useState(first);
  useLayoutEffect(() => {
    const look = () => { const n = box.current ? Math.floor(box.current.clientWidth) : 0; if (n) setW(n); };
    look();
    let soon = 0;
    const o = new ResizeObserver(() => { cancelAnimationFrame(soon); soon = requestAnimationFrame(look); });
    o.observe(box.current);
    return () => { o.disconnect(); cancelAnimationFrame(soon); };
  }, []);
  return [box, w];
}

/** A note beside the pointer or the focus. show(element, content); it stays inside the window. */
export function useNote() {
  const [at, setAt] = useState(null), box = useRef();
  useLayoutEffect(() => {
    if (!at) return;
    const n = box.current, r = at.el.getBoundingClientRect(), w = n.offsetWidth, h = n.offsetHeight, x = at.x === undefined ? r.left + r.width / 2 : r.left + at.x;
    n.style.left = Math.max(8, Math.min(document.documentElement.clientWidth - w - 8, x - w / 2)) + "px";
    n.style.top = (r.top - h - 8 > 60 ? r.top - h - 8 : r.bottom + 8) + "px";
  }, [at]);
  useEffect(() => {
    if (!at) return undefined;
    const off = () => setAt(null);
    addEventListener("scroll", off, true);
    return () => removeEventListener("scroll", off, true);
  }, [!at]);
  return { show: (el, what, x) => setAt({ el, what, x }), hide: () => setAt(null), node: at && html`<div class="rp-note" ref=${box} aria-hidden="true">${at.what}</div>` };
}

const PARTS = [["f", "Right first try"], ["s", "Right second try"], ["w", "Wrong"]], REST = ["r", "Not right first try"];
const partsOf = (known) => (known ? PARTS : [PARTS[0], REST]);
const value = (sum, id) => (id === "r" ? sum.q - sum.f : sum[id]);
const Key = ({ id }) => html`<i class=${"rp-key " + id} aria-hidden="true"></i>`;
export const Legend = ({ known = true }) => html`<ul class="rp-legend">${partsOf(known).map(([id, word]) => html`<li key=${id}><${Key} id=${id} />${word}</li>`)}</ul>`;

function nice(most) {
  if (most <= 4) return { top: Math.max(1, most), step: 1 };
  const raw = most / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw);
  return { top: Math.ceil(most / step) * step, step };
}
// Square at the foot, round at the top.
const column = (x, y, w, h, r) => { const k = Math.min(r, w / 2, h); return `M${x} ${y + h}V${y + k}q0 ${-k} ${k} ${-k}h${w - 2 * k}q${k} 0 ${k} ${k}V${y + h}z`; };

/** Questions over time: one column for each day (or week), right answers at the bottom, all questions as the full height.
    slots: [{ key, label, long, sum: { q, f, s, w } or null }]. top: the same scale for charts side by side. */
export function Columns({ name, slots, high = 230, top, small, legend = true }) {
  const [box, w] = useWidth(small ? 330 : 1000), [on, setOn] = useState(-1), note = useNote(), plot = useRef();
  const known = slots.every((s) => !s.sum || s.sum.s !== null && s.sum.w !== null), parts = partsOf(known);
  const full = slots.filter((s) => s.sum), most = Math.max(1, ...full.map((s) => s.sum.q)), scale = nice(top || most);
  const left = 14 + String(num(scale.top)).length * 8, foot = 26, head = 20, wide = Math.max(60, w - left - 4), tall = high - foot - head, band = wide / slots.length, thick = Math.max(3, Math.min(34, band - Math.max(2, band * .28)));
  const y = (n) => head + tall - (n / scale.top) * tall, every = Math.max(1, Math.ceil(58 / band)), highest = full.findIndex((s) => s.sum.q === most);
  const ticks = []; for (let t = 0; t <= scale.top; t += scale.step) ticks.push(t);
  const say = (s) => `${s.long}: ${s.sum ? `${plural(num(s.sum.q), "question")}, ${parts.map(([id, word]) => `${num(value(s.sum, id))} ${word.toLowerCase()}`).join(", ")}` : "no questions"}.`;
  const go = (i) => {
    const n = Math.max(0, Math.min(slots.length - 1, i)), s = slots[n];
    if (n === on) return;
    setOn(n);
    note.show(plot.current, html`<b>${s.long}</b>${s.sum ? html`<p class="rp-note-big">${plural(num(s.sum.q), "question")}</p>${parts.map(([id, word]) => html`<p key=${id}><${Key} id=${id} /><b>${num(value(s.sum, id))}</b> ${word.toLowerCase()}</p>`)}` : html`<p>No questions</p>`}`, left + (n + .5) * band);
  };
  const off = () => { setOn(-1); note.hide(); };
  const keys = (e) => {
    const to = { ArrowRight: on + 1, ArrowLeft: on < 0 ? slots.length - 1 : on - 1, Home: 0, End: slots.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); } else if (e.key === "Escape") off();
  };
  const point = (e) => { const r = plot.current.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - left) / band); if (i >= 0 && i < slots.length) go(i); };
  return html`<figure class="rp-chart" ref=${box}>${legend && html`<${Legend} known=${known} />`}
    <div class="rp-plot" ref=${plot} tabindex="0" role="group" aria-roledescription="chart" aria-label=${`${name}. ${plural(num(full.reduce((n, s) => n + s.sum.q, 0)), "question")} in all. Use the left and right arrow keys to read each column.`}
      onKeyDown=${keys} onBlur=${off} onPointerMove=${point} onPointerDown=${point} onPointerLeave=${off} style=${{ height: high + "px" }}>
      <svg viewBox=${`0 0 ${w} ${high}`} width=${w} height=${high} aria-hidden="true">
        ${ticks.map((t) => html`<g key=${t}><line x1=${left} x2=${w - 4} y1=${y(t)} y2=${y(t)} class=${t ? "grid" : "base"} /><text x=${left - 6} y=${y(t) + 4} text-anchor="end">${num(t)}</text></g>`)}
        ${on >= 0 && html`<rect x=${left + on * band} y=${head} width=${band} height=${tall} class="here" />`}
        ${slots.map((s, i) => { if (!s.sum || !s.sum.q) return null; const x = left + i * band + (band - thick) / 2; let sum = 0; const there = parts.filter(([id]) => value(s.sum, id) > 0);
          return html`<g key=${s.key}>${there.map(([id], n) => { const from = y(sum); sum += value(s.sum, id); const h = from - y(sum), gap = n && h > 4 ? 2 : 0, last = n === there.length - 1;
            return html`<path key=${id} class=${"p-" + id} d=${column(x, y(sum), thick, Math.max(.5, h - gap), last ? 4 : 0)} />`; })}
            ${(band >= 36 || i === slots.indexOf(full[highest])) && html`<text class="cap" x=${x + thick / 2} y=${y(s.sum.q) - 5} text-anchor="middle">${num(s.sum.q)}</text>`}</g>`; })}
        ${slots.map((s, i) => (slots.length - 1 - i) % every === 0 && html`<text key=${s.key} x=${Math.max(left + 18, Math.min(w - 22, left + (i + .5) * band))} y=${high - 7} text-anchor="middle">${s.label}</text>`)}</svg></div>
    <p class="sr" aria-live="polite">${on >= 0 && slots[on] ? say(slots[on]) : ""}</p>${note.node}
    <${AsTable} head=${["Day", "Questions", ...parts.map((p) => p[1])]} name=${name} rows=${full.map((s) => [s.long, num(s.sum.q), ...parts.map(([id]) => num(value(s.sum, id)))])} /></figure>`;
}

/** The numbers of a drawing, for whoever would rather read them. */
export const AsTable = ({ head, rows, name }) => html`<details class="rp-astable"><summary>Show as a table</summary><div class="rp-scroll"><table class="rp-table"><caption class="sr">${name}</caption>
  <thead><tr>${head.map((h) => html`<th scope="col" key=${h}>${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr key=${r[0]}>${r.map((c, i) => (i ? html`<td key=${i}>${c}</td>` : html`<th scope="row" key="n">${c}</th>`))}</tr>`)}</tbody></table></div></details>`;

/** First try as a bar from 0 to 100. Below five questions there is no percentage, and the bar says so. */
export function RateBar({ row }) {
  const n = row.first_try;
  if (n === null) return html`<span class="rp-rate none"><span class="rp-track" aria-hidden="true"></span><span>${row.questions ? html`Not enough answers yet <small>${row.right_first} of ${row.questions}</small>` : "No questions"}</span></span>`;
  return html`<span class="rp-rate"><span class="rp-track" aria-hidden="true"><i style=${{ width: n + "%" }}></i></span><b>${n}%</b></span>`;
}
/** Right first, right second and wrong as parts of all questions: the small bar in a day's cell. */
export const MiniStack = ({ q, f, s }) => html`<svg class="rp-mini" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="p-w" width="100" height="6" />${s > 0 && html`<rect class="p-s" width=${(f + s) / q * 100} height="6" />`}<rect class="p-f" width=${f / q * 100} height="6" /></svg>`;

/** How full the circle is says how well a skill is known, in colour and in grey. */
export function Ball({ band, s = 16 }) {
  const part = { help: "M8 8V2a6 6 0 0 1 6 6z", getting: "M8 2a6 6 0 0 1 0 12z", ontrack: "M8 8V2a6 6 0 1 1-6 6z", mastered: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z" }[band];
  return html`<svg class="rp-ball" width=${s} height=${s} viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray=${part ? null : "2.4 2.4"} />${part && html`<path d=${part} fill="currentColor" />`}${band === "mastered" && html`<path d="M5 8.2l2.1 2.1L11 6.2" class="rp-tickmark" />`}</svg>`;
}
export const Band = ({ band }) => html`<span class=${"rp-band " + band}><${Ball} band=${band} />${bandWord[band]}</span>`;
export const BandLegend = ({ none }) => html`<ul class="rp-legend">${BANDS.map(([id]) => html`<li key=${id}><${Band} band=${id} /></li>`)}${none && html`<li><span class="rp-never">·</span> Never practised</li>`}</ul>`;

/** What "some" means on the board. */
export const Some = () => html`<p class="small">“some”: the number is left out, so that nobody can tell who is in a small group.</p>`;
/** How many students (or skills) stand in each band. null: the server left the number out for the board, and the width must not tell it. */
export function BandBar({ bands, of = "student" }) {
  if (!bands) return html`<span class="small">–</span>`;
  const list = BANDS.filter(([id]) => bands[id] !== 0), say = (id) => (bands[id] === null ? `some ${of}s` : plural(bands[id], of));
  if (!list.length) return html`<span class="small">–</span>`;
  return html`<span class="rp-bands" role="img" aria-label=${list.map(([id, word]) => `${word}: ${say(id)}`).join(", ")}>${list.map(([id, word]) => html`<span key=${id} class=${"b-" + id} style=${{ flexGrow: bands[id] === null ? 5 : bands[id] }} title=${`${word}: ${say(id)}`}><${Ball} band=${id} s="12" />${bands[id] === null ? "some" : bands[id]}</span>`)}</span>`;
}

const WAY = { improving: "M3 12 7.5 7.5l2.5 2.5L15 4.5M10.5 4H15.5V9", steady: "M2.5 9h12M11 5l4 4-4 4", slipping: "M3 5l4.5 4.5L10 7l5 6M10.5 13.5h5v-5", not_enough: "M5 9h.01M9 9h.01M13 9h.01" };
/** Which way it goes, as an arrow and a word. */
export function Trend({ t, small }) {
  if (!t) return html`<span class="small">–</span>`;
  const more = t.before !== null && t.before !== undefined ? ` (${t.before}% to ${t.now}%)` : "";
  return html`<span class=${"rp-trend " + t.trend} title=${TRENDS[t.trend] + more}><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${WAY[t.trend]} /></svg>
    <span class=${small ? "sr" : ""}>${t.trend === "not_enough" ? (small ? TRENDS.not_enough : "Not enough yet") : TRENDS[t.trend]}</span>${!small && more && html`<small>${t.before}% to ${t.now}%</small>`}</span>`;
}

/** One headline number. change: { n, text } against the time before; good: is more better? null: neither. */
export const Tile = ({ label, children, change, none, sub }) => html`<div class="card rp-tile"><p class="rp-tile-l">${label}</p><p class="rp-tile-n">${children}</p>
  <p class="rp-tile-c">${change ? html`<span class=${change.good === null || !change.n ? "" : change.n > 0 === change.good ? "up" : "down"}><b aria-hidden="true">${change.n > 0 ? "▲" : change.n < 0 ? "▼" : "="}</b> ${change.text}</span>` : none}</p>${sub && html`<p class="rp-tile-s">${sub}</p>`}</div>`;
