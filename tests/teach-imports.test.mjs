/* The teacher and owner pages (teach/) have no bundler to notice a mistake between files. Two of them would only show in a browser, on the
   screen that has them: a name imported from a file that does not export it, and an icon that windows.js adds, drawn by a screen that does
   not bring windows.js along. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TOP = join(dirname(dirname(fileURLToPath(import.meta.url))), "teach");
const files = readdirSync(TOP, { recursive: true }).map(String).filter((f) => f.endsWith(".js") && !f.includes("vendor")).map((f) => join(TOP, f));
const text = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
const imports = (f) => [...(text.get(f) || "").matchAll(/^import (?:\{([^}]*)\} from )?"(\.[^"]+)";/gm)].map((m) => ({ names: (m[1] || "").split(",").map((x) => x.trim().split(" as ")[0]).filter(Boolean), from: join(dirname(f), m[2]) }));
const exported = (t) => new Set([...t.matchAll(/^export (?:async )?(?:function|class) (\w+)/gm)].map((m) => m[1]).concat([...t.matchAll(/^export (?:const|let) (.*)/gm)].flatMap((m) => [...m[1].matchAll(/(\w+) = /g)].map((x) => x[1]))).concat([...t.matchAll(/^export \{([^}]*)\}/gm)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(" as ").pop()))));
const brings = (f, seen = new Set()) => { if (!seen.has(f)) { seen.add(f); for (const i of imports(f)) brings(i.from, seen); } return seen; };
const WINDOWS = join(TOP, "js", "windows.js");

test("every imported name is exported where it is asked for", () => {
  for (const f of files) for (const { names, from } of imports(f)) {
    if (from.includes("vendor")) continue;
    assert.ok(text.has(from), `${relative(TOP, f)}: no file ${relative(TOP, from)}`);
    const has = exported(text.get(from));
    for (const n of names) assert.ok(has.has(n), `${relative(TOP, f)}: ${relative(TOP, from)} does not export ${n}`);
  }
});

test("an icon of windows.js is only drawn where windows.js is loaded", () => {
  const late = [...text.get(WINDOWS).match(/Object\.assign\(ICONS, \{([\s\S]*?)\n\}\);/)[1].matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  assert.ok(late.length > 4);
  const draws = new RegExp(`(?:\\bicon[=:] ?|\\bn=)(?:"(?:${late.join("|")})"|\\$?\\{?[^\`>;]{0,60}\\? "\\w+" : "(?:${late.join("|")})"|[^\`>;]{0,60}\\? "(?:${late.join("|")})" :)`);
  for (const f of files) if (f !== WINDOWS && draws.test(text.get(f))) assert.ok(brings(f).has(WINDOWS), `${relative(TOP, f)} draws ${text.get(f).match(draws)[0]}`);
});

test("no first page brings windows.js or class-api.js along", () => {
  for (const f of ["main", "owner-main", "shell", "owner-shell", "classes", "owner-home", "signin"]) {
    const all = brings(join(TOP, "js", f + ".js"));
    assert.ok(!all.has(WINDOWS) && !all.has(join(TOP, "js", "class-api.js")), f + ".js");
  }
});
