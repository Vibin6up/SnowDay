"""rig.py: grade proportions and posing in numpy (the same maths as web/avatar.js), so sheets test what the game would do."""
from assets import *
def joints(g):
    """grade -> joint positions and per-bone scales. Pure data: this runs once when an avatar is assembled."""
    G = GRADE[g]; S = {b: A(1, 1, 1) for b in BONES}; w = G["width"]; j = {k: A(*v) for k, v in J.items()}; o = {"root": A(0, 0, 0)}
    for s in "LR": S["thigh" + s] = A(w, G["leg"], w); S["shin" + s] = A(w, G["leg"], w); S["arm" + s] = S["fore" + s] = A(1, 1, 1) * G["arm"]
    S["hips"] = A(w, G["torso"], w); S["spine"] = A(w, G["torso"], w); S["head"] = A(1, 1, 1) * G["head"]
    foot = .12                                          # boots keep their height: only the leg above the ankle stretches
    o["hips"] = A(0, (HIPY - foot) * G["leg"] + foot, 0); o["spine"] = o["hips"] + (j["spine"] - j["hips"]) * S["hips"]
    o["head"] = o["spine"] + A(0, (NECK - j["spine"][1]) * G["torso"] + (HEADY - NECK) * G["head"], 0)
    for s in "LR":
        o["arm" + s] = o["spine"] + (j["arm" + s] - j["spine"]) * S["spine"]; o["fore" + s] = o["arm" + s] + (j["fore" + s] - j["arm" + s]) * G["arm"]
        o["thigh" + s] = o["hips"] + (j["thigh" + s] - j["hips"]) * A(w, 1, w); o["shin" + s] = A(o["thigh" + s][0], (KNEE - foot) * G["leg"] + foot, .01)
    return j, o, S
def bind(p, g):
    j, o, S = joints(g); q = dict(p); V = np.zeros_like(p["v"]); 
    for i, b in enumerate(BONES):
        w = p["w"][:, i:i + 1]
        if not w.any(): continue
        d = p["v"] - j[b]
        if b.startswith("shin"):                        # keep the boot uniform below the ankle line
            y = p["v"][:, 1]; k = GRADE[g]["leg"]; yy = np.where(y < .33, y, .33 + (y - .33) * ((o[b][1] - .33) / (j[b][1] - .33))); x = np.stack([o[b][0] + d[:, 0] * S[b][0], yy, p["v"][:, 2] * S[b][0]], 1)
        else: x = o[b] + d * S[b]
        V += w * x
    q["v"] = V; return q
def pose(p, g, R=None, root=(0, 0, 0)):
    """R: bone -> euler (radians). Children follow parents."""
    j, o, S = joints(g); R = R or {}; M = {}
    for b in BONES:
        r = rotm(*R.get(b, (0, 0, 0))); 
        if b == "root": M[b] = (r, A(*root)); continue
        Rp, Tp = M[PAR[b]]; pos = Rp @ (o[b] - o[PAR[b]]) + Tp; M[b] = (Rp @ r, pos)
    V = np.zeros_like(p["v"]); N = np.zeros_like(V)
    for i, b in enumerate(BONES):
        w = p["w"][:, i:i + 1]
        if w.any(): Rb, T = M[b]; V += w * ((p["v"] - o[b]) @ Rb.T + T); N += w * (p["n"] @ Rb.T)
    q = dict(p); q["v"], q["n"] = V, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); return q
RELAX = dict(armL=(0, 0, -.20), armR=(0, 0, .20), foreL=(-.18, 0, -.05), foreR=(-.18, 0, .05))
WAVE = dict(armL=(0, 0, -.20), foreL=(-.18, 0, -.05), armR=(0, .1, -2.05), foreR=(0, 0, -.55), head=(0, 0, -.08), spine=(0, 0, -.03))
SIT = dict(thighL=(-1.50, .05, 0), thighR=(-1.50, -.05, 0), shinL=(1.42, 0, 0), shinR=(1.42, 0, 0), armL=(.25, 0, .05), armR=(.25, 0, -.05), foreL=(-.85, 0, -.32), foreR=(-.85, 0, .32))
