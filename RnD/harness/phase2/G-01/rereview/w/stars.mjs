import { loadGame } from "../clone/tests/lib/game.mjs";
const G = loadGame().SD.Games;
for (const max of [3, 5]) for (const n of [3, 4, 5, 6, 8]) console.log(`max ${max} stars, ${n} questions:`, Array.from({ length: n + 1 }, (_, r) => `${r}→${G.starsFor(r, n, max)}`).join("  "));
