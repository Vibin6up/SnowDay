/* Signing in, and signing in again when the time has run out. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, sayError, set, signOut, signedIn, useS } from "./state.js";
import { Button, Dialog, Field, Loading, Welcome, html, lazy } from "./ui.js";

const RoleQuestion = lazy(() => import("./door.js").then((m) => m.RoleQuestion));

export function after(reply, onRole) {
  if (reply.state === "needs_role") return onRole(reply);
  signedIn(reply.me);
  return undefined;
}

/** Google's button. On a developer's own computer, where no Google is set up, the seeded test accounts instead.
    The owner's page starts with another test account, and has no "Keep me signed in": the server never keeps the owner. */
export function SignInBox({ onRole, tester = "seed-teacher-1", mayStay = true }) {
  const [stay, setStay] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [draw, setDraw] = useState(0);
  const [test, setTest] = useState(tester), place = useRef(), keep = useRef(false);
  keep.current = stay;
  const client = S.boot && S.boot.google_client_id, local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

  const enter = async (work) => {
    setBusy(true); setError("");
    try { after(await work(), onRole); }
    catch (e) { setError(e.code === "slow_down" ? "That did not work. Please try again." : sayError(e)); setDraw((n) => n + 1); }
    setBusy(false);
  };
  useEffect(() => {
    if (!client) return undefined;
    let here = true;
    (async () => {
      try {
        const [{ nonce }] = await Promise.all([api.nonce(), googleScript()]);
        if (!here || !place.current) return;
        const g = google.accounts.id;
        g.initialize({ client_id: client, nonce, auto_select: false, callback: (r) => enter(() => api.google(r.credential, keep.current)) });
        place.current.replaceChildren();
        g.renderButton(place.current, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", width: 300 });
      } catch (e) { if (here) setError(e.code ? sayError(e) : "Google's sign-in button did not load. Check the internet, or ask if it is blocked at your school."); }
    })();
    return () => { here = false; };
  }, [client, draw]);

  return html`<div class="signin">
    ${client && html`<div class="google" ref=${place}><${Loading} what="Getting the Google button" /></div>`}
    ${local && !client && html`<form class="test-in" onSubmit=${(e) => { e.preventDefault(); if (!busy) enter(() => api.testSignIn(test.trim(), stay)); }}>
      <${Field} label="Test account" hint="Only on a developer's computer" value=${test} onInput=${setTest} spellcheck="false" autocomplete="off" />
      <${Button} type="submit" kind="main" busy=${busy}>Sign in</${Button}></form>`}
    ${!local && !client && html`<p class="note">Google sign-in is not set up here yet. Please try again later.</p>`}
    ${mayStay && html`<label class="tick"><input type="checkbox" checked=${stay} onChange=${(e) => setStay(e.currentTarget.checked)} /><span>Keep me signed in on this computer<small>Leave this off on a shared computer.</small></span></label>`}
    ${error && html`<p class="error box" role="alert">${error}${client && html` <button type="button" class="link" onClick=${() => { setError(""); setDraw(draw + 1); }}>Show the button again</button>`}</p>`}</div>`;
}
let script = null;
const googleScript = () => (self.google && self.google.accounts ? Promise.resolve() : script || (script = new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok;
  s.onerror = () => { script = null; s.remove(); no(new Error("blocked")); };
  document.head.append(s);
})));

export function SignIn() {
  const [ask, setAsk] = useState(null);
  if (ask) return html`<${RoleQuestion} ask=${ask} onBack=${() => setAsk(null)} />`;
  return html`<${Welcome}><h1 tabindex="-1">Welcome</h1><p class="lead">Your classes, codes and student settings, all in one place.</p>
    ${S.notice && html`<p class="note" role="status">${S.notice}</p>`}
    <${SignInBox} onRole=${setAsk} />
    <p class="small">Here to play? <a href="/">Go to the game</a></p></${Welcome}>`;
}

/** The sign-in ran out in the middle of something. The page behind is covered, and the kept call goes out again afterwards. */
export function SignInAgain() {
  const s = useS(), stop = () => signOut();
  return html`<${Dialog} title="Please sign in again" stay kind="cover" onClose=${stop}><p>You were signed out to keep your students safe. Sign in as <b>${s.me.user.display_name}</b> to go on where you were.</p>
    <${SignInBox} onRole=${() => stop()} /><p class="small"><button type="button" class="link" onClick=${stop}>Stop here and sign out</button></p></${Dialog}>`;
}
