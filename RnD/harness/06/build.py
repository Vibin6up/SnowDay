import re,os
S='/tmp/claude-1000/s/487352783984/scratchpad/06/site/'
def sub(f,a,b,n=1):
    p=S+f; t=open(p,encoding='utf-8').read()
    if a not in t: print('MISSING',f,a[:60]); return
    open(p,'w',encoding='utf-8').write(t.replace(a,b) if n==0 else t.replace(a,b,n))
sub('js/games/sled.js','      const report = (extra) => { if (HOOK)','''      window.__sled={fl,obs,get SZ(){return SZ},get sx(){return sx},set tx(v){tx=v},get rs(){return rs},get phase(){return phase}};
      const report = (extra) => { if (HOOK)''')
sub('js/games/delivery.js','      function syncInstanced() {','''      window.__del={fl:parcelsPool,obs:[],get SZ(){return PZ},get sx(){return sx},set tx(v){tx=v},get rs(){return rs},get phase(){return phase}};
      function syncInstanced() {''')
sub('js/games/snowball.js','autoT = U.rand(0.55, 1.0); autoAim();','autoT = U.rand(0.55, 1.0)*(HOOK.slow||1); autoAim();')
sub('js/games/snowball.js','aim.y += U.rand(-0.3, 0.3);','aim.y += U.rand(-0.3, 0.3)*(HOOK.jit||1);')
sub('js/games/cocoa.js','wait(0.25).then(() => { if (cur && cur.waiting) HOOK.answer','wait(HOOK.th||0.25).then(() => { if (cur && cur.waiting) HOOK.answer')
sub('js/games/bakery.js','        wait(0.25).then(() => {\n          if (!ctx.alive || phase !== "decorate")','        wait(HOOK.deco||0.25).then(() => {\n          if (!ctx.alive || phase !== "decorate")')
sub('js/games/fishing.js','!TEST && ','',0)
sub('js/games/fishing.js','        TEST.where = (which) => {','''        TEST.reel = reel; TEST.pick = (w) => { const o = w === "gold" ? gold : pool.find((f) => f.ans && f.mode !== "off" && f.mode !== "away" && !!f.ans.correct === !!w); if (o) pick(o); return !!o; };
        TEST.where = (which) => {''')
sub('js/games/studio.js','await ctx.wait(0.6);','await ctx.wait(HOOK.compose||0.6);')
sub('js/games/snowman.js','grow: (r) => {','stack: (r) => { if (!cur || cur.busy) return false; cur.r = r; cur.mesh.scale.setScalar(r); cur.holder.position.y = r * 0.95; tryStack(); return true; }, endRoll, req: () => theme.req, nballs: () => balls.length, grow: (r) => {')
sub('js/core/town.js','    skipIntro,\n    jump()','    skipIntro, st: () => st,\n    jump()')
p=S+'index.html'; t=open(p,encoding='utf-8').read()
t=t.replace('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js','lib/three.min.js')
t=t.replace('<head>','<head><script src="/vclock.js"></script>',1).replace('<script src="js/main.js"></script>','<script src="js/main.js"></script><script src="/bot.js"></script>')
open(p,'w',encoding='utf-8').write(t)
