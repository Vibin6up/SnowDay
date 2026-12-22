import sys,json,time
from drv import *
from screens import snap,INJ,DIST
GAMES=sys.argv[1].split(",")
b=B(root=DIST,inject=INJ)
def tm(label):
    ms=6000 if label.startswith("hub") else 3000
    r=b.ev("M.time(%d)"%ms); print("   T %-14s frames=%s frame=%sms render=%sms update=%sms p95=%s max=%s allocKB/s=%s heap=%s"%(label,r["frames"],r["frame"],r["render"],r["update"],r["p95"],r["max"],round((r["heapEnd"]-r["heapStart"])*1024/(ms/1000)),r["heapEnd"])); sys.stdout.flush()
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev("M.pin()")
    enter_hub(b); b.ev("M.pin()")
    for g in GAMES:
        if g=="hub":
            b.ev("SD.E.renderer.setPixelRatio(0.25)")
            for rate in (1,4,6):
                b.cdp("Emulation.setCPUThrottlingRate",{"rate":rate}); time.sleep(0.5); tm("hub idle %dx"%rate)
            b.cdp("Emulation.setCPUThrottlingRate",{"rate":1})
            # walking: hold a walk goal
            b.ev("SD.Town.test.tap(20,-10)"); time.sleep(0.3)
            for rate in (1,4):
                b.cdp("Emulation.setCPUThrottlingRate",{"rate":rate}); b.ev("SD.Town.test.tap(%s,-10)"%(30 if rate==1 else -30)); time.sleep(0.5); tm("hub walk %dx"%rate)
            b.cdp("Emulation.setCPUThrottlingRate",{"rate":1}); b.ev("M.pin()"); b.ev("SD.Town.test.teleport('home')"); time.sleep(1)
            continue
        t0=time.time(); b.ev("window.__gs=performance.now();SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",30); time.sleep(6)
        b.ev("M.pin()"); snap(b,g+" @6s",6,"game_%s.jpg"%g)
        time.sleep(6); snap(b,g+" @12s")
        b.ev("SD.E.renderer.setPixelRatio(0.25)")
        for rate in (1,4,6):
            b.cdp("Emulation.setCPUThrottlingRate",{"rate":rate}); time.sleep(0.4); tm("%s %dx"%(g,rate))
        b.cdp("Emulation.setCPUThrottlingRate",{"rate":1}); b.ev("M.pin()")
        b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
        e=b.errors()
        if e: print("   ERR",[x[:200] for x in e[:5]])
finally: b.close()
