import sys,json,time,collections
from drv import *
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
b=B(root=DIST,inject=INJ)
def start(): b.cdp("Profiler.enable"); b.cdp("Profiler.setSamplingInterval",{"interval":1000}); b.cdp("Profiler.start")
def stop(label,topn=14):
    p=b.cdp("Profiler.stop")["profile"]; nodes={n["id"]:n for n in p["nodes"]}; st=collections.Counter()
    for s,d in zip(p["samples"],p["timeDeltas"]): st[s]+=d
    byfile=collections.Counter(); byfn=collections.Counter()
    for i,t in st.items():
        cf=nodes[i]["callFrame"]; u=cf["url"].split("/")[-1] or ("("+cf["functionName"]+")"); byfile[u]+=t; byfn[(cf["functionName"] or "(anon)")+" "+u+":"+str(cf["lineNumber"]+1)]+=t
    idle=byfile.pop("((idle))",0); tot=sum(byfile.values())
    js=sum(v for k,v in byfile.items() if k.endswith(".js")); three=byfile.get("three.min.js",0)
    print("PROFILE %s: busy %d ms | game JS %d ms | three.js %d ms | native/(program)/GL %d ms | GC %d ms"%(label,tot/1000,(js-three)/1000,three/1000,(tot-js-byfile.get("((garbage collector))",0))/1000,byfile.get("((garbage collector))",0)/1000))
    print("   files:"," ".join("%s=%d"%(k,v/1000) for k,v in byfile.most_common(9)))
    for k,v in byfn.most_common(topn):
        if "idle" in k: continue
        print("   fn %-52s %6.0f ms"%(k[:52],v/1000))
    sys.stdout.flush()
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev("M.pin()"); time.sleep(2)
    start(); b.ev("window.SD_TOWN_TEST={noIntro:true}"); b.ev("document.querySelector('#playerGrid button').click()"); b.wait_for("SD.App.mode==='hub'",60); time.sleep(3); stop("FIRST town entry (1x)")
    start(); b.ev("SD.App.startGame('sled')"); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(3); stop("enter sled first time",8)
    start(); b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(3); stop("back to town (2nd entry)",10)
    start(); b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",40); time.sleep(3); stop("enter lodge first time",8)
    start(); b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",40); time.sleep(3); stop("back to town (3rd entry)",6)
    start(); b.ev("document.getElementById('closetBtn').click()"); b.wait_for("SD.App.mode==='closet'",30); time.sleep(4); stop("open closet first time",8)
finally: b.close()
