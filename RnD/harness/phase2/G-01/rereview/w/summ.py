import json, statistics as st, collections
rows=json.load(open("rows.json"))
agg=collections.defaultdict(list)
for key,v in rows.items():
    k,g,gr,pace=key.split("|")
    for x in v: agg[(k,pace,gr)].append(x); agg[(k,pace,"all")].append(x); agg[(k,pace,g)].append(x)
print("persona pace grade: runs, coins/round, secs/round, coins/min (+12 s card and door), right%, runs losing coins, coins lost")
for key in sorted(agg, key=lambda t:(t[0],t[1],str(t[2]))):
    if key[2] not in ("1","3","5","all"): continue
    v=agg[key]; c=sum(x["w"] for x in v); s=sum(x["secs"]+12 for x in v); lost=[x for x in v if x["unpaid"]>0 or x["withheld"]>0]
    print(f"  {key[0]:14} {key[1]:6} g{key[2]:3}: {len(v):3} {c/len(v):5.1f} {st.mean(x['secs'] for x in v):5.0f}s {c/s*60:4.1f}/min  {sum(x['right'] for x in v)/max(1,sum(x['rec'] for x in v)):.0%}  lost in {len(lost)} runs, {sum(x['unpaid']+x['withheld'] for x in lost)} coins")
print("\nper game, all grades: persona pace: coins/round coins/min")
for g in ["sled","skating","delivery","fishing","snowball","cocoa","bakery","snowman","studio"]:
    out=[]
    for k,pace in (("a","normal"),("b","normal"),("c","normal"),("d","normal"),("b","quick"),("c","quick"),("d","quick"),("f-untimed-b","normal"),("f-untimed-c","normal"),("f-readaloud-b","normal"),("g-blind-a","normal"),("g-blind-b","normal"),("g-blind-c","normal")):
        v=agg.get((k,pace,g))
        if v: out.append(f"{k[:9]}{'*' if pace=='quick' else ''} {sum(x['w'] for x in v)/len(v):.0f}/{sum(x['w'] for x in v)/sum(x['secs']+12 for x in v)*60:.1f}")
    print(f"  {g:9}", " | ".join(out))
