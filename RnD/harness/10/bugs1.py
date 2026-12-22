from lib import *
st=[
# yard purchase via lodge
{"eval":"SD.App.enterLodge()"},{"waitFor":"SD.App.mode==='lodge'","timeout":15000},{"wait":2500},
{"eval":"SD.Lodge.go('porch')"},{"waitFor":"vis('create')","timeout":20000},{"wait":1000},
{"eval":"window.b0=SD.save.player.coins;Array.from(document.querySelectorAll('#create .shop-card')).find(c=>/Giant Inflatable Snowman/.test(c.textContent)).querySelector('[data-go]').click()"},{"wait":600},
{"log":"document.getElementById('cfHead').textContent+' / '+document.getElementById('cfText').textContent"},
{"eval":"document.getElementById('cfYes').click()"},{"wait":1200},
{"log":"['coins',b0,SD.save.player.coins,'porch',SD.save.player.porch.spots,SD.save.player.porch.yardProp,SD.save.player.owned,toasts]"},
{"log":"SD.save.player.achievements"},
{"log":"Array.from(document.querySelectorAll('#create .shop-card')).find(c=>/Giant Inflatable Snowman/.test(c.textContent)).textContent"},
{"eval":"Array.from(document.querySelectorAll('#create .shop-card')).find(c=>/Giant Inflatable Snowman/.test(c.textContent)).querySelector('[data-go]').click()"},{"wait":400},
{"log":"['after Equip in Yard',SD.save.player.porch.spots,toasts.slice(-1)]"}
]
run("bugs1",st,seed(coins=500))
# brain boost
st=[{"log":"JSON.stringify(SD.App.roamState())"},{"wait":20000},{"log":"JSON.stringify(SD.App.roamState())"},
{"eval":"SD.App.startGame('sled')"},{"waitFor":"SD.Games.running()","timeout":15000},{"wait":1500},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500},
{"log":"'after enter+quit '+JSON.stringify(SD.App.roamState())"},
{"wait":100},{"log":"'vis yard chooser + WASD'"},
{"eval":"SD.Town.test.place(-4.6,-38,3.14);SD.UI.openYardSpot('lawnLeft','Left Front Lawn',()=>{});window.p0=JSON.stringify([SD.Town.test.state().x,SD.Town.test.state().z])"},{"wait":300},{"key":"ArrowDown","hold":1500},
{"log":"[p0,SD.Town.test.state().x,SD.Town.test.state().z,vis('yardSpotModal'),SD.E.paused]"},{"key":"Escape","hold":50},{"wait":200},{"log":"'yard modal after Esc '+vis('yardSpotModal')"},{"eval":"document.getElementById('ysClose').click()"},
{"eval":"SD.App.resetRoam();window.g0=gt"},{"wait":1000},
{"waitFor":"vis('roamModal')","timeout":200000},{"log":"['roam opened after',gt-g0,toasts,SD.save.player.coins, SD.Town.test.state().squall]"},
{"key":"Escape","hold":50},{"wait":300},{"log":"'modal after Esc '+vis('roamModal')+' tiles '+document.querySelectorAll('#roamGames button').length"},
{"eval":"document.querySelectorAll('#roamGames button')[0].click()"},{"waitFor":"SD.Games.running()","timeout":15000},{"wait":1500},{"eval":"SD.Games.quit()"},{"waitFor":"vis('roamModal')","timeout":15000},{"log":"document.getElementById('roamTitle').textContent+JSON.stringify(SD.App.roamState())"}
]
run("roam",st,seed(coins=0))
