from lib import *
S=ENTER+[{"cdp":["Emulation.setEmulatedVisionDeficiency",{"type":"deuteranopia"}]}]
S+=card("m3_time1")+[{"eval":"SD.save.player;document.querySelector('.ans').click();1"},{"wait":900},{"shot":"cbsim-card.jpg"}]+CLOSE
for g in ["sled","fishing","skating","delivery"]:
    S+=[{"eval":f"SD.App.startGame('{g}');1"},{"wait":6000}]
    if g in ("sled",): S+=[{"eval":"[...document.querySelectorAll('button')].find(b=>/Go!/.test(b.textContent)).click();1"},{"wait":9000}]
    if g=="delivery": S+=[{"wait":5000}]
    S+=[{"shot":f"cbsim-{g}.jpg"},{"eval":"SD.Games.quit();1"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1200}]
S+=[{"eval":"document.querySelector('#closetBtn').click();1"},{"wait":3500},{"shot":"cbsim-closet.jpg"}]
print(run("cb",S,seed({"colorblind":False},roamLimit=0,unlockAllGames=True),timeout=200))
