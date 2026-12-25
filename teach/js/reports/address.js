/* What a report shows is written in the address, so a view can be bookmarked and Back works:
     #/c/<class>/reports/<view>[/<student>]?days=30&subject=math&...
   The filters stay when the view changes. Skills stand there by their codes, never by an id, which begins with a question level. */
import { useEffect, useState } from "../vendor/hooks.js";

export const PRESETS = [["today", "Today", 1], ["7", "Last 7 days", 7], ["30", "Last 30 days", 30], ["90", "Last 90 days", 90]];
const VIEWS = ["class", "skills", "map", "students", "student", "groups", "diff", "digest"], LISTS = ["skills", "levels", "students"], WORDS = ["subject", "game", "from", "to", "sort", "split"];
const DAY = /^20\d\d-\d\d-\d\d$/;

export function read() {
  const [path, q = ""] = location.hash.split("?"), [, cid, , view, sid] = path.replace(/^#\/?/, "").split("/"), p = new URLSearchParams(q);
  const a = { cid, view: VIEWS.includes(view) ? view : "class", sid: view === "student" ? sid || "" : "", big: p.get("big") === "1" };
  for (const k of LISTS) a[k] = (p.get(k) || "").split(",").filter(Boolean);
  for (const k of WORDS) a[k] = p.get(k) || "";
  a.days = p.get("days") || "30";
  if (DAY.test(a.from) && DAY.test(a.to)) a.days = "custom";
  else { a.from = a.to = ""; if (!PRESETS.some(([id]) => id === a.days)) a.days = "30"; }
  if (a.view === "student" && !a.sid) a.view = "students";
  return a;
}
export function write(a) {
  const p = new URLSearchParams();
  if (a.days === "custom") { p.set("from", a.from); p.set("to", a.to); } else if (a.days !== "30") p.set("days", a.days);
  for (const k of LISTS) if (a[k].length) p.set(k, a[k].join(","));
  for (const k of ["subject", "game", "sort", "split"]) if (a[k]) p.set(k, a[k]);
  if (a.big) p.set("big", "1");
  const q = p.toString().replace(/%2C/g, ",");
  return `#/c/${a.cid}/reports/${a.view}${a.view === "student" ? "/" + a.sid : ""}${q ? "?" + q : ""}`;
}

const watchers = new Set();
/** Changes part of the address without leaving the page or moving it. `quiet` leaves no step for Back (a sort order). */
export function turn(part, quiet) {
  const to = write({ ...read(), ...part });
  if (to === location.hash) return;
  history[quiet ? "replaceState" : "pushState"](null, "", to);
  for (const f of [...watchers]) f();
}
export function useAddress() {
  const [a, setA] = useState(read);
  useEffect(() => {
    const look = () => { if (/^#\/c\/[^/]+\/reports/.test(location.hash)) setA(read()); };
    watchers.add(look); addEventListener("popstate", look); addEventListener("hashchange", look);
    look();
    return () => { watchers.delete(look); removeEventListener("popstate", look); removeEventListener("hashchange", look); };
  }, []);
  return a;
}

export const plusDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** The first and the last day that were asked for. today: the school day of the class, from the server. */
export function range(a, today) {
  if (a.days === "custom") return [a.from, a.to];
  return [plusDays(today, 1 - PRESETS.find(([id]) => id === a.days)[2]), today];
}
/** The filters as the server wants them. safe: the form for a projector, which knows no students and no question levels. */
export function query(a, today, { safe, one, more } = {}) {
  const p = new URLSearchParams(), [from, to] = range(a, today);
  p.set("from", from); p.set("to", to);
  if (a.subject) p.set("subject", a.subject);
  if (a.skills.length) p.set("skills", a.skills.join(","));
  if (a.game) p.set("game", a.game);
  if (!safe && a.levels.length) p.set("levels", a.levels.join(","));
  if (!safe && !one && a.students.length) p.set("students", a.students.join(","));
  if (safe) p.set("safe", "1");
  for (const [k, v] of Object.entries(more || {})) p.set(k, v);
  return "?" + p.toString().replace(/%2C/g, ",");
}
export const filtered = (a, safe) => !!(a.subject || a.game || a.skills.length || !safe && (a.levels.length || a.view !== "student" && a.students.length));
export const NO_FILTERS = { subject: "", game: "", skills: [], levels: [], students: [] };
