import json,sys
exec(open('/tmp/claude-1000/s/487352783984/scratchpad/15/base.py').read().split('run(st)')[0].replace('int(sys.argv[1])','4'))
i=[k for k,x in enumerate(st) if 'SD_TOWN_TEST' in x.get('eval','')][0]
s=st[:i]+[{"cdp":["Profiler.enable"]},{"cdp":["Profiler.start"]}]+st[i:i+2]+[{"wait":3000},{"cdp":["Profiler.stop"],"save":S+"/town.cpuprofile"}]
run(s)
p=json.load(open(S+'/town.cpuprofile'))['profile'];n={x['id']:x for x in p['nodes']};from collections import Counter
c=Counter();par={}
for x in p['nodes']:
  for ch in x.get('children',[]):par[ch]=x['id']
tot=0;enter=Counter()
for sid,d in zip(p['samples'],p['timeDeltas']):
  f=n[sid]['callFrame'];k=f['functionName']+' '+f['url'].split('/')[-1]+':'+str(f['lineNumber']);c[k]+=d/1000
  q=sid;names=[]
  while q: names.append(n[q]['callFrame']['functionName']);q=par.get(q)
  if 'Town.enter' in names or any('enter' in z for z in names): enter[k]+=d/1000
print('enter total',sum(enter.values()));print(enter.most_common(25))
