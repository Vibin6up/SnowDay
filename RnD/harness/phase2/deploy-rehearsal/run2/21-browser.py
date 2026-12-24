#!/usr/bin/env python3
"""A person at a browser, for the teacher-page and card steps of the practice sheet. Headless Chrome (the project's tools/shot.py), kept open
between commands; several people at once, each with a browser of their own. Google is played by 20-pretend-google.php: the page's own
sign-in code runs, only the button and the token come from here.

  21-browser.py BASEURL FIFO OUT     then lines into FIFO:  WHO VERB ARGS...   (shell quoting), and "END id" to mark a batch
     open /teach/            google '{"sub":..,"email":..,"hd":..,"given_name":..,"family_name":..}'
     click "Text" [n]        type "Label" "value"       pick "Label" "option"      see "text" [secs]     gone "text" [secs]
     text [max]              buttons                    fields                     shot name.png         js EXPR       sleep S      quit"""
import json, os, shlex, subprocess, sys, time
base, fifo, outp = sys.argv[1:4]
CLONE, H, LOGS = os.environ["CLONE"], os.environ["H"], os.environ["LOGS"]
sys.path.insert(0, CLONE + "/tools"); import shot
STUB = "Object.defineProperty(Navigator.prototype, \"onLine\", {get: () => true, configurable: true}); window.google = {accounts: {id: {initialize(c) { window.__g = c; }, renderButton(el) { el.textContent = '[Sign in with Google]'; }, prompt() {}, cancel() {}, disableAutoSelect() {}}}};"
FIND = """(want, nth, kinds) => { const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || e.title || '').replace(/\\s+/g, ' ').trim();
  const top = [...document.querySelectorAll('dialog[open], [role=dialog], [aria-modal=true]')].filter(vis).pop() || document;
  const all = [...top.querySelectorAll(kinds)].filter(vis).filter((e) => !e.disabled);
  let hit = all.filter((e) => name(e) === want); if (!hit.length) hit = all.filter((e) => name(e).startsWith(want)); if (!hit.length) hit = all.filter((e) => name(e).includes(want));
  return hit[nth || 0] || null; }"""
CLICKABLE = "button, a[href], [role=button], [role=tab], [role=menuitem], [role=radio], [role=switch], [role=option], summary, label, input[type=submit], input[type=radio], input[type=checkbox]"
people, out = {}, open(outp, "a", buffering=1)
def say(*a): print(*a, file=out, flush=True)
def who(name):
    if name not in people:
        b = shot.Browser({"url": "about:blank", "w": 1366, "h": 900, "outDir": LOGS + "/shots", "loadWait": 0})
        b.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": STUB}); people[name] = b
    return people[name]
def field(b, label):
    return f"""(() => {{ const vis = (e) => e.getBoundingClientRect().width > 0; const want = {json.dumps(label)};
      const top = [...document.querySelectorAll('dialog[open], [role=dialog], [aria-modal=true]')].filter(vis).pop() || document;
      const all = [...top.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=submit]), textarea, select')].filter(vis);
      const name = (e) => ((e.labels && [...e.labels].map((l) => l.innerText).join(' ')) || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.placeholder || '') + ' ' + (e.id || '');
      return all.find((e) => name(e).replace(/\\s+/g, ' ').includes(want)) || null; }})()"""
def do(name, verb, args):
    b = who(name)
    if verb == "open": b.call("POST", "/url", {"url": base + args[0]}); time.sleep(1.5); return "opened " + args[0]
    if verb == "google":
        b.wait_for("window.__g && window.__g.nonce", 15)
        nonce, aud = b.ev("window.__g.nonce"), b.ev("window.__g.client_id")
        token = subprocess.run(["php", H + "/20-pretend-google.php", LOGS + "/pg-key.pem", "token", nonce, aud, args[0]], capture_output=True, text=True).stdout
        b.ev(f"(window.__g.callback({{credential: {json.dumps(token)}}}), 1)"); time.sleep(1.5); return "google answered for " + json.loads(args[0])["email"]
    if verb == "click":
        ok = b.ev(f"(() => {{ const e = ({FIND})({json.dumps(args[0])}, {int(args[1]) if len(args) > 1 else 0}, {json.dumps(CLICKABLE)}); if (!e) return null; e.scrollIntoView({{block: 'center'}}); e.click(); return (e.tagName + ' ' + (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 60)); }})()")
        time.sleep(0.8); return f"clicked {ok}" if ok else f"NOT FOUND to click: {args[0]}"
    if verb in ("type", "pick"):
        js = f"""(() => {{ const e = {field(b, args[0])}; if (!e) return null; const v = {json.dumps(args[1])};
          if (e.tagName === 'SELECT') {{ const o = [...e.options].find((o) => o.text.trim() === v || o.value === v) || [...e.options].find((o) => o.text.includes(v)); if (!o) return 'NO OPTION ' + [...e.options].map((o) => o.text).join(' | '); e.value = o.value; }}
          else {{ const set = Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; e.focus(); set.call(e, v.replace(/\\\\n/g, "\\n")); }}
          e.dispatchEvent(new Event('input', {{bubbles: true}})); e.dispatchEvent(new Event('change', {{bubbles: true}})); return e.tagName + ' ' + (e.id || e.name || ''); }})()"""
        ok = b.ev(js); time.sleep(0.5); return f"{verb}d into {ok}" if ok else f"NO FIELD called: {args[0]}"
    if verb in ("see", "gone"):
        want = (verb == "see"); secs = float(args[1]) if len(args) > 1 else 8
        ok = b.wait_for(f"document.body.innerText.includes({json.dumps(args[0])}) === {str(want).lower()}", secs)     # False when it never came
        return (f"{'SEE' if want else 'GONE'}: {args[0]}") if ok else (f"{'DO NOT SEE' if want else 'STILL THERE'}: {args[0]}")
    if verb == "text": t = " ".join((b.ev("(document.querySelector('dialog[open]') || document.body).innerText") or "").split()); return t[:int(args[0]) if args else 1500]
    if verb == "buttons": return " | ".join(b.ev(f"[...document.querySelectorAll({json.dumps(CLICKABLE)})].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.getAttribute('aria-label') || e.innerText || e.value || '').replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean)") or [])[:1800]
    if verb == "fields": return " | ".join(b.ev("[...document.querySelectorAll('input, textarea, select')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.tagName[0] + ':' + (e.type || '') + ':' + (((e.labels && [...e.labels].map((l) => l.innerText).join(' ')) || e.getAttribute('aria-label') || e.placeholder || e.id || '').replace(/\\s+/g, ' ').trim().slice(0, 50)) + '=' + String(e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value).slice(0, 30))") or [])[:1800]
    if verb == "shot": b.shot(args[0]); return "shot " + args[0]
    if verb == "js": return json.dumps(b.ev(args[0]))[:1500]
    if verb == "sleep": time.sleep(float(args[0])); return "slept"
    return "unknown verb " + verb
try:
    while True:
        with open(fifo) as f:
            for line in f:
                line = line.strip()
                if not line: continue
                if line == "quit": raise SystemExit
                if line.startswith("END "): say("### DONE " + line[4:]); continue
                parts = shlex.split(line)
                try: say(f"[{parts[0]}] {parts[1]} {' '.join(parts[2:])[:70]} -> {do(parts[0], parts[1], parts[2:])}")
                except Exception as e: say(f"[{parts[0]}] {parts[1]} {' '.join(parts[2:])[:70]} -> ERROR {type(e).__name__}: {str(e)[:300]}")
finally:
    for b in people.values():
        try: b.close()
        except Exception: pass
    say("### BROWSERS CLOSED")
