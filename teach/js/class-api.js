/* One class and its students: the calls, how a changed class is kept, and how a student is named on screen. No first page needs them: the files that do import this one,
   which adds the calls to `api`. The three "class" calls every page may need (classes, archive, more) stand in backend.js. */
import { S, api, go, set } from "./state.js";

Object.assign(api, api.more((call) => {
  const at = (cid, sid) => `/teacher/classes/${encodeURIComponent(cid)}` + (sid ? `/students/${encodeURIComponent(sid)}` : "");
  return {
    createClass: (body) => call("POST", "/teacher/classes", body),
    oneClass: (cid) => call("GET", at(cid)),
    changeClass: (cid, body) => call("PATCH", at(cid), body),
    newCode: (cid) => call("POST", at(cid) + "/regenerate-code", {}),
    restore: (cid) => call("POST", at(cid) + "/restore", {}),
    deleteClass: (cid, confirm) => call("DELETE", at(cid), { confirm }),

    students: (cid) => call("GET", at(cid) + "/students?status=all").then((r) => r.students),
    changeStudent: (cid, sid, body) => call("PATCH", at(cid, sid), body),
    admit: (cid, sid) => call("POST", at(cid, sid) + "/admit", {}),
    remove: (cid, sid) => call("POST", at(cid, sid) + "/remove", {}),
    move: (cid, sid, to) => call("POST", at(cid, sid) + "/move", { to_class: to }),

    classSettings: (cid) => call("GET", at(cid) + "/settings"),
    setAll: (cid, body) => call("PATCH", at(cid) + "/settings", body),
    child: (cid, sid) => call("GET", at(cid, sid) + "/settings"),
    changeChild: (cid, sid, body) => call("PATCH", at(cid, sid) + "/settings", body),
    clearChild: (cid, sid) => call("DELETE", at(cid, sid) + "/settings", {})
  };
}));

/** "Add students and print picture cards", from a page that is not the class page: the class gets picture cards, and its page opens the list to paste
    (pictures-class.js takes the number up). */
export const next = { add: "" };
export const mayCards = () => !!(S.boot && S.boot.picture_login) && S.me.user.role !== "parent";
export async function addWithCards(c) {
  if (!c.login_mode || c.login_mode === "google") putClass(await api.changeClass(c.id, { login_mode: "roster" }));
  next.add = c.id;
  if (location.hash === `#/c/${c.id}`) set({}); else go(`/c/${c.id}`);
}

/** The name to show, or "Student 4" while names are hidden. The number stays the same while the page is open. */
export function nameOf(s) {
  if (!S.hide) return s.display_name;
  const all = S.room ? S.room.students : [];
  return "Student " + (all.map((x) => x.id).sort().indexOf(s.id) + 1);
}

/** A class as the server has it now, for the list and the class on screen. */
export function putClass(c) {
  if (S.classes) S.classes.classes = S.classes.classes.some((x) => x.id === c.id) ? S.classes.classes.map((x) => (x.id === c.id ? { ...x, ...c } : x)) : [...S.classes.classes, c];
  if (S.room && S.room.cid === c.id) S.room.info = { ...S.room.info, ...c };
  set({});
}
