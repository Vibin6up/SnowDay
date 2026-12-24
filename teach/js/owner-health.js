/* "Is Snow Day well?": the first card of the owner's page (finding B6). One line; the faults themselves, in plain words and with what to do, come with
   owner-health-more.js when the card is opened. Fetched after the waiting list, so it never holds that up. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, sayError, useS } from "./state.js";
import { Button, Icon, html, lazy, plural } from "./ui.js";
import { day, desk, keep, known } from "./owner-office.js";
import "./owner-api.js";

const More = lazy(() => import("./owner-health-more.js").then((m) => m.HealthMore));
export const clock = (ms) => (ms ? `${day(ms)}, ${new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : "never");


const badJobs = (h) => h.jobs.filter((j) => j.state !== "ok" && !(h.local && j.state === "never")).length;
const isGrave = (h) => h.accounts_mode === "off" || h.jobs.some((j) => !/^(ok|new|by_hand)$/.test(j.state) && !(h.local && j.state === "never")) || h.server_errors.some((e) => e.seen > 9);
/** As many as owner-health-more.js lists. */
const things = (h) => (h.accounts_mode === "off") + badJobs(h) + h.jobs.filter((j) => j.failed && j.failed.length).length + h.server_errors.length + h.crashes.length;

export function Health() {
  useS();
  const h = known("health"), [lost, setLost] = useState(null), [open, setOpen] = useState(false);
  const load = () => desk.health().then((health) => { setLost(null); keep({ health }); }, (e) => { if (S.me) setLost(e); });
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 120000); return () => clearInterval(t); }, []);
  if (lost && !h) return html`<section class="card health bad" role="alert"><div class="health-top"><${Icon} n="alert" s="28" /><div class="grow"><h2>We could not look</h2><p>${sayError(lost)} If the game does not open either, the site is down: ask your host.</p></div><${Button} icon="fresh" onClick=${load}>Look again</${Button}></div></section>`;
  if (!h) return html`<section class="card health"><p class="soft">Looking if Snow Day is well…</p></section>`;
  const n = things(h), grave = isGrave(h), copy = h.jobs.find((j) => j.job === "backup"), night = h.jobs.find((j) => j.job === "nightly"), odd = h.unlikely.length;
  const told = (j) => (j.at ? clock(j.at) : h.local ? "not on a developer's computer" : "never");
  return html`<section class=${"card health" + (grave ? " bad" : n ? " so" : "")} aria-label="Health"><div class="health-top"><${Icon} n=${n ? "alert" : "check"} s="28" />
      <div class="grow"><h2>${grave ? "Snow Day needs you" : n ? "Snow Day is running, with something to look at" : "Snow Day is well"}</h2>
        <p>The site answers. Last good backup: <b>${told(copy)}</b>. Last good night job: <b>${told(night)}</b>.${odd > 0 ? ` ${h.more_unlikely ? "More than " : ""}${plural(odd, "unlikely event")} in ${h.days} days.` : ""}</p></div>
      <${Button} aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>${open ? "Close" : n ? `Show ${plural(n, "thing")}` : "Details"}</${Button}></div>
    ${open && html`<div class="health-more">${lost && html`<p class="error" role="alert">This is from ${clock(h.as_of)}. We could not look again just now.</p>`}
      <${More} h=${h} load=${load} /></div>`}</section>`;
}
