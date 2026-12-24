#!/usr/bin/env python3
"""Honest play against the strict ledger (`ledger_enforce` on), and made-up coins against it. The proof the owner needs before that switch is used.

Usage:  export SNOWDAY_DEV_NAME=<a name of your own>;  python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_ledger.py                 everything
        python3 tools/test_ledger.py sled finds      only these: a game's id, "finds", "santa", "shop", "door", "forged"

One made-up child plays every game to its own end with the bots of tools/playbot.py: once with every answer right, once with every
third one wrong. Then the finds of the town, a snow flurry, Santa's five visits of a day (four pay) and the shop. Between them everything
is sent. After each: nothing refused, nothing held, no new row on the owner's list of unlikely events, and the same coins and things on
both sides. The page runs on playbot's fast clock with the network cut and is slowed down to send: so the server sees the events the
minutes apart that they really were. The weekly bonus of the plan is not in the game yet: nothing pays it, so there is nothing to prove.
The switch is put back at the end, and so is the rest (tools/test_sync.py, whose relay and children these are). Exit 1 when a check fails."""
import atexit, json, os, re, sys, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clocks, playbot, test_santa, test_sync as T
from test_sync import MINE, Page, R, child, clean, flags, ok, server, sql, value

GAMES = ["snowball", "snowman", "sled", "fishing", "cocoa", "skating", "studio", "delivery", "bakery"]
HELP = test_santa.HELP.replace("out.onDisk=JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins-__other()-c0;", "")
table = []

class Player(Page):
    def ready(self):
        # the teacher's settings come again and again from the server and would put these back (C.fit in js/core/sync.js)
        self.ev("__ready();(()=>{const mine=()=>Object.assign(SD.save.settings,{roamLimit:0,sound:false,unlockAllGames:true}),f=SD.Sync.fit;SD.Sync.fit=function(){const r=f.apply(this,arguments);mine();return r};mine()})();0")
    def fast(self, js, secs=300, after=""):
        """Run it on the fast clock, with the line cut: the events wait and go when the page is back at its usual pace."""
        R.mode = "down"; self.ev("window.__turbo=true;__job(async()=>{" + (js if "return" in js else "return " + js) + "})")
        try:
            if not self.wait_for("window.__r", secs): raise RuntimeError("no end within %d s: %s" % (secs, self.ev("JSON.stringify([SD.App.mode,SD.E.paused,SD.Games.current(),SD.AccountUI.screen])")))
            r = self.ev("__r")
        finally: self.ev("window.__turbo=false;0"); R.mode = after
        if "e" in r: raise RuntimeError(r["e"][:400])
        return r["v"]
    def honest(self, name, what, want=None):
        self.sync(90); s, m = server("ledger"), self.me()
        flagged = [x for x in sql(f"SELECT kind, reasons, enforced, payload FROM sync_flags WHERE user_id IN {MINE} ORDER BY received_at").split("\n")[1:] if x]; new = flagged[self.flagged:]; self.flagged = len(flagged)
        refused = [x for x in R.told if "refused" in x]; R.told.clear()
        good = not new and not refused and s["balance"] == s["sum"] == m["coins"] and s["rows"] == s["distinct"] and set(s["items"]) == set(m["owned"]) and m["box"] == 0 and (want is None or want == m["coins"] - self.had)
        ok(good, f"{what}: +{m['coins'] - self.had} coins, nothing refused, nothing unlikely, both sides the same", {"flagged": new[:6], "refused": refused[:6], "server": s, "game": (m["coins"], m["owned"], m["box"]), "expected": want})
        table.append((name, what, m["coins"] - self.had, len(refused), len(new), good)); self.had = m["coins"]

def honest(want):
    print("\n== honest play, ledger_enforce on =="); child("ledger", "Linnet J.")
    with Player() as p:
        p.start += playbot.INJECT + HELP; p.arm(); p.flagged = p.had = 0
        p.go(); p.sign_in("ledger"); p.play(); p.ready()
        for g in GAMES:
            if g not in want: continue
            for right in (True, False):
                r = p.fast(f"window.__botOff=false;const r=await __play('{g}',null,{{right:{json.dumps(right)}}});window.__botOff=true;return r", 400)
                if not r["ok"]: ok(False, f"{g} came to its end", r); continue
                p.honest(g, f"{g}, {'every answer right' if right else 'every third answer wrong'}", r["gained"])
            n = [int(x) for x in value(f"SELECT COUNT(*), IFNULL(SUM(picked IS NULL OR picked = 'other'), 0), IFNULL(SUM(correct_first = 0), 0) FROM answer_events WHERE user_id IN {MINE} AND game_id = '{g}'").split()]
            ok(n[0] > 3 and n[1] == 0 and n[2] > 0, f"{g}: what the child picked is with every answer, right and wrong", n)
        if "finds" in want:
            n = p.fast("""let n=0;for(const at of [[-90,-24],[86,44],[-38,60]]){const c=SD.save.player.coins;SD.Town.test.teleport?SD.Town.test.teleport([at[0]+3,at[1]+3]):0;SD.Town.test.walkTo(at);
                if(await __until(()=>SD.save.player.coins>c||SD.save.player.townFound.ids.length>n,60))n++}return SD.save.player.townFound.ids.filter(x=>/^flake/.test(x)).length""")
            ok(n == 3, "the three golden snowflakes of the day are found by walking", n); p.honest("town finds", "three golden snowflakes")
            c = p.fast("""const c=SD.save.player.coins;SD.Town.test.squall();await __pause(1);const e=SD.Town.PLACES.home.ent;SD.Town.test.walkTo(e);await __until(()=>SD.save.player.coins>c,60);SD.Town.test.endSquall();return SD.save.player.coins-c""")
            ok(c > 0, "a snow flurry: the warm-up bonus", c); p.honest("town finds", "a snow flurry")      # the walk may cross a flake of the flurry too
        if "santa" in want:
            # All five before anything is sent: the server judges how far apart they were by the times in one batch.
            p.ev("SD.save.player.haste={last:[],open:0};0")     # the bot of the games answers faster than a child reads: its next cards would keep it waiting
            paid = []
            for i in range(5):
                r = p.fast("if(!await __until(__landed,2400))return{error:'no visit',s:__s()};return __take({answer:'right'})", 400, "down"); paid.append(r.get("paid")); ok("error" not in r, f"Santa's visit {i + 1} came by itself and a present was reached", r)
            R.mode = ""; ok(paid == [25, 25, 25, 25, 0], "four visits pay, the fifth leaves an ornament", paid)
            # Forty minutes of town time: a snow flurry may come on its own meanwhile and pay 3 for a warm-up, 2 for a flake. That is not Santa's.
            at = int(value(f"SELECT IFNULL(MAX(id), 0) FROM wallet_ledger WHERE user_id IN {MINE}")); p.honest("Santa", "a day's five visits, with their questions")
            rows = [x.split("\t") for x in sql(f"SELECT source, amount FROM wallet_ledger WHERE user_id IN {MINE} AND id > {at}").split("\n")[1:] if x]
            other = [r for r in rows if not r[0].startswith("santa_")]; ok(sum(int(r[1]) for r in rows if r[0].startswith("santa_")) == 100 and all(r[1] in ("2", "3") for r in other), "Santa paid 100, and nothing else paid but a flurry", other or rows)
        if "shop" in want:
            for item, price in (("ride:skates", 30), ("trail:frost", None)):
                price = price or next(i["price"] for i in json.load(open(T.ROOT + "/server/catalog.json"))["items"] if i["id"] == item)
                if p.me()["coins"] < price: continue
                ok(p.ev(f"SD.save.buyAsync('{item}',{price})"), f"bought {item} for {price}"); p.honest("shop", item, -price)

def door():
    """D100: a present nobody took waits at the door, one and never two; the next one lies on the ground meanwhile. Opened in any order, close together."""
    print("\n== presents at the door and on the ground, ledger_enforce on ==")
    waits = "await __until(()=>__landed()&&__s().gifts.some(g=>g.key==='door'),2400)"
    for name, visits, want in (
        ("the door, then the ground; then the ground, then the door",
         waits + ";const a=await __take({door:true,answer:'right'});const b=await __take({answer:'right'});" + waits + ";const c=await __take({answer:'right'});const d=await __take({door:true,answer:'right'});return [a,b,c,d]", [25] * 4),
        ("two visits missed: one present at the door, and the first one stays",
         "await __until(()=>__s().door,2400);const one=__s().door;await __until(__landed,2400);await __until(()=>!__s().fly,600);const two=__s().door,n=__s().gifts.filter(g=>g.key==='door').length;" + waits
         + ";const a=await __take({door:true,answer:'right'});const b=await __take({answer:'right'});return [a,b,{paid:one===two&&n===1?0:'the door changed'}]", [25, 25, 0]),
        ("one taken at the last moment, the next as soon as it is there",
         "await __until(__landed,2400);await __until(()=>__s().p-__s().fly.at>150,300);const a=await __take({answer:'right'});await __until(__landed,2400);const b=await __take({answer:'right'});return [a,b]", [25, 25])):
        clean(); child("ledger", "Linnet J.")
        with Player() as p:
            p.start += playbot.INJECT + HELP; p.arm(); p.flagged = p.had = 0; p.go(); p.sign_in("ledger"); p.play(); p.ready()
            r = p.fast(visits, 500); ok([x.get("paid") for x in r] == want, name + ": each paid as it should", r); p.honest("Santa", name)

def forged():
    """The review's cases (RnD/harness/phase2/F-19/review1: forge_http.py, probes.py forge), with the strict ledger."""
    print("\n== made up, ledger_enforce on =="); child("forge", "Rook K."); cat = json.load(open(T.ROOT + "/server/catalog.json"))
    import requests
    s = requests.Session(); r = s.post(T.SITE + "/api/v1/auth/test", json={"google_id": "seed-f19-forge"}, headers={"Origin": T.SITE}).json()["me"]; me = r["user"]["id"]
    def send(*events, account=me):
        sql("DELETE FROM rate_limits"); now = int(time.time() * 1000)
        q = s.post(T.SITE + "/api/v1/sync", json={"account": account, "client_time": now, "events": [{"id": str(uuid.uuid4()), "seq": i, "t": now, "type": t, "d": d} for i, (t, d) in enumerate(events)]}, headers={"Origin": T.SITE, "X-SD-CSRF": r["csrf"]})
        return q.json().get("results") or q.json()
    def no(what, res): ok(all(x["r"] == "refused" for x in res) and server("forge")["balance"] == 0 and not server("forge")["items"], what + ": refused", res[:3])
    no("200 events of 500 coins", send(*[("coins", {"amount": 500, "reason": "bonus", "place": "town"})] * 200))
    no("coins from a place that is none", send(("coins", {"amount": 5, "reason": "answer", "place": "moon"})))
    dear = max((i for i in cat["items"] if i["get"] == "buy"), key=lambda i: i["price"])
    no("the dearest thing at price 0", send(("purchase", {"item": dear["id"], "price": 0}))); no("at its price without the coins", send(("purchase", {"item": dear["id"], "price": dear["price"]})))
    no("a prize bought", send(("purchase", {"item": cat["achievement_rewards"][0]["item"], "price": 0})))
    no("Santa's question without his present", send(("santa", {"flyby": "d20270104-1", "part": "bonus", "coins": 20})))
    no("a snowflake that pays 400", send(("collect", {"key": "flake1", "coins": 400})))
    ok(send(("coins", {"amount": 5, "reason": "answer", "place": "sled"}), account="x" * 12)["error"]["code"] == "wrong_account", "another child's account id: wrong_account")
    with Page() as p:
        p.go(); p.sign_in("forge"); p.play(); p.ev("SD.save.addCoins(12);0"); p.sync(); p.ev("SD.save.addCoins(100000);0"); p.sync(120); s_ = server("forge")
        ok(s_["balance"] == p.me()["coins"] == 12, "one line in the console, addCoins(100000): the game is back at 12", (s_, p.me()["coins"])); ok(p.ev("SD.save.buy('ride:reindeer',0)") in (True, False) and p.sync() and not server("forge")["items"] and not p.me()["owned"], "a reindeer for nothing: refused, and gone from the game", p.me()); R.told.clear()

ALL = GAMES + ["finds", "santa", "shop", "door", "forged"]
def main():
    want = sys.argv[1:] or ALL
    if any(w not in ALL for w in want): sys.exit(__doc__)
    was = dict(line.split(None, 1) for line in flags().splitlines())
    def back():
        clean()
        for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
    atexit.register(back); clocks.pin(T.HOME); clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on"); flags("ledger_enforce", "on")
    for part, on in ((lambda: honest(want), any(w not in ("door", "forged") for w in want)), (door, "door" in want), (forged, "forged" in want)):
        if not on: continue
        R.mode = ""
        try: part()
        except Exception as e: ok(False, f"stopped: {type(e).__name__}: {e}")
    print("\n%-12s %-44s %6s %8s %8s" % ("", "", "coins", "refused", "flagged"))
    for n, w, c, r, f, g in table: print("%-12s %-44s %6d %8d %8d  %s" % (n, w[:44], c, r, f, "ok" if g else "FAIL"))
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
if __name__ == "__main__": main()
