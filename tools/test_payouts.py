#!/usr/bin/env python3
"""Proves what every game round really pays: plays the real games with a virtual clock and a bot, and compares the wallet
with the rule worked out again below. The rates come from the game (SD.Games.REWARDS); tests/payouts.test.mjs pins them.
Needs what tools/shot.py needs (headless Chrome). About 4 minutes (2 with a graphics card).

Usage:  python3 tools/test_payouts.py [--before COMMIT] [--only play,extra,bots] [--games sled,cocoa]
--before COMMIT also plays an older commit with the same bot and prints coins per game, old against new
(a2f7a74 = the last one before G-01; about 5 minutes, two browsers). Exit code 0 = pass, 1 = fail.

  play   every game at grades 1, 3 and 5: nothing right with endless pickups, all right with endless pickups, a mix
         with the pickups the bot really gets (and coins arriving from elsewhere mid-game), and leaving halfway
  extra  every skill off, rushed taps, second tries, star farming on the rink, the daily jingle, audio (blind) rounds
  bots   every game at grades 1, 3 and 5: a child who does nothing earns 0, and guessing as fast as the honest-try rule
         will allow, or just slowly enough for the finish bonus, never earns more a minute than careful play
  pace   (with --before) a typical child, a perfect one and one who gets nothing right, old code and new

The clock is tools/playbot.py's. The bot is its own: this test needs a child who gives a fixed row of right and wrong
answers, takes time to think, chases pickups and can leave halfway.
"""
import argparse, itertools, json, math, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: PINNED = json.load(fh)["games"]
MOST = {g: v["most"] for g, v in PINNED.items()}
ANSWERS = {g: v["answers"] for g, v in PINNED.items()}
SLOPE = {1: "bunny", 3: "pine", 5: "peak"}
GAMES = ["sled", "skating", "delivery", "fishing", "snowball", "cocoa", "bakery", "snowman", "studio"]
GRADES = [1, 3, 5]
KEPT = "You keep the coins you’ve already earned."
LUCK = {}    # grade -> in the game's world / on the card -> chance that a guess is right
RATES = {}   # SD.Games.REWARDS, read from the page

def finish_of(g, slope="bunny"):
    f = RATES["games"][g]["finish"]
    return f[slope] if isinstance(f, dict) else f
def jingle(): return RATES["games"]["studio"]["daily"]["jingle"]["pay"]

def pickup_coins(g, got):
    n = 0
    for kind, p in RATES["games"][g]["pickups"].items():
        lots = got.get(kind, 0) / p["per"]
        n += p["pay"] * (math.ceil(lots) if p.get("up") else math.floor(lots))
    return n

def least_secs(g, right, total):
    t = RATES["games"][g]; per = t.get("minSecsPer", {})
    return t.get("minSecs", 0) + per.get("asked", 0) * total + per.get("right", 0) * right

def tapped(g, seq):
    """What a round of quick taps has paid when it is left or was too short to count: seq = 1 or 0 for each answer."""
    if "quickSecs" not in RATES["games"][g]: return RATES["first"] * sum(seq)
    paid = right = 0
    for i, ok in enumerate(seq):
        right += ok
        if ok and right >= (i + 1) * RATES["quickRight"]: paid = right
    return RATES["first"] * paid

def rule(g, right, tried, pickups, slope="bunny", total=None, secs=1e9, audio=False):
    total = total or RATES['games'][g]['questions']
    pay = RATES["first"] * right
    if not audio and secs < least_secs(g, right, total) and right < total * RATES["quickRight"]: return pay
    if tried and tried >= total * RATES["finishShare"]:
        f = finish_of(g, slope)
        pay += math.floor((min(f, RATES["audioFinish"]) if audio else f) * min(1, tried / total) + 0.5)
    return pay + min(pickup_coins(g, pickups), RATES["games"][g]["pickupCap"], right)

def stars_of(right, total, grade):
    p = right / total if total else 0
    if grade <= 2: return 3 if p >= .75 else 2 if p >= .5 else 1
    return 5 if p >= .92 else 4 if p >= .75 else 3 if p >= .6 else 2 if p >= .33 else 1

# ---- small openings in the served game files, for the bot only (the files on disk are not touched)
PATCH = {
    "js/games/sled.js": [("      const report = (extra) => { if (HOOK)", "      window.__chase={fl,get SZ(){return SZ},set tx(v){tx=v},get rs(){return rs},get phase(){return phase}};\n      const report = (extra) => { if (HOOK)")],
    "js/games/delivery.js": [("      function syncInstanced() {", "      window.__chase={fl:parcelsPool,get SZ(){return PZ},set tx(v){tx=v},get rs(){return rs},get phase(){return phase}};\n      function syncInstanced() {")],
    "js/games/skating.js": [("      function reportTestState() {", "      window.__skate=()=>({x:kx,z:kz,v:Math.hypot(vx,vz),put(x,z){kx=prevKx=x;kz=prevKz=z;vx=vz=0;hasTarget=false}});\n      function reportTestState() {")],
    "js/games/snowball.js": [("autoT = U.rand(0.55, 1.0); autoAim();", "autoT = U.rand(0.55, 1.0) * 1.4; autoAim();"), ("aim.y += U.rand(-0.3, 0.3);", "aim.y += U.rand(-0.3, 0.3) * 2;")],
    "js/games/cocoa.js": [("wait(0.25).then(() => { if (cur && cur.waiting) HOOK.answer", "wait(HOOK.th).then(() => { if (cur && cur.waiting) HOOK.answer")],
    "js/games/bakery.js": [("        wait(0.25).then(() => {\n          if (!ctx.alive || phase !== \"decorate\")", "        wait(HOOK.deco).then(() => {\n          if (!ctx.alive || phase !== \"decorate\")")],
    "js/games/fishing.js": [("        TEST.where = (which) => {", "        TEST.reel = reel; TEST.pick = (w) => { const o = w === \"gold\" ? gold : pool.find((f) => f.ans && f.mode !== \"off\" && f.mode !== \"away\" && !!f.ans.correct === !!w); if (o) pick(o); };\n        TEST.where = (which) => {"), ("!TEST && ", "")],
    "js/games/studio.js": [("      await ctx.wait(0.6);\n      if (ctx.alive) saveAndFinish(false);", "      if (HOOK.untouched) loadPattern(saved) || clearGrid();\n      await ctx.wait(HOOK.compose);\n      if (ctx.alive) saveAndFinish(false);")],
    "js/games/snowman.js": [("grow: (r) => {", "stack: (r) => { if (!cur || cur.busy) return; cur.r = r; cur.mesh.scale.setScalar(r); cur.holder.position.y = r * 0.95; tryStack(); }, endRoll, req: () => theme.req, nballs: () => balls.length, got: () => ({ allPicks: +(document.querySelector('.sm-picks .n').textContent === '0'), theme: +isThemeMatched() }), grow: (r) => {")],
}
MISSED = []

class Handler(shot.Handler):
    def do_GET(self):
        p = self.path.split("?")[0].lstrip("/")
        if p not in PATCH: return super().do_GET()
        with open(os.path.join(shot.ROOT, p), encoding="utf-8") as fh: s = fh.read()
        for a, b in PATCH[p]:
            if a not in s: MISSED.append(f"{p}: {a.strip()[:50]}")
            s = s.replace(a, b)
        b = s.encode()
        self.send_response(200); self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

BOT = r"""(function(){
 const $=(i)=>document.getElementById(i),HK={sled:'SD_SLED_TEST',delivery:'SD_DELIVERY_TEST',skating:'SD_SKATE_TEST',snowball:'SD_SNOW_TEST',cocoa:'SD_COCOA_TEST',bakery:'SD_BAKERY_TEST',studio:'SD_STUDIO_TEST',fishing:'SD_FISH_TEST',snowman:'SD_SNOWMAN_TEST'};
 let o=null,g='',rec=0,ok=0,ctx=null,q=null,qAt=0,tapped=0,s={},res=null,counts={},fed=false,confirmText='',endT=0;
 const now=()=>__vt(),want=()=>o.seq[rec%o.seq.length]===1;
 window.__setup=function(){
  const n=SD.Q.next;SD.Q.next=function(){const x=n.apply(this,arguments);q=x;qAt=now();return x};
  const r=SD.Q.record;SD.Q.record=function(x,right){rec++;if(right)ok++;return r.apply(this,arguments)};
  const sr=SD.UI.showResults;SD.UI.showResults=function(x){res={coins:x.coins,stars:x.stars,max:x.maxStars,lines:x.lines};endT=now();return sr.apply(this,arguments)};
  SD.Games.list().forEach(d=>{const e=d.enter;d.enter=function(c){ctx=c;
   if(o&&o.rushed){const R=c.Q.record;c.Q.record=(x,f,m)=>R(x,f,m,{rushed:true})}if(o&&o.retry){const A=c.ask;c.ask=(x)=>A(Object.assign({},x,{retry:true}))}
   return e.apply(this,arguments)}});
  SD.E.renderer.render=function(){}};
 /* what the bot picked up, read from the games' own screens and counters, not from the payout code */
 function count(){const h=window[HK[g]],t=h&&h.state||{};
  if(g==='sled')counts={flake:t.flakes};if(g==='delivery')counts={parcel:t.parcels};if(g==='skating')counts={star:t.stars};
  if(g==='snowball')counts={hit:t.hits,decoy:t.targetsHit};if(g==='cocoa')counts={vip:t.vipServed,perfect:+(t.right===8)};
  if(g==='bakery')counts={cookie:t.boxedCount};if(g==='snowman'&&h&&h.phase==='decorate'&&document.querySelector('.sm-picks .n'))counts=h.got();
  // the results card is the last word: the state object can be a moment old when the game ends
  if(res){const l=res.lines.join('|'),n=(x)=>{const m=x.exec(l);return m?+m[1]:0};
   if(g==='sled')counts={flake:n(/Snowflakes caught: (\d+)/)};if(g==='delivery')counts={parcel:n(/parcels grabbed: (\d+)/)};if(g==='skating')counts={star:n(/Ice Stars collected: (\d+)/)};
   if(g==='snowball')counts={hit:n(/(?:Hits: |ribbon: )(\d+)/),decoy:n(/(\d+) bonus target/)}}
  if(g==='fishing'&&res){const l=res.lines.join('|');counts={trout:+/Golden Trout/.test(l),treasure:+/Sunken Treasure/.test(l)}}}
 function chase(){const c=window.__chase;if(!c||c.phase!=='run'||c.rs==='gates'||c.rs==='deliver')return;let b=null;
  c.fl.forEach(f=>{if(!f.on){f._c=undefined;return}if(f._c===undefined)f._c=(s.fi=(s.fi||0)+1)%2===0||o.chase>1;if(!f._c||f.z>c.SZ-.5||f.z<c.SZ-45||(c.rs==='ask'&&f.z<c.SZ-20))return;if(!b||f.z>b.z)b=f});if(b)c.tx=b.x}
 /* skate to a star only from a standstill (so the way there is straight) and when that way (and 2 units of coasting on) stays clear of every gate */
 function toStar(t){const h=SD_SKATE_TEST;if(!h.api||t-(s.st||0)<(o.farm?1.5:4)||!window.__skate)return;const p=window.__skate();if(p.v>.5)return;s.st=t;const G=h.api.gates();
  const clear=(x,z)=>G.every(k=>{const dx=x-p.x,dz=z-p.z,L=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1+2/Math.sqrt(L),((k.x-p.x)*dx+(k.z-p.z)*dz)/L));return Math.hypot(p.x+u*dx-k.x,p.z+u*dz-k.z)>2.6});
  const v=h.api.stars().find(k=>clear(k.x,k.z));if(v){h.api.skateTo(v.x,v.z);return}
  if(o.farm)for(let i=0;i<40;i++){const a=Math.random()*6.283,r=Math.random()*11,x=Math.cos(a)*r,z=Math.sin(a)*r;if(clear(x,z)){h.api.skateTo(x,z);return}}}
 /* the bot's answer must be the one it was told to give: start each approach right in front of that gate, so no other gate is in the way */
 function lineUp(w){const k=SD_SKATE_TEST.api.gates().find(x=>x.correct===w);if(k){const L=Math.hypot(k.x,k.z)||1,f=Math.max(0,1-3.5/L);window.__skate().put(k.x*f,k.z*f)}}
 window.__tick=function(){
  if(!o||!window.SD||!SD.Games)return;const t=now();
  if(SD.save.player)SD.save.player.pendingRemediation=null;                    // the refresher lesson is not under test
  if(SD.Whiteboard.isOpen()){if(!s.wb)s.wb=t;else if(t-s.wb>4){SD.Whiteboard.close();s.wb=0}return}
  s.wb=0;count();
  if(!$('results').hidden){if(!s.res)s.res=t;else if(t-s.res>4){s.res=0;$('resGo').click()}return}
  if(!SD.Games.current())return;
  if(o.idle){if(t-s.t0>o.idle)SD.Games.quit();return}
  if(rec>=1&&!fed){fed=true;
   if(o.feed&&ctx&&ctx.pickup)Object.keys(SD.Games.REWARDS.games[g].pickups).forEach(k=>ctx.pickup(k,1000));
   if(o.gift)SD.save.addCoins(o.gift)}
  if(o.quitAt&&rec>=o.quitAt){if(!s.home){s.home=1;$('homeBtn').click()}else if(!$('confirm').hidden){confirmText=$('cfText').textContent;$('cfYes').click()}return}
  if(o.farm&&t-s.t0>o.farm){SD.Games.quit();return}
  const w=want();['sled','delivery'].forEach(k=>{if(window[HK[k]])window[HK[k]].steer=w?'right':'wrong'});if(window[HK.cocoa])SD_COCOA_TEST.auto=w?true:'wrong';
  // fast = as fast as the honest-try rule (QUX-05) lets an answer count
  const think=o.fast&&q?Math.max(.8,.12*String(q.title).split(/\s+/).length):o.think;
  const c=$('qCard');
  if(c.classList.contains('open')){const nb=$('qNext');
   if(!nb.hidden){if(!s.nb)s.nb=t;else if(t-s.nb>o.read){s.nb=0;nb.click()}}
   else if(o.retry&&s.q===q){if(t-qAt>think+2){const a=q.answers.find(x=>x.correct);
     const b=o.retry>1&&s.again!==q&&q.answers.find(x=>!x.correct&&!x.el.disabled);
     if(b){s.again=q;b.el.click()}else if(!a.el.disabled){if(s.again!==q)s.second=(s.second||0)+1;a.el.click()}}}
   else if(q&&q.answers[0]&&q.answers[0].el&&s.q!==q&&t-qAt>think){s.q=q;s.nb=0;(q.answers.find(a=>!!a.correct===w)||q.answers[0]).el.click()}
   return}
  if((g==='sled'||g==='delivery')&&o.chase)chase();
  if(g==='skating'&&SD_SKATE_TEST.api){const h=SD_SKATE_TEST;if(!o.farm&&t-qAt>think){if(s.lined!==q){s.lined=q;if(!o.fast)lineUp(w)}h.steer=w?'right':'wrong'}else{h.steer=null;if(o.chase)toStar(t)}}
  if(g==='fishing'){const h=SD_FISH_TEST,p=h.state&&h.state.phase;if(p==='choose'&&t-qAt>think)h.pick(w);if(p==='bite'){if(!s.b)s.b=t;else if(t-s.b>.6){h.reel();s.b=0}}else s.b=0;
   if(p==='gold'){if(!s.g)s.g=t;else if(t-s.g>1.2)h.pick('gold')}else s.g=0}
  if(g==='snowman'){const h=SD_SNOWMAN_TEST;
   if(h.phase==='roll'){if(!s.roll)s.roll=t+o.roll;if(t>s.roll){if(h.nballs()>=(o.fast?2:3))h.endRoll();else h.stack([.95,.75,.6][h.nballs()]);s.roll=t+o.roll}}
   if(h.phase==='decorate'&&document.querySelector('.sm-picks .n')){if(!s.d)s.d=t+(o.fast?.3:2);else if(t>s.d){s.d=t+(o.fast?.3:3);const left=+document.querySelector('.sm-picks .n').textContent,B=[...document.querySelectorAll('.sm-opt')],on=(k)=>B.some(x=>x.classList.contains('on')&&x.dataset.k===k);
     let b=null;for(const r of h.req())if(!on(r.k)){b=B.find(x=>x.dataset.k===r.k&&(r.s==='*'||x.dataset.s===r.s));if(b)break}
     if(!b)b=B.find(x=>!on(x.dataset.k));if(left>0&&b)b.click();else{const a=[...document.querySelectorAll('#actions button')].find(x=>/photo/i.test(x.textContent));if(a)a.click();s.d=t+5}}}
   const pb=document.querySelector('.sm-photo button');if(pb){if(!s.ph)s.ph=t;else if(t-s.ph>(o.fast?.5:4)){s.ph=0;pb.click()}}}
 };
 /* the share of answers a blind guess gets right at this grade */
 window.__luck=function(grade,inWorld){SD.save.player.grade=grade;SD.save.player.subject='both';SD.save.settings.skills={};let p=0,n=0;
  for(let i=0;i<400;i++){const x=SD.Q.next({inWorld});if(x){n++;p+=1/Math.min(4,x.answers.length)}}return p/n};
 /* one round through SD.App.startGame, back to town. opt = {grade, slope, seq, feed, gift, chase, quitAt, farm, off, blind, keepLog, idle, fast, compose, untouched} */
 window.__play=async function(game,opt){
  const P=SD.save.player,until=(f,x)=>new Promise(r=>{const a=now(),i=setInterval(()=>{if(f()||now()-a>x){clearInterval(i);r(!!f())}},100)});
  g=game;rec=ok=0;res=null;counts={};fed=false;confirmText='';s={};q=null;endT=0;window.__chase=null;
  P.grade=opt.grade;P.subject='both';P.skillStreaks={};SD.save.settings.skills={};SD.save.settings.qCount=5;
  if(opt.off)SD.Q.realSkills().forEach(k=>{SD.save.settings.skills[k.id]=false});
  if(!opt.keepLog){P.pendingSync=[];P.porch.jingle=null}
  Object.values(HK).forEach(k=>{window[k]=undefined});
  window[HK[g]]=opt.idle?{tier:opt.slope}:{auto:true,tier:opt.slope,th:opt.fast?1.5:9,deco:opt.fast?.3:15,compose:opt.compose==null?60:opt.compose,untouched:opt.untouched};
  await until(()=>SD.App.mode==='hub',30);
  if(opt.blind)SD.save.updateAccess(P,{blind:true});
  o=Object.assign({seq:[1],think:9,read:4,chase:0,roll:9},opt);const w0=P.coins,t0=s.t0=now();
  SD.App.startGame(g);await until(()=>SD.Games.running(),30);
  const done=await until(()=>!SD.Games.running()&&SD.App.mode==='hub'&&$('results').hidden,1200);if(!done)SD.Games.quit();
  if(opt.blind)SD.save.updateAccess(P,{blind:false});
  o=null;window[HK[g]]=undefined;const l=P.pendingSync.slice(-1)[0]||{};
  return{done,rec,right:ok,wallet:P.coins-w0,res,log:{coins:l.coins,stars:l.stars,quit:l.quit,secs:l.secs},second:s.second||0,counts,confirmText,secs:Math.round((endT||now())-t0)}};
})();"""

def play(plays, root):
    """Run [(game, options)] in one browser. Returns (results, problems)."""
    shot.ROOT = os.path.abspath(root); shot.Handler = Handler
    st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}
    got, bad = [], []
    with shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.CLOCK + "\n" + BOT}) as b:
        def need(expr, secs, what):
            if not b.wait_for(expr, secs): sys.exit(f"FAIL: {what} did not come within {secs} s")
        need("window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
        b.ev("window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()")
        need("SD.App.mode==='hub'", 90, "the town")
        b.ev("window.__turbo=true"); RATES.update(b.ev("SD.Games.REWARDS||{}"))
        for gr in GRADES: LUCK[gr] = {w: b.ev(f"__luck({gr},{json.dumps(w)})") for w in (True, False)}
        for g, o in plays:
            b.ev(f"window.__r=null;__play({json.dumps(g)},{json.dumps(o)}).then(r=>{{window.__r=r}});0")
            need("window.__r", 400, f"the end of {g} {o}")
            got.append(b.ev("__r")); bad += [f"{g}: {line[:300]}" for line in b.errors()]
    return got, bad + [f"bot opening not found: {m}" for m in sorted(set(MISSED))]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--before"); ap.add_argument("--only", default="play,extra,bots"); ap.add_argument("--games", default=",".join(GAMES))
    ap.add_argument("--root", default=shot.ROOT); ap.add_argument("--pace-json", help=argparse.SUPPRESS)
    a = ap.parse_args(); games = a.games.split(","); only = a.only.split(",")
    # the same scripted rounds for the old and the new code (no fed pickups: the old code cannot take them)
    PACE = [("typical", [1, 1, 0, 1]), ("all right", [1]), ("none right", [0])]
    rides = [(g, s) for g in games for s in (("bunny", "pine", "peak") if g == "sled" else (None,))]
    pace = [(g, {"grade": 3, "slope": s, "seq": seq, "chase": 1}) for _, seq in PACE for g, s in rides]
    if a.pace_json:
        got, bad = play(pace, a.root)
        with open(a.pace_json, "w") as fh: json.dump([got, bad], fh)
        return
    fails = []
    def check(ok, what):
        if not ok: fails.append(what)

    old = None
    if a.before:
        tmp = tempfile.TemporaryDirectory(); src = os.path.join(tmp.name, "old"); os.mkdir(src)
        tar = subprocess.run(["git", "-C", a.root, "archive", a.before], capture_output=True, check=True).stdout
        subprocess.run(["tar", "-x", "-C", src], input=tar, check=True)
        old = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--root", src, "--games", a.games, "--pace-json", os.path.join(tmp.name, "old.json")])

    HALF = {g: (len(v) + 1) // 2 for g, v in ANSWERS.items()}
    jobs = []     # (kind, game, options)
    if "play" in only:
        for g in games:
            for gr in GRADES:
                base = {"grade": gr, "slope": SLOPE[gr], "think": 3, "read": 1}
                slow = {"think": 9, "read": 4}   # slow enough to count as played
                jobs += [("zero", g, dict(base | slow, seq=[0], feed=1, chase=2)), ("all", g, dict(base, seq=[1], feed=1)),
                         ("mix", g, dict(base | slow, seq=[1, 0], chase=2, gift=7)), ("quit", g, dict(base, seq=[1], feed=1, quitAt=HALF[g]))]
    if "extra" in only:
        jobs += [("off", g, {"grade": 3, "slope": "peak", "off": 1, "chase": 2}) for g in games]
        jobs += [("blind", g, {"grade": 3, "seq": [1], "blind": 1, "think": 2, "read": 1}) for g in games]
        # the parts later packages will use: rushed taps (G-05) and a second try (G-19)
        if "sled" in games: jobs.append(("rushed", "sled", {"grade": 3, "seq": [1], "rushed": 1, "feed": 1, "think": 1, "read": 1}))
        if "bakery" in games: jobs.append(("second try", "bakery", {"grade": 3, "seq": [0], "retry": 1, "think": 1, "read": 1}))
        if "bakery" in games: jobs.append(("third try", "bakery", {"grade": 3, "seq": [0], "retry": 2, "think": 1, "read": 1}))
        if "skating" in games: jobs.append(("farm", "skating", {"grade": 3, "farm": 300, "chase": 2}))
        if "studio" in games:
            s = {"grade": 3, "seq": [0], "think": 6, "read": 1}
            jobs += [("jingle: 45 s of composing", "studio", dict(s, compose=45)), ("jingle: questions only tapped, none right", "studio", dict(s, think=1, compose=52)), ("jingle: nothing changed", "studio", dict(s, compose=52, untouched=1)),
                     ("jingle: first of the day", "studio", dict(s, compose=52)), ("jingle: second of the day", "studio", dict(s, compose=52, keepLog=1))]
    if "bots" in only:
        for g in games:
            for gr in GRADES:
                b = {"grade": gr, "slope": SLOPE[gr]}
                jobs += [("idle", g, dict(b, idle=240)), ("guess", g, dict(b, fast=1, seq=[1, 0, 0], read=.3, roll=.5, compose=.6)), ("careful", g, dict(b, seq=[1, 1, 0, 1], chase=1))]
    n0 = len(jobs)
    plays = [(g, o) for _, g, o in jobs] + (pace if a.before else [])
    got, bad = play(plays, a.root) if plays else ([], [])
    fails += bad
    if "play" in only:
        print("\ncoins paid (grade 1 / 3 / 5), stars for all right\ngame       none right  all right    mix          left halfway  stars")
    row, bots = {}, {}
    for (kind, g, o), r in zip(jobs, got):
        gr, slope, name = o["grade"], o.get("slope") or "bunny", f"{g}, grade {o['grade']}, {kind}"
        check(r["done"], f"{name}: did not finish")
        paid = r["wallet"] - o.get("gift", 0)
        shown = (r["res"] or {}).get("coins")
        if kind == "zero":
            want = finish_of(g, slope) + (jingle() if g == "studio" else 0)
            check(r["right"] == 0 and r["rec"] == len(ANSWERS[g]), f"{name}: bot got {r['right']} of {r['rec']}")
        elif kind == "all":
            want = MOST[g][slope] if g == "sled" else MOST[g]
            check(r["right"] == r["rec"] == len(ANSWERS[g]), f"{name}: bot got {r['right']} of {r['rec']}")
            m = 3 if gr <= 2 else 5
            check(r["res"] and (r["res"]["stars"], r["res"]["max"]) == (m, m), f"{name}: stars {r['res'] and r['res']['stars']} of {m}")
        elif kind == "mix":
            want = rule(g, r["right"], r["rec"], r["counts"], slope, secs=r["log"]["secs"]) + (jingle() if g == "studio" else 0)
            check(0 < r["right"] < r["rec"] == len(ANSWERS[g]), f"{name}: bot got {r['right']} of {r['rec']}")
            check(r["res"] and r["res"]["stars"] == stars_of(r["right"], len(ANSWERS[g]), gr), f"{name}: stars {r['res'] and r['res']['stars']}")
        elif kind == "quit":
            want = RATES["first"] * r["right"]
            check(r["right"] == o["quitAt"] and r["log"]["quit"] is True, f"{name}: left after {r['right']}, log {r['log']}")
            check(r["confirmText"] == KEPT, f"{name}: Leave message was {r['confirmText']!r}")
        elif kind == "off": want = 0; check(r["rec"] == 0, f"{name}: a question was asked")
        elif kind == "blind":
            n = min(5, len(ANSWERS[g])); want = rule(g, n, n, {}, "bunny", n, audio=True)
            check(r["right"] == r["rec"] == n, f"{name}: {r['right']} of {r['rec']} right")
        elif kind == "rushed": want = 0; check(r["rec"] == 5, f"{name}: {r['rec']} answers")
        elif kind in ("second try", "third try"):   # only the second try pays; a question with two answers has no third
            if kind == "second try": check(r["second"] == 5, f"{name}: {r['second']} second tries")
            want = r["second"] * RATES["retry"] + finish_of(g) + min(pickup_coins(g, r["counts"]), RATES["games"][g]["pickupCap"], r["second"])
            check(r["right"] == 0 and r["rec"] == 5, f"{name}: {r['right']} of {r['rec']} right first time")
        elif kind == "idle": want = 0
        elif kind in ("guess", "careful"):
            seq = [o["seq"][i % len(o["seq"])] for i in range(r["rec"])]
            quick = kind == "guess" and r["log"]["secs"] < least_secs(g, r["right"], r["rec"])
            want = tapped(g, seq) if quick and "quickSecs" in RATES["games"][g] else rule(g, r["right"], r["rec"], r["counts"], slope, secs=r["log"]["secs"]) + (jingle() if g == "studio" and kind == "careful" else 0)
            check(r["rec"] == len(ANSWERS[g]), f"{name}: {r['rec']} answers")
        elif kind == "farm": want = 0; check(r["rec"] == 0, f"{name}: the bot hit a gate")
        else: want = jingle() if "first" in kind else 0
        check(paid == want, f"{name}: paid {paid}, table says {want} (right {r['right']}, {r['counts']})")
        if shown is not None: check(shown == paid, f"{name}: results card said {shown}, wallet got {paid}")
        check(r["log"]["coins"] in (paid, None), f"{name}: session log says {r['log']['coins']}, paid {paid}")
        if kind in ("zero", "all", "mix", "quit"): row.setdefault(g, {}).setdefault(kind, []).append(paid)
        if kind == "all": row[g].setdefault("stars", []).append(f"{r['res']['stars']}/{r['res']['max']}" if r["res"] else "-")
        if kind in ("idle", "guess", "careful"): bots[(g, gr, kind)] = (paid, r)
        elif kind not in ("zero", "all", "mix", "quit"): row.setdefault(kind, {})[g] = (paid, r)
    for g in games:
        if g in row and "zero" in row[g]:
            c = lambda k: " / ".join(map(str, row[g].get(k, [])))
            print(f"{g:10} {c('zero'):11} {c('all'):12} {c('mix'):12} {c('quit'):13} {' '.join(row[g].get('stars', []))}")
    for k, v in row.items():
        if k not in games: print(f"{k}: " + ", ".join(f"{g} {p}" for g, (p, _) in v.items()) + (f"  (300 s on the ice, {v['skating'][1]['counts'].get('star')} stars)" if k == "farm" else ""))

    if bots:
        # One round is luck, so the numbers a minute are averages over all rounds of that length: every count of right
        # answers, weighted by its chance (a guess: one over the number of answers; careful: 75%).
        print("\ncoins a minute, with 4 s for the results card (grade 1 / 3 / 5)\ngame       idle          guessing fast        guessing, waiting for the bonus   careful 75%        seconds: guess careful")
        for g in games:
            out = {k: [] for k in ("idle", "fast", "wait", "careful")}
            for gr in GRADES:
                n, slope = len(ANSWERS[g]), SLOPE[gr]
                longer = RATES["games"][g].get("minSecsPer", {}).get("right", 0)
                def minute(p, r, pickups, kind):
                    coins = secs = 0
                    for seq in itertools.product((0, 1), repeat=n):
                        k = sum(seq); w = p ** k * (1 - p) ** (n - k)
                        if g == "cocoa": pickups = {"vip": seq[2] + seq[5], "perfect": k == n}   # a VIP counts when served right; they come 2nd-4th and 6th-7th
                        t = r["secs"] + longer * (k - r["right"])
                        if kind == "wait": t = t + RATES["games"][g]["daily"]["jingle"]["minSecs"] if g == "studio" else max(t, least_secs(g, k, n))
                        c = tapped(g, seq) if kind == "fast" and t < least_secs(g, k, n) and k < n * RATES["quickRight"] else rule(g, k, n, pickups, slope, secs=t)
                        if g == "studio" and (kind == "careful" or (kind == "wait" and k)): c += jingle()
                        coins += w * c; secs += w * (t + 4)
                    return coins / secs * 60
                quick, calm = bots[(g, gr, "guess")][1], bots[(g, gr, "careful")][1]
                luck = LUCK[gr][g in ("sled", "skating", "delivery", "fishing", "cocoa")]
                a = [bots[(g, gr, "idle")][0], minute(luck, quick, quick["counts"], "fast"), minute(luck, quick, quick["counts"], "wait"), minute(.75, calm, calm["counts"], "careful")]
                for k, v in zip(out, a): out[k].append(v)
                check(max(a[1], a[2]) < a[3], f"{g}, grade {gr}: guessing earns {max(a[1], a[2]):.1f} a minute, careful play {a[3]:.1f}")
            f = lambda v: " / ".join(f"{x:.1f}" for x in v)
            took = [" / ".join(str(bots[(g, gr, k)][1]["secs"]) for gr in GRADES) for k in ("guess", "careful")]
            print(f"{g:10} {' / '.join(map(str, out['idle'])):13} {f(out['fast']):20} {f(out['wait']):33} {f(out['careful']):18} {took[0]:14} {took[1]}")
        print("chance of a right guess: " + ", ".join(f"grade {gr} {v[True]:.0%} in the game's world, {v[False]:.0%} on the card" for gr, v in LUCK.items()))

    if old:
        if old.wait() != 0: fails.append("the old version did not run")
        with open(os.path.join(tmp.name, "old.json")) as fh: was, bad = json.load(fh)
        fails += ["old: " + b for b in bad]
        new = got[n0:]
        def table(i): return list(zip(rides, was[i * len(rides):], new[i * len(rides):]))
        print(f"\nsame bot, {a.before} against now, grade 3 (coins a round; coins a minute with 4 s for the results card)")
        print("game            typical        a minute       all right      none right     seconds")
        pm = lambda r: r["wallet"] / ((r["secs"] + 4) / 60)
        T, A, N = table(0), table(1), table(2); rate = {0: [], 1: []}
        for i, ((g, s), w, n) in enumerate(T):
            rate[0].append(pm(w)); rate[1].append(pm(n))
            f = lambda x, y: f"{x:>4} -> {y:<4}"
            print(f"{(g + ' ' + (s or '')):15} {f(w['wallet'], n['wallet'])}   {pm(w):5.1f} -> {pm(n):<5.1f} {f(A[i][1]['wallet'], A[i][2]['wallet'])}   {f(N[i][1]['wallet'], N[i][2]['wallet'])}   {w['secs']} -> {n['secs']}")
            check(w["done"] and n["done"], f"pace: {g} did not finish")
        sp = [max(x) / max(.01, min(x)) for x in (rate[0], rate[1])]
        print(f"best / worst paid per minute, typical child: {sp[0]:.1f}x -> {sp[1]:.1f}x")
        check(len(games) < 9 or sp[1] <= 2.3, f"spread is {sp[1]:.2f}x, wanted about 2x")
        tmp.cleanup()

    print("\n" + ("PASS" if not fails else "FAIL"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
