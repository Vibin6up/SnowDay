#!/usr/bin/env python3
"""The word problems (js/skills/gen/) in the real game. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_words.py [part ...]      Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-19/

  fetch   the stories are not part of the page; a child with math questions gets them once, one with reading only or at "K" never; the
          teacher's switch works per grade; with every other skill off, the first question waits for them; a missing file stops nothing
  card    every story at every size in three window sizes: story, question, all choices and the reason after a miss are in sight
  board   the steps: blanks before the answer, all of them after a miss, and each number in the story marked with the step that uses it
What the problems say is checked without a browser: tests/check_words.mjs.
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, test_workspace as t
from qa import driver

t.OUT = os.path.join(shot.ROOT, "shots", "review", "L-19")
GEN = "js/skills/gen/"
READY = "SD.Words&&SD.Words.ready()"
got = lambda: [p for p in t.asked if GEN in p]
only = lambda *on: "SD.Q.realSkills().forEach(s=>{if(%s.includes(s.id))delete SD.save.settings.skills[s.id];else SD.save.settings.skills[s.id]=false});0" % json.dumps(on)
drawn = lambda n=300: f"[...new Set(Array.from({{length:{n}}},()=>SD.Q.next({{}}).skill))]"
story = lambda g, tid, size: f"(()=>{{const W=SD.Words,m=W.make;W.make=(a,b)=>m(a,b,'{tid}');const q=SD.Q.byId.m{g}_words.make({g},{size});W.make=m;return Object.assign(q,{{skill:'m{g}_words',subject:'math',grade:{g}}})}})()"

def fetch():
    print("\nfetching", flush=True); t.asked.clear()
    with t.browser(s=t.seed(3)) as b:
        t.need(b, "window.SD&&SD.App&&document.querySelector('#playerGrid button')", 60, "the title"); time.sleep(1); t.check(not got(), f"fetched with the page: {got()}")
        t.enter(b); t.need(b, READY, 20, "the stories"); t.check(len(got()) == 6 == len(set(got())), f"fetched: {got()}")
        ids = b.ev(drawn()); t.check("m3_words" in ids and not [i for i in ids if i.endswith("_words") and i != "m3_words"], f"asked in grade 3: {ids}")
        t.check(not b.ev("Array.from({length:300},()=>SD.Q.next({inWorld:true})).some(q=>q&&/_words$/.test(q.skill))"), "a story on a sled gate")
        b.ev("SD.save.settings.skills.m3_words=false;0"); t.check("m3_words" not in b.ev(drawn()), "asked although it is switched off")
        b.ev("SD.save.player.grade=4;0"); ids = b.ev(drawn()); t.check("m4_words" in ids and "m3_words" not in ids, f"grade 4 with grade 3 switched off: {ids}")
        b.ev("SD.save.player.grade=3;0"); b.ev(only("m3_words")); t.check(b.ev(drawn(60)) == ["m3_words"], "only word problems on")
        t.check(len(got()) == 6, "fetched again"); t.quiet(b, "fetching")
    for who, sd in (("reading only", t.seed(3, "ela")), ("the picture level", t.seed(1))):
        t.asked.clear()
        if "picture" in who: sd["players"][0]["qs"] = {"math": t.code("math:K"), "ela": t.code("ela:K")}
        with t.browser(s=sd) as b:
            t.enter(b); b.ev("SD.Q.next({});0"); time.sleep(1.5); t.check(not got(), f"{who}: fetched {got()}"); t.quiet(b, who)
    """ With nothing else on, the first question waits for a slow file; without the file the child is told, and the game goes on. """
    for f, how in ((GEN + "word_four.js", "slow"), (GEN + "word_kit.js", "missing")):
        getattr(t, "slow" if how == "slow" else "blocked").add(f); t.asked.clear()
        with t.browser(s=t.seed(3)) as b:
            if how == "missing": b.expect(r"\[request\] 404 .*/word_kit\.js", "taken away to see what the child is told")
            t.enter(b); b.ev(only("m3_words", "m5_mult")); t.check(b.ev("SD.Q.next({}).pending===true"), f"{how}: not waited for"); t.check(b.ev("SD.Q.next({inWorld:true})===null"), f"{how}: another grade's question instead")
            b.ev("window.__r=null;SD.Q.round({count:1}).then(r=>{window.__r=r});0")
            if how == "slow": t.need(b, "$i('qCard').classList.contains('open')&&/ela-card/.test($i('qBody').innerHTML)", 20, "the question, once the file is there")
            else:
                t.need(b, "/teacher is picking/.test($i('qTitle').textContent)", 20, "a word to the child"); b.ev("$i('qNext').click();0"); t.need(b, "__r&&__r.none", 5, "the game goes on")
                b.ev("SD.Q.realSkills().forEach(s=>delete SD.save.settings.skills[s.id]);0"); t.check(b.ev("SD.Q.next({}).answers.length>1"), "no question at all without the stories")
                t.blocked.clear(); b.ev("SD.Q.loadWords().catch(()=>{});0"); t.need(b, READY, 20, "the next try")
            for line in b.errors(): t.check(how == "missing" and "[console.warn] could not load" in line, f"{how}: {line[:300]}")
        t.blocked.clear(); t.slow.clear(); print(f"  {how}: ok", flush=True)

FITS = r"""(()=>{const bad=[],card=$i('qCard').getBoundingClientRect(),see=(e,n)=>{const r=e.getBoundingClientRect();if(!r.width||r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1)bad.push(n)};
 see($i('qTitle'),'question');document.querySelectorAll('#qAnswers .ans').forEach(a=>{see(a,'choice');const x=a.querySelector('.ans-t');if(x&&x.scrollWidth>x.clientWidth+1)bad.push('choice cut off')});
 const c=document.querySelector('#qBody .ela-card');see(c,'story');if($i('qBody').classList.contains('scroll'))bad.push('the story scrolls');if(parseFloat(getComputedStyle(c).fontSize)<17.5)bad.push('small print '+getComputedStyle(c).fontSize);
 if(!$i('qNext').hidden){see($i('qNext'),'Next');see(document.querySelector('#qFeed .fb-text'),'reason')}return bad})()"""
def card():
    print("\non the card", flush=True)
    for w, h in ((1366, 600), (768, 1024), (1024, 500)):
        with t.browser(w, h, t.seed(3)) as b:
            t.enter(b); t.need(b, READY, 20, "the stories"); n = 0
            for g in range(1, 6):
                b.ev(f"SD.save.player.grade={g};0")
                for tid in b.ev(f"SD.Words.list({g}).map(x=>x.id)"):
                    b.ev(f"SD.Q.cancel();SD.E.paused=true;window.__ques={story(g, tid, 4)};SD.Q.round({{count:1,question:__ques}});0"); n += 1
                    bad = b.ev(FITS); t.check(not bad, f"{w}x{h} {tid}: {bad}")
                    # the miss itself: the reason fills the foot. The waits of the card are not the matter here
                    t.need(b, "!$i('qAnswers').classList.contains('wait')", 15, "the answers"); b.ev("SD.save.player.haste=[];__ques.answers.find(a=>a.why).el.click();0"); bad = b.ev(FITS); t.check(not bad, f"{w}x{h} {tid} after a miss: {bad}")
            b.shot(f"card-{w}x{h}.png"); t.quiet(b, f"{w}x{h}"); print(f"  {w}x{h}: {n} stories", flush=True)

def board():
    print("\non the board", flush=True)
    with t.browser(1366, 600, t.seed(3)) as b:
        t.enter(b); t.need(b, READY, 20, "the stories")
        said = "[...document.querySelectorAll('.ws-steps li')].map(x=>x.textContent)"; marks = "[...document.querySelectorAll('.ws-pic .wp-n')].map(x=>x.className)"
        for g, tid in ((1, "mittens"), (2, "star-cookies"), (3, "cookie-trays"), (4, "skating-time-left"), (5, "tickets-and-map")):
            b.ev(f"SD.save.player.grade={g};0"); t.card(b, story(g, tid, 4)); t.open_ws(b); t.check(b.ev("__see('.ws-pic')") == "ok", f"{tid}: no story on the board"); t.check(all(c == "wp-n" for c in b.ev(marks)), f"{tid}: marked before the steps are open")
            t.tool(b, "steps"); t.check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.ask)"), f"{tid}: before the answer {b.ev(said)}"); two = b.ev("__ques.model.steps.length"); m = b.ev(marks)
            t.check(m.count("wp-n") == 1 and any("s1" in c for c in m) and (two == 1 or tid == "food-drive" or any("s2" in c for c in m)), f"{tid}: marks {m}"); b.shot(f"board-{tid}-steps.png")
            i = b.ev("__ques.answers.findIndex(a=>a.why)"); b.ev(f"document.querySelectorAll('.ws-ans')[{i}].click();document.querySelector('.ws-check').click();0"); time.sleep(0.4)
            t.check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.say)"), f"{tid}: after a miss {b.ev(said)}"); t.check(b.ev(f"document.querySelector('.ws-feed').innerText.includes(__ques.answers[{i}].feedback)"), f"{tid}: the mistake is not named"); b.shot(f"board-{tid}-miss.png")
        t.quiet(b, "board")

def main():
    parts = {"fetch": fetch, "card": card, "board": board}
    for n in sys.argv[1:] or parts: parts[n]()
    print("\n" + ("FAIL" if t.fails else "PASS")); [print("  -", f) for f in t.fails[:40]]
    sys.exit(1 if t.fails else 0)
if __name__ == "__main__": driver.main(main)
