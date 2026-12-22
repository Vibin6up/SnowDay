#!/usr/bin/env python3
"""Write server/catalog.json: every item id and price, game, achievement and skill, read from the running game.

Usage:  python3 tools/export_catalog.py           write the file
        python3 tools/export_catalog.py --check   change nothing; exit 1 when the file no longer matches the game

The server needs the same ids and prices as the game, and today they live inside the game's scripts. So this opens the
game in headless Chrome (through tools/shot.py), asks the scripts for their own lists and saves the answer. No Node
needed. It is a stopgap: G-07 turns the lists into data files that both sides read, and then this script goes.
Not included: the coin reward table. Those numbers sit inside functions; G-07 brings them out.
"""
import functools, json, os, subprocess, sys, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

OUT = os.path.join(shot.ROOT, "server", "catalog.json")

# Runs in the page. Item ids are built the way ui.js builds them when it calls SD.save.buy().
COLLECT = r"""(function () {
  var items = [], add = function (kind, id, it, more) {
    var free = !it.price && !it.secretReward;
    items.push(Object.assign({ id: id, kind: kind, name: it.name || it.label, price: it.price || 0,
      get: it.secretReward ? "achievement" : free ? "free" : "buy" }, more || {}));
  };
  SD.Rides.LIST.forEach(function (r) { add("ride", "ride:" + r.id, r, { needs: r.needs ? "ride:" + r.needs : null }); });
  SD.Rides.TRAILS.forEach(function (t) { add("trail", "trail:" + t.id, t); });
  SD.Rides.PAINTS.forEach(function (t) { add("paint", "paint:" + t.id, t, { needs: "ride:snowmobile" }); });
  SD.Pets.LIST.forEach(function (t) { add("pet", "pet:" + t.id, t); });
  SD.Kid.SUITS.forEach(function (t) { add("suit", "suit:" + t.id, t); });
  Object.keys(SD.Kid.GEAR_SHOP).forEach(function (cat) {
    SD.Kid.GEAR_SHOP[cat].forEach(function (t) { add(cat, t.key || cat + ":" + t.id, t); });
  });
  var porch = SD.PORCH_CATALOG;
  Object.keys(porch).forEach(function (cat) {
    // Saves may hold a yard item under two older ids as well; the shop accepts all three (ui.js, renderPorch).
    porch[cat].forEach(function (t) { add("porch", t.key || "porch:" + cat + ":" + t.id, t,
      cat === "yard" ? { aliases: ["yard:" + t.id, "porch:yardProp:" + t.id] } : null); });
  });
  SD.Town.emotes.forEach(function (t) { add("emote", "emote:" + t.id, t); });
  var games = SD.Games.list().map(function (g) {
    var u = g.unlock || {};
    if (u.price) add("game", "game:" + g.id, { name: g.name, price: u.price });
    return { id: g.id, name: g.name, get: u.ride ? "ride" : u.price ? "buy" : "free", needs: u.ride ? "ride:" + u.ride : u.price ? "game:" + g.id : null };
  });
  return {
    items: items, games: games,
    achievements: SD.Ach.LIST.map(function (a) { return { id: a.id, name: a.name, group: a.group, target: a.target }; }),
    achievement_rewards: SD.Ach.REWARDS.map(function (r) { return { group: r.group, item: r.key }; }),
    // one code per skill cannot be right for every grade: skill_standards is the list to report from
    skills: SD.Q.realSkills().map(function (s) {
      return { id: s.id, subject: s.subject, name: s.name, standards_version: SD.Standards.version,
        standard_code: s.standard.replace(/^IN /, ""), strand: s.group, grade_lo: Math.min.apply(null, s.grades),
        grade_hi: Math.max.apply(null, s.grades), in_world: !!s.inWorld };
    }),
    skill_standards: [].concat.apply([], SD.Q.realSkills().map(function (s) {
      return s.grades.map(function (g) {
        return { skill_id: s.id, question_grade: g, standards_version: SD.Standards.version,
          standard_code: SD.Standards.CODES[s.id][g] };
      });
    }))
  };
})()"""

def read_game():
    """The catalogue as the page reports it. The page posts it back, because shot.py shortens long output."""
    got = {}
    class Handler(shot.Handler):
        def do_POST(self):
            got["data"] = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            self.send_response(204); self.end_headers()
    srv = shot.Server(("127.0.0.1", 0), functools.partial(Handler, directory=shot.ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    steps = {"w": 800, "h": 600, "url": f"http://127.0.0.1:{srv.server_address[1]}/", "steps": [
        {"waitFor": "window.SD && SD.App && SD.Town && SD.Town.emotes && SD.Games.list().length", "timeout": 60000},
        {"eval": "fetch('/catalog', {method: 'POST', body: JSON.stringify(" + COLLECT + ")}).then(r => r.status)"}]}
    run = subprocess.run([sys.executable, os.path.join(shot.ROOT, "tools", "shot.py"), "-"],
                         input=json.dumps(steps), capture_output=True, text=True, timeout=240)
    srv.shutdown()
    if "data" not in got:
        sys.exit("export_catalog: the game did not answer.\n" + run.stdout + run.stderr)
    return got["data"]

def problems(cat):
    """Mistakes the server would trip over."""
    bad = []
    for part in ("items", "games", "achievements", "skills"):
        ids = [x["id"] for x in cat[part]]
        if not ids: bad.append(f"{part}: empty")
        bad += [f"{part}: {i} is listed twice" for i in sorted({i for i in ids if ids.count(i) > 1})]
    known = {i for x in cat["items"] for i in [x["id"], *x.get("aliases", [])]}
    bad += [f"achievement_rewards: unknown item {r['item']}" for r in cat["achievement_rewards"] if r["item"] not in known]
    bad += [f"items: {x['id']} needs unknown {x['needs']}" for x in cat["items"] + cat["games"] if x.get("needs") and x["needs"] not in known]
    # A code may be empty (no standard exists), but every skill needs its row at every grade it serves.
    rows = [(r["skill_id"], r["question_grade"]) for r in cat["skill_standards"]]
    bad += [f"skill_standards: {s['id']} grade {g} is missing" for s in cat["skills"]
            for g in range(s["grade_lo"], s["grade_hi"] + 1) if (s["id"], g) not in rows]
    bad += [f"skill_standards: {i} grade {g} is listed twice" for i, g in sorted({r for r in rows if rows.count(r) > 1})]
    return bad

def main():
    cat = read_game()
    bad = problems(cat)
    if bad: sys.exit("export_catalog: nothing written.\n  " + "\n  ".join(bad))
    # One entry per line keeps the diff readable when a price changes.
    text = "{\n" + ",\n".join(
        f' "{part}": [\n' + ",\n".join("  " + json.dumps(x, ensure_ascii=False) for x in rows) + "\n ]" for part, rows in cat.items()) + "\n}\n"
    count = ", ".join(f"{len(rows)} {part}" for part, rows in cat.items())
    if "--check" in sys.argv:
        with open(OUT, encoding="utf-8") as fh: same = fh.read() == text
        print(f"server/catalog.json {'matches' if same else 'DOES NOT match'} the game ({count})")
        sys.exit(0 if same else 1)
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh: fh.write(text)
    print(f"wrote server/catalog.json: {count}")

if __name__ == "__main__":
    main()
