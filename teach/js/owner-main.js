/* The owner's page starts here. Everybody else is shown to their own. */
import { render } from "./vendor/preact.js";
import { api, connect, set, useS } from "./state.js";
import { Loading, Safe, Toasts, Trouble, Welcome, html, lazy } from "./ui.js";

// Shared pages count from /teach/. The icon's link would move with it.
const base = document.createElement("base"), icon = document.querySelector("[rel=icon]");
icon.href = icon.href; base.href = new URL("../", import.meta.url);
document.head.append(base);
const Shell = lazy(() => import("./owner-shell.js").then((m) => m.Shell));
const [Door, Elsewhere, Off] = ["Door", "Elsewhere", "Off"].map((k) => lazy(() => import("./owner-door.js").then((m) => m[k])));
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
  const u = s.me && s.me.user, Page = s.screen === "off" ? Off : !u || s.screen === "signin" ? Door : u.role === "owner" ? Shell : Elsewhere;
  return html`<${Page} key=${u && u.id} />`;
}

const Root = () => { const s = useS(); return html`<${Safe}><${App} />${!s.layers.length && html`<${Toasts} />`}</${Safe}>`; };
render(html`<${Root} />`, document.getElementById("app"));
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
boot();
