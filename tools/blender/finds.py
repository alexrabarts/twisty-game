# Things found on the tour, each one node of assets/places/finds.glb, from the owner's photos as numbers and neutral
# words only (js/world/sights.js places them):
#   frame     the shield of steel on a post to stand in for a picture, red and white under years of stickers, and the
#             step across its post
#   faun      the bronze flute player who sits on a town's river wall, one foot on a white stone, with the wall under
#             him and a trough of flowers beside it
#   monument  the dark robed figure with raised hands on a concrete plinth
#   bunker    a fort's store dug into the hill: a round gable of cut granite with an open doorway, turf over its back
#   magazine  its neighbour: a low front of granite with two doors of worn riveted steel, turf on top
#
# Every node stands on its own origin, its front toward -z, the ground at y = 0. No name, no text and no maker's mark:
# the stickers are plain shapes.
#
#   blender --background --factory-startup --python tools/blender/finds.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

import common
from village_kit import Shape, finish, hexc, scale

SEED = 1905
BUDGET = 6000

RED = hexc(0xB4322C)
WHITE = hexc(0xDCDAD4)
STEEL = hexc(0x2E3032)
STICKERS = [hexc(c) for c in (0xE8E6E0, 0x1F2226, 0xD9A62B, 0x2B6FA3, 0xC4402F, 0x3E8F6B, 0xE8E6E0, 0x1F2226, 0xDB7A3A, 0x79B6D0)]
BRONZE = hexc(0x3C4A45)
BRONZE_WORN = hexc(0x5B6E66)
GRANITE = hexc(0x7E786C)
CONCRETE = hexc(0x76746A)
DARK = hexc(0x25282B)
# How far a sticker or a plate stands off what it lies on: less, and the two flicker from the road
LIFT = 0.015


def ball(sh, at, r, colour, rows=6, sides=9, squash=(1, 1, 1), vary=0.05):
    """A round body about `at`, its radius scaled along each axis by `squash`."""
    at = Vector(at)

    def p(i, n):
        a, b = math.pi * i / rows, 2 * math.pi * n / sides
        return Vector((math.sin(a) * math.cos(b) * squash[0], math.cos(a) * squash[1], math.sin(a) * math.sin(b) * squash[2])) * r + at

    for i in range(rows):
        for n in range(sides):
            quad = [p(i, n), p(i, n + 1), p(i + 1, n + 1), p(i + 1, n)]
            if i == 0:
                quad = [quad[0], quad[2], quad[3]]
            elif i == rows - 1:
                quad = quad[:3]
            sh.face(quad, sh.jitter(colour, vary), sum(quad, Vector()) / len(quad) - at)


def rock(sh, at, r):
    """A loose block: a lump with every corner pushed its own way, so no two sides match."""
    at, rows, sides = Vector(at), 4, 7
    push = [[sh.rng.uniform(0.72, 1.2) for _ in range(sides)] for _ in range(rows + 1)]

    def p(i, n):
        a, b = math.pi * i / rows, 2 * math.pi * (n % sides) / sides + 0.3 * i
        k = push[i][0 if i in (0, rows) else n % sides] * r
        return at + Vector((math.sin(a) * math.cos(b) * 1.25, math.cos(a) * 0.85, math.sin(a) * math.sin(b) * 0.9)) * k

    for i in range(rows):
        for n in range(sides):
            for tri in ([p(i, n), p(i, n + 1), p(i + 1, n + 1)], [p(i, n), p(i + 1, n + 1), p(i + 1, n)]):
                if (tri[1] - tri[0]).cross(tri[2] - tri[0]).length > 1e-5:
                    sh.face(tri, sh.jitter(GRANITE, 0.08, 0.02), sum(tri, Vector()) / 3 - at)


def limb(sh, points, colour, sides=8):
    """A limb through (point, radius) pairs, a ball at each joint."""
    for (a, ra), (b, rb) in zip(points, points[1:]):
        sh.tube(a, b, ra, rb, sh.jitter(colour, 0.05), sides=sides)
    for at, r in points:
        ball(sh, at, r * 1.02, colour, rows=4, sides=sides)


def sticker(sh, centre, along, up, out, w, h, colour, round_=False):
    """A flat plate that stands off the sheet: a disc or a card."""
    centre, along, up, out = (Vector(v) for v in (centre, along, up, out))
    if round_:
        pts = [centre + along * math.cos(t) * w / 2 + up * math.sin(t) * w / 2 for t in (2 * math.pi * n / 8 for n in range(8))]
    else:
        pts = [centre + along * (sx * w / 2) + up * (sy * h / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    sh.face(pts, colour, out)


def frame():
    """2.65 m high: the shield's ring 1.42 m across from 0.85 m up, open in the middle, a white band over it."""
    sh = Shape("frame", SEED)
    T = 0.02
    # The outline of the outside, from the top left round by the foot to the top right, and how wide the sheet is there
    outer = [(-0.71, 2.27), (-0.70, 1.9), (-0.68, 1.6), (-0.61, 1.33), (-0.47, 1.1), (-0.27, 0.94), (0.0, 0.85)]
    inner = [(-0.61, 2.02), (-0.61, 1.9), (-0.59, 1.62), (-0.53, 1.39), (-0.41, 1.18), (-0.24, 1.03), (0.0, 0.95)]
    ring = [(o, i) for o, i in zip(outer, inner)]
    ring += [((-o[0], o[1]), (-i[0], i[1])) for o, i in reversed(ring[:-1])]
    # Across the top the sheet is a deep band, bowed up in the middle
    top = [((-0.71 + 1.42 * n / 6, 2.27 + 0.13 * math.sin(math.pi * n / 6)), (-0.61 + 1.22 * n / 6, 2.02 + 0.06 * math.sin(math.pi * n / 6))) for n in range(7)]
    v = lambda q, z: Vector((q[0], q[1], z))
    for path in (ring, list(reversed(top))):
        for (o0, i0), (o1, i1) in zip(path, path[1:]):
            for z, out in ((-T, (0, 0, -1)), (T, (0, 0, 1))):
                sh.face([v(o0, z), v(o1, z), v(i1, z), v(i0, z)], sh.jitter(RED, 0.05), out)
            mid = Vector(((o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2 - 1.6, 0))
            sh.face([v(o0, -T), v(o1, -T), v(o1, T), v(o0, T)], WHITE, mid)
            sh.face([v(i0, -T), v(i1, -T), v(i1, T), v(i0, T)], WHITE, -mid)
            # Stickers all along it, on both sides, none over another (they would lie in one plane)
            along = Vector((o1[0] - o0[0], o1[1] - o0[1], 0))
            deep = Vector(((i0[0] + i1[0] - o0[0] - o1[0]) / 2, (i0[1] + i1[1] - o0[1] - o1[1]) / 2, 0))
            along.normalize()
            # (square to the length: at the top corners the inside edge starts lower than the outside)
            wide = abs(deep.x * along.y - deep.y * along.x)
            up = Vector((-along.y, along.x, 0))
            rows = 3 if wide > 0.15 else 1
            length = (o1[0] - o0[0]) * along.x + (o1[1] - o0[1]) * along.y
            count = max(2, round(length / 0.09))
            for z, out in ((-T - LIFT, (0, 0, -1)), (T + LIFT, (0, 0, 1))):
                for row in range(rows):
                    size = wide / rows * 0.86
                    for k in range(count):
                        t = 0.06 + 0.88 * (k + 0.5) / count
                        o = v(o0, z).lerp(v(o1, z), t)
                        across = Vector((along.y, -along.x, 0))
                        across = across if across.dot(deep) > 0 else -across
                        at = o + across * wide * (row + 0.5) / rows
                        # (the post stands before the foot of the ring, and the band's own stickers fill the corners)
                        if (abs(at.x) < 0.1 and at.y < 1) or (path is ring and at.y > 2):
                            continue
                        w = min(size, 0.72 * length / count) * sh.rng.uniform(0.8, 1)
                        sticker(sh, at, along, up, out, w, w * sh.rng.choice((0.6, 0.8, 0.95)), sh.jitter(sh.rng.choice(STICKERS), 0.1), sh.rng.random() < 0.5)
    # The white band that stands over it on two short arms
    arc = [(-0.5 + n / 6, 2.52 + 0.1 * math.sin(math.pi * n / 6)) for n in range(7)]
    for a, b in zip(arc, arc[1:]):
        for z, out in ((-T, (0, 0, -1)), (T, (0, 0, 1))):
            sh.face([v(a, z), v(b, z), v((b[0], b[1] + 0.1), z), v((a[0], a[1] + 0.1), z)], WHITE, out)
        sh.face([v(a, -T), v(b, -T), v(b, T), v(a, T)], WHITE, (0, -1, 0))
        sh.face([v((a[0], a[1] + 0.1), -T), v((b[0], b[1] + 0.1), -T), v((b[0], b[1] + 0.1), T), v((a[0], a[1] + 0.1), T)], WHITE, (0, 1, 0))
        for z, out in ((-T - LIFT, (0, 0, -1)), (T + LIFT, (0, 0, 1))):
            at = v(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.05), z)
            sticker(sh, at, (1, 0, 0), (0, 1, 0), out, 0.09, 0.06, sh.jitter(sh.rng.choice(STICKERS), 0.1), sh.rng.random() < 0.5)
    for s in (-1, 1):
        sh.beam((s * 0.5, 2.53, 0), (s * 0.58, 2.3, 0), (0.07, 0.03), WHITE)
        sh.face([v((s * 0.5, 2.52), -T), v((s * 0.5, 2.62), -T), v((s * 0.5, 2.62), T), v((s * 0.5, 2.52), T)], WHITE, (s, 0, 0))
    # The post and the step across it
    sh.box((-0.06, -0.3, -0.05), (0.06, 0.855, 0.05), STEEL, vary=0.04, skip=("-y",))
    sh.box((-0.36, 0.3, -0.12), (0.36, 0.33, 0.12), scale(STEEL, 1.5))
    for n in range(5):
        y = 0.14 + n * 0.14
        if abs(y - 0.315) < 0.06:
            continue
        for z, out in ((-0.05 - LIFT, (0, 0, -1)), (0.05 + LIFT, (0, 0, 1))):
            sticker(sh, (0, y, z), (1, 0, 0), (0, 1, 0), out, 0.085, 0.06, sh.jitter(sh.rng.choice(STICKERS), 0.1), n % 2 == 0)
    return sh


def wall(sh, x0, x1):
    """The river wall: a step of granite to sit on, a lower one before it, rubble under both."""
    x = x0
    while x < x1 - 0.01:
        e = min(x1, x + sh.rng.uniform(0.8, 1.2))
        if x1 - e < 0.4:
            e = x1
        sh.box((x + 0.006, 0.62, 0.1), (e - 0.006, 1.0, 0.62), GRANITE, vary=0.07, skip=("-y",))
        x = e
    x = x0
    while x < x1 - 0.01:
        e = min(x1, x + sh.rng.uniform(1.0, 1.5))
        if x1 - e < 0.5:
            e = x1
        sh.box((x + 0.006, 0.5, -0.36), (e - 0.006, 0.66, 0.094), scale(GRANITE, 1.06), vary=0.05, skip=("-y",))
        x = e
    for row in range(6):
        x = x0
        while x < x1 - 0.01:
            e = min(x1, x + sh.rng.uniform(0.3, 0.6))
            if x1 - e < 0.18:
                e = x1
            y = -1.3 + row * 0.3
            sh.box((x + 0.01, y + 0.01, -0.3 - 0.012 * sh.rng.random()), (e - 0.01, y + 0.29, 0.6), sh.jitter(scale(GRANITE, 0.8), 0.14, 0.03), skip=("-y", "+y"))
            x = e


def faun():
    """He sits facing -z, his knees up and wide, both hands at a flute held out to his right."""
    sh = Shape("faun", SEED + 1)
    wall(sh, -2.4, 2.4)
    seat = 1.0
    hip = Vector((0, seat + 0.1, 0.32))
    ball(sh, hip, 0.17, BRONZE, squash=(1.1, 0.72, 1.0))
    # The trunk leans a little forward: belly, ribs, shoulders
    sh.tube(hip, (0, seat + 0.36, 0.3), 0.165, 0.185, BRONZE, sides=12)
    sh.tube((0, seat + 0.36, 0.3), (0, seat + 0.58, 0.26), 0.185, 0.165, sh.jitter(BRONZE, 0.05), sides=12)
    ball(sh, (0, seat + 0.57, 0.26), 0.165, BRONZE, squash=(1.35, 0.55, 0.9))
    sh.tube((0, seat + 0.6, 0.25), (0, seat + 0.72, 0.21), 0.055, 0.05, BRONZE)
    head = Vector((0, seat + 0.81, 0.19))
    ball(sh, head, 0.105, BRONZE_WORN, rows=7, sides=10, squash=(0.88, 1.12, 1.0))
    ball(sh, head + Vector((0, 0.045, 0.02)), 0.112, scale(BRONZE, 0.85), rows=6, sides=9, squash=(0.95, 0.9, 1.0), vary=0.16)
    sh.tube(head + Vector((0, -0.01, -0.09)), head + Vector((0, -0.03, -0.125)), 0.02, 0.012, BRONZE_WORN, sides=5)
    for s in (-1, 1):
        sh.tube(head + Vector((s * 0.06, 0.12, -0.03)), head + Vector((s * 0.072, 0.146, -0.034)), 0.02, 0.008, BRONZE_WORN, sides=6)
        ball(sh, head + Vector((s * 0.095, 0.0, 0.01)), 0.028, BRONZE, rows=4, sides=6, squash=(0.5, 1.2, 0.8))
    # The flute runs from his mouth out to his right (+x is his right: he looks along -z)
    lip = head + Vector((0, -0.055, -0.115))
    sh.tube(lip + Vector((-0.07, 0, 0)), lip + Vector((0.5, -0.02, 0.0)), 0.012, 0.012, scale(BRONZE_WORN, 0.9), sides=6)
    for shoulder, elbow, hand in (((0.19, seat + 0.57, 0.26), (0.36, seat + 0.36, 0.06), (0.35, lip.y - 0.045, lip.z - 0.03)),
                                  ((-0.19, seat + 0.57, 0.26), (-0.2, seat + 0.33, 0.02), (0.13, lip.y - 0.045, lip.z - 0.035))):
        limb(sh, [(shoulder, 0.066), (elbow, 0.046), (hand, 0.031)], BRONZE)
        ball(sh, hand, 0.042, BRONZE_WORN, rows=4, sides=6, squash=(0.9, 1.3, 0.8))
        for f in range(4):
            x = hand[0] - 0.03 + f * 0.02
            sh.tube((x, hand[1] + 0.02, hand[2] - 0.02), (x, hand[1] + 0.075, hand[2] + 0.01), 0.009, 0.007, BRONZE_WORN, sides=5)
    # His right leg stands on the step, his left lies across it with the foot on the white stone
    limb(sh, [((0.1, seat + 0.1, 0.28), 0.1), ((0.3, seat + 0.27, -0.12), 0.072), ((0.13, 0.98, -0.19), 0.066), ((0.02, 0.86, -0.2), 0.042)], BRONZE)
    limb(sh, [((-0.1, seat + 0.1, 0.28), 0.1), ((-0.22, seat + 0.34, -0.06), 0.072), ((-0.19, 1.1, -0.06), 0.068), ((-0.14, 0.76, -0.1), 0.042)], BRONZE)
    for heel, toe in (((0.03, 0.85, -0.17), (-0.13, 0.84, -0.27)), ((-0.14, 0.72, -0.08), (-0.18, 0.69, -0.27))):
        sh.tube(heel, toe, 0.04, 0.032, BRONZE_WORN, sides=7)
        ball(sh, toe, 0.034, BRONZE_WORN, rows=4, sides=6, squash=(1.3, 0.7, 1.0))
        ball(sh, heel, 0.042, BRONZE_WORN, rows=4, sides=6)
    ball(sh, (-0.04, 0.73, -0.24), 0.1, hexc(0xA9A497), rows=6, sides=10, squash=(1.7, 0.75, 0.95), vary=0.04)
    # The trough of flowers on the wall
    sh.box((-1.75, 1.0, 0.2), (-1.05, 1.42, 0.56), hexc(0x7A4A2A), vary=0.05, skip=("-y",))
    sh.box((-1.72, 1.42, 0.23), (-1.08, 1.425, 0.53), hexc(0x33261C), skip=("-y",))
    for n in range(190):
        x, z, y = sh.rng.uniform(-1.78, -1.02), sh.rng.uniform(0.16, 0.6), 1.42 + 0.4 * sh.rng.random() ** 1.6
        colour = sh.jitter(hexc(0x4C6A33), 0.2) if n % 3 else sh.jitter(sh.rng.choice((hexc(0xE2A21E), hexc(0x9478B4))), 0.1)
        size = 0.055 if n % 3 else 0.045
        a, lean = sh.rng.uniform(0, 6.28), sh.rng.uniform(0.2, 0.9)
        u = Vector((math.cos(a), 0, math.sin(a)))
        w = Vector((-math.sin(a) * lean, math.sqrt(1 - lean * lean), math.cos(a) * lean))
        c = Vector((x, y, z))
        out = u.cross(w)
        for k in (1, -1):
            sh.face([c - u * size + out * 0.001 * k, c - w * size + out * 0.001 * k, c + u * size + out * 0.001 * k, c + w * size + out * 0.001 * k], colour, out * k)
    return sh


def monument():
    """4.1 m high: a plinth of concrete 2.4 m wide, and on it the figure in a long robe, hands raised to the face."""
    sh = Shape("monument", SEED + 2)
    sh.box((-1.2, -0.6, -0.8), (1.2, 1.05, 0.8), CONCRETE, skip=("-y", "+y"), vary=0.04)
    sh.box((-1.24, 1.05, -0.84), (1.24, 1.13, 0.84), scale(CONCRETE, 0.9), vary=0.04)
    # (a blank plate: its words are left out)
    sh.box((0.6, 0.25, -0.815), (1.05, 0.85, -0.8), hexc(0xCFCDC6), skip=("+z",))
    foot = 1.13
    for s in (-1, 1):
        sh.tube((s * 0.14, foot, 0.0), (s * 0.13, foot + 0.4, 0.02), 0.09, 0.1, DARK)
        ball(sh, (s * 0.15, foot + 0.05, -0.1), 0.1, DARK, rows=4, sides=7, squash=(0.8, 0.5, 1.6))
    # The robe in folds: rings of points whose radius swings with the angle
    rings = [(0.32, 0.47, 0.34), (0.75, 0.45, 0.33), (1.25, 0.41, 0.31), (1.75, 0.4, 0.3), (2.1, 0.42, 0.29), (2.3, 0.3, 0.22), (2.4, 0.13, 0.12)]
    sides = 22

    def p(k, n):
        y, rx, rz = rings[k]
        a = 2 * math.pi * n / sides
        fold = 1 + (0.09 if n % 2 else -0.05) * (1 - k / 6)
        return Vector((math.cos(a) * rx * fold, foot + y, math.sin(a) * rz * fold))

    for k in range(len(rings) - 1):
        for n in range(sides):
            quad = [p(k, n), p(k, n + 1), p(k + 1, n + 1), p(k + 1, n)]
            c = sum(quad, Vector()) / 4
            sh.face(quad, sh.jitter(DARK, 0.14), (c.x, 0.05, c.z))
    sh.face([p(0, n) for n in range(sides)], scale(DARK, 0.6), (0, -1, 0))
    head = Vector((0, foot + 2.62, -0.04))
    ball(sh, head, 0.2, DARK, rows=6, sides=10, squash=(0.85, 1.2, 1.0), vary=0.12)
    for s in (-1, 1):
        limb(sh, [((s * 0.36, foot + 2.12, 0.0), 0.15), ((s * 0.44, foot + 1.72, -0.26), 0.13), ((s * 0.3, foot + 2.4, -0.3), 0.08)], DARK)
        ball(sh, (s * 0.28, foot + 2.56, -0.3), 0.1, scale(DARK, 1.2), rows=5, sides=7, squash=(0.6, 1.5, 0.8))
        # Its wide sleeve hangs from the forearm
        sh.face([(s * 0.44, foot + 1.6, -0.2), (s * 0.34, foot + 2.3, -0.24), (s * 0.4, foot + 1.55, 0.06)], DARK, (s, 0, 0))
        sh.face([(s * 0.44, foot + 1.6, -0.2), (s * 0.34, foot + 2.3, -0.24), (s * 0.4, foot + 1.55, 0.06)], DARK, (-s, 0, 0))
    return sh


TURF = [hexc(c) for c in (0x6A6140, 0x5E5C38, 0x736846, 0x545734)]


def mound(sh, arch, z0, z1, foot, lift=0.32, deep=-1.6):
    """Turf over the back of a front whose outline is `arch`, (x, y) from its left foot to its right: a mat `lift` thick
    that spreads `foot` metres wider at the ground, and runs down into the hill behind."""
    rows, wide = 10, abs(arch[0][0])
    # Twice as fine along the outline as the front needs, so the turf is a surface and not a few big plates
    arch = [q for a, b in zip(arch, arch[1:]) for q in (a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))] + [arch[-1]]
    n = len(arch) - 1

    def p(i, k):
        t = k / rows
        x, y = arch[i]
        side = x / wide
        low = max(0, 1 - max(y, 0) / 1.5)
        wob = 0.09 * math.sin(i * 2.3 + k * 1.7) + 0.07 * math.sin(i * 0.9 - k * 2.6) if 0 < k < rows else 0
        # The back sinks into the hill, so the mat has no far edge to see
        return Vector((x + side * (0.2 + foot * low * (0.35 + 0.65 * min(1, t * 2))), max(deep, y + lift + wob - t * t * max(0, y + 0.6)), z0 + (z1 - z0) * t))

    for k in range(rows):
        for i in range(n):
            quad = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
            c = sum(quad, Vector()) / 4
            sh.face(quad, sh.jitter(sh.rng.choice(TURF), 0.06), (c.x, 1.2, 0))
    # The mat's own front edge, from the stone to the top of the turf
    for i in range(n):
        a, b = arch[i], arch[i + 1]
        quad = [Vector((a[0] * 0.93, a[1] - 0.16, z0)), Vector((b[0] * 0.93, b[1] - 0.16, z0)), p(i + 1, 0), p(i, 0)]
        sh.face(quad, sh.jitter(scale(sh.rng.choice(TURF), 0.7), 0.1), (0, 0, -1))
    # The banks at each side, down to the ground before the front
    for i, s in ((0, -1), (n, 1)):
        a = p(i, 0)
        sh.face([a, p(i, 1), Vector((a.x + s * 1.6, deep, z0 + 0.6))], sh.jitter(TURF[0], 0.1), (s, 0.6, -1))


def front(sh, half, z0, z1, top, holes, low=-1.6, rise=0.31):
    """Courses of cut granite between -half(y) and half(y), with gaps where `holes` (x0, y0, x1, y1) lie."""
    y = low
    while y < top - 0.05:
        h = min(rise, top - y)
        w = half(y + h / 2)
        cuts = sorted((max(-w, a), min(w, c)) for a, b, c, d in holes if b < y + h * 0.5 < d)
        spans, x = [], -w
        for a, c in cuts:
            spans.append((x, a))
            x = c
        spans.append((x, w))
        for a, c in spans:
            x = a
            while x < c - 0.02:
                e = min(c, x + sh.rng.uniform(0.45, 0.95))
                if c - e < 0.25:
                    e = c
                proud = 0.03 * sh.rng.random()
                sh.box((x + 0.008, y + 0.008, z0 - proud), (e - 0.008, y + h - 0.008, z1), sh.jitter(GRANITE, 0.13, 0.03))
                x = e
        y += h


def bunker():
    """4.6 m across the gable, 3.4 m high, 7 m from front to back, its middle at the origin."""
    sh = Shape("bunker", SEED + 3)
    F = -3.5
    half = lambda y: 2.3 if y < 1.6 else 2.3 * math.sqrt(max(0, 1 - ((y - 1.6) / 1.85) ** 2))
    door, slot = (-0.1, -1.6, 0.85, 1.85), (-0.95, 0.75, -0.68, 1.0)
    front(sh, half, F, F + 0.5, 3.4, [door, slot])
    sh.box((-0.35, 1.86, F - 0.05), (1.1, 2.14, F + 0.45), scale(GRANITE, 1.08), vary=0.05)
    # The dark behind the doorway and the slot, and the mortar between the stones
    sh.box((-1.0, -1.6, F + 0.42), (0.9, 1.9, F + 0.46), hexc(0x0D0E0E), skip=("+z", "+x", "-x", "+y", "-y"))
    arch = [(-2.3, -1.6), (-2.3, 0.0), (-2.3, 1.0)]
    arch += [(-2.3 * math.cos(t), 1.6 + 1.85 * math.sin(t)) for t in (math.pi * k / 12 for k in range(13))]
    arch += [(2.3, 1.0), (2.3, 0.0), (2.3, -1.6)]
    mound(sh, arch, F - 0.07, 3.5, 1.7)
    # Loose blocks where the bank meets the gable
    for x, y, z, r in ((-2.9, 0.35, F - 0.5, 0.75), (2.9, 0.2, F - 0.35, 0.6), (-3.7, 0.0, F + 0.2, 0.5)):
        rock(sh, (x, y - 0.5, z), r * 1.15)
    return sh


def magazine():
    """3.8 m across, 2.5 m high: two doors 0.8 m wide and 1.95 m high in a frame of dressed stone."""
    sh = Shape("magazine", SEED + 4)
    F = -2.5
    front(sh, lambda y: 1.9, F, F + 0.45, 2.36, [(-1.12, -1.6, 1.12, 2.03), (-1.31, 2.03, 1.31, 2.4)])
    for s in (-1, 1):
        sh.box((min(s * 0.8, s * 1.11), -1.6, F - 0.05), (max(s * 0.8, s * 1.11), 2.02, F + 0.4), scale(GRANITE, 1.08), vary=0.05)
    sh.box((-1.3, 2.03, F - 0.06), (1.3, 2.36, F + 0.4), scale(GRANITE, 1.1), vary=0.05)
    sh.box((-2.05, 2.37, F - 0.16), (-0.01, 2.6, F + 0.5), GRANITE, vary=0.06)
    sh.box((0.01, 2.37, F - 0.16), (2.05, 2.6, F + 0.5), GRANITE, vary=0.06)
    sh.box((-0.8, -1.6, F + 0.1), (0.8, 0.05, F + 0.4), scale(GRANITE, 0.75))
    steel, rust = hexc(0x8C9094), hexc(0x7A4A30)
    z = F + 0.16
    for s in (-1, 1):
        x0, x1 = (0.012, 0.79) if s > 0 else (-0.79, -0.012)
        # Each leaf in bands, rust low down and along the edges
        for k in range(6):
            y0, y1 = 0.06 + k * 0.325, 0.06 + (k + 1) * 0.325
            sh.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], sh.jitter(steel if k else scale(rust, 1.3), 0.12), (0, 0, -1))
        for a, b in ((x0, x0 + 0.07), (x1 - 0.07, x1)):
            sh.box((a, 0.06, z - 0.026), (b, 2.01, z), sh.jitter(scale(steel, 1.15), 0.08), skip=("+z",))
            for r in range(9):
                sticker(sh, ((a + b) / 2, 0.2 + r * 0.21, z - 0.026 - LIFT), (1, 0, 0), (0, 1, 0), (0, 0, -1), 0.03, 0.03, rust if r % 3 == 0 else scale(steel, 0.8), True)
        mid = (x0 + x1) / 2
        sh.box((mid - 0.17, 1.5, z - 0.03), (mid + 0.17, 1.83, z), hexc(0x5E4A3C), skip=("+z",))
        sticker(sh, (mid, 1.665, z - 0.03 - LIFT), (1, 0, 0), (0, 1, 0), (0, 0, -1), 0.28, 0.27, hexc(0x151617))
        sticker(sh, (mid, 1.0, z - 0.026), (1, 0, 0), (0, 1, 0), (0, 0, -1), 0.07, 0.07, rust, True)
    sh.beam((0.06, 0.78, z - 0.05), (0.2, 0.74, z - 0.05), (0.025, 0.025), rust)
    arch = [(-2.0, -1.6), (-2.0, 0.4), (-2.0, 1.6), (-1.9, 2.42), (-1.0, 2.6), (0, 2.62), (1.0, 2.6), (1.9, 2.42), (2.0, 1.6), (2.0, 0.4), (2.0, -1.6)]
    mound(sh, arch, F + 0.3, 2.5, 1.5, lift=0.22)
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    os.makedirs(out, exist_ok=True)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "finds.glb"), [frame(), faun(), monument(), bunker(), magazine()], SEED, BUDGET, reach=0.7)
    if preview:
        from bike_kit import render
        os.makedirs(preview, exist_ok=True)
        views = {"frame": ((1.2, 1.6, -4.2), (0, 1.35, 0)), "faun": ((1.3, 2.1, -2.8), (-0.2, 1.3, 0.2)), "monument": ((3.0, 2.0, -7.0), (0, 2.0, 0)),
                 "bunker": ((-3.0, 2.2, -11.5), (0, 1.5, -2)), "magazine": ((2.0, 1.9, -8.0), (0, 1.2, -2))}
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for mat in bpy.data.materials:
            if not mat.use_nodes:
                continue
            nodes = mat.node_tree.nodes
            colour = nodes.new("ShaderNodeVertexColor")
            colour.layer_name = "colour"
            mat.node_tree.links.new(colour.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
        for obj in objects:
            for other in objects:
                other.hide_render = other is not obj
            eye, target = views[obj.name]
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}.png"), eye, target, lens=40)
