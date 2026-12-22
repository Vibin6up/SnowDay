import atexit,sys,os,json,time,subprocess,threading,functools,base64,io,requests
sys.dont_write_bytecode=True
sys.path.insert(0,'/run/media/superinodez/SSD1/snow-day/snow-day/tools')
import shot as S
from PIL import Image
import signal
signal.signal(signal.SIGTERM,lambda *a:sys.exit(1))
OUT='/run/media/superinodez/SSD1/snow-day/snow-day/shots/review/audit-05/'
class B:
    def __init__(s,grade=3,coins=500,settings=None,subject='both',player=None,w=1366,h=768):
        p={"id":"p1","name":"Maya","grade":grade,"subject":subject,"coins":coins,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}
        p.update(player or {})
        st={"unlockAllGames":True}; st.update(settings or {})
        sp=S.free_port(); s.srv=S.Server(("127.0.0.1",sp),functools.partial(S.Handler,directory=S.ROOT)); threading.Thread(target=s.srv.serve_forever,daemon=True).start()
        gp=S.free_port(); home=os.path.expanduser("~/.cache/snowday-browsers")
        s.drv=subprocess.Popen([home+"/chromedriver-linux64/chromedriver",f"--port={gp}"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        base=f"http://127.0.0.1:{gp}"; s.b=None; atexit.register(s.close)
        for _ in range(80):
            try:
                if requests.get(base+"/status",timeout=1).ok: break
            except Exception: time.sleep(.25)
        caps={"capabilities":{"alwaysMatch":{"browserName":"chrome","pageLoadStrategy":"eager","goog:chromeOptions":{"binary":home+"/chrome-linux64/chrome","args":["--headless=new",f"--window-size={w},{h}","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio","--no-first-run","--no-sandbox","--disable-dev-shm-usage","--hide-scrollbars"]}}}}
        r=requests.post(base+"/session",json=caps,timeout=120).json(); s.b=base+"/session/"+r["value"]["sessionId"]
        s.c("POST","/timeouts",{"script":60000,"pageLoad":60000})
        o=f"http://127.0.0.1:{sp}"
        s.c("POST","/url",{"url":o+"/__blank"})
        s.ev("localStorage.setItem('snowDay.v1', %s)"%json.dumps(json.dumps({"players":[p],"settings":st})))
        s.c("POST","/url",{"url":o+"/"})
        s.cdp("Emulation.setDeviceMetricsOverride",{"width":w,"height":h,"deviceScaleFactor":1,"mobile":False})
        time.sleep(2); s.wf("window.SD&&SD.App",20); time.sleep(1)
        s.ev("(()=>{const r=SD.E.renderer,o=r.render;r.render=function(){if(window.__nor){const a=arguments;a[0]&&a[0].updateMatrixWorld&&a[0].updateMatrixWorld();a[1]&&a[1].updateMatrixWorld&&a[1].updateMatrixWorld();return}return o.apply(this,arguments)};window.__nor=1;return 1})()"); s.ev("window.SD_TOWN_TEST={noIntro:true}"); s.ev("document.querySelector('#playerGrid button').click()"); s.wf("SD.App.mode==='hub'",25); time.sleep(1.5)
    def c(s,m,p,b=None):
        r=requests.request(m,s.b+p,json=b if b is not None else ({} if m=="POST" else None),timeout=120); j=r.json()
        if r.status_code>=400: raise RuntimeError(str(j)[:300])
        return j.get("value")
    def ev(s,x):
        r=s.c("POST","/execute/async",{"script":"var done=arguments[arguments.length-1];try{Promise.resolve((0,eval)(arguments[0])).then(function(v){try{done({v:v===undefined?null:JSON.parse(JSON.stringify(v))})}catch(e){done({v:String(v)})}},function(e){done({e:String(e&&e.stack||e)})})}catch(e){done({e:String(e&&e.stack||e)})}","args":[x]})
        if r and "e" in r: raise RuntimeError(r["e"][:400])
        return r.get("v") if r else None
    def cdp(s,c,p=None): return s.c("POST","/goog/cdp/execute",{"cmd":c,"params":p or {}})
    def wf(s,x,t=15):
        t0=time.time()
        while time.time()-t0<t:
            if s.ev("!!(%s)"%x): return True
            time.sleep(.15)
        print("WF TIMEOUT",x[:100]); return False
    def ptr(s,a,k="mouse"): s.c("POST","/actions",{"actions":[{"type":"pointer","id":"p_"+k,"parameters":{"pointerType":k},"actions":a}]})
    def mv(s,x,y,d=0): return {"type":"pointerMove","duration":d,"x":int(x),"y":int(y),"origin":"viewport"}
    dn={"type":"pointerDown","button":0}; up={"type":"pointerUp","button":0}
    def click(s,x,y,k="mouse"): s.ptr([s.mv(x,y),s.dn,{"type":"pause","duration":60},s.up],k)
    def drag(s,pts,ms=250,k="mouse",up=True): s.ptr([s.mv(*pts[0]),s.dn]+[s.mv(x,y,ms) for x,y in pts[1:]]+([s.up] if up else []),k)
    def key(s,k): s.c("POST","/actions",{"actions":[{"type":"key","id":"kb","actions":[{"type":"keyDown","value":k},{"type":"pause","duration":50},{"type":"keyUp","value":k}]}]})
    def shot(s,n):
        if os.environ.get('NOSHOT'): return
        s.ev('window.__nor=0'); time.sleep(.9)
        for k in range(4):
            try: d=s.c("GET","/screenshot"); break
            except Exception: d=None; time.sleep(1)
        if not d: s.ev('window.__nor=1'); print('SHOT FAILED',n,flush=True); return
        Image.open(io.BytesIO(base64.b64decode(d))).convert("RGB").save(OUT+n,quality=80); s.ev('window.__nor=1'); print("shot",n,flush=True)
    def logs(s):
        for l in s.ev("(window.__sdlog||[]).splice(0)") or []: print("LOG",l[:300])
    def coins(s): return s.ev("SD.save.player.coins")
    def answer(s,ok=True,delay=0):
        """answer the open question card by a real mouse click"""
        s.wf("SD.Q.isOpen()&&document.querySelector('#qAnswers .ans:not([disabled])')",20); time.sleep(.4+delay)
        s.ev("window.__q=1")
    def close(s):
        if getattr(s,'dead',0): return
        s.dead=1
        try: s.b and requests.delete(s.b,timeout=20)
        except Exception: pass
        s.drv.terminate(); s.srv.shutdown()
