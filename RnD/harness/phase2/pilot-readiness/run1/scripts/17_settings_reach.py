"""Does what the teacher sets for the class reach the child's game? Set five class settings, then look in the child's game."""
from lib import *
K = json.load(open(os.path.join(HERE, "class.json")))
GOOGLE.on()
SET = {"unlockAllGames": True, "qCount": 3, "secondTry": False, "roamLimit": 0, "calmMode": True, "readAloud": False}
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-teach-new1 newteacher@school.example Robin Teacher school.example\nwait 3")
    cur = inpage(b, "GET", "/teacher/classes/%s/settings" % K["cid"])["body"]; s0 = cur.get("settings") or cur
    print("before:", {k: s0.get(k) for k in SET})
    r = inpage(b, "PATCH", "/teacher/classes/%s/settings" % K["cid"], {"set": SET}); print("PATCH ->", r["status"], json.dumps(r["body"])[:200])
with Page("laptop", "/") as b:
    card_signin(b, "Gosling G."); print("town:", dress(b)); time.sleep(4)
    print("child's /me/config settings:", {k: (b.ev("SD.Account.config&&SD.Account.config.settings") or {}).get(k) for k in SET})
    print("in the game:", b.ev("JSON.stringify({qCount:SD.save.settings.qCount,secondTry:SD.save.settings.secondTry,roamLimit:SD.save.settings.roamLimit,unlockAll:SD.save.settings.unlockAllGames,calm:SD.save.settings.calmMode,readAloud:SD.save.settings.readAloud})"))
    b.ev("SD.FirstRun&&SD.FirstRun.stop&&SD.FirstRun.stop();0"); b.press("Map"); time.sleep(2)
    print("map:", re.sub(r"\s+", " ", b.text("#townMap") or "")[:500])
