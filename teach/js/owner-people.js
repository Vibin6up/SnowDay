/* "People": find somebody and change what they may do, and set a role for an address before its first sign-in.
   Nothing here can touch the owner's own account or make another owner: there is no control for it, and the server refuses it. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, sayError, useS } from "./state.js";
import { Button, Icon, Loading, Trouble, html, plural } from "./ui.js";
import { Confirm, Dialog, Field, Pick, Switch } from "./windows.js";
import { ParentsOff, schoolOf } from "./owner-extras.js";
import { act, day, desk, fail, here, keep, loadPending, said } from "./owner-office.js";
import { Choose, Part, ROLE, Sends, Who, useLoad } from "./owner-parts.js";

/** Where an account stands, in one word: [word, look]. */
const standing = (a) => (a.status === "suspended" ? ["Paused", "bad"] : a.role === "student" ? ["Active", ""] : { approved: ["Approved", "good"], pending: ["Waiting", "warm"], revoked: ["Not approved", "bad"] }[a.approval] || ["Active", ""]);
const Standing = ({ a }) => { const [word, look] = standing(a); return html`<span class=${"pill " + look}>${word}</span>`; };

export function People({ sub }) {
  return html`<div class="head"><div><h1>People</h1><p>Find somebody, or get ready for somebody new.</p></div></div>
    <nav class="tabbar" aria-label="People"><a href=${here("people")} aria-current=${sub !== "before" ? "page" : null}>Find somebody</a><a href=${here("people/before")} aria-current=${sub === "before" ? "page" : null}>Before they sign in</a></nav>
    ${sub === "before" ? html`<${Before} />` : html`<${Finder} key=${sub} role=${ROLE[sub] ? sub : ""} />`}`;
}

// ---------- finding ----------
const STATES = { "": {}, waiting: { approval: "pending" }, approved: { approval: "approved" }, revoked: { approval: "revoked" }, paused: { status: "suspended" } };
function Finder({ role: first }) {
  const [q, setQ] = useState(""), [place, setPlace] = useState(""), [by, setBy] = useState("class"), [role, setRole] = useState(first), [state, setState] = useState("");
  const [found, setFound] = useState(null), [error, setError] = useState(null), [who, setWho] = useState(null), turn = useRef(0), asked = useRef({});
  const look = async (more) => {
    const mine = ++turn.current;
    if (!more) asked.current = { ...(q.trim() ? { q: q.trim() } : {}), ...(place.trim() ? { [by]: place.trim() } : {}), ...(role ? { role } : {}), ...STATES[state] };
    setError(null);
    try { const r = await desk.find({ ...asked.current, ...(more ? { after: found.next } : {}) }); if (mine === turn.current) setFound(more ? { ...r, accounts: [...found.accounts, ...r.accounts] } : r); }
    catch (e) { if (mine === turn.current && S.me) setError(e); }
  };
  useEffect(() => { look(); return () => { turn.current++; }; }, [role, state]);
  const bad = error && error.status === 422, changed = (a) => setFound((f) => f && { ...f, accounts: f.accounts.map((x) => (x.id === a.id ? a : x)) }), left = () => setFound((f) => f && { ...f, accounts: f.accounts.filter((x) => x.id !== who) });
  return html`<section class="card finder"><form onSubmit=${(e) => { e.preventDefault(); look(); }}>
      <${Field} label="Name or email" value=${q} onInput=${setQ} type="search" autocomplete="off" spellcheck="false" />
      <div class="field by"><span class="label" id="by">In</span><div class="row"><select aria-labelledby="by" value=${by} onChange=${(e) => setBy(e.currentTarget.value)}><option value="class">Class</option><option value="domain">School</option></select>
        <input class="search" aria-label=${by === "class" ? "Class name" : "The school's ending"} placeholder=${by === "class" ? "Class name" : "school.example"} value=${place} onInput=${(e) => setPlace(e.currentTarget.value)} autocomplete="off" spellcheck="false" /></div></div>
      <${Choose} label="Role" options=${[["", "Everybody"], ["teacher", "Teachers"], ["parent", "Parents"], ["student", "Students"]]} value=${role} onPick=${setRole} />
      <${Choose} label="Status" options=${[["", "All"], ["waiting", "Waiting"], ["approved", "Approved"], ["revoked", "Not approved"], ["paused", "Paused"]]} value=${state} onPick=${setState} />
      <${Button} kind="main" icon="search" onClick=${() => look()}>Find</${Button}><${Sends} /></form>
      <p class="hint">Students: search by name, class or school. We never keep a student's email address.</p>${bad && html`<p class="error" role="alert">${sayError(error)}</p>`}</section>
    ${error && !bad ? html`<${Trouble} error=${error} retry=${() => look()} />` : !found ? (bad ? null : html`<${Loading} what="Looking" />`) : !found.accounts.length ? html`<section class="card empty"><${Icon} n="search" s="48" /><h2>Nobody found</h2><p>Try a part of the name. If you typed a student's email address, search by the name instead.</p></section>`
      : html`<section class="card table-card"><table class="roster people"><caption class="sr">People found</caption><thead><tr><th scope="col">Name</th><th scope="col">Email or class</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th></tr></thead>
        <tbody>${found.accounts.map((a) => html`<tr key=${a.id}><th scope="row"><button type="button" class="who" onClick=${() => setWho(a.id)}><span class="clip">${a.display_name}</span></button></th>
          <td class="any">${a.role === "student" ? (a.class ? a.class.name : html`<span class="soft">No class</span>`) : a.email || html`<span class="soft">Shows after the next sign-in</span>`}</td><td data-l="Role">${ROLE[a.role]}</td><td data-l="Status"><${Standing} a=${a} /></td><td data-l="Last sign-in">${day(a.last_login_at) || "–"}</td></tr>`)}</tbody></table>
        ${found.next && html`<div class="row center more-people"><${Button} onClick=${() => look(true)}>Show more</${Button}></div>`}</section>`}
    ${who && html`<${Person} uid=${who} onClose=${() => setWho(null)} onChange=${changed} onGone=${left} />`}`;
}

// ---------- one person ----------
/** "In the pilot": which school a teacher belongs to. Without one they cannot add children (finding A3). */
function SchoolMark({ a, quick }) {
  const of = useLoad(() => desk.schools(), [a.id]), all = of.data || [], now = a.school || { id: null, names: [] }, name = (n) => (all.find((x) => x.id === n) || {}).name;
  const set = (to) => quick(`Set the school of ${a.display_name}`, { school: to || null }, to ? `${a.display_name} is in the pilot: ${name(to)}.` : `The mark of ${a.display_name} is taken away.`, { school: now.id });
  return html`<div class="set-row"><div class="set-text"><p class="set-name" id="pilot">In the pilot: ${now.names.join(", ") || "no school"}</p><p class="hint">${now.id ? "You set this." : now.names.length ? "Their email ending says so." : "They cannot add children until they have a school."}</p></div>
    ${all.length ? html`<select class="pilot-pick" aria-labelledby="pilot" value=${now.id || ""} onChange=${(e) => set(e.currentTarget.value)}><option value="">${now.id ? "Take the mark away" : now.names.length ? "By their email ending" : "Pick a school"}</option>${all.map((x) => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}</select>` : of.data && html`<a class="btn" href=${here("school")}>Add your school</a>`}</div>`;
}
export function Person({ uid, onClose, onChange, onGone }) {
  const of = useLoad(() => desk.account(uid), [uid]), [ask, setAsk] = useState("");
  return html`<${Dialog} kind="drawer" title=${of.data ? of.data.account.display_name : "One moment"} onClose=${onClose}><${Part} of=${of} what="Getting the account">${({ account: a, classes, can_remove: empty, merged }) => {
    const put = (r) => { of.put(r); if (onChange) onChange(r.account); loadPending().catch(() => {}); };
    /** Changes the account, says so, and offers the way back when there is one. */
    const change = async (what, part, words, back) => { put(await act(what, () => desk.change(a.id, part))); said(words, back && (async () => put(await act(`Undo for ${a.display_name}`, () => desk.change(a.id, back))))); };
    const quick = (...x) => change(...x).catch((e) => { fail(e); of.load(); });
    const adult = a.role !== "student", held = a.role === "parent" && S.office && S.office.pending && !S.office.pending.parents_open, paused = a.status === "suspended";
    return html`<p class="row"><span class="pill">${ROLE[a.role]}</span><${Standing} a=${a} /></p>
      <dl class="facts">${adult && html`<div><dt>Email</dt><dd class="any">${a.email || "Shows after their next sign-in"}</dd></div>`}<div><dt>Account</dt><dd class="any">${a.login === "roster" ? "Picture login" : schoolOf(a)}</dd></div>
        ${adult ? html`<div><dt>Classes</dt><dd class="any">${classes.length ? classes.map((c) => c.name + (c.status === "archived" ? " (archived)" : c.staff_role === "owner" ? "" : " (helps)")).join(", ") : "None"}</dd></div>` : html`<div><dt>Class</dt><dd class="any">${a.class ? a.class.name : "None"}</dd></div>`}
        <div><dt>Signed up</dt><dd>${day(a.created_at)}</dd></div><div><dt>Last sign-in</dt><dd>${day(a.last_login_at) || "Not known"}</dd></div>
        ${a.approved_at && html`<div><dt>Approved</dt><dd>${day(a.approved_at)}, ${{ code: "with a teacher code", staff_ending: "through your teacher ending" }[a.approved_via] || "by you"}</dd></div>`}</dl>
      ${!a.can_change ? html`<p class="note">This is the owner's account. It cannot be changed here.</p>` : html`
        <div class="set-row"><div class="set-text"><p class="set-name">Role</p><p class="hint">${a.classes_owned ? "It cannot change while they have a class." : "What this person is in Snow Day."}</p></div><${Button} onClick=${() => setAsk("role")}>Change the role</${Button}></div>
        ${adult && html`<div class="set-row"><div class="set-text"><p class="set-name">Approval</p><p class="hint" id="approval-hint">${paused ? "Restore the account first." : held && a.approval !== "approved" ? html`<${ParentsOff} />` : a.approval === "approved" ? "May make classes and class codes." : "May not make classes."}</p></div>
          ${a.approval === "approved" ? html`<${Button} onClick=${() => setAsk("revoke")}>Take it back</${Button}>` : html`<${Button} kind="main" disabled=${paused || held} aria-describedby="approval-hint" onClick=${() => quick(`Approve ${a.display_name}`, { approval: "approved" }, `${a.display_name} is approved.`, { approval: a.approval })}>Approve</${Button}>`}</div>`}
        ${adult && a.approval === "approved" && html`<div class="set-row"><div class="set-text"><p class="set-name" id="most">Most classes</p><p class="hint">How many classes they can have at a time.</p></div><select class="tiny" aria-labelledby="most" value=${a.class_limit} onChange=${(e) => { const to = +e.currentTarget.value; quick(`Set the most classes for ${a.display_name}`, { class_limit: to }, `${a.display_name} can have ${plural(to, "class", "classes")}.`, { class_limit: a.class_limit }); }}>${Array.from({ length: 10 }, (_, i) => html`<option key=${i} value=${i + 1}>${i + 1}</option>`)}</select></div>`}
        ${a.role === "teacher" && a.approval === "approved" && html`<${SchoolMark} a=${a} quick=${quick} />`}
        ${a.role === "parent" && html`<div class="set-row"><div class="set-text"><p class="set-name">Class at home</p><p class="hint">${a.home_classes ? "Open: this parent may make a class for their own children." : "Closed: this parent looks and tries. Pilot children are in a teacher's class."}</p></div><${Button} onClick=${() => setAsk("home")}>${a.home_classes ? "Close it" : "Open it"}</${Button}></div>`}
        ${merged && html`<div class="set-row"><div class="set-text"><p class="set-name">Two accounts became this one</p><p class="hint">On ${day(merged.at)} a teacher said that ${merged.display_name} is the same child. The other game is kept until ${day(merged.until)}, and only this button brings it back.</p></div><${Button} onClick=${() => setAsk("apart")}>Take them apart</${Button}></div>`}
        <div class="set-row"><div class="set-text"><p class="set-name">${paused ? "This account is paused" : "Pause the account"}</p><p class="hint">${paused ? "They cannot sign in." : "They are signed out and cannot sign in until you restore it."}</p></div>
          ${paused ? html`<${Button} kind="main" onClick=${() => quick(`Restore ${a.display_name}`, { status: "active" }, `${a.display_name} can sign in again.`)}>Restore</${Button}>` : html`<${Button} onClick=${() => setAsk("pause")}>Pause</${Button}>`}</div>
        <div class="set-row"><div class="set-text"><p class="set-name">Sign out everywhere</p><p class="hint">For a lost computer, or one left open. They can sign in again.</p></div><${Button} onClick=${() => setAsk("out")}>Sign out</${Button}></div>
        ${empty && html`<div class="set-row"><div class="set-text"><p class="set-name">Remove this empty account</p><p class="hint">It has no class, no coins and nothing saved. Remove it when it is in the way, for example when this child already plays with a picture login.</p></div><${Button} onClick=${() => setAsk("remove")}>Remove</${Button}></div>`}
        ${ask === "role" && html`<${ChangeRole} a=${a} change=${change} onClose=${() => setAsk("")} />`}
        ${ask === "revoke" && html`<${Confirm} title="Take the approval back?" yes="Take it back" danger onClose=${() => setAsk("")} onYes=${() => change(`Take the approval of ${a.display_name} back`, { approval: "revoked" }, `${a.display_name} is not approved any more.`, { approval: "approved" })}><${Who} a=${a} />
          <p>They cannot make new classes or class codes. Classes they have now stay. You can approve them again at any time.</p></${Confirm}>`}
        ${ask === "pause" && html`<${Confirm} title="Pause this account?" yes="Pause" danger onClose=${() => setAsk("")} onYes=${() => change(`Pause ${a.display_name}`, { status: "suspended" }, `${a.display_name} is paused.`, { status: "active" })}><${Who} a=${a} />
          <p>They are signed out now on every computer, and cannot sign in until you restore the account.${a.classes_owned ? " Nobody can join their classes meanwhile. Students who are in stay in." : ""} Nothing is deleted.</p></${Confirm}>`}
        ${ask === "out" && html`<${Confirm} title="Sign out everywhere?" yes="Sign out everywhere" danger onClose=${() => setAsk("")} onYes=${async () => { await act(`Sign ${a.display_name} out everywhere`, () => desk.signOutAll(a.id)); said(`${a.display_name} is signed out everywhere.`); }}><${Who} a=${a} />
          <p>Every computer where they are signed in asks them to sign in again. Work that is not saved yet may be lost.</p></${Confirm}>`}
        ${ask === "home" && html`<${Confirm} title=${a.home_classes ? "Close classes at home?" : "Open a class at home for this parent?"} yes=${a.home_classes ? "Close it" : "Open it"} danger=${!a.home_classes} onClose=${() => setAsk("")} onYes=${() => change(`${a.home_classes ? "Close" : "Open"} classes at home for ${a.display_name}`, { home_classes: !a.home_classes }, a.home_classes ? `${a.display_name} cannot make a class now.` : `${a.display_name} can make a class at home now.`, { home_classes: !!a.home_classes })}><${Who} a=${a} />
          <p>${a.home_classes ? "They cannot make a new class. One they have stays." : "They can then make a class and get a class code. In the pilot, children are in a teacher's class and stay there, so most parents do not need this."}</p></${Confirm}>`}
        ${ask === "apart" && html`<${Confirm} title="Take the two apart?" yes="Take them apart" danger onClose=${() => setAsk("")} onYes=${async () => { await act(`Take the two accounts of ${a.display_name} apart`, () => desk.takeApart(a.id)); of.load(); said("They are two students again, each with their own game."); }}><${Who} a=${a} />
          <p>${merged ? merged.display_name : "The other one"} comes back with the game and the way to sign in from before. What was played since stays with ${a.display_name}. Both are signed out now.</p><p>Is it only the wrong Google account? Then the teacher presses “Undo Google” in the child's private panel: the game and the card stay.</p></${Confirm}>`}
        ${ask === "remove" && html`<${Confirm} title="Remove this empty account?" yes="Remove for good" danger onClose=${() => setAsk("")} onYes=${async () => { await act(`Remove the empty account of ${a.display_name}`, () => desk.removeEmpty(a.id)); if (onGone) onGone(); keep({ changed: Date.now() }); onClose(); said(`The empty account of ${a.display_name} is removed.`); }}><${Who} a=${a} />
          <div class="note"><b>What is removed</b><ul class="dots"><li>The account, with the name ${a.display_name} and its link to their Google account.</li><li>Any role you set beforehand for their email address.</li></ul></div>
          <p><b>This cannot be undone.</b> They are signed out. If they sign in with Google again, a new account starts.</p></${Confirm}>`}`}`; }}</${Part}></${Dialog}>`;
}

function ChangeRole({ a, change, onClose }) {
  const [role, setRole] = useState(a.role), [yes, setYes] = useState(true), closed = S.office && S.office.pending && !S.office.pending.parents_open, paused = a.status === "suspended";
  // The server's own rule, for every role. Should it know of a class this page does not, its answer stands in the window.
  const stuck = a.classes_owned ? `The role cannot change while this account has ${plural(a.classes_owned, "class", "classes")}, because a class stays a school class or a family class for good: they must delete them first, archived ones too, and then you can change it here.` : role === a.role ? ""
    : a.role === "student" && a.login === "roster" ? "This student signs in with pictures. Such an account can only be a student." : a.role === "student" && a.class ? `This student is in the class ${a.class.name}. The teacher must take them out first.` : "";
  const may = !paused && !(role === "parent" && closed), go = () => (role === "student" ? change(`Make ${a.display_name} a student`, { role }, `${a.display_name} is a student now.`)
    : change(`Make ${a.display_name} a ${role}`, { role, ...(may ? { approval: yes ? "approved" : "pending" } : a.approval === "approved" ? { approval: "pending" } : {}) }, `${a.display_name} is a ${role} now.`, a.role === "student" ? null : { role: a.role, approval: a.approval }));
  return html`<${Confirm} title="Change the role" yes="Change the role" danger=${role === "student" && a.role !== "student"} disabled=${role === a.role || !!stuck} onClose=${onClose} onYes=${go}><${Who} a=${a} />
    <${Pick} label="Role" options=${["student", "teacher", "parent"].map((r) => [r, ROLE[r]])} value=${role} onPick=${setRole} />
    ${role === a.role && !stuck ? html`<p class="hint gap">They are a ${role} now. Pick another role.</p>` : stuck ? html`<p class="error box" role="alert">${stuck}</p>` : html`<div class="note"><b>What happens</b><ul class="dots">
      ${role === "student" ? html`<li>Their email address is deleted from Snow Day.</li><li>They lose their approval, and stop helping in other people's classes.</li>` : html`${a.role === "student" && html`<li>We see their email address after their next sign-in.</li>`}<li>${may && yes ? `They can make classes as a ${role}.` : "They wait on your list until you approve them."}</li>`}
      <li>They are signed out, and sign in again.</li></ul></div>`}
    ${role !== a.role && role !== "student" && !stuck && (may ? html`<label class="tick"><input type="checkbox" checked=${yes} onChange=${(e) => setYes(e.currentTarget.checked)} /><span>Approve them right away</span></label>` : html`<p class="hint">${paused ? "A paused account cannot be approved. Restore it first." : html`<${ParentsOff} />`}</p>`)}</${Confirm}>`;
}

// ---------- before the first sign-in ----------
function Before() {
  useS();
  const list = useLoad(() => desk.presets()), [email, setEmail] = useState(""), [role, setRole] = useState("teacher"), [yes, setYes] = useState(true), [errors, setErrors] = useState({}), [there, setThere] = useState(null), [who, setWho] = useState(null), [ask, setAsk] = useState(null);
  const save = async () => {
    setThere(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErrors({ email: "Write one whole email address." }); return; }
    setErrors({});
    try {
      const { preassignment: p } = await act(`Set a role for an email address`, () => desk.makePreset({ email: email.trim(), role, ...(role === "teacher" ? { approval: yes ? "approved" : "pending" } : {}) }));
      setEmail(""); list.load(); said(`Saved. At the first sign-in, ${p.hint} becomes a ${role}.`);
    } catch (e) {
      if (e.code === "account_exists") { setThere(e.fields && e.fields.account); setErrors({ email: "Somebody already signed in with this address." }); }
      else setErrors(e.fields ? { email: e.fields.email, all: e.fields.role || e.fields.approval } : { all: e.code === "sign_in_again" ? "You did not sign in again, so nothing was saved." : sayError(e) });
    }
  };
  return html`<div class="two"><section class="card"><h2>Set a role before the first sign-in</h2><p class="hint gap">Then this person is not asked and does not wait.</p>
      <form onSubmit=${(e) => { e.preventDefault(); document.getElementById("save-preset").click(); }}><${Field} label="Their email address" hint="A school Google address or Gmail." value=${email} error=${errors.email} onInput=${setEmail} type="email" autocomplete="off" spellcheck="false" />
        ${there && html`<p class="after-error"><${Button} onClick=${() => setWho(there)}>Open that account</${Button}></p>`}
        <div class="field"><span class="label">They are a</span><${Pick} label="They are a" options=${["student", "teacher", "parent"].map((r) => [r, ROLE[r]])} value=${role} onPick=${setRole} /></div>
        ${role === "teacher" && html`<div class="set-row"><div class="set-text"><p class="set-name">Approve at the first sign-in</p><p class="hint">Off: they wait on your list.</p></div><${Switch} label="Approve at the first sign-in" on=${yes} onFlip=${setYes} /></div>`}
        ${role === "parent" && html`<p class="hint">A parent always waits for your yes after signing in.</p>`}
        ${errors.all && html`<p class="error box" role="alert">${errors.all}</p>`}<div class="row end"><${Button} kind="main" id="save-preset" onClick=${save}>Save</${Button}></div><${Sends} /></form>
      <p class="note"><b>We do not keep the address.</b> We turn it into a scrambled form that cannot be read back, and keep a short hint for you. Both are deleted at the first sign-in, or after 90 days.</p></section>
    <section class="card list"><h2>Waiting for their first sign-in</h2><${Part} of=${list} what="Getting the list">${(all) => (all.length ? all.map((p) => html`<div class="list-row" key=${p.id}><div><b class="any">${p.hint}</b><small>${ROLE[p.role]}${p.approval === "approved" ? ", approved right away" : p.role === "student" ? "" : ", then waits for you"} · Kept until ${day(p.expires_at)}</small></div>
      <${Button} aria-label=${`Remove ${p.hint}`} onClick=${() => setAsk(p)}>Remove</${Button}></div>`) : html`<p class="soft">Nobody yet. The addresses you add show up here as a short hint.</p>`)}</${Part}>
      <p class="hint gap">Is somebody missing here who should be a student? If an account exists already, a role set here changes nothing. Look under “Find somebody”.</p></section></div>
    ${ask && html`<${Confirm} title="Remove this role?" yes="Remove" danger onClose=${() => setAsk(null)} onYes=${async () => { await act("Remove a role set beforehand", () => desk.dropPreset(ask.id)); list.put(list.data.filter((x) => x.id !== ask.id)); said("Removed."); }}><p><b class="any">${ask.hint}</b> is asked who they are, like everybody else, unless your school emails say it.</p></${Confirm}>`}
    ${who && html`<${Person} uid=${who} onClose=${() => setWho(null)} />`}`;
}
