/* The owner's page starts here (P-16). Only the owner sees anything: everybody else is shown the way to their own page, and the
   server refuses their calls whatever this file does. */
import { render } from "./vendor/preact.js";
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, connect, set, signOut, useS } from "./state.js";
import { Loading, Safe, Toasts, Trouble, Welcome, html, lazy } from "./ui.js";

const SignInBox = lazy(() => import("./signin.js").then((m) => m.SignInBox));
const Shell = lazy(() => import("./owner-shell.js").then((m) => m.Shell));       // fetched for the owner only
const RoleQuestion = lazy(() => import("./door.js").then((m) => m.RoleQuestion));
async function boot() {
  set({ screen: "loading", boot: null });
  try {
    if (!api) await connect();
    const b = await api.bootstrap();
    set({ boot: b });
    if (b.accounts_mode === "off") { set({ screen: "off" }); return; }
    try { set({ me: await api.me(), screen: "in" }); }
    catch (e) { if (e.status !== 401) throw e; set({ screen: "signin" }); }
  } catch (e) { set({ screen: "lost", lost: e }); }
}

function App() {
  const s = useS();
  if (s.screen === "loading") return html`<${Welcome}><${Loading} what="Opening the owner's page" /></${Welcome}>`;
  if (s.screen === "lost") return html`<${Welcome}><${Trouble} error=${s.lost} retry=${boot} /></${Welcome}>`;
  if (s.screen === "off") return html`<${Welcome}><h1>Not open yet</h1><p class="lead">Accounts are switched off on the server. Run the script <b>flags.php</b> with <b>accounts_mode optional</b> to switch them on.</p></${Welcome}>`;
  if (s.screen === "signin" || !s.me) return html`<${Door} />`;
  return s.me.user.role === "owner" ? html`<${Shell} key=${s.me.user.id} />` : html`<${Elsewhere} />`;
}

function Door() {
  const [ask, setAsk] = useState(null);
  if (ask) return html`<${RoleQuestion} ask=${ask} onBack=${() => setAsk(null)} />`;
  return html`<${Welcome}><h1 tabindex="-1">Owner's page</h1><p class="lead">For the person who runs Snow Day.</p>
    ${S.notice && html`<p class="note" role="status">${S.notice}</p>`}<${SignInBox} onRole=${setAsk} tester="seed-owner" mayStay=${false} />
    <p class="small">Teachers and parents: <a href="./">your page is here</a>.</p></${Welcome}>`;
}

/** Signed in, but not the owner. */
function Elsewhere() {
  const s = useS(), u = s.me.user, [to, page] = u.role === "student" ? ["/", "the game"] : ["./", "your page"];
  useEffect(() => { const t = setTimeout(() => location.assign(to), 6000); return () => clearTimeout(t); }, [to]);
  return html`<${Welcome}><h1 tabindex="-1">Hi there, ${u.display_name}</h1><p class="lead">This page is only for the person who runs Snow Day. We will take you to ${page} in a moment.</p>
    <div class="choices"><a class="btn main tall" href=${to}>Go to ${page}</a></div><p class="small"><button type="button" class="link" onClick=${signOut}>Not you? Sign out</button></p></${Welcome}>`;
}

const Root = () => { const s = useS(); return html`<${Safe}><${App} />${!s.layers.length && html`<${Toasts} />`}</${Safe}>`; };
render(html`<${Root} />`, document.getElementById("app"));
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
boot();
