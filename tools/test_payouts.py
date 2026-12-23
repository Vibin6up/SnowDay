#!/usr/bin/env python3
"""Proves what every game round pays (package G-01): plays the real games with a virtual clock and a bot, and compares
the wallet with the reward table written out again below. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_payouts.py [--before COMMIT] [--only rule,play,extra] [--games sled,cocoa]
--before COMMIT also plays an older commit with the same bot and prints coins per game, old against new
(a2f7a74 = the last one before G-01). Exit code 0 = pass, 1 = fail.

  rule   SD.Games.payout / starsFor against the table: retries, rushed taps, half-tried rounds, caps
  play   every game at grades 1, 3 and 5: nothing right with endless pickups, all right with endless pickups, a mix
         with the pickups the bot really gets (and coins arriving from elsewhere mid-game), and leaving halfway
  extra  every skill off, star farming on the rink, the daily jingle, audio (blind) rounds
  pace   (with --before) a typical child, a perfect one and one who gets nothing right, old code and new
"""
import argparse, json, math, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from test_skill_switches import CLOCK

# ---- the reward table (RnD/plan/G-games-economy-audio.md), on purpose not read from the game
Q = {"sled": 5, "skating": 6, "delivery": 5, "fishing": 6, "snowball": 5, "cocoa": 8, "bakery": 5, "snowman": 4, "studio": 3}
FINISH = {"skating": 1, "delivery": 3, "fishing": 2, "snowball": 8, "cocoa": 2, "bakery": 5, "snowman": 3, "studio": 0}
SLOPE = {1: "bunny", 3: "pine", 5: "peak"}
SLED_FINISH = {"bunny": 2, "pine": 3, "peak": 4}
CAP = {"skating": 2, "studio": 0}                       # every other game: 3
MOST = {"skating": 15, "delivery": 16, "fishing": 17, "snowball": 21, "cocoa": 21, "bakery": 18, "snowman": 14, "studio": 10}
JINGLE = 4
GAMES = list(Q)
GRADES = [1, 3, 5]
KEPT = "You keep the coins you’ve already earned."

def finish_of(g, slope="bunny"): return SLED_FINISH[slope] if g == "sled" else FINISH[g]

def pickup_coins(g, p):
    n = lambda k: p.get(k, 0)
    return {"sled": lambda: n("flakes") // 20, "skating": lambda: n("stars") // 3, "delivery": lambda: n("parcels") // 4,
            "fishing": lambda: 2 * n("trout") + 3 * n("treasure"), "snowball": lambda: n("hits") // 10 + n("decoys") // 2,
            "cocoa": lambda: n("vip") + n("perfect"), "bakery": lambda: math.ceil(n("cookies") / 2),
            "snowman": lambda: n("allPicks") + 2 * n("theme"), "studio": lambda: 0}[g]()

def rule(g, right, tried, pickups, slope="bunny", total=None):
    total = total or Q[g]
    fin = finish_of(g, slope) if tried and tried * 2 >= total else 0
    return 2 * right + fin + min(pickup_coins(g, pickups), CAP.get(g, 3), right)

def stars_of(right, total, grade):
    p = right / total if total else 0
    if grade <= 2: return 3 if p >= .8 else 2 if p >= .5 else 1
    return 5 if p >= .92 else 4 if p >= .78 else 3 if p >= .6 else 2 if p >= .35 else 1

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
  SD.Games.list().forEach(d=>{const e=d.enter;d.enter=function(c){ctx=c;return e.apply(this,arguments)}});
  SD.E.renderer.render=function(){}};
 /* what the bot picked up, read from the games' own screens and counters, not from the payout code */
 function count(){const h=window[HK[g]],t=h&&h.state||{};
  if(g==='sled')counts={flakes:t.flakes};if(g==='delivery')counts={parcels:t.parcels};if(g==='skating')counts={stars:t.stars};
  if(g==='snowball')counts={hits:t.hits,decoys:t.targetsHit};if(g==='cocoa')counts={vip:t.vipServed,perfect:+(t.right===8)};
  if(g==='bakery')counts={cookies:t.boxedCount};if(g==='snowman'&&h&&h.phase==='decorate'&&document.querySelector('.sm-picks .n'))counts=h.got();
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
  if(rec>=1&&!fed){fed=true;
   if(o.feed&&ctx&&ctx.pickup)Object.keys(SD.Games.REWARDS.games[g].pickups).forEach(k=>ctx.pickup(k,1000));
   if(o.gift)SD.save.addCoins(o.gift)}
  if(o.quitAt&&rec>=o.quitAt){if(!s.home){s.home=1;$('homeBtn').click()}else if(!$('confirm').hidden){confirmText=$('cfText').textContent;$('cfYes').click()}return}
  if(o.farm&&t-s.t0>o.farm){SD.Games.quit();return}
  const w=want();['sled','delivery'].forEach(k=>{if(window[HK[k]])window[HK[k]].steer=w?'right':'wrong'});if(window[HK.cocoa])SD_COCOA_TEST.auto=w?true:'wrong';
  const c=$('qCard');
  if(c.classList.contains('open')){const nb=$('qNext');
   if(!nb.hidden){if(!s.nb)s.nb=t;else if(t-s.nb>o.read){s.nb=0;nb.click()}}
   else if(q&&q.answers[0]&&q.answers[0].el&&s.q!==q&&t-qAt>o.think){s.q=q;s.nb=0;(q.answers.find(a=>!!a.correct===w)||q.answers[0]).el.click()}
   return}
  if((g==='sled'||g==='delivery')&&o.chase)chase();
  if(g==='skating'&&SD_SKATE_TEST.api){const h=SD_SKATE_TEST;if(!o.farm&&t-qAt>o.think){if(s.lined!==q){s.lined=q;lineUp(w)}h.steer=w?'right':'wrong'}else{h.steer=null;if(o.chase)toStar(t)}}
  if(g==='fishing'){const h=SD_FISH_TEST,p=h.state&&h.state.phase;if(p==='choose'&&t-qAt>o.think)h.pick(w);if(p==='bite'){if(!s.b)s.b=t;else if(t-s.b>.6){h.reel();s.b=0}}else s.b=0;
   if(p==='gold'){if(!s.g)s.g=t;else if(t-s.g>1.2)h.pick('gold')}else s.g=0}
  if(g==='snowman'){const h=SD_SNOWMAN_TEST;
   if(h.phase==='roll'){if(!s.roll)s.roll=t+9;if(t>s.roll){if(h.nballs()>=3)h.endRoll();else h.stack([.95,.75,.6][h.nballs()]);s.roll=t+9}}
   if(h.phase==='decorate'&&document.querySelector('.sm-picks .n')){if(!s.d)s.d=t+2;else if(t>s.d){s.d=t+3;const left=+document.querySelector('.sm-picks .n').textContent,B=[...document.querySelectorAll('.sm-opt')],on=(k)=>B.some(x=>x.classList.contains('on')&&x.dataset.k===k);
     let b=null;for(const r of h.req())if(!on(r.k)){b=B.find(x=>x.dataset.k===r.k&&(r.s==='*'||x.dataset.s===r.s));if(b)break}
     if(!b)b=B.find(x=>!on(x.dataset.k));if(left>0&&b)b.click();else{const a=[...document.querySelectorAll('#actions button')].find(x=>/photo/i.test(x.textContent));if(a)a.click();s.d=t+5}}}
   const pb=document.querySelector('.sm-photo button');if(pb){if(!s.ph)s.ph=t;else if(t-s.ph>4){s.ph=0;pb.click()}}}
 };
 /* one round through SD.App.startGame, back to town. opt = {grade, slope, seq, feed, gift, chase, quitAt, farm, off, blind, keepLog, compose, untouched} */
 window.__play=async function(game,opt){
  const P=SD.save.player,until=(f,x)=>new Promise(r=>{const a=now(),i=setInterval(()=>{if(f()||now()-a>x){clearInterval(i);r(!!f())}},100)});
  g=game;rec=ok=0;res=null;counts={};fed=false;confirmText='';s={};q=null;endT=0;window.__chase=null;
  P.grade=opt.grade;P.subject='both';P.skillStreaks={};SD.save.settings.skills={};SD.save.settings.qCount=5;
  if(opt.off)SD.Q.realSkills().forEach(k=>{SD.save.settings.skills[k.id]=false});
  if(!opt.keepLog){P.pendingSync=[];P.porch.jingle=null}
  Object.values(HK).forEach(k=>{window[k]=undefined});
  window[HK[g]]={auto:true,tier:opt.slope,th:9,deco:15,compose:opt.compose==null?60:opt.compose,untouched:opt.untouched};
  await until(()=>SD.App.mode==='hub',30);
  if(opt.blind)SD.save.updateAccess(P,{blind:true});
  o=Object.assign({seq:[1],think:9,read:4,chase:0},opt);const w0=P.coins,t0=s.t0=now();
  SD.App.startGame(g);await until(()=>SD.Games.running(),30);
  const done=await until(()=>!SD.Games.running()&&SD.App.mode==='hub'&&$('results').hidden,1200);if(!done)SD.Games.quit();
  if(opt.blind)SD.save.updateAccess(P,{blind:false});
  o=null;window[HK[g]]=undefined;const l=P.pendingSync.slice(-1)[0]||{};
  return{done,rec,right:ok,wallet:P.coins-w0,res,log:{coins:l.coins,stars:l.stars,quit:l.quit},counts,confirmText,secs:Math.round((endT||now())-t0)}};
 /* the pure functions */
 window.__pay=(id,x)=>SD.Games.payout(id,x).total;
})();"""

def play(plays, root):
    """Run [(game, options)] in one browser. Returns (results, problems)."""
    shot.ROOT = os.path.abspath(root); shot.Handler = Handler
    if "__setup" not in shot.HOOK: shot.HOOK += "<script>" + CLOCK + "</script><script>" + BOT + "</script>"
    st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    steps = [{"waitFor": "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", "timeout": 60000},
             {"eval": "window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()"},
             {"waitFor": "SD.App.mode==='hub'", "timeout": 90000}, {"eval": "window.__turbo=true"}]
    for g, o in plays:
        steps += [{"eval": f"window.__r=null;__play({json.dumps(g)},{json.dumps(o)}).then(r=>{{window.__r=r}});0"},
                  {"waitFor": "window.__r", "timeout": 400000}, {"eval": "'R '+JSON.stringify(__r)", "print": True}]
    cfg = {"w": 1366, "h": 600, "loadWait": 3000, "steps": steps, "outDir": tempfile.gettempdir(),
           "seed": {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}}
    got, bad = [], []
    def out(x):
        x = str(x)
        v = json.loads(x[6:]) if x.startswith("eval: ") else None
        if isinstance(v, str) and v.startswith("R "):
            got.append(json.loads(v[2:])); print(f"  ({len(got)}/{len(plays)} rounds)", end="\r", file=sys.stderr)
        else: bad.append(x[:300])
    shot.out = out
    fd, path = tempfile.mkstemp(suffix=".json")
    with os.fdopen(fd, "w") as fh: json.dump(cfg, fh)
    argv = sys.argv
    try:
        sys.argv = ["shot.py", path]
        try: shot.main()
        except SystemExit: pass
    finally: sys.argv = argv; os.remove(path)
    bad += [f"bot opening not found: {m}" for m in sorted(set(MISSED))]
    if len(got) != len(plays): bad.append(f"only {len(got)} of {len(plays)} rounds came back")
    return got, bad

PURE = [  # game, what happened, coins
    ("sled", {"first": 3, "retry": 2, "honest": 5, "pickups": {"flake": 1000}, "variant": "peak"}, 6 + 2 + 4 + 3),
    ("sled", {"first": 1, "honest": 5, "pickups": {"flake": 1000}}, 2 + 2 + 1),
    ("sled", {"first": 5, "honest": 5, "pickups": {"flake": 59}, "variant": "pine"}, 10 + 3 + 2),
    ("sled", {"first": 0, "honest": 2, "pickups": {"flake": 1000}}, 0),          # under half tried: no finish bonus
    ("sled", {"first": 0, "honest": 3}, 2),
    ("cocoa", {"first": 0, "retry": 8, "honest": 8, "pickups": {"vip": 2}}, 8 + 2 + 2),
    ("cocoa", {"first": 8, "honest": 8, "pickups": {"vip": 2, "perfect": 1}}, 21),
    ("cocoa", {"first": 4, "honest": 8, "finished": False, "pickups": {"vip": 2}}, 8),
    ("snowball", {"first": 3, "honest": 3, "total": 3, "pickups": {"hit": 9, "decoy": 1}}, 6 + 8),
    ("snowball", {"first": 0, "honest": 0, "total": 0, "pickups": {"hit": 90}}, 0),
    ("fishing", {"first": 6, "honest": 6, "pickups": {"trout": 1, "treasure": 1}}, 17),
    ("bakery", {"first": 5, "honest": 5, "pickups": {"cookie": 5}}, 18),
    ("snowman", {"first": 0, "honest": 4, "pickups": {"theme": 1, "allPicks": 1}}, 3),
    ("studio", {"first": 3, "honest": 3}, 6),
]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--before"); ap.add_argument("--only", default="rule,play,extra"); ap.add_argument("--games", default=",".join(GAMES))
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

    jobs = []     # (kind, game, options)
    if "play" in only:
        for g in games:
            for gr in GRADES:
                base = {"grade": gr, "slope": SLOPE[gr], "think": 3, "read": 1}
                jobs += [("zero", g, dict(base, seq=[0], feed=1, chase=2)), ("all", g, dict(base, seq=[1], feed=1)),
                         ("mix", g, dict(base, seq=[1, 0], chase=2, gift=7)), ("quit", g, dict(base, seq=[1], feed=1, quitAt=(Q[g] + 1) // 2))]
    if "extra" in only:
        jobs += [("off", g, {"grade": 3, "slope": "peak", "off": 1, "chase": 2}) for g in games]
        jobs += [("blind", g, {"grade": 3, "seq": [1], "blind": 1, "think": 2, "read": 1}) for g in games]
        if "skating" in games: jobs.append(("farm", "skating", {"grade": 3, "farm": 300, "chase": 2}))
        if "studio" in games:
            s = {"grade": 3, "seq": [0], "think": 2, "read": 1}
            jobs += [("jingle: 5 s of composing", "studio", dict(s, compose=5)), ("jingle: nothing changed", "studio", dict(s, compose=40, untouched=1)),
                     ("jingle: first of the day", "studio", dict(s, compose=40)), ("jingle: second of the day", "studio", dict(s, compose=40, keepLog=1))]
    n0 = len(jobs)
    pure = f"JSON.stringify([{','.join(f'__pay({json.dumps(g)},{json.dumps(x)})' for g, x, _ in PURE)}])" if "rule" in only else None
    plays = [(g, o) for _, g, o in jobs] + (pace if a.before else [])
    if pure:   # the pure rule rides along as a page function, before the first round
        global BOT
        BOT += f"window.__pureNow=()=>{pure};window.__starsNow=()=>JSON.stringify([3,5].map(m=>[0,1,2,3,4,5].map(r=>SD.Games.starsFor(r,5,m))));"
        plays = [("__pure", {})] + plays
        BOT = BOT.replace("window.__play=async function(game,opt){", "window.__play=async function(game,opt){if(game==='__pure')return{pay:JSON.parse(__pureNow()),stars:JSON.parse(__starsNow())};")
    got, bad = play(plays, a.root) if plays else ([], [])
    fails += bad
    if pure and got:
        r = got.pop(0)
        for (g, x, w), v in zip(PURE, r["pay"]): check(v == w, f"payout({g}, {x}) = {v}, table says {w}")
        w = [[stars_of(k, 5, gr) for k in range(6)] for gr in (1, 3)]
        check(r["stars"] == w, f"starsFor {r['stars']}, expected {w}")
        print(f"rule: {len(PURE)} table cases and the star scale checked")

    if "play" in only:
        print("\ncoins paid (grade 1 / 3 / 5), stars for all right\ngame       none right  all right    mix          left halfway  stars")
    row = {}
    for (kind, g, o), r in zip(jobs, got):
        gr, slope, name = o["grade"], o.get("slope") or "bunny", f"{g}, grade {o['grade']}, {kind}"
        check(r["done"], f"{name}: did not finish")
        paid = r["wallet"] - o.get("gift", 0)
        shown = (r["res"] or {}).get("coins")
        if kind == "zero":
            want = finish_of(g, slope) + (JINGLE if g == "studio" else 0)
            check(r["right"] == 0 and r["rec"] == Q[g], f"{name}: bot got {r['right']} of {r['rec']}")
        elif kind == "all":
            want = 2 * Q[g] + finish_of(g, slope) + CAP.get(g, 3) + (JINGLE if g == "studio" else 0)
            check(r["right"] == r["rec"] == Q[g], f"{name}: bot got {r['right']} of {r['rec']}")
            check(want == MOST.get(g, {1: 15, 3: 16, 5: 17}[gr] if g == "sled" else None), f"{name}: the test's own table is wrong")
            m = 3 if gr <= 2 else 5
            check(r["res"] and (r["res"]["stars"], r["res"]["max"]) == (m, m), f"{name}: stars {r['res'] and r['res']['stars']} of {m}")
        elif kind == "mix":
            want = rule(g, r["right"], r["rec"], r["counts"], slope) + (JINGLE if g == "studio" else 0)
            check(0 < r["right"] < r["rec"] == Q[g], f"{name}: bot got {r['right']} of {r['rec']}")
            check(r["res"] and r["res"]["stars"] == stars_of(r["right"], Q[g], gr), f"{name}: stars {r['res'] and r['res']['stars']}")
        elif kind == "quit":
            want = 2 * r["right"]
            check(r["right"] == o["quitAt"] and r["log"]["quit"] is True, f"{name}: left after {r['right']}, log {r['log']}")
            check(r["confirmText"] == KEPT, f"{name}: Leave message was {r['confirmText']!r}")
        elif kind == "off": want = 0; check(r["rec"] == 0, f"{name}: a question was asked")
        elif kind == "blind":
            n = min(5, Q[g]); want = rule(g, n, n, {}, "bunny", n)
            check(r["right"] == r["rec"] == n, f"{name}: {r['right']} of {r['rec']} right")
        elif kind == "farm": want = 0; check(r["rec"] == 0, f"{name}: the bot hit a gate")
        else: want = JINGLE if "first" in kind else 0
        check(paid == want, f"{name}: paid {paid}, table says {want} (right {r['right']}, {r['counts']})")
        if shown is not None: check(shown == paid, f"{name}: results card said {shown}, wallet got {paid}")
        check(r["log"]["coins"] in (paid, None), f"{name}: session log says {r['log']['coins']}, paid {paid}")
        if kind in ("zero", "all", "mix", "quit"): row.setdefault(g, {}).setdefault(kind, []).append(paid)
        if kind == "all": row[g].setdefault("stars", []).append(f"{r['res']['stars']}/{r['res']['max']}" if r["res"] else "-")
        if kind not in ("zero", "all", "mix", "quit"): row.setdefault(kind, {})[g] = (paid, r)
    for g in games:
        if g in row and "zero" in row[g]:
            c = lambda k: " / ".join(map(str, row[g].get(k, [])))
            print(f"{g:10} {c('zero'):11} {c('all'):12} {c('mix'):12} {c('quit'):13} {' '.join(row[g].get('stars', []))}")
    for k, v in row.items():
        if k not in games: print(f"{k}: " + ", ".join(f"{g} {p}" for g, (p, _) in v.items()) + (f"  (300 s on the ice, {v['skating'][1]['counts'].get('stars')} stars)" if k == "farm" else ""))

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
