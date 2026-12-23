/* The dashboard starts here: who is it, and which screen do they get. */
import { render } from "./vendor/preact.js";
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, connect, go, hideNames, loadClasses, route, set, showNames, signOut, useS } from "./state.js";
import { isSample } from "./backend.js";
import { Button, Icon, Loading, Menu, Safe, Toasts, Trouble, Welcome, html, lazy, withLooks } from "./ui.js";

// Each screen is fetched when it is first shown, so that the page opens fast.
const SignIn = lazy(() => import("./signin.js").then((m) => m.SignIn));
const SignInAgain = lazy(() => import("./signin.js").then((m) => m.SignInAgain));
const Child = lazy(() => import("./door.js").then((m) => m.Child));
const Waiting = lazy(() => import("./door.js").then((m) => m.Waiting));
const Home = lazy(() => import("./classes.js").then((m) => m.Home));
const NewClass = lazy(() => withLooks(import("./start.js")).then((m) => m.NewClass));
const CodeReady = lazy(() => withLooks(import("./start.js")).then((m) => m.CodeReady));
const ShowBig = lazy(() => withLooks(import("./big.js")).then((m) => m.ShowBig));
const ClassPage = lazy(() => import("./classpage.js").then((m) => m.ClassPage));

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
  if (s.screen === "loading") return html`<${Welcome}><${Loading} what="Opening Snow Day" /></${Welcome}>`;
  if (s.screen === "lost") return html`<${Welcome}><${Trouble} error=${s.lost} retry=${boot} /></${Welcome}>`;
  if (s.screen === "off") return html`<${Welcome}><h1>Not open yet</h1><p class="lead">Teacher accounts are not switched on yet. The game is ready to play.</p><div class="choices"><a class="btn main tall" href="/"><${Icon} n="play" />Go to the game</a></div></${Welcome}>`;
  if (s.screen === "signin" || !s.me) return html`<${SignIn} />`;
  const u = s.me.user;
  if (u.role === "student") return html`<${Child} />`;
  if (u.role !== "owner" && u.approval !== "approved") return html`<${Waiting} key=${u.id} />`;
  return html`<${Shell} key=${u.id} />`;
}

function Shell() {
  const s = useS(), [at, setAt] = useState(route()), [lost, setLost] = useState(null);
  const load = () => { setLost(null); return loadClasses().catch((e) => { if (S.me) setLost(e); }); };
  useEffect(() => {
    load();
    const turn = () => { const to = route(); set({ child: null, big: null }); setAt(to); scrollTo(0, 0); setTimeout(() => { const m = document.getElementById("main"); if (m && !document.querySelector("dialog[open]")) m.focus({ preventScroll: true }); }); };
    addEventListener("hashchange", turn);
    return () => removeEventListener("hashchange", turn);
  }, []);
  const mine = s.classes ? s.classes.classes.filter((c) => c.status === "active") : [], owner = s.me.user.role === "owner";
  const here = (yes) => (yes ? "page" : null);
  return html`<div class="shell"><a class="skip" href="#main" onClick=${(e) => { e.preventDefault(); document.getElementById("main").focus(); }}>Skip to the page</a>
    <nav class="rail" aria-label="Classes"><a class="brand" href="#/"><${Icon} n="flake" s="26" /><span>Snow Day <small>for teachers</small></span></a>
      <a class="rail-link" href="#/" aria-current=${here(at.page === "home")}><${Icon} n="home" />My classes</a>
      <div class="rail-list">${mine.map((c) => html`<a key=${c.id} class="rail-link sub" href=${"#/c/" + c.id} aria-current=${here(at.cid === c.id)}><span class="clip">${c.name}</span>${c.waiting > 0 && html`<b class="count" title="Waiting to join">${c.waiting}</b>`}</a>`)}</div>
      ${s.classes && s.classes.may_create && html`<a class="rail-link" href="#/new" aria-current=${here(at.page === "new")}><${Icon} n="plus" />New class</a>`}
      <span class="grow"></span>${owner && html`<a class="rail-link" href="owner/index.html"><${Icon} n="key" />Owner</a>`}
      <a class="rail-link" href="/" target="_blank" rel="noopener"><${Icon} n="play" />Open the game</a></nav>
    <div class="page"><header class="top"><a class="brand" href="#/" aria-label="My classes"><${Icon} n="flake" s="24" /><span>Snow Day</span></a>
        ${mine.length > 0 && html`<label class="jump"><span class="sr">Go to a class</span><select value=${at.cid || ""} onChange=${(e) => go(e.currentTarget.value ? "/c/" + e.currentTarget.value : "/")}>
          <option value="">My classes</option>${mine.map((c) => html`<option key=${c.id} value=${c.id}>${c.name}</option>`)}</select></label>`}
        <span class="grow"></span><${Button} kind="quiet" icon=${s.hide ? "eyeoff" : "eye"} aria-pressed=${String(s.hide)} cls=${s.hide ? "on" : ""} onClick=${() => (s.hide ? showNames() : hideNames())}><span class="lbl">${s.hide ? "Names hidden" : "Hide names"}</span></${Button}>
        <${Menu} key=${s.naps} label="Your account" icon="people" text=${html`<span class="lbl clip">${s.me.user.display_name}</span>`} items=${[
          owner && { label: "Owner", icon: "key", run: () => location.assign("owner/index.html") }, { label: "Open the game", icon: "play", run: () => open("/", "_blank", "noopener") }, { label: "Sign out", icon: "out", run: signOut }]} /></header>
      ${isSample && html`<p class="strip"><b>Sample</b> This is a made-up class with made-up names. Nothing here is saved.</p>`}
      ${!s.online && html`<p class="strip bad" role="alert"><${Icon} n="alert" />No connection. What you see may be old, and changes are not saved.</p>`}
      ${s.idle && html`<div class="strip" role="status"><${Icon} n="eyeoff" /><span>Names were covered because nobody used this page for 20 minutes.</span><${Button} onClick=${showNames}>Show names</${Button}></div>`}
      <main id="main" tabindex="-1"><${Safe} key=${at.page + (at.cid || "") + (at.page === "new" ? s.naps : s.hides)}>${lost && !s.classes ? html`<${Trouble} error=${lost} retry=${load} />` : !s.classes ? html`<${Loading} what="Getting your classes" />`
        : at.page === "new" ? html`<${NewClass} />` : at.page === "start" ? html`<${CodeReady} cid=${at.cid} />` : at.page === "class" ? html`<${ClassPage} key=${at.cid} cid=${at.cid} tab=${at.tab} />` : html`<${Home} />`}</${Safe}></main></div>
    ${s.big && html`<${ShowBig} key=${s.big} cid=${s.big} onClose=${() => set({ big: null })} />`}
  </div>`;
}

const Root = () => { const s = useS(); return html`<${Safe}><${App} />${s.asking && s.me && html`<${SignInAgain} />`}${!s.layers.length && html`<${Toasts} />`}</${Safe}>`; };
render(html`<${Root} />`, document.getElementById("app"));
// The page may come back from the browser's memory after "Back": ask again who is there.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
boot();
