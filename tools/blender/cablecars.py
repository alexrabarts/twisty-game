# The moving parts of the cable cars (js/world/cablecars.js), each a node of assets/cablecars/cablecars.glb that the
# game copies into its one cable-car mesh, once for each cabin, and moves along the rope in the vertex shader:
#   cabin_gondola  a gondola cabin for eight: a rounded body with a glass band all round, corner posts, a door seam on
#                  each side, a roof cap; its hanger up to the grip with its two running wheels on the rope
#   cabin_tram     an aerial tram's cabin: a long rounded body mostly glass, a roof of gear boxes, a hanger frame up to
#                  the carriage that runs on the track rope (eight wheels in two bogies)
#   chair          a four-seat chairlift chair: the grip, the hanger bent back over the seat, a padded seat and back,
#                  armrests, the safety bar lowered and its footrest
#   tbar           a drag lift's hanger at rest: the spring box under the rope and the bar hooked up beside it
#   carrier        a goods ropeway's carrier: a hanger and an open steel tub
# No name, no logo, no maker's text, no number on any part. The colours are neutral: the paint by a hash of the line
# is the game's (the `paint` faces take it: WorldCableCars.COLOURS), steel, glass and the seats are the file's.
#
# Shapes are in the game's axes (x across the rope, y up, z along it, metres), the origin at the grip on the rope; a
# cabin hangs below. Vertex colours with ambient occlusion baked in, as the marmot's (tools/blender/marmot.py).
#   blender --background --factory-startup --python tools/blender/cablecars.py
# Set TWISTY_PREVIEW=<directory> for a render of each. TWISTY_CABLECARS_OUT=<file.glb> writes a variant for a round.
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import common  # noqa: E402
from bike_kit import B, render  # noqa: E402
from tree_kit import linear, srgb  # noqa: E402

OUT = os.environ.get("TWISTY_CABLECARS_OUT") or os.path.join(common.ASSETS, "cablecars", "cablecars.glb")
# Each node's budget in triangles: a window may hold a hundred gondola cabins and as many chairs
BUDGET = {"cabin_gondola": 320, "cabin_tram": 900, "chair": 240, "tbar": 90, "carrier": 140}
# The hang, the rope to a cabin's floor, as the game's (WorldCableCars.KINDS, tools/world/cablecars.mjs KINDS)
HANG = {"cabin_gondola": 4.4, "cabin_tram": 8.5, "chair": 2.9, "tbar": 2.2, "carrier": 2.4}

# sRGB. PAINT marks the faces the game paints (its colour is a stand-in: the game takes the line's own)
PAINT = srgb(0xA6261F)
STEEL = srgb(0x8F918F)
STEEL_DARK = srgb(0x4E5050)
RUBBER = srgb(0x1E1E20)
GLASS = srgb(0x7B8C98)
GLASS_EDGE = srgb(0x404B54)
SEAT = srgb(0x2B3038)
FLOOR = srgb(0x3A3B3C)
ROOF = srgb(0xB8BBBA)
TIMBER = srgb(0x5E4632)


class Shape:
    """One node: triangles with an sRGB colour per point."""

    def __init__(self, name):
        self.name = name
        self.verts = []
        self.faces = []
        self.colours = []

    def poly(self, points, colour):
        """A convex polygon (fanned), its points in order round its outward normal."""
        base = len(self.verts)
        self.verts += [Vector(p) for p in points]
        self.colours += [colour] * len(points)
        for k in range(1, len(points) - 1):
            self.faces.append((base, base + k, base + k + 1))

    def quad(self, a, b, c, d, colour):
        self.poly([a, b, c, d], colour)

    def rings(self, rings, colours, cap_low=None, cap_high=None):
        """Bands between rings of the same count (each ring round +y, clockwise seen from above, so that the bands face out); colours[i][k]
        is band i's face k's colour; caps at the ends with their colours."""
        n = len(rings[0])
        for i in range(len(rings) - 1):
            low, high = rings[i], rings[i + 1]
            for k in range(n):
                c = colours[i][k] if isinstance(colours[i][0], (list, tuple)) else colours[i]
                self.quad(low[k], high[k], high[(k + 1) % n], low[(k + 1) % n], c)
        if cap_low is not None:
            self.poly(rings[0], cap_low)
        if cap_high is not None:
            self.poly(list(reversed(rings[-1])), cap_high)

    def box(self, x0, x1, y0, y1, z0, z1, colour, bevel=0.0):
        """An axis box; with `bevel` its four upright edges are cut at 45 degrees."""
        b = min(bevel, (x1 - x0) / 3, (z1 - z0) / 3)
        plan = rounded(x0, x1, z0, z1, b, 1) if b > 0 else [(x1, z0), (x1, z1), (x0, z1), (x0, z0)]
        self.rings([[(x, y0, z) for x, z in plan], [(x, y1, z) for x, z in plan]], [colour], cap_low=colour, cap_high=colour)

    def tube(self, a, b, r, colour, sides=4):
        """A thin member from a to b."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        up = Vector((1, 0, 0)) if abs(d.y) > 0.9 else Vector((0, 1, 0))
        u = d.cross(up).normalized()
        v = d.cross(u)
        ring = lambda o: [o + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)]
        A, Bq = ring(a), ring(b)
        for k in range(sides):
            self.quad(A[k], A[(k + 1) % sides], Bq[(k + 1) % sides], Bq[k], colour)

    def wheel(self, centre, r, width, colour, sides=10):
        """A wheel on the rope, its axle across (x)."""
        cx, cy, cz = centre
        rim = lambda x: [(x, cy + r * math.cos(2 * math.pi * k / sides), cz + r * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
        A, Bq = rim(cx - width / 2), rim(cx + width / 2)
        for k in range(sides):
            self.quad(A[k], A[(k + 1) % sides], Bq[(k + 1) % sides], Bq[k], colour)
        self.poly(list(reversed(A)), colour)
        self.poly(Bq, colour)

    def triangles(self):
        return len(self.faces)


def rounded(x0, x1, z0, z1, r, steps):
    """A rectangle's plan with each corner rounded by `steps` cuts of radius r, counter-clockwise from above (+y)."""
    out = []
    corners = [(x1 - r, z0 + r, -90), (x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180)]
    for cx, cz, start in corners:
        for s in range(steps + 1):
            a = math.radians(start + 90 * s / steps)
            out.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return out


def grip(sh, length, wheel_r, sides=6):
    """The grip on the rope: a jaw block under it and a running wheel either end on top of the rope."""
    sh.box(-0.12, 0.12, -0.42, -0.04, -length / 2, length / 2, STEEL_DARK)
    for z in (-length / 2 + wheel_r, length / 2 - wheel_r):
        sh.wheel((0, wheel_r * 0.3, z), wheel_r, 0.08, RUBBER, sides=sides)
    sh.box(-0.05, 0.05, -0.1, 0.12, -length / 2 + wheel_r, length / 2 - wheel_r, STEEL_DARK)


def gondola():
    """A gondola cabin for eight: small and round, glass from the sill to the roof between thin posts, one door on its
    platform side, a domed roof, and a hanger arm that rises from the roof's middle, bends out over the cabin and back
    to the grip on the rope."""
    sh = Shape("cabin_gondola")
    h = HANG["cabin_gondola"]
    floor = -h
    W, L, r = 1.75, 1.8, 0.62
    plan = rounded(-W / 2, W / 2, -L / 2, L / 2, r, 2)
    n = len(plan)
    ring = lambda y, s=1.0: [(x * s, y, z * s) for x, z in plan]
    sill, head = floor + 0.62, floor + 1.88
    # (the posts: four at the corners' middles, the rest glass; the door's two edges on the +x side)
    post = [k % 3 == 1 for k in range(n)]
    glass = [STEEL_DARK if post[k] else GLASS for k in range(n)]
    sh.rings([ring(floor, 0.78), ring(floor + 0.14, 0.95), ring(sill), ring(sill + 0.04), ring(head), ring(head + 0.12, 0.95), ring(head + 0.3, 0.72), ring(head + 0.38, 0.4)],
             [FLOOR, PAINT, STEEL, glass, PAINT, ROOF, ROOF], cap_low=FLOOR, cap_high=ROOF)
    x = W / 2 + 0.004
    for z in (-0.36, 0.36):
        sh.quad((x, floor + 0.16, z - 0.015), (x, floor + 0.16, z + 0.015), (x, head, z + 0.015), (x, head, z - 0.015), STEEL_DARK)
    # (the hanger: up from the roof's middle, out over the cabin's back, and over to the grip above the middle)
    top = head + 0.38
    sh.tube((0, top - 0.05, 0), (0, top + 0.35, -0.15), 0.055, STEEL, sides=6)
    sh.tube((0, top + 0.35, -0.15), (0, -1.6, -0.45), 0.055, STEEL, sides=6)
    sh.tube((0, -1.6, -0.45), (0, -0.85, -0.35), 0.055, STEEL, sides=6)
    sh.tube((0, -0.85, -0.35), (0, -0.4, 0), 0.055, STEEL, sides=6)
    grip(sh, 0.75, 0.11)
    return sh


def tram():
    sh = Shape("cabin_tram")
    h = HANG["cabin_tram"]
    floor, sill, head, top = -h, -h + 0.9, -h + 2.35, -h + 2.75
    W, L, r = 3.0, 7.4, 0.7
    plan = rounded(-W / 2, W / 2, -L / 2, L / 2, r, 3)
    n = len(plan)
    ring = lambda y, s=1.0, t=1.0: [(x * s, y, z * t) for x, z in plan]
    post = [(k % 4) in (0, 3) for k in range(n)]
    glass = [STEEL_DARK if post[k] else GLASS for k in range(n)]
    sh.rings([ring(floor, 0.9, 0.96), ring(floor + 0.15, 0.98, 0.99), ring(sill), ring(sill + 0.05), ring(head), ring(top, 0.93, 0.97)],
             [FLOOR, PAINT, GLASS_EDGE, glass, PAINT], cap_low=FLOOR, cap_high=ROOF)
    # (a door seam each side, in the middle)
    for side in (-1, 1):
        x = side * (W / 2 + 0.005)
        for z in (-0.6, 0.6):
            sh.quad((x, floor + 0.15, z - 0.02 * side), (x, floor + 0.15, z + 0.02 * side), (x, head, z + 0.02 * side), (x, head, z - 0.02 * side), STEEL_DARK)
    # (the roof's gear: a long box down the middle and two small ones)
    sh.box(-0.7, 0.7, top - 0.02, top + 0.45, -2.2, 2.2, ROOF, bevel=0.15)
    sh.box(-1.1, -0.5, top - 0.02, top + 0.25, 2.5, 3.2, STEEL, bevel=0.05)
    sh.box(0.5, 1.1, top - 0.02, top + 0.25, -3.2, -2.5, STEEL, bevel=0.05)
    # (a railing round the roof's walkway)
    for x in (-0.95, 0.95):
        sh.tube((x, top + 0.75, -2.4), (x, top + 0.75, 2.4), 0.025, STEEL)
        for z in (-2.4, 0.0, 2.4):
            sh.tube((x, top, z), (x, top + 0.75, z), 0.025, STEEL)
    # (the hanger: one arm, a yoke on the roof splitting to two feet, up to the carriage's middle)
    sh.box(-0.75, 0.75, top + 0.35, top + 0.6, -0.35, 0.35, STEEL_DARK)
    sh.tube((0, top + 0.6, 0), (0, -1.25, 0), 0.16, STEEL, sides=6)
    for z in (-1.2, 1.2):
        sh.tube((0, top + 0.5, 0), (0, top + 0.42, z), 0.09, STEEL, sides=6)
    sh.box(-0.3, 0.3, -1.35, -1.1, -0.5, 0.5, STEEL_DARK)
    # (the carriage: a long frame of side plates in steel, two bogies, each with four wheels whose tops run on the
    # track rope and hubs that show from the side; the haul rope's clamp under its middle)
    sh.box(-0.2, 0.2, -1.1, -0.75, -2.6, 2.6, STEEL, bevel=0.05)
    for zc in (-1.8, 1.8):
        sh.box(-0.26, -0.18, -0.75, 0.3, zc - 0.85, zc + 0.85, STEEL)
        sh.box(0.18, 0.26, -0.75, 0.3, zc - 0.85, zc + 0.85, STEEL)
        sh.box(-0.18, 0.18, -0.75, -0.5, zc - 0.2, zc + 0.2, STEEL_DARK)
        for z in (-0.5, -0.17, 0.17, 0.5):
            sh.wheel((0, 0.17, zc + z), 0.16, 0.1, RUBBER, sides=8)
            sh.wheel((0, 0.17, zc + z), 0.07, 0.56, STEEL_DARK, sides=6)
    sh.box(-0.12, 0.12, -0.75, -0.4, -0.4, 0.4, STEEL_DARK)
    return sh


def chair():
    sh = Shape("chair")
    h = HANG["chair"]
    seat = -h + 0.48
    W = 2.4
    back = -0.42
    grip(sh, 0.7, 0.1, sides=5)
    # (the hanger: down from the grip, bent back over the seat's back)
    sh.tube((0, -0.38, 0), (0, -1.05, 0), 0.06, STEEL)
    sh.tube((0, -1.05, 0), (0, -1.5, back - 0.12), 0.06, STEEL)
    sh.tube((0, -1.5, back - 0.12), (0, seat + 0.7, back - 0.05), 0.06, STEEL)
    sh.tube((-W / 2, seat + 0.7, back - 0.05), (W / 2, seat + 0.7, back - 0.05), 0.045, STEEL)
    # (the padded seat and back on their steel frames)
    sh.box(-W / 2, W / 2, seat, seat + 0.11, -0.02, 0.48, SEAT, bevel=0.05)
    sh.box(-W / 2, W / 2, seat + 0.13, seat + 0.66, back - 0.03, back + 0.07, SEAT)
    sh.box(-W / 2, W / 2, seat - 0.06, seat, -0.04, 0.5, STEEL_DARK)
    # (the armrests, the safety bar lowered, its footrest)
    for side in (-1, 1):
        x = side * (W / 2 + 0.02)
        sh.tube((x, seat, back), (x, seat + 0.32, back), 0.03, STEEL)
        sh.tube((x, seat + 0.32, back), (x, seat + 0.32, 0.4), 0.03, STEEL)
        sh.tube((x, seat + 0.7, back - 0.05), (x, seat + 0.62, 0.62), 0.035, STEEL)
    sh.tube((-W / 2, seat + 0.62, 0.62), (W / 2, seat + 0.62, 0.62), 0.035, STEEL)
    for x in (-W / 4, W / 4):
        sh.tube((x, seat + 0.62, 0.62), (x, seat - 0.32, 0.66), 0.025, STEEL)
    sh.box(-W / 2 + 0.15, W / 2 - 0.15, seat - 0.38, seat - 0.32, 0.56, 0.8, STEEL_DARK)
    return sh


def tbar():
    sh = Shape("tbar")
    h = HANG["tbar"]
    sh.box(-0.08, 0.08, -0.25, -0.02, -0.2, 0.2, STEEL_DARK)
    sh.wheel((0, -0.55, 0), 0.16, 0.14, STEEL_DARK, sides=10)
    sh.tube((0, -0.7, 0), (0, -h + 0.2, 0.05), 0.02, STEEL)
    sh.tube((-0.5, -h + 0.25, 0.06), (0.5, -h + 0.25, 0.06), 0.03, TIMBER)
    return sh


def carrier():
    sh = Shape("carrier")
    h = HANG["carrier"]
    grip(sh, 0.6, 0.09)
    sh.tube((0, -0.38, 0), (0, -h + 0.85, 0), 0.05, STEEL)
    sh.tube((0, -h + 0.85, 0), (-0.55, -h + 0.75, 0), 0.035, STEEL)
    sh.tube((0, -h + 0.85, 0), (0.55, -h + 0.75, 0), 0.035, STEEL)
    # (the open tub: a floor and four sides, the inside darker)
    x0, x1, z0, z1, y0, y1 = -0.6, 0.6, -0.85, 0.85, -h, -h + 0.75
    sh.poly([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], STEEL_DARK)
    for a, b in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))):
        sh.quad((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]), STEEL_DARK)
        sh.quad((a[0], y1, a[1]), (b[0], y1, b[1]), (b[0], y0 + 0.05, b[1]), (a[0], y0 + 0.05, a[1]), RUBBER)
    return sh


def finish(scene, shapes):
    material = bpy.data.materials.new("cablecar")
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = 0.6
    shader.inputs["Metallic"].default_value = 0.0
    tint = material.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "colour"
    material.node_tree.links.new(tint.outputs["Color"], shader.inputs["Base Color"])
    world = bpy.data.worlds.new("bake")
    world.light_settings.distance = 0.4
    scene.world = world
    scene.cycles.samples = 64
    scene.render.bake.target = "VERTEX_COLORS"
    objects = []
    for shape in shapes:
        if shape.triangles() > BUDGET[shape.name]:
            raise SystemExit(f"{shape.name}: {shape.triangles()} triangles is over its budget of {BUDGET[shape.name]}")
        mesh = bpy.data.meshes.new(shape.name)
        mesh.from_pydata([B(v) for v in shape.verts], [], shape.faces)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(shape.name, mesh)
        scene.collection.objects.link(obj)
        objects.append(obj)
    for shape, obj in zip(shapes, objects):
        attribute = obj.data.color_attributes.new("colour", "FLOAT_COLOR", "POINT")
        obj.data.color_attributes.active_color = attribute
        obj.data.color_attributes.render_color_index = 0
        for other in objects:
            other.hide_render = other is not obj
        common.select_only([obj])
        bpy.ops.object.bake(type="AO")
        values = [0.0] * (len(obj.data.vertices) * 4)
        attribute.data.foreach_get("color", values)
        for i, colour in enumerate(shape.colours):
            # (paint and glass keep a marker the game reads: their stand-in colours; the occlusion goes into the others only)
            shade = 1.0 if colour is PAINT or colour is GLASS else 0.6 + 0.4 * min(1.0, values[i * 4] * 1.15)
            values[i * 4:i * 4 + 4] = [c * shade for c in linear(colour)] + [1.0]
        attribute.data.foreach_set("color", values)
    for obj in objects:
        obj.hide_render = False
    size = common.export_glb(OUT, objects, colours=True, texcoords=False, normals=False)
    print(f"cablecars.glb: {size} bytes", {s.name: s.triangles() for s in shapes})
    out = os.environ.get("TWISTY_PREVIEW")
    if out:
        for n, obj in enumerate(objects):
            obj.location = B(((n - 2) * 9.0, 0, 0))
        render(scene, os.path.join(out, "cablecars.png"), (0, -3, 30), (0, -4, 0), size=(1600, 600), lens=40)


finish(common.reset(17), [gondola(), tram(), chair(), tbar(), carrier()])
