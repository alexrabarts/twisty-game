# The stopping places of the Bernese Oberland legs, each one node of assets/places/oberland.glb, from the owner's
# photos as numbers and neutral words only (js/world/sights.js places them):
#   swan         a swan on the water, its neck curved down
#   boat_bench   a bench by the lake made of the bow of a red rowing boat
#   shore        6 m of the lake's edge: rough blocks set in a row, small stones before them
#   walnut       a broad tree with loose yellow-green leaves over the bench
#   napper       someone in black on their back in the grass, knees up
#   street_flags a wire from post to post over a village street, two square flags hung from it: a black bear on red and
#                gold, and the white cross
#   grid_pad     a pad of concrete grid pavers with grass in the holes, three bikes wide
#
# Every node stands on its own origin, its front toward -z, the ground at y = 0. No name, no text and no maker's mark.
#
#   blender --background --factory-startup --python tools/blender/oberland_places.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Vector

import common
from finds import ball, cross, limb, person, previews, rock
from village_kit import Shape, finish, hexc, mix, scale

SEED = 2310
BUDGET = 6000
RED = hexc(0xA8241C)
WOOD = hexc(0x5A4636)
STONE = hexc(0x5A5348)


def swan():
    sh = Shape("swan", SEED + 1)
    sh.rounded = True
    WHITE, SHADE = hexc(0xE2E0DA), hexc(0xCFCCC4)
    # The body: a long hull that lifts to the tail, the wings folded over it
    ball(sh, (0, 0.13, 0.05), 0.2, WHITE, rows=12, sides=20, squash=(0.95, 0.85, 1.9), vary=0.015)
    for s in (1, -1):
        ball(sh, (0.1 * s, 0.2, 0.13), 0.17, WHITE, rows=10, sides=14, squash=(0.52, 0.72, 1.75), vary=0.02)
        # (the long feathers of the wing, three laid over each other)
        for n in range(3):
            ball(sh, ((0.1 - 0.022 * n) * s, 0.235 + 0.022 * n, 0.3 + 0.045 * n), 0.13, mix(WHITE, SHADE, 0.35 + 0.3 * (n % 2)), rows=7, sides=9, squash=(0.24, 0.3, 1.3), vary=0.02)
    limb(sh, [((0, 0.24, 0.34), 0.075), ((0, 0.33, 0.55), 0.02)], WHITE, sides=9)
    # The neck: a curve through its bends, slimmer to the head
    bends = [Vector(v) for v in ((0, 0.1, -0.16), (0, 0.17, -0.25), (0, 0.33, -0.36), (0, 0.52, -0.34), (0, 0.67, -0.29), (0, 0.765, -0.33), (0, 0.76, -0.41), (0, 0.735, -0.46))]
    thick = (0.095, 0.085, 0.062, 0.05, 0.045, 0.045, 0.048, 0.042)

    def bend(i, t):
        a, b, c, d = (bends[max(0, min(len(bends) - 1, i + k))] for k in (-1, 0, 1, 2))
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)

    neck = [(bend(i, n / 4), thick[i] + (thick[i + 1] - thick[i]) * n / 4) for i in range(1, 7) for n in range(4)] + [(bends[-1], thick[-1])]
    ring = lambda at, along, r: [at + Vector((1, 0, 0)) * math.cos(2 * math.pi * k / 12) * r + Vector((1, 0, 0)).cross(along) * math.sin(2 * math.pi * k / 12) * r for k in range(12)]
    rings = [ring(at, ((neck[min(i + 1, len(neck) - 1)][0]) - neck[max(0, i - 1)][0]).normalized(), r) for i, (at, r) in enumerate(neck)]
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(12):
            quad = [a[k], a[(k + 1) % 12], b[(k + 1) % 12], b[k]]
            sh.face(quad, sh.jitter(WHITE, 0.012), sum(quad, Vector()) / 4 - (neck[i][0] + neck[i + 1][0]) / 2)
    ball(sh, (0, 0.755, -0.425), 0.05, WHITE, rows=8, sides=12, squash=(0.86, 0.86, 1.2), vary=0.012)
    limb(sh, [((0, 0.735, -0.47), 0.026), ((0, 0.685, -0.545), 0.02), ((0, 0.66, -0.575), 0.012)], hexc(0xC05A24), sides=9)
    ball(sh, (0, 0.762, -0.487), 0.02, hexc(0x1B1B1C), rows=6, sides=8)
    for s in (1, -1):
        limb(sh, [((0.03 * s, 0.75, -0.478), 0.007), ((0.037 * s, 0.752, -0.452), 0.008)], hexc(0x1B1B1C), sides=6)
    return sh


def boat_bench():
    """The bow stands on end behind the seat's one side and its planks run down to the seat, as a boat cut in two."""
    sh = Shape("boat_bench", SEED + 2)
    # The hull lies along x, the bow to -x: ribs of (half width, keel height, gunwale height)
    ribs = [(-1.55, 0.05, 0.98, 1.3), (-1.2, 0.27, 0.42, 1.12), (-0.7, 0.42, 0.2, 0.96), (0.0, 0.5, 0.12, 0.86), (0.9, 0.52, 0.1, 0.82)]

    def section(r):
        x, w, low, high = r
        return [Vector((x, high, -w)), Vector((x, low + (high - low) * 0.42, -w * 0.86)), Vector((x, low, -w * 0.12)), Vector((x, low, w * 0.12)), Vector((x, low + (high - low) * 0.42, w * 0.86)), Vector((x, high, w))]

    rows = [section(r) for r in ribs]
    # (its near side is cut down to the seat, behind the bow's second rib)
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        for k in range(1 if i >= 2 else 0, 5):
            quad = [a[k], b[k], b[k + 1], a[k + 1]]
            mid = sum(quad, Vector()) / 4
            out = Vector((0, mid.y - 0.75, mid.z))
            sh.face(quad, sh.jitter(RED, 0.05), out)
            inner = [v - out.normalized() * 0.03 for v in quad]
            sh.face(inner, sh.jitter(scale(RED, 0.8), 0.06), -out)
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        for k in (1 if i >= 2 else 0, 5):
            sh.beam(a[k] + Vector((0, 0.012, 0)), b[k] + Vector((0, 0.012, 0)), (0.06, 0.05), hexc(0xC9C2B2))
    end = rows[-1]
    sh.face(end[1:], scale(RED, 0.7), (1, 0, 0))
    sh.beam(rows[2][0], rows[2][1], (0.06, 0.05), hexc(0xC9C2B2))
    # The seat across the hull's inside, and the feet under it
    for k in range(5):
        z = -0.4 + k * 0.165
        sh.box((-0.62, 0.5, z), (0.86, 0.535, z + 0.14), RED, vary=0.12)
    for x in (-0.75, 0.6):
        sh.box((x - 0.05, -0.3, -0.42), (x + 0.05, 0.24, 0.42), WOOD, vary=0.1)
    return sh


def shore():
    sh = Shape("shore", SEED + 3)
    x = -3.0
    while x < 3.0:
        w = sh.rng.uniform(0.5, 1.05)
        rock(sh, (x + w / 2, sh.rng.uniform(0.02, 0.16), sh.rng.uniform(-0.12, 0.12)), w * 0.44, sh.jitter(STONE, 0.12, 0.03))
        x += w * 0.86
    for _ in range(34):
        rock(sh, (sh.rng.uniform(-3, 3), sh.rng.uniform(-0.3, -0.05), sh.rng.uniform(-1.7, -0.5)), sh.rng.uniform(0.07, 0.2), sh.jitter(scale(STONE, 0.85), 0.2, 0.04))
    return sh


def walnut():
    """A trunk that forks low, and leaves as single bent cards in loose clumps, so the sky shows between them."""
    sh = Shape("walnut", SEED + 4)
    BARK = hexc(0x4A4036)
    limb(sh, [((0, -0.6, 0), 0.27), ((0.05, 1.2, 0.03), 0.2), ((0.0, 2.3, 0.0), 0.17)], BARK, sides=9)
    tips = []
    for n in range(7):
        a = n * 2.4
        reach, high = sh.rng.uniform(2.0, 3.1), sh.rng.uniform(3.4, 5.6)
        mid = (math.cos(a) * reach * 0.45, 2.3 + (high - 2.3) * 0.62, math.sin(a) * reach * 0.45)
        tip = (math.cos(a) * reach, high, math.sin(a) * reach)
        limb(sh, [((0, 2.2, 0), 0.12), (mid, 0.075), (tip, 0.03)], BARK, sides=6)
        tips += [(Vector(tip), 1.15), (Vector(mid) + Vector((0, 0.7, 0)), 1.0)]
    tips.append((Vector((0, 5.7, 0)), 1.35))
    LEAF, PALE = hexc(0x4C5A1E), hexc(0x8E8A2C)
    for at, r in tips:
        for _ in range(74):
            d = Vector((sh.rng.gauss(0, 1), sh.rng.gauss(0, 0.75), sh.rng.gauss(0, 1)))
            d = d.normalized() * r * sh.rng.uniform(0.45, 1.05)
            c = at + d
            along = Vector((sh.rng.gauss(0, 1), sh.rng.gauss(-0.5, 0.6), sh.rng.gauss(0, 1))).normalized()
            across = along.cross(Vector((sh.rng.gauss(0, 1), 1, sh.rng.gauss(0, 1)))).normalized()
            n = along.cross(across)
            size = sh.rng.uniform(0.16, 0.28)
            card = [c - along * size, c + across * size * 0.5, c + along * size, c - across * size * 0.5]
            tone = sh.jitter(mix(LEAF, PALE, sh.rng.random() ** 2), 0.14)
            sh.face(card, tone, n)
            sh.face([v - n * 0.006 for v in card], scale(tone, 0.8), -n)
    return sh


def napper():
    sh = Shape("napper", SEED + 5)
    sh.rounded = True
    BLACK, JEAN = hexc(0x1E1F22), hexc(0x24262B)
    person(sh, (-0.86, 0.17, 0.0), Vector((-0.45, 0.17, 0)), Vector((0.08, 0.14, 0)),
           [((-0.5, 0.18, -0.2), (-0.22, 0.12, -0.36), (-0.12, 0.3, -0.12)), ((-0.5, 0.18, 0.2), (-0.22, 0.12, 0.36), (-0.12, 0.3, 0.08))],
           [((0.12, 0.14, -0.1), (0.5, 0.52, -0.12), (0.72, 0.09, -0.12)), ((0.12, 0.14, 0.1), (0.56, 0.47, 0.13), (0.86, 0.09, 0.14))],
           BLACK, JEAN, [(0.88, 0.05, -0.13), (1.02, 0.05, 0.15)], hair=hexc(0x2A211B), face=(0, 1, 0))
    # Dark glasses against the sun, and the nose
    ball(sh, (-0.845, 0.268, 0), 0.02, hexc(0xA07A62), rows=5, sides=7, squash=(1.2, 1.0, 0.8))
    for s in (1, -1):
        ball(sh, (-0.885, 0.262, 0.037 * s), 0.034, hexc(0x141517), rows=6, sides=10, squash=(0.7, 0.5, 1.0), vary=0)
        sh.beam((-0.89, 0.255, 0.066 * s), (-0.9, 0.18, 0.1 * s), (0.008, 0.012), hexc(0x141517))
    return sh


def bear(a, b):
    """The canton's flag in a grid: red with a gold band from corner to corner, a black bear walking up it."""
    band = abs((1 - a) - b) < 0.24
    line = 1 - a - b
    body = abs(line) < 0.085 and 0.22 < a < 0.8
    legs = 0.05 < line < 0.17 and any(abs(a - at) < 0.045 for at in (0.3, 0.44, 0.6, 0.72))
    return hexc(0x1C1B1B) if body or legs else hexc(0xD0A02A) if band else hexc(0xB3241F)


def street_flags():
    """16 m from post to post, the wire 6.4 m up with a little sag."""
    sh = Shape("street_flags", SEED + 6)
    STEEL = hexc(0x4A4C4E)
    half, top = 8.0, 6.6
    for s in (1, -1):
        sh.tube((s * half, -1.2, 0), (s * half, top + 0.15, 0), 0.07, 0.05, STEEL, sides=8)
        ball(sh, (s * half, top + 0.18, 0), 0.07, STEEL, rows=4, sides=7)
    wire = lambda x: top - 0.28 * (1 - (x / half) ** 2)
    n = 12
    for i in range(n):
        x0, x1 = -half + 2 * half * i / n, -half + 2 * half * (i + 1) / n
        sh.tube((x0, wire(x0), 0), (x1, wire(x1), 0), 0.012, 0.012, STEEL, sides=5)
    for middle, cloth in ((-1.5, bear), (1.5, cross)):
        m, size = 20, 1.3

        def p(i, k):
            a, b = i / m, k / m
            x = middle - size / 2 + size * a
            return Vector((x, wire(x) - 0.06 - size * b, 0.07 * math.sin(b * 4 + a * 3 + middle) * b))

        for i in range(m):
            for k in range(m):
                q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
                # (each side reads the right way round, as a flag sewn from two)
                for s in (1, -1):
                    a = (i + 0.5) / m
                    sh.face([v + Vector((0, 0, 0.004 * s)) for v in q], sh.jitter(cloth(a if s < 0 else 1 - a, (k + 0.5) / m), 0.03), (0, 0, s))
    return sh


def grid_pad():
    sh = Shape("grid_pad", SEED + 7)
    PALE, TURF = hexc(0x6E6A61), hexc(0x3E4A22)
    w, d, cell = 5.4, 3.0, 0.3
    nx, nz, rib = round(w / cell), round(d / cell), 0.045
    # Ribs and turf lie in one plane and share no ground, so the pad is flush and nothing on it flickers
    up, y = (0, 1, 0), 0.03
    quad = lambda x0, x1, z0, z1, colour: sh.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], colour, up)
    sh.box((-w / 2 - rib, -0.4, -d / 2 - rib), (w / 2 + rib, y, d / 2 + rib), PALE, vary=0.05, skip=("-y", "+y"))
    for i in range(nx + 1):
        x = -w / 2 + i * cell
        for k in range(nz + 1):
            z = -d / 2 + k * cell
            quad(x - rib, x + rib, z - rib, z + rib, sh.jitter(PALE, 0.08))
            if i < nx:
                quad(x + rib, x + cell - rib, z - rib, z + rib, sh.jitter(PALE, 0.08))
            if k < nz:
                quad(x - rib, x + rib, z + rib, z + cell - rib, sh.jitter(PALE, 0.08))
            if i < nx and k < nz:
                quad(x + rib, x + cell - rib, z + rib, z + cell - rib, sh.jitter(TURF, 0.25, 0.08))
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "oberland.glb"), [swan(), boat_bench(), shore(), walnut(), napper(), street_flags(), grid_pad()], SEED, BUDGET, reach=0.7)
    if preview:
        previews(preview, {"swan": ((-1.7, 1.0, -1.3), (0, 0.35, 0)), "boat_bench": ((1.6, 1.7, -4.0), (-0.2, 0.55, 0)), "shore": ((1.5, 1.8, -5.5), (0, 0, 0)),
                           "walnut": ((3, 2.2, -13), (0, 3.4, 0)), "napper": ((0.8, 1.5, -2.6), (0, 0.2, 0)), "street_flags": ((2, 1.7, -14), (0, 4.2, 0)), "grid_pad": ((1.5, 2.4, -5.5), (0, 0, 0))})
