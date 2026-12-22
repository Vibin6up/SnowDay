import math,random
def layout(n,ri,k):
    A={2:[-1.57,1.57],3:[-2.25,-.15,1.95],4:[-2.35,-.78,.78,2.35]}[n];R={2:[7.6]*2,3:[7.6,8.2,7.6],4:[7.8,8.4,7.8,8.4]}[n]
    base=ri*.95+random.uniform(-.25,.25);best=None;bs=-1
    for t in range(8):
        rot=base+t*math.pi/4
        pts=[(math.sin(A[i]+rot)*R[i],-math.cos(A[i]+rot)*R[i]) for i in range(n)]
        s=min([math.dist(p,k) for p in pts]+[math.dist(pts[i],pts[j]) for i in range(n) for j in range(i)])
        if s>bs:bs=s;best=pts
    return best,bs
def hit(k,g,G):
    ry=math.atan2(-G[0],-G[1]+2.5);c,s=math.cos(-ry),math.sin(-ry);N=200
    for a in range(N+1):
        x=k[0]+(g[0]-k[0])*a/N;z=k[1]+(g[1]-k[1])*a/N;dx=x-G[0];dz=z-G[1]
        lx=dx*c-dz*s;lz=dx*s+dz*c
        if abs(lx)<=1.4 and abs(lz)<=.95:return True
    return False
for n in(3,4):
    bad=tot=0;ms=[]
    for _ in range(4000):
        k=(0,5.4)
        for r in range(1,7):
            p,s=layout(n,r,k);ms.append(min(math.dist(q,k) for q in p));ri=random.randrange(n);tot+=1
            if any(hit(k,p[ri],p[j]) for j in range(n) if j!=ri):bad+=1
            k=p[ri]
    print(n,'wrong gate on straight path %.1f%%'%(100*bad/tot),'min gate dist from kid',round(min(ms),2))
def fish(p,read,tap=.8,N=40000,young=False):
    C=T=B=0
    for _ in range(N):
        c=0;t=3.0;st=0;ch=0;bc=0
        for r in range(6):
            t+=read*random.uniform(.7,1.3)+2.0+(.65 if young else .9)+1.0
            ok=random.random()<p
            if ok:
                st+=1;isc=random.random()<.25 or (r+1>=4 and not ch);ch+=isc;c+=(3 if isc else 2)+(st>=3);t+=1.15+1.5+.7
                if r<5:
                    k=None
                    if bc==0 and r>=1 and (random.random()<.35 or r==3):k=1
                    elif bc==1 and r>=3 and random.random()<.32:k=1
                    if k:
                        bc+=1;tr=random.random()<.35;t+=1.5
                        if random.random()<tap:c+=4 if tr else 3;B+=4 if tr else 3;t+=1.5+1.2+1.7+.7
                        else:t+=6+1.6
            else: st=0;t+=.8+1.1+.6+(4 if young else 3.2)+.8
        t+=1.8;C+=c;T+=t
    print('fish acc',p,'read',read,'coins %.1f (bonus %.1f) time %.0f s cpm %.1f'%(C/N,B/N,T/N,C/T*60))
fish(.45,12,.5);fish(.72,8,.8);fish(.95,5,1);fish(.33,2,1)
