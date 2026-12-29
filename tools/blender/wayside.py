"""Things beside the road from the reference photos, in a file of their own (assets/places/wayside.glb): a cyclist who rests
at the rail on the Susten, and a tower crane with its fence as over Andermatt.

Run: blender --background --factory-startup --python tools/blender/wayside.py
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from finds import BUDGET, CONCRETE, ball, person  # noqa: E402
from village_kit import Shape, finish, hexc, scale  # noqa: E402

SEED = 5600


def ring(sh, centre, r, thick, colour, parts=18):
    """A wheel's rim and tyre, in the plane x = 0."""
    pts = [Vector(centre) + Vector((0, math.cos(2 * math.pi * k / parts) * r, math.sin(2 * math.pi * k / parts) * r)) for k in range(parts)]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        sh.tube(a, b, thick, thick, colour, sides=5)


def cyclist():
    """A road cyclist who stands over the bicycle, one foot on the ground, a hand on the bars, and looks at the view."""
    sh = Shape("cyclist", SEED)
    TYRE, FRAME, STEEL = hexc(0x1B1B1D), hexc(0x9E2A22), hexc(0x8D9094)
    lean = Vector((0.05, 0, 0))
    front, back, crank = Vector((0, 0.34, -0.52)), Vector((0, 0.34, 0.48)), Vector((0, 0.28, 0.06))
    seat, head = Vector((0, 0.93, 0.22)), Vector((0, 0.86, -0.36))
    for hub in (front, back):
        ring(sh, hub, 0.325, 0.014, TYRE)
        for k in range(7):
            a = math.pi * k / 7
            d = Vector((0, math.cos(a), math.sin(a))) * 0.32
            sh.tube(hub - d, hub + d, 0.0025, 0.0025, STEEL, sides=3)
        sh.tube(hub - lean, hub + lean, 0.018, 0.018, STEEL, sides=6)
    for a, b, r in ((crank, seat, 0.016), (crank, head - Vector((0, 0.13, -0.03)), 0.02), (seat - Vector((0, 0.13, 0.02)), head, 0.016), (crank, back, 0.009), (seat - Vector((0, 0.13, 0.02)), back, 0.008), (head, front, 0.014)):
        sh.tube(a, b, r, r, FRAME, sides=6)
    ring(sh, crank + Vector((0.03, 0, 0)), 0.085, 0.006, STEEL, parts=11)
    sh.beam(seat + Vector((0, 0.03, 0.12)), seat + Vector((0, 0.045, -0.13)), (0.083, 0.03), TYRE)
    bar = head + Vector((0, 0.09, -0.07))
    sh.tube(head, bar, 0.013, 0.013, STEEL, sides=6)
    sh.tube(bar - Vector((0.2, 0, 0)), bar + Vector((0.2, 0, 0)), 0.013, 0.013, TYRE, sides=6)
    for e in (-1, 1):
        a = bar + Vector((0.2 * e, 0, 0))
        for p, q in ((a, a + Vector((0, 0.01, -0.09))), (a + Vector((0, 0.01, -0.09)), a + Vector((0, -0.09, -0.1))), (a + Vector((0, -0.09, -0.1)), a + Vector((0, -0.13, 0)))):
            sh.tube(p, q, 0.014, 0.014, TYRE, sides=6)
    # The rider stands in front of the saddle, the left foot down, the right on its pedal
    JERSEY, SHORTS = hexc(0x1F6E86), hexc(0x202226)
    person(sh, (0.03, 1.62, -0.2), (0.03, 1.33, -0.12), (0.03, 0.97, 0.02),
           [((-0.19, 1.37, -0.12), (-0.27, 1.15, -0.26), (-0.21, 0.98, -0.42)), ((0.23, 1.37, -0.12), (0.34, 1.13, -0.04), (0.24, 0.98, -0.06))],
           [((-0.08, 0.93, 0.02), (-0.13, 0.62, -0.2), (-0.11, 0.24, -0.06)), ((0.13, 0.93, 0.02), (0.24, 0.52, -0.02), (0.3, 0.07, 0.04))],
           JERSEY, SHORTS, [(-0.05, -0.1, -1), (0.2, -0.05, -1)], face=(0.75, 0, -0.6))
    ball(sh, (0.03, 1.69, -0.19), 0.125, hexc(0x9C9D9A), rows=6, sides=10, squash=(0.92, 0.72, 1.25), vary=0.03)
    return sh


YELLOW = hexc(0xB58A1E)


def lattice(sh, a, b, w, bays, colour):
    """A square lattice boom from a to b, w metres across: four rails, a rung and a brace on each side of each bay."""
    a, b = Vector(a), Vector(b)
    along = (b - a).normalized()
    u = Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))
    v = along.cross(u).normalized()
    corners = [(u * x + v * y) * w / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for c in corners:
        sh.beam(a + c, b + c, (0.13, 0.13), colour)
    for k in range(bays):
        p, q = a.lerp(b, k / bays), a.lerp(b, (k + 1) / bays)
        for i in range(4):
            c, d = corners[i], corners[(i + 1) % 4]
            c, d = (c, d) if k % 2 else (d, c)
            sh.tube(p + c, q + d, 0.04, 0.04, colour, sides=3)


def crane_mast():
    """The crane's foot and tower, 30 m, on a slab of concrete."""
    sh = Shape("crane_mast", SEED + 1)
    sh.box((-2.6, -1.0, -2.6), (2.6, 0.35, 2.6), scale(CONCRETE, 0.75))
    for x in (-1.7, 1.7):
        sh.box((x - 0.5, 0.35, -2.2), (x + 0.5, 1.9, 2.2), scale(CONCRETE, 0.62), vary=0.08)
    lattice(sh, (0, 0.35, 0), (0, 30, 0), 1.5, 15, YELLOW)
    return sh


def crane_top():
    """The part that turns: the cab, the long jib with its trolley and hook, the short one with its weights, the ties."""
    sh = Shape("crane_top", SEED + 2)
    sh.box((-0.95, 0.0, -0.95), (0.95, 0.5, 0.95), scale(YELLOW, 0.8))
    sh.box((0.97, -0.3, -1.9), (2.2, 1.6, -0.4), hexc(0x9A9C9B))
    sh.box((1.02, 0.5, -1.93), (2.15, 1.4, -1.905), hexc(0x27323A))
    lattice(sh, (0, 1.2, -0.9), (0, 1.2, -32), 1.1, 18, YELLOW)
    lattice(sh, (0, 1.2, 0.9), (0, 1.2, 11), 1.1, 6, YELLOW)
    lattice(sh, (0, 0.5, 0), (0, 7.2, 0), 0.9, 4, YELLOW)
    for z in (-13, -26, 9.6):
        sh.tube((0, 7.2, 0), (0, 1.8, z), 0.035, 0.035, hexc(0x4A4B4C), sides=3)
    for k in range(3):
        sh.box((-0.75, -1.5, 8.2 + k * 0.85), (0.75, 1.0, 8.95 + k * 0.85), scale(CONCRETE, 0.6), vary=0.08)
    sh.box((-0.6, 0.25, -20.7), (0.6, 0.55, -19.3), hexc(0x55575A))
    for x in (-0.25, 0.25):
        sh.tube((x, 0.3, -20), (x * 0.4, -13.5, -20), 0.02, 0.02, hexc(0x2B2C2E), sides=3)
    sh.box((-0.2, -14.3, -20.2), (0.2, -13.5, -19.8), scale(YELLOW, 0.8))
    return sh


def site_fence():
    """Three panels of a building site's wire fence, each on its concrete feet, one a little out of line."""
    sh = Shape("site_fence", SEED + 3)
    STEEL = hexc(0x8B9092)
    for n, turn in enumerate((0.05, -0.04, 0.09)):
        mid, d = Vector((-3.55 + n * 3.55, 0, 0)), Vector((math.cos(turn), 0, math.sin(turn)))
        a, b = mid - d * 1.7, mid + d * 1.7
        for p in (a, b):
            sh.tube(p + Vector((0, 0.04, 0)), p + Vector((0, 2.05, 0)), 0.021, 0.021, STEEL, sides=5)
            sh.box((p.x - 0.12, -0.15, p.z - 0.33), (p.x + 0.12, 0.13, p.z + 0.33), scale(CONCRETE, 0.7), vary=0.1)
        for y in (0.2, 1.1, 2.03):
            sh.tube(a + Vector((0, y, 0)), b + Vector((0, y, 0)), 0.018, 0.018, STEEL, sides=4)
        for k in range(1, 17):
            p = a.lerp(b, k / 17)
            sh.tube(p + Vector((0, 0.2, 0)), p + Vector((0, 2.03, 0)), 0.004, 0.004, STEEL, sides=3)
    return sh


VIEWS = {"cyclist": ((-2.6, 1.5, -2.6), (0, 0.85, 0)), "crane_mast": ((22, 12, -45), (0, 14, 0)), "crane_top": ((40, 6, -30), (0, 0, -8)), "site_fence": ((2.5, 2.0, -9), (0, 1, 0))}

if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "wayside.glb"), [cyclist(), crane_mast(), crane_top(), site_fence()], SEED, BUDGET, reach=0.7)
    if preview:
        from finds import previews
        previews(preview, VIEWS)
