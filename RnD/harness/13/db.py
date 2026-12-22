import sqlite3,random,time,os
random.seed(3)
S='/tmp/claude-1000/s/487352783984/scratchpad/13/'
def build(nst,label):
    f=S+label+'.db'
    if os.path.exists(f): os.remove(f)
    c=sqlite3.connect(f)
    c.executescript("""create table dsk(class_id int,day int,student_id int,skill_id int,q_grade int,level int,game_id int,right int,total int,rapid int,hint int,ws int,ms int,primary key(student_id,day,skill_id,q_grade,level,game_id)) without rowid;
    create table dss(student_id int,class_id int,day int,skill_id int,right int,total int,ms int,primary key(student_id,day,skill_id)) without rowid;
    create index d_cls on dss(class_id,day,skill_id,student_id,right,total);
    create index k_cls on dsk(class_id,day);""")
    t=time.time(); rows=0; rs=0
    for s in range(nst):
        skills=random.sample(range(100),29)
        for d in range(180):
            if random.random()<.07: continue
            q=random.choice((30,45,60)); agg={}; a2={}
            games=random.sample(range(9),4)
            focus=random.sample(skills,4)
            for _ in range(q):
                k=random.choice(focus) if random.random()<.6 else random.choice(skills)
                key=(k,random.choice((2,3)),random.choice(games)); r=random.random()<.8
                x=agg.setdefault(key,[0,0]);x[0]+=r;x[1]+=1
                y=a2.setdefault(k,[0,0]);y[0]+=r;y[1]+=1
            c.executemany("insert into dsk values(?,?,?,?,3,?,?,?,?,0,0,0,9000)",[(s//25,d,s,k,l,g,v[0],v[1]) for (k,l,g),v in agg.items()])
            c.executemany("insert into dss values(?,?,?,?,?,?,9000)",[(s,s//25,d,k,v[0],v[1]) for k,v in a2.items()])
            rows+=len(agg); rs+=len(a2)
    c.commit(); print(label,'fine rows',rows,'per st-day',round(rows/nst/180,1),'| skill-day rows',rs,round(rs/nst/180,1),'MB',os.path.getsize(f)//1e6)
    for n,q in {'heat 30d':"select student_id,skill_id,sum(right),sum(total) from dss where class_id=0 and day between 150 and 179 group by 1,2",
     'heat year':"select student_id,skill_id,sum(right),sum(total) from dss where class_id=0 group by 1,2",
     'student year':"select day,skill_id,right,total from dss where student_id=5",
     'skill by day yr':"select day,sum(right),sum(total) from dss where class_id=0 and skill_id=7 group by 1",
     'all classes 30d':"select class_id,sum(total) from dss where day>=150 group by 1",
     'by game year':"select game_id,sum(right),sum(total) from dsk where class_id=0 group by 1"}.items():
        t=time.time(); r=c.execute(q).fetchall(); print('  %-16s %6d rows out %.1f ms'%(n,len(r),(time.time()-t)*1e3))
build(30,'c30'); build(500,'s500')
