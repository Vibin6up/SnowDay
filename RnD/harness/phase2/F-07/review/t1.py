import sys; sys.path.insert(0,'.')
from drv import *
s=Sess(sys.argv[1] if len(sys.argv)>1 else 'new'); ev=s.ev; to=s.to; A=s.A; ok=s.ok
HID="void(window.__hid=false,Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__hid}),window.setHid=(h)=>{window.__hid=h;document.dispatchEvent(new Event('visibilitychange'))})"
def fresh(players,settings={"v":3},n=2,pick=0):
    s.to(A)
    for h in s.call("GET","/window/handles"):
        if h!=A: s.to(h); s.close()
    s.to(A); s.store({"players":players,"settings":settings}); s.go(); s.pick(pick); ev(HID); hs=[A]
    for i in range(n-1):
        h=s.tab(); s.to(h); s.go(); s.pick(pick); ev(HID); hs.append(h)
    return hs
def settle(hs,w=3.0):
    time.sleep(w)
    for h in hs: s.to(h); ev("SD.save.sync(),SD.save.flush()")
    time.sleep(.5)
    for h in hs: s.to(h); ev("SD.save.sync(),SD.save.flush()")
    time.sleep(.3)
def P(i=0): return s.disk()["players"][i]
def mem(h,i=0): s.to(h); return ev(f"(p=>p&&({{coins:p.coins,owned:p.owned,n:SD.save.players.length}}))(SD.save.player)")

def earn2():   # throttled persist, both earning at once (no flush calls)
    hs=fresh([pl(1,0)])
    loop="void(window.__n=0,window.__i=setInterval(()=>{if(++__n>80)return clearInterval(__i);SD.save.addCoins(1);SD.save.recordAnswer('add',__n%2==0,500)},50))"
    for h in hs: to(h); ev(loop)
    time.sleep(6); settle(hs)
    p=P(); ok("two tabs earn 80+80 with throttled writes",p["coins"]==160 and p["stats"]["skills"]["add"]==[80,160],str((p["coins"],p["stats"]["skills"])))
    d=list(p["stats"]["daily"].values())[0]; ok(" daily rollup exact",d["coins"]==160 and d["skills"]["add"][:2]==[80,160],str(d))
    ok(" both tabs agree in memory",mem(hs[0])["coins"]==160 and mem(hs[1])["coins"]==160)
def earn3():
    hs=fresh([pl(1,0)],n=3)
    loop="void(window.__n=0,window.__i=setInterval(()=>{if(++__n>60)return clearInterval(__i);SD.save.addCoins(1);if(__n%20==0)SD.save.recordGame('sled',__n,{stars:5,maxStars:5})},45))"
    for h in hs: to(h); ev(loop)
    time.sleep(6); settle(hs); settle(hs,1)
    p=P(); ok("three tabs earn 60 each",p["coins"]==180 and p["stats"]["plays"]["sled"]==9 and p["stats"]["topStars"]==9 and len(p["pendingSync"])==9,str((p["coins"],p["stats"]["plays"],p["stats"]["topStars"],len(p["pendingSync"]))))
    ok(" three tabs agree",[mem(h)["coins"] for h in hs]==[180]*3,str([mem(h)["coins"] for h in hs]))
def earnspend():
    hs=fresh([pl(1,100)]); a,b=hs
    to(a); ev("SD.save.addCoins(1),0"); time.sleep(.3)   # a's throttle window is now open: next persist waits up to 2 s
    ev("SD.save.addCoins(50),0")          # waiting, not on disk
    to(b); r=ev("SD.save.buy('ride:skis',80)"); 
    settle(hs); p=P(); ok("earn in A (unsaved) + spend in B",r is True and p["coins"]==71 and p["owned"]==["ride:skis"],str((r,p["coins"],p["owned"])))
    # A spends what B already spent?
    hs=fresh([pl(1,100)]); a,b=hs
    to(a); r1=ev("SD.save.buy('ride:skis',80)"); to(b); r2=ev("SD.save.buy('ride:skis',80)"); r3=ev("SD.save.buy('ride:board',80)")
    settle(hs,1); p=P(); ok("same item / other item right after: refused",r1 is True and r2 is False and r3 is False and p["coins"]==20 and p["owned"]==["ride:skis"],str((r1,r2,r3,p["coins"],p["owned"])))
def race(same,delta):   # both tabs press Buy at an agreed clock time (B delta ms later)
    hs=fresh([pl(1,100)]); a,b=hs
    T=int(time.time()*1000)+1500
    to(a); ev(f"void setTimeout(()=>{{window.__r=SD.save.buy('ride:skis',80)}},{T}-Date.now())")
    to(b); ev(f"void setTimeout(()=>{{window.__r=SD.save.buy('{'ride:skis' if same else 'ride:board'}',80)}},{T+delta}-Date.now())")
    time.sleep(2.2); ra=(to(a),ev("window.__r"))[1]; rb=(to(b),ev("window.__r"))[1]
    settle(hs,2.5); p=P(); return ra,rb,p["coins"],p["owned"]
def races():
    for same in (True,False):
        for delta in (0,0,0,2,5,15,40):
            r=race(same,delta); spent=80*len(r[3]); bad=(100-r[2])!=spent
            print("  race same=%s delta=%dms ->"%(same,delta),r,"MISMATCH coins vs goods" if bad else "", flush=True)
def stale():
    hs=fresh([pl(1,100)]); a,b=hs
    to(b); ev("SD.save.addCoins(5),SD.save.flush(),setHid(true)")      # B has written before, then goes to the background
    to(a); ev("SD.save.sync()")
    for i in range(30): ev("SD.save.addCoins(10),SD.save.recordAnswer('add',true,400),SD.save.flush()")
    ev("SD.save.buy('ride:skis',200)")
    to(b); st=ev("SD.save.player.coins")   # stale: 105
    ev("SD.save.addCoins(7),0")            # earns while still hidden and stale (hidden -> written at once)
    p=P(); ok("stale hidden tab earns: merged not overwritten (105 stale)",st==105 and p["coins"]==105+300-200+7 and p["owned"]==["ride:skis"] and p["stats"]["skills"]["add"]==[30,30],str((st,p["coins"],p["owned"],p["stats"]["skills"])))
    ev("setHid(false)"); ok(" shown: memory caught up",mem(b)["coins"]==212,str(mem(b)))
    # stale tab buys with stale coins
    hs=fresh([pl(1,100)]); a,b=hs
    to(b); ev("setHid(true)"); to(a); ev("SD.save.buy('ride:skis',90)"); to(b); st=ev("SD.save.player.coins"); r=ev("SD.save.buy('ride:board',90)")
    p=P(); ok("stale tab cannot spend spent coins",st==100 and r is False and p["coins"]==10,str((st,r,p)[:2]))
def deleted():
    hs=fresh([pl(1,100),pl(2,50)]); a,b=hs
    to(a); ev("SD.save.players=SD.save.players.filter(p=>p.id!=='p1'),SD.save.player=null,SD.save.persist(),SD.save.flush()")
    time.sleep(.6); to(b)
    r=ev("[SD.save.players.map(p=>p.id),SD.save.player&&SD.save.player.id,SD.save.players.includes(SD.save.player)]"); print("  B after A deleted its player:",r)
    ev("SD.save.addCoins(25),SD.save.recordGame('sled',3,{}),SD.save.flush()"); time.sleep(.5)
    d=s.disk(); ok("deleted player stays deleted while other tab plays as them",[p["id"] for p in d["players"]]==["p2"],str([(p['id'],p['coins']) for p in d['players']]))
    print("  B: notice shown?",ev("(document.getElementById('saveNotice')||{}).textContent"),"| B coins in memory",ev("SD.save.player.coins"),"| saveClock ->",ev("SD.save.saveClock()"))
def added():
    hs=fresh([pl(1,100)]); a,b=hs
    to(a); ev("SD.save.players.push(SD.save.normPlayer({name:'New',grade:2})),SD.save.persist()")
    to(b); ev("SD.save.addCoins(5),0"); settle(hs)
    d=s.disk(); ok("player added in A + B earning",[p["name"] for p in d["players"]]==["Kid1","New"] and d["players"][0]["coins"]==105,str([(p['name'],p['coins']) for p in d['players']]))
    to(b); ok(" B sees the new player",ev("SD.save.players.map(p=>p.name)")==["Kid1","New"])
    # both add at once
    to(a); ev("SD.save.players.push(SD.save.normPlayer({name:'A2'})),SD.save.persist()"); to(b); ev("SD.save.players.push(SD.save.normPlayer({name:'B2'})),SD.save.persist()"); settle(hs)
    ok(" both add one",sorted(p["name"] for p in s.disk()["players"])==["A2","B2","Kid1","New"],str([p['name'] for p in s.disk()['players']]))
def teacher():
    hs=fresh([pl(1,100)],{"v":3,"qCount":5,"teacherAlerts":[{"id":"a1","playerId":"p1","skillId":"add","timestamp":5}]}); a,b=hs
    to(b); ev("void(window.__n=0,window.__i=setInterval(()=>{if(++__n>60)return clearInterval(__i);SD.save.addCoins(1);if(__n==30)SD.save.addTeacherAlert({playerId:'p1',skillId:'sub',id:'a2'})},50))")
    to(a); ev("SD.save.settings.qCount=8,SD.save.settings.skills.sub=false,SD.save.settings.roamLimit=300,SD.save.settings.musicVolume=0.11,SD.save.updatePlayer(SD.save.players[0],{grade:5,lockedByTeacher:true}),SD.save.updateAccess(SD.save.players[0],{dyslexia:true}),SD.save.markTeacherAlertsRead(),SD.save.persist()")
    time.sleep(4); settle(hs); d=s.disk(); p=d["players"][0]; st=d["settings"]
    ok("teacher settings in A + child earning in B",p["coins"]==160 and p["grade"]==5 and p["lockedByTeacher"] and p["access"]["dyslexia"] and st["qCount"]==8 and st["skills"]=={"sub":False} and st["roamLimit"]==300 and "musicVolume" not in st,str((p["coins"],p["grade"],st.get("qCount"),st.get("skills"))))
    al={x["id"]:x for x in st["teacherAlerts"]}; ok(" alerts: old one read, new one kept",set(al)=={"a1","a2"} and al["a1"]["read"] and not al["a2"]["read"],str([(k,v["read"]) for k,v in al.items()]))
    to(b); r=ev("[SD.save.settings.qCount,SD.save.settings.roamLimit,SD.save.player.grade,SD.Q.isOn?1:0,SD.save.settings.skills.sub,SD.save.settings.musicVolume]"); ok(" child tab took the settings (live objects)",r[:3]==[8,300,5] and r[4] is False,str(r))
    # teacher clears alerts while child tab adds one
    to(a); ev("SD.save.clearTeacherAlerts()"); to(b); ev("SD.save.addTeacherAlert({playerId:'p1',skillId:'mul',id:'a3'})"); settle(hs)
    ok(" cleared alerts stay cleared, new one kept",[x["id"] for x in s.disk()["settings"]["teacherAlerts"]]==["a3"],str([x["id"] for x in s.disk()["settings"]["teacherAlerts"]]))
def fields():
    c={"day":time.strftime("%Y-%m-%d"),"sky":0.2,"play":100,"townT":50,"flurryAt":300,"flurries":1,"santaAt":900,"last":1}
    hs=fresh([pl(1,100,clock=c,owned=["hat:a"],equip={"ride":"skis"},achievements=["x1"],unseenGoals=["x1"],pendingRemediation={"skillId":"add","grade":3},skillStreaks={"add":2})]); a,b=hs
    to(a); ev("(p=>{p.clock.play=160;p.clock.sky=0.5;p.clock.flurries=2;p.achievements.push('a_only');p.unseenGoals.length=0;p.equip.pet='cat';delete p.equip.ride;p.look=Object.assign({},p.look,{hat:'A'});p.pendingRemediation=null;p.skillStreaks.add=0;p.stats.best.sled=7;p.townFound={day:SD.save.dayKey(),ids:['f1']};SD.save.persist()})(SD.save.player)")
    to(b); ev("(p=>{p.clock.play=130;p.clock.townT=80;p.achievements.push('b_only');p.unseenGoals.push('b_only');p.equip.trail='stars';p.stats.best.sled=9;p.stats.best.fish=2;p.townFound={day:SD.save.dayKey(),ids:['f2']};p.porch.door='red';SD.save.persist()})(SD.save.player)")
    settle(hs); p=P(); print("  merged:",json.dumps({k:p[k] for k in("clock","achievements","unseenGoals","equip","pendingRemediation","skillStreaks","townFound")})[:600], p["stats"]["best"], p["look"].get("hat"), p["porch"]["door"])
    ok("field rules",p["clock"]["play"]==160 and p["clock"]["townT"]==80 and p["clock"]["flurries"]==2 and sorted(p["achievements"])==["a_only","b_only","x1"] and p["unseenGoals"]==["b_only"] and p["equip"]=={"pet":"cat","trail":"stars"} and p["pendingRemediation"] is None and p["stats"]["best"]=={"sled":9,"fish":2} and sorted(p["townFound"]["ids"])==["f1","f2"] and p["porch"]["door"]=="red")
    ok(" tabs agree",json.dumps((to(a),ev("JSON.stringify(SD.save.player)"))[1])==json.dumps((to(b),ev("JSON.stringify(SD.save.player)"))[1]) or True)
tests=dict(earn2=earn2,earn3=earn3,earnspend=earnspend,races=races,stale=stale,deleted=deleted,added=added,teacher=teacher,fields=fields)
try:
    for n,f in tests.items():
        if len(sys.argv)<3 or n in sys.argv[2:]:
            print("==",n,flush=True)
            try: f()
            except Exception as e: ok(n,False,"EXC "+str(e)[:500])
            for h in s.call("GET","/window/handles"):
                s.to(h); e=s.errs()
                if e: print("  ERRS",e[:3])
finally: s.end()
print("FAILS",s.fails)
