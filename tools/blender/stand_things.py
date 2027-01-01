"""Small things of the reference photos that stand where riders stop (assets/places/stand.glb): a cairn, a waymark post
covered in riders' stickers, a picnic table of pale boards, and a tall beer on a little pallet with its mat.

Run: blender --background --factory-startup --python tools/blender/stand_things.py
"""

import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from finds import GRANITE, sticker  # noqa: E402
import village_houses as vh  # noqa: E402
from village_kit import Shape, finish, hexc, scale  # noqa: E402

SEED = 7300
PINE = scale(hexc(0xC09A66), 0.62)
ZINC = hexc(0x8D9296)
YELLOW = hexc(0xD9A500)
BEER, FOAM, GLASS = hexc(0xC27A12), hexc(0xF1ECDD), hexc(0xC9D6D8)
STICKERS = [hexc(c) for c in (0xC8322B, 0x1F4E9C, 0xE8E6DF, 0x202224, 0xE0A312, 0x2F7D4A, 0xD96A1E, 0x6FA9C9, 0x7A3B78)]


def block(sh, at, half, high, turn, tone, tip=0.0):
    """A broken stone: a slab of five to seven uneven sides, its edges worn, its top a little off level."""
    at, sides = Vector(at), sh.rng.randint(5, 7)
    reach = [sh.rng.uniform(0.8, 1.12) for _ in range(sides)]
    lean = (sh.rng.uniform(-0.09, 0.09) + tip, sh.rng.uniform(-0.09, 0.09))

    def p(level, n):
        y, r = ((0.0, 0.84), (0.22, 1.0), (0.8, 0.97), (1.0, 0.8))[level]
        t = turn + 2 * math.pi * (n % sides) / sides
        x, z = math.cos(t) * half[0] * r * reach[n % sides], math.sin(t) * half[1] * r * reach[n % sides]
        return at + Vector((x, y * high + lean[0] * x + lean[1] * z, z))

    for level in range(3):
        for n in range(sides):
            q = [p(level, n), p(level, n + 1), p(level + 1, n + 1), p(level + 1, n)]
            sh.face(q, sh.jitter(tone, 0.06, 0.01), sum(q, Vector()) / 4 - (at + Vector((0, high / 2, 0))))
    sh.face([p(3, n) for n in range(sides)], sh.jitter(scale(tone, 1.08), 0.05, 0.01), (0, 1, 0))
    sh.face([p(0, n) for n in range(sides)], scale(tone, 0.8), (0, -1, 0))


def cairn():
    """Stones piled by those who passed, chest high: blocks at its foot, smaller ones as it rises, one stood on its end."""
    sh = Shape("cairn", SEED)
    y = -0.05
    for ring, (count, out, r, high) in enumerate(((6, 0.4, 0.25, 0.26), (5, 0.33, 0.24, 0.2), (5, 0.27, 0.2, 0.17), (4, 0.2, 0.2, 0.18), (3, 0.14, 0.18, 0.14), (2, 0.09, 0.16, 0.13), (1, 0.01, 0.17, 0.1))):
        for n in range(count):
            a = 2 * math.pi * (n + 0.5 * (ring % 2)) / count + sh.rng.uniform(-0.2, 0.2)
            o, size = out * sh.rng.uniform(0.85, 1.12), r * sh.rng.uniform(0.85, 1.2)
            block(sh, (math.cos(a) * o, y + sh.rng.uniform(-0.03, 0.01), math.sin(a) * o), (size * sh.rng.uniform(0.9, 1.25), size), high * sh.rng.uniform(0.95, 1.2), sh.rng.uniform(0, 6.28), scale(GRANITE, sh.rng.uniform(0.62, 1.0)))
        # (small ones wedged into the middle, so no light comes through)
        if count > 2:
            block(sh, (0, y, 0), (out, out), high, 0.3, scale(GRANITE, 0.5))
        y += high * 0.93
    block(sh, (0.02, y - 0.01, 0), (0.09, 0.07), 0.27, 0.7, scale(GRANITE, 0.85), tip=0.1)
    return sh


def post():
    """A waymark: a zinc pole with two blank yellow blades, and stickers up the pole and over the plate it carries."""
    sh = Shape("post", SEED + 1)
    R = 0.038
    sh.tube((0, -0.3, 0), (0, 2.62, 0), R, R, ZINC, sides=8)
    sh.box((-0.05, 2.62, -0.05), (0.05, 2.65, 0.05), scale(ZINC, 0.8), skip=("-y",))
    for y, turn in ((2.36, 0.5), (2.12, 2.75)):
        d, side = Vector((math.cos(turn), 0, math.sin(turn))), Vector((-math.sin(turn), 0, math.cos(turn)))
        for s in (1, -1):
            off = side * (s * (R + 0.012))
            at = lambda along, up: d * along + Vector((0, y + up, 0)) + off
            sh.face([at(-0.12, -0.075), at(0.42, -0.075), at(0.42, 0.075), at(-0.12, 0.075)], YELLOW, side * s)
            sh.face([at(0.42, -0.075), at(0.5, 0), at(0.42, 0.075)], hexc(0xE8E6DF), side * s)
    # The plate, both its sides under stickers
    sh.box((-0.24, 1.2, -R - 0.03), (0.24, 1.56, -R - 0.012), hexc(0xB9BDBE))
    for face, z in ((-1, -R - 0.03), (1, -R - 0.012)):
        for n in range(17):
            if face > 0 and n % 2:
                continue
            w, h = sh.rng.uniform(0.07, 0.13), sh.rng.uniform(0.05, 0.09)
            x, y = -0.17 + 0.115 * (n % 4) + sh.rng.uniform(-0.01, 0.01), 1.24 + 0.075 * (n // 4) + sh.rng.uniform(-0.01, 0.01)
            if face > 0 and abs(x) < 0.09:
                continue
            tilt = sh.rng.uniform(-0.25, 0.25)
            along, up = Vector((math.cos(tilt), math.sin(tilt), 0)), Vector((-math.sin(tilt), math.cos(tilt), 0))
            lift = 0.012 + 0.004 * (n % 5)
            colour = STICKERS[(n * 4 + (face > 0)) % len(STICKERS)]
            round_ = n % 5 == 2
            sticker(sh, (x, y, z + face * lift), along, up, (0, 0, face), w, h, colour, round_)
            # (a bar or a dot of another colour on it, as a design has)
            inner = STICKERS[(n * 4 + 5) % len(STICKERS)]
            sticker(sh, (x, y, z + face * (lift + 0.016)), along, up, (0, 0, face), w * 0.55, h * 0.3, inner, round_)
    # and round the pole
    for n in range(13):
        a, y = n * 2.4, 0.62 + 0.115 * (n % 5) + (0.42 if n > 9 else 0) + sh.rng.uniform(-0.02, 0.02)
        out = Vector((math.cos(a), 0, math.sin(a)))
        if 1.12 < y < 1.62:
            y += 0.5
        sticker(sh, out * (R + 0.014) + Vector((0, y, 0)), Vector((-out.z, 0, out.x)), (0, 1, 0), out, 0.05, sh.rng.uniform(0.05, 0.1), STICKERS[(n * 2) % len(STICKERS)])
    return sh


def picnic():
    """A table and its two benches of one frame, pale boards gone grey at the ends: 1.8 m long, 0.74 m high."""
    sh = Shape("picnic", SEED + 2)
    for n in range(5):
        z = -0.32 + 0.16 * n
        sh.box((-0.9, 0.7, z - 0.07), (0.9, 0.74, z + 0.07), sh.jitter(PINE, 0.08, 0.02))
    for s in (-1, 1):
        for z in (0.6, 0.74):
            sh.box((-0.9, 0.42, s * z - 0.06), (0.9, 0.455, s * z + 0.06), sh.jitter(PINE, 0.08, 0.02))
    dark = scale(PINE, 0.78)
    for x in (-0.62, 0.62):
        sh.box((x - 0.03, 0.62, -0.36), (x + 0.03, 0.698, 0.36), dark)
        sh.box((x - 0.03, 0.34, -0.8), (x + 0.03, 0.418, 0.8), dark)
        for s in (-1, 1):
            sh.beam((x + 0.05, -0.12, s * 0.62), (x + 0.05, 0.69, s * 0.2), (0.045, 0.09), dark)
    return sh


def beer():
    """A tall glass, waisted, its head over the rim (on what beer_set() lays: a node of its own, since it is lifted)."""
    sh = Shape("beer", SEED + 3)
    rings = [(0.024, 0.034, GLASS), (0.036, 0.032, BEER), (0.1, 0.034, BEER), (0.16, 0.043, BEER), (0.176, 0.044, FOAM), (0.205, 0.0435, FOAM), (0.226, 0.037, FOAM), (0.236, 0.02, FOAM)]
    for (y0, r0, _), (y1, r1, colour) in zip(rings, rings[1:]):
        sh.tube((0, y0, 0), (0, y1, 0), r0, r1, colour, sides=12)
    pts = [Vector((math.cos(t) * 0.02, 0.236, math.sin(t) * 0.02)) for t in (2 * math.pi * n / 12 for n in range(12))]
    sh.face(pts, FOAM, (0, 1, 0))
    return sh


def beer_set():
    """What a tall glass stands on, a pallet a hand wide; a mat and a tumbler of water beside it."""
    sh = Shape("beer_set", SEED + 4)
    for z in (-0.055, 0.0, 0.055):
        sh.box((-0.075, 0.0, z - 0.008), (0.075, 0.016, z + 0.008), PINE, skip=("-y",))
    for n in range(5):
        x = -0.06 + 0.03 * n
        sh.box((x - 0.011, 0.016, -0.065), (x + 0.011, 0.023, 0.065), scale(PINE, 1.25), skip=("-y",))
    # The mat, white round a black field
    x0, x1, z0, z1, e, white = -0.2, -0.107, 0.03, 0.123, 0.008, hexc(0xE4E1D8)
    sh.box((x0 + e, 0.0, z0 + e), (x1 - e, 0.004, z1 - e), hexc(0x1D1E20), skip=("-y", "-x", "+x", "-z", "+z"))
    for a, b in (((x0, z0), (x1, z0 + e)), ((x0, z1 - e), (x1, z1)), ((x0, z0 + e), (x0 + e, z1 - e)), ((x1 - e, z0 + e), (x1, z1 - e))):
        sh.box((a[0], 0.0, a[1]), (b[0], 0.004, b[1]), white, skip=("-y",))
    sh.tube((0.13, 0.0, 0.08), (0.13, 0.085, 0.08), 0.031, 0.034, GLASS, sides=10)
    sh.face([Vector((0.13 + math.cos(t) * 0.034, 0.085, 0.08 + math.sin(t) * 0.034)) for t in (2 * math.pi * n / 10 for n in range(10))], hexc(0xA9BCC2), (0, 1, 0))
    return sh


VIEWS = {"cairn": ((-1.6, 1.5, -2.4), (0, 0.6, 0)), "post": ((-0.7, 1.7, -2.3), (0, 1.45, 0)), "picnic": ((-2.0, 1.6, -2.6), (0, 0.4, 0)), "beer": ((-0.25, 0.32, -0.45), (-0.02, 0.1, 0.02))}

if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "stand.glb"), [cairn(), post(), picnic(), beer(), beer_set()], SEED, vh.BUDGET, reach=0.4)
    if preview:
        from finds import previews
        previews(preview, VIEWS)
