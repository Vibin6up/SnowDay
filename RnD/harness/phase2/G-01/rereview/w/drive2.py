#!/usr/bin/env python3
"""Re-review driver. Usage: drive2.py <clone root> <jobs.json> <out.json>"""
import json, os, sys, time
root, jobs_f, out_f = os.path.abspath(sys.argv[1]), sys.argv[2], sys.argv[3]
sys.path.insert(0, os.path.join(root, "tools"))
import playbot, shot
shot.ROOT = root
BOT = open("/tmp/claude-1000/s/487352783984/scratchpad/G01-review-q7x3/bot.js", encoding="utf-8").read()
def rep(a, b, n=None):
    global BOT
    c = BOT.count(a)
    if c == 0 or (n and c != n): sys.exit(f"patch: {a!r} found {c} times")
    BOT = BOT.replace(a, b)
rep("t-qAt>o.think+1", "t-qAt>TH()+1")
rep("t-qAt>o.think", "t-qAt>TH()")
rep("Math.max(o.think,", "Math.max(TH(),")
rep("t-s.cw>o.think", "t-s.cw>TH()")
rep(" const now=()=>__vt();", " const now=()=>__vt();const TH=()=>o.thinks?o.thinks[rec%o.thinks.length]:o.think;let seen=[],fin=null,pill=null,w00=0;", 1)
rep("const r=SD.Q.record;SD.Q.record=function(x,right){rec++;if(right)ok++;recLog.push(right?1:0);",
    "const po=SD.Games.payout;SD.Games.payout=function(id,a){const r0=po.apply(this,arguments);if(a&&a.finished!==false&&a.secs!=null){const b=Object.assign({},a);delete b.secs;fin={args:JSON.parse(JSON.stringify(a)),res:r0,noTime:po.call(this,id,b)}}return r0};"
    "const r=SD.Q.record;SD.Q.record=function(x,right){rec++;if(right)ok++;recLog.push(right?1:0);const k=rec,t1=now(),sq=+(t1-qAt).toFixed(1),w1=SD.save.player.coins;"
    "setTimeout(()=>{seen.push({k,ok:right?1:0,t:+t1.toFixed(1),since:sq,paidNow:SD.save.player.coins-w1,wallet:SD.save.player.coins-w00,chip:$('coinNum').textContent,banner:$('banner').textContent.trim().slice(0,90),feed:$('qFeed').textContent.trim().slice(0,50)})},800);", 1)
rep("SD.save.settings.qCount=5;", "SD.save.settings.qCount=opt.qCount||5;seen=[];fin=null;pill=null;w00=P.coins;", 1)
rep("if(opt.blind)SD.save.updateAccess(P,{blind:true});", "if(opt.blind)SD.save.updateAccess(P,{blind:true});if(opt.access)SD.save.updateAccess(P,opt.access);", 1)
rep("if(opt.blind)SD.save.updateAccess(P,{blind:false});", "if(opt.blind)SD.save.updateAccess(P,{blind:false});if(opt.access){const z={};Object.keys(opt.access).forEach(k=>z[k]=false);SD.save.updateAccess(P,z)}", 1)
rep("const dn=document.querySelector('[data-act=\"done\"]');if(dn&&dn.offsetParent){", "const dn=document.querySelector('[data-act=\"done\"]');if(dn&&dn.offsetParent){pill=[...document.querySelectorAll('.bk-stat-pill')].map(x=>x.textContent.trim());", 1)
rep("return{game,opt,done,forced,", "return{seen,fin,pill,game,opt,done,forced,", 1)
rep("window[HK[k]].steer=w?'right':'wrong'})", "window[HK[k]].steer=(o.steerOnly!=null&&rec>=o.steerOnly)?null:(w?'right':'wrong')})", 1)
# snowball: press Ready after o.ready seconds (auto builds a block every 0.25 s otherwise)
rep("  if(g==='snowman'){const h=window.SD_SNOWMAN_TEST;if(!h)return;", "  if(g==='snowball'&&o.ready!=null&&!s.rdy&&t-s.t0>o.ready){const h=window.SD_SNOW_TEST;if(h&&h.api&&h.api.ready&&h.state&&h.state.phase==='build'){s.rdy=1;h.api.ready()}}\n  if(g==='snowman'){const h=window.SD_SNOWMAN_TEST;if(!h)return;", 1)
jobs = json.load(open(jobs_f))
st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}
look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
seed = {"players": [{"id": "p1", "name": "Tester", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}
got, errs = [], []
t0 = time.time()
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.CLOCK + "\n" + BOT}) as b:
    def need(expr, secs, what):
        if not b.wait_for(expr, secs):
            json.dump({"got": got, "errs": errs + ["TIMEOUT: " + what]}, open(out_f, "w"), indent=0)
            sys.exit(f"FAIL: {what} did not come within {secs} s")
    need("window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 120, "the title")
    b.ev("window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()")
    need("SD.App.mode==='hub'", 180, "the town")
    b.ev("window.__turbo=true")
    rates = b.ev("SD.Games.REWARDS")
    for i, (g, o) in enumerate(jobs):
        b.ev(f"window.__r=null;__play({json.dumps(g)},{json.dumps(o)}).then(r=>{{window.__r=r}}).catch(e=>{{window.__r={{err:String(e&&e.stack||e)}}}});0")
        need("window.__r", 900, f"the end of {g} {o}")
        r = b.ev("__r"); got.append(r)
        errs += [f"{g} {json.dumps(o)}: {line[:300]}" for line in b.errors()]
        f = r.get("fin") or {}
        print(f"[{i+1}/{len(jobs)} {time.time()-t0:4.0f}s] {g} {o.get('kind')} g{o.get('grade')} -> wallet {r.get('wallet')} pays {r.get('pays')} {r.get('right')}/{r.get('rec')} secs {r.get('secs')} card {json.dumps((r.get('res') or {}).get('coinsText'))} {json.dumps((r.get('res') or {}).get('stars'))} fin {json.dumps(f.get('res'))} noTime {json.dumps((f.get('noTime') or {}).get('total'))} {'FORCED' if r.get('forced') else ''} {r.get('confirmText','')[:20]} {r.get('err','')}", flush=True)
        json.dump({"rates": rates, "got": got, "errs": errs}, open(out_f, "w"), indent=0)
print("console errors:", len(errs))
for e in errs[:20]: print("  ", e)
