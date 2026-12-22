"""Scratch driver (audit 01): same approach as tools/shot.py but scriptable from Python (no output cap, CDP results usable)."""
import base64, functools, http.server, io, json, os, socket, subprocess, threading, time, requests
REPO="/run/media/superinodez/SSD1/snow-day/snow-day"
OUT=REPO+"/shots/review/audit-01"
SEED={"players":[{"id":"p1","name":"Maya","grade":3,"subject":"both","coins":500,
   "look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}],"settings":{}}
def free_port():
    s=socket.socket(); s.bind(("127.0.0.1",0)); p=s.getsockname()[1]; s.close(); return p
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control","no-store"); super().end_headers()
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path.split("?")[0]=="/__blank":
            b=b"<!doctype html><title>blank</title>"
            self.send_response(200); self.send_header("Content-Type","text/html"); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
class S(http.server.ThreadingHTTPServer):
    request_queue_size=256; daemon_threads=True; allow_reuse_address=True
class B:
    def __init__(self, root=REPO, w=1366, h=768, seed=SEED, args=(), inject=None, browser="chrome"):
        os.makedirs(OUT,exist_ok=True)
        sp=free_port(); self.srv=S(("127.0.0.1",sp),functools.partial(H,directory=root)); threading.Thread(target=self.srv.serve_forever,daemon=True).start()
        self.origin=f"http://127.0.0.1:{sp}"
        gp=free_port(); home=os.path.expanduser("~/.cache/snowday-browsers")
        self.drv=subprocess.Popen([home+"/chromedriver-linux64/chromedriver",f"--port={gp}"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        self.base=f"http://127.0.0.1:{gp}"
        for _ in range(80):
            try:
                if requests.get(self.base+"/status",timeout=1).ok: break
            except Exception: time.sleep(0.25)
        caps={"capabilities":{"alwaysMatch":{"browserName":"chrome","pageLoadStrategy":"eager","goog:chromeOptions":{"binary":home+"/chrome-linux64/chrome",
          "args":["--headless=new",f"--window-size={w},{h}","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio","--no-first-run","--no-sandbox","--disable-dev-shm-usage","--hide-scrollbars","--enable-precise-memory-info","--js-flags=--expose-gc"]+list(args)}}}}
        r=requests.post(self.base+"/session",json=caps,timeout=120).json(); self.sid=r["value"]["sessionId"]
        self.call("POST","/timeouts",{"script":120000,"pageLoad":120000})
        self.cdp("Emulation.setDeviceMetricsOverride",{"width":w,"height":h,"deviceScaleFactor":1,"mobile":False})
        if inject: self.cdp("Page.addScriptToEvaluateOnNewDocument",{"source":inject})
        if seed is not None:
            self.call("POST","/url",{"url":self.origin+"/__blank"}); self.ev("localStorage.setItem('snowDay.v1', %s)"%json.dumps(json.dumps(seed)))
    def call(self,method,path,body=None,timeout=180):
        r=requests.request(method,f"{self.base}/session/{self.sid}{path}",json=body if body is not None else ({} if method=="POST" else None),timeout=timeout)
        j=r.json()
        if r.status_code>=400: raise RuntimeError(j.get("value",{}).get("message",r.text)[:400])
        return j.get("value")
    def cdp(self,cmd,params=None): return self.call("POST","/goog/cdp/execute",{"cmd":cmd,"params":params or {}})
    def ev(self,expr):
        script=("var done=arguments[arguments.length-1];try{Promise.resolve((0,eval)(arguments[0])).then(function(v){"
                "try{done({v:v===undefined?null:JSON.parse(JSON.stringify(v))})}catch(e){done({v:String(v)})}},"
                "function(e){done({e:String(e&&e.stack||e)})})}catch(e){done({e:String(e&&e.stack||e)})}")
        r=self.call("POST","/execute/async",{"script":script,"args":[expr]})
        if r and "e" in r: raise RuntimeError(r["e"][:400])
        return r.get("v") if r else None
    def go(self,path=""): self.call("POST","/url",{"url":self.origin+"/"+path})
    def wait_for(self,expr,timeout=30):
        t0=time.time()
        while not self.ev("!!(%s)"%expr):
            if time.time()-t0>timeout: print("TIMEOUT",expr); return False
            time.sleep(0.2)
        return True
    def shot(self,name,q=80):
        from PIL import Image
        d=base64.b64decode(self.call("GET","/screenshot")); f=os.path.join(OUT,name); Image.open(io.BytesIO(d)).convert("RGB").save(f,quality=q); return f
    def errors(self):
        return self.ev("(window.__sdlog||[]).splice(0)") or []
    def close(self):
        try: requests.delete(f"{self.base}/session/{self.sid}",timeout=20)
        except Exception: pass
        try: self.drv.terminate(); self.drv.wait(8)
        except Exception: pass
        self.srv.shutdown()
HOOK=("(function(){var L=window.__sdlog=[];function p(t,a){try{L.push('['+t+'] '+Array.prototype.map.call(a,function(x){return x&&x.stack?x.stack:(typeof x==='object'?JSON.stringify(x):String(x))}).join(' ').slice(0,300))}catch(e){}}"
 "['error','warn'].forEach(function(k){var o=console[k];console[k]=function(){p('console.'+k,arguments);return o.apply(console,arguments)}});"
 "window.addEventListener('error',function(e){p('PAGE ERROR',[(e.message||'')+' @'+(e.filename||'')+':'+(e.lineno||'')])});"
 "window.addEventListener('unhandledrejection',function(e){p('PAGE ERROR',['unhandled rejection: '+(e.reason&&e.reason.stack||e.reason)])});})();")
def enter_hub(b):
    b.wait_for("window.SD&&SD.App",40); time.sleep(1)
    b.ev("window.SD_TOWN_TEST={noIntro:true}"); b.ev("document.querySelector('#playerGrid button').click()")
    b.wait_for("SD.App.mode==='hub'",30); time.sleep(2.5)
