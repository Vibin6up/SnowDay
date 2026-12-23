import sys; sys.path.insert(0,'.')
from drv import *
import importlib.util, functools, threading, statistics as st
s=Sess('../clone'); ev=s.ev; to=s.to
# second server for the old code, same browser
sp=importlib.util.spec_from_file_location("shot_old",os.path.abspath('../old')+"/tools/shot.py"); so=importlib.util.module_from_spec(sp); sp.loader.exec_module(so)
po=so.free_port(); srv2=so.Server(("127.0.0.1",po),functools.partial(so.Handler,directory=os.path.abspath('../old'))); threading.Thread(target=srv2.serve_forever,daemon=True).start()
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
        print('round',r,flush=True)
        for k in ("old","new","new_nobak") if r%2==0 else ("new_nobak","new","old"):
            kk="new" if k.startswith("new") else "old"; to(tabs[kk])
            if k=="new_nobak": bak=ev("localStorage.getItem('snowDay.v1.bak')"); ev("localStorage.removeItem('snowDay.v1.bak')")
            nav(ORG[kk]+"/index.html"); ms=ev("window.__loadMs")
            if k=="new_nobak": ev("localStorage.setItem('snowDay.v1.bak',%s)"%json.dumps(bak))
            if r>0: res[k].append(ms)   # first round is warm-up
    for k,v in res.items(): print("S.load cold, 4x CPU, 30 players, ms  %-10s median %.0f  mean %.0f  min %.0f  max %.0f  all %s"%(k,st.median(v),st.mean(v),min(v),max(v),[round(x) for x in v]),flush=True)
finally:
    s.end(); srv2.shutdown()
