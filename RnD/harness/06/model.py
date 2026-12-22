# session = 17.5 min of play. Current: measured coins/min in the default loop. Proposed: rule set.
MIN=17.5
def ladder(per, label, day=4):
    goals=[('cheapest item (15)',15),('Ice Skates (30)',30),('hat+jacket+pack, mid (35+40+45)',120),('cheapest pet (40)',40),('Skates+Skis (110)',110),('+Snowboard (270)',270),('+Snowmobile (670)',670),('+Holiday Reindeer (1,570)',1570),('everything (6,750)',6750)]
    print(label,'coins/session',round(per))
    for g,c in goals:
        s=c/per; print(f'  {g:36} {s*MIN:7.0f} min  {s:6.1f} sessions  {s/3:5.1f} wk@3  {s/day:5.1f} wk@4  {s/5:5.1f} wk@5')
import sys
def prop(q,acc,games,pick,town=13,finish=4,mast=0,fast=1): return games*(2*q*acc*fast+finish+min(pick,3))+town+mast
if __name__=='__main__':
    ladder(12.1*MIN,'TODAY average kid')
    for n,a in (('weak',dict(acc=.5,games=2.4,pick=2,mast=5)),('average',dict(acc=.75,games=2.6,pick=3,mast=5)),('strong',dict(acc=.95,games=2.8,pick=3,mast=5)),('guesser',dict(acc=0,games=4,pick=0,finish=0))):
        a.setdefault('finish',4); v=prop(5.2,**a); print(n,round(v,1))
    ladder(prop(5.2,.75,2.6,3,mast=5),'PROPOSED average kid')
