#!/usr/bin/env python3
"""One school day on both sides: the real game against the real local server, with both clocks set around midnight.

Usage:  export SNOWDAY_DEV_NAME=<a name of your own>;  python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_day.py              all four evenings
        python3 tools/test_day.py 1 3          only these

A made-up child plays through a midnight (the school's own, or that of UTC) with Santa's visits, the finds of the town and the studio's
bonus of the day, for a site west of UTC and one east of it, on a device in another zone and with a clock that is a day wrong. The strict
ledger is on. Each school day pays what one day pays and nothing more, nothing is refused or on the owner's list, both sides end equal.
The page runs on playbot's fast clock; the server's clock is moved along (tools/clocks.py). The site's zone, the switches and the clocks
are put back at the end. Exit 1 when a check fails."""
import atexit, datetime, json, os, re, sys, time, zoneinfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clocks, playbot, test_ledger as L, test_sync as T
from test_sync import R, child, clean, flags, ok

DAY = 86400000
EVENINGS = [      # site's zone, device's zone, how wrong the device's clock is, whose midnight
    ("America/Los_Angeles", "America/New_York", 0, "local"), ("America/Los_Angeles", "Asia/Tokyo", DAY, "UTC"),
    ("Asia/Tokyo", "America/New_York", -DAY, "local"), ("Asia/Tokyo", "Asia/Tokyo", 0, "UTC")]
TEXT = open(T.CONFIG, encoding="utf-8").read()

def site(zone):
    text, n = re.subn(r"('default_tz' => )'[^']*'", lambda m: f"{m[1]}'{zone}'", TEXT)
    if n != 1: sys.exit("the local config has no default_tz")
    with open(T.CONFIG + ".new", "w", encoding="utf-8") as fh: fh.write(text)
    os.chmod(T.CONFIG + ".new", 0o600); os.replace(T.CONFIG + ".new", T.CONFIG); time.sleep(2.5)      # the server looks at the file again after two seconds

def evening(zone, device, wrong, whose):
    at = zoneinfo.ZoneInfo(zone if whose == "local" else "UTC"); now = datetime.datetime.now(at)
    midnight = (now + datetime.timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000
    print(f"\n== {zone}, half an hour before {whose} midnight; the device: {device}, {wrong / DAY:+.0f} days wrong ==", flush=True)
    site(zone); clean(); child("ledger", "Linnet J.")
    school = lambda ms: datetime.datetime.fromtimestamp(ms / 1000, zoneinfo.ZoneInfo(zone)).strftime("%Y-%m-%d")
    clocks.set(T.HOME, midnight - 30 * 60000 - time.time() * 1000, wrong)
    with L.Player() as p:
        def together(): clocks.set(T.HOME, p.ev("Date.now()") - wrong - time.time() * 1000, wrong)      # the page's fast clock went ahead: the server's follows
        p.cdp("Emulation.setTimezoneOverride", {"timezoneId": device})
        p.start += playbot.INJECT + L.HELP; p.arm(); p.flagged = p.had = 0; p.go(); p.sign_in("ledger"); p.play(); p.ready()
        p.ev("SD.save.player.haste={last:[],open:0};0"); d1 = school(midnight - 60000)
        ok(p.ev("SD.save.dayKey()") == d1, f"the game's day is the school's, {d1}", p.ev("[SD.save.dayKey(),new Date().toString()]"))
        daily = "SD.save.player&&JSON.stringify(['flake1','flake2','flake3'].map(f=>SD.save.collectOnce(f,1)))"
        ok(p.ev(daily) == "[true,true,true]" and p.ev(daily) == "[false,false,false]", "the three finds of the day, once")
        paid, days = {}, {}
        for i in range(9):       # nine visits, 10 to 14 minutes apart: about two hours
            r = p.fast("if(!await __until(__landed,2400))return{error:'no visit',s:__s()};const r=await __take({answer:'right'});return Object.assign({day:__s().day,now:Date.now()},r)", 400, "down")
            if "error" in r: ok(False, f"visit {i + 1} came", r); break
            day = school(r["now"] - wrong); paid.setdefault(day, []).append(r["paid"]); days[day] = r["day"]
            if i % 3 == 2: together(); R.mode = ""; p.sync(90); R.mode = "down"
        together(); R.mode = ""; ok(all(k == v for k, v in days.items()), "every visit is on the school's day", days)
        ok(len(paid) == (2 if whose == "local" else 1) and all(v == [25] * min(4, len(v)) + [0] * max(0, len(v) - 4) for v in paid.values()), "each day pays its first four visits, and the others leave an ornament", paid)
        new = len(paid) == 2; ok(p.ev(daily) == json.dumps([new] * 3, separators=(",", ":")), "the finds are there again on the new day, and not before", p.ev("SD.save.dayKey()"))
        want = 25 * sum(min(4, len(v)) for v in paid.values()) + 3 * len(paid)
        p.sync(90); got = p.me()["coins"] - want; p.honest("evening", "all of it")
        ok(0 <= got <= 20, "nothing else paid but a flurry or two", (p.me()["coins"], want))

def main():
    want = [int(x) for x in sys.argv[1:]] or [1, 2, 3, 4]
    was = dict(line.split(None, 1) for line in flags().splitlines())
    def back():
        clocks.off(T.HOME); clean(); open(T.CONFIG, "w", encoding="utf-8").write(TEXT)
        for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
    atexit.register(back); flags("accounts_mode", "optional"); flags("answers_upload", "on"); flags("ledger_enforce", "on")
    for n in want:
        R.mode = ""
        try: evening(*EVENINGS[n - 1])
        except Exception as e: ok(False, f"stopped: {type(e).__name__}: {str(e)[:300]}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": main()
