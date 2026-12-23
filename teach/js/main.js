/* The dashboard starts here: who is it, and which screen do they get. */
import { render } from "./vendor/preact.js";
import { useEffect } from "./vendor/hooks.js";
import { isSample } from "./backend.js";
import { S, api, connect, set, useS } from "./state.js";
import { Icon, Loading, Safe, Toasts, Trouble, Welcome, html, lazy } from "./ui.js";

// Each screen is fetched when it is first shown, so that the page opens fast.
const SignIn = lazy(() => import("./signin.js").then((m) => m.SignIn));
const SignInAgain = lazy(() => import("./signin.js").then((m) => m.SignInAgain));
const Child = lazy(() => import("./door.js").then((m) => m.Child));
const Waiting = lazy(() => import("./door.js").then((m) => m.Waiting));
const Shell = lazy(() => import("./shell.js").then((m) => m.Shell));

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

/** The guided tour opens by itself on an adult's first visit. It is marked as shown before it opens, so it can never come back by itself; without that mark it waits for the next visit. */
async function firstVisit(id) {
  try { if (!(await api.tour("GET")).offered && (await api.tour("PUT", {})).offered && S.me && S.me.user.id === id) location.assign("?tour=start"); } catch { /* another time */ }
}

function App() {
  const s = useS(), me = s.me && s.me.user;
  useEffect(() => { if (me && me.role !== "student" && !isSample) firstVisit(me.id); }, [me && me.id]);
  if (s.screen === "loading") return html`<${Welcome}><${Loading} what="Opening Snow Day" /></${Welcome}>`;
  if (s.screen === "lost") return html`<${Welcome}><${Trouble} error=${s.lost} retry=${boot} /></${Welcome}>`;
  if (s.screen === "off") return html`<${Welcome}><h1>Not open yet</h1><p class="lead">Teacher accounts are not switched on yet. The game is ready to play.</p><div class="choices"><a class="btn main tall" href="/"><${Icon} n="play" />Go to the game</a></div></${Welcome}>`;
  if (s.screen === "signin" || !s.me) return html`<${SignIn} />`;
  const u = s.me.user;
  if (u.role === "student") return html`<${Child} />`;
  if (u.role !== "owner" && u.approval !== "approved") return html`<${Waiting} key=${u.id} />`;
  return html`<${Shell} key=${u.id} />`;
}

const Root = () => { const s = useS(); return html`<${Safe}><${App} />${s.asking && s.me && html`<${SignInAgain} />`}${!s.layers.length && html`<${Toasts} />`}</${Safe}>`; };
render(html`<${Root} />`, document.getElementById("app"));
// The page may come back from the browser's memory after "Back": ask again who is there.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
boot();
