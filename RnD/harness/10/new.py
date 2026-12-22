import json
st=[{"waitFor":"window.SD&&SD.App"},{"wait":1500},
{"eval":"window.gt=0;SD.E.onUpdate(d=>{window.gt+=d});window.says=[];const os=SD.A.say;SD.A.say=function(t){says.push([Math.round(gt*10)/10,String(t).slice(0,90)]);return os.apply(this,arguments)};window.toasts=[];const ot=SD.UI.toast;SD.UI.toast=function(t){toasts.push([Math.round(gt*10)/10,t]);return ot.apply(this,arguments)};window.taps=0;document.addEventListener('click',()=>taps++,true);document.querySelector('#newBtn').click()"},{"wait":1200},
{"eval":"'MAYA'.split('').forEach(c=>Array.from(document.querySelectorAll('#create button')).find(b=>b.textContent.trim()===c).click())"}]
for i in range(7):
    st+=[{"wait":700},{"shot":f"n1{i}-page.jpg"},{"log":"document.querySelector('#createGo').textContent.trim()"},{"click_js":0}]
    st.pop(); st+=[{"eval":"document.querySelector('#createGo').click()"}]
st+=[{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"log":"['taps',taps,'gt',gt]"},{"wait":2500},{"shot":"n20-intro.jpg"},
{"waitFor":"!SD.Town.isIntro||!SD.Town.isIntro()","timeout":60000},{"log":"['intro end gt',gt, SD.Town.test.state()]"},{"wait":2500},{"shot":"n21-first-control.jpg"},
{"eval":"SD.Town.test.state()","print":True},
{"key":"ArrowUp","hold":3000},{"shot":"n22-after-up-3s.jpg"},{"log":"SD.Town.test.state()"},
{"click":[683,430]},{"wait":2500},{"shot":"n23-tapwalk.jpg"},{"log":"SD.Town.test.state()"},
{"log":"says"},{"log":"toasts"},{"log":"[SD.save.player.grade,SD.save.player.coins,SD.save.player.name,SD.save.player.achievements]"}]
json.dump({"w":1366,"h":768,"outDir":"shots/review/audit-10","steps":st},open("/tmp/claude-1000/s/487352783984/scratchpad/10/new.json","w"))
