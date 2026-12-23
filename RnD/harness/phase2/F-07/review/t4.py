import sys; sys.path.insert(0,'.')
from drv import *
import importlib.util, functools, threading, statistics as st
s=Sess('new'); ev=s.ev; to=s.to
# second server for the old code, same browser
sp=importlib.util.spec_from_file_location("shot_old",os.path.abspath('old')+"/tools/shot.py"); so=importlib.util.module_from_spec(sp); sp.loader.exec_module(so)
po=so.free_port(); srv2=so.Server(("127.0.0.1",po),functools.partial(so.Handler,directory=os.path.abspath('old'))); threading.Thread(target=srv2.serve_forever,daemon=True).start()
ORG={"new":s.O,"old":f"http://127.0.0.1:{po}"}
sk={"skill_%d"%i:[30,40] for i in range(60)}; day=lambda n:"2026-%02d-%02d"%(1+n//28,1+n%28)
ps=[pl(i,100+i,stats={"plays":{"sled":9},"best":{},"skills":sk,"daily":{day(n):{"skills":{"skill_%d"%((n+j)%60):[4,5,30000] for j in range(20)},"games":4,"coins":60} for n in range(70)}},pendingSync=[{"type":"session","game":"sled","score":3,"day":day(1),"t":j,"stars":1,"maxStars":5,"secs":60} for j in range(100)]) for i in range(30)]
SEED=json.dumps({"players":ps,"settings":{"v":3}})
HOOKJS="window.SD={};Object.defineProperty(window.SD,'save',{configurable:true,enumerable:true,set(v){const L=v.load;v.load=function(){const t=performance.now();const r=L.apply(this,arguments);window.__loadMs=performance.now()-t;return r};Object.defineProperty(this,'save',{value:v,writable:true,configurable:true,enumerable:true})}});"
tabs={}
def nav(url,ready=True):
    s.call("POST","/url",{"url":url})
    if not ready: time.sleep(.3); return
    t0=time.time()
    while time.time()-t0<120:
        try:
            if ev("!!(window.SD&&SD.save&&SD.App&&document.readyState==='complete'&&window.__loadMs!=null)"): return
        except Exception: pass
        time.sleep(.25)
    raise RuntimeError("not ready "+url)
try:
    for i,k in enumerate(("old","new")):
        h=s.A if i==0 else s.tab(); tabs[k]=h; to(h)
        nav(ORG[k]+"/__blank",False); ev("localStorage.clear()"); ev("localStorage.setItem('snowDay.v1',%s)"%json.dumps(SEED))
        s.cdp("Page.enable"); s.cdp("Page.addScriptToEvaluateOnNewDocument",{"source":HOOKJS})
        nav(ORG[k]+"/index.html"); ev("SD.save.player=SD.save.players[4];SD.save.addCoins(1);SD.save.flush&&SD.save.flush();1")   # each version rewrites the save in its own format
        time.sleep(4)   # new: the daily spare copy gets written
        print(k,"save KB",ev("localStorage.getItem('snowDay.v1').length")//1024,"keys",ev("Object.keys(localStorage).map(k=>k+':'+(localStorage.getItem(k).length>>10)+'KB').join(' ')"),flush=True)
        s.cdp("Emulation.setCPUThrottlingRate",{"rate":4})
    res={"old":[],"new":[],"new_nobak":[]}
    for r in range(11):
        for k in ("old","new","new_nobak") if r%2==0 else ("new_nobak","new","old"):
            kk="new" if k.startswith("new") else "old"; to(tabs[kk])
            if k=="new_nobak": bak=ev("localStorage.getItem('snowDay.v1.bak')"); ev("localStorage.removeItem('snowDay.v1.bak')")
            nav(ORG[kk]+"/index.html"); ms=ev("window.__loadMs")
            if k=="new_nobak": ev("localStorage.setItem('snowDay.v1.bak',%s)"%json.dumps(bak))
            if r>0: res[k].append(ms)   # first round is warm-up
    for k,v in res.items(): print("S.load cold, 4x CPU, 30 players, ms  %-10s median %.0f  mean %.0f  min %.0f  max %.0f  all %s"%(k,st.median(v),st.mean(v),min(v),max(v),[round(x) for x in v]),flush=True)
    # warm, in-page, interleaved old/new: full write
    med="((f,n=31)=>{const a=[];for(let i=0;i<n;i++){const t=performance.now();f(i);a.push(performance.now()-t)}a.sort((x,y)=>x-y);return [+a[n>>1].toFixed(2),+a[n-1].toFixed(2)]})"
    to(tabs["old"]); ev("SD.save.player=SD.save.players[4];1"); print("old: one persist() (every answer wrote the whole save) [median,max] ms",ev(med+"(()=>{SD.save.player.coins++;SD.save.persist()})"))
    print("old: recordAnswer [median,max] ms",ev(med+"(()=>SD.save.recordAnswer('skill_1',true,900))"))
    to(tabs["new"]); ev("SD.save.player=SD.save.players[4];SD.save.flush();1")
    print("new: recordAnswer call (write waits) [median,max] ms",ev(med+"(()=>SD.save.recordAnswer('skill_1',true,900))")); ev("SD.save.flush()")
    print("new: flush() with one player changed [median,max] ms",ev(med+"(()=>{SD.save.player.coins++;SD.save.flush()})"))
    print("new: flush() nothing changed [median,max] ms",ev(med+"(()=>SD.save.flush())"))
    print("new: sync() nothing changed (the check) [median,max] ms",ev(med+"(()=>SD.save.sync())"))
    print("new: getItem + compare only [median,max] ms",ev("(()=>{const l=localStorage.getItem('snowDay.v1');return "+med+"(()=>localStorage.getItem('snowDay.v1')===l)})()"))
    mg="(()=>{const a=[];for(let i=0;i<9;i++){const d=JSON.parse(localStorage.getItem('snowDay.v1'));%s;d.w.seen.zz=(d.w.seen.zz||0)+1;d.w.by='zz';d.w.t=Date.now();localStorage.setItem('snowDay.v1',JSON.stringify(d));const t=performance.now();SD.save.sync();a.push(performance.now()-t)}a.sort((x,y)=>x-y);return [+a[4].toFixed(1),+a[8].toFixed(1)]})()"
    print("new: merge after another tab changed 1 player [median,max] ms",ev(mg%"d.players[3].coins++"))
    print("new: merge after another tab changed all 30 players [median,max] ms",ev(mg%"d.players.forEach(p=>p.coins++)"))
    print("new: merge, 1 player changed there + my own unsaved change [median,max] ms",ev(mg%"d.players[4].coins++;SD.save.player.coins++"))
    print("   coins consistent after merges:",ev("[SD.save.players.length,SD.save.players[3].coins,SD.save.player.coins,(SD.save.flush(),JSON.parse(localStorage.getItem('snowDay.v1')).players[4].coins)]"))
    # anything during frames? count storage calls and save timers in 15 s of a running game with no answers
    s.cdp("Emulation.setCPUThrottlingRate",{"rate":1})
    for k in ("old","new"):
        to(tabs[k]); nav(ORG[k]+"/index.html"); ev("document.querySelector('.pcard').click()")
        t0=time.time()
        while time.time()-t0<60 and ev("SD.App.mode")!="hub": time.sleep(.5)
        time.sleep(2); ev("void SD.App.startGame('sled')"); t0=time.time()
        while time.time()-t0<60 and ev("SD.App.mode")!="game": time.sleep(.5)
        time.sleep(3)
        ev("void(window.__c={get:0,set:0,str:0,frames:0},(()=>{const g=Storage.prototype.getItem,st=Storage.prototype.setItem;Storage.prototype.getItem=function(k){if(String(k).startsWith('snowDay.v1')||String(k).startsWith('snowDay.device'))__c.get++;return g.apply(this,arguments)};Storage.prototype.setItem=function(k){__c.set++;return st.apply(this,arguments)};SD.E.onUpdate(()=>{__c.frames++})})())")
        time.sleep(15); print(k,"15 s inside a running game, no answers: storage reads/writes of the save:",ev("window.__c"),flush=True)
        ev("for(let i=0;i<10;i++){SD.save.recordAnswer('skill_1',true,500);SD.save.addCoins(1)}"); time.sleep(5); print(k,"  then 10 answers+coins at once, 5 s later:",ev("window.__c"),flush=True)
        print(k,"  errors:",s.errs()[:2])
finally:
    s.end(); srv2.shutdown()
