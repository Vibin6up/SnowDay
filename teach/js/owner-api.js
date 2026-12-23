/* The owner's calls by name (server/INTERFACE.md, "Approving adults, and the owner's controls"). Only the owner's page loads this file. */
const id = encodeURIComponent;
export const ownerCalls = (call) => ({
  pending: () => call("GET", "/owner/pending"),
  approve: (uid) => call("POST", `/owner/pending/${id(uid)}/approve`, {}),
  deny: (uid) => call("POST", `/owner/pending/${id(uid)}/deny`, {}),

  find: (what) => call("POST", "/owner/users/find", what),
  account: (uid) => call("GET", `/owner/users/${id(uid)}`),
  change: (uid, part) => call("PATCH", `/owner/users/${id(uid)}`, part),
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

  flags: () => call("GET", "/owner/flags").then((r) => r.flags),
  setFlags: (part) => call("PUT", "/owner/flags", part).then((r) => r.flags)
});
