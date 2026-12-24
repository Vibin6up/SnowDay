/* The badge beside a child's name on "Tap your name" and on the card: a shape in a color (server/src/Auth/Badges.php). It is not a secret and has
   nothing to do with the login pictures, so it may be seen by everybody. */
import { useState } from "./vendor/hooks.js";
import { S, api, sayError, set, toast } from "./state.js";
import { nameOf } from "./class-api.js";
import { Button, html } from "./ui.js";
import { Dialog } from "./windows.js";
import { freshCards } from "./pictures-kit.js";

let list = null, asked = null;
/** The drawings, fetched once. Without them the cards print without badges. */
export const badgesReady = () => asked || (asked = fetch("img/badges.json").then((r) => (r.ok ? r.json() : null)).then((l) => { list = l; if (!l) asked = null; set({}); return l; }, () => { asked = null; return null; }));
const count = () => (list ? list.shapes.length * list.colours.length : 0);
const of = (n) => { if (!list || !Number.isInteger(n)) return null; const s = list.shapes[Math.floor(n / list.colours.length)], c = list.colours[n % list.colours.length]; return s && c ? { say: `${c.say} ${s.say}`, path: s.path, fill: c.fill } : null; };
export const badgeWord = (n) => (of(n) || { say: "" }).say;
export const Badge = ({ n, s = 28 }) => { const b = of(n); return b && html`<svg class="name-badge" width=${s} height=${s} viewBox="0 0 48 48" aria-hidden="true"><path d=${b.path} fill=${b.fill} stroke="#16223F" stroke-width="2.5" stroke-linejoin="round" /></svg>`; };

/** In a child's private panel: which one it is, and another one. */
export function BadgePart({ x, n, canEdit }) {
  const [open, setOpen] = useState(false), [error, setError] = useState("");
  if (!of(n)) { badgesReady(); return null; }
  const owner = (k) => { const c = S.room.cards.students.find((o) => o.badge === k && o.id !== x.id); return c && S.room.students.find((o) => o.id === c.id); };
  const pick = async (k) => {
    setError("");
    try {
      const r = await api.more((call) => () => call("PUT", `/teacher/classes/${encodeURIComponent(S.room.cid)}/roster/${encodeURIComponent(x.id)}/badge`, { badge: k }))(), other = r.swapped_with && S.room.students.find((o) => o.id === r.swapped_with);
      await freshCards(); setOpen(false); toast(`${nameOf(x)} has the ${badgeWord(k)} now.${other ? ` ${nameOf(other)} has the ${badgeWord(n)}. Print both cards again.` : " Print the card again."}`);
    } catch (e) { setError(sayError(e)); }
  };
  return html`<div class="row badge-row"><${Badge} n=${n} s="40" /><p class="grow"><b>The ${badgeWord(n)}</b><br /><small>It stands beside the name on “Tap your name” and on the card. It is not secret.</small></p>${canEdit && html`<${Button} onClick=${() => setOpen(true)}>Change</${Button}>`}</div>
    ${open && html`<${Dialog} kind="pic-wide" title=${`A new shape for ${nameOf(x)}`} onClose=${() => setOpen(false)}><p>If a classmate has it, the two swap. Print the card again afterwards.</p>${error && html`<p class="error box" role="alert">${error}</p>`}
      <div class="badge-grid">${Array.from({ length: count() }, (_, k) => { const o = owner(k); return html`<button type="button" key=${k} aria-pressed=${String(k === n)} class=${k === n ? "on" : o ? "taken" : ""} aria-label=${badgeWord(k) + (o ? `, now ${nameOf(o)}` : "")} title=${o ? nameOf(o) : badgeWord(k)} onClick=${() => pick(k)}><${Badge} n=${k} s="40" /></button>`; })}</div></${Dialog}>`}`;
}
