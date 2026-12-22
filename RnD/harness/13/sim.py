import random
random.seed(7)
L=0.93; A,B=1.5,0.5   # prior mean .75 weight 2
def band(S,N,n,days):
    m=(S+A)/(N+A+B)
    if n<5: return 'new'
    if m>=.85 and n>=15 and days>=2: return 'mastered'
    if m>=.70: return 'ontrack'
    if m>=.50: return 'getting'
    return 'help'
print("p n  help getting ontrack mastered")
for p in (.35,.5,.6,.7,.8,.9,.95):
    for n in (5,8,15):
        c={}
        for t in range(20000):
            S=N=0
            for i in range(n):
                S=L*S+(random.random()<p); N=L*N+1
            b=band(S,N,n,max(1,n//4)); c[b]=c.get(b,0)+1
        print(p,n,*[f"{100*c.get(k,0)/20000:.0f}%" for k in('help','getting','ontrack','mastered')])
# recency: p goes .4 -> .9; attempts until band>=ontrack median
import statistics
r=[]
for t in range(5000):
    S=N=0
    for i in range(30): S=L*S+(random.random()<.4);N=L*N+1
    k=0
    while (S+A)/(N+A+B)<.70 and k<200:
        S=L*S+(random.random()<.9);N=L*N+1;k+=1
    r.append(k)
print('attempts to reach on-track after p .4->.9 median',statistics.median(r),'p90',sorted(r)[4500])
