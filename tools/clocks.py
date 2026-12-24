"""The time of day in the browser tests: the page's clock and the local server's, moved together (js: the shift of shot.py; server: the file
clock-shift beside the local config, which only a local copy looks at).

    clocks.pin(HOME)      it is the morning (6 to 14 o'clock) from here on, so no midnight falls into the run, whatever the real time is
    clocks.set(HOME, ms)  this much off the real time, exactly; clocks.set(HOME, ms, device=ms2): the device's own clock is off by ms2 more
SD_CLOCK_LATER_H=12 starts everything twelve hours later than it is. HOME: the folder of the dev copy, or None for tests without a server."""
import atexit, os, time
LATER = float(os.environ.get("SD_CLOCK_LATER_H") or 0) * 3600000

def set(home, ms, device=0):
    os.environ["SD_CLOCK_SHIFT_MS"] = str(int(ms + device))
    if home:
        path = os.path.join(home, "clock-shift")
        with open(path + ".new", "w") as fh: fh.write(str(int(ms)))
        os.replace(path + ".new", path)

def off(home):
    os.environ.pop("SD_CLOCK_SHIFT_MS", None)
    if home and os.path.exists(os.path.join(home, "clock-shift")): os.remove(os.path.join(home, "clock-shift"))

def pin(home=None):
    h = time.localtime(time.time() + LATER / 1000).tm_hour
    ms = LATER + (6 - h if h < 6 else 13 - h if h > 13 else 0) * 3600000
    atexit.register(off, home); set(home, ms)
    print(f"the clock of this run: {time.strftime('%Y-%m-%d %H:%M', time.localtime(time.time() + ms / 1000))} ({ms / 3600000:+.0f} h)", flush=True)
