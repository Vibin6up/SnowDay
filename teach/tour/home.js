/* "Tour" in the menu: the chapters, which of them are done, and starting again. It is there in the real pages and in the tour itself. */
import { useEffect, useState } from "../js/vendor/hooks.js";
import { S } from "../js/state.js";
import { draftSize } from "../js/room.js";
import { Button, Icon, html } from "../js/ui.js";
import { Confirm } from "../js/windows.js";
import { chaptersFor, minutes } from "./steps.js";
import { inTour, leave, looksReady, seen, tick } from "./kit.js";

const unsaved = () => !inTour() && Object.values(S.drafts).some((d) => draftSize(d) > 0);
/** In the tour the engine starts the chapter; from a real page the tour is opened first, on a page of its own. */
async function open(id) {
  if (inTour()) (await import("./engine.js")).play(id);
  else location.assign("?tour=" + id);
}

export function Tour() {
  const [ask, setAsk] = useState(null), [done, setDone] = useState([]), [ready, setReady] = useState(false), [waiting, setWaiting] = useState(false);
  useEffect(() => {
    looksReady().then(() => setReady(true));
    seen().then((r) => setDone(r.done), () => {});
    // The person's own approval: in the tour the page sees everybody as approved.
    if (inTour()) import("./backend.js").then((m) => setWaiting(m.who.waiting));
  }, []);
  const chapters = chaptersFor({ parent: S.me.user.role === "parent", cards: !!(S.boot && S.boot.picture_login), waiting }), left = chapters.filter((c) => !done.includes(c.id)), next = left[0];
  const guarded = (work) => (unsaved() ? setAsk({ work }) : work()), start = (id) => guarded(() => open(id));
  const again = () => guarded(async () => { await tick(null, true); setDone([]); return open(chapters[0].id); });
  if (!ready) return null;
  return html`<div class="head"><div><h1>Tour</h1><p>${minutes(chapters.reduce((n, c) => n + c.seconds, 0)).replace(/^a/, "A")} in all. Take one chapter, or all of them.</p></div>
      <div class="row">${inTour() && html`<${Button} onClick=${leave}>Leave the tour</${Button}>`}${done.length > 0 && html`<${Button} icon="fresh" onClick=${again}>Start again</${Button}>`}${next && html`<${Button} kind="main" icon="play" onClick=${() => start(next.id)}>${done.length ? "Go on" : "Start the tour"}</${Button}>`}</div></div>
    ${waiting && html`<p class="note" data-tour="tour-wait"><b>Your account is waiting for approval.</b> You can take the whole tour now.</p>`}
    <section class="card"><p>The tour runs on a made-up class. Nothing you press in it is saved, and no real ${S.me.user.role === "parent" ? "child" : "student"} is shown.</p>
      <ol class="tour-list">${chapters.map((c, i) => { const ok = done.includes(c.id); return html`<li key=${c.id}><span class=${"tour-num" + (ok ? " done" : "")}>${ok ? html`<${Icon} n="check" s="18" /><span class="sr">Done</span>` : i + 1}</span>
        <div><b>${c.title}</b><small>${c.about} ${minutes(c.seconds).replace(/^a/, "A")}.</small></div><${Button} aria-label=${`${ok ? "See again" : "Start"}: ${c.title}`} onClick=${() => start(c.id)}>${ok ? "See again" : "Start"}</${Button}></li>`; })}</ol></section>
    ${ask && html`<${Confirm} title="Leave your changes?" yes="Start the tour" onClose=${() => setAsk(null)} onYes=${ask.work}><p>You changed class settings and did not press “Set all” yet. The tour opens a new page, and those changes would be lost.</p></${Confirm}>`}`;
}
