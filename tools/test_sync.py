#!/usr/bin/env python3
"""Saves that follow an account (F-19), in the real game against the real local server.

Usage:  export SNOWDAY_DEV_NAME=<a name of your own>
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_sync.py               all parts
        python3 tools/test_sync.py crash devices  only these (see PARTS)
        python3 server/dev.py down

Between the browser and the server stands a small relay (Relay), so that a test can lose a request, lose an answer, hold one
back or cut the line. The game's page gets the content policy of the real site from it, blocking, and three.js from lib/ as there. After every part the server's wallet, items and ledger must be what the game shows.
It makes its own children (seed-f19-...) and removes them. Exit 1 when a check fails."""
import requests
import atexit, http.client, http.server, json, os, re, subprocess, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clocks, make_web, playbot, shot

ROOT = shot.ROOT
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("Set SNOWDAY_DEV_NAME first, so that this never touches another copy.")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
CONFIG, WEB = os.path.join(HOME, "config.php"), json.load(open(os.path.join(HOME, "state.json"), encoding="utf-8"))["web_port"]
bad = []

def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True)
    if not yes: bad.append(what)
    return yes
def sql(text): return subprocess.run([sys.executable, os.path.join(ROOT, "server/dev.py"), "sql"], input=text, capture_output=True, text=True, check=True).stdout.strip()
def value(text): return sql(text).split("\n")[-1]
def flags(*a): return subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), *a], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), check=True, capture_output=True, text=True).stdout

class Relay(http.server.ThreadingHTTPServer):
    """localhost:<port> -> the local server. mode: "" | "down" (no answer from /api at all) | "lose" (the server gets it, the answer is lost) | "before", "after" (a sync waits on that side of the server until mode changes)."""
    daemon_threads, allow_reuse_address, request_queue_size = True, True, 256
    def __init__(self): self.mode, self.syncs, self.held, self.bodies, self.told = "", 0, 0, [], []; super().__init__(("127.0.0.1", 0), Hand)
class Hand(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def cut(self): self.close_connection = True; self.connection.close()
    def go(self):
        R, body = self.server, self.rfile.read(int(self.headers.get("Content-Length") or 0)); api, sync = self.path.startswith("/api/"), self.path == "/api/v1/sync"
        if api and R.mode == "down": return self.cut()
        if self.path.endswith("/client-errors"): R.told.append(body.decode("utf-8", "replace"))
        if sync:
            R.syncs += 1; R.bodies.append(body.decode("utf-8", "replace"))
            if R.mode == "before": self.hold("before")
            if R.mode == "down": return self.cut()
        c = http.client.HTTPConnection("127.0.0.1", WEB, timeout=60)
        c.request(self.command, self.path, body or None, {k: v for k, v in self.headers.items() if k.lower() not in ("connection", "accept-encoding")})
        r = c.getresponse(); data = r.read(); c.close(); page = self.path.split("?")[0] == "/"
        if page: data = re.sub(rb'<script src="https://cdnjs[^>]+></script>\s*<script>window\.THREE.*?</script>\'\);</script>|<script src="https://cdnjs[^>]+></script>\s*<script>window\.THREE[^\n]*', b'<script src="lib/three.min.js"></script>', data)
        if sync and R.mode == "after": self.hold("after")
        if sync and R.mode == "lose": return self.cut()
        try:
            self.send_response_only(r.status)
            for k, v in r.getheaders():
                if k.lower() not in ("content-length", "connection", "transfer-encoding"): self.send_header(k, v)
            self.send_header("Cache-Control", "no-store") if not api else None
            if page: self.send_header("Content-Security-Policy", make_web.CSP)
            self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
        except OSError: self.close_connection = True          # the tab is gone
    def hold(self, mode):
        self.server.held += 1; t = time.time()
        while self.server.mode == mode and time.time() - t < 60: time.sleep(.05)
    do_GET = do_POST = do_PATCH = do_PUT = do_DELETE = go

R = Relay(); threading.Thread(target=R.serve_forever, daemon=True).start()
SITE = f"http://localhost:{R.server_address[1]}"

# ---------- the children ----------
MINE = "(SELECT id FROM users WHERE google_sub LIKE 'seed-f19-%')"
def clean(): sql("".join(f"DELETE FROM {t} WHERE user_id IN {MINE};" for t in ("answer_events", "daily_student_stats", "daily_skill_stats", "daily_game_stats", "game_sessions"))
    + f"DELETE FROM enrollments WHERE user_id IN {MINE}; DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE 'seed-f19-%'; DELETE FROM rate_limits;")
def child(who, name): sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, self_grade, created_at)
    VALUES (LEFT(MD5('f19{who}'), 12), 'seed-f19-{who}', 'student', 'domain', 'none', 'school.example', '{name}', 3, UTC_TIMESTAMP())""")
def server(who):
    u = f"(SELECT id FROM users WHERE google_sub = 'seed-f19-{who}')"
    n = [int(x) for x in value(f"SELECT IFNULL((SELECT balance FROM wallets WHERE user_id = {u}), 0), COUNT(*), COUNT(DISTINCT grant_id), IFNULL(SUM(amount), 0) FROM wallet_ledger WHERE user_id = {u}").split()]
    items = [x for x in sql(f"SELECT item_id FROM inventory WHERE user_id = {u} ORDER BY item_id").split("\n") if ":" in x]
    return {"balance": n[0], "rows": n[1], "distinct": n[2], "sum": n[3], "items": items}

# What the policy blocked, over reloads: read by blocked()
CSP_EARS = "document.addEventListener('securitypolicyviolation',e=>{try{localStorage.testCsp=(localStorage.testCsp||'')+e.violatedDirective+' '+e.blockedURI+'; '}catch(x){}});"
class Page(shot.Browser):
    def __init__(self, seed=None):
        self.crashed = False
        super().__init__({"w": 1366, "h": 600, "url": SITE + "/legal/none", "args": ["--lang=en-US"], "outDir": os.path.join(ROOT, "shots/review/F-19")})
        self.start = CSP_EARS + "window.SD_TOWN_TEST={noIntro:true};" + (f"if(!localStorage.getItem('snowDay.v1'))localStorage.setItem('snowDay.v1',{json.dumps(json.dumps(seed))});" if seed else "")
        self.arm()
    def arm(self): self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": self.start})
    def need(self, js, secs, what):
        if not self.wait_for(js, secs * 3): raise RuntimeError("waited in vain for " + what + "   " + str(self.errors())[:300])
    def go(self):
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + "/"})
        self.need("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60, "the title"); self.ev("SD.Account.ready.then(()=>0)")
    def sign_in(self, who): self.ev(f"SD.Account.testSignIn('seed-f19-{who}').then(()=>0)")
    def play(self, look="{}"):
        """Into the town, as the Play button and the dressing pages do."""
        self.ev(f"(()=>{{const A=SD.Account,p=A.player()||A.makePlayer(Object.assign(SD.Kid.randomLook(),{look}),3);SD.App.enterHub(p);return 0}})()")
        self.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", 40, "the town")
    def sync(self, secs=60):
        """Everything that can go now goes now: the waits are for a class of children, not for a test."""
        sql("DELETE FROM rate_limits"); t = time.time()
        while time.time() - t < secs:
            r = self.ev("(localStorage.removeItem('snowDay.sync.v1'),SD.Sync.now({poll:true}).then(r=>[r,SD.Sync.state.word,SD.Sync.state.waiting,SD.save.players[0].box.length]))")
            if r[0] in ("sent", "idle") and r[2] == 0 and r[3] == 0: return True
            time.sleep(.4)
        print("      not sent:", r, self.errors()); return False
    def me(self): return self.ev("(p=>p&&({id:p.id,coins:p.coins,owned:p.owned.slice().sort(),look:p.look,porch:p.porch,box:p.box.length}))(SD.save.players.find(p=>SD.Account.isAccount(p)))")
    def disk(self): return self.ev("JSON.stringify(Object.entries(localStorage))")
    def close(self):
        try:
            if self.sid: b = self.ev("localStorage.testCsp||''"); ok(not b, "the content policy blocked nothing the game does", b) if b else None
        except Exception: pass
        super().close()
    def queue(self): return self.ev("SD.Sync.openStore().then(s=>s.all(SD.save.account||'')).then(l=>l.length)")
    def tab(self):
        h = self.call("POST", "/window/new", {"type": "tab"})["handle"]; self.call("POST", "/window", {"handle": h}); self.arm(); return h
    def crash(self):
        """The renderer dies: no pagehide, no last words. Then a new tab."""
        old = self.call("GET", "/window"); new = self.call("POST", "/window/new", {"type": "tab"})["handle"]
        try: self.call("POST", "/goog/cdp/execute", {"cmd": "Page.crash", "params": {}}, timeout=6)
        except Exception: pass
        try: self.call("DELETE", "/window", timeout=6)
        except Exception: pass
        self.call("POST", "/window", {"handle": new}); self.arm()

def same(p, who, what, coins=None):
    p.sync(); s, m = server(who), p.me()
    ok(s["balance"] == s["sum"] == m["coins"] and s["rows"] == s["distinct"] and set(s["items"]) == set(m["owned"]) and (coins is None or m["coins"] == coins), f"{what}: the game and the server have the same coins and things, each ledger row once", (coins, s, m["coins"], m["owned"]))
    return s
def fresh(who, name): child(who, name)

# ---------- the parts ----------
def play():
    print("\n== a new child plays: a whole game, the shop, the porch; then another computer ==")
    child("play", "Fern A.")
    with Page() as p:
        p.start += "window.__vt=()=>performance.now()/1000;" + playbot.BOT + "setInterval(()=>window.__tick&&__tick(),100);"; p.arm(); p.go()
        ok(p.ev("!SD.Sync&&!SD.Net&&!performance.getEntriesByType('resource').some(e=>/sync\\.js|net\\.js/.test(e.name))"), "nobody signed in: the sync is not fetched")
        p.sign_in("play"); ok(p.ev("SD.save.account===SD.Account.user.id&&!SD.Account.player()"), "signed in: an empty file of its own"); p.play(); p.ev("__setup();0")
        flags("ledger_enforce", "on")                           # the strict server: honest play must pass it whole
        p.ev("window.__r=null;__play('cocoa',null,{right:true}).then(r=>{window.__r=r});0")
        if not p.wait_for("window.__r", 420): ok(False, "the game came to its end"); return
        r = p.ev("__r"); ok(r["ok"] and r["gained"] > 5, f"a whole round of cocoa paid {r['gained']} coins", r)
        ok(p.sync() and server("play")["balance"] == p.me()["coins"] == r["gained"], "the strict server took every coin of the game", (server("play"), p.me()["coins"])); flags("ledger_enforce", "off")
        ok(value(f"SELECT COUNT(*) FROM sync_flags WHERE user_id IN {MINE}") == "0", "and found nothing unlikely in it", sql(f"SELECT kind, reasons, payload FROM sync_flags WHERE user_id IN {MINE}"))
        n = value(f"SELECT COUNT(*), SUM(d.question_text <> ''), SUM(JSON_CONTAINS(d.choices, JSON_QUOTE(d.right_answer))) FROM answer_events a JOIN answer_details d ON d.answer_id = a.id WHERE a.user_id IN {MINE}").split(); ok(int(n[0]) >= 8 and len(set(n)) == 1, "each answer has its question, its choices and the right one", n)
        p.ev("SD.save.addCoins(60);SD.save.collectOnce('flake1',1);0"); ok(p.ev("SD.save.buy('ride:skates',30)"), "bought the skates")
        p.ev("SD.save.equipRide('skates');SD.save.setYardSpot('porchRight','mini_pine');SD.save.settings.musicVolume=.61;SD.save.persist();0")
        s = same(p, "play", "after a game, a find and a purchase", r["gained"] + 31)
        row = sql(f"SELECT source, COUNT(*), SUM(amount) FROM wallet_ledger WHERE user_id IN {MINE} GROUP BY source ORDER BY source"); ok(all(x in row for x in ("learn", "finish", "found", "shop")), "the ledger tells learning coins, the end of the game, finds and the shop apart", row)
        ok(int(value(f"SELECT COUNT(*) FROM game_sessions WHERE user_id IN {MINE}")) == 1, "one play is on record")
        text = "".join(R.bodies); ok(not re.search(r"\"(m\d_|e\d_)|grade|standard|Fern", text), "no skill, grade, standard or name was sent")
        one = p.me()
    with Page() as q:
        q.go(); q.sign_in("play"); m = q.me(); ok(m and m["coins"] == s["balance"] and m["look"] == one["look"] and m["porch"] == one["porch"] and m["owned"] == one["owned"], "another computer: the same child, look, porch, coins and things, before anything is played", (m, one))
        ok(q.ev("SD.save.settings.musicVolume") == .61, "and the child's own music level"); q.play(); q.ev("SD.save.addCoins(3);0"); same(q, "play", "after playing there", s["balance"] + 3)

def offline():
    print("\n== the network goes and comes back; a week without it ==")
    child("off", "Moss B.")
    with Page() as p:
        p.go(); p.sign_in("off"); p.play(); p.ev("SD.save.addCoins(20);0"); same(p, "off", "at first", 20)
        R.mode = "down"; p.ev("SD.save.addCoins(15);SD.save.buy('ride:skates',30);SD.save.recordAnswer('m3_mult',true,900);localStorage.removeItem('snowDay.sync.v1');SD.Sync.now()"); ok(p.ev("SD.Sync.state.word") == "offline" and p.me()["coins"] == 5, "without a network: play goes on, and the state says so", p.ev("SD.Sync.state"))
        p.go(); ok((p.me() or {}).get("coins") == 5, "a reload without the server: the child is still there with the coins"); p.play(); p.ev("SD.save.addCoins(4);0")
        # seven days: the events are as old as they would be, the sign-in cookie is still good
        p.ev("(()=>{const D=Date.now;for(let d=7;d>0;d--){Date.now=()=>D()-d*864e5;SD.save.addCoins(2);SD.save.recordAnswer('m3_mult',d%2>0,800)}Date.now=D;SD.save.flush();return 0})()")
        R.mode = ""; same(p, "off", "a week later, all of it", 23); ok(int(value(f"SELECT COUNT(DISTINCT DATE(occurred_at)) FROM wallet_ledger WHERE user_id IN {MINE}")) >= 7, "each coin stands on its own day")
        ok(p.queue() == 0 and value(f"SELECT COUNT(*) FROM answer_events WHERE user_id IN {MINE}") == "8", "the answers too, and nothing is left in the queue")

def crash():
    print("\n== the tab dies in the middle of sending ==")
    child("crash", "Reed C."); total = 0
    with Page() as p:
        p.go(); p.sign_in("crash"); p.play(); p.ev("SD.save.addCoins(10);0"); total = 10; same(p, "crash", "at first", total)
        for mode, what in (("before", "before the server has it"), ("after", "after the server stored it, before the answer"), ("lose", "the answer is lost, then"), ("", "while the answer is worked in")):
            p.ev("SD.save.addCoins(7);SD.save.collectOnce('flake%d',1);SD.save.flush();0" % (["before", "after", "lose", ""].index(mode) + 1)); total += 7 + (mode != ""); R.mode, n = mode, R.held
            if mode == "":                                         # die between the save and the queue: the answer is in, the rows are not taken out
                total += 1; p.ev("(()=>{IDBObjectStore.prototype.delete=()=>{throw new Error('dead')};return 0})()")
            p.ev("localStorage.removeItem('snowDay.sync.v1');SD.Sync.now();0")
            if mode in ("before", "after"):
                t = time.time()
                while R.held == n and time.time() - t < 20: time.sleep(.05)
            else: time.sleep(2)
            p.crash(); R.mode = ""; p.go(); got = p.me()["coins"]; ok(got == total, f"killed {what}: the coins are there after opening again", (got, total)); p.play(); same(p, "crash", "and sent once", total)
        # at random moments, fast
        for i in range(6):
            p.ev("SD.save.addCoins(5);SD.save.flush();0"); total += 5; p.ev("localStorage.removeItem('snowDay.sync.v1');setTimeout(()=>SD.Sync.now(),0);new Promise(r=>setTimeout(r,%d))" % (3 + i * 17)); p.crash(); p.go(); p.play()
        same(p, "crash", "six more deaths at other moments", total)

def devices():
    print("\n== the same child on two computers, in turn and at once; and in two tabs ==")
    child("two", "Sage D.")
    with Page() as a, Page() as b:
        a.go(); a.sign_in("two"); a.play(); a.ev("SD.save.addCoins(40);0"); same(a, "two", "the first computer", 40)
        b.go(); b.sign_in("two"); ok(b.me()["coins"] == 40, "the second starts with the same coins"); b.play()
        a.ev("SD.save.addCoins(5);0"); b.ev("SD.save.addCoins(6);0"); a.ev("SD.save.collectOnce('flake2',1);0"); b.ev("SD.save.collectOnce('flake2',1);0")
        ok(a.ev("SD.save.buy('ride:skates',30)") and b.ev("SD.save.buy('ride:skates',30)"), "both buy the same skates without knowing")
        out = []; t = [threading.Thread(target=lambda x=x: out.append(x.sync())) for x in (a, b)]; [x.start() for x in t]; [x.join() for x in t]
        a.sync(); s = same(b, "two", "both at once: the sum of both, the skates paid once, the snowflake once", 22); same(a, "two", "and on the first computer", 22)
        ok(value(f"SELECT COUNT(*) FROM wallet_ledger WHERE user_id IN {MINE} AND source = 'shop'") == "1", "one purchase in the ledger")
        ok(b.ev("SD.save.collectOnce('flake2',1)") is False, "the snowflake of the day is not offered again")
        first = b.call("GET", "/window"); b.tab(); b.go(); b.play(); b.ev("SD.save.addCoins(2);SD.save.flush();0"); b.call("POST", "/window", {"handle": first}); b.ev("SD.save.addCoins(3);SD.save.flush();0"); time.sleep(1); same(b, "two", "two tabs", 27)

def swap():
    print("\n== one computer, one child after the other; a guest lives there too ==")
    child("one", "Iris E."); child("next", "Jay F.")
    seed = {"players": [{"id": "g1", "name": "Pip", "grade": 2, "coins": 33, "created": 1, "owned": ["pet:fox"]}], "settings": {"v": 3}}
    guest = "JSON.stringify(JSON.parse(localStorage.getItem('snowDay.v1')).players.map(p=>[p.id,p.name,p.coins,p.owned]))"
    with Page(seed) as p:
        p.go(); before = p.ev(guest); p.sign_in("one"); p.play("{hairStyle:'buns'}"); p.ev("SD.save.addCoins(50);SD.save.equipItem('petMeta',{fox:{name:'Zorbla'}});0"); same(p, "one", "the first child", 50); ident = p.me()["id"][5:]
        p.ev("SD.save.addCoins(4);0"); p.ev("localStorage.removeItem('snowDay.sync.v1');0"); sql("DELETE FROM rate_limits")
        p.ev("void SD.Account.signOut()"); time.sleep(1); p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'", 40, "the title after “Not you?”"); time.sleep(1)
        ok(server("one")["balance"] == 54, "“Not you?” sent the last coins first", server("one")); d = p.disk()
        ok(not re.search("Iris|Zorbla|" + ident, d) and p.ev("SD.Sync?0:SD.save.cloud().then(()=>0)") == 0 and p.ev(f"SD.Sync.openStore().then(s=>s.all('{ident}')).then(l=>l.length)") == 0, "nothing of the child is left in the storage or the database", d[:300])
        ok(p.ev(guest) == before and p.ev("SD.save.players.length===1&&SD.save.players[0].name==='Pip'"), "the guest is there as before")
        p.sign_in("next"); ok(p.me() is None and p.ev("SD.save.players.length") == 0, "the next child begins with nobody"); p.play(); ok(p.me()["coins"] == 0 and not p.me()["owned"], "no coins, no things"); p.ev("SD.save.addCoins(2);0"); same(p, "next", "the next child", 2)
        # signing out without a network: sealed, and it arrives when the same child is back
        R.mode = "down"; p.ev("SD.save.addCoins(9);0"); p.ev("SD.Account.signOut().then(()=>0)"); ok(p.ev("SD.save.account===null&&SD.save.players[0].name==='Pip'") and "Jay" not in p.disk(), "signed out without a network: the guest's title, no name kept", p.disk()[:300])
        R.mode = ""; p.go(); ok(server("next")["balance"] == 2, "nothing was sent for a child who is not signed in")
        p.sign_in("one"); m = p.me(); ok(m["coins"] == 54 and m["look"]["hairStyle"] == "buns", "the first child again, from the server's copy", m); p.play(); same(p, "one", "with only its own", 54); p.sync(); ok(server("next")["balance"] == 2, "the other's nine coins still wait")
        p.ev("void SD.Account.signOut()"); time.sleep(1); p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'", 40, "the title"); time.sleep(1); p.sign_in("next"); ok(p.me()["coins"] == 11, "back again: the nine coins are there", p.me()); p.play(); same(p, "next", "and on the server", 11); ok(p.ev(guest) == before, "the guest never changed")

def alone():
    print("\n== a browser without IndexedDB ==")
    child("nodb", "Ash G.")
    with Page() as p:
        p.start += "Object.defineProperty(window,'indexedDB',{get(){return undefined}});"; p.arm(); p.go(); p.sign_in("nodb"); p.play(); p.ev("SD.save.addCoins(12);0"); same(p, "nodb", "it works", 12)
        R.mode = "down"; p.ev("SD.save.addCoins(5);SD.save.flush();0"); p.crash(); p.go(); ok(p.me()["coins"] == 17, "kept over a crash without a network"); p.play(); p.ev("SD.Account.signOut().then(()=>0)"); R.mode = ""; p.go(); p.sign_in("nodb"); p.play(); same(p, "nodb", "sealed at the sign-out, sent at the next sign-in", 17)

def room():
    print("\n== a class: levels, voice and skills of the teacher; what was picked; the history follows the child ==")
    child("kid", "Lark H."); sql("""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at)
        VALUES (LEFT(MD5('f19teach'), 12), 'seed-f19-teach', 'teacher', 'question', 'approved', 'f19@school.example', 'school.example', 'Robin T.', UTC_TIMESTAMP())""")
    s = requests.Session(); csrf = [""]
    def t(method, path, body):
        r = s.request(method, SITE + "/api/v1" + path, json=body, headers={"Origin": SITE, "X-SD-CSRF": csrf[0]}, timeout=30)
        if r.status_code >= 400: raise RuntimeError(f"{method} {path}: {r.status_code} {r.text[:300]}")
        return r.json() if r.text else None
    csrf[0] = t("POST", "/auth/test", {"google_id": "seed-f19-teach"})["me"]["csrf"]; c = t("POST", "/teacher/classes", {"name": "Fir Room", "grade": 3, "domain_lock": "any"}); at = f"/teacher/classes/{c['id']}/settings"
    t("PATCH", at, {"set": {"q_grade_ela": 0, "questionVoice": "tap", "firstRunTutorial": False}, "skills": {"m3_area": "off"}})
    level = "[SD.Q.level('math'),SD.Q.level('ela'),SD.save.settings.questionVoice,SD.Q.isOn({id:'m3_area'}),SD.Q.isOn({id:'m3_mult'}),SD.Account.config.settings.firstRunTutorial]"
    with Page() as p:
        p.go(); p.sign_in("kid"); p.ev(f"SD.Account.join({json.dumps(c['code'])}).then(()=>0)"); p.play()
        ok(p.ev(level) == [3, "K", "tap", False, True, False], "the class's levels, voice, skills and the tour's switch are in the game", p.ev(level))
        # a question on the real card: first wrong, then right
        p.ev("window.__q=SD.Q.fromSkill('m3_mult',3);window.__r=null;SD.Q.round({count:1,retry:true,question:__q}).then(r=>{window.__r=r});0")
        for right in ("!a.correct", "a.correct"):
            p.need(f"(a=>a&&a.el&&!a.el.disabled&&getComputedStyle(a.el).pointerEvents!=='none')(__q.answers.find(a=>{right}))", 20, "the answers"); time.sleep(1.2); p.ev(f"__q.answers.find(a=>{right}).el.click();0")
        p.need("window.__r", 20, "the end of the question"); want = p.ev("[__q.picked,__q.picked2].map(a=>a.text||a.say)")
        for _ in range(3): p.ev("SD.save.recordAnswer('m3_mult',true,700);0")
        p.ev("SD.save.player.pendingRemediation={code:SD.Q.code('m3_perimeter',3)};SD.save.player.skillStreaks[SD.save.skillKey('m3_mult')]=2;SD.save.practice(x=>{x.n=5;x.at[12]=[1,2,2,9]});SD.save.persist();0"); p.sync()
        got = sql(f"SELECT picked, second_picked, correct_first, final_correct, attempts FROM answer_events WHERE user_id IN {MINE} ORDER BY id LIMIT 1").split("\n")[-1].split("\t"); ok(got == want + ["0", "1", "2"], "the server has the first and the second pick", (got, want))
        hist = "(p=>JSON.stringify([p.stats.skills,p.skillStreaks[SD.save.skillKey('m3_mult')],p.pendingRemediation&&p.pendingRemediation.code,p.practice,SD.save.skillAccuracy('m3_mult',p).total]))(SD.save.players[0])"; one = p.ev(hist)
        ok(not re.search(r'"K"|ela:K|q_grade|"level"', p.disk() + "".join(R.bodies)) and not re.search(r"[me][0-5]_[a-z]", "".join(R.bodies)), "no level in words on this computer, and no skill or level in what was sent"); ok(not re.search(r"[me][0-5]_[a-z]|3\.[A-Z]{2}\.|teacherAlerts\":\[\{", p.ev("localStorage.getItem('snowDay.acct.'+SD.save.account)")), "the child's save has no skill id, no standard and no alert")
        t("PATCH", at, {"set": {"q_grade_ela": 2, "questionVoice": "auto"}}); p.sync(); ok(p.ev(level)[1:3] == [2, "auto"], "the teacher changes it: there with the next sync", p.ev(level))
        p.ev("void SD.Account.signOut()"); time.sleep(1); p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'", 40, "the title"); ok("m3_mult" not in p.disk(), "signed out: no history is left here")
        p.go(); p.sign_in("kid"); ok(json.loads(p.ev(hist)) == json.loads(one), "signed in again: the history, the waiting refresher and the sound practice are back", (p.ev(hist), one))
    with Page() as q: q.go(); q.sign_in("kid"); ok(json.loads(q.ev(hist)) == json.loads(one), "and on another computer", (q.ev(hist), one))

def lesson():
    print("\n== lessons in line: Not now, sign-out, the question at the start, the next child ==")
    child("less", "Wren L."); child("lnext", "Moss K.")
    miss = "for(const k of ['m3_mult','m3_area'])for(let i=0;i<3;i++)SD.Q.record({skill:k,subject:'math',grade:3},false,6000);SD.save.player.haste=undefined;SD.save.persist();0"
    line = "(p=>JSON.stringify([SD.Remediation.skillOf(p.pendingRemediation),Object.entries(p.skillStreaks).filter(x=>x[1]&32).map(x=>x[0])]))(SD.save.players[0])"
    open_, gone = "!document.getElementById('remediationModal').hidden", "document.getElementById('remediationModal').hidden"
    out = "window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'"
    town = lambda: p.ev("SD.App.enterHub(SD.save.player);0")
    def later(what): p.need(open_, 30, "the lesson " + what); p.ev("document.getElementById('remedLater').click();0"); p.need(gone, 5, "the end of the lesson")
    with Page() as p:
        p.go(); p.sign_in("less"); p.play(); p.ev(miss); want = ["m3_mult", [p.ev("SD.Q.code('m3_area','*')")]]; ok(json.loads(p.ev(line)) == want, "one lesson waits, one stands in line", p.ev(line))
        town(); later("after the game"); town(); time.sleep(2); ok(p.ev(gone) and json.loads(p.ev(line)) == want, "“Not now”: not asked again, and both still wait", p.ev(line)); p.sync()
        ok(not re.search(r"[me][0-5]_[a-z]|\"(level|grade)\"", "".join(R.bodies)), "no skill, level or grade in what was sent")
        ok(not re.search(r"[me][0-5]_[a-z]|\"level\"|\"standard\"", p.ev("localStorage.getItem('snowDay.acct.'+SD.save.account)")) and p.ev("Object.keys(SD.save.player.pendingRemediation).join()") == "code", "and none in the save; the lesson that waits is a code only")
        p.ev("SD.save.flush();0"); p.crash(); p.go(); time.sleep(1); ok("Are you Wren" in p.ev("document.getElementById('title').innerText") and p.ev("!document.getElementById('remediationModal')||" + gone), "a new start asks whose turn it is, before any lesson")
        p.ev("[...document.querySelectorAll('#title button')].find(b=>/^No, I/.test(b.innerText)).click();0"); time.sleep(1); p.need(out, 40, "the title"); time.sleep(1)
        p.sign_in("lnext"); p.play(); time.sleep(2); ok(p.ev("!SD.Remediation.hasPending()&&(!document.getElementById('remediationModal')||" + gone + ")"), "the next child gets no lesson of the last one")
        p.ev("void SD.Account.signOut();0"); time.sleep(1); p.need(out, 40, "the title"); time.sleep(1)
        p.sign_in("less"); ok(json.loads(p.ev(line)) == want, "signed in again: both lessons wait as before", p.ev(line)); p.play(); later("at the new sitting"); p.sync()

PARTS = {"play": play, "class": room, "offline": offline, "crash": crash, "devices": devices, "swap": swap, "nodb": alone, "lesson": lesson}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    was = dict(line.split(None, 1) for line in flags().splitlines())
    def back():
        clean()
        for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
    atexit.register(back); clocks.pin(HOME); clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on")
    for w in want:
        R.mode = ""; clean()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        ok(not R.told, f"{w}: the game had nothing strange to report", R.told); R.told.clear()
    print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)
if __name__ == "__main__": main()
