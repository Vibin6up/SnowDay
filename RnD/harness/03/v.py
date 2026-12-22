from run import *
from aud import AUD
import copy
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
pin=[{"eval":f"[...document.querySelectorAll('#pinKeys button')].find(b=>b.textContent.trim()==='{d}').click()"} for d in "1225"]
st=list(HUB)+[{"eval":AUD},{"eval":"void SD.Town.test.walkTo('rideshop')"},{"wait":25000},{"shot":"16-town-card.jpg"},{"log":"SD.Town.test.state().card"},{"eval":"document.querySelector('#tcNo').click()"},
{"eval":"void SD.UI.openSettings()"},{"wait":900}]+pin+[{"wait":1200},{"eval":"'settings '+JSON.stringify(__aud())","print":True},{"eval":"document.querySelector('#settingsScroll').scrollTop=9999"},{"wait":500},{"shot":"20-settings-end.jpg"},{"eval":"[...document.querySelectorAll('#ptable button')].map(b=>b.textContent).join('|')","print":True},{"eval":"[...document.querySelectorAll('#ptable button')].find(b=>/access|♿/i.test(b.textContent+b.getAttribute('aria-label'))).click()"},{"wait":900},{"shot":"20-access.jpg"}]
run('v',st,players=[P2])
sheet('v.jpg',['16-town-card.jpg','20-settings-end.jpg','20-access.jpg','60-map-768x1024.jpg'],w=780)
