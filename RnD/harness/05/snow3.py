from common import *
import builtins,functools
print=functools.partial(builtins.print,flush=True)
G=int(sys.argv[1]);RIGHT=int(sys.argv[2]);b=B(G,coins=0)
b.ev(open('hook.js').read())
b.ev("window.SD_SNOWMAN_TEST={theme:'silly'}"); b.ev("SD.App.startGame('snowman')");T0=time.time(); b.wf("SD_SNOWMAN_TEST.phase==='roll'"); time.sleep(1.5); b.shot('snowman-start2.jpg')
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

def taproll(r):
    pts=[(-7,4),(7,4.5),(-7,3.5),(7,3.5)]; i=0
    b.wf("SD_SNOWMAN_TEST.ball()"); time.sleep(.6)
    while i<14:
        c=info()['cur']
        if c>=r: break
        t=b.ev("SD_SNOWMAN_TEST.at(%f,%f)"%pts[i%4]); i+=1; b.click(max(20,min(1340,t['x'])),max(100,min(640,t['y'])))
        t0=time.time()
        while time.time()-t0<2.2 and info()['cur']<r: time.sleep(.05)
for r in ([1.0,.75,.56] if RIGHT>1 else [.62,.56]):
    taproll(r)
    if r==.75: b.shot('snowman-roll2.jpg')
    a=act('Stack'); b.click(*a); time.sleep(1.2); print(round(time.time()-T0,1),info(),banner())
b.wf("[...document.querySelectorAll('#actions button')].some(x=>/Ready/.test(x.textContent))"); time.sleep(1.2); b.click(*act('Ready')); print('ready',round(time.time()-T0,1))
for n in range(4): q(b,n<RIGHT,'snowman-ask.jpg' if n==0 else None)
b.wf("SD_SNOWMAN_TEST.phase==='decorate'"); time.sleep(1.8); print('decorate',round(time.time()-T0,1)); b.shot(f'snowman-tray-{RIGHT}.jpg')
print(b.ev("(()=>{const g=document.querySelector('.sm-grid'),t=document.querySelector('.sm-tray');return [g.scrollHeight,g.clientHeight,t.offsetHeight]})()"))
for k,sx in [('buttons','rainbow'),('muffs','pink'),('eyes','coal'),('nose','carrot'),('mouth','smile'),('hat','crown'),('arms','sticks')]:
    r=b.ev("(()=>{const e=document.querySelector('.sm-opt[data-k=%s][data-s=%s]');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()"%(k,sx)); b.click(*r); time.sleep(.9)
time.sleep(1); b.shot(f'snowman-deco-{RIGHT}.jpg'); b.ev('window.__nor=0'); b.click(*act('photo')); b.wf("document.querySelector('.sm-photo.show')",90); time.sleep(1.2); b.shot(f'snowman-photo-{RIGHT}.jpg'); print('photo',round(time.time()-T0,1), b.ev("document.querySelector('.sm-pol img').src.length"))
b.click(*b.ev("(()=>{const r=document.querySelector('.sm-photo button').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")); time.sleep(2.5); b.shot(f'snowman-results-{RIGHT}.jpg')
print('END',round(time.time()-T0,1),'coins',b.coins(),b.ev("__co"),b.ev("document.getElementById('results').innerText"))
b.logs(); b.close()
