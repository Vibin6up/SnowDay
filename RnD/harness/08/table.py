import json
meta=json.load(open('dump/meta.json'))
# id: (forms, what the forms are, correct 2023 code / verdict)
F={
'm1_add20':(1,'a + b + ten-frames','OK'),'m1_sub20':(1,'a − b + crossed ten-frames','OK'),
'm1_tensones':(2,'T tens and O ones make?; how many tens in N?','OK'),'m1_compare':(1,'a ▢ b, pick < = >','OK for g1; g2 is 2.NS.5'),
'm1_time':(1,'read clock :00/:30','OK'),'m1_coins':(3,'count coins; name the coin; value of a coin','OK'),
'm1_shapes':(3,'name shape; pick the picture; count sides','OK (rhombus, trapezoid, octagon go past it)'),
'm2_add100':(1,'2-digit + 2-digit','WEAK: 2.CA.1 is word problems; use 2.CA.2'),'m2_sub100':(1,'2-digit − 2-digit','WEAK: use 2.CA.2'),
'm2_skip':(1,'next in count by 2/5/10/100','OK'),'m2_placevalue':(3,'value of digit; H/T/O make?; expanded form sum','OK (+2.NS.2)'),
'm2_time5':(1,'read clock to 5 min','WRONG: 2.M.5 is time relationships; use 2.M.4'),'m2_coins':(1,'count p/n/d/q to $1','NOT IN 2023 LIST; use 2.M.6'),
'm2_arrays':(2,'r rows of c; r groups of c','NOT IN 2023 LIST; use 2.G.3 (g2), 3.CA.3 (g3)'),
'm3_addsub':(2,'column + ; column −','OK'),'m3_mult':(1,'a × b (sometimes with array)','WEAK: facts are 3.CA.6'),
'm3_div':(2,'n ÷ d; "n things shared by d kids"','WEAK: 3.CA.6 (word form 3.CA.7)'),'m3_round':(1,'nearest 10/100 (g4 adds 1,000)','OK g3; g4 is 4.NS.7'),
'm3_fractions':(3,'fraction shaded; pick the picture; dot on number line','OK (+3.NS.3 for the line)'),
'm3_area':(1,'rectangle, grid (g3) or labels (g4)','WRONG: 3.M.6 is perimeter; use 3.M.5 / 4.M.4'),'m3_perimeter':(1,'rectangle side labels','NOT IN 2023 LIST; use 3.M.6 / 4.M.4'),
'm3_time1':(1,'read clock to 1 min','OK (intervals missing)'),
'm4_addsub':(2,'4-5 digit column + ; −','WRONG: 4.CA.1 is multiplication; nearest is 3.CA.1'),'m4_mult':(4,'2×1, 3×1, 4×1, 2×2 digits','OK'),
'm4_divrem':(1,'n ÷ d = q Rr (dividend ≤ 368)','OK (standard goes to 4 digits)'),'m4_factors':(3,'factor of; multiple of; which is prime','OK (primes not in the text)'),
'm4_fracEquiv':(2,'pick equal fraction; missing numerator','OK'),'m4_fracCompare':(1,'a/b ▢ c/d','OK'),'m4_fracAddLike':(2,'like + ; like −','OK'),
'm4_decimals':(3,'hundred grid; fraction to decimal; greatest','OK (+4.NS.6)'),'m4_angles':(1,'name the angle','OK'),
'm5_mult':(3,'3×2, 2×2, 4×2 digits','WEAK: 5.CA.2 is word problems'),'m5_div':(2,'2-digit divisor; 1-digit divisor','OK (no remainders)'),
'm5_fracUnlike':(2,'unlike + ; −','OK (no mixed numbers)'),'m5_fracWhole':(2,'w × n/d; n/d of W','OK (no fraction × fraction)'),
'm5_decPlace':(2,'value of digit; round to tenth/hundredth','NOT IN 2023 LIST (NS stops at 5.NS.4); nearest 5.NS.1'),
'm5_decOps':(4,'+; −; × or ÷ power of ten; tenths × whole','OK'),'m5_order':(7,'7 expression shapes','WRONG in 2023 (5.CA.11 = coordinate plane); right in 2026'),
'm5_volume':(2,'cube picture; labelled box','OK (+5.M.5)'),'m5_convert':(2,'big to small; small to big','OK g5; g4 is 4.M.2'),
'e1_begin':(1,'starts like W','OK'),'e1_ending':(1,'ends like W','OK'),'e1_blends':(1,'__ed: which letters','OK (+1.RF.5)'),
'e1_vowels':(2,'same vowel sound as W; short or long?','OK'),'e1_rhyme':(1,'rhymes with W','WRONG: rhyme is not in 1.RF.3 or any grade 1 standard'),
'e1_sight':(2,'word in a sentence; find the word','WRONG: 1.RF.7 is affixes/compounds; use 1.W.8.c'),'e1_punctuation':(1,'end mark','OK'),
'e1_synonyms':(2,'synonym; antonym','OK g1; g2 is 2.RC.12'),
'e2_vowelteams':(1,'missing vowel team','OK'),'e2_rcontrolled':(1,'missing ar/or/er/ir/ur','OK'),'e2_compound':(3,'which is compound; ___ + b; a + ___','OK'),
'e2_contractions':(2,'short form of; what does it mean','OK'),'e2_plurals':(1,'one X, three ___','OK'),'e2_affixmeaning':(1,'meaning of un/re/ful word','OK'),
'e2_affixwords':(1,'word for the meaning','OK'),'e2_wordtypes':(3,'which is a noun; verb; adjective','OK'),'e2_keydetail':(5,'who, color, where, what did they do, snack','OK'),
'e3_partsofspeech':(6,'6 sentence frames, tag the marked word','OK'),'e3_homophones':(1,'fill the blank','OK'),'e3_irregularpast':(1,'fill the past tense','OK'),
'e3_affixes':(1,'meaning of the word','WRONG: 3.RF.2 is spelling patterns; use 3.RF.4 / 3.RC.13'),'e3_affixwords':(1,'word for the meaning','WRONG: same'),
'e3_contextclues':(1,'meaning of the marked word','OK'),'e3_causeeffect':(2,'cause; effect','OK'),'e3_mainidea':(1,'what is this mostly about','OK'),
'e4_roots':(1,'meaning of the root','OK (+4.RC.12)'),'e4_figurative':(1,'simile / metaphor / idiom','OK'),'e4_idioms':(1,'meaning of the idiom','OK'),
'e4_agreement':(3,'action verb; is/are; has/have','WEAK: agreement is not named in 4.W.6'),'e4_commas':(8,'8 comma and quote patterns','OK'),
'e4_shades':(2,'strongest; weakest','OK'),'e4_inference':(1,'question on 2-3 sentences','OK'),
'e5_morphology':(1,'meaning of the word','OK (+5.RC.13)'),'e5_affixes':(2,'part to meaning; meaning to part (3 kinds)','OK (+5.RC.13)'),
'e5_tense':(2,'fill the verb; same-tense sentence','OK'),'e5_conjunctions':(1,'fill the blank','WEAK: 5.W.6 is correlative; these are 4.W.6.e'),
'e5_figurative':(1,'name the device (4 kinds)','OK'),'e5_tone':(1,'name the tone','OK'),'e5_evidence':(2,'main idea; best evidence','OK (+5.RC.9)'),
'e5_theme':(2,'theme; inference','OK')}
print('| id | name | grades | code in game | 2023 check | group | inWorld | forms | what the forms are | distinct items (per grade) | median questions to first repeat |');print('|'+'---|'*11)
tot=0
for m in meta:
    f=F[m['id']];tot+=f[0]
    u=[m['u%d'%g] for g in m['grades']]
    d=' / '.join(('≥' if x[0]>=(1000 if m['id'][0]=='m' else 900) and m['id']!='m3_round' or m['id'] in('e2_keydetail','e3_partsofspeech') else '')+f'{x[0]:,}' for x in u)
    r=' / '.join('250+' if x[2]>=250 else str(x[2]) for x in u)
    print(f"| {m['id']} | {m['name']} | {','.join(map(str,m['grades']))} | {m['standard']} | {f[2]} | {m['group'].replace('Reading Foundations','RF').replace('Reading Comprehension','RC')} | {'yes' if m['inWorld'] else 'no'} | {f[0]} | {f[1]} | {d} | {r} |")
import sys
v=[f[2] for f in F.values()]
print(len(F),tot,sum(x.startswith('WRONG') for x in v),sum(x.startswith('NOT') for x in v),sum(x.startswith('WEAK') for x in v),sum(len(m['grades'])>1 for m in meta),file=sys.stderr)
for s in('m','e'):print(s,sum(F[m['id']][0] for m in meta if m['id'][0]==s),file=sys.stderr)
