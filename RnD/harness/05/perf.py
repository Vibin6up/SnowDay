from common import *
b=B(3,coins=0); b.ev(open('hook.js').read())
b.ev("window.SD_COCOA_TEST={};window.SD_SNOWMAN_TEST={};window.SD_BAKERY_TEST={};window.SD_STUDIO_TEST={skipQuestions:3}")
print('quality',b.ev("[SD.E.quality,SD.E.ultra,SD.E.fx]"))
for g,w in [x for x in [('cocoa',"SD_COCOA_TEST.state&&SD_COCOA_TEST.state.waiting"),('snowman',"SD_SNOWMAN_TEST.phase==='roll'"),('bakery',"SD.Q.isOpen()"),('studio',"SD_STUDIO_TEST.state&&SD_STUDIO_TEST.state.phase==='compose'")] if x[0] not in ('cocoa','snowman')]:
    b.ev("SD.App.startGame('%s')"%g); b.wf(w,60); time.sleep(1); b.ev("window.__nor=0"); time.sleep(3)
    print(g,b.ev("[SD.E.renderer.info.render.calls,SD.E.renderer.info.render.triangles,SD.E.renderer.info.memory.geometries,SD.E.renderer.info.memory.textures]"),b.ev("document.activeElement.tagName"))
    b.ev("window.__nor=1")
    if g=='cocoa':
        for k in ['1','2','\ue007',' ','\ue004','\ue004','\ue007']: b.key(k); time.sleep(.2)
        print('cocoa after keys served',b.ev("SD_COCOA_TEST.state.served"))
    b.ev("SD.Games.quit()"); b.wf("SD.App.mode==='hub'",40); time.sleep(2)
print('hub mem',b.ev("[SD.E.renderer.info.memory.geometries,SD.E.renderer.info.memory.textures]"),b.ev("[document.getElementById('coLayer'),document.getElementById('smLayer'),document.getElementById('sdBakeryLayer'),document.getElementById('sdStudioLayer')].map(x=>!!x)"))
# untimed accessibility and porch jingle after studio
b.ev("SD.save.player.access=Object.assign({},SD.save.player.access,{untimed:true});SD.Access.apply(SD.save.player)")
print('timeScale',b.ev("SD.Access.timeScale()")); b.ev("SD.App.startGame('studio')"); b.wf("SD_STUDIO_TEST.state&&SD_STUDIO_TEST.state.phase==='compose'",60)
x=b.ev("[performance.now(),SD_STUDIO_TEST.state.timeLeft]"); time.sleep(5); y=b.ev("[performance.now(),SD_STUDIO_TEST.state.timeLeft]"); print('untimed studio: seconds real',(y[0]-x[0])/1000,'timer used',x[1]-y[1])
b.logs(); b.close()
