/* The frame of the owner's page: the menu, the "Private page" mark, the cover, and "Please sign in again". */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, hideNames, set, showNames, signOut, usePoll, useS } from "./state.js";
import { Button, Dialog, Icon, Menu, Safe, html, lazy, withLooks } from "./ui.js";
import { SignInBox } from "./signin.js";
import { doing, here, known, loadPending, openDesk } from "./owner-office.js";

openDesk();
// path: [icon, name, short name, screen]
const PAGES = {
  "": ["home", "Needs you", "Needs you", lazy(() => import("./owner-home.js").then((m) => m.Home))],
  codes: ["key", "Teacher codes", "Codes", lazy(() => import("./owner-codes.js").then((m) => m.Codes))],
  people: ["people", "People", "People", lazy(() => withLooks(import("./owner-people.js")).then((m) => m.People))],
  school: ["door", "School rules", "School", lazy(() => withLooks(import("./owner-school.js")).then((m) => m.School))],
  site: ["sliders", "Site settings", "Site", lazy(() => withLooks(import("./owner-site.js")).then((m) => m.Site))]
};
const where = () => { const [page, sub] = location.hash.replace(/^#\/?/, "").split("/"); return PAGES[page] ? { page, sub: sub || "" } : { page: "", sub: "" }; };

export function Shell() {
  const s = useS(), [at, setAt] = useState(where()), Screen = PAGES[at.page][3], waiting = known("pending") ? known("pending").pending.length : 0;
  useEffect(() => {
    const turn = () => { setAt(where()); scrollTo(0, 0); setTimeout(() => { const m = document.getElementById("main"); if (m && !document.querySelector("dialog[open]")) m.focus({ preventScroll: true }); }); };
    addEventListener("hashchange", turn);
    if (at.page) loadPending().catch(() => {});           // the number in the menu; "Needs you" asks by itself
    return () => removeEventListener("hashchange", turn);
  }, []);
  usePoll(() => loadPending().catch(() => {}), 30000);
  const links = (cls, short) => Object.entries(PAGES).map(([to, p]) => html`<a key=${to} class=${cls} href=${here(to)} aria-current=${at.page === to ? "page" : null}><${Icon} n=${p[0]} /><span>${p[short ? 2 : 1]}</span>
    ${to === "" && waiting > 0 && html`<b class="count">${waiting}<span class="sr"> waiting</span></b>`}</a>`);
  return html`<div class="shell owner"><a class="skip" href="#main" onClick=${(e) => { e.preventDefault(); document.getElementById("main").focus(); }}>Skip to the page</a>
    <nav class="rail" aria-label="Owner"><a class="brand" href=${here("")}><${Icon} n="flake" s="26" /><span>Snow Day <small>owner's page</small></span></a>${links("rail-link")}
      <span class="grow"></span><a class="rail-link" href="./#/"><${Icon} n="swap" />My classes</a></nav>
    <div class="page"><header class="top"><p class="private-page"><${Icon} n="lock" s="16" /><b>Private page</b><span class="lbl">Do not show it on the board.</span></p><span class="grow"></span>
        <${Button} kind="quiet" icon="eyeoff" aria-label="Cover the page" onClick=${() => hideNames()}><span class="lbl">Cover the page</span></${Button}>
        <${Menu} key=${s.hides} label="Your account" icon="people" text=${html`<span class="lbl clip">${s.me.user.display_name}</span>`} items=${[{ label: "My classes", icon: "swap", run: () => location.assign("./#/") }, { label: "Sign out", icon: "out", run: signOut }]} /></header>
      <nav class="owner-tabs" aria-label="Owner pages">${links("", true)}</nav>
      ${!s.online && html`<p class="strip bad" role="alert"><${Icon} n="alert" />No connection. What you see may be old, and changes are not saved.</p>`}
      <main id="main" tabindex="-1">${s.hide ? html`<${Cover} />` : html`<${Safe} key=${at.page}><${Screen} sub=${at.sub} /></${Safe}>`}</main></div>${s.asking && html`<${Again} />`}</div>`;
}

/** Nothing of the page is in the document while it is covered: the screens are gone, not hidden. */
const Cover = () => html`<section class="card empty covered"><${Icon} n="eyeoff" s="56" /><h1>This page is covered</h1>
  <p>${S.idle ? "Nobody used it for 20 minutes." : "It shows people's names and email addresses."} Make sure it is not on the board before you open it.</p><${Button} kind="main" cls="tall" onClick=${showNames}>Show the page</${Button}></section>`;

/** Changes need a Google sign-in from the last 10 minutes. The waiting change goes out once afterwards (backend.js), and never for somebody else. */
function Again() {
  const s = useS(), fresh = s.asking.why === "sign_in_again", what = s.hide ? [] : [...doing];
  const stop = () => { const a = S.asking; set({ asking: null }); a.done(false); };
  return html`<${Dialog} title=${fresh ? "Please sign in again to confirm it's you" : "Please sign in again"} stay kind="cover" onClose=${stop}>
    <p>${fresh ? "Changes need a sign-in from the last 10 minutes. This keeps your page safe if somebody finds it open." : "You were signed out because the page was not used for a while."} Sign in as <b>${s.me.user.display_name}</b> to go on.</p>
    ${what.length > 0 && html`<p class="note">Then we finish this for you: <b>${what.join(", ")}</b></p>`}
    <${SignInBox} onRole=${signOut} tester="seed-owner" mayStay=${false} />
    <p class="small">${fresh ? html`<button type="button" class="link" onClick=${stop}>Cancel, change nothing</button>` : html`<button type="button" class="link" onClick=${signOut}>Stop here and sign out</button>`}</p></${Dialog}>`;
}
