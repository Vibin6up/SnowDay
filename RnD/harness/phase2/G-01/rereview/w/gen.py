import json, random
GAMES=["sled","skating","delivery","fishing","snowball","cocoa","bakery","snowman","studio"]
MAKING={"bakery","snowman","studio","snowball"}
SLOPE={1:"bunny",3:"pine",5:"peak"}
PACE={"quick":dict(deco=3,roll=3,pick=1.5,photo=2,compose=25,ready=3),"normal":dict(deco=10,roll=7,pick=3,photo=3,compose=60)}
def persona(name,rng):
    seq=[];th=[]
    for i in range(8):
        if name=="a": ok=rng.random()<.95; t=rng.uniform(2,3)
        elif name=="b": ok=rng.random()<.75; t=rng.uniform(6,10)
        elif name=="c": ok=rng.random()<.45; t=rng.uniform(12,20)
        elif name=="d":
            if rng.random()<.35: ok=True; t=3
            else: ok=rng.random()<.25; t=rng.uniform(12,20)
        seq.append(int(ok)); th.append(round(t,1))
    return seq,th
READ={"a":2,"b":3,"c":5,"d":4}
jobs=[]
def add(g,gr,kind,seq,th,read,pace="normal",**kw):
    o=dict(kind=kind,grade=gr,seq=seq,thinks=th,read=read,pace=pace,slope=SLOPE[gr]); o.update(PACE[pace]); o.update(kw)
    if g=="skating": o["stars"]=1
    jobs.append([g,o])
for g in GAMES:
    for gr in (1,3,5):
        for p in "abcd":
            for sd in range(4):
                rng=random.Random(hash((g,gr,p,sd))%10**6+sd*7919+ord(p)*31+gr*101+GAMES.index(g)*1009)
                seq,th=persona(p,rng)
                add(g,gr,p,seq,th,READ[p],sd=sd)
                if g in MAKING: add(g,gr,p,seq,th,READ[p],"quick",sd=sd)
        # e: the bell rings after two questions
        for tag,seq,th in (("e-strong",[1,1],[2.5,2.5]),("e-slip",[0,1],[2.5,2.5]),("e-typical",[1,0],[8,8]),("e-knowsone",[0,1],[15,3])):
            add(g,gr,tag,seq,th,3,quitAt=2)
        # f: untimed / read-aloud (dyslexia preset turns untimed on); slower answers
        for sd in range(2):
            rng=random.Random(gr*17+sd*5+GAMES.index(g)*131)
            seq,th=persona("b",rng); add(g,gr,"f-untimed-b",seq,[round(t*1.5,1) for t in th],4,access={"untimed":True},sd=sd)
            seq,th=persona("c",rng); add(g,gr,"f-untimed-c",seq,[round(t*1.5,1) for t in th],6,access={"untimed":True},sd=sd)
            seq,th=persona("b",rng); add(g,gr,"f-readaloud-b",seq,[round(t+6,1) for t in th],4,access={"dyslexia":True,"untimed":True},sd=sd)
        # g: blind / audio
        for sd in range(2):
            rng=random.Random(gr*19+sd*3+GAMES.index(g)*137)
            for p,lo,hi in (("a",5,7),("b",8,14),("c",15,25)):
                seq,th=persona(p,rng); th=[round(rng.uniform(lo,hi),1) for _ in th]
                add(g,gr,"g-blind-"+p,seq,th,3,blind=1,sd=sd)
random.Random(1).shuffle(jobs)
h=len(jobs)//2
json.dump(jobs[:h],open("jobsA.json","w")); json.dump(jobs[h:],open("jobsB.json","w")); print(len(jobs))
