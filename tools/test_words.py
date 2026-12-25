#!/usr/bin/env python3
"""The word problems (js/skills/gen/) in the real game. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_words.py [part ...]      Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-19/

  fetch   the stories are not part of the page; a child with math questions gets them once, one with reading only or at "K" never; the
          teacher's switch works per grade; with every other skill off, the first question waits for them; a missing file stops nothing
  card    every story, and an example of every other math skill, on a phone upright and sideways; the stories on a laptop, a small one and a
          tablet both ways too. Before the answer and after a miss, on the card and on the board with its steps open: the question, all choices,
          the steps and the reason are in sight and whole, no sum breaks over two lines, no number is cut from its word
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

# In the page: every story (or example of a skill), before the answer and after a miss, on the board and on the card. What is wrong comes back as a list.
FITS = r"""window.__fits=async(items)=>{const out=[],nap=(ms)=>new Promise(r=>setTimeout(r,ms)),raf=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),until=async(f,ms)=>{for(let t=0;t<ms&&!f();t+=25)await nap(25);return f()};
 const lines=(n,a,b)=>{const r=document.createRange();r.setStart(n,a);r.setEnd(n,b);return new Set([...r.getClientRects()].filter(x=>x.width>1).map(x=>Math.round(x.top/6))).size};
 // a sum, a remainder, or a number and its word, over two lines. Over 28 letters a sum may break before its = (Model.glue)
 const cut=(root)=>{const bad=[];if(!root)return bad;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode,t=n.data.replace(/\u00a0/g,' ');for(const m of t.matchAll(/[\d$▢][\d.,¢]*(?: [+−×÷=] [\d$▢][\d.,¢]*| R\d+)+|\d+¢? [a-z]+/g))if(m[0].length<=28&&lines(n,m.index,m.index+m[0].length)>1)bad.push('cut in two: '+m[0]);}
  root.querySelectorAll('.wp-n').forEach(x=>{const next=x.nextSibling;if(next&&/^\u00a0/.test(next.data||'')){const e=/^\u00a0[^ ]*/.exec(next.data)[0].length,r=document.createRange();r.setStart(next,1);r.setEnd(next,e);const b=r.getClientRects()[0],a=x.getClientRects()[0];if(b&&a&&Math.abs(a.bottom-b.bottom)>a.height*.6)bad.push('number cut from its word: '+x.textContent+next.data.slice(0,e))}});return bad};
 const shows=(e,n,bad)=>{if(!e){bad.push('no '+n);return}const r=e.getBoundingClientRect();if(!r.width||r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1)bad.push(n+' not in sight')},full=(e,n,bad)=>{if(e.scrollHeight>e.clientHeight+5||e.scrollWidth>e.clientWidth+2)bad.push(`${n} is cut off (${e.clientHeight} of ${e.scrollHeight})`)};
 const steps=(q,bad)=>{const s=document.querySelector('.ws-steps');shows(s,'steps',bad);if(q.model.steps.length<3)full(s,'a step',bad);bad.push(...cut(s))};
 const card=(q,after,bad)=>{shows($i('qTitle'),'question',bad);document.querySelectorAll('#qAnswers .ans').forEach(a=>{shows(a,'choice',bad);const x=a.querySelector('.ans-t');if(x&&x.scrollWidth>x.clientWidth+1)bad.push(`choice cut off: ${x.textContent}, ${x.scrollWidth} in ${x.clientWidth}, ${getComputedStyle(x).fontSize}, ${getComputedStyle($i('qCard')).getPropertyValue('--cols')} in a row`)});
  const c=document.querySelector('#qBody .ela-card');if(q.story){shows(c,'story',bad);if($i('qBody').classList.contains('scroll'))bad.push('the story scrolls');bad.push(...cut(c));const z=getComputedStyle(c).fontSize.slice(0,-2)*(parseFloat(getComputedStyle(c).zoom)||1),t=parseFloat(getComputedStyle($i('qTitle')).fontSize);if(z<16.5)bad.push('small print '+z);if(innerWidth<560&&t<z-1)bad.push('the question ('+t+') is smaller than the story ('+z+')')}
  if(after){const f=document.querySelector('#qFeed .fb-text');shows(f,'reason',bad);shows($i('qNext'),'Next',bad);full($i('qFeed'),'the reason',bad);bad.push(...cut(f));if(innerWidth<560&&f.getClientRects().length&&$i('qFeed').getBoundingClientRect().width<innerWidth*.8)bad.push('the reason is a thin column')}};
 for(const [name,make] of items){const q=make();window.__ques=q;const tell=(where,bad)=>{if(bad.length)out.push([name,where,[...new Set(bad)].slice(0,4)])};let bad=[];
  SD.Q.cancel();SD.E.paused=true;SD.save.player.haste=[];SD.Q.round({count:1,question:q});await nap(30);card(q,false,bad);tell('card',bad);
  if(!await until(()=>!$i('qAnswers').classList.contains('wait'),9000)){tell('card',['the answers never open']);continue}
  $i('qBoardBtn').click();if(!await until(()=>SD.Whiteboard.isOpen()&&document.querySelector('.ws-tool[data-tool=steps]'),9000)){tell('board',['does not open']);continue}
  if(q.model){document.querySelector('.ws-tool[data-tool=steps]').click();await raf();bad=[];steps(q,bad);bad.push(...cut(document.querySelector('.ws-picin')));tell('board',bad)}
  const list=[...document.querySelectorAll('.ws-ans')],k=q.answers.map((a,i)=>[a.correct?-1:(a.feedback||'').length,i]).sort((a,b)=>b[0]-a[0])[0][1];list[k].click();await until(()=>!document.querySelector('.ws-check').disabled,5000);document.querySelector('.ws-check').click();if(!await until(()=>document.querySelector('#qFeed .fb-text'),5000)){tell('board',['no reason came']);SD.Whiteboard.close();continue}await raf();
  bad=[];if(q.model)steps(q,bad);const f=document.querySelector('.ws-feed');shows(f,'reason',bad);full(f,'the reason',bad);bad.push(...cut(f));shows(document.querySelector('.ws-next'),'Next',bad);tell('board after a miss',bad);
  SD.Whiteboard.close();await nap(60);bad=[];card(q,true,bad);tell('card after a miss',bad)}
 return out};"""
def fits(b, items, where):
    b.ev(FITS + f"window.__out=null;__fits({items}).then(r=>{{window.__out=r}},e=>{{window.__out=[['stopped','',[String(e.stack)]]]}});0"); t.need(b, "window.__out", 400, where)
    for name, at, bad in b.ev("__out"): t.check(False, f"{where} {name}, {at}: {bad}")

SIZES = [tuple(int(n) for n in x.split("x")) for x in os.environ.get("SIZES", "").split()]      # SIZES="390x844x1": only these
def card():
    print("\non the card and the board, before and after a miss", flush=True)
    for w, h, step in SIZES or ((390, 844, 1), (844, 390, 1), (1366, 768, 2), (1024, 600, 1), (768, 1024, 2), (1024, 768, 3)):
        with t.browser(w, h, t.seed(3)) as b:
            t.enter(b); t.need(b, READY, 20, "the stories")
            for g in range(1, 6):
                b.ev(f"SD.save.player.grade={g};0"); ids = b.ev(f"SD.Words.list({g}).map(x=>x.id)")[::step]
                fits(b, "[" + ",".join(f"['{i}',()=>{story(g, i, 4)}]" for i in ids) + "]", f"{w}x{h}")
            b.shot(f"card-{w}x{h}.png"); print(f"  {w}x{h}: {'every story' if step == 1 else f'one story in {step}'}", flush=True)
            if w in (390, 844):          # the other math questions have the same foot and the same steps
                b.ev("SD.save.player.grade=5;0"); fits(b, "SD.Q.realSkills().filter(s=>s.subject==='math'&&!/_words$/.test(s.id)).map(s=>[s.id,()=>SD.Q.fromSkill(s.id,s.grades[s.grades.length-1])])", f"{w}x{h}"); print(f"  {w}x{h}: every other math skill", flush=True)
            t.quiet(b, f"{w}x{h}")

def board():
    print("\non the board", flush=True)
    with t.browser(1366, 600, t.seed(3)) as b:
        t.enter(b); t.need(b, READY, 20, "the stories")
        said = "[...document.querySelectorAll('.ws-steps li')].map(x=>x.textContent)"; marks = "[...document.querySelectorAll('.ws-pic .wp-n')].map(x=>x.className)"
        for g, tid in ((1, "mittens"), (2, "star-cookies"), (3, "cookie-trays"), (4, "skating-time-left"), (5, "tickets-and-map")):
            b.ev(f"SD.save.player.grade={g};0"); t.card(b, story(g, tid, 4)); t.open_ws(b); t.check(b.ev("__see('.ws-pic')") == "ok", f"{tid}: no story on the board"); t.check(all(c == "wp-n" for c in b.ev(marks)), f"{tid}: marked before the steps are open")
            t.tool(b, "steps"); t.check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.ask)"), f"{tid}: before the answer {b.ev(said)}"); two = b.ev("__ques.model.steps.length"); m = b.ev(marks)
            t.check(m.count("wp-n") == 1 and any("s1" in c for c in m) and (two == 1 or tid == "cans-of-food" or any("s2" in c for c in m)), f"{tid}: marks {m}"); b.shot(f"board-{tid}-steps.png")
            i = b.ev("__ques.answers.findIndex(a=>a.why)"); b.ev(f"document.querySelectorAll('.ws-ans')[{i}].click();document.querySelector('.ws-check').click();0"); time.sleep(0.4)
            t.check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.say)"), f"{tid}: after a miss {b.ev(said)}"); t.check(b.ev(f"document.querySelector('.ws-feed').innerText.includes(__ques.answers[{i}].feedback)"), f"{tid}: the mistake is not named"); b.shot(f"board-{tid}-miss.png")
        t.quiet(b, "board")

def main():
    parts = {"fetch": fetch, "card": card, "board": board}
    for n in sys.argv[1:] or parts: parts[n]()
    print("\n" + ("FAIL" if t.fails else "PASS")); [print("  -", f) for f in t.fails[:40]]
    sys.exit(1 if t.fails else 0)
if __name__ == "__main__": driver.main(main)
