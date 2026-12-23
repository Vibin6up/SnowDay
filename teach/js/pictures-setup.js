/* "Code and class": how students sign in, and how many pictures a card has. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, usePoll, useS } from "./state.js";
import { Button, html, plural } from "./ui.js";
import { Confirm, Pick } from "./windows.js";
import { PrintIcon, Windows, freshCards } from "./pictures-kit.js";

const WAYS = [["google", "Google", "Students use their school Google account and type the class code once. No picture cards: nobody has a second way in when Google does not work."],
  ["roster", "Picture cards", "Every student can sign in with a printed card: the class code, their name, their pictures. You make the list of names. Google works too."],
  ["both", "Google and picture cards", "Students use Google, and picture cards are the way in when Google does not work."]];

/** save(part, said) is the one of the page around it: it shows the change at once, sends it and offers Undo. */
export function SignInWays({ canEdit, save }) {
  const s = useS(), { cid, info: c, cards } = s.room, mode = c.login_mode || "google", [ask, setAsk] = useState(null), [win, setWin] = useState(null);
  useEffect(() => { freshCards(); }, [cid, mode, c.pin_length]);
  usePoll(freshCards, 15000);
  const allowed = cards ? cards.allowed : !!(S.boot && S.boot.picture_login), count = cards ? cards.students.length : 0, older = c.pictures_other_length || 0;
  const to = (v) => save({ login_mode: v }, { google: "Students sign in with Google.", roster: "Picture cards are on.", both: "Google and picture cards are both on." }[v]);
  const long = (v) => save({ pin_length: v }, `New cards get ${v} pictures.`);
  if (!allowed) return html`<section class="card" aria-label="How students sign in"><h2>How students sign in</h2><p class="note"><b>With Google.</b> Picture cards, the way in when Google does not work, are switched off for all of Snow Day. The owner of the site can switch them on.</p>
    ${mode !== "google" && html`<p>This class was set up for picture cards. ${count ? "The cards you printed work again as soon as they are switched on." : ""}</p>`}</section>`;
  return html`<section class="card" aria-label="How students sign in"><h2>How students sign in</h2>
      <div class="choices left" data-tour="sign-in-ways">${WAYS.map(([v, t, about]) => html`<label key=${v} class=${"choice" + (mode === v ? " on" : "")}><input type="radio" name="login" checked=${mode === v} disabled=${!canEdit}
        onClick=${(e) => { if (v === "google" && mode !== v && count) { e.preventDefault(); setAsk(["off"]); } }} onChange=${() => { if (v !== "google" || !count) to(v); }} /><span><b>${t}</b><small>${about}</small></span></label>`)}</div>
      ${mode !== "google" && html`<p class="hint">For a picture card we keep a first name with a last initial, their pictures and their game. No email address and no last name.</p>
        <h3 id="piclen">Number of pictures</h3><div class="row"><${Pick} label="Number of pictures" options=${[[3, "3"], [4, "4"]]} value=${c.pin_length} disabled=${!canEdit} describedby="piclenhint" onPick=${(v) => (count > older ? setAsk(["length", v, count - older]) : long(v))} /></div>
        <p class="hint" id="piclenhint">4 is harder to guess, and one more to remember.</p>
        ${older > 0 && html`<p class="note">${plural(older, "student still has a card", "students still have cards")} with ${c.pin_length === 4 ? 3 : 4} pictures. ${older === 1 ? "It works" : "They work"} until you make new pictures.</p>`}
        ${canEdit && html`<div class="row pic-do"><${Button} icon="plus" onClick=${() => setWin(["add", "many"])}>Add students</${Button}><${Button} disabled=${!count} onClick=${() => setWin(["print", null])}><${PrintIcon} />Print cards</${Button}>
          <${Button} icon="fresh" disabled=${!count} onClick=${() => setWin(["renewAll"])}>New pictures for everyone</${Button}></div>`}`}</section>
    <${Windows} win=${win} open=${setWin} />
    ${ask && ask[0] === "off" && html`<${Confirm} title="Switch picture cards off?" yes="Switch off" danger onClose=${() => setAsk(null)} onYes=${() => to("google")}><p>${count === 1 ? "The one card stops" : `All ${count} cards stop`} working. A student without a Google sign-in cannot get in until you switch cards on again.</p><p>Nothing is deleted. Their cards, characters and coins stay, and the same cards work again later.</p></${Confirm}>`}
    ${ask && ask[0] === "length" && html`<${Confirm} title=${`${ask[1]} pictures on new cards?`} yes=${`Use ${ask[1]} pictures`} onClose=${() => setAsk(null)} onYes=${() => long(ask[1])}><p>${plural(ask[2], "student keeps their card", "students keep their cards")} with ${ask[1] === 4 ? 3 : 4} pictures. ${ask[2] === 1 ? "That card goes" : "Those cards go"} on working until you make new pictures.</p>
      <p>New cards get ${ask[1]} pictures. To change everyone now, use “New pictures for everyone” afterwards and print again.</p></${Confirm}>`}`;
}
