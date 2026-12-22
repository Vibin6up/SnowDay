import json
d=json.load(open('res/t2.json'));print(d['E'][:3],d.get('wb'))
for k,v in d['R'].items():
    n=len(v);T=sum(x['t'] for x in v);C=sum(x['coins'] for x in v);s={}
    for x in v:
        for a,b in x['s'].items(): s[a]=s.get(a,0)+b
    print(f"{k:18} n={n} ok={sum(x['ok'] for x in v)} t={T/n:.0f}s coins={C/n:.1f} ({min(x['coins'] for x in v)}-{max(x['coins'] for x in v)}) cpm={C/T*60:.1f} right={sum(x['right'] for x in v)}/{sum(x['n'] for x in v)}", {a:round(b/n,1) for a,b in s.items()}, 'stars',[x['stars'] for x in v])
