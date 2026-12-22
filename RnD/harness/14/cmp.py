from lib import *
print("== nowebgl"); print(run("nowebgl",[{"wait":2500},{"eval":"'noThree hidden='+document.querySelector('#noThree').hidden+' title hidden='+document.querySelector('#title').hidden+' E.renderer='+!!(window.SD&&SD.E&&SD.E.renderer)+' App='+!!(window.SD&&SD.App)","print":True},{"shot":"nowebgl.jpg"}],seed(),timeout=60,args=["--disable-webgl","--disable-3d-apis"]))
S=ENTER+[{"eval":"window.__x=SD.E.renderer.getContext().getExtension('WEBGL_lose_context');__x.loseContext();1"},{"wait":2000},{"shot":"ctx-lost.jpg"},{"eval":"'lost: toast='+document.querySelector('#toast').textContent","print":True},{"eval":"__x.restoreContext();1"},{"wait":4000},{"shot":"ctx-restored.jpg"},
 {"eval":"__x.loseContext();1"},{"wait":1500},{"eval":"SD.App.startGame('sled');1"},{"wait":4000},{"eval":"'mode while lost='+SD.App.mode","print":True},{"shot":"ctx-lost-game.jpg"}]
print("== ctxloss"); print(run("ctx",S,seed(roamLimit=0),timeout=200))
S=ENTER+[{"cdp":["Network.enable"]},{"cdp":["Network.emulateNetworkConditions",{"offline":True,"latency":0,"downloadThroughput":0,"uploadThroughput":0}]},{"eval":"SD.App.startGame('bakery');1"},{"wait":7000},{"eval":"'offline game mode='+SD.App.mode+' onLine='+navigator.onLine+' toast='+document.querySelector('#toast').textContent","print":True},{"shot":"offline-game.jpg"},{"eval":"SD.Games.quit();1"},{"wait":3000},{"eval":"SD.App.enterLodge();1"},{"wait":6000},{"shot":"offline-lodge.jpg"}]
print("== offline"); print(run("offline",S,seed(roamLimit=0,unlockAllGames=True),timeout=200))
S=[{"cdp":["Emulation.setEmulatedMedia",{"features":[{"name":"prefers-reduced-motion","value":"reduce"}]}]},{"eval":"location.reload();1"},{"wait":3500}]+ENTER+[{"eval":"'reduceMotion='+SD.E.reduceMotion+' running css animations in hub='+document.getAnimations().filter(a=>a.playState==='running').map(a=>a.animationName||a.transitionProperty).join(',')","print":True}]
print("== rm"); print(run("rm",S,seed(roamLimit=0),timeout=100))
for tag,w,h in [("zoom125",1093,480),("zoom150",911,400),("ipadL",1024,698),("ipadP",768,954)]:
    S=ENTER+[{"eval":PROBE+"1"},L(tag+":hub"),{"shot":tag+"-hub.jpg"}]+card("m3_time1")+[L(tag+":card"),{"shot":tag+"-card.jpg"}]
    print("== "+tag); print(run(tag,S,seed(roamLimit=0),w=w,h=h,timeout=100))
S=ENTER+[{"eval":PROBE+"1"},L("ff:hub"),{"shot":"ff-hub.jpg"},{"eval":"'fps='+SD.E.fps","print":True}]+card("m3_time1")+[L("ff:card"),{"shot":"ff-card.jpg"}]+CLOSE
for g in ["snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery"]:
    S+=[{"eval":f"SD.App.startGame('{g}');1"},{"wait":6000},{"eval":f"'{g} '+SD.App.mode","print":True},{"shot":f"ff-{g}.jpg"},{"eval":"SD.Games.quit();1"},{"waitFor":"SD.App.mode==='hub'","timeout":25000},{"wait":1200}]
print("== firefox"); print(run("ff",S,seed(roamLimit=0,unlockAllGames=True),timeout=400,browser="firefox"))
