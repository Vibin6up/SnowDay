/* "Site settings": the switches of the whole site in plain words. What the server lets this page change has a control, with the
   limits the server gives. */
import { useState } from "./vendor/hooks.js";
import { sayError } from "./state.js";
import { Button, html, lazy, plural } from "./ui.js";
import { Dialog, Field } from "./windows.js";
import { act, here, said } from "./owner-office.js";
import { Choose, Command, Part, Sends, flagCommand, useLoad } from "./owner-parts.js";
import { flags, setFlag } from "./owner-contract.js";

const ParentsSwitch = lazy(() => import("./owner-parents.js").then((m) => m.ParentsSwitch));
const onOff = (v) => (v ? "On" : "Off"), oneOf = (words) => (v) => words[v] || String(v);
const speed = (v) => (v === 1 ? "Normal" : `${v} times normal`);
// name: [title, what it means, its value in words]
const GROUPS = [
  ["Who gets in", [
    ["accounts_mode", "Accounts", "Optional: people can sign in or play as a guest. Required: everybody signs in.", oneOf({ off: "Off", optional: "Optional", required: "Required" })],
    ["student_signup", "New students", "Which schools can make new student accounts.", oneOf({ pilot: "Only my school", open: "Every school" })],
    ["parent_approval", "Parents can be approved", "On: you can approve parents. An approved parent can look around and try the game. They cannot make a class, unless you open that on their row under People.", onOff],
    ["guest_play", "Guest play", "People can play without signing in. Their game stays on that one computer.", onOff],
    ["allow_classless_students", "Playing without a class", "A student can play before they have a class code.", onOff],
    ["picture_login", "Picture login", "Children without a Google account sign in with a class code and pictures.", onOff]]],
  ["Learning and coins", [
    ["answers_upload", "Answers go to the server", "While this is off, every report stays empty: “No answers yet”. On: what children answer goes to the server, and their teacher sees it in Reports.", onOff],
    ["wallet_authority", "Who counts the coins", "The server count is the strict one: it stops made-up coins.", oneOf({ device: "Each computer", shadow: "Both, to compare", server: "The server" })],
    ["ledger_enforce", "Refuse unlikely coins", "What happens when a game reports more coins than it can give.", onOff],
    ["earn_rate", "Earning speed", "How fast students earn coins in the games.", speed],
    ["teacher_gift_week", "Gifts from teachers", "The most coins a teacher can give one student in a week.", (v) => (v ? `${v} coins` : "Off")],
    ["student_coin_gift", "Coins a child can share with each classmate each week", "They come from the child's own coins. 0 switches it off.", (v) => (v ? plural(v, "coin") : "Off")],
    ["student_item_gifts_week", "Small items a child can give each week", "The child buys them in the shop for a friend. 0 switches it off.", (v) => (v ? plural(v, "item") : "Off")]]],
  ["Playing together", [
    ["neighborhoods", "Neighborhoods", "Classmates have houses on the same streets.", oneOf({ off: "Off", saved: "Houses only", live: "Live, together" })],
    ["mp_snowball", "Snowball fights together", "Classmates play the snowball game against each other.", onOff]]],
  ["The whole site", [["maintenance", "Closed for repairs", "On: nobody can play or sign in.", onOff]]]
];

/** The values of a switch this page does not change: [value, what it does then]. The command for each is shown, to copy (finding B6). */
const BY_HAND = {
  accounts_mode: [["off", "Guest play for everybody: nobody can sign in, nothing is deleted. For a bad morning."], ["optional", "The pilot's setting: sign in, or play as a guest."], ["required", "Nobody plays without signing in."]],
  guest_play: [["on", "People can play without signing in."], ["off", "The first page has no “New player” any more."]],
  allow_classless_students: [["on", "A new student may play before typing a class code."], ["off", "A new student needs a class code first."]],
  picture_login: [["on", "Picture cards work in classes that use them."], ["off", "All picture cards stop working until it is on again."]],
  wallet_authority: [["device", "The pilot's setting: coins are counted on each computer."], ["shadow", "Counted twice, to compare."], ["server", "Only the server's count is good. Not before the coin check is finished."]],
  ledger_enforce: [["off", "The pilot's setting: an unlikely coin event counts, and you see it in the Health card."], ["on", "Unlikely coin events are refused. Not during the pilot."]],
  neighborhoods: [["off", "The pilot's setting."], ["saved", "Not part of the pilot."]],
  mp_snowball: [["off", "The pilot's setting."], ["on", "Not part of the pilot."]],
  maintenance: [["off", "Snow Day is open."], ["on", "Snow Day is shut for everybody, with a kind message."]]
};
const raw = (v) => (v === true ? "on" : v === false ? "off" : String(v));
const ByHand = ({ name, value, word }) => (BY_HAND[name] ? html`<details class="by-hand"><summary>How to change it</summary><p class="hint">Copy a line into the server's command window (SSH) and press Enter. It counts at once, for everybody.</p>
  ${BY_HAND[name].filter(([v]) => v !== raw(value)).map(([v, what]) => html`<div key=${v}><p><b>${word(v === "on" ? true : v === "off" && typeof value === "boolean" ? false : v)}:</b> ${what}</p><${Command} text=${flagCommand(name, v)} /></div>`)}</details>` : null);

export function Site() {
  const of = useLoad(flags), [edit, setEdit] = useState(null), put = (f) => of.put({ ...of.data, ...f });
  const change = (row, f) => (row[0] === "student_signup" ? html`<a class="btn" href=${here("school")}>Change</a>` : f.can && (typeof f.value === "boolean" || typeof f.value === "number") ? html`<${Button} aria-label=${`Change: ${row[1]}`} onClick=${() => setEdit(row)}>Change</${Button}>` : null);
  return html`<div class="head"><div><h1>Site settings</h1><p>How Snow Day works for every class.</p></div></div>
    <${Part} of=${of} what="Getting the settings">${(all) => GROUPS.map(([title, rows]) => html`<section class="card site" key=${title}><h2>${title}</h2>${rows.map((row) => { const [name, label, about, word] = row, f = all[name] || {}, v = f.value, button = change(row, f); return html`<div class="set-row" key=${name}>
      <div class="set-text"><p class="set-name">${label}</p><p class="hint">${about}</p>${!button && v !== undefined && html`<${ByHand} name=${name} value=${v} word=${(x) => word(x, f)} />`}</div>
      <div class="set-do">${v === undefined ? html`<span class="soft">Not available yet</span>` : html`<b class=${"value" + (v === true ? " good" : "")}>${word(v, f)}</b>`}${button}</div></div>`; })}</section>`)}</${Part}>
    ${edit && (edit[0] === "parent_approval" ? html`<${ParentsSwitch} onClose=${() => setEdit(null)} onDone=${put} />` : html`<${Change} row=${edit} flag=${of.data[edit[0]]} onClose=${() => setEdit(null)} onDone=${put} />`)}`;
}

function Change({ row: [name, label, about, word], flag, onClose, onDone }) {
  const [text, setText] = useState(String(flag.value)), [error, setError] = useState(""), { min, max } = flag;
  const send = async (value) => onDone(await act(`Change: ${label}`, () => setFlag(name, flag, value)));
  const save = async () => {
    const value = typeof flag.value === "boolean" ? !flag.value : Number(text.trim().replace(",", ".")), old = flag.value;
    if (typeof value === "number" && (!text.trim() || !(value >= min && value <= max))) { setError(`Type a number from ${min} to ${max}.`); return; }
    try { await send(value); onClose(); said(`${label}: ${word(value, flag)}.`, () => send(old)); }
    catch (e) { setError(e.code === "sign_in_again" ? "You did not sign in again, so nothing was changed." : (e.fields && e.fields[name]) || sayError(e)); }
  };
  return html`<${Dialog} title=${label} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" id="save-flag" onClick=${save}>${typeof flag.value === "boolean" ? (flag.value ? "Switch it off" : "Switch it on") : "Save"}</${Button}>`}>
    <p>${about} This counts for every class.</p>${name === "answers_upload" && flag.value === true && html`<p class="note warm">Teachers get no new numbers while it is off.</p>`}${typeof flag.value === "number" && flag.step === 1 && max - min <= 20 ? html`<${Choose} cls="short" label="How many" options=${Array.from({ length: max - min + 1 }, (_, i) => [String(min + i), min + i ? String(min + i) : "0 (off)"])} value=${text} onPick=${setText} />${error && html`<p class="error" role="alert">${error}</p>`}` : typeof flag.value === "number" ? html`<form onSubmit=${(e) => { e.preventDefault(); document.getElementById("save-flag").click(); }}><${Field} cls="short" label=${`From ${min} to ${max}`} hint=${flag.step && flag.step !== 1 ? `In steps of ${flag.step}. 1 is normal.` : ""} value=${text} error=${error} onInput=${setText} inputmode="decimal" maxlength="6" autocomplete="off" data-first="1" /><${Sends} /></form>` : error && html`<p class="error" role="alert">${error}</p>`}</${Dialog}>`;
}
