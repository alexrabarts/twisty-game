# The buildings and the things at the ends of the legs that stand where the owner's photos were taken, each one node of
# assets/places/<file>.glb, from the photos as numbers and neutral words only (js/world/sights.js places them):
#   restaurant.glb   leg 6's end and leg 7's start: `hotel`, a white five-storey house with green shutters, a tiled
#                    canopy over a timber restaurant front, a low wing with an arched window and panels on its roof;
#                    `pergola`, the glass roof of its terrace on white posts; `table`, a table laid for four with
#                    fried potatoes under cheese, beer and a pepper mill; `table_bare`; `olive` and `palm`, the pots;
#                    `parasol`; `cat`, ginger and white
#
# Every node stands on its own origin, its front toward -z, the ground at y = 0. No name, no maker's mark: the one word
# on the canopy is the word for the place.
#
#   blender --background --factory-startup --python tools/blender/leg_ends.py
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
from village_kit import Frame, Shape, finish, hexc, mix, scale

SEED = 1172
BUDGET = 16000

SHUTTER = hexc(0x55705F)
WHITE = hexc(0xE9E9E6)
STEEL = hexc(0x55585C)
TILE = hexc(0xA4603F)
CANOPY = hexc(0x6B4A3A)
FRONT = hexc(0x6A3F25)
YELLOW = hexc(0xE8A51C)
CURTAIN = hexc(0x9E1F24)
PANEL = hexc(0x1E2A3E)
GLASS_ROOF = hexc(0xAFC4C9)
MARBLE = hexc(0xCFCFCB)
OLD_WOOD = hexc(0x8A7F72)
SOIL = hexc(0x3C3026)
OLIVE = [hexc(0x7D8A62), hexc(0x8C9870), hexc(0x6C7A54)]
PALM = [hexc(0x4F7A3A), hexc(0x5F8A42), hexc(0x446C34)]
BEER = hexc(0xD08A1E)
FOAM = hexc(0xF3EBD8)
PLATE = hexc(0xF1EFEA)
POTATO = hexc(0xC9892F)
CHEESE = hexc(0xE9CF7A)
HAM = hexc(0xD39A78)
MAT = hexc(0x7E9CC4)
GINGER = hexc(0xC98A4E)


# The flowers of the photos' window boxes are red in full sun
vh.BAR, vh.BARGE = 0.075, 0.075
vh.BLOOM, vh.BLOOM_UP, vh.BLOOM_STEP = 0.36, 0.06, 0.01
vh.FLOWERS = [hexc(0xC4302B), hexc(0xB8322E), hexc(0xD0463C), hexc(0xD8C8C0)]


def merge(into, shape, dx=0.0, dz=0.0, turn=0.0):
    """`shape`'s faces in `into`, moved by (dx, dz) and turned by `turn` about its origin first."""
    c, s = math.cos(turn), math.sin(turn)
    base = len(into.verts)
    into.verts += [Vector((v.x * c + v.z * s + dx, v.y, -v.x * s + v.z * c + dz)) for v in shape.verts]
    into.colours += shape.colours
    into.faces += [tuple(base + i for i in f) for f in shape.faces]
    into.tags += shape.tags
    return into


def word(sh, text, x, y, z, height, colour):
    """`text` as flat letters 6 cm deep, read from -z: its first letter at x, running toward -x."""
    curve = bpy.data.curves.new("word", "FONT")
    curve.body = text
    curve.resolution_u = 2
    obj = bpy.data.objects.new("word", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    k = height / max(v.co.y for v in mesh.vertices)
    at = lambda i: (x - mesh.vertices[i].co.x * k, y + mesh.vertices[i].co.y * k, z)
    for poly in mesh.polygons:
        sh.face([at(i) for i in poly.vertices], colour, (0, 0, -1))
    width = max(v.co.x for v in mesh.vertices) * k
    bpy.data.objects.remove(obj)
    return width


def disc(sh, x, y, z, r, colour, sides=12, tag="body"):
    sh.face([(x + r * math.cos(2 * math.pi * n / sides), y, z + r * math.sin(2 * math.pi * n / sides)) for n in range(sides)], colour, (0, 1, 0), tag)


def arched_window(sh, f, s, y, w, h):
    """A tall window under a round head, red curtains drawn back inside it."""
    a, b, r = s - w / 2, s + w / 2, w / 2
    head = [(s - r * math.cos(math.pi * n / 8), y + h + r * math.sin(math.pi * n / 8)) for n in range(9)]
    sh.face([f.p(a, y, 0.09), f.p(b, y, 0.09)] + [f.p(u, v, 0.09) for u, v in reversed(head)], [(0.3, 0.7, 0.0)] * 11, f.out, "glass")
    for p, q in ((a, a + w * 0.24), (b - w * 0.24, b)):
        sh.face([f.p(p, y, 0.135), f.p(q, y, 0.135), f.p(q, y + h, 0.135), f.p(p, y + h, 0.135)], sh.jitter(CURTAIN, 0.135), f.out)
    for p in (a, s, b):
        sh.fbox(f, (p - 0.05, p + 0.05), (y, y + h + (r if p == s else 0)), (0.09, 0.2), WHITE, skip=("back",))
    sh.fbox(f, (a, b), (y + h - 0.05, y + h + 0.05), (0.09, 0.185), WHITE, skip=("back",))
    grey = hexc(0xA9B0B6)
    for (u0, v0), (u1, v1) in zip(head, head[1:]):
        g = lambda u, v, k: f.p(s + (u - s) * k, y + h + (v - y - h) * k, 0.21)
        sh.face([g(u0, v0, 1), g(u1, v1, 1), g(u1, v1, 1.24), g(u0, v0, 1.24)], grey, f.out)
    for p, q in ((a - 0.18, a), (b, b + 0.18)):
        sh.fbox(f, (p, q), (y, y + h), (0.0, 0.21), grey, skip=("back",))
    sh.fbox(f, (a - 0.25, b + 0.25), (y - 0.14, y), (0.0, 0.28), grey, skip=("back",))


def hotel(far=False):
    """The house: its street wall on z = 0, the canopy and the restaurant's front out to z = -3.4 before it. The `far`
    level (js/world/sights.js FAR_M) has one pane to a window and no iron, so nothing on it is finer than its pixels."""
    window = (lambda sh, f, s, y, w=1.0, h=1.35, shutters=True, **_: vh.plain_window(sh, f, s, y, w=w, h=h, shutters=shutters)) if far else vh.window
    w, deep = 18.5, 12.6
    floors = [(3.5, "plaster")] + [(2.85, "plaster")] * 4
    sh, frames, levels, top = vh.shell("hotel_far" if far else "hotel", SEED + 20, w, 0.35, floors, 22, "x", hexc(0x6E4A38), eaves=1.5, verge=1.1, gable="plaster", depth=deep, tile=(0.7, 0.55))
    sh.paint = SHUTTER
    f = frames["front"]
    columns = (2.2, 5.7, 9.25, 12.8, 16.3)
    for k in (1, 2, 3, 4):
        for s in columns:
            if k == 2 and s == 9.25:
                # The way out to the balcony: a window down to its floor
                window(sh, f, s, levels[2] + 0.12, w=1.15, h=2.3, sill=False)
                continue
            y = levels[k] + 0.75
            window(sh, f, s, y, w=1.15, h=1.6)
            if k > 1 and not far:
                # (the box hangs before the sill, on its bracket)
                sh.fbox(f, (s - 0.62, s + 0.62), (y - 0.5, y - 0.3), (0.0, 0.29), vh.TIMBER_DARK, skip=("back", "front"))
                vh.flowers(sh, f, s - 0.65, s + 0.65, y - 0.52, 0.29)
    # The iron balcony: a thin floor and upright bars
    y, a, b, d = levels[2] + 0.02, 7.6, 10.9, 1.05
    sh.fbox(f, (a, b), (y - 0.14, y), (0.0, d), hexc(0xB9BCBC), skip=("back",))
    if not far:
        for lo, hi, dd in (((a, y + 0.95), (b, y + 1.0), (d - 0.05, d)), ((a, y + 0.08), (b, y + 0.12), (d - 0.05, d))):
            sh.fbox(f, (lo[0], hi[0]), (lo[1], hi[1]), dd, STEEL)
        for n in range(20):
            s = a + (b - a) * n / 19
            sh.fbox(f, (s - 0.012, s + 0.012), (y, y + 0.95), (d - 0.04, d - 0.015), STEEL, skip=("top", "bottom", "back"))
        for s in (a, b):
            sh.fbox(f, (s - 0.02, s + 0.02), (y + 0.93, y + 0.98), (0.0, d - 0.05), STEEL, skip=("back", "front"))
            for n in range(5):
                sh.fbox(f, (s - 0.012, s + 0.012), (y, y + 0.94), (0.1 + 0.2 * n, 0.125 + 0.2 * n), STEEL, skip=("top", "bottom"))
    for side in ("left", "right"):
        for k in (2, 3, 4):
            for s in (3.2, 8.8):
                window(sh, frames[side], s, levels[k] + 0.75, w=1.1, h=1.5)
    for k in (2, 3, 4):
        for s in columns[::2]:
            vh.plain_window(sh, frames["back"], s, levels[k] + 0.75, shutters=True)
    vh.chimney(sh, 4.5, 8.0, levels[5] + 1.2, top + 0.9)
    # The restaurant's front under its canopy: timber and glass, a door at its west end (+x)
    g = Frame((-w / 2, 0, -2.7), (1, 0, 0), (0, 0, -1))
    sh.region(g, 0, w, -0.6, lambda s: 3.6, lambda i, r, c: sh.jitter(FRONT, 0.1, 0.03), tag="timber", cell=0.5, rows=1, bottom=lambda s: -0.6)
    for x, out in ((-w / 2, (-1, 0, 0)), (w / 2, (1, 0, 0))):
        sh.region(Frame((x, 0, -2.7), (0, 0, 1), out), 0, 2.7, -0.6, lambda s: 3.6, vh.plaster(sh), tag="wall", cell=2.5, bottom=lambda s: -0.6)
    for n in range(5):
        window(sh, g, 1.7 + 2.55 * n, 0.85, w=2.1, h=1.75, shutters=False, frame=FRONT, sill=False)
    vh.door(sh, g, 14.6, w=1.5, h=2.2, y=0.12, surround=FRONT, leaf=hexc(0x8A5A33), lit=True, step=False)
    vh.lantern(sh, g, 16.6, 1.9)
    # The canopy: tiles down from the wall
    low, high, z0, over = 3.45, 4.5, -3.55, 0.45
    run = math.hypot(high - low, -z0)
    sh.slab((-w / 2 - over, low, z0), (1, 0, 0), (0, (high - low) / run, -z0 / run), w + 2 * over, run, CANOPY, soffit=scale(vh.TIMBER, 0.8), tile=(0.45, 0.34), lap=vh.LAP, tag="roof", under_tag="timber")
    for n in range(4):
        x = -w / 2 + 0.3 + (w - 0.6) * n / 3
        sh.box((x - 0.09, -0.6, -3.4), (x + 0.09, 3.4, -3.22), FRONT, skip=("-y",))
    word(sh, "Restaurant", 6.6, 3.8, -3.2, 0.62, YELLOW)
    # The low wing at its west (+x): one high storey and an attic under tiles, panels on the slope
    ww = 16.6
    wing, wf, wl, wt = vh.shell("wing", SEED + 1, ww, 0.35, [(4.3, "plaster"), (1.9, "plaster")], 26, "x", TILE, eaves=0.7, verge=0.5, gable="plaster", depth=11.0, tile=(0.45, 0.4))
    wing.paint = SHUTTER
    arched_window(wing, wf["front"], 13.6, 1.3, 1.5, 1.7)
    arched_window(wing, wf["front"], 9.9, 1.3, 1.5, 1.7)
    for s in (2.4, 4.2):
        window(wing, wf["front"], s, 4.7, w=1.2, h=1.0, shutters=False, frame=FRONT)
    window(wing, wf["front"], 5.4, 1.1, w=1.3, h=1.7, shutters=False)
    for s in (3.0, 8.0):
        window(wing, wf["left"], s, 4.6, w=1.0, h=1.2)
        window(wing, wf["right"], s, 4.6, w=1.0, h=1.2)
    for n in range(3):
        vh.plain_window(wing, wf["back"], 3 + 5 * n, 4.6)
    tan, eave = math.tan(math.radians(26)), wl[-1]
    cos, sin = math.cos(math.radians(26)), math.sin(math.radians(26))
    slope = lambda x, v, up: (x, eave + v * sin + up * cos, v * cos - up * sin)
    for row in range(2):
        for n in range(8):
            x0, v0 = -7.4 + 1.72 * n, 2.0 + 1.55 * row
            pts = [slope(x0, v0, 0.16), slope(x0 + 1.66, v0, 0.16), slope(x0 + 1.66, v0 + 1.5, 0.16), slope(x0, v0 + 1.5, 0.16)]
            wing.face(pts, [scale(PANEL, k) for k in (0.85, 0.95, 1.3, 1.2)], (0, cos, -sin))
    for v0, v1 in ((1.98, 2.0),):
        wing.face([slope(-7.4, v0, 0.16), slope(6.4, v0, 0.16), slope(6.4, v0, 0.02), slope(-7.4, v0, 0.02)], STEEL, (0, -sin, -cos))
    # (its end wall stands in the house's, not beside it)
    merge(sh, wing, w / 2 + ww / 2 - 0.3, 1.2, 0.05)
    # The house behind its east end, half in the slope
    back, bf, bl, bt = vh.shell("annexe", SEED + 2, 9.2, 0.35, [(5.0, "plaster"), (2.8, "plaster")], 26, "x", TILE, eaves=0.7, verge=0.5, gable="plaster", depth=8.0, works=False)
    back.paint = SHUTTER
    for s in (1.8, 4.6, 7.4):
        window(back, bf["front"], s, bl[1] + 0.6, w=1.0, h=1.4)
    merge(sh, back, -w / 2 - 4.3, 9.8)
    return sh


def pergola():
    """The terrace's glass roof: 15 m along, 4.2 m deep, on white posts."""
    sh = Shape("pergola", SEED + 3)
    w, d, y0, y1 = 15.0, 4.2, 2.75, 3.0
    for n in range(4):
        x = -w / 2 + 0.1 + (w - 0.2) * n / 3
        sh.box((x - 0.07, -0.9, -d + 0.05), (x + 0.07, y0, -d + 0.19), WHITE, skip=("-y",))
        for sign in (-1, 1):
            sh.beam((x, y0 - 0.5, -d + 0.12), (x + sign * 0.42, y0 - 0.04, -d + 0.12), (0.06, 0.06), WHITE, ends=False)
    sh.box((-w / 2, y0, -d), (w / 2, y0 + 0.16, -d + 0.16), WHITE)
    bays = 15
    for n in range(bays + 1):
        x = -w / 2 + 0.03 + (w - 0.06) * n / bays
        sh.beam((x, y0 + 0.12, -d + 0.05), (x, y1 + 0.12, 0.0), (0.06, 0.09), WHITE, ends=False)
    for n in range(bays):
        a, b = -w / 2 + w * n / bays + 0.05, -w / 2 + w * (n + 1) / bays - 0.05
        tint = scale(GLASS_ROOF, sh.rng.uniform(0.92, 1.05))
        pts = [(a, y0 + 0.2, -d - 0.1), (b, y0 + 0.2, -d - 0.1), (b, y1 + 0.2, 0.0), (a, y1 + 0.2, 0.0)]
        sh.face(pts, tint, (0, 1, 0))
        sh.face([(x, y - 0.02, z) for x, y, z in pts], scale(tint, 0.95), (0, -1, 0))
    return sh


def chair(sh, x, z, turn):
    """A steel terrace chair with arms, its seat facing the way `turn` points (0: toward +z)."""
    one = Shape("chair", 1)
    seat, back = 0.45, 0.84
    for dx in (-0.24, 0.24):
        one.beam((dx, 0, 0.24), (dx, 0.66, 0.2), (0.03, 0.03), STEEL, ends=False)
        one.beam((dx, 0, -0.27), (dx, back, -0.22), (0.03, 0.03), STEEL, ends=False)
        one.beam((dx, 0.66, 0.22), (dx, 0.67, -0.22), (0.045, 0.02), STEEL, ends=False)
    one.box((-0.23, seat - 0.02, -0.22), (0.23, seat, 0.22), scale(STEEL, 1.15))
    for y in (0.56, 0.68, 0.8):
        one.box((-0.23, y, -0.25), (0.23, y + 0.06, -0.23), scale(STEEL, 1.1))
    merge(sh, one, x, z, turn)


def bare(name, seed):
    sh = Shape(name, seed)
    sh.box((-0.8, 0.72, -0.4), (0.8, 0.755, 0.4), MARBLE, vary=0.03)
    for x in (-0.62, 0.62):
        sh.box((x - 0.03, 0.03, -0.03), (x + 0.03, 0.72, 0.03), STEEL, skip=("-y", "+y"))
        sh.box((x - 0.04, 0.0, -0.3), (x + 0.04, 0.03, 0.3), STEEL, skip=("-y",))
    for x in (-0.4, 0.4):
        chair(sh, x, -0.72 - sh.rng.uniform(0, 0.12), sh.rng.uniform(-0.15, 0.15))
        chair(sh, x, 0.72 + sh.rng.uniform(0, 0.12), math.pi + sh.rng.uniform(-0.15, 0.15))
    return sh


def mug(sh, x, z, y=0.755, full=1.0):
    h = 0.17
    sh.tube((x, y, z), (x, y + h * 0.78 * full, z), 0.036, 0.04, BEER, sides=8)
    sh.tube((x, y + h * 0.78 * full, z), (x, y + h * full, z), 0.041, 0.041, FOAM, sides=8)
    disc(sh, x, y + h * full, z, 0.041, FOAM, 8)
    for a, b in (((0.04, 0.03), (0.08, 0.05)), ((0.08, 0.05), (0.08, 0.1)), ((0.08, 0.1), (0.04, 0.12))):
        sh.beam((x + a[0], y + a[1], z), (x + b[0], y + b[1], z), (0.014, 0.014), GLASS_ROOF, ends=False)


def lunch(sh, x, z):
    """A plate of fried grated potato, slices and cheese run over it, on a paper mat."""
    y = 0.758
    sh.face([(x - 0.21, y, z - 0.15), (x + 0.21, y, z - 0.15), (x + 0.21, y, z + 0.15), (x - 0.21, y, z + 0.15)], MAT, (0, 1, 0))
    sh.tube((x, y, z), (x, y + 0.018, z), 0.09, 0.145, PLATE, sides=14)
    disc(sh, x, y + 0.018, z, 0.145, PLATE, 14)
    sh.tube((x, y + 0.018, z), (x, y + 0.036, z), 0.108, 0.1, POTATO, sides=12)
    disc(sh, x, y + 0.036, z, 0.1, POTATO, 12)
    for n in range(6):
        a, r = sh.rng.uniform(0, 6.28), sh.rng.uniform(0.02, 0.07)
        size = sh.rng.uniform(0.026, 0.042)
        cx, cz, cy = x + r * math.cos(a), z + r * math.sin(a), y + 0.042 + 0.002 * n
        disc(sh, cx, cy, cz, size, sh.jitter(CHEESE if n % 3 else HAM, 0.06), 8)
    # Knife and fork
    for dx in (-0.175, 0.175):
        sh.box((x + dx - 0.008, y + 0.002, z - 0.09), (x + dx + 0.008, y + 0.008, z + 0.09), hexc(0xC8CACC), skip=("-y",))


def table():
    sh = bare("table", SEED + 4)
    for x, z in ((-0.4, -0.2), (0.4, -0.2), (-0.4, 0.2), (0.4, 0.2)):
        lunch(sh, x, z)
    mug(sh, -0.1, -0.26)
    mug(sh, 0.68, -0.28, full=0.8)
    mug(sh, -0.68, 0.28)
    # A bottle of cola with a plain label, a pepper mill, a folded napkin
    sh.tube((0.1, 0.755, 0.27), (0.1, 0.89, 0.27), 0.03, 0.03, hexc(0x2A1712), sides=8)
    sh.tube((0.1, 0.8, 0.27), (0.1, 0.86, 0.27), 0.032, 0.032, hexc(0xB5232B), sides=8)
    sh.tube((0.1, 0.89, 0.27), (0.1, 0.98, 0.27), 0.03, 0.012, hexc(0x9FB4B0), sides=8)
    sh.tube((0.02, 0.755, 0.0), (0.02, 0.84, 0.0), 0.025, 0.025, hexc(0x8C6A4A), sides=8)
    sh.tube((0.02, 0.84, 0.0), (0.02, 0.92, 0.0), 0.027, 0.024, hexc(0xBFC2C4), sides=8)
    disc(sh, 0.02, 0.92, 0.0, 0.024, hexc(0xD0D2D4), 8)
    sh.face([(-0.12, 0.76, 0.02), (-0.03, 0.76, 0.02), (-0.03, 0.8, 0.09), (-0.12, 0.8, 0.09)], hexc(0xE4E4E2), (0, 1, -1))
    return sh


def slatted_pot(sh, half, height):
    """A square pot of old slats with gaps between them, soil in its top."""
    slats = 5
    sh.box((-half + 0.04, 0.05, -half + 0.04), (half - 0.04, height - 0.08, half - 0.04), SOIL, skip=("-y",))
    for along, out in (((1, 0, 0), (0, 0, -1)), ((1, 0, 0), (0, 0, 1)), ((0, 0, 1), (-1, 0, 0)), ((0, 0, 1), (1, 0, 0))):
        o = Vector(out) * (half - 0.04) - Vector(along) * half
        f = Frame(o, along, out)
        for n in range(slats):
            a = 2 * half * n / slats + 0.02
            sh.fbox(f, (a, a + 2 * half / slats - 0.04), (0.0, height + sh.rng.uniform(-0.02, 0.02)), (0.0, 0.04), sh.jitter(OLD_WOOD, 0.16, 0.03), skip=("back", "bottom"))


def olive():
    sh = Shape("olive", SEED + 5)
    slatted_pot(sh, 0.42, 1.0)
    sh.tube((0, 0.9, 0), (0.05, 1.75, 0.02), 0.05, 0.035, hexc(0x7C7060), sides=6)
    for n in range(9):
        a, r = n * 2.4, sh.rng.uniform(0.35, 0.75)
        sh.beam((0.05, 1.65, 0.02), (r * math.cos(a), 1.9 + sh.rng.uniform(0, 0.55), r * math.sin(a)), (0.018, 0.018), hexc(0x7C7060), ends=False)
    leaves(sh, (0.05, 2.1, 0.0), (0.85, 0.55, 0.85), 240, OLIVE, 0.12, 0.035)
    return sh


def leaves(sh, at, size, count, colours, length, wide):
    """A loose crown: `count` leaves in an ellipsoid, each a face seen from both sides."""
    for _ in range(count):
        while True:
            p = Vector([sh.rng.uniform(-1, 1) for _ in range(3)])
            if 0.25 < p.length < 1:
                break
        c = Vector((at[0] + p.x * size[0], at[1] + p.y * size[1], at[2] + p.z * size[2]))
        way = Vector([sh.rng.uniform(-1, 1), sh.rng.uniform(-0.6, 0.8), sh.rng.uniform(-1, 1)]).normalized()
        side = way.cross(Vector([sh.rng.uniform(-1, 1) for _ in range(3)])).normalized()
        tint = sh.jitter(sh.rng.choice(colours), 0.15)
        pts = [c - way * length, c + side * wide, c + way * length, c - side * wide]
        out = way.cross(side)
        sh.face(pts, tint, out)
        sh.face([q - out * 0.004 for q in pts], scale(tint, 0.85), -out)


def palm():
    """A fan palm in a pot, its trunk shaggy with old leaf feet."""
    sh = Shape("palm", SEED + 6)
    sh.tube((0, 0, 0), (0, 0.5, 0), 0.26, 0.34, hexc(0x8C5A40), sides=10)
    disc(sh, 0, 0.46, 0, 0.32, SOIL, 10)
    sh.tube((0, 0.4, 0), (0, 1.9, 0), 0.13, 0.11, hexc(0x5E4C38), sides=8)
    for n in range(14):
        a = n * 2.4
        rise = 0.75 - 0.09 * n
        way = Vector((math.cos(a), rise, math.sin(a))).normalized()
        hub = Vector((0, 1.9, 0)) + way * 0.75
        sh.beam((0, 1.85, 0), hub, (0.02, 0.02), PALM[2], ends=False)
        side = way.cross(Vector((0, 1, 0))).normalized()
        up = side.cross(way)
        for k in range(9):
            t = -1.25 + 2.5 * k / 8
            tip = hub + (way * math.cos(t) + side * math.sin(t)) * 0.55 - up * 0.02 - Vector((0, 0.1, 0))
            base = 0.035
            tint = sh.jitter(sh.rng.choice(PALM), 0.12)
            pts = [hub, (hub + tip) / 2 + side * base, tip, (hub + tip) / 2 - side * base]
            sh.face(pts, tint, up)
            sh.face([q - up * 0.004 for q in pts], scale(tint, 0.8), -up)
    return sh


def parasol():
    """An orange and yellow parasol, open, on its foot."""
    sh = Shape("parasol", SEED + 7)
    sh.box((-0.25, 0.0, -0.25), (0.25, 0.08, 0.25), hexc(0x8D8C88), skip=("-y",))
    sh.tube((0, 0.08, 0), (0, 2.65, 0), 0.025, 0.025, WHITE, sides=6)
    n, r = 8, 1.5
    rim = [Vector((r * math.cos(2 * math.pi * k / n), 2.15, r * math.sin(2 * math.pi * k / n))) for k in range(n)]
    peak = Vector((0, 2.68, 0))
    for k in range(n):
        a, b = rim[k], rim[(k + 1) % n]
        tint = hexc(0xE59A1F) if k % 2 else hexc(0xEDB93A)
        out = Vector((a.x + b.x, 2.0, a.z + b.z))
        sh.face([a, b, peak], [scale(tint, 0.95), scale(tint, 0.95), tint], out)
        sh.face([a - Vector((0, 0.02, 0)), b - Vector((0, 0.02, 0)), peak - Vector((0, 0.02, 0))], scale(tint, 0.8), -out)
        drop = Vector((0, 0.18, 0))
        sh.face([a, b, b - drop, a - drop], tint, (a.x + b.x, 0, a.z + b.z))
        sh.face([q * 0.98 for q in (a, b)] + [(q - drop) * 0.98 for q in (b, a)], scale(tint, 0.8), (-a.x - b.x, 0, -a.z - b.z))
    return sh


def cat():
    """A cat sitting, ginger over white, 0.42 m high, its face toward -z: one skin over balls that melt together
    (metaballs), its coat by where it lies on the body. Ellipsoids stuck into each other read as a toy."""
    sh = Shape("cat", SEED + 8)
    sh.rounded = True
    white, pale, dark, stripe = hexc(0xE4DDD1), hexc(0xC98B52), hexc(0x14100C), scale(GINGER, 0.5)

    def skin(parts, fine, target):
        """The melted surface of `parts` [(x, y, z, rx, ry, rz)] as triangles, in the file's frame."""
        data = bpy.data.metaballs.new("cat")
        data.resolution = data.render_resolution = fine
        data.threshold = 0.12
        for x, y, z, rx, ry, rz in parts:
            e = data.elements.new(type="ELLIPSOID")
            e.co, e.radius, e.stiffness = (x, y, z), 1.0, 6.0
            most = max(rx, ry, rz) * 1.28
            e.radius = most
            e.size_x, e.size_y, e.size_z = rx * 1.28 / most, ry * 1.28 / most, rz * 1.28 / most
        o = bpy.data.objects.new("cat", data)
        bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        body = bpy.data.objects.new("cat_skin", mesh)
        bpy.context.scene.collection.objects.link(body)
        mesh.calc_loop_triangles()
        cut = body.modifiers.new("cut", "DECIMATE")
        cut.ratio = min(1.0, target / max(1, len(mesh.loop_triangles)))
        bpy.context.view_layer.update()
        done = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        done.calc_loop_triangles()
        out = [[Vector(done.vertices[v].co) for v in t.vertices] + [Vector(t.normal)] for t in done.loop_triangles]
        bpy.data.objects.remove(body)
        return out

    def chain(points, n=5):
        out = []
        for a, b in zip(points, points[1:]):
            for k in range(n):
                t = k / n
                out.append(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) + (a[3] + (b[3] - a[3]) * t,) * 3)
        return out

    parts = [
        # (the haunch and belly, the long back up to the shoulders, the chest)
        (0, 0.105, 0.075, 0.088, 0.1, 0.1), (0, 0.19, 0.035, 0.066, 0.09, 0.07), (0, 0.235, -0.01, 0.056, 0.07, 0.056), (0, 0.19, -0.04, 0.05, 0.08, 0.045),
        # (the neck and the skull, the cheeks)
        (0, 0.285, -0.03, 0.042, 0.045, 0.042), (0, 0.343, -0.052, 0.05, 0.043, 0.05), (0, 0.33, -0.085, 0.032, 0.026, 0.03),
    ]
    for s in (1, -1):
        parts += [(0.062 * s, 0.085, 0.045, 0.045, 0.075, 0.075), (0.072 * s, 0.022, -0.02, 0.022, 0.017, 0.052)]
        parts += chain([(0.03 * s, 0.17, -0.05, 0.027), (0.029 * s, 0.09, -0.072, 0.019), (0.029 * s, 0.03, -0.08, 0.017)]) + [(0.03 * s, 0.014, -0.096, 0.019, 0.013, 0.026)]
    tail = [(0.05, 0.03, 0.15, 0.022), (0.115, 0.022, 0.115, 0.02), (0.14, 0.02, 0.04, 0.018), (0.125, 0.02, -0.04, 0.017), (0.07, 0.02, -0.105, 0.014)]

    def coat(p, tails=False):
        if tails:
            ring = math.sin(math.atan2(p.z - 0.02, p.x) * 17)
            return stripe if ring > 0.45 else GINGER
        face = p.y > 0.29
        if face:
            # (white round the mouth and up between the eyes, the brow striped)
            if p.z < -0.075 and (p.y < 0.338 or abs(p.x) < 0.007 + max(0, 0.37 - p.y) * 0.2):
                return white
            if p.y > 0.362 and math.sin(abs(p.x) * 330) > 0.35:
                return stripe
            return GINGER
        front = p.z < -0.045 - (0.02 if p.y < 0.1 else 0) or (p.z < -0.02 and abs(p.x) < 0.045)
        if front or p.y < 0.03:
            return white
        wave = math.sin(p.y * 95 + abs(p.x) * 24 + math.sin(p.z * 40) * 0.8)
        return stripe if wave > 0.5 and p.z > -0.02 else mix(GINGER, pale, max(0, min(1, (0.1 - p.y) * 8)))

    for a, b, c, n in skin(parts, 0.011, 1280):
        sh.face([a, b, c], [sh.jitter(coat(p), 0.03) for p in (a, b, c)], n)
    for a, b, c, n in skin(chain(tail, 7), 0.011, 250):
        sh.face([a, b, c], [coat(p, True) for p in (a, b, c)], n)

    def ball(c, r, colour, rows, sides):
        c = Vector(c)
        at = lambda i, k: Vector((math.sin(math.pi * i / rows) * math.cos(2 * math.pi * k / sides), math.cos(math.pi * i / rows), math.sin(math.pi * i / rows) * math.sin(2 * math.pi * k / sides)))
        for i in range(rows):
            for k in range(sides):
                ways = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]
                ways = ways[1:] if i == 0 else ways[:3] if i == rows - 1 else ways
                sh.face([c + Vector((v.x * r[0], v.y * r[1], v.z * r[2])) for v in ways], colour, sum(ways, Vector()) / len(ways))

    for s in (1, -1):
        # (an ear: a hollow cone set into the skull, its inside pink, its tip out and a little forward)
        base, tip = Vector((0.0285 * s, 0.372, -0.046)), Vector((0.042 * s, 0.42, -0.05))
        side, deep = Vector((0.023, -0.009 * s, 0)), Vector((0, 0, 0.013))
        rim = [base + side * math.cos(t) + deep * math.sin(t) for t in (2 * math.pi * k / 10 for k in range(10))]
        for k in range(10):
            a, b = rim[k], rim[(k + 1) % 10]
            mid = (a + b) / 2 - base
            front = mid.z < -0.004
            sh.face([a, b, tip], hexc(0xC79384) if front else GINGER, (mid.x, 0.004, mid.z))
        ball((0.021 * s, 0.351, -0.0995), (0.0098, 0.0088, 0.0065), hexc(0x9DA04A), 6, 10)
        ball((0.0216 * s, 0.351, -0.1048), (0.0033, 0.0075, 0.0022), dark, 4, 6)
    ball((0, 0.3365, -0.1155), (0.0055, 0.0038, 0.0035), hexc(0xB97C72), 5, 8)
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    os.makedirs(out, exist_ok=True)
    shapes = [hotel(), hotel(far=True), pergola(), table(), bare("table_bare", SEED + 9), olive(), palm(), parasol(), cat()]
    finish(os.path.join(out, "restaurant.glb"), shapes, SEED, BUDGET, reach=0.7)
    preview = os.environ.get("TWISTY_PREVIEW")
    if preview:
        from bike_kit import render
        views = {"hotel": ((8.0, 1.7, -24.0), (3.0, 6.0, 0)), "pergola": ((5, 1.7, -11), (0, 1.5, 0)), "table": ((0.9, 1.5, -1.6), (0, 0.7, 0)), "olive": ((1.5, 1.6, -3.5), (0, 1.3, 0)),
                 "palm": ((1.5, 1.6, -4.0), (0, 1.4, 0)), "parasol": ((2, 1.6, -5), (0, 1.5, 0)), "cat": ((0.35, 0.45, -0.8), (0, 0.2, 0))}
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for obj in objects:
            if obj.name not in views:
                continue
            for other in objects:
                other.hide_render = other is not obj
            eye, target = views[obj.name]
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}.png"), eye, target, lens=24 if obj.name == "hotel" else 35)
