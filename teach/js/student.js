/* One student's private panel. Every choice is saved at once and can be undone. What is said about it stays neutral ("Saved
   for Maya"), because the message can outlive the panel on a projector. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, didIt, nameOf, oops, sayError, set, useS } from "./state.js";
import { Button, Dialog, Icon, Loading, html, plural } from "./ui.js";
import { choosable, isPrivate, valueWord } from "./words.js";
import { PrivateHint, Row, Sections, Tabs } from "./settings.js";
import { Skills } from "./skills.js";

const find = (sid) => S.room && S.room.students.find((x) => x.id === sid);
const ownOf = (d) => Object.values(d.settings).filter((x) => x.own !== null).length + d.skills.filter((k) => k.from === "child").length + d.skills.filter((k) => k.extra_grade).length;

export async function openChild(sid) {
  const child = { sid, data: null, error: null, wait: Promise.resolve(), n: 0 };
  set({ child });
  try { child.data = await api.child(S.room.cid, sid); } catch (e) { child.error = e; }
  if (S.child === child) set({});
}

/** Shows the new answer in the panel and in the list behind it. */
function put(child, data) {
  child.data = data;
  const s = find(child.sid);
  if (s) { s.own_settings = ownOf(data); s.appearance_grade = data.settings.appearance_grade.value; }
  set({});
}

/** Sends one change. `guess` draws it before the server has answered; changes go out one after the other. */
function send(child, body, back, guess) {
  const { cid } = S.room, room = S.room, s = find(child.sid), before = child.data, n = ++child.n;
  if (guess) { child.data = guess(before); set({}); }
  const work = child.wait.then(() => (body ? api.changeChild(cid, child.sid, body) : api.clearChild(cid, child.sid)));
  room.busy++; room.mark = {};
  child.wait = work.then((data) => {
    if (child.n === n) put(child, data);
    didIt(`Saved for ${nameOf(s)}.`, back && (async () => {
      const again = await api.changeChild(cid, child.sid, back);
      if (S.room && S.room.cid === cid) put(S.child && S.child.sid === child.sid ? S.child : { ...child }, again);
    }));
  }, async (e) => {
    if (child.n === n) { child.data = before; set({}); }
    oops(e, () => send(child, body, back, guess));
    if (e.status === 409 || e.status === 404) set({ child: null });
  }).finally(() => { room.busy--; });
  return child.wait;
}

export function StudentPanel({ canEdit, actions }) {
  const s = useS(), child = s.child, me = find(child.sid), [tab, setTab] = useState("settings"), d = child.data, close = () => set({ child: null });
  useEffect(() => { if (!me) close(); }, [!me]);
  if (!me) return null;
  const list = s.room.settings.list, change = (key, v) => {
    const now = d.settings[key], own = v === now.class_value ? null : v;              // the class's value: no value of its own needed
    return send(child, { set: { [key]: own } }, { set: { [key]: now.own } }, (x) => ({ ...x, settings: { ...x.settings, [key]: { ...now, value: v, own, from: own === null ? "class" : "child" } } }));
  };
  const row = (item) => { const x = d.settings[item.key], own = x.own !== null;
    return html`<${Row} key=${item.key} item=${item} value=${x.value} locked=${!canEdit} differs=${own ? valueWord(item, x.class_value) : undefined} onChange=${(v) => change(item.key, v)} note=${own && x.own !== x.value ? "It is switched off for the whole class, so it does not work now." : ""} onReset=${own && canEdit ? () => change(item.key, x.class_value) : null} />`; };
  const items = list.filter((i) => choosable(i, "child") && d && d.settings[i.key]), grades = items.filter((i) => /grade/.test(i.key)), count = d ? ownOf(d) : 0;
  const ruleOf = (id) => { const k = d.skills.find((x) => x.id === id); return k.from === "child" ? k.rule : null; };
  const setRules = (pairs) => {
    const ofClass = new Map(s.room.settings.skills.map((k) => [k.id, k.rule])), to = {}, back = {};
    for (const [id, r] of pairs) { to[id] = r === ofClass.get(id) ? null : r; back[id] = ruleOf(id); }
    return send(child, { skills: to }, { skills: back }, (x) => ({ ...x, skills: x.skills.map((k) => (k.id in to ? { ...k, rule: to[k.id] === null ? ofClass.get(k.id) : to[k.id], from: to[k.id] === null ? "class" : "child" } : k)) }));
  };
  const clearAll = () => {
    const back = { set: {}, skills: {}, extra: {} };
    for (const [k, x] of Object.entries(d.settings)) if (x.own !== null) back.set[k] = x.own;
    for (const k of d.skills) { if (k.from === "child") back.skills[k.id] = k.rule; if (k.extra_grade) back.extra[k.id] = k.extra_grade; }
    return send(child, null, back);
  };
  return html`<${Dialog} kind="drawer" title=${nameOf(me)} onClose=${close} foot=${d && canEdit && html`<span class="small">${count ? plural(count, "setting") + " of their own" : "Everything is as the class has it."}</span>
      <${Button} icon="undo" disabled=${!count} onClick=${clearAll}>Same as the class again</${Button}>`} head=${actions && actions(me)}>
    <${PrivateHint} />
    ${child.error ? html`<p class="error box" role="alert">${sayError(child.error)} <button type="button" class="link" onClick=${() => openChild(child.sid)}>Try again</button></p>` : !d ? html`<${Loading} what="Getting the settings" />` : html`
      <section class="three" aria-label="The three grades">${grades.map(row)}</section>
      <${Tabs} value=${tab} onPick=${setTab} tabs=${[["settings", "Settings"], ["support", "Supports"], ["skills", "Skills"]]} />
      ${tab === "skills" ? html`<${Skills} child skills=${d.skills} locked=${!canEdit} onRules=${setRules} onReset=${(id) => send(child, { skills: { [id]: null } }, { skills: { [id]: ruleOf(id) } })}
          onExtra=${(id, g) => send(child, { extra: { [id]: g } }, { extra: { [id]: (d.skills.find((k) => k.id === id) || {}).extra_grade || null } })} />`
        : html`<${Sections} card="plain" items=${items.filter((i) => !grades.includes(i) && (tab === "support") === isPrivate(i))} row=${row} />`}`}</${Dialog}>`;
}
