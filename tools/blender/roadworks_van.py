# The roadworks' works van (js/world/roadworks.js, `van`): a white city panel van parked in the welfare corner of a
# site, into assets/roadworks/van.glb at three levels. A real city van's size: 3.86 m long, 1.64 m across the body,
# 1.79 m to the roof, on a 2.51 m wheelbase; the mirrors folded, as on a parked van, so it stays in the strip the
# layout gives it (Roadworks.PIECES `van`).
#
#   lod0   drawn within Roadworks.MODEL_LOD_M[0] of the bike: the body shell (sloped bonnet, raked screen, the arches
#          with their plastic flares, the sills and bumpers in black plastic), the shut lines of the cab doors, the
#          sliding doors and the rear doors, the handles, the folded mirrors, the lamps, the number-plate blanks, red
#          and yellow chevron panels on the rear doors, a roof rack with a ladder and an amber LED bar; tinted glass in
#          the screen, the cab doors and the rear doors, and inside the cab the dash, the steering wheel, two seats and
#          the partition behind them
#   lod1   the same outline with the small parts left out and a plainer inside
#   lod2   the masses only
#
# Each level is one node `van_lodN` under its group (`lod0`, `lod1`, `lod2`), a primitive for each material. Colours
# are in the vertex colours (each finish's colour times the baked occlusion), so the finishes that share a surface
# (matte plastic, metal, lamp lens) are one material and one draw call: paint, plastic, metal, lens and glass at lod0.
# The game keeps the procedural van's box for the physics, so every level stays inside it (BOX). No maker's name,
# badge, logo or lettering anywhere; the plates are blank.
#
# The body is car_kit's shell over cross-sections (as the traffic van, car_van.py), built nose toward +z and turned
# to the roadworks' nose toward -z on the way out.
#
#   blender --background --factory-startup --python tools/blender/roadworks_van.py
#
# TWISTY_VAN_OUT=<file.glb> writes a candidate build elsewhere; TWISTY_PREVIEW=<dir> renders lod0 from three sides.
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common  # noqa: E402
import roadworks_kit as rk  # noqa: E402
from car_kit import HUB, Body, CarKit  # noqa: E402
from roadworks_kit import blender, game  # noqa: E402

SEED = 4107
OUT = os.environ.get("TWISTY_VAN_OUT") or os.path.join(common.ASSETS, "roadworks", "van.glb")
# The procedural van's box (Roadworks.geometries `van`, nose toward -z), which the physics and the layout read
BOX = {"x": (-0.85, 0.85), "y": (0.01, 2.0), "z": (-1.95, 1.95)}
BUDGET = {"lod0": 11500, "lod1": 3800, "lod2": 1600}
MAX_BYTES = 400_000

# The van's lines, nose toward +z (car_kit.Body): the silhouette, the belt under the windows, the lower edge and the
# half-width in plan, each (z, value) from the tail to the nose
LENGTH = 3.86
TAIL, NOSE = -1.93, 1.93
AXLES = (-1.31, 1.2)
ARCH = 0.405
TRACK = 0.69
ROOF = 1.79
TOP = [(-1.93, 1.71), (-1.918, 1.76), (-1.88, 1.785), (-1.6, ROOF), (0.18, ROOF), (0.34, 1.77), (0.46, 1.7), (1.0, 1.1),
       (1.06, 1.075), (1.5, 1.01), (1.74, 0.96), (1.85, 0.9), (1.905, 0.8), (1.93, 0.66)]
BELT = [(-1.95, 1.08), (0.3, 1.08), (1.0, 1.05), (1.95, 0.97)]
LO = [(-1.93, 0.36), (-1.9, 0.3), (-1.82, 0.27), (1.76, 0.27), (1.88, 0.3), (1.93, 0.36)]
WIDTH = [(-1.93, 0.775), (-1.91, 0.805), (-1.86, 0.82), (1.25, 0.82), (1.55, 0.805), (1.76, 0.77), (1.87, 0.71),
         (1.93, 0.6)]
# The cab door's glass and the screen (z), the partition behind the seats, and where the bumpers wrap the corners
GLASS = (0.1, 0.99)
SCREEN = (0.47, 0.99)
PARTITION = 0.02
BUMPER = (-1.72, 1.66)
# The rear doors' windows (x from the middle, y) and the chevron panels under them
REAR_WINDOW = ((0.075, 0.56), (1.2, 1.58))
CHEVRONS = ((0.075, 0.66), (0.66, 1.1))


def finish(z, row):
    if row < 2:
        return "rw_vent"
    if row == 2 or (row == 3 and not BUMPER[0] < z < BUMPER[1]):
        return "rw_trim"
    if row < 6:
        return "rw_paint"
    if row == 6:
        return "rw_glass" if GLASS[0] < z < GLASS[1] else "rw_paint"
    if row > 7 and SCREEN[0] < z < SCREEN[1]:
        return "rw_glass"
    return "rw_paint"


class Van:
    def __init__(self, k, detail):
        self.k, self.d = k, detail
        self.body = Body(k, TOP, BELT, LO, WIDTH, roof=ROOF, roof_half=0.7, arches=[(a, ARCH) for a in AXLES],
                         also=(GLASS[0], GLASS[1], SCREEN[0], SCREEN[1], PARTITION, -0.95, BUMPER[0], BUMPER[1]))
        if detail:
            self.body.stations = stations(detail)

    def f(self, name):
        return "rw_" + name

    # The shell, its tail cap cut for the rear doors' windows, and its inside: the same faces but the glass, turned
    # in and set 7 mm inside, in the inside's grey
    def shell(self):
        k, body = self.k, self.body
        obj = body.shell(finish, ends="rw_paint")
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        names = [m.name for m in obj.data.materials]
        tail_y = -TAIL
        caps = [f for f in bm.faces if len(f.verts) > 4 and all(abs(v.co.y - tail_y) < 1e-4 for v in f.verts)]
        rim = []
        for cap in caps:
            rim = [e for e in cap.edges]
            bmesh.ops.delete(bm, geom=[cap], context="FACES_ONLY")
        glass_index = self.slot(obj, names, "rw_glass")
        paint_index = names.index("rw_paint")
        holes, fills = [], []
        verts = {}

        def vert(x, y):
            key = (round(x, 5), round(y, 5))
            if key not in verts:
                verts[key] = bm.verts.new(blender((x, y, TAIL)))
            return verts[key]

        def loop(points):
            ring = [vert(x, y) for x, y in points]
            holes.extend(bm.edges.new((ring[i], ring[(i + 1) % len(ring)])) for i in range(len(ring)))
            return ring

        # (lod2 keeps the windows' and the chevrons' shapes in the tail, the windows dark: its inside is the cab's alone)
        pane_index = glass_index if self.d < 2 else self.slot(obj, names, "rw_vent")
        if True:
            (wx0, wx1), (wy0, wy1) = REAR_WINDOW
            for side in (-1, 1):
                quad = loop([(side * x, y) for x, y in ((wx0, wy0), (wx1, wy0), (wx1, wy1), (wx0, wy1))])
                fills.append((quad, pane_index))
                # The chevron panel: a hole in the cap filled with its stripes, each stripe's corners on the panel's
                # edge shared with the cap round it (no crack where they meet)
                strips = chevrons(0.15 if self.d == 0 else 0.3)
                (cx0, cx1), (cy0, cy1) = CHEVRONS
                edge = {(round(x, 5), round(y, 5)) for poly, _ in strips for x, y in poly
                        if abs(x - cx0) < 1e-6 or abs(x - cx1) < 1e-6 or abs(y - cy0) < 1e-6 or abs(y - cy1) < 1e-6}
                edge |= {(cx0, cy0), (cx1, cy0), (cx1, cy1), (cx0, cy1)}
                w, h = cx1 - cx0, cy1 - cy0

                def around(p):
                    x, y = p
                    if abs(y - cy0) < 1e-6:
                        return x - cx0
                    if abs(x - cx1) < 1e-6:
                        return w + y - cy0
                    if abs(y - cy1) < 1e-6:
                        return w + h + cx1 - x
                    return 2 * w + h + cy1 - y
                loop([(side * x, y) for x, y in sorted(edge, key=around)])
                for poly, colour in strips:
                    fills.append(([vert(side * x, y) for x, y in poly], self.slot(obj, names, colour)))
        filled = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=rim + holes, normal=Vector((0, 1, 0)))
        made = [g for g in filled["geom"] if isinstance(g, bmesh.types.BMFace)]
        for face in made:
            face.material_index = paint_index
        # (where the scan fill laid faces inside a hole, they go: the hole's own faces fill it)
        if True:
            panels = [REAR_WINDOW, CHEVRONS]
            inside = []
            for face in made:
                c = game(face.calc_center_median())
                if any(x0 - 1e-4 <= abs(c.x) <= x1 + 1e-4 and y0 - 1e-4 <= c.y <= y1 + 1e-4 for (x0, x1), (y0, y1) in panels):
                    inside.append(face)
            if inside:
                bmesh.ops.delete(bm, geom=inside, context="FACES_ONLY")
        for ring, index in fills:
            face = bm.faces.new(ring)
            face.material_index = index
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
        self.lining(obj)
        return obj

    def slot(self, obj, names, name):
        if name not in names:
            obj.data.materials.append(self.k.material(name))
            names.append(name)
        return names.index(name)

    def lining(self, shell):
        k = self.k
        bm = bmesh.new()
        bm.from_mesh(shell.data)
        names = [m.name for m in shell.data.materials]
        glass = names.index("rw_glass")
        drop = [f for f in bm.faces if f.material_index == glass]
        # (nothing under the floor's height is seen through the glass: the cab and the load bay have floors of their own)
        drop += [f for f in bm.faces if f not in drop and game(f.calc_center_median()).y < 0.45]
        if self.d == 2:
            # (at lod2 the inside is the cab's alone: its glass is the only glass left)
            drop += [f for f in bm.faces if f not in drop and game(f.calc_center_median()).z < PARTITION - 0.05]
        bmesh.ops.delete(bm, geom=drop, context="FACES_ONLY")
        bm.normal_update()
        moves = {v: -v.normal * 0.007 for v in bm.verts}
        for v, d in moves.items():
            v.co += d
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(k.node)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.clear()
        mesh.materials.append(k.material("rw_interior"))
        for p in mesh.polygons:
            p.material_index = 0
        mesh.shade_smooth()
        obj = bpy.data.objects.new(k.node, mesh)
        k.scene.collection.objects.link(obj)
        k.nodes[k.node].append(obj)

    def wheels(self):
        k, d = self.k, self.d
        seg = (18, 12, 12)[d]
        for z in AXLES:
            for side in (1, -1):
                before = len(k.nodes[k.node])
                centre = (TRACK, HUB, z)
                if d == 0:
                    k.road_wheel(centre, radius=0.31, width=0.2, rim=0.2, spokes=8, seg=seg, face="rw_rim", gap=0.035)
                elif d == 1:
                    k.lathe([(0.0, -0.1), (0.2, -0.1), (0.31, -0.08), (0.31, 0.08), (0.2, 0.1), (0.0, 0.1)], centre, "rw_rubber", axis="x", seg=seg)
                else:
                    k.cylinder(0.31, 0.2, centre, "rw_rubber", axis="x", seg=seg)
                    if d == 1:
                        k.cylinder(0.2, 0.03, (TRACK + 0.095, HUB, z), "rw_rim", axis="x", seg=seg)
                made = k.nodes[k.node][before:]
                for obj in made:
                    if side < 0:
                        obj.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
                        obj.data.flip_normals()
                    for i, m in enumerate(obj.data.materials):
                        if m.name in ("rubber", "rim", "vent", "chrome"):
                            obj.data.materials[i] = k.material({"rubber": "rw_rubber", "rim": "rw_rim", "vent": "rw_vent", "chrome": "rw_alu"}[m.name])

    # Shut lines, handles, the rubbing strips, the arch flares, the mirrors
    def sides(self):
        k, body, d = self.k, self.body, self.d
        if d == 2:
            return
        # Cab door front and back, each sliding door's back edge, the rear doors' edge at the corners (lod0 alone: a
        # line a centimetre wide is lost beyond its distance)
        for z, top in (() if d else ((1.0, 6.0), (0.075, 7.0), (-0.95, 7.0), (-1.86, 7.2))):
            body.patch(z - 0.003, z + 0.003, 2.6, top, "rw_gap", lift=-0.003, thick=0.01)
        for side in (-1, 1):
            # Rubbing strip from arch to arch
            k.box((0.018, 0.065, 2.0), body.point(-0.05, 3.6, side, 0.003), "rw_trim", bevel=0.006 if d == 0 else 0)
            if d == 0:
                # Handles: the cab door's and the sliding door's
                for z in (0.22, -0.82):
                    k.box((0.022, 0.032, 0.16), body.point(z, 5.55, side, 0.005), "rw_trim", bevel=0.007)
                # The fuel flap (left side) and a side marker by each front arch
                if side > 0:
                    body.patch(-0.55, -0.42, 4.95, 5.4, "rw_paint", sides=(side,), lift=0.0, thick=0.006)
                body.patch(1.62, 1.68, 4.2, 4.5, "rw_amber", sides=(side,))
            # The arch flares: a plastic lip round each arch
            for axle in (AXLES if d == 0 else ()):
                r = ARCH + 0.025
                pts = []
                n = (10, 6)[d]
                for i in range(n + 1):
                    a = math.pi * i / n
                    z = axle + r * math.cos(a)
                    y = HUB + r * math.sin(a)
                    w = body.ring(z)[4][0] if y > 0.4 else body.ring(z)[3][0]
                    pts.append((side * (w - 0.004), max(y, 0.31), z))
                k.tube(pts, 0.022, "rw_trim", seg=(5, 4)[d], smooth=1)
        self.mirrors()

    def mirrors(self):
        k, body, d = self.k, self.body, self.d
        for side in (-1, 1):
            root = body.point(0.98, 6.05, side)
            x = side * 0.805
            # Folded back along the door glass: a housing 23 cm long, its glass to the body
            if d == 0:
                k.beam(root, Vector((side * 0.8, root.y + 0.02, root.z - 0.03)), (0.05, 0.03), "rw_trim", bevel=0)
                k.loft([(0.95, 1.06, 1.23, 0.012, 2.6, 2.6, 0.5, 1, 1, x), (0.92, 1.04, 1.25, 0.022, 3, 3, 0.5, 1, 1, x + side * 0.012),
                        (0.8, 1.04, 1.25, 0.024, 3, 3, 0.5, 1, 1, x + side * 0.018), (0.74, 1.07, 1.22, 0.016, 2.6, 2.6, 0.5, 1, 1, x + side * 0.016)],
                       "rw_trim", ring=10, steps=2)
            else:
                k.box((0.05, 0.18, 0.22), (x + side * 0.015, 1.14, 0.86), "rw_trim", bevel=0)

    # The nose: the grille and its bar, the lamps, the bumper with its intake and fog lamps, the plate
    def nose(self):
        k, body, d = self.k, self.body, self.d
        b = 0.006 if d == 0 else 0
        # The fascia over the bumper: a lamp unit at each corner, its dark housing wrapping onto the wing, and the
        # grille between them with its bars
        body.patch(1.86, 1.93, 6.1, 7.0, "rw_lamp", sides=(-1, 1))
        for side in (-1, 1):
            body.plate(1, (side * 0.43, 0.6), (0.32, 0.12), "rw_vent", out=0.0)
            if d < 2:
                body.plate(1, (side * 0.47, 0.6), (0.17, 0.085), "rw_lamp", out=0.012)
                body.plate(1, (side * 0.335, 0.6), (0.09, 0.07), "rw_alu", out=0.012)
            if d == 0:
                body.plate(1, (side * 0.43, 0.648), (0.28, 0.014), "rw_lamp", out=0.012)
                body.plate(1, (side * 0.565, 0.58), (0.035, 0.05), "rw_amber", out=0.012)
        body.plate(1, (0, 0.595), (0.5, 0.11), "rw_vent", out=0.0)
        if d < 2:
            for y in ((0.56, 0.595, 0.63) if d == 0 else (0.595,)):
                body.plate(1, (0, y), (0.48, 0.012), "rw_trim", out=0.012)
        # The bumper: wrapping the corners, the intake across it, the plate on it
        if d == 2:
            k.box((1.58, 0.25, 0.22), (0, 0.41, 1.85), "rw_trim", bevel=0)
        else:
            k.loft([(1.73, 0.29, 0.53, 0.7, 2.6, 2.6, 0.5, 1, 1), (1.84, 0.28, 0.54, 0.79, 3, 3, 0.5, 1, 1), (1.92, 0.28, 0.54, 0.74, 4, 4, 0.5, 1, 1),
                (1.952, 0.3, 0.52, 0.6, 4, 4, 0.5, 1, 1)], "rw_trim", ring=(16, 8, 8)[d], steps=(3, 1, 1)[d])
        if d < 2:
            k.box((0.9, 0.09, 0.008), (0, 0.33, 1.952), "rw_vent", bevel=0)
            k.box((0.54, 0.13, 0.007), (0, 0.45, 1.9515), "rw_trim", bevel=0)
            k.box((0.5, 0.11, 0.007), (0, 0.45, 1.9555), "rw_plate", bevel=0)
        if d == 0:
            for side in (-1, 1):
                k.cylinder(0.045, 0.012, (side * 0.6, 0.36, 1.945), "rw_lamp", axis="z", seg=12)

    # The tail: the rear doors' seam, handles, hinges, the chevron panels, the lamps, the plate, the bumper and step
    def tail(self):
        k, body, d = self.k, self.body, self.d
        if d < 2:
            body.plate(-1, (0, 1.0), (0.007, 1.34), "rw_gap", out=-0.004)
        if d < 2:
            # Tall clusters wrapping the rear corners: the red, the clear reversing lamp, the amber indicator
            body.patch(-1.93, -1.835, 4.1, 5.3, "rw_tail")
            body.patch(-1.93, -1.835, 5.3, 5.7, "rw_lamp")
            body.patch(-1.93, -1.835, 5.7, 6.35, "rw_amber")
        else:
            for side in (-1, 1):
                body.plate(-1, (side * 0.7, 0.85), (0.1, 0.4), "rw_tail")
        if d == 0:
            body.plate(-1, (0, 1.66), (0.2, 0.03), "rw_tail")
            body.plate(-1, (-0.13, 1.145), (0.1, 0.03), "rw_trim")
            for side in (-1, 1):
                for y in (0.6, 1.4):
                    body.plate(-1, (side * 0.735, y), (0.03, 0.1), "rw_trim")
        if d < 2:
            body.plate(-1, (0, 0.56), (0.54, 0.13), "rw_trim", out=0.0)
            body.plate(-1, (0, 0.56), (0.5, 0.11), "rw_plate", out=0.012, thick=0.006)
        # The bumper and the step in it
        if d == 2:
            k.box((1.6, 0.2, 0.2), (0, 0.36, -1.85), "rw_trim", bevel=0)
        else:
            k.loft([(-1.955, 0.27, 0.45, 0.6, 4, 4, 0.5, 1, 1), (-1.95, 0.26, 0.46, 0.78, 3.5, 3.5, 0.5, 1, 1), (-1.85, 0.26, 0.46, 0.8, 3, 3, 0.5, 1, 1),
                (-1.72, 0.28, 0.45, 0.76, 2.6, 2.6, 0.5, 1, 1)], "rw_trim", ring=(16, 8, 8)[d], steps=(3, 1, 1)[d])
        if d == 0:
            k.box((0.7, 0.02, 0.06), (0, 0.455, -1.91), "rw_vent", bevel=0)

    # The roof: the rack's rails on their feet and its bars, a ladder strapped on, the amber light bar at the
    # front of the rack
    def roof(self):
        k, d = self.k, self.d
        b = 0.004 if d == 0 else 0
        y = ROOF + 0.07
        z0, z1 = -1.82, 0.28
        for side in (-1, 1):
            x = side * 0.64
            k.box((0.04, 0.035, z1 - z0), (x, y, (z0 + z1) / 2), "rw_alu", bevel=b)
            if d < 2:
                for z in (z0 + 0.1, -0.8, z1 - 0.1):
                    k.box((0.05, y - ROOF + 0.01, 0.07), (x, (ROOF + y) / 2 - 0.005, z), "rw_trim", bevel=b)
        bars = (-1.7, -1.1, -0.5, 0.15) if d < 2 else (-1.7, 0.15)
        for z in bars:
            k.box((1.32, 0.03, 0.04), (0, y + 0.03, z), "rw_alu", bevel=b)
        # The ladder: two rails and its rungs, on the bars, strapped at two bars
        # (to one side of the rack, so it reads apart from the rack's rails and the light bar)
        lx, ly, lc = 0.2, y + 0.075, -0.24
        lz0, lz1 = -1.88, 0.05
        for side in (-1, 1):
            k.box((0.035, 0.07, lz1 - lz0), (lc + side * lx, ly, (lz0 + lz1) / 2), "rw_ladder", bevel=b)
        if d < 2:
            rungs = int((lz1 - lz0) / 0.28)
            for i in range(rungs):
                z = lz0 + 0.16 + i * 0.28
                if d == 0:
                    k.cylinder(0.016, 2 * lx, (lc, ly, z), "rw_ladder", axis="x", seg=6)
                else:
                    k.box((2 * lx, 0.03, 0.03), (lc, ly, z), "rw_ladder", bevel=0)
        if d == 0:
            for z in (-1.1, -0.5):
                k.box((0.5, 0.075, 0.035), (lc, ly - 0.005, z), "rw_trim", bevel=0)
        # The light bar: a dark base on two brackets, the amber lens in six modules
        bz = 0.18
        by = y + 0.05
        k.box((1.12, 0.04, 0.26), (0, by, bz), "rw_trim", bevel=b)
        # One low bar: the amber lens the length of the base between two dark end caps
        k.box((1.0, 0.055, 0.2), (0, by + 0.045, bz), "rw_amber", bevel=0.015 if d == 0 else 0)
        if d < 2:
            for side in (-1, 1):
                k.box((0.05, 0.065, 0.24), (side * 0.525, by + 0.045, bz), "rw_trim", bevel=b)
        if d == 0:
            # The lens in six modules, dark seams between them
            for i in range(1, 6):
                k.box((0.014, 0.06, 0.206), (-0.5 + i / 6, by + 0.045, bz), "rw_trim", bevel=0)
        if d == 0:
            for side in (-1, 1):
                k.box((0.05, 0.06, 0.06), (side * 0.45, y + 0.035, bz), "rw_trim", bevel=0)

    # Inside the cab, seen through the glass: the floor, two seats, the dash with its binnacle, the steering wheel on
    # its column, the gear lever, and the partition across the van behind the seats
    def cab(self):
        k, d = self.k, self.d
        b = 0.02 if d == 0 else 0
        k.box((1.5, 0.04, 0.95), (0, 0.44, 0.52), "rw_interior", bevel=0)
        if d < 2:
            # The load bay's floor, seen through the rear doors' windows
            k.box((1.5, 0.04, 1.9), (0, 0.44, -0.94), "rw_interior", bevel=0)
        # The partition: the van's inside section at its place, from the floor to the roof
        ring = self.body.ring(PARTITION)
        pts = [(x * 0.985, max(y, 0.42), PARTITION) for x, y in ring[3:9]]
        outline = [(-x, y, z) for x, y, z in reversed(pts)] + pts
        outline = [(x, min(y, ROOF - 0.02), z) for x, y, z in outline]
        k.emit(outline, [tuple(range(len(outline)))], "rw_bulkhead", solid=0.02, flat=True)
        if d == 2:
            return
        for side in (-1, 1):
            x = side * 0.37
            k.box((0.48, 0.14, 0.5), (x, 0.68, 0.38), "rw_seat", bevel=b)
            k.beam((x, 0.74, 0.16), (x, 1.36, 0.08), (0.48, 0.12), "rw_seat", bevel=b)
            if d == 0:
                k.box((0.26, 0.17, 0.1), (x, 1.47, 0.08), "rw_seat", bevel=0.02)
                k.box((0.3, 0.22, 0.32), (x, 0.52, 0.38), "rw_interior", bevel=0)
        # The dash: under the screen, the full width
        dash = [(0.7, 0.62), (0.7, 0.98), (0.8, 1.05), (1.0, 1.03), (1.0, 0.62)]
        verts = [(sx * 0.76, y, z) for sx in (-1, 1) for z, y in dash]
        n = len(dash)
        faces = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        k.emit(verts, faces, "rw_dash", sharp=40, bevel=0.012 if d == 0 else 0)
        if d == 0:
            # The wipers parked along the screen's foot
            for x0 in (0.62, 0.08):
                k.beam((x0, 1.15, 0.965), (x0 - 0.5, 1.155, 0.962), (0.022, 0.012), "rw_trim", bevel=0)
            # The binnacle, the column and the wheel (driver on the left, +x)
            x = 0.37
            k.box((0.3, 0.06, 0.12), (x, 1.06, 0.79), "rw_dash", bevel=0.015)
            k.beam((x, 0.92, 0.84), (x, 1.04, 0.68), (0.07, 0.07), "rw_dash", bevel=0)
            wheel = []
            for i in range(17):
                a = 2 * math.pi * i / 16
                wheel.append(Vector((x + 0.185 * math.cos(a), 0.0, 0.185 * math.sin(a))))
            tilt = Matrix.Rotation(math.radians(-62), 3, "X")
            ring_pts = [tuple(Vector((0, 1.06, 0.66)) + tilt @ Vector((p.x - x, 0, p.z)) + Vector((x, 0, 0))) for p in wheel]
            k.tube(ring_pts, 0.018, "rw_dash", seg=6, smooth=1, cap=False)
            hub = Vector((x, 1.06, 0.66))
            for a in (0, math.pi * 0.75, math.pi * 1.25):
                tip = Vector((x + 0.17 * math.cos(a), 1.06, 0.66)) + (tilt @ Vector((0, 0, 0.17 * math.sin(a)))) - Vector((0, 0, 0))
                k.beam(hub, tip, (0.045, 0.02), "rw_dash", bevel=0)
            k.cylinder(0.055, 0.05, tuple(hub), "rw_dash", axis="y", rot=(math.radians(28), 0, 0), seg=10)
            k.beam((0.0, 0.75, 0.62), (0.0, 0.92, 0.55), (0.02, 0.02), "rw_dash", bevel=0)

    def build(self):
        self.k.begin(f"lod{self.d}")
        self.shell()
        self.wheels()
        self.sides()
        self.nose()
        self.tail()
        self.roof()
        self.cab()


def stations(detail):
    """The cross-sections of a plainer level: the silhouette's knees, the glass's and the bumpers' ends, and each arch
    from fewer points (lod1 five, lod2 three)."""
    keep = {TAIL, NOSE, GLASS[0], GLASS[1], SCREEN[0], SCREEN[1], PARTITION, BUMPER[0], BUMPER[1]}
    keep |= {z for z, _ in TOP}
    if detail == 2:
        keep = {TAIL, -1.918, -1.88, PARTITION, GLASS[0], SCREEN[0], SCREEN[1], 1.5, 1.85, NOSE}
    steps = (0, 1, 2, 3, 4, 5, 6) if detail == 1 else (0, 3, 6)
    for axle in AXLES:
        keep = {z for z in keep if abs(z - axle) > ARCH + 0.02}
        keep |= {round(axle + ARCH * math.cos(math.pi * n / 6), 4) for n in steps}
        keep |= {round(axle - ARCH - 0.012, 4), round(axle + ARCH + 0.012, 4)}
    return sorted(keep)


# Chevrons on the rear doors: red and yellow stripes falling to each outer edge, so the two doors make one upward
# point at their seam. The stripes of one door's panel, (x out from the seam, y) and their colour, cut to the panel:
# they lie in the tail's own face, cut into it, so nothing lies over anything
def chevrons(step):
    (x0, x1), (y0, y1) = CHEVRONS
    out = []
    c = y0 + x0 - step * 2
    n = 0
    while c < y1 + x1 + step:
        # The band between the lines y + x = c and c + step
        poly = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        poly = clip(poly, lambda p, c=c: p[0] + p[1] - c)
        poly = clip(poly, lambda p, c=c: c + step - p[0] - p[1])
        poly = [p for i, p in enumerate(poly) if (round(p[0], 5), round(p[1], 5)) != (round(poly[i - 1][0], 5), round(poly[i - 1][1], 5))]
        if len(poly) >= 3:
            out.append((poly, "rw_chev_red" if n % 2 == 0 else "rw_chev_yellow"))
        c += step
        n += 1
    return out


def clip(poly, inside):
    """Sutherland-Hodgman: the part of a polygon of (x, y) points where inside(p) >= 0."""
    out = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        a, b = inside(p), inside(q)
        if a >= 0:
            out.append(p)
        if (a >= 0) != (b >= 0):
            t = a / (a - b)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def main():
    k = CarKit(seed=SEED)
    for d in (0, 1, 2):
        Van(k, d).build()
    # Nose toward -z, as the roadworks stand it
    # (and 0.6 % shorter, bumpers to bumpers within the layout's 3.9 m piece: Roadworks.PIECES.van)
    rk.finish(k, "van", OUT, BOX, BUDGET, MAX_BYTES, turn=math.pi, length=0.994,
              preview=(("rear3q", (3.0, 2.2, 5.5), (0, 1.0, 0)), ("front3q", (-3.4, 2.0, -5.4), (0, 1.0, 0)), ("side", (7.0, 1.3, 0.0), (0, 1.0, 0))))


main()
