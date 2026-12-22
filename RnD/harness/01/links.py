import sys,json,time
from drv import *
INJ=HOOK+open("inj.js").read()
DIST=REPO+"/dist/snowday"
b=B(root=DIST,inject=INJ)
HOOKGL=r"""(function(){var gl=SD.E.renderer.getContext(),lp=gl.linkProgram.bind(gl),dp=gl.deleteProgram.bind(gl);window.__lk={link:0,del:0};gl.linkProgram=function(p){__lk.link++;return lp(p)};gl.deleteProgram=function(p){__lk.del++;return dp(p)};
window.__L=function(){var r={link:__lk.link,del:__lk.del,progs:SD.E.renderer.info.programs.length,lights:0,fog:SD.E.scene.fog?(SD.E.scene.fog.isFogExp2?'exp2':'fog'):'none'};__lk.link=0;__lk.del=0;var n={};SD.E.scene.traverse(function(o){if(o.isLight&&o.visible){n[o.type]=(n[o.type]||0)+1}});r.lights=JSON.stringify(n).replace(/"|Light/g,'');return r}})()"""
def L(label): r=b.ev("__L()"); print("%-34s linked=%-3s deleted=%-3s programs=%-3s lights=%s fog=%s"%(label,r["link"],r["del"],r["progs"],r["lights"],r["fog"])); sys.stdout.flush()
try:
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",60); b.ev(HOOKGL); b.ev("M.pin()"); time.sleep(2); L("title (after hook)")
    enter_hub(b); time.sleep(2); L("first town entry")
    for g in ("sled","sled","snowball","cocoa","studio"):
        b.ev("SD.App.startGame('%s')"%g); b.wait_for("SD.App.mode==='game'&&SD.Games.running()",40); time.sleep(3.5); L("enter "+g)
        b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode==='hub'",40); time.sleep(3); L("  back to town")
    for i in range(2):
        b.ev("SD.App.enterLodge()"); b.wait_for("SD.App.mode==='lodge'",30); time.sleep(3.5); L("enter lodge")
        b.ev("document.getElementById('homeBtn').click()"); time.sleep(1); b.wait_for("SD.App.mode==='hub'",30); time.sleep(3); L("  back to town")
    b.ev("SD.Town.test.tap(10,-20)"); time.sleep(4); L("walk in town 4 s")
    b.ev("SD.Town.test.teleport('bakery')"); time.sleep(3); L("teleport across town")
    time.sleep(20); L("idle 20 s (time-of-day cycle)")
finally: b.close()
