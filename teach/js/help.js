/* "Help" (finding B2): what to do when something does not work, and how to reach the person who runs Snow Day. One press away from every teacher
   page, also before signing in. The words are those of the pilot sheet for teachers, and the codes those of docs/START-SCREENS.md. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, useS } from "./state.js";
import { Icon, html } from "./ui.js";

const B = ({ children }) => html`<b>${children}</b>`;
const cardsPage = () => { const cid = S.room && S.room.cid; return cid ? html`<a href=${`#/c/${cid}`}>the class page</a>` : "the class page"; };

const CODES = [["SD-3D", "The browser cannot draw the game. Close other tabs and restart. If it stays, the school's policy may block 3D (WebGL)."], ["SD-LOAD, SD-NET, SD-PAGE", "Files did not arrive. Look at the Wi-Fi, then press “Try again”."],
  ["SD-OLD", "The browser is too old. Update it, or take another device."], ["SD-START", "Restart the device. If it comes back, tell us."], ["SD-SAVE, SD-COOKIE", "The browser may not keep anything. The game plays, but signing in or saving does not work. Use a normal window, not a private one."],
  ["SD-SOUND", "Sound is blocked. Tap “Tap for sound”. The youngest children need it."], ["SD-SLOW", "The device is slow. Close other tabs and programs."]];

// [id, question, () => answer]
const TOPICS = [
  ["sign-in", "A child cannot sign in", () => html`<ol><li>On the first page, tap <${B}>I have a class code</${B}> and type the code from the card.</li><li>Find the name. The colored shape beside it is on the card too.</li><li>Tap the pictures <${B}>in the order on the card</${B}>.</li></ol>
    <p><${B}>“Ask your teacher to unlock your card”:</${B}> after five wrong tries the card waits for you. On ${cardsPage()} press <${B}>Unlock</${B}>. The same card works again.</p>
    <p><${B}>The code does not work:</${B}> compare it with the code on ${cardsPage()}. After “New code” the old cards show the old one: print them again.</p>
    <p><${B}>The first page shows only “New player”:</${B}> signing in is resting. Wait one minute and load the page again.</p>`],
  ["card", "A child lost the card", () => html`<p>On ${cardsPage()}, press the three dots beside the name, then <${B}>New pictures</${B}>, and print the new card. The lost one stops working at once. Coins and character stay.</p><p>Only at home today? <${B}>Print the card</${B}> prints the same one again.</p>`],
  ["class", "A child joined the wrong class", () => html`<p>Give the child your class code. They type it, and the game asks if they want to move: “Yes, move me”. Coins and character come along.</p><p>Is it another class of yours? Then press the three dots beside the name, and <${B}>Move to another class</${B}>.</p>`],
  ["guest", "A child sees a game that is not theirs, or has no coins", () => html`<p>They are playing as a <${B}>guest</${B}>. A guest game stays on that one computer and is not in your class.</p><p>Go back to the first page (the house at the top, then “Leave”), tap <${B}>I have a class code</${B}>, and sign in with the card. The child's own game comes back, on any computer.</p>`],
  ["twice", "A child is in the list twice", () => html`<p>They have a picture card and also signed in with Google. Press the three dots beside the name without a card, then <${B}>This is the same child</${B}>. You choose the other one, and see which game is kept before anything happens.</p>`],
  ["add", "I cannot add students", () => html`<p>The page tells you the sentence to send to the owner of Snow Day. They put you in your school with one press, and then it works. You do not have to sign in again.</p>`],
  ["reports", "The reports are empty", () => html`${S.boot && S.boot.flags && S.boot.flags.answers_upload === false ? html`<p class="note"><${B}>Reports are switched off for all of Snow Day right now,</${B}> so they stay empty. Only the owner can switch them on.</p>` : ""}
    <p>Numbers show after children have <${B}>answered questions while signed in</${B}>. A guest's answers are never here. Give it a minute, and look at the dates at the top of the page.</p>`],
  ["slow", "The page or the game is slow", () => html`<p>Close other tabs. If a game was running and the Wi-Fi drops, <${B}>children keep playing</${B}>: the game saves on the computer and sends it later. Do not load the page again until the Wi-Fi is back.</p><p>Is it slow for everybody? Then tell us.</p>`],
  ["start", "The game does not start and shows a code", () => html`<dl class="help-codes">${CODES.map(([c, t]) => html`<div key=${c}><dt>${c}</dt><dd>${t}</dd></div>`)}</dl>`]
];

export function Help({ inside }) {
  const s = useS(), me = s.me && s.me.user, [contact, setContact] = useState(undefined);
  const waits = me && me.role !== "owner" && me.approval === "pending", no = me && me.role !== "owner" && me.approval !== "approved" && !waits;
  useEffect(() => { if (!me || waits || no) return; api.more((call) => () => call("GET", "/teacher/help-contact"))().then((r) => setContact(r.contact || ""), () => setContact(null)); }, [me && me.id + me.approval]);
  const topics = me && me.role === "parent" ? TOPICS.filter(([id]) => ["guest", "slow", "start"].includes(id)) : TOPICS;
  return html`<div class="help"><div class="head"><div><h1 tabindex="-1">Help</h1><p>Press what fits. Most things are fixed in a minute.</p></div>${!inside && html`<a class="btn" href="#/">Back</a>`}</div>
    <section class="card help-list">${topics.map(([id, q, a]) => html`<details key=${id} id=${"help-" + id}><summary>${q}</summary><div>${a()}</div></details>`)}</section>
    ${!no && html`<section class="card help-us" aria-label="Reach us"><h2><${Icon} n="people" />Still stuck?</h2>
      ${!me ? html`<p>Sign in to see how to reach the owner of Snow Day.</p>` : waits ? html`<p class="help-waits">The owner of Snow Day has your request.</p>` : contact === undefined ? html`<p>Looking up how to reach us…</p>` : contact ? html`<p>Write or call the owner of Snow Day: <b class="any help-contact">${contact}</b></p>`
        : contact === null ? html`<p>We could not look up how to reach the owner just now. Try again when the connection is back.</p>` : html`<p><b class="help-contact">The owner has not put a phone number or address here yet.</b> Ask the colleague who told you about Snow Day.</p>`}
      ${!waits && html`<p class="hint">Say which class, which device, and what the screen said. Please leave out a child's full name.</p>`}</section>`}</div>`;
}
