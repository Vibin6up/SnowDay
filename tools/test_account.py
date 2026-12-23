#!/usr/bin/env python3
"""Signing in, class codes, picture login and the signed-in title (P-11), driven in the real game against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-11
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_account.py              all parts, pictures in shots/review/P-11/
        python3 tools/test_account.py code expired only these (see PARTS at the end)
        python3 server/dev.py down

It makes its own accounts (seed-p11-..., p11-...) and classes and removes them at the end. It switches the flags of this
SNOWDAY_DEV_NAME, gives its config a pretend Google (a key made on the spot; the page gets a stand-in for Google's script), and
stops and starts its WEB server, never the database. Everything is put back at the end. The picture pad is tested only when the
server has its calls; the last line says so. Exit 1 when a check fails."""
import atexit, base64, json, os, re, shutil, signal, subprocess, sys, tempfile, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

ROOT = shot.ROOT
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("Set SNOWDAY_DEV_NAME first, so that this never touches another copy.")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
CONFIG = os.path.join(HOME, "config.php")
OUT = os.path.join(ROOT, "shots/review/P-11")
SIZES = [(1366, 600), (1024, 600)]
state = lambda: json.load(open(os.path.join(HOME, "state.json"), encoding="utf-8"))
SITE = f"http://localhost:{state()['web_port']}"
bad, seen, notes = [], set(), []

def ok(yes, what):
    print(("ok    " if yes else "FAIL  ") + what, flush=True)
    if not yes: bad.append(what)
    return yes

# ---------- the server side ----------
def dev(*args, **kw):
    return subprocess.run([sys.executable, os.path.join(ROOT, "server/dev.py"), *args], capture_output=True, text=True, check=True, **kw).stdout
sql = lambda text: dev("sql", input=text)
def value(text): return sql(text).strip().split("\n")[-1]
def flag(name, v):
    subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, v], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), check=True, capture_output=True)

class Person:
    """Somebody signed in through the API, beside the browser."""
    def __init__(self, who):
        self.s, self.csrf = requests.Session(), ""
        self.csrf = self("POST", "/auth/test", {"google_id": who})["me"]["csrf"]
    def __call__(self, method, path, body=None):
        r = self.s.request(method, SITE + "/api/v1" + path, json=None if method == "GET" else body or {}, headers={"Origin": SITE, "X-SD-CSRF": self.csrf}, timeout=30)
        data = r.json() if r.text else None
        if r.status_code >= 400: raise RuntimeError(f"{method} {path}: {r.status_code} {data}")
        return data

MINE = "(SELECT id FROM users WHERE google_sub LIKE 'seed-p11-%' OR google_sub LIKE 'p11-%')"
def clean():
    sql(f"""DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.u FROM (SELECT e.user_id u FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {MINE}) x);
        DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE 'seed-p11-%' OR google_sub LIKE 'p11-%';
        DELETE FROM domain_rules WHERE note = 'p-11 test'; DELETE FROM rate_limits;""")
def person(who, name, role="student"):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{who}'), 12), 'seed-p11-{who}', '{role}', '{'question' if adult else 'domain'}', '{'approved' if adult else 'none'}',
         {f"'{who}@school.example'" if adult else 'NULL'}, 'school.example', '{name}', UTC_TIMESTAMP());""")

class Google:
    """A pretend Google: the server's config gets its public key, and this signs what Google would send to the page."""
    CLIENT = "test-client.apps.googleusercontent.com"
    def __init__(self):
        self.dir = tempfile.mkdtemp(prefix="p11-key-"); self.key = os.path.join(self.dir, "k.pem")
        atexit.register(shutil.rmtree, self.dir, True)
        subprocess.run(["openssl", "genrsa", "-out", self.key, "2048"], check=True, capture_output=True)
        n = subprocess.run(["openssl", "rsa", "-in", self.key, "-noout", "-modulus"], check=True, capture_output=True, text=True).stdout.split("=")[1].strip()
        self.n = self.b64(bytes.fromhex(n)); self.old = open(CONFIG, encoding="utf-8").read()
        atexit.register(self.off)
    @staticmethod
    def b64(raw): return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()
    def write(self, text):
        fd = os.open(CONFIG, os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh: fh.write(text)
        time.sleep(2.2)                                  # PHP looks at a changed file every two seconds
    def on(self):
        keys = f"['keys' => [['kid' => 'k1', 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'n' => '{self.n}', 'e' => 'AQAB']]]"
        self.write(re.sub(r"'google_client_id' => '[^']*'", f"'google_client_id' => '{self.CLIENT}', 'google_keys' => {keys}", self.old))
    def off(self):
        if open(CONFIG, encoding="utf-8").read() != self.old: self.write(self.old)
    def token(self, nonce, sub, email, given, family, hd=None):
        now = int(time.time())
        claims = {"iss": "https://accounts.google.com", "aud": self.CLIENT, "sub": sub, "email": email, "email_verified": True, "given_name": given,
                  "family_name": family, "nonce": nonce, "iat": now, "exp": now + 3600, **({"hd": hd} if hd else {})}
        text = self.b64(b'{"alg":"RS256","kid":"k1","typ":"JWT"}') + "." + self.b64(json.dumps(claims).encode())
        return text + "." + self.b64(subprocess.run(["openssl", "dgst", "-sha256", "-sign", self.key], input=text.encode(), check=True, capture_output=True).stdout)

def web_stop(): os.killpg(state()["web_pid"], signal.SIGTERM); time.sleep(1)
def web_start():
    """Only the web server, and the config stays as it is ("dev.py up" would write a fresh one)."""
    text = open(CONFIG, encoding="utf-8").read(); dev("up"); GOOGLE.write(text)

# ---------- the browser ----------
# Google's script, as the page sees it: a button of Google's size that remembers what the page asked for.
GIS = """window.google={accounts:{id:{initialize:function(o){window.__gis=o},disableAutoSelect:function(){window.__auto=0},renderButton:function(el,o){
  var b=document.createElement('button');b.id='fakeGoogle';b.textContent='G  Sign in with Google';b.style.cssText='width:'+o.width+'px;height:40px;border:1px solid #747775;border-radius:20px;background:#fff;font:500 14px Arial';
  b.onclick=function(){window.__asked=(window.__asked||0)+1;o.click_listener&&o.click_listener()};el.appendChild(b)}}}};"""
# Everything the page writes to the console, and everything it says aloud.
EARS = """window.__con=[];['log','info','warn','error','debug'].forEach(function(k){var o=console[k];console[k]=function(){__con.push([].map.call(arguments,String).join(' '));return o.apply(console,arguments)}});
window.__said=[];window.SD_TOWN_TEST={noIntro:true};document.addEventListener('DOMContentLoaded',function(){if(!window.SD||!SD.A)return;var s=SD.A.say;SD.A.say=function(p,f){if(f||(SD.A.on&&SD.save.settings.readAloud!==false))__said.push([].concat(p).map(function(x){return x&&x.pause?'':String(x)}).join(' '));return s.apply(this,arguments)}});"""
FIND = """(function(t){var box=document.getElementById('acctScreen'),d=box&&!box.hidden?box:document,x=function(e){return (e.getAttribute('aria-label')||e.textContent||'').replace(/\\s+/g,' ').trim()},
  v=function(e){var r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'},all=[].filter.call(d.querySelectorAll('button,a,label'),v);
  return all.filter(function(e){return x(e)===t})[0]||all.filter(function(e){return x(e).indexOf(t)===0})[0]||null})"""
# What a student may never read: a level, the grade of the questions, a standard code, an address. "grade" itself may stand only on the one grade question.
FORBIDDEN = [r"\blevels?\b", r"\bgrades?\b", r"\b[1-5]\.[A-Z]{1,3}\.\d", r"\bIN \d", r"@", r"\bstandards?\b", r"\b[45]\d\d\b", r"undefined|null|NaN|\[object", r"[a-z]+_[a-z]+"]
def forbidden(text, grade_ok=False): return [m.group(0) for f in FORBIDDEN if not (grade_ok and "grades" in f) for m in [re.search(f, text, re.I)] if m]

class Page(shot.Browser):
    def __init__(self, path="/", google=False, w=1366, h=600, **more):
        self.inject = EARS + (GIS if google else ""); self.path = path
        super().__init__({"w": w, "h": h, "url": SITE + "/legal/none", "outDir": OUT, "args": ["--lang=en-US"], **more})
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": self.inject})
        self.go(path)
    def go(self, path="/", settle=True):
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + path})
        self.wait("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60, "the title")
        if settle: self.wait("SD.Account.state!=='wait'&&SD.Account.ready.then(()=>true)", 20, "an answer about accounts"); time.sleep(.4)
    def wait(self, js, secs=15, what=None):
        good = self.wait_for(js, secs)
        if not good:
            ok(False, "waited in vain for " + (what or js)); self.shot(f"trouble-{len(bad)}.png")
            print("      on screen: " + self.text()[-400:].replace("\n", " / "), self.errors())
        return good
    def text(self): return self.ev("(function(){var b=document.getElementById('acctScreen');return (b&&!b.hidden?b:document.body).innerText})()")
    def sees(self, t, secs=15): return self.wait("(document.getElementById('acctScreen').hidden?document.body:document.getElementById('acctScreen')).innerText.replace(/\\s+/g,' ').toLowerCase().includes(%s)" % json.dumps(t.lower()), secs, f"“{t}”")
    def card(self, name, secs=15): return self.wait(f"SD.AccountUI.screen==={json.dumps(name)}&&!document.querySelector('.acct-card').hasAttribute('aria-busy')", secs, f"the card “{name}”")
    def press(self, t):
        js = f"{FIND}({json.dumps(t)})"
        if not self.wait(f"{js}&&!{js}.disabled", 15, f"a button “{t}”"): raise RuntimeError(f"no button “{t}”")
        self.ev(js + ".scrollIntoView({block:'nearest'})")
        x, y = self.ev(f"(function(){{var r={js}.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        self.click(x, y); time.sleep(.2)
    def tap_code(self, code):
        for c in code.replace("-", ""): self.press(c)
    def test_sign_in(self, who):
        """The button, then the local stand-in for Google's window."""
        self.press("Sign in with Google"); self.card("standin")
        self.ev(f"document.querySelector('#acctScreen input').value={json.dumps(who)};0"); self.press("Sign in")
    def google(self, *who, press=True, **more):
        """Tap Google's button, and let pretend Google answer the page."""
        self.wait("document.getElementById('fakeGoogle')&&window.__gis", 15, "Google's button")
        if press: self.press("G Sign in with Google")
        nonce = self.ev("__gis.nonce"); self.ev(f"__gis.callback({{credential:{json.dumps(GOOGLE.token(nonce, *who, **more))}}});0")
    def dress(self):
        """Through the look pages to the town."""
        self.wait("SD.App.mode==='create'&&!document.getElementById('create').hidden", 20, "the dressing page")
        tabs = self.ev("[].map.call(document.querySelectorAll('#ctabs .tab'),b=>b.textContent)")
        for _ in tabs: self.press_id("createGo")
        self.town(); return tabs
    def press_id(self, i): self.ev(f"document.getElementById('{i}').click();0"); time.sleep(.35)
    def town(self): return self.wait("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", 60, "the town")
    def look(self, name, grade_ok=False, words=True, zoom=False):
        """Photograph this moment in both window sizes; check that it fits, the size of the targets, and the words."""
        for w, h in SIZES + ([(683, 300)] if zoom else []):
            self.fit(w, h); time.sleep(.45); self.shot(f"{name}-{w}.png")
            if w == 683:
                lost = self.ev("""(function(){var s=document.getElementById('acctScreen'),box=s.hidden?document.getElementById('title'):s,out=[];[].forEach.call(box.querySelectorAll('button,a'),function(e){if(!e.getClientRects().length||e.closest('.players'))return;
                    e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();if(r.top<-1||r.bottom>innerHeight+1||r.left<-1||r.right>innerWidth+1)out.push(e.textContent||e.getAttribute('aria-label'))});box.scrollTop=0;return out})()""")
                ok(not lost, f"{name} at 200% zoom: every button can be reached {lost or ''}"); continue
            r = self.ev("""(function(){var s=document.getElementById('acctScreen'),over=!s.hidden,box=over?s.querySelector('.acct-card'):document.querySelector('#title .title-card'),out=[];
                if(!box||(!over&&document.getElementById('title').hidden))return null;var b=box.getBoundingClientRect(),body=box.querySelector('.acct-body');
                if(b.top<0||b.bottom>innerHeight||b.left<0||b.right>innerWidth)out.push('card '+[b.top,b.bottom].map(Math.round));if(body&&body.scrollHeight>body.clientHeight+1)out.push('scrolls '+body.scrollHeight+'>'+body.clientHeight);
                [].forEach.call(box.querySelectorAll('button,a,input'),function(e){var q=e.getBoundingClientRect(),n=(e.getAttribute('aria-label')||e.textContent||e.type).trim();if(!q.width||e.closest('.players')||e.id==='fakeGoogle'&&q.height>=44)return;
                  if(q.height<43.5||q.width<43.5)out.push('small: '+n+' '+Math.round(q.width)+'x'+Math.round(q.height));if(q.bottom>innerHeight+1||q.right>innerWidth+1)out.push('outside: '+n);
                  if(!n)out.push('no name: '+e.className);if(e.scrollWidth>e.clientWidth+2&&e.tagName==='BUTTON')out.push('cut off: '+n)});return out})()""")
            if r is not None: ok(not r, f"{name} at {w}x{h}: fits, big targets, named {r or ''}")
        self.fit(*SIZES[0]); seen.add(name)
        if words:
            t = self.ev("[].map.call(document.querySelectorAll('body *'),function(e){return e.getClientRects().length&&!e.closest('.players')?[].filter.call(e.childNodes,n=>n.nodeType===3).map(n=>n.data).concat(e.getAttribute('aria-label')||'',e.title||'',e.alt||'').join(' '):''}).join(' ')")
            ok(not forbidden(t, grade_ok), f"{name}: no forbidden word on the screen {forbidden(t, grade_ok) or ''}")
    def quiet(self, what):
        """The console and the voice of this page, looked through."""
        con, said = self.ev("__con"), self.ev("__said")
        ours = [c for c in con if not re.search(r"THREE\.|GPU stall|WebGL", c)]
        ok(not ours, f"{what}: nothing in the console {ours[:3] or ''}")
        f = [s for s in said if forbidden(s, "What grade" in s or re.search(r"(First|Second|Third|Fourth|Fifth) grade|1st grade", s) is not None)]
        ok(not f, f"{what}: no forbidden word spoken {f[:2] or ''}")
    def close(self):
        try:
            if self.sid and self.ev("!!window.__con"): self.quiet(getattr(self, "name", "this page"))
        except Exception: pass
        super().close()
    storage = lambda self: self.ev("JSON.stringify(Object.entries(localStorage).concat(Object.entries(sessionStorage)))")
    player = lambda self: self.ev("SD.save.player&&{id:SD.save.player.id,name:SD.save.player.name,grade:SD.save.player.grade,coins:SD.save.player.coins,lock:SD.save.player.lockedByTeacher}")

ROOM = {}
def classes():
    """The test's own teacher and rooms."""
    person("teach", "Robin T.", "teacher"); t = Person("seed-p11-teach"); ROOM["teacher"] = t
    for key, name, grade, more in (("fir", "Fir Room", 2, {}), ("elm", "Elm Room", 5, {}), ("full", "Tiny Room", 3, {"max_students": 1}), ("shut", "Shut Room", 3, {"join_mode": "locked"}), ("ask", "Ask Room", 4, {"join_mode": "approve"})):
        c = t("POST", "/teacher/classes", {"name": name, "grade": grade, "domain_lock": "any"})
        if more: t("PATCH", f"/teacher/classes/{c['id']}", more)
        ROOM[key] = c
    person("first", "Cedar C."); Person("seed-p11-first")("POST", "/me/class/join", {"code": ROOM["full"]["code"]})
no_picker = "document.getElementById('gsPill').hidden&&document.getElementById('gsPicker').hidden&&SD.save.player.lockedByTeacher"
def no_limits(): sql("DELETE FROM rate_limits")

# ---------- the parts ----------
def new_student():
    print("\n== a new student: Google, class code, town ==")
    GOOGLE.on()
    with Page(google=True) as p:
        p.name = "new student"
        t = p.text()
        ok("Your character, coins and house are saved to your school account" in t and p.ev("document.querySelector('#acctBox a').getAttribute('href')") == "/legal/privacy.html", "the title says what is saved, with a Privacy link")
        ok(all(x in t for x in ("I have a class code", "Or play on this computer", "New player")), "three ways in: Google, class code, guest")
        p.look("title-out", zoom=True)
        p.google("p11-maya", "maya.rivera.secret@student.school.example", "Maya", "Rivera", hd="student.school.example")
        p.sees("Hi, Maya!"); ok("Rivera" not in p.text(), "signed in: “Hi, Maya!”, the first name only")
        p.look("title-new-student")
        p.press("Type my class code"); p.card("code"); p.look("code-empty", zoom=True)
        p.tap_code(ROOM["fir"]["code"][:4]); p.look("code-some"); p.tap_code(ROOM["fir"]["code"][4:])
        said = p.ev("__said.slice(-7)"); want = ROOM["fir"]["code"].replace("-", "")
        ok(said[-1] == ". ".join(want) + "." and want[4] in said, f"each key and the whole code are spoken: {said}")
        p.press("Go"); p.card("joined"); ok("You joined Fir Room!" in p.text(), "told only the class's name"); p.look("joined")
        p.press("Let’s go!"); tabs = p.dress()
        ok(tabs == ["Me", "Face", "Hair", "Clothes", "Extras"], f"the dressing pages have no name and no grade page: {tabs}")
        me = p.player(); ok(me["grade"] == 2 and me["name"] == "Maya R.", f"in the town with the class's grade and the account's name: {me['name']}, {me['grade']}")
        ok(p.ev(no_picker), "no grade picker in the town"); p.look("town-student", words=False)
        ok(not forbidden(p.ev("document.getElementById('hud').innerText+document.getElementById('dock').innerText")), "no forbidden word in the town's bars")
        p.ev("document.getElementById('gsPill').click();SD.UI.openSettings().then(()=>0)"); time.sleep(.3)
        ok(p.ev("document.getElementById('pinPad').hidden&&document.getElementById('settings').hidden&&document.getElementById('gsPicker').hidden"), "no PIN pad and no old teacher settings")
        ROOM["teacher"]("PATCH", f"/teacher/classes/{ROOM['fir']['id']}/students/{value('SELECT public_id FROM users WHERE google_sub = \"p11-maya\"')}", {"appearance_grade": 4})
        p.ev("SD.Account.beat()"); ok(p.wait("SD.save.player.grade===4", 8), "the teacher changes the grade: the town follows")
        p.wait("JSON.parse(localStorage.getItem('snowDay.v1')).players[0].grade===4", 8)
        disk = json.loads(p.ev("localStorage.getItem('snowDay.v1')"))["players"][0]
        ok(disk["grade"] == 4 and not disk.get("email") and not disk.get("googleSub"), "saved, without an address or a Google id")
        s = p.storage() + p.ev("document.documentElement.outerHTML"); ok("secret" not in s and "Rivera" not in s and "school.example" not in s, "address, last name and school are nowhere in the page or the storage")
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20); p.sees("Fir Room"); p.look("title-student", zoom=True)
        ok(p.ev("[].every.call(document.querySelectorAll('#playerGrid,#newBtn,#teacherBtn'),e=>!e.getClientRects().length)"), "signed in: no guest players, no “New player”, no teacher button")
        p.go("/"); p.sees("Hi, Maya!"); p.press("Play"); p.town(); ok(p.player()["grade"] == 4, "after a reload: straight back into the town")
    GOOGLE.off()

def code():
    print("\n== class codes: the link, wrong, full, closed, moving, waiting ==")
    no_limits(); person("kid", "Willow B."); person("ask", "Aspen D.")
    with Page("/?x=1&join=" + ROOM["fir"]["code"] + "#top") as p:
        p.name = "class codes"
        ok(p.ev("location.href") == SITE + "/?x=1#top" and p.ev("history.length") >= 1, "the code is gone from the address bar at once")
        p.card("code"); ok("Is this your class code?" in p.text() and p.ev("document.querySelector('.acct-code').innerText.replace(/\\W/g,'')") == ROOM["fir"]["code"].replace("-", ""), "the link fills the code in and asks")
        p.look("code-link"); p.press("Go"); p.card("signin"); p.look("signin-to-join")
        p.test_sign_in("seed-p11-kid"); p.card("joined"); ok("Fir Room" in p.text(), "after signing in the class is joined"); p.press("Let’s go!"); p.dress()
        ok(ROOM["fir"]["code"] not in p.storage() and "join=" not in p.ev("location.href"), "the code is not stored and not in the address")
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20)
        for key, room, words in (("wrong", "CCC-CCC", "That code did not work."), ("full", ROOM["full"]["code"], "This class is full."), ("closed", ROOM["shut"]["code"], "Your teacher has closed this class")):
            p.go("/?join=" + room); p.card("code"); p.press("Go"); p.sees(words); p.look("code-" + key)
        p.go("/?join=" + ROOM["elm"]["code"]); p.card("code"); p.press("Go"); p.card("move")
        t = p.text(); ok("Move to Elm Room?" in t and "You are in Fir Room now" in t, "in another class already: both names, two big buttons"); p.look("move", zoom=True)
        p.press("No, stay"); p.sees("Fir Room"); ok(value("SELECT c.name FROM enrollments e JOIN classes c ON c.id=e.class_id JOIN users u ON u.id=e.live_user WHERE u.google_sub='seed-p11-kid'") == "Fir Room", "“No, stay” changes nothing")
        p.go("/?join=" + ROOM["elm"]["code"]); p.press("Go"); p.card("move"); p.press("Yes, move me"); p.card("joined"); p.press("Let’s go!"); p.town()
        ok(p.player()["grade"] == 5, "moved: the new class's grade")
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20)
        for _ in range(6):
            p.go("/?join=XXX-XXX"); p.press("Go"); time.sleep(.5)
        p.sees("Let’s wait a minute"); ok(not re.search(r"slow_down|429|\d{3}", p.text().split("Go")[0]), "too many wrong codes: kind words, no number"); p.look("code-slow"); no_limits()
    with Page() as p:
        p.name = "waiting to be let in"
        p.test_sign_in("seed-p11-ask"); p.sees("Hi, Aspen!"); p.press("Type my class code"); p.tap_code(ROOM["ask"]["code"]); p.press("Go")
        p.card("waiting"); p.look("waiting-for-teacher"); p.press("OK"); p.sees("Waiting for your teacher to let you in"); p.look("title-waiting")
        p.press("Play"); p.card("grade"); p.look("grade", grade_ok=True, zoom=True); p.press("3rd grade"); p.press("Yes, that’s me"); p.dress()
        ok(p.player()["grade"] == 3 and p.ev(no_picker) and value("SELECT self_grade FROM users WHERE google_sub='seed-p11-ask'") == "3", "no class yet: the grade is asked once and locked")
        sid = value("SELECT public_id FROM users WHERE google_sub='seed-p11-ask'"); ROOM["teacher"]("POST", f"/teacher/classes/{ROOM['ask']['id']}/students/{sid}/admit")
        p.ev("SD.Account.beat()"); ok(p.wait("SD.Account.klass&&SD.save.player.grade===4", 10) and "You joined Ask Room!" in p.ev("document.getElementById('toast').textContent"), "let in while playing: told, and the class's grade is there")
        p.go("/"); p.press("Play"); ok(p.town() and p.ev("SD.AccountUI.screen") is None, "the grade is never asked again")

def adults():
    print("\n== grown-ups ==")
    GOOGLE.on()
    with Page(google=True) as p:
        p.name = "a new adult"
        p.google("p11-dana", "dana.secret@office.example", "Dana", "Poe", hd="office.example")
        p.card("role"); p.look("role", zoom=True); p.press("I’m a teacher"); p.card("adult"); ok(p.ev(f"{FIND}('Make my account').disabled"), "the terms come first"); p.look("adult")
        p.press("I am an adult"); p.press("Make my account")
        p.wait("location.pathname==='/teach/'&&document.body.innerText.includes('Enter teacher code or await approval')", 25, "the teacher page with the waiting words"); ok("/teach/" in p.ev("location.pathname"), "a new teacher goes to the teacher page and waits there")
        p.go("/"); p.sees("Enter teacher code or await approval"); ok("secret" not in p.ev("document.documentElement.outerHTML") + p.storage(), "back in the game: the waiting words, no address"); p.look("title-adult-waiting", zoom=True)
        p.press("Teacher test play"); p.card("grade"); p.look("grade-adult", grade_ok=True, words=False); p.press("5th grade"); p.press("Play"); p.dress()
        ok(p.sees("Teacher test play") and p.player()["grade"] == 5 and value("SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id=e.user_id WHERE u.google_sub='p11-dana'") == "0", "test play is marked, and belongs to no class"); p.look("town-adult", words=False)
    flag("student_signup", "open")
    with Page(google=True) as p:
        p.name = "a player who needs a code"
        p.google("p11-sam", "sam.secret@gmail.com", "Sam", "Lee"); p.card("role"); p.press("No, I’m here to play"); p.card("code")
        p.press("Back"); p.sees("Ask your teacher or grown-up for a class code"); p.look("title-needs-code")
        p.press("Play on this computer"); ok(p.wait("document.getElementById('newBtn').getClientRects().length>0", 5), "without a code: guest play on this computer")
    with Page(google=True) as p:
        p.name = "a child who tapped teacher"
        p.google("p11-ivy", "ivy.secret@office.example", "Ivy", "Moss", hd="office.example"); p.card("role"); p.press("I’m a teacher"); p.press("I am an adult"); p.press("Make my account"); p.wait("location.pathname==='/teach/'", 20)
        p.go("/"); p.press("I’m a student, I have a class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("joined"); p.press("Let’s go!"); p.dress()
        ok(value("SELECT CONCAT(role, IFNULL(email, '-')) FROM users WHERE google_sub='p11-ivy'") == "student-" and p.player()["grade"] == 2 and p.ev(no_picker), "a child who tapped “teacher” becomes a student with a class code")
    flag("student_signup", "pilot")
    with Page(google=True) as p:
        p.name = "a school that is not open"
        p.google("p11-kim", "kim.secret@student.other.example", "Kim", "Day", hd="student.other.example"); p.card("stop"); ok("not open for this account" in p.text(), "a school that is not in the pilot: kind words"); p.look("blocked")
    GOOGLE.off()
    with Page() as p:
        p.name = "a known teacher"
        p.test_sign_in("seed-teacher-1"); ok(p.wait("location.pathname==='/teach/'&&document.body.innerText.includes('Pinecone Room')", 25, "the teacher's classes"), "a known teacher goes to the teacher page")
        p.go("/"); p.sees("Hi, Teacher 1!"); p.look("title-adult")

def not_you():
    print("\n== “Not you?” on a shared computer ==")
    person("bye", "Juniper E."); guest = {"players": [{"id": "g1", "name": "Ada", "grade": 3, "coins": 40, "look": {"type": "girl"}}], "settings": {"v": 3}}
    with Page(seed=guest) as p:
        p.name = "not you"
        ok("Ada" in p.text() and "New player" in p.text(), "a guest player is offered beside the sign-in"); p.look("title-out-guest")
        p.test_sign_in("seed-p11-bye"); p.sees("Hi, Juniper!"); ok("Ada" not in p.text(), "signed in: guests are out of sight")
        p.press("Type my class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("joined"); p.press("Let’s go!"); p.dress(); p.ev("SD.save.addCoins(7)")
        pid = p.player()["id"]
        p.ev("SD.save.flush();localStorage.setItem('snowDay.v1.bak',SD.save.dayKey()+'|'+localStorage.getItem('snowDay.v1'))")   # as on the next visit: the spare copy has the player too
        ok(p.storage().count("Juniper") >= 2 and pid in p.storage() and "Juniper" in p.storage(), "the player is saved on this computer while signed in")
        p.press_id("soundBtn"); p.press("Sign out"); p.card("bye"); p.look("sign-out"); p.press("No, stay"); ok(p.ev("SD.App.mode==='hub'&&!SD.E.paused&&!!SD.save.player"), "“No, stay”: the town goes on")
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20); p.press("Not you?"); p.card("bye"); p.press("Yes, sign out")
        p.wait("window.SD&&SD.App&&SD.App.mode==='title'&&!SD.Account.user&&SD.Account.state==='out'", 30); p.sees("I have a class code"); time.sleep(.5); s = p.storage()
        ok("Juniper" not in s and pid not in json.dumps(json.loads(p.ev("localStorage.getItem('snowDay.v1')"))["players"]) and p.ev("(localStorage.getItem('snowDay.v1.bak')||'').indexOf('acct-')<0"), "nothing of the account is left in the storage"); ok("Ada" in s and "40" in s, "the guest player is untouched")
        ok(p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401 and p.ev("!SD.Account.user"), "signed out at the server too")
        p.go("/"); ok("Juniper" not in p.text() and "Ada" in p.text(), "after a reload: the guests, and nobody signed in")
        p.test_sign_in("seed-p11-bye"); p.sees("Fir Room"); p.press("Play"); p.dress(); one = p.call("GET", "/window")                         # two tabs
        two = p.call("POST", "/window/new", {"type": "tab"})["handle"]; p.call("POST", "/window", {"handle": two}); p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": p.inject}); p.go("/"); p.fit(1366, 600)
        p.ev("(function(){var d=JSON.parse(localStorage.getItem('snowDay.v1'));d.players.find(x=>x.id==='g1').coins=77;localStorage.setItem('snowDay.v1',JSON.stringify(d))})()")   # a third tab saved coins meanwhile
        p.press("Not you?"); p.press("Yes, sign out"); p.sees("I have a class code"); p.call("POST", "/window", {"handle": one})
        ok(p.wait("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account.state==='out'", 30), "signed out in another tab: this one goes back to the title")
        time.sleep(3); ok("Juniper" not in p.storage() and '"coins":77' in p.ev("localStorage.getItem('snowDay.v1')"), "and does not write the player back; coins another tab saved are kept")

def closed():
    print("\n== Google's window closes without signing in ==")
    GOOGLE.on()
    with Page(google=True) as p:
        p.name = "closed window"
        p.wait("document.getElementById('fakeGoogle')"); p.press("G Sign in with Google"); p.ev("window.dispatchEvent(new Event('focus'));0")
        p.card("closed"); t = p.text(); ok("Your school may need to allow Snow Day. Show this to your teacher" in t and "I have a class code" in t, "the note for the teacher, and the class code beside it"); p.look("window-closed", zoom=True)
        p.press("I have a class code"); p.card("code"); p.press("Back"); p.sees("Or play on this computer")
        p.google("p11-late", "late.secret@student.school.example", "Lark", "Hill", hd="student.school.example"); ok(p.sees("Hi, Lark!"), "a second try works")
    with Page() as p:                                                    # no stand-in script: Google's own address, blocked
        p.name = "blocked script"; p.cdp("Network.enable"); p.cdp("Network.setBlockedURLs", {"urls": ["*accounts.google.com*"]}); p.go("/")
        p.press("Sign in with Google"); ok(p.card("closed"), "the school blocks Google's script: the same note")
    GOOGLE.off()

def expired():
    print("\n== the sign-in runs out, and the server goes away, during play ==")
    person("exp", "Rowan F."); person("oth", "Hazel G."); [Person("seed-p11-" + w)("POST", "/me/class/join", {"code": ROOM["fir"]["code"]}) for w in ("exp", "oth")]
    out = lambda: sql("DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE google_sub='seed-p11-exp')")
    with Page() as p:
        p.name = "expired and offline"
        p.test_sign_in("seed-p11-exp"); p.sees("Fir Room"); p.press("Play"); p.dress(); p.ev("SD.save.addCoins(11)")
        out(); p.ev("SD.Account.beat()"); p.card("again"); ok("Your snow day is safe" in p.text() and p.ev("SD.E.paused&&SD.save.player.coins===11"), "a gentle card; the player and the coins are there"); p.look("sign-in-again", zoom=True)
        p.press("Keep playing"); ok(p.wait("SD.AccountUI.screen===null&&!SD.E.paused&&document.getElementById('acctLine').textContent.startsWith('Signed out')", 5), "“Keep playing” goes on, with a small line"); p.look("town-signed-out", words=False)
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20); p.sees("Sign in again"); p.look("title-expired")
        p.test_sign_in("seed-p11-exp"); p.wait("!SD.Account.expired"); p.press("Play"); p.town(); ok(p.player()["coins"] == 11, "signed in again: the same player")
        out(); p.ev("SD.Account.beat()"); p.card("again"); p.test_sign_in("seed-p11-oth"); ok(p.wait("SD.App.mode==='title'&&document.body.innerText.includes('Hi, Hazel!')", 20), "somebody else signs in there: back to the title, as themselves")
        p.go("/"); p.press("Play"); p.dress(); p.ev("SD.save.addCoins(5)")
        web_stop(); p.ev("SD.Account.beat()"); ok(p.sees("Not connected: your progress is saved on this Chromebook for now"), "the server stops: a small line"); p.look("town-offline", words=False)
        a = p.ev("SD.E.renderer.info.render.frame"); p.ev("SD.save.addCoins(3)"); time.sleep(.6)
        ok(p.ev("SD.E.renderer.info.render.frame") > a and p.player()["coins"] == 8 and p.wait("localStorage.getItem('snowDay.v1').includes('\"coins\":8')", 8), "play and saving go on")
        p.ev("SD.App.startGame('sled');0"); ok(p.wait("SD.Games.current()==='sled'", 30), "a game still starts"); p.ev("SD.Games.quit();0"); p.town()
        web_start(); p.ev("SD.Account.beat()"); ok(p.wait("document.getElementById('acctLine').hidden", 10), "the server is back: the line goes away")
        flag("maintenance", "on")
        p.go("/"); p.sees("Not connected"); t = p.text(); ok("Hi, Hazel!" in t and not re.search(r"503|maintenance", t), "a start while the server is closed: your own player, and no error words"); p.look("title-offline")
        p.press("Play"); ok(p.town() and p.player()["coins"] == 8, "playing without the server")
        flag("maintenance", "off")
        p.press_id("homeBtn"); p.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')", 20)
        web_stop(); p.press("Not you?"); p.press("Yes, sign out"); p.wait("!SD.Account.user", 20); ok("Hazel" not in p.storage(), "signing out without the server clears this computer too")
        web_start(); p.go("/"); ok(p.wait("SD.Account.state==='out'", 10) and p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "and the server hears of it at the next start")

def guest():
    print("\n== no server at all: today's game ==")
    seed = {"players": [{"id": "g1", "name": "Ada", "grade": 3, "coins": 40, "look": {"type": "girl"}}], "settings": {"v": 3, "roamLimit": 0}}
    SAME = "JSON.stringify(['.lead','#playerGrid','#newBtn','#teacherBtn'].map(q=>document.querySelector('#title '+q).getClientRects().length>0).concat(SD.Account.state,document.getElementById('acctBox').hidden,document.getElementById('title').className,document.querySelector('.pcard').innerText))"
    want = ["true"] * 4
    for host in ("127.0.0.1", "localhost"):
        with shot.Browser({"w": 1366, "h": 600, "outDir": OUT, "seed": seed, "inject": EARS}) as b:
            if host == "localhost":                                      # here the game does ask, and a plain file server says 404
                at = b.origin.replace("127.0.0.1", host); b.call("POST", "/url", {"url": at + "/__blank"}); b.ev(f"localStorage.setItem('snowDay.v1',{json.dumps(json.dumps(seed))})"); b.call("POST", "/url", {"url": at + "/"})
            b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60); b.wait_for("SD.Account.state==='off'&&SD.Account.ready.then(()=>true)", 10); time.sleep(.6)
            asked = [m for m in b.srv.missing if "/api/" in m]
            r = json.loads(b.ev(SAME)); ok(r[:7] == [True] * 4 + ["off", True, "screen"] and "Ada" in r[7], f"{host}: the title as it always was ({'asked once' if asked else 'did not ask'} for a server)"); b.shot(f"guest-{host}.png")
            b.ev("document.querySelector('.pcard').click();0"); b.wait_for("SD.App.mode==='hub'&&!document.getElementById('dock').hidden", 60)
            ok(b.ev("!document.getElementById('gsPill').hidden&&document.getElementById('acctLine').hidden"), f"{host}: a guest has the same town")
            b.ev("SD.UI.openSettings();0"); ok(b.wait_for("!document.getElementById('pinPad').hidden", 5), f"{host}: guest play keeps the teacher PIN"); ok(not [e for e in b.errors() if "THREE" not in e], f"{host}: no errors")
            b.ev("document.getElementById('pinCancel').click();document.getElementById('homeBtn').click();0"); b.wait_for("SD.App.mode==='title'", 20); b.ev("document.getElementById('newBtn').click();0"); time.sleep(.4)
            ok(b.ev("[].map.call(document.querySelectorAll('#ctabs .tab'),b=>b.textContent).slice(0,2).join()") == "Name,Grade", f"{host}: a new guest still types a name and picks a grade")

def keys():
    print("\n== with the keyboard alone, and with one switch ==")
    person("keys", "Maple H."); no_limits()
    at = "(function(){var e=document.activeElement;return (e.getAttribute('aria-label')||e.textContent).trim()})()"
    ring = "(function(){var s=getComputedStyle(document.activeElement);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=3})()"
    with Page() as p:
        p.name = "keyboard"
        def tab_to(t, n=40):
            for _ in range(n):
                if p.ev(at) == t: return True
                p.key("Tab")
            return ok(False, f"Tab never reached “{t}”, stopped at “{p.ev(at)}”")
        tab_to("Sign in with Google"); ok(p.ev(ring), "the focus can be seen"); p.key("Enter"); p.card("standin"); p.ev("document.querySelector('#acctScreen input').value='seed-p11-keys';0"); p.key("Enter")
        p.sees("Hi, Maple!"); tab_to("Type my class code"); p.key("Enter"); p.card("code")
        for k in "oO1": p.key(k)
        ok("Class codes never have a 1" in p.text() and p.ev("document.querySelectorAll('.acct-code .on').length") == 0, "a sign that is in no code is explained"); p.look("code-not-a-sign")
        for k in ROOM["fir"]["code"].lower(): p.key(k)
        ok(p.ev(at) == "Go" and p.ev(ring), "typed, small letters too, and the focus is on Go"); p.key("Backspace"); ok(p.ev(f"{FIND}('Go').disabled"), "Backspace takes one away")
        p.ev("(function(){var d=new DataTransfer();d.setData('text','https://x.example/?join=%s');document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true}))})()" % ROOM["elm"]["code"].lower())
        ok(p.ev("document.querySelector('.acct-code').innerText.replace(/\\W/g,'')") == ROOM["elm"]["code"].replace("-", ""), "a pasted link gives its code")
        p.key("Tab"); inside = [p.ev("!!document.activeElement.closest('#acctScreen')") or p.key("Tab") for _ in range(30)]; ok(all(inside), "Tab stays inside the card")
        p.ev(f"{FIND}('C').focus()"); p.key("ArrowRight"); r = p.ev(at); p.key("ArrowDown"); ok((r, p.ev(at)) == ("D", "M"), "the arrow keys walk over the pad")
        p.key("Escape"); ok(p.wait("SD.AccountUI.screen===null", 5), "Escape goes back")
        ok(p.ev(at) == "Type my class code" or p.ev("document.activeElement===document.body"), "and the focus is where it was")
    scan = {"players": [{"id": "s1", "name": "Ada", "grade": 2, "look": {"type": "girl"}, "access": {"switchScan": 1500}, "updatedAt": 9}], "settings": {"v": 3}}
    with Page("/", seed=scan) as p:
        p.name = "one switch"; person("scan", "Birch K.")
        now = "(function(){var e=document.querySelector('.scan-focus');return e?(e.classList.contains('acct-keyrow')?'row '+e.textContent:(e.getAttribute('aria-label')||e.textContent).trim()):''})()"
        order = []
        def until(t, secs=60):
            t0 = time.time()
            while time.time() - t0 < secs:
                n = p.ev(now)
                if not order or order[-1] != n: order.append(n)
                if n == t: p.key("Space"); time.sleep(.15); return True
                time.sleep(.1)
            return ok(False, f"the switch never came to “{t}”: {order[-12:]}")
        until("I have a class code"); p.card("code"); word = ROOM["fir"]["code"].replace("-", ""); signs = p.ev("SD.AccountUI.SIGNS"); order.clear(); p.shot("scan-rows-1366.png"); t0 = time.time()
        for i, c in enumerate(word):
            k = signs.index(c) // 5 * 5; until("row " + signs[k:k + 5])
            if not i: time.sleep(.3); p.shot("scan-keys-1366.png")
            until(c)
        until("Go"); ok(p.card("signin"), f"one switch types a whole code: {len(order)} steps, {time.time() - t0:.0f} s at 1.5 s a step"); ok("row" in order[0], "rows first, then the keys of the row")

def pictures():
    print("\n== picture login ==")
    r = requests.post(SITE + "/api/v1/auth/roster/names", json={"code": "CCC-CCC"}, headers={"Origin": SITE}, timeout=20).json()["error"]["code"]
    if r == "not_found":
        notes.append("NOT TESTED against the server: the picture pad (this server has no /auth/roster calls yet). Its screens were photographed with made-up replies")
        fake = {"taps": 4, "names": [{"handle": f"h{i}", "display_name": n} for i, n in enumerate("Ada B.|Bo C.|Cy D.|Dee E.|Eli F.|Fay G.|Gus H.|Hal I.|Ivy J.|Jo K.|Kai L.|Lou M.|Maximilian N.|Nia O.|Oz P.|Pam Q.|Quinn R.|Rae S.|Sol T.|Tia U.|Uma V.|Vic W.|Wes X.|Xan Y.|Yui Z.|Zed A.|Ann B.|Ben C.|Cleo D.|Dov E.|Emi F.|Finn G.|Gia H.|Hugo I.|Isla J.|Jude K.|Kit L.|Lena M.|Milo N.|Nora O.".split("|"))]}
        with Page() as p:
            p.name = "made-up picture login"
            p.ev(f"SD.Account.boot.picture_login=true;SD.Account.rosterNames=async()=>({json.dumps(fake)});window.__n=0;SD.Account.rosterSignIn=async()=>{{__n++;throw __n<2?{{code:'wrong_pictures',status:401,fields:{{tries_left:'4'}}}}:{{code:'locked',status:423,fields:{{}}}}}};0")
            pad(p, ["fox", "sled", "fox"], "Maximilian N.", 4)
        return
    flag("picture_login", "on"); t = ROOM["teacher"]
    for n in (3, 4):
        c = t("POST", "/teacher/classes", {"name": f"Picture Room {n}", "grade": n, "login_mode": "roster", "pin_length": n, "domain_lock": "any"})
        try: t("POST", f"/teacher/classes/{c['id']}/roster/paste", {"names": "Rivera, Maya\nBo Chan", "dry_run": True})
        except RuntimeError: sql("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('school.example', 'student', 0, 'p-11 test', UTC_TIMESTAMP())"); sql("UPDATE users SET hd='school.example' WHERE google_sub='seed-p11-teach'")
        t("POST", f"/teacher/classes/{c['id']}/roster/paste", {"names": "Rivera, Maya\nBo Chan", "students": 0})
        cards = {k["display_name"]: k for k in t("GET", f"/teacher/classes/{c['id']}/roster/cards")["cards"]}
        with Page() as p:
            p.name = f"picture login, {n} pictures"
            right = cards["Maya R."]["pictures"]; pad(p, ["fox" if right[0] != "fox" else "owl"] + right[1:], "Maya R.", n, code=c["code"], right=right, unlock=lambda: t("POST", f"/teacher/classes/{c['id']}/roster/{cards['Maya R.']['id']}/unlock"))
            ok(p.player()["grade"] == n and p.player()["name"] == "Maya R.", "signed in with pictures: in the town with the class's grade")
    flag("picture_login", "off")

def pad(p, wrong, name, n, code="CDF-HJK", right=None, unlock=None):
    word = {x["id"]: x["say"] for x in json.load(open(os.path.join(ROOT, "teach/img/pictures/names.json"), encoding="utf-8"))}
    def names(): p.press("I have a class code"); p.tap_code(code); p.press("Go"); p.card("names")
    def tap(ids):
        for i in ids: p.press(word[i])
    names(); ok(name in p.text() and name not in p.storage(), "the names are on the screen, not in the storage"); p.look(f"names-{n}", zoom=True)
    p.press(name); p.card("pictures"); p.look(f"pictures-{n}", zoom=True)
    ok(p.ev("document.querySelectorAll('.acct-pic').length") == 12 and p.ev("document.querySelectorAll('.acct-slots i').length") == n, f"twelve pictures and {n} places")
    ok(p.ev("[].map.call(document.querySelectorAll('.acct-pic'),b=>[b.querySelector('img').getAttribute('src').split('/').pop().slice(0,-4),b.getAttribute('aria-label')].join())") == [",".join(x) for x in word.items()] and p.ev("[].every.call(document.querySelectorAll('.acct-pic img'),i=>i.complete&&i.naturalWidth>0)"), "the printed card's own drawings and names, in the server's order")
    ok("Tap your pictures in order" in p.text(), "the words of the printed card"); tap(wrong[:2]); ok(p.ev("document.querySelectorAll('.acct-slots .on').length") == 2 and p.ev("__said.slice(-1)[0]") == word[wrong[1]], "the places fill, and each picture says its name")
    p.press("Undo"); ok(p.ev("document.querySelectorAll('.acct-slots .on').length") == 1, "undo takes the last one back"); tap(wrong[1:]); p.look(f"pictures-picked-{n}"); p.press("Go")
    ok(p.sees("Not quite. Look at your card and try again. 4 tries left."), "a wrong try: gentle, tries left, not which one was wrong"); ok(p.ev(f"{FIND}('Go').disabled&&document.querySelectorAll('.acct-slots .on').length===0"), "and the places are empty again"); p.look(f"pictures-wrong-{n}")
    if right: tap(right); p.press("Go"); p.sees("Hi, Maya!"); p.press("Not you?"); p.press("Yes, sign out"); names(); p.press(name); p.card("pictures")
    for _ in range(5 if right else 1): tap(wrong); p.press("Go"); time.sleep(.5)
    p.card("locked"); ok("Ask your teacher to unlock your card" in p.text(), "locked: ask your teacher"); p.look(f"pictures-locked-{n}"); p.press("OK")
    ok(name not in p.storage(), "still nothing stored")
    if right: unlock(); names(); p.press(name); tap(right); p.press("Go"); p.sees("Hi, Maya!"); p.press("Play"); p.dress()

def signs():
    print("\n== kept in step with the server ==")
    php = open(os.path.join(ROOT, "server/src/Classes/Codes.php"), encoding="utf-8").read(); js = open(os.path.join(ROOT, "js/core/account_ui.js"), encoding="utf-8").read()
    ok(re.search(r"SIGNS = '(\w+)'", php).group(1) == re.search(r'SIGNS = "(\w+)"', js).group(1), "the 20 signs of a class code are the server's")
    ok(re.search(r"TERMS = (\d+)", open(os.path.join(ROOT, "teach/js/door.js"), encoding="utf-8").read()).group(1) == re.search(r"TERMS = (\d+)", js).group(1), "the terms' version is the teacher page's")
    pics = re.search(r"LIST = \[(.*?)\];", open(os.path.join(ROOT, "server/src/Auth/Pictures.php"), encoding="utf-8").read(), re.S)[1]; names = json.load(open(os.path.join(ROOT, "teach/img/pictures/names.json"), encoding="utf-8"))
    ok(re.findall(r"'(\w+)' => '([^']+)'", pics) == [(x["id"], x["say"]) for x in names], "the twelve pictures are the server's, in its order")
    ok("console." not in js, "the screens write nothing to the console")

PARTS = {"signs": signs, "new": new_student, "code": code, "adults": adults, "notyou": not_you, "closed": closed, "expired": expired, "guest": guest, "keys": keys, "pictures": pictures}
def main():
    global GOOGLE
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); GOOGLE = Google()
    before = dict(line.split(None, 1) for line in subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php")], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), capture_output=True, text=True, check=True).stdout.splitlines())
    def back():
        for f in ("accounts_mode", "student_signup", "maintenance", "picture_login"): flag(f, before[f].strip())
        clean()
    clean(); atexit.register(back); flag("accounts_mode", "optional"); flag("student_signup", "pilot")
    sql("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('student.school.example', 'student', 0, 'p-11 test', UTC_TIMESTAMP())")
    classes()
    for w in want:
        no_limits()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    print("\n" + "\n".join(notes + [f"{len(bad)} failed" if bad else "all good", *(f"  {b}" for b in bad)]))
    sys.exit(1 if bad else 0)
if __name__ == "__main__": main()
