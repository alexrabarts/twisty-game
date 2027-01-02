# The riders' cars' own wheels (js/world/ridercars.js), each in a file of its own beside the traffic's models: `wheel` and
# `wheel_far` turn about the hub, which is the origin, face towards +x; `caliper` stands still at the disc's front edge.
#
#   blender -b -t 4 --factory-startup --python tools/blender/car_wheels.py -- [claw five small]
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bike_kit import render
from car_kit import CarKit, blend
from car_traced import OUT, far_wheel

# A spoke is rows of (share of the rim's radius, sideways off its middle line, half its width, its face as a share of half
# the wheel's width); all but the last are shares of the rim's radius too. `claw`: narrow spokes that part into two short
# prongs. `five`: one blade that is wide at the hub and flares into the rim. `small`: eight straight ones
CLAW = [[(0.2, 0, 0.15, 0.5), (0.34, 0, 0.115, 0.6), (0.5, 0, 0.108, 0.68), (0.62, 0, 0.124, 0.74), (0.7, 0, 0.152, 0.78)]] + \
       [[(0.66, s * 0.076, 0.072, 0.765), (0.78, s * 0.122, 0.062, 0.81), (0.88, s * 0.155, 0.066, 0.84), (0.965, s * 0.185, 0.086, 0.86)] for s in (-1, 1)]
FIVE = [[(0.2, 0, 0.17, 0.48), (0.32, 0, 0.125, 0.6), (0.46, 0, 0.1, 0.7), (0.62, 0, 0.1, 0.77), (0.76, 0, 0.122, 0.81), (0.87, 0, 0.17, 0.84), (0.93, 0, 0.225, 0.85), (0.968, 0, 0.3, 0.86)]]
SMALL = [[(0.28, 0, 0.095, 0.6), (0.6, 0, 0.082, 0.68), (0.88, 0, 0.088, 0.76), (0.965, 0, 0.13, 0.8)]]
WHEELS = {
    "claw": dict(tyre=0.332, rim=0.243, width=0.255, count=5, spoke=CLAW, metal=0xA4A7AC, nuts=5, turn=0.0, hub=0.3, brake=0xC4140C),
    "five": dict(tyre=0.332, rim=0.243, width=0.255, count=5, spoke=FIVE, metal=0xBDC0C4, nuts=5, turn=0.0, hub=0.3, brake=0xC4140C),
    "small": dict(tyre=0.275, rim=0.187, width=0.165, count=8, spoke=SMALL, metal=0xB4B7BB, nuts=4, turn=0.2, hub=0.34, brake=None),
}
BUDGET = {"wheel": 2900, "caliper": 160}


def spoke(k, rows, turn, rim, half):
    along, side = Vector((0, math.cos(turn), math.sin(turn))), Vector((0, -math.sin(turn), math.cos(turn)))
    verts, n = [], 8
    for r, off, w, face in rows:
        at = Vector((half * face, 0, 0)) + along * (r * rim) + side * (off * rim)
        w *= rim
        # Crowned across, with a round shoulder down to its back
        for share, x in ((-1, -0.03), (-1, -0.006), (-0.8, 0.0), (-0.3, 0.004), (0.3, 0.004), (0.8, 0.0), (1, -0.006), (1, -0.03)):
            verts.append(at + side * (share * w) + Vector((x, 0, 0)))
    faces = [(n * m + j, n * m + j + 1, n * m + j + 1 + n, n * m + j + n) for m in range(len(rows) - 1) for j in range(n - 1)]
    k.emit(verts, faces, "rim", sharp=38)


def wheel(k, w):
    tyre, rim, half = w["tyre"], w["rim"], w["width"] / 2
    wall = tyre - rim
    k.lathe([(tyre - 0.022, -half), (tyre - 0.001, -half * 0.64), (tyre - 0.001, half * 0.64), (tyre - 0.007, half * 0.86), (tyre - 0.024, half), (rim + wall * 0.35, half * 1.01), (rim + 0.01, half * 0.96), (rim + 0.003, half * 0.84)],
            (0, 0, 0), "rubber", axis="x", seg=44, sharp=50)
    # The lip, and the barrel that the disc stands in
    k.lathe([(rim + 0.006, half * 0.84), (rim + 0.006, half * 0.95), (rim - 0.003, half * 0.97), (rim - 0.013, half * 0.9), (rim - 0.018, half * 0.7)], (0, 0, 0), "rim", axis="x", seg=44, sharp=40)
    k.lathe([(rim - 0.018, half * 0.7), (rim - 0.026, -half * 0.8), (0.0, -half * 0.8)], (0, 0, 0), "dark_metal", axis="x", seg=44, sharp=40)
    k.lathe([(rim * 0.7, -half * 0.12), (rim * 0.7, half * 0.04), (rim * 0.4, half * 0.04), (rim * 0.38, half * 0.2), (0.0, half * 0.2)], (0, 0, 0), "disc", axis="x", seg=28, sharp=40)
    for i in range(w["count"]):
        for rows in w["spoke"]:
            spoke(k, rows, 2 * math.pi * i / w["count"] + w["turn"], rim, half)
    hub, deep = w["hub"] * rim, w["spoke"][0][0][3] * half
    k.lathe([(hub, deep - 0.03), (hub, deep + 0.004), (hub * 0.86, deep + 0.011), (hub * 0.5, deep + 0.012), (hub * 0.46, deep + 0.02), (0.0, deep + 0.023)], (0, 0, 0), "rim", axis="x", seg=20, sharp=38)
    for i in range(w["nuts"]):
        a = 2 * math.pi * (i + 0.5) / w["nuts"] + w["turn"]
        k.lathe([(0.0095, 0.0), (0.0095, 0.004), (0.0, 0.004)], (deep + 0.0095, math.cos(a) * hub * 0.69, math.sin(a) * hub * 0.69), "dark_metal", axis="x", seg=8, sharp=40)


# The brake's own part: a block over the disc's edge, in the gap between the disc and the spokes
def caliper(k, w):
    rim, half = w["rim"], w["width"] / 2
    steps, span = 6, 0.52
    rows = []
    for i in range(steps + 1):
        a = -span + 2 * span * i / steps
        pinch = 1 - 0.35 * abs(a / span) ** 3
        at = Vector((0, math.sin(a), math.cos(a)))
        middle = rim * 0.655
        rows.append([at * (middle + r * rim * pinch) + Vector((x, 0, 0)) for r, x in ((-0.15, -0.05), (-0.15, half * 0.2), (-0.1, half * 0.3), (0.1, half * 0.3), (0.145, half * 0.2), (0.145, -0.05))])
    verts = [v for row in rows for v in row]
    n = 6
    faces = [(n * m + j, n * m + (j + 1) % n, n * (m + 1) + (j + 1) % n, n * (m + 1) + j) for m in range(steps) for j in range(n)]
    k.emit(verts, faces + [tuple(range(n))[::-1], tuple(n * steps + j for j in range(n))], "caliper", sharp=40)


def build(name):
    w = WHEELS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = CarKit(seed=47, colours={"rim": w["metal"], "caliper": w["brake"] or 0x6E7176})
    k.begin("wheel", (0, 0, 0))
    wheel(k, w)
    k.begin("wheel_far", (0, 0, 0))
    far_wheel(k, (0, 0, 0), w["tyre"], w["rim"], w["width"])
    if w["brake"]:
        k.begin("caliper", (0, 0, 0))
        caliper(k, w)
    os.makedirs(os.path.join(OUT, "wheels"), exist_ok=True)
    path = os.path.join(OUT, "wheels", f"{name}.glb")
    joined = k.finish(path, alone=tuple(k.nodes), far=("wheel_far",), unit=0.001)
    blend(path, {})
    counts = {node: k.triangles([obj]) for node, obj in joined.items()}
    print(f"WHEEL {name}: {counts}, {os.path.getsize(path)} bytes")
    over = [node for node, most in BUDGET.items() if counts.get(node, 0) > most]
    if over:
        raise SystemExit(f"{path}: {over} over the budget {BUDGET}")
    out = os.environ.get("TWISTY_PREVIEW")
    if out:
        joined["wheel_far"].hide_render = True
        for view, eye in {"face": (2.2, 0.0, 0.0), "turned": (1.7, 0.35, 1.2)}.items():
            render(k.scene, os.path.join(out, f"wheel-{name}-{view}.png"), eye, (0, 0, 0), lens=70)


if __name__ == "__main__":
    asked = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for each in asked or list(WHEELS):
        build(each)
