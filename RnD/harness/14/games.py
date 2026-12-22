from lib import *
G=["snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery"]
ST=r"""window.S=(id)=>{const q=document.querySelector('#qCard').classList.contains('open');const sc=document.querySelector('.scan-focus');const vis=e=>{const r=e.getBoundingClientRect();return r.width>1&&!e.closest('[hidden]')&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'};
const b=[...document.querySelectorAll('button')].filter(vis).filter(e=>!e.closest('#qCard')&&!e.closest('#dock')).map(e=>{const r=e.getBoundingClientRect();return (e.id||e.getAttribute('aria-label')||e.textContent.trim()).slice(0,14)+' '+Math.round(r.width)+'x'+Math.round(r.height)+(r.bottom>innerHeight+2||r.right>innerWidth+2?' CUT':'')});
const fs=s=>{const e=document.querySelector(s);return e&&vis(e)?parseInt(getComputedStyle(e).fontSize):'-'};
return id+' mode='+SD.App.mode+' qcard='+q+' scan='+(sc?(sc.id||sc.textContent.trim().slice(0,14)):'none')+' banner['+fs('#bannerText')+']="'+(document.querySelector('#bannerText').textContent||'').slice(0,50)+'" sr="'+(document.querySelector('#srLive').textContent||'').slice(0,60)+'" btns='+b.join(', ')}"""
def game(m,g,wait=7000):
    return [{"eval":f"SD.App.startGame('{g}');1"},{"wait":wait},{"eval":f"S('{g}')","print":True},{"shot":f"g-{m}-{g}.jpg"},{"eval":"SD.Games.quit();1"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1200}]
MODES={"default":{},"xlarge":{"largePrint":"xlarge"},"switch":{"switchScan":1500},"blind":{"blind":True}}
for m in sys.argv[1:]:
    S=ENTER+[{"eval":ST+";1"}]
    for g in G: S+=game(m,g)
    print("=== "+m); print(run("g-"+m,S,seed(MODES[m],unlockAllGames=True,roamLimit=0),timeout=400))
