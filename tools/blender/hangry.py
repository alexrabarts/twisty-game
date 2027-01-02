"""assets/places/hangry.json: a woman's head that can frown, smile, shut its eyes and open its mouth, and a hand that holds
a biscuit by its edge. For the film of the end at Lauterbrunnen (js/world/hungerprops.js), where a rider's face is seen
from a metre away: every other head of the game wears a helmet or dark glasses.

Nobody's likeness: MakeHuman's average body (CC0) with its own expression shapes, which the game mixes.

    BLENDER_USER_RESOURCES=<MPFB profile> blender -b --factory-startup --python tools/blender/hangry.py

The file: metres x 10000 as whole numbers. `parts` {name: {at, index, tone}}, all of them over one list of points, and
`shapes` {name: [point, dx, dy, dz, ...]} of the points that a shape moves. x to the figure's left, y up, z forward, from
the middle between the eyes.
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common  # noqa: E402
import rest  # noqa: E402
from figure import B, G  # noqa: E402

UNIT = 10000
OUT = os.path.join(common.ASSETS, "places", "hangry.json")
UNITS = {
    "frown": {"eyebrows-left-down": 1.0, "eyebrows-right-down": 1.0, "eye-left-slit": 0.45, "eye-right-slit": 0.45, "mouth-depression": 0.9, "mouth-compression": 0.35, "nose-compression": 0.35},
    "smile": {"mouth-corner-puller": 1.0, "mouth-compression": 0.3, "eye-left-slit": 0.35, "eye-right-slit": 0.35, "eyebrows-left-up": 0.3, "eyebrows-right-up": 0.3},
    "shut": {"eye-left-closure": 1.0, "eye-right-closure": 1.0},
    "open": {"mouth-open": 1.0},
}


def head():
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    macro = TargetService.get_default_macro_info_dict()
    macro.update(rest.WOMAN)
    macro["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    human = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    me = human.data
    n = len(me.vertices)

    def points(key):
        flat = np.zeros(n * 3)
        key.data.foreach_get("co", flat)
        return flat.reshape(-1, 3)

    keys = me.shape_keys.key_blocks
    basis = points(keys[0])
    base = basis.copy()
    for key in keys[1:]:
        base += key.value * (points(key) - basis)
    folder = os.path.join(os.path.dirname(TargetService.__module__ and sys.modules[TargetService.__module__].__file__), "..", "data", "targets", "expression", "units", "caucasian")
    shapes = {}
    for name, mix in UNITS.items():
        shapes[name] = np.zeros((n, 3))
        for unit, weight in mix.items():
            key = TargetService.load_target(human, os.path.abspath(os.path.join(folder, unit + ".target.gz")), weight=0.0, name=f"{name}-{unit}")
            shapes[name] += weight * (points(key) - basis)
    groups = {g.name: g.index for g in human.vertex_groups}
    of = {name: {v.index for v in me.vertices if any(x.group == at and x.weight > 0.5 for x in v.groups)} for name, at in groups.items()}
    faces = [tuple(p.vertices) for p in me.polygons]
    eyes = {q: base[sorted(of[f"helper-{q}-eye"])] for q in "lr"}
    mid = (eyes["l"].mean(0) + eyes["r"].mean(0)) / 2
    used, at, moves, parts = {}, [], {s: [] for s in shapes}, {}

    def point(p, by):
        at.append([float(c) for c in G(Vector(p - mid))])
        for s, d in by.items():
            moves[s].append([float(c) for c in G(Vector(d))])
        return len(at) - 1

    def take(i):
        if i not in used:
            used[i] = point(base[i], {s: shapes[s][i] for s in shapes})
        return used[i]

    def add(name, polygons, tone):
        part = parts.setdefault(name, dict(index=[], tone={}))
        for f in polygons:
            ids = [take(i) for i in f]
            for i, k in zip(f, ids):
                part["tone"][k] = tone(i)
            for k in range(1, len(ids) - 1):
                part["index"] += [ids[0], ids[k], ids[k + 1]]

    low = mid[2] - 0.2
    # (the neck's foot drawn in and down, into whatever collar it is worn with)
    for p in base:
        k = min(1.0, max(0.0, (mid[2] - 0.135 - p[2]) / 0.05))
        if k > 0 and p[2] > low - 0.1 and abs(p[0]) < 0.2:
            p[0] *= 1 - 0.5 * k
            p[1] = 0.0 + (p[1] - 0.0) * (1 - 0.45 * k)
    body = [f for f in faces if all(i in of["body"] for i in f) and all(base[i][2] > low for i in f) and all(abs(base[i][0]) < 0.085 for i in f)]
    # (the mouth's bag and the nostrils' ends are dark: points well inside the face's own front)
    front = BVHTree.FromPolygons([Vector(p) for p in base], body)

    def skin(i):
        p = base[i]
        x, up = abs(p[0] - mid[0]), p[2] - mid[2]
        if i in of["lips"]:
            return (0.47, 0.165, 0.145)
        hit = front.ray_cast(Vector((p[0], p[1] - 0.25, p[2])), Vector((0, 1, 0)))
        if hit[0] is not None and p[1] - hit[0].y > 0.012 and x < 0.03 and -0.085 < up < -0.03:
            return (0.12, 0.03, 0.025)
        tone = np.array((0.56, 0.3, 0.205))
        rosy = math.exp(-((x - 0.041) / 0.017) ** 2 - ((up + 0.036) / 0.018) ** 2) + 0.6 * math.exp(-(x / 0.012) ** 2 - ((up + 0.035) / 0.012) ** 2) * (p[1] < mid[1] - 0.02)
        tone = tone * (1 + rosy * np.array((0.04, -0.2, -0.2)))
        # (the hollow of the eye a little darker)
        hollow = math.exp(-((x - 0.031) / 0.019) ** 2 - ((up - 0.006) / 0.012) ** 2)
        return tuple(tone * (1 - 0.14 * hollow))

    add("skin", body, skin)
    add("teeth", [f for f in faces if all(i in of["helper-upper-teeth"] or i in of["helper-lower-teeth"] for i in f)], lambda i: (0.72, 0.69, 0.61))
    lashes = set().union(*(of[k] for k in of if "eyelashes" in k))
    add("lashes", [f for f in faces if all(i in lashes for i in f)], lambda i: (0.02, 0.014, 0.012) if any(i in of[f"helper-{q}-eyelashes-2"] for q in "lr") else (0.24, 0.115, 0.08))

    # The brows: a strip over the face that goes where the face under it goes
    tris = [(f[0], f[k], f[k + 1]) for f in body for k in range(1, len(f) - 1)]
    tree = BVHTree.FromPolygons([Vector(p) for p in base], tris)
    brow = parts.setdefault("brows", dict(index=[], tone={}))
    for side in (1, -1):
        rows, N, M = [], 22, 3
        for a in range(N + 1):
            u = a / N
            x = mid[0] + side * (0.0125 + 0.036 * u)
            z = mid[2] + 0.0195 + 0.0062 * math.sin(math.pi * min(1, u * 0.78 + 0.02)) - 0.0035 * u ** 3
            half = 0.0032 * (1 - 0.72 * u ** 1.6) * min(1, 0.45 + u * 5)
            row = []
            for b in range(M + 1):
                hit, normal, t, _ = tree.ray_cast(Vector((x, mid[1] - 0.2, z + half * (2 * b / M - 1))), Vector((0, 1, 0)))
                i, j, k = tris[t]
                A, E, F, P = Vector(base[i]), Vector(base[j]), Vector(base[k]), hit
                v0, v1, v2 = E - A, F - A, P - A
                d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
                den = d00 * d11 - d01 * d01
                v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
                by = {s: shapes[s][i] * (1 - v - w) + shapes[s][j] * v + shapes[s][k] * w for s in shapes}
                out = normal if normal.y < 0 else -normal
                row.append(point(np.array(hit + out * 0.0011), by))
                brow["tone"][row[-1]] = (0.055, 0.03, 0.018)
            rows.append(row)
        for p, q in zip(rows, rows[1:]):
            for b in range(M):
                quad = [p[b], q[b], q[b + 1], p[b + 1]] if side > 0 else [p[b], p[b + 1], q[b + 1], q[b]]
                brow["index"] += [quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]]

    eye = {q: dict(at=[round(float(c) * UNIT) for c in G(Vector(eyes[q].mean(0) - mid))], r=round(float((eyes[q].max(0) - eyes[q].min(0)).max() / 2) * UNIT)) for q in "lr"}
    return dict(at=whole(at), eyes=eye, parts={n_: dict(index=p["index"], tone=[[k, *(round(c * 255) for c in t)] for k, t in p["tone"].items()]) for n_, p in parts.items()},
                shapes={s: [c for k, d in enumerate(moves[s]) if max(map(abs, d)) > 0.00005 for c in (k, *(round(v * UNIT) for v in d))] for s in shapes})


def whole(points):
    return [round(c * UNIT) for p in points for c in p]


def pinch():
    """The right hand, its back away from whoever looks at the biscuit's face (+z): thumb on the face, two fingers behind."""
    import lunch
    grip = Vector((-0.2, 1.25, 0.4))
    mark = {}

    def pose(p):
        p.reach("upperarm_r", "lowerarm_r", "hand_r", B(grip + Vector((0.0, -0.13, -0.05))), B((-1, -1, -0.3)))
        p.aim("hand_r", p.head("hand_r") + B((0.0, 1, 0.1)), "middle_01_r")
        along = (p.head("middle_01_r") - p.head("hand_r")).normalized()
        across = p.head("pinky_01_r") - p.head("index_01_r")
        across = (across - along * across.dot(along)).normalized()
        want = B((-1, 0.0, -0.25))
        want = (want - along * want.dot(along)).normalized()
        p.turn("hand_r", along, math.atan2(across.cross(want).dot(along), across.dot(want)))
        for f, bends in zip(rest.FINGERS, ((34, 30, 12), (38, 30, 12), (62, 74, 40), (68, 80, 44))):
            axis = (p.head("pinky_01_r") - p.head("index_01_r")).normalized()
            for k, a in zip((1, 2, 3), bends):
                p.turn(f"{f}_0{k}_r", axis, math.radians(-a))
        tip = (G(p.tail("index_03_r")) + G(p.tail("middle_03_r"))) / 2
        goal = tip + Vector((0, -0.006, 0.031))
        for k, share in ((1, 0.35), (2, 0.72), (3, 1.0)):
            root = G(p.head("thumb_01_r"))
            bow = Vector((0.016, 0.0, 0.012)) * math.sin(math.pi * share)
            p.aim(f"thumb_0{k}_r", B(root.lerp(goal, share) + bow), f"thumb_0{k + 1}_r" if k < 3 else None)
        mark["at"] = (tip + G(p.tail("thumb_03_r"))) / 2
        return G

    out, spots = lunch.skin_of(lunch.HAND("r") | {"lowerarm_r"}, pose, detail=1)
    wrist, elbow = spots["hand_r"][0], spots["lowerarm_r"][0]
    down = (elbow - wrist).normalized()
    at, seen, index, tone = [], {}, [], []
    for tri, n, bones in out:
        if min((p - wrist).dot(down) for p in tri) > 0.05:
            continue
        colours = lunch.flesh(tri, bones, spots, "r")
        row = []
        for k, p in enumerate(tri):
            key = tuple(round(c * 1e5) for c in p)
            if key not in seen:
                seen[key] = len(at)
                at.append(p - mark["at"])
                c = colours[k] if isinstance(colours, list) else colours
                tone.append([len(at) - 1, *(round(min(1, max(0, v)) ** 2.2 * 255) for v in c[:3])])
            row.append(seen[key])
        if (tri[1] - tri[0]).cross(tri[2] - tri[0]).dot(n if not isinstance(n, (list, tuple)) else n[0]) < 0:
            row = [row[0], row[2], row[1]]
        index += row
    return dict(at=whole(at), index=index, tone=tone, wrist=whole([wrist - mark["at"]]), down=[round(c, 4) for c in down])


if __name__ == "__main__":
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    made = dict(face=head())
    common.reset(1)
    made["hand"] = pinch()
    with open(OUT, "w") as f:
        json.dump(made, f, separators=(",", ":"))
    F = made["face"]
    print("hangry.json", os.path.getsize(OUT), "points", len(F["at"]) // 3, {n: len(p["index"]) // 3 for n, p in F["parts"].items()}, {s: len(v) // 4 for s, v in F["shapes"].items()}, F["eyes"], "hand", len(made["hand"]["index"]) // 3, made["hand"]["wrist"])
