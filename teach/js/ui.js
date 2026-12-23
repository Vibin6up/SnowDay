/* The pieces every screen is built from. Text always goes in as text, so a name can never become markup. */
import { Component, h } from "./vendor/preact.js";
import { useEffect, useLayoutEffect, useRef, useState } from "./vendor/hooks.js";
import htm from "./vendor/htm.js";
import { S, closeToast, holdToast, sayError, set, useS } from "./state.js";

export const html = htm.bind(h);

// Line icons on a 24 grid.
const ICONS = {
  flake: "M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.5 10.5 7 9.5 6 6M20.5 13.5l-3.5 1 1 3.5M3.5 13.5l3.5 1-1 3.5M20.5 10.5l-3.5-1 1-3.5",
  home: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5h4v5",
  people: "M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.8 3.5 5.5",
  sliders: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h9M17 18h3M15 4v4M9 10v4M15 16v4",
  door: "M5 21V4.5L15 3v18M15 6h4v15M3 21h18M11.5 12v1.5",
  eye: "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  eyeoff: "M4 4l16 16M9.5 5.9A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3 3.7M6.3 7.5A17 17 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 4-.8",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1", big: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", plus: "M12 5v14M5 12h14",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5.5M12 7.7h.01",
  dots: "M5 12h.01M12 12h.01M19 12h.01", lock: "M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3", undo: "M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M15.5 15.5 21 21", x: "M6 6l12 12M18 6 6 18", check: "M5 12.5 10 17.5 19.5 7",
  alert: "M12 3.5 22 20.5H2zM12 10v5M12 17.8h.01", down: "M6 9.5l6 6 6-6", pencil: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5",
  swap: "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4", out: "M14 4h6v16h-6M4 12h11M11 8l4 4-4 4", bin: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  chart: "M4 20h16M7 16v-5M12 16V5M17 16V8", box: "M3 5h18v4H3zM5 9v11h14V9M10 13h4", play: "M8 5l11 7-11 7z", fresh: "M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5", key: "M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8M11 12.5 20 4M16 8l3 3"
};
export const Icon = ({ n, s = 20 }) => html`<svg class="i" width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width=${n === "dots" ? 3.5 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[n]} /></svg>`;
/** The mark of a child who differs from the class. */
export const Mark = ({ label }) => html`<svg class="mark" width="12" height="12" viewBox="0 0 12 12" role=${label ? "img" : null} aria-label=${label} aria-hidden=${label ? null : "true"}><path d="M6 0l6 6-6 6-6-6z" /></svg>`;

/** kind: main (one on a screen), "", quiet, danger. While its work runs it cannot be pressed twice. */
export function Button({ kind = "", icon, busy, children, onClick, disabled, cls = "", ...rest }) {
  const [works, setWorks] = useState(false), here = useRef(true);
  useEffect(() => () => { here.current = false; }, []);
  const press = async (e) => {
    if (works || busy || disabled || !onClick) { if (works || busy) e.preventDefault(); return; }
    const r = onClick(e);
    if (r && r.then) { setWorks(true); try { await r; } finally { if (here.current) setWorks(false); } }
  };
  return html`<button type="button" ...${rest} class=${`btn ${kind} ${cls}`} disabled=${disabled} aria-busy=${works || busy ? "true" : null} onClick=${press}>
    ${works || busy ? html`<i class="spin"></i>` : icon && html`<${Icon} n=${icon} />`}${children}</button>`;
}
export const IconButton = ({ icon, label, ...rest }) => html`<button type="button" class="icon-btn" aria-label=${label} title=${label} ...${rest}><${Icon} n=${icon} /></button>`;

let ids = 0;
export function useId(p = "f") { const r = useRef(); return r.current || (r.current = p + ++ids); }

/** A text box with its name, a hint and its own error. */
export function Field({ label, hint, error, onInput, cls = "", ...rest }) {
  const id = useId();
  return html`<div class=${"field " + cls}><label for=${id}>${label}</label>
    <input id=${id} ...${rest} aria-invalid=${error ? "true" : null} aria-describedby=${error ? id + "e" : hint ? id + "h" : null} onInput=${(e) => onInput(e.currentTarget.value)} />
    ${hint && !error && html`<p class="hint" id=${id + "h"}>${hint}</p>`}
    ${error && html`<p class="error" id=${id + "e"} role="alert">${error}</p>`}</div>`;
}

/** Pick one of a few. Real radio buttons, so the arrow keys work. options: [value, word] */
export function Pick({ label, options, value, onPick, disabled, describedby, cls = "" }) {
  const name = useId("p");
  return html`<div class=${"pick " + cls} role="radiogroup" aria-label=${label} aria-describedby=${describedby}>
    ${options.map(([v, word]) => html`<label key=${String(v)} class=${v === value ? "on" : ""}>
      <input type="radio" name=${name} checked=${v === value} disabled=${disabled} onChange=${() => onPick(v)} /><span>${word}</span></label>`)}</div>`;
}
export const Switch = ({ label, on, onFlip, disabled, describedby }) => html`<label class="switch"><input type="checkbox" role="switch" checked=${on} disabled=${disabled}
  aria-label=${label} aria-describedby=${describedby} onChange=${(e) => onFlip(e.currentTarget.checked)} /><i aria-hidden="true"></i><span aria-hidden="true">${on ? "On" : "Off"}</span></label>`;

/** A window over the page (kind "drawer" = from the right). The browser keeps the keyboard inside and Escape closes it. */
export function Dialog({ title, onClose, kind = "", children, foot, head, stay }) {
  useS();
  const box = useRef(), me = useRef({}), id = useId("d");
  useLayoutEffect(() => {
    const from = document.activeElement, d = box.current;
    d.showModal();
    const first = d.querySelector("[data-first]");
    if (first) first.focus();
    set({ layers: [...S.layers, me.current] });
    return () => {
      set({ layers: S.layers.filter((x) => x !== me.current) });
      setTimeout(() => {
        if (document.querySelector("dialog[open]")?.contains(document.activeElement)) return;
        const back = from && from.isConnected && from !== document.body ? from : document.getElementById("main");
        if (back) back.focus();
      });
    };
  }, []);
  return html`<dialog ref=${box} class=${kind} aria-labelledby=${id} onCancel=${(e) => { e.preventDefault(); if (!stay) onClose(); }}
      onMouseDown=${(e) => { if (e.target === box.current && kind === "drawer") onClose(); }}>
    <div class="dialog-in"><header><h2 id=${id} tabindex="-1">${title}</h2>${head}${!stay && html`<${IconButton} icon="x" label="Close" onClick=${onClose} />`}</header>
      <div class="dialog-body">${children}</div>${foot && html`<footer>${foot}</footer>`}</div>
    ${S.layers[S.layers.length - 1] === me.current && html`<${Toasts} />`}
  </dialog>`;
}

/** "Are you sure?" for the few things that need it. */
export function Confirm({ title, yes, danger, onYes, onClose, children, disabled }) {
  const [error, setError] = useState("");
  const run = async () => { setError(""); try { await onYes(); onClose(); } catch (e) { setError(sayError(e)); } };
  return html`<${Dialog} title=${title} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind=${danger ? "danger" : "main"} disabled=${disabled} onClick=${run}>${yes}</${Button}>`}>
    ${children}${error && html`<p class="error" role="alert">${error}</p>`}</${Dialog}>`;
}

/** A small "i" whose note shows on hover, on focus and on a tap. `id` is for aria-describedby of what it explains. */
export function Tip({ id, about, children }) {
  const [on, setOn] = useState(false);
  return html`<span class="tip" onPointerEnter=${(e) => e.pointerType === "mouse" && setOn(true)} onPointerLeave=${(e) => e.pointerType === "mouse" && setOn(false)}>
    <button type="button" aria-label=${`About ${about}`} aria-describedby=${id} onFocus=${() => setOn(true)} onBlur=${() => setOn(false)} onClick=${() => setOn(true)}
      onKeyDown=${(e) => { if (e.key === "Escape" && on) { e.preventDefault(); e.stopPropagation(); setOn(false); } }}><${Icon} n="info" s="18" /></button>
    <span role="tooltip" id=${id} class=${on ? "on" : ""}>${children}</span></span>`;
}

/** A button with a short list. items: { label, icon, run, danger } or null */
export function Menu({ label, icon = "dots", text, items, cls = "" }) {
  const [open, setOpen] = useState(false), box = useRef(), up = useRef(false);
  const list = items.filter(Boolean);
  const close = (focus) => { setOpen(false); if (focus) box.current.querySelector("button").focus(); };
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    addEventListener("pointerdown", away, true);
    const all = box.current.querySelectorAll("[role=menuitem]"), pop = all[0] && all[0].parentNode;
    if (pop && pop.getBoundingClientRect().bottom > innerHeight - 8) pop.classList.add("above");
    if (all.length) all[up.current ? all.length - 1 : 0].focus();
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  const keys = (e) => {
    const all = [...box.current.querySelectorAll("[role=menuitem]")], at = all.indexOf(document.activeElement);
    if (!open) { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); up.current = e.key === "ArrowUp"; setOpen(true); } return; }
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 + all.length, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to % all.length].focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") setOpen(false);
  };
  return html`<div class=${"menu " + cls} ref=${box} onKeyDown=${keys}>
    <button type="button" class=${text ? "btn quiet" : "icon-btn"} aria-haspopup="menu" aria-expanded=${String(open)} aria-label=${label} title=${text ? null : label}
      onClick=${() => { up.current = false; setOpen(!open); }}><${Icon} n=${icon} />${text}</button>
    ${open && html`<div class="menu-list" role="menu" aria-label=${label}>${list.map((x) => html`<button type="button" role="menuitem" tabindex="-1" key=${x.label} class=${x.danger ? "red" : ""}
      onClick=${() => { close(true); x.run(); }}><${Icon} n=${x.icon} />${x.label}</button>`)}</div>`}</div>`;
}

export function Toasts() {
  useS();
  return html`<div class="toasts" role="status" aria-live="polite">${S.toasts.map((t) => html`<div class=${"toast " + t.kind} key=${t.id} onPointerEnter=${() => holdToast(t, true)}
      onPointerLeave=${() => holdToast(t, false)} onFocusIn=${() => holdToast(t, true)} onFocusOut=${() => holdToast(t, false)}>
    <${Icon} n=${t.kind === "bad" ? "alert" : "check"} /><p>${t.text}</p>
    ${t.action && html`<button type="button" class="toast-act" onClick=${() => { closeToast(t); t.action.run(); }}>${t.action.label}</button>`}
    <button type="button" class="toast-x" aria-label="Close this message" onClick=${() => closeToast(t)}><${Icon} n="x" s="16" /></button></div>`)}</div>`;
}

/** The picture and the white card of every screen outside the classes. */
export const Welcome = ({ children, wide }) => html`<main id="main" class="welcome" tabindex="-1"><div class="scene" aria-hidden="true"></div>
  <div class="brand big"><${Icon} n="flake" s="34" /><span>Snow Day <small>for teachers</small></span></div>
  <section class=${"card door" + (wide ? " wide" : "")}>${children}</section></main>`;

export const Loading = ({ what = "Loading" }) => html`<div class="loading" role="status"><i class="spin big"></i><span>${what}…</span></div>`;
/** A screen that could not be loaded, with the way on. */
export const Trouble = ({ error, retry, children }) => html`<section class="card trouble" role="alert">${error.status ? html`<img src="img/lost.svg" alt="" width="150" height="110" />` : html`<${Icon} n="flake" s="64" />`}
  <h2>${error.status === 404 ? "We could not find that" : error.status === 0 ? "No connection" : error.status === 403 ? "This is not open to you" : "That did not load"}</h2><p>${sayError(error)}</p>
  <div class="row center">${retry && html`<${Button} kind="main" icon="fresh" onClick=${retry}>Try again</${Button}>`}${children}</div></section>`;

/** The look of the panels and of "Show big" comes with them. */
let looks = null;
export const panelLooks = () => looks || (looks = new Promise((ok, no) => {
  const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/panels.css", onload: ok, onerror: () => { looks = null; l.remove(); no(new Error("css")); } });
  document.head.append(l);
}));
export const withLooks = (part) => Promise.all([part, panelLooks()]).then(([m]) => m);

/** A part of the app that is fetched when it is first needed. */
export function lazy(load) {
  let Part = null;
  return function Later(props) {
    const [state, setState] = useState(Part ? "here" : "wait");
    const fetchIt = () => { setState("wait"); return load().then((P) => { Part = P; setState("here"); }, () => setState("lost")); };
    // It may have arrived for an earlier copy of this screen, between our first drawing and now.
    useEffect(() => { if (Part) setState("here"); else fetchIt(); }, []);
    if (Part) return html`<${Part} ...${props} />`;
    return state === "lost" ? html`<${Trouble} error=${{ status: 0, code: "offline", message: "This part of the page did not load. Check the internet and try again." }} retry=${fetchIt} />` : props.quiet ? null : html`<${Loading} />`;
  };
}
/** A mistake in one screen must not leave a blank page. */
export class Safe extends Component {
  constructor(p) { super(p); this.state = {}; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(e) { console.error(e); }
  render({ children }, { error }) {
    return error ? html`<${Trouble} error=${{ code: "page", status: 500, message: "Something went wrong on this page. Your changes are safe on the server." }} retry=${() => location.reload()} />` : children;
  }
}

/** Copies, and says so. */
export async function copyText(text, said, toast) {
  try { await navigator.clipboard.writeText(text); toast(said); }
  catch { toast("This browser would not copy. Select the text and copy it by hand.", { kind: "bad" }); }
}
export const joinLink = (code) => `${location.origin}/?join=${code}`;
export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
