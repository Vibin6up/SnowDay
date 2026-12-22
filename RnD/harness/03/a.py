from run import *
st=[{"waitFor":"window.SD&&SD.App"},{"wait":3000},{"shot":"01-title-empty.jpg"},{"eval":"document.querySelector('#newBtn').click()"},{"wait":1500},{"shot":"02-create-1.jpg"},
{"log":"[...document.querySelectorAll('#ctabs button')].map(b=>b.textContent)"}]
for i in range(2,8):
    st+=[{"eval":"(function(){const i=document.querySelector('#cpages input');if(i&&!i.value){i.value='Maya';i.dispatchEvent(new Event('input',{bubbles:true}))}document.querySelector('#createGo').click()})()"},{"wait":1100},{"shot":f"02-create-{i}.jpg"},{"log":"SD.App.mode+' '+document.querySelector('#createTitle').textContent"}]
st+=[{"wait":1500},{"shot":"03-intro-a.jpg"},{"wait":3000},{"shot":"03-intro-b.jpg"},{"wait":5000},{"shot":"03-intro-c.jpg"},{"wait":8000},{"shot":"03-first-hub.jpg"}]
run('a',st,players=[])
