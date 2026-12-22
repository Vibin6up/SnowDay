import json,re,glob,os,math,collections,sys
from fractions import Fraction as F
D='/tmp/claude-1000/s/487352783984/scratchpad/08/dump/'
meta={m['id']:m for m in json.load(open(D+'meta.json'))}
errs=collections.defaultdict(lambda: collections.defaultdict(list)); N=collections.Counter()
strip=lambda h:re.sub(r'<[^>]*>',' ',h).replace('&lt;','<').replace('&gt;','>').replace('&amp;','&')
def num(t):
    t=str(t).strip().replace(',','')
    m=re.fullmatch(r'\$(\d+(?:\.\d+)?)',t)
    if m:return F(m[1])*100
    m=re.fullmatch(r'(\d+)¢',t)
    if m:return F(m[1])
    m=re.fullmatch(r'(\d+)/(\d+)',t)
    if m:return F(int(m[1]),int(m[2])) if int(m[2]) else None
    if re.fullmatch(r'-?\d*\.?\d+',t):return F(t)
def ev(x):
    x=x.replace(',','').replace('−','-').replace('×','*').replace('÷','/')
    if not re.fullmatch(r'[\d\s.+\-*/()]+',x):raise ValueError(x)
    x=re.sub(r'\d+(?:\.\d+)?',lambda m:f"F('{m[0]}')",x)
    return eval(x)
COL=dict(INK="#1d2b4f",RED="#d93a48",SKY="#8ecdf5",SUN="#ffcf4a",ICE="#dff1ff",ICE2="#bfe0f7")
def clock(b):
    L=[tuple(map(float,m)) for m in re.findall(r'<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)" stroke="#d93a48" stroke-width="10"',b)]
    M=[tuple(map(float,m)) for m in re.findall(r'<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)" stroke="#1d2b4f" stroke-width="6"',b)]
    a=lambda l:math.degrees(math.atan2(l[2]-110,110-l[3]))%360
    m=round(a(M[0])/6)%60; h=(a(L[0])-m/2)/30; assert abs(h-round(h))<.05
    return (round(h)-1)%12+1,m
def frac(b):
    if '<ellipse' in b: return None
    rc=re.findall(r'<rect x="[\d.]+" y="4" width="[\d.]+" height="64" fill="(#\w+|none)"',b)
    rc=[r for r in rc if r!='none']
    if rc:return sum(r.lower()!='#fff' for r in rc),len(rc)
    ln=len(re.findall(r'<line x1="90" y1="90"',b))
    m=re.search(r'<path d="M90 90L([\d.]+) ([\d.]+)A82 82 0 (\d) 1 ([\d.]+) ([\d.]+)Z',b)
    if m:
        a=math.degrees(math.atan2(float(m[4])-90,90-float(m[5])))%360; assert (a>180.01)==(m[3]=='1') or abs(a-180)<.1
        n=a/360*ln; assert abs(n-round(n))<.02; return round(n),ln
    return ln,ln
def solve(id,q):
    t=q['t'];b=q['b'];bt=q['bt']
    m=re.fullmatch(r'What is ([\d\s.,+−×÷()/]+)\?',t) or re.fullmatch(r'([\d\s/+−]+) = \?',t)
    if id=='m4_divrem':
        n,d=map(int,re.match(r'What is (\d+) ÷ (\d+)',t).groups()); return f'{n//d} R{n%d}'
    if m and id!='m4_decimals':
        r=ev(m[1])
        if id=='m1_add20':
            c=re.findall(r'<circle[^>]*r="15" fill="(#\w+)"',b); a,bb=map(int,re.findall(r'\d+',t)); assert c.count(COL['RED'])==a and c.count(COL['SKY'])==bb,'tenframe'
        if id=='m1_sub20':
            a,bb=map(int,re.findall(r'\d+',t)); assert len(re.findall(r'r="15"',b))==a and len(re.findall(r'stroke-width="5"',b))==bb,'tenframe'
        if id=='m3_mult' and '<svg' in b:
            assert len(re.findall('<circle',b))==r,'array'
        return r
    if id=='m1_tensones':
        x=list(map(int,re.findall(r'\d+',t))); tn=len(re.findall(r'width="10" height="100" fill="#ffcf4a"',b)); on=len(re.findall(r'width="10" height="10" fill="#d93a48"',b))
        if len(x)==2: assert (tn,on)==tuple(x),'blocks'; return x[0]*10+x[1]
        assert tn*10+on==x[0],'blocks'; return x[0]//10
    if id in('m1_compare',):
        a,c=map(int,re.findall(r'\d+',t)); return '<' if a<c else '>' if a>c else '='
    if id=='m4_fracCompare':
        x=list(map(int,re.findall(r'\d+',t)));
        if '<svg' in b:
            rr=[z for z in re.findall(r'<rect x="[\d.]+" y="4" width="[\d.]+" height="64" fill="(#\w+)"',b)]
            assert len(rr)==x[1]+x[3] and sum(r!='#fff' for r in rr)==x[0]+x[2],'bars'
        a,c=F(x[0],x[1]),F(x[2],x[3]); return '<' if a<c else '>' if a>c else '='
    if id in('m1_time','m2_time5','m3_time1'):
        h,m=clock(b); return f'{h}:{m:02d}'
    if id in('m1_coins','m2_coins'):
        vals=[int(x) for x in re.findall(r'>(\d+)¢</text>',b)]
        if t=='How much money is this?':return F(sum(vals))
        if 'called' in t:return {1:'penny',5:'nickel',10:'dime'}[vals[0]]
        return F({'penny':1,'nickel':5,'dime':10}[re.search(r'How much is a (\w+)',t)[1]])
    if id=='m1_shapes':
        def nm(h):
            if '<circle' in h:return 'circle'
            if '<ellipse' in h:return 'oval'
            r=re.search(r'<rect x="[\d.]+" y="[\d.]+" width="(\d+)" height="(\d+)"',h)
            if r:return 'square' if r[1]==r[2] else 'rectangle'
            p=[tuple(map(float,z.split(','))) for z in re.search('points="([^"]+)"',h)[1].split()]
            if len(p)==4:
                s=[math.dist(p[i],p[(i+1)%4]) for i in range(4)]; return 'rhombus' if max(s)-min(s)<1 else 'trapezoid'
            return {3:'triangle',5:'pentagon',6:'hexagon',8:'octagon'}[len(p)]
        if 'Which one' in t:
            for a in q['a']: assert nm(a.get('h',''))==a['t'],'pic'
            return re.search(r'(\w+)\?$',t)[1]
        n=nm(b)
        if 'How many' in t:return F({'triangle':3,'pentagon':5,'hexagon':6,'octagon':8}.get(n,4))
        return n
    if id=='m2_skip':
        s=int(re.search(r'by (\d+)s',t)[1]); x=list(map(int,re.findall(r'\d+',t.split(':')[1]))); assert x[1]-x[0]==s==x[2]-x[1]; return F(x[2]+s)
    if id=='m2_placevalue':
        m=re.match(r'What is the value of the (\d) in (\d+)',t)
        if m: assert m[2].count(m[1])==1,'digit twice'; return F(int(m[1])*10**(len(m[2])-1-m[2].index(m[1])))
        x=list(map(int,re.findall(r'\d+',t)))
        hh=len(re.findall(r'width="100" height="100" fill="#8ecdf5"',b)); tn=len(re.findall(r'width="10" height="100" fill="#ffcf4a"',b)); on=len(re.findall(r'width="10" height="10" fill="#d93a48"',b))
        assert [hh,tn,on]==x,'blocks'; return F(x[0]*100+x[1]*10+x[2])
    if id=='m2_arrays':
        a,c=map(int,re.findall(r'\d+',t)); assert len(re.findall(r'<text',b))==a*c,'array'; return F(a*c)
    if id=='m3_div': n,d=map(int,re.findall(r'\d+',t)); return F(n,d)
    if id=='m3_round':
        n,p=[int(x.replace(',','')) for x in re.findall(r'[\d,]+',t)]; return F((n+p//2)//p*p)
    if id=='m3_fractions':
        if 'Which picture' in t:
            for a in q['a']: f=frac(a.get('h','')); assert f'{f[0]}/{f[1]}'==a['t'],'pic'
            return F(re.search(r'(\d+/\d+)',t)[1])
        if 'dot' in t:
            tk=[float(x) for x in re.findall(r'<line x1="([\d.]+)" y1="78"',b)]; d=len(tk)-1; x=float(re.search(r'<circle cx="([\d.]+)"',b)[1]); n=[i for i,k in enumerate(tk) if abs(k-x)<.1][0]; return f'{n}/{d}'
        f=frac(b); return f'{f[0]}/{f[1]}'
    if id in('m3_area','m3_perimeter'):
        r=re.search(r'<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"',b); W,H=float(r[1]),float(r[2]); lab=re.findall(r'>(\d+)(?: \w+)?</text>',b)
        g=re.search(r'<path d="([^"]*)" stroke="#8ecdf5"',b)
        if g: w=g[1].count('v')+1;h=g[1].count('h')+1
        if lab:
            lw,lh=map(int,lab)
            if g: assert (lw,lh)==(w,h),'labels'
            w,h=lw,lh
        assert abs(W/H-w/h)<.02*w/h,'aspect'
        return F(w*h if id=='m3_area' else 2*(w+h))
    if id=='m4_factors':
        A=[int(a['t'].replace(',','')) for a in q['a']]
        if 'prime' in t: ok=[x for x in A if x>1 and all(x%i for i in range(2,x))]
        else:
            n=int(re.search(r'(\d+)\?',t)[1]); ok=[x for x in A if (n%x==0 if 'factor' in t else x%n==0)]
        assert len(ok)==1,'multi '+str(ok); return F(ok[0])
    if id=='m4_fracEquiv':
        x=list(map(int,re.findall(r'\d+',t)))
        if len(x)==2: 
            assert sum(num(a['t'])==F(x[0],x[1]) for a in q['a'])==1; return F(x[0],x[1])
        return F(x[0]*x[2],x[1])
    if id=='m4_decimals':
        if 'shaded' in t:return F(len(re.findall(r'width="18" height="18" fill="#8ecdf5"',b)),100)
        if 'greatest' in t:return max(num(a['t']) for a in q['a'])
        return F(re.search(r'(\d+/\d+)',t)[1])
    if id=='m4_angles':
        m=re.search(r'<path d="M([\d.]+) ([\d.]+)L120 128L220 128"',b); a=math.degrees(math.atan2(128-float(m[2]),float(m[1])-120)); return 'right' if abs(a-90)<.3 else 'straight' if a>179.5 else 'acute' if a<90 else 'obtuse'
    if id=='m5_fracWhole': m=re.match(r'What is (\d+/\d+) of (\d+)',t); return F(m[1])*int(m[2])
    if id=='m5_decPlace':
        m=re.match(r'What is the value of the (\d) in ([\d.]+)',t)
        if m:
            i=m[2].index(m[1]); assert m[2].count(m[1])==1; return F(int(m[1]),10**(0 if i==0 else i-1))
        m=re.match(r'Round ([\d.]+) to the nearest (\w+)',t); p={'tenth':10,'hundredth':100}[m[2]]; x=F(m[1])*p; return F(math.floor(x+F(1,2)),p)
    if id=='m5_volume':
        lab=re.findall(r'>(\d+) \w+</text>',b)
        if lab: l,w,h=map(int,lab); assert 'cubic units' not in t; return F(l*w*h)
        A=[len(re.findall(f'fill="{COL[k]}" stroke="#1d2b4f" stroke-width="1.6"',b)) for k in('ICE','SKY','ICE2')]; return F(math.isqrt(A[0]*A[1]*A[2]))
    if id=='m5_convert':
        C={('feet','inches'):12,('yards','feet'):3,('yards','inches'):36,('meters','centimeters'):100,('centimeters','millimeters'):10,('kilometers','meters'):1000,('kilograms','grams'):1000,('liters','milliliters'):1000,('hours','minutes'):60,('minutes','seconds'):60,('pounds','ounces'):16,('gallons','quarts'):4,('days','hours'):24,('weeks','days'):7}
        m=re.match(r'([\d,]+) (\w+) = how many (\w+)',t); n=int(m[1].replace(',',''))
        return F(n*C[(m[2],m[3])]) if (m[2],m[3]) in C else F(n,C[(m[3],m[2])])
    raise ValueError('no solver '+t)
def eqs(s):
    s=strip(s).replace(',','')
    for m in re.finditer(r'(?<![\w/.])((?:\(?\d+(?:\.\d+)?\)?(?:/\d+)?)(?:\s*[+−×÷]\s*\(?\d+(?:\.\d+)?\)?(?:/\d+)?)+)((?:\s*=\s*\d+(?:\.\d+)?(?:/\d+)?)+)(?![\d/])(?!\s*(?:tenths|[+−×÷]))',s):
        try: v=ev(m[1])
        except Exception: continue
        for r in re.findall(r'\d+(?:\.\d+)?(?:/\d+)?',m[2]):
            if '.' in r and '/' in r: continue
            if F(r)!=v: yield m[0]
for f in sorted(glob.glob(D+'*_g*.json')):
    id,g=re.match(r'(.*)_g(\d)\.json',os.path.basename(f)).groups(); g=int(g); M=meta[id]; k=(id,g)
    for q in json.load(open(f)):
        N[k]+=1; E=lambda c,x='':errs[k][c].append((x or q['t'])[:260])
        if 'err' in q: E('threw',q['err']); continue
        A=q['a']; T=[a['t'] for a in A]; show=q['t']+' || '+' | '.join(('*' if a['c'] else '')+str(a['t']) for a in A)
        C=[a for a in A if a['c']]
        if len(C)!=1:E('ncorrect',show)
        if len(set(str(x).lower() for x in T))!=len(T):E('dup',show)
        vals=[num(x) for x in T]; vv=[v for v in vals if v is not None]
        if len(set(vv))!=len(vv):
            cv=num(C[0]['t']); E('equal-to-correct' if vv.count(cv)>1 else 'two wrong equal',show)
        if g<=2 and len(A)!=3:E('g1-2 choices=%d'%len(A),show)
        if g>=3 and len(A)!=4:E('g3-5 choices=%d'%len(A),show)
        for s in[q['t'],q['s'],q['b'],q['e'],q.get('es') or '']+T+[a.get('h') or '' for a in A]:
            if re.search(r'\b(NaN|undefined|null|Infinity)\b|\[object|\{[A-Za-z]+\}',str(s)):E('badtoken',str(s)[:200])
        if any(str(x).strip()=='' for x in T):E('empty',show)
        if M['inWorld'] and any(len(str(x))>8 for x in T):E('inWorld>8',show)
        if any(re.match(r'^[-−]',str(x)) for x in T):E('negative',show)
        if re.search(r'[×÷−<>¢]|___',q['s']):E('symbol in speech',q['s'])
        if q['t'].count('.')and 0:pass
        a=set(re.findall(r'\d+(?:\.\d+)?',q['t'].replace(',',''))); b=set(re.findall(r'\d+(?:\.\d+)?',q['s'].replace(',','')))
        if id[0]=='m' and a!=b and not(re.search('/',q['t'])):E('title/speech numbers differ',q['t']+' >> '+q['s'])
        for e in eqs(q['e']):E('wrong equation in explanation',q['e'])
        if id[0]=='m':
            c=C[0]['t']
            try:
                r=solve(id,q); ok=(num(c)==r) if isinstance(r,(F,int)) else (str(r)==c)
                if not ok:E('WRONG ANSWER',show+f' solver={r}')
                if isinstance(r,F) and sum(v==r for v in vv)>1:E('two right',show)
            except Exception as ex:E('solver:'+type(ex).__name__+' '+str(ex)[:40],show)
if __name__=='__main__':
    for k in sorted(errs):
        for c,l in errs[k].items(): print(k[0],'g%d'%k[1],c,f'{len(l)}/{N[k]}',';; '.join(dict.fromkeys(l[:40]).__iter__().__next__() for _ in[0])[:260])
    print(sum(N.values()),len(N),sum(v for k,v in N.items() if k[0][0]=='m'))
