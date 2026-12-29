# The old lane of Andermatt as the owner's photos show it, each one node of assets/places/oldtown.glb, as numbers and
# neutral words only (js/world/sights.js places them, and they are for any old street):
#   arcade    the inn: a white ground floor open to the street behind square pillars, two storeys of dark weathered
#             planks over it, a box of red flowers under each pair of windows, slate, its gable to the street
#   shingled  the long house opposite: brown shingles over a pale rough base, orange window frames, a planked balcony
#   planked   the old timber house: nearly black planks, natural frames, big boxes of pink and white, carved struts
#   rusted    the modern house beside it: a box of rust-coloured steel with a deep glazed corner
#   sign      the gilt beast in its wrought-iron bracket;  lamp   the lane's lantern on its arm
#   flag_red  a red flag with a white cross on a slanting pole;  flag_yellow  yellow with a black beast's head;
#   flag_white, flag_green   plain ones with a ring and a stripe
#   firewood  a stack of split logs;  board  a chalked board on legs;  bollard  a short stone;  bench  a plain bench
# The houses have a plain level for far off, `<node>_far`. Every node stands on its own origin, its front toward -z, the
# ground at y = 0; a flag, the sign and the lamp stand at their height over it, the wall at z = 0. No name and no text on any.
#
#   blender --background --factory-startup --python tools/blender/old_town.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

import common
import village_houses as vh
from village_kit import Frame, Shape, finish, hexc, scale

SEED = 1801
BUDGET = 16000
vh.BATTEN = 0.03
vh.BARGE = 0.075

PLANK = hexc(0x4A382C)
PLANK_BLACK = hexc(0x43342A)
SHINGLE = hexc(0x56412F)
BEAM = hexc(0x33271E)
SLATE = hexc(0x5C6068)
SLATE_BROWN = hexc(0x5A544C)
WHITE = hexc(0xCFCCC4)
NATURAL = hexc(0x86603E)
ORANGE = hexc(0x8E5732)
CREAM = hexc(0xDAD6CB)
RUST = hexc(0x5A3728)
IRON = hexc(0x1D1E20)
GILT = hexc(0xC99A35)
STONE = hexc(0x7C776D)
FINE, FAR = ("front", "left", "right"), ()
GLASS = (0.4, 0.55, 0.0)
PINKS = [hexc(0xB04A8E), hexc(0xC46AA6), hexc(0xCFCBD6), hexc(0x9C3F86)]
REDS = [hexc(0xA32F2C), hexc(0xB23A34), hexc(0x8E2A2C)]


class Woods:
    """The kit's timbers in this house's colours for as long as it is built."""

    def __init__(self, wood, dark, flowers=None):
        self.new = {"TIMBER": wood, "TIMBER_DARK": dark, "FLOWERS": flowers or REDS}

    def __enter__(self):
        self.old = {k: getattr(vh, k) for k in self.new}
        for k, v in self.new.items():
            setattr(vh, k, v)

    def __exit__(self, *_):
        for k, v in self.old.items():
            setattr(vh, k, v)


# How high over the ground the flags' poles, the sign's arm and the lantern's leave the wall
FLAG_UP, SIGN_UP, LAMP_UP = 4.7, 5.3, 3.9


def raised(sh, up):
    sh.verts = [v + Vector((0, up, 0)) for v in sh.verts]
    return sh


def drop(sh, test):
    """Leaves out the faces whose middle `test` says so of."""
    keep = [n for n, f in enumerate(sh.faces) if not test(sum((sh.verts[i] for i in f), Vector()) / len(f), sh.tags[n])]
    sh.faces, sh.tags = [sh.faces[n] for n in keep], [sh.tags[n] for n in keep]


def panes(sh, f, s, y, w, h, count, frame, far=False, box=None):
    """`count` casements side by side in one frame of planks, each two panes wide and three high."""
    if far:
        count = 1
    a, b, t, d = s - w / 2, s + w / 2, 0.11, 0.17
    sh.fbox(f, (a - t, b + t), (y + h, y + h + t), (0.0, d + 0.02), frame, skip=("back",))
    sh.fbox(f, (a - t, b + t), (y - t, y), (0.0, d + 0.05), frame, skip=("back",))
    for n in range(count + 1):
        c = a + w * n / count
        lo, hi = (c - t, c) if n == 0 else (c, c + t) if n == count else (c - t / 2, c + t / 2)
        sh.fbox(f, (lo, hi), (y, y + h), (0.0, d), frame, skip=("back", "top", "bottom"))
    for n in range(count):
        index = sh.windows
        sh.windows += 1
        lo, hi = a + w * n / count + (t / 2 if n else 0), a + w * (n + 1) / count - (t / 2 if n < count - 1 else 0)
        mid = (lo + hi) / 2
        sh.face([f.p(u, v, vh.PANE) for u, v in ((lo, y), (hi, y), (hi, y + h), (lo, y + h))], [(index / 255, 0.7, 0.0)] * 4, f.out, "glass")
        if far:
            continue
        bar, at = 0.022, vh.PANE + 0.055
        for u0, u1, v0, v1 in ((mid - 0.035, mid + 0.035, y, y + h), (lo, mid - 0.035, y + h * 0.64 - bar, y + h * 0.64 + bar), (mid + 0.035, hi, y + h * 0.64 - bar, y + h * 0.64 + bar)):
            sh.face([f.p(u0, v0, at), f.p(u1, v0, at), f.p(u1, v1, at), f.p(u0, v1, at)], scale(CREAM, 0.95), f.out)
    if box:
        blooms(sh, f, a - 0.05, b + 0.05, y - 0.38, box)


def blooms(sh, f, s0, s1, y, colours, deep=0.32, full=1.0):
    """A box of flowers under a window: leaves over the lip and heads all through them."""
    d = 0.17
    sh.fbox(f, (s0, s1), (y, y + 0.2), (0.0, d + 0.16), BEAM, skip=("back", "top"))
    at = lambda s, v, q: f.p(s, v, q)
    count = round((s1 - s0) * 62 * full)
    for n in range(count):
        s, k = sh.rng.uniform(s0 - 0.06, s1 + 0.06), sh.rng.random()
        v, q = y + 0.44 - 0.5 * k * full, d + 0.08 + deep * math.sin(math.pi * min(1, 0.25 + k * 0.7)) * sh.rng.uniform(0.55, 1)
        green = n % 5 < 2
        size = sh.rng.uniform(0.05, 0.085)
        colour = sh.jitter(sh.rng.choice(vh.LEAVES), 0.2) if green else sh.jitter(sh.rng.choice(colours), 0.12)
        tilt, lean = sh.rng.uniform(-0.6, 0.6), sh.rng.uniform(-0.4, 0.7)
        c = at(s, v, q)
        u = (f.along + f.out * tilt).normalized() * size
        w = (Vector((0, 1, 0)) - f.out * lean).normalized() * size
        sh.face([c - u, c - w, c + u, c + w], colour, f.out + Vector((0, 0.3, 0)))


def struts(sh, w, eave, verge, tan, dark):
    """The carved struts that carry the verge: a beam's end over a curved bracket, each on the gable's wall."""
    for x in (-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12):
        y = eave + (w / 2 - abs(x)) * tan - 0.42
        prev = (y - 0.95, -0.05)
        for n in range(1, 5):
            t = n / 4
            here = (y - 0.95 + 0.95 * t, -0.05 - (verge - 0.35) * t ** 1.8)
            sh.beam((x, *prev), (x, *here), (0.13, 0.17), dark, ends=n in (1, 4))
            prev = here


def arcade(far=False):
    """13.4 by 10.4 m: the arcade 2.6 m deep between four pillars, planks over it, two storeys and a gable."""
    w, deep, low = 13.4, 10.4, 3.05
    with Woods(PLANK, BEAM):
        sh, frames, levels, top = vh.shell("arcade_far" if far else "arcade", SEED, w, 0.2, [(low - 0.2, "plaster"), (2.65, "boards"), (2.6, "boards")], 24, "z", SLATE, eaves=1.0, verge=1.2, gable="boards", depth=deep, fine=FAR if far else FINE, tile=(1.6, 1.2) if far else (0.62, 0.48))
        recess = 2.6
        drop(sh, lambda c, tag: tag in ("wall", "stone") and c.y < low and c.z < deep - 0.2)
        # What stands back behind the pillars, and the two flanks past the open bay
        shop = Frame((-w / 2, 0, recess), (1, 0, 0), (0, 0, -1))
        sh.region(shop, 0, w, -0.6, lambda s: low, vh.plaster(sh), tag="wall", cell=2.5, bottom=lambda s: -0.6)
        for x, out in ((-w / 2, -1), (w / 2, 1)):
            side = Frame((x, 0, recess), (0, 0, 1), (out, 0, 0))
            sh.region(side, 0, deep - recess, -0.6, lambda s: low, vh.plaster(sh), tag="wall", cell=2.5, bottom=lambda s: -0.6)
        sh.box((-w / 2, low - 0.14, 0.02), (w / 2, low + 0.02, recess), WHITE, tag="body", skip=("+z", "+y", "-x", "+x"))
        sh.box((-w / 2 + 0.03, -0.6, 0.06), (w / 2 - 0.03, 0.04, recess), scale(STONE, 0.95), skip=("-y", "+z"))
        for n in range(4):
            x = -w / 2 + 0.36 + (w - 0.72) * n / 3
            sh.box((x - 0.36, -0.6, -0.02), (x + 0.36, low - 0.14, 0.68), WHITE, tag="wall", skip=("-y", "+y"))
        # The row of beam ends the upper storeys rest on
        if not far:
            for n in range(20):
                x = -w / 2 + 0.3 + (w - 0.6) * n / 19
                sh.box((x - 0.08, low - 0.12, -0.3), (x + 0.08, low + 0.06, 0.0), CREAM, skip=("+z", "+y"))
        sh.box((-w / 2 - 0.02, low + 0.02, -0.16), (w / 2 + 0.02, low + 0.24, 0.0), BEAM, skip=("+z",))
        f = frames["front"]
        for k in (1, 2):
            for s in (2.6, 6.7, 10.8):
                panes(sh, f, s, levels[k] + 0.85, 1.7, 1.25, 2, CREAM, far, None if far else REDS)
        for s in (4.9, 8.5):
            panes(sh, f, s, levels[3] + 0.55, 0.8, 0.95, 1, CREAM, far)
        for side in ("left", "right"):
            for k in (1, 2):
                for s in (2.2, 5.2, 8.2):
                    panes(sh, frames[side], s, levels[k] + 0.85, 1.0, 1.25, 1, CREAM, far)
        for k in (1, 2):
            for s in (2.6, 6.7, 10.8):
                panes(sh, frames["back"], s, levels[k] + 0.85, 0.95, 1.1, 1, CREAM, far)
        vh.door(sh, shop, 5.6, w=1.3, h=2.1, y=0.04, surround=NATURAL, leaf=hexc(0x4A3324), step=False)
        panes(sh, shop, 9.4, 0.75, 2.6, 1.5, 3, NATURAL, far)
        panes(sh, shop, 2.4, 0.9, 1.7, 1.3, 2, NATURAL, far)
        if not far:
            struts(sh, w, levels[3], 1.2, math.tan(math.radians(24)), BEAM)
        vh.chimney(sh, 2.4, 6.4, levels[3] + 1.0, top + 0.7)
    return sh


def shingled(far=False):
    """13.6 by 8.5 m, its eaves along the lane: a pale base, two storeys in shingles, a planked balcony at one end."""
    w, deep = 13.6, 8.5
    with Woods(SHINGLE, BEAM):
        sh, frames, levels, top = vh.shell("shingled_far" if far else "shingled", SEED + 1, w, 0.7, [(2.4, "plaster"), (2.6, "boards"), (2.5, "boards")], 33, "x", SLATE, eaves=0.9, verge=0.8, gable="boards", depth=deep, fine=FAR if far else FINE, tile=(1.6, 1.2) if far else (0.62, 0.48))
        f = frames["front"]
        if not far:
            # Shingles: short boards in courses, over the plain ones
            shades = lambda i, r, c: sh.jitter(SHINGLE, 0.2, 0.05)
            drop(sh, lambda c, tag: tag == "timber" and abs(c.z + 0.03) < 0.02 and levels[1] < c.y < levels[3])
            sh.region(f, 0, w, levels[1], lambda s: levels[3], shades, tag="timber", d=0.03, cell=0.45, rows=13, bottom=lambda s: levels[1])
        for s in (2.0, 5.4, 8.8):
            panes(sh, f, s, levels[1] + 0.8, 1.7, 1.25, 2, ORANGE, far, None if far else REDS)
            panes(sh, f, s, levels[2] + 0.75, 1.7, 1.2, 2, ORANGE, far)
            sh.paint = hexc(0x7A4030)
        for s in (1.8, 4.2, 9.4):
            panes(sh, f, s, levels[0] + 0.75, 1.0, 1.1, 1, CREAM, far)
        vh.door(sh, f, 6.8, w=1.2, h=2.1, y=0.3, surround=vh.STONE_LIGHT, leaf=hexc(0x5A3A26))
        vh.balcony(sh, f, 10.4, w - 0.1, levels[1] + 0.05, (10.7, 11.9, 13.2), depth=1.15, boxes=False)
        if not far:
            blooms(sh, Frame(f.p(0, 0, 1.18), f.along, f.out), 10.63, 13.27, levels[1] + 0.785, REDS)
        panes(sh, f, 12.0, levels[1] + 0.35, 1.3, 1.9, 2, ORANGE, far)
        for side in ("left", "right"):
            for k in (0, 1, 2):
                for s in (2.4, 6.0):
                    panes(sh, frames[side], s, levels[k] + 0.75, 1.0, 1.1, 1, ORANGE if k else CREAM, far)
            panes(sh, frames[side], deep / 2, levels[3] + 0.6, 1.0, 1.0, 1, ORANGE, far)
        for k in (0, 1, 2):
            for s in (2.4, 6.8, 11.2):
                panes(sh, frames["back"], s, levels[k] + 0.75, 0.95, 1.1, 1, CREAM, far)
        vh.chimney(sh, -3.6, 5.6, levels[3] + 1.4, top + 0.7)
    return sh


def planked(far=False):
    """8.8 by 8 m, its gable to the lane: a pale base with a door, a bench's length of wall, two storeys of old planks."""
    w, deep = 8.8, 8.0
    with Woods(PLANK_BLACK, BEAM, PINKS):
        sh, frames, levels, top = vh.shell("planked_far" if far else "planked", SEED + 2, w, 0.35, [(2.15, "plaster"), (2.35, "logs"), (2.35, "logs")], 24, "z", SLATE_BROWN, eaves=1.25, verge=1.25, gable="boards", depth=deep, fine=FAR if far else FINE, tile=(1.6, 1.2) if far else (0.62, 0.48))
        f = frames["front"]
        for k in (1, 2):
            panes(sh, f, 2.55, levels[k] + 0.75, (2.6, 1.9)[k - 1], 1.05, (3, 2)[k - 1], NATURAL, far, None if far else PINKS)
            panes(sh, f, 6.5, levels[k] + 0.75, (1.9, 1.4)[k - 1], 1.05, (3, 2)[k - 1], NATURAL, far, None if far else PINKS)
        panes(sh, f, w / 2, levels[3] + 0.6, 0.95, 0.75, 2, NATURAL, far)
        vh.door(sh, f, 1.7, w=1.0, h=1.95, y=0.14, surround=NATURAL, leaf=hexc(0x8A5528), lit=False)
        panes(sh, f, 5.6, levels[0] + 0.5, 1.6, 0.95, 3, hexc(0x3A4A3A), far)
        # The planks' ends show at the corners, and the black clamps that hold the wall
        if not far:
            for x in (0.09, 3.95, 4.85, w - 0.09):
                sh.fbox(f, (x - 0.09, x + 0.09), (levels[1] + 0.2, levels[2] + 1.6), (0.03, 0.15), scale(BEAM, 0.85), skip=("back",))
            struts(sh, w, levels[3], 1.25, math.tan(math.radians(24)), scale(NATURAL, 0.75))
        # (the logs' surface map is too coarse for planks this dark)
        sh.tags = ["timber" if tag == "log" else tag for tag in sh.tags]
        g = frames["left"]
        vh.balcony(sh, g, 0.4, 4.6, levels[2] + 0.05, (0.7, 2.5, 4.3), depth=1.0, boxes=False)
        for side in ("left", "right"):
            for k in (1, 2):
                for s in (2.0, 5.8):
                    panes(sh, frames[side], s, levels[k] + 0.7, 1.1, 1.05, 2, NATURAL, far)
        for k in (0, 1, 2):
            for s in (2.4, 6.4):
                panes(sh, frames["back"], s, levels[k] + 0.7, 0.95, 1.1, 1, CREAM, far)
        vh.chimney(sh, 1.6, 5.4, levels[3] + 0.6, top + 0.6)
    return sh


def rusted():
    """9.6 by 9 m, 6.4 m high, flat: two storeys of rusted sheets, the front corner cut back to glass behind a deep sill."""
    sh = Shape("rusted", SEED + 3)
    w, deep, high = 9.6, 9.0, 6.4
    x0, x1 = -w / 2, w / 2
    sheet = lambda: sh.jitter(RUST, 0.1, 0.05)
    # The walls in sheets 1.6 m wide
    for f, length, front in ((Frame((x0, 0, 0), (1, 0, 0), (0, 0, -1)), w, True), (Frame((x0, 0, deep), (1, 0, 0), (0, 0, 1)), w, False),
                             (Frame((x0, 0, 0), (0, 0, 1), (-1, 0, 0)), deep, False), (Frame((x1, 0, 0), (0, 0, 1), (1, 0, 0)), deep, False)):
        n = round(length / 1.6)
        for i in range(n):
            a, b = length * i / n, length * (i + 1) / n
            for lo, hi in ((-0.6, 0.15), (0.15, 2.7), (2.7, 3.55), (3.55, 5.6), (5.6, high)):
                if front and a < 7.9 and (lo, hi) in ((0.15, 2.7), (3.55, 5.6)):
                    continue
                sh.face([f.p(a, lo), f.p(b, lo), f.p(b, hi), f.p(a, hi)], sheet(), f.out)
    sh.face([(x0, high, 0), (x1, high, 0), (x1, high, deep), (x0, high, deep)], hexc(0x4A4844), (0, 1, 0))
    # The two bays cut back: floor, ceiling, glass in black frames
    e, d = x0 + w * 5 / 6, 1.7
    for lo, hi in ((0.15, 2.7), (3.55, 5.6)):
        sh.face([(x0, lo, 0), (e, lo, 0), (e, lo, d), (x0, lo, d)], hexc(0x6E685E), (0, 1, 0))
        sh.face([(x0, hi, 0), (e, hi, 0), (e, hi, d), (x0, hi, d)], hexc(0xB9B4A8), (0, -1, 0))
        sh.face([(e, lo, 0), (e, lo, d), (e, hi, d), (e, hi, 0)], sheet(), (-1, 0, 0))
        g = Frame((x0, 0, d), (1, 0, 0), (0, 0, -1))
        for n in range(4):
            a, b = 8.0 * n / 4, 8.0 * (n + 1) / 4
            index = sh.windows
            sh.windows += 1
            sh.face([g.p(a + 0.05, lo + 0.05), g.p(b - 0.05, lo + 0.05), g.p(b - 0.05, hi - 0.05), g.p(a + 0.05, hi - 0.05)], [(index / 255, 0.55, 0.0)] * 4, g.out, "glass")
            sh.fbox(g, (a + 0.02, a + 0.11), (lo, hi), (0.02, 0.1), IRON, skip=("back", "top", "bottom"))
    return sh


def flag(name, seed, ground, badge):
    """A pole slanting out of a wall and up, 2.3 m long, its cloth 1.15 by 1.3 m hanging off it in three folds."""
    sh = Shape(name, seed)
    foot, tip = Vector((0, 0, 0)), Vector((0, 1.05, -2.1))
    way = (tip - foot).normalized()
    sh.beam(foot, tip, (0.035, 0.035), hexc(0xC9C6BE))
    sh.box((-0.06, -0.09, -0.05), (0.06, 0.09, 0.02), IRON, skip=("+z",))
    n, m, wide, long = 8, 8, 1.2, 1.35
    hang = Vector((0, -1, 0.1)).normalized()

    def p(i, k):
        a, b = i / n, k / m
        sway = 0.13 * math.sin(a * 7.0 + b * 1.2 + seed) * b + 0.05 * math.sin(a * 13 + seed)
        return tip - way * (0.05 + wide * (1 - a)) + hang * long * b + Vector((sway, 0, 0))

    for i in range(n):
        for k in range(m):
            q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
            colour = badge((i + 0.5) / n, (k + 0.5) / m) or ground
            for s in (1, -1):
                sh.face([v + Vector((0.004 * s, 0, 0)) for v in q], sh.jitter(colour, 0.05), (s, 0, 0))
    return raised(sh, FLAG_UP)


def cross(a, b):
    return WHITE_FLAG if (0.375 < a < 0.625 and 0.125 < b < 0.875) or (0.375 < b < 0.625 and 0.125 < a < 0.875) else None


def beast(a, b):
    """A black head with two horns, as big as the cloth's cells."""
    return BLACK_FLAG if (0.3 < a < 0.7 and 0.38 < b < 0.85) or (0.12 < a < 0.88 and 0.25 < b < 0.5 and not 0.3 < a < 0.7) or ((a < 0.26 or a > 0.74) and 0.12 < b < 0.38 and 0.1 < a < 0.9) else None


WHITE_FLAG, BLACK_FLAG = hexc(0xDAD8D2), hexc(0x202022)


def sign():
    """1.7 m out from the wall: an iron arm with scrolls, and under it a gilt frame with a beast in it."""
    sh = Shape("sign", SEED + 8)
    sh.beam((0, 0, 0), (0, 0, -1.7), (0.04, 0.05), IRON)
    sh.beam((0, -0.75, 0.02), (0, 0.45, 0.02), (0.06, 0.03), IRON)
    sh.beam((0, -0.7, -0.02), (0, -0.04, -0.95), (0.025, 0.025), IRON)

    def scroll(cy, cz, r, turn, way=1):
        last = None
        for n in range(15):
            t = n / 14
            a, k = turn + way * t * 4.6, r * (1 - 0.72 * t)
            here = Vector((0, cy + math.sin(a) * k, cz + math.cos(a) * k))
            if last:
                sh.beam(last, here, (0.02, 0.028), IRON, ends=False)
            last = here

    scroll(0.24, -0.27, 0.23, -1.2)
    scroll(0.17, -0.72, 0.16, -1.4, -1)
    scroll(-0.3, -0.24, 0.2, 1.4)
    scroll(0.12, -1.55, 0.11, -1.4)
    y0, y1, z0, z1 = -0.68, -0.14, -1.62, -0.98
    for a, b in (((y0, z0), (y0, z1)), ((y1, z0), (y1, z1)), ((y0, z0), (y1, z0)), ((y0, z1), (y1, z1))):
        sh.beam((0, *a), (0, *b), (0.03, 0.04), GILT)
    for z in (z0 + 0.1, z1 - 0.1):
        sh.beam((0, y1, z), (0, 0, z), (0.012, 0.012), IRON, ends=False)
    # The beast, walking out along the arm
    body = lambda cy, cz, ry, rz, rx=0.05: [sh.tube((0, cy, cz + rz * math.cos(math.pi * n / 5)), (0, cy, cz + rz * math.cos(math.pi * (n + 1) / 5)), ry * max(0.15, math.sin(math.pi * n / 5)), ry * max(0.15, math.sin(math.pi * (n + 1) / 5)), GILT, sides=7) for n in range(5)]
    body(-0.38, -1.29, 0.1, 0.2)
    body(-0.33, -1.5, 0.065, 0.085)
    for z in (-1.44, -1.37, -1.2, -1.13):
        sh.beam((0, -0.42, z), (0, -0.62, z - 0.02), (0.045, 0.05), GILT)
    return raised(sh, SIGN_UP)


def lamp():
    """The lane's lantern: a glass bowl under a dark hood on an arm 0.9 m long."""
    sh = Shape("lamp", SEED + 9)
    sh.beam((0, 0, 0), (0, 0.12, -0.9), (0.035, 0.035), IRON)
    sh.beam((0, -0.4, 0), (0, 0.06, -0.5), (0.02, 0.02), IRON)
    sh.box((-0.05, -0.45, -0.03), (0.05, 0.12, 0.0), IRON, skip=("+z",))
    sh.tube((0, 0.12, -0.9), (0, -0.02, -0.9), 0.04, 0.17, IRON, sides=8)
    sh.tube((0, -0.03, -0.9), (0, -0.28, -0.9), 0.14, 0.09, hexc(0xCFC6AE), sides=8)
    sh.box((-0.07, -0.31, -0.97), (0.07, -0.28, -0.83), IRON)
    return raised(sh, LAMP_UP)


def firewood():
    """2.4 m along, 1.7 high, 0.45 deep: the sawn ends of split logs, each its own shade."""
    sh = Shape("firewood", SEED + 10)
    sh.box((-1.2, 0.0, 0.06), (1.2, 1.7, 0.45), hexc(0x4A3A2B), skip=("-y",))
    y = 0.02
    while y < 1.66:
        x, h = -1.2, 0.185
        while x < 1.17:
            r = sh.rng.uniform(0.14, 0.27)
            e = min(1.2, x + r)
            z = -sh.rng.uniform(0.0, 0.08)
            top = min(1.7, y + h)
            pts = [(x + 0.008, y + 0.006), (e - 0.008, y + sh.rng.uniform(0.004, 0.03)), (e - sh.rng.uniform(0.01, 0.05), top - 0.008), (x + sh.rng.uniform(0.01, 0.06), top - 0.008)]
            tint = sh.jitter(hexc(0xA88257), 0.2, 0.06)
            sh.face([(u, v, z) for u, v in pts], tint, (0, 0, -1))
            for (u0, v0), (u1, v1) in zip(pts, pts[1:] + pts[:1]):
                sh.face([(u0, v0, z), (u1, v1, z), (u1, v1, 0.06), (u0, v0, 0.06)], scale(tint, 0.55), ((v1 - v0), -(u1 - u0), 0))
            x = e
        y += h
    return sh


def board():
    """A chalked board on legs, 0.95 m high: strokes of chalk, no words."""
    sh = Shape("board", SEED + 11)
    for s in (-1, 1):
        q = lambda x, y, k=0.0: (x, y, s * (0.24 - 0.22 * y / 0.95) + s * k)
        sh.face([q(-0.3, 0.12), q(0.3, 0.12), q(0.3, 0.95), q(-0.3, 0.95)], hexc(0x9A5A2C), (0, 0.2, s))
        sh.face([q(-0.25, 0.18, 0.016), q(0.25, 0.18, 0.016), q(0.25, 0.9, 0.016), q(-0.25, 0.9, 0.016)], hexc(0x1E2422), (0, 0.2, s))
        for n in range(6):
            y, half = 0.8 - n * 0.105, sh.rng.uniform(0.07, 0.19)
            sh.face([q(-half, y - 0.016, 0.032), q(half, y - 0.016, 0.032), q(half, y + 0.016, 0.032), q(-half, y + 0.016, 0.032)], (hexc(0xC9C6B8), hexc(0xC98A4A))[n % 3 == 1], (0, 0.2, s))
        for x in (-0.28, 0.28):
            sh.beam((x, 0, s * 0.25), (x, 0.14, s * 0.21), (0.035, 0.03), hexc(0x9A5A2C))
    return sh


def bollard():
    sh = Shape("bollard", SEED + 12)
    rows = [(-0.4, 0.17), (0.0, 0.17), (0.45, 0.15), (0.72, 0.13), (0.82, 0.07)]
    for (y0, r0), (y1, r1) in zip(rows, rows[1:]):
        sh.tube((0, y0, 0), (0, y1, 0), r0, r1, sh.jitter(hexc(0x8B877D), 0.06), sides=8)
    sh.face([(0.07 * math.cos(math.pi * n / 4), 0.82, 0.07 * math.sin(math.pi * n / 4)) for n in range(8)], hexc(0x8B877D), (0, 1, 0))
    return sh


def bench():
    sh = Shape("bench", SEED + 13)
    wood = hexc(0x6A5A48)
    for z in (-0.46, -0.32, -0.18):
        sh.box((-0.8, 0.42, z), (0.8, 0.46, z + 0.12), wood, vary=0.08)
    for y in (0.6, 0.76):
        sh.box((-0.8, y, -0.05), (0.8, y + 0.12, -0.02), wood, vary=0.08)
    for x in (-0.62, 0.62):
        sh.box((x - 0.03, 0, -0.44), (x + 0.03, 0.42, -0.38), IRON, skip=("-y", "+y"))
        sh.box((x - 0.03, 0, -0.09), (x + 0.03, 0.9, -0.05), IRON, skip=("-y",))
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    os.makedirs(out, exist_ok=True)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    ring = lambda a, b: hexc(0x8C8A84) if 0.18 < math.hypot(a - 0.5, (b - 0.42) * 1.1) < 0.33 else None
    shapes = [arcade(), arcade(far=True), shingled(), shingled(far=True), planked(), planked(far=True), rusted(), sign(), lamp(),
              flag("flag_red", SEED + 4, hexc(0xB3262A), cross), flag("flag_yellow", SEED + 5, hexc(0xD9A928), beast), flag("flag_white", SEED + 6, WHITE_FLAG, ring),
              flag("flag_green", SEED + 7, hexc(0x3E7A4E), lambda a, b: hexc(0xD9A928) if 0.4 < b < 0.62 else None),
              firewood(), board(), bollard(), bench()]
    finish(os.path.join(out, "oldtown.glb"), shapes, SEED, BUDGET, reach=0.7)
    if preview:
        from bike_kit import render
        os.makedirs(preview, exist_ok=True)
        big = {"arcade": ((9, 2.2, -14), (0, 4.2, 0)), "shingled": ((-9, 2.2, -14), (0, 4, 0)), "planked": ((-6, 1.8, -11), (0, 3.6, 0)), "rusted": ((-8, 2, -12), (0, 3, 0)),
               "arcade_far": ((9, 2.2, -14), (0, 4.2, 0)), "sign": ((-2.6, 4.7, -2.2), (0, 5.2, -0.8)), "flag_yellow": ((-3.4, 4, -2.6), (0, 4.8, -1.2)), "flag_red": ((-3.4, 4, -2.6), (0, 4.8, -1.2)),
               "firewood": ((1, 1.6, -3.4), (0, 0.8, 0)), "board": ((0.8, 1.2, -2.2), (0, 0.5, 0))}
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for mat in bpy.data.materials:
            if not mat.use_nodes:
                continue
            nodes = mat.node_tree.nodes
            colour = nodes.new("ShaderNodeVertexColor")
            colour.layer_name = "colour"
            mat.node_tree.links.new(colour.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
        for obj in objects:
            if obj.name not in big:
                continue
            for other in objects:
                other.hide_render = other is not obj
            eye, target = big[obj.name]
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}.png"), eye, target, lens=24 if obj.name in ("arcade", "arcade_far", "shingled", "planked", "rusted") else 40)
