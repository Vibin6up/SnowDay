/* The class on screen: getting it, keeping it fresh, and changes that show at once. */
import { S, api, set } from "./state.js";
import { putClass } from "./class-api.js";

export async function openRoom(cid) {
  const room = { cid, info: null, students: [], settings: null, busy: 0, error: null };
  set({ room, child: null, undo: null });
  try {
    const [info, students, settings] = await Promise.all([api.oneClass(cid), api.students(cid), api.classSettings(cid)]);
    Object.assign(room, { info, students, settings });
    if (S.room === room) putClass(info);
  } catch (e) { room.error = e; if (S.room === room) set({}); }
}
/** A fresh list, unless a change is on its way: its answer is newer than this one. */
export async function freshRoom() {
  const room = S.room;
  if (!room || room.busy) return;
  const mark = room.mark;
  try {
    const [info, students] = await Promise.all([api.oneClass(room.cid), api.students(room.cid)]);
    if (S.room === room && !room.busy && room.mark === mark) { room.students = students; putClass(info); }
  } catch { /* the line at the top says when there is no connection */ }
}
/** Show a change at once, send it, and put things right if the server says no. */
export async function change(sid, next, send) {
  const room = S.room, before = room.students.find((s) => s.id === sid);
  const put = (s) => { room.students = room.students.map((x) => (x.id === sid ? s : x)); set({}); };
  room.busy++; room.mark = {};
  put({ ...before, ...next });
  try { const r = await send(); if (r && r.student) put(r.student); return r; }
  catch (e) { put(before); throw e; }
  finally { room.busy--; if (!room.busy) freshRoom(); }
}

/** Opens one student's private panel (student.js draws it). */
export async function openChild(sid) {
  const child = { sid, data: null, error: null, wait: Promise.resolve(), n: 0 };
  set({ child });
  try { child.data = await api.child(S.room.cid, sid); } catch (e) { child.error = e; }
  if (S.child === child) set({});
}
/** A parent's own class: a family class, where the parent agrees for each child (consent.js). The server decides; this only picks the screens. */
export const atHome = () => !!S.me && S.me.user.role === "parent" && !!S.room && !!S.room.info && S.room.info.my_role === "owner" && !(S.room.home && !S.room.home.needed);
export const draftOf = (cid) => S.drafts[cid] || { set: {}, skills: {} };
export const draftSize = (d) => Object.keys(d.set).length + Object.keys(d.skills).length;
