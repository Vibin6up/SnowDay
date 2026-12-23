/* Teachers who were waiting already when their ending was added. They are on this list first; only a press lets them in. */
import { useEffect, useState } from "./vendor/hooks.js";
import { sayError } from "./state.js";
import { Button, Loading, html, plural } from "./ui.js";
import { Dialog } from "./windows.js";
import { act, day, loadPending, said } from "./owner-office.js";
import { approveWaited, notLetIn, whoWaited } from "./owner-contract.js";

/** x: the ending; x.waited when the list came with the reply. */
export function Waited({ x, onClose, onDone }) {
  const [list, setList] = useState(x.waited || null), [off, setOff] = useState(new Set()), [error, setError] = useState(""), [told, setTold] = useState("");
  const load = () => { setError(""); return whoWaited(x.id).then((r) => { setList(r); setOff(new Set()); }, (e) => setError(sayError(e))); };
  useEffect(() => { if (!list) load(); }, []);
  const people = list ? list.people : [], ticked = people.filter((p) => !off.has(p.id)), all = ticked.length === people.length;
  const flip = (id) => { const now = new Set(off); if (!now.delete(id)) now.add(id); setOff(now); };
  const approve = async () => {
    setError(""); setTold("");
    try {
      const r = await act(`Approve ${plural(ticked.length, "teacher")}`, () => approveWaited(x.id, ticked.map((p) => p.id)));
      const words = `${plural(r.approved, "teacher is", "teachers are")} approved.${r.skipped ? ` ${plural(r.skipped, "person was", "people were")} left out, because they are not waiting any more.` : ""}`;
      loadPending().catch(() => {}); onDone();
      if (r.more) { setList(r); setOff(new Set()); setTold(`${words} Here are the next ones.`); return; }
      onClose(); said(`${words}${r.people.length ? ` ${plural(r.people.length, "teacher still waits", "teachers still wait")}.` : ""}`);
    } catch (e) {
      setError(e.code === "sign_in_again" ? "You did not sign in again, so nobody was approved." : notLetIn(e) ? "This ending does not let teachers in any more. Nobody was approved." : e.status === 0 ? "No answer came back, so we do not know if they were approved. Press “Look again” when you are online." : sayError(e));
    }
  };
  return html`<${Dialog} title="Teachers who are waiting already" onClose=${onClose} foot=${people.length ? html`<${Button} onClick=${onClose}>Not now</${Button}><${Button} kind="main" disabled=${!ticked.length} onClick=${approve}>${ticked.length === 1 ? "Approve this one" : ticked.length ? `Approve these ${ticked.length}` : "Approve"}</${Button}>` : html`<${Button} kind="main" onClick=${onClose}>OK</${Button}>`}>
    ${told && html`<p class="note" role="status">${told}</p>`}${error && html`<p class="error box" role="alert">${error} <button type="button" class="link" onClick=${load}>Look again</button></p>`}
    ${!list ? !error && html`<${Loading} what="Looking who waits" />` : !people.length ? html`<p>No teacher from @${x.ending} is waiting.</p>` : html`<p>They signed in with <b class="any">@${x.ending}</b> before you added it, and said “teacher”. Take the tick away from anybody you do not know.</p>
      ${people.length > 1 && html`<label class="tick all"><input type="checkbox" checked=${all} onChange=${() => setOff(new Set(all ? people.map((p) => p.id) : []))} /><span><b>Everybody</b></span></label>`}
      <ul class="waited">${people.map((p) => html`<li key=${p.id}><label class="tick"><input type="checkbox" checked=${!off.has(p.id)} onChange=${() => flip(p.id)} /><span class="any"><b>${p.display_name}</b><small>${p.email} · asked on ${day(p.at)}</small></span></label></li>`)}</ul>
      ${list.more && html`<p class="hint">There are more. They come after these.</p>`}`}</${Dialog}>`;
}
