import json, sys
from run import run
grade = int(sys.argv[1]); games = sys.argv[2:]
look = {"type": "girl", "grade": grade, "skin": 3, "hair": 1, "hairStyle": "puffs", "eyeStyle": "sparkle", "jacket": 5, "pants": 0, "boots": 2, "mouth": "smile",
        "jacketStyle": "parka", "backpack": "classic", "scarf": "striped", "hat": "earmuffs", "faceItem": "glasses"}
seed = {"players": [{"id": "p1", "name": "Maya", "grade": grade, "subject": "both", "coins": 5000, "look": look}], "settings": {}}
pre = [{"eval": "window.SD_TOWN_TEST={noIntro:true}"}, {"eval": "document.querySelector('#playerGrid button').click()"}, {"waitFor": "SD.App.mode==='hub'", "timeout": 20000}, {"wait": 2500}]
steps = [{"log": "[SD.App.kid.look.grade, H.screenH(), SD.E.renderer.info.render.calls, SD.E.renderer.info.render.triangles, SD.App.kid.speed]"}]
INS = "H.inset([{az:0.5,d:%s,x:1010,y0:60,w:340,h:330,label:'kid close-up front'},{az:1.57,d:%s,x:1010,y0:400,w:340,h:330,label:'side'}])"
if "hub" in games:
    steps += [{"shot": "game-g%d-hub.jpg" % grade}]
for gid in [g for g in games if g != "hub"]:
    steps += [{"eval": "SD.App.startGame('%s')" % gid}, {"wait": 6500}, {"log": "[SD.App.mode, H.screenH()]"}, {"eval": INS % (5.5, 5.5)}, {"wait": 120}, {"shot": "game-g%d-%s.jpg" % (grade, gid)}, {"eval": "H.hide()"},
              {"eval": "(function(){var b=document.getElementById('homeBtn'); if(b) b.click(); return 1})()"}, {"wait": 1200},
              {"eval": "(function(){var bs=Array.from(document.querySelectorAll('button')).filter(function(b){return b.offsetParent&&/leave|quit|yes|exit|go back|town/i.test(b.textContent)}); if(bs[0]) bs[0].click(); return bs.map(function(b){return b.textContent}).join('|')})()", "print": True},
              {"waitFor": "SD.App.mode==='hub'", "timeout": 12000}, {"wait": 1500}, {"eval": "H.show()"}]
run("game_g%d" % grade, steps, seed=seed, pre=pre)
