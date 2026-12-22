from lib import *
st=[{"wait":15000},{"eval":"window.a=SD.E.getTimeOfDay().toFixed(3);SD.App.startGame('cocoa')"},{"waitFor":"SD.Games.running()","timeout":15000},{"wait":1200},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500},{"log":"'tod before game '+a+' after '+SD.E.getTimeOfDay().toFixed(3)"},
{"eval":"SD.E.setTimeOfDay(0.5);SD.App.enterLodge()"},{"waitFor":"SD.App.mode==='lodge'","timeout":15000},{"wait":1500},{"eval":"document.getElementById('homeBtn').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500},{"log":"'tod 0.5 then lodge then town '+SD.E.getTimeOfDay().toFixed(3)"}]
run("tod",st)
