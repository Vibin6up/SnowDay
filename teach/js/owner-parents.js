/* The switch "Parents can be approved", wherever somebody needs it: the waiting list, codes, people and Site settings. */
import { useEffect, useState } from "./vendor/hooks.js";
import { sayError } from "./state.js";
import { Button, Loading, html } from "./ui.js";
import { Confirm, Dialog } from "./windows.js";
import { act, loadPending, said } from "./owner-office.js";
import { flags, setFlag } from "./owner-contract.js";
import { Command, flagCommand } from "./owner-parts.js";

export function ParentsSwitch({ onClose, onDone }) {
  const [flag, setFlagHere] = useState(null), [error, setError] = useState("");
  useEffect(() => { flags().then((f) => setFlagHere(f.parent_approval), (e) => setError(sayError(e))); }, []);
  if (!flag || !flag.can) return html`<${Dialog} title="Approving parents" onClose=${onClose} foot=${html`<${Button} kind="main" onClick=${onClose}>OK</${Button}>`}>
    ${error ? html`<p class="error" role="alert">${error}</p>` : !flag ? html`<${Loading} />` : html`<p>This page cannot switch it ${flag.value ? "off" : "on"}. Copy this line into the server's command window (SSH). Parents can sign up and wait meanwhile.</p><${Command} text=${flagCommand("parent_approval", flag.value ? "off" : "on")} /><p></p>`}</${Dialog}>`;
  const to = !flag.value, turn = async (on) => { const f = await act(on ? "Switch on approving parents" : "Switch off approving parents", () => setFlag("parent_approval", flag, on)); loadPending().catch(() => {}); if (onDone) onDone(f); };
  return html`<${Confirm} title=${to ? "Switch on approving parents?" : "Switch off approving parents?"} yes=${to ? "Switch it on" : "Switch it off"} danger=${!to} onClose=${onClose} onYes=${async () => { await turn(to); said(to ? "You can approve parents now." : "Parents cannot be approved now.", () => turn(!to)); }}>
    ${to ? html`<p>Then you can approve parents. An approved parent can look around and try the game. A class at home stays closed until you open it on their row under People.</p><p class="note">Do this after the parent words on the privacy page are checked.</p>` : html`<p>Parents who are approved now stay approved. New ones wait on your list.</p>`}</${Confirm}>`;
}
