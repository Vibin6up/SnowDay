/* The owner's calls by name (server/INTERFACE.md, "Approving adults, and the owner's controls"). Only the owner's page loads this
   file; the few calls of its first screen stand in owner-office.js. */
import { api } from "./state.js";
import { desk } from "./owner-office.js";

const id = encodeURIComponent;
Object.assign(desk, api.more((call) => ({
  find: (what) => call("POST", "/owner/users/find", what),
  account: (uid) => call("GET", `/owner/users/${id(uid)}`),
  removeEmpty: (uid) => call("POST", `/owner/users/${id(uid)}/remove-empty`, {}),
  signOutAll: (uid) => call("POST", `/owner/users/${id(uid)}/logout-all`, {}),

  codes: () => call("GET", "/owner/teacher-codes").then((r) => r.teacher_codes),
  code: (n) => call("GET", `/owner/teacher-codes/${id(n)}`),
  makeCode: (body) => call("POST", "/owner/teacher-codes", body),
  stopCode: (n) => call("POST", `/owner/teacher-codes/${id(n)}/revoke`, {}),

  presets: () => call("GET", "/owner/preassignments").then((r) => r.preassignments),
  makePreset: (body) => call("POST", "/owner/preassignments", body),
  dropPreset: (n) => call("DELETE", `/owner/preassignments/${id(n)}`, {}),

  rules: () => call("GET", "/owner/domain-rules").then((r) => r.rules),
  makeRule: (body) => call("POST", "/owner/domain-rules", body),
  dropRule: (n) => call("DELETE", `/owner/domain-rules/${id(n)}`, {}),

  schools: () => call("GET", "/owner/schools").then((r) => r.schools),
  makeSchool: (name) => call("POST", "/owner/schools", { name }).then((r) => r.school),
  nameSchool: (n, name) => call("PATCH", `/owner/schools/${id(n)}`, { name }).then((r) => r.school),
  dropSchool: (n) => call("DELETE", `/owner/schools/${id(n)}`, {}),
  health: () => call("GET", "/owner/health"),
  takeApart: (uid) => call("POST", `/owner/users/${id(uid)}/take-apart`, {}),

  flags: () => call("GET", "/owner/flags"),
  setFlags: (part) => call("PUT", "/owner/flags", part),
  raw: call                                    // for owner-contract.js alone
})));
