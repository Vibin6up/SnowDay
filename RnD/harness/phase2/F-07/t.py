"""Real-tab save tests. usage: t.py <repo root>"""
import sys,json,time,subprocess,threading,functools,os,importlib.util,requests
ROOT=os.path.abspath(sys.argv[1])
sp=importlib.util.spec_from_file_location("shot",ROOT+"/tools/shot.py"); shot=importlib.util.module_from_spec(sp); sp.loader.exec_module(shot)
port=shot.free_port(); srv=shot.Server(("127.0.0.1",port),functools.partial(shot.Handler,directory=ROOT)); threading.Thread(target=srv.serve_forever,daemon=True).start()
O=f"http://127.0.0.1:{port}"; H=os.path.expanduser("~/.cache/snowday-browsers"); gp=shot.free_port()
drv=subprocess.Popen([H+"/chromedriver-linux64/chromedriver",f"--port={gp}"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1.5)
B=f"http://127.0.0.1:{gp}/session"
r=requests.post(B,json={"capabilities":{"alwaysMatch":{"browserName":"chrome","pageLoadStrategy":"eager","goog:chromeOptions":{"binary":H+"/chrome-linux64/chrome","args":["--headless=new","--window-size=1366,600","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio","--no-first-run","--no-sandbox","--disable-dev-shm-usage"]}}}}).json()
sid=r["value"]["sessionId"]
def call(m,p,b=None):
    j=requests.request(m,f"{B}/{sid}{p}",json=b if b is not None else ({} if m=="POST" else None),timeout=120).json()["value"]
    if isinstance(j,dict) and "error" in j: raise RuntimeError(j["message"][:300])
    return j
def ev(x):
    r=call("POST","/execute/async",{"script":"var d=arguments[arguments.length-1];Promise.resolve().then(()=>(0,eval)(arguments[0])).then(v=>d({v:v===undefined?null:v}),e=>d({e:String(e&&e.stack||e)}))","args":[x]})
    if "e" in r: raise RuntimeError(r["e"][:400])
    return r["v"]
def tab(): return call("POST","/window/new",{"type":"tab"})["handle"]
def to(h): call("POST","/window",{"handle":h})
def go(p="/index.html",w=2.5):
    call("POST","/url",{"url":O+p}); time.sleep(w)
LOG=[]
def errs():
    e=ev("(window.__sdlog||[]).filter(x=>/PAGE ERROR|console.error/.test(x))"); LOG.extend(e); return e
def store(d,extra={}):
    go("/__blank",.2); ev("localStorage.clear()")
    for k,v in dict({"snowDay.v1":d if isinstance(d,str) else json.dumps(d)},**extra).items(): ev("localStorage.setItem(%s,%s)"%(json.dumps(k),json.dumps(v)))
fails=0
def ok(n,c,info=""):
    global fails; fails+=not c; print("PASS" if c else "FAIL",n,info,flush=True)
disk="JSON.parse(localStorage.getItem('snowDay.v1'))"
pl=lambda i,c=100,**k:dict({"id":"p%d"%i,"name":"Kid%d"%i,"grade":3,"coins":c,"created":1},**k)
call("POST","/timeouts",{"script":60000,"pageLoad":60000})
A=call("GET","/window")
def pick(i=0): ev(f"SD.save.player=SD.save.players[{i}];1")
def part(f):
    try: f()
    except Exception as e: ok(f.__name__,False,str(e)[:300])
def two():
    store({"players":[pl(1),pl(2)],"settings":{"v":3}}); go(); pick(); C=tab(); to(C); go(); pick()
    to(A); ev("SD.save.addCoins(50),SD.save.flush&&SD.save.flush()")
    to(C); hid=ev("document.hidden"); ev("SD.save.recordAnswer('add',true,900),SD.save.addCoins(1),SD.save.flush&&SD.save.flush()")
    d=ev(disk)["players"][0]; ok("two tabs: 100+50+1",d["coins"]==151 and d["stats"]["skills"]["add"]==[1,1],str(d["coins"]))
    if not ev("!!SD.save.flush"): to(C); call("DELETE","/window"); to(A); return
    to(A); time.sleep(.5); ev("SD.save.sync()"); ok("tab A caught up",ev("SD.save.player.coins")==151)
    ev("SD.save.buy('ride:skis',120)"); to(C); r=ev("SD.save.buy('ride:board',100)"); d=ev(disk)["players"][0]
    ok("purchase kept, no double spend",r is False and d["coins"]==31 and d["owned"]==["ride:skis"],str((r,d["coins"],d["owned"])))
    # other fields + settings from both sides
    to(A); ev("SD.save.settings.skills.x=false,SD.save.recordGame('sled',5,{stars:5,maxStars:5}),SD.save.equipRide('skis'),SD.save.flush()")
    to(C); ev("SD.save.settings.qCount=7,SD.save.recordGame('sled',9,{stars:5,maxStars:5}),SD.save.flush()")
    d=ev(disk); p=d["players"][0]; ok("both games, ride, settings merged",p["stats"]["plays"]["sled"]==2 and p["stats"]["best"]["sled"]==9 and p["stats"]["topStars"]==2 and len(p["pendingSync"])==2 and p["equip"]["ride"]=="skis" and d["settings"]["qCount"]==7 and d["settings"]["skills"]=={"x":False})
    # same-instant race: C's write overlaid on A's, as if C had not seen it
    to(A); ev("SD.save.sync(),window.__old=localStorage.getItem('snowDay.v1'),SD.save.addCoins(10),SD.save.flush()")
    to(C); ev("window.__c=0"); forged="(()=>{const d=JSON.parse(%s);d.players[0].coins+=3;d.w={t:Date.now()+1,by:'zz',seen:Object.assign({},d.w.seen,{zz:1})};localStorage.setItem('snowDay.v1',JSON.stringify(d));})()"
    old=(to(A),ev("window.__old"))[1]; to(C); ev(forged%json.dumps(old)); to(A); time.sleep(3)
    c=ev(disk)["players"][0]["coins"]; ok("same-instant write re-added",c==31+13,str(c))
    # delete in A, not brought back by C
    ev("SD.save.players=SD.save.players.filter(p=>p.id!=='p2'),SD.save.persist(),SD.save.flush()"); to(C); ev("SD.save.addCoins(1),SD.save.flush()")
    ok("deleted player stays deleted",[p["id"] for p in ev(disk)["players"]]==["p1"])
    ev("SD.save.addCoins(5)"); go("/__blank",.3); ok("page close writes what waits",ev(disk)["players"][0]["coins"]==c+6)
    call("DELETE","/window"); to(A); errs()
def busy():   # both tabs really earning at the same time
    store({"players":[pl(1,0)],"settings":{"v":3}}); go(); pick(); C=tab(); to(C); go(); pick()
    loop="void(window.__n=0,window.__i=setInterval(()=>{if(++__n>60)return clearInterval(__i);SD.save.addCoins(1);SD.save.flush()},37))"
    to(A); ev(loop); to(C); ev(loop); time.sleep(12)
    for h in (A,C): to(h); time.sleep(3); n=ev("window.__n"); ev("SD.save.sync(),SD.save.flush()")
    time.sleep(1); c=ev(disk)["players"][0]["coins"]; ok("60+60 coins earned at once in two tabs",c==120,str(c))
    call("DELETE","/window"); to(A)
def corrupt():
    good={"players":[pl(1,777)],"settings":{"v":3,"qCount":8}}
    for name,raw in (("cut-off text",json.dumps(good)[:-9]),("wrong shape",'{"a":1}')):
        store(raw,{"snowDay.v1.bak":"2026-12-20|"+json.dumps(good)}); go()
        keys=ev("Object.keys(localStorage).filter(k=>k.startsWith('snowDay.v1.corrupt.')).map(k=>localStorage.getItem(k))")
        t=ev("(document.getElementById('saveNotice')||{}).textContent"); ok("corrupt "+name+" kept and told",keys==[raw] and "copy is kept" in (t or ""),str(t))
        import base64; open(os.path.dirname(os.path.abspath(__file__))+"/corrupt.png","wb").write(base64.b64decode(call("GET","/screenshot")))
        go(); ok(" one copy after reload",ev("Object.keys(localStorage).filter(k=>k.startsWith('snowDay.v1.corrupt.')).length")==1)
        ev("SD.save.players.push(SD.save.normPlayer({name:'New',coins:3})),SD.save.persist(true)")
        ok(" copy still there after new save",ev("Object.keys(localStorage).filter(k=>k.startsWith('snowDay.v1.corrupt.')).map(k=>localStorage.getItem(k))")==[raw])
        ev("document.querySelector('#saveNotice button').click()"); d=ev(disk)
        ok(" one-step restore",sorted(p["name"] for p in d["players"])==["Kid1","New"] and d["settings"]["qCount"]==8,str([(p['name'],p['coins']) for p in d['players']]))
    raw=json.dumps({"players":[pl(1),"junk",None],"settings":{}}); store(raw); go()
    ok("one bad player does not cost the others",ev("SD.save.players.map(p=>p.name)")==["Kid1"] and ev("Object.keys(localStorage).some(k=>k.startsWith('snowDay.v1.corrupt.'))"))
    errs()
def versions():
    base=[{"name":"Old","coins":12,"grade":2,"googleSub":"x","email":"y","pendingSync":[{"type":"session","stars":3,"maxStars":3},{"type":"session","stars":3,"maxStars":3,"quit":True},{"type":"session","stars":1,"maxStars":3}]}]
    for v,s,rate,fr in ((1,{"speechRate":1,"fightRound":120,"musicVolume":.5},.93,60),(2,{"v":2,"speechRate":.8,"fightRound":90,"musicVolume":.5},.8,90),(3,{"v":3,"speechRate":1.05,"fightRound":120,"musicVolume":.5,"quality":"low","teacherWebhookUrl":"http://x"},1.05,120)):
        store({"players":base,"settings":s}); go()
        r=ev("(()=>{const s=SD.save.settings,p=SD.save.players[0];SD.save.player=p;SD.save.addCoins(1);SD.save.flush();return [s.speechRate,s.fightRound,s.musicVolume,p.coins,p.stats.topStars,SD.Ach.progress('top_stars_3').cur]})()")
        d=ev(disk); dev=ev("JSON.parse(localStorage.getItem('snowDay.device.v1'))"); t=json.dumps(d)
        ok(f"settings v{v} loads",r==[rate,fr,.5,13,1,1] and d["players"][0]["coins"]==13 and dev["musicVolume"]==.5 and not any(x in t for x in("email","googleSub","Webhook","musicVolume")),str(r))
        if v==3:
            store({"players":base,"settings":s}); go(); ev("SD.save.persist()"); time.sleep(4); t=ev("JSON.stringify(Object.entries(localStorage))")
            ok(" webhook and email gone after a save that changes nothing, spare copy too","http://x" not in t and "googleSub" not in t and "v1.bak" in t); pick()
        ev("SD.save.player.pendingSync=[],SD.save.persist(true)"); go(); ok(" goal total survives an emptied queue, volume survives reload",ev("[SD.Ach.progress('top_stars_3',SD.save.players[0]).cur,SD.save.settings.musicVolume]")==[1,.5])
    errs()
def full():
    store({"players":[pl(1)],"settings":{"v":3}}); go(); ev("SD.save.persist(),SD.save.player=SD.save.players[0],SD.save.addCoins(0),SD.save.flush(),localStorage.removeItem('snowDay.v1.bak'),SD.save.player=null"); go(w=8); ok("daily spare copy made",ev("!!localStorage.getItem('snowDay.v1.bak')")); pick()
    ev("void(window.__raw=localStorage.getItem('snowDay.v1'),window.__si=Storage.prototype.setItem,Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')})")
    ev("SD.save.addCoins(5),SD.save.flush()"); t=ev("(document.getElementById('saveNotice')||{}).textContent")
    ok("storage full: told, old save untouched",ev("localStorage.getItem('snowDay.v1')===window.__raw") and "can’t save right now" in (t or "") and ev("SD.save.player.coins")==105,str(t))
    import base64; open(os.path.dirname(os.path.abspath(__file__))+"/full.png","wb").write(base64.b64decode(call("GET","/screenshot")))
    ok(" spare copy survives refused writes",ev("!!localStorage.getItem('snowDay.v1.bak')"))
    ev("void(window.__k=[],SD.save.onNotice=k=>{__k.push(k)},Storage.prototype.setItem=window.__si)"); time.sleep(12); ok(" saves by itself when there is room",ev(disk)["players"][0]["coins"]==105 and ev("window.__k")==["ok"])
    # really full storage: the spare copy makes room; and unreadable text with no room for its copy is never written over
    ev("void(()=>{let s='x'.repeat(100000);try{for(let i=0;;i++)localStorage.setItem('f'+i,s)}catch(e){}s='x'.repeat(100);try{for(let i=0;;i++)localStorage.setItem('g'+i,s)}catch(e){}})()")
    print("  trace",ev("(()=>{const L=[(localStorage.getItem('snowDay.v1.bak')||'').length,localStorage.getItem('snowDay.v1').length,Object.keys(localStorage).filter(k=>/^snow/.test(k)).join()],o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){try{o.call(this,k,v);L.push('set '+k+' '+v.length)}catch(e){L.push('FAIL '+k+' '+v.length);throw e}};SD.save.player.townSeen={a:'y'.repeat(300)};SD.save.persist(true);Storage.prototype.setItem=o;return L})()")); r=ev("[SD.save.canSave,!!localStorage.getItem('snowDay.v1.bak')]"); ok(" real full disk: spare copy gives way",r==[True,False],str(r))
    ev("localStorage.setItem('snowDay.v1','{bad'+localStorage.getItem('snowDay.v1').slice(5)),SD.save.player=null"); go()
    raw=ev("localStorage.getItem('snowDay.v1')"); ev("SD.save.players.push(SD.save.normPlayer({name:'N'})),SD.save.persist(true)")
    ok(" unreadable and no room: not written over",ev("localStorage.getItem('snowDay.v1')")==raw and raw.startswith("{bad")); errs()
def thirty():
    sk={"skill_%d"%i:[30,40] for i in range(60)}; day=lambda n:"2026-%02d-%02d"%(1+n//28,1+n%28)
    ps=[pl(i,i,stats={"plays":{"sled":9},"best":{},"skills":sk,"daily":{day(n):{"skills":{"skill_%d"%((n+j)%60):[4,5,30000] for j in range(20)},"games":4,"coins":60} for n in range(70)}},pendingSync=[{"type":"session","game":"sled","score":3,"day":day(1),"t":j,"stars":1,"maxStars":5,"secs":60} for j in range(100)]) for i in range(30)]
    store({"players":ps,"settings":{"v":3}}); go(); pick(4)
    ok("30 players load and save",ev("SD.save.players.length")==30 and ev("SD.save.addCoins(1)")==5 and (ev("SD.save.flush&&SD.save.flush()"),ev(disk)["players"][4]["coins"])[1]==5,"%d KB"%(ev("localStorage.getItem('snowDay.v1').length")//1024))
    call("POST","/goog/cdp/execute",{"cmd":"Emulation.setCPUThrottlingRate","params":{"rate":4}})
    med="((f,n=9)=>{const a=[];for(let i=0;i<n;i++){const t=performance.now();f(i);a.push(performance.now()-t)}return +a.sort((x,y)=>x-y)[n>>1].toFixed(2)})"
    print("4x slow CPU, median ms:"); K="'snowDay.v1'"
    print("  one answer (recordAnswer call)",ev(med+"(()=>SD.save.recordAnswer('skill_1',true,900))"))
    print("  one full write, old way (stringify all + setItem)",ev(med+f"(()=>localStorage.setItem({K},JSON.stringify({{players:SD.save.players,settings:SD.save.settings}})))"))
    if ev("!!SD.save.flush"):
        ev("SD.save.flush()"); print("  one full write, new flush",ev(med+"(()=>{SD.save.player.coins++;SD.save.flush()})"))
        print("  interleaved x25: [old write, new flush, stringify only]",ev("(()=>{const o=[],n=[],q=[],m=a=>+a.sort((x,y)=>x-y)[a.length>>1].toFixed(1),K='snowDay.v1b';for(let i=0;i<25;i++){let t=performance.now();const s=JSON.stringify({players:SD.save.players,settings:SD.save.settings,i});q.push(performance.now()-t);localStorage.setItem(K,s);o.push(performance.now()-t);SD.save.player.coins++;t=performance.now();SD.save.flush();n.push(performance.now()-t)}localStorage.removeItem(K);return [m(o),m(n),m(q)]})()"))
        print("  check for another tab, nothing new",ev(med+"(()=>SD.save.sync())"))
        print("  merge after another tab wrote",ev("(()=>{const a=[];for(let i=0;i<7;i++){const d=JSON.parse(localStorage.getItem('snowDay.v1'));d.players[3].coins++;d.w.seen.zz=i+1;d.w.by='zz';localStorage.setItem('snowDay.v1',JSON.stringify(d));const t=performance.now();SD.save.sync();a.push(performance.now()-t)}return +a.sort((x,y)=>x-y)[3].toFixed(2)})()"))
        ok("30 players after merges",ev("[SD.save.players.length,SD.save.players[3].coins]")==[30,10])
    print("  S.load",ev(med+"(()=>SD.save.load(),5)"))
    n=ev("(async()=>{SD.save.player=SD.save.players[0];let n=0;const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k){if(k==='snowDay.v1')n++;return o.apply(this,arguments)};for(let i=0;i<20;i++){SD.save.recordAnswer('a',true,1);SD.save.addCoins(1);await new Promise(r=>setTimeout(r,300))}Storage.prototype.setItem=o;return n})()"); print("  full writes for 20 answers + 20 coins in ~6 s:",n)
    call("POST","/goog/cdp/execute",{"cmd":"Emulation.setCPUThrottlingRate","params":{"rate":1}}); errs()
def dbg():
    store({"players":[pl(1)],"settings":{"v":3}}); go("/index.html",8); pick()
    fill="void(()=>{let s='x'.repeat(100000);try{for(let i=0;;i++)localStorage.setItem('f'+i,s)}catch(e){}s='x'.repeat(100);try{for(let i=0;;i++)localStorage.setItem('g'+i,s)}catch(e){}})()"
    sz="Object.entries(localStorage).reduce((a,[k,v])=>a+k.length+v.length,0)"
    ev("SD.save.flush()"); print([ev("(localStorage.getItem('%s')||'').length"%k) for k in("snowDay.v1","snowDay.v1.bak")]); ev(fill); print(ev(sz))
    print(ev("(()=>{const L=[],o=Storage.prototype.setItem,r=Storage.prototype.removeItem;Storage.prototype.setItem=function(k,v){try{o.call(this,k,v);L.push('set '+k+' '+v.length)}catch(e){L.push('FAIL '+k+' '+v.length);throw e}};Storage.prototype.removeItem=function(k){L.push('rm '+k);r.call(this,k)};SD.save.player.townSeen={a:'y'.repeat(300)};SD.save.persist(true);Storage.prototype.setItem=o;Storage.prototype.removeItem=r;return L})()"),ev("SD.save.canSave"))
def prof():
    global ROOT
    sk={"skill_%d"%i:[30,40] for i in range(60)}
    ps=[pl(i,i,stats={"skills":sk,"daily":{"2026-%02d-%02d"%(1+n//28,1+n%28):{"skills":{"skill_%d"%((n+j)%60):[4,5,30000] for j in range(20)},"games":4,"coins":60} for n in range(70)}}) for i in range(30)]
    store({"players":ps,"settings":{"v":3}}); go(); pick(4); ev("SD.save.flush()")
    print(ev("""(()=>{const T={},tm=(k,f)=>{const t=performance.now(),r=f();(T[k]=T[k]||[]).push(performance.now()-t);return r},P=SD.save.players,K='snowDay.v1b';let last='';
    for(let i=0;i<25;i++){P[0].coins++;const a=tm('stringify all',()=>JSON.stringify({players:P}));const b=tm('per player',()=>P.map(p=>JSON.stringify(p)));const c=tm('join',()=>'{"w":1,"players":['+b.join(',')+'],"settings":{}}');tm('set whole',()=>localStorage.setItem(K,a));tm('set joined',()=>localStorage.setItem(K,c));tm('get',()=>localStorage.getItem(K));tm('get+cmp',()=>localStorage.getItem(K)!==c);tm('flush',()=>SD.save.flush())}
    localStorage.removeItem(K);const o={};for(const k in T)o[k]=+T[k].sort((x,y)=>x-y)[12].toFixed(2);return o})()"""))
try:
    for f in (dbg,prof) if sys.argv[2:]==["prof"] else (two,busy,corrupt,versions,full,thirty):
        if len(sys.argv)<3 or f.__name__ in sys.argv[2:]: part(f)
    ok("no page or console errors",not LOG,str(LOG[:3]))
finally:
    try: requests.delete(f"{B}/{sid}",timeout=20)
    except Exception: pass
    drv.terminate(); srv.shutdown()
print("FAILS",fails)
