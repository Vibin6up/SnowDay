"""On main: one game's file is missing or is a filter's text page. Does the rest play? Usage: SDROOT=<clone of main with test_boot.py> python3 missing_game.py"""
import os, sys, time, types
sys.path.insert(0, os.environ["SDROOT"] + "/tools")
import test_boot as T
a = types.SimpleNamespace(root="", browser="chrome")
seed = {"players": [dict(T.SEED["players"][0], townSeen={"tour": {"done": 1}})], "settings": dict(T.SEED["settings"], unlockAllGames=True)}
T.Site.send_ = T.Site.send
for fault in ("missing", "blockpage"):
    with T.Tab(a, rules={"js/games/bakery.js": fault}, seed=seed) as t:
        t.wait(T.UP, 40); t.ev("document.querySelector('.pcard').click()"); print(fault, "hub", t.wait("SD.App.mode==='hub'", 40)); time.sleep(3)
        print("  games", t.ev("SD.Games.list().map(g=>g.id)"))
        t.ev("SD.App.startGame('sled');0"); print("  sled plays", t.wait("SD.App.mode==='game'&&SD.Games.current()==='sled'", 40)); time.sleep(3)
        print("  errors", t.ev("__bad"))
print("DONE")
