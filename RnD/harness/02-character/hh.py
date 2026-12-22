import json, sys
from run import run
HAIR = ["short","buzz","spiky","curly","long","ponytail","buns","braids","afro","bob","fluffy","wavy","puffs","curls","fade","spacebuns","halfup","locs","sidepart","crew","undercut","shaggy","pomp","cornrows"]
HATS = ["none","beanie","earmuffs","beanie_muffs","bear","cat","ushanka","antlers","santa","elf","tophat","crown","wizard","halo","icecrown","aurora_crown"]
views = {"f": 0.45, "s": 1.57, "b": 2.75}
steps = []
which = sys.argv[1:] or ["f"]
for v in which:
    for part in range(3):
        rows = HAIR[part*8:(part+1)*8]
        js = "H.sheet((function(){var c=[];%s.forEach(function(h){%s.forEach(function(t){c.push({look:{hairStyle:h,hat:t,hair:(h==='afro'||h==='puffs'||h==='locs'||h==='cornrows'||h==='fade'||h==='curls')?0:3},turn:%s,view:{frame:'head'},label:h.slice(0,6)+'+'+t.slice(0,7)})})});return c})(),{cols:16,rows:8,small:true}).length" % (json.dumps(rows), json.dumps(HATS), views[v])
        steps += [{"eval": js, "print": True}, {"wait": 200}, {"shot": "hairhat-%s-%d.jpg" % (v, part+1)}]
run("hh_" + "".join(which), steps)
