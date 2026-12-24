/* Signing in again when the time has run out. */
import { signOut, useS } from "./state.js";
import { html } from "./ui.js";
import { Dialog } from "./windows.js";
import { SignInBox } from "./signin.js";

/** The sign-in ran out in the middle of something. The page behind is covered, and the kept call goes out again afterwards. */
export function SignInAgain() {
  const s = useS(), stop = () => signOut();
  return html`<${Dialog} title="Please sign in again" stay kind="cover" onClose=${stop}><p>You were signed out to keep your students safe. Sign in as <b>${s.me.user.display_name}</b> to go on where you were.</p>
    <${SignInBox} onRole=${() => stop()} /><p class="small"><button type="button" class="link" onClick=${stop}>Stop here and sign out</button></p></${Dialog}>`;
}
