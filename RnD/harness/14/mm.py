from lib import *
modes={"default":{},"large":{"largePrint":"large"},"xlarge":{"largePrint":"xlarge"},"contrast":{"highContrast":True},"colorblind":{"colorblind":True},"dyslexia":{"dyslexia":True},"captions":{"captions":True}}
for m in (sys.argv[1:] or modes):
    a=modes[m]
    S=ENTER+[{"eval":PROBE+"1"},L(m+":hub"),{"shot":m+"-hub.jpg"},{"eval":"document.body.className","print":True}]
    S+=card("m3_time1")+[L(m+":card-clock"),{"shot":m+"-card-clock.jpg"}]+CLOSE
    S+=card("m2_coins",2)+[L(m+":card-coins"),{"shot":m+"-card-coins.jpg"}]+CLOSE
    S+=[{"eval":"window.__lq=(()=>{for(const s of SD.Q.realSkills()){if(s.subject!=='ela')continue;for(const g of s.grades)for(let k=0;k<8;k++){const q=SD.Q.fromSkill(s.id,g);if(q&&q.answers.some(a=>String(a.text).length>40))return q}}})();window.__n=window.__n||SD.Q.next;SD.Q.next=()=>window.__lq;SD.Q.round({count:1});1"},{"wait":900},L(m+":card-long"),{"shot":m+"-card-long.jpg"},{"eval":"(()=>{const b=document.querySelector('#qBoardBtn');return 'boardBtn hidden='+b.hidden})()","print":True}]+CLOSE
    S+=card("m3_time1")+[{"eval":"document.querySelector('#qBoardBtn').click();1"},{"wait":900},L(m+":board"),{"shot":m+"-board.jpg"},{"eval":"SD.Whiteboard.close();1"}]+CLOSE
    S+=[{"eval":"SD.UI.openSettings();1"},{"wait":500},{"eval":"'1225'.split('').forEach(k=>document.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true})));1"},{"wait":900},L(m+":settings"),{"shot":m+"-settings.jpg"},{"eval":"document.querySelector('#settingsClose').click();1"},{"wait":400}]
    S+=[{"eval":"document.querySelector('#closetBtn').click();1"},{"wait":3000},L(m+":creator"),{"shot":m+"-creator.jpg"},{"eval":"document.querySelector('#createBack').click();1"},{"waitFor":"SD.App.mode==='hub'","timeout":30000},{"wait":1500}]
    S+=[{"eval":"SD.App.enterLodge();1"},{"wait":5000},L(m+":lodge"),{"shot":m+"-lodge.jpg"}]
    S+=[{"eval":"SD.E&&document.querySelector('#lodgeJumpBtn');SD.App.mode"}]
    S=[x for x in S]
    S+=[{"eval":"document.querySelector('#homeBtn').click();1"},{"waitFor":"SD.App.mode==='hub'","timeout":30000},{"wait":1500},{"eval":"SD.App.startGame('fishing');1"},{"wait":4000},{"eval":"SD.Games.finish({title:'Nice fishing!',lines:['3 of 5 right!','Best catch: a big trout'],earned:12,right:3,total:5,score:3});1"},{"wait":3500},L(m+":results"),{"shot":m+"-results.jpg"}]
    print(run("mm-"+m,S,seed(a)))
