import sys,json,time
from drv import *
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
b=B(root=DIST,inject=INJ)
TRACK=r"""(function(){var gl=SD.E.renderer.getContext(),live=window.__gt=new Map(),cur=null,n=0;
var ct=gl.createTexture.bind(gl),bt=gl.bindTexture.bind(gl),dt=gl.deleteTexture.bind(gl),ti=gl.texImage2D.bind(gl),ts=gl.texStorage2D?gl.texStorage2D.bind(gl):null;
gl.createTexture=function(){var t=ct();t.__id=++n;live.set(t.__id,{});return t};
gl.bindTexture=function(a,t){cur=t;return bt(a,t)};
gl.deleteTexture=function(t){if(t)live.delete(t.__id);return dt(t)};
gl.texImage2D=function(){var a=arguments;if(cur&&live.has(cur.__id)&&a[2]===0||(cur&&live.has(cur.__id)&&a[1]===0)){var src=a[a.length-1],w,h,kind;if(a.length>=9){w=a[3];h=a[4];kind='data'}else{w=src&&(src.width||src.videoWidth);h=src&&(src.height||src.videoHeight);kind=src&&src.tagName||(src&&src.constructor&&src.constructor.name)}
 var mesh='';try{var st=new Error().stack.split('\n').slice(2,9).map(function(s){var m=s.match(/\/([\w.]+\.js):(\d+)/);return m?m[1]+':'+m[2]:''}).filter(function(x){return x&&x.indexOf('three')<0}).join('<')}catch(e){}
 live.set(cur.__id,{w:w,h:h,kind:kind,st:st})}return ti.apply(null,a)};
window.__gtSnap=function(){return new Set(live.keys())};window.__gtNew=function(s){var o={};live.forEach(function(v,k){if(!s.has(k)){var key=v.w+'x'+v.h+' '+v.kind+' '+(v.st||'');o[key]=(o[key]||0)+1}});return o};window.__gtN=function(){return live.size}})()"""
def cycle(kind,g=None):
    if kind=="game":
        b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(3)
        b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(2.5)
    elif kind=="lodge":
        b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",30); time.sleep(3)
        b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev(TRACK); b.ev("M.pin()")
    enter_hub(b); time.sleep(2)
    for kind,g in (("lodge",None),("game","studio")):
        cycle(kind,g); cycle(kind,g)
        b.ev("window.__s=__gtSnap()"); t0=b.ev("__gtN()")
        cycle(kind,g); cycle(kind,g)
        print(kind,g or "","after 2 more cycles: GL textures %s -> %s (three says %s)"%(t0,b.ev("__gtN()"),b.ev("SD.E.renderer.info.memory.textures")))
        new=b.ev("__gtNew(window.__s)")
        for k,v in sorted(new.items(),key=lambda x:-x[1])[:14]: print("    %dx  %s"%(v,k[:230]))
finally: b.close()
