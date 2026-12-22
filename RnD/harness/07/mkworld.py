import json,sys
g=sys.argv[1]; pre=json.loads(sys.argv[2]) if len(sys.argv)>2 else []
cond=sys.argv[3] if len(sys.argv)>3 else "(function(){var b=document.getElementById('bannerBoard');return b&&!b.hidden&&document.getElementById('banner').classList.contains('show')})()"
steps=pre+[{"eval":"SD.App.startGame('%s')"%g},
 {"waitFor":cond,"timeout":70000},{"wait":500},
 {"shot":"world-%s-q.jpg"%g},
 {"log":"[R('banner'),R('bannerText'),R('bannerBoard'),R('bannerHear'),document.getElementById('bannerText').textContent,SD.E.paused,SD.E.time.toFixed(2)].join(' | ')"},
 {"eval":"document.getElementById('bannerBoard').click()"},{"wait":900},
 {"shot":"world-%s-board.jpg"%g},
 {"log":"[R('mathBoard'),R('mbCanvas'),R('banner'),document.getElementById('mbTitle').textContent,SD.E.paused,SD.Whiteboard.isOpen(),SD.E.time.toFixed(2)].join(' | ')"},
 {"wait":4000},
 {"log":"['after4s',SD.E.paused,SD.Whiteboard.isOpen(),SD.E.time.toFixed(2),document.getElementById('bannerText').textContent,document.getElementById('banner').classList.contains('show')].join(' | ')"},
 {"eval":"document.getElementById('mbDone').click()"},{"wait":600},
 {"log":"['closed',SD.E.paused,SD.Whiteboard.isOpen(),SD.E.time.toFixed(2),R('bannerBoard')].join(' | ')"},
 {"shot":"world-%s-closed.jpg"%g}]
json.dump(steps,open("s_world_%s.json"%g,"w"))
