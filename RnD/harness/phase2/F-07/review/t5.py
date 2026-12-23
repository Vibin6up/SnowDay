import sys; sys.path.insert(0,'.')
from drv import *
s=Sess(sys.argv[1] if len(sys.argv)>1 else 'new'); ev=s.ev; to=s.to; A=s.A; ok=s.ok
def wait(expr,t=60):
    t0=time.time()
    while time.time()-t0<t:
        try:
            if ev(expr): return True
        except Exception: pass
        time.sleep(.4)
    return False
try:
    s.store({"players":[pl(1,100,name="Flake")],"settings":{"v":3}}); s.go(); ev("document.querySelector('.pcard').click()"); wait("SD.App.mode==='hub'"); time.sleep(2); ev("SD.Town.test.skipIntro&&SD.Town.test.skipIntro()")
    B=s.tab(); to(B); s.go(); ev("document.querySelector('.pcard').click()"); wait("SD.App.mode==='hub'"); time.sleep(2); ev("SD.Town.test.skipIntro&&SD.Town.test.skipIntro()")
    for h,n in ((A,"A"),(B,"B")):
        to(h); c0=ev("SD.save.player.coins")
        for x,z in ((-90,-24),(86,44),(-38,60)):
            ev(f"SD.App.kid.place({x},{z},0),0"); time.sleep(1.5)
        time.sleep(2.5); print(" tab",n,"walked onto the 3 golden snowflakes: coins",c0,"->",ev("SD.save.player.coins"),"found today",ev("SD.save.player.townFound&&SD.save.player.townFound.ids"),flush=True)
    time.sleep(3); to(A); ev("SD.save.sync(),SD.save.flush()"); p=s.disk()["players"][0]
    ok("3 golden snowflakes found in two tabs pay once (103)",p["coins"]==103,"coins on disk %d, found %s"%(p["coins"],p.get("townFound")))
    for h in (A,B): to(h); print("  errs",s.errs()[:2])
finally: s.end()
