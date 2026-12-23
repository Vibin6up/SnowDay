/* "Site settings": the switches of the whole site in plain words. Most can only be turned on the server, with the script flags.php. */
import { S, api } from "./state.js";
import { Icon, html } from "./ui.js";
import { Part, desk, here, useLoad } from "./owner-office.js";

const onOff = (v) => (v ? "On" : "Off");
// flag: [name, what it means, words for its value, an example for the script]
const GROUPS = [
  ["Who gets in", [
    ["accounts_mode", "Accounts", "Optional: people can sign in or play as a guest. Required: everybody signs in.", (v) => ({ off: "Off", optional: "Optional", required: "Required" })[v] || v, "optional"],
    ["student_signup", "New students", "Which schools can make new student accounts.", (v) => (v === "pilot" ? "Only my school" : "Every school"), null],
    ["parent_approval", "Parents can be approved", "On: you can approve parents. An approved parent can make a class for their own children, for example a homeschool class.", onOff, "on"],
    ["guest_play", "Guest play", "People can play without signing in. Their game stays on that one computer.", onOff, "off"],
    ["allow_classless_students", "Playing without a class", "A student can play before they have a class code.", onOff, "off"],
    ["picture_login", "Picture login", "Children without a Google account sign in with a class code and pictures.", onOff, "on"]]],
  ["Learning and coins", [
    ["answers_upload", "Answers go to the server", "Needed for reports. Off: answers stay on each student's computer.", onOff, "on"],
    ["wallet_authority", "Who counts the coins", "The server count is the strict one: it stops made-up coins.", (v) => ({ device: "Each computer", shadow: "Both, to compare", server: "The server" })[v] || v, "server"],
    ["earn_rate", "Earning speed", "How fast students earn coins. 100% is the normal speed.", (v) => `${v}%`, "100"],
    ["teacher_gift_week", "Gifts from teachers", "The most coins a teacher can give one student in a week. 200 at most.", (v) => `${v} coins`, "200"],
    ["student_gift_week", "Gifts between students", "How many gifts a student can send in a week. 3 at most.", (v) => `${v} a week`, "3"]]],
  ["Playing together", [
    ["neighborhoods", "Neighborhoods", "Classmates have houses on the same streets.", (v) => ({ off: "Off", saved: "Houses only", live: "Live, together" })[v] || v, "saved"],
    ["mp_snowball", "Snowball fights together", "Classmates play the snowball game against each other.", onOff, "on"]]]
];

async function load() {
  const boot = await api.bootstrap(), flags = await desk.flags();
  const values = { ...boot.flags, accounts_mode: boot.accounts_mode, guest_play: boot.guest_play, picture_login: boot.picture_login, ...flags };
  // The numbers come only with the settings of a class the owner is in. Without one they are not known here.
  try {
    const mine = (await api.classes()).classes[0];
    if (mine) for (const one of (await api.classSettings(mine.id)).site || []) values[one.flag] = one.value;
  } catch (e) { if (!S.me) throw e; }
  return values;
}

export function Site() {
  const of = useLoad(load);
  return html`<div class="head"><div><h1>Site settings</h1><p>How Snow Day works for every class.</p></div></div>
    <p class="note"><${Icon} n="lock" s="18" /> A setting marked “on the server” cannot be changed on this page yet. It is changed with a script named <b>flags.php</b>. Send the line shown there to the person who looks after your server.</p>
    <${Part} of=${of} what="Getting the settings">${(values) => GROUPS.map(([title, rows]) => html`<section class="card site" key=${title}><h2>${title}</h2>${rows.map(([flag, name, about, word, example]) => { const v = values[flag]; return html`<div class="set-row" key=${flag}>
      <div class="set-text"><p class="set-name">${name}</p><p class="hint">${about}</p>${example !== null && html`<p class="hint script">On the server, for example: <code>flags.php ${flag} ${typeof v === "boolean" ? (v ? "off" : "on") : example}</code>${typeof v === "boolean" ? ` turns it ${v ? "off" : "on"}` : ""}</p>`}</div>
      <div class="set-do">${v === undefined ? html`<span class="soft">Not shown here yet</span>` : html`<b class=${"value" + (v === true ? " good" : "")}>${word(v)}</b>`}${example === null && html`<a class="btn" href=${here("school")}>Change</a>`}</div></div>`; })}</section>`)}</${Part}>`;
}
