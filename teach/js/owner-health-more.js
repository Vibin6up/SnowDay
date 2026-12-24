/* The inside of the Health card: every fault in plain words, each with what to do, and the unlikely events. Fetched when the owner opens the card. */
import { useState } from "./vendor/hooks.js";
import { toast } from "./state.js";
import { Button, html, plural } from "./ui.js";
import { copyText } from "./windows.js";
import { Command } from "./owner-parts.js";
import { ago, here } from "./owner-office.js";
import { clock } from "./owner-health.js";

const RUN = (job) => `php ~/snowday-app/bin/${job}.php`;
/** What failed on the server, by the call that failed. */
const PART = [[/^\S+ \/sync|\/me\/save|\/me\/live/, "saving a child's game"], [/roster|auth/, "signing in"], [/reports/, "a report"], [/^\S+ \/teacher/, "a teacher's page"], [/^\S+ \/owner/, "your own page"], [/^\S+ \/me/, "a child's class or settings"]];
const partOf = (route) => (PART.find(([re]) => re.test(route)) || [0, "a request"])[1];
const WHY = { unknown_place: "from a place the game does not have", once_taken: "a present that was taken already", not_a_prize: "a prize that does not exist", no_catch: "Santa's present without catching it", unpaid_visit: "a visit that does not pay", santa_limit: "too many of Santa's presents",
  santa_soon: "Santa's presents too close together", not_for_sale: "a thing that is not for sale", wrong_price: "a wrong price", locked_item: "a thing that was still locked", cannot_afford: "a thing they could not pay for", over_event_max: "more coins than one game can give", over_minute: "too many coins in a minute",
  over_day: "too many coins in a day", over_today: "too many coins in a day", late: "it arrived late", future: "the clock of that computer is ahead", clock: "the clock of that computer is wrong", unknown_skill: "a skill this server does not know" };
const KIND = { coins: "coins", purchase: "a purchase", collect: "a find", santa: "Santa", answer: "an answer", play: "a game" };

/** Everything that is not well: [title, what to do, a command or null, the raw line for the builder or null, a warning about that line]. */
function faults(h) {
  const out = [], job = (name) => h.jobs.find((j) => j.job === name), night = job("nightly"), copy = job("backup"), quiet = (j) => h.local && j.state === "never";
  if (h.accounts_mode === "off") out.push(["Nobody can sign in: accounts are switched off", "Children play as guests. When the fault is mended, switch accounts on again:", "php ~/snowday-app/bin/flags.php accounts_mode optional"]);
  // "new" and "by_hand" are fine on the first day; the runbook has the same words ("Every night: two jobs").
  const table = "Look tomorrow morning. If it says so again, its line in the hosting panel, under Cron jobs, is wrong.";
  for (const [j, name] of [[copy, "backup"], [night, "night job"]]) if (j.state === "by_hand") out.push([`The last ${name} ran because somebody typed it, not by itself`, table]); else if (j.state === "new") out.push([`The ${name} has not run yet: the site is new`, table, RUN(j.job)]);
  if (copy.state === "stopped") out.push(["No backups are made: a change of the database broke off half way", "Read part 4 of docs/RELEASE.md, and tell the builder."]);
  else if (/^(late|never)$/.test(copy.state) && !quiet(copy)) out.push([copy.at ? `No good backup since ${clock(copy.at)}` : "There has never been a good backup", "Make one now. Then look in the hosting panel, under Cron jobs, if the backup line is still there:", RUN("backup")]);
  if (night.state === "stopped") out.push(["The night job stopped itself", "It does not trust the server's clock, or a backup was being put back. Nothing was deleted. Read “Putting a backup back” in the runbook, and when the clock is right:", `${RUN("nightly")} --accept-clock-jump`]);
  else if (night.state === "sweep_due") out.push(["You went back to an older version, and it was not looked yet if it leaves something of deleted children", "The next night does it. To do it now, type this in the folder of an upload:", "sh switch.sh links"]);
  else if (/^(late|never)$/.test(night.state) && !quiet(night)) out.push([night.at ? `The night job has not finished well since ${clock(night.at)}` : "The night job has never run", "Run it now. Then look in the hosting panel, under Cron jobs, if its line is still there:", RUN("nightly")]);
  if (night.failed && night.failed.length) out.push([`A part of the night job failed: ${night.failed.join(", ")}`, "Run it once more. If it fails again, send the builder what it prints:", RUN("nightly")]);
  for (const e of h.server_errors) out.push([`The server failed at ${partOf(e.route)}, ${plural(e.seen, "time")}, last ${ago(e.last_at)}`, e.seen > 9 ? "That is a lot. If a lesson is held up, switch to guest play (Site settings, Accounts), and send this line to the builder." : "Once or twice is harmless. If it goes on, send this line to the builder.", null, `${e.route} ${e.error} ${e.at} x${e.seen}`]);
  for (const c of h.crashes) out.push([`The game made a mistake on ${c.browser || "a device"}, ${plural(c.seen, "time")}, last ${ago(c.last_at)}`, c.seen > 9 ? "Send this line to the builder." : "The child can load the page again; the game is saved. If the number grows, send this line to the builder.", null, `${c.build} | ${c.browser} | ${c.message} | x${c.seen}`, "Sent by a browser, not checked: anybody could have written it. Never call a number or open an address in it."]);
  return out;
}

/** Names stay off a screen that somebody else may see, until they are asked for. */
function Odd({ x }) {
  const [open, setOpen] = useState(false), at = x.student.class ? ` in ${x.student.class}` : "";
  return html`<li>${open ? html`<b class="any">${x.student.display_name}</b>${at}` : html`<button type="button" class="link" aria-label=${`Show who: a child${at}`} onClick=${() => setOpen(true)}>A child${at}</button>`}: ${x.amount ? `${plural(Math.abs(x.amount), "coin")}, ` : `${KIND[x.kind] || x.kind}, `}${x.reasons.map((r) => WHY[r] || r).filter((r, k, a) => a.indexOf(r) === k).join("; ")} <span class="soft">${ago(x.at)}${x.counted ? "" : ", refused"}</span></li>`;
}

export function HealthMore({ h, load }) {
  const list = faults(h), odd = h.unlikely.length;
  return html`${list.length ? html`<ul class="faults">${list.map(([title, act, command, raw, care]) => html`<li key=${title}><b>${title}</b><p>${act}</p>${care && html`<p class="hint">${care}</p>`}${command && html`<${Command} text=${command} />`}${raw && html`<div class="command"><code>${raw}</code><${Button} icon="copy" aria-label="Copy the line for the builder" onClick=${() => copyText(raw, "Copied.", toast)}>Copy</${Button}></div>`}</li>`)}</ul>${h.more_crashes && html`<p class="hint">There are more mistakes of the game. These are the newest.</p>`}`
        : html`<p>No faults in the last ${h.days} days.</p>`}
      <h3>Unlikely events</h3><p class="hint">A game reported something that cannot be, such as too many coins: a fault of ours, or a child who tricks it. During the pilot it counts all the same, and coins start over afterwards. So there is nothing to do; more than ten from one child is worth a word with the teacher.</p>
      ${odd ? html`<ul class="unlikely">${h.unlikely.map((x, i) => html`<${Odd} key=${i} x=${x} />`)}</ul>${h.more_unlikely && html`<p class="hint">These are the newest.</p>`}` : html`<p>None in the last ${h.days} days.</p>`}
      <p class="small">Something else is wrong during a lesson? <a href=${here("site")}>Site settings, “Accounts”</a> has the line for guest play. <button type="button" class="link" onClick=${load}>Look again now</button></p>`;
}
