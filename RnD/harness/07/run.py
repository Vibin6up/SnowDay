#!/usr/bin/env python3
"""usage: run.py name grade subject steps.py-ish json list file  -> builds config and runs shot.py"""
import json,sys,subprocess,os
name=sys.argv[1]; grade=int(sys.argv[2]); subject=sys.argv[3]; steps=json.load(open(sys.argv[4]))
extra=json.loads(sys.argv[5]) if len(sys.argv)>5 else {}
pre=[{"waitFor":"window.SD&&SD.App"},{"wait":800},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},
 {"eval":"window.R=function(id){var e=typeof id==='string'?document.getElementById(id)||document.querySelector(id):id;if(!e)return null;var r=e.getBoundingClientRect();var cs=getComputedStyle(e);return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height),e.hidden||cs.display==='none'||cs.visibility==='hidden'?'HID':'vis',cs.fontSize].join(',')}"},
 {"eval":"document.querySelector('#playerGrid button').click()"},
 {"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500}]
cfg={"w":1366,"h":768,"outDir":"shots/review/audit-07",
 "seed":{"players":[{"id":"p1","name":"Maya","grade":grade,"subject":subject,"coins":500,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}],"settings":{"unlockAllGames":True}},
 "steps":pre+steps}
cfg.update(extra)
p="/tmp/claude-1000/s/487352783984/scratchpad/07/%s.cfg.json"%name
json.dump(cfg,open(p,"w"))
r=subprocess.run(["python3","tools/shot.py",p],cwd="/run/media/superinodez/SSD1/snow-day/snow-day",capture_output=True,text=True)
print(r.stdout[-6000:]); print(r.stderr[-1500:])
