# The lake's edge at the end of leg 7, from the owner's photos as numbers and neutral words only
# (js/world/sights.js places it, js/world/stopfilm.js films it). One node each of assets/places/lake.glb:
#   swan           on the water, whose level is y = 0; its neck follows NECK (js/world/lakeprops.js bends it by the same)
#   boat_bench     half a red boat with boards to sit on, open toward -z
#   onlooker       somebody on those boards: black jacket, jeans
#   napper         somebody on their back in the grass, the head toward +z, the knees up, the hands on the chest
#   walnut         the trunk and the branches; `walnut_leaves` its crown, one bent card to a leaf
#   shore          six metres of the low edge of laid rocks, its water side toward -z
#
#   BLENDER_USER_RESOURCES=<profile with MPFB> blender --background --factory-startup --python tools/blender/lake.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each, ONLY=<node,...> for some of them.
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common
import figure as fig
import rest
from figure import B, G
from lunch import melted, smooth
from village_kit import Shape, finish, hexc, mix, scale, weld
from finds import ball, previews

SEED = 2209
BUDGET = 9000
RED, RED_IN = hexc(0x8C181B), hexc(0x741316)
WHITE, CREAM = hexc(0xE9E8E4), hexc(0xDDD3BE)
SKIN = hexc(0xC08F74)

# The swan's neck: where it leaves the breast (y, z), and which way it runs at so many metres along it, degrees over the
# level, 0 toward -z, 90 straight up. From HEAD_S on it is the head, from BILL_S the bill
BASE = (0.1, -0.27)
NECK = ((0.0, 35), (0.14, 88), (0.32, 112), (0.5, 88), (0.62, 30), (0.7, -8), (0.92, -24))
HEAD_S, BILL_S = 0.66, 0.785


def along(knots, s):
    for (a, p), (b, q) in zip(knots, knots[1:]):
        if s <= b:
            return p + (q - p) * smooth(a, b, s)
    return knots[-1][1]


def swan():
    sh = Shape("swan", SEED)
    sh.rounded = True
    # The body floats by its lower third: the breast, the hull, the folded wings with a hollow between, the lifted tail
    parts = [(0, 0.1, -0.29, 0.075, 0.08, 0.075), (0, 0.075, -0.23, 0.115, 0.11, 0.12), (0, 0.05, -0.08, 0.165, 0.13, 0.2), (0, 0.055, 0.13, 0.17, 0.13, 0.24), (0, 0.1, 0.33, 0.11, 0.085, 0.17), (0, 0.16, 0.48, 0.05, 0.036, 0.11)]
    for s in (1, -1):
        parts += [(0.1 * s, 0.135, 0.04, 0.066, 0.09, 0.31), (0.08 * s, 0.165, 0.2, 0.055, 0.075, 0.31)]

    def down(p):
        # (the edges of the wing's feathers, one row over the other, and the breast a little cream)
        row = math.sin((p.z * 1.0 + abs(p.x) * 0.5) * 62 + math.sin(p.y * 40) * 0.7)
        wing = smooth(0.11, 0.15, p.y) * smooth(-0.16, -0.08, p.z)
        tone = mix(WHITE, hexc(0xB9BABB), wing * smooth(0.72, 1.0, row) * 0.5)
        return mix(tone, CREAM, smooth(-0.12, -0.3, p.z) * 0.35)

    for tri, n in melted(parts, 0.014, 2900):
        sh.face(tri, [down(p) for p in tri], n)
    # (long feathers over the tail, each a narrow bent leaf)
    for s in (1, -1):
        for k in range(5):
            a, b = Vector(((0.085 - 0.012 * k) * s, 0.2 + 0.012 * k, 0.2 + 0.03 * k)), Vector(((0.03 - 0.005 * k) * s, 0.235 + 0.02 * k, 0.5 + 0.022 * k))
            side, n = Vector((0.5, 0.35 * s, 0.0)).normalized() * 0.032, 7
            rows = [(a.lerp(b, t / n) + Vector((0, 0.03 * math.sin(math.pi * t / n), 0)), math.sin(math.pi * min(1, 0.18 + 0.82 * t / n)) ** 0.6) for t in range(n + 1)]
            for (p, u), (q, v) in zip(rows, rows[1:]):
                for e in (1, -1):
                    quad = [p, p + side * u * e - Vector((0, 0.008 * u, 0)), q + side * v * e - Vector((0, 0.008 * v, 0)), q]
                    quad = quad if (quad[2] - quad[1]).length > 1e-6 else quad[:3]
                    for side_, drop in ((1, 0), (-1, 0.003)):
                        sh.face([v - Vector((0, drop, 0)) for v in quad], mix(WHITE, hexc(0xC9C9C8), 0.12 * k), (0, side_, 0))
    # The neck, the head and the bill are one tube along the curve: (at, half width, half height)
    girth = ((0.0, 0.078, 0.084), (0.07, 0.066, 0.072), (0.2, 0.046, 0.05), (0.4, 0.035, 0.038), (0.6, 0.034, 0.036), (0.68, 0.037, 0.041), (0.735, 0.038, 0.043), (0.785, 0.029, 0.033),
             (0.81, 0.0205, 0.0235), (0.85, 0.0185, 0.0145), (0.89, 0.0185, 0.0095), (0.912, 0.0125, 0.006), (0.92, 0.003, 0.002))
    r = lambda s, k: along([(g[0], g[k]) for g in girth], s)
    # (close together where the head and the bill change, further apart down the neck)
    stops = [0.03 * k for k in range(22)] + [0.66 + 0.0125 * k for k in range(1, 21)] + [0.9175, 0.92]
    (y, z), points = BASE, {}
    for k in range(0, 1841):
        s = k / 2000
        points[k] = (Vector((0, y, z)), math.radians(along(NECK, s)))
        y, z = y + math.sin(points[k][1]) / 2000, z - math.cos(points[k][1]) / 2000
    sides, rings = 16, []
    for s in stops:
        mid, a = points[min(1840, round(s * 2000))]
        up = Vector((0, math.cos(a), math.sin(a)))
        rings.append([(mid + Vector((1, 0, 0)) * math.cos(2 * math.pi * k / sides) * r(s, 1) + up * math.sin(2 * math.pi * k / sides) * r(s, 2), s, math.sin(2 * math.pi * k / sides)) for k in range(sides)])

    def coat(s, over):
        # (black round the bill's root and up to the eye, orange after it, the nail at its end dark)
        edge = BILL_S + 0.012 * over
        bill = mix(hexc(0xB9562C), hexc(0xA9492A), smooth(0.0, 1.0, over))
        tone = mix(mix(WHITE, CREAM, 0.25 + 0.4 * smooth(0.4, 0.7, s)), hexc(0x141414), smooth(edge - 0.008, edge, s))
        tone = mix(tone, bill, smooth(edge + 0.022, edge + 0.028, s))
        return mix(tone, hexc(0x2A1E1A), smooth(0.9, 0.908, s))

    for one, two in zip(rings, rings[1:]):
        for k in range(sides):
            spots = [one[k], one[(k + 1) % sides], two[(k + 1) % sides], two[k]]
            mid = sum((p for p, _, _ in one), Vector()) / sides
            sh.face([p for p, _, _ in spots], [coat(s, o) for _, s, o in spots], sum((p for p, _, _ in spots), Vector()) / 4 - mid)
    near = lambda s: points[round(s * 2000)]
    for s in (1, -1):
        mid, a = near(0.752)
        up, fore = Vector((0, math.cos(a), math.sin(a))), Vector((0, math.sin(a), -math.cos(a)))
        ball(sh, mid + up * 0.014 + Vector((0.0335 * s, 0, 0)), 0.0078, hexc(0x0B0A09), rows=7, sides=10, squash=(0.6, 1, 1), vary=0)
        # (the black skin from the eye to the bill)
        for k in range(6):
            ball(sh, mid + up * (0.012 - 0.001 * k) + fore * (0.0065 * k) + Vector(((0.0325 - 0.0021 * k) * s, 0, 0)), 0.0066, hexc(0x141414), rows=5, sides=7, squash=(0.6, 0.8, 1.2), vary=0)
    mid, a = near(0.79)
    ball(sh, mid + Vector((0, math.cos(a), math.sin(a))) * 0.026, 0.013, hexc(0x121212), rows=7, sides=10, squash=(0.85, 0.9, 1.1), vary=0)
    return sh


def boat_bench():
    """The hull lies along x, its bow to -x; the side toward the lake is cut down to the seat behind the bow."""
    sh = Shape("boat_bench", SEED + 1)
    ribs = ((-1.62, 0.02, 1.02, 1.34), (-1.45, 0.13, 0.62, 1.25), (-1.2, 0.27, 0.36, 1.15), (-0.7, 0.42, 0.2, 1.02), (0.0, 0.5, 0.14, 0.95), (1.0, 0.52, 0.12, 0.93))

    def r(x, k):
        i = max(0, min(len(ribs) - 2, sum(a[0] <= x for a in ribs) - 1))
        a, b, c, d = (ribs[max(0, min(len(ribs) - 1, i + e))] for e in (-1, 0, 1, 2))
        t, run = (x - b[0]) / (c[0] - b[0]), c[0] - b[0]
        m = (c[k] - a[k]) / (c[0] - a[0]) * run
        n = (d[k] - b[k]) / (d[0] - b[0]) * run
        return (2 * t ** 3 - 3 * t * t + 1) * b[k] + (t ** 3 - 2 * t * t + t) * m + (3 * t * t - 2 * t ** 3) * c[k] + (t ** 3 - t * t) * n

    # (each strake laps over the one under it: where its edges lie on the side, 0 the keel, 1 the gunwale)
    laps = (0.0, 0.3, 0.55, 0.78, 1.0)

    def hull(x, t, side, out):
        w, low, high = r(x, 1), r(x, 2), r(x, 3)
        return Vector((x, low + (high - low) * t ** 1.25, side * (0.06 + (w - 0.06) * math.sin(math.pi / 2 * min(1, t * 1.25 + 0.06)) ** 0.8 + out) if w > 0.06 else side * (w * t + out)))

    xs = [-1.62 + 2.62 * k / 20 for k in range(21)]
    for side in (1, -1):
        for n, (t0, t1) in enumerate(zip(laps, laps[1:])):
            for a, b in zip(xs, xs[1:]):
                if side < 0 and a > -0.86:
                    continue
                for out, tone, face in ((0.016, RED, 1), (-0.012, RED_IN, -1)):
                    quad = [hull(a, t0, side, out), hull(b, t0, side, out), hull(b, t1, side, out - 0.012), hull(a, t1, side, out - 0.012)]
                    sh.face(quad, [sh.jitter(tone, 0.02) for _ in quad], Vector((0, 0, side * face)))
                sh.face([hull(a, t0, side, 0.016), hull(b, t0, side, 0.016), hull(b, t0, side, -0.012), hull(a, t0, side, -0.012)], scale(RED, 0.6), (0, -1, 0))
        for a, b in zip(xs, xs[1:]):
            if side > 0 or a <= -0.86:
                sh.beam(hull(a, 1, side, 0) + Vector((0, 0.008, 0)), hull(b, 1, side, 0) + Vector((0, 0.008, 0)), (0.05, 0.034), RED)
    sh.beam(hull(-1.62, 0, 1, 0) * 1.0, hull(-1.62, 1, 1, 0) + Vector((0, 0.05, 0)), (0.07, 0.09), scale(RED, 0.9))
    # (the board that closes the cut end, up to the seat)
    edge = [hull(0.97, t / 8 * 0.5, side, -0.014) for side, steps in ((1, range(8, -1, -1)), (-1, range(1))) for t in steps]
    for a, b in zip(edge, edge[1:]):
        sh.face([Vector((0.97, 0.44, 0)), a, b], RED_IN, (1, 0, 0))
    # The seat's wide boards, and two leant against the hull's side for a back
    for z0, z1 in ((-0.47, -0.25), (-0.235, -0.015), (0.0, 0.2)):
        sh.box((-0.8, 0.44, z0), (1.0, 0.475, z1), RED, vary=0.04)
    for k in range(2):
        low, high = Vector((0, 0.5 + 0.24 * k, 0.2 + 0.1 * k)), Vector((0, 0.72 + 0.24 * k, 0.292 + 0.1 * k))
        thick = Vector((0, -0.38, 0.92)) * 0.03
        for a, b, n in ((low, high, (0, 0.38, -0.92)),):
            sh.face([Vector((-0.8, a.y, a.z)), Vector((1.0, a.y, a.z)), Vector((1.0, b.y, b.z)), Vector((-0.8, b.y, b.z))], sh.jitter(RED, 0.03), n)
        sh.face([Vector((-0.8, high.y, high.z)), Vector((1.0, high.y, high.z)), Vector((1.0, high.y, high.z)) + thick, Vector((-0.8, high.y, high.z)) + thick], RED, (0, 1, 0))
        sh.face([Vector((1.0, low.y, low.z)), Vector((1.0, high.y, high.z)), Vector((1.0, high.y, high.z)) + thick, Vector((1.0, low.y, low.z)) + thick], scale(RED, 0.85), (1, 0, 0))
    for x in (-0.72, 0.78):
        sh.box((x - 0.06, -0.3, -0.4), (x + 0.06, 0.2, 0.4), hexc(0x4A3D31), vary=0.08)
        sh.box((x - 0.03, 0.18, -0.44), (x + 0.03, 0.44, 0.2), hexc(0x3C3128), vary=0.06)
    return sh


def onlooker():
    LEATHER, JEAN = hexc(0x17181B), hexc(0x1D2433)

    def pose(p):
        rest.legs(p, (-0.05, 0.085, 0.44), (0.06, 0.1, 0.52), (0, 0.572, -0.07), lean=-12)
        rest.nod(p, 8, 8, -14)
        rest.arm(p, "l", (0.1, 0.665, 0.2), (1, -0.2, -0.6), (-0.7, -0.1, 0.5), curl=24)
        rest.arm(p, "r", (-0.09, 0.675, 0.18), (-1, -0.2, -0.6), (0.7, -0.1, 0.5), curl=24)
    sh = rest.dressed("onlooker", SEED + 2, rest.WOMAN, dict(shirt=LEATHER, trousers=JEAN, skin=hexc(0xB98A70), hair=hexc(0x6E5436), shoes=hexc(0x141416)), 1.94, pose, dict(rest.SHARE, shirt=1150, trousers=900, skin=1000, hair=340, shoes=340))
    collar(sh, "onlooker", LEATHER)
    jacket(sh, "onlooker")
    # (fair hair brushed back to a knot)
    head = Vector(rest.RIGS["onlooker"]["joints"]["head"])
    strand = lambda p: mix(hexc(0x5E462C), hexc(0x9A7B52), 0.5 + 0.5 * math.sin(p.x * 210 + math.sin(p.z * 60 + p.y * 40) * 2.2) * math.sin(p.y * 90 + p.z * 130))
    before = len(sh.verts)
    for tri, n in melted([(0, head.y + 0.034, head.z + 0.014, 0.078, 0.062, 0.084), (0, head.y + 0.0, head.z + 0.05, 0.076, 0.08, 0.064), (0, head.y - 0.045, head.z + 0.066, 0.056, 0.06, 0.045), (0, head.y - 0.02, head.z + 0.128, 0.036, 0.036, 0.032)], 0.011, 620):
        sh.face(tri, [strand(p) for p in tri], n)
    rest.RIGS["onlooker"]["skin"] += [(v.copy(), [(1, rest.JOINTS.index("neck"))]) for v in sh.verts[before:]]
    # (the soft hood of what they wear under it, down on the back)
    neck, seat = (Vector(rest.RIGS["onlooker"]["joints"][k]) for k in ("neck", "seat"))
    up = (neck - seat).normalized()
    worn(sh, "onlooker", melted([(0.055 * s, neck.y - 0.01, neck.z + 0.052, 0.045, 0.04, 0.036) for s in (1, -1)] + [(0, neck.y - 0.03, neck.z + 0.085, 0.085, 0.055, 0.035), (0, neck.y - 0.075, neck.z + 0.1, 0.06, 0.055, 0.026)], 0.012, 520), hexc(0xA08C95))
    return sh


def worn(sh, name, tris, tone):
    before = len(sh.verts)
    for tri, n in tris:
        sh.face(tri, tone, n)
    # (it goes with the neck in a fall)
    rest.RIGS[name]["skin"] += [(v.copy(), [(1, rest.JOINTS.index("neck"))]) for v in sh.verts[before:]]


def collar(sh, name, tone):
    """A stiff stand-up collar, open at the throat."""
    neck, head = (Vector(rest.RIGS[name]["joints"][k]) for k in ("neck", "head"))
    up = (head - neck).normalized()
    side = Vector((1, 0, 0))
    back = side.cross(up)
    back = back if back.dot(Vector((0, -1, 0)) if name == "napper" else Vector((0, 0, 1))) > 0 else -back
    n, tris, foot = 22, [], neck - up * 0.02 + back * 0.006
    spot = lambda k, t, out: foot + (side * math.sin(a := 2.72 * (2 * k / n - 1)) * (0.083 - 0.012 * t + out) + back * math.cos(a) * (0.078 - 0.006 * t + out)) + up * (0.055 * t * (1 - 0.25 * (k / n * 2 - 1) ** 4))
    for k in range(n):
        for face, out in ((1, 0.006), (-1, 0.0)):
            a, b, c, d = spot(k, 0, out), spot(k + 1, 0, out), spot(k + 1, 1, out), spot(k, 1, out)
            way = ((a + b) / 2 - foot) * face
            tris += [([a, b, c], way), ([a, c, d], way)]
        a, b, c, d = spot(k, 1, 0), spot(k + 1, 1, 0), spot(k + 1, 1, 0.006), spot(k, 1, 0.006)
        tris += [([a, b, c], up), ([a, c, d], up)]
    worn(sh, name, tris, tone)


def tape(sh, name, path, wide, tone, skin):
    """A strip sewn on the jacket's front along `path` [(to the left, down from the neck to the seat as 0 to 1)], on the cloth
    wherever that came to lie; `skin` [(joint, share)] is what it follows in a fall."""
    neck, seat = (Vector(rest.RIGS[name]["joints"][k]) for k in ("neck", "seat"))
    down = (seat - neck).normalized()
    out = down.cross(Vector((1, 0, 0)))
    out = out if out.dot(Vector((0, 1, 0) if name == "napper" else (0, 0, -1))) > 0 else -out
    tree = BVHTree.FromPolygons([tuple(v) for v in sh.verts], [tuple(f) for f in sh.faces])
    rows = []
    for (x0, t0), (x1, t1) in zip(path, path[1:]):
        for k in range(12):
            x, t = x0 + (x1 - x0) * k / 12, t0 + (t1 - t0) * k / 12
            hit, n, _, far = tree.ray_cast(neck.lerp(seat, t) + Vector((x, 0, 0)) + out * 0.4, -out)
            # (a hand lies over it there)
            if hit is not None and 0.4 - far < 0.2:
                rows.append((hit, n if n.dot(out) > 0 else -n))
    before = len(sh.verts)
    for (a, n), (b, m) in zip(rows, rows[1:]):
        along_ = b - a
        if along_.length > 0.08 or along_.length < 1e-5:
            continue
        s, q = along_.cross(n).normalized() * wide / 2, along_.cross(m).normalized() * wide / 2
        sh.face([a - s + n * 0.001, a + n * 0.005, b + m * 0.005, b - q + m * 0.001], tone, n)
        sh.face([a + n * 0.005, a + s + n * 0.001, b + q + m * 0.001, b + m * 0.005], tone, n)
    rest.RIGS[name]["skin"] += [(v.copy(), [(w, rest.JOINTS.index(j)) for j, w in skin]) for v in sh.verts[before:]]


def jacket(sh, name):
    chest = [("neck", 0.5), ("seat", 0.5)]
    tape(sh, name, [(0, 0.03), (0, 0.97)], 0.016, hexc(0x4B4E52), chest)
    for s in (1, -1):
        tape(sh, name, [(0.1 * s, 0.14), (0.062 * s, 0.34)], 0.013, hexc(0x8E9396) if name == "napper" else hexc(0xB9BABA), chest)


def napper():
    BLACK = hexc(0x1B1D20)
    lids, turned = [], lambda v: Vector((-v[0], v[1], -v[2]))

    def pose(p):
        r = math.radians
        # (over on the back: the figure looks up, its head away from where the feet stand)
        p.turn("pelvis", Vector((1, 0, 0)), r(-97))
        p.move("pelvis", B((0, 0.115, 0)) - (p.head("thigh_l") + p.head("thigh_r")) / 2)
        for q, e, x, z in (("l", 1, 0.13, 0.52), ("r", -1, -0.1, 0.66)):
            foot = B((x, 0.085, z))
            p.reach(f"thigh_{q}", f"calf_{q}", f"foot_{q}", foot, B((0.1 * e, 1, 0.1)))
            p.aim(f"foot_{q}", foot + B((0.2 * e, -0.45, 1)) * 0.1, f"ball_{q}")
        rest.nod(p, 12, 16, 0)
        rest.arm(p, "l", (0.085, 0.3, -0.2), (1, -0.1, 0.25), (-1, -0.12, 0.3), curl=20)
        rest.arm(p, "r", (-0.085, 0.318, -0.17), (-1, -0.1, 0.25), (1, -0.1, 0.3), curl=20)
        # (the shut lids: where the two eyes lie in the skull at rest, carried with it)
        skull = p.bones["head"]
        move = skull.matrix @ skull.bone.matrix_local.inverted()
        rise = skull.bone.head_local.z
        lids.extend((G(move @ Vector((0.0315 * e, -0.1325, rise + 0.0362))), G(move.to_3x3() @ Vector((0, 0, 1))), G(move.to_3x3() @ Vector((0, -1, 0)))) for e in (1, -1))
    sh = rest.dressed("napper", SEED + 3, rest.MAN, dict(shirt=BLACK, trousers=hexc(0x17181B), skin=SKIN, hair=hexc(0x33281F), shoes=hexc(0x2A211E)), 1.94, pose, dict(rest.SHARE, shirt=1250, trousers=900, skin=1300, hair=380, shoes=420))
    collar(sh, "napper", BLACK)
    jacket(sh, "napper")
    for at, up, out in ([turned(v) for v in lid] for lid in lids):
        side, tris, R, n = Vector((1, 0, 0)), [], 0.0165, 12
        ball_ = lambda a, b: at + (out * math.cos(a) * math.cos(b) + side * math.sin(a) * 1.12 + up * math.cos(a) * math.sin(b)) * R
        for i in range(n):
            for k in range(n):
                a0, a1, b0, b1 = (math.pi * (q / n - 0.5) * 0.98 for q in (i, i + 1, k, k + 1))
                quad = [ball_(a0, b0), ball_(a1, b0), ball_(a1, b1), ball_(a0, b1)]
                # (the lashes where the lids meet, low on the ball)
                tris.append((quad, sum(quad, Vector()) / 4 - at, hexc(0x3A2A22) if k == 3 and 1 < i < n - 2 else scale(SKIN, 0.93)))
        for quad, n_, tone in tris:
            worn(sh, "napper", [(quad[:3], n_), ([quad[0], *quad[2:]], n_)], tone)
    return sh


BARK, BARK_PALE = hexc(0x2E2821), hexc(0x7A7060)


def wood(sh, path, sides, ridge):
    """A limb with ridged bark along `path` [(place, radius)]: pale on the ridges, dark between."""
    rings = []
    for i, (at, rad) in enumerate(path):
        fore = (path[min(i + 1, len(path) - 1)][0] - path[max(i - 1, 0)][0]).normalized()
        u = fore.cross(Vector((0.3, 0.1, 1))).normalized()
        v = fore.cross(u)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            # (walnut bark: long ridges that wander and part, dark furrows between)
            wander = 1.6 * noise.noise(Vector((math.cos(a) * 1.5, at.y * 1.9, math.sin(a) * 1.5)))
            rough = (abs(math.sin(a * sides / 6 + wander)) - 0.62) * 0.9 + 0.35 * noise.noise(Vector((math.cos(a) * 5, at.y * 5, math.sin(a) * 5)))
            ring.append((at + (u * math.cos(a) + v * math.sin(a)) * rad * (1 + ridge * rough), mix(BARK, BARK_PALE, max(0.0, min(1.0, 0.5 + 1.5 * rough)))))
        rings.append(ring)
    for i, (one, two) in enumerate(zip(rings, rings[1:])):
        for k in range(sides):
            quad = [one[k], one[(k + 1) % sides], two[(k + 1) % sides], two[k]]
            sh.face([p for p, _ in quad], [c for _, c in quad], sum((p for p, _ in quad), Vector()) / 4 - path[i][0])


def boughs(rng):
    """The branches as paths, and the tips that leaves hang round: the same for the wood and the crown."""
    spread, tips = [], []
    for n in range(9):
        a, reach, high = n * 2.4 + rng.uniform(-0.3, 0.3), rng.uniform(2.3, 3.5), rng.uniform(3.3, 6.0)
        end = Vector((math.cos(a) * reach, high, math.sin(a) * reach))
        fork = Vector((0.06 * math.cos(a), 1.95 + 0.07 * n, 0.06 * math.sin(a)))
        mid = fork.lerp(end, 0.5) + Vector((rng.uniform(-0.4, 0.4), 0.55, rng.uniform(-0.4, 0.4)))
        path = [(fork.lerp(mid, t).lerp(mid.lerp(end, t), t), (0.05 * (1 - t) ** 6 + 0.115 * (1 - t) ** 1.1 + 0.016) * min(1.0, 0.45 + 2.2 * t)) for t in (k / 7 for k in range(8))]
        spread.append(path)
        tips.append((end, 0.85))
        for t in (0.5, 0.72, 0.9):
            root = path[round(t * 7)][0]
            out = Vector((rng.uniform(-1, 1), rng.uniform(-0.35, 0.7), rng.uniform(-1, 1))).normalized() * rng.uniform(0.7, 1.25)
            spread.append([(root, 0.03), (root + out * 0.5 + Vector((0, 0.08, 0)), 0.02), (root + out, 0.008)])
            tips.append((root + out, 0.75))
    tips += [(Vector((0, 6.1, 0)), 1.1), (Vector((0.9, 5.7, -0.7)), 1.0), (Vector((-0.8, 5.6, 0.8)), 1.0)]
    return spread, tips


def walnut():
    sh = Shape("walnut", SEED + 4)
    sh.rounded = True
    trunk = [(Vector((0.02 * math.sin(k), -0.5 + 0.14 * k, 0.02 * math.cos(k * 1.1))), 0.2 + 0.11 * math.exp(-max(0, 0.14 * k - 0.5) * 2.6) - 0.13 * smooth(17, 23, k)) for k in range(24)]
    wood(sh, trunk, 36, 0.1)
    for path in boughs(Shape("boughs", SEED + 5).rng)[0]:
        wood(sh, path, 9 if len(path) > 3 else 5, 0.08)
    return sh


def walnut_leaves():
    """One card for each leaf, hanging from its tip a little: the film hangs a whole leaf of seven on each."""
    sh = Shape("walnut_leaves", SEED + 6)
    LEAF, PALE = hexc(0x47561F), hexc(0xA39A2E)
    for at, rad in boughs(Shape("boughs", SEED + 5).rng)[1]:
        for _ in range(23):
            d = Vector((sh.rng.gauss(0, 1), sh.rng.gauss(0, 0.8), sh.rng.gauss(0, 1))).normalized() * rad * sh.rng.uniform(0.25, 1.0)
            c = at + d
            fore = (Vector((d.x, 0, d.z)).normalized() * 0.8 + Vector((sh.rng.gauss(0, 0.5), sh.rng.uniform(-0.9, 0.05), sh.rng.gauss(0, 0.5)))).normalized()
            side = fore.cross(Vector((sh.rng.gauss(0, 0.35), 1, sh.rng.gauss(0, 0.35)))).normalized()
            n, size = side.cross(fore), sh.rng.uniform(0.2, 0.29)
            n = n if n.y > 0 else -n
            # (a turning leaf more often at the crown's foot, as in the photo)
            tone = sh.jitter(mix(LEAF, PALE, sh.rng.random() ** (1.6 if c.y < 3.6 else 3.2)), 0.1)
            a, b, l, e = c - fore * size, c + fore * size - n * size * 0.35, c + side * size * 0.52 + n * 0.03, c - side * size * 0.52 + n * 0.03
            for tri in ([a, l, b], [a, b, e]):
                sh.face(tri, tone, n)
                sh.face([v - n * 0.004 for v in tri], scale(tone, 0.82), -n)
    return sh


def boulder(sh, at, size, tone):
    """A block split from a quarry's face: the hull of a few points, its edges worn."""
    rng = sh.rng
    bm = bmesh.new()
    for _ in range(15):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        box = Vector(tuple(max(-0.8, min(0.8, c * 1.25)) for c in d))
        bm.verts.new(Vector((box.x * size[0], box.y * size[1], box.z * size[2])))
    hull = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.delete(bm, geom=[v for v in {*hull["geom_interior"], *hull["geom_unused"]} if isinstance(v, bmesh.types.BMVert)], context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(14), verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(size) * 0.13, segments=1, affect="EDGES", profile=0.5)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    spin = Matrix.Rotation(rng.uniform(-0.35, 0.35), 3, "Y") @ Matrix.Rotation(rng.uniform(-0.14, 0.14), 3, "X")
    for f in bm.faces:
        tri = [Vector(at) + spin @ v.co for v in f.verts]
        # (pale and dry on top, dark and damp toward the water's level)
        tones = [scale(mix(tone, hexc(0x857D6F), 0.3 * max(0, f.normal.y)), (0.62 + 0.38 * smooth(-0.12, 0.14, p.y)) * (1 + 0.16 * noise.noise(p * 9))) for p in tri]
        sh.face(tri, tones, spin @ f.normal)
    bm.free()


def shore():
    sh = Shape("shore", SEED + 7)
    rng = sh.rng
    GREY, BROWN = hexc(0x47443F), hexc(0x564A3B)
    x = -3.0
    while x < 2.95:
        w = rng.uniform(0.6, 1.25)
        boulder(sh, (x + w / 2, rng.uniform(0.0, 0.07), rng.uniform(-0.15, 0.15)), (w * 0.66, rng.uniform(0.24, 0.38), rng.uniform(0.4, 0.62)), mix(GREY, BROWN, rng.random()))
        x += w * 0.84
    for _ in range(15):
        k = rng.uniform(0.1, 0.27)
        boulder(sh, (rng.uniform(-3, 3), -0.1, rng.uniform(-1.25, -0.5)), (k, k * 0.6, k * 0.85), scale(mix(GREY, BROWN, rng.random()), 0.9))
    return sh


MAKERS = dict(swan=swan, boat_bench=boat_bench, onlooker=onlooker, napper=napper, walnut=walnut, walnut_leaves=walnut_leaves, shore=shore)
VIEWS = {"swan": ((-1.5, 0.75, -1.5), (0, 0.4, 0.0)), "boat_bench": ((2.3, 1.35, -1.9), (-0.2, 0.6, 0)), "onlooker": ((1.9, 1.3, -1.7), (0, 0.72, -0.2)), "napper": ((1.0, 0.9, 0.0), (0, 0.25, 0.35)),
         "walnut": ((4, 2.6, -6.5), (0, 2.9, 0)), "walnut_leaves": ((5, 2.4, -8.5), (0, 3.9, 0)), "shore": ((1.4, 1.5, -3.6), (0, 0, 0))}

if __name__ == "__main__":
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    only = [n for n in os.environ.get("ONLY", "").split(",") if n]
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    shapes = [make() for n, make in MAKERS.items() if not only or n in only]
    common.reset(SEED)
    path = os.path.join(preview if only else os.path.join(common.ASSETS, "places"), "lake.glb")
    finish(path, shapes, SEED, BUDGET, reach=0.5, normals=True)
    weld(path)
    if not only:
        rest.rigged(path)
    if preview:
        previews(preview, VIEWS)
