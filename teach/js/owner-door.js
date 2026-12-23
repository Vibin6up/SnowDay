/* What everybody but the owner sees here: the sign-in, the way to their own page, and "not open yet". */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, signOut, useS } from "./state.js";
import { Welcome, html, lazy } from "./ui.js";
import { SignInBox } from "./signin.js";

const RoleQuestion = lazy(() => import("./door.js").then((m) => m.RoleQuestion));

export function Door() {
  const [ask, setAsk] = useState(null);
  if (ask) return html`<${RoleQuestion} ask=${ask} onBack=${() => setAsk(null)} />`;
  return html`<${Welcome}><h1 tabindex="-1">Owner's page</h1><p class="lead">For the person who runs Snow Day.</p>
    ${S.notice && html`<p class="note" role="status">${S.notice}</p>`}<${SignInBox} onRole=${setAsk} tester="seed-owner" mayStay=${false} />
    <p class="small">Teachers and parents: <a href="./">your page is here</a>.</p></${Welcome}>`;
}

/** Signed in, but not the owner. */
export function Elsewhere() {
  const s = useS(), u = s.me.user, [to, page] = u.role === "student" ? ["/", "the game"] : ["./", "your page"];
  useEffect(() => { const t = setTimeout(() => location.assign(to), 6000); return () => clearTimeout(t); }, [to]);
  return html`<${Welcome}><h1 tabindex="-1">Hi there, ${u.display_name}</h1><p class="lead">This page is only for the person who runs Snow Day. We will take you to ${page} in a moment.</p>
    <div class="choices"><a class="btn main tall" href=${to}>Go to ${page}</a></div><p class="small"><button type="button" class="link" onClick=${signOut}>Not you? Sign out</button></p></${Welcome}>`;
}

export const Off = () => html`<${Welcome}><h1>Not open yet</h1><p class="lead">Signing in is not switched on yet. Ask the person who looks after your server to switch it on. The game can be played meanwhile.</p><div class="choices"><a class="btn main tall" href="/">Go to the game</a></div></${Welcome}>`;
