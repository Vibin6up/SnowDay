import json,sys,subprocess
S='/tmp/claude-1000/s/487352783984/scratchpad/15';R='/run/media/superinodez/SSD1/snow-day/snow-day'
rate=int(sys.argv[1])
look={"type":"girl","grade":3,"skin":3,"hair":1,"hairStyle":"puffs","jacket":5,"pants":0,"boots":2,"mouth":"smile"}
seed={"players":[{"id":"p1","name":"Maya","grade":3,"subject":"both","coins":500,"look":look}],"settings":{}}
st=[{"cdp":["Page.addScriptToEvaluateOnNewDocument",{"source":open(S+'/inst.js').read()}]},{"cdp":["Emulation.setCPUThrottlingRate",{"rate":rate}]},{"eval":"location.reload()"},{"wait":1500},{"waitFor":"window.SD&&SD.App&&document.querySelector('#playerGrid button')","timeout":60000},{"wait":4000},
 {"log":"[performance.timing.domInteractive-performance.timing.navigationStart,performance.timing.loadEventEnd-performance.timing.navigationStart]"},{"log":"__P.take('boot_title')"},
 {"eval":"window.SD_TOWN_TEST={noIntro:true};document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":60000},{"wait":8000},{"log":"__P.take('town')"}]
def ret(): return [{"eval":"SD.Games.quit?SD.Games.quit():0"}]
st+=[{"eval":"SD.App.enterLodge()"},{"wait":9000},{"log":"__P.take('lodge')"}]
seq=json.loads(sys.argv[2]) if len(sys.argv)>2 else []
run=lambda s:print(subprocess.run(['python3','/tmp/claude-1000/s/487352783984/scratchpad/15/shotx.py','-'],cwd=R,input=json.dumps({"w":1366,"h":768,"outDir":"shots/review/audit-15","seed":seed,"steps":s}),text=True,capture_output=True).stdout)
run(st)
base=st[:-3]
for g in seq: run(base+[{"eval":"SD.App.startGame('%s')"%g},{"wait":9000},{"log":"__P.take('%s')"%g}])
