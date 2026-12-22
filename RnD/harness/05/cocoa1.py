from drv import *
import random
b=B(4,coins=100)
b.ev(open('hook.js').read())
print('html sample', b.ev("(()=>{for(let i=0;i<300;i++){const q=SD.Q.next({inWorld:true});if(q.answers.some(a=>a.html))return [q.title,q.answers.map(a=>[a.text,a.html])]}})()"))
b.ev("window.SD_COCOA_TEST={}"); T0=time.time(); b.ev("SD.App.startGame('cocoa')"); b.wf("SD.App.mode==='game'")
b.shot('cocoa-g4-start.jpg')
times=[]
modes=[]
for i in range(8):
    b.wf("SD_COCOA_TEST.state&&SD_COCOA_TEST.state.waiting",40); t=time.time()-T0
    st=b.ev("SD_COCOA_TEST.state"); d=b.ev("SD.E.renderer.info.render"); 
    say=b.ev("window.__say.slice(-1)[0]"); q=b.ev("__qs.slice(-1)[0]")
    print(i,round(t,1),st['mode'],st['vip'],'calls',d['calls'],'tri',d['triangles'],q,'| SAY',say[:140])
    if i<4: b.shot(f'cocoa-g4-order{i+1}.jpg')
    ok = i not in (3,)
    if st['mode']=='pick':
        p=b.ev(f"SD_COCOA_TEST.where({str(ok).lower()})"); b.click(p['x'],p['y'])
    else:
        n=st['target'] if ok else (st['target']%20)+1
        p=b.ev("SD_COCOA_TEST.where(true)")
        while n>=5:
            b.ev("[...document.querySelectorAll('#actions button')].find(x=>/Add 5/.test(x.textContent)).click()"); n-=5
        for _ in range(n): b.click(p['x'],p['y'])
        time.sleep(.5); print('count',b.ev("SD_COCOA_TEST.state.count"),'target',st['target'])
        b.shot(f'cocoa-g4-build{i+1}.jpg'); b.ev("[...document.querySelectorAll('#actions button')].find(x=>/Serve/.test(x.textContent)).click()")
    if i in (0,3): time.sleep(1.2); b.shot(f'cocoa-g4-after{i+1}.jpg')
    if i==2: time.sleep(6); b.shot('cocoa-g4-tip.jpg')
b.wf("!document.getElementById('results').hidden",40); time.sleep(1.5); print('TOTAL',round(time.time()-T0,1),'coins',b.coins()-100,b.ev("__co")); b.shot('cocoa-g4-results.jpg')
print(b.ev("document.getElementById('results').innerText"))
b.logs(); b.close()
