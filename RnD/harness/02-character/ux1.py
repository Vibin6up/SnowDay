import json, subprocess, os
REPO = "/run/media/superinodez/SSD1/snow-day/snow-day"
steps = [{"waitFor": "window.SD&&SD.App", "timeout": 20000}, {"wait": 1500}, {"shot": "ux-title-empty.jpg"},
  {"eval": "document.getElementById('newBtn').click()"}, {"waitFor": "SD.App.mode==='create'", "timeout": 8000}, {"wait": 1800}, {"shot": "ux-create-0-name.jpg"},
  {"log": "Array.from(document.querySelectorAll('#ctabs button')).map(function(b){return b.textContent+(b.disabled?'(dis)':'')})"}]
for i, n in enumerate(["grade","me","face","hair","clothes","extras"], start=1):
    steps += [{"eval": "document.querySelectorAll('#ctabs button')[%d].click()" % i}, {"wait": 1600}, {"shot": "ux-create-%d-%s.jpg" % (i, n)},
              {"log": "(function(){var p=document.getElementById('cpages');return [p.scrollHeight,p.clientHeight,document.querySelectorAll('#cpages button').length, Array.from(document.querySelectorAll('#cpages .tile')).slice(0,1).map(function(b){var r=b.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})]})()"}]
cfg = {"w": 1366, "h": 768, "outDir": "shots/review/audit-02", "steps": steps}
fn = "ux1.json"; json.dump(cfg, open(fn, "w"))
r = subprocess.run(["python3", "tools/shot.py", os.path.abspath(fn)], cwd=REPO, capture_output=True, text=True, timeout=600)
print(r.stdout[-3000:]); print(r.stderr[-800:])
