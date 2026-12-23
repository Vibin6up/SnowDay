import sys; sys.path.insert(0,'.')
from drv import *
root=sys.argv[1] if len(sys.argv)>1 else 'new'
s=Sess(root); ev=s.ev; to=s.to; A=s.A; ok=s.ok
SH="/run/media/superinodez/SSD1/snow-day/snow-day/.claude/worktrees/agent-a4601c914afbe878c/shots/review/F-07-review/"
def closeothers():
    for h in s.call("GET","/window/handles"):
        if h!=A: s.to(h); s.close()
    s.to(A)
def wait(expr,t=40):
    t0=time.time()
    while time.time()-t0<t:
        try:
            if ev(expr): return True
        except Exception: pass
        time.sleep(.4)
    return False
click=lambda sel: ev(f"(e=>e?(e.click(),true):false)(document.querySelector({json.dumps(sel)}))")
def game(g,coins):
    ev(f"void SD.App.startGame('{g}')"); ok(f" game {g} starts",wait("SD.App.mode==='game'&&!document.getElementById('fade')?.classList.contains('on')",40)); time.sleep(2.5)
    ev(f"void SD.Games.finish({{coins:{coins},score:3,stars:5,title:'Done'}})"); ok("  results card",wait("!document.getElementById('results').hidden",30)); time.sleep(.5); click("#resGo"); ok("  back in town",wait("SD.App.mode==='hub'",40)); time.sleep(1)
def flow():
    closeothers(); s.go("/__blank",.2); ev("localStorage.clear()"); s.go()
    ok("title, no players",ev("SD.App.mode")=="title" and ev("SD.save.players.length")==0)
    click("#newBtn"); ok("creator opens",wait("SD.App.mode==='create'&&!document.getElementById('create').hidden",30)); time.sleep(1)
    for i in range(16):
        if ev("SD.App.mode")=="hub": break
        if ev("!!document.querySelector('#create .name-box .ph')"):
            for L in "REV": ev("[...document.querySelectorAll('#create .key')].find(b=>b.textContent===%s).click()"%json.dumps(L)); time.sleep(.15)
        click("#createGo"); time.sleep(1.0)
    ok("new player in town",wait("SD.App.mode==='hub'",40),str(ev("[SD.App.mode,SD.save.players.map(p=>p.name)]"))); time.sleep(2)
    s.shot(SH+"flow-town.png")
    for g,c in (("sled",140),("snowball",135),("fishing",145)): game(g,c)
    c0=ev("SD.save.player.coins"); print("  coins after three games",c0)
    click("#closetBtn"); wait("!document.getElementById('create').hidden",20); time.sleep(1); got=False
    for tabn in ("rides","extras","pets","porch","emotes","suits"):
        click('#create .tab[data-tab="%s"]'%tabn); time.sleep(1.0)
        if ev("!!document.querySelector('#create [data-go=buy]')"):
            print("  buying in tab",tabn, ev("document.querySelector('#create [data-go=buy]').parentElement.parentElement.innerText.replace(/\\n/g,' | ').slice(0,90)"))
            click("#create [data-go=buy]"); got=wait("!document.getElementById('confirm').hidden",8)
            if got: s.shot(SH+"flow-buy-confirm.png"); print("  dialog:",ev("document.getElementById('cfHead').textContent+' / '+document.getElementById('cfText').textContent")); click("#cfYes"); time.sleep(1.2)
            break
    st=ev("({coins:SD.save.player.coins,owned:SD.save.player.owned,disk:JSON.parse(localStorage.getItem('snowDay.v1')).players[0].owned,diskCoins:JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins})"); print("  after buy:",st)
    ok("shop purchase through the real dialog, on disk at once",got and len(st["owned"])>=1 and st["disk"]==st["owned"] and st["diskCoins"]==st["coins"] and st["coins"]<c0,str(st))
    s.shot(SH+"flow-after-buy.png")
    before=ev("JSON.stringify((p=>[p.name,p.coins,p.owned,p.stats.plays,p.stats.topStars,p.pendingSync.length,p.achievements.slice().sort()])(SD.save.player))")
    s.go(); after=ev("JSON.stringify((p=>[p.name,p.coins,p.owned,p.stats.plays,p.stats.topStars,p.pendingSync.length,p.achievements.slice().sort()])(SD.save.players[0]))")
    ok("reload: everything still there",before==after,before+" | "+after); print("  ",after[:300])
    ok(" title lists the player",ev("[...document.querySelectorAll('.pcard .nm')].map(e=>e.textContent)")==["Rev"]); s.shot(SH+"flow-title-after-reload.png")
    e=s.errs(); ok("no console errors in flow",not e,str(e[:3]))
def midgame():
    closeothers(); s.store({"players":[pl(1,100,name="Mid")],"settings":{"v":3,"qCount":5}}); s.go(); click(".pcard"); ok("in town",wait("SD.App.mode==='hub'",40)); time.sleep(1.5)
    B=s.tab(); to(B); s.go(); s.pick()
    to(A); ev("void SD.App.startGame('sled')"); wait("SD.App.mode==='game'",40); time.sleep(3)
    ev("SD.save.addCoins(3),0")
    to(B); ev("SD.save.addCoins(40),SD.save.recordAnswer('add',true,400),SD.save.settings.qCount=7,SD.save.updateAccess(SD.save.player,{largePrint:'large'}),SD.save.persist(),SD.save.flush()"); r=ev("SD.save.buy('ride:skis',60)")
    to(A); time.sleep(2.5)
    st=ev("({coins:SD.save.player.coins,hud:(document.getElementById('coinN')||document.querySelector('#coins,.coin-n,[id*=coin]')||{}).textContent,owned:SD.save.player.owned,q:SD.save.settings.qCount,mode:SD.App.mode,lp:SD.save.player.access.largePrint})"); print("  A mid-game after B's writes:",st)
    ok("mid-game merge: coins 100+3+40-60, item, settings arrive; game still running",r and st["coins"]==83 and st["owned"]==["ride:skis"] and st["q"]==7 and st["mode"]=="game",str(st))
    s.shot(SH+"midgame-after-merge.png")
    ev("void SD.Games.finish({coins:5,score:3,stars:5,title:'Done'})"); wait("!document.getElementById('results').hidden",30); time.sleep(.6)
    res=ev("[document.getElementById('resCoins').textContent,document.getElementById('resHead').textContent]"); print("  results card says:",res); s.shot(SH+"midgame-results.png")
    click("#resGo"); wait("SD.App.mode==='hub'",40); time.sleep(2.5)
    p=s.disk()["players"][0]; print("  session recorded:",p["pendingSync"][-1]); ok(" after game: coins 88, one game, both tabs' answers",p["coins"]==88 and p["stats"]["plays"].get("sled")==1 and p["stats"]["skills"].get("add")==[1,1],str((p["coins"],p["stats"]["plays"],p["stats"]["skills"])))
    # goTitle
    ev("SD.save.addCoins(1),SD.save.addCoins(2),0"); click("#homeBtn"); time.sleep(.8)
    if ev("!document.getElementById('confirm').hidden"): click("#cfYes")
    ok(" back at title",wait("SD.App.mode==='title'",30)); ok(" goTitle wrote what was waiting",s.disk()["players"][0]["coins"]==91,str(s.disk()["players"][0]["coins"]))
    for h in (A,B): to(h); e=s.errs(); ok(" no console errors",not e,str(e[:3]))
def leave():
    closeothers(); s.store({"players":[pl(1,100)],"settings":{"v":3}}); s.go(); s.pick(); B=s.tab(); to(B); s.go(); s.pick()
    ev("SD.save.addCoins(1),0"); time.sleep(.5); ev("SD.save.addCoins(10),SD.save.recordAnswer('add',true,300),0"); s.close(); to(A); time.sleep(.5)
    ok("real tab close writes what waits",s.disk()["players"][0]["coins"]==111,str(s.disk()["players"][0]["coins"]))
    B=s.tab(); to(B); s.go(); s.pick(); ev("SD.save.addCoins(1),0"); time.sleep(.5); ev("SD.save.addCoins(10),0"); s.call("POST","/url",{"url":s.O+"/__blank"}); time.sleep(.5)
    to(A); ok("navigating away writes what waits",s.disk()["players"][0]["coins"]==122,str(s.disk()["players"][0]["coins"]))
    to(B); s.go(); s.pick(); ev("SD.save.addCoins(1),0"); time.sleep(.6); ev("SD.save.addCoins(10),0"); time.sleep(.3)
    try: s.cdp("Page.crash")
    except Exception as e: print("  crash:",str(e)[:80])
    time.sleep(2.5); to(A); c=s.disk()["players"][0]["coins"]; ok("renderer crash 0.3 s after earning: loses only the coins not yet written (<2 s)",c in (123,133),"on disk %d (123 = the 10 coins of the last 0.3 s lost)"%c)
    to(A); ev("SD.save.sync()"); ok(" first tab still fine",ev("SD.save.player.coins")==c)
def rollover():
    closeothers(); good=json.dumps({"players":[pl(i,100+i) for i in range(1,31)],"settings":{"v":3,"qCount":8}})
    y=time.strftime("%Y-%m-%d",time.localtime(time.time()-86400))
    s.store(good[:-30],{"snowDay.v1.bak":y+"|"+good}); s.go(); time.sleep(1)
    t=ev("(document.getElementById('saveNotice')||{}).innerText"); print("  notice:",repr(t)); s.shot(SH+"corrupt-notice-1366x600.png")
    print("  title shows:",ev("document.getElementById('playerGrid').innerText.slice(0,90)"))
    ev("[...document.querySelectorAll('#saveNotice button')].find(b=>b.textContent==='OK').click()")   # the child taps OK
    ev("SD.save.players.push(SD.save.normPlayer({name:'New'})),SD.save.persist()"); time.sleep(3)
    s.go(); time.sleep(5)
    bak=ev("localStorage.getItem('snowDay.v1.bak')"); n=len(json.loads(bak[bak.index('|')+1:])["players"])
    ok("corrupt -> child taps OK, makes a player, page reloads: spare copy still has the 30 players",n==30,"players in spare copy now: %d; notice now: %s; restoreGood() -> %s"%(n,ev("(document.getElementById('saveNotice')||{}).innerText"),ev("SD.save.restoreGood()")))
    print("  corrupt copies kept:",ev("Object.keys(localStorage).filter(k=>k.includes('corrupt')).length"))
tests=dict(flow=flow,midgame=midgame,leave=leave,rollover=rollover)
try:
    for n,f in tests.items():
        if len(sys.argv)<3 or n in sys.argv[2:]:
            print("==",n,flush=True)
            try: f()
            except Exception as e: ok(n,False,"EXC "+str(e)[:500])
finally: s.end()
print("FAILS",s.fails)
