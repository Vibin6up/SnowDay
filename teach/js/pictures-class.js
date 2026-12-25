/* Picture login on the page of a class: the bar above the list, the marks in the list, and the part in a child's private panel.
   The bar and the list may be on a projector: they say who is locked out, never which pictures anybody has. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, oops, sayError, set, usePoll, useS } from "./state.js";
import { nameOf, next } from "./class-api.js";
import { BadgePart } from "./badges.js";
import { Button, Icon, Menu, html, lazy, plural } from "./ui.js";
import { PictureRow, PrintIcon, Windows, calls, drawWith, firstCards, freshCards, lockedOnes, looksReady, pictures, unlock, unlockAll, useReturn, when } from "./pictures-kit.js";

const Same = lazy(() => import("./same.js").then((m) => m.SameChild));
const first = (n) => n.toLowerCase().split(/\s+/)[0];
let openSame = null, open = null;                                         // opens a window of the bar, which is there as long as the list is
const mayEdit = () => S.room.info.my_role !== "viewer";
const quiet = (work) => async () => { try { await work(); } catch (e) { oops(e, quiet(work)); freshCards(); } };
/** First cards (D89: every child has one, also with Google), then the window to print them. show = the setter of that window. */
const makeFirst = (show, x) => quiet(async () => { const ids = await firstCards(x); show(["print", ids, `${x ? "The card is" : plural(ids.length, "new card is", "new cards are")} made. Print ${ids.length === 1 ? "it" : "them"} now. Google goes on working too.`]); });
const MANY = 5;                                          // so many locked at once is no accident

export function CardsBar() {
  const s = useS(), { cid, info, cards, students, cardsLost } = s.room, [win, setWin] = useState(null), [same, setSame] = useState(null);
  open = setWin; openSame = setSame;
  useEffect(() => () => { if (open === setWin) open = null; }, []);
  useEffect(() => { freshCards(); }, [cid, info.login_mode]);
  usePoll(freshCards, 15000);
  useEffect(() => { if (cards && cards.picture_login && next.add === cid) { next.add = ""; if (mayEdit()) setWin(["add", "many"]); } });          // "Add students and print picture cards" on another page
  if (!cards) return cardsLost ? html`<section class="card pic-bar"><p class="grow">The picture cards did not load.</p><${Button} icon="fresh" onClick=${freshCards}>Try again</${Button}></section>` : null;
  if (!cards.allowed) return html`<section class="card pic-bar"><${Icon} n="lock" /><p class="grow">Picture cards are switched off for all of Snow Day, so students cannot sign in with them now. The owner of the site can switch them on again.</p></section>`;
  const cardNames = cards.students.map((c) => students.find((x) => x.id === c.id)).filter(Boolean).map((x) => first(x.display_name));
  const twice = students.filter((x) => x.status === "active" && cards.no_card.includes(x.id) && cardNames.includes(first(x.display_name)));       // a card child who also typed the code with Google (B9)?
  const locked = lockedOnes().length, guess = locked >= MANY || cards.alert_at || cards.students.some((x) => x.attention), edit = mayEdit(), any = students.some((x) => x.status === "active");
  const bar = locked > 0 ? html`<${Icon} n="lock" /><p class="grow"><b>${plural(locked, "student is", "students are")} locked out.</b> <span class="soft">${locked === 1 ? "The card is" : "Their cards are"} still good.</span></p>
        ${edit && html`<${Button} kind="main" onClick=${quiet(unlockAll)}>${locked === 1 ? "Unlock" : "Unlock all"}</${Button}>`}`
    : html`<p class="grow"><b>Picture cards</b> <span class="soft">${cards.students.length ? `${plural(cards.students.length, "student has a card", "students have cards")}.` : "Nobody has a card yet."}</span></p>`;
  if (!edit && !locked || !any && !locked) return html`<${Windows} win=${win} open=${setWin} />`;
  return html`<section data-tour="cards-bar" class=${"card pic-bar" + (locked ? " warm" : "")} aria-label="Picture cards"><div class="row" role="status">${bar}</div>
      ${edit && html`<div class="row"><${Button} icon="plus" data-tour="add-students" onClick=${() => setWin(["add", "many"])}>Add students</${Button}><${Button} data-tour="print-cards" disabled=${!cards.students.length} onClick=${() => setWin(["print", null])}><${PrintIcon} />Print cards</${Button}>
        <${Menu} label="More for picture cards" items=${[{ label: "Add one student", icon: "plus", run: () => setWin(["add", "one"]) }, cards.students.length > 0 && { label: "New pictures for everyone", icon: "fresh", danger: true, run: () => setWin(["renewAll"]) },
          { label: "How students sign in", icon: "door", run: () => { location.hash = `#/c/${cid}/setup`; } }]} /></div>`}
      ${edit && cards.no_card.length > 0 && html`<div class="row pic-none"><p class="grow">${plural(cards.no_card.length, "student has", "students have")} no picture card yet, so only Google lets them in.</p><${Button} icon="plus" onClick=${makeFirst(setWin)}>${cards.no_card.length === 1 ? "Make the card" : "Make their cards"}</${Button}></div>`}
      ${edit && !s.hide && twice.map((x) => html`<div class="row pic-none" key=${x.id}><p class="grow"><b>Is ${nameOf(x)} here twice?</b> A student with a picture card has the same first name.</p><${Button} onClick=${() => setSame(x)}>This is the same child</${Button}></div>`)}
      ${same && html`<${Same} x=${same} onClose=${() => setSame(null)} onPrint=${(ids, text) => setWin(["print", ids, text])} />`}
      ${guess && html`<p class="pic-guess"><${Icon} n="alert" s="18" /><span>Someone may be guessing.${edit && html` You can <a href=${`#/c/${cid}/setup`}>make a new class code</a>.`}</span></p>`}</section>
    <${Windows} win=${win} open=${setWin} />`;
}

// ---------- what the list of students asks for (roster.js) ----------
const cardOf = (x) => S.room.cards && S.room.cards.of.get(x.id);
drawWith({
  badge(x) {
    const c = cardOf(x), n = nameOf(x);
    if (!c || !c.locked && !c.attention) return null;
    return html`<span class="pic-badge">${c.locked && html`<span class="pill stop"><${Icon} n="lock" s="14" />Locked</span>${mayEdit() && html`<${Button} aria-label=${`Unlock ${n}`} onClick=${quiet(() => unlock(x))}>Unlock</${Button}>`}`}
      ${c.attention && html`<span class="pic-look" title="Look at the picture card in the private panel"><${Icon} n="info" s="18" /><span class="sr">Look at the picture card in the private panel</span></span>`}</span>`;
  },
  menu: (x) => (!cardOf(x) && S.room.cards.students.length ? [{ label: "This is the same child", icon: "people", run: () => openSame && openSame(x) }] : cardOf(x) ? [{ label: "Print the card", icon: "box", run: () => open(["print", [x.id]]) }, { label: "New pictures", icon: "fresh", run: () => open(["renew", x]) }] : []),
  ready: () => !!open,
  renew: (x) => open(["renew", x]),
  /** One more sentence in the windows for renaming, taking out and moving a child with a card. */
  note(what, x, to) {
    if (!cardOf(x)) return null;
    const off = to && (!to.login_mode || to.login_mode === "google");
    const text = { rename: "The picture card still shows the old name. Print it again after you save.", remove: "Their picture card stops working now. It works again if you bring them back. Nothing is deleted.",
      move: !to ? "" : off ? `${to.name} does not use picture cards, so this student could not sign in there. Switch picture cards on for that class first.` : "Print a new card after the move: the class code on it changes. The pictures stay the same." }[what];
    return text && html`<p class=${off ? "note warm" : "hint"}>${text}</p>`;
  },
  /** An empty class: a list to paste, or the code on the board. */
  none: (onBig) => html`<section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>No students yet</h2>
    ${mayEdit() ? html`<p>Paste your class list, and every student gets a picture card to sign in with. Students with Google can also type the class code.</p><div class="row center"><${Button} kind="main" icon="plus" cls="tall" onClick=${() => open(["add", "many"])}>Add students</${Button}><${Button} icon="big" cls="tall" onClick=${onBig}>Show the code</${Button}></div>` : html`<p>The teacher of this class has not added anybody yet.</p>`}</section>`,
  panel: (x) => html`<${CardPart} key=${x.id} x=${x} />`
});

/** In the private panel. The pictures come only after "Show pictures", and live only here. */
function CardPart({ x }) {
  const s = useS(), c = cardOf(x), tz = s.room.info.tz, n = nameOf(x), [seen, setSeen] = useState(null), [error, setError] = useState(""), [win, setWin] = useState(null), edit = mayEdit();
  const show = async () => {
    setError("");
    try {
      const [all, { cards }] = await Promise.all([pictures(), calls().cards(s.room.cid), looksReady(null)]), mine = cards.find((k) => k.id === x.id);
      if (!mine) throw Object.assign(new Error("This student has no card in this class now."), { code: "gone" });
      setSeen({ all, ids: mine.pictures });
    } catch (e) { setError(sayError(e)); }
  };
  useReturn(async () => {
    try { const { cards } = await calls().cards(s.room.cid), mine = cards.find((k) => k.id === x.id); if (!mine || JSON.stringify(mine.pictures) !== JSON.stringify(seen.ids)) { setSeen(null); setError("These pictures changed. Show them again."); } } catch { /* no answer: nothing to compare */ }
  }, !!seen);
  // Joined with Google since the last cards were made: the card is one press away.
  if (!c) return html`<section class="plain pic-part" aria-label="Picture card"><h3>Picture card</h3><p>No picture card yet, so only Google lets ${n} in.</p>${edit && html`<div class="row"><${Button} icon="plus" onClick=${makeFirst(setWin, x)}>Make a picture card</${Button}>${s.room.cards && s.room.cards.students.length > 0 && html`<${Button} onClick=${() => { set({ child: null }); if (openSame) openSame(x); }}>This is the same child as…</${Button}>`}</div>`}</section>`;
  return html`<section class="plain pic-part" aria-label="Picture card"><h3>Picture card${c.locked && html` <span class="pill stop"><${Icon} n="lock" s="14" />Locked</span>`}</h3>
    <p>${c.wrong_tries ? html`${plural(c.wrong_tries, "wrong try", "wrong tries")} since the card was made, the last one ${when(c.last_wrong_at, tz)}.` : "No wrong tries since the card was made."}
      ${c.attention && html` <b>Somebody may be guessing. New pictures stop that.</b>`}${c.locked && !c.attention && " After five wrong tries in a row the card waits for you."}</p>
    <${BadgePart} x=${x} n=${c.badge} canEdit=${edit} />
    ${seen && !s.hide && html`<div class="pic-shown">${seen.ids ? html`<${PictureRow} ids=${seen.ids} all=${seen.all} />` : html`<p>These pictures cannot be read any more. Give ${n} new pictures.</p>`}</div>`}
    ${error && html`<p class="error" role="alert">${error}</p>`}
    ${edit && html`<div class="row">${c.locked && html`<${Button} kind="main" onClick=${quiet(() => unlock(x))}>Unlock</${Button}>`}
      ${s.hide ? html`<p class="hint">Show names first to see or print the card.</p>` : html`<${Button} icon=${seen ? "eyeoff" : "eye"} onClick=${seen ? () => setSeen(null) : show}>${seen ? "Hide pictures" : "Show pictures"}</${Button}>
        <${Button} onClick=${() => { setSeen(null); setWin(["print", [x.id]]); }}><${PrintIcon} />Print the card</${Button}>`}
      <${Button} icon="fresh" onClick=${() => { setSeen(null); setWin(["renew", x]); }}>New pictures</${Button}></div>`}<${Windows} win=${win} open=${setWin} /></section>`;
}
