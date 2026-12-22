import sys,json,time
from drv import *
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
b=B(root=DIST,inject=INJ)
GAMES=["snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery"]
def mem(label):
    m=b.ev("M.mem()"); pm={x["name"]:x["value"] for x in b.cdp("Performance.getMetrics")["metrics"]}
    print("%-22s geos=%s texs=%s progs=%s heapMB=%s dom=%s listeners=%s"%(label,m["geos"],m["texs"],m["progs"],m["heap"],m["dom"],int(pm.get("JSEventListeners",-1)))); sys.stdout.flush(); return m
try:
    b.cdp("Performance.enable")
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev("M.pin()")
    enter_hub(b); b.ev("M.pin()"); time.sleep(3); mem("hub first")
    # warm every game once
    for g in GAMES:
        b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(2.5)
        b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(2.2)
    mem("hub warm")
    for g in GAMES:
        for i in range(3):
            b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(2.5)
            b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(2.2)
        mem("hub +3x "+g)
    for i in range(4):
        b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",30); time.sleep(3)
        b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
        mem("hub after lodge %d"%(i+1))
    for i in range(4):
        b.ev("document.getElementById('closetBtn').click()"); b.wait_for("SD.App.mode==='closet'",30); time.sleep(3)
        b.ev("document.getElementById('createBack').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
        mem("hub after closet %d"%(i+1))
    e=b.errors()
    if e: print("   ERR",[x[:160] for x in e[:6]])
finally: b.close()
