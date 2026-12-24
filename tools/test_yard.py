#!/usr/bin/env python3
"""Everything the Lodge sells for the house and the yard must be SEEN at the child's house. Goes through the whole list.

Usage:  python3 tools/test_yard.py [--shots] [--owner DIR]        (needs what tools/shot.py needs; about 2 minutes)
--shots saves a cropped picture of every item in shots/review/W-01/. --owner DIR saves the four pictures for the owner.
Exit code 0 = pass, 1 = fail. The last lines say how many items were checked and which of them had nothing to show.

The list is the shop's own (SD.PORCH_CATALOG), and it must hold the same ids as server/catalog.json, so a new item is
tested the day it is added. For every item:
  1. the Lodge: a child with coins presses the real buttons (Buy, Yes; "Use" for a free or a won thing). Paid once, owned,
     and the save says where it is.
  2. the town, with that save: the shapes the item adds to the house are found in the scene (what is there with it and not
     without it), stand on the ground that is really drawn there (not buried, not floating) and not inside the house.
  3. pictures from the town's own camera, from the road and from the path: the same moment is drawn with the item and
     without it. What differs is what the child sees of it; compared with the item drawn alone, that is the share which
     nothing hides. A door, wreath, light ... must also look different from every other one of its kind.
Yard things are tried in all five places. Then: a full yard seen by children of all five sizes and on phones, a reload, putting
away and swapping, the full-yard question, "You have a decoration waiting!", calm mode, and what a full yard costs to draw.
"""
import argparse, base64, io, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import leakwatch, shot
from PIL import Image

LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
FULL = {"door": "candy", "wreath": "lights", "lights": "rainbow", "icicles": "rainbow", "lantern": "berry", "mat": "star", "mailbox": "rocket",
        "spots": {"porchLeft": "gift_stack", "porchRight": "gold_snowglobe", "lawnLeft": "inf_cat", "lawnCenter": "inf_snowman", "lawnRight": "inf_bear"}}
HALF = {"door": "holly", "wreath": "berry", "lights": "warm", "icicles": "none", "lantern": "classic", "mat": "holly", "mailbox": "classic",
        "spots": {"porchLeft": "mini_pine", "porchRight": "snow_lantern", "lawnLeft": "none", "lawnCenter": "none", "lawnRight": "inf_penguin"}}
NONE = {"porchLeft": "none", "porchRight": "none", "lawnLeft": "none", "lawnCenter": "none", "lawnRight": "none"}
VIEWS = {"road": [0, -31.5], "path": [0, -41]}      # where the child stands, looking at the house; the town places the camera
SEEN = 0.5       # of a yard thing standing alone, this share must be free to see from the better place...
FROM_ROAD = 0.3  # ...and this much from the road, where the neighbours walk by
CHANGED = {"path": 60, "road": 12}   # points of a 1366 x 768 picture that clearly change with a door, mat, lantern ...

HELP = r"""
window.SD_TOWN_TEST={noIntro:true};
window.__y=(function(){
 const T=()=>THREE,$=(i)=>document.getElementById(i);let rt=null,buf=null;
 const Y={
  anchor:()=>SD.Town.porchAnchor,
  /** Give the child this house and rebuild it the way the town does. */
  dress(porch){const p=SD.save.player;p.porch=SD.save.normPorch(porch);SD.Town.refreshPorch(p)},
  /** Every corner of everything on the house and in the yard, in town coordinates, with its colour. */
  points(){const out=new Map(),v=new (T().Vector3)(),a=Y.anchor();a.updateMatrixWorld(true);
   a.traverse(m=>{if(!m.isMesh||m.isInstancedMesh)return;for(let q=m;q&&q!==a;q=q.parent)if(q.name==='yardSpotRings')return;
    const g=m.geometry.attributes,c=g.color;for(let i=0;i<g.position.count;i++){v.fromBufferAttribute(g.position,i).applyMatrix4(m.matrixWorld);
     out.set([v.x.toFixed(3),v.y.toFixed(3),v.z.toFixed(3),c?[c.getX(i).toFixed(2),c.getY(i).toFixed(2),c.getZ(i).toFixed(2)]:0].join(),[v.x,v.y,v.z])}});return out},
  sum(){return [...Y.points().keys()].sort().reduce((h,s)=>{for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h},7)},
  draw(){const E=SD.E,r=E.renderer,w=r.domElement.width,h=r.domElement.height;
   if(!rt||rt.width!==w||rt.height!==h){if(rt)rt.dispose();rt=new (T().WebGLRenderTarget)(w,h)}
   const was=r.getRenderTarget();r.setRenderTarget(rt);r.clear();r.render(E.scene,E.camera);const b=new Uint8Array(w*h*4);r.readRenderTargetPixels(rt,0,0,w,h,b);r.setRenderTarget(was);return b},
  /** Only the house's own decorations in an empty world, for as long as f runs. */
  alone(f){const E=SD.E,off=[],a=Y.anchor(),hide=o=>{if(o.visible&&!o.isLight){o.visible=false;off.push(o)}};
   E.scene.children.forEach(o=>o!==E.world&&hide(o));E.world.children.forEach(o=>o!==a.parent&&hide(o));a.parent.children.forEach(o=>o!==a&&hide(o));
   a.children.forEach(o=>o.name==='yardSpotRings'&&hide(o));const bg=E.scene.background;E.scene.background=null;try{return f()}finally{off.forEach(o=>o.visible=true);E.scene.background=bg}},
  /** What differs between two pictures: any = a little, strong = clearly. */
  diff(a,b,only){const w=rt.width,h=rt.height,m=new Uint8Array(w*h);let any=0,strong=0,x0=w,x1=0,y0=h,y1=0;
   for(let i=0;i<m.length;i++){if(only&&!only[i])continue;const j=i*4,d=Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]);
    if(d>4){m[i]=1;any++;if(d>60)strong++;const x=i%w,y=h-1-(i/w|0);if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
   const k=1366*768/(w*h);return {mask:m,any,strong:Math.round(strong*k),box:any?[x0/w,y0/h,x1/w,y1/h]:null}},
  /** The house with this and with that: what the child sees of the difference, and how much of it is hidden. */
  versus(withIt,without){const d=(p)=>{Y.dress(p);return [Y.draw(),Y.alone(Y.draw)]},a=d(withIt),b=d(without);
   const all=Y.diff(a[1],b[1]),s=Y.diff(a[0],b[0],all.any?all.mask:null);return {share:all.any?s.any/all.any:0,strong:s.strong,size:all.any,box:s.box}},
  /** The height of what is drawn under a point: snow, path, porch floor. */
  floor(x,z,from){const r=new (T().Raycaster)(new (T().Vector3)(x,from,z),new (T().Vector3)(0,-1,0)),stat=[];r.camera=SD.E.camera;
   SD.E.world.children.forEach(o=>{if(o!==Y.anchor().parent)stat.push(o)});SD.E.world.updateMatrixWorld(true);
   const h=r.intersectObjects(stat,true).filter(q=>q.object.isMesh&&q.object.material&&!q.object.material.transparent);return h.length?h[0].point.y:null},
  /** What the item adds to the scene: where it stands, and what is wrong with that. */
  body(withIt,without){Y.dress(without);const b=Y.points();Y.dress(withIt);const v=[...Y.points()].filter(e=>!b.has(e[0])).map(e=>e[1]);if(!v.length)return {n:0};
   const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];v.forEach(p=>p.forEach((c,i)=>{lo[i]=Math.min(lo[i],c);hi[i]=Math.max(hi[i],c)}));
   const a=Y.anchor().position,cx=(lo[0]+hi[0])/2,cz=(lo[2]+hi[2])/2,f=Y.floor(cx,cz,1.6);
   return {n:v.length,lo,hi,at:[cx-a.x,cz-a.z],floor:f,under:f==null?0:v.filter(p=>p[1]<f-0.12).length/v.length,
    inside:v.filter(p=>Math.abs(p[0]-a.x)<4.95&&p[2]-a.z<2.45&&p[2]-a.z>-2.45&&p[1]<4.6).length/v.length}},
  /** A fresh child in the shop: only this in the pocket. */
  fresh(coins,owned,porch){const p=SD.save.player;p.coins=coins;p.owned=owned||[];p.porch=SD.save.normPorch(porch||{spots:%NONE%});document.querySelector('#ctabs .tab[data-tab="porch"]').click()},
  card(name){return [...document.querySelectorAll('#cpages .shop-card')].find(c=>c.querySelector('.shop-name').textContent===name)},
  calls(){return SD.E.renderer.info.render.calls},
  /** Middle time of drawing one picture, waiting for the card to finish it. */
  ms(n){const g=SD.E.renderer.getContext(),b=new Uint8Array(4),t=[];for(let i=0;i<n;i++){const a=performance.now();SD.E.renderer.render(SD.E.scene,SD.E.camera);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,b);t.push(performance.now()-a)}t.sort((x,y)=>x-y);return t[n>>1]}
 };return Y})();
""".replace("%NONE%", json.dumps(NONE))


class Test:
    def __init__(self, a):
        self.a, self.b, self.fails, self.broken, self.name = a, None, [], {}, ""
        self.dir = os.path.join(shot.ROOT, "shots", "review", "W-01"); os.makedirs(self.dir, exist_ok=True)
    def ok(self, good, what, more="", item=None):
        if not good or item is None: print(f"  {'ok  ' if good else 'FAIL'}  {what}{'' if good or more == '' else ': ' + str(more)}", flush=True)
        if not good:
            self.fails.append(f"{what} {more}")
            if item: self.broken.setdefault(item, []).append(what)
        return good
    def js(self, x): return self.b.ev(x)
    def need(self, expr, what, secs=60):
        if not self.b.wait_for(expr, secs): raise RuntimeError(f"{what} did not come within {secs} s; " + "; ".join(self.b.errors()[:3]))
    def click(self, sel): self.js(f"document.querySelector({json.dumps(sel)}).click();0")

    def open(self, w=1366, h=768, **player):
        self.close()
        p = {"id": "kid", "name": "Maya", "grade": 2, "subject": "both", "coins": 0, "look": LOOK, "porch": {"spots": NONE}, "townSeen": {"deco": 1}, **player}
        self.b = shot.Browser({"w": w, "h": h, "outDir": self.dir, "inject": leakwatch.INJECT + HELP, "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
                               "seed": {"players": [p], "settings": {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "high", "timeOfDay": "day"}}})
        self.town()
    def town(self):
        self.need("window.SD&&SD.App&&SD.App.mode==='title'&&document.querySelector('#playerGrid button')", "the title")
        self.click("#playerGrid button"); self.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", "the town"); time.sleep(1)
    def errors(self):
        bad = [e for e in self.b.errors() if e.startswith(("[PAGE ERROR]", "[console.error]"))] + ["missing " + m for m in self.b.srv.missing]
        self.ok(not bad, "no errors on the page", bad[:3])
    def close(self):
        if self.b: self.errors(); self.b.close(); self.b = None
    def stand(self, view, still=True):
        """The child in front of the house, the camera where the town puts it. still: nothing breathes or twinkles."""
        x, z = VIEWS[view]; self.js(f"SD.E.reduceMotion={'true' if still else 'false'};SD.Town.test.place({x},{z},Math.PI);0"); time.sleep(0.35)
    def lodge(self):
        self.js("SD.App.enterLodge();0"); self.need("SD.App.mode==='lodge'&&!document.getElementById('fade').classList.contains('on')", "the lodge")
        for _ in range(4):    # the way there leads past other doors, which ask, too
            self.js("SD.Lodge.test.go('porch');0"); self.need("!document.getElementById('create').hidden||!document.getElementById('confirm').hidden", "the porch counter")
            if self.js("!document.getElementById('create').hidden"): break
            self.click("#cfYes" if "Porch" in self.js("document.getElementById('cfHead').textContent") else "#cfNo"); time.sleep(0.4)
            if self.js("!document.getElementById('create').hidden"): break
        self.need("!document.getElementById('create').hidden&&document.querySelectorAll('#cpages .shop-card').length>20", "the porch shop")
    def leave(self):
        self.click("#createBack"); self.need("document.getElementById('create').hidden", "the end of the shop")
        self.click("#homeBtn"); self.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", "the town again"); time.sleep(0.8)
    def crop(self, box, name, grow=0.35):
        self.ok(self.js("['confirm','yardSpotModal','goalsModal'].every(i=>document.getElementById(i).hidden)"), "nothing lies over the picture", name, name)
        im = Image.open(io.BytesIO(base64.b64decode(self.b.call("GET", "/screenshot")))).convert("RGB"); W, H = im.size; x0, y0, x1, y1 = box
        gx, gy = max(40, (x1 - x0) * W * grow), max(40, (y1 - y0) * H * grow)
        im.crop((int(max(0, x0 * W - gx)), int(max(0, y0 * H - gy)), int(min(W, x1 * W + gx)), int(min(H, y1 * H + gy)))).save(os.path.join(self.dir, name), quality=88)

    # ---- 1. the Lodge
    def shop(self):
        """Buy everything with the real buttons. Gives {item id: the house as the save has it afterwards}."""
        print("\nThe Lodge: every item bought with its own buttons", flush=True)
        self.lodge(); cat = self.js("SD.PORCH_CATALOG"); homes = {}
        want = {i["id"] for i in json.load(open(os.path.join(shot.ROOT, "server", "catalog.json"), encoding="utf-8"))["items"] if i["kind"] == "porch"}
        items = [(c, i, i.get("key") or f"porch:{c}:{i['id']}") for c in cat for i in cat[c]]
        self.ok({k for _, _, k in items} == want, "the shop and server/catalog.json hold the same items", {k for _, _, k in items} ^ want)
        self.items = [(c, i, k) for c, i, k in items if i["id"] != "none"]
        for c, i, key in self.items:
            price, name = i.get("price") or 0, json.dumps(i["name"])
            other = next((o["id"] for o in cat[c] if o["id"] != i["id"]), "none")     # something else hangs there now, so the button has work to do
            before = {"spots": NONE} if c == "yard" else {"spots": NONE, c: other}
            owned = ["yard:" + i["id"]] if i.get("secretReward") else []
            self.js(f"__y.fresh({500 if price else 0},{json.dumps(owned)},{json.dumps(before)});0")
            go = self.js(f"(()=>{{const c=__y.card({name}),b=c&&c.querySelector('[data-go]');if(!b)return 'no button';const g=b.dataset.go;b.click();return g}})()")
            if price: self.need("!document.getElementById('confirm').hidden", "the question before buying " + key); self.click("#cfYes"); time.sleep(0.4)      # a purchase keeps other tabs out for a moment (SD.save.buyAsync)
            r = self.js("SD.save.flush();({coins:SD.save.player.coins,owned:SD.save.player.owned,porch:SD.save.player.porch,again:SD.save.normPorch(JSON.parse(JSON.stringify(SD.save.player.porch))),disk:JSON.parse(localStorage.getItem('snowDay.v1')).players[0].porch})")
            self.ok(go == ("buy" if price else "wear") and r["coins"] == (500 - price if price else 0) and (not price or key in r["owned"]), f"{key}: paid once and owned", [go, r["coins"], r["owned"]], key)
            placed = i["id"] in r["porch"]["spots"].values() if c == "yard" else r["porch"][c] == i["id"]
            self.ok(placed, f"{key}: the save says where it is", r["porch"], key)
            self.ok(r["porch"] == r["again"] == r["disk"], f"{key}: the same after saving and loading", "", key)
            homes[key] = r["porch"]
        print(f"  {len(self.items)} items bought or taken", flush=True)
        self.leave(); return homes, cat

    # ---- 2 and 3. the town
    def seen(self, homes, cat):
        print("\nThe town: every item at the house", flush=True)
        bare = {"spots": NONE}; spots = self.js("SD.Town.HOME_SPOTS"); rows = {}
        for view in VIEWS:
            self.stand(view)
            for c, i, key in self.items:
                if c == "yard":
                    v = self.js(f"__y.versus({json.dumps(homes[key])},{json.dumps(bare)})")
                else:   # against every other one of its kind: the least of the differences counts
                    all_v = [self.js(f"__y.versus({json.dumps(homes[key])},{json.dumps({**homes[key], c: o['id']})})") for o in cat[c] if o["id"] != i["id"]]
                    v = min(all_v, key=lambda x: x["strong"])
                rows.setdefault(key, {})[view] = v
                if self.a.shots and view == "path" and v["box"]:
                    self.js(f"__y.dress({json.dumps(homes[key])});0"); time.sleep(0.15); self.crop(v["box"], "item-" + key.replace(":", "-") + ".jpg")
        for c, i, key in self.items:
            r = rows[key]; best = max(v["share"] for v in r.values())
            others = [bare] if c == "yard" else [{**homes[key], c: o["id"]} for o in cat[c] if o["id"] != i["id"]]     # a plain wreath has no corner that a wreath with berries lacks
            body = max((self.js(f"__y.body({json.dumps(homes[key])},{json.dumps(o)})") for o in others), key=lambda x: x["n"])
            print(f"  {key:28} " + "  ".join(f"{v}: {r[v]['share']:4.0%} free, {r[v]['strong']:5} points" for v in r), flush=True)
            self.ok(body["n"] > 0, f"{key}: is in the scene", "nothing was added", key)
            for v in VIEWS: self.ok(r[v]["strong"] >= CHANGED[v], f"{key}: can be seen from the {v}", f"{r[v]['strong']} points change", key)
            if c == "yard" and body["n"]: self.ok(best >= SEEN and r["road"]["share"] >= FROM_ROAD, f"{key}: nothing hides it", f"{best:.0%}, from the road {r['road']['share']:.0%}", key)
            if c in ("yard", "mat") and body["n"]: self.standing(key, body, key)
            elif body["n"]: self.ok(body["inside"] < 0.02, f"{key}: not inside the wall", f"{body['inside']:.0%}", key)
        print("\nEvery yard thing in all five places", flush=True)
        yard = [(i, k) for c, i, k in self.items if c == "yard"]; low = []
        for view in VIEWS:
            self.stand(view)
            for i, key in yard:
                for s in spots:
                    home = {"spots": {**NONE, s["id"]: i["id"]}}; v = self.js(f"__y.versus({json.dumps(home)},{json.dumps(bare)})")
                    low.append((v["share"], f"{key} at {s['id']} from the {view}"))
                    self.ok(v["strong"] >= CHANGED[view] and v["share"] >= FROM_ROAD, f"{key} at {s['id']}: seen from the {view}", f"{v['share']:.0%}, {v['strong']} points", key)
                    if view == "road":
                        b = self.js(f"__y.body({json.dumps(home)},{json.dumps(bare)})")
                        if self.ok(b["n"] > 0, f"{key} at {s['id']}: is in the scene", "", key):
                            self.standing(f"{key} at {s['id']}", b, key); self.ok(abs(b["at"][0] - s["pos"][0]) < 0.6 and abs(b["at"][1] - s["pos"][2]) < 0.6, f"{key} at {s['id']}: in its place", b["at"], key)
        print(f"  {len(yard)} things x {len(spots)} places; the most hidden one: {min(low)[1]}, {min(low)[0]:.0%} free", flush=True)
    def standing(self, what, b, key):
        gap = b["lo"][1] - (b["floor"] if b["floor"] is not None else -9)
        self.ok(b["floor"] is not None and gap < 0.1, f"{what}: not floating", f"{gap:.2f} above the ground", key)
        self.ok(b["under"] < 0.1 and b["hi"][1] - b["floor"] > (0.02 if "mat" in what else 0.8), f"{what}: not buried", f"{b['under']:.0%} under the ground", key)
        self.ok(b["inside"] < 0.02, f"{what}: not inside the house", f"{b['inside']:.0%}", key)

    def full(self):
        """A full yard: seen by children of every size, and on other screens; every place still shows its thing."""
        print("\nA full house", flush=True)
        def look(where):
            for view in VIEWS:
                self.stand(view)
                for s in NONE:
                    v = self.js(f"__y.versus({json.dumps(FULL)},{json.dumps({**FULL, 'spots': {**FULL['spots'], s: 'none'}})})")
                    self.ok(v["share"] >= 0.25 or view == "path" and where != "", f"full yard{where}, {s} from the {view}", f"{v['share']:.0%} free", FULL["spots"][s])
        for g in range(1, 6): self.js(f"SD.App.kid.setGrade({g});0"); look(f", child of size {g}")
        print("  children of all 5 sizes see every place", flush=True)
        for w, h in ((844, 390), (390, 844)):
            self.b.fit(w, h); time.sleep(0.6); look(f", {w}x{h}"); print(f"  {w}x{h} too", flush=True)
        self.b.fit(1366, 768); time.sleep(0.5)

    # ---- the rest of the promise
    def keeps(self):
        print("\nIt stays, and it can be put away", flush=True)
        self.js(f"SD.save.setPorch({json.dumps(FULL)});SD.Town.refreshPorch(SD.save.player);SD.E.reduceMotion=true;0"); a = self.js("__y.sum()")
        self.js("window.__old=1;location.reload();0"); self.need("!window.__old", "a fresh page"); self.town()
        self.js("SD.E.reduceMotion=true;SD.Town.refreshPorch(SD.save.player);0"); self.ok(self.js("__y.sum()") == a, "after a reload the house looks the same, corner by corner")
        self.js("SD.UI.openYardSpot('lawnLeft','Left Front Lawn',()=>SD.Town.refreshPorch(SD.save.player));0")
        self.js("document.querySelector('#ysGrid button').click();0")
        self.ok(self.js("SD.save.player.porch.spots.lawnLeft") == "none" and self.js("__y.sum()") != a, "a circle in the yard clears its place")

        self.lodge(); card = lambda n: self.js(f"(()=>{{const c=__y.card({json.dumps(n)});return c?c.querySelector('.shop-foot').textContent:''}})()")
        press = lambda n: self.js(f"__y.card({json.dumps(n)}).querySelector('[data-go]').click();0")
        S = "Giant Inflatable Snowman"
        self.js("__y.fresh(500);0"); press(S); self.need("!document.getElementById('confirm').hidden", "the question"); self.click("#cfYes"); time.sleep(0.1)
        self.ok(self.js("[SD.save.player.coins,Object.values(SD.save.player.porch.spots).filter(x=>x==='inf_snowman').length]") == [405, 1], "500 coins, snowman 95: 405 left and one snowman in the yard")
        self.ok("In your yard" in card(S), "the shop says it is in the yard", card(S))
        press(S); self.ok(self.js("Object.values(SD.save.player.porch.spots).every(x=>x==='none')&&SD.save.owns('porch:yard:inf_snowman')"), "the shop puts it away again, still owned", card(S))
        press(S); self.ok("In your yard" in card(S), "and back")

        spots = "Object.values(SD.save.player.porch.spots).join()"; full = {"spots": {k: "mini_pine" for k in NONE}}
        self.js(f"__y.fresh(500,[],{json.dumps(full)});0"); was = self.js(spots); press(S); self.need("!document.getElementById('confirm').hidden", "the question"); self.click("#cfYes"); time.sleep(0.3)
        self.ok(self.js("!document.getElementById('yardSpotModal').hidden&&document.querySelectorAll('#ysGrid button').length") == 5 and self.js(spots) == was, "a full yard: nothing is thrown out, the child is asked which of the five")
        top = self.js("(()=>{const r=document.querySelector('#ysGrid button').getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!(e&&e.closest('#ysGrid'))})()")
        self.ok(top, "the question lies on top of the shop"); self.b.shot("full-yard-question.jpg", 88)
        self.click("#ysClose"); self.ok(self.js(spots) == was and self.js("SD.save.player.coins") == 405, "closing it changes nothing: owned, paid once"); press(S); time.sleep(0.2)
        self.js("document.querySelectorAll('#ysGrid button')[2].click();0"); self.ok(self.js("Object.values(SD.save.player.porch.spots).filter(x=>x==='inf_snowman').length") == 1 and self.js("document.getElementById('yardSpotModal').hidden"), "a choice swaps that one place")
        self.leave()

        print("\nThe house behind the child in the dress-up view", flush=True)
        self.js(f"SD.save.setPorch({json.dumps(FULL)});0"); self.click("#closetBtn")
        self.need("SD.App.mode==='closet'&&!document.getElementById('create').hidden&&!document.getElementById('fade').classList.contains('on')", "the dress-up view"); time.sleep(1)
        look = "(()=>{const h=[];SD.E.world.traverse(m=>{if(m.isMesh&&!m.isInstancedMesh&&m.geometry.attributes.color)h.push(m.geometry.attributes.position.count+':'+m.geometry.attributes.color.array.slice(0,60).join())});return h.join('|')})()"
        a = self.js(look); self.b.shot("dress-up.jpg", 88); self.click('#ctabs .tab[data-tab="porch"]'); self.js("SD.save.player.owned=['porch:door:gold'];0"); self.click('#ctabs .tab[data-tab="porch"]')
        self.js("__y.card('Sunburst Gold').querySelector('[data-go]').click();0"); time.sleep(0.3)
        self.ok(self.js("SD.save.player.porch.door") == "gold" and self.js(look) != a, "a new door is there at once"); self.click("#createBack")
        self.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", "the town again"); time.sleep(0.8)

        print("\nThe Golden Snowglobe from the goals window", flush=True)
        def place():
            if self.js("document.getElementById('goalsModal').hidden"): self.click("#goalsBtn"); self.need("!document.getElementById('goalsModal').hidden", "the goals window")
            self.js("[...document.querySelectorAll('.goal-secret')].find(x=>x.textContent.includes('Golden Snowglobe')).querySelector('button').click();0"); time.sleep(0.2)
        self.js(f"SD.save.player.owned=['yard:gold_snowglobe'];SD.save.setPorch({{spots:{json.dumps(NONE)}}});0")
        place(); self.ok("gold_snowglobe" in self.js(spots), "Place puts it in the yard", self.js(spots))
        place(); self.ok(self.js(spots).count("gold_snowglobe") == 1, "pressed twice: still one")
        self.js(f"SD.save.setPorch({json.dumps(full)});0"); place()
        self.ok(self.js("document.querySelectorAll('#ysGrid button').length") == 5 and not self.js("document.getElementById('yardSpotModal').hidden") and "gold" not in self.js(spots), "with a full yard it asks, too")
        self.ok(self.js("(()=>{const r=document.querySelector('#ysGrid button').getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!(e&&e.closest('#ysGrid'))})()"), "the question lies on top of the goals")
        self.js("document.querySelector('#ysGrid button').click();0"); self.ok("gold_snowglobe" in self.js(spots), "and swaps")
        self.ok(self.js("SD.save.setYardSpot('yardLeft','inf_cat')") is None, "a place that does not exist is refused")

    def waiting(self):
        print("\nA child who bought one before the repair", flush=True)
        self.open(coins=405, owned=["porch:yard:inf_snowman"], townSeen={"cocoa": 1})
        self.need("!document.getElementById('confirm').hidden", "the news that a decoration waits", 20); self.b.shot("waiting.jpg", 88)
        self.ok(self.js("document.getElementById('cfHead').textContent") == "You have a decoration waiting!", "it is told")
        self.click("#cfYes"); time.sleep(0.4)
        self.ok(self.js("[SD.save.player.coins,Object.values(SD.save.player.porch.spots).includes('inf_snowman')]") == [405, True], "Place: it stands in the yard, no coins change")
        self.js("SD.save.setYardSpot('lawnLeft','none');['porchLeft','porchRight','lawnCenter','lawnRight'].forEach(k=>SD.save.setYardSpot(k,'none'));window.__old=1;location.reload();0")
        self.need("!window.__old", "a fresh page"); self.town(); time.sleep(4); self.ok(self.js("document.getElementById('confirm').hidden"), "said once: not again after it was put away")
        self.open(owned=["porch:yard:inf_snowman", "yard:snowdog"], porch={"spots": {**NONE, "porchLeft": "mini_pine", "lawnLeft": "mini_pine"}}, townSeen={"cocoa": 1})
        self.need("!document.getElementById('confirm').hidden", "the news that two decorations wait", 20); self.click("#cfYes"); time.sleep(0.4)
        self.ok(self.js("Object.values(SD.save.player.porch.spots).filter(x=>x!=='none').sort().join()") == "inf_snowman,mini_pine,mini_pine,snowdog", "two at once, and nothing else is moved")

    def cost(self):
        print("\nWhat a full yard costs", flush=True)
        self.open(); out = {}
        for name, home in (("empty", {"spots": NONE}), ("full", FULL)):
            self.js(f"__y.dress({json.dumps(home)});0")
            for v in VIEWS:
                self.stand(v, still=False); time.sleep(0.6); out[name, v] = (self.js("__y.calls()"), self.js("SD.E.renderer.info.render.triangles"), self.js("__y.ms(40)"))
                print(f"  {name:5} from the {v}: {out[name, v][0]} draw calls, {out[name, v][1]} triangles, {out[name, v][2]:.1f} ms a picture", flush=True)
        for v in VIEWS: self.ok(out["full", v][0] - out["empty", v][0] <= 12, f"a full yard adds at most 12 draw calls from the {v}", out["full", v][0] - out["empty", v][0])
        budget = json.load(open(os.path.join(shot.ROOT, "tests", "perf", "budgets.json"), encoding="utf-8")); most = min(m["places"]["town"]["calls"] for m in budget["machines"].values() if m.get("places")) * 1.1 + 3
        self.ok(max(o[0] for o in out.values()) <= most, f"within the town's budget of {most:.0f} draw calls")
        self.js(f"__y.dress({json.dumps(FULL)});__y.dress({json.dumps({'spots': NONE})});0"); time.sleep(0.5); a = self.js("SD.E.renderer.info.memory.geometries")
        self.js(f"for(let i=0;i<10;i++){{__y.dress({json.dumps(FULL)});__y.draw();__y.dress({json.dumps({'spots': NONE})});__y.draw()}}0"); n = self.js("SD.E.renderer.info.memory.geometries")
        self.ok(n <= a, "decorating ten times leaves no shape behind", f"{a} then {n}")
        self.stand("path", still=False); self.js(f"__y.dress({json.dumps(FULL)});0"); time.sleep(0.3); move = "(()=>{const a=__y.sum();return new Promise(r=>setTimeout(()=>r(a!==__y.sum()),500))})()"
        self.ok(self.js(move), "blow-up figures breathe"); self.js("SD.E.reduceMotion=true;0"); time.sleep(0.2); self.ok(not self.js(move), "in calm mode everything stands still")

    def owner(self, d):
        self.dir = os.path.abspath(d); os.makedirs(self.dir, exist_ok=True)
        for name, home, w, h in (("1-empty-yard", {"spots": NONE}, 1366, 768), ("2-half-decorated", HALF, 1366, 768), ("3-fully-decorated", FULL, 1366, 768), ("4-phone-sideways", FULL, 844, 390)):
            self.open(w, h, porch=home); self.stand("path", still=False); time.sleep(0.8); print("  " + self.b.shot(name + ".jpg", 90))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--shots", action="store_true"); ap.add_argument("--owner"); a = ap.parse_args(); t = Test(a); t.items = []
    try:
        if a.owner: t.owner(a.owner)
        else:
            t.open(); homes, cat = t.shop(); t.seen(homes, cat); t.full()
            for part in (t.keeps, t.waiting, t.cost):
                try: part()
                except Exception as e: t.ok(False, part.__name__ + " stopped", e)
        t.close()
    except Exception as e:
        t.fails.append(str(e)); print(f"STOPPED: {e}", flush=True)
        if t.b: t.b.close()
    if t.items:
        bad = {k: v for k, v in t.broken.items() if k in {x[2] for x in t.items}}
        print(f"\n{len(t.items)} items checked, {len(bad)} with something wrong" + "".join(f"\n  {k}: {'; '.join(dict.fromkeys(w.split(': ', 1)[-1] for w in v))}" for k, v in bad.items()))
    print("test_yard: " + (f"FAIL, {len(t.fails)} problem(s)" if t.fails else "ok")); sys.exit(1 if t.fails else 0)

if __name__ == "__main__":
    main()
