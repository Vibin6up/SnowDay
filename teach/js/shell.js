/* The frame around the classes: the rail, the top bar, and which class page is open. Fetched once somebody is signed in. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, go, hideNames, loadClasses, set, showNames, signOut, useS } from "./state.js";
import { isSample } from "./backend.js";
import { Button, Icon, Loading, Menu, Safe, Trouble, forWhom, html, lazy, withLooks } from "./ui.js";

const Home = lazy(() => import("./classes.js").then((m) => m.Home));
const NewClass = lazy(() => withLooks(import("./start.js")).then((m) => m.NewClass));
const CodeReady = lazy(() => withLooks(import("./start.js")).then((m) => m.CodeReady));
const ShowBig = lazy(() => withLooks(import("./big.js")).then((m) => m.ShowBig));
const Tour = lazy(() => import("../tour/home.js").then((m) => m.Tour));
const Help = lazy(() => withLooks(import("./help.js")).then((m) => m.Help));
const ChildDay = lazy(() => withLooks(import("./family.js")).then((m) => m.ChildDay)), FamilyStart = lazy(() => import("./family.js").then((m) => m.FamilyStart));
const ClassPage = lazy(() => import("./classpage.js").then((m) => m.ClassPage));

// ---------- addresses: #/ , #/new , #/c/<class id>[/start|/settings|/setup|/reports|/street] ----------
function route() {
  const [a, b, c] = location.hash.replace(/^#\/?/, "").split("/");
  if (a === "c" && b && c === "start") return { page: "start", cid: b };
  return a === "c" && b ? { page: "class", cid: b, tab: /^(settings|setup|reports|street)$/.test(c) ? c : "students" } : { page: a === "new" ? "new" : "home" };
}
const where = () => (/^#\/(tour|help)$/.test(location.hash) ? { page: location.hash.slice(2) } : route());
export function Shell() {
  const s = useS(), [at, setAt] = useState(where()), [lost, setLost] = useState(null);
  const load = () => { setLost(null); return loadClasses().catch((e) => { if (S.me) setLost(e); }); };
  useEffect(() => {
    load();
    const turn = () => { const to = where(); set({ child: null, big: null }); setAt(to); scrollTo(0, 0); setTimeout(() => { const m = document.getElementById("main"); if (m && !document.querySelector("dialog[open]")) m.focus({ preventScroll: true }); }); };
    addEventListener("hashchange", turn);
    return () => removeEventListener("hashchange", turn);
  }, []);
  const mine = s.classes ? s.classes.classes.filter((c) => c.status === "active") : [], owner = s.me.user.role === "owner", parent = s.me.user.role === "parent", looks = parent && !!s.classes && !s.classes.may_create;      // looks and tries (D115): no class of their own
  const about = looks ? "What your child does" : "Tour";
  useEffect(() => { document.title = `Snow Day ${forWhom()}`; }, []);
  const here = (yes) => (yes ? "page" : null);
  return html`<div class="shell"><a class="skip" href="#main" onClick=${(e) => { e.preventDefault(); document.getElementById("main").focus(); }}>Skip to the page</a>
    <nav class="rail" aria-label="Classes"><a class="brand" href="#/"><${Icon} n="flake" s="26" /><span>Snow Day <small>${forWhom()}</small></span></a>
      <a class="rail-link" href="#/" aria-current=${here(at.page === "home")}><${Icon} n="home" />${looks ? "Start" : "My classes"}</a>
      <div class="rail-list" data-tour="class-list">${mine.map((c) => html`<a key=${c.id} class="rail-link sub" href=${"#/c/" + c.id} aria-current=${here(at.cid === c.id)}><span class="clip">${c.name}</span>${c.waiting > 0 && html`<b class="count" title="Waiting to join">${c.waiting}</b>`}</a>`)}</div>
      ${s.classes && s.classes.may_create && html`<a class="rail-link" href="#/new" aria-current=${here(at.page === "new")}><${Icon} n="plus" />New class</a>`}
      <span class="grow"></span><a class="rail-link" href="#/tour" aria-current=${here(at.page === "tour")}><${Icon} n="info" />${about}</a><a class="rail-link" href="#/help" aria-current=${here(at.page === "help")}><${Icon} n="alert" />Help</a>${owner && html`<a class="rail-link" href="owner/index.html"><${Icon} n="key" />Owner</a>`}
      <a class="rail-link" href="/" target="_blank" rel="noopener"><${Icon} n="play" />Open the game</a></nav>
    <div class="page"><header class="top"><a class="brand" href="#/" aria-label="My classes"><${Icon} n="flake" s="24" /><span>Snow Day</span></a>
        ${mine.length > 0 && html`<label class="jump" data-tour="class-list"><span class="sr">Go to a class</span><select value=${at.cid || ""} onChange=${(e) => go(e.currentTarget.value ? "/c/" + e.currentTarget.value : "/")}>
          <option value="">My classes</option>${mine.map((c) => html`<option key=${c.id} value=${c.id}>${c.name}</option>`)}</select></label>`}
        <span class="grow"></span>${!looks && html`<${Button} kind="quiet" data-tour="hide-names" icon=${s.hide ? "eye" : "eyeoff"} cls=${s.hide ? "on" : ""} onClick=${() => (s.hide ? showNames() : hideNames())}><span class="lbl">${s.hide ? "Show names" : "Hide names"}</span></${Button}>`}
        <span data-tour="account"><${Menu} key=${s.naps} label="Your account" icon="people" text=${html`<span class="lbl clip">${s.me.user.display_name}</span>`} items=${[
          owner && { label: "Owner", icon: "key", run: () => location.assign("owner/index.html") }, { label: "Open the game", icon: "play", run: () => open("/", "_blank", "noopener") }, { label: about, icon: "info", run: () => go("/tour") }, { label: "Help", icon: "alert", run: () => go("/help") }, { label: "Privacy", icon: "lock", run: () => open("/legal/privacy.html", "_blank", "noopener") }, { label: "Sign out", icon: "out", run: signOut }]} /></span></header>
      ${isSample && html`<p class="strip"><b>Sample</b> This is a made-up class with made-up names. Nothing here is saved.</p>`}
      ${!s.online && html`<p class="strip bad" role="alert"><${Icon} n="alert" />No connection. What you see may be old, and changes are not saved.</p>`}
      ${s.idle && html`<div class="strip" role="status"><${Icon} n="eyeoff" /><span>Names were covered because nobody used this page for 20 minutes.</span><${Button} onClick=${showNames}>Show names</${Button}></div>`}
      <main id="main" tabindex="-1"><${Safe} key=${at.page + (at.cid || "") + (at.page === "new" ? s.naps : s.hides)}>${lost && !s.classes ? html`<${Trouble} error=${lost} retry=${load} />` : !s.classes ? html`<${Loading} what="Getting your classes" />`
        : at.page === "help" ? html`<${Help} inside />` : looks && at.page === "tour" ? html`<${ChildDay} inside />` : looks && at.page === "new" ? html`<${FamilyStart} />` : at.page === "new" ? html`<${NewClass} />` : at.page === "tour" ? html`<${Tour} />` : at.page === "start" ? html`<${CodeReady} cid=${at.cid} />` : at.page === "class" ? html`<${ClassPage} key=${at.cid} cid=${at.cid} tab=${at.tab} />` : html`<${Home} />`}</${Safe}></main></div>
    ${s.big && html`<${ShowBig} key=${s.big} cid=${s.big} onClose=${() => set({ big: null })} />`}
  </div>`;
}
