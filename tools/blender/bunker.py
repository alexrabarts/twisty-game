"""The bunker where the tour ends, from the reference photos: the concrete front of its hall with the folding door, the
loading bay and the barred side door under a turf roof, and the chalet beside it, a mock-up whose first-floor windows are
painted on (assets/places/bunker.glb). Under the chalet are the rooms, which no photo shows and are made up
(assets/places/bunker_inside.glb): their light is worked out here from the plan's lamps and lies in the vertex colours.
The plan is assets/places/bunker.json, which the game reads too.

Run: blender --background --factory-startup --python tools/blender/bunker.py
"""

import json
import math
import os
import sys

from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from finds import GRANITE, TURF, ball, rock  # noqa: E402
from village_kit import Frame, Shape, finish, hexc, mix, scale  # noqa: E402

SEED = 9107
BUDGET = 26000
CONCRETE = hexc(0x85847C)
RUST = hexc(0x54342A)
RUST_DARK = hexc(0x38231D)
PANE, PANE_BLUE = hexc(0x2A3134), hexc(0x6E9098)
RAIL = hexc(0x7F98A3)
YELLOW = hexc(0xE0B400)
BLACK = hexc(0x16181A)
STEEL = hexc(0x5A5F62)
OLIVE = hexc(0x545A40)
WOOD = hexc(0x8A6440)
GREEN_PAINT, WHITE_PAINT, FLOOR = hexc(0x7F9180), hexc(0xC6C4B8), hexc(0x6C6B66)
PLAN = json.load(open(os.path.join(common.ASSETS, "places", "bunker.json")))


def P(u, y, w):
    """A point of the plan in the file's frame: the front faces -z, so the viewer's right is -x."""
    return Vector((-u, y, w))


def cube(sh, u0, u1, y0, y1, w0, w1, tone, skip=(), vary=0.0):
    """A box of the plan. `skip` in the plan's words: left right bottom top front back."""
    names = {"left": "+x", "right": "-x", "bottom": "-y", "top": "+y", "front": "-z", "back": "+z"}
    sh.box((-u1, y0, w0), (-u0, y1, w1), tone, skip=tuple(names[s] for s in skip), vary=vary)


def streaked(sh, tone=CONCRETE):
    """Concrete as shuttered: tones by board course, dark streaks down from the top edge."""
    def colour(p):
        board = math.floor(p.y / 0.42)
        k = 0.93 + 0.1 * ((board * 37 % 11) / 11) + 0.16 * (sh.noise((p.x, p.y * 0.35, p.z), 1.1) - 0.5)
        run = sh.noise((p.x * 3 + 40, 0.0, p.z * 3), 0.9)
        return scale(tone, k * (1 - 0.32 * max(0.0, run - 0.45) * min(1, max(0, p.y) / 3)))
    return colour


def cast(sh, u0, u1, y0, y1, w0, w1, skip=()):
    """A cast piece: a box with washed faces, some 0.5 m to a facet."""
    wash = streaked(sh)
    faces = {
        "front": (P(u1, 0, w0), P(u0, 0, w0) - P(u1, 0, w0), (0, 0, -1), u1 - u0),
        "back": (P(u1, 0, w1), P(u0, 0, w1) - P(u1, 0, w1), (0, 0, 1), u1 - u0),
        "left": (P(u0, 0, w0), P(u0, 0, w1) - P(u0, 0, w0), (1, 0, 0), w1 - w0),
        "right": (P(u1, 0, w0), P(u1, 0, w1) - P(u1, 0, w0), (-1, 0, 0), w1 - w0),
    }
    for name, (at, along, out, length) in faces.items():
        if name not in skip:
            sh.region(Frame(at, along, out), 0, length, y0, lambda s: y1, wash, cell=0.6)
    if "top" not in skip:
        cube(sh, u0, u1, y0, y1, w0, w1, scale(CONCRETE, 0.95), skip=("left", "right", "bottom", "front", "back"))
    if "bottom" not in skip:
        cube(sh, u0, u1, y0, y1, w0, w1, scale(CONCRETE, 0.6), skip=("left", "right", "top", "front", "back"))


def rubble(sh, points, thick=1.1, behind=False):
    """A dry wall of big split stones along points (u, w, height), leaning back, a stone cap line on top. `behind`: only its
    other face and its low end, as stones too (from the road up the valley the wall is seen from there)."""
    for (u0, w0, h0), (u1, w1, h1) in zip(points, points[1:]):
        a, b = P(u0, 0, w0), P(u1, 0, w1)
        along = (b - a).normalized()
        out = Vector((along.z, 0, -along.x))
        if out.z > 0 and abs(out.z) > abs(out.x) or (abs(out.x) >= abs(out.z) and out.x * a.x > 0):
            out = -out
        lean = out
        if behind:
            a, b, out = a - out * (thick + 0.1), b - out * (thick + 0.1), -out
        length, y, row = (b - a).length, -0.6, 0
        while y < max(h0, h1):
            high, s = sh.rng.uniform(0.42, 0.72), -0.2 * (row % 2)
            while s < length:
                e = min(length + 0.15, s + sh.rng.uniform(0.6, 1.5))
                top = h0 + (h1 - h0) * min(1, max(0, (s + e) / 2 / length))
                if y < top:
                    back = lambda up: lean * (-0.16 * up)
                    bulge = sh.rng.uniform(0.02, 0.16)
                    tone = mix(sh.jitter(GRANITE, 0.2, 0.05), hexc(0x8E7352), sh.rng.random() ** 3 * 0.7)
                    lo, hi = y + 0.02 + 0.004 * (round(s * 13) % 7), min(y + high, top + 0.25)
                    q = [a + along * s + Vector((0, lo, 0)) + back(lo), a + along * (e - 0.05) + Vector((0, lo, 0)) + back(lo),
                         a + along * (e - 0.05 - sh.rng.uniform(0, 0.12)) + Vector((0, hi - 0.03, 0)) + back(hi), a + along * (s + sh.rng.uniform(0, 0.12)) + Vector((0, hi - 0.03, 0)) + back(hi)]
                    c = sum(q, Vector()) / 4 + out * (bulge + 0.12)
                    inner = [p - out * 0.1 for p in q]
                    for n in range(4):
                        m = (n + 1) % 4
                        f = [q[n], q[m], c * 0.5 + q[m] * 0.5 + out * 0.03, c * 0.5 + q[n] * 0.5 + out * 0.03]
                        sh.face(f, [scale(tone, 0.72), scale(tone, 0.72), scale(tone, 1.0), scale(tone, 1.0)], out + (sum(f, Vector()) / 4 - c) * 0.2)
                        sh.face([q[n], q[m], inner[m], inner[n]], scale(tone, 0.45), (q[n] + q[m]) / 2 - c)
                    sh.face([c * 0.5 + p * 0.5 + out * 0.03 for p in q], sh.jitter(tone, 0.06), out)
                s = e
            y += high
            row += 1
        if behind:
            up = lambda p, y: p + Vector((0, y, 0)) - lean * (0.16 * y) - out * 0.02
            sh.face([up(a, -0.6), up(b, -0.6), up(b, h1), up(a, h0)], scale(GRANITE, 0.34), out)
            if (u1, w1, h1) == points[-1]:
                near = lambda y: b + Vector((0, y, 0)) - lean * (0.16 * y)
                sh.face([near(-0.6), near(-0.6) + lean * thick, near(h1) + lean * thick, near(h1)], scale(GRANITE, 0.8), along)
            continue
        # What shows between the stones, and the top behind them
        n = max(1, round(length / 1.2))
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            p0, p1 = a + (b - a) * t0, a + (b - a) * t1
            y0, y1 = h0 + (h1 - h0) * t0, h0 + (h1 - h0) * t1
            up = lambda p, y: p + Vector((0, y, 0)) - out * (0.16 * y + 0.1)
            sh.face([up(p0, -0.6), up(p1, -0.6), up(p1, y1), up(p0, y0)], scale(GRANITE, 0.34), out)
            sh.face([up(p0, y0), up(p1, y1), up(p1, y1) - out * thick, up(p0, y0) - out * thick], sh.jitter(TURF[i % 4], 0.12), (0, 1, 0))


def front():
    """The front: jambs, lintels, the loading bay behind its rail, the side door up its ramp, and the walls and turf round them."""
    sh = Shape("front", SEED)
    # The big door's frame, the post between, and the lower half
    cast(sh, -7.2, -5.35, -0.8, 6.2, -0.35, 1.6)
    cast(sh, 5.35, 7.1, -0.8, 6.3, -0.35, 1.6)
    cast(sh, -5.35, 5.35, 4.65, 6.0, -0.15, 1.2, skip=("left", "right"))
    cast(sh, 7.1, 14.4, 3.55, 4.75, -0.1, 1.2, skip=("left", "right"))
    cast(sh, 14.4, 16.0, -0.8, 5.0, -0.35, 1.6)
    cast(sh, 16.0, 17.7, 3.4, 4.7, 0.5, 1.2, skip=("left", "right"))
    # The end wall turns out of the front toward the viewer
    f = Frame(P(17.7, 0, 1.2), P(20.4, 0, -1.6) - P(17.7, 0, 1.2), (1, 0, -0.96))
    sh.region(f, 0, 3.9, -0.8, lambda s: 5.3 - 0.12 * s, streaked(sh), cell=0.6)
    sh.fbox(f, (0, 3.9), (-0.8, 4.83), (-0.35, -0.002), scale(CONCRETE, 0.9), skip=("bottom", "front"))
    # The loading bay: floor at 0.95, back wall with its lamp, brown soffit
    cube(sh, 7.1, 14.4, -0.6, 0.95, 0.35, 4.2, scale(CONCRETE, 0.8), skip=("left", "right", "bottom", "back"))
    for u0, u1, w0, w1, skip in ((7.1, 14.4, 4.2, 4.3, ("left", "right", "top", "bottom", "back")), (7.0, 7.1, 1.6, 4.2, ("left", "front", "back", "top", "bottom")), (14.4, 14.5, 1.6, 4.2, ("right", "front", "back", "top", "bottom"))):
        cube(sh, u0, u1, 0.95, 3.6, w0, w1, hexc(0x4C3930), skip=skip)
    cube(sh, 7.1, 14.4, 3.54, 3.6, 1.2, 4.2, scale(CONCRETE, 0.45), skip=("left", "right", "top", "front", "back"))
    cube(sh, 11.2, 12.2, 0.95, 2.95, 4.12, 4.2, scale(RUST, 0.8), skip=("back", "bottom"))
    cube(sh, 9.7, 9.9, 2.6, 2.85, 4.05, 4.2, hexc(0xC9C4B2), skip=("back",))
    for y in (1.45, 1.95):
        sh.tube(P(7.12, y, 0.42), P(14.38, y, 0.42), 0.028, 0.028, RAIL, sides=6)
    for u in (7.2, 9.0, 10.8, 12.6, 14.3):
        sh.tube(P(u, 0.93, 0.42), P(u, 1.97, 0.42), 0.032, 0.032, RAIL, sides=6)
    # What stands under the rail: tubs, a crate of cones, two pale panels
    for u, wide, high, tone in ((7.75, 1.0, 0.62, 0x4F6F7D), (8.95, 1.05, 0.72, 0x8C8476), (10.6, 0.75, 0.72, 0x9C2F1F)):
        cube(sh, u - wide / 2, u + wide / 2, 0.02, high, -0.55, 0.2, hexc(tone), skip=("bottom",))
        cube(sh, u - wide / 2 - 0.04, u + wide / 2 + 0.04, high, high + 0.06, -0.59, 0.24, scale(hexc(tone), 0.8))
        for k in range(1, 4):
            v = u - wide / 2 + wide * k / 4
            cube(sh, v - 0.025, v + 0.025, 0.06, high - 0.04, -0.575, -0.55, scale(hexc(tone), 0.7), skip=("back",))
    for u in (12.0, 13.4):
        a, b = P(u - 0.42, 0.03, -0.32), P(u + 0.42, 0.03, -0.32)
        rise = Vector((0, 1.1, 0.42))
        sh.face([a, b, b + rise, a + rise], hexc(0x9FAAA8), (0, 0.3, -1))
        back = Vector((0, -0.018, 0.047))
        sh.face([p + back for p in (a, b, b + rise, a + rise)], hexc(0x6E7675), (0, -0.3, 1))
    # The ramp to the side door, its rail, and the barred gate
    wash = streaked(sh, scale(CONCRETE, 0.95))
    top = [P(16.02, 0.95, 0.9), P(17.7, 0.95, 0.9), P(17.7, 0.0, -6.4), P(16.02, 0.0, -6.4)]
    sh.face(top, [wash(p) for p in top], (0, 1, 0))
    sh.face([top[0], top[3], P(16.02, -0.6, -6.4), P(16.02, -0.6, 0.9)], scale(CONCRETE, 0.75), (1, 0, 0))
    sh.face([top[1], top[2], P(17.7, -0.6, -6.4), P(17.7, -0.6, 0.9)], scale(CONCRETE, 0.75), (-1, 0, 0))
    for up in (0.5, 1.0):
        sh.tube(P(16.05, 0.95 + up, 0.0), P(16.05, up, -6.2), 0.026, 0.026, RAIL, sides=6)
    for k in range(5):
        t = k / 4
        w = -0.05 - 6.1 * t
        y = 0.95 * (w + 6.4) / 7.3
        sh.tube(P(16.05, y, w), P(16.05, y + 1.02, w), 0.03, 0.03, RAIL, sides=6)
    cube(sh, 16.0, 17.7, 0.95, 3.4, 2.3, 2.4, hexc(0x2B211C), skip=("left", "right", "top", "bottom", "back"))
    for u, tone in ((15.95, 0.5), (17.71, 0.5)):
        sh.face([P(u, 0.95, 0.9), P(u, 3.4, 0.9), P(u, 3.4, 2.3), P(u, 0.95, 2.3)], scale(CONCRETE, tone), (-1 if u < 17 else 1, 0, 0))
    sh.face([P(16, 0.95, 0.9), P(17.7, 0.95, 0.9), P(17.7, 0.95, 2.3), P(16, 0.95, 2.3)], scale(CONCRETE, 0.6), (0, 1, 0))
    for k in range(12):
        u = 16.08 + 1.54 * k / 11
        sh.tube(P(u, 0.98, 0.95), P(u, 2.3, 0.95), 0.016, 0.016, BLACK, sides=4)
    for y in (1.05, 2.2):
        cube(sh, 16.02, 17.68, y, y + 0.05, 0.93, 0.97, BLACK)
    # The walls either side, and the earth held up behind them
    rubble(sh, [(-7.1, 0.2, 5.9), (-9.6, -2.4, 5.0), (-12.2, -6.0, 3.6), (-14.4, -10.2, 2.2), (-16.4, -14.4, 1.0)])
    rubble(sh, [(20.4, -1.5, 3.6), (23.2, -3.2, 2.3), (26.0, -4.6, 1.1)])
    # The turf over it, up into the slope: rough ground with stones showing at its edge
    rows = [(1.0, -0.15), (2.6, 0.5), (5.0, 1.3), (8.0, 2.3), (12.0, 3.6)]
    us = [-9 + 1.5 * k for k in range(23)]

    def ground(u, k):
        w, up = rows[k]
        edge = 6.0 if u < 7 else 4.75 if u < 16 else 4.7 - 0.1 * (u - 16)
        blend = min(1, w / 7)
        base = edge * (1 - blend) + 5.7 * blend + up
        shake = (sh.noise((u, 3.0, w), 2.2) - 0.5) * (0.9 if k else 0.1)
        return P(u, base + shake, w)

    for k in range(len(rows) - 1):
        for u0, u1 in zip(us, us[1:]):
            q = [ground(u0, k), ground(u1, k), ground(u1, k + 1), ground(u0, k + 1)]
            # (one ground, its tone running on from cell to cell, as dark as the grass of the hill round it)
            tones = [scale(mix(hexc(0x4A5230), hexc(0x6F6A3C), sh.noise((p.x, 7.0, p.z), 3.1)), 0.42 + 0.22 * sh.noise((p.x, 1.0, p.z), 1.3)) for p in q]
            sh.face(q[:3], tones[:3], (0, 1, 0))
            sh.face([q[0], q[2], q[3]], [tones[0], tones[2], tones[3]], (0, 1, 0))
    for n in range(46):
        u = sh.rng.uniform(-7, 19)
        q = ground(u, 0)
        rock(sh, (q.x, q.y + 0.05, q.z + sh.rng.uniform(0.05, 1.4)), sh.rng.uniform(0.18, 0.5), sh.jitter(GRANITE, 0.2, 0.04))
    rubble(sh, [(-7.1, 0.2, 5.9), (-9.6, -2.4, 5.0), (-12.2, -6.0, 3.6), (-14.4, -10.2, 2.2), (-16.4, -14.4, 1.0)], behind=True)
    rubble(sh, [(20.4, -1.5, 3.6), (23.2, -3.2, 2.3), (26.0, -4.6, 1.1)], behind=True)
    return sh


def leaf():
    """One leaf of the folding door, hung at its left edge: brown steel, two panes over a pale one."""
    sh = Shape("leaf", SEED + 1)
    wide, high = 10.7 / 12, 4.65
    cube(sh, 0.012, wide - 0.012, 0.03, high, 0, 0.07, RUST, vary=0.03)
    cube(sh, 0.0, 0.03, 0.03, high, -0.02, 0.0, RUST_DARK, skip=("back",))
    for y0, y1, tone in ((1.45, 2.05, PANE_BLUE), (2.12, 2.72, PANE), (2.79, 3.39, PANE)):
        for w0, w1, skip in ((-0.03, 0.0, ("back",)), (0.07, 0.1, ("front",))):
            cube(sh, 0.12, wide - 0.1, y0, y1, w0, w1, tone, skip=skip)
    return sh


def pad():
    """The landing mark: a yellow ring and its H, painted on the yard."""
    sh = Shape("pad", SEED + 2)
    for n in range(48):
        a, b = 2 * math.pi * n / 48, 2 * math.pi * (n + 1) / 48
        q = [Vector((math.cos(t) * r, 0.02, math.sin(t) * r)) for t, r in ((a, 4.75), (b, 4.75), (b, 5.1), (a, 5.1))]
        sh.face(q, sh.jitter(YELLOW, 0.05), (0, 1, 0))
    for x0, x1, z0, z1 in ((-1.55, -1.05, -1.7, 1.7), (1.05, 1.55, -1.7, 1.7), (-1.05, 1.05, -0.25, 0.25)):
        sh.face([(x0, 0.02, z0), (x1, 0.02, z0), (x1, 0.02, z1), (x0, 0.02, z1)], YELLOW, (0, 1, 0))
    return sh


def net():
    """The camouflage net over the landing mark: scraps of cloth on a net of cord, sagging between six poles with guys."""
    sh = Shape("net", SEED + 4)
    half, tones = 7.2, [hexc(c) for c in (0x2F3A20, 0x46502C, 0x5A4C30, 0x262C1C)]
    poles = [(x, z) for x in (-half, 0.0, half) for z in (-half, half)]

    def at(x, z, up=0.0):
        a, b = ((x + half) / half) % 1.0, (z + half) / (2 * half)
        return Vector((x, 4.35 - 0.42 * math.sin(math.pi * a) - 0.62 * math.sin(math.pi * b) + 0.12 * (sh.noise((x, 2.0, z), 1.4) - 0.5) + up, z))

    for x, z in poles:
        sh.tube((x, -0.6, z), (x, 4.4, z), 0.05, 0.045, scale(WOOD, 0.6), sides=7)
        for dx, dz in ((0, 1.9),) if x == 0 else ((1.5, 1.5),):
            peg = Vector((x + math.copysign(dx, x) if x else 0, -0.2, z + math.copysign(dz, z)))
            sh.beam((x, 4.3, z), peg, (0.018, 0.018), scale(WOOD, 0.8), ends=False)
    cells, step = 26, 2 * half / 26
    line = lambda n: -half + n * step
    both = lambda pts, tone: (sh.face(pts, tone, (0, 1, 0)), sh.face([p - Vector((0, 0.009, 0)) for p in pts], scale(tone, 0.8), (0, -1, 0)))
    for n in range(0, cells + 1, 2):
        for k in range(0, cells, 2):
            for flip in (False, True):
                g = lambda s, t: at(t, s) if flip else at(s, t)
                a, b, t0, t1 = max(-half, line(n) - 0.012), min(half, line(n) + 0.012), line(k), line(k + 2)
                both([g(a, t0), g(b, t0), g(b, t1), g(a, t1)], scale(OLIVE, 0.5))
    for i in range(cells):
        for j in range(cells):
            if sh.rng.random() > 0.84:
                continue
            x, z = line(i) + step / 2 + sh.rng.uniform(-0.08, 0.08), line(j) + step / 2 + sh.rng.uniform(-0.08, 0.08)
            patch = sh.noise((x, 11.0, z), 2.0)
            tone = sh.jitter(tones[min(3, int(patch * 4))], 0.14, 0.03)
            turn, r = sh.rng.uniform(0, 1.57), sh.rng.uniform(0.3, 0.44)
            pts = []
            for q in range(4):
                t, far = turn + q * math.pi / 2, r * sh.rng.uniform(0.75, 1.1)
                px, pz = min(half, max(-half, x + math.cos(t) * far)), min(half, max(-half, z + math.sin(t) * far))
                pts.append(at(px, pz, 0.03 + sh.rng.uniform(-0.09, 0.05)))
            both([pts[0], pts[1], pts[2]], tone)
            both([pts[0], pts[2], pts[3]], scale(tone, 0.88))
    return sh


def helicopter(sh, u0, w0):
    """A light mountain helicopter on its skids, its nose to the door, its three blades folded back along the boom.
    (u0, w0) is under its rotor's mast."""
    H = lambda x, y, z: P(u0 + x, y, w0 - z)
    paint, belly, glass = hexc(0x59633F), hexc(0x3F4730), hexc(0x1E2A30)
    rings = [(3.35, 1.22, 0.1, 0.1), (3.1, 1.26, 0.48, 0.4), (2.6, 1.38, 0.78, 0.66), (1.95, 1.5, 0.92, 0.82), (1.0, 1.55, 0.95, 0.88), (0.9, 1.55, 0.95, 0.88),
             (0.0, 1.55, 0.95, 0.88), (-0.1, 1.55, 0.95, 0.88), (-1.0, 1.62, 0.84, 0.76), (-1.8, 1.74, 0.5, 0.48), (-2.6, 1.86, 0.27, 0.27), (-4.2, 2.0, 0.21, 0.21), (-5.9, 2.15, 0.13, 0.14)]
    sides = 16

    def point(ring, k):
        z, y, a, b = ring
        t = 2 * math.pi * k / sides
        s, c = math.sin(t), math.cos(t)
        return H(a * math.copysign(abs(s) ** 0.8, s), y + b * math.copysign(abs(c) ** 0.8, c), z)

    for n, (r0, r1) in enumerate(zip(rings, rings[1:])):
        mid = H(0, (r0[1] + r1[1]) / 2, (r0[0] + r1[0]) / 2)
        for k in range(sides):
            q = [point(r0, k), point(r0, k + 1), point(r1, k + 1), point(r1, k)]
            c = sum(q, Vector()) / 4
            high = (k + 0.5) / sides
            side = min(high, 1 - high)
            pane = (n in (1, 2) and side < 0.36) or (n in (3, 5) and 0.09 < side < 0.29)
            stripe = n == 10
            tone = glass if pane else YELLOW if stripe else belly if side > 0.36 else paint
            sh.face(q, scale(tone, 1.0 if pane else sh.rng.uniform(0.95, 1.05)), c - mid)
    b = lambda x0, x1, y0, y1, z0, z1, c, **k: cube(sh, u0 + x0, u0 + x1, y0, y1, w0 - z1, w0 - z0, c, **k)
    # Engine and mast
    b(-0.42, 0.42, 2.36, 2.82, -1.5, 0.55, scale(paint, 0.9))
    b(-0.3, 0.3, 2.82, 2.98, -1.0, 0.35, scale(paint, 0.8))
    sh.tube(H(0, 2.62, -1.45), H(0, 2.74, -1.95), 0.17, 0.19, STEEL, sides=10)
    sh.tube(H(0, 2.95, 0), H(0, 3.42, 0), 0.06, 0.06, STEEL, sides=8)
    sh.tube(H(0, 3.3, 0), H(0, 3.42, 0), 0.2, 0.16, scale(STEEL, 0.8), sides=10)
    for x, far in ((-0.55, 5.1), (0.0, 5.3), (0.55, 5.1)):
        sh.beam(H(x * 0.2, 3.38, 0), H(x, 3.24, -far), (0.24, 0.035), scale(BLACK, 1.4))
        sh.beam(H(x, 3.24, -far), H(x * 1.03, 3.23, -far - 0.25), (0.23, 0.034), YELLOW)
    # Tail
    b(-0.035, 0.035, 1.7, 3.05, -6.1, -5.45, paint)
    b(-0.95, 0.95, 2.03, 2.07, -4.85, -4.45, paint)
    sh.tube(H(0.03, 2.55, -5.8), H(0.24, 2.55, -5.8), 0.05, 0.05, STEEL, sides=8)
    for s in (-1, 1):
        sh.beam(H(0.22, 2.55, -5.8), H(0.22, 2.55 + s * 0.72, -5.8 + s * 0.4), (0.13, 0.02), scale(BLACK, 1.6))
    # Skids
    for x in (-1.05, 1.05):
        sh.tube(H(x, 0.06, 2.0), H(x, 0.06, -1.7), 0.05, 0.05, STEEL, sides=8)
        sh.tube(H(x, 0.06, 2.0), H(x, 0.3, 2.35), 0.05, 0.045, STEEL, sides=8)
        for z in (1.25, -0.85):
            sh.tube(H(x, 0.08, z), H(x * 0.5, 0.86, z), 0.04, 0.04, STEEL, sides=8)
        # (a step, and the door's edge and handle)
        b(min(x * 0.86, x), max(x * 0.86, x), 0.36, 0.39, 0.35, 0.75, STEEL)
        edge = math.copysign(0.955, x)
        b(min(edge, edge + math.copysign(0.012, x)), max(edge, edge + math.copysign(0.012, x)), 1.3, 1.35, 0.15, 0.33, STEEL)
    sh.tube(H(0.3, 0.72, 2.75), H(0.3, 0.6, 2.9), 0.09, 0.11, STEEL, sides=10)


def shell(sh, name, room, holes, floor=FLOOR, low=GREEN_PAINT, high=WHITE_PAINT, vaulted=False):
    """The inside of a room: floor, walls painted to shoulder height, ceiling; `holes` are its doorways."""
    u0, u1, w0, w1, h = room
    side = {
        "left": (Frame(P(u0, 0, w0), (0, 0, 1), (-1, 0, 0)), w1 - w0, lambda d: (d[2] - w0, d[3] - w0) if abs(d[1] - u0) < 0.05 else None),
        "right": (Frame(P(u1, 0, w0), (0, 0, 1), (1, 0, 0)), w1 - w0, lambda d: (d[2] - w0, d[3] - w0) if abs(d[0] - u1) < 0.05 else None),
        "near": (Frame(P(u0, 0, w0), (-1, 0, 0), (0, 0, 1)), u1 - u0, lambda d: (d[0] - u0, d[1] - u0) if abs(d[3] - w0) < 0.05 else None),
        "far": (Frame(P(u0, 0, w1), (-1, 0, 0), (0, 0, -1)), u1 - u0, lambda d: (d[0] - u0, d[1] - u0) if abs(d[2] - w1) < 0.05 else None),
    }
    wash = streaked(sh, (1, 1, 1))

    def paint(tone):
        return lambda p: tuple(a * b for a, b in zip(tone, wash(p)))

    for frame, length, hole in side.values():
        cuts = [(*hole(d), d[4]) for d in holes if hole(d)]
        spans, s = [], 0.0
        for a, b, top in sorted(cuts):
            spans += [(s, a, 0.0), (a, b, top)]
            s = b
        spans.append((s, length, 0.0))
        for a, b, y in spans:
            if b - a < 1e-3:
                continue
            for y0, y1, tone in ((0, 1.3, low), (1.3, 1.36, scale(low, 0.5)), (1.36, h, high)):
                if y1 > max(y, y0):
                    sh.region(frame, a, b, max(y, y0), lambda s, y1=y1: y1, paint(tone), cell=1.0)
    nu, nw = max(1, round((u1 - u0) / 1.4)), max(1, round((w1 - w0) / 1.4))
    for i in range(nu):
        for j in range(nw):
            a, b = u0 + (u1 - u0) * i / nu, u0 + (u1 - u0) * (i + 1) / nu
            c, d = w0 + (w1 - w0) * j / nw, w0 + (w1 - w0) * (j + 1) / nw
            stain = 0.86 + 0.26 * sh.noise((a, 0, c), 2.0)
            sh.face([P(a, 0, c), P(b, 0, c), P(b, 0, d), P(a, 0, d)], sh.jitter(scale(floor, stain), 0.04), (0, 1, 0))
            sh.face([P(a, h, c), P(b, h, c), P(b, h, d), P(a, h, d)], sh.jitter(scale(high, 0.8), 0.04), (0, -1, 0))
    if vaulted:
        for n in range(int((w1 - w0) / 2.4)):
            w = w0 + 1.2 + n * 2.4
            for u, wall in ((u0, "left"), (u1 - 0.12, "right")):
                cube(sh, u, u + 0.12, 0, h - 0.12, w - 0.12, w + 0.12, scale(CONCRETE, 0.8), skip=("bottom", wall))
            cube(sh, u0, u1, h - 0.14, h, w - 0.12, w + 0.12, scale(CONCRETE, 0.8), skip=("top", "left", "right"))


def jambs(sh, d):
    """The sides, sill and head of a doorway through a wall, edged in yellow and black."""
    u0, u1, w0, w1, h = d
    tone = scale(CONCRETE, 0.8)
    if u1 - u0 < w1 - w0:
        sh.face([P(u0, 0, w0), P(u1, 0, w0), P(u1, h, w0), P(u0, h, w0)], tone, (0, 0, 1))
        sh.face([P(u0, 0, w1), P(u1, 0, w1), P(u1, h, w1), P(u0, h, w1)], tone, (0, 0, -1))
    else:
        sh.face([P(u0, 0, w0), P(u0, 0, w1), P(u0, h, w1), P(u0, h, w0)], tone, (-1, 0, 0))
        sh.face([P(u1, 0, w0), P(u1, 0, w1), P(u1, h, w1), P(u1, h, w0)], tone, (1, 0, 0))
    sh.face([P(u0, 0, w0), P(u1, 0, w0), P(u1, 0, w1), P(u0, 0, w1)], scale(FLOOR, 0.7), (0, 1, 0))
    sh.face([P(u0, h, w0), P(u1, h, w0), P(u1, h, w1), P(u0, h, w1)], tone, (0, -1, 0))


def drum(sh, u, w, y=0.0, tone=OLIVE):
    c = P(u, y, w)
    sh.tube(c, c + Vector((0, 0.88, 0)), 0.29, 0.29, sh.jitter(tone, 0.08), sides=14)
    for up in (0.02, 0.3, 0.58, 0.85):
        sh.tube(c + Vector((0, up, 0)), c + Vector((0, up + 0.03, 0)), 0.303, 0.303, scale(tone, 0.8), sides=14)
    sh.face([c + Vector((math.cos(t) * 0.29, 0.875, math.sin(t) * 0.29)) for t in (2 * math.pi * n / 14 for n in range(14))], scale(tone, 1.1), (0, 1, 0))


def crate(sh, u, w, y, half, high, tone=WOOD):
    cube(sh, u - half, u + half, y, y + high, w - half, w + half, tone, skip=("bottom",), vary=0.08)
    # (battens: none shares a plane with the crate, the floor or one another)
    e, n = 0.025, 0.004
    for a in (-half + n, half - 0.09 - n):
        for lo, hi, w_in, u_in in ((-half - e, -half, "back", "right"), (half, half + e, "front", "left")):
            cube(sh, u + a, u + a + 0.09, y + n, y + high - n, w + lo, w + hi, scale(tone, 0.72), skip=("bottom", "top", w_in))
            cube(sh, u + lo, u + hi, y + n, y + high - n, w + a, w + a + 0.09, scale(tone, 0.72), skip=("bottom", "top", u_in))
    for yy in (y + 2 * n, y + high - 0.1 - n):
        for lo, hi, w_in in ((-half - e - n, -half, "back"), (half, half + e + n, "front")):
            cube(sh, u - half + 2 * n, u + half - 2 * n, yy, yy + 0.1 - n, w + lo, w + hi, scale(tone, 0.8), skip=(w_in, "bottom"))



def bench(sh, u, w, half_w, face):
    """A workbench along a wall, with a vice, tins, and tools hung on a board over it."""
    d = 0.4
    cube(sh, u - d, u + d, 0.86, 0.93, w - half_w, w + half_w, WOOD, vary=0.05)
    for a in (-half_w + 0.1, 0, half_w - 0.1):
        for b in (-d + 0.06, d - 0.06):
            cube(sh, u + b - 0.04, u + b + 0.04, 0, 0.86, w + a - 0.04, w + a + 0.04, STEEL, skip=("bottom", "top"))
    cube(sh, u - d + 0.05, u + d - 0.05, 0.25, 0.29, w - half_w + 0.1, w + half_w - 0.1, scale(WOOD, 0.8))
    wall = u - face * (d - 0.02)
    lo, hi = sorted((wall, wall + face * 0.04))
    cube(sh, lo, hi, 1.25, 2.2, w - half_w + 0.2, w + half_w - 0.2, hexc(0x6C5B45))
    for n in range(int(half_w * 5)):
        z = w - half_w + 0.45 + n * 0.38
        if z > w + half_w - 0.35:
            break
        a, b = sorted((wall + face * 0.045, wall + face * 0.075))
        long = sh.rng.uniform(0.25, 0.55)
        cube(sh, a, b, 2.05 - long, 2.05, z - 0.025, z + 0.025, STEEL)
        cube(sh, a - (0.004 if face < 0 else 0), b + (0.004 if face > 0 else 0), 2.0, 2.09, z - 0.08, z + 0.08, sh.jitter(STEEL, 0.2))
    for n in range(5):
        z = w - half_w + 0.4 + sh.rng.uniform(0, 1) * (2 * half_w - 0.8)
        c = P(u + face * sh.rng.uniform(-0.2, 0.15), 0.93, z)
        tone = hexc(sh.rng.choice((0x9C2F1F, 0x35566B, 0xC09A2A, 0x3D6A48)))
        sh.tube(c, c + Vector((0, 0.17, 0)), 0.06, 0.06, tone, sides=9)
        sh.face([c + Vector((math.cos(t) * 0.06, 0.17, math.sin(t) * 0.06)) for t in (2 * math.pi * k / 9 for k in range(9))], scale(tone, 0.8), (0, 1, 0))
    cube(sh, u - 0.12, u + 0.12, 0.93, 1.13, w + half_w - 0.6, w + half_w - 0.3, hexc(0x35566B))


TONES = {"cool": hexc(0xE8F0EA), "warm": hexc(0xFFD9A0), "red": hexc(0xFF5A3C), "blue": hexc(0x7FA6FF), "green": hexc(0x8FE0A0), "gold": hexc(0xFFD27A)}


def fittings(sh, room):
    """The lamps of a room: a caged tube, a caged bulb, or a tin shade on its flex."""
    top = PLAN["rooms"][room][4]
    for at, u, w, y, power, tone, kind in PLAN["lamps"]:
        if at != room or kind == "glow":
            continue
        glow = mix(TONES[tone], (1, 1, 1), 0.35)
        if kind == "tube":
            cube(sh, u - 0.09, u + 0.09, y, y + 0.1, w - 0.65, w + 0.65, STEEL)
            sh.box((-(u + 0.05), y - 0.06, w - 0.6), (-(u - 0.05), y, w + 0.6), glow, tag="lamp", skip=("+y",))
        elif kind == "bulb":
            c = P(u, y, w)
            sh.tube(c + Vector((0, -0.09, 0)), c + Vector((0, 0.02, 0)), 0.05, 0.07, glow, sides=8, tag="lamp")
            sh.face([c + Vector((math.cos(t) * 0.05, -0.09, math.sin(t) * 0.05)) for t in (2 * math.pi * n / 8 for n in range(8))], glow, (0, -1, 0), tag="lamp")
            sh.tube(c + Vector((0, 0.02, 0)), c + Vector((0, 0.09, 0)), 0.09, 0.09, STEEL, sides=8)
            for n in range(4):
                t = math.pi * n / 2 + 0.4
                out = Vector((math.cos(t) * 0.085, 0, math.sin(t) * 0.085))
                sh.beam(c + out + Vector((0, 0.02, 0)), c + out * 0.8 + Vector((0, -0.13, 0)), (0.008, 0.008), BLACK, ends=False)
        else:
            c = P(u, y, w)
            sh.tube(c + Vector((0, 0.02, 0)), c + Vector((0, 0.17, 0)), 0.24, 0.06, OLIVE, sides=14)
            sh.tube(c + Vector((0, 0.17, 0)), P(u, top, w), 0.008, 0.008, BLACK, sides=4)
            sh.face([c + Vector((math.cos(t) * 0.2, 0.04, math.sin(t) * 0.2)) for t in (2 * math.pi * n / 12 for n in range(12))], glow, (0, -1, 0), tag="lamp")


def hall_inside():
    sh = Shape("inside_hall", SEED + 3)
    R, D = PLAN["rooms"], PLAN["doorways"]
    # (the near wall is the folding door's: its whole width is the opening)
    shell(sh, "hall", R["hall"], [[-5.35, 5.35, 0, 0.7, 4.65], D["hall-tunnel"]])
    jambs(sh, D["hall-tunnel"])
    # Guide lines on the floor, and the bays' numbers' place left blank
    for u in (-2.6, 2.6):
        cube(sh, u - 0.06, u + 0.06, 0.0, 0.012, 1.2, 16.4, YELLOW, skip=("bottom",))
    for u, w, y in ((-4.9, 13.6, 0), (-4.2, 13.6, 0), (-4.9, 14.3, 0), (-4.2, 14.3, 0), (-4.9, 15.4, 0), (-4.2, 15.2, 0), (-4.55, 13.95, 0.89)):
        drum(sh, u, w, y, OLIVE if (u + w) % 1 < 0.5 else hexc(0x35566B))
    for u, w, y, half, high in ((4.4, 13.2, 0, 0.6, 1.0), (4.3, 14.7, 0, 0.7, 1.15), (4.4, 13.3, 1.0, 0.45, 0.7), (4.5, 15.9, 0, 0.45, 0.8)):
        crate(sh, u, w, y, half, high)
    # The tug that pulls the helicopter in
    cube(sh, 3.2, 4.6, 0.35, 0.85, 4.8, 7.6, hexc(0xC99400), vary=0.03)
    cube(sh, 3.3, 4.5, 0.85, 1.3, 6.6, 7.5, hexc(0xC99400), vary=0.03)
    cube(sh, 3.55, 4.25, 0.85, 0.98, 5.5, 6.1, BLACK)
    cube(sh, 3.55, 4.25, 0.98, 1.45, 6.0, 6.12, BLACK)
    for u in (3.25, 4.55):
        for w in (5.3, 7.0):
            sh.tube(P(u - 0.11, 0.32, w), P(u + 0.11, 0.32, w), 0.32, 0.32, BLACK, sides=12)
            for s in (-0.112, 0.112):
                sh.face([P(u + s, 0.32 + math.cos(t) * 0.32, w + math.sin(t) * 0.32) for t in (2 * math.pi * n / 12 for n in range(12))], hexc(0x2A2C2E), (-s, 0, 0))
    bench(sh, -4.98, 7.0, 2.2, 1)
    cube(sh, -5.35, 5.35, -0.05, 0.0, 0.0, 0.7, CONCRETE, skip=("bottom",))
    # The folding door from behind, shut: its twelve leaves with their lower panes
    for k in range(12):
        a = -5.35 + 10.7 * k / 12
        cube(sh, a + 0.012, a + 10.7 / 12 - 0.012, 0.03, 4.65, 0.02, 0.09, scale(RUST, 1.05), vary=0.03)
        cube(sh, a, a + 0.03, 0.03, 4.65, 0.09, 0.13, RUST_DARK, skip=("front",))
        for y0, y1 in ((1.45, 2.05), (2.12, 2.72), (2.79, 3.39)):
            cube(sh, a + 0.12, a + 0.79, y0, y1, 0.09, 0.106, scale(PANE_BLUE, 0.4), skip=("front",))
    helicopter(sh, 0.0, 9.1)
    # Pipes and a cable tray along the ceiling
    for u, r, tone in ((-4.9, 0.09, hexc(0x8C2F22)), (-4.6, 0.06, STEEL), (4.8, 0.14, hexc(0x9DA3A2))):
        sh.tube(P(u, 4.7, 0.9), P(u, 4.7, 16.9), r, r, tone, sides=8)
    fittings(sh, "hall")
    return sh


def tunnel_inside():
    sh = Shape("inside_tunnel", SEED + 4)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "tunnel", R["tunnel"], [D[k] for k in D if "tunnel" in k], vaulted=True, low=scale(CONCRETE, 0.72), high=scale(CONCRETE, 0.86))
    jambs(sh, D["guard-tunnel"])
    jambs(sh, D["tunnel-vault"])
    for u, y, r, tone in ((-1.35, 2.6, 0.06, hexc(0x8C2F22)), (1.35, 2.62, 0.05, STEEL), (1.35, 2.48, 0.04, hexc(0x35566B))):
        sh.tube(P(u, y, 17.5), P(u, y, 46.9), r, r, tone, sides=7)
    # Rails down the middle for the trolleys that dug it
    for u in (-0.38, 0.38):
        cube(sh, u - 0.03, u + 0.03, 0, 0.035, 17.5, 46.9, scale(RUST, 1.2), skip=("bottom",))
    fittings(sh, "tunnel")
    # What the tunnel is supplied with: cable trays, valves, a telephone, and a yellow line to follow
    for u, w in ((-1.5, 28.4), (1.5, 31.0), (1.5, 42.0)):
        lo, hi = sorted((u, u * 0.86))
        cube(sh, lo, hi, 1.1, 1.65, w - 0.22, w + 0.22, hexc(0x5E6B62), skip=("bottom",))
        cube(sh, min(u * 0.86, u * 0.85), max(u * 0.86, u * 0.85), 1.45, 1.52, w - 0.12, w - 0.05, hexc(0xD93A22))
    for u in (-1.22, 1.16):
        cube(sh, u, u + 0.06, 0.0, 0.008, 17.5, 46.9, YELLOW, skip=("bottom",))
    for w in (40.2, 41.4):
        crate(sh, 1.2, w, 0, 0.32, 0.5, OLIVE)
    return sh


def command_inside():
    sh = Shape("inside_command", SEED + 5)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "command", R["command"], [D["tunnel-command"]])
    jambs(sh, D["tunnel-command"])
    # The map table: land in relief, and the tour drawn over it
    cube(sh, -7.2, -4.0, 0.78, 0.86, 23.2, 25.2, WOOD)
    for u in (-7.0, -4.2):
        for w in (23.4, 25.0):
            cube(sh, u - 0.05, u + 0.05, 0, 0.78, w - 0.05, w + 0.05, scale(WOOD, 0.7), skip=("bottom",))
    n, m = 20, 12
    hgt = lambda i, j: 0.87 + 0.2 * max(0, sh.noise((i * 0.9, 7.0, j * 0.9), 3.2) - 0.35) + 0.05 * sh.noise((i, 3.0, j), 1.0)
    pt = lambda i, j: P(-7.1 + 3.0 * i / n, hgt(i, j) if 0 < i < n and 0 < j < m else 0.865, 23.3 + 1.8 * j / m)
    for i in range(n):
        for j in range(m):
            q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]
            y = sum(p.y for p in q) / 4
            tone = mix(hexc(0x5C7048), hexc(0xB9B6A8), min(1, max(0, (y - 0.89) / 0.09)))
            sh.face(q[:3], sh.jitter(tone, 0.06), (0, 1, 0))
            sh.face([q[0], q[2], q[3]], sh.jitter(tone, 0.06), (0, 1, 0))
    loop = [(4, 7), (5, 4), (7, 2), (10, 3), (12, 2), (14, 4), (13, 6), (11, 8), (12, 10), (9, 9), (7, 7), (4, 7)]
    line = loop + [(14, 4), (16, 3), (18, 5), (17, 8)]
    for a, b in zip(line, line[1:]):
        if (a, b) == ((4, 7), (14, 4)):
            continue
        sh.beam(pt(*a) + Vector((0, 0.02, 0)), pt(*b) + Vector((0, 0.02, 0)), (0.022, 0.014), hexc(0xB01E1E))
    at = pt(17, 8)
    sh.tube(at, at + Vector((0, 0.22, 0)), 0.006, 0.006, STEEL, sides=5)
    sh.face([at + Vector((0, 0.22, 0)), at + Vector((0, 0.14, 0)), at + Vector((-0.12, 0.18, 0))], YELLOW, (0, 0, -1))
    sh.face([at + Vector((0, 0.22, 0)), at + Vector((0, 0.14, 0)), at + Vector((-0.12, 0.18, 0))], YELLOW, (0, 0, 1))
    # Radios along the wall: cases, dials, lamps that still glow
    for k in range(4):
        w = 21.8 + k * 1.45
        cube(sh, -9.0, -8.25, 0, 0.8, w - 0.68, w + 0.68, scale(OLIVE, 0.8), skip=("bottom", "left"))
        cube(sh, -9.0, -8.4, 0.8, 2.1, w - 0.68, w + 0.68, OLIVE, skip=("bottom", "left"), vary=0.03)
        for row in range(3):
            for col in range(3):
                y, z = 1.05 + row * 0.38, w - 0.42 + col * 0.42
                c = P(-8.385, y, z)
                if (row + col + k) % 3 == 0:
                    ring = [c + Vector((0, math.cos(t) * 0.13, math.sin(t) * 0.13)) for t in (2 * math.pi * q / 14 for q in range(14))]
                    sh.face(ring, hexc(0xD6CFA8), (-1, 0, 0), tag="lamp" if (k + row) % 2 else "body")
                    sh.beam(c + Vector((-0.012, 0, 0)), c + Vector((-0.012, 0.09, 0.05)), (0.012, 0.012), BLACK)
                elif (row + col + k) % 3 == 1:
                    for p in range(4):
                        cube(sh, -8.4, -8.37, y - 0.1 + 0.06 * p, y - 0.07 + 0.06 * p, z - 0.12, z + 0.12, BLACK, skip=("left",))
                else:
                    for p, tone in enumerate((0xD93A22, 0xE8B021, 0x4FA35A)):
                        cube(sh, -8.4, -8.37, y - 0.02, y + 0.03, z - 0.12 + p * 0.1, z - 0.07 + p * 0.1, hexc(tone), skip=("left",))
    for k in range(6):
        u = -7.8 + 0.8 * k
        cube(sh, u, u + 0.76, 0.05, 2.0, 27.45, 28.0, sh.jitter(hexc(0x6E7F86), 0.05), skip=("bottom", "back"))
        cube(sh, u + 0.6, u + 0.65, 1.0, 1.15, 27.43, 27.45, BLACK, skip=("back",))
    # Two swivel chairs
    for u, w in ((-7.7, 22.4), (-7.6, 25.6)):
        sh.tube(P(u, 0.02, w), P(u, 0.45, w), 0.04, 0.04, STEEL, sides=6)
        cube(sh, u - 0.23, u + 0.23, 0.45, 0.52, w - 0.23, w + 0.23, hexc(0x4A3328))
        cube(sh, u + 0.19, u + 0.24, 0.6, 1.0, w - 0.2, w + 0.2, hexc(0x4A3328))
        for t in (0, 1.57):
            d = Vector((math.cos(t) * 0.28, 0, math.sin(t) * 0.28))
            sh.beam(P(u, 0.05, w) - d, P(u, 0.05, w) + d, (0.05, 0.04), STEEL)
    fittings(sh, sh.name[7:])
    return sh


def bunks_inside():
    sh = Shape("inside_bunks", SEED + 6)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "bunks", R["bunks"], [D["tunnel-bunks"]], low=hexc(0x8B8468))
    jambs(sh, D["tunnel-bunks"])
    for w in (33.2, 36.0, 38.8):
        for y in (0.45, 1.5):
            for side in (-0.55, 0.55):
                cube(sh, -9.0, -7.35, y - 0.08, y, w + side - 0.48, w + side + 0.48, scale(WOOD, 0.8), skip=("left",))
                cube(sh, -8.98, -7.4, y, y + 0.12, w + side - 0.45, w + side + 0.45, hexc(0xB9B3A0), skip=("bottom",))
                cube(sh, -8.5, -7.38, y + 0.12, y + 0.17, w + side - 0.46, w + side + 0.46, sh.jitter(hexc(0x6D5A4C), 0.08), skip=("bottom",))
                cube(sh, -7.95, -7.8, y + 0.17, y + 0.174, w + side - 0.46, w + side + 0.46, hexc(0xA02A22), skip=("bottom",))
                cube(sh, -8.94, -8.55, y + 0.12, y + 0.22, w + side - 0.32, w + side + 0.32, hexc(0xCFCABC), skip=("bottom",))
        for u in (-8.96, -7.4):
            for side in (-1.05, 0, 1.05):
                cube(sh, max(u - 0.04, -8.99), u + 0.04, 0, 1.95, w + side - 0.04, w + side + 0.04, WOOD, skip=("bottom",))
    # Coats and helmets on hooks by the door
    for k in range(5):
        w = 37.2 + k * 0.6
        c = P(-2.08, 1.75, w)
        sh.beam(c, c + Vector((0.1, 0.03, 0)), (0.03, 0.03), STEEL)
        if k % 2:
            ball(sh, c + Vector((0.16, -0.02, 0)), 0.15, OLIVE, rows=5, sides=9, squash=(1, 0.8, 1.15))
        else:
            cube(sh, -2.24, -2.06, 0.75, 1.72, w - 0.2, w + 0.2, scale(OLIVE, 0.75), vary=0.05)
    fittings(sh, sh.name[7:])
    return sh


def workshop_inside():
    sh = Shape("inside_workshop", SEED + 7)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "workshop", R["workshop"], [D["tunnel-workshop"]], low=hexc(0x6B7F8C))
    jambs(sh, D["tunnel-workshop"])
    bench(sh, 8.55, 25.0, 3.6, -1)
    # An old single on its stand: spoked wheels, round tank, sprung saddle
    U, W = 5.4, 25.4
    TANK, IRON = hexc(0x6A1518), hexc(0x33363A)
    for w in (W - 0.68, W + 0.68):
        c = P(U, 0.33, w)
        for n in range(18):
            a, b = 2 * math.pi * n / 18, 2 * math.pi * (n + 1) / 18
            at = lambda t, r: c + Vector((0, math.cos(t) * r, math.sin(t) * r))
            sh.beam(at(a, 0.3), at(b, 0.3), (0.075, 0.07), BLACK, ends=False)
            if n % 2:
                sh.beam(c, at(a, 0.28), (0.007, 0.007), hexc(0x9DA3A6), ends=False)
        sh.tube(c + Vector((-0.07, 0, 0)), c + Vector((0.07, 0, 0)), 0.06, 0.06, STEEL, sides=8)
    ball(sh, P(U, 0.83, W - 0.16), 0.2, TANK, rows=7, sides=12, squash=(0.72, 0.72, 1.5))
    ball(sh, P(U, 0.84, W + 0.27), 0.17, hexc(0x3B2A20), rows=5, sides=10, squash=(0.9, 0.34, 1.15))
    for u in (-0.05, 0.05):
        sh.beam(P(U + u, 0.72, W - 0.45), P(U + u, 0.6, W + 0.5), (0.03, 0.03), IRON)
        sh.beam(P(U + u, 0.98, W - 0.46), P(U + u * 1.6, 0.33, W - 0.68), (0.035, 0.035), IRON)
        sh.beam(P(U + u, 0.6, W + 0.4), P(U + u * 1.6, 0.33, W + 0.68), (0.03, 0.03), IRON)
        sh.beam(P(U + u, 0.7, W - 0.42), P(U + u, 0.26, W - 0.22), (0.03, 0.03), IRON)
    cube(sh, U - 0.12, U + 0.12, 0.22, 0.42, W - 0.22, W + 0.22, STEEL)
    for k in range(5):
        cube(sh, U - 0.11, U + 0.11, 0.44 + k * 0.045, 0.465 + k * 0.045, W - 0.18, W + 0.04, hexc(0x7C8286))
    sh.tube(P(U - 0.36, 1.02, W - 0.38), P(U + 0.36, 1.02, W - 0.38), 0.016, 0.016, STEEL, sides=6)
    for u in (-0.36, 0.26):
        sh.tube(P(U + u, 1.02, W - 0.38), P(U + u + 0.1, 1.02, W - 0.38), 0.022, 0.022, BLACK, sides=6)
    sh.tube(P(U, 0.86, W - 0.52), P(U, 0.86, W - 0.66), 0.06, 0.1, IRON, sides=12)
    sh.face([P(U, 0.86, W - 0.662) + Vector((math.cos(t) * 0.095, math.sin(t) * 0.095, 0)) for t in (2 * math.pi * n / 12 for n in range(12))], hexc(0xD8D4C0), (0, 0, -1))
    sh.tube(P(U + 0.13, 0.36, W - 0.2), P(U + 0.15, 0.3, W + 0.8), 0.03, 0.04, hexc(0x8D9296), sides=8)
    cube(sh, U - 0.45, U + 0.45, 0.0, 0.09, W + 0.3, W + 0.36, IRON, skip=("bottom",))
    # Tyres in a stack, and one more crate
    for k in range(4):
        c = P(3.1, 0.07 + k * 0.13, 28.8)
        for n in range(16):
            a, b = 2 * math.pi * n / 16, 2 * math.pi * (n + 1) / 16
            sh.beam(c + Vector((math.cos(a) * 0.27, 0, math.sin(a) * 0.27)), c + Vector((math.cos(b) * 0.27, 0, math.sin(b) * 0.27)), (0.12, 0.12), BLACK, ends=False)
    crate(sh, 3.0, 21.0, 0, 0.5, 0.8)
    fittings(sh, sh.name[7:])
    return sh


def kitchen_inside():
    sh = Shape("inside_kitchen", SEED + 8)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "kitchen", R["kitchen"], [D["tunnel-kitchen"]], low=hexc(0x9A8A66))
    jambs(sh, D["tunnel-kitchen"])
    cube(sh, 7.95, 9.0, 0, 0.88, 34.4, 37.6, hexc(0x3A3D40), skip=("bottom", "right"), vary=0.02)
    for w in (34.9, 35.9, 36.9):
        cube(sh, 7.92, 7.95, 0.15, 0.7, w - 0.4, w + 0.4, scale(STEEL, 0.8), skip=("right",))
        cube(sh, 7.88, 7.92, 0.6, 0.64, w - 0.3, w + 0.3, hexc(0xA9AEB0))
        c = P(8.45, 0.88, w)
        sh.tube(c, c + Vector((0, 0.26, 0)), 0.22, 0.22, hexc(0x8D9296), sides=12)
        sh.face([c + Vector((math.cos(t) * 0.22, 0.26, math.sin(t) * 0.22)) for t in (2 * math.pi * n / 12 for n in range(12))], hexc(0x6E7376), (0, 1, 0))
    # The long table, laid for the group: a pot in the middle, bread, plates, mugs
    cube(sh, 4.6, 5.8, 0.72, 0.78, 36.0, 39.2, WOOD, vary=0.03)
    for u in (4.75, 5.65):
        for w in (36.2, 39.0):
            cube(sh, u - 0.045, u + 0.045, 0, 0.72, w - 0.045, w + 0.045, scale(WOOD, 0.7), skip=("bottom",))
    for u in (4.2, 6.2):
        cube(sh, u - 0.16, u + 0.16, 0.42, 0.47, 36.1, 39.1, scale(WOOD, 0.9))
        for w in (36.4, 38.8):
            cube(sh, u - 0.13, u + 0.13, 0, 0.42, w - 0.03, w + 0.03, scale(WOOD, 0.7), skip=("bottom",))
    c = P(5.2, 0.78, 37.6)
    sh.tube(c + Vector((0, 0.1, 0)), c + Vector((0, 0.26, 0)), 0.13, 0.17, hexc(0x9C2F1F), sides=14)
    sh.tube(c, c + Vector((0, 0.1, 0)), 0.12, 0.09, BLACK, sides=10)
    sh.face([c + Vector((math.cos(t) * 0.16, 0.235, math.sin(t) * 0.16)) for t in (2 * math.pi * n / 14 for n in range(14))], hexc(0xE3C364), (0, 1, 0))
    for k in range(5):
        w = 36.4 + k * 0.6
        for u in (4.8, 5.6):
            c = P(u, 0.782, w)
            sh.tube(c, c + Vector((0, 0.016, 0)), 0.09, 0.115, hexc(0xD5D1C6), sides=12)
            sh.face([c + Vector((math.cos(t) * 0.115, 0.015, math.sin(t) * 0.115)) for t in (2 * math.pi * n / 12 for n in range(12))], hexc(0xDAD6CC), (0, 1, 0))
            m = P(u + (0.14 if u < 5 else -0.14), 0.78, w + 0.17)
            sh.tube(m, m + Vector((0, 0.1, 0)), 0.04, 0.04, hexc(0x35566B), sides=9)
    for w in (36.9, 38.3):
        ball(sh, P(5.2, 0.84, w), 0.13, hexc(0x9A6630), rows=5, sides=10, squash=(1.0, 0.6, 1.5))
    # Shelves of tins over the stove
    for y in (1.6, 2.05):
        cube(sh, 8.65, 9.0, y, y + 0.04, 34.4, 38.6, WOOD, skip=("right",))
        for n in range(11):
            c = P(8.82, y + 0.04, 34.6 + n * 0.36)
            tone = hexc((0x9C2F1F, 0x35566B, 0xC09A2A, 0x3D6A48)[(n * 7 + int(y * 10)) % 4])
            sh.tube(c, c + Vector((0, 0.2, 0)), 0.085, 0.085, tone, sides=9)
    fittings(sh, sh.name[7:])
    return sh


def vault_inside():
    sh = Shape("inside_vault", SEED + 9)
    R, D = PLAN["rooms"], PLAN["doorways"]
    shell(sh, "vault", R["vault"], [D["tunnel-vault"]], low=scale(CONCRETE, 0.8), high=scale(CONCRETE, 0.95))
    RIND, GOLD = hexc(0xB5802F), hexc(0xE2A81C)
    for side in (-1, 1):
        u = 3.7 * side
        for y in (0.3, 0.95, 1.6, 2.25):
            cube(sh, u - 0.42, u + 0.42, y - 0.05, y, 48.5, 55.5, WOOD, vary=0.03)
            for k in range(9):
                w = 48.95 + k * 0.76
                c = P(u, y, w)
                tone, r = sh.jitter(RIND, 0.12, 0.05), sh.rng.uniform(0.29, 0.33)
                high = sh.rng.uniform(0.13, 0.17)
                sh.tube(c, c + Vector((0, high, 0)), r, r, tone, sides=14)
                sh.face([c + Vector((math.cos(t) * r, high, math.sin(t) * r)) for t in (2 * math.pi * n / 14 for n in range(14))], scale(tone, 1.12), (0, 1, 0))
        for w in (48.5, 50.85, 53.2, 55.5):
            for a in (-0.42, 0.42):
                cube(sh, u + a - 0.04, u + a + 0.04, 0, 2.7, w - 0.05, w + 0.05, scale(WOOD, 0.7), skip=("bottom",))
    # The golden helmet on its plinth
    cube(sh, -0.5, 0.5, 0, 0.16, 53.1, 54.1, scale(GRANITE, 0.8), skip=("bottom",))
    cube(sh, -0.34, 0.34, 0.16, 1.05, 53.26, 53.94, GRANITE, skip=("bottom",), vary=0.03)
    cube(sh, -0.4, 0.4, 1.05, 1.12, 53.2, 54.0, scale(GRANITE, 1.1))
    c = P(0, 1.3, 53.6)
    ball(sh, c, 0.17, GOLD, rows=10, sides=18, squash=(0.88, 1.0, 1.08), vary=0.02)
    f = [c + Vector((math.sin(t) * 0.155, y, -math.cos(t) * 0.19)) for y, ts in ((-0.03, (-0.95, -0.5, 0, 0.5, 0.95)), (0.075, (0.95, 0.5, 0, -0.5, -0.95))) for t in ts]
    sh.face(f, BLACK, (0, 0, -1))
    cube(sh, -0.09, 0.09, 1.12, 1.22, 53.36, 53.72, GOLD, skip=("bottom",))
    fittings(sh, sh.name[7:])
    return sh


def wheel(sh, c, r=0.27, tone=hexc(0xB02A1C)):
    """A hand wheel of three spokes on a stub, in the plane across the front."""
    ring = lambda t: c + Vector((math.cos(t) * r, math.sin(t) * r, -0.12))
    for n in range(16):
        sh.beam(ring(2 * math.pi * n / 16), ring(2 * math.pi * (n + 1) / 16), (0.035, 0.035), tone, ends=False)
    for n in range(3):
        sh.beam(c + Vector((0, 0, -0.12)), ring(0.5 + 2 * math.pi * n / 3), (0.028, 0.028), tone)
    sh.tube(c, c + Vector((0, 0, -0.15)), 0.045, 0.045, STEEL, sides=8)


def blast(name, wide, high, thick, tone, stripes):
    """An armoured door on its hinge at x = 0, closed along +x, its face to -z: ribs, bolts, dogs and a wheel."""
    sh = Shape(name, SEED + 20 + len(name))
    b = lambda x0, x1, y0, y1, z0, z1, c, **k: sh.box((x0, y0, z0), (x1, y1, z1), c, **k)
    b(0.0, wide, 0.03, high, 0, thick, tone, vary=0.03)
    for z0, z1 in ((-0.05, 0.0), (thick, thick + 0.05)):
        for y in (0.12, high * 0.5 - 0.08, high - 0.28):
            b(0.08, wide - 0.08, y, y + 0.16, z0, z1, scale(tone, 0.8), skip=("+z",) if z0 < 0 else ("-z",))
        for x in (0.08, wide - 0.22):
            b(x + 0.004, x + 0.136, 0.125, high - 0.125, z0 * 0.9, thick + (z1 - thick) * 0.9 if z1 > thick else z1, scale(tone, 0.72), skip=("+z",) if z0 < 0 else ("-z",))
    for y in (0.2, high * 0.5, high - 0.2):
        for k in range(9):
            c = Vector((0.2 + (wide - 0.4) * k / 8, y, -0.05))
            sh.tube(c, c + Vector((0, 0, -0.025)), 0.026, 0.02, scale(tone, 1.25), sides=6)
    for y in (high * 0.3, high * 0.7):
        sh.tube((-0.03, y - 0.16, thick / 2), (-0.03, y + 0.16, thick / 2), 0.07, 0.07, STEEL, sides=10)
        b(wide - 0.34, wide + 0.04, y - 0.05, y + 0.05, -0.11, -0.05, STEEL)
    wheel(sh, Vector((wide * 0.55, high * 0.5 + 0.02, -0.05)), 0.27 if wide < 2.12 else 0.33)
    if stripes:
        n = 12
        for k in range(n):
            x0, x1 = 0.08 + (wide - 0.16) * k / n, 0.08 + (wide - 0.16) * (k + 1) / n
            sh.face([(x0, 0.3, -0.006), (x1, 0.3, -0.006), (x1 + 0.0, 0.52, -0.006), (x0 + 0.0, 0.52, -0.006)], YELLOW if k % 2 else BLACK, (0, 0, -1))
    return sh


def woodpile():
    """The hidden door in the chalet: a steel leaf hung with split logs, hinged at x = 0, its logs to -z."""
    sh = Shape("woodpile", SEED + 40)
    sh.box((0.0, 0.0, 0.04), (1.8, 2.35, 0.12), STEEL, vary=0.03)
    for x in (0.0, 1.74):
        sh.box((x, 0.0, -0.34), (x + 0.06, 2.35, 0.04), scale(WOOD, 0.6))
    for y in (0.0, 2.29):
        sh.box((0.06, y, -0.34), (1.74, y + 0.06, 0.04), scale(WOOD, 0.6))
    y, row = 0.13, 0
    while y < 2.22:
        x = 0.14 + (0.075 if row % 2 else 0)
        while x < 1.68:
            r = sh.rng.uniform(0.066, 0.08)
            back = sh.rng.uniform(-0.33, -0.27)
            turn = sh.rng.uniform(0, 6.28)
            tone = sh.jitter(hexc(sh.rng.choice((0xB08A58, 0x9C7848, 0xC09C68))), 0.12, 0.03)
            ring = [Vector((x + math.cos(turn + t) * r, y + math.sin(turn + t) * r, back)) for t in (0, 1.1, 2.2, 3.1, 4.2, 5.2)]
            sh.face(ring, tone, (0, 0, -1))
            for a, b in zip(ring, ring[1:] + ring[:1]):
                sh.face([a, b, b + Vector((0, 0, 0.3)), a + Vector((0, 0, 0.3))], scale(hexc(0x5A4632), sh.rng.uniform(0.7, 1)), (a + b) / 2 - Vector((x, y, back)))
            x += 0.152
        y += 0.137
        row += 1
    return sh


def lift(sh, by):
    sh.verts = [v + Vector((0, by, 0)) for v in sh.verts]
    return sh


def house_inside():
    """The chalet from within: a bare block shell, boards and a bulb behind each painted window, and a wood pile."""
    sh = Shape("inside_house", SEED + 11)
    R, O = PLAN["rooms"], PLAN["openings"]
    BLOCK = hexc(0x8E8C84)
    shell(sh, "house", R["house"], [O["house-stair"], O["house-out"]], floor=scale(CONCRETE, 0.7), low=BLOCK, high=BLOCK)
    u0, u1, w0, w1, h = R["house"]
    # Rafters, and the back of the front wall: studs, the painted panes' boards, a lamp box to each
    for w in range(41, 48):
        cube(sh, u0, u1, h - 0.24, h, w - 0.06, w + 0.06, scale(WOOD, 0.62), skip=("top", "left", "right"))
    for w in (40.6, 41.7, 43.1, 44.9, 46.3, 47.4):
        cube(sh, u0, u0 + 0.12, 0, h - 0.24, w - 0.05, w + 0.05, scale(WOOD, 0.7), skip=("left", "top", "bottom"))
    for w in (42.4, 45.7):
        cube(sh, u0 + 0.02, u0 + 0.08, 2.15, 3.35, w - 0.5, w + 0.5, hexc(0xC2A878), skip=("left",), vary=0.05)
        for a, b, c, d in ((2.1, 2.15, -0.55, 0.55), (3.35, 3.4, -0.55, 0.55), (2.1, 3.4, -0.55, -0.5), (2.1, 3.4, 0.5, 0.55)):
            cube(sh, u0, u0 + 0.5, a, b, w + c, w + d, scale(WOOD, 0.8), skip=("left",))
        # (who is seen at the window at night: a board cut to the shape of a head and shoulders, on a stick)
        c = P(u0 + 0.62, 2.62, w + 0.08)
        ring = [c + Vector((0, 0.3 + math.sin(t) * 0.15, math.cos(t) * 0.12)) for t in (2 * math.pi * n / 12 for n in range(12))]
        body = [c + Vector((0, y, z)) for y, z in ((-0.3, -0.27), (0.05, -0.27), (0.16, -0.1), (0.16, 0.1), (0.05, 0.27), (-0.3, 0.27))]
        for f in (ring, body):
            for out in ((1, 0, 0), (-1, 0, 0)):
                sh.face([p + Vector(out) * 0.008 for p in f], BLACK if out[0] > 0 else WOOD, out)
        sh.beam(P(u0 + 0.62, -0.01, w + 0.08), P(u0 + 0.62, 2.4, w + 0.08), (0.04, 0.04), scale(WOOD, 0.8))
    # The clock that lights the windows, and its cables
    cube(sh, u0, u0 + 0.16, 1.2, 1.75, 41.95, 42.35, hexc(0x5E6B62), skip=("left",))
    c = P(u0 + 0.165, 1.55, 42.15)
    sh.face([c + Vector((0, math.cos(t) * 0.1, math.sin(t) * 0.1)) for t in (2 * math.pi * n / 14 for n in range(14))], hexc(0xD8D4C0), (-1, 0, 0))
    for w in (42.4, 45.7):
        sh.beam(P(u0 + 0.06, 1.75, 42.2), P(u0 + 0.06, 2.12, w), (0.02, 0.02), BLACK)
    # What a barn would hold: hay bales, a sledge of boards, tins of paint for the windows
    for u, w, y in ((-26.0, 47.3, 0), (-26.1, 46.4, 0), (-26.0, 47.1, 0.5)):
        cube(sh, u - 0.55, u + 0.55, y, y + 0.5, w - 0.4, w + 0.4, hexc(0xB79A52), skip=("bottom",), vary=0.12)
        for a in (-0.25, 0.25):
            cube(sh, u + a - 0.012, u + a + 0.012, y, y + 0.508, w - 0.408, w + 0.408, scale(WOOD, 0.5), skip=("bottom",))
    cube(sh, -30.1, -27.1, 0.8, 0.86, 40.05, 40.9, WOOD, vary=0.04)
    for u in (-30.0, -28.6, -27.2):
        cube(sh, u - 0.04, u + 0.04, 0, 0.8, 40.1, 40.85, scale(WOOD, 0.7), skip=("bottom",))
    for n, tone in enumerate((0x7A3A22, 0xD8D4C8, 0x2A3134, 0x9E3B2A, 0x3D6A48)):
        c = P(-29.8 + n * 0.42, 0.86, 40.4)
        sh.tube(c, c + Vector((0, 0.18, 0)), 0.085, 0.085, hexc(0x9DA3A2), sides=10)
        sh.face([c + Vector((math.cos(t) * 0.085, 0.18, math.sin(t) * 0.085)) for t in (2 * math.pi * k / 10 for k in range(10))], hexc(tone), (0, 1, 0))
    crate(sh, -32.4, 47.2, 0, 0.5, 0.8)
    crate(sh, -32.5, 40.9, 0, 0.42, 0.7, OLIVE)
    lift(sh, 8)
    fittings(sh, "house")
    return sh


def stair_inside():
    """The way down: a steep concrete stair in a tube, a red lamp every few metres, a rail and cables."""
    sh = Shape("inside_stair", SEED + 12)
    u0, u1, w0, w1, h = PLAN["rooms"]["stair"]
    wash = streaked(sh, scale(CONCRETE, 0.86))
    steps = 44
    run, fall = (u1 - u0) / steps, 8 / steps
    at = lambda u: 8 * (u1 - u) / (u1 - u0)
    for n in range(steps):
        u, y = u0 + n * run, 8 - n * fall
        tone = sh.jitter(scale(CONCRETE, 0.72), 0.06)
        cube(sh, u, u + run, y - fall, y, w0, w1, tone, skip=("left", "bottom", "front", "back"))
        cube(sh, u + run - 0.05, u + run + 0.002, y - 0.03, y + 0.003, w0 + 0.02, w1 - 0.02, scale(YELLOW, 0.75), skip=("bottom", "left"))
    cells = 26
    for n in range(cells):
        a, b = u0 + (u1 - u0) * n / cells, u0 + (u1 - u0) * (n + 1) / cells
        for w, out in ((w0, (0, 0, 1)), (w1, (0, 0, -1))):
            for k in range(4):
                lo, hi = -0.25 + (h + 0.25) * k / 4, -0.25 + (h + 0.25) * (k + 1) / 4
                q = [P(a, at(a) + lo, w), P(b, at(b) + lo, w), P(b, at(b) + hi, w), P(a, at(a) + hi, w)]
                sh.face(q, [wash(p) for p in q], out)
        for k in range(2):
            c, d = w0 + (w1 - w0) * k / 2, w0 + (w1 - w0) * (k + 1) / 2
            q = [P(a, at(a) + h, c), P(b, at(b) + h, c), P(b, at(b) + h, d), P(a, at(a) + h, d)]
            sh.face(q, [scale(wash(p), 0.85) for p in q], (0, -1, 0))
    # (over the doors at either end the tube is closed down to their heads)
    sh.face([P(u1, 2.3, w0), P(u1, 2.3, w1), P(u1, h, w1), P(u1, h, w0)], scale(CONCRETE, 0.8), (1, 0, 0))
    sh.tube(P(u0 + 0.2, at(u0 + 0.2) + 0.95, w1 - 0.09), P(u1 - 0.2, at(u1 - 0.2) + 0.95, w1 - 0.09), 0.024, 0.024, STEEL, sides=6)
    for r, up in ((0.03, 2.2), (0.022, 2.1), (0.04, 1.98)):
        sh.tube(P(u0, at(u0) + up, w1 - 0.06), P(u1, at(u1) + up, w1 - 0.06), r, r, BLACK if r < 0.035 else hexc(0x8C2F22), sides=6)
    fittings(sh, "stair")
    return sh


def guard_inside():
    """The guard post: a desk under a shaded lamp, a loophole on the stair, a rack of helmets, a red lamp by the door."""
    sh = Shape("inside_guard", SEED + 13)
    R, D, O = PLAN["rooms"], PLAN["doorways"], PLAN["openings"]
    shell(sh, "guard", R["guard"], [O["stair-guard"], D["guard-tunnel"]], low=hexc(0x5F6B52), high=scale(CONCRETE, 0.9))
    # The loophole: a splayed frame of steel with a black slit
    cube(sh, -9.0, -8.86, 1.15, 1.75, 42.0, 43.0, STEEL, skip=("left",))
    cube(sh, -8.87, -8.85, 1.36, 1.5, 42.15, 42.85, BLACK, skip=("left",))
    # Sandbags under it
    for row in range(4):
        for k in range(3 - row % 2):
            c = P(-8.45, 0.12 + row * 0.2, 41.95 + k * 0.42 + (0.2 if row % 2 else 0))
            ball(sh, c, 0.2, sh.jitter(hexc(0x8D8263), 0.08), rows=5, sides=9, squash=(1.35, 0.6, 1.1))
    # The desk, its telephone, the book everybody signs, a chair
    cube(sh, -8.8, -7.0, 0.72, 0.77, 45.7, 46.5, WOOD, vary=0.03)
    cube(sh, -8.75, -8.25, 0.05, 0.72, 45.75, 46.45, scale(WOOD, 0.8), skip=("bottom",))
    cube(sh, -7.1, -7.04, 0, 0.72, 45.75, 46.45, scale(WOOD, 0.8), skip=("bottom",))
    cube(sh, -8.5, -8.24, 0.77, 0.87, 46.0, 46.3, hexc(0x9C1F18))
    sh.tube(P(-8.52, 0.92, 46.15), P(-8.22, 0.92, 46.15), 0.03, 0.03, hexc(0x9C1F18), sides=7)
    cube(sh, -7.8, -7.35, 0.77, 0.8, 45.85, 46.2, hexc(0xD8D2BE))
    cube(sh, -7.8, -7.0, 0.42, 0.47, 44.95, 45.35, scale(OLIVE, 0.8))
    for u in (-7.76, -7.04):
        for w in (44.99, 45.31):
            cube(sh, u - 0.02, u + 0.02, 0, 0.42, w - 0.02, w + 0.02, STEEL, skip=("bottom",))
    # Lockers and helmets
    for k in range(3):
        u = -5.7 + 0.74 * k
        cube(sh, u, u + 0.7, 0.04, 1.4, 46.1, 46.6, sh.jitter(OLIVE, 0.05), skip=("bottom", "back"))
        cube(sh, u + 0.56, u + 0.6, 0.7, 0.85, 46.08, 46.1, BLACK, skip=("back",))
        ball(sh, P(u + 0.35, 1.42, 46.35), 0.15, scale(OLIVE, 0.8), rows=5, sides=10, squash=(1, 0.85, 1.15))
    # The monitor of the four cameras: small screens that still show the road
    cube(sh, -6.2, -4.9, 1.45, 2.2, 41.62, 42.0, hexc(0x3A3F3C), skip=("front",), vary=0.02)
    for n in range(4):
        u, y = -6.12 + 0.62 * (n % 2), 1.5 + 0.34 * (n // 2)
        sh.box((-(u + 0.54), y, 42.0), (-u, y + 0.29, 42.012), mix(hexc(0x5F8F6A), hexc(0xA8D8A8), sh.rng.random()), tag="lamp", skip=("-z",))
    fittings(sh, "guard")
    return sh


def fine(sh, cell):
    """Cuts the big four-sided faces to `cell` metres, so the light has points to lie on."""
    verts, colours, faces, tags = [], [], [], []
    for face, tag in zip(sh.faces, sh.tags):
        q, c = [sh.verts[i] for i in face], [sh.colours[i] for i in face]
        if len(q) != 4 or tag == "lamp":
            grid = [(q, c)]
        else:
            m = max(1, min(40, math.ceil(max((q[1] - q[0]).length, (q[2] - q[3]).length) / cell - 0.05)))
            n = max(1, min(40, math.ceil(max((q[3] - q[0]).length, (q[2] - q[1]).length) / cell - 0.05)))
            lay = lambda p, s, t: tuple((p[0][k] * (1 - s) + p[1][k] * s) * (1 - t) + (p[3][k] * (1 - s) + p[2][k] * s) * t for k in range(3))
            grid = [([Vector(lay(q, s, t)) for s, t in corner], [lay(c, s, t) for s, t in corner])
                    for i in range(m) for j in range(n) for corner in [((i / m, j / n), ((i + 1) / m, j / n), ((i + 1) / m, (j + 1) / n), (i / m, (j + 1) / n))]]
        for p, k in grid:
            faces.append(tuple(range(len(verts), len(verts) + len(p))))
            verts += p
            colours += k
            tags.append(tag)
    sh.verts, sh.colours, sh.faces, sh.tags = verts, colours, faces, tags


def light(shapes, blockers):
    """The plan's lamps on every point: each room by its own, with shadows, and what its walls throw back."""
    lin = lambda c: tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)
    srgb = lambda c: tuple((v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055) for v in (min(1.0, max(0.0, x)) for x in c))
    verts, faces = [], []
    for sh in blockers:
        base = len(verts)
        verts += sh.verts
        faces += [tuple(i + base for i in f) for f, tag in zip(sh.faces, sh.tags) if tag != "lamp"]
    tree = BVHTree.FromPolygons(verts, faces)
    for sh in shapes:
        room = sh.name[7:]
        u0, u1, w0, w1, h = PLAN["rooms"][room]
        area = 2 * ((u1 - u0) * (w1 - w0) + (u1 - u0 + w1 - w0) * h)
        lamps, spill = [], Vector((0, 0, 0))
        for at, u, w, y, power, tone, kind in PLAN["lamps"]:
            if at != room:
                continue
            colour = Vector(lin(TONES[tone]))
            spots = [P(u, y - 0.1, w + k) for k in (-0.5, 0, 0.5)] if kind == "tube" else [P(u, y - 0.12, w)]
            lamps += [(p, colour * (power / len(spots)), kind) for p in spots]
            spill += colour * (power * (5.0 if kind != "shade" else 3.4) / area)
        for face, tag in zip(sh.faces, sh.tags):
            if tag == "lamp":
                continue
            q = [sh.verts[i] for i in face]
            normal = (q[1] - q[0]).cross(q[2] - q[0])
            if normal.length < 1e-9:
                continue
            normal.normalize()
            middle = sum(q, Vector()) / len(q)
            for i in face:
                p = sh.verts[i] * 0.94 + middle * 0.06 + normal * 0.015
                sum_ = spill * (0.75 + 0.25 * normal.y if room != "stair" else 1.0)
                for spot, colour, kind in lamps:
                    ray = spot - p
                    far = ray.length
                    if far > 16 or far < 1e-3:
                        continue
                    ray /= far
                    face_on = normal.dot(ray)
                    if face_on <= 0:
                        continue
                    if kind == "shade":
                        cone = min(1.0, max(0.0, (ray.y - 0.32) / 0.3))
                        if cone <= 0:
                            continue
                        face_on *= cone
                    hit = tree.ray_cast(p, ray, far - 0.03)
                    if hit[0] is None:
                        sum_ = sum_ + colour * (face_on / (far * far + 0.35) * 0.42)
                a = lin(sh.colours[i])
                # (a lamp right over a shelf would burn it out: the bright end is bent over)
                sh.colours[i] = srgb(tuple((lambda v: v / (1 + 0.45 * v))(a[k] * sum_[k]) for k in range(3)))


def settle(sh):
    """The node about its room's own middle on the floor: the file holds no point further than 32 m from a node."""
    u0, u1, w0, w1, h = PLAN["rooms"][sh.name[7:]]
    at = P((u0 + u1) / 2, PLAN["floors"].get(sh.name[7:], [0, 0])[1], (w0 + w1) / 2)
    sh.verts = [v - at for v in sh.verts]
    return at


def chalet():
    """The mock-up: a white ground floor with four real windows and a door, timber over it whose windows are paint, a
    black roof, and a low open garage at its left. Front to -z, 12 m wide without the garage."""
    sh = Shape("chalet", SEED + 30)
    WHITE, TIMBER, ROOF = hexc(0xC9C6BC), hexc(0x5E3520), hexc(0x24262A)
    HALF, DEEP, GROUND, EAVE, RIDGE = 6.0, 11.0, 2.7, 5.0, 8.3
    wash = lambda tone, k=0.16: (lambda p: scale(tone, 0.92 + k * (sh.noise((p.x, p.y, p.z), 1.3) - 0.3)))
    walls = [(Frame((-HALF, 0, 0), (1, 0, 0), (0, 0, -1)), 2 * HALF, True), (Frame((HALF, 0, 0), (0, 0, 1), (1, 0, 0)), DEEP, False),
             (Frame((HALF, 0, DEEP), (-1, 0, 0), (0, 0, 1)), 2 * HALF, True), (Frame((-HALF, 0, DEEP), (0, 0, -1), (-1, 0, 0)), DEEP, False)]
    for number, (f, length, gable) in enumerate(walls):
        sh.region(f, 0, length, -1.6, lambda s: GROUND, wash(WHITE), cell=0.9)
        sh.region(f, 0, length, -1.6, lambda s: 0.12, wash(scale(CONCRETE, 0.8)), d=0.07, cell=1.4)
        top = (lambda s: EAVE + (RIDGE - EAVE) * (1 - abs(s - HALF) / HALF)) if gable else (lambda s: EAVE)
        # Boards laid flat, each its own brown
        y = GROUND
        while y < (RIDGE if gable else EAVE) - 1e-6:
            up = min(y + 0.24, RIDGE if gable else EAVE)
            s0, s1 = 0.0, length
            if gable and y > EAVE:
                s0 = HALF * (y - EAVE) / (RIDGE - EAVE)
                s1 = length - s0
            n0 = HALF * max(0, up - EAVE) / (RIDGE - EAVE) if gable else 0
            tone = sh.jitter(mix(TIMBER, hexc(0x3A2418), sh.rng.random() * 0.6), 0.1, 0.03)
            sh.face([f.p(s0, y, 0.05), f.p(s1, y, 0.05), f.p(length - n0, up, 0.03), f.p(n0, up, 0.03)], [scale(tone, 0.7), scale(tone, 0.7), tone, tone], f.out)
            y = up
        sh.fbox(f, (0, length), (GROUND - 0.1, GROUND + 0.02), (0.0, 0.1), scale(TIMBER, 0.7), skip=("back",))
    front = walls[0][0]

    def painted(s, y, wide=0.86, high=0.92):
        """A window that is only paint: panes, bars and shutters flat on one board, nothing of it proud of the wall."""
        d = 0.075
        flat = lambda a, b, c, e, tone, up=0.0: sh.face([front.p(a, c, d + up), front.p(b, c, d + up), front.p(b, e, d + up), front.p(a, e, d + up)], tone, front.out)
        flat(s - wide / 2 - 0.44, s + wide / 2 + 0.44, y - 0.06, y + high + 0.06, scale(TIMBER, 0.9))
        flat(s - wide / 2, s + wide / 2, y, y + high, hexc(0xB9AF98), 0.004)
        for k in range(2):
            for j in range(2):
                a, c = s - wide / 2 + 0.05 + k * (wide / 2 - 0.02), y + 0.05 + j * (high / 2 - 0.02)
                # (the sky in the glass is painted too, the same in each)
                sh.face([front.p(x, v, d + 0.008) for x, v in ((a, c), (a + wide / 2 - 0.08, c), (a + wide / 2 - 0.08, c + high / 2 - 0.08), (a, c + high / 2 - 0.08))],
                        [hexc(0x3C4A52), hexc(0x4C5C64), hexc(0x8FA3AC), hexc(0x6E828C)], front.out)
        for side in (-1, 1):
            a = s + side * (wide / 2 + 0.22)
            flat(a - 0.19, a + 0.19, y - 0.02, y + high + 0.02, hexc(0x7A4A2C), 0.004)
            for k in range(6):
                flat(a - 0.15, a + 0.15, y + 0.08 + k * 0.14, y + 0.12 + k * 0.14, hexc(0x4E2D1A), 0.008)

    for s in (1.7, 4.65, 6.0 + 1.35, 10.3):
        painted(s, 3.3)
    for s in (4.9, 7.1):
        painted(s, 5.35, 0.7, 0.75)
    for s in (1.6, 3.8, 8.3, 10.4):
        for a, b, c, d in ((-0.5, 0.5, 0.95, 1.03), (-0.5, 0.5, 1.87, 1.95), (-0.5, -0.42, 1.03, 1.87), (0.42, 0.5, 1.03, 1.87)):
            sh.fbox(front, (s + a, s + b), (c, d), (0.0, 0.085), hexc(0x4A2E1E), skip=("back",))
        sh.fbox(front, (s - 0.42, s + 0.42), (1.03, 1.87), (0.05, 0.065), hexc(0x1D2326), tag="glass", skip=("back", "left", "right", "top", "bottom"))
        for bar in ((s - 0.025, s + 0.025, 1.03, 1.87), (s - 0.42, s + 0.42, 1.43, 1.47)):
            sh.fbox(front, bar[:2], bar[2:], (0.065, 0.085), hexc(0x4A2E1E), skip=("back",))
    # The door, its canopy, two steps and a rail
    sh.fbox(front, (5.4, 6.6), (0.3, 2.35), (0.0, 0.06), hexc(0x3A2216), skip=("back",))
    for k in range(5):
        sh.fbox(front, (5.48 + k * 0.21, 5.67 + k * 0.21), (0.36, 2.27), (0.06, 0.086), sh.jitter(hexc(0x55301C), 0.1), skip=("back",))
    sh.fbox(front, (6.4, 6.46), (1.2, 1.4), (0.086, 0.12), STEEL, skip=("back",))
    sh.face([front.p(5.0, 2.75, 0.02), front.p(7.0, 2.75, 0.02), front.p(7.0, 2.45, 1.1), front.p(5.0, 2.45, 1.1)], ROOF, (0, 1, -0.2))
    sh.face([front.p(5.0, 2.69, 0.02), front.p(7.0, 2.69, 0.02), front.p(7.0, 2.39, 1.1), front.p(5.0, 2.39, 1.1)], scale(TIMBER, 0.6), (0, -1, 0))
    for n, (a, d) in enumerate(((0.28, 1.2), (0.14, 1.55))):
        sh.fbox(front, (4.7, 7.3), (-0.6, a), (0.02, d), scale(CONCRETE, 0.95 - n * 0.06), skip=("back", "bottom"))
    for s in (4.75, 7.25):
        for d in (0.2, 1.15):
            sh.fbox(front, (s - 0.04, s + 0.04), (0.28, 1.2), (d - 0.04, d + 0.04), scale(TIMBER, 0.7), skip=("bottom",))
        sh.fbox(front, (s - 0.03, s + 0.03), (1.1, 1.2), (0.1, 1.2), scale(TIMBER, 0.8))
        sh.fbox(front, (s - 0.03, s + 0.03), (0.65, 0.73), (0.1, 1.2), scale(TIMBER, 0.8))
    # The roof: two black slopes well over the walls, and purlin ends under them
    over, lip = 1.0, 1.1
    slope = Vector((HALF, RIDGE - EAVE, 0)).normalized()
    for side in (-1, 1):
        rise = Vector((-side * slope.x, slope.y, 0))
        foot = Vector((side * (HALF + over), EAVE - over * (RIDGE - EAVE) / HALF + 0.2, 0))
        ridge = Vector((0, RIDGE + 0.2, 0))
        n = Vector((side * slope.y, slope.x, 0))
        for k in range(14):
            for j in range(9):
                z0, z1 = -lip + (DEEP + 2 * lip) * k / 14, -lip + (DEEP + 2 * lip) * (k + 1) / 14
                a, b = foot + (ridge - foot) * (j / 9), foot + (ridge - foot) * ((j + 1) / 9)
                step = n * 0.03
                tone = sh.jitter(ROOF, 0.16)
                sh.face([a + step + Vector((0, 0, z0)), a + step + Vector((0, 0, z1)), b + Vector((0, 0, z1)), b + Vector((0, 0, z0))], tone, n)
        under = -n * 0.16
        ends = [foot + Vector((0, 0, -lip)), foot + Vector((0, 0, DEEP + lip)), ridge + Vector((0, 0, DEEP + lip)), ridge + Vector((0, 0, -lip))]
        sh.face([p + under for p in ends], scale(TIMBER, 0.55), -n)
        for a, b, out in ((0, 1, Vector((side, -0.3, 0))), (1, 2, Vector((0, 0, 1))), (3, 0, Vector((0, 0, -1)))):
            sh.face([ends[a] + n * 0.03, ends[b] + n * 0.03, ends[b] + under, ends[a] + under], scale(ROOF, 1.3), out)
    for x, y in ((0, RIDGE - 0.28), (-3, 6.35), (3, 6.35), (-5.9, 4.72), (5.9, 4.72)):
        for z0, z1 in ((-lip + 0.15, 0.0), (DEEP, DEEP + lip - 0.15)):
            sh.box((x - 0.1, y - 0.12, z0), (x + 0.1, y + 0.1, z1), scale(TIMBER, 0.75))
    # The garage: white, flat, open and dark
    g = Frame((HALF, 0, 0.6), (1, 0, 0), (0, 0, -1))
    sh.fbox(g, (0, 3.4), (2.3, 2.6), (-6, 0.25), WHITE, skip=())
    for s0, s1 in ((0.0, 0.3), (3.1, 3.4)):
        sh.fbox(g, (s0, s1), (-1.6, 2.3), (-6, 0), WHITE, skip=("bottom", "top") + (("left",) if s0 == 0 else ()))
    sh.fbox(g, (0.3, 3.1), (-1.6, 2.3), (-6, -5.8), scale(WHITE, 0.5), skip=("bottom", "top", "left", "right"))
    sh.face([g.p(0.3, 0.05, 0), g.p(3.1, 0.05, 0), g.p(3.1, 0.05, -5.8), g.p(0.3, 0.05, -5.8)], scale(CONCRETE, 0.6), (0, 1, 0))
    return sh


def post():
    """The steel post on its slab, and the round sign with its shot marks beside the lane."""
    sh = Shape("steel_post", SEED + 31)
    sh.box((-0.62, -0.5, -0.62), (0.62, 0.1, 0.62), hexc(0xB9B5AA), skip=("-y",))
    sh.box((-0.23, 0.1, -0.17), (0.23, 1.3, 0.17), hexc(0x9AA0A3), skip=("-y",), vary=0.03)
    sh.face([(-0.27, 1.46, -0.27), (0.27, 1.46, -0.27), (0.27, 1.32, 0.27), (-0.27, 1.32, 0.27)], hexc(0xC2C8CA), (0, 1, 0.2))
    sh.box((-0.27, 1.26, -0.27), (0.27, 1.32, 0.27), hexc(0xAEB4B6), skip=("+y",))
    sh.face([(-0.27, 1.32, -0.27), (0.27, 1.32, -0.27), (0.27, 1.46, -0.27), (-0.27, 1.46, -0.27)], hexc(0xAEB4B6), (0, 0, -1))
    for x in (-0.27, 0.27):
        sh.face([(x, 1.32, -0.27), (x, 1.32, 0.27), (x, 1.46, -0.27)], hexc(0x9AA0A3), (x, 0, 0))
    return sh


def sign():
    sh = Shape("shot_sign", SEED + 32)
    sh.tube((0, -0.4, 0.03), (0, 2.5, 0.03), 0.03, 0.03, STEEL, sides=8)
    disc = lambda r, z: [Vector((math.cos(t) * r, 2.15 + math.sin(t) * r, z + 0.015 * math.sin(3 * t))) for t in (2 * math.pi * n / 24 for n in range(24))]
    sh.face(disc(0.3, -0.005), hexc(0xA8201C), (0, 0, -1))
    sh.face(disc(0.3, 0.0), scale(STEEL, 1.2), (0, 0, 1))
    sh.face(disc(0.2, -0.022), hexc(0xD6D3C8), (0, 0, -1))
    for x, y in ((0.07, 2.2), (-0.1, 2.08), (0.02, 1.99), (-0.21, 2.25), (0.17, 2.32)):
        for r, tone, z in ((0.022, hexc(0x7C6A58), -0.042), (0.011, BLACK, -0.047)):
            sh.face([(x + math.cos(t) * r, y + math.sin(t) * r, z) for t in (2 * math.pi * n / 7 for n in range(7))], tone, (0, 0, -1))
    sh.box((-0.2, 1.5, -0.01), (0.2, 1.78, 0.0), hexc(0x4C8A4E))
    return sh


VIEWS = {
    "front": ((2.0, 1.7, -34.0), (-5.5, 3.2, 0)), "leaf": ((1.5, 2.2, -7), (-0.4, 2.3, 0)), "pad": ((0, 9, -12), (0, 0, 0)), "net": ((9, 1.8, -13), (0, 3.2, 0)),
    "chalet": ((7.0, 2.6, -22.0), (0.8, 3.2, 0)), "steel_post": ((1.6, 1.5, -2.8), (0, 0.7, 0)), "shot_sign": ((0.8, 1.9, -2.6), (0, 1.9, 0)),
}
LEAVES = {"blast": ((-0.6, 1.6, -3.6), (1, 1.2, 0)), "vaultdoor": ((-0.6, 1.6, -3.6), (1, 1.2, 0)), "woodpile": ((-0.4, 1.6, -3.4), (0.9, 1.1, 0))}
INSIDE = {
    "hall": (P(0, 1.7, 1.2), P(0, 1.6, 14)), "tunnel": (P(0.4, 1.7, 18.0), P(-0.2, 1.4, 40)), "command": (P(-2.4, 1.75, 21.0), P(-7.4, 0.9, 25.5)),
    "bunks": (P(-2.6, 1.7, 32.0), P(-8.4, 0.9, 37.5)), "workshop": (P(2.6, 1.7, 22.4), P(7.5, 0.8, 26.5)), "kitchen": (P(2.6, 1.7, 34.0), P(7.2, 0.8, 38.2)),
    "vault": (P(0, 1.7, 48.0), P(0, 1.2, 54)), "guard": (P(-8.4, 1.7, 44.4), P(-4.0, 1.0, 44.8)), "stair": (P(-24.6, 9.7, 44.0), P(-12, 1.8, 44)), "house": (P(-26, 9.8, 44.5), P(-33, 9.8, 43.6)),
}

if __name__ == "__main__":
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    from finds import previews
    only = os.environ.get("ONLY", "front inside").split()
    if "front" in only:
        common.reset(SEED)
        finish(os.path.join(out, "bunker.glb"), [front(), leaf(), pad(), net(), chalet(), post(), sign()], SEED, BUDGET, reach=1.6)
        if preview:
            previews(preview, VIEWS)
    if "inside" in only:
        common.reset(SEED)
        rooms = [hall_inside(), tunnel_inside(), command_inside(), bunks_inside(), workshop_inside(), kitchen_inside(), vault_inside(), guard_inside(), stair_inside(), house_inside()]
        coarse = [type("Coarse", (), {"verts": list(sh.verts), "faces": list(sh.faces), "tags": list(sh.tags)})() for sh in rooms]
        for sh in rooms:
            fine(sh, 0.62)
        light(rooms, coarse)
        views = {}
        for sh in rooms:
            at = settle(sh)
            eye, to = INSIDE[sh.name[7:]]
            views[sh.name] = (tuple(eye - at), tuple(to - at))
        leaves = [blast("blast", 2.1, 2.45, 0.3, hexc(0x4E6470), True), blast("vaultdoor", 2.16, 2.4, 0.34, hexc(0x55595A), False), woodpile()]
        finish(os.path.join(out, "bunker_inside.glb"), rooms + leaves, SEED, 60000, reach=0.9, floor=False)
        if preview:
            previews(preview, {**views, **LEAVES})
