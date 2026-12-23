import itertools, json, math, sys
R=json.load(open("outA.json"))["rates"]; QR=R["quickRight"]
def run(g, seq, since, secs, pk, total=None, leave=False, compose=0, deferral=True):
    T=R["games"][g]; total=total or T["questions"]; first=asked=calm=paid=0
    for ok,s in zip(seq,since):
        asked+=1; first+=ok; quick = deferral and "quickSecs" in T and s<T["quickSecs"]
        if not quick: calm+=1
        if not (quick and first<asked*QR): paid=2*first
    if leave: return paid
    per=T.get("minSecsPer",{}); least=T.get("minSecs",0)+per.get("asked",0)*total+per.get("right",0)*first
    played = secs>=least or first>=total*QR
    w=paid
    if played:
        w=2*first
        if asked and asked>=total*R["finishShare"]:
            f=T["finish"]; f=f if not isinstance(f,dict) else f["bunny"]; w+=math.floor(f*min(1,asked/total)+.5)
        w+=min(pk,T["pickupCap"],first)
    d=(T.get("daily") or {}).get("jingle")
    if d and compose>=d["minSecs"] and asked and not (first==0 and calm*2<asked): w+=d["pay"]
    return w
def rate(g, p, since, secs, pk, extra=4, **kw):
    n=len(since); c=0
    for seq in itertools.product((0,1),repeat=n):
        k=sum(seq); c+=p**k*(1-p)**(n-k)*run(g,seq,since,secs,pk,**kw)
    return c, c/((secs+extra)/60)
if __name__=="__main__":
    # timings measured (see outX.json): fast round secs
    FAST=json.load(open("fast.json"))
    CARE={"bakery":6.1,"snowman":6.2,"studio":5.0}
    for g in ("bakery","snowman","studio"):
        n=R["games"][g]["questions"]; tf=FAST[g]["fast"]; pk=3
        for gr,p in ((1,.33),(3,.26)):
            fast=rate(g,p,[1]*n,tf,pk); flush=rate(g,p,[1]*(n-1)+[6],FAST[g]["flush"],pk)
            T=R["games"][g].get("minSecs",0)
            wait=rate(g,p,[1]*n,max(T,tf),pk,compose=0) if g!="studio" else rate(g,p,[1]*n,tf+51,pk,compose=51)
            flushwait=rate(g,p,[1]*(n-1)+[6],max(T,tf)+4,pk) if g!="studio" else rate(g,p,[1]*(n-1)+[6],tf+55,pk,compose=51)
            nodef=rate(g,p,[1]*n,tf,pk,deferral=False)
            print(f"{g:8} g{gr} luck {p}: fast {fast[1]:.1f}/min ({fast[0]:.2f} coins)  one slow answer {flush[1]:.1f}  wait for minSecs {wait[1]:.1f}  slow+wait {flushwait[1]:.1f}  | no deferral, fast {nodef[1]:.1f} | careful (builder) {CARE[g]}")
