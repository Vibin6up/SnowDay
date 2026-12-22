from lib import *
pick="Array.from(document.querySelectorAll('#create .shop-card')).find(c=>/Giant Inflatable Snowman/.test(c.textContent))"
st=[{"eval":"SD.App.enterLodge()"},{"waitFor":"SD.App.mode==='lodge'","timeout":15000},{"wait":2500},
{"eval":"SD.Lodge.go('porch')"},{"waitFor":"vis('create')||vis('confirm')","timeout":20000},{"log":"'confirm on arrival '+vis('confirm')"},{"eval":"if(vis('confirm'))document.getElementById('cfYes').click()"},{"wait":1500},
{"eval":pick+".querySelector('[data-go]').click()"},{"wait":600},
{"log":"document.getElementById('cfHead').textContent+' / '+document.getElementById('cfText').textContent"},
{"eval":"document.getElementById('cfYes').click()"},{"wait":1200},
{"log":"JSON.stringify([SD.save.player.coins,SD.save.player.porch.spots,SD.save.player.porch.yardProp])"},{"log":"JSON.stringify([SD.save.player.owned,toasts,SD.save.player.achievements])"},
{"log":pick+".textContent.replace(/\\s+/g,' ')"},
{"eval":pick+".querySelector('[data-go]').click()"},{"wait":400},
{"log":"JSON.stringify([SD.save.player.porch.spots,toasts.slice(-1)])"},
{"eval":"SD.save.player.owned.push('yard:gold_snowglobe');1"},{"log":"JSON.stringify([!!SD.Town.YARD_SPOTS,!!SD.Town.HOME_SPOTS])"}]
run("b2",st,seed(coins=500),nor=False)
# santa income, free play 10 min: walk to each landed gift
st=[{"eval":"window.c0=SD.save.player.coins;window.g0=gt;window.log2=[];window.bot=setInterval(()=>{const s=SD.Town.test.state();if(s&&s.gift0&&!s.walking){const g=s.gift0;SD.Town.test.walkTo([g.x,g.z])}},500)"},{"wait":170000},{"log":"JSON.stringify([(gt-g0).toFixed(0),SD.save.player.coins-c0,toasts.map(t=>t[0]+' '+t[1].slice(0,30))])"},{"log":"JSON.stringify(SD.Town.test.state().gift0)"}]
run("santa",st,seed(coins=0,owned=["ride:skates"],equip={"ride":"skates"},settings={"roamLimit":0}))
