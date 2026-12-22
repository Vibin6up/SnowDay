from lib import *
F=r"""window.F=()=>{const e=document.activeElement;if(!e||e===document.body)return 'BODY';const s=getComputedStyle(e);const host=e.closest('.screen,#qCard,#dock,#hud,#create,.actions,#audioMixer,#townCard,#mathBoard,#lodgeDock,#gsPicker');const r=e.getBoundingClientRect();const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
return (e.id||e.getAttribute('aria-label')||e.textContent.trim().slice(0,18)||e.tagName)+'@'+(host?host.id||host.className:'-')+(s.outlineStyle!=='none'?'':' NOOUTLINE')+(top&&(top===e||e.contains(top))?'':' COVERED')};window.LOG=[];1"""
def tabs(tag,n):
    s=[{"eval":"window.LOG=[];document.activeElement&&document.activeElement.blur();1"}]
    for i in range(n): s+=[{"key":"Tab"},{"eval":"LOG.push(F());1"}]
    s+=[{"eval":f"'{tag}: '+LOG.join(' > ')","print":True}]
    return s
S=START+[{"eval":F},{"eval":"'title initial focus='+F()","print":True}]+tabs("title",8)+[{"shot":"kb-title.jpg"}]
# keyboard-only: create a character
S+=[{"eval":"document.querySelector('#newBtn').focus();1"},{"key":"Enter"},{"wait":2500},{"eval":"'after New: mode='+SD.App.mode+' focus='+F()","print":True}]+tabs("create",14)
for ch in "sam": S+=[{"key":ch}]
S+=[{"eval":"'name='+document.querySelector('.name-box')?.textContent","print":True},{"shot":"kb-create.jpg"},{"eval":"document.querySelector('#createGo').focus();1"}]
for i in range(8): S+=[{"key":"Enter"},{"wait":900},{"eval":"'mode='+SD.App.mode+' title='+(document.querySelector('#createTitle')?.textContent)+' focus='+F()","print":True}]
S+=[{"wait":5000},{"eval":"'mode='+SD.App.mode","print":True},{"shot":"kb-hub.jpg"}]+tabs("hub",12)
# walk by arrows
S+=[{"eval":"window.__p=SD.save.player;document.activeElement.blur();window.__k=SD.E.scene;1"},{"key":"ArrowUp","hold":1500},{"wait":600},{"shot":"kb-walk.jpg"},{"eval":"'card hidden='+document.querySelector('#townCard').hidden","print":True}]
# map by keyboard
S+=[{"eval":"document.querySelector('#mapBtn').focus();1"},{"key":"Enter"},{"wait":900},{"eval":"'map hidden='+document.querySelector('#townMap').hidden+' focus='+F()","print":True}]+tabs("map",10)+[{"key":"Escape"},{"wait":500},{"eval":"'after Esc map hidden='+document.querySelector('#townMap').hidden","print":True},{"shot":"kb-map.jpg"},{"eval":"document.querySelector('#tmClose').click();1"}]
for nm,btn,modal in [("goals","#goalsBtn","#goalsModal"),("emote","#emoteBtn","#emoteWheel"),("ride","#rideBtn","#rideWheel"),("mixer","#soundBtn","#audioMixer")]:
    S+=[{"eval":f"document.querySelector('{btn}').focus();1"},{"key":"Enter"},{"wait":700},{"eval":f"'{nm} open='+!document.querySelector('{modal}').hidden+' focus='+F()","print":True},{"key":"Tab"},{"eval":f"'{nm} tab1='+F()","print":True},{"key":"Escape"},{"wait":400},{"eval":f"'{nm} after Esc open='+!document.querySelector('{modal}').hidden","print":True},{"eval":f"(()=>{{const m=document.querySelector('{modal}');if(!m.hidden){{const c=m.querySelector('#goalsClose');c?c.click():m.hidden=true}}return 1}})()"}]
# leave-game confirm + question card
S+=[{"eval":"SD.App.startGame('fishing');1"},{"wait":4000},{"eval":"document.querySelector('#homeBtn').focus();1"},{"key":"Enter"},{"wait":700},{"eval":"'confirm open='+!document.querySelector('#confirm').hidden+' focus='+F()","print":True}]+tabs("confirm",4)+[{"key":"Escape"},{"wait":400},{"eval":"'confirm after Esc open='+!document.querySelector('#confirm').hidden","print":True},{"eval":"document.querySelector('#cfYes').click();1"},{"wait":5000},{"eval":"'mode='+SD.App.mode+' focus='+F()","print":True}]
S+=[{"eval":"SD.Q.round({count:1});1"},{"wait":800},{"eval":"'card focus='+F()","print":True}]+tabs("card",14)+[{"key":"1"},{"wait":300},{"eval":"'after key 1 feedback='+document.querySelector('#qFeed').textContent","print":True},{"eval":"SD.Q.cancel();1"}]
S+=[{"eval":"SD.UI.openSettings();1"},{"wait":500},{"eval":"'pin open focus='+F()","print":True}]+tabs("pin",16)
print(run("kb",S))
