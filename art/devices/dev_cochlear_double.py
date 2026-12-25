"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay double (bilateral) cochlear implants.
Reuses dev_cochlear_single geometry mirrored cleanly across X=0 within strict device budgets:
tris <= (400, 200, 60), <= 16 KB, lod1/lod0 <= 0.62, lod2/lod0 <= 0.30.
Slots: accent (BTE processors + coil rims), metal (ear hooks + cables), fluff (coil center medallions)."""
import importlib.util, os
from clay import *

_spec = importlib.util.spec_from_file_location(
    "dev_cochlear_single", os.path.join(os.path.dirname(__file__), "dev_cochlear_single.py")
)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
make_one_cochlear = _mod.make_one_cochlear

ASSET = dict(id="dev_cochlear_double", cls="device", version=1, title="Double cochlear implants", slot="ear_device", fit="both")


def build(lod):
    left = make_one_cochlear(lod, compact=True)
    right = flipx(left)
    p = join(left, right)
    shade(p, 0.86, 1.0, y0=0.055, y1=0.235)
    return p


def sockets():
    return {}
