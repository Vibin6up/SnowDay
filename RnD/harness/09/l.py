from mk import *
js="""(()=>{const Q=SD.Q,H={read:0,lead:0,live:0,wind:0,tear:0,close:0,bow:0,wound:0,dove:0,row:0,use:0,present:0,record:0,object:0,minute:0},ex={};let n=0;const S=new Set();Q.realSkills().forEach(s=>s.grades.forEach(g=>{for(let i=0;i<200;i++){const q=Q.fromSkill(s.id,g);if(!q)continue;S.add((q.speak||q.title)+' '+(q.speakChoices===false?'':q.answers.map(Q.choiceSay).join(' ')));}}));S.forEach(t=>{n++;for(const k in H)if(new RegExp('\\\\b'+k+'\\\\b','i').test(t)){H[k]++;ex[k]=ex[k]||t.slice(0,90);}});
const lens=[];return n+' '+JSON.stringify(H)+' '+JSON.stringify(ex)})()"""
js2="""(()=>{const out=[];for(const k of Object.keys(SD)){}const L=SD.StandardsLessons||SD.Lessons||SD.STANDARDS_LESSONS;return Object.keys(SD).join(',')+' | '+(L?JSON.stringify(L).length:'none')})()"""
js3="""(()=>{const q=[];const T=SD.TTS;let hit=0,tot=0;SD.Q.realSkills().forEach(s=>s.grades.forEach(g=>{const x=SD.Q.fromSkill(s.id,g);if(x){tot++;if(T.findPhrase(x.speak||x.title))hit++;}}));return 'question stems with a recorded clip: '+hit+' of '+tot})()"""
cfg([{"log":js},{"log":js2},{"log":js3}],'l')
