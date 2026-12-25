/* Between signing in and "My classes": the one question to a new adult, waiting for approval, and children who came here. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, sayError, set, signOut, signedIn, toast, useS, waitWords } from "./state.js";
import { Button, Icon, Loading, Trouble, Welcome, html, lazy, plural, withLooks } from "./ui.js";
import { Field } from "./windows.js";
import { after } from "./signin.js";
const ChildDay = lazy(() => withLooks(import("./family.js")).then((m) => m.ChildDay));

const TERMS = 1;                               // the version of legal/terms.html an adult accepts here

export function RoleQuestion({ ask, onBack }) {
  const [role, setRole] = useState(""), [adult, setAdult] = useState(false), [error, setError] = useState("");
  const send = async (answer) => {
    setError("");
    try { after(await api.role(answer === "no" ? { answer } : { answer, adult, consent_version: TERMS })); }
    catch (e) {
      if (e.code === "token_expired" || e.code === "not_signed_in") { set({ notice: "That took a little too long. Please sign in again." }); onBack(); }
      else setError(sayError(e));
    }
  };
  const back = async () => { try { await api.cancelRole(); } catch { /* it ends by itself after 15 minutes */ } onBack(); };
  const word = role === "parent" ? "parent" : "teacher";
  return html`<${Welcome}>${!role ? html`<h1>Hello, ${ask.display_name}</h1><p class="lead">Are you a teacher or a parent?</p><div class="choices">
      ${ask.answers.includes("teacher") && html`<${Button} kind="main" cls="tall" onClick=${() => setRole("teacher")}>I'm a teacher</${Button}>`}
      ${ask.answers.includes("parent") && html`<${Button} cls="tall" onClick=${() => setRole("parent")}>I'm a parent</${Button}>`}
      ${ask.answers.includes("no") && html`<${Button} cls="tall" onClick=${() => send("no")}>No, I'm here to play</${Button}>`}</div>`
    : html`<h1>One last thing</h1><p class="lead">You are signing up as a ${word}.${role === "parent" && " Parent accounts are looked at one by one before they open."}</p>
      <label class="tick"><input type="checkbox" checked=${adult} onChange=${(e) => setAdult(e.currentTarget.checked)} />
        <span>I am an adult, and I agree to the <a href="/legal/terms.html" target="_blank" rel="noopener">terms</a> and the <a href="/legal/privacy.html" target="_blank" rel="noopener">privacy policy</a>.</span></label>
      <div class="choices"><${Button} kind="main" cls="tall" disabled=${!adult} onClick=${() => send(role)}>Make my account</${Button}><${Button} kind="quiet" onClick=${() => setRole("")}>Go back</${Button}></div>`}
    ${error && html`<p class="error box" role="alert">${error}</p>`}
    <p class="small"><button type="button" class="link" onClick=${back}>Use a different account</button></p></${Welcome}>`;
}

/** A child is sent on to the game. */
export function Child() {
  const s = useS();
  useEffect(() => { const t = setTimeout(() => location.assign("/"), 6000); return () => clearTimeout(t); }, []);
  return html`<${Welcome}><h1 tabindex="-1">Hi there, ${s.me.user.display_name}</h1><p class="lead">This page is for teachers. Your snow day is this way. We will take you there in a moment.</p>
    <div class="choices"><a class="btn main tall" href="/"><${Icon} n="play" />Go to the game</a></div>
    <p class="small"><button type="button" class="link" onClick=${signOut}>Not you? Sign out</button></p></${Welcome}>`;
}

/** An adult who waits: the owner's own sentence, the box for a teacher code, and the game to try meanwhile. */
export function Waiting() {
  const s = useS(), [lost, setLost] = useState(null), [child, setChild] = useState(false), [day1, setDay1] = useState(false), parent = s.me.user.role === "parent";
  const load = async () => {
    setLost(null);
    try {
      const st = await api.standing();
      if (st.approval === "approved" || st.role === "owner") { await letIn(st); return; }
      set({ standing: st });
    } catch (e) { if (S.me && !S.standing) setLost(e); }
  };
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden && !S.asking) load(); }, 30000); return () => clearInterval(t); }, []);
  if (lost) return html`<${Welcome}><${Trouble} error=${lost} retry=${load}><${Button} kind="quiet" onClick=${signOut}>Sign out</${Button}></${Trouble}></${Welcome}>`;
  const st = s.standing;
  if (day1) return html`<${Welcome} wide><${ChildDay} inside /><p class="small"><button type="button" class="link" onClick=${() => setDay1(false)}>Back</button></p></${Welcome}>`;
  if (!st) return html`<${Welcome}><${Loading} /></${Welcome}>`;
  const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric" });
  return html`<${Welcome}><h1 tabindex="-1">Hello, ${s.me.user.display_name}</h1>
    <p class="banner"><${Icon} n="key" /><b>${st.note && !st.can_enter_code ? st.note : st.message}</b></p>${st.note && st.can_enter_code && html`<p>${st.note}</p>`}
    ${st.can_enter_code && html`<${CodeBox} label="Teacher code" hint="It looks like T-7KQM-X4RP. Small letters and spaces are fine." button="Unlock" send=${async (code) => letIn(await api.redeem(code))} />`}
    ${st.asked_at && html`<p class="small">You asked on ${day(st.asked_at)}. There is nothing else you need to do. This page opens by itself when you are approved.${st.removed_after ? ` If nobody answers, this account is removed after ${day(st.removed_after)}.` : ""}</p>`}
    ${st.approval === "pending" && (parent ? html`<div class="note row"><p class="grow">Your child's progress is with their class teacher.</p><${Button} onClick=${() => setDay1(true)}>See what your child does</${Button}></div>`
      : html`<div class="note row"><p class="grow">See how it all works while you wait.</p><a class="btn" href="?tour=start">Take the tour</a></div>`)}
    <hr /><div class="row"><a class="btn" href="/" target="_blank" rel="noopener"><${Icon} n="play" />Try the game</a><${Button} kind="quiet" icon="out" onClick=${signOut}>Sign out</${Button}></div>
    ${st.approval === "pending" && (child ? html`<${CodeBox} label="Class code" hint="Your teacher has it. It looks like KTM-4R7." button="Join my class" send=${async (code) => { await api.iAmStudent(code); location.assign("/"); }} />`
      : html`<p class="small"><button type="button" class="link" onClick=${() => setChild(true)}>I'm a student, and I have a class code</button></p>`)}</${Welcome}>`;
}
async function letIn(st) {
  signedIn(await api.me());
  toast(st.class_limit ? `You can now create up to ${plural(st.class_limit, "class", "classes")}.` : "Your account is open. Have a look around.");
}

/** One box for a code. After too many tries it counts the wait down. */
function CodeBox({ label, hint, button, send }) {
  const [code, setCode] = useState(""), [error, setError] = useState(""), [until, setUntil] = useState(0), [, tick] = useState(0);
  const wait = Math.ceil((until - Date.now()) / 1000);
  useEffect(() => { if (wait <= 0) return undefined; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [wait > 0]);
  const go = async (e) => {
    if (e) e.preventDefault();
    if (!code.trim()) { setError("Type the code first."); return; }
    setError("");
    try { await send(code); }
    catch (x) { if (x.code === "slow_down" && x.retryAfter) setUntil(Date.now() + x.retryAfter * 1000); else if (x.code !== "not_signed_in") setError(sayError(x)); }
  };
  return html`<form class="code-box" onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector("button").click(); }}>
    <${Field} label=${label} hint=${hint} error=${wait > 0 ? `That was a lot of tries. Try again in ${waitWords(wait)}.` : error} value=${code} onInput=${setCode} autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" />
    <${Button} kind="main" disabled=${wait > 0} onClick=${() => go()}>${button}</${Button}></form>`;
}
