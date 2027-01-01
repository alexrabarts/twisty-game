"""The old fort in the hill over Andermatt, from the owner's photos, in a file of its own (assets/places/fort.glb):
`gunpit`, an open gun position with walls of concrete capped with rough granite and turf at their backs, and `outlook`,
the slab and the boulder at the edge of the hill where people stop to look at the valley, and the `heather` round it.

Run: blender --background --factory-startup --python tools/blender/fort.py
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from finds import GRANITE, TURF, previews  # noqa: E402
from village_kit import Shape, finish, hexc, scale  # noqa: E402

SEED, BUDGET = 1905, 6000


def worn(sh, at, size, tone=GRANITE, turn=0.0, square=0.55, rows=5, sides=10, lump=0.07, vary=0.07):
    """A block the weather has rounded: `size` is its half width, height and depth, `square` from a ball (1) to a box (0).
    Paler on top, where the sun and the lichen are, and dark at its foot."""
    at, a0, b0 = Vector(at), sh.rng.uniform(0, 6), sh.rng.uniform(0, 6)
    c, s = math.cos(turn), math.sin(turn)
    soft = lambda v: math.copysign(abs(v) ** square, v)

    def p(i, n):
        a, b = math.pi * i / rows, 2 * math.pi * (n % sides) / sides
        x, y, z = soft(math.sin(a)) * soft(math.cos(b)), soft(math.cos(a)), soft(math.sin(a)) * soft(math.sin(b))
        k = 1 + lump * (math.sin(2.3 * x + a0) + math.sin(3.1 * z + b0) + 0.7 * math.sin(4.3 * y + a0 + b0))
        x, y, z = x * size[0] * k, y * size[1] * k, z * size[2] * k
        return at + Vector((c * x + s * z, y, c * z - s * x))

    def stain(q):
        # (told by the place alone, so faces that meet agree: a soft mottle, lichen in low patches, darker at the foot)
        x, y, z = (q - at) * 2.6
        mottle = math.sin(3.1 * x + a0) * math.sin(2.7 * z + b0) + 0.6 * math.sin(5.3 * x - 4.1 * z + 2 * y + b0)
        up = (q.y - at.y) / max(size[1], 1e-6)
        shade = scale(tone, 0.95 + 0.12 * up + vary * mottle)
        crust = max(0.0, min(1.0, mottle * 1.6 - 0.9)) * 0.35
        return tuple(u * (1 - crust) + v * crust for u, v in zip(shade, hexc(0x77784A)))

    for i in range(rows):
        for n in range(sides):
            quad = [p(i, n), p(i, n + 1), p(i + 1, n + 1), p(i + 1, n)]
            quad = [quad[0], quad[2], quad[3]] if i == 0 else quad[:3] if i == rows - 1 else quad
            out = sum(quad, Vector()) / len(quad) - at
            for tri in ([quad] if len(quad) == 3 else ([quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]])):
                if (Vector(tri[1]) - Vector(tri[0])).cross(Vector(tri[2]) - Vector(tri[0])).length > 1e-6:
                    sh.face(tri, [stain(q) for q in tri], out, "rock")


STRAW = [hexc(c) for c in (0xA8935A, 0x958650, 0xB59F66, 0x7F7A44, 0x8C7446)]


def tussock(sh, at, high, blades=5, tones=STRAW, spread=0.5, wide=0.09):
    """A tuft of long dry grass: each blade one narrow leaf, bent over by the wind and dark at its root."""
    at, wind = Vector(at), Vector((0.28, 0, 0.16))
    for _ in range(blades):
        b = sh.rng.uniform(0, 2 * math.pi)
        out, tall = Vector((math.cos(b), 0, math.sin(b))), high * sh.rng.uniform(0.6, 1.15)
        side, root = Vector((-out.z, 0, out.x)) * 0.0075 * sh.rng.uniform(0.8, 1.5), at + out * wide * sh.rng.random()
        tip = root + out * tall * spread * sh.rng.uniform(0.2, 1) + wind * tall + Vector((0, tall * sh.rng.uniform(0.75, 1), 0))
        tone = sh.jitter(sh.rng.choice(tones), 0.12, 0.03)
        sh.face([root - side, root + side, tip], [scale(tone, 0.5)] * 2 + [scale(tone, 1.1)], out * -0.4 + Vector((0, 1, 0)))


def gunpit():
    """An open gun position, 5.2 by 8.6 m inside, its way in at the front (-z): walls of old concrete capped with rough
    granite, turf banked against their backs, a store in one wall and the mouth of a pipe in the other."""
    sh = Shape("gunpit", SEED + 9)
    OLD = hexc(0x7D7A70)
    BANK = [hexc(c) for c in (0x575330, 0x4E4D2A, 0x5F5834, 0x484A28)]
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
                sh.face([p0, q0, q1, p1], sh.jitter(sh.rng.choice(BANK), 0.06), out * 0.5 + Vector((0, 1, 0)), "turf")
            # (the earth behind the wall, seen where a stone of its cap is gone)
            sh.face([p + Vector((0, h0 - 0.01, 0)), q + Vector((0, h1 - 0.01, 0)), line(q, h1, u1)[0], line(p, h0, u0)[0]], sh.jitter(hexc(0x4A4230), 0.1), (0, 1, 0))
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
            # (rough blocks of every size, a few sunk or gone: the wall has stood open for eighty years)
            if sh.rng.random() > 0.1 or u <= 0:
                sink = sh.rng.choice((0.1, 0.16, 0.3))
                worn(sh, c + Vector((0, tall * (0.5 - sink), 0)), ((e - u) / 2 + 0.01, tall * sh.rng.uniform(0.6, 0.95), back / 2), scale(GRANITE, sh.rng.uniform(0.62, 0.88)), math.atan2(-w.z, w.x), sh.rng.uniform(0.42, 0.7), rows=4, sides=8, lump=0.09)
            u = e
    # Round the two corners at the back, from one run's bank to the next
    for a, b in ((ends[1], ends[2]), (ends[3], ends[4])):
        mid = [Vector((math.copysign(max(abs(p.x), abs(q.x)) * 0.93, p.x), (p.y + q.y) / 2, max(p.z, q.z) * 0.95)) for p, q in zip(a, b)]
        for u, v in ((a, mid), (mid, b)):
            for (p0, q0), (p1, q1) in zip(zip(u, v), list(zip(u, v))[1:]):
                sh.face([p0, q0, q1, p1], sh.jitter(sh.rng.choice(BANK), 0.06), (p0.x * 0.1, 1, 0.3), "turf")
    # The banks' own ends, down to the ground before them
    for s in (-1, 1):
        h, x = height(FRONT), s * HALF
        edge = [Vector((x + s * d, y, FRONT)) for d, y in ((0.0, LOW), (0.0, h), (0.42, h + 0.1), (1.3, h + 0.16), (2.5, h * 0.45), (4.2, LOW))]
        sh.face(edge, sh.jitter(TURF[0], 0.08), (0, 0, -1))
    # The two ends of the walls at the way in, each a great block set on end
    for s in (-1, 1):
        sh.box((min(s * 2.55, s * 3.15), LOW, FRONT - 0.5), (max(s * 2.55, s * 3.15), 0.5, FRONT + 0.2), scale(GRANITE, 0.8), vary=0.08)
        worn(sh, (s * 3.75, 0.05, FRONT - 0.1), (0.72, 0.5, 0.55), turn=s * 0.4, square=0.75, lump=0.1)
    for x, z, size in ((-1.4, 2.9, 0.16), (0.9, 3.4, 0.2), (1.7, 1.2, 0.14), (-1.9, -0.8, 0.12)):
        worn(sh, (x, 0.02, z), (size * 1.3, size * 0.7, size), turn=z, square=0.8, rows=4, sides=7, lump=0.12)
    # Long dry grass: thick along the foot of the walls and on the banks, thin down the middle where people walk
    for _ in range(230):
        x, z = sh.rng.uniform(-HALF + 0.1, HALF - 0.1), sh.rng.uniform(FRONT - 1.2, BACK - 0.1)
        if abs(x) < 1.0 and sh.rng.random() < 0.72:
            continue
        tussock(sh, (x, -0.04, z), sh.rng.uniform(0.16, 0.34) * (1.25 if abs(x) > 1.8 else 1), 7)
    for _ in range(190):
        s, z, d = sh.rng.choice((-1, 1)), sh.rng.uniform(FRONT + 0.2, BACK), sh.rng.uniform(0.55, 2.3)
        h = height(z)
        y = h + 0.1 + 0.06 * (d - 0.42) if d < 1.3 else h + 0.16 - (d - 1.3) / 1.2 * (h * 0.55 + 0.16)
        tussock(sh, (s * (HALF + d), y - 0.05, z), sh.rng.uniform(0.18, 0.36), 7)
    sh.rounded = True
    return sh


def outlook():
    """The edge of the hill where people stop to look: a low slab to stand on, a grey boulder beside it on the right of
    who looks out (-z)."""
    sh = Shape("outlook", SEED + 21)
    worn(sh, (0.0, -0.2, 0.05), (0.85, 0.32, 0.6), scale(GRANITE, 0.8), 0.2, 0.6, rows=6, sides=14, lump=0.04)
    worn(sh, (1.55, 0.1, 0.25), (0.85, 0.52, 0.62), scale(GRANITE, 0.68), -0.3, 0.72, rows=12, sides=22, lump=0.1, vary=0.1)
    worn(sh, (-1.9, -0.12, 0.9), (0.6, 0.26, 0.42), scale(GRANITE, 0.74), 0.5, 0.7, rows=5, sides=11, lump=0.08)
    sh.rounded = True
    return sh


def heather():
    """A cushion of dry heather with long grass at its edge: placed many times, each on the ground where it stands."""
    sh = Shape("heather", SEED + 22)
    HEATHER = [hexc(c) for c in (0x5A3B34, 0x6B4A38, 0x47502E, 0x38452A, 0x6E443E)]
    for _ in range(9):
        a, d = sh.rng.uniform(0, 2 * math.pi), 0.42 * math.sqrt(sh.rng.random())
        tussock(sh, (math.cos(a) * d, -0.06, math.sin(a) * d), 0.3 - 0.25 * d, 26, HEATHER, 0.7, 0.16)
    for _ in range(9):
        a, d = sh.rng.uniform(0, 2 * math.pi), sh.rng.uniform(0.35, 0.85)
        tussock(sh, (math.cos(a) * d, -0.05, math.sin(a) * d), sh.rng.uniform(0.2, 0.36), 8)
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "fort.glb"), [gunpit(), outlook(), heather()], SEED, BUDGET, reach=0.7, normals=True)
    if preview:
        previews(preview, {"gunpit": ((-3.5, 4.2, -11.0), (0, 0.2, 0)), "outlook": ((1.2, 1.5, 6.0), (0.3, 0.1, 0)), "heather": ((0.6, 0.9, 2.0), (0, 0.1, 0))})
