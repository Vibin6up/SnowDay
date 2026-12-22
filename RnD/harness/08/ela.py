import json,re,collections,glob
D='/tmp/claude-1000/s/487352783984/scratchpad/08/dump/'
def L(id,g): return json.load(open(f'{D}{id}_g{g}.json'))
def show(q): return q['t']+' || '+' | '.join(('*' if a['c'] else '')+a['t'] for a in q['a'])
def rate(name,qs,f):
    h=[q for q in qs if f(q)]; print(f'{name}: {len(h)}/{len(qs)} = {100*len(h)/len(qs):.1f}%  e.g. ', ' ;; '.join(show(q)[:230] for q in h[:2]))
cor=lambda q:[a['t'] for a in q['a'] if a['c']][0]; wr=lambda q:[a['t'] for a in q['a'] if not a['c']]
S={'bus','dress','glass','grass','kiss','mess'};X={'box','fox','six','wax','ox'}
def sx(q):
    w=re.search('“(\w+)”',q['t'])[1]; return (w in S and set(wr(q))&X) or (w in X and set(wr(q))&S)
rate('ending s/x',L('e1_ending',1),sx)
rate('sight plan',L('e1_sight',1),lambda q:q['t'].startswith('Can you ___'))
rate('sight printed',L('e1_sight',1),lambda q:q['t'].startswith('Find the word'))
for g in(1,2):rate('punct won',L('e1_punctuation',g),lambda q:'We won the race' in q['bt'])
rate('compound printed',L('e2_compound',2),lambda q:'___' in q['t'])
for g in(3,4):rate('pos a icy',L('e3_partsofspeech',g),lambda q:' a icy' in q['bt'].replace('  ',' ') or re.search(r'\ba\s+icy',q['bt']))
rate('less=not',L('e3_affixes',3),lambda q:cor(q).startswith('without') and any(w.startswith('not ') for w in wr(q)))
for g in(4,5):rate('agree box',L('e4_agreement',g),lambda q:q['t'].startswith('The box'))
q=L('e5_affixes',5)
rate('see/look',q,lambda q:(('vis' in q['t'] and 'look' in wr(q)) or ('spect' in q['t'] and 'see' in wr(q)) or ('“see”' in q['t'] and 'spect' in wr(q)) or ('“look”' in q['t'] and 'vis' in wr(q))))
rate('over/super',q,lambda q:(('over-' in q['t'] and 'above' in wr(q)) or ('“above”' in q['t'] and 'over-' in wr(q))))
rate('tense every morning',L('e5_tense',5),lambda q:'Every morning' in q['t'])
rate('tense next week',L('e5_tense',5),lambda q:'Next week' in q['t'])
amb={'protect yourself from frostbite':'If skin turns','early skates were':'Later, people','penguin fathers give':'The father holds','slows down in winter':'They may go','snow traps heat':'Fresh snow'}
rate('evidence two',L('e5_evidence',5),lambda q:any(k in q['t'] and any(w.startswith(v) for w in wr(q)) for k,v in amb.items()))
sh=L('m1_shapes',1)
rate('shapes square/rect/rhombus',sh,lambda q:(('Which one' in q['t'] and cor(q) in('rectangle','rhombus') and 'square' in wr(q)) or ('What shape' in q['t'] and cor(q)=='square' and set(wr(q))&{'rectangle','rhombus'})))
rate('dec round zero',L('m5_decPlace',5),lambda q:'Round' in q['t'] and len((cor(q)+'.').split('.')[1])<(1 if 'tenth' in q['t'] else 2))
rate('dec grid',L('m4_decimals',4),lambda q:'shaded' in q['t'] and len(cor(q))<4)
import math
rate('unsimplified addlike',L('m4_fracAddLike',4),lambda q:math.gcd(*map(int,cor(q).split('/')))>1)
rate('fracAddLike = whole',L('m4_fracAddLike',4),lambda q:len(set(cor(q).split('/')))==1)
rate('unsimplified/improper fracWhole',L('m5_fracWhole',5),lambda q:'/' in cor(q) and math.gcd(*map(int,cor(q).split('/')))>1)
rate('improper fracUnlike',L('m5_fracUnlike',5),lambda q:'/' in cor(q) and int(cor(q).split('/')[0])>int(cor(q).split('/')[1]))
rate('apostrophe letter',L('e2_contractions',2),lambda q:'missing letter.' in q['e'] and re.search("'(ll|ve)",cor(q)) or ("can't"==cor(q)))
rate('m3 div word',L('m3_div',3),lambda q:'shared' in q['t'])
rate('single shared (1 kids)',L('m3_div',3),lambda q:re.search(r'shared by 1 |^1 \w+s ',q['t']))
rate('round d.p. m3_round halfway',L('m3_round',3),lambda q:'halfway' in q['e'])
print('--- longest-answer cue')
for f in sorted(glob.glob(D+'e*_g*.json')):
    qs=json.load(open(f)); h=n=0
    for q in qs:
        c=len(cor(q)); w=max(len(x) for x in wr(q)); h+=c>w; n+=1/len(q['a'])
    if h/len(qs)>1.5*n/len(qs): print(f.split('/')[-1][:-5],f'{100*h/len(qs):.0f}% (chance {100*n/len(qs):.0f}%)',end='; ')
print('\n--- speak leak: correct answer appears in speak, wrongs do not, speakChoices false')
for f in sorted(glob.glob(D+'*_g*.json')):
    qs=json.load(open(f)); h=[q for q in qs if q.get('sc') is False and re.search(r'(?<!\w)'+re.escape(cor(q).lower())+r'(?!\w)',q['s'].lower()) and not any(re.search(r'(?<!\w)'+re.escape(w.lower())+r'(?!\w)',q['s'].lower()) for w in wr(q))]
    if h: print(f.split('/')[-1][:-5],len(h),h[0]['s'][:90],'->',cor(h[0]))
print('--- uniq [distinct, effective, median draws to first repeat]')
for m in json.load(open(D+'meta.json')): print(m['id'],' '.join(f'g{g}:{m["u%d"%g]}' for g in m['grades']),end='; ')
