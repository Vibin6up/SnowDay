import json
from run import run
look = {"type": "girl", "grade": 3, "skin": 3, "hair": 1, "hairStyle": "long", "eyeStyle": "sparkle", "jacket": 5, "jacketStyle": "parka", "backpack": "classic", "scarf": "striped", "hat": "beanie_muffs", "faceItem": "glasses"}
seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 5000, "look": look}], "settings": {}}
pre = [{"eval": "window.SD_TOWN_TEST={noIntro:true}"}, {"eval": "document.querySelector('#playerGrid button').click()"}, {"waitFor": "SD.App.mode==='hub'", "timeout": 20000}, {"wait": 2500}]
FULL = {"hairStyle":"long","hat":"beanie_muffs","faceItem":"glasses","scarf":"striped","backpack":"classic","jacketStyle":"parka"}
BARE = {"hairStyle":"buzz","hat":"none","faceItem":"none","scarf":"none","backpack":"none","jacketStyle":"puffer"}
MAX = {"hairStyle":"curls","hat":"aurora_crown","faceItem":"goggles","scarf":"striped","backpack":"gingerhouse","jacketStyle":"star_cloak"}
steps = [
 {"log": "(function(){var o={};[['bare',%s],['full',%s],['max',%s],['suit',{suit:'reindeer'}]].forEach(function(a){[0,1,2].forEach(function(l){var r=H.tris(a[1],l);o[a[0]+'_L'+l]=[r.meshes,r.calls,r.tris,r.verts]})});return o})()" % (json.dumps(BARE), json.dumps(FULL), json.dumps(MAX))},
 {"log": "(function(){var r=H.tris(%s,0,'snowmobile'),r2=H.tris(%s,0,'reindeer');return [r,r2]})()" % (json.dumps(FULL), json.dumps(FULL))},
 {"log": "(function(){var s=H.scene,n=0,sh=0;s.traverse(function(o){if(o.isLight){n++;if(o.castShadow)sh++}});return [n,sh,SD.E.renderer.shadowMap.enabled]})()"},
 {"cdp": ["Emulation.setCPUThrottlingRate", {"rate": 4}]},
 {"log": "(function(){var k=H.getKid(0),A=%s,B=%s,t0=performance.now(),n=12;for(var i=0;i<n;i++){k.setLook(Object.assign({},H.BASE,i%%2?A:B))}var t1=performance.now();for(var i=0;i<40;i++){k.blink=!k.blink;k.redrawFace()}var t2=performance.now();k.setLook(Object.assign({},H.BASE,A));for(var i=0;i<3000;i++)k.update(1/60);var t3=performance.now();var k1=H.getKid(1);for(var i=0;i<3000;i++)k1.update(1/60);var t4=performance.now();var k2=H.getKid(2);for(var i=0;i<600;i++){k2.update(1/60);k2.rig.updateMatrixWorld(true)}var t5=performance.now();for(var i=0;i<n;i++){k.setLook(Object.assign({},H.BASE,A,{hat:i%%2?'beanie':'crown'}))}var t6=performance.now();return {setLook_full_ms:(t1-t0)/n,redrawFace_ms:(t2-t1)/40,update_L0_ms:(t3-t2)/3000,update_L1_ms:(t4-t3)/3000,update_skin_L2_ms:(t5-t4)/600,setLook_hatOnly_ms:(t6-t5)/n}})()" % (json.dumps(FULL), json.dumps(BARE))},
 {"cdp": ["Emulation.setCPUThrottlingRate", {"rate": 1}]},
 {"eval": "H.hide()"}, {"wait": 800},
 {"log": "[SD.E.renderer.info.render.calls, SD.E.renderer.info.render.triangles, SD.E.renderer.info.memory.geometries, SD.E.renderer.info.memory.textures]"},
 {"eval": "SD.Town.test.fakeRemotes(10)"}, {"wait": 3000},
 {"log": "[SD.E.renderer.info.render.calls, SD.E.renderer.info.render.triangles, SD.E.renderer.info.memory.geometries, SD.E.renderer.info.memory.textures]"},
 {"shot": "perf-town-10remotes.jpg"},
 {"eval": "SD.Town.test.lod(10,10)"}, {"wait": 2500},
 {"log": "[SD.E.renderer.info.render.calls, SD.E.renderer.info.render.triangles, SD.E.renderer.info.memory.geometries, SD.E.renderer.info.memory.textures]"},
 {"eval": "SD.Town.test.fakeRemotes(0)"}, {"wait": 800},
 {"eval": "document.getElementById('closetBtn').click()"}, {"waitFor": "SD.App.mode==='closet'", "timeout": 10000}, {"wait": 2500},
 {"log": "Array.from(document.querySelectorAll('#ctabs button')).map(function(b){return b.textContent})"},
 {"shot": "ux-closet-clothes.jpg"},
 {"eval": "document.querySelectorAll('#ctabs button')[2].click()"}, {"wait": 2500}, {"shot": "ux-closet-extras.jpg"},
 {"log": "(function(){var p=document.getElementById('cpages');return [p.scrollHeight,p.clientHeight,document.querySelectorAll('#cpages .tile.locked').length,document.querySelectorAll('#cpages .tile').length]})()"},
]
run("perf", steps, seed=seed, pre=pre)
