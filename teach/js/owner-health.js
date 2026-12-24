/* "Is Snow Day well?": the first card of the owner's page (finding B6). One line when all is well; every fault in plain words, each with what to do.
   Fetched after the waiting list, so it never holds that up. The facts come from GET /owner/health. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, sayError, toast, useS } from "./state.js";
import { Button, Icon, html, plural } from "./ui.js";
import { copyText } from "./windows.js";
import { Command } from "./owner-parts.js";
import { ago, day, desk, here, keep, known } from "./owner-office.js";

const RUN = (job) => `php ~/snowday-app/bin/${job}.php`;
const clock = (ms) => (ms ? `${day(ms)}, ${new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : "never");

/** What failed on the server, by the call that failed. */
const PART = [[/^\S+ \/sync|\/me\/save|\/me\/live/, "saving a child's game"], [/roster|auth/, "signing in"], [/reports/, "a report"], [/^\S+ \/teacher/, "a teacher's page"], [/^\S+ \/owner/, "your own page"], [/^\S+ \/me/, "a child's class or settings"]];
const partOf = (route) => (PART.find(([re]) => re.test(route)) || [0, "a request"])[1];
const WHY = { unknown_place: "from a place the game does not have", once_taken: "a present that was taken already", not_a_prize: "a prize that does not exist", no_catch: "Santa's present without catching it", unpaid_visit: "a visit that does not pay", santa_limit: "too many of Santa's presents",
  santa_soon: "Santa's presents too close together", not_for_sale: "a thing that is not for sale", wrong_price: "a wrong price", locked_item: "a thing that was still locked", cannot_afford: "a thing they could not pay for", over_event_max: "more coins than one game can give", over_minute: "too many coins in a minute",
  over_day: "too many coins in a day", over_today: "too many coins in a day", late: "it arrived late", future: "the clock of that computer is ahead", clock: "the clock of that computer is wrong", unknown_skill: "a skill this server does not know" };
const KIND = { coins: "coins", purchase: "a purchase", collect: "a find", santa: "Santa", answer: "an answer", play: "a game" };

/** Everything that is not well: [title, what to do, a command or null, the raw line for the builder or null]. */
function faults(h) {
  const out = [], job = (name) => h.jobs.find((j) => j.job === name), night = job("nightly"), copy = job("backup"), quiet = (j) => h.local && j.state === "never";
  if (h.accounts_mode === "off") out.push(["Nobody can sign in: accounts are switched off", "Children play as guests. When the fault is mended, switch accounts on again:", "php ~/snowday-app/bin/flags.php accounts_mode optional"]);
  if (copy.state !== "ok" && !quiet(copy)) out.push([copy.at ? `No good backup since ${clock(copy.at)}` : "There has never been a good backup", "Make one now. Then look in the hosting panel, under Cron jobs, if the backup line is still there:", RUN("backup")]);
  if (night.state === "stopped") out.push(["The night job stopped itself", "It does not trust the server's clock, or a backup was being put back. Nothing was deleted. Read “Putting a backup back” in the runbook, and when the clock is right:", `${RUN("nightly")} --accept-clock-jump`]);
  else if (night.state !== "ok" && !quiet(night)) out.push([night.at ? `The night job has not finished well since ${clock(night.at)}` : "The night job has never run", "Run it now. Then look in the hosting panel, under Cron jobs, if its line is still there:", RUN("nightly")]);
  if (night.failed && night.failed.length) out.push([`A part of the night job failed: ${night.failed.join(", ")}`, "Run it once more. If it fails again, send the builder what it prints:", RUN("nightly")]);
  for (const e of h.server_errors) out.push([`The server failed at ${partOf(e.route)}, ${plural(e.seen, "time")}, last ${ago(e.last_at)}`, e.seen > 9 ? "That is a lot. If a lesson is held up, switch to guest play (Site settings, Accounts), and send this line to the builder." : "Once or twice is harmless. If it goes on, send this line to the builder.", null, `${e.route} ${e.error} ${e.at} x${e.seen}`]);
  for (const c of h.crashes) out.push([`The game made a mistake on ${c.browser || "a device"}, ${plural(c.seen, "time")}, last ${ago(c.last_at)}`, c.seen > 9 ? "Send this line to the builder." : "The child can load the page again; the game is saved. If the number grows, send this line to the builder.", null, `${c.build} | ${c.browser} | ${c.message} | x${c.seen}`]);
  return out;
}
const isGrave = (h) => h.accounts_mode === "off" || h.jobs.some((j) => j.state !== "ok" && !(h.local && j.state === "never")) || h.server_errors.some((e) => e.seen > 9);

export function Health() {
  useS();
  const h = known("health"), [lost, setLost] = useState(null), [open, setOpen] = useState(false);
  const load = () => desk.health().then((health) => { setLost(null); keep({ health }); }, (e) => { if (S.me) setLost(e); });
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 120000); return () => clearInterval(t); }, []);
  if (lost && !h) return html`<section class="card health bad" role="alert"><div class="health-top"><${Icon} n="alert" s="28" /><div class="grow"><h2>We could not look</h2><p>${sayError(lost)} If the game does not open either, the site is down: ask your host.</p></div><${Button} icon="fresh" onClick=${load}>Look again</${Button}></div></section>`;
  if (!h) return html`<section class="card health"><p class="soft">Looking if Snow Day is well…</p></section>`;
  const list = faults(h), grave = isGrave(h), copy = h.jobs.find((j) => j.job === "backup"), night = h.jobs.find((j) => j.job === "nightly"), odd = h.unlikely.length;
  const told = (j) => (j.at ? clock(j.at) : h.local ? "not on a developer's computer" : "never");
  return html`<section class=${"card health" + (grave ? " bad" : list.length ? " so" : "")} aria-label="Health"><div class="health-top"><${Icon} n=${list.length ? "alert" : "check"} s="28" />
      <div class="grow"><h2>${grave ? "Snow Day needs you" : list.length ? "Snow Day is running, with something to look at" : "Snow Day is well"}</h2>
        <p>The site answers. Last good backup: <b>${told(copy)}</b>. Last good night job: <b>${told(night)}</b>.${odd > 0 ? ` ${h.more_unlikely ? "More than " : ""}${plural(odd, "unlikely event")} in ${h.days} days.` : ""}</p></div>
      <${Button} aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>${open ? "Close" : list.length ? `Show ${plural(list.length, "thing")}` : "Details"}</${Button}></div>
    ${open && html`<div class="health-more">${lost && html`<p class="error" role="alert">This is from ${clock(h.as_of)}. We could not look again just now.</p>`}
      ${list.length ? html`<ul class="faults">${list.map(([title, act, command, raw]) => html`<li key=${title}><b>${title}</b><p>${act}</p>${command && html`<${Command} text=${command} />`}${raw && html`<div class="command"><code>${raw}</code><${Button} icon="copy" aria-label="Copy the line for the builder" onClick=${() => copyText(raw, "Copied.", toast)}>Copy</${Button}></div>`}</li>`)}</ul>${h.more_crashes && html`<p class="hint">There are more mistakes of the game. These are the newest.</p>`}`
        : html`<p>No faults in the last ${h.days} days.</p>`}
      <h3>Unlikely events</h3><p class="hint">A game reported something that cannot be, such as too many coins: a fault of ours, or a child who tricks it. During the pilot it counts all the same, and coins start over afterwards. So there is nothing to do; more than ten from one child is worth a word with the teacher.</p>
      ${odd ? html`<ul class="unlikely">${h.unlikely.map((x, i) => html`<li key=${i}><b class="any">${x.student.display_name}</b>${x.student.class ? ` in ${x.student.class}` : ""}: ${x.amount ? `${plural(Math.abs(x.amount), "coin")}, ` : `${KIND[x.kind] || x.kind}, `}${x.reasons.map((r) => WHY[r] || r).filter((r, k, a) => a.indexOf(r) === k).join("; ")} <span class="soft">${ago(x.at)}${x.counted ? "" : ", refused"}</span></li>`)}</ul>${h.more_unlikely && html`<p class="hint">These are the newest.</p>`}` : html`<p>None in the last ${h.days} days.</p>`}
      <p class="small">Something else is wrong during a lesson? <a href=${here("site")}>Site settings, “Accounts”</a> has the line for guest play. <button type="button" class="link" onClick=${load}>Look again now</button></p></div>`}</section>`;
}
