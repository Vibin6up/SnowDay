// Zero-install browser driver: headless Edge over the DevTools protocol (Node 22+ has a global WebSocket).
// Usage: node tools/shot.mjs steps.json            (steps file)
//        node tools/shot.mjs - < steps.json
// steps.json = { "url": "http://localhost:8123/", "w": 1920, "h": 1080, "outDir": "shots",
//   "steps": [ {"wait": 1500}, {"eval": "SD.App.startGame('sled')"}, {"shot": "sled.png"},
//              {"click": [960, 540]}, {"drag": [[900,600],[1100,600]]}, {"key": "ArrowLeft"},
//              {"down":[x,y]}, {"move":[x,y]}, {"up":[x,y]} (held-button pointer moves),
//              {"waitFor": "SD.App && SD.App.mode==='hub'", "timeout": 8000}, {"log": "SD.E.fps"} ] }
// Prints console errors/warnings and every {"log"} result. Exit code 1 if a page error happened.
// Output is capped (about 150 lines). Screenshots in headless Edge use software WebGL: fps numbers are NOT real.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const arg = process.argv[2];
const cfg = JSON.parse(arg === "-" || !arg ? fs.readFileSync(0, "utf8") : fs.readFileSync(arg, "utf8"));
const W = cfg.w || 1920, H = cfg.h || 1080, outDir = cfg.outDir || "shots";
fs.mkdirSync(outDir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sdshot-"));
const edge = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, `--window-size=${W},${H}`,
  "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--no-first-run", "about:blank"], { stdio: "ignore" });

let lines = 0; const MAX = 150;
const out = (s) => { s = String(s); if (s.length > 220) s = s.slice(0, 217) + "..."; if (lines++ < MAX) console.log(s); else if (lines === MAX + 1) console.log("[output capped at 150 lines]"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pageErr = false;

async function getWs() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json`); const j = await r.json(); const p = j.find((t) => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error("Edge did not start");
}
const wsUrl = await getWs();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); return; }
  if (d.method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(d.params.type)) out(`[console.${d.params.type}] ` + d.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  if (d.method === "Runtime.exceptionThrown") { pageErr = true; const e = d.params.exceptionDetails; out(`[PAGE ERROR] ${e.exception?.description || e.text} @${e.url || ""}:${e.lineNumber}`); }
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") out(`[log.error] ${d.params.entry.text} ${d.params.entry.url || ""}`);
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "mouse" });

try {
  await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable");
  await send("Network.enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  if (cfg.seed) await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("snowDay.v1", ${JSON.stringify(JSON.stringify(cfg.seed))})}catch(e){}` });
  await send("Page.navigate", { url: cfg.url || "http://localhost:8123/" });
  await sleep(cfg.loadWait || 2500);
  for (const s of cfg.steps || []) {
    try {
      if (s.wait) await sleep(s.wait);
      if (s.eval) { const v = await ev(s.eval); if (s.print) out(`eval: ${JSON.stringify(v)}`); }
      if (s.log) out(`${s.log} = ${JSON.stringify(await ev(s.log))}`);
      if (s.waitFor) { const t0 = Date.now(); while (!(await ev(`!!(${s.waitFor})`))) { if (Date.now() - t0 > (s.timeout || 10000)) { out(`waitFor TIMEOUT: ${s.waitFor}`); break; } await sleep(200); } }
      if (s.click) { const [x, y] = s.click; await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y); await sleep(60); await mouse("mouseReleased", x, y); }
      if (s.drag) { const [[x1, y1], [x2, y2]] = s.drag, n = s.steps || 12; await mouse("mousePressed", x1, y1); for (let i = 1; i <= n; i++) { await mouse("mouseMoved", x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n); await sleep(s.stepMs || 30); } await mouse("mouseReleased", x2, y2); }
      if (s.down) await mouse("mousePressed", s.down[0], s.down[1]);
      if (s.move) await mouse("mouseMoved", s.move[0], s.move[1]);
      if (s.up) await mouse("mouseReleased", s.up[0], s.up[1]);
      if (s.key) { for (const t of ["keyDown", "keyUp"]) { await send("Input.dispatchKeyEvent", { type: t, key: s.key, code: s.code || s.key, windowsVirtualKeyCode: s.vk || 0 }); if (t === "keyDown" && s.hold) await sleep(s.hold); } }
      if (s.shot) { const r = await send("Page.captureScreenshot", { format: s.shot.endsWith(".jpg") ? "jpeg" : "png", quality: s.shot.endsWith(".jpg") ? 80 : undefined }); const f = path.join(outDir, s.shot); fs.writeFileSync(f, Buffer.from(r.data, "base64")); out(`shot: ${f}`); }
    } catch (e) { out(`[STEP ERROR] ${JSON.stringify(s).slice(0, 80)}: ${e.message}`); pageErr = true; }
  }
} finally {
  try { ws.close(); } catch {}
  edge.kill();
  await sleep(300);
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
}
process.exit(pageErr ? 1 : 0);
