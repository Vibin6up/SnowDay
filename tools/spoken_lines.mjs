#!/usr/bin/env node
/* Writes content/items/k/spoken-lines.md, the recording sheet of the picture questions, from js/skills/pictures.js.
   Usage: node tools/spoken_lines.mjs [--check]     --check changes nothing; exit 1 when the file is out of date */
import fs from "node:fs";
import path from "node:path";
import { loadGame, pageScripts, ROOT } from "../tests/lib/game.mjs";

const FILE = path.join(ROOT, "content/items/k/spoken-lines.md");
export function sheet() {
  const { SD } = loadGame({ files: pageScripts().concat("js/skills/picture_art.js", "js/skills/pictures.js") });
  const all = SD.PicItems.spoken(), parts = [...new Set(all.map((x) => x.part))];
  const about = {
    Lines: "Say each one as a whole, warm and calm. \"and\" and \"Take away\" are said between two numbers: \"2\", \"and\", \"1\", \"How many altogether?\".",
    Numbers: "Flat and complete, not like counting. They are used alone (\"7\") and in a row (\"4\", \"5\", \"6\").",
    Shapes: "", "Picture words": "Clearly, at normal speed, the first sound easy to hear.",
    "Letter names": "These are Part B of the letter recordings (RnD/23-phoneme-recording-plan.md) under the same codes: nothing to record twice."
  };
  return ["# Everything the picture questions say", "",
    `Written by \`node tools/spoken_lines.mjs\` from js/skills/pictures.js; do not edit by hand. ${all.length} entries.`, "",
    "The computer's voice says these until a recording with the same id is approved: put `<id>.mp3` in assets/audio/phonemes/ and",
    "list it in index.json there. A question uses recordings only when all of its lines and words have one.", "",
    "The letter SOUNDS (A1 to A26) are not here: they are only ever recordings.",
    ...parts.flatMap((p) => { const l = all.filter((x) => x.part === p); return ["", `## ${p} (${l.length})`, "", ...(about[p] ? [about[p], ""] : []), "| Id | Say |", "|---|---|", ...l.map((x) => `| ${x.id} | ${x.say} |`)]; }), ""].join("\n");
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const now = sheet();
  if (process.argv.includes("--check")) { if (!fs.existsSync(FILE) || fs.readFileSync(FILE, "utf8") !== now) { console.error("spoken-lines.md is out of date: node tools/spoken_lines.mjs"); process.exit(1); } }
  else { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, now); console.log(path.relative(ROOT, FILE)); }
}
