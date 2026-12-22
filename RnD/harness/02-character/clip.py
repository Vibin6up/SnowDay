import json
from run import run
HAIR = ["short","buzz","spiky","curly","long","ponytail","buns","braids","afro","bob","fluffy","wavy","puffs","curls","fade","spacebuns","halfup","locs","sidepart","crew","undercut","shaggy","pomp","cornrows"]
HATS = ["none","beanie","earmuffs","beanie_muffs","bear","cat","ushanka","antlers","santa","elf","tophat","crown","wizard","halo","icecrown","aurora_crown"]
steps = [{"eval": "window.__clip={};1"}]
for h in HAIR:
    steps.append({"eval": "(function(){var o={};%s.forEach(function(t){o[t]=H.clip({hairStyle:'%s',hat:t})});window.__clip['%s']=o;return 1})()" % (json.dumps(HATS), h, h)})
    # A = % of hat hidden by hair (max over 4 views, with view index); B = % of hair hidden by hat (max)
    steps.append({"eval": "'%s A '+%s.map(function(t){var m=0,mi=0;window.__clip['%s'][t].forEach(function(v,i){if(v[0]>40){var f=1-v[1]/v[0];if(f>m){m=f;mi=i}}});return Math.round(m*100)+'fsbt'[mi]}).join(' ')+' B '+%s.map(function(t){var m=0;window.__clip['%s'][t].forEach(function(v,i){if(v[2]>40){var f=1-v[3]/v[2];if(f>m){m=f}}});return Math.round(m*100)}).join(' ')" % (h.ljust(9), json.dumps(HATS), h, json.dumps(HATS), h), "print": True})
run("clip", steps)
