/* One class: its name and code at the top, then students, settings, or the class itself. */
import { useEffect } from "./vendor/hooks.js";
import { draftOf, draftSize, freshRoom, openRoom } from "./room.js";
import { S, set, toast, usePoll, useS } from "./state.js";
import { Button, Icon, Loading, Trouble, html, lazy, withLooks } from "./ui.js";
import { Tip, copyText, joinLink } from "./windows.js";
import { Roster } from "./roster.js";
import { labelOf, valueWord } from "./words.js";

const ClassSettings = lazy(() => withLooks(import("./settings.js")).then((m) => m.ClassSettings));
const CardsBar = lazy(() => import("./pictures-kit.js").then((k) => k.looksReady(import("./pictures-class.js"))).then((m) => m.CardsBar));
const LinksBar = lazy(() => withLooks(import("./links.js")).then((m) => m.LinksBar));
const Setup = lazy(() => withLooks(import("./setup.js")).then((m) => m.Setup));
const Reports = lazy(() => import("./reports/index.js").then((m) => m.ready()));
const LiveStreet = lazy(() => withLooks(import("./live_street.js")).then((m) => m.LiveStreet));
// Effective neighborhoods mode ("off" | "saved" | "live") without eagerly loading live_street.js.
function neighborhoodsMode(room, boot) {
  const r = room && (room.flags || (room.info && room.info.flags));
  if (r && typeof r.neighborhoods === "string") return r.neighborhoods;
  const raw = room && room.info && room.info.flags_json;
  if (typeof raw === "string" && raw.trim()) { try { const p = JSON.parse(raw); if (p && typeof p.neighborhoods === "string") return p.neighborhoods; } catch { /* ignore */ } }
  return (boot && boot.flags && typeof boot.flags.neighborhoods === "string") ? boot.flags.neighborhoods : (boot && typeof boot.neighborhoods === "string" ? boot.neighborhoods : "off");
}
// Drawn here and not in ui.js, which every first page loads.
const CHART = html`<svg class="i" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16M7 16v-5M12 16V5M17 16V8" /></svg>`;

export function ClassPage({ cid, tab }) {
  const s = useS();
  useEffect(() => { if (S.room && S.room.cid === cid && S.room.stay) { S.room.stay = false; freshRoom(); } else openRoom(cid); }, [cid]);
  usePoll(freshRoom, 15000);
  const room = s.room && s.room.cid === cid ? s.room : null;
  if (room && room.error) return html`<${Trouble} error=${room.error} retry=${() => openRoom(cid)}><a class="btn quiet" href="#/">My classes</a></${Trouble}>`;
  if (!room || !room.info) return html`<${Loading} what="Opening the class" />`;
  const c = room.info, canEdit = c.my_role !== "viewer" && c.status === "active", asks = room.students.filter((x) => x.status === "pending").length;
  const cards = c.login_mode && c.login_mode !== "google", streetOn = /^(saved|live)$/.test(neighborhoodsMode(room, s.boot));
  if (cards || c.google_waiting > 0) room.asksGoogle = true;          // stays for this visit: a window of it may be open when the last one is answered
  const link = (id, icon, text, more) => html`<a href=${`#/c/${cid}${id ? "/" + id : ""}`} aria-current=${tab === (id || "students") ? "page" : null}>${icon ? html`<${Icon} n=${icon} />` : CHART}${text}${more}</a>`;
  return html`<div class="class-head"><div class="class-name"><h1>${c.name}</h1><p>Grade ${c.grade}${c.room_number ? ` · Room ${c.room_number}` : ""}${c.my_role === "viewer" ? " · You can look, not change" : ""}</p>${tab === "students" && c.status === "active" && html`<${Everyone} settings=${room.settings} />`}</div>
      ${c.code && html`<div class="code-tile" data-tour="class-code"><div><small>${c.join_mode === "locked" ? html`<${Icon} n="lock" s="13" /> Joining is locked` : "Class code"}</small><b class="code">${c.code}</b></div>
        <${Button} icon="copy" onClick=${() => copyText(joinLink(c.code), "The join link is copied.", toast)}>Copy link</${Button}><${Button} kind="main" icon="big" data-tour="show-big" onClick=${() => set({ big: cid })}>Show big</${Button}></div>`}</div>
    <nav class="tabbar" data-tour="class-tabs" aria-label="Parts of this class">${link("", "people", "Students", asks > 0 && html`<b class="count" title="Waiting to join">${asks}</b>`)}
      ${link("settings", "sliders", "Settings", draftSize(draftOf(cid)) > 0 && html`<b class="count" title="Changes that are not saved">!</b>`)}${link("setup", "door", "Code and class")}${link("reports", "", "Reports")}${streetOn && link("street", "home", "Live Street")}</nav>
    ${c.status !== "active" ? html`<section class="card empty"><h2>This class is archived</h2><p>Bring it back from “My classes” to use it again.</p><a class="btn main" href="#/">My classes</a></section>`
      : tab === "settings" ? html`<${ClassSettings} canEdit=${canEdit} />` : tab === "reports" ? html`<${Reports} room=${c} />` : tab === "street" && streetOn ? html`<${LiveStreet} canEdit=${canEdit} room=${room} />` : tab === "setup" ? html`<${Setup} canEdit=${canEdit} />` : html`${room.asksGoogle && html`<${LinksBar} quiet canEdit=${canEdit} />`}${cards && html`<${CardsBar} />`}<${Roster} canEdit=${canEdit} onBig=${() => set({ big: cid })} />`}`;
}

/** What everyone has, in one line. Nothing in it says how hard the questions are. */
function Everyone({ settings }) {
  const parts = ["appearance_grade", "subject_mode", "qCount", "roamLimit"].map((key) => { const item = settings.list.find((i) => i.key === key); return item && settings.settings[key] ? [labelOf(item), (key === "appearance_grade" ? "Grade " : "") + valueWord(item, settings.settings[key].value)] : null; }).filter(Boolean);
  return html`<dl class="everyone" aria-label="The whole class">${parts.map(([k, v]) => html`<div key=${k}><dt class=${k === "Grade Level" ? "has-tip" : null}>${k}:${k === "Grade Level" && html`<${Tip} id="gradeall" about=${k}>Affects player appearance</${Tip}>`}</dt><dd>${v}</dd></div>`)}</dl>`;
}
