import sys; sys.path.insert(0,'.')
from drv import *
s=Sess('new')
try:
    s.store({"players":[pl(1),pl(2)],"settings":{"v":3}}); s.go(); s.pick()
    C=s.tab(); s.to(C); s.go(); s.pick()
    print("C hidden",s.ev("[document.hidden,document.visibilityState,document.hasFocus()]"))
    s.to(s.A); print("A hidden",s.ev("[document.hidden,document.visibilityState,document.hasFocus()]"))
    # process ids via CDP
    print(s.ev("navigator.userAgent"))
    t=s.cdp("Target.getTargets"); print([ (x['type'],x['url'][-12:]) for x in t['targetInfos']])
    try:
        print(s.cdp("SystemInfo.getProcessInfo"))
    except Exception as e: print("pi",e)
    print(s.errs())
finally: s.end()
