# The old fortifications at the top of leg 3's hidden track (js/world/forts.js), each one node of
# assets/forts/forts.glb, from the owner's photos as numbers and neutral words only:
#   casemate   a vaulted shelter of dressed granite blocks dug into the hill, its arched front a course of blocks
#              round a doorway, a steel double door with two small mesh windows, turf over the vault
#   shelter    a low squat shelter half in the ground, granite front, one steel door, turf roof
#   pit        an open gun pit: a ring of dry-stone walls 0.8 m high round a grass floor, one side faced in concrete
#   embrasure  a concrete gun position in the rock: a block with a deep firing slot, painted in camouflage patches
#   hut        a small low stone barracks with a shallow slab roof, a steel door and a small deep-set window
#   fence      four angle-iron posts with three strands of wire, 9 m long
#
# Every node stands on its own origin, its front toward -z (the game turns it to face the track), the ground at
# y = 0; each goes 0.6 m below it so it sits into a slope. No text, no sign, no insignia.
#
#   blender --background --factory-startup --python tools/blender/forts.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common
import village_kit
from village_kit import UP, Frame, Shape, finish, hexc, scale

# The kinds of face the surface maps cover (tools/blender/forts_surfaces.py, WorldForts.SURFACE): each a material of
# its own in the file, which the game lays on its atlas cell
village_kit.TAGS = village_kit.TAGS + ("turf", "granite", "concrete", "steel", "hutstone")

SEED = 1944
BUDGET = 3200
SINK = 0.6

# Colours measured on the owner's photos (sRGB)
GRANITE = (0.48, 0.45, 0.40)
GRANITE_DARK = (0.38, 0.36, 0.32)
TURF = (0.44, 0.40, 0.27)
TURF_GREEN = (0.40, 0.42, 0.26)
TURF_DRY = (0.54, 0.48, 0.33)
STEEL = (0.50, 0.48, 0.44)
RUST = (0.45, 0.32, 0.22)
MESH = (0.2, 0.2, 0.2)
DARK = (0.06, 0.06, 0.07)
CONCRETE = (0.62, 0.62, 0.60)
CAMO = [(0.38, 0.40, 0.34), (0.52, 0.52, 0.49), (0.55, 0.51, 0.42), (0.43, 0.40, 0.35)]
SLATE = (0.52, 0.50, 0.45)
TIMBER = hexc(0x5A4433)
IRON = (0.22, 0.20, 0.19)
GRAVEL = (0.40, 0.37, 0.31)


def mound(sh, x0, x1, z0, z1, top, colour, spread=1.6, rocks=3):
    """A turf mound over a vault, rounded across (a half ellipse from x0 - spread to x1 + spread) and falling to the
    ground toward its back (z1); its front (z0) is turf down to the ground on either side of what stands before it."""
    mid, half = (x0 + x1) / 2, (x1 - x0) / 2 + spread
    skew, sag = sh.rng.uniform(-0.3, 0.3), sh.rng.uniform(0.08, 0.16)
    across, along = 12, 9
    def height(u, v):
        # u from -1 to 1 across, v from 0 (front) to 1 (back); a little uneven, as turf over rubble is
        # (a flattened crown, lumps of turf over rubble at two sizes, never a smooth shell)
        # (the crest off the middle and its height rising and falling along it: no mound is a half barrel)
        w_ = u - skew * (1 - u * u)
        crown = max(0.0, 1 - w_ * w_) ** 0.4
        fall = (1 - max(0.0, v - 0.35) / 0.65) * (1 + sag * math.sin(v * 5.0 + skew * 7))
        bump = 0.38 * (sh.noise((u * 2.3, v * 2.1, 0.5)) - 0.5) + 0.16 * (sh.noise((u * 7.3, v * 6.1, 2.5)) - 0.5)
        return -SINK + (top + SINK) * crown * fall + bump * min(1.0, crown * 2) * fall
    pt = lambda u, v: (mid + u * half, height(u, v), z0 + (z1 - z0) * v)
    for n in range(along):
        v0, v1 = n / along, (n + 1) / along
        for m in range(across):
            u0, u1 = -1 + 2 * m / across, -1 + 2 * (m + 1) / across
            quad = [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)]
            tints = [scale(mix_turf(sh, colour, q[1] / max(top, 0.1), q), 0.8 + 0.25 * max(0, q[1]) / max(top, 0.1)) for q in quad]
            sh.face(quad, tints, (0, 1, 0), "turf")
    # The front: the mound's section at z0 faced in rough dry stone (each piece its own shade) up to a turf lip
    ring = [pt(-1 + 2 * m / across, 0) for m in range(across + 1)]
    for a, b in zip(ring, ring[1:]):
        # (stone to 0.6 m over the ground or the mound's own height there, whichever is lower; faced high, the whole
        # section read as a grey hull round the front)
        ha, hb = min(a[1], 0.6), min(b[1], 0.6)
        stone = scale(sh.jitter(GRANITE, 0.12, 0.04), 0.85 + 0.2 * sh.rng.random())
        sh.face([(a[0], -SINK, z0 - 0.02), (b[0], -SINK, z0 - 0.02), (b[0], hb, z0 - 0.02), (a[0], ha, z0 - 0.02)], [scale(stone, 0.8), scale(stone, 0.8), stone, stone], (0, 0, -1), "granite")
        if a[1] > ha or b[1] > hb:
            sh.face([(a[0], ha, z0), (b[0], hb, z0), b, a], [mix_turf(sh, colour, 0.95, a), mix_turf(sh, colour, 0.95, b), mix_turf(sh, colour, 1.0, b), mix_turf(sh, colour, 1.0, a)], (0, 0.3, -1), "turf")
    # Rocks breaking through the turf, a third of each above it
    for k in range(rocks):
        u, v = sh.rng.uniform(-0.7, 0.7), sh.rng.uniform(0.15, 0.7)
        size = sh.rng.uniform(0.35, 0.7)
        x, y, z = pt(u, v)
        boulder(sh, (x, y - size * 0.15, z), (size, size * 0.6, size * 0.8), int(sh.rng.random() * 1e6))


def mix_turf(sh, colour, k, at=None):
    """Turf in patches: dry yellow-brown, green where water gathers low down, the base between."""
    n = sh.noise(at, 2.2) if at is not None else 0.5
    green = max(0.0, min(1.0, (1 - k) * 0.25 + (0.35 - n) * 1.2))
    dry = max(0.0, min(1.0, (n - 0.3) * 2.5))
    c = tuple(colour[i] + (TURF_GREEN[i] - colour[i]) * green + (TURF_DRY[i] - colour[i]) * dry for i in range(3))
    return sh.jitter(c, 0.1, 0.05)


def boulder(sh, at, size, seed):
    """A granite boulder: an octahedron split once, its corners pushed out unevenly, sat into the ground."""
    import random
    rng = random.Random(seed)
    base = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    faces = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    verts = [list(v) for v in base]
    cache = {}
    def middle(a, b):
        key = (min(a, b), max(a, b))
        if key not in cache:
            m = [(verts[a][k] + verts[b][k]) / 2 for k in range(3)]
            n = math.sqrt(sum(c * c for c in m))
            verts.append([c / n for c in m])
            cache[key] = len(verts) - 1
        return cache[key]
    split = faces
    for _ in range(2):
        finer = []
        for a, b, c in split:
            ab, bc, ca = middle(a, b), middle(b, c), middle(c, a)
            finer += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        split = finer
    sx, sy, sz = size
    # (a broad noise over the sphere rather than a jolt per corner: a rounded, lumpy stone, a third of it in the ground)
    lump = lambda v: 0.85 + 0.3 * sh.noise((v[0] * 1.7 + seed, v[1] * 1.7, v[2] * 1.7), 1.0)
    pts = [(at[0] + v[0] * sx * lump(v), at[1] - sy * 0.35 + v[1] * sy * lump(v), at[2] + v[2] * sz * lump(v)) for v in verts]
    for a, b, c in split:
        centre = tuple((pts[a][k] + pts[b][k] + pts[c][k]) / 3 - at[k] for k in range(3))
        tint = sh.jitter(GRANITE, 0.1, 0.03)
        if sh.rng.random() < 0.15:
            tint = tuple(tint[i] + (LICHEN[i] - tint[i]) * 0.35 for i in range(3))
        # Lichen and weather darken it toward the ground
        sh.face([pts[a], pts[b], pts[c]], [scale(tint, 0.9 + 0.15 * max(0, (pts[q][1] - at[1]) / sy)) for q in (a, b, c)], centre, "granite")


LICHEN = (0.64, 0.55, 0.40)


def rubble(sh, frame, s0, s1, y0, y1, d0, d1, colour, tag="granite"):
    """A rough stone on a wall's top: a block whose four top corners stand at their own heights, its faces each a
    shade of its own, so the top line breaks and the stone reads as split, not sawn."""
    tops = [y1 + sh.rng.uniform(-0.09, 0.06) for _ in range(4)]
    c = lambda s, y, d: frame.p(s, y, d)
    lo = [c(s0, y0, d0), c(s1, y0, d0), c(s1, y0, d1), c(s0, y0, d1)]
    hi = [c(s0 + 0.03, tops[0], d0 + 0.03), c(s1 - 0.03, tops[1], d0 + 0.03), c(s1 - 0.03, tops[2], d1 - 0.03), c(s0 + 0.03, tops[3], d1 - 0.03)]
    outs = [-frame.out, frame.along, frame.out, -frame.along]
    for n in range(4):
        m = (n + 1) % 4
        sh.face([lo[n], lo[m], hi[m], hi[n]], scale(colour, 0.85 + 0.2 * sh.rng.random()), outs[n] if n != 1 and n != 3 else (frame.along if n == 1 else -frame.along), tag)
    sh.face(hi, scale(colour, 1.08), UP, tag)


def rough_courses(sh, frame, s0, s1, y0, y1, colour, course=(0.22, 0.55), stone=(0.3, 1.1), proud=0.05, tag="granite"):
    """Dressed stone laid by hand: courses of uneven height, stones of uneven length, each its own block a little proud
    of the next and its own shade (some with lichen), the joints dark between them."""
    # The joints: a dark face behind the panel's own span
    sh.face([frame.p(s0, y0, -0.01), frame.p(s1, y0, -0.01), frame.p(s1, y1, -0.01), frame.p(s0, y1, -0.01)], scale(GRANITE_DARK, 0.88), frame.out)
    y = y0
    while y < y1 - 1e-6:
        h = sh.rng.uniform(*course)
        top = min(y1, y + h)
        if y1 - top < course[0] * 0.5:
            top = y1
        s = s0 + sh.rng.uniform(-0.15, 0.0) * (y > y0)
        s = max(s0, s)
        while s < s1 - 1e-6:
            e = min(s1, s + sh.rng.uniform(*stone))
            if s1 - e < stone[0] * 0.5:
                e = s1
            tint = sh.jitter(colour, 0.12, 0.04)
            if sh.rng.random() < 0.08:
                tint = tuple(tint[i] + (LICHEN[i] - tint[i]) * 0.3 for i in range(3))
            d = sh.rng.uniform(0.0, proud)
            # (the joint: the block's edges a little in from its neighbours', its face darker toward its foot)
            sh.fbox(frame, (s + 0.008, e - 0.008), (y + 0.008, top - 0.008), (-0.05, d), tint, tag, skip=("back", "bottom"))
            s = e
        y = top


def turf_lip(sh, x0, x1, y, z):
    """Grass hanging over a front's top edge: a ragged fringe of tufts."""
    x = x0
    while x < x1 - 1e-6:
        e = min(x1, x + sh.rng.uniform(0.2, 0.45))
        drop = sh.rng.uniform(0.06, 0.22)
        tint = scale(mix_turf(sh, TURF, 0.9, (x, y, z)), 0.9)
        sh.face([(x, y + 0.05, z + 0.25), (e, y + 0.05, z + 0.25), (e, y - drop * 0.6, z), ((x + e) / 2, y - drop, z), (x, y - drop * 0.6, z)][::1], tint, (0, 0.4, -1), "turf")
        x = e


def arch_front(sh, width, spring, rise, depth, door_w, door_h, stone=GRANITE):
    """A granite front on z = 0: courses up to the springing, then a segmental arch of blocks, the doorway open."""
    f = Frame((-width / 2, 0, 0), (1, 0, 0), (0, 0, -1))
    # Courses either side of the doorway, and over its lintel up to the springing
    left, right = (width - door_w) / 2, (width + door_w) / 2
    rough_courses(sh, f, 0, left, -SINK, spring, stone)
    rough_courses(sh, f, right, width, -SINK, spring, stone)
    rough_courses(sh, f, left, right, door_h + 0.45, spring, stone)
    # The arch: blocks in a fan from the springing over to the other side
    r = (width / 2) ** 2 / (2 * rise) + rise / 2
    cy = spring + rise - r
    blocks = 9
    half = math.asin((width / 2) / r)
    for n in range(blocks):
        a0, a1 = -half + 2 * half * n / blocks, -half + 2 * half * (n + 1) / blocks
        p = lambda a, rr: (rr * math.sin(a), cy + rr * math.cos(a), 0)
        tint = sh.jitter(stone, 0.14, 0.03)
        sh.face([(p(a0, r)[0], spring, 0), (p(a1, r)[0], spring, 0), p(a1, r), p(a0, r)], tint, (0, 0, -1), "granite")
        # Its outer ring a hand proud
        sh.face([p(a0, r), p(a1, r), p(a1, r + 0.08), p(a0, r + 0.08)], scale(tint, 1.05), (0, 0, -1), "granite")
    # The doorway: granite jambs and lintel, proud of the face, the door set back in the dark
    jamb = 0.32
    sh.box((-door_w / 2 - jamb, -SINK, -0.08), (-door_w / 2, door_h, 0.0), sh.jitter(GRANITE, 0.05), "granite", skip=("+z",))
    sh.box((door_w / 2, -SINK, -0.08), (door_w / 2 + jamb, door_h, 0.0), sh.jitter(GRANITE, 0.05), "granite", skip=("+z",))
    sh.box((-door_w / 2 - jamb - 0.1, door_h, -0.1), (door_w / 2 + jamb + 0.1, door_h + 0.45, 0.0), sh.jitter(GRANITE, 0.05), "granite", skip=("+z",))
    # The reveal round the door
    for x in (-door_w / 2, door_w / 2):
        sh.face([(x, 0, 0), (x, door_h, 0), (x, door_h, depth), (x, 0, depth)], scale(GRANITE_DARK, 0.8), (-x, 0, 0))
    sh.face([(-door_w / 2, door_h, 0), (door_w / 2, door_h, 0), (door_w / 2, door_h, depth), (-door_w / 2, door_h, depth)], scale(GRANITE_DARK, 0.7), (0, -1, 0))


def steel_doors(sh, w, h, z, leaves=2):
    """A riveted steel door of `leaves` leaves in the plane z, each with a small square of mesh near its top."""
    for n in range(leaves):
        x0, x1 = -w / 2 + w * n / leaves, -w / 2 + w * (n + 1) / leaves
        # Rust gathers at the foot and the edges
        # (rust at the foot, the steel grey above it: two bands)
        foot = h * 0.2
        sh.face([(x0 + 0.01, 0, z), (x1 - 0.01, 0, z), (x1 - 0.01, foot, z), (x0 + 0.01, foot, z)], [RUST, RUST, STEEL, STEEL], (0, 0, -1), "steel")
        sh.face([(x0 + 0.01, foot, z), (x1 - 0.01, foot, z), (x1 - 0.01, h, z), (x0 + 0.01, h, z)], [STEEL, STEEL, scale(STEEL, 1.08), scale(STEEL, 1.08)], (0, 0, -1), "steel")
        cx = (x0 + x1) / 2
        sh.box((cx - 0.17, h - 0.62, z - 0.03), (cx + 0.17, h - 0.3, z - 0.01), MESH, skip=("+z",))
        # A frame strip down each side, and the handle on the second leaf
        sh.box((x0 + 0.02, 0.02, z - 0.03), (x0 + 0.07, h - 0.02, z), scale(STEEL, 0.85), skip=("+z",))
        sh.box((x1 - 0.07, 0.02, z - 0.03), (x1 - 0.02, h - 0.02, z), scale(STEEL, 0.85), skip=("+z",))
        if n == leaves - 1 and leaves > 1:
            sh.box((x0 + 0.1, h * 0.48, z - 0.08), (x0 + 0.3, h * 0.5, z - 0.03), IRON)


def casemate():
    sh = Shape("casemate", SEED)
    width, spring, rise, depth = 4.8, 2.4, 0.9, 0.5
    arch_front(sh, width, spring, rise, depth, 1.5, 2.1)
    steel_doors(sh, 1.5, 2.1, depth)
    # The vault's sides, block faces running back into the turf
    for side in (-1, 1):
        x = side * width / 2
        f = Frame((x, 0, 0), (0, 0, 1), (side, 0, 0))
        sh.courses(f, 0, 1.6, -SINK, spring, GRANITE_DARK, course=0.42, stone=(0.5, 1.0), vary=0.14)
    mound(sh, -width / 2, width / 2, depth + 0.1, 10.0, spring + rise + 0.5, TURF)
    turf_lip(sh, -1.6, 1.6, spring + rise + 0.05, -0.05)
    # Boulders by the door, as they lie in the photos
    boulder(sh, (-3.7, 0.2, -1.0), (1.0, 0.8, 0.9), SEED + 11)
    boulder(sh, (3.5, 0.1, -0.6), (0.8, 0.6, 0.7), SEED + 12)
    return sh


def shelter():
    sh = Shape("shelter", SEED + 1)
    width = 3.0
    f = Frame((-width / 2, 0, 0), (1, 0, 0), (0, 0, -1))
    rough_courses(sh, f, 0, 1.0, -SINK, 1.9, GRANITE)
    rough_courses(sh, f, 2.0, width, -SINK, 1.9, GRANITE)
    sh.courses(f, 1.0, 2.0, 1.75, 1.9, GRANITE, course=0.15, stone=(0.5, 1.0))
    sh.box((-0.6, 1.75, -0.1), (0.6, 2.05, 0.0), sh.jitter(GRANITE, 0.05), skip=("+z",))
    for x in (-0.5, 0.5):
        sh.face([(x, 0, 0), (x, 1.75, 0), (x, 1.75, 0.35), (x, 0, 0.35)], scale(GRANITE_DARK, 0.8), (-x, 0, 0))
    sh.face([(-0.5, 1.75, 0), (0.5, 1.75, 0), (0.5, 1.75, 0.35), (-0.5, 1.75, 0.35)], scale(GRANITE_DARK, 0.7), (0, -1, 0))
    steel_doors(sh, 1.0, 1.75, 0.35, leaves=1)
    sh.box((-width / 2, 1.9, -0.04), (width / 2, 2.05, 0.45), sh.jitter(GRANITE, 0.05), "granite")
    turf_lip(sh, -width / 2 - 0.2, width / 2 + 0.2, 2.05, -0.02)
    mound(sh, -width / 2, width / 2, 0.45, 5.0, 2.5, TURF)
    return sh


def pit():
    sh = Shape("pit", SEED + 2)
    # A horseshoe of dry stone round a sunk floor, open toward +z (the gun's side away from the track), radius 3 m:
    # stones of uneven size laid in two or three rough courses, the top broken; the inside of the front faced in
    # concrete; turf on the floor and a few stones tumbled from the wall
    radius, thick, top = 3.0, 0.6, 0.6
    arc0, arc1, pieces = math.radians(60), math.radians(300), 14
    pts = [(radius * math.sin(arc0 + (arc1 - arc0) * k / pieces), -radius * math.cos(arc0 + (arc1 - arc0) * k / pieces)) for k in range(pieces + 1)]
    for k in range(pieces):
        (ax, az), (bx, bz) = pts[k], pts[k + 1]
        length = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / length, (bz - az) / length
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        out = (mx / radius, 0, mz / radius)
        f = Frame((ax, 0, az), (ux, 0, uz), out)
        front = abs(math.atan2(mx, -mz)) < math.radians(35)
        # (a slumped stretch: lower, and its top more broken)
        slump = 0.35 if k in (4, 10) else 0.0
        y = -SINK
        courses = 4
        for row in range(courses):
            y1 = -SINK + (top - slump + SINK) * min(1.0, (row + 1) / courses + sh.rng.uniform(-0.08, 0.08) * (row < courses - 1))
            s_ = sh.rng.uniform(-0.1, 0.0)
            while s_ < length - 1e-6:
                e = min(length + 0.05, s_ + sh.rng.uniform(0.3, 0.7))
                proud = sh.rng.uniform(0.0, 0.06)
                tint = scale(sh.jitter(GRANITE, 0.14, 0.05), 0.85 + 0.2 * sh.noise((s_ + k * 3, row, 0), 0.7))
                if row == courses - 1:
                    # The top: rough stones, each its own lean and height, gaps between some
                    rubble(sh, f, s_ + sh.rng.uniform(0.0, 0.06), e - 0.04, y, y1 + sh.rng.uniform(-0.1, 0.12), -thick, proud, tint)
                else:
                    sh.fbox(f, (s_, e - 0.02), (y, y1), (-thick, proud), tint, "granite", skip=("bottom",))
                s_ = e
            y = y1
        if front:
            # The concrete face inside, a hand proud of the stones' inner face
            sh.fbox(f, (0.02, length - 0.02), (-SINK, top - 0.1), (-thick - 0.06, -thick + 0.01), scale(CONCRETE, 0.9 + 0.08 * sh.rng.random()), "concrete", skip=("bottom",))
        # A turf bank against its outside, from its top down to the ground 1.2 m out
        oa, ob = (ax * (radius + thick + 1.2) / radius, az * (radius + thick + 1.2) / radius), (bx * (radius + thick + 1.2) / radius, bz * (radius + thick + 1.2) / radius)
        ia, ib = (ax * (radius + thick) / radius, az * (radius + thick) / radius), (bx * (radius + thick) / radius, bz * (radius + thick) / radius)
        sh.face([(ia[0], top - 0.15, ia[1]), (ib[0], top - 0.15, ib[1]), (ob[0], -0.2, ob[1]), (oa[0], -0.2, oa[1])], [mix_turf(sh, TURF, 0.6, (ia[0], 0, ia[1])), mix_turf(sh, TURF, 0.6, (ib[0], 0, ib[1])), mix_turf(sh, TURF, 0.2, (ob[0], 0, ob[1])), mix_turf(sh, TURF, 0.2, (oa[0], 0, oa[1]))], (mx, 1, mz), "turf")
    # Turf on the floor, a little sunk, and stones tumbled in
    ring = [(0.85 * x, 0.85 * z) for x, z in pts]
    for (ax, az), (bx, bz) in zip(ring, ring[1:]):
        sh.face([(0, -0.15, 0.4), (ax, -0.12, az), (bx, -0.12, bz)], [mix_turf(sh, TURF, 0.2, (ax, 0, az)) for _ in range(3)], (0, 1, 0), "turf")
    for k, (x, z) in enumerate(((1.2, -1.4), (-1.5, 0.6), (0.4, 2.6))):
        boulder(sh, (x, 0.0, z), (0.35, 0.25, 0.3), SEED + 20 + k)
    return sh


def embrasure():
    sh = Shape("embrasure", SEED + 3)
    w, h, d = 3.4, 1.9, 2.8
    # The block in camouflage: soft blotches of four tones, a colour at each corner of a fine grid, blended between
    # The camouflage: blotches of four tones with crisp edges, one tone to each 0.12 m cell of the front (0.22 m on
    # the sides): blended between corners they smeared, and at 0.35 m cells the steps read as a pixel grid; at this
    # size the blotches' outlines, from a broad noise broken by a fine one, read as painted edges
    def tone(q):
        n = sh.noise(q, 0.6) * 0.85 + sh.noise(q, 0.17) * 0.15
        k = min(len(CAMO) - 1, max(0, int((n - 0.25) / 0.5 * len(CAMO))))
        return scale(CAMO[k], 0.94 + 0.1 * sh.noise(q, 0.25))
    def patch(x0, x1, y0, y1, z, out, cell=0.12):
        cols, rows = max(1, round((x1 - x0) / cell)), max(1, round((y1 - y0) / cell))
        for n in range(cols):
            a, b = x0 + (x1 - x0) * n / cols, x0 + (x1 - x0) * (n + 1) / cols
            for m in range(rows):
                c, e = y0 + (y1 - y0) * m / rows, y0 + (y1 - y0) * (m + 1) / rows
                pts = [(a, c, z), (b, c, z), (b, e, z), (a, e, z)] if out[2] else [(z, c, a), (z, c, b), (z, e, b), (z, e, a)]
                sh.face(pts, [tone(q) for q in pts], out, "concrete")
    # Front face with the slot: below, beside and above it
    slot = (-0.9, 0.9, 0.78, 1.22)
    patch(-w / 2, w / 2, -SINK, slot[2], 0, (0, 0, -1))
    patch(-w / 2, w / 2, slot[3], h, 0, (0, 0, -1))
    patch(-w / 2, slot[0], slot[2], slot[3], 0, (0, 0, -1))
    patch(slot[1], w / 2, slot[2], slot[3], 0, (0, 0, -1))
    # The slot's splayed reveal into the dark
    sh.face([(slot[0], slot[2], 0), (slot[1], slot[2], 0), (slot[1] * 0.5, slot[2] + 0.05, 1.6), (slot[0] * 0.5, slot[2] + 0.05, 1.6)], scale(CONCRETE, 0.32), (0, 1, 0))
    sh.face([(slot[0], slot[3], 0), (slot[1], slot[3], 0), (slot[1] * 0.5, slot[3] - 0.05, 1.6), (slot[0] * 0.5, slot[3] - 0.05, 1.6)], scale(CONCRETE, 0.25), (0, -1, 0))
    for x0, x1 in ((slot[0], slot[0] * 0.5), (slot[1], slot[1] * 0.5)):
        sh.face([(x0, slot[2], 0), (x1, slot[2] + 0.05, 1.6), (x1, slot[3] - 0.05, 1.6), (x0, slot[3], 0)], scale(CONCRETE, 0.3), (-x0, 0, 0))
    sh.face([(slot[0] * 0.5, slot[2] + 0.05, 1.6), (slot[1] * 0.5, slot[2] + 0.05, 1.6), (slot[1] * 0.5, slot[3] - 0.05, 1.6), (slot[0] * 0.5, slot[3] - 0.05, 1.6)], (0.02, 0.02, 0.02), (0, 0, -1))
    # Sides and top, the top half under turf and rubble
    patch(0, d, -SINK, h, -w / 2, (-1, 0, 0), 0.22)
    patch(0, d, -SINK, h, w / 2, (1, 0, 0), 0.22)
    sh.face([(-w / 2, h, 0), (w / 2, h, 0), (w / 2, h, d), (-w / 2, h, d)], sh.jitter(CAMO[0], 0.05), (0, 1, 0))
    mound(sh, -w / 2, w / 2, 1.75, d + 3.5, h + 0.55, TURF, spread=1.2)
    # A brow over the slot, cast with the block
    sh.box((-w / 2 - 0.1, h - 0.1, -0.4), (w / 2 + 0.1, h + 0.25, 0.2), sh.jitter(scale(CONCRETE, 0.78), 0.05), "concrete")
    return sh


def hut():
    sh = Shape("hut", SEED + 4)
    w, l, wall_h = 4.2, 6.0, 2.3
    # The front (-z) holds a steel door and a small window, each set 0.25 m into the wall's thickness under a granite
    # lintel that is a course of the wall itself: the front's stones are laid round them, not over them
    door, window, lintel, deep = (-0.42, 0.42, 0.0, 1.85), (1.2, 1.55, 1.15, 1.55), 0.24, 0.25
    sides = [((-w / 2, -l / 2), (w / 2, -l / 2), (0, 0, -1)), ((w / 2, -l / 2), (w / 2, l / 2), (1, 0, 0)),
             ((w / 2, l / 2), (-w / 2, l / 2), (0, 0, 1)), ((-w / 2, l / 2), (-w / 2, -l / 2), (-1, 0, 0))]
    for (ax, az), (bx, bz), out in sides:
        f = Frame((ax, 0, az), (bx - ax, 0, bz - az), out)
        length = math.hypot(bx - ax, bz - az)
        if out == (0, 0, -1):
            # (in the front's own metres along: s = x + w / 2)
            d0, d1, dy0, dy1 = door[0] + w / 2, door[1] + w / 2, door[2], door[3]
            w0, w1, wy0, wy1 = window[0] + w / 2, window[1] + w / 2, window[2], window[3]
            rough_courses(sh, f, 0, d0 - 0.2, -SINK, wall_h, GRANITE, tag="hutstone")
            rough_courses(sh, f, d0 - 0.2, d1 + 0.2, dy1 + lintel, wall_h, GRANITE, tag="hutstone")
            rough_courses(sh, f, d1 + 0.2, w0 - 0.2, -SINK, wall_h, GRANITE, tag="hutstone")
            rough_courses(sh, f, w0 - 0.2, w1 + 0.2, -SINK, wy0, GRANITE, tag="hutstone")
            rough_courses(sh, f, w0 - 0.2, w1 + 0.2, wy1 + lintel, wall_h, GRANITE, tag="hutstone")
            rough_courses(sh, f, w1 + 0.2, length, -SINK, wall_h, GRANITE, tag="hutstone")
            # The jamb stones beside each opening down to its sill, flush with the lintel
            for (a, b, y0, y1) in ((d0, d1, -SINK, dy1), (w0, w1, wy0, wy1)):
                sh.fbox(f, (a - 0.2, a), (y0, y1), (-0.05, 0.03), sh.jitter(GRANITE, 0.08), skip=("back", "bottom"))
                sh.fbox(f, (b, b + 0.2), (y0, y1), (-0.05, 0.03), sh.jitter(GRANITE, 0.08), skip=("back", "bottom"))
                sh.fbox(f, (a - 0.2, b + 0.2), (y1, y1 + lintel), (-0.05, 0.04), sh.jitter(GRANITE_DARK, 0.06), skip=("back", "bottom"))
                # The reveal into the wall, and what fills the opening at its back
                for (pa, pb, out2) in (((a, y0), (a, y1), f.along), ((b, y0), (b, y1), -f.along)):
                    sh.face([f.p(pa[0], pa[1], 0), f.p(pb[0], pb[1], 0), f.p(pb[0], pb[1], -deep), f.p(pa[0], pa[1], -deep)], scale(GRANITE_DARK, 0.7), out2)
                sh.face([f.p(a, y1, 0), f.p(b, y1, 0), f.p(b, y1, -deep), f.p(a, y1, -deep)], scale(GRANITE_DARK, 0.55), (0, -1, 0))
                if y0 > 0:
                    sh.face([f.p(a, y0, 0), f.p(b, y0, 0), f.p(b, y0, -deep), f.p(a, y0, -deep)], scale(GRANITE, 0.9), (0, 1, 0))
            sh.face([f.p(d0, 0, -deep), f.p(d1, 0, -deep), f.p(d1, dy1, -deep), f.p(d0, dy1, -deep)], [RUST, RUST, STEEL, STEEL], f.out, "steel")
            sh.box((d1 - 0.25, 0.9, -l / 2 + deep - 0.04), (d1 - 0.15, 0.93, -l / 2 + deep), IRON)
            sh.face([f.p(w0, wy0, -deep), f.p(w1, wy0, -deep), f.p(w1, wy1, -deep), f.p(w0, wy1, -deep)], DARK, f.out)
        elif out == (-1, 0, 0):
            rough_courses(sh, f, 0, length, -SINK, wall_h, GRANITE, tag="hutstone")
        else:
            sh.courses(f, 0, length, -SINK, wall_h, GRANITE, course=0.38, stone=(0.4, 0.85), vary=0.18, tag="hutstone")
    # The gable ends
    for z, out in ((-l / 2, (0, 0, -1)), (l / 2, (0, 0, 1))):
        sh.face([(-w / 2, wall_h, z), (w / 2, wall_h, z), (0, wall_h + 0.75, z)], sh.jitter(GRANITE, 0.1), out)
    # Slab roof, two slopes
    for side in (-1, 1):
        eave = (side * (w / 2 + 0.3), wall_h - 0.12, -l / 2 - 0.3)
        rise = (-side * (w / 2 + 0.3), 0.87, 0)
        run = math.hypot(*rise)
        first = len(sh.tags)
        sh.slab(eave, (0, 0, 1), rise, l + 0.6, run, SLATE, tile=(0.8, 0.6), soffit=GRANITE_DARK, thick=0.18, vary=0.3)
        # (the slabs on the stone's map, as the walls: a slab roof is split stone)
        sh.tags[first:] = ["hutstone"] * (len(sh.tags) - first)
    sh.box((-0.18, wall_h + 0.68, -l / 2 - 0.32), (0.18, wall_h + 0.86, l / 2 + 0.32), scale(SLATE, 0.85))
    return sh


def fence():
    sh = Shape("fence", SEED + 5)
    for n in range(4):
        x = -4.5 + 3 * n
        lean = sh.rng.uniform(-0.06, 0.06)
        sh.beam((x, -SINK, 0), (x + lean, 1.25, 0), (0.05, 0.05), sh.jitter(IRON, 0.1))
        # The hook at its top, bent toward the field side
        sh.beam((x + lean, 1.25, 0), (x + lean, 1.45, 0.18), (0.04, 0.04), IRON)
    for y in (0.4, 0.8, 1.2):
        sag = 0.06
        for n in range(3):
            a, b = -4.5 + 3 * n, -1.5 + 3 * n
            m = (a + b) / 2
            sh.beam((a, y, 0.03), (m, y - sag, 0.03), (0.012, 0.012), RUST, ends=False)
            sh.beam((m, y - sag, 0.03), (b, y, 0.03), (0.012, 0.012), RUST, ends=False)
    return sh


def pad():
    sh = Shape("pad", SEED + 6)
    w, l, top = 6.0, 12.0, 0.12
    cells = 4
    for i in range(cells):
        for j in range(cells * 2):
            x0, x1 = -w / 2 + w * i / cells, -w / 2 + w * (i + 1) / cells
            z0, z1 = -l / 2 + l * j / (cells * 2), -l / 2 + l * (j + 1) / (cells * 2)
            sh.face([(x0, top, z0), (x1, top, z0), (x1, top, z1), (x0, top, z1)], sh.jitter(GRAVEL, 0.1, 0.03), (0, 1, 0))
    # Its edges go down into the land all round
    out = 1.2
    ring = [(-w / 2, -l / 2), (w / 2, -l / 2), (w / 2, l / 2), (-w / 2, l / 2)]
    for n in range(4):
        (ax, az), (bx, bz) = ring[n], ring[(n + 1) % 4]
        nx, nz = (ax + bx) / 2, (az + bz) / 2
        k = out / max(1e-6, math.hypot(nx, nz))
        ox = (1 if ax > 0 else -1) * out, (1 if az > 0 else -1) * out
        bo = (1 if bx > 0 else -1) * out, (1 if bz > 0 else -1) * out
        sh.face([(ax, top, az), (bx, top, bz), (bx + bo[0], -2.5, bz + bo[1]), (ax + ox[0], -2.5, az + ox[1])],
                [GRAVEL, GRAVEL, scale(TURF, 0.9), scale(TURF, 0.9)], (nx, 0.5, nz))
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    shapes = [casemate(), shelter(), pit(), embrasure(), hut(), fence()]
    os.makedirs(os.path.join(common.ASSETS, "forts"), exist_ok=True)
    finish(os.path.join(common.ASSETS, "forts", "forts.glb"), shapes, SEED, BUDGET, reach=1.4)
    # Close views for the rounds (TWISTY_PREVIEW): a chase-height three-quarter and a near view of each piece
    preview = os.environ.get("TWISTY_PREVIEW")
    if preview:
        import bpy
        from bike_kit import render
        views = {"casemate": ((5.5, 1.8, -9.0), (0, 1.6, 0)), "shelter": ((4.0, 1.7, -6.5), (0, 1.0, 0)), "pit": ((6.0, 3.0, -7.0), (0, 0.2, 0)),
                 "embrasure": ((4.5, 1.7, -6.5), (0, 1.0, 0)), "hut": ((6.5, 2.0, -9.5), (0, 1.8, 0)), "fence": ((3.0, 1.6, -6.0), (0, 0.8, 0)), "pad": ((7.0, 3.0, -10.0), (0, 0, 0))}
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name in views]
        for obj in objects:
            for other in objects:
                other.hide_render = other is not obj
            eye, target = views[obj.name]
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}-near.png"), eye, target, lens=35)
