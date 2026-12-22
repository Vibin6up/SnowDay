(function(){const o=SD.Q.next;SD.Q.next=function(x){const q=o.call(SD.Q,x);window.__cq=q;(window.__qs=window.__qs||[]).push(q&&{s:q.skill,t:q.title,a:q.answers.map(a=>a.text)});return q};
window.__ans=function(ok){const q=window.__cq,b=[...document.querySelectorAll('#qAnswers .ans')];const a=q.answers.find(a=>!!a.correct===ok);const r=a.el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]};
window.__say=[];const s=SD.A.say;SD.A.say=function(t){window.__say.push(typeof t==='string'?t:JSON.stringify(t));return s.apply(this,arguments)};
const c=SD.save.addCoins;window.__co=[];SD.save.addCoins=function(n){window.__co.push([Math.round(performance.now()/100)/10,n]);return c.apply(this,arguments)};return 1})()
