/* Every file the game names is really there: scripts, styles, fonts, models, textures and recorded voices. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadGame } from "./lib/game.mjs";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const walk = (dir, ext) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => f.endsWith(ext)).map((f) => path.posix.join(dir, f.split(path.sep).join("/")));
const local = (u) => u && !/^(data:|blob:|https?:|\/\/|#)/.test(u);
function present(list, from) {
  assert.ok(list.length, "found no paths in " + from);
  // same letter case too: the web server cares, some computers do not
  const missing = [...new Set(list)].filter((f) => { const d = path.join(ROOT, path.dirname(f)); return !fs.existsSync(d) || !fs.readdirSync(d).includes(path.basename(f)); });
  assert.deepEqual(missing, [], "missing files named in " + from);
}

test("index.html", () => {
  const html = read("index.html").replace(/<!--[\s\S]*?-->/g, "");
  present([...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1].split(/[?#]/)[0]).filter(local), "index.html");
});
test("css url(...): fonts and pictures", () => {
  const found = [];
  for (const f of walk("css", ".css")) for (const m of read(f).matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/g)) {
    const u = (m[1] ?? m[2] ?? m[3]).split(/[?#]/)[0];
    if (local(u)) found.push(path.posix.join(path.posix.dirname(f), u));
  }
  present(found, "css/");
});
test("paths written in the scripts", () => {
  const found = [];
  for (const f of walk("js", ".js")) for (const m of read(f).matchAll(/["'`](assets\/[^"'`$\s]+\.[a-z0-9]{2,5})["'`]/g)) found.push(m[1]);
  present(found, "js/");
});
test("the model list", () => present([...loadGame().SD.Assets.MANIFEST], "SD.Assets.MANIFEST"));
test("the recorded voices", () => {
  const found = [], look = (o) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === "object") look(v); else if (k === "path") found.push(v); };
  look(JSON.parse(read("assets/audio/voices/manifest.json")));
  present(found, "assets/audio/voices/manifest.json");
});
