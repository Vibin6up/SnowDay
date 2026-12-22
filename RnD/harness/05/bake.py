from common import *
G=int(sys.argv[1]); seq=[c=='1' for c in sys.argv[2]]; tag=sys.argv[2]
b=B(G,coins=0); b.ev(open('hook.js').read()); b.ev("window.SD_BAKERY_TEST={}")
b.ev("SD.App.startGame('bakery')"); T0=time.time(); b.wf("SD_BAKERY_TEST.state&&SD_BAKERY_TEST.state.phase!=='intro'")
sh=G==3
for i,ok in enumerate(seq):
    q(b,ok,'bakery-q.jpg' if sh and i==0 else None); b.wf("SD_BAKERY_TEST.state.phase==='decorate'"); time.sleep(.7)
    print(i,ok,round(time.time()-T0,1),b.ev("__qs.slice(-1)[0]"))
    if sh and i in(0,1): b.shot(f'bakery-deco{i}.jpg')
    if ok:
        if i==0:
            # tap on 3D plate then place
            for x,y in [(720,430),(700,420),(760,440),(690,455)]: b.click(x,y); time.sleep(.25)
            print('3D taps ->',b.ev("SD_BAKERY_TEST.state"))
            for _ in range(6): ck(b,"document.querySelector('[data-top=sprinkles]')")
            print('sprinkle colour idx',b.ev("[...new Set((()=>{const r=[];SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.count>20&&o.instanceColor){for(let i=0;i<o.count;i++)r.push([0,1,2].map(k=>o.instanceColor.getX?Math.round(255*o.instanceColor.array[i*3+k]):0).join())}});return r})())]"))
            b.shot(f'bakery-decorated-{tag}.jpg')
        ck(b,"document.querySelector('[data-act=surprise]')" if i%2 else "document.querySelector('[data-frost=pink]')")
        time.sleep(.3)
    if os.environ.get('REAL'): b.ev('window.__nor=0'); time.sleep(.5)
    ck(b,"document.querySelector('[data-act=box]')"); b.wf("SD_BAKERY_TEST.state.phase!=='decorate'",20); b.ev('window.__nor=1')

    if i==0 and sh: time.sleep(1.0); b.shot('bakery-box.jpg')
b.wf("document.querySelector('.bk-showcase.show')",30); time.sleep(.8); print('showcase',round(time.time()-T0,1)); b.shot(f'bakery-showcase-{tag}.jpg')
ck(b,"document.querySelector('[data-act=done]')"); time.sleep(2.5); print('END',round(time.time()-T0,1),b.coins(),b.ev("__co"),b.ev("document.getElementById('results').innerText")); b.logs(); b.close()
