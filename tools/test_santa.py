#!/usr/bin/env python3
"""Proves Santa's rules in the real game: how often he comes, what he pays, and that one present is all a child can take.

Usage:  python3 tools/test_santa.py [--shots] [--root DIR]        (needs what tools/shot.py needs)
--shots also takes the pictures for a review, in shots/review/W-05/. Exit code 0 = pass, 1 = fail.

How: tools/playbot.py's virtual clock runs the town far faster than real time. The child walks with the town's own path
finding and answers on the real cards. Every coin is counted from the wallet, never from a message.
"""
import argparse, json, os, signal, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

# The page's date: 10 in the morning on a fixed day, going on over reloads. localStorage.testNow moves it (midnight, wrong clocks).
DATE = r"""(function(){var t=+localStorage.testNow||new Date(2026,11,22,10).getTime();Date.now=function(){return t}})();"""

HELP = r"""(function(){
 const $=(i)=>document.getElementById(i);let q=null;
 window.__s=()=>SD.App&&SD.App.mode==='hub'&&SD.Town.test.santaState();
 window.__until=(f,secs)=>new Promise(r=>{const a=__vt(),i=setInterval(()=>{let v=false;try{v=f()}catch(e){}if(v||__vt()-a>secs){clearInterval(i);r(!!v)}},60)});
 window.__pause=(secs)=>new Promise(r=>setTimeout(r,secs*1000));
 const town=()=>__until(()=>SD.App.mode==='hub'&&SD.Town.test.state()&&!$('fade').classList.contains('on'),60);
 window.__ready=function(){
  setInterval(()=>{if(!window.__hold)localStorage.testNow=Date.now()},500);
  window.__awake=true;setInterval(()=>{if(__awake)window.dispatchEvent(new Event('pointermove'))},20000);   // a child who is there
  __setup();window.__botOff=true;window.SD_TOWN_TEST={noIntro:true};window.__log=[];window.__boosts=[];
  const w=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(x){if(x)q=x;return w.apply(this,arguments)};
  const rec=SD.Q.record;window.__rec=[];SD.Q.record=function(x,ok){__rec.push({skill:x.skill,grade:x.grade,place:x.place||null,ok});return rec.apply(this,arguments)};
  // Golden snowflakes and flurries pay too when the walk happens to cross them. Those coins are counted apart, by payment, so
  // __coins() is the wallet without them and any coin nobody can explain still shows.
  const more=(id,n)=>{localStorage.testOther=__other()+n;(window.__finds=window.__finds||[]).push([id,n])},add=SD.save.addCoins,once=SD.save.collectOnce;
  SD.save.addCoins=function(n){const r=add.apply(this,arguments);more('addCoins',n);return r};
  SD.save.collectOnce=function(id,n){const r=once.apply(this,arguments);if(r&&!/^santa:/.test(id))more(id,n);return r};
  // every fly-by that begins, in seconds of play; every Brain Boost; presents waiting at the door
  window.__doorMost=0;let last=null,boost=false;
  // A present that lands within reach of the child opens by itself (def lands_on checks that). The bot stands where it took the last one, and
  // about 1 visit in 100 lands there again: the present was then gone before a check could ask for it. So it steps out of the way first.
  setInterval(()=>{const s=__s();if(!s||window.__stay||s.asking||!s.gifts.length)return;const k=SD.Town.test.state(),near=(x,z,d)=>s.gifts.some(g=>!g.landed&&Math.hypot(g.x-x,g.z-z)<d);
   if(near(k.x,k.z,3))for(let a=0;a<12;a++){const q=SD.Town.test.nearestFree(k.x+Math.sin(a/2)*8,k.z+Math.cos(a/2)*8);if(!near(q[0],q[1],4)){SD.Town.test.place(q[0],q[1]);break}}},60);
  setInterval(()=>{const s=__s();if(s){if(s.fly&&s.fly.seed!==last){last=s.fly.seed;if(!__log.some(v=>v.seed===last))__log.push({seed:last,at:s.fly.at,t:s.last,day:SD.E.worldClock.day})}
   __doorMost=Math.max(__doorMost,s.gifts.filter(g=>g.key==='door').length)}
   const b=!$('roamModal').hidden;if(b&&!boost)__boosts.push(SD.E.worldClock.play);boost=b},100)};
 window.__enter=async()=>{document.querySelector('#playerGrid button').click();return town()};
 window.__exit=async()=>{$('homeBtn').click();return __until(()=>SD.App.mode==='title'&&!$('fade').classList.contains('on'),30)};
 window.__game=async(g,secs)=>{SD.App.startGame(g);await __until(()=>SD.Games.running(),40);await __pause(secs);SD.Games.quit();return town()};
 window.__other=()=>+localStorage.testOther||0;window.__coins=()=>SD.save.player.coins-__other();
 window.__q=()=>q;
 const free=()=>{const s=__s();return s&&!s.asking};
 /* Walk to a present and through its cards. o = {to:[x,z] | door, answer:'right'|'wrong'|'no'}. */
 window.__take=async function(o){
  const s=__s(),k=SD.Town.test.state(),g=o.door?s.gifts.find(g=>g.key==='door'):s.gifts.filter(g=>g.key!=='door').sort((a,b)=>Math.hypot(a.x-k.x,a.z-k.z)-Math.hypot(b.x-k.x,b.z-k.z))[0];
  if(!g)return{error:'no present'};
  const c0=__coins(),out={before:c0,skill:null},r0=__rec.length,t0=__vt();q=null;
  const going=()=>{const n=$('townCard');if(n&&!n.hidden)$('tcNo').click();SD.Town.test.walkTo([g.x,g.z])};
  going();let again=__vt();
  if(!await __until(()=>{if(__s().asking)return true;if(__vt()-again>8){again=__vt();going()}return false},90))return{error:'never got there',at:SD.Town.test.state()};
  out.secs=+(__vt()-t0).toFixed(1);out.caught=__coins()-c0;
  out.left=__s().gifts.filter(g=>g.key!=='door').length;out.x=g.x;out.z=g.z;
  await __until(()=>__s().asking==='offer'||free(),20);
  out.offer=__s().asking==='offer';out.paused=SD.E.paused;
  if(out.offer){
   out.focus=document.activeElement===$('cfYes');await __pause(1);out.head=$('cfHead').textContent;
   if(o.answer==='no')$('cfNo').click();else{$('cfYes').click();
    await __until(()=>$('qCard').classList.contains('open')&&q,10);await __pause(1.2);out.home=!!document.querySelector('#qCard .q-home');
    if(o.answer==='home'){document.querySelector('#qCard .q-home').click();return out}
    const a=q.answers.find(a=>!!a.correct===(o.answer==='right'));a.el.click();out.atAnswer=__coins()-c0;out.onDisk=JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins-__other()-c0;
    if(o.answer!=='right'){out.explained=$('qFeed').textContent.length>12;await __until(()=>!$('qNext').hidden,5);await __pause(1.2);$('qNext').click()}}
   await __until(free,20)}
  out.toast=$('toast').textContent;out.paid=__coins()-c0;out.rec=__rec.slice(r0);out.running=!SD.E.paused;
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


class Hung(Exception): pass


class Test:
    def __init__(self): self.fails, self.b, self.title, self.slowest = [], None, "start", (0, "")
    def ok(self, good, what, got=""):
        print(("  ok    " if good else "  FAIL  ") + what + (f"   [{got}]" if got != "" else ""), flush=True)
        if not good: self.fails.append(what)
    def open(self, title, seed):
        self.title = title; print("\n" + title, flush=True)
        self.close(); self.b = shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": DATE + playbot.INJECT + HELP, "outDir": "shots/review/W-05"})
        self.boot()
    def boot(self):
        """Title -> town, on the fast clock and without pictures."""
        if not self.b.wait_for("window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60): sys.exit("FAIL: no title")
        self.b.ev("window.__turbo=true;__ready();0"); self.run("__enter()")
    def reload(self):
        self.b.call("POST", "/refresh"); self.boot()
    def again(self):
        """Reload at the date just put in localStorage.testNow (__hold keeps this page from moving it on)."""
        self.reload()
    def run(self, js, secs=55):
        """Run a script in the page. No check may hang: when the game's clock does not get on in `secs` of real time, or after
        four times that, the test stops and says where. A busy computer is only slow: its clock goes on."""
        t0 = time.time(); r = None; clock = [-1e9]
        def stop(*_): raise Hung(f"no end within {time.time() - t0:.0f} s in \"{self.title}\"")
        def look(*_):
            signal.signal(signal.SIGALRM, stop); signal.alarm(10)   # also when the page itself is stuck and answers nothing
            now = self.b.ev("__vt()")
            if now - clock[0] < 30 or time.time() - t0 > 3 * secs + 5: stop()
            clock[0] = now; signal.signal(signal.SIGALRM, look); signal.alarm(secs)
        signal.signal(signal.SIGALRM, look); signal.alarm(secs)
        try:
            self.b.ev("__job(async()=>{" + (js if "return" in js else "return " + js) + "})")
            self.b.wait_for("window.__r", 5 * secs + 10); r = self.b.ev("__r")
        except Hung as e:
            signal.alarm(3)
            try: state = self.b.ev("JSON.stringify([SD.App.mode,SD.E.paused,__s()])")
            except BaseException: state = "the page does not answer"
            sys.exit(f"FAIL: {e}\n  state: {state}\n  script: {' '.join(js.split())[:200]}")
        finally: signal.alarm(0)
        self.slowest = max(self.slowest, (time.time() - t0, self.title))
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
    t.open("Other finds are told apart", save())
    r = t.run("const c=SD.save.player_coins;const f=[-90,-24];SD.Town.test.place(f[0]+4,f[1]);await SD.Town.test.walkTo(f);await __pause(2);return[__finds||[],__coins(),__other()]".replace("const c=SD.save.player_coins;", ""))
    t.ok(r == [[["flake1", 1]], 100, 1], "a golden snowflake pays 1 and is not taken for Santa's", r)
    t.open("What a present pays", save())
    for answer, want in (("right", 25), ("wrong", 5), ("no", 5)):
        r = t.run("await __fly();return __take({answer:'%s'})" % answer)
        if r.get("error"): t.ok(False, f"{answer}: {r}"); continue
        t.ok(r["caught"] == 5 and r["paid"] == want, f"{answer}: 5 at once, {want} in all", f"{r['caught']}, {r['paid']}")
        t.ok(r["left"] == 0, "  the other two are gone the moment one is taken")
        t.ok(r["focus"], "  the offer starts on Yes for the keyboard")
        t.ok(r["offer"] and r["paused"] and r["running"], "  the offer holds the town (and the Brain Boost) still, then lets go")
        if answer != "no":
            rec = r["rec"]
            t.ok(len(rec) == 1 and rec[0]["place"] == "santa" and rec[0]["grade"] == 3 and rec[0]["ok"] == (answer == "right"), "  recorded once, place santa, the child's own grade", json.dumps(rec))
            t.ok(r["home"], "  the card has its Home button")
        if answer == "right": t.ok(r["atAnswer"] == r["onDisk"] == 25, "  the 20 are paid and stored with the answer, not when the card closes")
        if answer == "wrong": t.ok(r["explained"] and "keep your" in r["toast"], "  explained, and the child is told the 5 stay", r["toast"])
        if answer == "no": t.ok(not r["rec"], "  no answer is recorded")
    q = t.b.ev("SD.save.player.pendingSync.filter(x=>x.type==='answer').map(x=>[x.place,x.right])")
    t.ok(q == [["santa", True], ["santa", False]], "both answers wait for the server with their place", q)
    r = t.run("await __fly();return __take({answer:'right'})"); t.ok(r.get("paid") == 25, "the fourth visit still pays", r.get("paid"))
    r = t.run("await __fly();return __take({answer:'right'})")
    t.ok(r.get("paid") == 0 and not r.get("offer") and "ornament" in r.get("toast", ""), "the fifth of the day is an ornament: no coins, no question", r.get("toast"))
    t.reload()
    r = t.run("await __fly();return __take({answer:'right'})"); t.ok(r.get("paid") == 0, "a reload does not start the day's count again", r.get("paid"))


def lands_on(t):
    t.open("A present that lands where the child stands", save())
    r = t.run("""window.__stay=true;const p=SD.Town.test.flybyPlan(4242).spots[0];SD.Town.test.place(p[0]+1.9,p[1]);SD.Town.test.santa({seed:4242});
      const opened=await __until(()=>__s().asking==='offer',60);await __pause(1);const c=__coins();document.getElementById('cfNo').click();await __until(()=>!__s().asking,20);await __pause(2);
      window.__stay=false;const after=[__coins(),__s().gifts.length,SD.E.paused];SD.Town.test.santa({seed:4242});await __pause(30);return{opened,c,after,again:__coins()}""")
    t.ok(r == {"opened": True, "c": 105, "after": [105, 0, False], "again": 105}, "it opens by itself, pays 5 once, and the town goes on", json.dumps(r))
    r = t.run("""await __fly();const g=__s().gifts[0];await __until(()=>!__s().fly,300);SD.Town.test.place(g.x,g.z);const p=SD.Town.test.flybyPlan(777).spots;SD.Town.test.place(p[1][0],p[1][1]);
      SD.Town.test.santa({seed:777});const all=await __until(__landed,60);return{all,take:(await __take({answer:'no'})).paid}""")
    t.ok(r == {"all": True, "take": 5}, "and the bot of this test steps aside, so that all three are there to be counted", json.dumps(r))


def full_yard(t):
    """W-01: whatever stands in the yard, every present can be seen, reached and taken."""
    porch = {"spots": {"porchLeft": "gift_stack", "porchRight": "gold_snowglobe", "lawnLeft": "inf_cat", "lawnCenter": "inf_snowman", "lawnRight": "inf_bear"}, "door": "candy", "mat": "star", "lantern": "berry", "mailbox": "rocket"}
    for name, on in (("Santa", True), ("the mail plane", False)):
        seed = save(santaVisits=on); seed["players"][0].update(porch=porch, owned=["porch:yard:snowdog"], townSeen={"cocoa": 1})     # and a decoration that waits, but no room for it
        t.open(f"A full yard, a day of {name}", seed)
        r = t.run("""const T=SD.Town.test,H=[0,-51.5],S=SD.Town.HOME_SPOTS.map(q=>[H[0]+q.pos[0],H[1]+q.pos[2]]),clear=(x,z)=>Math.min(...S.map(q=>Math.hypot(q[0]-x,q[1]-z)));let near=1e9;
          for(let i=0;i<30;i++)T.flybyPlan(5000+i*7919).spots.forEach(p=>{near=Math.min(near,clear(p[0],p[1]))});
          const paid=[],lost=[];for(let v=0;v<3;v++){await __fly();const g=__s().gifts.filter(g=>g.key!=='door');
           for(const x of g){const w=T.findPath(H[0],H[1]+17,x.x,x.z),e=w[w.length-1];if(!e||Math.hypot(e.x-x.x,e.z-x.z)>1)lost.push([x.x,x.z])}
           const o=T.nearestFree(g[v].x+7,g[v].z);T.place(o[0],o[1]);const a=await __take({answer:v?'no':'right'});paid.push(a.paid,Math.hypot(a.x-g[v].x,a.z-g[v].z)<.1)}
          await __fly();await __until(()=>!__s().fly,300);await __pause(3);const d=__s().gifts.find(g=>g.key==='door'),far=d&&clear(d.x,d.z);T.place(20,-20);const door=(await __take({door:true,answer:'no'})).paid;
          return{near,paid,lost,far,door,offer:!document.getElementById('confirm').hidden}""", 110)
        t.ok(r["near"] > 6, "30 fly-bys: nothing lands near the decorations", f"nearest {r['near']:.1f}")
        t.ok(not r["lost"] and r["paid"] == [25, True, 5, True, 5, True], "each of the three can be reached from the gate; the first, second and third are taken in turn", json.dumps([r["paid"], r["lost"]]))
        t.ok(r["door"] == 5 and r["far"] > 1.8, "the one at the door stands clear of every decoration and is taken", f"{r['far']:.1f} away")
    seed = save(); seed["players"][0].update(owned=["porch:yard:snowdog"], townSeen={"cocoa": 1})
    t.open("A decoration waits while Santa flies", seed)
    r = t.run("""SD.Town.test.santa();const asked=await __until(()=>!document.getElementById('confirm').hidden,40),head=document.getElementById('cfHead').textContent;await __pause(20);const held=__s().asking;
      document.getElementById('cfYes').click();const all=await __until(__landed,60),a=await __take({answer:'right'});return{asked,head,held,all,paid:a.paid,placed:Object.values(SD.save.player.porch.spots).includes('snowdog')}""")
    t.ok(r == {"asked": True, "head": "You have a decoration waiting!", "held": None, "all": True, "paid": 25, "placed": True}, "the two do not get in each other's way", json.dumps(r))


def one_each(t):
    t.open("One present for each child, by any route", save())
    r = t.run("""await __fly();const all=__s().gifts.slice(),one=await __take({answer:'no'}),c=__coins(),rest=all.filter(g=>Math.hypot(g.x-one.x,g.z-one.z)>1),got=[];
      const seed=__s().fly.seed;
      for(const g of rest){SD.Town.test.walkTo([g.x,g.z]);await __until(()=>{const k=SD.Town.test.state();return Math.hypot(k.x-g.x,k.z-g.z)<.6},60);await __pause(2);got.push(__coins()-c)}
      SD.Town.setRide&&SD.Town.setRide('skis',true);
      for(const g of rest){SD.Town.test.place(g.x+6,g.z);await __pause(.3);SD.Town.test.walkTo([g.x,g.z]);await __pause(4);got.push(__coins()-c)}
      for(const g of rest){let near=null,bd=1e9;Object.values(SD.Town.PLACES).forEach(p=>{const d=Math.hypot(p.ent[0]-g.x,p.ent[1]-g.z);if(d<bd){bd=d;near=p.id}});
       SD.Town.test.place(-near.length,-34);await Promise.race([SD.Town.goTo(near),__pause(40)]);const n=document.getElementById('townCard');if(!n.hidden)document.getElementById('tcNo').click();
       SD.Town.test.walkTo([g.x,g.z]);await __pause(25);got.push(__coins()-c)}
      return{one,got,rest,open:!!__s().fly&&__s().fly.seed===seed,c}""")
    t.ok(r["one"].get("paid") == 5 and len(r["rest"]) == 2, "one taken, two left where they fell", r["one"].get("paid"))
    t.ok(not any(r["got"]), "on foot, on skis and by Map travel the other two give nothing", r["got"])
    r = t.run("""const d=SD.E.worldClock.play;await __fly();const all=__s().gifts.map(g=>[g.x,g.z]),one=await __take({answer:'no'});return{all,one,c:__coins(),seed:__s().fly.seed}""")
    t.reload()
    a = t.run("""const s=__s();const c=__coins();for(const g of %s){SD.Town.test.place(g[0],g[1]);await __pause(1.5)}return{same:s.fly&&s.fly.seed===%d,took:s.took,gifts:s.gifts.length,got:__coins()-c,c}""" % (json.dumps(r["all"]), r["seed"]))
    t.ok(a["same"] and a["took"] and a["c"] == r["c"] and not a["got"] and not a["gifts"], "nor after a reload in the middle of the fly-by", json.dumps(a))
    r = t.run("await __fly();return{seed:__s().fly.seed,g:__s().gifts.map(g=>[g.x,g.z])}")
    t.reload()
    a = t.run("await __pause(1);const s=__s();return{seed:s.fly&&s.fly.seed,g:s.gifts.map(g=>[g.x,g.z])}")
    t.ok(a == r, "a reload before taking one keeps the same three presents", json.dumps([r, a]) if a != r else "")
    r = t.run("const x=await __take({answer:'right'});return x"); t.ok(r.get("paid") == 25, "and one of them can still be taken", r.get("paid"))
    r = t.run("""await __exit();await __enter();await __fly();const w=await __take({answer:'home'}),c=__coins();
      await __until(()=>SD.App.mode==='title'&&!document.getElementById('fade').classList.contains('on'),30);const open=document.getElementById('qCard').classList.contains('open');await __enter();await __pause(3);
      return{open,kept:__coins()===c,paused:SD.E.paused,gifts:__s().gifts.length}""")
    t.ok(r == {"open": False, "kept": True, "paused": False, "gifts": 0}, "Home on the bonus card leaves cleanly and the 5 stay", json.dumps(r))


def timing(t):
    t.open("How often he comes: 20 minutes, taking every present", save())
    r = t.run("""const paid=[];let n=0;while(SD.E.worldClock.play<1200){await __until(()=>__landed()||SD.E.worldClock.play>=1200,1300);if(__landed())paid.push((await __take({answer:n++%2?'wrong':'right'})).paid)}
      return{log:__log,paid,coins:__coins(),play:SD.E.worldClock.play}""")
    at = [v["at"] for v in r["log"]]
    t.ok(1 <= len(at) <= 2, "1 or 2 visits in 20 minutes", ", ".join(f"{a / 60:.1f} min" for a in at))
    t.ok(bool(at) and 180 <= at[0] <= 375, "the first comes 3 to 6 minutes in")
    t.ok(all(p in (5, 25) for p in r["paid"]) and r["coins"] == 100 + sum(r["paid"]), "the wallet moved by exactly 5 or 25 each time", r["paid"])

    t.open("Leaving, reloading and playing do not hurry him", save())
    due = t.run("await __pause(20);return __s().due")
    t.run("for(let i=0;i<10;i++){await __exit();await __enter();await __pause(1)}return 0")
    s = t.run("return[__s().due,__log.length,SD.E.worldClock.play]")
    t.ok(s[0] == due and s[1] == 0, "ten quick exits: the same time, no visit", f"due {due:.0f} s, now {s[2]:.0f} s")
    for _ in range(5): t.reload()
    s = t.run("return[__s().due,__s().fly,SD.E.worldClock.play]")
    t.ok(abs(s[0] - due) < 0.01 and not s[1], "five reloads: the same time, no visit", f"now {s[2]:.0f} s")
    t.run("await __until(()=>__log.length,400);return 0")
    r = t.run("""const first=__log[0].at,next=__s().due;for(const g of ['snowball','fishing','sled']){await __game(g,20);await __pause(3)}
      for(let i=0;i<3;i++){await __exit();await __enter()}return{first,next,now:__s().due,log:__log.length}""")
    t.ok(r["now"] == r["next"] and r["log"] == 1 and r["next"] - r["first"] >= 600, "after a visit, three games and three exits: no extra visit, the gap is as planned", f"gap {(r['next'] - r['first']) / 60:.1f} min")
    r = t.run("""window.__due=__s().due;SD.App.startGame('snowman');const DUE=__due;await __until(()=>SD.Games.running(),40);await __until(()=>SD.E.worldClock.santa.t>DUE+30,1500);
      const inGame=__log.length;SD.Games.quit();await __until(()=>SD.App.mode==='hub'&&SD.Town.test.state(),40);const back=SD.E.worldClock.play;await __until(()=>__log.length>inGame,120);
      return{inGame,wait:__log[__log.length-1].at-back}""")
    t.ok(r["inGame"] == 1 and 19 <= r["wait"] <= 46, "due during a game: he flies 20 to 40 s after the child is back outside", f"{r['wait']:.0f} s after the town opened, fade included")

    t.open("An hour with games between, on the 3 minute Brain Boost timer", save(roamLimit=180))
    for end in (1200, 2400, 3600): r = t.run("""let i=0;const END=%d,games=['snowball','fishing','sled','cocoa','snowman'];while(SD.E.worldClock.play<END){
       await __until(()=>!document.getElementById('roamModal').hidden||SD.E.worldClock.play>=END,400);if(SD.E.worldClock.play>=END)break;
       const b=document.querySelector('#roamGames button');b.click();await __until(()=>SD.Games.running(),40);await __pause(100+i++%3*60);
       // a finished round, as far as the timer knows: leaving early would only open the Brain Boost again
       SD.Games.quit();await __until(()=>SD.App.mode==='hub',40);SD.App.resetRoam();await __until(()=>!document.getElementById('roamModal').hidden,10);document.getElementById('roamModal').hidden=true;SD.E.paused=false;SD.App.resetRoam()}
      return{log:__log,boosts:__boosts,door:__doorMost,rec:__s()&&__s().n}""".replace("%d", str(end)))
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
    r = t.run("""const all=()=>{const o=[],L=SD.Kid.LOOK,P=SD.PORCH_CATALOG;[SD.Pets.LIST,SD.Kid.SUITS,SD.Rides.LIST,SD.Rides.TRAILS].concat(Object.values(SD.Kid.GEAR_SHOP),Object.values(P)).forEach(l=>l.forEach(i=>o.push([i.name,i.icon,i.blurb].join(' '))));[L.hats,L.jacketStyles,L.backpacks].forEach(l=>l.forEach(x=>o.push(x[1])));return o.filter(x=>/santa|🎅/i.test(x))};
      const off=all();SD.save.settings.santaVisits=true;const on=all().length;SD.save.settings.santaVisits=false;return{off,on}""")
    t.ok(not r["off"] and r["on"] >= 6, "no shop item or closet choice speaks of Santa; with the switch on they do again", json.dumps(r))
    # Maths only: the visit's own words are judged here. A reading question may say "gift" or "present" as an ordinary word ("They quickly painted the present.").
    t.b.ev("__set(3,SD.Q.realSkills().filter(s=>s.subject==='math'&&s.grades.includes(3)).map(s=>s.id));0")
    r = t.run("""const seen=new Set(),said=new Set(),kinds=new Set(),shown=new Set(),bad=[];const say=SD.A.say;SD.A.say=function(x){said.add(String(x));return say.apply(this,arguments)};const toast=SD.UI.toast;SD.UI.toast=function(x){if(x)said.add(String(x));return toast.apply(this,arguments)};
      const cue=SD.Access.cue;SD.Access.cue=function(a,b){said.add(a+' '+b);return cue.apply(this,arguments)};
      const sf=SD.A.sfx.santaFlyover,go=SD.A.sfx.giftOpen;let bells=0;SD.A.sfx.santaFlyover=function(){bells++;return sf.apply(this,arguments)};SD.A.sfx.giftOpen=function(){bells++;return go.apply(this,arguments)};
      const red=c=>c[0]>.4&&c[0]>c[1]*1.9&&c[0]>c[2]*1.6,green=c=>c[1]>.2&&c[1]>c[0]*1.25&&c[1]>c[2]*1.15,look=()=>{const c=SD.Town.test.santaColors();if(c.kind)kinds.add(c.kind);['flyer','parcels'].forEach(k=>(c[k]||[]).forEach(v=>{if(red(v)||green(v))bad.push([k,...v])}));return(c.flyer||[]).length+(c.parcels||[]).length};
      const read=()=>['confirm','lookUpBtn','toast','tmSpots','goalsBody'].forEach(i=>{const e=document.getElementById(i);if(e)shown.add(e.innerText+' '+[...e.querySelectorAll('[aria-label]')].map(x=>x.getAttribute('aria-label')).join(' '))});
      const i=setInterval(()=>{const s=__s();if(s&&s.sleigh)seen.add(s.sleigh);read()},50);await __until(()=>__log.length&&__landed(),500);const at=__log[0].at;let points=look();
      document.getElementById('mapBtn').click();await __pause(.3);const marks=[...document.querySelectorAll('.tm-gift')].map(b=>b.textContent);read();document.getElementById('tmClose').click();
      const a=await __take({answer:'right'});await __fly();points+=look();const b=await __take({answer:'no'});await __fly();await __take({answer:'wrong'});await __fly();await __until(()=>!__s().fly,300);await __pause(3);const door=await __take({door:true,answer:'no'});
      await __fly();look();const letter=await __take({answer:'right'});SD.UI.openGoals(SD.save.player);await __pause(.3);const goal=document.getElementById('goalsBody').innerText;document.getElementById('goalsModal').hidden=true;clearInterval(i);
      const words=[...said,...shown].filter(x=>/santa|sleigh|present|gift|ornament|christmas|holiday|🎁|🎅|🎄/i.test(x.replace(/golden holiday lawn snowglobe/gi,'')));
      return{seen:[...seen],words,said:[...said],bells,bad:bad.slice(0,4),points,kinds:[...kinds],marks,at,a,b,door,letter,label:document.getElementById('lookUpBtn').textContent,goal:/Open a supply package/.test(goal),done:SD.save.player.achievements.includes('santa_gift')}""")
    t.ok(r["seen"] == ["plane"] and not r["bells"] and "✈️" in r["label"], "no sleigh and none of his sounds: the mail plane comes")
    t.ok(not r["words"], "no Santa, sleigh, present or holiday word or picture in anything said, shown or on the Map, the goals included", json.dumps(r["words"], ensure_ascii=False)[:900] if r["words"] else "")
    t.ok(r["kinds"] == ["parcel", "letter"] and r["points"] > 500 and not r["bad"], "plain parcels, and a letter once the four are used up; no red or green on plane, parcel or parachute", f"{r['points']} points looked at {r['bad'] or ''}")
    t.ok(r["marks"] == ["📦"] * 3, "three parcels on the Map", r["marks"])
    need = ["The mail plane dropped three supply packages. Pick one!", "The mail plane has a question for you!", "A supply package is waiting by your door!"]
    t.ok(all(any(n in x for x in r["said"]) for n in need), "the lines for the plane are read aloud")
    t.ok(180 <= r["at"] <= 375 and [r[k].get("paid") for k in ("a", "b", "door", "letter")] == [25, 5, 5, 0], "at the same times, for the same coins, the same four a day", [r[k].get("paid") for k in ("a", "b", "door", "letter")])
    t.ok(r["goal"] and r["done"], "the goal speaks of a supply package, and is reached")


DUE = "const x=SD.E.worldClock.santa;x.last=-1e6;x.due=x.t;"   # a visit is due now


def midnight(t):
    late = "window.__hold=1;localStorage.testNow=new Date(2026,11,%d,23,%d).getTime();0"
    t.open("Across midnight", save())
    t.b.ev(late % (22, 50)); t.again()
    r = t.run("""const n=[];while(SD.E.worldClock.santa.p<2700){await __until(()=>__landed()||SD.E.worldClock.santa.p>=2700,2800);if(__landed()){await __take({answer:'no'});n.push([__s().day,__s().n])}}return{log:__log,n}""")
    at = [v["at"] for v in r["log"]]; gaps = [b - a for a, b in zip(at, at[1:])]
    t.ok(len(at) >= 3 and min(gaps) >= 600, "45 minutes from 23:50: never under 10 minutes apart", ", ".join(f"{g / 60:.1f}" for g in gaps) + " min")
    t.ok(r["n"][0][1] == 1 and r["n"][1][1] == 1 and r["n"][0][0] < r["n"][1][0], "the paid count starts again with the new day", r["n"])
    t.b.ev(late % (23, 58)); t.again()
    r = t.run(DUE + """const g=document.getElementById('goalsModal');g.hidden=false;const day=__s().day;x.last=-1e6;x.due=x.t;await __until(()=>new Date().getHours()===0,300);await __pause(2);const old=SD.E.worldClock.day;g.hidden=true;
      await __until(()=>__landed(),60);const s=__s();return{day,old,now:s.day,door:s.door,gifts:s.gifts.length,paid:(await __take({answer:'right'})).paid}""")
    t.ok(r["day"] == r["old"] < r["now"] and r["gifts"] == 3 and not r["door"] and r["paid"] == 25, "due when the date changes: he comes as usual, no error", json.dumps(r))

    t.open("A device clock that is moved", save())
    r = t.run("const p=[];for(let i=0;i<5;i++){await __fly();p.push((await __take({answer:'no'})).paid)}return p"); t.ok(r == [5, 5, 5, 5, 0], "four paid visits, then an ornament", r)
    day = "window.__hold=1;localStorage.testNow=new Date(2026,11,%d,10).getTime();0"
    t.b.ev(day % 23); t.again()
    r = t.run("const s=__s();await __until(()=>__s().last>s.last&&__landed(),1500);return{n:s.n,gap:__s().last-s.last}")
    t.ok(r["n"] == 0 and r["gap"] >= 600, "a day ahead: four more, but the first still keeps 10 minutes of real play from the last", f"{r['gap'] / 60:.1f} min")
    t.run("__take({answer:'no'})"); t.b.ev(day % 22); t.again()
    r = t.run("const s=__s();return[s.day,s.n]"); t.ok(r == ["2026-12-23", 1], "back again: the count of the later day stays", r)


def there(t):
    t.open("Nobody there, no visits", save())
    for end in (1200, 2400): t.run("__awake=false;await __until(()=>SD.E.worldClock.play>=%d,1300);return 0" % end)
    r = t.run("await __until(()=>SD.E.worldClock.play>=3600,1300);const n=__log.length,s=__s(),door=s.door;__awake=true;window.dispatchEvent(new Event('pointermove'));await __until(()=>__log.length,400);return{n,t:s.t,door,after:__log.length}")
    t.ok(r["n"] == 0 and not r["door"] and r["t"] < 90 and r["after"] == 1, "an hour untouched brings nothing; he comes once the child is back", json.dumps(r))

    t.open("He waits for every window", save())
    ids = ["settings", "accessModal", "roamModal", "townMap", "confirm", "mathBoard", "goalsModal", "remediationModal", "results", "create", "gsPicker", "audioMixer", "emoteWheel", "rideWheel"]
    r = t.run("""const out={},$=i=>document.getElementById(i),up=()=>SD.E.worldClock.santa.fly;await __pause(8);SD.E.worldClock.flurries=99;   // no snow flurry of its own in here: he waits for those, too (below)
     
      const one=async(name,open,shut)=>{const x=SD.E.worldClock.santa;x.fly=null;x.door=0;await __pause(.3);open();await __pause(.2);x.last=-1e6;x.due=x.t;await __pause(25);const early=!!up();await shut();out[name]=[early,await __until(up,20)]};
      for(const id of %s)await one(id,()=>{$(id).hidden=false},()=>{$(id).hidden=true});
      await one('yard editor',()=>SD.UI.openYardSpot('lawnLeft','Left Front Lawn',()=>{}),()=>{$('yardSpotModal').hidden=true});
      await one('PIN pad',()=>{SD.UI.askPin()},()=>$('pinCancel').click());
      await one('question card',()=>{SD.Q.round({count:1})},()=>SD.Q.cancel());
      return out""" % json.dumps(ids))
    t.ok(all(v == [False, True] for v in r.values()), f"{len(r)} windows and panels: no visit while open, one soon after", [k for k, v in r.items() if v != [False, True]] or "")
    r = t.run("const x=SD.E.worldClock.santa;x.fly=null;x.door=0;SD.App.enterLodge();await __until(()=>SD.App.mode==='lodge'&&!document.getElementById('fade').classList.contains('on'),40);x.last=-1e6;x.due=x.t;await __pause(90);const inside=!!x.fly||!!x.door;document.getElementById('homeBtn').click();await __until(()=>SD.App.mode==='hub'&&__s(),40);const p=x.p;await __until(()=>x.fly,90);return{inside,wait:x.fly&&x.fly.at-p}")
    t.ok(not r["inside"] and 19 <= r["wait"] <= 46, "due inside the lodge: he waits, and comes 20 to 40 s after the child is outside", f"{r['wait']:.0f} s")
    r = t.run("""const x=SD.E.worldClock.santa,sq=()=>SD.Town.test.state().squall;await __until(()=>!x.fly,300);x.door=0;await __pause(1);SD.Town.test.squall();await __pause(1);x.last=-1e6;x.due=x.t;
      let during=false;await __until(()=>{if(sq()&&x.fly)during=true;return !sq()},90);const p=x.p;await __until(()=>x.fly,30);return{during,after:x.fly?x.fly.at-p:null}""")
    t.ok(not r["during"] and r["after"] is not None, "due in a snow flurry: he waits until it is over, then comes", json.dumps(r))


def keyboard(t):
    t.open("The offer by keyboard, and what is said", save())
    r = t.run("""const said=[],say=SD.A.say;SD.A.say=function(x){said.push(String(x));return say.apply(this,arguments)};document.getElementById('mapBtn').focus();await __fly();await __pause(4);
      const g=__s().gifts[0];SD.Town.test.place(g.x,g.z);await __until(()=>__s().asking==='offer',20);document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));const early=__s().asking;await __pause(1);return{said,early,on:document.activeElement.id}""")
    t.ok(any("Pick one!" in x and "three presents" in x for x in r["said"]), "read aloud: three presents, pick one", r["said"])
    t.ok(r["on"] == "cfYes" and r["early"] == "offer", "Yes has the focus, and a key from walking does not answer")
    at = []
    for _ in range(3): t.b.key("Tab"); at.append(t.b.ev("document.activeElement.id"))
    t.ok(at == ["cfNo", "cfYes", "cfNo"], "Tab stays on the two buttons", at)
    t.b.key("Enter"); r = t.run("await __until(()=>!__s().asking,20);return[document.activeElement.id,__coins()]")
    t.ok(r == ["mapBtn", 105], "Enter on No thanks closes it; the focus is back where it was", r)


def joining(t):
    t.open("Joining a street's fly-by that has begun", save())
    r = t.run("""const p=__s().p,ok=SD.Town.flyby({seed:777,ago:100});await __pause(1.5);const a=__s(),down=__landed();await __until(()=>!__s().fly,200);const end=__s().p-p;
      const over=SD.Town.flyby({seed:778,ago:200}),none=__s().fly;SD.Town.flyby({seed:779,ago:6});await __pause(1);const b=__s();return{p,ok,at:a.fly.at,down,sleigh:a.sleigh,end,over,none,b:[b.sleigh,b.gifts.filter(g=>g.key!=='door').length]}""")
    t.ok(r["p"] < 60 and r["ok"] and abs(r["at"] - (r["p"] - 100)) < 1 and r["down"] and not r["sleigh"], "100 s late, after only %.0f s of play: the presents lie there, the sleigh is gone" % r["p"], f"began at {r['at']:.0f}")
    t.ok(78 <= r["end"] <= 83, "and they go when everyone's go", f"{r['end']:.0f} s later")
    t.ok(r["over"] is False and not r["none"], "one that is over is skipped")
    t.ok(r["b"] == ["santa", 3], "6 s late: the sleigh is in the air", r["b"])


def blind(t):
    seed = save(); seed["players"][0]["access"] = {"blind": True}
    t.open("The listening menu", seed)
    r = t.run("""const $=i=>document.getElementById(i),btn=()=>[...document.querySelectorAll('#ahubGrid button')].find(b=>/Open your present/.test(b.textContent)),said=[],say=SD.A.say;SD.A.say=function(x){said.push(String(x));return say.apply(this,arguments)};
      const out={menu:!$('audioHub').hidden,before:!!btn()};await __until(btn,500);out.at=__s().last;out.fly=!!__s().fly;out.told=said.some(x=>/present is waiting/i.test(x));const pay=async(yes)=>{const c=__coins();btn().click();
       await __until(()=>__s().asking==='offer',20);await __pause(1);const f=document.activeElement.id;$(yes?'cfYes':'cfNo').click();
       if(yes){await __until(()=>$('qCard').classList.contains('open'),10);await __pause(1.5);const b=[...document.querySelectorAll('#qAnswers .ans')];document.querySelector('#qAnswers .ans').dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));out.space=$('audioHub').hidden;(__q().answers.find(a=>a.correct)).el.click()}
       await __until(()=>!$('audioHub').hidden,40);return[f,__coins()-c,!!btn()]};
      out.a=await pay(true);out.offer=said.some(x=>/question for you.*Say yes/i.test(x));await __until(btn,1000);out.gap=__s().last-out.at;out.b=await pay(false);out.rec=__rec.map(x=>x.place);return out""")
    t.ok(r["menu"] and not r["before"] and 180 <= r["at"] <= 410 and not r["fly"] and r["told"], "a present comes to the menu at Santa's times, and is announced", f"{r['at'] / 60:.1f} min")
    t.ok(r["a"] == ["cfYes", 25, False] and r["offer"] and r["space"] and r["rec"] == ["santa"], "opened from the menu: 5 and the spoken question, 25 in all, then the menu again", json.dumps(r["a"]))
    t.ok(r["gap"] >= 600 and r["b"] == ["cfYes", 5, False], "the next one keeps the 10 minutes; No thanks keeps the 5", f"{r['gap'] / 60:.1f} min")


def tabs(t):
    t.open("Four tabs, one payment", save())
    b = t.b
    # a tab that is not being tested stands still: on the fast clock hours would pass in it
    def at(w, js): b.call("POST", "/window", {"handle": w}); b.ev("window.__turbo=true;0"); return t.run(js.replace("return", "window.__turbo=false;return"))
    t.run("await __fly({seed:4242});SD.save.saveClock();SD.save.flush();window.__turbo=false;return 0")
    wins = [b.call("GET", "/window")]
    for _ in range(3):
        w = b.call("POST", "/window/new", {"type": "tab"})["handle"]; b.call("POST", "/window", {"handle": w}); b.call("POST", "/url", {"url": b.url}); wins.append(w); t.boot(); b.ev("window.__turbo=false;0")
    seen = [at(w, "await __until(()=>__landed()||!__s().fly,40);return __s().gifts.length") for w in wins]
    # tab after tab puts its child on a present and answers right
    go = "const g=__s().gifts.find(g=>g.key!=='door');if(g)SD.Town.test.place(g.x,g.z);await __until(()=>__s().asking==='offer',6);const o=__s().asking;if(o){await __pause(1);document.getElementById('cfYes').click();await __until(()=>document.getElementById('qCard').classList.contains('open'),10);await __pause(1.5);__q().answers.find(a=>a.correct).el.click();await __until(()=>!__s().asking,20)}return o"
    offers = [at(wins[0], go)]
    others = [at(w, "await __until(()=>!__s().gifts.length,5);return[__s().gifts.length,__s().took,__coins()]") for w in wins[1:]]
    t.ok(others == [[0, True, 125]] * 3, "taken in one tab, the presents fade in the others, which show the same coins", others)
    offers += [at(w, go) for w in wins[1:]]
    time.sleep(3)
    end = b.ev("(()=>{SD.save.flush();const p=JSON.parse(localStorage.getItem('snowDay.v1')).players[0];return{coins:p.coins,n:p.clock.santa.n,took:p.clock.santa.took,door:p.clock.santa.door,asked:p.pendingSync.filter(x=>x.place==='santa').length}})()")
    t.ok(seen == [3, 3, 3, 3], "all four tabs showed the same fly-by", seen)
    t.ok(end == {"coins": 125, "n": 1, "took": 4242, "door": 0, "asked": 1} and sum(o == "offer" for o in offers) == 1, "one payment and one bonus question in all", json.dumps([end, offers]))
    # a tab that dies in the very moment a present is taken
    b.call("POST", "/window", {"handle": wins[1]})
    b.ev("window.__turbo=true;0"); t.run("await __fly({seed:4343});window.__turbo=false;return 0")
    disk = "(()=>{const p=JSON.parse(localStorage.getItem('snowDay.v1')).players[0];return[p.coins,p.clock.santa.n,p.clock.santa.took]})()"
    took = b.ev("new Promise(r=>{const g=__s().gifts.find(g=>g.key!=='door');SD.Town.test.place(g.x,g.z);const f=()=>__s().asking?r(%s):requestAnimationFrame(f);f()})" % disk)
    try: b.cdp("Page.crash")
    except Exception: pass   # the tab cannot answer any more
    b.call("POST", "/window", {"handle": wins[0]}); time.sleep(1); after = b.ev(disk)
    t.ok(took == after == [130, 2, 4343], "a tab that crashes right after taking a present: the 5 coins are stored, and the count with them", [took, after])
    wins = [w for w in b.call("GET", "/window/handles") if w != wins[1]]; wins.sort(key=lambda w: w != b.call("GET", "/window"))
    for w in wins[1:]: b.call("POST", "/window", {"handle": w}); b.call("DELETE", "/window")
    b.call("POST", "/window", {"handle": wins[0]})


def smooth(t, again=True):
    """Real clock, CPU slowed 4 times: a visit that is due must not stop the picture while its plan is made."""
    print("\nNo hitch while the drop spots are worked out (CPU slowed 4 times)", flush=True); t.title = "smooth"
    t.close(); t.b = b = shot.Browser({"w": 1366, "h": 600, "seed": save()})
    if not b.wait_for("window.SD&&SD.App&&document.querySelector('#playerGrid button')", 60): sys.exit("FAIL: no title")
    b.ev("window.SD_TOWN_TEST={noIntro:true};document.querySelector('#playerGrid button').click();0")
    if not b.wait_for("SD.App.mode==='hub'&&SD.Town.test.santaState()&&!document.getElementById('fade').classList.contains('on')", 60): sys.exit("FAIL: no town")
    time.sleep(3); b.cdp("Emulation.setCPUThrottlingRate", {"rate": 4}); time.sleep(1)
    b.ev("""window.__smooth=null;new Promise(done=>{const S=()=>SD.Town.test.santaState(),f=[],quiet=[],t0=performance.now();let last=t0,due=false,after=0,begun=0;const wait=setInterval(()=>window.dispatchEvent(new Event('pointermove')),2000);
      const steps=[];SD.Town.test.onPlanStep=ms=>steps.push(ms);
      const tick=()=>{const w=performance.now(),d=w-last;last=w;if(!due){quiet.push(d);if(w-t0>4000){due=true;const x=SD.E.worldClock.santa;x.last=-1e6;x.due=x.t+.01}}else if(!S().fly)f.push(d);else{begun=Math.max(begun,d);if(++after>40)return end()}
       if(w-t0>150000)return end();requestAnimationFrame(tick)};
      const end=()=>{clearInterval(wait);const m=a=>a.slice().sort((x,y)=>x-y);done({came:!!S().fly,frames:f.length,begun,max:Math.max(...f),usual:Math.max(...quiet),calm:m(quiet)[quiet.length>>1],median:m(f)[f.length>>1],step:m(steps)[Math.floor(steps.length*.95)],steps:steps.length})};requestAnimationFrame(tick)}).then(v=>{window.__smooth=v});0""")
    b.wait_for("window.__smooth", 170); r = b.ev("window.__smooth")   # drawing by software, 5 frames a second, takes a minute
    if not r: sys.exit("FAIL: the picture stood still for 170 s")
    drawn = r["calm"] < 60   # without a graphics card every frame takes that long anyway: then only the planning itself is judged
    slack = max(1, r["calm"] / 18)   # other programs on the computer slow every frame; the limits are for a quiet one (about 17 ms a frame)
    good = r["step"] <= 12 * slack and (not drawn or (r["max"] <= max(85 * slack, r["usual"] * 1.5) and r["begun"] <= 110 * slack))
    if not good and again: print("  --    once more: " + json.dumps(r), flush=True); smooth(t, False); return   # another program may have had the computer
    t.ok(r["came"] and r["steps"] > 3, "the plan was made in pieces while he was due", f"{r['steps']} pieces")
    t.ok(good, "and no piece held the picture up", f"95 of 100 pieces under {r['step']:.1f} ms; longest frame {r['max']:.0f} ms (limits x{slack:.1f}), without planning {r['usual']:.0f} ms, median {r['median']:.0f} ms, as he sets off {r['begun']:.0f} ms")


def flight(t, name, sky):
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
    cost = "(async()=>{const c=[];for(const on of [true,false]){SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.count===4)o.layers.set(on?0:5)});await new Promise(r=>setTimeout(r,300));c.push([SD.Town.stats().calls,SD.Town.stats().triangles])}return c})()"
    print("    calls, triangles with the presents and without:", b.ev(cost))
    b.ev("SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.count===4)o.layers.set(0)});0")
    b.ev("document.getElementById('mapBtn').click();0"); time.sleep(1.2); b.shot(f"{name}-4-map.png")
    b.ev("document.getElementById('tmClose').click();SD.Town.test.cameraLook([60,75,75],[0,0,0]);0"); time.sleep(1.5); b.shot(f"{name}-5-three.png")
    b.ev(f"SD.Town.test.resetCamera();SD.Town.test.walkTo([{near['x']},{near['z']}]);0")
    b.wait_for("__s().asking", 30); time.sleep(0.5); b.shot(f"{name}-6-pick.png")
    b.wait_for("__s().asking==='offer'", 20); time.sleep(1); b.shot(f"{name}-7-offer.png")
    b.ev("document.getElementById('cfYes').click();0"); b.wait_for("document.getElementById('qCard').classList.contains('open')", 20); time.sleep(1.5); b.shot(f"{name}-8-bonus.png")


def pictures(t):
    """The review pictures, on the real clock with everything drawn."""
    for name, sky in (("day", 0.25), ("twilight", 0.75)):
        t.open(f"Pictures, {name}", save(quality="auto")); flight(t, name, sky)
    t.open("Pictures, mail plane and door", save(quality="auto", santaVisits=False)); flight(t, "plane", 0.4)
    b = t.b; t.reload(); t.run("await __fly();await __until(()=>!__s().fly,300);return 0"); b.ev("window.__draw=1;window.__turbo=false;SD.Town.test.place(0,-36,Math.PI);0"); time.sleep(3); b.shot("plane-door.png")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=shot.ROOT); ap.add_argument("--shots", action="store_true"); ap.add_argument("--only", default="")
    a = ap.parse_args(); shot.ROOT = os.path.abspath(a.root)
    t = Test()
    parts = {"where": where, "pay": pay, "on": lands_on, "yard": full_yard, "one": one_each, "timing": timing, "door": door, "switches": switches,
             "midnight": midnight, "there": there, "keyboard": keyboard, "joining": joining, "blind": blind, "tabs": tabs, "smooth": smooth}
    if a.shots: parts["pictures"] = pictures
    try:
        for name, f in parts.items():
            if not a.only or name in a.only.split(","): f(t)
    finally: t.close()
    print(f"\nslowest single step {t.slowest[0]:.0f} s: {t.slowest[1]}")
    print("\n" + ("PASS" if not t.fails else "FAIL"))
    for f in t.fails: print("  -", f)
    sys.exit(1 if t.fails else 0)


if __name__ == "__main__":
    main()
