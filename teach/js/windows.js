/* Windows, questions, choices and notes: the pieces no page needs for its first drawing. Every screen behind the first one brings this file
   along, so ui.js stays small. Do not import it from main.js, owner-main.js, the two shells, classes.js, signin.js or owner-home.js. */
import { useEffect, useLayoutEffect, useRef, useState } from "./vendor/hooks.js";
import { S, sayError, set, useS } from "./state.js";
import { Button, ICONS, Icon, Toasts, html } from "./ui.js";

Object.assign(ICONS, {
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  big: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  undo: "M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M15.5 15.5 21 21",
  down: "M6 9.5l6 6 6-6",
  pencil: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5",
  bin: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  box: "M3 5h18v4H3zM5 9v11h14V9M10 13h4"
});

/** The mark of a child who differs from the class. */
export const Mark = ({ label }) => html`<svg class="mark" width="12" height="12" viewBox="0 0 12 12" role=${label ? "img" : null} aria-label=${label} aria-hidden=${label ? null : "true"}><path d="M6 0l6 6-6 6-6-6z" /></svg>`;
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

/** Copies, and says so. */
export async function copyText(text, said, toast) {
  try { await navigator.clipboard.writeText(text); toast(said); }
  catch { toast("This browser would not copy. Select the text and copy it by hand.", { kind: "bad" }); }
}
export const joinLink = (code) => `${location.origin}/?join=${code}`;
