import sys;sys.path.insert(0,'/run/media/superinodez/SSD1/snow-day/RnD/prototypes/15-art-pipeline/src')
from parts import get;from rig import *;import gzip
def q(p,sk=1):
    v=p['v'];a=v.min(0);s=(v.max(0)-a).max();b=[np.round((v-a)/s*65535).astype('<u2'),np.round(p['n']*127).astype('i1'),np.round(p['c']*255).astype('u1'),p['s'].astype('u1')]
    if sk and p['w'] is not None:
        o=np.argsort(-p['w'],1)[:,:4];b+=[o.astype('u1'),np.round(np.take_along_axis(p['w'],o,1)*255).astype('u1')]
    raw=b''.join(x.tobytes() for x in b)+p['t'].astype('<u2').tobytes();return len(raw),len(gzip.compress(raw,9))
G={'kid_base':['head','brows','face','jacket','mitts','pants','boots'],'hair_puffs':['hair_puffs.open','hair_puffs.band','hair_puffs.cap'],'hair_afro':['hair_afro.open','hair_afro.band','hair_afro.cap'],'fox':['fox'],'props':['pine','bench','lamp']}
for k,l in G.items(): r=[q(get(n)) for n in l];print('Q',k,[round(sum(x[i] for x in r)/1024,1) for i in(0,1)])
for g in range(1,6):
    V=np.concatenate([bind(get(n),g)['v'] for n in('head','boots')]);h=bind(get('head'),g)['v'];j,o,S=joints(g);hs=GRADE[g]['head'];H=o['head'][1]+.305*hs;hh=.585*hs;print('G',g,round(H,3),'heads',round(H/hh,2),'leg%',round(o['hips'][1]/H,2))
for n in ['jacket','pants','boots','mitts','head','face','brows','hair_sweep.open','hair_puffs.open','hair_puffs.band','hair_afro.open','earmuffs.puffs','beanie','ci_L.puffs','fox','pine','bench','lamp','cabin']:p=get(n);print('T',n,len(p['t']),len(p['v']))
