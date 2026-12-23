import json, random, statistics as st, sys
rows=json.load(open("rows.json"))
GAMES=["sled","skating","delivery","fishing","snowball","cocoa","bakery","snowman","studio"]
def pool(k,g,gr,pace):
    v=rows.get(f"{k}|{g}|{gr}|{pace}") or rows.get(f"{k}|{g}|{gr}|normal")
    return v
def session(mins,gr,k,pace,walk,rng):
    t=0;coins=0;n=0;played=set()
    while True:
        t+=walk; g=rng.choice(GAMES); x=rng.choice(pool(k,g,gr,pace))
        c=x["w"]-(x["daily"] if g in played else 0); d=x["secs"]+4+8
        if t+d>mins*60: break
        t+=d; coins+=c; n+=1; played.add(g)
    return coins,n
P={"a":.95,"b":.75,"c":.45,"d":.51}
rng=random.Random(7)
for label,walk in (("plan pace (4.5 min in town between games)",270),("3-minute town timer",180)):
    print("\n"+label+"\nchild pace grade | 15 min: games, game coins + Santa x2 + flurry 7 = total | 20 min")
    for k in "abcd":
        for pace in ("normal","quick"):
            tot={15:[],20:[]}
            for gr in (1,3,5):
                out=[]
                for mins in (15,20):
                    R=[session(mins,gr,k,pace,walk,rng) for _ in range(4000)]
                    gc=st.mean(x[0] for x in R); n=st.mean(x[1] for x in R); santa=2*(5+20*P[k]); tot[mins].append(gc+santa+7)
                    out.append(f"{n:.1f} games {gc:5.1f} + {santa:.0f} + 7 = {gc+santa+7:5.0f}")
                print(f"  {k} {pace:6} g{gr}  {out[0]} | {out[1]}")
            print(f"  {k} {pace:6} ALL GRADES: 15 min {st.mean(tot[15]):.0f}, 20 min {st.mean(tot[20]):.0f}")
