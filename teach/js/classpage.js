/* One class: its name and code at the top, then students, settings, or the class itself. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, freshRoom, openRoom, toast, usePoll, useS } from "./state.js";
import { Button, Icon, Loading, Trouble, copyText, html, joinLink, lazy } from "./ui.js";
import { ShowBig } from "./big.js";
import { Roster } from "./roster.js";
import { ClassSettings, draftSize } from "./settings.js";

const Setup = lazy(() => import("./setup.js").then((m) => m.Setup));

export function ClassPage({ cid, tab }) {
  const s = useS(), [big, setBig] = useState(false);
  useEffect(() => { openRoom(cid); }, [cid]);
  usePoll(freshRoom, 15000);
  const room = s.room && s.room.cid === cid ? s.room : null;
  if (room && room.error) return html`<${Trouble} error=${room.error} retry=${() => openRoom(cid)}><a class="btn quiet" href="#/">My classes</a></${Trouble}>`;
  if (!room || !room.info) return html`<${Loading} what="Opening the class" />`;
  const c = room.info, canEdit = c.my_role !== "viewer" && c.status === "active", asks = room.students.filter((x) => x.status === "pending").length;
  const link = (id, icon, text, more) => html`<a href=${`#/c/${cid}${id ? "/" + id : ""}`} aria-current=${tab === (id || "students") ? "page" : null}><${Icon} n=${icon} />${text}${more}</a>`;
  return html`<div class="class-head"><div class="class-name"><h1>${c.name}</h1><p>Grade ${c.grade}${c.room_number ? ` · Room ${c.room_number}` : ""}${c.my_role === "viewer" ? " · You can look, not change" : ""}</p></div>
      ${c.code && html`<div class="code-tile"><div><small>${c.join_mode === "locked" ? html`<${Icon} n="lock" s="13" /> Joining is locked` : "Class code"}</small><b class="code">${c.code}</b></div>
        <${Button} icon="copy" onClick=${() => copyText(joinLink(c.code), "The join link is copied.", toast)}>Copy link</${Button}><${Button} kind="main" icon="big" onClick=${() => setBig(true)}>Show big</${Button}></div>`}</div>
    <nav class="tabbar" aria-label="Parts of this class">${link("", "people", "Students", asks > 0 && html`<b class="count" title="Waiting to join">${asks}</b>`)}
      ${link("settings", "sliders", "Settings", draftSize(cid) > 0 && html`<b class="count" title="Changes that are not saved">!</b>`)}${link("setup", "door", "Code and class")}</nav>
    ${c.status !== "active" ? html`<section class="card empty"><h2>This class is archived</h2><p>Bring it back from “My classes” to use it again.</p><a class="btn main" href="#/">My classes</a></section>`
      : tab === "settings" ? html`<${ClassSettings} canEdit=${canEdit} />` : tab === "setup" ? html`<${Setup} canEdit=${canEdit} />` : html`<${Roster} canEdit=${canEdit} onBig=${() => setBig(true)} />`}
    ${big && html`<${ShowBig} cid=${cid} onClose=${() => setBig(false)} />`}`;
}
