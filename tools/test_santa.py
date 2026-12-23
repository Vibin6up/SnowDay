#!/usr/bin/env python3
"""Proves Santa's rules in the real game: how often he comes, what he pays, and that one present is all a child can take.

Usage:  python3 tools/test_santa.py [--shots] [--root DIR]        (needs what tools/shot.py needs)
--shots also takes the pictures for a review, in shots/review/W-05/. Exit code 0 = pass, 1 = fail.

How: tools/playbot.py's virtual clock runs the town far faster than real time. The child walks with the town's own path
finding and answers on the real cards. Every coin is counted from the wallet, never from a message.
"""
import argparse, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

HELP = r"""(function(){
 const $=(i)=>document.getElementById(i);let q=null;
 window.__s=()=>SD.App&&SD.App.mode==='hub'&&SD.Town.test.santaState();
 window.__until=(f,secs)=>new Promise(r=>{const a=__vt(),i=setInterval(()=>{let v=false;try{v=f()}catch(e){}if(v||__vt()-a>secs){clearInterval(i);r(!!v)}},60)});
 window.__pause=(secs)=>new Promise(r=>setTimeout(r,secs*1000));
 const town=()=>__until(()=>SD.App.mode==='hub'&&SD.Town.test.state()&&!$('fade').classList.contains('on'),60);
 window.__ready=function(){
  __setup();window.__botOff=true;window.SD_TOWN_TEST={noIntro:true};window.__log=[];window.__boosts=[];
  const w=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(x){if(x)q=x;return w.apply(this,arguments)};
  const rec=SD.Q.record;window.__rec=[];SD.Q.record=function(x,ok){__rec.push({skill:x.skill,grade:x.grade,place:x.place||null,ok});return rec.apply(this,arguments)};
  // every fly-by that begins, in seconds of play; every Brain Boost; presents waiting at the door
  window.__doorMost=0;let last=null,boost=false;
  setInterval(()=>{const s=__s();if(s){if(s.fly&&s.fly.seed!==last){last=s.fly.seed;if(!__log.some(v=>v.seed===last))__log.push({seed:last,at:s.fly.at,day:SD.E.worldClock.day})}
   __doorMost=Math.max(__doorMost,s.gifts.filter(g=>g.key==='door').length)}
   const b=!$('roamModal').hidden;if(b&&!boost)__boosts.push(SD.E.worldClock.play);boost=b},100)};
 window.__enter=async()=>{document.querySelector('#playerGrid button').click();return town()};
 window.__exit=async()=>{$('homeBtn').click();return __until(()=>SD.App.mode==='title'&&!$('fade').classList.contains('on'),30)};
 window.__game=async(g,secs)=>{SD.App.startGame(g);await __until(()=>SD.Games.running(),40);await __pause(secs);SD.Games.quit();return town()};
 const free=()=>{const s=__s();return s&&!s.asking};
 /* Walk to a present and through its cards. o = {to:[x,z] | door, answer:'right'|'wrong'|'no'}. */
 window.__take=async function(o){
  const s=__s(),k=SD.Town.test.state(),g=o.door?s.gifts.find(g=>g.key==='door'):s.gifts.filter(g=>g.key!=='door').sort((a,b)=>Math.hypot(a.x-k.x,a.z-k.z)-Math.hypot(b.x-k.x,b.z-k.z))[0];
  if(!g)return{error:'no present'};
  const c0=SD.save.player.coins,out={before:c0,skill:null},r0=__rec.length,t0=__vt();q=null;
  const going=()=>{const n=$('townCard');if(n&&!n.hidden)$('tcNo').click();SD.Town.test.walkTo([g.x,g.z])};
  going();let again=__vt();
  if(!await __until(()=>{if(__s().asking)return true;if(__vt()-again>8){again=__vt();going()}return false},90))return{error:'never got there',at:SD.Town.test.state()};
  out.secs=+(__vt()-t0).toFixed(1);out.caught=SD.save.player.coins-c0;
  out.left=__s().gifts.filter(g=>g.key!=='door').length;out.x=g.x;out.z=g.z;
  await __until(()=>__s().asking==='offer'||free(),20);
  out.offer=__s().asking==='offer';out.paused=SD.E.paused;
  if(out.offer){
   await __until(()=>!$('cfYes').disabled,5);out.head=$('cfHead').textContent;
   if(o.answer==='no')$('cfNo').click();else{$('cfYes').click();
    await __until(()=>$('qCard').classList.contains('open')&&q,10);await __pause(1.2);out.home=!!document.querySelector('#qCard .q-home');
    const a=q.answers.find(a=>!!a.correct===(o.answer==='right'));a.el.click();out.atAnswer=SD.save.player.coins-c0;
    if(o.answer!=='right'){out.explained=$('qFeed').textContent.length>12;await __until(()=>!$('qNext').hidden,5);await __pause(1.2);$('qNext').click()}}
   await __until(free,20)}
  out.toast=$('toast').textContent;out.paid=SD.save.player.coins-c0;out.rec=__rec.slice(r0);out.running=!SD.E.paused;
  return out};
 /** A fly-by now, and wait until the presents are down. */
 window.__fly=async(o)=>{SD.Town.test.santa(o);return __until(()=>{const f=__s().gifts.filter(g=>g.key!=='door');return f.length===3&&f.every(g=>g.landed)},60)};
 window.__landed=()=>{const f=(__s()||{gifts:[]}).gifts.filter(g=>g.key!=='door');return f.length===3&&f.every(g=>g.landed)};
 window.__job=(f)=>{window.__r=null;f().then(r=>{window.__r={v:r===undefined?null:r}},e=>{window.__r={e:String(e&&e.stack||e)}});return 0};
})();"""

SETTINGS = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "timeOfDay": "cycle"}
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}


def save(coins=100, **settings):
    p = {"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": coins, "owned": [], "equip": {}, "look": LOOK}
    return {"players": [p], "settings": dict(SETTINGS, **settings)}


class Test:
    def __init__(self): self.fails, self.b = [], None
    def ok(self, good, what, got=""):
        print(("  ok    " if good else "  FAIL  ") + what + (f"   [{got}]" if got != "" else ""), flush=True)
        if not good: self.fails.append(what)
    def open(self, title, seed):
        print("\n" + title, flush=True)
        self.close(); self.b = shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.INJECT + HELP, "outDir": "shots/review/W-05"})
        self.boot()
    def boot(self):
        """Title -> town, on the fast clock and without pictures."""
        if not self.b.wait_for("window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60): sys.exit("FAIL: no title")
        self.b.ev("window.__turbo=true;__ready();0"); self.run("__enter()")
    def reload(self):
        self.b.call("POST", "/refresh"); self.boot()
    def run(self, js, secs=300):
        self.b.ev("__job(async()=>{" + (js if "return" in js else "return " + js) + "})")
        if not self.b.wait_for("window.__r", secs): sys.exit(f"FAIL: no end within {secs} s: {js[:120]}")
        r = self.b.ev("__r")
        if "e" in r: sys.exit("FAIL: " + r["e"][:400])
        return r["v"]
    def close(self):
        if self.b:
            for line in dict.fromkeys(self.b.errors()):
                if line.startswith(("[PAGE ERROR]", "[console.error]")): self.ok(False, line[:300])
            self.b.close(); self.b = None


def where(t):
    """The drop spots: rules of the ground, and the walk from 200 random places."""
    t.open("Where the presents land", save())
    r = t.run("""const T=SD.Town.test,G=SD.Town.gridParts,open=[];for(let n=0;n<G.grid.length;n++)if(!G.grid[n])open.push(n);
      const cell=n=>[G.GX0+(n%G.NX+.5)*G.CELL,G.GZ0+(Math.floor(n/G.NX)+.5)*G.CELL];let worst=0,sum=0,bad=[],ring=1e9,apart=1e9,plans=[],differ=new Set();
      for(let k=0;k<20;k++){const p=T.flybyPlan(1000+k*7717);plans.push(p.secs);differ.add(JSON.stringify(p.spots));
       p.spots.forEach((s,i)=>{if(T.blocked(s[0],s[1])||!T.giftSpotOk(s[0],s[1]))bad.push(s);Object.values(SD.Town.PLACES).forEach(q=>{ring=Math.min(ring,Math.hypot(s[0]-q.ent[0],s[1]-q.ent[1]))});
        p.spots.forEach((o,j)=>{if(j>i)apart=Math.min(apart,Math.hypot(s[0]-o[0],s[1]-o[1]))})});
       for(let m=0;m<10;m++){const a=cell(open[Math.floor(Math.random()*open.length)]);let best=1e9;
        p.spots.forEach(s=>{let x=a[0],z=a[1],d=0;T.findPath(x,z,s[0],s[1]).forEach(w=>{d+=Math.hypot(w.x-x,w.z-z);x=w.x;z=w.z});best=Math.min(best,d/5)});worst=Math.max(worst,best);sum+=best}}
      const again=JSON.stringify(T.flybyPlan(1000).spots)===[...differ][0];
      return{limit:T.flybyPlan(1000).limit,worst,mean:sum/200,bad,ring,apart,plans,differ:differ.size,again}""")
    t.ok(r["worst"] <= r["limit"], f"from 200 random places the nearest present is within {r['limit']} s of walking", f"worst {r['worst']:.1f} s, mean {r['mean']:.1f} s")
    t.ok(max(r["plans"]) <= r["limit"], "and from every open cell of the walking grid", f"worst of 20 fly-bys {max(r['plans'])} s")
    t.ok(not r["bad"], "every spot is open, level, and clear of doors, ice and yards", r["bad"] or f"nearest ring {r['ring']:.1f} away")
    t.ok(r["ring"] > 6 and r["apart"] > 30, "never in an entrance ring; the three are spread out", f"closest pair {r['apart']:.0f} apart")
    t.ok(r["differ"] == 20 and r["again"], "a seed always gives the same spots, another seed gives others")


def pay(t):
    t.open("What a present pays", save())
    for answer, want in (("right", 25), ("wrong", 5), ("no", 5)):
        r = t.run("await __fly();return __take({answer:'%s'})" % answer)
        if r.get("error"): t.ok(False, f"{answer}: {r}"); continue
        t.ok(r["caught"] == 5 and r["paid"] == want, f"{answer}: 5 at once, {want} in all", f"{r['caught']}, {r['paid']}")
        t.ok(r["left"] == 0, "  the other two are gone the moment one is taken")
        t.ok(r["offer"] and r["paused"] and r["running"], "  the offer holds the town (and the Brain Boost) still, then lets go")
        if answer != "no":
            rec = r["rec"]
            t.ok(len(rec) == 1 and rec[0]["place"] == "santa" and rec[0]["grade"] == 3 and rec[0]["ok"] == (answer == "right"), "  recorded once, place santa, the child's own grade", json.dumps(rec))
            t.ok(r["home"], "  the card has its Home button")
        if answer == "right": t.ok(r["atAnswer"] == 25, "  the 20 are paid with the answer, not when the card closes")
        if answer == "wrong": t.ok(r["explained"] and "keep your" in r["toast"], "  explained, and the child is told the 5 stay", r["toast"])
        if answer == "no": t.ok(not r["rec"], "  no answer is recorded")
    q = t.b.ev("SD.save.player.pendingSync.filter(x=>x.type==='answer').map(x=>[x.place,x.right])")
    t.ok(q == [["santa", True], ["santa", False]], "both answers wait for the server with their place", q)
    r = t.run("await __fly();return __take({answer:'right'})"); t.ok(r.get("paid") == 25, "the fourth visit still pays", r.get("paid"))
    r = t.run("await __fly();return __take({answer:'right'})")
    t.ok(r.get("paid") == 0 and not r.get("offer") and "ornament" in r.get("toast", ""), "the fifth of the day is an ornament: no coins, no question", r.get("toast"))
    t.reload()
    r = t.run("await __fly();return __take({answer:'right'})"); t.ok(r.get("paid") == 0, "a reload does not start the day's count again", r.get("paid"))


def one_each(t):
    t.open("One present for each child, by any route", save())
    r = t.run("""await __fly();const all=__s().gifts.slice(),one=await __take({answer:'no'}),c=SD.save.player.coins,rest=all.filter(g=>Math.hypot(g.x-one.x,g.z-one.z)>1),got=[];
      const seed=__s().fly.seed;
      for(const g of rest){SD.Town.test.walkTo([g.x,g.z]);await __until(()=>{const k=SD.Town.test.state();return Math.hypot(k.x-g.x,k.z-g.z)<.6},60);await __pause(2);got.push(SD.save.player.coins-c)}
      SD.Town.setRide&&SD.Town.setRide('skis',true);
      for(const g of rest){SD.Town.test.place(g.x+6,g.z);await __pause(.3);SD.Town.test.walkTo([g.x,g.z]);await __pause(4);got.push(SD.save.player.coins-c)}
      for(const g of rest){let near=null,bd=1e9;Object.values(SD.Town.PLACES).forEach(p=>{const d=Math.hypot(p.ent[0]-g.x,p.ent[1]-g.z);if(d<bd){bd=d;near=p.id}});
       SD.Town.test.place(-near.length,-34);await Promise.race([SD.Town.goTo(near),__pause(40)]);const n=document.getElementById('townCard');if(!n.hidden)document.getElementById('tcNo').click();
       SD.Town.test.walkTo([g.x,g.z]);await __pause(25);got.push(SD.save.player.coins-c)}
      return{one,got,rest,open:!!__s().fly&&__s().fly.seed===seed,c}""")
    t.ok(r["one"].get("paid") == 5 and len(r["rest"]) == 2, "one taken, two left where they fell", r["one"].get("paid"))
    t.ok(not any(r["got"]), "on foot, on skis and by Map travel the other two give nothing", r["got"])
    r = t.run("""const d=SD.E.worldClock.play;await __fly();const all=__s().gifts.map(g=>[g.x,g.z]),one=await __take({answer:'no'});return{all,one,c:SD.save.player.coins,seed:__s().fly.seed}""")
    t.reload()
    a = t.run("""const s=__s();const c=SD.save.player.coins;for(const g of %s){SD.Town.test.place(g[0],g[1]);await __pause(1.5)}return{same:s.fly&&s.fly.seed===%d,took:s.took,gifts:s.gifts.length,got:SD.save.player.coins-c,c}""" % (json.dumps(r["all"]), r["seed"]))
    t.ok(a["same"] and a["took"] and a["c"] == r["c"] and not a["got"] and not a["gifts"], "nor after a reload in the middle of the fly-by", json.dumps(a))
    r = t.run("await __fly();return{seed:__s().fly.seed,g:__s().gifts.map(g=>[g.x,g.z])}")
    t.reload()
    a = t.run("await __pause(1);const s=__s();return{seed:s.fly&&s.fly.seed,g:s.gifts.map(g=>[g.x,g.z])}")
    t.ok(a == r, "a reload before taking one keeps the same three presents", json.dumps([r, a]) if a != r else "")
    r = t.run("const x=await __take({answer:'right'});return x"); t.ok(r.get("paid") == 25, "and one of them can still be taken", r.get("paid"))
    r = t.run("""await __exit();await __enter();await __fly();const w=__take({answer:'right'});await __until(()=>__s().asking==='offer',90);await __pause(1);document.getElementById('cfYes').click();
      await __until(()=>document.getElementById('qCard').classList.contains('open'),10);await __pause(1);const c=SD.save.player.coins;document.querySelector('#qCard .q-home').click();
      await __until(()=>SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on'),30);const open=document.getElementById('qCard').classList.contains('open');await __enter();await __pause(3);
      return{open,kept:SD.save.player.coins===c,paused:SD.E.paused,gifts:__s().gifts.length}""")
    t.ok(r == {"open": False, "kept": True, "paused": False, "gifts": 0}, "Home on the bonus card leaves cleanly and the 5 stay", json.dumps(r))


def timing(t):
    t.open("How often he comes: 20 minutes, taking every present", save())
    r = t.run("""const paid=[];let n=0;while(SD.E.worldClock.play<1200){await __until(()=>__landed()||SD.E.worldClock.play>=1200,1300);if(__landed())paid.push((await __take({answer:n++%2?'wrong':'right'})).paid)}
      return{log:__log,paid,coins:SD.save.player.coins,play:SD.E.worldClock.play}""", 600)
    at = [v["at"] for v in r["log"]]
    t.ok(1 <= len(at) <= 2, "1 or 2 visits in 20 minutes", ", ".join(f"{a / 60:.1f} min" for a in at))
    t.ok(bool(at) and 180 <= at[0] <= 375, "the first comes 3 to 6 minutes in")
    t.ok(all(p in (5, 25) for p in r["paid"]) and r["coins"] == 100 + sum(r["paid"]), "the wallet moved by exactly 5 or 25 each time", r["paid"])

    t.open("Leaving, reloading and playing do not hurry him", save())
    due = t.run("await __pause(20);return SD.E.worldClock.santaAt")
    t.run("for(let i=0;i<10;i++){await __exit();await __enter();await __pause(1)}return 0")
    s = t.run("return[SD.E.worldClock.santaAt,__log.length,SD.E.worldClock.play]")
    t.ok(s[0] == due and s[1] == 0, "ten quick exits: the same time, no visit", f"due {due:.0f} s, now {s[2]:.0f} s")
    for _ in range(5): t.reload()
    s = t.run("return[SD.E.worldClock.santaAt,__s().fly,SD.E.worldClock.play]")
    t.ok(abs(s[0] - due) < 0.01 and not s[1], "five reloads: the same time, no visit", f"now {s[2]:.0f} s")
    t.run("await __until(()=>__log.length,400);return 0")
    r = t.run("""const first=__log[0].at,next=SD.E.worldClock.santaAt;for(const g of ['snowball','fishing','sled']){await __game(g,20);await __pause(3)}
      for(let i=0;i<3;i++){await __exit();await __enter()}return{first,next,now:SD.E.worldClock.santaAt,log:__log.length}""")
    t.ok(r["now"] == r["next"] and r["log"] == 1 and r["next"] - r["first"] >= 600, "after a visit, three games and three exits: no extra visit, the gap is as planned", f"gap {(r['next'] - r['first']) / 60:.1f} min")
    r = t.run("""SD.App.startGame('snowman');await __until(()=>SD.Games.running(),40);await __until(()=>SD.E.worldClock.play>SD.E.worldClock.santaAt+30,1500);
      const inGame=__log.length;SD.Games.quit();await __until(()=>SD.App.mode==='hub'&&SD.Town.test.state(),40);const back=SD.E.worldClock.play;await __until(()=>__log.length>inGame,120);
      return{inGame,wait:__log[__log.length-1].at-back}""", 600)
    t.ok(r["inGame"] == 1 and 19 <= r["wait"] <= 46, "due during a game: he flies 20 to 40 s after the child is back outside", f"{r['wait']:.0f} s after the town opened, fade included")

    t.open("An hour with games between, on the 3 minute Brain Boost timer", save(roamLimit=180))
    r = t.run("""let i=0;const games=['snowball','fishing','sled','cocoa','snowman'];while(SD.E.worldClock.play<3600){
       await __until(()=>!document.getElementById('roamModal').hidden||SD.E.worldClock.play>=3600,400);if(SD.E.worldClock.play>=3600)break;
       const b=document.querySelector('#roamGames button');b.click();await __until(()=>SD.Games.running(),40);await __pause(100+i++%3*60);
       // a finished round, as far as the timer knows: leaving early would only open the Brain Boost again
       SD.Games.quit();await __until(()=>SD.App.mode==='hub',40);SD.App.resetRoam();await __until(()=>!document.getElementById('roamModal').hidden,10);document.getElementById('roamModal').hidden=true;SD.E.paused=false;SD.App.resetRoam()}
      return{log:__log,boosts:__boosts,door:__doorMost,rec:__s()&&__s().n}""", 900)
    at = [v["at"] for v in r["log"]]; gaps = [b - a for a, b in zip(at, at[1:])]
    t.ok(len(at) >= 3 and min(gaps) >= 600, "no two visits under 10 minutes apart in 60 minutes", f"{len(at)} visits, gaps " + ", ".join(f"{g / 60:.1f}" for g in gaps) + " min")
    t.ok(all(b - a >= 40 or a - b >= 38 for a in at for b in r["boosts"]), "never within 40 s of a Brain Boost", f"{len(r['boosts'])} boosts")
    t.ok(r["door"] == 1, "never more than one present at the door, though none was taken", r["door"])


def door(t):
    t.open("A missed visit waits at the door", save())
    r = t.run("""await __fly();const none=__s().gifts.some(g=>g.key==='door');await __until(()=>!__s().fly,400);await __pause(2);const g=__s().gifts;await __fly();await __until(()=>!__s().fly,400);await __pause(2);const h=__s().gifts;
      return{none,g,h,home:SD.Town.PLACES.home.ent}""")
    t.ok(not r["none"] and len(r["g"]) == 1 and r["g"][0]["key"] == "door", "nobody took one: the three are gone and one waits by the house", json.dumps(r["g"]))
    t.ok(len(r["h"]) == 1, "a second missed visit adds no second present")
    t.reload()
    r = t.run("const a=await __take({door:true,answer:'right'});await __pause(2);return{a,left:__s().gifts.length,door:__s().door}")
    t.ok(r["a"].get("paid") == 25 and r["left"] == 0 and not r["door"], "it is still there after a reload, and pays the same once", r["a"].get("paid"))
    r = t.run("""await __fly();SD.App.startGame('fishing');await __until(()=>SD.Games.running(),40);await __pause(240);SD.Games.quit();await __until(()=>SD.App.mode==='hub'&&__s(),40);await __pause(4);return __s().gifts""")
    t.ok(len(r) == 1 and r[0]["key"] == "door", "leaving a fly-by for a game costs nothing", json.dumps(r))


def switches(t):
    t.open("The teacher's switches", save())
    r = t.run("""__set(2,['m2_add']);if(!SD.Q.realSkills().some(s=>s.id==='m2_add'))__set(2,[SD.Q.realSkills().find(s=>s.grades.includes(2)).id]);
      const on=SD.Q.realSkills().filter(s=>SD.Q.isOn(s)).map(s=>s.id);await __fly();const a=await __take({answer:'right'});__set(3,[]);await __fly();const b=await __take({answer:'right'});return{on,a,b}""")
    t.ok(r["a"].get("rec") and r["a"]["rec"][0]["skill"] in r["on"] and r["a"]["rec"][0]["grade"] == 2, "one skill on, grade 2: the bonus asks that", json.dumps(r["a"].get("rec")))
    t.ok(r["b"].get("paid") == 5 and not r["b"].get("offer") and not r["b"].get("rec"), "every skill off: 5 coins and no question", r["b"].get("paid"))

    t.open("Santa visits off", save())
    t.b.ev("SD.save.player.pin=0;SD.UI.openSettings();0")
    for d in "1225": t.b.ev("[...document.querySelectorAll('#pinKeys button')].find(b=>b.textContent.trim()==='%s').click()" % d)
    t.run("__until(()=>!document.getElementById('settings').hidden&&document.querySelectorAll('#optSanta button').length===2,20)")
    on = t.b.ev("[...document.querySelectorAll('#optSanta button')].map(b=>b.getAttribute('aria-pressed'))")
    t.b.ev("document.querySelectorAll('#optSanta button')[1].click();document.getElementById('settingsDone').click();0")
    t.ok(on == ["true", "false"] and t.b.ev("SD.save.settings.santaVisits") is False, "the switch is in the teacher settings, on at first", on)
    t.reload()
    r = t.run("""const seen=new Set(),said=[];const say=SD.A.say;SD.A.say=function(x){said.push(String(x));return say.apply(this,arguments)};const toast=SD.UI.toast;SD.UI.toast=function(x){said.push(String(x));return toast.apply(this,arguments)};
      const sf=SD.A.sfx.santaFlyover;let bells=0;SD.A.sfx.santaFlyover=function(){bells++;return sf.apply(this,arguments)};
      const i=setInterval(()=>{const s=__s();if(s&&s.sleigh)seen.add(s.sleigh)},50);await __until(()=>__log.length&&__landed(),500);const at=__log[0].at,a=await __take({answer:'right'});
      await __fly();const b=await __take({answer:'no'});clearInterval(i);return{seen:[...seen],said:said.filter(x=>/santa/i.test(x)),bells,at,a,b,head:a.head,label:document.getElementById('lookUpBtn').textContent,done:SD.save.player.achievements}""", 400)
    t.ok(r["seen"] == ["plane"] and not r["said"] and not r["bells"] and "🎅" not in r["label"] and "santa" not in str(r["head"]).lower() and "santa_gift" not in r["done"], "no sleigh, no Santa in any word or sound; the mail plane comes", json.dumps([r["seen"], r["said"], r["head"]]))
    t.ok(180 <= r["at"] <= 375 and r["a"].get("paid") == 25 and r["b"].get("paid") == 5, "at the same times, with the same 5 and the same question", f"{r['a'].get('paid')}, {r['b'].get('paid')}")


def pictures(t):
    """The review pictures, on the real clock with everything drawn."""
    for name, sky in (("day", 0.25), ("twilight", 0.75)):
        t.open(f"Pictures, {name}", save(quality="auto"))
        b = t.b
        b.ev(f"SD.E.worldClock.sky={sky};window.__draw=1;window.__turbo=false;SD.Town.test.place(2,-14,0.4);0"); time.sleep(2)
        b.ev("SD.Town.test.santa({seed:4242});0")
        b.wait_for("__s().lookUpK>0.85", 30); b.shot(f"{name}-1-flyby.png")
        print("   ", b.ev("({calls:SD.Town.stats().calls,tri:SD.Town.stats().triangles})"))
        b.wait_for("__s().gifts.some(g=>!g.landed&&SD.E.worldClock.play-__s().fly.at>6)", 20)
        b.wait_for("__landed()", 40)
        near = b.ev("(()=>{const k=SD.Town.test.state();return __s().gifts.slice().sort((a,b)=>Math.hypot(a.x-k.x,a.z-k.z)-Math.hypot(b.x-k.x,b.z-k.z))[0]})()")
        for n, away in ((2, 26), (3, 8)):   # from an open place, looking at it
            b.ev(f"""(()=>{{const g={json.dumps(near)},T=SD.Town.test;for(let i=0;i<24;i++){{const a=i/24*6.283,x=g.x-Math.sin(a)*{away},z=g.z-Math.cos(a)*{away};
              if(!T.blocked(x,z)&&SD.Town.gridParts.los(x-Math.sin(a)*9,z-Math.cos(a)*9,g.x,g.z)){{T.place(x,z,a);return i}}}}}})()""")
            time.sleep(2.5); b.shot(f"{name}-{n}-{'far' if n == 2 else 'near'}.png")
        cost = "(async()=>{const c=[];for(const on of [true,false]){SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.count===4)o.visible=on});await new Promise(r=>setTimeout(r,300));c.push([SD.Town.stats().calls,SD.Town.stats().triangles])}return c})()"
        print("    calls, triangles with the presents and without:", b.ev(cost))
        b.ev("SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.count===4)o.visible=true});0")
        b.ev("document.getElementById('mapBtn').click();0"); time.sleep(1.2); b.shot(f"{name}-4-map.png")
        b.ev("document.getElementById('tmClose').click();SD.Town.test.cameraLook([60,75,75],[0,0,0]);0"); time.sleep(1.5); b.shot(f"{name}-5-three.png")
        b.ev(f"SD.Town.test.resetCamera();SD.Town.test.walkTo([{near['x']},{near['z']}]);0")
        b.wait_for("__s().asking", 30); time.sleep(0.5); b.shot(f"{name}-6-pick.png")
        b.wait_for("__s().asking==='offer'", 20); time.sleep(1); b.shot(f"{name}-7-offer.png")
        b.ev("document.getElementById('cfYes').click();0"); b.wait_for("document.getElementById('qCard').classList.contains('open')", 20); time.sleep(1.5); b.shot(f"{name}-8-bonus.png")
    t.open("Pictures, mail plane and door", save(quality="auto", santaVisits=False))
    b = t.b; b.ev("SD.E.worldClock.sky=0.4;window.__draw=1;window.__turbo=false;SD.Town.test.place(2,-14,0.4);0"); time.sleep(2)
    b.ev("SD.Town.test.santa({seed:4242});0"); b.wait_for("__s().lookUpK>0.85", 30); b.shot("plane-1.png")
    b.ev("window.__turbo=true;0"); t.run("await __until(()=>!__s().fly,300);return 0"); b.ev("window.__turbo=false;SD.Town.test.place(0,-36,Math.PI);0"); time.sleep(3); b.shot("door-1.png")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=shot.ROOT); ap.add_argument("--shots", action="store_true"); ap.add_argument("--only", default="")
    a = ap.parse_args(); shot.ROOT = os.path.abspath(a.root)
    t = Test()
    parts = {"where": where, "pay": pay, "one": one_each, "timing": timing, "door": door, "switches": switches}
    if a.shots: parts["pictures"] = pictures
    try:
        for name, f in parts.items():
            if not a.only or name in a.only.split(","): f(t)
    finally: t.close()
    print("\n" + ("PASS" if not t.fails else "FAIL"))
    for f in t.fails: print("  -", f)
    sys.exit(1 if t.fails else 0)


if __name__ == "__main__":
    main()
