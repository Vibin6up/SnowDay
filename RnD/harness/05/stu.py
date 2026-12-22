from common import *
G=int(sys.argv[1]); N=int(sys.argv[2])
P={"porch":{"jingle":{"bpm":88,"inst":"sleigh","root":72,"steps":[4,None,4,None,2,None,0,None]}}} if len(sys.argv)>3 else None
b=B(G,coins=0,player=P); b.ev(open('hook.js').read()); b.ev("window.SD_STUDIO_TEST={}")
print('porch before',b.ev("SD.save.player.porch.jingle"))
b.ev("SD.App.startGame('studio')"); T0=time.time()
for i in range(3): q(b,i<N,'studio-q.jpg' if i==0 and N==3 else None)
b.wf("SD_STUDIO_TEST.state.phase==='compose'"); time.sleep(1); print('compose',round(time.time()-T0,1),b.ev("SD_STUDIO_TEST.state")); b.shot(f'studio-compose-g{G}-{N}.jpg')
if P is None:
    b.click(*b.ev(ctr("document.querySelectorAll('.bs-cell')[3]"))); b.click(700,330); time.sleep(.3)
    print('dock',b.ev("(()=>{const d=document.querySelector('.bs-dock').getBoundingClientRect(),g=document.querySelector('.bs-cell').getBoundingClientRect(),w=document.querySelector('.bs-dock');return {top:d.top,bot:d.bottom,cell:[g.width,g.height],overflow:[w.scrollHeight,w.clientHeight]}})()"))
    ck(b,"[...document.querySelectorAll('.bs-btn')].find(x=>/Idea/.test(x.textContent))"); time.sleep(1.5); b.shot(f'studio-play-g{G}-{N}.jpg')
    # pause exploit: open the Leave? dialog
    ck(b,"document.getElementById('homeBtn')"); time.sleep(.5); t1=b.ev("SD_STUDIO_TEST.state.timeLeft"); time.sleep(3); print('timer while Leave dialog open',t1,b.ev("SD_STUDIO_TEST.state.timeLeft"),'still playing',b.ev("SD_STUDIO_TEST.state.playing")); b.shot(f'studio-leave-g{G}.jpg')
    ck(b,"[...document.querySelectorAll('#confirm button')].find(x=>!/Leave/.test(x.textContent))"); time.sleep(.5)
    ck(b,"document.querySelector('.bs-save')"); 
else:
    b.ev("window.SD_STUDIO_TEST.time=60")
    ck(b,"document.querySelector('.bs-save')")
b.wf("!document.getElementById('results').hidden",20); time.sleep(2); b.shot(f'studio-results-g{G}-{N}.jpg')
print('END',round(time.time()-T0,1),b.coins(),b.ev("__co"),b.ev("document.getElementById('results').innerText"),'porch after',b.ev("SD.save.player.porch.jingle")); b.logs(); b.close()
