/* The frame of the owner's page. */
import { useEffect, useState } from "./vendor/hooks.js";
import { hideNames, signOut, usePoll, useS } from "./state.js";
import { Button, Icon, Menu, Safe, html, lazy, withLooks } from "./ui.js";
import { here, known, loadPending } from "./owner-office.js";

// path: [icon, name, short name, screen].
const part = (load, name) => lazy(() => load().then((m) => m[name]));
const PAGES = {
  "": ["home", "Needs you", "Needs you", part(() => import("./owner-home.js"), "Home")],
  codes: ["key", "Teacher codes", "Codes", part(() => import("./owner-codes.js"), "Codes")],
  people: ["people", "People", "People", part(() => withLooks(import("./owner-people.js")), "People")],
  school: ["door", "School emails", "School", part(() => withLooks(import("./owner-school.js")), "School")],
  site: ["sliders", "Site settings", "Site", part(() => withLooks(import("./owner-site.js")), "Site")]
};
const more = () => import("./owner-again.js"), Again = part(more, "Again"), Cover = part(more, "Cover");
const where = () => { const [page, sub] = location.hash.replace(/^#\/?/, "").split("/"); return PAGES[page] ? { page, sub: sub || "" } : { page: "", sub: "" }; };

export function Shell() {
  const s = useS(), [at, setAt] = useState(where()), Screen = PAGES[at.page][3], waiting = known("pending") ? known("pending").pending.length : 0;
  useEffect(() => {
    const turn = () => { setAt(where()); scrollTo(0, 0); setTimeout(() => { const m = document.getElementById("main"); if (m && !document.querySelector("dialog[open]")) m.focus({ preventScroll: true }); }); };
    addEventListener("hashchange", turn);
    if (at.page) loadPending().catch(() => {});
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
