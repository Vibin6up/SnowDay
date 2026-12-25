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
import atexit, base64, json, os, re, shutil, subprocess, sys, tempfile, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from qa import driver

ROOT = shot.ROOT
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("Set SNOWDAY_DEV_NAME first, so that this never touches another copy.")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
CONFIG = os.path.join(HOME, "config.php")
OUT = os.path.join(ROOT, "shots/review/P-11")
SIZES = [(1366, 600), (1024, 600)]
state = lambda: json.load(open(os.path.join(HOME, "state.json"), encoding="utf-8"))
SITE = f"http://localhost:{state()['web_port']}"
bad, seen, notes = [], set(), []

def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True)
    if not driver.check(yes, what): bad.append(what)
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
    # answers and totals first: a class that still has some refuses to go
    kids = f"(SELECT x.u FROM (SELECT id u FROM users WHERE google_sub LIKE 'seed-p11-%' OR google_sub LIKE 'p11-%' UNION SELECT e.user_id FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {MINE}) x)"
    sql("".join(f"DELETE FROM {t} WHERE user_id IN {kids};" for t in ("answer_events", "daily_student_stats", "daily_skill_stats", "daily_game_stats", "game_sessions")))
    sql(f"""DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.u FROM (SELECT e.user_id u FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {MINE}) x);
        DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE 'seed-p11-%' OR google_sub LIKE 'p11-%';
        DELETE FROM domain_rules WHERE note = 'p-11 test'; DELETE FROM rate_limits;""")
def person(who, name, role="student", home=True):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{who}'), 12), 'seed-p11-{who}', '{role}', '{'question' if adult else 'domain'}', '{'approved' if adult else 'none'}',
         {f"'{who}@school.example'" if adult else 'NULL'}, 'school.example', '{name}', UTC_TIMESTAMP());""")
    if role == "parent" and home: sql(f"INSERT INTO home_openings (user_id, opened_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-p11-{who}';")      # the owner opened classes at home for this one (D108)
    if adult: sql("INSERT IGNORE INTO staff_tour (user_id, chapter, seen_at) SELECT id, 'offered', UTC_TIMESTAMP() FROM users WHERE role <> 'student';")   # the guided tour opens by itself on a first visit (tools/test_tour.py)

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

def web_stop(): driver.stop_dev_web(HOME)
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

class Page(driver.Browser):
    def __init__(self, path="/", google=False, w=1366, h=600, **more):
        self.inject = EARS + (GIS if google else ""); self.path = path
        super().__init__({"w": w, "h": h, "url": SITE + "/legal/none", "outDir": OUT, "args": ["--lang=en-US"], **more})
        self.expect(r"\[request\] 404 .*/legal/none$", "an empty page of the site, to begin on"); self.refused("401", "me", "the page asks who is signed in, and nobody is yet")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": self.inject})
        self.go(path)
    def refused(self, codes, path, why):
        """The server's answers that this part of the test asks for: only these codes, only on this path below /api/v1/."""
        self.expect(rf"\[request\] ({codes}) {re.escape(SITE)}/api/v1/{path}(\?|$)", why)
    def go(self, path="/", settle=True, yes=True):
        """yes: a child who is still signed in answers the question "Are you ...?" (the part "who" looks at that question itself)."""
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + path})
        self.wait("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60, "the title")
        if settle: self.wait("SD.Account.state!=='wait'&&SD.Account.ready.then(()=>true)", 20, "an answer about accounts"); time.sleep(.4)
        if settle and yes and self.ev("!!document.querySelector('#acctBox .acct-who')"): self.ev("document.querySelector('#acctBox .acct-who button').click();0"); time.sleep(.3)
    def maybe(self, expr, secs=10): return super().maybe(expr, secs * 4)   # this computer is often very busy; a good answer costs no time
    def wait(self, js, secs=15, what=None):
        good = self.maybe(js, secs)
        if not good:
            ok(False, "waited in vain for " + (what or js)); self.shot(f"trouble-{len(bad)}.png")
            print("      on screen: " + self.text()[-400:].replace("\n", " / "), self.errors())
        return good
    def text(self): return self.ev("(function(){var b=document.getElementById('acctScreen');return (b&&!b.hidden?b:document.body).innerText})()")
    def sees(self, t, secs=15): return self.wait("(document.getElementById('acctScreen').hidden?document.body:document.getElementById('acctScreen')).innerText.replace(/\\s+/g,' ').toLowerCase().includes(%s)" % json.dumps(t.lower()), secs, f"“{t}”")
    def card(self, name, secs=15):
        """Where the server has the call of D94, a first code is asked about before "joined": say yes."""
        if name in ("joined", "waiting") and self.maybe("SD.AccountUI.screen==='ask'||SD.AccountUI.screen===%s" % json.dumps(name), secs) and self.ev("SD.AccountUI.screen") == "ask": self.press("Yes, join")
        return self.wait(f"SD.AccountUI.screen==={json.dumps(name)}&&!document.querySelector('.acct-card').hasAttribute('aria-busy')", secs, f"the card “{name}”")
    def press(self, t):
        js = f"{FIND}({json.dumps(t)})"
        if not self.wait(f"{js}&&!{js}.disabled", 15, f"a button “{t}”"): raise RuntimeError(f"no button “{t}”")
        self.maybe("[].every.call(document.querySelectorAll('.acct-card,.title-card'),c=>c.getAnimations().every(a=>a.playState==='finished'))", 5)   # a card that still slides in would be missed
        for _ in range(4):      # on a busy computer the page may still move between the measuring and the click: only a click that missed the button is repeated
            self.ev("if(!window.__hears){window.__hears=1;document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button,a,label');if(b)window.__hit=(b.getAttribute('aria-label')||b.textContent||'').replace(/\\s+/g,' ').trim()},true)};window.__hit='';0")
            self.ev(js + ".scrollIntoView({block:'nearest'})")
            x, y = self.ev(f"(function(){{var r={js}.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
            self.click(x, y); time.sleep(.2)
            hit = self.ev("window.__hit")
            if hit is None or hit.startswith(t) or not self.ev(f"!!{js}"): break      # None: the click went to another page
            print(f"      the click meant for “{t}” missed (it met “{hit}”): once more", flush=True)
    def tap_code(self, code):
        for c in code.replace("-", ""): self.press(c)
    def test_sign_in(self, who):
        """The button, then the local stand-in for Google's window."""
        self.press("Sign in with Google"); self.card("standin")
        self.ev(f"document.querySelector('#acctScreen input').value={json.dumps(who)};0"); self.press("Sign in")
    def google(self, *who, press=True, **more):
        """Tap Google's button, and let pretend Google answer the page."""
        self.choose_google()
        self.wait("document.getElementById('fakeGoogle')&&window.__gis", 15, "Google's button")
        if press: self.press("G Sign in with Google")
        nonce = self.ev("__gis.nonce"); self.ev(f"__gis.callback({{credential:{json.dumps(GOOGLE.token(nonce, *who, **more))}}});0")
    def choose_google(self):
        """Our own button first: only then is Google's script there."""
        if not self.ev("!!document.getElementById('fakeGoogle')"): self.press("Sign in with Google")
    def dress(self):
        """Through the look pages to the town."""
        self.wait("SD.App.mode==='create'&&!document.getElementById('create').hidden", 20, "the dressing page")
        tabs = self.ev("[].map.call(document.querySelectorAll('#ctabs .tab'),b=>b.textContent)")
        for _ in tabs: self.press_id("createGo")
        self.town(); return tabs
    def press_id(self, i): self.ev(f"document.getElementById('{i}').click();0"); time.sleep(.35)
    def title(self): return self.wait("SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on')&&!document.getElementById('title').hidden", 30, "the title")
    def cards(self): return self.ev("[].filter.call(document.querySelectorAll('.pcard'),e=>e.getClientRects().length).map(e=>e.querySelector('.nm').textContent)")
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
    person("teach", "Robin T.", "teacher"); sql("UPDATE users SET hd = 'school.example' WHERE google_sub = 'seed-p11-teach'"); t = Person("seed-p11-teach"); ROOM["teacher"] = t
    for key, name, grade, more in (("fir", "Fir Room", 2, {}), ("elm", "Elm Room", 5, {}), ("full", "Tiny Room", 3, {"max_students": 1}), ("shut", "Shut Room", 3, {"join_mode": "locked"}), ("ask", "Ask Room", 4, {"join_mode": "approve"})):
        c = t("POST", "/teacher/classes", {"name": name, "grade": grade, "domain_lock": "any"})
        if more: t("PATCH", f"/teacher/classes/{c['id']}", more)
        ROOM[key] = c
    person("mum", "Dana P.", "parent"); ROOM["family"] = Person("seed-p11-mum")("POST", "/teacher/classes", {"name": "Den Room", "grade": 2})
    person("first", "Cedar C."); Person("seed-p11-first")("POST", "/me/class/join", {"code": ROOM["full"]["code"]})
no_picker = "document.getElementById('gsPill').hidden&&document.getElementById('gsPicker').hidden&&SD.save.player.lockedByTeacher"
def no_limits(): sql("DELETE FROM rate_limits")

# ---------- the parts ----------
def built():
    print("\n== the built copy: links that are kept for a year carry the build name ==")
    with Page() as p:
        p.name = "built copy"
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": "var q=Document.prototype.querySelector;Document.prototype.querySelector=function(s){return s==='meta[name=\"snowday-build\"]'?{content:'b1'}:q.call(this,s)}"}); p.go("/")
        got = p.ev("performance.getEntriesByType('resource').map(e=>e.name.split('/').pop()).filter(n=>/account_ui|account.css|tokens/.test(n)).sort()")
        ok(got == ["account.css?v=b1", "account_ui.js?v=b1", "tokens.css?v=b1"], f"the screens fetched later are stamped too: {got}")
def new_student():
    print("\n== a new student: Google, class code, town ==")
    GOOGLE.on()
    with Page(google=True) as p:
        p.name = "new student"
        t = p.text()
        ok("your character, coins and house are saved to your account" in t and p.ev("document.querySelector('#acctBox a').getAttribute('href')") == "/legal/privacy.html", "the title says what is saved, with a Privacy link")
        ok(all(x in t for x in ("I have a class code", "Or play on this computer", "New player")), "three ways in: Google, class code, guest")
        p.look("title-out", zoom=True)
        p.google("p11-maya", "maya.rivera.secret@student.school.example", "Maya", "Rivera", hd="student.school.example")
        p.sees("Hi, Maya!"); ok("Rivera" not in p.text(), "signed in: “Hi, Maya!”, the first name only")
        p.look("title-new-student")
        p.press("Type my class code"); p.card("code"); p.look("code-empty", zoom=True)
        p.tap_code(ROOM["fir"]["code"][:4]); p.look("code-some"); p.tap_code(ROOM["fir"]["code"][4:])
        said = p.ev("__said.slice(-7)"); want = ROOM["fir"]["code"].replace("-", "")
        ok(". ".join(want) + "." in said[-1] and "Go button" in said[-1] and want[4] in said and p.ev("document.querySelector('.acct-go').classList.contains('ready')"), f"each key and the whole code are spoken, then “tap Go”, and Go pulses: {said}")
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
        p.wait("JSON.parse(localStorage.getItem('snowDay.acct.'+SD.save.account)).players[0].grade===4", 8)
        disk = json.loads(p.ev("localStorage.getItem('snowDay.acct.'+SD.save.account)"))["players"][0]
        ok(disk["grade"] == 4 and not disk.get("email") and not disk.get("googleSub"), "saved, without an address or a Google id")
        s = p.storage() + p.ev("document.documentElement.outerHTML"); ok("secret" not in s and "Rivera" not in s and "school.example" not in s, "address, last name and school are nowhere in the page or the storage")
        p.press_id("homeBtn"); p.title(); p.sees("Fir Room"); p.look("title-student", zoom=True)
        ok(p.ev("[].every.call(document.querySelectorAll('#playerGrid,#newBtn,#teacherBtn'),e=>!e.getClientRects().length)"), "signed in: no guest players, no “New player”, no teacher button")
        p.go("/"); p.sees("Hi, Maya!"); p.press("Play"); p.town(); ok(p.player()["grade"] == 4, "after a reload: straight back into the town")
    GOOGLE.off()

def code():
    print("\n== class codes: the link, wrong, full, closed, moving, waiting ==")
    no_limits(); person("kid", "Willow B."); person("ask", "Aspen D.")
    with Page("/?x=1&join=" + ROOM["fir"]["code"] + "#top") as p:
        p.refused("404|429", r"me/class/join", "codes that do not exist, until it is too many")
        p.refused("403|409", r"me/class/join", "a class that is full or closed, or another class already")
        p.name = "class codes"
        ok(p.ev("location.href") == SITE + "/?x=1#top" and p.ev("history.length") >= 1, "the code is gone from the address bar at once")
        p.card("code"); ok("Is this your class code?" in p.text() and p.ev("document.querySelector('.acct-code').innerText.replace(/\\W/g,'')") == ROOM["fir"]["code"].replace("-", ""), "the link fills the code in and asks")
        p.look("code-link"); p.press("Go"); p.card("signin"); p.look("signin-to-join")
        p.test_sign_in("seed-p11-kid"); p.card("joined"); ok("Fir Room" in p.text(), "after signing in the class is joined"); p.press("Let’s go!"); p.dress()
        ok(ROOM["fir"]["code"] not in p.storage() and "join=" not in p.ev("location.href"), "the code is not stored and not in the address")
        p.press_id("homeBtn"); p.title()
        for key, room, words in (("wrong", "CCC-CCC", "That code did not work."), ("full", ROOM["full"]["code"], "This class is full."), ("closed", ROOM["shut"]["code"], "Your teacher has closed this class"),
                                 ("family", ROOM["family"]["code"], "This code is for a family class. Stay in your school class.")):
            p.go("/?join=" + room); p.card("code"); p.press("Go"); p.sees(words); p.look("code-" + key)
        p.go("/?join=" + ROOM["elm"]["code"]); p.card("code"); p.press("Go"); p.card("move")
        t = p.text(); ok("Move to Elm Room?" in t and "You are in Fir Room now" in t, "in another class already: both names, two big buttons"); p.look("move", zoom=True)
        p.press("No, stay"); p.sees("Fir Room"); ok(value("SELECT c.name FROM enrollments e JOIN classes c ON c.id=e.class_id JOIN users u ON u.id=e.live_user WHERE u.google_sub='seed-p11-kid'") == "Fir Room", "“No, stay” changes nothing")
        p.go("/?join=" + ROOM["elm"]["code"]); p.press("Go"); p.card("move"); p.press("Yes, move me"); p.card("joined"); p.press("Let’s go!"); p.town()
        ok(p.player()["grade"] == 5, "moved: the new class's grade")
        p.press_id("homeBtn"); p.title()
        for key in ("fir", "elm"):
            p.go("/?join=" + ROOM[key]["code"]); p.press("Go"); p.card("move"); p.press("Yes, move me"); p.card("joined")
        p.go("/?join=" + ROOM["fir"]["code"]); p.press("Go"); p.card("move"); p.press("Yes, move me"); p.sees("You have changed classes three times today"); ok("lot of tries" not in p.text() and "You are still in your class" in p.text(), "a fourth move in a day: the real reason"); p.look("move-enough")
        if time.time() % 900 > 780: time.sleep(901 - time.time() % 900)   # five wrong codes in a quarter-hour OF THE CLOCK: all six tries must fall in one
        for _ in range(6):
            p.go("/?join=XXX-XXX"); p.press("Go"); p.maybe("/that code did not work|wait a minute/i.test(document.getElementById('acctScreen').innerText)")   # leaving before the answer: the try may not count
        p.sees("Let’s wait a minute"); ok(not re.search(r"slow_down|429|\d{3}", p.text().split("Go")[0]), "too many wrong codes: kind words, no number"); p.look("code-slow"); no_limits()
    person("newkid", "Alder J.")
    with Page() as p:                                                    # the server's call is not merged yet: this page answers it itself
        p.name = "asked before joining"
        fake = lambda status, body: p.ev("(function(){var f=window.__fetch||(window.__fetch=window.fetch);window.fetch=function(u,o){return String(u).endsWith(SD.Account.LOOKUP.path)?(window.__looked=(window.__looked||0)+1,Promise.resolve(new Response(%s,{status:%d}))):f(u,o)}})();0" % (json.dumps(json.dumps(body)), status))
        p.test_sign_in("seed-p11-newkid"); p.sees("Hi, Alder!"); fake(404, {"error": {"code": "code_not_found", "message": "x"}}); p.press("Type my class code"); p.tap_code("CCCCCC"); p.press("Go"); p.sees("That code did not work"); p.press("Back")
        fake(429, {"error": {"code": "slow_down", "message": "x", "retry_after": 60}}); p.press("Type my class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.sees("Join this class?"); ok(True, "a busy server: asked without the name"); p.press("No")
        fake(200, {"class": {"name": "Fir Room"}}); p.press("Type my class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("ask")
        ok("Join Fir Room?" in p.text() and "Join Fir Room?" in p.ev("__said.slice(-1)[0]"), "the first code asks first, on the screen and aloud"); p.look("ask", zoom=True)
        inside = "SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id=e.user_id WHERE u.google_sub='seed-p11-newkid'"
        p.press("No"); ok(value(inside) == "0", "“No” joins nothing"); p.press("Type my class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.sees("Join Fir Room?"); p.press("Yes, join"); p.card("joined"); ok(value(inside) == "1", "“Yes” joins"); p.press("Let’s go!"); p.dress(); p.press_id("homeBtn"); p.title()
        ok(p.ev("window.__looked") == 4, "asked once for each code")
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
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.name = "a new adult"
        p.google("p11-dana", "dana.secret@office.example", "Dana", "Poe", hd="office.example")
        p.card("role"); p.look("role", zoom=True); p.press("I’m a teacher"); p.card("adult"); ok(p.ev(f"{FIND}('Make my account').disabled"), "the terms come first"); p.look("adult")
        p.press("I am an adult"); p.press("Make my account")
        p.wait("location.pathname==='/teach/'&&/Enter teacher code or await approval|waiting for approval/.test(document.body.innerText)", 25, "the teacher page with the waiting words"); ok("/teach/" in p.ev("location.pathname"), "a new teacher goes to the teacher page and waits there")
        p.go("/"); p.sees("Enter teacher code or await approval"); ok("secret" not in p.ev("document.documentElement.outerHTML") + p.storage(), "back in the game: the waiting words, no address"); p.look("title-adult-waiting", zoom=True)
        p.press("Teacher test play"); p.card("grade"); p.look("grade-adult", grade_ok=True, words=False); p.press("5th grade"); p.press("Play"); p.dress()
        ok(p.sees("Teacher test play") and p.player()["grade"] == 5 and value("SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id=e.user_id WHERE u.google_sub='p11-dana'") == "0", "test play is marked, and belongs to no class"); p.look("town-adult", words=False)
    flag("student_signup", "open")
    with Page(google=True) as p:
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.name = "a player who needs a code"
        p.google("p11-sam", "sam.secret@home.example", "Sam", "Lee", hd="home.example"); p.card("role"); p.press("No, I’m here to play"); p.card("code")
        p.press("Back"); p.sees("Ask your teacher or grown-up for a class code"); p.look("title-needs-code")
        p.press("Play on this computer"); ok(p.wait("document.getElementById('newBtn').getClientRects().length>0", 5), "without a code: guest play on this computer")
    with Page(google=True) as p:
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.name = "a waiting parent with a class link"; who = lambda: value("SELECT CONCAT(role, ' ', approval, ' ', IFNULL(email, '-')) FROM users WHERE google_sub='p11-pat'")
        p.google("p11-pat", "pat.secret@office.example", "Pat", "Oak", hd="office.example"); p.card("role"); p.press("I’m a parent"); p.press("I am an adult"); p.press("Make my account"); p.wait("location.pathname==='/teach/'", 20)
        p.go("/?join=" + ROOM["fir"]["code"]); p.card("adultlink"); ok("Nothing was changed" in p.text(), "a waiting parent opens a class link: an explanation"); p.look("adult-link", zoom=True); p.press("OK"); p.sees("Hi, Pat O.")
        ok(who() == "parent pending pat.secret@office.example", "and the account is as it was")
        p.press("I’m a student, I have a class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("ask"); ok("It will be a student account" in p.text(), "“I’m a student” says first what will change"); p.look("ask-student"); p.press("No"); ok(who() == "parent pending pat.secret@office.example", "“No” changes nothing")
        p.press("Sign out"); p.press("Yes, sign out"); p.wait("SD.Account.state==='out'", 30); p.go("/?join=" + ROOM["fir"]["code"]); p.card("code"); p.press("Go"); p.card("signin")
        p.google("p11-pat", "pat.secret@office.example", "Pat", "Oak", hd="office.example"); p.card("adultlink"); ok(who() == "parent pending pat.secret@office.example", "the same when the parent signs in after typing the code")
    with Page(google=True) as p:
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.name = "a child who tapped teacher"
        p.google("p11-ivy", "ivy.secret@office.example", "Ivy", "Moss", hd="office.example"); p.card("role"); p.press("I’m a teacher"); p.press("I am an adult"); p.press("Make my account"); p.wait("location.pathname==='/teach/'", 20)
        p.go("/"); p.press("I’m a student, I have a class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("ask"); p.press("Yes, join"); p.card("joined"); p.press("Let’s go!"); p.dress()
        ok(value("SELECT CONCAT(role, IFNULL(email, '-')) FROM users WHERE google_sub='p11-ivy'") == "student-" and p.player()["grade"] == 2 and p.ev(no_picker), "a child who tapped “teacher” becomes a student with a class code")
    flag("student_signup", "pilot")
    with Page(google=True) as p:
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.refused("403", r"auth/google", "a school that is not in the pilot")
        p.name = "a school that is not open"
        p.google("p11-kim", "kim.secret@student.other.example", "Kim", "Day", hd="student.other.example"); p.card("stop"); ok("not open for this account" in p.text(), "a school that is not in the pilot: kind words"); p.look("blocked")
    GOOGLE.off()
    with Page() as p:
        p.refused("403", r"(me/save|sync)", "an adult nobody has approved has no save at the server: the game keeps it on this computer")
        p.name = "a known teacher"
        p.test_sign_in("seed-teacher-1"); ok(p.wait("location.pathname==='/teach/'&&document.body.innerText.includes('Pinecone Room')", 25, "the teacher's classes"), "a known teacher goes to the teacher page")
        p.go("/"); p.sees("Hi, Teacher 1!"); p.look("title-adult")

def put_away(p, pid, name):
    """Signed out: the storage has neither the name nor the save. Only with something unsent is there a sealed text, without a name."""
    return name not in p.storage() and f"snowDay.acct.{pid[5:]}" not in p.storage() and p.ev("SD.save.account===null")
def not_you():
    print("\n== “Not you?” on a shared computer ==")
    person("bye", "Juniper E."); person("next", "Laurel K."); guest = {"players": [{"id": "g1", "name": "Ada", "grade": 3, "coins": 40, "look": {"type": "girl"}}], "settings": {"v": 3}}
    out = "window.SD&&SD.App&&SD.App.mode==='title'&&!SD.Account.user&&SD.Account.state==='out'"
    with Page(seed=guest) as p:
        p.name = "not you"
        ok("Ada" in p.text() and "New player" in p.text(), "a guest player is offered beside the sign-in"); p.look("title-out-guest")
        p.test_sign_in("seed-p11-bye"); p.sees("Hi, Juniper!"); ok("Ada" not in p.text(), "signed in: guests are out of sight")
        p.press("Type my class code"); p.tap_code(ROOM["fir"]["code"]); p.press("Go"); p.card("joined"); p.press("Let’s go!"); p.dress(); p.ev("SD.save.addCoins(50);SD.save.updateAccess({largePrint:'large'});SD.save.addTeacherAlert({playerId:SD.save.player.id,playerName:'Juniper E.',message:'x'});0")
        me = p.player(); pid, look = me["id"], p.ev("JSON.stringify(SD.save.player.look)")
        p.ev("SD.save.flush();localStorage.setItem('snowDay.v1.bak',SD.save.dayKey()+'|'+localStorage.getItem('snowDay.v1'))")   # as on the next visit: the spare copy has the player too
        ok(p.storage().count("Juniper") >= 2 and pid in p.storage(), "the player is saved on this computer while signed in")
        p.press_id("soundBtn"); ok(p.ev("!!document.getElementById('acctAddGoogle')&&document.getElementById('acctAddGoogle').hidden"), "the signed-in menu has the place for “Add Google sign-in”"); p.press("Sign out"); p.card("bye"); p.look("sign-out"); p.press("No, stay"); ok(p.ev("SD.App.mode==='hub'&&!SD.E.paused&&!!SD.save.player"), "“No, stay”: the town goes on")
        p.press_id("homeBtn"); p.title(); p.press("Not you?"); p.card("bye"); ok("Your player is saved" in p.text() and "get it back" in p.text(), "signing out says what happens to the player"); p.press("Yes, sign out")
        p.wait(out, 30); p.sees("I have a class code"); time.sleep(.5)
        ok(put_away(p, pid, "Juniper"), "put away: no name, supports, class or notes left in the storage, also not in the spare copy")
        ok(p.cards() == ["Ada"], f"the title offers the guest and nobody else {p.cards()}"); ok('"coins":40' in p.ev("localStorage.getItem('snowDay.v1')"), "the guest player is untouched")
        ok(p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "signed out at the server too")
        p.go("/"); ok(p.cards() == ["Ada"] and "Juniper" not in p.text(), "after a reload: the guests, and nobody signed in"); p.look("title-put-away")
        p.test_sign_in("seed-p11-next"); p.sees("Hi, Laurel!"); ok(p.ev("!SD.Account.player()"), "the next child starts with a player of their own"); p.press("Not you?"); p.press("Yes, sign out"); time.sleep(1); p.wait(out, 30)
        p.test_sign_in("seed-p11-bye"); p.sees("Fir Room"); ok(p.ev("SD.Account.player().coins") == 50, "signed in again: the 50 coins are back"); p.look("title-back"); p.press("Play"); p.town()
        me = p.player(); ok(me["name"] == "Juniper E." and me["coins"] == 50 and p.ev("JSON.stringify(SD.save.player.look)") == look, "and the name and the look"); one = p.call("GET", "/window")                         # two tabs
        two = p.call("POST", "/window/new", {"type": "tab"})["handle"]; p.call("POST", "/window", {"handle": two}); p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": p.inject}); p.go("/"); p.fit(1366, 600)
        p.ev("(function(){var d=JSON.parse(localStorage.getItem('snowDay.v1'));d.players.find(x=>x.id==='g1').coins=77;localStorage.setItem('snowDay.v1',JSON.stringify(d))})()")   # a third tab saved coins meanwhile
        p.press("Not you?"); p.press("Yes, sign out"); time.sleep(1); p.wait(out, 30); p.sees("I have a class code"); p.call("POST", "/window", {"handle": one})
        ok(p.wait(out, 30), "signed out in another tab: this one goes back to the title")
        time.sleep(3); ok(put_away(p, pid, "Juniper") and '"coins":77' in p.ev("localStorage.getItem('snowDay.v1')"), "and writes no name back; the guest's coins are kept"); ok(p.cards() == ["Ada"], "nor shows the player")

def closed():
    print("\n== Google's window closes without signing in ==")
    GOOGLE.on()
    with Page(google=True) as p:
        p.refused("400", r"auth/google", "a broken answer from Google")
        p.name = "closed window"
        p.choose_google(); p.wait("document.getElementById('fakeGoogle')"); p.press("G Sign in with Google"); p.ev("window.dispatchEvent(new Event('focus'));0")
        p.card("closed"); t = p.text(); ok("Your school may need to allow Snow Day. Show this to your teacher" in t and "I have a class code" in t, "the note for the teacher, and the class code beside it"); p.look("window-closed", zoom=True)
        p.ev("__gis.callback({credential:'broken'});0"); p.card("signin"); p.sees("That did not work. Please try the button again."); p.look("late-refusal"); ok(True, "Google's answer comes late and is refused: said on the screen"); p.press("Back"); p.sees("I have a class code")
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
        p.refused("401", r"me/config", "the sign-in was taken away")
        p.refused("503", r"(bootstrap|me|me/config)", "the maintenance switch is on")
        p.expect(r"\[request\] net::ERR_(CONNECTION_REFUSED|CONNECTION_RESET|CONTENT_LENGTH_MISMATCH)", "the test stops the web server, also in the middle of a file")
        p.name = "expired and offline"
        p.test_sign_in("seed-p11-exp"); p.sees("Fir Room"); p.press("Play"); p.dress(); p.ev("SD.save.addCoins(11)")
        out(); p.ev("SD.Account.beat()"); p.card("again"); ok("Your snow day is safe" in p.text() and p.ev("SD.E.paused&&SD.save.player.coins===11"), "a gentle card; the player and the coins are there"); p.look("sign-in-again", zoom=True)
        p.press("Keep playing"); ok(p.wait("SD.AccountUI.screen===null&&!SD.E.paused&&document.getElementById('acctLine').textContent==='Sign in to save'", 5), "“Keep playing” goes on, with a small line"); p.look("town-signed-out", words=False)
        pid = p.player()["id"]; p.press_id("homeBtn"); p.title(); p.sees("Sign in again to get your player back"); ok("Rowan" not in p.text() and not p.cards() and put_away(p, pid, "Rowan"), "back at the title nobody can go on as this child"); p.look("title-expired")
        flag("maintenance", "on"); p.go("/"); ok("Rowan" not in p.text() and p.ev("SD.Account.state") == "off" and not p.cards(), "and not after a reload while the server is away"); flag("maintenance", "off"); p.go("/")
        p.test_sign_in("seed-p11-exp"); p.sees("Fir Room"); p.press("Play"); p.town(); me = p.player(); ok(me["coins"] == 11 and me["name"] == "Rowan F.", "signed in again: the same player")
        out(); p.go("/"); ok("Rowan" not in p.text() and p.ev("SD.Account.state") == "out", "the sign-in ended, then a reload: the sign-in screen"); flag("maintenance", "on"); p.go("/"); ok("Rowan" not in p.text() and p.ev("SD.Account.state") == "off", "then the server goes away: still nobody"); flag("maintenance", "off")
        ok(p.wait("SD.Account.state==='out'&&document.getElementById('acctBox').innerText.includes('class code')", 40), "the server comes back: the open title offers the sign-in by itself"); p.go("/")
        p.test_sign_in("seed-p11-exp"); p.sees("Fir Room"); flag("maintenance", "on"); p.go("/"); p.sees("Hi, Rowan!"); ok(True, "a sign-in that is still good goes on without the server")
        p.ev("document.cookie='sd_here=; path=/; max-age=0';0"); p.go("/"); ok("Rowan" not in p.text(), "but not once the browser was closed (its cookies are gone)"); flag("maintenance", "off"); p.go("/"); p.press("Play"); p.town()
        out(); p.ev("SD.Account.beat()"); p.card("again"); p.test_sign_in("seed-p11-oth"); ok(p.wait("SD.App.mode==='title'&&document.body.innerText.includes('Hi, Hazel!')", 20), "somebody else signs in there: back to the title, as themselves")
        p.go("/"); p.press("Play"); p.dress(); p.ev("SD.save.addCoins(5)")
        web_stop(); p.ev("SD.Account.beat()"); ok(p.sees("Not connected. Saved here for now"), "the server stops: a small line"); p.look("town-offline", words=False)
        a = p.ev("SD.E.renderer.info.render.frame"); p.ev("SD.save.addCoins(3)"); time.sleep(.6)
        ok(p.ev("SD.E.renderer.info.render.frame") > a and p.player()["coins"] == 8 and p.wait("localStorage.getItem('snowDay.acct.'+SD.save.account).includes('\"coins\":8')", 8), "play and saving go on")
        p.ev("SD.App.startGame('sled');0"); ok(p.wait("SD.Games.current()==='sled'", 30), "a game still starts"); p.ev("SD.Games.quit();0"); p.town()
        web_start(); p.ev("SD.Account.beat()"); ok(p.wait("document.getElementById('acctLine').hidden", 10), "the server is back: the line goes away")
        flag("maintenance", "on")
        p.go("/"); p.sees("Not connected"); t = p.text(); ok("Hi, Hazel!" in t and not re.search(r"503|maintenance", t), "a start while the server is closed: your own player, and no error words"); p.look("title-offline")
        p.press("Play"); ok(p.town() and p.player()["coins"] == 8, "playing without the server")
        flag("maintenance", "off")
        p.press_id("homeBtn"); p.title()
        pid = p.ev("SD.save.account"); web_stop(); p.ev("SD.save.player=SD.Account.player();SD.save.addCoins(1);SD.save.player=null;0")            # something the server does not have
        p.press("Not you?"); p.press("Yes, sign out"); p.wait("!SD.Account.user&&SD.AccountUI.screen===null", 20); got = p.ev(f"SD.Sync.openStore().then(s=>s.all('{pid}')).then(l=>l.filter(e=>e.type==='coins').map(e=>[e.d.amount,!!e.m]))"); ok("Hazel" not in p.storage() and p.ev("SD.save.account===null") and [1, True] in got, "signing out without the server: the coin it does not have waits under a seal, no name is left", got)
        web_start(); p.go("/"); ok(p.wait("SD.Account.state==='out'", 10) and p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "and the server hears of it at the next start")

def guest():
    print("\n== no server at all: today's game ==")
    seed = {"players": [{"id": "g1", "name": "Ada", "grade": 3, "coins": 40, "look": {"type": "girl"}}], "settings": {"v": 3, "roamLimit": 0}}
    SAME = "JSON.stringify(['.lead','#playerGrid','#newBtn','#teacherBtn'].map(q=>document.querySelector('#title '+q).getClientRects().length>0).concat(SD.Account.state,!document.getElementById('acctBox'),document.getElementById('title').className,document.querySelector('.pcard').innerText))"
    for host in ("127.0.0.1", "localhost"):
        with driver.Browser({"w": 1366, "h": 600, "outDir": OUT, "seed": seed, "inject": EARS, "expect": [[r"\[request\] 404 .*/api/v1/bootstrap", "a plain file server has no accounts: the game asks once"]] if host == "localhost" else []}) as b:
            if host == "localhost":                                      # here the game does ask, and a plain file server says 404
                at = b.origin.replace("127.0.0.1", host); b.call("POST", "/url", {"url": at + "/__blank"}); b.ev(f"localStorage.setItem('snowDay.v1',{json.dumps(json.dumps(seed))})"); b.call("POST", "/url", {"url": at + "/"})
            b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60); b.wait_for("SD.Account.state==='off'&&SD.Account.ready.then(()=>true)", 10); time.sleep(.6)
            asked = [m for m in b.srv.missing if "/api/" in m]
            files = b.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/account_ui|account.css|tokens.css/.test(n)).length"); ok(files == 0, f"{host}: the account screens are not fetched")
            r = json.loads(b.ev(SAME)); ok(r[:7] == [True] * 4 + ["off", True, "screen"] and "Ada" in r[7], f"{host}: the title as it always was ({'asked once' if asked else 'did not ask'} for a server)"); b.shot(f"guest-{host}.png")
            if host == "localhost":
                b.srv.missing.clear(); b.call("POST", "/url", {"url": at + "/"}); b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60); time.sleep(1); ok(not b.srv.missing, "a second visit within the hour does not ask again")
            b.ev("document.querySelector('.pcard').click();0"); b.wait_for("SD.App.mode==='hub'&&!document.getElementById('dock').hidden", 60)
            ok(b.ev("!document.getElementById('gsPill').hidden&&!document.getElementById('acctLine')"), f"{host}: a guest has the same town")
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
            p.refused("401|423", r"auth/roster/sign-in", "wrong pictures, until the card is locked")
            p.name = f"picture login, {n} pictures"
            right = cards["Maya R."]["pictures"]; pad(p, ["fox" if right[0] != "fox" else "owl"] + right[1:], "Maya R.", n, code=c["code"], right=right, unlock=lambda: t("POST", f"/teacher/classes/{c['id']}/roster/{cards['Maya R.']['id']}/unlock"))
            ok(p.player()["grade"] == n and p.player()["name"] == "Maya R.", "signed in with pictures: in the town with the class's grade")
        if n == 3:
            GOOGLE.on()
            try: tie(c, cards["Bo C."], t)
            finally: GOOGLE.off()
    flag("picture_login", "off")

def tie(c, card, t):
    """D89: a child with a card adds the Google account to the same player. The teacher says yes."""
    say = {x["id"]: x["say"] for x in json.load(open(os.path.join(ROOT, "teach/img/pictures/names.json"), encoding="utf-8"))}
    with Page(google=True) as p:
        p.name = "a card child adds Google"; p.press("I have a class code"); p.tap_code(c["code"]); p.press("Go"); p.card("names"); p.press("Bo C."); p.card("pictures")
        for x in card["pictures"]: p.press(say[x])
        p.press("Go"); p.sees("Hi, Bo!"); ok(p.wait("SD.Account.state==='in'&&!document.getElementById('acctAddGoogle').hidden", 20), "the sound menu offers it, and the title does not"); p.ev("document.getElementById('audioMixer').hidden=false;0"); p.shot("add-google-1366.png"); p.press("Add Google"); p.card("tie")
        p.google("p11-bo", "bo.secret@student.school.example", "Bo", "Chan", hd="student.school.example"); p.card("tied"); ok("Your teacher will say yes soon" in p.text(), "asked: the teacher has to say yes"); p.press("OK")
        ok(value(f"SELECT CONCAT(IFNULL(u.google_sub, 'none'), ' ', l.state) FROM users u JOIN google_links l ON l.user_id = u.id WHERE u.public_id = '{card['id']}'") == "none pending", "nothing about the player has changed yet")
        r = t("GET", f"/teacher/classes/{c['id']}/google-links"); q = next(x for x in r["students"] if x["id"] == card["id"])["request"]; t("POST", f"/teacher/classes/{c['id']}/students/{card['id']}/google-link/{q['id']}/approve")
        ok(value("SELECT CONCAT(public_id, ' ', COUNT(*)) FROM users WHERE google_sub = 'p11-bo' GROUP BY public_id") == card["id"] + " 1", "with the yes the Google account is the card child's own: one student")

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
    p.press("Undo"); ok(p.ev("document.querySelectorAll('.acct-slots .on').length") == 1, "undo takes the last one back"); tap(wrong[1:]); ok(("Is that all" if len(wrong) < n else "Now tap") in p.ev("__said.slice(-1)[0]") and p.ev("document.querySelector('.acct-go').classList.contains('ready')") == (len(wrong) == n), "after the last picture: “tap Go” aloud, and Go pulses"); p.look(f"pictures-picked-{n}"); p.press("Go")
    ok(p.sees("Not quite. Look at your card and try again. 4 tries left."), "a wrong try: gentle, tries left, not which one was wrong"); ok(p.ev(f"{FIND}('Go').disabled&&document.querySelectorAll('.acct-slots .on').length===0"), "and the places are empty again"); p.look(f"pictures-wrong-{n}")
    if right: tap(right); p.press("Go"); p.sees("Hi, Maya!"); ok(p.ev("document.getElementById('acctScreen').innerHTML===''&&!document.documentElement.outerHTML.includes('img/pictures')"), "signed in: no trace of the pictures in the page"); p.press("Not you?"); p.press("Yes, sign out"); time.sleep(1); p.wait("SD.Account.state==='out'", 30); names(); p.press(name); p.card("pictures")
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
    ok(re.findall(r"'(\w+)' => '", pics) == [x["id"] for x in names], "the twelve pictures are the server's, in its order")
    ok("console." not in js, "the screens write nothing to the console")

def who():
    print("\n== “Are you ...?”: a fresh start with somebody signed in ==")
    person("w", "Tansy P."); Person("seed-p11-w")("POST", "/me/class/join", {"code": ROOM["fir"]["code"]})
    out = "window.SD&&SD.App&&SD.App.mode==='title'&&!SD.Account.user&&SD.Account.state==='out'"
    with Page() as p:
        p.name = "who is there"
        p.test_sign_in("seed-p11-w"); p.sees("Hi, Tansy!"); ok(p.ev("!document.querySelector('.acct-who')"), "just signed in: not asked again")
        p.press("Play"); p.dress(); p.ev("SD.save.addCoins(6);0")
        p.go("/", yes=False); t = p.text(); ok("Are you Tansy?" in t and "Play" not in t and "Hi," not in t, "a fresh start: asked first, no Play", t[:200]); ok("Are you Tansy?" in p.ev("__said.slice(-1)[0]||''") and "No, I’m not" in p.ev("__said.slice(-1)[0]||''"), "and aloud, with both answers")
        r = p.ev("[].map.call(document.querySelectorAll('.acct-who button'),b=>{const r=b.getBoundingClientRect(),c=getComputedStyle(b);return [Math.round(r.width),Math.round(r.height),c.backgroundImage+c.backgroundColor]})"); ok(len(r) == 2 and abs(r[0][0] - r[1][0]) < 3 and r[0][1:] == r[1][1:] and r[0][1] >= 60, "two equal buttons", r); p.look("who-title", zoom=True)
        p.press("Yes, I’m Tansy"); p.sees("Hi, Tansy!"); p.press("Play"); p.town(); p.press_id("homeBtn"); p.title(); p.sees("Hi, Tansy!"); ok(True, "yes: plays, and is not asked again before the next start")
        p.go("/", yes=False); p.press("No, I’m not"); p.wait(out, 40, "the title, signed out"); time.sleep(1); ok("Tansy" not in p.text() + p.storage() and p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "no: signed out properly, nobody's name, also at the server")
        ok(value("SELECT balance FROM wallets w JOIN users u ON u.id=w.user_id WHERE u.google_sub='seed-p11-w'") == "6", "and the coins had been sent")

def first_time():
    print("\n== a brand-new child: signs in, dresses, learns the town; and after a fresh start is asked first ==")
    person("ft", "Robin F."); Person("seed-p11-ft")("POST", "/me/class/join", {"code": ROOM["fir"]["code"]})
    with Page() as p:
        p.name = "first time"; p.inject = p.inject.replace("window.SD_TOWN_TEST={noIntro:true};", ""); p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": "window.SD_TOWN_TEST={};"}); p.go("/")
        p.test_sign_in("seed-p11-ft"); p.sees("Hi, Robin!"); ok(p.ev("!document.querySelector('.acct-who')"), "no question right after signing in"); p.press("Play")
        p.wait("SD.App.mode==='create'&&!document.getElementById('create').hidden", 20, "the dressing page")
        for _ in p.ev("[].map.call(document.querySelectorAll('#ctabs .tab'),b=>b.textContent)"): p.press_id("createGo")
        ok(p.wait("window.SD_TOUR", 60), "after dressing up the first-time tour begins"); at = p.ev("SD_TOUR.step"); p.ev("SD.save.flush();0")
        p.go("/", yes=False); ok("Are you Robin?" in p.text() and not p.ev("window.SD_TOUR||null"), "a fresh start in the middle of it: first the question, no tour behind it")
        p.press("Yes, I’m Robin"); p.press("Play"); ok(p.wait("window.SD_TOUR", 60) and p.ev("SD_TOUR.step") == at, "then the tour goes on where it was", (at, p.ev("window.SD_TOUR&&SD_TOUR.step")))

def left_open():
    print("\n== “Sign out” that the server has not heard ==")
    teach = "document.body.innerText"
    with Page() as p:
        p.expect(r"\[request\] (net::ERR_CONNECTION_REFUSED|503) ", "the test stops the server, and closes it for repairs")
        p.name = "not signed out yet"
        p.test_sign_in("seed-p11-teach"); p.wait("location.pathname==='/teach/'&&" + teach + ".includes('Fir Room')", 25, "the classes"); p.go("/"); p.sees("Robin T.")
        web_stop(); p.press("Sign out"); p.press("Yes, sign out"); p.sees("You are NOT signed out yet"); t = p.text(); ok("close this browser" in t and "Try again" in t, "a grown-up is told in plain words, and what to do"); p.look("not-signed-out", zoom=True)
        ok("NOT signed out" in " ".join(p.ev("__said")) and "sd_here" not in p.ev("document.cookie") and p.ev("!SD.Account.user"), "said aloud too; here nobody is signed in any more")
        p.press("Try again"); p.sees("Still not connected"); web_start()
        p.call("POST", "/url", {"url": SITE + "/teach/"}); p.wait(teach + ".length>40", 25); time.sleep(1.5)
        ok(p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401 and "Fir Room" not in p.ev(teach), "the next person opens the teacher page: the old sign-in ends first, no class is shown")
        ok("out" not in p.ev("localStorage.getItem('snowDay.account.v1')"), "and the mark is gone")
        p.go("/"); p.test_sign_in("seed-p11-teach"); p.wait("location.pathname==='/teach/'&&" + teach + ".includes('Fir Room')", 25); p.ev("[...document.querySelectorAll('button')].find(b=>/Your account/.test(b.getAttribute('aria-label')||b.textContent)).click();0"); time.sleep(.6); web_stop(); p.ev("[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^Sign out$/.test(b.textContent.trim())).click();0"); time.sleep(1.5)
        ok(p.ev("(JSON.parse(localStorage.getItem('snowDay.account.v1'))||{}).out") == 2, "“Sign out” on the teacher page without a network leaves the same mark"); web_start(); p.go("/"); ok(p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "and the game ends it")
    person("lo", "Wren L.")
    with Page() as p:
        p.expect(r"\[request\] (net::ERR_CONNECTION_REFUSED|503) ", "the test stops the server, and closes it for repairs")
        p.name = "a child, and nobody touches the page"
        p.test_sign_in("seed-p11-lo"); p.sees("Hi, Wren!"); web_stop(); p.press("Not you?"); p.press("Yes, sign out"); p.sees("Ask a grown-up"); ok("Wren" not in p.storage(), "a child is told to ask a grown-up; no name left"); p.look("not-signed-out-child")
        web_start(); n = "SELECT COUNT(*) FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.google_sub='seed-p11-lo' AND s.revoked_at IS NULL"
        for _ in range(40):
            if value(n) == "0": break
            time.sleep(.5)
        ok(value(n) == "0", "the server is back: the page ends the sign-in by itself"); p.wait("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account.state==='out'&&!document.querySelector('.acct-undone')", 30, "the ordinary title")
        flag("maintenance", "on"); p.ev("localStorage.setItem('snowDay.account.v1',JSON.stringify({on:1,out:1}));0"); p.go("/"); ok(p.sees("You are NOT signed out yet"), "still said after a reload while the server is closed"); flag("maintenance", "off")

PARTS = {"who": who, "first": first_time, "left": left_open, "signs": signs, "built": built, "new": new_student, "code": code, "adults": adults, "notyou": not_you, "closed": closed, "expired": expired, "guest": guest, "keys": keys, "pictures": pictures}
def main():
    global GOOGLE
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); GOOGLE = Google()
    before = dict(line.split(None, 1) for line in subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php")], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), capture_output=True, text=True, check=True).stdout.splitlines())
    def back():
        for f in ("accounts_mode", "student_signup", "maintenance", "picture_login"): flag(f, before[f].strip())
        clean()
    clean(); audit = value("SELECT IFNULL(MAX(id), 0) FROM audit_log"); atexit.register(lambda: (back(), sql(f"DELETE FROM audit_log WHERE id > {audit}; DELETE FROM rate_limits; DELETE FROM app_kv WHERE k LIKE 'nonce.%' OR k LIKE 'move.%'"))); flag("accounts_mode", "optional"); flag("student_signup", "pilot")
    sql("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('student.school.example', 'student', 0, 'p-11 test', UTC_TIMESTAMP())")
    classes()
    for w in want:
        no_limits()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    print("\n" + "\n".join(notes + [f"{len(bad)} failed" if bad else "all good", *(f"  {b}" for b in bad)]))
    sys.exit(1 if bad else 0)
if __name__ == "__main__": driver.main(main)
