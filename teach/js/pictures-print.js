/* The cards on paper. They are asked for when the teacher presses "Show the cards", live in this window only, and are gone when it
   closes or the printing is over. What goes to the printer is a second copy outside the page (#cards-paper), made in the moment
   the browser begins to print, also with Ctrl+P, and taken away when it is done. */
import { render } from "./vendor/preact.js";
import { useEffect, useState } from "./vendor/hooks.js";
import { S, sayError } from "./state.js";
import { nameOf } from "./class-api.js";
import { Button, Icon, html, plural } from "./ui.js";
import { Dialog, Pick } from "./windows.js";
import { Badge, badgeWord, badgesReady } from "./badges.js";
import { PictureRow, PrintIcon, calls, isLost, pictures, useReturn, useStep } from "./pictures-kit.js";

const LETTER = /-(US|CA|MX|PH|CO|CL)\b/i;
const Card = ({ code, card, all }) => html`<article class="login-card"><ol class="lc-how"><li><span>Type the class code</span> <b class="lc-code">${code}</b></li><li><span>Tap your name</span> ${badgeWord(card.badge) && html`<span class="lc-badge" title=${badgeWord(card.badge)}><${Badge} n=${card.badge} s="40" /></span>`}<b class=${"lc-name" + (card.display_name.length > 19 ? " longer" : card.display_name.length > 14 ? " long" : "")}>${card.display_name}</b></li><li>Tap your pictures in this order</li></ol>
  <${PictureRow} ids=${card.pictures} all=${all} /><p class="lc-where">Go to <b>${location.host}</b></p></article>`;
const Pages = ({ code, list, all, paper, per }) => {
  const pages = [];
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
  return pages.map((p, i) => html`<section class=${`card-page ${paper} per${per}`} key=${i} aria-label=${`Page ${i + 1} of ${pages.length}`}>${p.map((card) => html`<${Card} key=${card.id} code=${code} card=${card} all=${all} />`)}</section>`);
};

export function PrintCards({ only, said, onClose }) {
  const { cid, cards, students } = S.room, has = students.filter((x) => x.status === "active" && cards && cards.of.has(x.id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const active = students.filter((x) => x.status === "active").length;
  const [who, setWho] = useState(only ? "some" : "all"), [picked, setPicked] = useState(new Set(only || [])), [paper, setPaper] = useState(LETTER.test(navigator.language) ? "letter" : "a4"), [per, setPer] = useState(8);
  const [got, setGot] = useState(null), [error, setError] = useState(""), [after, setAfter] = useState(false);
  useStep(after ? "after" : got ? "look" : "choose");
  const count = who === "all" ? has.length : has.filter((x) => picked.has(x.id)).length;
  const fetchThem = async () => {
    setError("");
    try {
      const [all, r] = await Promise.all([pictures(), calls().cards(cid), badgesReady()]), mine = r.cards.filter((c) => who === "all" || picked.has(c.id));
      setGot({ all, code: r.code, list: mine.filter((c) => c.pictures), broken: mine.filter((c) => !c.pictures), mark: markOf(r) }); setAfter(false);
    } catch (e) { setError(sayError(e)); }
  };
  const markOf = (r) => JSON.stringify([r.code, r.cards.filter((c) => who === "all" || picked.has(c.id)).map((c) => [c.id, c.display_name, c.pictures, c.badge])]);
  /** Still the cards the server has? If not they leave the screen. @returns true when they may be printed */
  const same = async (say) => {
    try { if (markOf(await calls().cards(cid)) === got.mark) return true; setGot(null); setError("These cards changed. Show them again."); }
    catch (e) { if (say) setError(isLost(e) ? "Snow Day cannot be reached, so we cannot tell whether these cards are still good. Check the internet and press Print again." : sayError(e)); }
    return false;
  };
  useReturn(() => same(false), !!got);
  useEffect(() => {
    if (!got) return undefined;
    let sheet = null;
    const off = () => { if (sheet) { render(null, sheet); sheet.remove(); sheet = null; } };
    const on = () => { if (sheet) return; sheet = Object.assign(document.createElement("div"), { id: "cards-paper", className: paper }); document.body.append(sheet); render(html`<${Pages} ...${got} paper=${paper} per=${per} />`, sheet); };
    const done = () => { off(); setGot(null); setAfter(true); };
    addEventListener("beforeprint", on); addEventListener("afterprint", done);
    return () => { removeEventListener("beforeprint", on); removeEventListener("afterprint", done); off(); };
  }, [got, paper, per]);
  const flip = (id) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); setPicked(next); };
  const warn = html`<p class="private"><${Icon} n="lock" s="18" /><span><b>A card is a password.</b> Keep the cards like a locker combination: one student, one card, never on the board or in a photo.</span></p>`;

  if (after) return html`<${Dialog} title="Did the cards print?" onClose=${onClose} foot=${html`<${Button} onClick=${fetchThem}>No, show them again</${Button}><${Button} kind="main" onClick=${onClose}>Yes, done</${Button}>`}>
    <p>The cards are off the screen now. Cut along the dashed lines and give each student their own card.</p>${error && html`<p class="error" role="alert">${error}</p>`}</${Dialog}>`;
  if (got) { const pages = Math.ceil(got.list.length / per); return html`<${Dialog} kind="pic-sheet" title=${`${plural(got.list.length, "card")} on ${plural(pages, "page")}`} onClose=${onClose} foot=${html`<${Button} onClick=${() => setGot(null)}>Back</${Button}><${Button} kind="main" disabled=${!got.list.length} onClick=${async () => { setError(""); if (await same(true)) window.print(); }}><${PrintIcon} />Print</${Button}>`}>
    <p class="private"><${Icon} n="lock" s="18" /><b>Private: these are passwords. Not on the board.</b></p>
    ${got.broken.length > 0 && html`<p class="error box">${plural(got.broken.length, "card")} cannot be read any more. Give new pictures to ${got.broken.map((c) => c.display_name).join(", ")}.</p>`}
    ${error && html`<p class="error box" role="alert">${error}</p>`}
    <div class="sheet-view" tabindex="0" role="region" aria-label="The cards as they will print"><${Pages} ...${got} paper=${paper} per=${per} /></div></${Dialog}>`; }
  return html`<${Dialog} kind="pic-wide" title="Print cards" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" data-first="1" disabled=${!count} onClick=${fetchThem}>${count === 1 ? "Show the card" : count ? `Show the ${count} cards` : "Show the cards"}</${Button}>`}>
    ${said && html`<p class="note" role="status">${said}</p>`}${warn}
    <div class="pic-opts"><div><h3>Whose cards</h3><${Pick} label="Whose cards" options=${[["all", `Everyone (${has.length})`], ["some", "Choose students"]]} value=${who} onPick=${setWho} /></div>
      <div><h3>Paper</h3><${Pick} label="Paper" options=${[["letter", "US Letter"], ["a4", "A4"]]} value=${paper} onPick=${setPaper} /></div><div><h3>Cards on a page</h3><${Pick} label="Cards on a page" options=${[[8, "8"], [10, "10"]]} value=${per} onPick=${setPer} /></div></div>
    ${who === "some" && html`<fieldset class="pic-who"><legend class="sr">Students</legend>${has.map((x) => html`<label class="tick" key=${x.id}><input type="checkbox" checked=${picked.has(x.id)} onChange=${() => flip(x.id)} /><span>${nameOf(x)}</span></label>`)}</fieldset>`}
    ${error && html`<p class="error box" role="alert">${error}</p>`}
    ${active > has.length && html`<p class="hint">${plural(active - has.length, "student has", "students have")} no picture card yet.</p>`}
    <p class="hint">Black and white is fine. In the print window leave the scale at 100%.</p></${Dialog}>`;
}
