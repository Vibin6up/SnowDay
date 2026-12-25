#!/usr/bin/env python3
"""Does every control on the teacher's settings pages change the game? (P-13; finding A1 of the pilot readiness audit)

Usage:  export SNOWDAY_DEV_NAME=<a name of your own>
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_settings_reach.py              all parts
        python3 tools/test_settings_reach.py page live    only these (page signin live child skills middle owner)
        python3 server/dev.py down

  page    opens the real teacher page and reads which controls stand there (class page, its private panel, one student's panel). It FAILS when one is
          neither in CONTROLS below nor "hidden" in server/config/settings.php, when a hidden one is shown, and when the list and the page differ
  signin  a child signs in to a class with the usual settings, another to a class where everything is set differently
  live    every control, every value it has, changed for the class while the child plays: the real call of the teacher page, the game's own next look at the server
  child   everything set for one child against the class: the child's own wins, a classmate has the class's, and "same as the class again" works
  skills  Off, Focus, Review, and a skill of another grade
  middle  a change in the middle of a question, or of a game, waits
  owner   the owner's earning speed; and the old settings panel of the game stays shut for a signed-in child

A new setting needs a line in CONTROLS: how to look (a probe: something the child sees, hears or is asked), and what each value must look like. What is
watched is the game itself: the question on the card, the lines that are spoken, the Map, the snowball fight. The page runs on the fast clock of tools/playbot.py
when a clock has to run out. It makes its own people (seed-p13-...) and removes them. Exit 1 when a check fails."""
import atexit, json, os, re, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver

ROOT = shot.ROOT
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("Set SNOWDAY_DEV_NAME first, so that this never touches another copy.")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
with open(os.path.join(HOME, "state.json"), encoding="utf-8") as fh: SITE = f"http://localhost:{json.load(fh)['web_port']}"
OUT = os.path.join(ROOT, "shots/review/P-13")

def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True)
    return driver.check(yes, what)

# ---------- the server side ----------
def dev(*args, **kw): return subprocess.run([sys.executable, os.path.join(ROOT, "server/dev.py"), *args], capture_output=True, text=True, check=True, **kw).stdout
sql = lambda text: dev("sql", input=text)
def flag(*a): return subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), *map(str, a)], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(HOME, "config.php")), check=True, capture_output=True, text=True).stdout
MINE = "(SELECT id FROM users WHERE google_sub LIKE 'seed-p13-%')"
def clean():
    # the log of settings names children by number: with the children gone its lines would belong to nobody (server/tests/gate/delete_test.php looks for that)
    sql(f"DELETE FROM audit_log WHERE actor_id IN {MINE} OR target_type = 'user' AND target_id IN {MINE} OR class_id IN (SELECT id FROM classes WHERE owner_user_id IN {MINE});" + "".join(f"DELETE FROM {t} WHERE user_id IN {MINE};" for t in ("answer_events", "daily_student_stats", "daily_skill_stats", "daily_game_stats", "game_sessions"))
        + f"DELETE FROM enrollments WHERE user_id IN {MINE}; DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE 'seed-p13-%'; DELETE FROM rate_limits;")
def person(who, name, role="student"):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('p13{who}'), 12), 'seed-p13-{who}', '{role}', '{'question' if adult else 'domain'}', '{'approved' if adult else 'none'}', {f"'p13-{who}@school.example'" if adult else 'NULL'}, 'school.example', '{name}', UTC_TIMESTAMP());""")
    if adult: sql("INSERT IGNORE INTO staff_tour (user_id, chapter, seen_at) SELECT id, 'offered', UTC_TIMESTAMP() FROM users WHERE role <> 'student';")
class Person:
    """Somebody signed in through the API, beside the browser."""
    def __init__(self, who):
        self.s, self.csrf = requests.Session(), ""
        me = self("POST", "/auth/test", {"google_id": "seed-p13-" + who})["me"]; self.csrf, self.id = me["csrf"], me["user"]["id"]
    def __call__(self, method, path, body=None):
        for wait in (0, 3, 30):
            if wait: sql("DELETE FROM rate_limits"); time.sleep(.3)
            r = self.s.request(method, SITE + "/api/v1" + path, json=None if method == "GET" else body or {}, headers={"Origin": SITE, "X-SD-CSRF": self.csrf}, timeout=30)
            if r.status_code != 429: break
        data = r.json() if r.text else None
        if r.status_code >= 400: raise RuntimeError(f"{method} {path}: {r.status_code} {data}")
        return data

class Room:
    """A class of the teacher, and the calls its settings page makes."""
    def __init__(self, teacher, name):
        self.t, c = teacher, teacher("POST", "/teacher/classes", {"name": name, "grade": 3, "domain_lock": "any"}); self.id, self.code, self.at = c["id"], c["code"], f"/teacher/classes/{c['id']}"
    def join(self, who, name):
        person(who, name); kid = Person(who); kid("POST", "/me/class/join", {"code": self.code}); return kid
    def all(self, values, **more): return self.t("PATCH", self.at + "/settings", {"set": values, **more})
    def one(self, kid, values=None, **more): return self.t("PATCH", f"{self.at}/students/{kid.id}/settings", {**({"set": values} if values else {}), **more})
    def same(self, kid): return self.t("DELETE", f"{self.at}/students/{kid.id}/settings")
    def list(self): return self.t("GET", self.at + "/settings")["list"]

# ---------- the game, and what a child gets from it ----------
EARS = r"""window.__botOff=true;window.__draw=30;window.__utter=[];window.SpeechSynthesisUtterance=function(t){this.text=t};
Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{speaking:false,paused:false,pending:false,cancel(){},pause(){},resume(){},addEventListener(){},getVoices:()=>[],
 speak(u){__utter.push([u.text,u.rate]);setTimeout(()=>{if(u.onstart)u.onstart();setTimeout(()=>{if(u.onend)u.onend()},40)},5)}}});
window.__mic=0;window.webkitSpeechRecognition=window.SpeechRecognition=function(){this.start=function(){__mic++};this.stop=this.abort=function(){}};
// while the fast clock runs the server is far away: a second of the network would be minutes in the game
(function(){var f=window.fetch;window.fetch=function(u){return window.__turbo&&/\/api\//.test(String(u&&u.url||u))?Promise.reject(new TypeError('the fast clock runs')):f.apply(window,arguments)}})();"""
PROBES = r"""(function(){const $=(i)=>document.getElementById(i),Q=()=>SD.Q,seen=(e)=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const until=(f,s)=>new Promise(r=>{const a=__vt(),i=setInterval(()=>{let v=null;try{v=f()}catch(e){}if(v||__vt()-a>(s||20)){clearInterval(i);r(v||null)}},40)}),pause=(s)=>until(()=>false,s);
 const fast=async(f)=>{__draw=0;__turbo=true;try{return await f()}finally{__turbo=false;__draw=30}};
 const town=()=>until(()=>SD.App.mode==='hub'&&!$('dock').hidden&&!$('fade').classList.contains('on')&&!SD.Games.running(),60);
 const leave=async()=>{SD.Games.quit();if(!$('results').hidden)$('resGo').click();await town()};
 const calm=()=>{const p=SD.save.player;p.haste=undefined;p.mathScaffold={};p.skillStreaks={};SD.Remediation.clearPending();SD.App.resetRoam()};
 const lines=()=>__utter.map(x=>x[0]).join(' | '),open=()=>until(()=>!$('qAnswers').classList.contains('wait')&&document.querySelector('#qAnswers .ans'),10);
 const ask=async(q)=>{calm();Q().cancel();__utter=[];Q().round({count:1,question:q});await open();return q};
 const wrong=(q)=>q.answers.find(a=>!a.correct&&!a.el.disabled).el,again=async()=>{await pause(1);return $('qNext').hidden};
 window.__town=town;
 window.P={
  // one math question on the card, from the first word to the second try
  async card(){const q=await ask(Q().fromSkill('m3_mult',3)),r={},ans=q.answers[0].el,c=getComputedStyle($('qTitle'));await pause(1.2);r.spoken=lines().length>0;
   r.tools=[...document.querySelectorAll('#qTools [data-math-tool]')].filter(seen).map(b=>b.dataset.mathTool).sort().join();
   r.font=parseFloat(getComputedStyle($('qCard')).getPropertyValue('--lp'))||1;r.spacing=c.letterSpacing;r.edge=getComputedStyle(ans).borderTopColor+getComputedStyle(ans).borderTopWidth+getComputedStyle(ans).boxShadow+c.color;r.badge=seen(ans.querySelector('.cb-shape'));
   r.scan=!!document.querySelector('#qAnswers .scan-focus');r.sfx=+SD.A.sfxVolume().toFixed(2);
   __utter=[];$('qHear').click();await pause(1.5);r.choices=/Is it /.test(lines());r.rate=(__utter[0]||[])[1];Q().cancel();
   const w=await ask(Q().fromSkill('m3_mult',3));$('soundCue').hidden=true;wrong(w).click();r.second=await again();r.cue=seen($('soundCue'));Q().cancel();return r},
  // the microphone: how often the browser is asked for it while a question is up
  async mic(){__mic=0;const q=await ask(Q().fromSkill('m3_mult',3));await pause(4);Q().cancel();return __mic>0},
  async picture(){await Q().loadPictures();await ask(Q().fromSkill('m0_count'));await pause(1);const r={tap:!!document.querySelector('.q-tap'),spoken:lines().length>0};Q().cancel();return r},
  async pictureSecond(){await Q().loadPictures();const q=await ask(Q().fromSkill('m0_count')),t=document.querySelector('.q-tap');if(t){t.click();await open();await pause(1)}wrong(q).click();const r=await again();Q().cancel();return r},
  // which questions come: 400 of them
  async draws(){if(['math','ela'].some(s=>Q().level(s)==='K'))await Q().loadPictures();const r={math:{},ela:{},skills:{}};for(let i=0;i<400;i++){const q=Q().next({});r[q.subject][q.grade]=1;const k=q.skill+':'+q.grade;r.skills[k]=(r.skills[k]||0)+1}
   return{math:Object.keys(r.math).join(),ela:Object.keys(r.ela).join(),skills:r.skills}},
  // the snowball fight up to the first answer of its question break
  async snow(){calm();const H=window.SD_SNOW_TEST={},r={};return fast(async()=>{SD.App.startGame('snowball');await until(()=>H.state&&H.state.phase==='build'&&H.api,60);H.api.ready();await until(()=>H.state.phase==='fight',60);
    r.secs=Math.round(H.state.time);r.guard=!!document.querySelector('#gameChips [data-id="guard"]');H.api.end();await until(()=>Q().isOpen(),60);r.of=$('qCount').textContent;
    await open();const a=SD.save.player.coins,q=__asked;q.answers.find(x=>x.correct).el.click();await pause(.3);r.paid=SD.save.player.coins-a;await leave();window.SD_SNOW_TEST=undefined;return r})},
  async cocoa(){calm();const H=window.SD_COCOA_TEST={},n=SD.Q.next;SD.Q.next=()=>({skill:'m1_add20',subject:'math',grade:1,title:'4 + 3 = ?',speak:'4 plus 3',answers:[{text:'7',correct:true},{text:'6'},{text:'8'}],explain:''});
   try{return await fast(async()=>{SD.App.startGame('cocoa');await until(()=>H.state&&H.state.waiting,90);const m=H.state.mode;await leave();return m})}finally{SD.Q.next=n;window.SD_COCOA_TEST=undefined}},
  // seconds from one gate question of the sled hill to the next
  async ride(){calm();const at=[],w=SD.Whiteboard.setQuestion;let last=null;SD.Whiteboard.setQuestion=function(q){if(q&&q!==last){last=q;at.push(__vt())}return w.apply(this,arguments)};window.SD_SLED_TEST={auto:true,time:1,tier:'bunny',steer:'right'};__botOff=false;
   try{return await fast(async()=>{SD.App.startGame('sled');await until(()=>at.length>2,300);await leave();return at.length>2?Math.round(at[2]-at[1]):null})}finally{__botOff=true;SD.Whiteboard.setQuestion=w;window.SD_SLED_TEST=undefined}},
  // seconds of play in town until the Brain Boost asks; null = not within ten minutes
  async boost(){calm();return fast(async()=>{const t=__vt(),yes=await until(()=>!$('roamModal').hidden,600);const s=yes?Math.round((__vt()-t)/10)*10:null;$('roamModal').hidden=true;SD.E.paused=false;SD.App.resetRoam();return s})},
  async map(){$('mapBtn').click();await until(()=>!$('townMap').hidden,5);const n=document.querySelectorAll('#tmSpots .st-locked').length;$('townMap').hidden=true;return n},
  coins(){SD.UI.setCoins(12);const t=$('coinNum').textContent.trim();SD.UI.setCoins(SD.save.player.coins);return t},
  // the sky: which light, and does it move on with the play time?
  async sky(){const c=SD.E.worldClock,was=c.sky,look=()=>JSON.stringify(SD.E.env()),n=SD.E.env().name;c.sky=.02;await pause(.6);const a=look();c.sky=.5;await pause(.6);const b=look();c.sky=was;return a!==b?'cycle':n},
  async santa(){const prev=JSON.stringify(SD.Town.test.santaState().gifts);SD.Town.test.santa();const w=await until(()=>{const st=SD.Town.test.santaState();return JSON.stringify(st.gifts)!==prev&&st.sleigh},20);return w},
  kid:()=>+(SD.App.kid._gradeP.height).toFixed(2),
  hub:async()=>!!await until(()=>!$('audioHub').hidden,4),
  async quiet(){SD.App.resetRoam();__utter=[];const m=SD.A.mixerState();await ask(Q().fromSkill('m3_mult',3));await pause(1.2);const r={music:m.musicOn,effects:m.sfxOn,spoken:lines().length>0};Q().cancel();return r}
 };
 const s0=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(q){if(q)window.__asked=q;return s0.apply(this,arguments)};
 window.__job=(name)=>{window.__r=null;Promise.resolve().then(()=>P[name]()).then(v=>{__r={v:v===undefined?null:v}},e=>{__r={e:String(e&&e.stack||e)}});return 0};
})();0"""

class Game(driver.Browser):
    """The game of one child, signed in as with the button of the title."""
    def __init__(self, who, tour=False):
        super().__init__({"w": 1366, "h": 768, "url": SITE + "/legal/none", "outDir": OUT, "args": ["--lang=en-US"]})
        self.expect(r"\[request\] 404 .*/legal/none$", "an empty page of the site, to begin on"); self.expect(rf"\[request\] 401 {re.escape(SITE)}/api/v1/me$", "the page asks who is signed in, and nobody is yet")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": EARS + playbot.INJECT + ("" if tour else "window.SD_TOWN_TEST={noIntro:true};")})
        self.call("POST", "/url", {"url": SITE + "/"}); self.need("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 90, "the title")
        self.ev("SD.Account.ready.then(()=>0)"); self.ev(f"SD.Account.testSignIn('seed-p13-{who}').then(()=>0)")
        self.ev("(()=>{const A=SD.Account,p=A.player()||A.makePlayer(SD.Kid.randomLook(),3);window.__done=1;if(!window.__set0){window.__set0=1;__setup()}SD.App.enterHub(p);return 0})()")
        self.need("SD.App.mode==='hub'&&!document.getElementById('fade').classList.contains('on')", 90, "the town"); self.ev(PROBES); self.got = {}
    def need(self, js, secs, what):
        if not self.wait_for(js, secs, what): raise RuntimeError("waited in vain for " + what)
    def probe(self, name):
        """What the child gets, looked at once and kept until something is changed."""
        if name not in self.got:
            self.ev(f"__job('{name}')"); self.need("window.__r", 240, "the probe " + name); r = self.ev("__r")
            if "e" in r: raise RuntimeError(f"{name}: {r['e'][:400]}")
            self.got[name] = r["v"]
        return self.got[name]
    def hears(self):
        """The game's own look at the server, that comes once a minute."""
        sql("DELETE FROM rate_limits"); self.ev("SD.Account.beat().then(()=>0)"); self.got = {}; self.need("!SD.Account.fitLater", 10, "the settings to be taken in")

# ---------- every control: [the probe, what of it, what each value must look like] ----------
of = lambda k: (lambda r: r[k])
PLAIN = {}                                      # the card of a child without any support, to compare with
SKY = {"cycle": "cycle", "morning": "morning", "midday": "midday", "afternoon": "afternoon", "twilight": "twilight"}
LEVELS = {0: "K", 1: "1", 2: "2", 3: "3", 4: "4", 5: "5"}
on_off = {True: True, False: False}
CONTROLS = {
    "appearance_grade": ("kid", lambda r: r, {1: 1.57, 2: 1.71, 3: 1.85, 4: 1.93, 5: 2.02}),
    "q_grade_math": ("draws", of("math"), LEVELS), "q_grade_ela": ("draws", of("ela"), LEVELS),
    "subject_mode": ("draws", lambda r: "both" if r["math"] and r["ela"] else "math" if r["math"] else "ela", {"both": "both", "math": "math", "ela": "ela"}),
    "qCount": ("snow", of("of"), {3: "1/3", 4: "1/4", 5: "1/5"}),
    "secondTry": ("card", of("second"), on_off),
    "roamLimit": ("boost", lambda r: r, {0: None, 120: 120, 180: 180, 300: 300, 480: 480}),
    "unlockAllGames": ("map", lambda r: r == 0, on_off),
    "calmMode": ("snow", lambda r: not r["guard"], on_off),
    "cocoaBuild": ("cocoa", lambda r: r == "build", on_off),
    "fightRound": ("snow", of("secs"), {60: 60, 90: 90, 120: 120}),
    "currencyMode": ("coins", lambda r: r, {"auto": None, "small": "12", "big": "120", "dollars": "$3.00"}),        # auto: by the Grade Level, below
    "timeOfDay": ("sky", lambda r: r, SKY),
    "santa": ("santa", lambda r: r == "santa", on_off),
    "firstRunTutorial": ("tour", None, on_off),                                                                    # only at the first sign-in: the part "signin"
    "readAloud": ("card", of("spoken"), on_off), "readChoices": ("card", of("choices"), on_off), "speechRate": ("card", of("rate"), {0.8: 0.8, 0.93: 0.93, 1.05: 1.05}),
    "quietStart": ("quiet", lambda r: not (r["music"] or r["effects"] or r["spoken"]), on_off),
    "questionVoice": ("picture", lambda r: "tap" if r["tap"] and not r["spoken"] else "auto" if r["spoken"] else "?", {"auto": "auto", "tap": "tap"}),
    "voiceAnswers": ("mic", lambda r: r, on_off),                                                                  # for a child who answers by microphone
    "untimed": ("ride", lambda r: r > 25, on_off),
    "captions": ("card", of("cue"), on_off), "largePrint": ("card", of("font"), {"normal": 1, "large": 1.18, "xlarge": 1.34}),
    "sensoryCalm": ("card", lambda r: r["sfx"] < 1, on_off), "dyslexia": ("card", lambda r: r["spacing"] != PLAIN["spacing"], on_off),
    "highContrast": ("card", lambda r: r["edge"] != PLAIN["edge"], on_off), "colorblind": ("card", of("badge"), on_off), "switchScan": ("card", of("scan"), {0: False, 1500: True, 2500: True, 4000: True}),
    "voice": ("mic", lambda r: r, on_off), "blind": ("hub", lambda r: r, on_off),
    "toolHundredsChart": ("card", lambda r: "hundreds" in r["tools"], on_off), "toolMultTable": ("card", lambda r: "mult" in r["tools"], on_off),
}
APART = {"blind", "quietStart", "firstRunTutorial", "voiceAnswers", "switchScan", "voice"}      # they change how everything else is looked at
choosable = lambda i, scope: scope in i["scope"] and i.get("allowed") and len(i["allowed"]) > 1      # the same rule as in teach/js/words.js

def looks(g, key, value, what):
    """Is the game as this value says?"""
    probe, part, want = CONTROLS[key]
    if key == "currencyMode" and value == "auto": seen, wish = part(g.probe(probe)), {1: "12", 2: "12", 3: "120"}.get(g.ev("SD.save.player.grade"), "$3.00")
    else: seen, wish = part(g.probe(probe)), want[value]
    return ok(seen == wish, f"{what}: {key} = {json.dumps(value)}: the child gets {json.dumps(seen)}", f"wanted {json.dumps(wish)}")

def other(i, scope="class"):
    """A value that is not the usual one."""
    usual = i["default"] if i["default"] is not None else 3
    return {"q_grade_math": 5, "q_grade_ela": 2, "appearance_grade": 1, "subject_mode": "both", "roamLimit": 120, "fightRound": 120, "qCount": 4, "timeOfDay": "twilight", "currencyMode": "dollars", "largePrint": "xlarge", "speechRate": 0.8}.get(i["key"]) \
        if i["key"] in ("q_grade_math", "q_grade_ela", "appearance_grade", "subject_mode", "roamLimit", "fightRound", "qCount", "timeOfDay", "currencyMode", "largePrint", "speechRate") else next(v for v in i["allowed"] if v != usual)

# ---------- the parts ----------
LIST = []
def page():
    print("\n== the controls on the teacher's pages ==", flush=True)
    import test_teach as T
    room, kid = ROOM["page"], KID["page"]; items = room.list()
    php = json.loads(subprocess.run(["php", "-r", "require 'server/src/autoload.php'; echo json_encode([SnowDay\\Settings\\SettingsList::hidden(), array_keys(SnowDay\\Settings\\SettingsList::of('class') + SnowDay\\Settings\\SettingsList::of('child'))]);"], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    hidden, every = php; rows = "[...new Set([...document.querySelectorAll('[data-tour^=set-]')].map(e=>e.dataset.tour.slice(4)).filter(k=>k!=='all'))]"
    with T.Page() as p:
        p.sign_in("seed-p13-teach"); p.press("Yew Room"); p.sees("Aspen P."); p.press("Settings"); p.sees("Questions in a break"); shown = set(p.ev(rows))
        text = p.ev("document.body.textContent"); p.press("Open the private panel"); p.sees("Question level"); shown |= set(p.ev(rows)); text += p.ev("document.body.textContent")
        ok(shown == {i["key"] for i in items if choosable(i, "class")}, "the class's settings page and its private panel have the controls of the server's list, and no others", sorted(shown ^ {i["key"] for i in items if choosable(i, "class")}))
        p.press("Close"); p.press("Students"); p.press("Aspen P."); p.sees("Question level"); one = set(p.ev(rows)); text += p.ev("document.body.textContent"); p.press("Supports"); p.sees("Print size"); one |= set(p.ev(rows)); text += p.ev("document.body.textContent")
        ok(one == {i["key"] for i in items if choosable(i, "child")}, "and so has the panel of one student", sorted(one ^ {i["key"] for i in items if choosable(i, "child")}))
        shown |= one
    lost = sorted(shown - set(CONTROLS)); ok(not lost, f"each of the {len(shown)} controls has its check in this file", f"these are on the page and nobody knows whether they do anything: {lost}. Connect them (C.TABLE in js/core/sync.js) and add them to CONTROLS, or hide them in server/config/settings.php")
    ok(not shown & set(hidden), "no hidden setting is on a page", sorted(shown & set(hidden))); ok(all(len(w) > 20 for w in hidden.values()), "every hidden one says why")
    rest = set(every) - shown - set(hidden) - {"standards_version"}; ok(not rest, "every other setting of the server is hidden on purpose (Standards has one value: nothing to choose)", sorted(rest))
    ok(not set(CONTROLS) - shown, "no check here is for a control that is gone", sorted(set(CONTROLS) - shown))
    words = ["Keep workspace work", "Counters", "Ten-frames", "Base-ten", "Number line", "Fraction strips", "Playing with others", "Emotes", "Porch jingles", "Snowball meadow", "Gifts between students", "Coin gifts"]
    tour = open(os.path.join(ROOT, "teach/tour/steps.js"), encoding="utf-8").read(); found = [w for w in words if w.lower() in (text + tour).lower()]; ok(not found, "nor is one named there or in the guided tour", found)
    print(f"      {len(shown)} controls, {len(hidden)} hidden: {', '.join(hidden)}", flush=True)

def tour_opens(g): return bool(g.maybe("SD.Town.tour&&[...document.querySelectorAll('.fr-hear')].some(e=>e.getClientRects().length)", 25))

def signin():
    print("\n== at the sign-in ==", flush=True)
    room = ROOM["usual"]; items = {i["key"]: i for i in room.list()}; room.all({"q_grade_math": 3, "q_grade_ela": 3})
    room.join("tour1", "Alder T.")
    with Game("tour1", tour=True) as g: ok(tour_opens(g), "firstRunTutorial = true: a new child is shown around")
    room.join("usual", "Beech U.")
    with Game("usual") as g:
        PLAIN.update(g.probe("card"))
        for k, i in items.items():
            if choosable(i, "class") and k in CONTROLS and k not in APART: looks(g, k, i["default"] if i["default"] is not None else 3, "a class with the usual settings")
        ok(not g.probe("hub") and not g.probe("mic"), "no audio menu, no microphone"); q = g.probe("quiet"); ok(q["music"] and q["effects"] and q["spoken"], "and the sound is on", q); g.shot("usual.png")
    room = ROOM["other"]; room.all({k: other(i) for k, i in items.items() if choosable(i, "class") and k not in APART} | {"firstRunTutorial": False})
    room.join("tour2", "Cedar T.")
    with Game("tour2", tour=True) as g: ok(not tour_opens(g), "firstRunTutorial = false: straight to the town")
    room.join("other", "Dogwood O.")
    with Game("other") as g:
        for k, i in items.items():
            if choosable(i, "class") and k in CONTROLS and k not in APART: looks(g, k, other(i), "a class where all is different")
        g.shot("other.png")
    room = ROOM["quiet"]; room.all({"quietStart": True, "q_grade_math": 0, "q_grade_ela": 0}); room.join("quiet", "Elder Q.")
    with Game("quiet") as g:
        looks(g, "quietStart", True, "a quiet class"); pic = g.probe("picture"); ok(pic["tap"] and not pic["spoken"], "a picture question waits for a tap on its speaker", pic)
        g.ev("document.getElementById('soundBtn').click();document.getElementById('mixMusicMute').click();document.getElementById('soundBtn').click();0"); g.got = {}
        q = g.probe("quiet"); ok(q["music"] and q["effects"] and q["spoken"], "until the child turns the sound on", q); pic = g.probe("picture"); ok(pic["spoken"] and not pic["tap"], "then picture questions speak again", pic)

def live():
    print("\n== changed while the child plays ==", flush=True)
    room = ROOM["live"]; items = room.list(); room.all({"q_grade_math": 3, "q_grade_ela": 3, "questionVoice": "auto"}); kid = room.join("live", "Fern L.")
    with Game("live") as g:
        PLAIN.update(g.probe("card"))
        for i in items:
            k = i["key"]
            if not choosable(i, "class") or k not in CONTROLS or k in ("firstRunTutorial", "blind"): continue
            usual = i["default"] if i["default"] is not None else 3
            if k == "voiceAnswers": room.one(kid, {"voice": True})
            for v in [x for x in i["allowed"] if x != usual] + [usual]: room.all({k: v}); g.hears(); looks(g, k, v, "live")
            if k == "voiceAnswers": room.same(kid)
        # with the second try off, pictures too have one try
        for v in (False, True): room.all({"secondTry": v}); g.hears(); ok(g.probe("pictureSecond") is v, f"live: secondTry = {json.dumps(v)}, on a picture question")
        # supports that only a child's own panel has
        for i in items:
            k = i["key"]
            if choosable(i, "class") or not choosable(i, "child") or k == "blind": continue
            for v in [x for x in i["allowed"] if x != i["default"]] + [i["default"]]: room.one(kid, {k: v}); g.hears(); looks(g, k, v, "live, for one child")
        g.shot("live.png")

def child():
    print("\n== one child against the class ==", flush=True)
    room = ROOM["child"]; items = [i for i in room.list() if choosable(i, "child") and choosable(i, "class") and i["key"] in CONTROLS and i["key"] not in APART]
    usual = {i["key"]: i["default"] if i["default"] is not None else 3 for i in items}; diff = {i["key"]: other(i) for i in items}
    room.all(usual); own, mate = room.join("own", "Gorse W."), room.join("mate", "Hazel M."); room.one(own, diff)
    with Game("mate") as g:
        PLAIN.update(g.probe("card"))
        for k in ("qCount", "secondTry", "readAloud", "unlockAllGames"): looks(g, k, usual[k], "a classmate")
    with Game("own") as g:
        for k in diff: looks(g, k, diff[k], "their own setting, at the sign-in")
        room.same(own); g.hears()
        for k in usual: looks(g, k, usual[k], "“same as the class again”, while playing")
        for v in LEVELS:
            room.all({"q_grade_math": 5 if v != 5 else 1, "q_grade_ela": 5 if v != 5 else 1}); room.one(own, {"q_grade_math": v, "q_grade_ela": v}); g.hears(); looks(g, "q_grade_math", v, "level for one child, the class at another"); looks(g, "q_grade_ela", v, "level for one child, the class at another")
        room.one(own, {"q_grade_math": 0, "q_grade_ela": 4}); g.hears(); looks(g, "q_grade_math", 0, "two levels"); looks(g, "q_grade_ela", 4, "two levels")
        net = g.ev("JSON.stringify([SD.Account.config,localStorage])"); ok(not re.search(r'q_grade|[me]\d_[a-z]|"K"', net), "no level and no skill can be read in what the browser got or keeps", re.findall(r'q_grade\w*|[me]\d_[a-z]\w*|"K"', net)[:5])
    room.one(own, {"blind": True})
    with Game("own") as g: looks(g, "blind", True, "at the sign-in")
    room.one(own, {"blind": None})
    with Game("own") as g: looks(g, "blind", False, "at the sign-in")

def skills():
    print("\n== skills ==", flush=True)
    room = ROOM["skills"]; room.all({"q_grade_math": 3, "q_grade_ela": 3, "subject_mode": "math"}); kid = room.join("skills", "Iris S."); n = lambda r, k: r["skills"].get(k, 0)
    with Game("skills") as g:
        r = g.probe("draws"); usual = n(r, "m3_mult:3"); ok(usual > 0 and n(r, "m3_area:3") > 0, "both are asked at first", r["skills"])
        room.t("PATCH", room.at + "/settings", {"skills": {"m3_area": "off", "m3_mult": "focus"}}); g.hears(); r = g.probe("draws"); rest = [v for k, v in r["skills"].items() if k != "m3_mult:3"]
        ok(not n(r, "m3_area:3"), "Off for the class: never asked", r["skills"]); ok(n(r, "m3_mult:3") > 2 * max(rest), f"Focus for the class: asked most ({n(r, 'm3_mult:3')} of 400, before {usual})", r["skills"])
        room.one(kid, skills={"m3_mult": "review", "m3_area": "auto"}, extra={"m5_volume": 5}) if "m5_volume" in {s["id"] for s in room.t("GET", room.at + "/settings")["skills"]} else room.one(kid, skills={"m3_mult": "review", "m3_area": "auto"}, extra={"m4_mult": 4})
        g.hears(); r = g.probe("draws"); more = [k for k in r["skills"] if not k.endswith(":3")]; rest = [v for k, v in r["skills"].items() if k != "m3_mult:3"]
        ok(n(r, "m3_area:3") > 0, "on again for one child", r["skills"]); ok(0 < n(r, "m3_mult:3") < sum(rest) / len(rest) / 2, f"Review for one child: now and then ({n(r, 'm3_mult:3')} of 400)", r["skills"]); ok(len(more) == 1, f"a skill of another grade comes up as well, at its own grade: {more}", r["skills"])
        room.same(kid); g.hears(); r = g.probe("draws"); ok(not n(r, "m3_area:3") and all(k.endswith(":3") for k in r["skills"]), "the same as the class again", r["skills"])

def middle():
    print("\n== in the middle of a question, and of a game ==", flush=True)
    room = ROOM["middle"]; room.all({"q_grade_math": 3, "q_grade_ela": 3}); room.join("middle", "Juniper M.")
    with Game("middle") as g:
        g.ev("window.__q=SD.Q.fromSkill('m3_mult',3);SD.Q.round({count:1,question:__q});0"); g.need("!document.getElementById('qAnswers').classList.contains('wait')", 15, "the answers")
        before = g.ev("[document.getElementById('qTitle').textContent,document.querySelectorAll('#qTools [data-math-tool]').length,SD.Q.level('math')]")
        room.all({"secondTry": False, "q_grade_math": 1, "toolHundredsChart": False}); sql("DELETE FROM rate_limits"); g.ev("SD.Account.beat().then(()=>0)"); time.sleep(1.5)
        ok(g.ev("[document.getElementById('qTitle').textContent,document.querySelectorAll('#qTools [data-math-tool]').length,SD.Q.level('math')]") == before and before[1] == 2, "nothing about the question on the card changes", before)
        g.ev("__q.answers.find(a=>!a.correct).el.click();0"); time.sleep(.8); ok(g.ev("document.getElementById('qNext').hidden"), "and its second try is still there"); g.ev("SD.Q.cancel();0")
        g.need("!SD.Account.fitLater", 10, "the change after the question"); g.got = {}; ok(g.probe("card")["second"] is False and g.probe("card")["tools"] == "mult", "the next question has the new settings", g.probe("card")); looks(g, "q_grade_math", 1, "after the question")
        g.ev("SD.App.startGame('snowman');0"); g.need("SD.Games.running()", 30, "the game"); coin = g.ev("SD.Currency.format(12)"); room.all({"currencyMode": "dollars", "q_grade_math": 5}); sql("DELETE FROM rate_limits"); g.ev("SD.Account.beat().then(()=>0)"); time.sleep(1.5)
        ok(coin == g.ev("SD.Currency.format(12)") and g.ev("SD.Q.level('math')") == 1, "in a game nothing changes", coin); g.ev("SD.Games.quit();0"); g.need("SD.App.mode==='hub'&&!SD.Account.fitLater", 40, "the way back to town"); g.got = {}; g.ev("__town().then(()=>0)")
        looks(g, "currencyMode", "dollars", "back in town"); looks(g, "q_grade_math", 5, "back in town")

def owner():
    print("\n== the owner's earning speed, and the old panel ==", flush=True)
    room = ROOM["usual"]; room.join("pace", "Kerria P.")
    try:
        with Game("pace") as g:
            base = g.probe("snow")["paid"]; flag("earn_rate", 200); g.hears(); twice = g.probe("snow")["paid"]; ok(base == 2 and twice == 4, f"twice the speed: a right answer pays {twice} coins, not {base}")
            flag("earn_rate", 100); g.hears(); ok(g.probe("snow")["paid"] == base, "and back")
            g.ev("SD.UI.openSettings();0"); time.sleep(.5); ok(g.ev("document.getElementById('settings').hidden&&(!document.getElementById('pinPad')||document.getElementById('pinPad').hidden)"), "the old settings panel of the game does not open for a signed-in child, not even its PIN")
            ok(g.ev("SD.UI.askPin().then(x=>x===false)"), "nor does the grade picker")
    finally: flag("earn_rate", 100)

PARTS = {f.__name__: f for f in (page, signin, live, child, skills, middle, owner)}
ROOM, KID = {}, {}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); mode = dict(line.split(None, 1) for line in flag().splitlines())["accounts_mode"].strip()
    clean(); atexit.register(lambda: (clean(), flag("accounts_mode", mode))); flag("accounts_mode", "optional"); person("teach", "Robin Teacher", "teacher"); t = Person("teach")
    for k, name in {"page": "Yew Room", "usual": "Aspen Room", "other": "Birch Room", "quiet": "Quiet Room", "live": "Larch Room", "child": "Maple Room", "skills": "Oak Room", "middle": "Pine Room"}.items(): ROOM[k] = Room(t, name)
    KID["page"] = ROOM["page"].join("page", "Aspen P.")
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")

if __name__ == "__main__": driver.main(main)
