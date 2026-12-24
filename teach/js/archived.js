/* The archived classes under "My classes": bringing one back, and deleting one for good. */
import { useState } from "./vendor/hooks.js";
import { api, didIt, loadClasses, oops } from "./state.js";
import { putClass } from "./class-api.js";
import { Button, Menu, html } from "./ui.js";
import { Confirm, Field } from "./windows.js";

const day = (d) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "long", day: "numeric" });
export function Archived({ old }) {
  const [ask, setAsk] = useState(null);
  const back = async (c) => { try { const now = await api.restore(c.id); putClass(now); await loadClasses(); didIt(`${c.name} is back, with a new class code.${now.students && now.login_mode !== "google" ? " Print the picture cards again: the code on them is old." : ""}`); } catch (e) { oops(e); } };
  return html`<section class="card list"><h2>Archived classes</h2>
      ${old.map((c) => html`<div class="list-row" key=${c.id}><div><b>${c.name}</b><small>Grade ${c.grade}${c.restore_until ? ` · You can bring it back until ${day(c.restore_until)}` : ""}</small></div>
        ${c.my_role === "owner" && html`<${Button} icon="undo" onClick=${() => back(c)}>Bring back</${Button}><${Menu} label=${`More for ${c.name}`} items=${[{ label: "Delete for good", icon: "bin", danger: true, run: () => setAsk(c) }]} />`}</div>`)}</section>
    ${ask && html`<${DeleteClass} c=${ask} onClose=${() => setAsk(null)} />`}`;
}

function DeleteClass({ c, onClose }) {
  const [typed, setTyped] = useState("");
  return html`<${Confirm} title="Delete this class for good?" yes="Delete for good" danger disabled=${typed.trim() !== c.name} onClose=${onClose} onYes=${async () => {
      const r = await api.deleteClass(c.id, c.name); await loadClasses().catch(() => {}); didIt(r && r.finished === false ? `${c.name} is closed for good. What is in it is deleted tonight.` : `${c.name} was deleted.`); }}>
    <p>The class, its settings and its reports are removed. <b>This cannot be undone.</b> Students keep their own characters.</p>
    <${Field} label=${`To be sure, type the class name: ${c.name}`} value=${typed} onInput=${setTyped} autocomplete="off" spellcheck="false" data-first="1" /></${Confirm}>`;
}
