# Things found on the tour, each one node of assets/places/finds.glb, from the owner's photos as numbers and neutral
# words only (js/world/sights.js places them):
#   frame     the shield of steel on a post to stand in for a picture, red and white under years of stickers, and the
#             step across its post
#   faun      the bronze flute player who sits on a town's river wall, one foot on a white stone, with the wall under
#             him and a trough of flowers beside it
#   monument  the dark robed figure with raised hands on a concrete plinth
#   bunker    a fort's store dug into the hill: a round gable of cut granite with an open doorway, turf over its back
#   magazine  its neighbour: a low front of granite with two doors of worn riveted steel, turf on top
#   casemate  a fort's long low barracks: a front of big grey ashlar with a row of small windows, a pale edge of concrete
#             and a roof of turf that runs back into the hill;  casemate_low  the short one before it, turf nearly to its foot
#   slabs     pale granite the ice rubbed smooth, five low backs of it that come out of the grass
#   garage    a valley garage's hut of weathered planks under a wide slate roof on slanting struts: a picture banner, a
#             plank door, a blue air pump with its coiled hose, a glazed noticeboard, a bin, a tarpaulin on a frame beside
#   gloves    a pair of gloves on the ground;  kneeler  the rider bent over a bike that lies on its side
#   gunpit    an open gun position: walls of concrete capped with rough granite, turf at their backs
#   sleeper   a rider asleep on a long bench;  hiker  someone in black on a slab, looking at the valley
#   mast_*    a white flag mast with a flag: the white cross, the half white half red one with stars, the bull's head
#   airshaft  the vent of a road tunnel: a long tilted beam of raw concrete out of the hill, a pale tower over its root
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
from village_kit import Frame, Shape, finish, hexc, scale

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


def rock(sh, at, r, tone=GRANITE):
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
                    sh.face(tri, sh.jitter(tone, 0.08, 0.02), sum(tri, Vector()) / 3 - at)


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
    """What the town's river wall takes for him, on the wall the game builds there (1.4 m high, its top 0.32 m thick at
    y 0.94, a ledge before it at y 0.15): slabs on its top to sit on, and a course of granite on its ledge for his feet."""
    x = x0
    while x < x1 - 0.01:
        e = min(x1, x + sh.rng.uniform(0.8, 1.2))
        if x1 - e < 0.4:
            e = x1
        sh.box((x + 0.004, 0.9, 0.05), (e - 0.004, 1.0, 0.45), GRANITE, vary=0.07)
        x = e
    x = x0
    while x < x1 - 0.01:
        e = min(x1, x + sh.rng.uniform(1.0, 1.5))
        if x1 - e < 0.5:
            e = x1
        sh.box((x + 0.004, 0.5, -0.34), (e - 0.004, 0.66, 0.12), scale(GRANITE, 1.06), vary=0.05)
        x = e
    x = x0
    while x < x1 - 0.01:
        e = min(x1, x + sh.rng.uniform(0.3, 0.6))
        if x1 - e < 0.18:
            e = x1
        sh.box((x + 0.008, 0.08, -0.3 - 0.012 * sh.rng.random()), (e - 0.008, 0.5, 0.12), sh.jitter(GRANITE, 0.14, 0.03), skip=("-y", "+y"))
        x = e


def faun_wall():
    """The corner of the river wall between the bridge's and the lane's: 1.9 m of it, its slab at the height of his."""
    sh = Shape("faun_wall", SEED + 21)
    for row in range(13):
        x, y = -0.95, -2.96 + row * 0.3
        while x < 0.94:
            e = min(0.95, x + sh.rng.uniform(0.3, 0.55))
            if 0.95 - e < 0.18:
                e = 0.95
            sh.box((x + 0.006, y + 0.006, -0.16), (e - 0.006, y + 0.294, 0.16), sh.jitter(hexc(0x87837A), 0.16, 0.04), skip=("-y", "+y"))
            x = e
    sh.box((-0.97, 0.93, -0.2), (0.97, 1.0, 0.2), GRANITE, vary=0.05)
    return sh


def faun():
    """He sits facing -z, his knees up and wide, both hands at a flute held out to his right."""
    sh = Shape("faun", SEED + 1)
    wall(sh, -2.3, 0.94)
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
    sh.box((-1.75, 1.0, 0.08), (-1.05, 1.42, 0.42), hexc(0x7A4A2A), vary=0.05, skip=("-y",))
    sh.box((-1.72, 1.42, 0.11), (-1.08, 1.425, 0.39), hexc(0x33261C), skip=("-y",))
    for n in range(190):
        x, z, y = sh.rng.uniform(-1.78, -1.02), sh.rng.uniform(0.04, 0.46), 1.42 + 0.4 * sh.rng.random() ** 1.6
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


TURF = [hexc(c) for c in (0x565040, 0x514F3C, 0x5A5341, 0x4E4E3B)]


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
            sh.face(quad, sh.jitter(TURF[1], 0.04), (c.x, 1.2, 0))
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


# The old forts' stone, weathered brown-grey, and the dry grass of the pass on their roofs
FORT = hexc(0x6B6252)
DRY = [hexc(c) for c in (0x594D30, 0x53492D, 0x5D5131, 0x4F462D)]


def ashlar(sh, x0, x1, z, low, top, holes, rise=0.42):
    """A front of big squared stones as one skin: the stones, their joints darker behind, and a dark room in each hole
    (x0, y0, x1, y1) under a pale lintel."""
    sh.face([(x0, low, z + 0.08), (x1, low, z + 0.08), (x1, top, z + 0.08), (x0, top, z + 0.08)], scale(FORT, 0.72), (0, 0, -1))
    y = low
    while y < top - 0.05:
        h = min(rise, top - y)
        cuts = sorted((a, c) for a, b, c, d in holes if b < y + h / 2 < d)
        spans, x = [], x0
        for a, c in cuts:
            spans.append((x, a))
            x = c
        spans.append((x, x1))
        for a, c in spans:
            x = a
            while x < c - 0.02:
                e = min(c, x + sh.rng.uniform(0.7, 1.35))
                if c - e < 0.35:
                    e = c
                out = z - 0.03 * sh.rng.random()
                sh.face([(x + 0.015, y + 0.015, out), (e - 0.015, y + 0.015, out), (e - 0.015, y + h - 0.015, out), (x + 0.015, y + h - 0.015, out)], sh.jitter(FORT, 0.13, 0.05), (0, 0, -1))
                x = e
        y += h
    for a, b, c, d in holes:
        sh.face([(a, b, z - 0.032), (c, b, z - 0.032), (c, d, z - 0.032), (a, d, z - 0.032)], hexc(0x0F1010), (0, 0, -1))
        sh.box((a - 0.18, d, z - 0.09), (c + 0.18, d + 0.2, z), scale(FORT, 1.2), skip=("+z",), vary=0.05)
        if b > 0.4:
            sh.box((a - 0.1, b - 0.12, z - 0.1), (c + 0.1, b, z), scale(FORT, 1.15), skip=("+z",), vary=0.05)


def turf_roof(sh, x0, x1, z0, z1, top, lift, foot):
    """A mat of turf over a long low building: domed a little, down into the hill behind and to the ground at its ends."""
    cols, rows = max(8, round((x1 - x0) / 1.1)), 9

    def p(i, k):
        t, u = k / rows, i / cols
        end = min(u, 1 - u) * (x1 - x0)
        dome = lift * min(1, end / 2.5) * math.sin(math.pi * min(1, 0.12 + t * 0.9)) + 0.07 * math.sin(i * 1.9 + k * 1.3) + 0.05 * math.sin(i * 0.7 - k * 2.2)
        fall = max(0, (t - 0.55) / 0.45)
        return Vector((x0 + (x1 - x0) * u, top + dome - fall * fall * (top + 1.2), z0 + (z1 - z0) * t))

    def side(s, k, down):
        a = p(0 if s < 0 else cols, k)
        return Vector((a.x + s * foot * down, a.y + (-1.6 - a.y) * down, a.z))

    for k in range(rows):
        for i in range(cols):
            quad = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
            sh.face(quad, sh.jitter(DRY[(i * 7 + k * 3) % 4], 0.05), (0, 1, 0))
        for s in (-1, 1):
            for d in range(3):
                quad = [side(s, k, d / 3), side(s, k + 1, d / 3), side(s, k + 1, (d + 1) / 3), side(s, k, (d + 1) / 3)]
                if (quad[1] - quad[0]).cross(quad[2] - quad[0]).length > 1e-4:
                    sh.face(quad, sh.jitter(DRY[(d + k) % 4], 0.06), (s, 0.7, 0))
    # Its shaggy front edge over the stone
    for i in range(cols):
        a, b = p(i, 0), p(i + 1, 0)
        sh.face([a, b, Vector((b.x, top - 0.02 - 0.08 * (i % 3 == 1), z0 - 0.03)), Vector((a.x, top - 0.02 - 0.08 * (i % 3 == 2), z0 - 0.03))], sh.jitter(scale(DRY[i % 4], 0.75), 0.1), (0, 0, -1))
    for s in (-1, 1):
        sh.face([side(s, 0, 0), side(s, 0, 1), Vector((side(s, 0, 0).x, -1.6, z0))], sh.jitter(DRY[0], 0.05), (0, 0, -1))


def casemate():
    """26 m long, 3.3 m to the edge of its roof, its front on z = -3.5."""
    sh = Shape("casemate", SEED + 18)
    F, half = -3.5, 13.0
    holes = [(x, 1.35, x + 0.75, 2.2) for x in (-11.6, -9.3, -7.0, -4.7, 0.9, 3.2, 5.5, 7.8)] + [(-2.0, -1.6, -0.9, 2.05), (10.1, -1.6, 11.2, 2.05)]
    ashlar(sh, -half, half, F, -1.6, 3.0, holes)
    sh.box((-half - 0.1, 3.0, F - 0.3), (half + 0.1, 3.28, F + 0.4), scale(CONCRETE, 0.95), vary=0.05)
    turf_roof(sh, -half, half, F - 0.12, 7.5, 3.3, 0.5, 3.4)
    for x in (-6.2, 4.6):
        sh.box((x - 0.28, 3.1, -1.6), (x + 0.28, 4.35, -1.04), scale(FORT, 0.9), skip=("-y", "+y"), vary=0.06)
        sh.box((x - 0.36, 4.35, -1.68), (x + 0.36, 4.47, -0.96), scale(CONCRETE, 0.9), vary=0.05)
    return sh


def casemate_low():
    """9 m long, 2.3 m to the edge of its roof, its front on z = -2.2."""
    sh = Shape("casemate_low", SEED + 19)
    F, half = -2.2, 4.5
    ashlar(sh, -half, half, F, -1.6, 2.0, [(-3.5, 1.0, -2.8, 1.65), (-1.6, 1.0, -0.9, 1.65), (0.9, 1.0, 1.6, 1.65), (2.7, -1.6, 3.7, 1.7)], rise=0.36)
    sh.box((-half - 0.1, 2.0, F - 0.28), (half + 0.1, 2.24, F + 0.4), scale(CONCRETE, 0.95), vary=0.05)
    turf_roof(sh, -half, half, F - 0.1, 4.2, 2.26, 0.4, 1.8)
    return sh


def slabs():
    """Five low backs of pale granite round the origin, which is left free (a plinth of 2.4 m stands there)."""
    sh = Shape("slabs", SEED + 20)
    TONE = scale(hexc(0xA39E92), 0.62)
    rows, sides = 6, 20
    for cx, cz, long, wide, high, turn in ((-3.4, -0.7, 2.7, 1.0, 0.5, 0.12), (2.6, -1.2, 1.3, 0.8, 0.42, -0.3), (-1.2, -2.7, 1.5, 0.75, 0.38, 0.35), (3.6, -4.4, 1.7, 0.95, 0.55, 0.2), (-0.2, 1.6, 2.2, 0.8, 0.45, -0.15)):
        a, b = sh.rng.uniform(0, 6), sh.rng.uniform(0, 6)

        def p(i, n):
            t, u = 0.5 * math.pi * i / rows, 2 * math.pi * (n % sides) / sides
            r = math.sin(t) * (1 + 0.12 * math.sin(2 * u + a) + 0.09 * math.sin(5 * u + b))
            x, z = math.cos(u) * r * long, math.sin(u) * r * wide
            # (its sides lean, and go into the grass at a slant: upright they were cut like a cake's)
            y = high * (math.cos(t) * 1.25 - 0.25) * (1 + 0.45 * x / long) - 0.07 * math.sin(3.1 * x + b) * math.cos(t) + 0.04 * math.sin(6.3 * z + a) * math.cos(t) - 0.03
            return Vector((cx + x * math.cos(turn) + z * math.sin(turn), y, cz - x * math.sin(turn) + z * math.cos(turn)))

        for i in range(rows):
            for n in range(sides):
                for tri in ([p(i, n), p(i, n + 1), p(i + 1, n + 1)], [p(i, n), p(i + 1, n + 1), p(i + 1, n)]):
                    if (tri[1] - tri[0]).cross(tri[2] - tri[0]).length > 1e-5:
                        c = sum(tri, Vector()) / 3
                        sh.face(tri, sh.jitter(scale(TONE, (0.9 if i == rows - 1 else 1) * (0.95 + 0.07 * math.sin(0.9 * n + a) * math.sin(1.1 * i + b))), 0.025, 0.012), Vector((c.x - cx, c.y + 0.5, c.z - cz)))
    return sh


def garage():
    """9.6 m along the yard, 7.4 deep, its front wall on z = 0, the roof 1.5 m past it all round."""
    sh = Shape("garage", SEED + 5)
    w, deep, high = 9.6, 7.4, 3.15
    x0, x1 = -w / 2, w / 2
    PLANK, POST, SLATE = hexc(0x7B5B42), hexc(0x4B382A), hexc(0x605E5A)
    walls = [(Frame((x0, 0, 0), (1, 0, 0), (0, 0, -1)), w), (Frame((x0, 0, deep), (1, 0, 0), (0, 0, 1)), w),
             (Frame((x0, 0, 0), (0, 0, 1), (-1, 0, 0)), deep), (Frame((x1, 0, 0), (0, 0, 1), (1, 0, 0)), deep)]
    rows = 15
    for n, (f, length) in enumerate(walls):
        for row in range(rows):
            a, b = high * row / rows, high * (row + 1) / rows
            s = 0.0
            while s < length - 0.01:
                e = min(length, s + sh.rng.uniform(1.6, 3.2))
                if length - e < 0.8:
                    e = length
                # Each plank its own weather: the lowest gone pale, a few bleached orange by the sun
                tint = sh.jitter(scale(PLANK, 0.72 + 0.5 * sh.rng.random() ** 2 + (0.2 if row < 3 else 0)), 0.1, 0.12)
                sh.face([f.p(s, a), f.p(e, a), f.p(e, b), f.p(s, b)], [scale(tint, 0.72), scale(tint, 0.72), tint, tint], f.out, "log")
                s = e
        sh.fbox(f, (-0.02 * (n < 2), length + 0.02 * (n < 2)), (-0.6, 0.02 - 0.006 * (n > 1)), (0.0, 0.09), hexc(0x77736A), skip=("back", "bottom"))
    f = walls[0][0]
    for s in (0.11, 2.6, w - 0.11):
        sh.fbox(f, (s - 0.09, s + 0.09), (-0.01, high), (0.0, 0.125), POST, skip=("back",))
    # The gable-less low roof: two wide slopes, its eaves far out over the yard on slanting struts
    out, pitch = 1.5, math.radians(17)
    run = (deep / 2 + out) / math.cos(pitch)
    eave = high + 0.18 - (out) * math.tan(pitch) + 0.25
    for z, way in ((-out, 1), (deep + out, -1)):
        sh.slab((x0 - 1.2, eave, z), (1, 0, 0), (0, math.sin(pitch), way * math.cos(pitch)), w + 2.4, run, SLATE, soffit=hexc(0x6B4A31), tile=(0.5, 0.34), lap=0.035, tag="roof", under_tag="timber")
        sh.tube((x0 - 1.2, eave - 0.06, z - way * 0.08), (x1 + 1.2, eave - 0.06, z - way * 0.08), 0.08, 0.08, hexc(0x55565A), sides=6)
    tan = math.tan(pitch)
    for x, way in ((x0, -1), (x1, 1)):
        g = Frame((x, 0, 0), (0, 0, 1), (way, 0, 0))
        sh.region(g, 0, deep, high, lambda s: high + 0.24 + (deep / 2 - abs(s - deep / 2)) * tan, lambda i, r, c: sh.jitter(PLANK, 0.15, 0.05), tag="timber", cell=0.4, rows=1, breaks=(deep / 2,), bottom=lambda s: high)
    for s in (0, w):
        x = x0 + s
        way = 1 if s else -1
        sh.beam((x + way * 0.1, 0.05, -0.12), (x + way * 1.05, eave + 0.1, -1.25), (0.2, 0.26), scale(PLANK, 1.1))
    # The banner: a photo of the hills in flat colours, a red corner
    B0, B1, y0, y1 = 0.5, 6.4, 2.05, 3.42
    sh.fbox(f, (B0, B1), (y0, y1), (0.13, 0.16), hexc(0xCBCAC5), skip=("back",))
    at = lambda s, y: f.p(s, y, 0.16 + 1.4 * LIFT)
    px0, px1, py0, py1 = 2.4, 6.25, 2.35, 3.15
    sh.face([at(px0, py0), at(px1, py0), at(px1, py1), at(px0, py1)], [hexc(0xB9C3CB), hexc(0xC8CED2), hexc(0x5D88B4), hexc(0x4F7DAE)], f.out)
    peak = lambda s, y: f.p(s, y, 0.16 + 2.8 * LIFT)
    sh.face([peak(px0, py0), peak(4.6, py0), peak(3.5, 2.98), peak(2.9, 2.76)], [hexc(0xD6DADC), hexc(0x9FA9B0), hexc(0x737E86), hexc(0xA9B2B8)], f.out)
    sh.face([peak(4.62, py0), peak(5.3, py0), peak(5.5, 2.9), peak(5.05, 2.72)], [hexc(0x8E989F), hexc(0xC6CBCE), hexc(0x6C767E), hexc(0x838D95)], f.out)
    sh.face([peak(5.32, py0), peak(px1, py0), peak(px1, 2.62), peak(5.5, 2.5)], hexc(0xB23A30), f.out)
    sh.face([at(0.68, 2.55), at(1.5, 2.55), at(1.5, 3.2), at(0.68, 3.2)], hexc(0x2A2C30), f.out)
    for k in range(4):
        sh.face([at(0.68, 2.2 + k * 0.075), at(2.15 - 0.2 * (k % 2), 2.2 + k * 0.075), at(2.15 - 0.2 * (k % 2), 2.225 + k * 0.075), at(0.68, 2.225 + k * 0.075)], hexc(0x8D8E8C), f.out)
    # The door, its step; the pump and its hose
    for n in range(5):
        a = 2.75 + 0.2 * n
        sh.fbox(f, (a + 0.004, a + 0.196), (0.14, 1.98), (0.0, 0.05), sh.jitter(hexc(0x5E3826), 0.12), skip=("back",))
    for a, b in ((2.695, 2.745), (3.76, 3.9)):
        sh.fbox(f, (a, b), (-0.01, 2.04), (0.0, 0.11), hexc(0x6E452C), skip=("back",))
    sh.fbox(f, (2.45, 3.95), (-0.3, 0.12), (0.1, 0.62), hexc(0x9A968B), skip=("back", "bottom"))
    sh.fbox(f, (4.72, 5.08), (1.32, 1.72), (0.0, 0.2), hexc(0x2F78AD), skip=("back",))
    sh.fbox(f, (4.79, 5.01), (1.52, 1.65), (0.2, 0.215), hexc(0x1B2226), skip=("back",))
    for k in range(3):
        sh.fbox(f, (4.8 + k * 0.075, 4.85 + k * 0.075), (1.39, 1.44), (0.2, 0.215), hexc(0xC9CCCB), skip=("back",))
    sh.fbox(f, (4.9, 4.96), (0.85, 0.99), (0.0, 0.14), hexc(0x3A3C3E), skip=("back",))
    for ring in range(7):
        r, cx, cy, d = 0.2 + 0.03 * sh.rng.random(), 5.34 + sh.rng.uniform(-0.05, 0.05), 0.95 + sh.rng.uniform(-0.07, 0.07), 0.05 + ring * 0.03
        pts = [f.p(cx + r * math.cos(2 * math.pi * k / 12), cy + 1.35 * r * math.sin(2 * math.pi * k / 12), d) for k in range(13)]
        for a, b in zip(pts, pts[1:]):
            sh.beam(a, b, (0.024, 0.024), hexc(0x18191B), ends=False)
    sh.beam(f.p(4.93, 1.32, 0.1), f.p(5.2, 1.2, 0.1), (0.024, 0.024), hexc(0x18191B), ends=False)
    # The noticeboard: glass over blue, a pale frame; the box beside it; the downpipe; the bin on its post
    sh.fbox(f, (6.62, 7.92), (1.12, 2.35), (0.0, 0.1), hexc(0xB9BCBC), skip=("back",))
    sh.fbox(f, (6.71, 7.83), (1.21, 2.26), (0.1, 0.13), hexc(0x4A6C86), skip=("back",))
    sh.fbox(f, (8.02, 8.42), (1.15, 1.6), (0.0, 0.16), hexc(0xA59A97), skip=("back",))
    sh.tube(f.p(6.48, 0.05, 0.16), f.p(6.48, eave + 0.1, 0.16), 0.045, 0.045, hexc(0x77787A), sides=6)
    sh.fbox(f, (6.95, 7.5), (0.42, 1.0), (0.42, 0.74), hexc(0x6F7471), vary=0.04)
    sh.fbox(f, (6.92, 7.53), (1.0, 1.07), (0.39, 0.77), hexc(0x5D6260))
    sh.fbox(f, (7.02, 7.43), (0.86, 0.95), (0.74, 0.755), hexc(0x2B2E2E), skip=("back",))
    sh.fbox(f, (7.13, 7.27), (0.55, 0.75), (0.74, 0.755), hexc(0xC9C8C0), skip=("back",))
    sh.fbox(f, (7.18, 7.27), (-0.3, 0.42), (0.54, 0.62), hexc(0x55595A), skip=("bottom", "top"))
    sh.fbox(f, (6.6, 7.95), (-0.3, 0.05), (0.12, 0.85), hexc(0x8D897F), skip=("back", "bottom"))
    # The yard before it: concrete in slabs, a step down from the wall
    for i in range(4):
        for k in range(2):
            a, b = x0 - 0.9 + i * 2.85, x0 - 0.9 + (i + 1) * 2.85
            sh.box((a + 0.01, -0.5, -0.7 - 1.75 * (k + 1) + 0.01), (b - 0.01, 0.07, -0.7 - 1.75 * k - 0.01), sh.jitter(hexc(0x67635B), 0.07), skip=("-y",))
    # The lean-to: turquoise tarpaulin over a frame of poles, in folds
    TARP = hexc(0x1E8C86)
    X0, X1, zf, zb = x0 - 3.4, x0 - 0.12, 0.35, 5.2
    ridge = lambda t: 2.05 + 0.5 * t
    n = 14
    fold = lambda k, lo: 0.09 * math.sin(k * 1.9) * (1 if lo else 0.25)
    for k in range(n):
        a, b = k / n, (k + 1) / n
        xa, xb = X0 + (X1 - X0) * a, X0 + (X1 - X0) * b
        tint = sh.jitter(TARP, 0.12)
        sh.face([(xa, -0.1, zf + fold(k, True)), (xb, -0.1, zf + fold(k + 1, True)), (xb, ridge(b), zf + fold(k + 1, False)), (xa, ridge(a), zf + fold(k, False))], [scale(tint, 0.8), scale(tint, 0.8), tint, tint], (0, 0, -1))
        sh.face([(xa, ridge(a), zf + fold(k, False)), (xb, ridge(b), zf + fold(k + 1, False)), (xb, ridge(b), zb), (xa, ridge(a), zb)], sh.jitter(TARP, 0.08), (0, 1, 0))
    sh.face([(X0, -0.1, zf + fold(0, True)), (X0, ridge(0), zf + fold(0, False)), (X0, ridge(0), zb), (X0, -0.1, zb)], scale(TARP, 0.85), (-1, 0, 0))
    sh.beam((X0 - 0.1, ridge(0) + 0.1, zf - 0.12), (X1, ridge(1) + 0.1, zf - 0.12), (0.09, 0.16), hexc(0xA0703F))
    return sh


def gloves():
    sh = Shape("gloves", SEED + 6)
    BLACK = hexc(0x1A1B1D)
    for cx, turn in ((-0.16, 0.2), (0.17, 1.1)):
        c, s = math.cos(turn), math.sin(turn)
        at = lambda u, y, v: (cx + u * c + v * s, y, -u * s + v * c)
        ball(sh, at(0, 0.045, 0), 0.075, BLACK, rows=4, sides=7, squash=(1.1, 0.55, 1.0), vary=0.15)
        sh.tube(at(0.05, 0.045, 0), at(0.2, 0.05, 0.01), 0.055, 0.07, sh.jitter(BLACK, 0.1), sides=7)
        for k in range(4):
            sh.tube(at(-0.05, 0.05, -0.045 + 0.03 * k), at(-0.16 - 0.01 * (k % 3), 0.03, -0.06 + 0.04 * k), 0.017, 0.013, sh.jitter(BLACK, 0.2), sides=5)
    return sh


def kneeler():
    """A rider crouched on both feet, bent forward to -z with both hands low on the bike before him; nobody's likeness."""
    sh = Shape("kneeler", SEED + 7)
    GREY, DARK_, TROUSER, HELM, VISOR = hexc(0x9A9DA3), hexc(0x33272B), hexc(0x202225), hexc(0x4A6470), hexc(0x101315)
    hip = Vector((0, 0.5, 0.12))
    chest = Vector((0, 0.86, -0.22))
    ball(sh, hip, 0.19, TROUSER, squash=(1.0, 0.85, 1.0))
    sh.tube(hip, hip.lerp(chest, 0.5), 0.175, 0.19, GREY, sides=10)
    sh.tube(hip.lerp(chest, 0.5), chest, 0.19, 0.185, sh.jitter(DARK_, 0.05), sides=10)
    ball(sh, chest, 0.185, GREY, squash=(1.3, 0.85, 0.85))
    head = chest + Vector((0, 0.17, -0.26))
    sh.tube(chest, head, 0.07, 0.07, TROUSER, sides=7)
    ball(sh, head, 0.155, HELM, rows=8, sides=11, squash=(0.9, 1.0, 1.12), vary=0.08)
    ball(sh, head + Vector((0, -0.02, -0.075)), 0.12, VISOR, rows=5, sides=9, squash=(1.02, 0.55, 0.95), vary=0)
    for s in (-1, 1):
        limb(sh, [((s * 0.22, chest.y + 0.02, chest.z), 0.085), ((s * 0.3, 0.62, -0.36), 0.068), ((s * 0.2, 0.42, -0.6), 0.05)], DARK_ if s > 0 else GREY)
        ball(sh, (s * 0.2, 0.4, -0.65), 0.05, hexc(0xA07A62), rows=4, sides=6, squash=(0.8, 0.8, 1.3))
        limb(sh, [((s * 0.1, 0.5, 0.1), 0.105), ((s * 0.24, 0.52, -0.3), 0.085), ((s * 0.19, 0.12, -0.02), 0.07)], TROUSER)
        sh.box((s * 0.19 - 0.055, 0.0, -0.2), (s * 0.19 + 0.055, 0.12, 0.1), hexc(0x17181A), vary=0.05)
    return sh


def airshaft():
    """The tunnel's vent over the gorge. The tilted beam, 7.6 m wide and 3.2 deep, runs 30 m up from its open mouth over
    the lane (z = -15, 9 m up) back into the hill (z = 15, 22 m up); the tower stands on its root, the lane's portal under it."""
    sh = Shape("airshaft", SEED + 8)
    RAW, PALE, SOOT = hexc(0x8D8B84), hexc(0xA9A9A4), hexc(0x2A2B2C)
    z0, z1, y0, y1, half = -15.0, 15.0, 8.6, 22.0, 3.8

    def at(x, t, up):
        return Vector((x, y0 + (y1 - y0) * t + up, z0 + (z1 - z0) * t))

    # (the beam's section: a flat top that leans to one side, its flanks drawn in below)
    ring = lambda t: [at(-half, t, 3.1), at(half, t, 2.7), at(half + 0.25, t, 1.6), at(half - 1.5, t, -0.4), at(-half + 1.5, t, 0), at(-half - 0.25, t, 2.0)]
    outs = [(0, 1, 0), (1, 0.3, 0), (1, -0.6, 0), (0, -1, 0), (-1, -0.6, 0), (-1, 0.3, 0)]
    n = 12
    for k in range(n):
        a, b = ring(k / n), ring((k + 1) / n)
        for i in range(6):
            j = (i + 1) % 6
            mid = [(p + q) / 2 for p, q in ((a[i], a[j]), (b[i], b[j]))]
            for p0, p1, q0, q1 in ((a[i], mid[0], b[i], mid[1]), (mid[0], a[j], mid[1], b[j])):
                tint = sh.jitter(scale(RAW, 0.62 + 0.12 * sh.rng.random()) if i == 0 else RAW, 0.07)
                sh.face([p0, p1, q1, q0], tint, outs[i], "wall")
    # The mouth: the end cut back on a slant, a dark opening within a thick lip
    a = ring(0)
    mid = sum(a, Vector()) / 6
    lip = [p + Vector((0, 0, -3.0 if i in (0, 1) else -1.6 if i in (2, 5) else 0)) for i, p in enumerate(a)]
    for i in range(6):
        j = (i + 1) % 6
        sh.face([a[i], a[j], lip[j], lip[i]], sh.jitter(RAW, 0.06), outs[i], "wall")
    c = sum(lip, Vector()) / 6
    inner = [c + (p - c) * 0.78 for p in lip]
    front = (lip[1] - lip[0]).cross(lip[3] - lip[0]).normalized()
    front = front if front.z < 0 else -front
    for i in range(6):
        j = (i + 1) % 6
        sh.face([lip[i], lip[j], inner[j], inner[i]], sh.jitter(PALE, 0.05), front, "wall")
        sh.face([inner[i], inner[j], inner[j] - front * 1.4, inner[i] - front * 1.4], scale(RAW, 0.45), c - (inner[i] + inner[j]) / 2)
    sh.face([p - front * 1.4 for p in inner], SOOT, front)
    # The tower on its root, a slanted top and two small openings
    tx0, tx1, tz0, tz1, foot, lo, hi = -1.8, 5.6, 5.0, 13.5, 8.0, 27.6, 30.6
    top = lambda x: hi - (hi - lo) * (x - tx0) / (tx1 - tx0)
    for p, q, out in (((tx0, tz0), (tx1, tz0), (0, 0, -1)), ((tx0, tz1), (tx1, tz1), (0, 0, 1)), ((tx0, tz0), (tx0, tz1), (-1, 0, 0)), ((tx1, tz0), (tx1, tz1), (1, 0, 0))):
        for i in range(3):
            for k in range(7):
                u0, u1, v0, v1 = i / 3, (i + 1) / 3, k / 7, (k + 1) / 7
                pt = lambda u, v: (p[0] + (q[0] - p[0]) * u, foot + (top(p[0] + (q[0] - p[0]) * u) - foot) * v, p[1] + (q[1] - p[1]) * u)
                sh.face([pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)], sh.jitter(PALE, 0.05), out, "wall")
    sh.face([(tx0, hi, tz0), (tx1, lo, tz0), (tx1, lo, tz1), (tx0, hi, tz1)], scale(PALE, 0.8), (0, 1, 0), "wall")
    for x in (-0.6, 0.6):
        sh.box((x - 0.22, 23.6, tz0 - 0.03), (x + 0.22, 24.2, tz0), SOOT, skip=("+z",))
    # The wall the lane ends at, its doorway in the shade of the beam
    for x0, x1, lo_, hi_ in ((-5.5, -2.3, -2.0, 10.6), (2.3, 5.5, -2.0, 10.6), (-2.3, 2.3, 4.6, 10.6)):
        sh.box((x0, lo_, -9.6), (x1, hi_, -8.6), RAW, tag="wall", skip=("-y",) if x1 != 2.3 else ("-x", "+x"), vary=0.05)
    sh.box((-2.4, -2.0, -8.75), (2.4, 4.8, -8.7), SOOT, skip=("+z", "-x", "+x", "+y", "-y"))
    return sh


def gunpit():
    """An open gun position, 5.2 by 8.6 m inside, its way in at the front (-z): walls of old concrete capped with rough
    granite, turf banked against their backs, a store in one wall and the mouth of a pipe in the other."""
    sh = Shape("gunpit", SEED + 9)
    OLD = hexc(0x7D7A70)
    HALF, FRONT, BACK, LOW = 2.6, -4.3, 4.3, -1.6
    height = lambda z: 0.42 + 0.72 * min(1, max(0, (z - FRONT) / 3.6))
    # The runs of wall, each from one inner corner to the next: (from, to, the way out of the pit)
    ends = []
    runs = [((-HALF, FRONT), (-HALF, BACK), (-1, 0)), ((-HALF, BACK), (HALF, BACK), (0, 1)), ((HALF, BACK), (HALF, FRONT), (1, 0))]
    for r, (a, b, out) in enumerate(runs):
        a, b, out = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1])), Vector((out[0], 0, out[1]))
        way, long = (b - a).normalized(), (b - a).length
        # The store: a dark recess under a lintel, in the right wall; the pipe in the back one
        hole = (long * 0.18, long * 0.18 + 0.95) if r == 2 else (0.5, 1.3) if r == 1 else None
        steps = 10
        cuts = sorted({long * k / steps for k in range(steps + 1)} | set(hole or ()))
        for u0, u1 in zip(cuts, cuts[1:]):
            p, q = a + way * u0, a + way * u1
            h0, h1 = height(p.z), height(q.z)
            low = [0.62 if hole and hole[0] - 0.01 < (u0 + u1) / 2 < hole[1] + 0.01 else LOW] * 2
            sh.face([p + Vector((0, low[0], 0)), q + Vector((0, low[1], 0)), q + Vector((0, h1, 0)), p + Vector((0, h0, 0))], sh.jitter(OLD, 0.09), -out, "wall")
            # The turf at its back, from the top of the wall down to the ground, in three steps
            line = lambda c, h, u: [c + out * 0.42 + Vector((0, h + 0.1, 0)), c + out * 1.3 + Vector((0, h + 0.16 + 0.07 * math.sin(u * 2.1 + r), 0)), c + out * 2.5 + Vector((0, h * 0.45 + 0.06 * math.sin(u * 3.3), 0)), c + out * 4.2 + Vector((0, LOW, 0))]
            for (p0, q0), (p1, q1) in zip(zip(line(p, h0, u0), line(q, h1, u1)), list(zip(line(p, h0, u0), line(q, h1, u1)))[1:]):
                sh.face([p0, q0, q1, p1], sh.jitter(TURF[1], 0.035), out * 0.5 + Vector((0, 1, 0)))
            ends += [line(p, h0, u0)] if u0 == 0 else [line(q, h1, u1)] if u1 == cuts[-1] else []
        if hole:
            p, q = a + way * hole[0], a + way * hole[1]
            for c, side in ((p, way), (q, -way)):
                sh.face([c + Vector((0, LOW, 0)), c + out * 0.7 + Vector((0, LOW, 0)), c + out * 0.7 + Vector((0, 0.62, 0)), c + Vector((0, 0.62, 0))], scale(OLD, 0.55), side)
            sh.face([p + Vector((0, 0.62, 0)), q + Vector((0, 0.62, 0)), q + out * 0.7 + Vector((0, 0.62, 0)), p + out * 0.7 + Vector((0, 0.62, 0))], scale(OLD, 0.4), (0, -1, 0))
            sh.face([p + out * 0.7 + Vector((0, LOW, 0)), q + out * 0.7 + Vector((0, LOW, 0)), q + out * 0.7 + Vector((0, 0.62, 0)), p + out * 0.7 + Vector((0, 0.62, 0))], hexc(0x141514) if r == 2 else scale(OLD, 0.5), -out)
            if r == 1:
                c = (p + q) / 2 + out * 0.66 + Vector((0, 0.18, 0))
                ring = lambda k, rad, off: c - out * off + way * math.cos(k * math.pi / 6) * rad + Vector((0, math.sin(k * math.pi / 6) * rad, 0))
                for k in range(12):
                    sh.face([ring(k, 0.3, 0.1), ring(k + 1, 0.3, 0.1), ring(k + 1, 0.36, 0.1), ring(k, 0.36, 0.1)], hexc(0x9A978C), -out)
                    sh.face([ring(k, 0.36, 0.1), ring(k + 1, 0.36, 0.1), ring(k + 1, 0.36, 0), ring(k, 0.36, 0)], hexc(0x86837A), (ring(k, 0.36, 0) + ring(k + 1, 0.36, 0)) / 2 - c)
                sh.face([ring(k, 0.31, 0.06) for k in range(12)], hexc(0x0B0C0C), -out)
        # The cap of rough blocks, each its own length, height and way
        u = -0.25 if r == 1 else 0.0
        while u < long - (0.2 if r != 1 else 0):
            e = min(long + (0.25 if r == 1 else 0), u + sh.rng.uniform(0.55, 1.15))
            mid = a + way * (u + e) / 2
            h = height(mid.z) - 0.06
            tall, back = sh.rng.uniform(0.2, 0.38), sh.rng.uniform(0.46, 0.62)
            turn = sh.rng.uniform(-0.06, 0.06)
            w, o = (way + out * turn).normalized(), (out - way * turn).normalized()
            c = mid + Vector((0, h, 0)) + out * 0.2
            k = [c + w * ((e - u) / 2 - 0.02) * sx * sh.rng.uniform(0.9, 1) + o * back / 2 * sy * sh.rng.uniform(0.85, 1.1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            tops = [p.lerp(c, 0.14) + Vector((0, tall * sh.rng.uniform(0.75, 1.1), 0)) for p in k]
            middle = c + Vector((0, tall / 2, 0))
            sh.face(tops, sh.jitter(scale(GRANITE, 0.82), 0.08), (0, 1, 0))
            for n in range(4):
                m = (n + 1) % 4
                for tri in ([k[n], k[m], tops[m]], [k[n], tops[m], tops[n]]):
                    sh.face(tri, sh.jitter(scale(GRANITE, 0.75), 0.1, 0.02), sum(tri, Vector()) / 3 - middle)
            u = e
    # Round the two corners at the back, from one run's bank to the next
    for a, b in ((ends[1], ends[2]), (ends[3], ends[4])):
        mid = [Vector((math.copysign(max(abs(p.x), abs(q.x)) * 0.93, p.x), (p.y + q.y) / 2, max(p.z, q.z) * 0.95)) for p, q in zip(a, b)]
        for u, v in ((a, mid), (mid, b)):
            for (p0, q0), (p1, q1) in zip(zip(u, v), list(zip(u, v))[1:]):
                sh.face([p0, q0, q1, p1], sh.jitter(TURF[1], 0.035), (p0.x * 0.1, 1, 0.3))
    # The banks' own ends, down to the ground before them
    for s in (-1, 1):
        h, x = height(FRONT), s * HALF
        edge = [Vector((x + s * d, y, FRONT)) for d, y in ((0.0, LOW), (0.0, h), (0.42, h + 0.1), (1.3, h + 0.16), (2.5, h * 0.45), (4.2, LOW))]
        sh.face(edge, sh.jitter(TURF[0], 0.08), (0, 0, -1))
    # The two ends of the walls at the way in, each a great block set on end
    for s in (-1, 1):
        sh.box((min(s * 2.55, s * 3.15), LOW, FRONT - 0.5), (max(s * 2.55, s * 3.15), 0.5, FRONT + 0.2), scale(GRANITE, 0.8), vary=0.08)
        rock(sh, (s * 3.7, 0.0, FRONT - 0.1), 0.6)
    for x, z, size in ((-1.4, 2.9, 0.16), (0.5, 3.4, 0.2), (1.7, 1.2, 0.14), (-0.6, -1.8, 0.12)):
        rock(sh, (x, 0.02, z), size)
    return sh


def person(sh, head, chest, hip, arms, legs, jacket, trouser, boots, skin=hexc(0xA07A62), hair=hexc(0x2E241E), face=(0, 0, -1)):
    """A figure of plain shapes through its joints, nobody's likeness; `arms` and `legs` are (root, middle, end) triples."""
    head, chest, hip, face = (Vector(v) for v in (head, chest, hip, face))
    spine = (chest - hip).normalized()
    ball(sh, hip, 0.165, trouser, squash=(1.1, 0.9, 0.95))
    sh.tube(hip, hip.lerp(chest, 0.55), 0.16, 0.17, jacket, sides=10)
    sh.tube(hip.lerp(chest, 0.55), chest, 0.17, 0.175, sh.jitter(jacket, 0.05), sides=10)
    ball(sh, chest, 0.17, jacket, squash=(1.3, 0.8, 0.85))
    sh.tube(chest + spine * 0.08, head, 0.06, 0.055, skin, sides=7)
    ball(sh, head, 0.108, skin, rows=7, sides=10, squash=(0.88, 1.15, 1.0))
    ball(sh, head + spine * 0.035 - face * 0.02, 0.114, hair, rows=6, sides=9, squash=(0.92, 0.98, 0.98), vary=0.12)
    for a, b, c in arms:
        limb(sh, [(a, 0.072), (b, 0.056), (c, 0.042)], jacket)
        ball(sh, Vector(c) + (Vector(c) - Vector(b)).normalized() * 0.06, 0.045, skin, rows=4, sides=6)
    for (a, b, c), toe in zip(legs, boots):
        limb(sh, [(a, 0.095), (b, 0.072), (c, 0.055)], trouser)
        c, toe = Vector(c), Vector(toe)
        sh.tube(c, c + toe * 0.2, 0.06, 0.045, hexc(0x17181A), sides=7)
        ball(sh, c, 0.066, hexc(0x17181A), rows=4, sides=7)
        ball(sh, c + toe * 0.2, 0.047, hexc(0x17181A), rows=4, sides=7)


def sleeper():
    """A rider asleep on a long bench of dark slats: laid back along it, hands folded, legs stretched to the ground."""
    sh = Shape("sleeper", SEED + 10)
    SLAT = hexc(0x3A3029)
    for k in range(5):
        z = -0.28 + k * 0.125
        sh.box((-1.3, 0.42, z), (1.3, 0.455, z + 0.1), SLAT, vary=0.12)
    for k in range(4):
        y, z = 0.55 + k * 0.125, 0.36 + k * 0.035
        sh.box((-1.3, y, z), (1.3, y + 0.1, z + 0.035), SLAT, vary=0.12)
    for x in (-1.15, 0, 1.15):
        sh.beam((x, -0.3, -0.22), (x, 0.445, -0.2), (0.07, 0.07), scale(SLAT, 0.8))
        sh.beam((x + 0.004, -0.3, 0.46), (x + 0.004, 1.02, 0.52), (0.07, 0.07), scale(SLAT, 0.8))
        sh.beam((x + 0.002, 0.358, -0.26), (x + 0.002, 0.358, 0.48), (0.06, 0.066), scale(SLAT, 0.75))
    GREY, BLACK = hexc(0x7E838F), hexc(0x222326)
    hip, chest = Vector((0.1, 0.6, -0.08)), Vector((-0.36, 0.84, 0.14))
    person(sh, (-0.6, 1.03, 0.24), chest, hip,
           [((-0.33, 0.9, -0.04), (-0.12, 0.72, -0.24), (-0.02, 0.8, -0.1)), ((-0.42, 0.86, 0.3), (-0.1, 0.72, 0.27), (0.03, 0.8, 0.03))],
           [((0.18, 0.58, -0.16), (0.42, 0.52, -0.42), (0.62, 0.09, -0.62)), ((0.16, 0.58, 0.02), (0.58, 0.55, -0.24), (0.92, 0.09, -0.42))],
           GREY, BLACK, [(0.5, 0.35, -0.6), (0.7, 0.35, -0.5)], hair=hexc(0x17181B), face=(-0.3, 0.6, -0.5))
    # The jacket beside them
    ball(sh, (0.88, 0.53, 0.12), 0.17, hexc(0x1C1D20), rows=5, sides=8, squash=(1.5, 0.55, 1.0), vary=0.2)
    return sh


def hiker():
    """Someone in black who stands on a slab and looks down at the valley, arms at their sides."""
    sh = Shape("hiker", SEED + 11)
    rock(sh, (0.1, -0.35, 0.1), 0.62)
    rock(sh, (0.95, -0.1, 0.35), 0.62)
    foot = 0.12
    BLACK = hexc(0x232428)
    person(sh, (0, foot + 1.62, -0.07), (0, foot + 1.32, 0.0), (0, foot + 0.92, 0.0),
           [((s * 0.21, foot + 1.35, 0.0), (s * 0.27, foot + 1.08, 0.03), (s * 0.25, foot + 0.84, -0.06)) for s in (-1, 1)],
           [((s * 0.09, foot + 0.88, 0.0), (s * 0.11, foot + 0.48, -0.03 if s > 0 else -0.08), (s * 0.12, foot + 0.08, 0.02 if s > 0 else -0.05)) for s in (-1, 1)],
           BLACK, scale(BLACK, 0.8), [(0.15, -0.1, -1), (-0.15, -0.1, -1)], face=(0, 0, -1))
    return sh


def sitter():
    """A rider in black who sits on a low rock in the grass, one knee up, a white helmet bag beside them."""
    sh = Shape("sitter", SEED + 15)
    rock(sh, (0.0, -0.06, 0.12), 0.46, scale(GRANITE, 0.55))
    rock(sh, (-0.75, -0.16, 0.3), 0.3, scale(GRANITE, 0.5))
    BLACK = hexc(0x232428)
    person(sh, (0.0, 1.03, 0.0), (0, 0.76, 0.06), (0, 0.4, 0.08),
           [((-0.2, 0.79, 0.05), (-0.33, 0.55, 0.0), (-0.2, 0.46, -0.24)), ((0.2, 0.79, 0.05), (0.31, 0.56, 0.06), (0.36, 0.33, 0.2))],
           [((-0.09, 0.38, 0.0), (-0.14, 0.55, -0.42), (-0.13, 0.09, -0.55)), ((0.09, 0.38, 0.0), (0.2, 0.34, -0.46), (0.26, 0.08, -0.86))],
           BLACK, scale(BLACK, 0.85), [(-0.1, -0.05, -1), (0.15, 0.1, -1)], hair=hexc(0x5A422B), face=(-0.45, 0, -1))
    ball(sh, (0.52, 0.15, -0.1), 0.17, hexc(0xB9BBB8), rows=6, sides=9, squash=(1.0, 0.95, 1.1), vary=0.08)
    return sh


def whaleback():
    """A low back of pale granite the ice has rubbed smooth, long and round, with a crack across it and grass at its foot."""
    sh = Shape("whaleback", SEED + 16)
    TONE = scale(hexc(0xA39E92), 0.6)
    rows, sides = 9, 26
    long, wide, high = 3.4, 1.4, 1.3

    def p(i, n):
        a, b = 0.5 * math.pi * i / rows, 2 * math.pi * (n % sides) / sides
        r = math.sin(a) * (1 + 0.07 * math.sin(3 * b + 1.1) + 0.05 * math.sin(5 * b))
        x, z = math.cos(b) * r * long, math.sin(b) * r * wide
        # (steeper on its lee end, and a shallow trough along the top)
        y = high * math.cos(a) ** 0.75 * (1 + 0.12 * x / long) - 0.05 * math.sin(4.2 * x + 1.7 * z) * math.cos(a) - 0.42
        return Vector((x, y, z))

    for i in range(rows):
        for n in range(sides):
            tone = 0.94 + 0.1 * math.sin(n * 0.9 + i * 0.7) * math.sin(i * 1.3) - (0.2 if i == rows - 1 else 0)
            for tri in ([p(i, n), p(i, n + 1), p(i + 1, n + 1)], [p(i, n), p(i + 1, n + 1), p(i + 1, n)]):
                if (tri[1] - tri[0]).cross(tri[2] - tri[0]).length > 1e-5:
                    sh.face(tri, sh.jitter(scale(TONE, tone), 0.02, 0.01), sum(tri, Vector()) / 3 + Vector((0, 0.4, 0)))
    return sh


def marker():
    """A marker stone at a pass road's edge: a rough granite post with a rounded head, knee high."""
    sh = Shape("marker", SEED + 17)
    sides, rings = 10, [(-0.3, 0.17), (0.35, 0.165), (0.62, 0.15), (0.74, 0.11), (0.79, 0.045)]
    wob = [sh.rng.uniform(0.93, 1.07) for _ in range(sides)]
    TONE = scale(GRANITE, 0.72)

    def p(i, n):
        y, r = rings[i]
        b = 2 * math.pi * (n % sides) / sides
        return Vector((math.cos(b) * r * wob[n % sides], y, math.sin(b) * r * 0.9 * wob[n % sides]))

    for i in range(len(rings) - 1):
        for n in range(sides):
            for tri in ([p(i, n), p(i, n + 1), p(i + 1, n + 1)], [p(i, n), p(i + 1, n + 1), p(i + 1, n)]):
                sh.face(tri, sh.jitter(TONE, 0.09, 0.02), sum(tri, Vector()) / 3 - Vector((0, 0.3, 0)))
    top = [p(len(rings) - 1, n) for n in range(sides)]
    sh.face(top, TONE, Vector((0, 1, 0)))
    return sh


def mast(name, seed, cloth):
    """A white flag mast 8.5 m high, its flag 1.5 m square blown out to +x in a light wind."""
    sh = Shape(name, SEED + seed)
    top = 8.5
    sh.tube((0, -1.2, 0), (0, top, 0), 0.055, 0.035, hexc(0xBDBCB6), sides=8)
    sh.tube((0, 0.0, 0), (0, 0.45, 0), 0.075, 0.07, hexc(0x8F2F28), sides=8)
    ball(sh, (0, top + 0.05, 0), 0.06, hexc(0xB59A4A), rows=4, sides=7)
    n, size = 12, 1.5

    def p(i, k):
        a, b = i / n, k / n
        return Vector((0.05 + size * a * 0.9, top - 0.12 - size * b - 0.42 * a * a, 0.16 * math.sin(a * 5.5 + b * 0.8 + seed) * a))

    for i in range(n):
        for k in range(n):
            q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
            colour = cloth((i + 0.5) / n, (k + 0.5) / n)
            for s in (1, -1):
                sh.face([v + Vector((0, 0, 0.004 * s)) for v in q], sh.jitter(colour, 0.04), (0, 0, s))
    return sh


CLOTH_RED, CLOTH_WHITE, CLOTH_BLUE, CLOTH_YELLOW, CLOTH_BLACK = hexc(0xB3241F), hexc(0xDAD8D2), hexc(0x2B4C8C), hexc(0xD8A51F), hexc(0x202022)


def cross(a, b):
    """The white cross on red."""
    arm = lambda u, v: 0.4 < u < 0.6 and 0.17 < v < 0.83
    return CLOTH_WHITE if arm(a, b) or arm(b, a) else CLOTH_RED


def stars(a, b):
    """Half white and half red, thirteen stars in the other colour."""
    half = CLOTH_WHITE if a < 0.5 else CLOTH_RED
    other = CLOTH_RED if a < 0.5 else CLOTH_WHITE
    i, k = int(a * 12), int(b * 12)
    return other if (i, k) in {(1, 2), (1, 5), (1, 8), (3, 2), (3, 5), (3, 8), (5, 1), (6, 4), (5, 7), (6, 10), (8, 2), (8, 5), (8, 8), (10, 2), (10, 5), (10, 8)} else half


def bull(a, b):
    """Yellow, with a black head and its two horns."""
    horn = (a < 0.27 or a > 0.73) and 0.17 < b < 0.42 and 0.16 < a < 0.84
    return CLOTH_BLACK if horn or (0.16 < a < 0.84 and 0.33 < b < 0.5) or (0.33 < a < 0.67 and 0.33 < b < 0.84) else CLOTH_YELLOW


def previews(folder, views):
    """A picture of each model, alone, from its eye and target in `views`."""
    from bike_kit import render
    os.makedirs(folder, exist_ok=True)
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
        if obj.name not in views:
            continue
        eye, target = views[obj.name]
        render(bpy.context.scene, os.path.join(folder, f"{obj.name}.png"), eye, target, lens=40)


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    os.makedirs(out, exist_ok=True)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "finds.glb"), [frame(), faun(), faun_wall(), monument(), bunker(), magazine(), garage(), gloves(), kneeler(), airshaft(), gunpit(), sleeper(), hiker(), sitter(), whaleback(), marker(), casemate(), casemate_low(), slabs(), mast("mast_cross", 12, cross), mast("mast_stars", 13, stars), mast("mast_bull", 14, bull)], SEED, BUDGET, reach=0.7)
    if preview:
        views = {"frame": ((1.2, 1.6, -4.2), (0, 1.35, 0)), "faun": ((1.3, 2.1, -2.8), (-0.2, 1.3, 0.2)), "monument": ((3.0, 2.0, -7.0), (0, 2.0, 0)),
                 "bunker": ((-3.0, 2.2, -11.5), (0, 1.5, -2)), "magazine": ((2.0, 1.9, -8.0), (0, 1.2, -2)),
                 "garage": ((2.5, 1.7, -11.5), (0, 1.8, 0)), "gloves": ((0.5, 0.7, -1.0), (0, 0, 0)), "kneeler": ((-1.8, 1.1, -1.9), (0, 0.55, -0.1)), "airshaft": ((-30, 4, -46), (0, 14, 0)),
                 "gunpit": ((-3.5, 4.2, -11.0), (0, 0.2, 0)), "sleeper": ((0.8, 1.7, -3.4), (0, 0.6, 0)), "hiker": ((1.6, 1.7, -4.4), (0, 0.9, 0)), "sitter": ((-1.8, 1.3, -2.6), (0, 0.5, 0)), "whaleback": ((-3.5, 2.6, -7.5), (0, 0.3, 0)), "casemate": ((9, 3.2, -24), (0, 1.5, 0)), "casemate_low": ((4, 2.4, -12), (0, 1, 0)), "slabs": ((2.5, 2.6, -11), (0, 0, 0)), "marker": ((-0.8, 0.9, -1.8), (0, 0.35, 0)),
                 "mast_cross": ((0.8, 7, -7), (0.6, 7.4, 0)), "mast_stars": ((0.8, 7, -7), (0.6, 7.4, 0)), "mast_bull": ((0.8, 7, -7), (0.6, 7.4, 0))}
        previews(preview, views)
