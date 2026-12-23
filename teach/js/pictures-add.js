/* A pasted list becomes students with cards: type or paste, look at what the server makes of it, add. Nothing is made before the
   last button, and then all of them or none. The box may hold last names: it lives only as long as this window. */
import { useRef, useState } from "./vendor/hooks.js";
import { S, api, sayError } from "./state.js";
import "./class-api.js";
import { Button, Icon, html, plural } from "./ui.js";
import { Dialog, Field, IconButton, useId } from "./windows.js";
import { calls, freshBoth, isLost, useStep } from "./pictures-kit.js";

export function AddStudents({ one, onClose, onPrint }) {
  const { cid } = S.room, [text, setText] = useState(""), [look, setLook] = useState(null), [error, setError] = useState(""), [made, setMade] = useState(null), id = useId("n"), [unsure, setUnsure] = useState(false);
  const known = useRef(new Set()), sent = useRef(null);      // who was in the class at the preview; the names of an Add that got no answer
  useStep(made ? "made" : look ? "look" : "type");
  const lines = text.split(/\r\n|\r|\n/), wrong = look ? look.names.filter((n) => n.problem).length : 0, many = look ? look.names.length : 0;
  const here = async () => (await api.students(cid)).filter((x) => x.status === "active");
  const finish = (students) => { sent.current = null; setUnsure(false); setText(""); setLook(null); setMade(students); freshBoth(); };
  /** An Add without an answer: the class itself says what happened. The server makes all of a list or nothing, and refuses a list
      whose count of students is not the one of the preview, so the same press can never add anybody twice.
      @returns {sure: false} still no answer; otherwise `in`: students of the list who are in the class now, `all`: every one of them */
  const settle = async () => {
    const want = [...sent.current];
    try {
      const mine = (await here()).filter((x) => { const i = known.current.has(x.id) ? -1 : want.indexOf(x.display_name); if (i >= 0) want.splice(i, 1); return i >= 0; });
      setUnsure(false);
      if (!want.length) finish(mine); else sent.current = null;
      return { sure: true, all: !want.length, in: mine };
    } catch { setUnsure(true); setError("Snow Day did not answer, so we do not know yet whether the students were added. Check the internet, then press “Look again”."); return { sure: false }; }
  };
  const NOBODY = "Snow Day did not answer, and nobody was added. You can press Add again.";
  const again = async (r) => { await check(); setError(r.in.length ? `Already in the class now: ${r.in.map((x) => x.display_name).join(", ").replace(/\.$/, "")}. Leave them out, and check the rest once more.` : "The class changed while you were looking. This is the new list: please check it once more."); };
  const lookAgain = async () => { setError(""); const r = await settle(); if (r.sure && !r.all) { if (r.in.length) await again(r); else setError(NOBODY); } };
  const check = async (names = text) => {
    setError("");
    if (!names.trim()) { setLook(null); setError(one ? "Type a name." : "Paste or type at least one name."); return; }
    try { const now = await here(), l = await calls().check(cid, names); known.current = new Set(now.map((x) => x.id)); setLook(l); }
    catch (e) { setLook(null); setError(sayError(e)); }
  };
  const leaveOut = (line) => { const rest = lines.filter((_, i) => i !== line - 1).join("\n"); setText(rest); return check(rest); };
  const add = async () => {
    setError("");
    sent.current = look.names.map((n) => n.display_name);
    try { finish((await calls().make(cid, text, look.students)).students); }
    catch (e) {
      const lost = isLost(e);
      if (!lost && e.code !== "roster_changed" && e.code !== "invalid") { sent.current = null; setError(sayError(e)); return; }
      const r = await settle();          // "roster_changed" may also be the echo of an Add that arrived after all
      if (r.sure && !r.all) { if (lost && !r.in.length) setError(NOBODY); else await again(r); }
    }
  };
  if (made) return html`<${Dialog} title=${plural(made.length, "student is", "students are") + " in the class"} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Later</${Button}><${Button} kind="main" onClick=${() => onPrint(made.map((x) => x.id), "")}>${made.length === 1 ? "Print the card" : "Print the cards"}</${Button}>`}>
    <p>${made.length === 1 ? "The card is ready." : "Their cards are ready."} Print ${made.length === 1 ? "it" : "them"}, cut ${made.length === 1 ? "it" : "them"} out and hand ${made.length === 1 ? "it" : "them"} out. You can print again whenever you like.</p></${Dialog}>`;
  if (look) return html`<${Dialog} kind="pic-wide" title=${one ? "Is this right?" : "Check the names"} onClose=${onClose} foot=${unsure ? html`<${Button} kind="main" icon="fresh" onClick=${lookAgain}>Look again</${Button}>` : html`<${Button} onClick=${() => { setLook(null); setError(""); }}>${one ? "Change the name" : "Change the list"}</${Button}>
      <${Button} kind="main" icon="check" disabled=${wrong > 0 || !look.fits} onClick=${add}>${wrong ? "Add students" : `Add ${plural(many, "student")}`}</${Button}>`}>
    ${error && html`<p class="error box" role="alert">${error}</p>`}
    <p role="status">${wrong ? html`<b>${plural(wrong, "line", "lines")} cannot be used.</b> Leave ${wrong === 1 ? "it" : "them"} out, or change the list.` : html`<b>This is how ${many === 1 ? "the name" : "the names"} will appear.</b> Classmates see ${many === 1 ? "it" : "them"} like this. Last names are not kept.`}</p>
    ${!look.fits && html`<p class="error box">${look.seats_left ? `There is room for ${look.seats_left} more, and the list has ${many}. Leave some out, or raise “Most students” under “Code and class”.` : "This class is full. Take somebody out first, or raise “Most students” under “Code and class”."}</p>`}
    <ul class="pic-names">${look.names.map((n) => html`<li key=${n.line} class=${n.problem ? "bad" : ""}><div class="grow">${n.problem ? html`<b class="typed">${(lines[n.line - 1] || "").trim().slice(0, 60)}</b><small>${n.problem}</small>` : html`<b>${n.display_name}</b>${n.changed && html`<small>Another student has this name, so this one is different. The same student twice? Leave one out.</small>`}`}</div>
      ${!one && many > 1 && !unsure && html`<${IconButton} icon="x" label=${`Leave out ${n.display_name || "line " + n.line}`} onClick=${() => leaveOut(n.line)} />`}</li>`)}</ul></${Dialog}>`;
  const go = (e) => { e.preventDefault(); e.currentTarget.closest("dialog").querySelector(".btn.main").click(); };
  return html`<${Dialog} kind=${one ? "" : "pic-wide"} title=${one ? "Add one student" : "Add students"} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" onClick=${() => check()}>Next</${Button}>`}>
    ${one ? html`<form onSubmit=${go}><${Field} label="Name" hint="First name and last name, or first name and last initial. Only the initial is kept." value=${text} error=${error} onInput=${(v) => { setText(v); setError(""); }} maxlength="100" autocomplete="off" spellcheck="false" data-first="1" /></form>`
      : html`<div class="field pic-list"><label for=${id}>Names, one on each line</label><textarea data-tour="paste-names" id=${id} rows="9" value=${text} placeholder=${"Rivera, Maya\nSam Okafor\nLee W."} autocomplete="off" spellcheck="false" data-first="1" aria-invalid=${error ? "true" : null} aria-describedby=${id + "h"}
          onInput=${(e) => { setText(e.currentTarget.value); setError(""); }}></textarea>
        <p class="hint" id=${id + "h"}>From a spreadsheet: copy the column with the names and paste it here. “Rivera, Maya” and “Maya Rivera” both become “Maya R.” Please leave out email addresses.</p>
        ${error && html`<p class="error" role="alert">${error}</p>`}</div>`}
    <p class="hint"><${Icon} n="lock" s="14" /> We keep the first name and the last initial. Nothing is saved until you have seen the list.</p></${Dialog}>`;
}
