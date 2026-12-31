# The F/A-18C of the squadron at Meiringen that takes off beside the ride past Unterbach (js/world/airbase.js): the
# single-seat type in its two greys with the national roundel, a missile rail on each wing tip and one tank on the
# centreline. No number, unit badge or stencil.
#
# Measures (public figures of the type): 17.07 m long, 11.43 m span without the missiles, 4.66 m high.
# The game's axes: +x the pilot's left, +z ahead, the ground under its wheels at 0. Nodes:
#   body    everything that flies; `gear` the wheels with their legs and doors (hidden once they are up); `far` a light
#           body; `flames` marks nothing here: the burners' flames are made in the game at NOZZLES
#   blender --background --factory-startup --python tools/blender/hornet.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from bike_kit import Kit, render  # noqa: E402
from common import ASSETS  # noqa: E402

OUT = os.path.join(ASSETS, "airfield", "hornet.glb")
COLOURS = {
    "grey": (0x8A9298, 0.55, 0.05), "grey_dark": (0x6B747B, 0.55, 0.05), "radome": (0x7C848A, 0.5, 0.0), "canopy": (0x2A2620, 0.05, 0.3),
    "hot": (0x3A3734, 0.45, 0.7), "hollow": (0x0B0B0C, 0.95, 0.0), "red": (0xB3171C, 0.45, 0.0), "white": (0xE2E4E4, 0.5, 0.0),
    "tyre": (0x141414, 0.95, 0.0), "leg": (0xD5D8D8, 0.4, 0.2), "missile": (0xC4C9CB, 0.45, 0.05), "frame": (0x60686E, 0.5, 0.05),
}


def wedge(k, root, tip, thick, mat, **kw):
    """A flying surface between two chords, each ((x, y, z) of its leading edge, of its trailing edge): sharp behind, blunt ahead."""
    rows = []
    for (lead, trail), t in ((root, thick[0]), (tip, thick[1])):
        up = kw.get("up", (0, 1, 0))
        row = []
        for share, half in ((0.0, 0.0), (0.06, 0.55), (0.35, 1.0), (0.7, 0.7), (1.0, 0.06), (0.7, -0.7), (0.35, -1.0), (0.06, -0.55)):
            row.append(tuple(lead[i] + (trail[i] - lead[i]) * share + up[i] * half * t / 2 for i in range(3)))
        rows.append(row)
    n = len(rows[0])
    faces = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n)), tuple(range(n, 2 * n))]
    k.emit(rows[0] + rows[1], faces, mat, sharp=30)


def roundel(k, at, across, up, r):
    """The national sign: a red disc with a white cross, laid on the skin at `at`."""
    n = [across[1] * up[2] - across[2] * up[1], across[2] * up[0] - across[0] * up[2], across[0] * up[1] - across[1] * up[0]]

    def put(u, v, lift):
        return tuple(at[i] + across[i] * u + up[i] * v + n[i] * lift for i in range(3))
    seg = 24
    k.emit([put(r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), 0) for i in range(seg)], [tuple(range(seg))], "red", solid=0.008)
    a, b = r * 0.19, r * 0.64
    ring = [(-a, b), (a, b), (a, a), (b, a), (b, -a), (a, -a), (a, -b), (-a, -b), (-a, -a), (-b, -a), (-b, a), (-a, a)]
    k.emit([put(u, v, 0) for u, v in ring], [tuple(range(12))], "white", solid=0.03)


def airframe(k, near):
    ring, steps = (22, 4) if near else (10, 1)
    # Nose, cockpit and spine: (z, lo, hi, w, nt, nb)
    skin = [
        (8.55, 1.93, 1.99, 0.03, 2, 2), (8.2, 1.79, 2.1, 0.15, 2, 2), (7.6, 1.62, 2.26, 0.3, 2, 2), (6.8, 1.45, 2.42, 0.44, 2, 2), (5.8, 1.33, 2.56, 0.53, 2.1, 2.2),
        (4.6, 1.27, 2.66, 0.58, 2.2, 2.5), (3.2, 1.25, 2.72, 0.62, 2.3, 2.7), (2.0, 1.24, 2.88, 0.68, 2.2, 3), (0.6, 1.22, 2.92, 0.8, 2.1, 3.2), (-1.4, 1.2, 2.86, 1.02, 2.2, 3.6),
        (-3.4, 1.2, 2.76, 1.16, 2.4, 3.8), (-5.2, 1.24, 2.66, 1.18, 2.6, 3.4), (-6.5, 1.36, 2.55, 1.12, 2.8, 3), (-7.0, 1.45, 2.48, 1.06, 2.8, 2.8),
    ]
    k.loft(skin, lambda u, up, side: "radome" if u < 0.13 else ("grey_dark" if up > 0.35 else "grey"), ring=ring, steps=steps, sharp=40)
    # The canopy with its frame, one bubble over the cockpit
    k.loft([(5.55, 2.4, 2.6, 0.12), (5.1, 2.4, 2.9, 0.35), (4.4, 2.4, 3.13, 0.41), (3.5, 2.4, 3.19, 0.41), (2.6, 2.4, 3.1, 0.36), (1.7, 2.5, 2.93, 0.2)], "canopy", ring=16 if near else 8, steps=steps)
    if near:
        for z, w, hi in ((4.72, 0.4, 3.075), (2.62, 0.375, 3.12)):
            k.loft([(z + d, 2.4, hi, w) for d in (0.035, -0.035)], "frame", ring=20, steps=1)
    for s in (1, -1):
        # The strake from beside the cockpit into the wing, and the intake under it
        edge = [(5.2, 0.5), (4.4, 0.78), (3.2, 1.05), (2.0, 1.32), (1.1, 1.52), (0.35, 1.76), (-0.2, 2.0)]
        verts = [(s * x, 2.33, z) for z, x in edge] + [(s * 0.45, 2.36, z) for z, x in reversed(edge)]
        n = len(edge)
        k.emit(verts, [(i, i + 1, 2 * n - 2 - i, 2 * n - 1 - i) for i in range(n - 1)], "grey_dark", solid=0.07)
        duct = [(1.15, 1.28, 2.2, 0.3), (0.2, 1.26, 2.24, 0.37), (-1.5, 1.24, 2.26, 0.44), (-3.6, 1.3, 2.2, 0.3)]
        k.loft([(z, lo, hi, w, 3.2, 2.6, 0.5, 1, 1, s * 0.98) for z, lo, hi, w in duct], "grey", ring=16 if near else 8, steps=2 if near else 1)
        k.loft([(z, lo, hi, w, 3.2, 2.6, 0.5, 1, 1, s * 0.98) for z, lo, hi, w in ((1.175, 1.33, 2.15, 0.25), (1.13, 1.33, 2.15, 0.25))], "hollow", ring=14 if near else 8, steps=1)
        # The wing: its flap and aileron a little darker, a rail and a missile on the tip
        def wing(x):
            t = (x - 1.0) / 4.62
            return ((s * x, 2.33 - 0.05 * (x - 1), 0.35 - 2.25 * t), (s * x, 2.33 - 0.05 * (x - 1), -4.05 + 0.4 * t))
        wedge(k, wing(1.0), wing(5.62), (0.2, 0.07), "grey_dark" if not near else "grey")
        if near:
            lead, trail = wing(1.3), wing(5.5)
            for a, b in ((1.35, 3.5), (3.6, 5.45)):
                p, q = wing(a), wing(b)
                cut = [(p[1][0], p[1][1], p[1][2] + 0.95), p[1], q[1], (q[1][0], q[1][1], q[1][2] + 0.62)]
                k.emit([(x, y + 0.055, z) for x, y, z in cut], [(0, 1, 2, 3)], "grey_dark", solid=0.02)
        k.rod((s * 5.68, 2.1, -1.35), (s * 5.68, 2.1, -4.0), 0.055, "grey_dark", seg=8)
        k.lathe([(0.0, 0.0), (0.05, 0.12), (0.063, 0.3), (0.063, 2.75), (0.05, 2.85), (0.0, 2.85)], (s * 5.79, 2.1, -1.05), "missile", to=(s * 5.79, 2.1, -4), seg=10 if near else 6)
        if near:
            for z, r in ((-1.55, 0.2), (-3.75, 0.27)):
                for a in (0.785, 2.356):
                    d = (math.cos(a) * r, math.sin(a) * r)
                    k.beam((s * 5.79 - d[0], 2.1 - d[1], z), (s * 5.79 + d[0], 2.1 + d[1], z), (0.012, 0.16), "missile", bevel=0)
            # A pylon under each wing
            k.panel([(-0.9, 2.2), (-3.1, 2.2), (-2.9, 1.86), (-1.25, 1.86)], s * 2.75, 0.09, "grey")
        # The fins, canted out, ahead of the tailplane
        cant = math.radians(20)
        across = (math.cos(cant) * s, -math.sin(cant), 0)

        def fin(h):
            t = h / 2.35
            return ((s * (0.98 + math.sin(cant) * h), 2.5 + math.cos(cant) * h, -3.45 - 1.95 * t), (s * (0.98 + math.sin(cant) * h), 2.5 + math.cos(cant) * h, -6.25 - 0.55 * t))
        wedge(k, fin(-0.12), fin(2.3), (0.13, 0.05), "grey", up=across)
        if near:
            mid = fin(1.15)
            up = (s * math.sin(cant), math.cos(cant), 0)
            for face in (1, -1):
                at = [(mid[0][i] * 0.52 + mid[1][i] * 0.48) + across[i] * face * 0.052 for i in range(3)]
                roundel(k, at, (0, 0, 1), up, 0.42)
        # The tailplane
        wedge(k, ((s * 1.05, 1.95, -5.75), (s * 1.05, 1.95, -7.9)), ((s * 3.25, 1.9, -7.55), (s * 3.25, 1.9, -8.5)), (0.13, 0.05), "grey_dark")
        # The engines' nozzles
        seg = 24 if near else 10
        k.lathe([(0.56, 0.0), (0.58, 0.35), (0.52, 0.75), (0.41, 1.25), (0.38, 1.25), (0.45, 0.7), (0.4, 0.3), (0.0, 0.25)], (s * 0.56, 1.93, -6.85), "hot", to=(s * 0.56, 1.93, -9), seg=seg)
        if near:
            for i in range(16):
                a = 2 * math.pi * i / 16
                k.beam((s * 0.56 + 0.52 * math.cos(a), 1.93 + 0.52 * math.sin(a), -7.62), (s * 0.56 + 0.408 * math.cos(a), 1.93 + 0.408 * math.sin(a), -8.1), (0.012, 0.03), "hollow", bevel=0)
        k.lathe([(0.0, 0.0), (0.4, 0.0), (0.4, 0.05), (0.0, 0.05)], (s * 0.56, 1.93, -7.15), "hollow", to=(s * 0.56, 1.93, -9), seg=seg)
    # The tail between the nozzles, the tank under the belly
    k.loft([(-6.6, 1.75, 2.45, 0.16), (-7.4, 1.85, 2.35, 0.1), (-7.9, 1.95, 2.2, 0.03)], "grey", ring=8, steps=1)
    k.lathe([(0.0, 0.0), (0.13, 0.25), (0.27, 0.9), (0.34, 1.7), (0.34, 3.3), (0.24, 4.5), (0.05, 5.3), (0.0, 5.32)], (0, 0.76, 2.0), "grey", to=(0, 0.76, -4), seg=16 if near else 8)
    k.panel([(0.9, 1.3), (-1.7, 1.3), (-1.5, 1.05), (0.5, 1.05)], 0, 0.1, "grey")
    if near:
        # The signs over the wings, and the probes and blades
        roundel(k, (3.95, 2.262, -2.2), (0, 0, 1), (1, -0.05, 0), 0.55)
        roundel(k, (-3.95, 2.262, -2.2), (0, 0, 1), (1, 0.05, 0), 0.55)
        for x in (3.95, -3.95):
            roundel(k, (x, 2.105, -2.2), (0, 0, 1), (1, -0.05 if x > 0 else 0.05, 0), 0.55)
        for z, y in ((1.2, 2.9), (-0.6, 2.88)):
            k.panel([(z, y), (z - 0.4, y), (z - 0.42, y + 0.22), (z - 0.25, y + 0.22)], 0, 0.025, "grey_dark")
        for s in (1, -1):
            k.rod((s * 0.3, 1.62, 6.9), (s * 0.36, 1.56, 7.35), 0.015, "frame", seg=6)
        k.rod((0, 1.24, -4.9), (0, 1.18, -7.0), 0.05, "frame", seg=8)


def wheel(k, at, r, wide):
    k.lathe([(r * 0.55, -wide / 2), (r * 0.9, -wide / 2), (r, -wide * 0.3), (r, wide * 0.3), (r * 0.9, wide / 2), (r * 0.55, wide / 2)], at, "tyre", axis="x", seg=18)
    k.cylinder(r * 0.56, wide * 0.8, at, "leg", axis="x", seg=14)


def gear(k):
    for s in (1, -1):
        wheel(k, (s * 0.17, 0.28, 4.35), 0.28, 0.15)
        wheel(k, (s * 1.55, 0.38, -1.55), 0.38, 0.26)
        k.rod((s * 1.36, 0.4, -1.55), (s * 1.28, 0.62, -0.95), 0.06, "leg", seg=8)
        k.rod((s * 1.28, 0.62, -0.95), (s * 0.85, 1.4, -0.85), 0.085, "leg", seg=10)
        k.rod((s * 1.33, 0.5, -1.4), (s * 0.95, 1.35, -1.7), 0.05, "leg", seg=8)
        k.panel([(-0.3, 1.3), (-1.8, 1.3), (-1.7, 0.75), (-0.5, 0.75)], s * 0.82, 0.03, "grey", toe=0)
    k.rod((0, 0.28, 4.35), (0, 1.35, 4.15), 0.075, "leg", seg=10)
    k.rod((0, 0.75, 4.27), (0, 1.32, 5.0), 0.04, "leg", seg=8)
    k.rod((-0.24, 0.28, 4.35), (0.24, 0.28, 4.35), 0.04, "leg", seg=8)
    k.box((0.22, 0.12, 0.06), (0, 0.86, 4.36), "white")
    k.panel([(5.2, 1.32), (3.9, 1.32), (4.0, 0.9), (5.0, 0.95)], 0.3, 0.025, "grey")


k = Kit(seed=18)
k.colours.update(COLOURS)
k.begin("body")
airframe(k, True)
k.begin("gear")
gear(k)
k.begin("far")
airframe(k, False)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
k.finish(OUT, budget=26000, alone=("far",))
look = os.environ.get("TWISTY_PREVIEW")
if look:
    k.joined["far"].hide_render = True
    for view, eye, target in (("front", (-9, 4.5, 15), (0, 1.8, 0)), ("rear", (11, 6.5, -14), (0, 1.9, -1)), ("side", (22, 2.5, 0), (0, 2, 0)), ("top", (0.1, 26, -0.5), (0, 0, 0))):
        render(k.scene, os.path.join(look, f"hornet-{view}.png"), eye, target, lens=45)
