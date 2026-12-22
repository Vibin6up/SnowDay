import sys,json,time
from drv import *
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
b=B(root=DIST,inject=INJ)
TRACK=r"""(function(){var live=window.__tx=new Map(),id=0;
function track(t){var st=(new Error().stack||'').split('\n').slice(2,7).map(function(s){var m=s.match(/([\w.]+)\s*\(?[^()]*\/([\w.]+\.js):(\d+)/);return m?m[1]+'@'+m[2]+':'+m[3]:s.trim().slice(0,40)}).join(' < ');var k=++id;live.set(k,{st:st,w:t.image&&t.image.width,h:t.image&&t.image.height});t.addEventListener('dispose',function(){live.delete(k)});return t}
['CanvasTexture','DataTexture','Texture'].forEach(function(n){var O=THREE[n];function W(a,b,c,d,e,f,g,h,i,j){var t=new O(a,b,c,d,e,f,g,h,i,j);return track(t)}W.prototype=O.prototype;THREE[n]=W});
window.__txSnap=function(){return new Set(live.keys())};window.__txNew=function(s){var o={};live.forEach(function(v,k){if(!s.has(k)){var key=v.st+' ['+v.w+'x'+v.h+']';o[key]=(o[key]||0)+1}});return o};})()"""
def cycle(kind,g=None):
    if kind=="game":
        b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(3)
        b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(2.5)
    elif kind=="lodge":
        b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",30); time.sleep(3)
        b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
    elif kind=="closet":
        b.ev("document.getElementById('closetBtn').click()"); b.wait_for("SD.App.mode==='closet'",30); time.sleep(3)
        b.ev("document.getElementById('createBack').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev(TRACK); b.ev("M.pin()")
    enter_hub(b); time.sleep(2)
    for kind,g in (("game","studio"),("lodge",None),("closet",None),("game","snowman")):
        cycle(kind,g); cycle(kind,g)   # warm twice
        b.ev("window.__s=__txSnap()"); t0=b.ev("SD.E.renderer.info.memory.textures"); d0=b.ev("document.getElementsByTagName('*').length")
        cycle(kind,g); cycle(kind,g)
        print(kind,g or "","after 2 more cycles: renderer textures %s -> %s, dom %s -> %s"%(t0,b.ev("SD.E.renderer.info.memory.textures"),d0,b.ev("document.getElementsByTagName('*').length")))
        new=b.ev("__txNew(window.__s)")
        for k,v in sorted(new.items(),key=lambda x:-x[1])[:14]: print("    %dx  %s"%(v,k[:230]))
    e=b.errors()
    if e: print("ERR",[x[:200] for x in e[:6]])
finally: b.close()
