from drv import *
import builtins,functools
print=functools.partial(builtins.print,flush=True)
def ctr(sel): return "(()=>{const e=%s;if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()"%sel
def ck(b,sel,k='mouse'):
    for _ in range(25):
        r=b.ev(ctr(sel))
        if r and 0<r[0]<1366 and 0<r[1]<766: break
        time.sleep(.12)
    if r: b.click(*r,k)
    else: print('no element',sel)
    return r
def q(b,ok,shot=None):
    b.wf("SD.Q.isOpen()&&document.querySelector('#qAnswers .ans:not([disabled])')",40); time.sleep(.6)
    if shot: b.shot(shot)
    for _ in range(25):
        r=b.ev("__ans(%s)"%('true' if ok else 'false'))
        if r[1]<766: break
        time.sleep(.12)
    b.click(*r)
    if not ok: time.sleep(.5); ck(b,"document.getElementById('qNext')")
    else: time.sleep(1.3)
