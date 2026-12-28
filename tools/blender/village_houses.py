# The houses of night-ride's village: five alpine houses, each one node of
# assets/village/houses.glb. A house stands on a plot 20 m long beside the
# road: its front is the plane z = 0 (the line a rider crashes on), x runs
# along the road with the house centred on 0, and it is 9 m deep. The ground
# behind the front climbs 7 m at once (js/terrain.js, streetSide), so only a
# house's front, its top floor and its roof show; all four sides are built
# all the same, because the houses at the village's ends show a flank. A world
# (js/world/scenery.js) stands the same houses at any turn on open ground, so
# the back and the flanks have windows on every storey too (`lived_in`): a
# blank wall seen from the road read as a box.
#
#   blender --background --factory-startup --python tools/blender/village_houses.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each house.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common
from village_kit import Frame, Shape, finish, hexc, scale

SEED = 4021
BUDGET = 9000
DEPTH = 9.0

TIMBER = hexc(0x7A5638)
TIMBER_DARK = hexc(0x4E3626)
TIMBER_OLD = hexc(0x5E4733)
STONE = hexc(0x85817A)
STONE_LIGHT = hexc(0xB5AFA4)
RUBBLE = hexc(0x7F7A70)
SLATE = hexc(0x5E6066)
SHINGLE = hexc(0x6A4E38)
TILE = hexc(0x8A4A34)
CREAM = hexc(0xEFE8D8)
IRON = hexc(0x1E1E22)
PAINT = hexc(0xF0F0F0)
# The shutters of a timber-fronted house: painted green, as the valley's chalets have them (white shutters in a row on
# dark logs read as letters from the chase camera, the critics' finding)
GREEN = hexc(0x3F5E3B)
# A shed's roof weathered paler than a house's (a dark roof over dark boards read as a black wedge from the road)
SLAB_GREY = hexc(0x8C8880)
SHINGLE_OLD = hexc(0x86735E)
# Geraniums as the sun and the haze leave them: muted reds, a pink, a white (saturated blocks read as letters at the chase
# camera's distance, the critics' finding)
FLOWERS = [hexc(0x9C3330), hexc(0xA8403A), hexc(0xA0566A), hexc(0xCFC8BC)]
LEAVES = [hexc(0x34502A), hexc(0x2E4824), hexc(0x3C5A2E)]
LAMP = (1.0, 0.74, 0.42)
# The lime render's white, before its wash: off-white, not paper (the critics: "flat paper-white"); TWISTY_PLASTER
PLASTER = float(os.environ.get("TWISTY_PLASTER", "0.76"))
# The plaster's cells: its wash is in the vertex colours, its grain in the surface maps (village_surfaces.py), so a
# cell no longer needs to be small; TWISTY_PLASTER_CELL for a variant
PLASTER_CELL = float(os.environ.get("TWISTY_PLASTER_CELL", "2.5"))
# How much longer a roof's slab runs along its course than the tile sizes the houses give
TILE_RUN = float(os.environ.get("TWISTY_TILE_RUN", "1.4"))
# How far each course of a roof stands off the course under it (Shape.slab `lap`); TWISTY_LAP for a variant
LAP = float(os.environ.get("TWISTY_LAP", "0.035"))
# Whether the roofs carry their gutters, downpipes and snow guards (TWISTY_WORKS=0 for a variant without)
WORKS = os.environ.get("TWISTY_WORKS", "1") != "0"
# The gutters and downpipes: zinc gone grey; GUTTER_SIDES the faces round each (a box gutter)
GUTTER = hexc(0x7A7873)
GUTTER_SIDES = 4
# How far a window's surround stands out from the wall, its reveal drawn inside it (window); TWISTY_REVEAL for a variant
REVEAL = float(os.environ.get("TWISTY_REVEAL", "0.18"))

# How far a pane, a shutter and a door's leaf stand out from the wall's plane: the boards, logs and rubble of a wall
# stand 0.03 out and its plinth 0.05, and a face less than about 0.05 over another takes turns with it from pixel to
# pixel some way down the road (tests/unit/model-coplanar.test.js)
PANE = 0.085
# How far the glazing bars stand off the glass, and a bargeboard's middle off the verge (a kit whose houses are drawn
# farther off than the village's sets its own: leg_ends.py)
BAR = 0.03
BARGE = 0.03
# How far a shutter's battens stand off its boards
BATTEN = 0.02
# How far the heads of the flowers reach before their box, and what they stand above its leaves
BLOOM = 0.3
BLOOM_UP = 0.0
# What each clump and head stands out past the one beside it, so that no two share a plane
BLOOM_STEP = 0.0
LEAF = 0.085


def plaster(sh):
    def colour(p):
        g = PLASTER + 0.1 * sh.noise(p, 2.6) + 0.05 * sh.noise(p, 0.6)
        # Splash and damp darken the first metre, and the rain the wall's top under the eaves
        g -= 0.16 * max(0.0, 1.0 - p.y / 1.2)
        return (g, g * 0.985, g * 0.95)
    return colour


def clad(sh, f, s0, s1, y0, y1, kind, top=None, breaks=(), coarse=False):
    """One storey of a wall, or a gable (top is its line), in the named cladding."""
    line = top or (lambda s: y1)
    low = lambda s: y0
    if kind == "plaster":
        sh.region(f, s0, s1, y0, line, plaster(sh), tag="wall", cell=3.0 if coarse else PLASTER_CELL, breaks=breaks, bottom=low)
    elif kind == "boards":
        sh.region(f, s0, s1, y0, line, lambda i, r, c: sh.jitter(TIMBER, 0.14, 0.04), tag="timber", d=0.03, cell=1.5 if coarse else 0.3, breaks=breaks, rows=1, bottom=low)
    elif kind == "logs":
        shades = {}
        count = max(1, round((y1 - y0) / 0.29))
        tint = lambda i, r, c: scale(shades.setdefault(r, sh.jitter(TIMBER, 0.13, 0.04)), sh.rng.uniform(0.96, 1.04))
        sh.region(f, s0, s1, y0, line, tint, tag="log", d=0.03, cell=3.0 if coarse else 1.6, breaks=breaks, rows=lambda i: count, bottom=low)
    elif kind == "stone":
        sh.courses(f, s0, s1, y0, y1, RUBBLE, d=0.03, course=0.36, stone=(0.4, 0.95) if not coarse else (2.0, 3.0), vary=0.2, tag="stone")
    else:
        raise SystemExit(f"no cladding named {kind}")


def window(sh, f, s, y, w=1.0, h=1.35, shutters=True, box=False, frame=CREAM, sill=True):
    """A window on a wall, its sill at height y: glass, frame, glazing bars, sill, shutters, flower box."""
    index = sh.windows
    sh.windows += 1
    a, b = s - w / 2, s + w / 2
    glow = lambda ss, yy: 1.0 - 0.42 * abs(ss - s) / (w / 2) - 0.14 * (yy - y) / h
    for s0, s1 in ((a, s), (s, b)):
        for y0, y1 in ((y, y + h / 2), (y + h / 2, y + h)):
            corners = [(s0, y0), (s1, y0), (s1, y1), (s0, y1)]
            sh.face([f.p(ss, yy, PANE) for ss, yy in corners], [(index / 255, glow(ss, yy), 0.0) for ss, yy in corners], f.out, "glass")
    t = 0.09
    # The surround stands REVEAL out from the wall and its inner faces are the reveal: the glass sits that deep in it
    # and the frame's shadow falls on it
    r = max(0.1, REVEAL)
    # (the jambs' outer sides are left out where the shutters stand against them; a window with none keeps them)
    sh.fbox(f, (a - t, a), (y - t, y + h + t), (0.0, r), frame, skip=("back", "bottom") + (("left",) if shutters else ()))
    sh.fbox(f, (b, b + t), (y - t, y + h + t), (0.0, r), frame, skip=("back", "bottom") + (("right",) if shutters else ()))
    sh.fbox(f, (a, b), (y + h, y + h + t), (0.0, r), frame, skip=("back", "left", "right"))
    sh.fbox(f, (a, b), (y - t, y), (0.0, r), frame, skip=("back", "left", "right", "bottom"))
    bar = 0.028
    sh.face([f.p(s - bar, y, PANE + BAR), f.p(s + bar, y, PANE + BAR), f.p(s + bar, y + h, PANE + BAR), f.p(s - bar, y + h, PANE + BAR)], frame, f.out)
    sh.face([f.p(a, y + h / 2 - bar, PANE + BAR), f.p(b, y + h / 2 - bar, PANE + BAR), f.p(b, y + h / 2 + bar, PANE + BAR), f.p(a, y + h / 2 + bar, PANE + BAR)], frame, f.out)
    if sill:
        sh.fbox(f, (a - 0.16, b + 0.16), (y - t - 0.09, y - t), (0.0, r + 0.1), STONE_LIGHT, skip=("back",))
    if shutters:
        panel = w / 2 + 0.03
        for side, (p0, p1) in (("left", (a - t - panel, a - t)), ("right", (b + t, b + t + panel))):
            # (one panel and its two battens, no edge face: three boards and an edge cost a house about 300 triangles
            # that its back windows now spend, so a house is as dear as before; from the road the battens are what reads)
            boards = 1
            for n in range(boards):
                q0, q1 = p0 + (p1 - p0) * n / boards, p0 + (p1 - p0) * (n + 1) / boards
                sh.face([f.p(q0, y - 0.03, PANE), f.p(q1, y - 0.03, PANE), f.p(q1, y + h + 0.03, PANE), f.p(q0, y + h + 0.03, PANE)],
                        sh.jitter(getattr(sh, "paint", PAINT), 0.07), f.out, "shutter")
            for at in (0.16, 0.8):
                yy = y + h * at
                sh.face([f.p(p0, yy, PANE + BATTEN), f.p(p1, yy, PANE + BATTEN), f.p(p1, yy + 0.1, PANE + BATTEN), f.p(p0, yy + 0.1, PANE + BATTEN)], scale(getattr(sh, "paint", PAINT), 0.72), f.out, "shutter")
    if box:
        flowers(sh, f, a - 0.08, b + 0.08, y - t - 0.36, 0.02)


def flowers(sh, f, s0, s1, y, d):
    """A timber box of geraniums, its foot at height y."""
    sh.fbox(f, (s0, s1), (y, y + 0.24), (d, d + 0.3), TIMBER_DARK, skip=("back", "top"))
    # The leaves first, a lumpy mass hanging over the box's lip, then a few heads of flowers out of it, never in a row
    count = max(2, round((s1 - s0) / 0.45))
    for n in range(count):
        a = s0 + (s1 - s0) * n / count - 0.03
        b = s0 + (s1 - s0) * (n + 1) / count + 0.03
        sh.fbox(f, (a, b), (y + 0.1, y + 0.3 + sh.rng.uniform(0.0, 0.1) * (0.3 if BLOOM_STEP else 1) + (n % 2) * 5 * BLOOM_STEP), (d + 0.02, d + 0.36 + sh.rng.uniform(0.0, 0.08)), sh.rng.choice(LEAVES), skip=("back", "bottom"), vary=0.15)
    for n in range(max(2, round((s1 - s0) / 0.35))):
        c = sh.rng.uniform(s0 + 0.1, s1 - 0.1)
        r = sh.rng.uniform(0.06, 0.1)
        top = y + 0.34 + BLOOM_UP + (n * 0.02 + 0.02 if BLOOM_STEP else sh.rng.uniform(0.02, 0.12))
        sh.fbox(f, (c - r, c + r), (top - 0.1, top), (d + 0.08, d + BLOOM + n * BLOOM_STEP), sh.rng.choice(FLOWERS), skip=("back", "bottom"), vary=0.12)


def lantern(sh, f, s, y, d=0.12):
    """A small lit lantern on a bracket."""
    sh.fbox(f, (s - 0.025, s + 0.025), (y + 0.3, y + 0.34), (0.0, d + 0.2), IRON, skip=("back",))
    sh.fbox(f, (s - 0.11, s + 0.11), (y + 0.24, y + 0.3), (d - 0.03, d + 0.25), IRON, skip=())
    sh.fbox(f, (s - 0.08, s + 0.08), (y, y + 0.24), (d, d + 0.2), LAMP, tag="lamp", skip=("top",))
    sh.fbox(f, (s - 0.1, s + 0.1), (y - 0.04, y), (d - 0.02, d + 0.22), IRON)


def door(sh, f, s, w=1.15, h=2.15, y=0.0, lit=True, surround=STONE_LIGHT, leaf=TIMBER_DARK, step=True, boards=5):
    """A boarded door in a stone surround, a step under it and a lantern beside it."""
    a, b = s - w / 2, s + w / 2
    for n in range(boards):
        q0, q1 = a + w * n / boards, a + w * (n + 1) / boards
        sh.face([f.p(q0, y, LEAF), f.p(q1, y, LEAF), f.p(q1, y + h, LEAF), f.p(q0, y + h, LEAF)], sh.jitter(leaf, 0.12, 0.03), f.out)
    for at in (0.2, 0.75):
        sh.fbox(f, (a, b), (y + h * at, y + h * at + 0.12), (LEAF, LEAF + 0.03), scale(leaf, 0.75), skip=("back", "left", "right"))
    sh.fbox(f, (b - 0.22, b - 0.14), (y + 1.0, y + 1.14), (LEAF, LEAF + 0.07), IRON, skip=("back",))
    j = 0.2
    sh.fbox(f, (a - j, a), (y, y + h), (0.0, 0.15), surround, skip=("back", "bottom", "top"), vary=0.05)
    sh.fbox(f, (b, b + j), (y, y + h), (0.0, 0.15), surround, skip=("back", "bottom", "top"), vary=0.05)
    sh.fbox(f, (a - j - 0.06, b + j + 0.06), (y + h, y + h + 0.3), (0.0, 0.18), surround, skip=("back",), vary=0.05)
    if step:
        sh.fbox(f, (a - 0.35, b + 0.35), (-0.5, y if y > 0.05 else 0.14), (0.0, 0.5), STONE, skip=("back", "bottom"), vary=0.05)
    if lit:
        lantern(sh, f, b + j + 0.4, y + h - 0.25)


def barn_door(sh, f, s, w=2.8, h=2.9, y=0.0):
    """Two boarded leaves with braces, on strap hinges."""
    a, b = s - w / 2, s + w / 2
    boards = 12
    for n in range(boards):
        q0, q1 = a + w * n / boards, a + w * (n + 1) / boards
        sh.face([f.p(q0, y, LEAF), f.p(q1, y, LEAF), f.p(q1, y + h, LEAF), f.p(q0, y + h, LEAF)], sh.jitter(TIMBER_OLD, 0.15, 0.04), f.out)
    for l0, l1 in ((a, s - 0.02), (s + 0.02, b)):
        for yy in (y + 0.25, y + h - 0.37):
            sh.fbox(f, (l0, l1), (yy, yy + 0.14), (LEAF, LEAF + 0.04), TIMBER_DARK, skip=("back", "left", "right"))
        low, high = (l0, l1) if l0 < s else (l1, l0)
        sh.beam(f.p(low, y + 0.39, LEAF + 0.02), f.p(high, y + h - 0.37, LEAF + 0.02), (0.04, 0.14), TIMBER_DARK, ends=False)
    sh.fbox(f, (a - 0.22, a), (y, y + h + 0.24), (0.0, 0.16), TIMBER_DARK, skip=("back", "bottom"))
    sh.fbox(f, (b, b + 0.22), (y, y + h + 0.24), (0.0, 0.16), TIMBER_DARK, skip=("back", "bottom"))
    sh.fbox(f, (a, b), (y + h, y + h + 0.24), (0.0, 0.18), TIMBER_DARK, skip=("back", "left", "right"))


def balcony(sh, f, s0, s1, y, braces, depth=1.0, rail=1.0, boxes=True, posts=None):
    """A timber balcony: deck on braces (at the places `braces`, clear of the
    windows below), a rail of flat balusters, flower boxes. `posts` is the height its corner posts reach."""
    sh.fbox(f, (s0, s1), (y - 0.12, y), (0.0, depth), TIMBER, skip=("back",), vary=0.06)
    for s in braces:
        sh.fbox(f, (s - 0.06, s + 0.06), (y - 0.28, y - 0.12), (0.0, depth - 0.04), TIMBER_DARK, skip=("back", "top"))
        sh.beam(f.p(s, y - 0.75, 0.03), f.p(s, y - 0.26, depth - 0.2), (0.1, 0.12), TIMBER_DARK, ends=False)
    sh.fbox(f, (s0, s1), (y + rail - 0.09, y + rail), (depth - 0.12, depth), TIMBER_DARK, skip=())
    sh.fbox(f, (s0, s1), (y + 0.08, y + 0.15), (depth - 0.1, depth - 0.02), TIMBER_DARK, skip=("left", "right"))
    pitch = 0.27
    slats = max(1, round((s1 - s0) / pitch))
    for n in range(slats):
        c = s0 + (s1 - s0) * (n + 0.5) / slats
        tint = sh.jitter(TIMBER, 0.14, 0.04)
        for d, out in ((depth - 0.05, f.out), (depth - 0.09, -f.out)):
            sh.face([f.p(c - 0.085, y + 0.15, d), f.p(c + 0.085, y + 0.15, d), f.p(c + 0.085, y + rail - 0.09, d), f.p(c - 0.085, y + rail - 0.09, d)], tint, out)
    for s, name in ((s0, "left"), (s1, "right")):
        e0, e1 = (s, s + 0.05) if name == "left" else (s - 0.05, s)
        sh.fbox(f, (e0, e1), (y + 0.08, y + rail - 0.09), (0.0, depth - 0.1), TIMBER, skip=("top", "bottom", "back", "front"))
        if posts:
            p0, p1 = (s, s + 0.13) if name == "left" else (s - 0.13, s)
            sh.fbox(f, (p0, p1), (y, posts), (depth - 0.13, depth), TIMBER_DARK, skip=("top", "bottom"))
    if boxes:
        count = max(1, round((s1 - s0) / 3.2))
        for n in range(count):
            c = s0 + (s1 - s0) * (n + 0.5) / count
            flowers(sh, f, c - 0.75, c + 0.75, y + rail - 0.3, depth)


def chimney(sh, x, z, y0, y1, w=0.75, d=0.62):
    sh.region(Frame((x - w / 2, 0, z - d / 2), (1, 0, 0), (0, 0, -1)), 0, w, y0, lambda s: y1, plaster(sh), tag="wall", cell=2)
    sh.region(Frame((x - w / 2, 0, z + d / 2), (1, 0, 0), (0, 0, 1)), 0, w, y0, lambda s: y1, plaster(sh), tag="wall", cell=2)
    sh.region(Frame((x - w / 2, 0, z - d / 2), (0, 0, 1), (-1, 0, 0)), 0, d, y0, lambda s: y1, plaster(sh), tag="wall", cell=2)
    sh.region(Frame((x + w / 2, 0, z - d / 2), (0, 0, 1), (1, 0, 0)), 0, d, y0, lambda s: y1, plaster(sh), tag="wall", cell=2)
    sh.box((x - w / 2 - 0.08, y1, z - d / 2 - 0.08), (x + w / 2 + 0.08, y1 + 0.1, z + d / 2 + 0.08), STONE)
    for dx in (-0.16, 0.16):
        sh.box((x + dx - 0.1, y1 + 0.1, z - 0.1), (x + dx + 0.1, y1 + 0.34, z + 0.1), scale(TILE, 0.8), skip=("-y",))
    sh.box((x - w / 2 - 0.12, y1 + 0.34, z - d / 2 - 0.12), (x + w / 2 + 0.12, y1 + 0.42, z + d / 2 + 0.12), STONE, vary=0.05)


def eave_works(sh, eave, along, length, rise, pipes, guard=True, wall=(0.0, 0.0)):
    # (`wall`: the way from each pipe to its wall, which it stands 7 cm off)
    """A gutter under an eave, the downpipes from it to the ground at `pipes` ((x, z) of each, on a wall) and, a little up
    the slope, a snow guard on its brackets, as the valley's roofs carry them to hold the winter's snow off the street.
    `eave` is the eave's outer corner at the roof's plane, `along` its way, `rise` the way up the slope."""
    from mathutils import Vector
    eave, along, rise = Vector(eave), Vector(along).normalized(), Vector(rise).normalized()
    normal = along.cross(rise)
    if normal.y < 0:
        normal = -normal
    out = Vector((rise.x, 0, rise.z)).normalized() * -1
    gutter = eave + out * 0.08 - normal * 0.12
    sh.tube(gutter, gutter + along * length, 0.075, 0.075, GUTTER, sides=GUTTER_SIDES)
    for x, z in pipes:
        foot = Vector((x, 0.2, z))
        head = Vector((x, gutter.y - 0.22, z))
        # (the swan neck from the gutter back to the wall, then down it)
        at = gutter + along * max(0.0, min(length, (Vector((x, gutter.y, z)) - gutter).dot(along)))
        sh.tube(at, head, 0.045, 0.045, GUTTER, sides=GUTTER_SIDES)
        sh.tube(head, foot, 0.045, 0.045, GUTTER, sides=GUTTER_SIDES)

    if guard:
        # (the bar lies on its brackets just over the tiles: from the road the brackets are under a pixel, the critics'
        # finding; the bar alone holds the line)
        bar = eave + rise * 0.75 + normal * (0.06 + LAP)
        sh.tube(bar + along * 0.3, bar + along * (length - 0.3), 0.03, 0.03, IRON, sides=4)


def shell(name, seed, width, plinth, floors, pitch, ridge, roof, eaves=1.0, verge=0.9, gable=None, tile=(0.62, 0.48), depth=DEPTH, fine=("front", "left", "right"), works=True, slatted=()):
    """The walls and roof of a house. `floors` is (height, cladding) from the
    ground up; `ridge` is "z" for a gable to the street or "x" for eaves to it. The sides named in `slatted` have
    their boarded storeys slatted (slats)."""
    sh = Shape(name, seed)
    w, D = width, depth
    # (each slab of the file is a run of tiles along the course: the surface maps carry the grain between its joints)
    tile = (tile[0] * TILE_RUN, tile[1])
    levels = [plinth]
    for height, _ in floors:
        levels.append(levels[-1] + height)
    eave = levels[-1]
    tan = math.tan(math.radians(pitch))
    cos, sin = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    frames = {
        "front": Frame((-w / 2, 0, 0), (1, 0, 0), (0, 0, -1)),
        "back": Frame((-w / 2, 0, D), (1, 0, 0), (0, 0, 1)),
        "left": Frame((-w / 2, 0, 0), (0, 0, 1), (-1, 0, 0)),
        "right": Frame((w / 2, 0, 0), (0, 0, 1), (1, 0, 0)),
    }
    lengths = {"front": w, "back": w, "left": D, "right": D}
    gabled = ("front", "back") if ridge == "z" else ("left", "right")
    for side, f in frames.items():
        L = lengths[side]
        coarse = side not in fine
        sh.courses(f, 0, L, -0.6, plinth, STONE, d=0.05, course=0.32, stone=(0.45, 1.1) if not coarse else (2.0, 3.0), tag="stone")
        for k, (height, kind) in enumerate(floors):
            if kind == "boards" and side in slatted:
                slats(sh, f, 0, L, levels[k], levels[k + 1])
            else:
                clad(sh, f, 0, L, levels[k], levels[k + 1], kind, coarse=coarse)
            if k and floors[k - 1][1] != kind and not coarse:
                sh.fbox(f, (-0.04, L + 0.04), (levels[k] - 0.1, levels[k] + 0.08), (0.0, 0.09), TIMBER_DARK, skip=("back",))
        if side in gabled:
            line = lambda s, L=L: eave + (L / 2 - abs(s - L / 2)) * tan
            clad(sh, f, 0, L, eave, None, gable or floors[-1][1], top=line, breaks=(L / 2,), coarse=coarse)
    under = scale(TIMBER, 0.8)
    if ridge == "z":
        top = eave + w / 2 * tan
        run = (w / 2 + eaves) / cos
        length = D + verge + 0.5
        sh.slab((-w / 2 - eaves, eave - eaves * tan, -verge), (0, 0, 1), (cos, sin, 0), length, run, roof, soffit=under, tile=tile, lap=LAP, tag="roof", under_tag="timber")
        sh.slab((w / 2 + eaves, eave - eaves * tan, -verge), (0, 0, 1), (-cos, sin, 0), length, run, roof, soffit=under, tile=tile, lap=LAP, tag="roof", under_tag="timber")
        sh.box((-0.14, top - 0.02, -verge - 0.02), (0.14, top + 0.1, D + 0.52), scale(roof, 0.8), skip=("-y",))
        if WORKS and works:
            for sign in (-1, 1):
                eave_works(sh, (sign * (w / 2 + eaves), eave - eaves * tan, -verge), (0, 0, 1), length, (-sign * cos, sin, 0),
                           [(sign * (w / 2 + 0.07), 0.35), (sign * (w / 2 + 0.07), D - 0.35)], wall=(-sign, 0.0))
        # Bargeboards on the street gable, and the purlins that carry the verge
        for sign in (-1, 1):
            sh.beam((sign * (w / 2 + eaves), eave - eaves * tan - 0.1, -verge - BARGE), (0, top - 0.1, -verge - BARGE), (0.07, 0.3), TIMBER_DARK)
        for x in (-w / 2 + 0.1, -w / 4, 0, w / 4, w / 2 - 0.1):
            y = eave + (w / 2 - abs(x)) * tan - 0.3
            sh.box((x - 0.1, y, -verge + 0.06), (x + 0.1, y + 0.2, 0.0), TIMBER_DARK, skip=("+z",))
    else:
        top = eave + D / 2 * tan
        run = (D / 2 + eaves) / cos
        length = w + 2 * verge
        sh.slab((-w / 2 - verge, eave - eaves * tan, -eaves), (1, 0, 0), (0, sin, cos), length, run, roof, soffit=under, tile=tile, lap=LAP, tag="roof", under_tag="timber")
        sh.slab((-w / 2 - verge, eave - eaves * tan, D + eaves), (1, 0, 0), (0, sin, -cos), length, run, roof, soffit=under, tile=tile, plain=True, lap=LAP, tag="roof", under_tag="timber")
        sh.box((-w / 2 - verge - 0.02, top - 0.02, D / 2 - 0.14), (w / 2 + verge + 0.02, top + 0.1, D / 2 + 0.14), scale(roof, 0.8), skip=("-y",))
        if WORKS and works:
            eave_works(sh, (-w / 2 - verge, eave - eaves * tan, -eaves), (1, 0, 0), length, (0, sin, cos), [(-w / 2 + 0.35, -0.07), (w / 2 - 0.35, -0.07)], wall=(0.0, 1.0))
            eave_works(sh, (-w / 2 - verge, eave - eaves * tan, D + eaves), (1, 0, 0), length, (0, sin, -cos), [(-w / 2 + 0.35, D + 0.07), (w / 2 - 0.35, D + 0.07)], guard=False, wall=(0.0, -1.0))
        for sign in (-1, 1):
            x = sign * (w / 2 + verge + BARGE)
            sh.beam((x, eave - eaves * tan - 0.1, -eaves), (x, top - 0.1, D / 2), (0.07, 0.3), TIMBER_DARK)
            sh.beam((x, eave - eaves * tan - 0.1, D + eaves), (x, top - 0.1, D / 2), (0.07, 0.3), TIMBER_DARK)
        # Rafter feet under the street eave
        count = round(w / 1.1)
        for n in range(count + 1):
            x = -w / 2 + 0.1 + (w - 0.2) * n / count
            sh.beam((x, eave - 0.2, 0.0), (x, eave - eaves * tan - 0.2, -eaves + 0.08), (0.1, 0.16), TIMBER_DARK)
    sh.anchor("left", (-w / 2, 0, 0))
    sh.anchor("right", (w / 2, 0, 0))
    # The plinth's corners: the walls the game seats on the land and lays the footing under (Scenery.wallsOf)
    sh.anchor("walls_min", (-w / 2, -0.6, 0))
    sh.anchor("walls_max", (w / 2, plinth, D))
    return sh, frames, levels, top


def plain_window(sh, f, s, y, w=0.9, h=1.2, shutters=False):
    """A back window: one pane, the frame's four faces, a sill and a shutter each side, each one face. About 16
    triangles where a street window is about 70: a house's back takes a dozen of them, and the window's houses share
    the scenery's triangle cap with the trees (js/world/scenery.js)."""
    index = sh.windows
    sh.windows += 1
    a, b = s - w / 2, s + w / 2
    corners = [(a, y), (b, y), (b, y + h), (a, y + h)]
    glow = lambda ss, yy: 1.0 - 0.3 * abs(ss - s) / (w / 2) - 0.14 * (yy - y) / h
    sh.face([f.p(ss, yy, PANE) for ss, yy in corners], [(index / 255, glow(ss, yy), 0.0) for ss, yy in corners], f.out, "glass")
    t = 0.09
    # The surround stands REVEAL out from the wall and its inner faces are the reveal, so the glass sits back in a
    # depth of its own and the frame throws a shadow on it
    # (the head and the sill meet the jambs end to end, and the sill's own stone lies under the frame's foot)
    hidden = {0: ("left",) if shutters else (), 1: ("right",) if shutters else (), 2: ("left", "right"), 3: ("left", "right", "bottom")}
    for k, box in enumerate((((a - t, a), (y - t, y + h + t)), ((b, b + t), (y - t, y + h + t)), ((a, b), (y + h, y + h + t)), ((a, b), (y - t, y)))):
        sh.fbox(f, box[0], box[1], (0.0, max(0.08, REVEAL)), CREAM, skip=("back",) + hidden[k])
    sh.fbox(f, (a - 0.12, b + 0.12), (y - t - 0.08, y - t), (0.0, max(0.16, REVEAL + 0.06)), STONE_LIGHT, skip=("back", "left", "right", "bottom"))
    if shutters:
        panel = w / 2 + 0.03
        for p0, p1 in ((a - t - panel, a - t), (b + t, b + t + panel)):
            sh.face([f.p(p0, y - 0.03, PANE), f.p(p1, y - 0.03, PANE), f.p(p1, y + h + 0.03, PANE), f.p(p0, y + h + 0.03, PANE)], sh.jitter(getattr(sh, "paint", PAINT), 0.07), f.out, "shutter")


def lived_in(sh, frames, levels, w, ground=True, upper=True):
    """Windows on the back of every storey and on the flanks' ground floor, where the street front alone had them.

    The upper storeys' windows have shutters, the ground floor's none, as on the backs of the valley's houses; each is
    a plain window (plain_window), so the house costs a few per cent more and not a tenth."""
    back = frames["back"]
    count = max(2, round(w / 4.0))
    for k in range(len(levels) - 1):
        if (k == 0 and not ground) or (k > 0 and not upper):
            continue
        for n in range(count):
            s = w * (n + 0.5) / count
            plain_window(sh, back, s, levels[k] + (0.95 if k == 0 else 0.9), shutters=k > 0)
    for side in ("left", "right"):
        if ground:
            plain_window(sh, frames[side], DEPTH * 0.62, levels[0] + 0.95)
        # (a house of three storeys or more: its flank's first floor too, the floors over it have theirs)
        if len(levels) > 3:
            plain_window(sh, frames[side], DEPTH * 0.38, levels[1] + 0.9, shutters=True)


def corner_logs(sh, w, y0, y1):
    """The crossed log ends at the street corners of a log-built storey."""
    f = Frame((-w / 2, 0, 0), (1, 0, 0), (0, 0, -1))
    count = round((y1 - y0) / 0.29)
    for row in range(0, count, 2):
        a = y0 + (y1 - y0) * row / count
        b = y0 + (y1 - y0) * (row + 1) / count
        for s0, s1 in ((-0.2, 0.06), (w - 0.06, w + 0.2)):
            sh.fbox(f, (s0, s1), (a + 0.02, b - 0.02), (-0.2, 0.2), TIMBER_DARK, skip=("back",), vary=0.1)


def chalet():
    """Three storeys under a low wide gable: plastered ground floor, two log floors with balconies."""
    w = 13.0
    sh, frames, levels, top = shell("house_chalet", SEED + 1, w, 0.5, [(2.9, "plaster"), (2.6, "logs"), (2.6, "logs")], 21, "z", SLATE, eaves=1.3, verge=1.25, gable="boards", tile=(0.8, 0.58))
    sh.paint = GREEN
    f = frames["front"]
    door(sh, f, 2.6, y=0.14)
    for s in (5.6, 8.0, 10.6):
        window(sh, f, s, levels[0] + 0.85, shutters=True)
    corner_logs(sh, w, levels[1], levels[3])
    balcony(sh, f, 0.5, w - 0.5, levels[1] + 0.1, (0.7, 4.4, 6.8, 9.3, 12.3), posts=levels[2])
    for s in (2.2, 4.9, 8.1, 10.8):
        window(sh, f, s, levels[1] + 1.05, w=0.95, h=1.25)
    balcony(sh, f, 2.4, w - 2.4, levels[2] + 0.1, (3.55, 6.5, 9.45), depth=0.9)
    for s in (4.0, 6.5, 9.0):
        window(sh, f, s, levels[2] + 1.05, w=0.9, h=1.2)
    window(sh, f, w / 2, levels[3] + 0.5, w=0.8, h=0.9, shutters=False)
    for side in ("left", "right"):
        for s in (2.0, 5.2):
            window(sh, frames[side], s, levels[2] + 1.05, w=0.9, h=1.2)
    lived_in(sh, frames, levels, w)
    chimney(sh, -2.6, 5.8, levels[3], top + 0.55)
    return sh


def farmhouse():
    """Two plastered storeys with their eaves to the street, and a gabled bay over the door."""
    w = 14.5
    sh, frames, levels, top = shell("house_farm", SEED + 2, w, 0.6, [(3.0, "plaster"), (2.9, "plaster")], 37, "x", SLATE, eaves=0.85, verge=0.7, gable="boards")
    f = frames["front"]
    eave = levels[2]
    # The bay: the wall carried up past the eave under a small roof of its own
    half, pitch = 2.3, math.radians(40)
    c = w / 2
    peak = eave + 1.1 + half * math.tan(pitch)
    bay = Frame((-w / 2, 0, -0.02), (1, 0, 0), (0, 0, -1))
    sh.region(bay, c - half, c + half, eave - 0.2, lambda s: eave + 1.1 + (half - abs(s - c)) * math.tan(pitch), plaster(sh), tag="wall", cell=1.2, breaks=(c,), bottom=lambda s: eave - 0.2)
    for sign in (-1, 1):
        x = sign * half
        sh.region(Frame((x, 0, -0.02), (0, 0, 1), (sign, 0, 0)), 0, 3.4, eave - 0.6, lambda s: eave + 1.1, plaster(sh), tag="wall", cell=2, bottom=lambda s: eave - 0.6)
        over = 0.45
        run = (half + over) / math.cos(pitch)
        sh.slab((sign * (half + over), eave + 1.1 - over * math.tan(pitch), -0.55), (0, 0, 1), (-sign * math.cos(pitch), math.sin(pitch), 0), 4.6, run, SLATE, soffit=scale(TIMBER, 0.8), thick=0.12)
        sh.beam((sign * (half + over), eave + 1.1 - over * math.tan(pitch) - 0.08, -0.58), (0, peak - 0.08, -0.58), (0.06, 0.24), TIMBER_DARK)
    window(sh, f, c, eave + 0.2, w=1.0, h=1.3, shutters=True)
    door(sh, f, c, w=1.25, h=2.2, y=0.16)
    for s in (1.7, 4.4, 10.1, 12.8):
        window(sh, f, s, levels[0] + 1.0, box=s in (4.4, 10.1))
        window(sh, f, s, levels[1] + 0.95, box=s in (1.7, 12.8))
    window(sh, f, c, levels[1] + 0.95, box=True)
    for side in ("left", "right"):
        window(sh, frames[side], DEPTH / 2, levels[2] + 0.9, w=0.85, h=1.1)
        for s in (2.2, 6.6):
            window(sh, frames[side], s, levels[1] + 0.95)
    lived_in(sh, frames, levels, w)
    chimney(sh, -4.4, DEPTH / 2 + 0.9, levels[2] + 1.6, top + 0.7)
    chimney(sh, 4.9, DEPTH / 2 - 1.0, levels[2] + 1.6, top + 0.6, w=0.6)
    return sh


def inn():
    """The tall house of the street: three plastered storeys, dressed corners, a wide door and a sign."""
    w = 13.5
    sh, frames, levels, top = shell("house_inn", SEED + 3, w, 0.7, [(3.2, "plaster"), (2.8, "plaster"), (2.7, "plaster")], 31, "z", TILE, eaves=0.9, verge=0.8, gable="boards", tile=(0.6, 0.5))
    f = frames["front"]
    # Dressed stones up both street corners, long and short by turns
    count = round((levels[3] - 0.7) / 0.42)
    for row in range(count):
        a = 0.7 + (levels[3] - 0.7) * row / count
        b = 0.7 + (levels[3] - 0.7) * (row + 1) / count
        reach = 0.75 if row % 2 else 0.45
        sh.fbox(f, (-0.03, reach), (a + 0.015, b - 0.015), (0.0, 0.05), STONE_LIGHT, skip=("back",), vary=0.07)
        sh.fbox(f, (w - reach, w + 0.03), (a + 0.015, b - 0.015), (0.0, 0.05), STONE_LIGHT, skip=("back",), vary=0.07)
    door(sh, f, w / 2, w=1.7, h=2.5, y=0.16, boards=7)
    lantern(sh, f, w / 2 - 1.5, 2.35)
    for s in (2.3, 4.5, 9.0, 11.2):
        window(sh, f, s, levels[0] + 1.05, w=1.05, h=1.5)
    for k in (1, 2):
        for s in (2.3, 4.5, 6.75, 9.0, 11.2):
            window(sh, f, s, levels[k] + 0.9, w=1.0, h=1.4, box=(k == 1 and s in (4.5, 9.0)))
    for s in (5.4, 8.1):
        window(sh, f, s, levels[3] + 0.6, w=0.8, h=1.0, shutters=False)
    sh.fbox(f, (-0.03, w + 0.03), (levels[1] - 0.12, levels[1] + 0.08), (0.0, 0.08), STONE_LIGHT, skip=("back",))
    # (no sign: no building carries a board, a name or a mark; a lantern at the corner instead)
    lantern(sh, f, 1.0, levels[1] + 0.9)
    for side in ("left", "right"):
        for s in (2.2, 5.4):
            window(sh, frames[side], s, levels[2] + 0.9, w=1.0, h=1.4)
    lived_in(sh, frames, levels, w)
    chimney(sh, 3.4, 6.2, levels[3] + 0.6, top + 0.5)
    chimney(sh, -3.6, 3.0, levels[3] + 0.5, top + 0.4, w=0.6)
    return sh


def barn():
    """A barn made a house: stone below, boards above, a wagon door, a hay door under the eave and a woodpile."""
    w = 15.0
    sh, frames, levels, top = shell("house_barn", SEED + 4, w, 0.4, [(3.2, "stone"), (3.3, "boards")], 29, "x", SHINGLE, eaves=1.35, verge=0.9, gable="boards", tile=(0.55, 0.46))
    sh.paint = GREEN
    f = frames["front"]
    barn_door(sh, f, 4.0, y=0.05)
    lantern(sh, f, 6.1, 2.3)
    door(sh, f, 10.6, w=1.05, h=2.05, y=0.14, lit=False, surround=STONE)
    for s in (8.4, 12.8):
        window(sh, f, s, levels[0] + 1.3, w=0.85, h=1.0, shutters=False)
    # The hay door, and the beam its hoist hung from
    a, b = 3.2, 4.8
    for n in range(6):
        q0, q1 = a + (b - a) * n / 6, a + (b - a) * (n + 1) / 6
        sh.face([f.p(q0, levels[1] + 0.5, LEAF), f.p(q1, levels[1] + 0.5, LEAF), f.p(q1, levels[1] + 2.3, LEAF), f.p(q0, levels[1] + 2.3, LEAF)], sh.jitter(TIMBER_OLD, 0.15), f.out)
    sh.fbox(f, (a - 0.12, b + 0.12), (levels[1] + 2.3, levels[1] + 2.44), (0.03, 0.13), TIMBER_DARK, skip=("back",))
    sh.fbox(f, (a - 0.12, b + 0.12), (levels[1] + 0.38, levels[1] + 0.5), (0.03, 0.13), TIMBER_DARK, skip=("back",))
    sh.fbox(f, (3.9, 4.1), (levels[2] - 0.42, levels[2] - 0.22), (0.0, 1.15), TIMBER_DARK, skip=("back",))
    for s in (7.6, 10.2, 12.8):
        window(sh, f, s, levels[1] + 1.0, w=0.9, h=1.15, box=s == 10.2)
    # Firewood stacked against the wall: every log end its own face
    s0, s1, rows = 6.9, 9.6, 5
    for row in range(rows):
        s = s0 + (0.11 if row % 2 else 0.0)
        while s < s1 - 0.1:
            e = min(s1, s + sh.rng.uniform(0.18, 0.27))
            sh.fbox(f, (s + 0.01, e - 0.01), (0.02 + row * 0.22, 0.02 + row * 0.22 + 0.2), (0.05, 0.42 + sh.rng.uniform(0, 0.08)),
                    sh.jitter(hexc(0xB08A58), 0.2, 0.05), skip=("back", "left", "right", "bottom") if row < rows - 1 else ("back", "left", "right", "bottom"))
            s = e
    sh.fbox(f, (s0 - 0.02, s0 + 0.01), (0.0, rows * 0.22), (0.05, 0.42), TIMBER_OLD, skip=("back", "right", "bottom"))
    sh.fbox(f, (s1 - 0.01, s1 + 0.02), (0.0, rows * 0.22), (0.05, 0.42), TIMBER_OLD, skip=("back", "left", "bottom"))
    for side in ("left", "right"):
        window(sh, frames[side], DEPTH / 2, levels[2] + 0.5, w=0.8, h=1.0, shutters=False)
        window(sh, frames[side], 2.4, levels[1] + 1.0, w=0.9, h=1.15)
    # (a barn's stone byre has slits, not windows: only its boarded loft takes windows at the back)
    lived_in(sh, frames, levels, w, ground=False)
    chimney(sh, 3.0, DEPTH / 2 + 1.2, levels[2] + 1.2, top + 0.6)
    return sh


def cottage():
    """A narrow house under a steep roof: plaster, a boarded upper floor with a balcony, two windows in the gable."""
    w = 11.0
    sh, frames, levels, top = shell("house_cottage", SEED + 5, w, 0.55, [(2.9, "plaster"), (2.7, "boards")], 40, "z", SHINGLE, eaves=0.8, verge=1.0, gable="boards", tile=(0.55, 0.46))
    f = frames["front"]
    door(sh, f, 8.3, y=0.15)
    for s in (2.0, 4.6):
        window(sh, f, s, levels[0] + 0.85, box=True)
    balcony(sh, f, 0.6, w - 0.6, levels[1] + 0.1, (0.75, 3.3, 6.3, 10.25), depth=0.95)
    for s in (2.4, 5.5, 8.6):
        window(sh, f, s, levels[1] + 1.0, w=0.95, h=1.3)
    for s in (4.0, 7.0):
        window(sh, f, s, levels[2] + 0.75, w=0.9, h=1.2, box=True)
    window(sh, f, w / 2, levels[2] + 3.2, w=0.7, h=0.8, shutters=False)
    for side in ("left", "right"):
        window(sh, frames[side], 2.4, levels[1] + 1.0, w=0.95, h=1.3)
    lived_in(sh, frames, levels, w)
    chimney(sh, 2.4, 5.0, levels[2] + 1.6, top + 0.5)
    return sh


def slats(sh, f, s0, s1, y0, y1, gap=0.035, d=0.03):
    """A boarded wall with dark gaps between its boards, as a hay store is built to let the air through. It is the wall's
    own cladding (shell's `slatted`): laid over boards it would lie in their plane."""
    count = max(1, round((s1 - s0) / 0.24))
    for n in range(count):
        a = s0 + (s1 - s0) * n / count
        b = s0 + (s1 - s0) * (n + 1) / count
        sh.face([f.p(a, y0, d), f.p(b - gap, y0, d), f.p(b - gap, y1, d), f.p(a, y1, d)], sh.jitter(TIMBER, 0.16, 0.05), f.out, "timber")
        sh.face([f.p(b - gap, y0, d - 0.03), f.p(b, y0, d - 0.03), f.p(b, y1, d - 0.03), f.p(b - gap, y1, d - 0.03)], scale(TIMBER_DARK, 0.35), f.out)


def shed_hay():
    """A hay store for a small mapped building: a rubble byre below, slatted boards above, a stone-slab roof."""
    w, D = 5.6, 4.4
    sh, frames, levels, top = shell("shed_hay", SEED + 6, w, 0.3, [(2.0, "stone"), (1.7, "boards")], 30, "x", SLAB_GREY, eaves=0.55, verge=0.45, gable="boards", tile=(0.9, 0.7), depth=D, fine=(), works=False, slatted=("front", "left"))
    f = frames["front"]
    door(sh, f, 1.3, w=0.95, h=1.75, y=0.08, lit=False, surround=STONE, step=False, boards=4)
    sh.fbox(f, (2.8, 4.3), (levels[1] + 0.25, levels[1] + 1.45), (0.03, LEAF), scale(TIMBER_DARK, 0.4), skip=("back",))
    # A slit in the byre's flank, a wall's thickness deep
    for side in ("left", "right"):
        sh.fbox(frames[side], (D / 2 - 0.08, D / 2 + 0.08), (0.9, 1.5), (-0.02, 0.06), scale(TIMBER_DARK, 0.3), skip=("back",))
    return sh


def shed_store():
    """A timber store or garage: boards on a stone plinth, a wide double door, a shingled roof, a window each flank."""
    w, D = 6.0, 5.0
    sh, frames, levels, top = shell("shed_store", SEED + 7, w, 0.35, [(2.5, "boards")], 26, "z", SHINGLE_OLD, eaves=0.6, verge=0.5, gable="boards", tile=(0.8, 0.6), depth=D, fine=(), works=False)
    f = frames["front"]
    barn_door(sh, f, w / 2, w=2.6, h=2.1, y=0.06)
    plain_window(sh, frames["left"], D / 2, levels[0] + 1.0, w=0.7, h=0.8)
    plain_window(sh, frames["right"], D / 2, levels[0] + 1.0, w=0.7, h=0.8)
    return sh


def main():
    common.reset(SEED)
    shapes = [chalet(), farmhouse(), inn(), barn(), cottage(), shed_hay(), shed_store()]
    for shape in shapes:
        if shape.windows > 255:
            raise SystemExit(f"{shape.name}: {shape.windows} windows do not fit a byte")
    # (TWISTY_HOUSES_OUT writes a variant elsewhere, for a round's comparison: the model-build skill)
    finish(os.environ.get("TWISTY_HOUSES_OUT") or os.path.join(common.ASSETS, "village", "houses.glb"), shapes, SEED, BUDGET)


# Blender runs a --python script as __main__; the landmark scripts import the house kit from here
if __name__ == "__main__":
    main()
