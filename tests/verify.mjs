/* The one command to run before merging:   npm run verify
     check   every script parses; every question generator holds its rules (CHECKS below)
     test    tests/*.test.mjs (Node's own test runner)
     smoke   the whole game in headless Chrome (tools/smoke.py)
     extra   longer browser checks: every tools/test_*.py. Not part of the default run.
   npm run verify -- check test     only these steps       npm run verify -- all     all four
   Every step runs even when an earlier one failed. The exit code is 1 if any failed. No packages to install. */
import { spawnSync } from "node:child_process";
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

const run = (cmd, ...args) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
  if (r.error) console.error(`${cmd} did not start: ${r.error.message}`);
  return r.status === 0;
};
const files = (dir, ext) => (fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir), { recursive: true }) : [])
  .map((f) => path.join(dir, f)).filter((f) => f.endsWith(ext)).sort();

function syntax() {
  let ok = true, n = 0;
  for (const f of files("js", ".js")) {   // the game: plain scripts
    n++;
    try { new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }); }
    catch (e) { ok = false; console.error(String(e.stack).split("\n    at ")[0]); }
  }
  for (const f of [...files("teach", ".js"), ...files("tools", ".mjs"), ...files("tests", ".mjs")]) {   // modules
    n++; if (spawnSync(process.execPath, ["--check", f], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] }).status !== 0) ok = false;
  }
  console.log(`syntax: ${n} scripts ${ok ? "parse" : "checked, some do not parse"}`);
  return ok;
}
// Checkers that need nothing but the files: no arguments, no git history (GitHub checks out only the last commit).
const CHECKS = ["tools/check_skills.mjs"];
const JOBS = {
  check: [["syntax", syntax], ...CHECKS.map((f) => [f, () => run(process.execPath, f)])],
  test: [["unit tests", () => run(process.execPath, "--test", "--test-reporter=dot", "tests/**/*.test.mjs")]],
  smoke: [["smoke", () => run("python3", "tools/smoke.py")]],
  extra: files("tools", ".py").filter((f) => /^test_/.test(path.basename(f))).map((f) => [f, () => run("python3", f)])
};

const results = [];
for (const step of STEPS.filter((s) => want.includes(s))) for (const [name, job] of JOBS[step]) {
  console.log(`\n== ${name}`);
  const t0 = Date.now(), ok = job();
  results.push({ name, ok, secs: ((Date.now() - t0) / 1000).toFixed(1) });
}
console.log("\n== result");
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name.padEnd(28)} ${r.secs.padStart(6)} s`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
