import sys,json,time
from drv import *
from screens import INJ,DIST
INJ=HOOK+open("inj.js").read()
b=B(root=DIST,inject=INJ)
GAMES=["snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery"]
def mem(label): 
    m=b.ev("M.mem()"); print("%-26s geos=%s texs=%s progs=%s heapMB=%s dom=%s sceneObjs=%s"%(label,m["geos"],m["texs"],m["progs"],m["heap"],m["dom"],m["sceneObjs"])); sys.stdout.flush(); return m
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev("M.pin()")
    mem("title")
    enter_hub(b); b.ev("M.pin()"); time.sleep(2); b.ev("M.lt()"); mem("hub first")
    b.cdp("Emulation.setCPUThrottlingRate",{"rate":4})
    for rnd in range(3):
        for g in GAMES:
            b.ev("M.lt()"); b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(3.5)
            lt1=b.ev("M.lt()")
            b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(3.0)
            lt2=b.ev("M.lt()")
            if rnd in (0,2): print("  r%d %-9s enter: longtasks n=%s sum=%sms max=%sms | back to town: n=%s sum=%sms max=%sms"%(rnd,g,lt1["n"],lt1["sum"],lt1["max"],lt2["n"],lt2["sum"],lt2["max"]))
        mem("hub after round %d"%(rnd+1))
        e=b.errors()
        if e: print("   ERR",[x[:160] for x in e[:6]])
    for i in range(3):
        b.ev("M.lt()"); b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",30); time.sleep(4); lt1=b.ev("M.lt()")
        if i==0: mem("lodge")
        b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(3); lt2=b.ev("M.lt()")
        print("  lodge %d enter sum=%s max=%s | back sum=%s max=%s"%(i,lt1["sum"],lt1["max"],lt2["sum"],lt2["max"]))
    mem("hub after 3 lodge trips")
    for i in range(3):
        b.ev("document.getElementById('closetBtn').click()"); b.wait_for("SD.App.mode==='closet'",30); time.sleep(3)
        b.ev("document.getElementById('createBack').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(3)
    mem("hub after 3 closet trips")
    b.ev("document.getElementById('homeBtn').click()"); time.sleep(4); print(b.ev("SD.App.mode")); mem("title again")
    e=b.errors()
    if e: print("   ERR",[x[:160] for x in e[:6]])
finally: b.close()
