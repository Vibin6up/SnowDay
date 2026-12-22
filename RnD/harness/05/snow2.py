from drv import *
import builtins,functools
print=functools.partial(builtins.print,flush=True)
b=B(2,coins=0)
b.ev(open('hook.js').read())
b.ev("window.SD_SNOWMAN_TEST={theme:'royal'}"); b.ev("SD.App.startGame('snowman')"); b.wf("SD_SNOWMAN_TEST.phase==='roll'"); time.sleep(1.5); b.shot('snowman-start.jpg')
acts=lambda: b.ev("[...document.querySelectorAll('#actions button')].map(x=>x.textContent)")
info=lambda: b.ev("SD_SNOWMAN_TEST.info()")
banner=lambda: b.ev("(document.getElementById('banner')||{}).innerText")
def act(re): return b.ev("(()=>{const x=[...document.querySelectorAll('#actions button')].find(x=>/%s/.test(x.textContent));if(!x)return 0;const r=x.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()"%re)
def roll_until(r):
    pts=[(-5,3),(0,4),(-6,4.5),(1,3)]
    i=0
    while info()['cur']<r and i<8:
        p=b.ev("SD_SNOWMAN_TEST.ball()"); 
        if not p: break
        t=b.ev("SD_SNOWMAN_TEST.at(%f,%f)"%pts[i%4]); i+=1
        b.drag([(p['x'],p['y']),(t['x'],t['y'])],200,up=False)
        for _ in range(14):
            if info()['cur']>=r: break
            time.sleep(.08)
        if info()['cur']>=r: 
            p=b.ev("SD_SNOWMAN_TEST.ball()"); b.ptr([b.mv(p['x'],p['y'])]); 
        b.ptr([b.up])
p=b.ev("SD_SNOWMAN_TEST.ball()"); t=b.ev("SD_SNOWMAN_TEST.at(2.9,-0.45)")
b.drag([(p['x'],p['y']),((p['x']+t['x'])//2,(p['y']+t['y'])//2),(t['x'],t['y'])],350)   # one straight drag from the ball to the near side of the stand, release
time.sleep(3.5); print('one drag to stand:',info(),acts(),banner()); b.wf("SD_SNOWMAN_TEST.ball()"); time.sleep(.8)
for n in range(3):
    roll_until(.55); print('ball2',info(),acts())
    a=act('Stack')
    if a: b.click(*a); time.sleep(1.4); print(' stack ->',info(),acts(),banner()); 
    if n==0: b.shot('snowman-toobig.jpg')
    a=act('Squish')
    if a: b.click(*a); time.sleep(1.0); print(' squish ->',info(),acts(),banner())
b.shot('snowman-softlock.jpg'); b.logs(); b.close()
