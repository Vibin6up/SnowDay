from common import *
b=B(1,coins=0,subject='math'); b.ev(open('hook.js').read())
b.ev("window.SD_COCOA_TEST={}"); b.ev("SD.App.startGame('cocoa')"); b.wf("SD_COCOA_TEST.state&&SD_COCOA_TEST.state.waiting",40)
for i in range(3):
    b.wf("SD_COCOA_TEST.state.waiting&&SD_COCOA_TEST.state.served==%d"%i,40); st=b.ev("SD_COCOA_TEST.state"); p=b.ev("SD_COCOA_TEST.where(true)")
    if st['mode']=='build':
        for _ in range(4): b.click(p['x'],p['y'],'touch')
        print('g1 build touch 4 taps -> count',b.ev("SD_COCOA_TEST.state.count"),'target',st['target'],b.ev("__qs.slice(-1)[0].t"))
        # whiteboard open: can the mug still be seen / tapped?
        for _ in range(20): b.ev("[...document.querySelectorAll('#actions button')].find(x=>/Add 5/.test(x.textContent)).click()")
        print('over-add count',b.ev("SD_COCOA_TEST.state.count"))
        ck(b,"[...document.querySelectorAll('#actions button')].find(x=>/Serve/.test(x.textContent))")
        time.sleep(1.5); print('wrong text',b.ev("document.querySelector('.co-bub').innerText")); b.shot('cocoa-g1-wrongbuild.jpg')
    else: b.click(p['x'],p['y'],'touch'); time.sleep(.3); print('pick touch served',b.ev("SD_COCOA_TEST.state.served"))
t=time.time(); b.wf("SD_COCOA_TEST.state.waiting&&SD_COCOA_TEST.state.served==3",40)
b.ev("SD.Whiteboard.toggle()"); time.sleep(1); b.shot('cocoa-board.jpg'); b.ev("SD.Whiteboard.close()")
b.logs(); b.ev("SD.Games.quit()"); b.wf("SD.App.mode==='hub'",40); time.sleep(2)
b.ev("window.SD_SNOWMAN_TEST={theme:'cozy'}"); b.ev("SD.App.startGame('snowman')"); b.wf("SD_SNOWMAN_TEST.phase==='roll'"); time.sleep(1.4)
for r in (1.2,1.1,1.0,.93,.86):
    b.wf("SD_SNOWMAN_TEST.ball()",20); time.sleep(.6); b.ev("SD_SNOWMAN_TEST.grow(%f)"%r); time.sleep(.3)
    if r==1.2:
        p=b.ev("SD_SNOWMAN_TEST.ball()"); b.drag([(p['x'],p['y']),(p['x']+90,p['y']+30)],300,'touch'); time.sleep(.8); print('touch drag moved',p,b.ev("SD_SNOWMAN_TEST.ball()"))
    ck(b,"[...document.querySelectorAll('#actions button')].find(x=>/Stack/.test(x.textContent))"); time.sleep(1.6)
print(b.ev("SD_SNOWMAN_TEST.info()"))
for n in range(4): q(b,n<2)
b.wf("SD_SNOWMAN_TEST.phase==='decorate'",20); time.sleep(4.5); b.shot('snowman-5ball-tray.jpg')
for k,s in [('eyes','coal'),('nose','carrot'),('hat','beanie'),('scarf','blue')]: ck(b,"document.querySelector('.sm-opt[data-k=%s][data-s=%s]')"%(k,s)); time.sleep(.6)
time.sleep(1.5); b.ev('window.__nor=0'); ck(b,"[...document.querySelectorAll('#actions button')].find(x=>/photo/.test(x.textContent))"); b.wf("document.querySelector('.sm-photo.show')",120); time.sleep(2); b.shot('snowman-photo.jpg')
b.logs(); b.close()
