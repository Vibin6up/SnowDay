from lib import *
def tp(t,pts): return {"cdp":["Input.dispatchTouchEvent",{"type":t,"touchPoints":[{"x":x,"y":y,"id":i} for x,y,i in pts]}]}
def swipe(a,b):
    s=[tp("touchStart",[(a[0],a[1],1)])]
    for k in range(1,11): s+=[tp("touchMove",[(a[0]+(b[0]-a[0])*k/10,a[1]+(b[1]-a[1])*k/10,1)]),{"wait":40}]
    return s+[tp("touchEnd",[])]
INST="window.EV={};const c=SD.E.renderer.domElement;['pointerdown','pointermove','pointerup','pointercancel'].forEach(n=>c.addEventListener(n,e=>EV[n+'/'+e.pointerType]=(EV[n+'/'+e.pointerType]||0)+1));1"
S=ENTER+[{"cdp":["Emulation.setTouchEmulationEnabled",{"enabled":True,"maxTouchPoints":5}]},{"eval":INST},{"eval":"'canvas touch-action='+getComputedStyle(SD.E.renderer.domElement).touchAction+' body='+getComputedStyle(document.body).touchAction+' overscroll='+getComputedStyle(document.documentElement).overscrollBehaviorY+' body overflow='+getComputedStyle(document.body).overflow","print":True}]
S+=swipe((700,500),(500,300))+[{"wait":800},{"eval":"'town swipe events='+JSON.stringify(EV)","print":True}]
S+=[{"eval":"SD.App.startGame('sled');1"},{"wait":3000},{"eval":"const b=[...document.querySelectorAll('button')].find(b=>/Go!/.test(b.textContent));b&&b.click();1"},{"wait":6000},{"eval":"EV={};1"}]+swipe((600,400),(900,410))+[{"wait":500},{"eval":"'sled swipe events='+JSON.stringify(EV)","print":True},{"eval":"SD.Games.quit();1"},{"wait":3000}]
S+=[{"cdp":["Emulation.setTouchEmulationEnabled",{"enabled":False}]},{"eval":"window.SD_SNOWMAN_TEST={};SD.App.startGame('snowman');1"},{"wait":6000},{"shot":"tap-snowman0.jpg"}]
for x,y in [(300,480),(900,500),(400,520),(1000,450)]: S+=[{"click":[x,y]},{"wait":1500}]
S+=[{"shot":"tap-snowman1.jpg"},{"eval":"JSON.stringify(SD_SNOWMAN_TEST.ball?SD_SNOWMAN_TEST.ball():null)","print":True}]
print(run("touch",S,seed(roamLimit=0,unlockAllGames=True),timeout=200))
