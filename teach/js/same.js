/* "This is the same child" (finding B9): a child has a picture card and also signed in with Google, so the class has them twice. The teacher picks
   the two, sees which game is kept, and says yes. The server decides which one: the game that began first. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, sayError, toast, useS } from "./state.js";
import { nameOf } from "./class-api.js";
import { Button, Icon, html, plural } from "./ui.js";
import { Dialog } from "./windows.js";
import { Covered, freshBoth, useStep } from "./pictures-kit.js";

const ask = (sid, child, more) => api.more((call) => () => call("POST", `/teacher/classes/${encodeURIComponent(S.room.cid)}/students/${encodeURIComponent(sid)}/same-child`, { child, ...more }))();
const first = (n) => n.toLowerCase().split(/\s+/)[0];
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: S.room.info.tz });
const withCard = () => S.room.students.filter((o) => o.status === "active" && S.room.cards && S.room.cards.of.has(o.id));
/** Classmates with a card and the same first name: likely the same child. */
export const twins = (x) => withCard().filter((o) => o.id !== x.id && first(o.display_name) === first(x.display_name));

/** x: the student without a card. onPrint: opens the window for the cards. */
export function SameChild({ x, onClose, onPrint }) {
  const s = useS(), all = withCard().filter((o) => o.id !== x.id), like = twins(x), [who, setWho] = useState(like.length === 1 ? like[0].id : ""), [plan, setPlan] = useState(null), [error, setError] = useState("");
  useStep(plan ? "sure" : "pick");
  useEffect(() => { setPlan(null); setError(""); }, [who]);
  if (s.hide) return html`<${Dialog} title="Names are hidden" onClose=${onClose}><${Covered} /></${Dialog}>`;
  const look = async () => { setError(""); try { setPlan(await ask(x.id, who, { dry_run: true })); } catch (e) { setError(sayError(e)); } };
  const go = async () => {
    setError("");
    try {
      const r = await ask(x.id, who, {}); await freshBoth(); onClose();
      if (r.print_card) onPrint([r.kept.id], "The two are one student now. Print this card: the old one does not work any more.");
      else toast(`${r.kept.display_name} is one student now, and can sign in with the card and with Google.`);
    } catch (e) { setError(e.status === 0 ? "Snow Day did not answer, so we do not know yet whether it worked. Close this window and look at the list." : sayError(e)); }
  };
  const game = (g) => `${g.began_at ? `began on ${day(g.began_at)}` : "was never played"}, ${plural(g.coins, "coin")}`;
  if (plan) return html`<${Dialog} title="Make them one student?" onClose=${onClose} foot=${html`<${Button} onClick=${() => setPlan(null)}>Back</${Button}><${Button} kind="main" onClick=${go}>Yes, the same child</${Button}>`}>
    <div class="note"><p><b>This game stays:</b> ${plan.kept.display_name} (${game(plan.kept)}).</p><p><b>This one is put away:</b> ${plan.put_away.display_name} (${game(plan.put_away)}).</p></div>
    <p>The older game is the one that stays. ${plan.keeps === "pictures" ? "Google is added to it, and the picture card stays the same." : "The picture card opens it from now on."} The two games are not added together.</p>
    <p class="hint">Was it a mistake? The owner of Snow Day can take the two apart again until ${day(plan.until)}: that brings both games back. You can take only the Google account off at any time, with “Undo Google” in the private panel.</p>${error && html`<p class="error box" role="alert">${error}</p>`}</${Dialog}>`;
  return html`<${Dialog} title=${`Who is ${nameOf(x)}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" disabled=${!who} onClick=${look}>Next</${Button}>`}>
    <p>${nameOf(x)} signed in with Google and has no picture card. Is it a child who has one already? Pick the name on the card.</p>
    ${all.length ? html`<div class="choices left same-who" role="radiogroup" aria-label="The student with the card">${[...like, ...all.filter((o) => !like.includes(o))].map((o) => html`<label key=${o.id} class=${"choice" + (who === o.id ? " on" : "")}><input type="radio" name="same" checked=${who === o.id} onChange=${() => setWho(o.id)} /><span><b>${o.display_name}</b></span></label>`)}</div>`
      : html`<p class="note">Nobody in this class has a picture card yet.</p>`}
    <p class="hint"><${Icon} n="lock" s="14" /> Ask the child if you are not sure. Two children with the same first name are two students.</p>${error && html`<p class="error box" role="alert">${error}</p>`}</${Dialog}>`;
}
