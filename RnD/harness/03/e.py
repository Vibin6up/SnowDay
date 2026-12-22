from run import *
click=lambda s:{"eval":f"document.querySelector('{s}').click()"}
def pin(): return [{"eval":f"[...document.querySelectorAll('#pinKeys button')].find(b=>b.textContent.trim()==='{d}').click()"} for d in "1225"]
st=list(HUB)
def s(n,*a,w=1200):
    global st
    st+=list(a)+[{"wait":w},{"shot":n}]
s("20-map.jpg",click('#mapBtn'),w=2000); st+=[click('#tmClose')]
s("20-emotes.jpg",click('#emoteBtn')); st+=[click('#emoteBtn')]
s("20-rides.jpg",click('#rideBtn')); st+=[click('#rideBtn')]
s("20-goals.jpg",click('#goalsBtn')); 
s("20-goals-scrolled.jpg",{"eval":"(function(){const e=[...document.querySelectorAll('*')].filter(e=>e.offsetParent&&e.scrollHeight>e.clientHeight+60&&getComputedStyle(e).overflowY==='auto');e.forEach(x=>x.scrollTop=400);return e.map(x=>x.id+'.'+x.className)})()","print":True})
st+=[{"eval":"(function(){const b=[...document.querySelectorAll('button[aria-label^=Close]')].filter(b=>b.offsetParent);b.forEach(x=>x.click());return b.length})()","print":True},{"wait":500}]
s("20-sound.jpg",click('#soundBtn')); st+=[click('#soundBtn')]
s("20-grade-pin.jpg",click('#gsPill'))
st+=pin(); s("20-grade-picker.jpg"); st+=[click('#gsDone')]
s("20-toast.jpg",{"eval":"SD.UI.toast('Looking good!')"},w=350); st+=[{"wait":2500}]
s("20-yardspot.jpg",{"eval":"SD.UI.openYardSpot('lawnCenter','Front lawn',()=>{})"}); st+=[click('#ysClose')]
s("20-brainboost.jpg",{"eval":"SD.App.triggerRoamModal()"}); s("20-brainboost-retry.jpg",{"eval":"document.querySelector('#roamModal').hidden=true;SD.App.triggerRoamModal(true)"}); st+=[{"eval":"document.querySelector('#roamModal').hidden=true;SD.E.paused=false"}]
s("20-settings.jpg",{"eval":"void SD.UI.openSettings()"}); st+=pin(); s("20-settings-1.jpg",w=1500)
for i in range(1,5): s(f"20-settings-{i+1}.jpg",{"eval":f"document.querySelector('#settingsScroll').scrollTop={i}*520"},w=400)
st+=[{"log":"document.querySelector('#settingsScroll').scrollHeight"}]
run('e',st)
