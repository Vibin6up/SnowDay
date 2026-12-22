from mk import *
own=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile"]
hook="""(function(){const n=SD.Q.next,r=SD.Q.record;window.QQ=null;window.RC=0;SD.Q.next=function(o){window.QQ=n.call(SD.Q,o);return QQ;};SD.Q.record=function(a,b,c,d){RC++;window.QL=QQ;window.QQ=null;return r.call(SD.Q,a,b,c,d);};})()"""
end="document.querySelector('#results')&&(document.querySelector('#results').classList.contains('open')||!document.querySelector('#results').hidden)"
info="JSON.stringify({c:SD.E.renderer.info.render.calls,t:SD.E.renderer.info.render.triangles,g:SD.E.renderer.info.memory.geometries,tx:SD.E.renderer.info.memory.textures,b:document.getElementById('banner').getBoundingClientRect().toJSON(),act:[...document.querySelectorAll('#actions button')].map(b=>b.textContent+':'+Math.round(b.getBoundingClientRect().left)+','+Math.round(b.getBoundingClientRect().top)+','+Math.round(b.getBoundingClientRect().width)+'x'+Math.round(b.getBoundingClientRect().height))})"
S=[{"eval":hook}]
# sled selector + run (grade 3)
S+=[{"eval":"SD.App.startGame('sled')"},{"waitFor":"SD.Games.running()"},{"wait":2500},{"shot":"sled-1-start.jpg"},{"log":info},
 {"eval":"[...document.querySelectorAll('#actions button')].pop().click()"},{"waitFor":"window.QQ","timeout":40000},{"wait":1500},{"shot":"sled-2-ask.jpg"},{"log":info},{"log":"QQ.title+' | '+QQ.answers.map(a=>a.text)"},
 {"drag":[[500,500],[900,500]],"steps":10,"stepMs":30},{"waitFor":"RC>0","timeout":60000},{"wait":500},{"shot":"sled-3-after.jpg"},{"wait":4500},{"shot":"sled-4-mid.jpg"},{"log":info},
 {"eval":"window.SD_x=SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1500}]
# snowball
S+=[{"eval":"RC=0;QQ=null;SD.App.startGame('snowball')"},{"waitFor":"SD.Games.running()"},{"wait":2500},{"shot":"snow-1-build.jpg"},{"log":info},{"eval":"document.querySelector('#actions button').click()"},{"waitFor":"document.querySelector('#gameChips .sb-ammo')&&!document.querySelector('#gameChips [data-id=time]').textContent.includes('1:00')","timeout":60000},{"wait":4000},
 {"down":[640,300]},{"move":[700,290]},{"wait":400},{"shot":"snow-2-aim.jpg"},{"up":[700,290]},{"wait":600},{"shot":"snow-3-throw.jpg"},{"log":info},
 {"key":"s","hold":2500},{"shot":"snow-4-duck.jpg"},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1500}]
S+=[{"eval":"RC=0;QQ=null;SD.App.startGame('skating')"},{"waitFor":"window.QQ","timeout":40000},{"wait":2500},{"shot":"skate-1-ask.jpg"},{"log":info},{"key":"ArrowUp","hold":1500},{"wait":300},{"shot":"skate-2-mid.jpg"},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1500}]
S+=[{"eval":"RC=0;QQ=null;SD.App.startGame('delivery')"},{"waitFor":"SD.Games.running()"},{"wait":2500},{"shot":"del-1-start.jpg"},{"wait":7000},{"shot":"del-2-trail.jpg"},{"waitFor":"window.QQ","timeout":60000},{"wait":2000},{"shot":"del-3-ask.jpg"},{"log":info},{"waitFor":"RC>0","timeout":60000},{"wait":600},{"shot":"del-4-after.jpg"},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1500}]
S+=[{"eval":"RC=0;QQ=null;SD.App.startGame('fishing')"},{"waitFor":"window.QQ","timeout":40000},{"wait":3000},{"shot":"fish-1-ask.jpg"},{"log":info},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000}]
run("shots1",S,w=1366,h=768,owned=own,timeout=900)
