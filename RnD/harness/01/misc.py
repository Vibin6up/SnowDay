import sys,json,time,collections
from drv import *
from screens import snap
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
which=sys.argv[1].split(",")
b=B(root=DIST,inject=INJ)
def tm(label,ms=6000):
    r=b.ev("M.time(%d)"%ms); print("   T %-22s frames=%s frame=%sms render=%sms update=%sms p95=%s max=%s"%(label,r["frames"],r["frame"],r["render"],r["update"],r["p95"],r["max"])); sys.stdout.flush()
def prof(seconds,label,topn=22):
    b.cdp("Profiler.enable"); b.cdp("Profiler.setSamplingInterval",{"interval":500}); b.cdp("Profiler.start"); time.sleep(seconds)
    p=b.cdp("Profiler.stop")["profile"]; nodes={n["id"]:n for n in p["nodes"]}; st=collections.Counter()
    for s,d in zip(p["samples"],p["timeDeltas"]): st[s]+=d
    byfile=collections.Counter(); byfn=collections.Counter()
    for i,t in st.items():
        cf=nodes[i]["callFrame"]; u=cf["url"].split("/")[-1] or ("("+cf["functionName"]+")"); byfile[u]+=t; byfn[(cf["functionName"] or "(anon)")+" "+u+":"+str(cf["lineNumber"]+1)+":"+str(cf["columnNumber"])]+=t
    tot=sum(st.values()); busy=tot-sum(v for k,v in byfile.items() if k in("((idle))",))
    print("PROFILE",label,"total ms",round(tot/1000),"non-idle ms",round(busy/1000))
    for k,v in byfile.most_common(12): print("   file %-24s %6.0f ms %4.1f%%"%(k[:24],v/1000,100*v/busy if k!="((idle))" else 0))
    for k,v in byfn.most_common(topn): print("   fn %-54s %6.0f ms"%(k[:54],v/1000))
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev("M.pin()"); time.sleep(1)
    if "firsthub" in which:
        b.cdp("Emulation.setCPUThrottlingRate",{"rate":4}); time.sleep(0.5); b.ev("M.lt()")
        b.ev("window.SD_TOWN_TEST={noIntro:true}"); b.ev("window.__t0=performance.now();document.querySelector('#playerGrid button').click()")
        b.wait_for("SD.App.mode==='hub'",60); time.sleep(4); print("first town entry at 4x: longtasks",b.ev("M.lt()"))
        b.cdp("Emulation.setCPUThrottlingRate",{"rate":1})
    else:
        enter_hub(b)
    b.ev("M.pin()"); time.sleep(1)
    if "remotes" in which:
        snap(b,"town spawn 0 remotes"); b.ev("SD.E.renderer.setPixelRatio(0.25)"); tm("0 remotes 1x"); b.cdp("Emulation.setCPUThrottlingRate",{"rate":4}); tm("0 remotes 4x"); b.cdp("Emulation.setCPUThrottlingRate",{"rate":1}); b.ev("M.pin()")
        b.ev("""(function(){for(var i=0;i<10;i++){var l=SD.Kid.randomLook();SD.Town.addRemote('r'+i,l,'Kid'+i);SD.Town.updateRemote('r'+i,-6+i*1.4,-27+((i%3)*1.5),0.3)}})()""")
        time.sleep(3); snap(b,"town spawn 10 remotes near",0,"town_remotes10.jpg"); print("  stats",b.ev("SD.Town.stats()"),"FULL_MAX",b.ev("SD.Town.FULL_MAX"))
        b.ev("window.__rm=setInterval(function(){for(var i=0;i<10;i++){SD.Town.updateRemote('r'+i,-6+i*1.4+Math.sin(performance.now()/900+i)*4,-27+Math.cos(performance.now()/1100+i)*4,0.3)}},100)")
        b.ev("SD.E.renderer.setPixelRatio(0.25)"); tm("10 remotes moving 1x"); b.cdp("Emulation.setCPUThrottlingRate",{"rate":4}); tm("10 remotes moving 4x"); b.cdp("Emulation.setCPUThrottlingRate",{"rate":1}); b.ev("M.pin()")
        snap(b,"town 10 remotes moving"); b.ev("clearInterval(window.__rm);for(var i=0;i<10;i++)SD.Town.removeRemote('r'+i)"); time.sleep(1); snap(b,"town after removing remotes")
    if "profile" in which:
        b.ev("SD.E.renderer.setPixelRatio(0.25)"); time.sleep(1); prof(8,"town idle at spawn (1x)")
        b.ev("M.pin()")
    if "ctx" in which:
        f0=b.ev("SD.E.renderer.info.render.frame"); b.shot("ctx_before.jpg")
        b.ev("window.__ext=SD.E.renderer.getContext().getExtension('WEBGL_lose_context');__ext.loseContext()"); time.sleep(2)
        print("after loss: isContextLost",b.ev("SD.E.renderer.getContext().isContextLost()"),"errors",[x[:140] for x in b.errors()[:4]]); b.shot("ctx_lost.jpg")
        b.ev("__ext.restoreContext()"); time.sleep(4)
        print("after restore: lost",b.ev("SD.E.renderer.getContext().isContextLost()"),"frames advanced",b.ev("SD.E.renderer.info.render.frame")-f0,"info",b.ev("M.info()"),"errors",[x[:200] for x in b.errors()[:6]]); b.shot("ctx_restored.jpg")
    if "resize" in which:
        for (w,h) in ((768,1024),(640,360),(1920,1080),(1366,768)):
            b.cdp("Emulation.setDeviceMetricsOverride",{"width":w,"height":h,"deviceScaleFactor":1,"mobile":False}); time.sleep(1.5)
            print("resize",w,h,"canvas",b.ev("[SD.E.renderer.domElement.width,SD.E.renderer.domElement.height,SD.E.camera.aspect.toFixed(3)]"),"err",[x[:120] for x in b.errors()[:3]])
            if w in (768,640): b.shot("resize_%dx%d.jpg"%(w,h))
        b.cdp("Emulation.setDeviceMetricsOverride",{"width":1366,"height":768,"deviceScaleFactor":2,"mobile":False}); time.sleep(1.5); b.ev("SD.E.applyQuality('auto')")
        print("dpr2: pixelRatio",b.ev("SD.E.renderer.getPixelRatio()"),"canvas",b.ev("[SD.E.renderer.domElement.width,SD.E.renderer.domElement.height]"))
        b.cdp("Emulation.setDeviceMetricsOverride",{"width":1366,"height":768,"deviceScaleFactor":1,"mobile":False}); time.sleep(1); b.ev("M.pin()")
    if "closet" in which:
        b.ev("(function(){var r=SD.E.renderer,o=r.readRenderTargetPixels.bind(r);window.__rp={n:0,t:0};r.readRenderTargetPixels=function(){var t=performance.now();o.apply(null,arguments);__rp.n++;__rp.t+=performance.now()-t}})()")
        b.ev("M.lt()"); b.ev("document.getElementById('closetBtn').click()"); b.wait_for("SD.App.mode==='closet'",30); time.sleep(5)
        print("closet open: readPixels",b.ev("__rp"),"longtasks",b.ev("M.lt()"),"dom",b.ev("document.getElementsByTagName('*').length"),"tabs",b.ev("[].map.call(document.querySelectorAll('#ctabs button'),function(x){return x.textContent.trim()}).join('|')"))
        n=b.ev("document.querySelectorAll('#ctabs button').length")
        for i in range(n):
            b.ev("__rp.n=0;__rp.t=0;M.lt();document.querySelectorAll('#ctabs button')[%d].click()"%i); time.sleep(2.5)
            print("  tab %d: readPixels"%i,b.ev("[__rp.n,Math.round(__rp.t)]"),"longtasks",b.ev("M.lt()"),"canvases",b.ev("document.querySelectorAll('#cpages canvas, #cpages img').length"))
        b.shot("closet_tabs.jpg")
    if "fight" in which:
        b.ev("SD.App.startGame('snowball')"); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(6)
        print("buttons",b.ev("[].map.call(document.querySelectorAll('button'),function(x){return x.offsetParent?x.textContent.trim().slice(0,14):''}).filter(Boolean).join('|')"))
        b.ev("(function(){var bs=document.querySelectorAll('button');for(var i=0;i<bs.length;i++)if(/Ready/.test(bs[i].textContent)&&bs[i].offsetParent){bs[i].click();return 1}return 0})()"); time.sleep(7)
        b.ev("M.pin()"); snap(b,"snowball fight active",8,"game_snowball_fight.jpg")
        b.ev("SD.E.renderer.setPixelRatio(0.25)"); tm("fight 1x",4000); b.cdp("Emulation.setCPUThrottlingRate",{"rate":4}); tm("fight 4x",4000); b.cdp("Emulation.setCPUThrottlingRate",{"rate":1}); b.ev("M.pin()")
        time.sleep(3); snap(b,"snowball fight later")
    e=b.errors()
    if e: print("ERR",[x[:200] for x in e[:6]])
finally: b.close()
