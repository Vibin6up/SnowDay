/* The one command to run before merging:   npm run verify
     check   every script parses; the question generators, the standards table and server/catalog.json hold (CHECKS below)
     test    tests/*.test.mjs (Node's own test runner), and the browser driver's self-tests: a broken run must never pass (tools/qa/selftest.py)
     smoke   the whole game in headless Chrome, every game played to its end (tools/smoke.py)
     extra   longer browser checks: every tools/test_*.py. Not part of the default run.
   npm run verify -- check test     only these steps       npm run verify -- all     all four
   Every step runs even when an earlier one failed; the parts of "check", and those of "test", run side by side. The exit code is 1 if any failed. No packages to install.
   Stopping it (Ctrl-C, kill, even kill -9) also stops the step that is running and its browsers. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STEPS = ["check", "test", "smoke", "extra"];
let want = process.argv.slice(2);
if (want.includes("all")) want = STEPS;
if (!want.length) want = ["check", "test", "smoke"];
const unknown = want.filter((w) => !STEPS.includes(w));
if (unknown.length) { console.error(`verify: unknown step ${unknown.join(", ")}. Choose from ${STEPS.join(", ")}, all`); process.exit(2); }

const children = new Set();
/** Runs a command in its own process group; what it prints goes to out, or straight to the screen. Our end of its input stays open: when we are
    gone, however, tools/shot.py sees it close and stops. */
const run = (out, cmd, ...args) => new Promise((done) => {
  const child = spawn(cmd, args, { cwd: ROOT, detached: true, stdio: ["pipe", out ? "pipe" : "inherit", out ? "pipe" : "inherit"], env: { ...process.env, ...(cmd === "python3" ? { SD_STOP_WITH_STDIN: "1" } : {}) } });
  children.add(child);
  if (out) for (const s of [child.stdout, child.stderr]) s.on("data", (d) => out.push(d));
  child.stdin.on("error", () => {});
  child.on("error", (e) => { children.delete(child); (out || process.stderr)[out ? "push" : "write"](`${cmd} did not start: ${e.message}\n`); done(false); });
  child.on("exit", () => children.delete(child));      // its number may belong to somebody else from now on
  child.on("close", (code) => done(code === 0));
});
for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(sig, () => {
  for (const child of children) if (child.pid) try { process.kill(-child.pid, "SIGKILL"); } catch (e) { /* already gone */ }
  console.error("verify: stopped"); process.exit(code);
});
const files = (dir, ext) => (fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir), { recursive: true }) : [])
  .map((f) => path.join(dir, f)).filter((f) => f.endsWith(ext)).sort();

async function syntax(out) {
  let ok = true, n = 0;
  for (const f of files("js", ".js")) {   // the game: plain scripts
    n++;
    try { new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }); }
    catch (e) { ok = false; out.push(String(e.stack).split("\n    at ")[0] + "\n"); }
  }
  const modules = [...files("teach", ".js"), ...files("tools", ".mjs"), ...files("tests", ".mjs")]; n += modules.length;
  await Promise.all(Array.from({ length: 4 }, async () => { while (modules.length) if (!await run(out, process.execPath, "--check", modules.shift())) ok = false; }));
  out.push(`syntax: ${n} scripts ${ok ? "parse" : "checked, some do not parse"}\n`);
  return ok;
}
function unitTests(out) {
  const list = files("tests", ".test.mjs");
  if (!list.length) { out.push("no tests/*.test.mjs found\n"); return false; }   // node --test would call that a pass
  return run(out, process.execPath, "--test", "--test-reporter=dot", ...list);
}
// Checkers that work on a fresh copy with a short history (GitHub checks out only the last commit).
const CHECKS = [
  [process.execPath, "tools/check_skills.mjs"],
  [process.execPath, "tests/check_steps.mjs"],
  [process.execPath, "tests/check_words.mjs"],
  [process.execPath, "tools/check_standards.mjs", "--quiet"],
  ["python3", "tools/export_catalog.py", "--check"]   // ids and prices. After a wanted change: run it without --check
];
const JOBS = {
  check: [["syntax", syntax], ...CHECKS.map((c) => [c[1], (out) => run(out, ...c)])],
  test: [["unit tests", unitTests], ["driver self-tests", (out) => run(out, "python3", "tools/qa/selftest.py")]],
  smoke: [["smoke", (out) => run(out, "python3", "tools/smoke.py")]],
  extra: files("tools", ".py").filter((f) => /^test_/.test(path.basename(f))).map((f) => [f, (out) => run(out, "python3", f)])
};

/* Parts that sometimes fail for no fault of the change being tested: "smoke/delivery": "what is seen, and who is on it". A last resort:
   it changes no result, it only says so on the last line. Keep it empty: find the cause instead. */
const KNOWN_FLAKY = {};
/** The names of what failed. The smoke run is one step of many parts, and its results.json says which. */
function failedParts(name, since) {
  if (name !== "smoke") return [name];
  try {
    const f = path.join(ROOT, "test-results/smoke/results.json");
    if (fs.statSync(f).mtimeMs < since) return [name];   // of an earlier run: this one stopped before it wrote its own
    const stages = [...new Set(JSON.parse(fs.readFileSync(f, "utf8")).problems.map((p) => "smoke/" + p[0]))];
    return stages.length ? stages : [name];
  } catch (e) { return [name]; }
}

const results = [], failed = [], start = Date.now(), secs = (t) => ((Date.now() - t) / 1000).toFixed(1).padStart(6) + " s";
async function part([name, job], out) {
  if (!out) console.log(`\n== ${name}`);
  const t0 = Date.now(), ok = await job(out);
  if (out) { console.log(`\n== ${name}`); process.stdout.write(Buffer.concat(out.map((d) => Buffer.from(d)))); }
  results.push(`${ok ? "ok  " : "FAIL"} ${name.padEnd(28)} ${secs(t0)}`);
  if (!ok) { process.exitCode = 1; failed.push(...failedParts(name, t0)); }
}
for (const step of STEPS.filter((s) => want.includes(s))) {
  if (step === "check" || step === "test") await Promise.all(JOBS[step].map((j) => part(j, [])));
  else for (const j of JOBS[step]) await part(j);
}
console.log("\n== result\n" + results.join("\n") + `\n${process.exitCode ? "FAIL" : "ok  "} ${"all".padEnd(28)} ${secs(start)}`);
if (failed.length) console.log("failed: " + failed.map((p) => p + (Object.hasOwn(KNOWN_FLAKY, p) ? ` (KNOWN FLAKY: ${KNOWN_FLAKY[p]})` : " (not on the known-flaky list)")).join(", "));
