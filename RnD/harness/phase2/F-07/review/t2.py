import sys; sys.path.insert(0,'.')
from drv import *
s=Sess(sys.argv[1] if len(sys.argv)>1 else 'new'); ev=s.ev; to=s.to; A=s.A; ok=s.ok
def closeothers():
    for h in s.call("GET","/window/handles"):
        if h!=A: s.to(h); s.close()
    s.to(A)
def P(i=0): return s.disk()["players"][i]
def seen13():
    # A earns 10 and saves. Then another tab is reloaded 13 times, each time earning 1 coin and saving (13 different tab ids in under a minute).
    closeothers(); s.store({"players":[pl(1,0)],"settings":{"v":3}}); s.go(); s.pick()
    ev("SD.save.addCoins(10),SD.save.flush()"); t0=time.time()
    B=s.tab(); to(B)
    for i in range(13):
        s.go(w=1.3); s.pick(); ev("SD.save.addCoins(1),SD.save.flush()")
    print("  13 reloads took %.0f s"%(time.time()-t0)); time.sleep(3)
    p=P(); ok("A earns 10, other tab reloads 13x earning 1 each: 23 expected",p["coins"]==23,"coins=%d daily=%s"%(p["coins"],list(p["stats"]["daily"].values())[0]["coins"]))
    to(A); print("  A memory coins",ev("SD.save.player.coins"))
def chain13():
    # 13 tabs open at once, each earns 1 coin, one after another
    closeothers(); s.store({"players":[pl(1,0)],"settings":{"v":3}}); s.go(); s.pick(); hs=[A]
    for i in range(12):
        h=s.tab(); to(h); s.go(w=1.5); s.pick(); hs.append(h)
    t0=time.time()
    for h in hs: to(h); ev("SD.save.addCoins(1),0")
    print("  13 tabs earned in %.1f s"%(time.time()-t0))
    for w in (3,10,20,40):
        time.sleep(w if w==3 else w/2); print("  after ~%ds coins on disk:"%w,P()["coins"],flush=True)
    time.sleep(30); p=P(); ok("13 tabs each earn 1: 13 expected",p["coins"]==13,"coins=%d"%p["coins"])
    closeothers()
def chain12():
    closeothers(); s.store({"players":[pl(1,0)],"settings":{"v":3}}); s.go(); s.pick(); hs=[A]
    for i in range(11):
        h=s.tab(); to(h); s.go(w=1.5); s.pick(); hs.append(h)
    for h in hs: to(h); ev("SD.save.addCoins(1),0")
    time.sleep(8); p=P(); ok("12 tabs each earn 1: 12 expected",p["coins"]==12,"coins=%d"%p["coins"]); closeothers()
tests=dict(seen13=seen13,chain13=chain13,chain12=chain12)
try:
    for n,f in tests.items():
        if len(sys.argv)<3 or n in sys.argv[2:]:
            print("==",n,flush=True)
            try: f()
            except Exception as e: ok(n,False,"EXC "+str(e)[:500])
finally: s.end()
print("FAILS",s.fails)
