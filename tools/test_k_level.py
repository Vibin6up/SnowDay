#!/usr/bin/env python3
"""The picture questions (question level "K", js/skills/pictures.js) in the real page: spoken, with picture answers.
Needs what tools/shot.py needs (headless Chrome). The rules of the questions themselves: tests/k_level.test.mjs.

Usage:  python3 tools/test_k_level.py          Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-37/

  games   all nine games to their own end with math and ELA at K, then some with math at K and ELA at grade 2, on the
          virtual clock of tools/playbot.py: only picture questions, every card spoken, no level on the page or in a request
  sounds  in real time, with made-up letter sounds served in place of assets/audio/phonemes/: the right clip plays; a broken,
          missing or unapproved one is never asked; a clip that cannot play is replaced by another question
  tap     a browser that lets a page speak only after a tap (as Safari does; a stand-in, not Safari itself), one that never
          speaks, and the class setting questionVoice = "tap": a big button to tap, and nobody is ever locked out
  lost    the files of the picture questions cannot be loaded: the child is never stuck, and they come back
The computer's voice is a stand-in that writes down what it is asked to say, so nothing here proves how a real voice sounds.
"""
import io, json, math, os, re, struct, sys, time, wave
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver

GAMES = ["sled", "skating", "delivery", "fishing", "snowball", "cocoa", "bakery", "snowman", "studio"]
OUT = os.path.join(shot.ROOT, "shots", "review", "L-37")
TELLS = r"\bgrade\b|\blevel\b|kinder|\bK\.(NS|CA|G|RF)|\bIN K\b"
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}

# Everything the page asks for; clips = {path: bytes} answered from memory; blocked = paths answered with 404
asked, clips, blocked = [], {}, set()
class Handler(shot.Handler):
    def do_GET(self):
        p = self.path.split("?")[0].lstrip("/"); asked.append(self.path)
        if p in blocked: return self.send_error(404)
        if p in clips:
            self.send_response(200); self.send_header("Content-Length", str(len(clips[p]))); self.end_headers(); self.wfile.write(clips[p]); return
        return super().do_GET()
shot.Handler = Handler

VOICE = r"""(function(){const said=window.__said=[];window.SpeechSynthesisUtterance=function(t){this.text=t};
 Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{speaking:false,paused:false,pending:false,cancel(){},pause(){},resume(){},addEventListener(){},getVoices:()=>[],
  speak(u){said.push(u.text);setTimeout(()=>{if(u.onstart)u.onstart();setTimeout(()=>{if(u.onend)u.onend()},60)},5)}}})})();"""
# Notes every card: its question, what was said while it was up, and the words a child could see
WATCH = r"""window.__watch=function(){const cards=window.__cards=[];let now=null;window.__now=()=>now.q;const w=SD.Whiteboard.setQuestion;
 SD.Whiteboard.setQuestion=function(q,mode){if(mode==='card'&&q&&(!now||now.q!==q)){now={q,from:__said.length};cards.push({skill:q.skill,subject:q.subject,pics:!!q.pics,grade:q.grade,at:now.from,dom:''})}return w.apply(this,arguments)};
 const see=()=>{const c=document.getElementById('qCard'),k=cards[cards.length-1];if(!c.classList.contains('open')||!k)return;k.dom=c.textContent+[...c.querySelectorAll('[aria-label],[title]')].map(e=>' '+(e.getAttribute('aria-label')||'')+' '+(e.title||'')).join('')+' '+c.className;
  k.clock=/\d+:\d\d|\d+ ?s\b/.test(document.getElementById('qCount').textContent);k.said=__said.length-k.at;k.choices=document.querySelectorAll('#qAnswers .ans').length;k.pictures=document.querySelectorAll('#qAnswers .ans svg').length};
 new MutationObserver(see).observe(document.getElementById('qCard'),{subtree:true,childList:true,attributes:true});};"""

with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: PINS = json.load(fh)
PAID, RETRY = {g: v["answers"] for g, v in PINS["games"].items()}, PINS["rates"]["retry"]
fails = []
def check(ok, what):
    if not driver.check(ok, what): fails.append(what); print("  FAIL", what, flush=True)

def code(name):
    h = 0x811c9dc5
    for c in name: h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return f"{h:08x}"
def seed(math_level=None, ela_level=None, grade=1, **settings):
    p = {"id": "p1", "name": "Maya", "grade": grade, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": LOOK}
    if math_level: p["qs"] = {"math": code(f"math:{math_level}"), "ela": code(f"ela:{ela_level}")}
    return {"players": [p], "settings": dict({"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}, **settings)}

def need(b, expr, secs, what):
    if not b.wait_for(expr, secs): print("\n".join(b.errors())); sys.exit(f"FAIL: {what} did not come within {secs} s")
def enter(b):
    need(b, "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
    b.ev(WATCH + "window.SD_TOWN_TEST={noIntro:true};window.__setup&&__setup();__watch();document.querySelector('#playerGrid button').click()")
    need(b, "SD.App.mode==='hub'", 60, "the town")
def no_tells():
    bad = [p for p in asked if re.search(TELLS + r"|[/_.=:-]k[/_.:-]|level|qs=(?!math)", p, re.I)]
    check(not bad, f"a request gives the level away: {bad[:3]}")

def games():
    # read-aloud is switched off here: these questions are spoken all the same
    for name, levels, list_, want in (("both subjects at K", ("K", "K"), GAMES, {"math", "ela"}), ("math at grade 1, ELA at K", (1, "K"), GAMES, {"ela"}), ("math at K, ELA at grade 2", ("K", 2), ["sled", "fishing", "bakery"], {"math"})):
        print(f"\n{name}", flush=True); asked.clear()
        with driver.Browser({"w": 1366, "h": 768, "seed": seed(*levels, grade=2, readAloud=False), "inject": VOICE + playbot.INJECT, "outDir": OUT}) as b:
            enter(b); need(b, "SD.Q.byId.e0_first", 30, "the picture questions")
            b.ev("window.__turbo=true"); got = set()
            for g in list_:
                b.ev(f"__cards.length=0;window.__r=null;__play('{g}',null,{{seed:7}}).then(r=>{{window.__r=r}});0")
                need(b, "window.__r", 240, "the end of " + g)
                r, cards = b.ev("__r"), b.ev("__cards"); pics = [c for c in cards if c["pics"]]
                other = [s for s in r["asked"] if s[1] != "0"]; got |= {c["skill"] for c in pics}
                print(f"  {g:9} cards {len(cards):2}  picture questions {len(pics):2}  others {sum(r['asked'][s] for s in other):2}  coins {r['gained']}", flush=True)
                check(r["ok"], f"{g}: did not finish ({r['stuck']})")
                check(len(pics) > 0 or len(want) < 2, f"{g}: no picture question")      # with two subjects one game can have none
                check(all(s[0] not in {w[0] for w in want} for s in other), f"{g}: asked {other}")
                for c in pics:
                    check(c.get("said", 0) >= 1, f"{g}: {c['skill']} was not spoken")
                    check(c.get("choices") == 3 and c.get("pictures", 0) >= 3, f"{g}: {c['skill']} has no three picture choices")
                    check(not re.search(TELLS, c["dom"], re.I) and not c.get("clock"), f"{g}: {c['skill']} shows a level or a timer")
                check(not any(c["skill"] == "e0_sounds" for c in cards), f"{g}: a letter sound without a clip")
                for line in b.errors(): check(False, f"{g}: {line[:300]}")
                if "ela" in want: check(any(c["skill"] == "e0_first" for c in pics), f"{g}: no first-sound question")
                if len(want) < 2: continue
                b.ev(f"window.__r=null;__cards.length=0;__play('{g}',null,{{seed:9,right:true}}).then(r=>{{window.__r=r}});0"); need(b, "window.__r", 240, "the end of " + g)
                pay = [n for n in b.ev("__r.early") if n > 1]
                check(pay == PAID[g], f"{g}: all right pays {pay}, not {PAID[g]} as at any level")
            if len(want) == 2:      # right on the second try pays the second-try coin
                b.ev("window.__botOff=true;SD.App.startGame('snowball');0"); need(b, "document.querySelectorAll('#qAnswers .ans').length===3&&!document.querySelector('#qAnswers.wait')&&document.getElementById('qCard').classList.contains('open')", 60, "the first card")
                b.ev("window.__draw=1;window.__c=SD.save.player.coins;0"); time.sleep(1); b.shot("in-snowball.png"); b.ev("window.__draw=0;0"); b.ev("(()=>{const q=__now();q.answers.find(a=>!a.correct).el.click();q.answers.find(a=>a.correct).el.click()})()")
                need(b, "SD.save.player.coins!==__c", 10, "the coin for the second try"); check(b.ev("SD.save.player.coins-__c") == RETRY, "the second try pays something else")
                b.ev("SD.Games.quit();window.__botOff=false;0")
            check(len(got) >= 2, "hardly any picture questions")
            print("  kinds seen:", ", ".join(sorted(got)))
            check(not b.srv.missing, f"missing files: {b.srv.missing[:3]}"); no_tells()

def tone(hz, secs=0.5):
    f = io.BytesIO()
    with wave.open(f, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100)
        w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(2 * math.pi * hz * i / 44100))) for i in range(int(44100 * secs))))
    return f.getvalue()

SHOW = "window.__done=null;window.__q=%s;SD.Q.round({count:1,question:__q}).then(r=>{window.__done=r});0"
def sounds():
    print("\nletter sounds", flush=True); asked.clear()
    d = "assets/audio/phonemes/"
    lines = ["line-findnumber", "line-tryagain", "line-notquite", "line-slow"] + [f"num-{n}" for n in range(21)]
    index = {c: {"file": c + ".wav", "status": "approved"} for c in ["A13", "A19", "A2", "A6"] + lines}; index["A20"] = {"file": "A20.wav", "status": "redo"}
    clips.update({d + "index.json": json.dumps({"clips": index}).encode(), d + "A13.wav": tone(220), **{d + c + ".wav": tone(300, .2) for c in lines}, d + "A19.wav": tone(440), d + "A2.wav": b"not a sound"}); blocked.add(d + "A6.wav")
    with driver.Browser({"w": 1366, "h": 768, "seed": seed(grade=1, sound=True), "path": "index.html?qs=math:K,ela:K", "inject": VOICE, "outDir": OUT,
                         "expect": [[r"\[request\] 404 .*/phonemes/A6\.wav", "a missing sound: the page must never ask it"]]}) as b:
        enter(b); need(b, "window.SD.Clips", 30, "the picture questions"); b.ev("SD.A.unlock();window.__played=[];(p=>{SD.Clips.play=(c,f)=>p(c,ok=>{__played.push([c,ok]);f(ok)})})(SD.Clips.play);0")
        need(b, "SD.Clips.ready().length===2&&SD.Clips.log.length===2", 20, "the two good clips and a note about the two bad ones")
        check(sorted(b.ev("SD.Clips.ready()")) == ["A13", "A19"], "the wrong clips are ready"); check(not any("A20" in p for p in asked), "an unapproved clip was fetched")
        check(b.ev("(()=>{let n=0;for(let i=0;i<200;i++)if(SD.Q.next({}).skill==='e0_sounds')n++;return n})()") > 5, "letter sounds are not asked although there are clips")
        for want in ("let", "pic"):
            b.ev("__said.length=0;__played.length=0;" + SHOW % f"(()=>{{for(let i=0;i<400;i++){{const q=SD.Q.fromSkill('e0_sounds');if(q.key.startsWith('{want}'))return q}}}})()")
            need(b, "__played.length>=2", 20, "the letter sound"); time.sleep(1.2)
            check(b.ev("__played.every(x=>x[0]===__q.clip&&x[1])"), f"{want}: the clip of the question did not play: {b.ev('__played')}")
            said = b.ev("__said"); check("Listen." in said and not any(len(re.sub(r"\W", "", s)) < 2 for s in said), f"the computer's voice said a bare letter: {said}")
            b.shot("sound-" + ("letters" if want == "let" else "pictures") + ".png")
            # a wrong pick first: it stays open for a second try, and the question is said again
            n = b.ev("__played.length"); b.ev("__q.answers.find(a=>!a.correct).el.click();0"); need(b, f"__played.length>{n}", 20, "the sound once more after a wrong pick")
            check(b.ev("!__done&&document.querySelectorAll('#qAnswers .ans:not(:disabled)').length===2"), "no second try"); b.ev("__q.answers.find(a=>a.correct).el.click();0")
            need(b, "window.__done", 15, "the end of the card"); check(b.ev("__done.correct") == 0, "a second try counts as a first one")
        # recorded lines: fetched for the first question, played from then on in place of the computer's voice
        b.ev("SD.Q.fromSkill('m0_number');0"); b.ev("window.__q=SD.Q.fromSkill('m0_number');0"); need(b, "[...__q.parts,__q.again,__q.miss,__q.slow,...__q.answers].every(x=>!x.id||SD.Clips.playable(x.id))", 20, "the recorded lines")
        b.ev("__said.length=0;__played.length=0;window.__done=null;SD.Q.round({count:1,question:__q}).then(r=>{window.__done=r});0"); need(b, "__played.length>=2", 20, "the recorded line and number")
        check(b.ev("!__said.some(s=>s.trim())&&__played[0][0]==='line-findnumber'&&__played[1][0]===__q.answers.find(a=>a.correct).id"), f"recorded lines: said {b.ev('__said')}, played {b.ev('__played')}"); b.ev("SD.Q.cancel();0")
        # the sound stops working while the question is on its way
        b.ev("__said.length=0;(async()=>{const q=SD.Q.fromSkill('e0_sounds');await SD.A.ctx.suspend();window.__q=q;SD.Q.round({count:1,question:q}).then(r=>{window.__done=r})})();0")
        need(b, "__q.skill!=='e0_sounds'&&document.querySelectorAll('#qAnswers .ans').length===3&&__said.length>=2", 20, "another question in place of the silent one")
        check(b.ev("__q.pics&&__q.subject==='ela'&&SD.Clips.log.length>2"), "the replacement is not a picture question, or nothing was noted")
        b.ev("SD.Q.cancel();SD.A.ctx.resume();0")
        for name, sk, find in (("first-sound", "e0_first", "true"), ("letters", "e0_letters", "q.key.startsWith('pair')"), ("count", "m0_count", "/^count1[2-9]/.test(q.key)"), ("compare", "m0_compare", "true"), ("shapes", "m0_shapes", "true"), ("add", "m0_add", "true"), ("take-away", "m0_sub", "true"), ("next", "m0_next", "true"), ("find-number", "m0_number", "true"), ("find-group", "m0_count", "q.key.startsWith('find')")):
            b.ev("__said.length=__played.length=0;" + SHOW % f"(()=>{{for(let i=0;i<800;i++){{const q=SD.Q.fromSkill('{sk}');if({find})return q}}}})()"); need(b, "__said.length+__played.length>0", 10, sk + " spoken"); time.sleep(1.1)
            fit = b.ev("(()=>{const c=document.getElementById('qCard'),r=c.getBoundingClientRect(),s=[...c.querySelectorAll('#qAnswers .ans svg')].map(x=>x.getBoundingClientRect().height),h=document.getElementById('qHear').getBoundingClientRect();return {bottom:r.bottom,top:r.top,pic:Math.min(...s),scroll:document.getElementById('qBody').classList.contains('scroll'),hear:[h.width,h.height],board:!document.getElementById('qBoardBtn').hidden}})()")
            check(fit["top"] >= 0 and fit["bottom"] <= 768 and not fit["scroll"] and not fit["board"] and min(fit["hear"]) >= 60 and fit["pic"] >= (60 if sk == "m0_compare" or name == "find-group" else 96), f"{name}: does not fit the card {fit}")
            b.shot(name + ".png")
            for w, h in ((1366, 600), (1024, 600), (1024, 768), (820, 1180), (844, 390), (390, 844)):
                b.fit(w, h); time.sleep(0.35); check(b.ev("(()=>{const c=document.getElementById('qCard').getBoundingClientRect(),a=[...document.querySelectorAll('#qAnswers .ans')].map(x=>x.getBoundingClientRect());return c.top>=0&&c.bottom<=innerHeight&&a.every(r=>r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>=48&&r.width>=88)})()"), f"{name}: does not fit {w}x{h}")
                if name in ("count", "compare") and w in (1366, 844, 390): b.shot(f"{name}-{w}.png")
            b.fit(1366, 768); b.ev("SD.Q.cancel();0")
        for line in b.errors(): check("letter sound" in line or "404" in line, line[:300])     # the notes about the bad clips
    blocked.clear(); clips.clear()
    asked[:] = [p for p in asked if not p.startswith("/index.html?qs=")]; no_tells()

STRICT = VOICE.replace("speak(u){", "speak(u){if(window.__mute||!window.__tapped&&!(window.event&&/^(click|pointer|mouse|touch)/.test(window.event.type)&&window.event.isTrusted)){setTimeout(()=>{if(u.onerror)u.onerror({error:'not-allowed'})},5);return}window.__tapped=1;")
def tap():
    print("\na tap before anything can be heard", flush=True)
    with driver.Browser({"w": 1366, "h": 768, "seed": seed("K", "K"), "inject": STRICT, "outDir": OUT}) as b:
        enter(b); need(b, "SD.Q.byId.e0_first", 30, "the picture questions")
        ask = "__said.length=0;" + SHOW % "SD.Q.fromSkill('e0_first')"; big = "document.querySelector('.q-tap')"
        def touch(): x, y = b.ev(f"(()=>{{const r={big}.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()"); b.click(x, y, "touch")
        b.ev(ask); need(b, big, 5, "the big button"); time.sleep(1); b.shot("tap-to-hear.png")
        b.ev("__q.answers.find(a=>a.correct).el.click();0"); check(b.ev("!__done&&!document.querySelector('#qAnswers .right')"), "an answer counts before the question was heard")
        check(min(b.ev(f"(()=>{{const r={big}.getBoundingClientRect();return [r.width,r.height]}})()")) >= 120, "the button is small")
        touch(); need(b, "__said.filter(s=>s.trim()).length>=5", 10, "the question after the tap"); check(b.ev(f"!{big}"), "the button stays")
        time.sleep(.8); b.ev("__q.answers.find(a=>a.correct).el.click();0"); need(b, "window.__done", 10, "the end of the card")
        b.ev(ask); need(b, "__said.filter(s=>s.trim()).length>=5", 10, "the next question by itself"); check(b.ev(f"!{big}"), "the button came back"); b.ev("SD.Q.cancel();0")
        # Santa's question: what waits for the server names no skill, grade or level
        b.ev("window.__b=null;window.__q=SD.Q.next({});SD.Q.bonus({question:__q,place:'santa',visit:'v'}).then(r=>{window.__b=r});0"); time.sleep(1.2); b.ev("__q.answers.find(a=>a.correct).el.click();0"); need(b, "window.__b", 10, "the end of the bonus question")
        e = b.ev("SD.save.player.pendingSync.filter(x=>x.place==='santa').pop()"); check(e and re.fullmatch("[0-9a-f]{8}", e.get("code", "")) and "grade" not in e and "skill" not in e, f"the queue holds {e}")
        b.ev("SD.save.flush();0"); check(not b.ev("/\"K\"|grade\":\"K/.test(localStorage.getItem('snowDay.v1'))"), "the save holds the level in plain words")
        b.ev("SD.save.settings.questionVoice='tap';0"); b.ev(ask); need(b, big, 3, "the button of the class setting"); time.sleep(3); check(b.ev("__said.length===0"), "the class setting is not kept")
        touch(); need(b, "__said.filter(s=>s.trim()).length>=5", 10, "the question after the tap"); b.ev("SD.Q.cancel();SD.save.settings.questionVoice='auto';window.__mute=1;0")
        b.ev(ask)
        for n in (1, 2): need(b, big, 6, f"the button, no voice at all ({n})"); touch(); time.sleep(.3)
        time.sleep(3.5); b.ev("__q.answers.find(a=>a.correct).el.click();0"); need(b, "window.__done", 10, "an answer without any voice")
        for line in b.errors(): check(False, line[:300])

def lost():
    print("\nfiles that do not load", flush=True); blocked.add("js/skills/pictures.js")
    with driver.Browser({"w": 1366, "h": 768, "seed": seed("K", "K"), "inject": VOICE, "expect": [[r"\[request\] 404 .*/js/skills/pictures\.js", "taken away to see what the child is told"]]}) as b:
        enter(b); b.ev("window.__done=null;SD.Q.round({count:3}).then(r=>{window.__done=r});0")
        need(b, "document.getElementById('qCard').classList.contains('open')&&!document.getElementById('qNext').hidden", 20, "a way on for the child")
        b.ev("document.getElementById('qNext').click();0"); need(b, "window.__done&&__done.none", 5, "the end of the card")
        blocked.clear(); b.ev("window.__done=null;SD.Q.round({count:1}).then(r=>{window.__done=r});0")
        need(b, "document.querySelectorAll('#qAnswers .ans').length===3&&document.getElementById('qCard').classList.contains('q-pics')", 20, "a picture question after all"); b.errors()

def main():
    only = sys.argv[1:] or ["games", "sounds", "tap", "lost"]
    for f in (games, sounds, tap, lost):
        if f.__name__ in only: f()
    print("\n" + ("FAIL" if fails else "PASS"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    driver.main(main)
