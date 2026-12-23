import json, sys, statistics as st, collections
got=[]
for f in sys.argv[1:]:
    try: d=json.load(open(f)); got+=d["got"]; errs=d["errs"]
    except Exception as e: print("skip",f,e)
def scale(gr,n): return f"+{n} coin{'s' if n!=1 else ''}" if gr<=2 else f"+{n*10} coins" if gr==3 else f"+${n*0.25:.2f}"
rows=collections.defaultdict(list); probs=[]
for r in got:
    if r.get("err"): probs.append(("ERR",r)); continue
    g,o=r["game"],r["opt"]; k=o["kind"]; gr=o["grade"]; pace=o.get("pace","normal")
    right=r["right"]; w=r["wallet"]; fin=r.get("fin") or {}
    daily=4 if (r.get("log") or {}).get("daily") else 0
    if o.get("quitAt"): unpaid=2*right-w; withheld=0
    else:
        res=fin.get("res") or {}; nt=fin.get("noTime") or {}
        unpaid=2*right-(w-res.get("finish",0)-res.get("pickups",0)-daily)
        withheld=nt.get("total",0)-res.get("total",0)
    defer=sum(1 for s in r["seen"] if s["ok"] and s["paidNow"]==0)
    onwrong=sum(1 for s in r["seen"] if not s["ok"] and s["paidNow"]>0)
    card=(r.get("res") or {}).get("coinsText","").replace("\u00a0"," ")
    cardbad = bool(r.get("res")) and card!=("" if w==0 else scale(gr,w))
    rows[(k,g,gr,pace)].append(dict(daily=daily,w=w,secs=r["secs"],right=right,rec=r["rec"],unpaid=unpaid,withheld=withheld,defer=defer,onwrong=onwrong,cardbad=cardbad,forced=r.get("forced"),stars=(r.get("res") or {}).get("stars"),r=r))
    if r.get("forced"): probs.append(("FORCED",r))
print("runs",len(got),"console errors",len(errs),"problems",len(probs))
for p in probs[:10]: print("  ",p[0],p[1].get("game"),json.dumps(p[1].get("opt"))[:200],p[1].get("err","")[:200])
mode=sys.argv[0]
print("\nkind game grade pace: n | coins | secs | coins/min(+12s) | right/asked | UNPAID answers (runs,coins) | WITHHELD by time (runs,coins) | deferred, coins-on-wrong, card wrong")
tot=collections.defaultdict(lambda:[0,0,0,0,0,0])
for key in sorted(rows):
    v=rows[key]; k,g,gr,pace=key
    c=st.mean(x["w"] for x in v); s=st.mean(x["secs"] for x in v)
    up=[x for x in v if x["unpaid"]>0]; wh=[x for x in v if x["withheld"]>0]
    flag=" <<<" if up or wh or any(x["cardbad"] for x in v) else ""
    print(f"{k:14} {g:9} g{gr} {pace:6}: n{len(v)} | {c:5.1f} | {s:5.0f}s | {c/((s+12)/60):4.1f} | {sum(x['right'] for x in v)}/{sum(x['rec'] for x in v)} | unpaid {len(up)},{sum(x['unpaid'] for x in up)} | withheld {len(wh)},{sum(x['withheld'] for x in wh)} | {sum(x['defer'] for x in v)}, {sum(x['onwrong'] for x in v)}, {sum(x['cardbad'] for x in v)}{flag}")
    t=tot[(k,pace)]; t[0]+=len(v); t[1]+=len(up); t[2]+=sum(x['unpaid'] for x in up); t[3]+=len(wh); t[4]+=sum(x['withheld'] for x in wh); t[5]+=sum(x["w"] for x in v)
print("\nTOTALS kind pace: runs | runs with unpaid right answers, coins | runs with finish/pickups withheld by time, coins | coins paid")
for k in sorted(tot): print(f"  {k[0]:14} {k[1]:6}: {tot[k][0]:4} | {tot[k][1]:3}, {tot[k][2]:3} | {tot[k][3]:3}, {tot[k][4]:3} | {tot[k][5]}")
json.dump({f"{k[0]}|{k[1]}|{k[2]}|{k[3]}":[{a:b for a,b in x.items() if a!='r'} for x in v] for k,v in rows.items()},open("rows.json","w"))
