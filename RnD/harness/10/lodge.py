from lib import *
yes=[{"waitFor":"vis('create')||vis('confirm')","timeout":25000},{"eval":"if(vis('confirm'))document.getElementById('cfYes').click()"},{"wait":1800}]
cnt="Array.from(document.querySelectorAll('#create .shop-card,#create .ride,#create .tile')).length+' cards, scroll '+(()=>{let m=0;document.querySelectorAll('#create *').forEach(e=>{if(e.scrollHeight-e.clientHeight>m&&getComputedStyle(e).overflowY!=='visible'&&e.clientHeight>200)m=e.scrollHeight/e.clientHeight});return m.toFixed(1)})()+' screens, tabs '+Array.from(document.querySelectorAll('#create [role=tab],#create .ctab')).filter(b=>b.offsetParent).map(b=>b.textContent.trim()).join('/')"
close=[{"eval":"document.getElementById('createBack').click()"},{"wait":900}]
st=[{"eval":"window.g0=gt;SD.App.enterLodge()"},{"waitFor":"SD.App.mode==='lodge'","timeout":15000},{"wait":3000},{"shot":"l01-lodge.jpg"},{"log":"'entered '+(gt-g0).toFixed(1)"}]
for i,x in enumerate(["suits","pets","emotes","rides","porch"]):
    st+=[{"eval":"window.g1=gt;SD.Lodge.go('%s').then(()=>{window.g2=gt});1"%x}]+yes+[{"shot":"l1%d-%s.jpg"%(i,x)},{"eval":"window.C1="+cnt+";1"},{"log":"'%s walk '+(g2-g1).toFixed(1)+' '+C1"%x}]+close
st+=[{"log":"'mode '+SD.App.mode+' create '+vis('create')+' hud '+vis('hud')"},
{"eval":"SD.Lodge.test.tap(14.3,-2.6)"},{"wait":5000},{"shot":"l20-parlor.jpg"}]
run("lodge",st,seed(grade=1,coins=30),nor=False)
A="JSON.stringify(SD.save.player.achievements.slice(-3))"
st=[{"eval":"SD.Ach.track('answer',{correct:true});SD.Town.emote('cheer')"},{"wait":300},{"eval":"SD.Town.setRide('skis')"},{"eval":"SD.Town.test.ramp(0)"},{"wait":2500},{"eval":"SD.Town.setRide('boots',true);SD.Town.test.creekJump()"},{"wait":2500},{"log":"JSON.stringify(SD.save.player.achievements)"},
{"eval":"SD.save.setPorch({spots:{lawnLeft:'none'}})"},{"log":"'yard_deco by clearing: '+SD.Ach.isUnlocked('yard_deco')"},
{"eval":"SD.Ach.track('game_finish',{gameId:'sled',stars:5,maxStars:5,perfect:true})"},{"log":"'refresher_hero without a lesson: '+SD.Ach.isUnlocked('refresher_hero')"},
{"eval":"SD.Ach.track('game_finish',{gameId:'snowman',stars:1,maxStars:5,right:0,total:5})"},{"log":"'snowman 0/5: '+SD.Ach.isUnlocked('snowman_art')"},
{"eval":"for(let i=0;i<3;i++)SD.save.player.pendingSync.push({type:'session',stars:5,maxStars:5});window.a=SD.Ach.progress('top_stars_3').cur;SD.save.player.pendingSync=[];window.b=SD.Ach.progress('top_stars_3').cur;1"},{"log":"'top stars before/after sync queue empties '+a+'/'+b"},
{"eval":"SD.Town.test.place(-90,-22,3);SD.Town.test.walkTo([-90,-24])"},{"wait":2000},{"log":"JSON.stringify(toasts.slice(-2))"},
{"eval":"SD.Town.setRide('boots',true);SD.Town.test.teleport('skating')"},{"wait":800},{"eval":"SD.Town.test.walkTo('skating')"},{"wait":2500},{"shot":"t10-locked-card.jpg"},
{"eval":"document.getElementById('tcPlay').click()"},{"wait":2500},{"log":"'locked skating button goes to '+SD.App.mode+' shop open '+vis('create')"}]
run("ach",st,seed(coins=10,owned=["ride:skates","ride:skis"]),nor=False)
