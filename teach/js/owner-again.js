/* The cover and "Please sign in again", fetched when they are needed. */
import { S, set, showNames, signOut, useS } from "./state.js";
import { Button, Icon, html } from "./ui.js";
import { Dialog } from "./windows.js";
import { SignInBox } from "./signin.js";
import { doing } from "./owner-office.js";

/** Changes need a Google sign-in from the last 10 minutes. The waiting change goes out once afterwards (backend.js), and never for somebody else. */
export function Again() {
  const s = useS(), fresh = s.asking.why === "sign_in_again", what = s.hide ? [] : [...doing];
  const stop = () => { const a = S.asking; set({ asking: null }); a.done(false); };
  return html`<${Dialog} title=${fresh ? "Please sign in again to confirm it's you" : "Please sign in again"} stay kind="cover" onClose=${stop}>
    <p>${fresh ? "Changes need a sign-in from the last 10 minutes. This keeps your page safe if somebody finds it open." : "You were signed out because the page was not used for a while."} Sign in as <b>${s.me.user.display_name}</b> to go on.</p>
    ${what.length > 0 && html`<p class="note">Then we finish this for you: <b>${what.join(", ")}</b></p>`}
    <${SignInBox} onRole=${signOut} tester="seed-owner" mayStay=${false} />
    <p class="small">${fresh ? html`<button type="button" class="link" onClick=${stop}>Cancel, change nothing</button>` : html`<button type="button" class="link" onClick=${signOut}>Stop here and sign out</button>`}</p></${Dialog}>`;
}

/** Nothing of the page is in the document while it is covered: the screens are gone, not hidden. */
export const Cover = () => html`<section class="card empty covered"><${Icon} n="eyeoff" s="56" /><h1>This page is covered</h1>
  <p>${S.idle ? "Nobody used it for 20 minutes." : "It shows people's names and email addresses."} Make sure it is not on the board before you open it.</p><${Button} kind="main" cls="tall" onClick=${showNames}>Show the page</${Button}></section>`;
