/* A family class (PLAT-80): the parent reads what Snow Day keeps, agrees for each child, sees every agreement and can take it back.
   Only for a parent's own class. The server refuses a child without an agreement whatever this page does. The words about privacy are
   not written here: they are read from legal/privacy.html, so that there is one text and one version. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { freshRoom } from "./room.js";
import { S, api, oops, sayError, set, toast, usePoll, useS } from "./state.js";
import { nameOf } from "./class-api.js";
import { Button, Icon, Loading, Trouble, html, plural } from "./ui.js";
import { Dialog, Field } from "./windows.js";
import { Covered, Windows, freshCards, isLost, looksReady, useStep } from "./pictures-kit.js";

const PAGE = "/legal/privacy.html", kid = encodeURIComponent;
const calls = () => api.more((call) => {
  const at = (cid, rest) => `/teacher/classes/${kid(cid)}/${rest}`;
  return {
    list: (cid) => call("GET", at(cid, "agreements")),
    agree: (cid, sid, version) => call("POST", at(cid, `students/${kid(sid)}/agreement`), { version, guardian: true }),
    takeBack: (cid, sid, confirm) => call("DELETE", at(cid, `students/${kid(sid)}/agreement`), { confirm }),
    check: (cid, name) => call("POST", at(cid, "roster/paste"), { names: name, dry_run: true }),
    make: (cid, name, students, version) => call("POST", at(cid, "roster/paste"), { names: name, students, agreement: { version, guardian: true, lines: [1] } })
  };
});

let looks = null;
/** The looks of these screens, after those of the picture cards, whose windows they share. */
export const ready = (part) => looksReady(looks || (looks = new Promise((ok, no) => {
  const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/consent.css", onload: ok, onerror: () => { looks = null; l.remove(); no(new Error("css")); } });
  document.head.append(l);
}))).then(() => part);

/** S.room.home: the reply of GET .../agreements. The tour's made-up class has no such call: it is shown like any other class. */
async function freshHome() {
  const room = S.room;
  if (!room) return;
  try { const r = await calls().list(room.cid); if (S.room === room) { room.home = r; room.homeLost = null; } }
  catch (e) { if (S.room !== room) return; if (e.code === "sample") room.home = { needed: false }; else room.homeLost = e; }
  set({});
}
const fresh = () => Promise.all([freshHome(), freshRoom(), freshCards()]);
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

// ---------- the policy, from its own page ----------
let page = null, read = 0;                               // read: the version read in this visit. Then the notice is one press away, not in the way
const forget = () => { page = null; read = 0; };
/** The parts a parent needs here: { version, parts: { id: { title, nodes } } } */
const policy = () => page || (page = (async () => {
  const r = await fetch(PAGE, { cache: "no-cache" });
  if (!r.ok) throw new Error(PAGE);
  const doc = new DOMParser().parseFromString(await r.text(), "text/html"), parts = {};
  // Notes to the site's owner are not for parents. A blank that is not filled in yet, such as the address, stays to be seen.
  for (const m of doc.querySelectorAll("mark")) if (/^\[OWNER TO APPROVE/.test(m.textContent)) m.remove();
  for (const a of doc.querySelectorAll("a[href]")) { a.setAttribute("href", new URL(a.getAttribute("href"), location.origin + PAGE).href); a.target = "_blank"; a.rel = "noopener"; }
  // The server is open only when the page has this part (Agreement::isOpen). An older copy of the page has not: nothing to agree to.
  const version = +(/Version (\d+)/.exec(doc.body.textContent) || [])[1];
  if (!doc.getElementById("home-class")) return { version, parts: null };
  for (const id of ["home-class", "collect", "see", "keep"]) {
    const h = doc.getElementById(id), nodes = [];
    for (let n = h && h.nextElementSibling; n && n.tagName !== "H2"; n = n.nextElementSibling) nodes.push(n);
    if (!nodes.length) throw new Error("part " + id);
    parts[id] = { title: h.textContent, nodes };
  }
  return { version, parts };
})().catch(() => { page = null; throw Object.assign(new Error("The privacy policy did not load. You need to be able to read it before you agree. Check the internet and try again."), { code: "offline", status: 0 }); }));

function Part({ nodes }) {
  const box = useRef();
  useEffect(() => { box.current.replaceChildren(...nodes.map((n) => document.importNode(n, true))); }, [nodes]);
  return html`<div class="policy-part" ref=${box}></div>`;
}
/** The notice. onReady: it is on the screen, and it is the version the server means. */
function Notice({ version, onReady }) {
  const [got, setGot] = useState(null), [error, setError] = useState(null);
  const load = () => {
    setError(null);
    policy().then((p) => {
      if (p.version !== version || !p.parts) { forget(); throw Object.assign(new Error("The privacy policy is being changed at the moment. Please try again later."), { code: "changing", status: 500 }); }
      setGot(p); onReady();
    }).catch(setError);
  };
  useEffect(load, []);
  if (error) return html`<${Trouble} error=${error} retry=${load} />`;
  if (!got) return html`<${Loading} what="Getting the privacy policy" />`;
  return html`<p>Please read this first. It is the part for parents of our <a href=${PAGE + "#home-class"} target="_blank" rel="noopener">privacy policy</a>, version ${version}.</p>
    <div class="policy" tabindex="0" role="region" aria-label="Privacy policy, the part for parents"><${Part} nodes=${got.parts["home-class"].nodes} />
      ${["collect", "see", "keep"].map((id) => html`<details key=${id}><summary>${got.parts[id].title}</summary><${Part} nodes=${got.parts[id].nodes} /></details>`)}</div>
    <p class="hint">More: <a href="/legal/retention.html" target="_blank" rel="noopener">How long we keep data, and how we delete it</a> · <a href="/legal/data-list.html" target="_blank" rel="noopener">Every item we store</a></p>`;
}
function ReadFirst({ version, onRead, onClose }) {
  const [seen, setSeen] = useState(false);
  return html`<${Dialog} kind="pic-wide" title="What Snow Day keeps about your child" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Not now</${Button}><${Button} kind="main" disabled=${!seen} onClick=${() => { read = version; onRead(); }}>I have read this</${Button}>`}><${Notice} version=${version} onReady=${() => setSeen(true)} /></${Dialog}>`;
}

/** "Ivy F." at the end of a sentence has its dot already. */
const end = (name) => (name.endsWith(".") ? "" : ".");
/** The tick. It names the child, so nobody agrees for "all". */
const Tick = ({ name, version, on, onTick }) => html`<label class="tick agree"><input type="checkbox" checked=${on} onChange=${(e) => onTick(e.currentTarget.checked)} />
    <span>I am the parent or legal guardian of <b>${name}</b>${end(name)} I have read the privacy policy, version ${version}, and I agree that Snow Day collects and uses what it lists about <b>${name}</b>${end(name)}</span></label>
  <p class="hint">You can take this back at any time on the page of this class. We write down your account, the child's account, the version and the time.</p>`;

/** A child who typed the code, or who is in the class without an agreement. */
function AgreeFor({ x, onClose }) {
  const { cid, home } = S.room, n = x.display_name, version = home.version, asks = x.status === "pending";
  const [step, setStep] = useState(read === version ? "agree" : "read"), [tick, setTick] = useState(false), [error, setError] = useState("");
  useStep(step);
  const send = async () => {
    setError("");
    try {
      await calls().agree(cid, x.id, version);
      if (asks) await api.admit(cid, x.id);
      await fresh(); onClose(); toast(asks ? `You agreed for ${n}, who is in the class now.` : `You agreed for ${n}, who can play now.`);
    } catch (e) { if (e.code === "policy_changed") forget(); setError(sayError(e)); freshHome(); }
  };
  if (step === "read") return html`<${ReadFirst} version=${version} onClose=${onClose} onRead=${() => setStep("agree")} />`;
  return html`<${Dialog} key="agree" title=${`Your agreement for ${n}`} onClose=${onClose} foot=${html`<${Button} onClick=${() => setStep("read")}>Read it again</${Button}><${Button} kind="main" icon="check" disabled=${!tick} onClick=${send}>${asks ? "I agree, let them in" : "I agree"}</${Button}>`}>
    <p>${asks ? html`<b>${n}</b> typed your class code and waits. Is this your child? If not, close this window and press “Say no”.` : html`<b>${n}</b> is in this class, and cannot play before you agree.`}</p>
    <${Tick} name=${n} version=${version} on=${tick} onTick=${setTick} />${error && html`<p class="error box" role="alert">${error}</p>`}</${Dialog}>`;
}

/** Add one child: read, name, agree. The name is not stored before the last button. Opens for every "Add students" of a parent's class. */
export function AddChild({ onClose, onPrint }) {
  const s = useS(), { cid, home, homeLost } = s.room;
  const [step, setStep] = useState(home && read === home.version ? "name" : "read"), [text, setText] = useState(""), [look, setLook] = useState(null), [tick, setTick] = useState(false), [error, setError] = useState(""), [made, setMade] = useState(null);
  useEffect(() => { if (!home) freshHome(); }, []);
  useStep(made ? "made" : step);
  if (!home) return html`<${Dialog} key="wait" title="Add a child" onClose=${onClose}>${homeLost ? html`<${Trouble} error=${homeLost} retry=${freshHome} />` : html`<${Loading} />`}</${Dialog}>`;
  if (!home.can_add) return html`<${Dialog} key="no" title="Add a child" onClose=${onClose} foot=${html`<${Button} kind="main" onClick=${onClose}>OK</${Button}>`}><p>${whyNot(home)}</p></${Dialog}>`;
  const version = home.version;
  const check = async () => {
    setError("");
    if (!text.trim()) { setError("Type a name."); return; }
    try {
      const l = await calls().check(cid, text.trim()), one = l.names[0];
      if (one.problem) { setError(one.problem); return; }
      if (!l.fits) { setError("This class is full. Take somebody out first."); return; }
      setLook({ name: one.display_name, students: l.students }); setTick(false); setStep("agree");
    } catch (e) { setError(sayError(e)); }
  };
  const add = async () => {
    setError("");
    try { const r = await calls().make(cid, text.trim(), look.students, version); setMade(r.students[0]); setText(""); setStep("name"); fresh(); }
    catch (e) {
      if (e.code === "policy_changed") forget();
      // The server compares the number of children with the one of the check, so a second press cannot add one twice.
      if (isLost(e) || e.code === "roster_changed") { fresh(); setStep("name"); }
      setError(isLost(e) ? "Snow Day did not answer. The child may have been added all the same: look at the list behind this window before you try again." : sayError(e));
    }
  };
  if (made) return html`<${Dialog} key="made" title=${`${made.display_name} is in the class`} onClose=${onClose} foot=${html`<${Button} icon="plus" onClick=${() => setMade(null)}>Add another child</${Button}><${Button} kind="main" onClick=${() => onPrint([made.id], "")}>Print the card</${Button}>`}>
    <p>Your agreement is written down. The picture card is ready: your child signs in with the class code, their name and their pictures.</p></${Dialog}>`;
  if (step === "read") return html`<${ReadFirst} key="read" version=${version} onClose=${onClose} onRead=${() => setStep("name")} />`;
  if (step === "name") return html`<${Dialog} key="name" title="Add a child" onClose=${onClose} foot=${html`<${Button} onClick=${() => setStep("read")}>Read it again</${Button}><${Button} kind="main" onClick=${check}>Next</${Button}>`}>
    <form onSubmit=${(e) => { e.preventDefault(); e.currentTarget.closest("dialog").querySelector(".btn.main").click(); }}><${Field} label="Your child's name" hint="First name and last name, or first name and last initial. Only the initial is kept." value=${text} error=${error} onInput=${(v) => { setText(v); setError(""); }} maxlength="100" autocomplete="off" spellcheck="false" data-first="1" /></form>
    <p class="hint">Only your own child, and only one who is not in a teacher's class at school: this makes a new player, with nothing from school in it.</p>
    <p class="hint"><${Icon} n="lock" s="14" /> Nothing is saved before you agree in the next step.</p></${Dialog}>`;
  return html`<${Dialog} key="agree" title=${`Your agreement for ${look.name}`} onClose=${onClose} foot=${html`<${Button} onClick=${() => { setStep("name"); setError(""); }}>Change the name</${Button}><${Button} kind="main" icon="check" disabled=${!tick} onClick=${add}>I agree, add my child</${Button}>`}>
    <p>Other children in the class will see the name <b>${look.name}</b>${end(look.name)}</p><${Tick} name=${look.name} version=${version} on=${tick} onTick=${setTick} />${error && html`<p class="error box" role="alert">${error}</p>`}</${Dialog}>`;
}
const whyNot = (home) => (!home.open ? "Classes at home are not open. Please do not add a child to a class of your own. A child in a school class stays there."
  : "For now only a parent whose own account is from a school that uses Snow Day can add a child by name.");

function TakeBack({ x, onClose }) {
  const { cid } = S.room, n = x.display_name, [typed, setTyped] = useState(""), [error, setError] = useState("");
  const send = async () => {
    setError("");
    try {
      const r = await calls().takeBack(cid, x.id, typed.trim());
      set({ child: null, undo: null }); await fresh(); onClose();
      toast(`Your agreement for ${n} is taken back. ` + (r.deleted === "player" ? r.finished ? "The account and everything in it are deleted." : "The account is closed, and the rest is deleted tonight." : r.deleted === "class" ? "What this class collected is deleted. The player stays." : "Nothing had been collected here."));
    } catch (e) { setError(isLost(e) ? "Snow Day did not answer, so we do not know yet whether it worked. Close this window and look at the list." : sayError(e)); if (isLost(e)) fresh(); }
  };
  return html`<${Dialog} title=${`Take back your agreement for ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Keep it</${Button}><${Button} kind="danger" disabled=${typed.trim() !== n} onClick=${send}>Take it back and delete</${Button}>`}>
    ${x.agreement.deletes === "player" ? html`<p><b>${n} leaves this class now</b>, and the player you made is deleted: the name, the character, the coins and every answer. Nobody can bring it back. Playing without an account still works.</p>`
    : html`<p><b>${n} leaves this class now</b>, and what this class collected is deleted: the answers, the games, the totals and the settings. Nobody can bring that back.</p>
      <p><b>The player stays</b>, because it was there before this class, or has been in another one: the name, the character, the grade and the coins, also those from here. To have the player deleted too, ask the school, or write to the address in the <a href=${PAGE + "#home"} target="_blank" rel="noopener">privacy policy</a>.</p>`}
    <p class="hint">Backup copies end later, and we keep a note that you agreed and took it back, with no name in it: <a href="/legal/retention.html" target="_blank" rel="noopener">how long we keep data</a>.</p>
    <form onSubmit=${(e) => e.preventDefault()}><${Field} label=${`Type ${n} to go on`} value=${typed} error=${error} onInput=${(v) => { setTyped(v); setError(""); }} maxlength="40" autocomplete="off" spellcheck="false" /></form></${Dialog}>`;
}

function SayNo({ x, onClose }) {
  const [error, setError] = useState("");
  const send = async () => { try { await api.remove(S.room.cid, x.id); await fresh(); onClose(); toast(`${x.display_name} was not let in.`); } catch (e) { setError(sayError(e)); } };
  return html`<${Dialog} title=${`Say no to ${x.display_name}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" onClick=${send}>Say no</${Button}>`}><p>They stay out of your class, and your class code does not work for them any more.</p>${error && html`<p class="error" role="alert">${error}</p>`}</${Dialog}>`;
}

/** Above the list of children. */
export function HomeCard() {
  const s = useS(), { cid, info, home, homeLost, students } = s.room, [win, setWin] = useState(null), close = () => setWin(null);
  useEffect(() => { freshHome(); }, [cid, students.map((x) => x.id + x.status).join()]);
  usePoll(freshHome, 15000);
  if (!home) return homeLost ? html`<${Trouble} error=${homeLost} retry=${freshHome} />` : html`<${Loading} what="Getting your agreements" />`;
  if (!home.needed) return null;
  const waits = home.students.filter((x) => !x.agreement && (x.status === "pending" || x.status === "active")), given = home.students.filter((x) => x.agreement);
  const cards = !!(s.boot && s.boot.picture_login), on = info.login_mode !== "google";
  const letIn = async (x) => { try { await api.admit(cid, x.id); await fresh(); toast(`${nameOf(x)} is in the class.`); } catch (e) { oops(e); freshHome(); } };
  const Win = win && { agree: AgreeFor, back: TakeBack, no: SayNo }[win[0]];
  return html`<section class="card home-card" aria-label="Your agreement for each child"><div class="row spread"><h2>Your children</h2>${home.can_add && cards && on && html`<${Button} kind="main" icon="plus" onClick=${() => setWin(["add", "one"])}>Add a child</${Button}>`}</div>
      ${home.open && html`<p>This is a family class, for your own children who are not in a teacher's class at school. You agree for each child before Snow Day keeps anything about them here. <a href=${PAGE + "#home-class"} target="_blank" rel="noopener">Privacy policy for parents</a></p>`}
      ${!home.can_add ? html`<p class="note" role="status">${whyNot(home)}${!home.open && given.length ? " Children you have agreed for can keep playing." : ""}</p>`
        : !cards ? html`<p class="note">Picture cards are switched off for all of Snow Day, so you cannot add a child by name now.</p>`
        : !on && html`<p class="note">To add a child by name, switch picture cards on under <a href=${`#/c/${cid}/setup`}>Code and class</a>.</p>`}
      ${waits.map((x) => html`<div class="list-row home-wait" key=${x.id}><div class="grow"><b>${nameOf(x)}</b> <span class="pill warm">Waits for your agreement</span><small>${x.status === "pending" ? "Typed your class code. Not in the class yet." : "In this class, but cannot play before you agree."}</small></div>
        ${home.open && html`<${Button} kind="main" onClick=${() => setWin(["agree", x])}>Read and agree</${Button}>`}${x.status === "pending" && html`<${Button} kind="quiet" onClick=${() => setWin(["no", x])}>Say no</${Button}>`}</div>`)}
      ${given.map((x) => html`<div class="list-row" key=${x.id}><div class="grow"><b>${nameOf(x)}</b>${(x.status === "removed" || x.status === "left") && html` <span class="pill">Not in this class now</span>`}<small>You agreed on ${day(x.agreement.agreed_at)}, privacy policy version ${x.agreement.version}</small></div>
        ${x.status === "pending" && html`<${Button} kind="main" onClick=${() => letIn(x)}>Let in</${Button}>`}<${Button} kind="quiet" aria-label=${`Take back the agreement for ${nameOf(x)}`} onClick=${() => setWin(["back", x])}>Take back</${Button}></div>`)}
      ${home.withdrawn.length > 0 && html`<details class="home-back"><summary>${plural(home.withdrawn.length, "agreement")} ended</summary><ul>${home.withdrawn.map((a, i) => html`<li key=${i}>Agreed on ${day(a.agreed_at)}, ended on ${day(a.withdrawn_at)}, version ${a.version}</li>`)}</ul></details>`}</section>
    ${win && !Win && html`<${Windows} win=${win} open=${setWin} />`}
    ${Win && (s.hide ? html`<${Dialog} title="Names are hidden" onClose=${close}><${Covered} /></${Dialog}>` : html`<${Win} key=${win[0] + win[1].id} x=${win[1]} onClose=${close} />`)}`;
}
