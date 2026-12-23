"""Study hair: a short side-parted cut made of a few large locks, in two variants. `open` is the full shape; `cap` is the same hair pressed flat
above the hat line, shown whenever a cap-fit hat is worn. A stand-in that proves hair + hat + head fit together;
package A-15 makes the real set (which must also ship `band` and `perch` variants)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import _studyhair

ASSET = dict(id="hair_study_sweep", cls="hair", version=2, title="Study hair, side sweep", slot="hair", variants=["open", "cap"], study=True)


def build(lod, variant):
    return _studyhair.make(variant, lod)
