import sys,json,time
from drv import *
DIST=REPO+"/dist/snowday"
INJ=HOOK+open("inj.js").read()
def P(label,d):
    d=dict(d); top=d.pop("top",None); bm=d.pop("byMat",None)
    K=["calls","tris","points","progs","geos","texs","draw","vis","inFr","transpFr","smallDraws","mats","frMats","skinned","inst","instCount","sprites","cast","geoMB","texMB","texTop","pr","fx","q"]
    print("##",label," ".join("%s=%s"%(k,d[k]) for k in K if k in d))
    if top:
        for t in top: print("    top:",t)
    if bm:
        for t in bm: print("    mat:",t)
    sys.stdout.flush()
def snap(b,label,top=0,shot=None,settle=0.3):
    time.sleep(settle)
    info=b.ev("M.info()"); sc=b.ev("M.scene(%d)"%top); info.update(sc); P(label,info)
    if shot: b.shot(shot)
    e=b.errors()
    if e: print("   ERR",e[:4])
    return info
if __name__=="__main__":
    which=sys.argv[1]
    b=B(root=DIST,inject=INJ)
    try:
        b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); print("pr",b.ev("M.pin()")); time.sleep(2)
        if which=="title":
            snap(b,"title",8,"title.jpg"); print(b.ev("M.progs()"))
            b.ev("document.querySelector('#newBtn').click()"); time.sleep(3); print(b.ev("SD.App.mode"))
            snap(b,"create",8,"create.jpg")
        if which in("town","lodge","remotes"):
            enter_hub(b); b.ev("M.pin()"); time.sleep(1)
        if which=="town":
            snap(b,"town spawn",14,"town_spawn.jpg"); print(b.ev("M.progs()"))
            for yaw in (0,1.57,3.14,4.71):
                b.ev("SD.Town.test.place(0,-34.5,%s)"%yaw); time.sleep(1.2); snap(b,"town home yaw %.2f"%yaw)
            for pl in ("snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery","rideshop"):
                b.ev("SD.Town.test.teleport('%s')"%pl); time.sleep(1.5); snap(b,"town at "+pl, 0, "town_%s.jpg"%pl if pl in("cocoa","rideshop","sled") else None)
            for (x,z,yaw) in ((0,0,0),(0,0,3.14),(16,5,1.57),(16,5,4.71),(-60,-40,0.8),(60,40,3.9),(100,-60,5.5),(-100,60,2.3)):
                b.ev("SD.Town.test.place(%s,%s,%s)"%(x,z,yaw)); time.sleep(1.2); snap(b,"town place %s,%s yaw %s"%(x,z,yaw), 10 if (x,z,yaw)==(16,5,4.71) else 0, "town_%s_%s_%s.jpg"%(x,z,int(yaw*100)) if x in (0,16) else None)
            print("camera modes", b.ev("SD.Town.cycleCamera&&1"))
            b.ev("SD.Town.test.teleport('home')"); time.sleep(1); b.ev("M.pin('low')"); time.sleep(2.5); snap(b,"town spawn LOW",0,"town_spawn_low.jpg"); print(b.ev("M.progs()"))
            b.ev("M.pin('high')"); time.sleep(2.5); snap(b,"town spawn HIGH",0,"town_spawn_high.jpg")
        if which=="closet":
            enter_hub(b); b.ev("M.pin()"); b.ev("document.querySelector('#closetBtn').click()"); time.sleep(4); print(b.ev("SD.App.mode")); snap(b,"closet",8,"closet.jpg")
        if which=="lodge":
            b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",20); time.sleep(4); snap(b,"lodge",14,"lodge.jpg"); print(b.ev("M.progs()"))
            b.ev("M.pin('low')"); time.sleep(2.5); snap(b,"lodge LOW")
        if which=="remotes":
            base=snap(b,"town spawn 0 remotes")
            b.ev("""(function(){for(var i=0;i<10;i++){var l=SD.Kid.randomLook();SD.Town.addRemote('r'+i,l,'Kid'+i);SD.Town.updateRemote('r'+i,-6+i*1.4,-30+((i%3)*1.5),0.3)}})()""")
            time.sleep(3); snap(b,"town spawn 10 remotes near",10,"town_remotes10.jpg"); print(b.ev("SD.Town.stats()"))
            b.ev("""(function(){for(var i=0;i<10;i++){SD.Town.updateRemote('r'+i,-6+i*1.4+(i%2?3:-3),-26+((i%3)*1.5),0.3,'wave')}})()"""); time.sleep(1.0); snap(b,"town 10 remotes walking")
    finally: b.close()
