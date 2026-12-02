# The roadworks' welfare corner beside the works van (js/world/roadworks.js, `toilet` and `cabin`): a portable toilet
# and a site cabin, into assets/roadworks/toilet.glb and assets/roadworks/cabin.glb, each at three levels.
#
#   toilet  a moulded portable toilet, 1.14 m square and 2.3 m high: a dark base with fork slots, blue walls ribbed
#           on the back and the sides, rounded corner posts, the door toward -z in its frame with its handle, the
#           lock's red flag and a vent grille, a pale roof with a vent pipe at the back
#   cabin   a steel site cabin, 3.1 m long and 1.6 m across: two skids, a dark frame of corner posts, floor and roof
#           rails, walls of ribbed sheet in pale grey, on each long side a steel door with its handle and hinges and a
#           window in its frame with dark glass behind security bars, a vent in each end, the roof's rain edge
#
#   lod0   ribs and every small part; lod1 flat walls with the doors, windows and frames; lod2 the masses
#
# Each level is one node `<name>_lodN` under its group (`lod0`, `lod1`, `lod2`), a primitive for each material
# (roadworks_kit.py: colours in the vertex colours). Every level stays inside the procedural piece's box, which the
# physics and the layout read. No maker's name, logo, sign or lettering anywhere.
#
#   blender --background --factory-startup --python tools/blender/roadworks_welfare.py
#
# TWISTY_WELFARE_DIR=<dir> writes candidate builds there; TWISTY_PREVIEW=<dir> renders each lod0 from three sides.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common  # noqa: E402
import roadworks_kit as rk  # noqa: E402
from car_kit import CarKit  # noqa: E402

OUT = os.environ.get("TWISTY_WELFARE_DIR") or os.path.join(common.ASSETS, "roadworks")
# The procedural pieces' boxes (Roadworks.geometries)
BOXES = {
    "toilet": {"x": (-0.58, 0.58), "y": (0.01, 2.3), "z": (-0.58, 0.58)},
    "cabin": {"x": (-0.8, 0.8), "y": (0.01, 2.28), "z": (-1.55, 1.55)},
}
BUDGETS = {
    "toilet": {"lod0": 2600, "lod1": 600, "lod2": 160},
    "cabin": {"lod0": 6000, "lod1": 1400, "lod2": 300},
}
MAX_BYTES = {"toilet": 80_000, "cabin": 160_000}


# A rib's profile: a steel sheet's is a trapezoid, a moulded wall's a rounded swell (ROUND)
SHEET = ((0.3, 0.0), (0.4, 1.0), (0.8, 1.0), (0.9, 0.0))
ROUND = tuple((t, 0.5 - 0.5 * math.cos(2 * math.pi * (t - 0.2) / 0.7)) for t in (0.2, 0.32, 0.43, 0.55, 0.67, 0.78, 0.9))


def rib(a, pitch, depth, shape=SHEET):
    """A rib's height off the sheet at a, its crowns `pitch` apart."""
    t = (a / pitch) % 1.0
    if t <= shape[0][0] or t >= shape[-1][0]:
        return 0.0
    for (t0, h0), (t1, h1) in zip(shape, shape[1:]):
        if t <= t1:
            return depth * (h0 + (h1 - h0) * (t - t0) / (t1 - t0))
    return 0.0


def rib_marks(a0, a1, pitch, shape=SHEET):
    marks = {a0, a1}
    n0 = math.floor(a0 / pitch)
    for n in range(n0, n0 + int((a1 - a0) / pitch) + 3):
        for t, _ in shape:
            a = (n + t) * pitch
            if a0 < a < a1:
                marks.add(a)
    return sorted(marks)


def columns(a0, a1, y0, y1, holes):
    """The wall from a0 to a1 and y0 to y1 less its holes (a0, a1, y0, y1), as rectangles."""
    as_ = sorted({a0, a1, *[h[0] for h in holes], *[h[1] for h in holes]})
    ys = sorted({y0, y1, *[h[2] for h in holes], *[h[3] for h in holes]})
    out = []
    for i in range(len(as_) - 1):
        ma = (as_[i] + as_[i + 1]) / 2
        start = None
        for j in range(len(ys) - 1):
            my = (ys[j] + ys[j + 1]) / 2
            hole = any(h[0] < ma < h[1] and h[2] < my < h[3] for h in holes)
            if not hole and start is None:
                start = ys[j]
            if (hole or j + 2 == len(ys)) and start is not None:
                out.append((as_[i], as_[i + 1], start, ys[j + 1] if not hole else ys[j]))
                start = None
    return out


class Builder:
    def __init__(self, k, d):
        self.k, self.d = k, d

    def point(self, axis, at, out, a, y, off):
        return (at + out * off, y, a) if axis == "x" else (a, y, at + out * off)

    def facing(self, obj, axis, out):
        """Turns a sheet's faces to look out along the axis."""
        if obj is None or not obj.data.polygons:
            return obj
        n = obj.data.polygons[0].normal
        want = (out, 0, 0) if axis == "x" else (0, -out, 0)
        if n.x * want[0] + n.y * want[1] < 0:
            obj.data.flip_normals()
        return obj

    def wall(self, finish, axis, at, out, a0, a1, y0, y1, holes=(), pitch=None, depth=0.02, shape=SHEET):
        """A sheet wall in the plane axis = at, its face toward `out`, a along the other level axis; ribbed when a
        pitch is given; cut round its holes."""
        k = self.k
        for ra0, ra1, ry0, ry1 in columns(a0, a1, y0, y1, list(holes)):
            marks = rib_marks(ra0, ra1, pitch, shape) if pitch else [ra0, ra1]
            verts, faces = [], []
            for a in marks:
                off = rib(a, pitch, depth, shape) if pitch else 0.0
                verts += [self.point(axis, at, out, a, ry0, off), self.point(axis, at, out, a, ry1, off)]
            for i in range(len(marks) - 1):
                faces.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
            self.facing(k.emit(verts, faces, finish, sharp=30, flat=shape is SHEET), axis, out)

    def toward(self, obj, want):
        """Turns a face to look along a game direction."""
        if obj is not None and obj.data.polygons:
            n = obj.data.polygons[0].normal
            if n.x * want[0] - n.y * want[2] + n.z * want[1] < 0:
                obj.data.flip_normals()
        return obj

    def opening(self, axis, at, out, hole, depth, fill, frame=None, frame_w=0.04, frame_out=0.015, back=None, back_depth=0.0):
        """A hole's reveal `depth` deep (or `back_depth` to a backing behind it), its fill (a door, the glass) at
        `depth`, and a frame round it. Each reveal face looks into the opening, so none shows the world through it."""
        k = self.k
        a0, a1, y0, y1 = hole
        inner = -max(depth, back_depth)
        ca, cy = (a0 + a1) / 2, (y0 + y1) / 2
        for (pa, pb) in (((a0, y0), (a1, y0)), ((a1, y0), (a1, y1)), ((a1, y1), (a0, y1)), ((a0, y1), (a0, y0))):
            verts = [self.point(axis, at, out, pa[0], pa[1], 0), self.point(axis, at, out, pb[0], pb[1], 0),
                     self.point(axis, at, out, pb[0], pb[1], inner), self.point(axis, at, out, pa[0], pa[1], inner)]
            mid = ((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
            da, dy = ca - mid[0], cy - mid[1]
            want = (0, dy, da) if axis == "x" else (da, dy, 0)
            self.toward(k.emit(verts, [(0, 1, 2, 3)], fill if frame is None else frame, flat=True), want)
        verts = [self.point(axis, at, out, a, y, -depth) for a, y in ((a0, y0), (a1, y0), (a1, y1), (a0, y1))]
        self.facing(k.emit(verts, [(0, 1, 2, 3)], fill, flat=True), axis, out)
        if back:
            verts = [self.point(axis, at, out, a, y, inner) for a, y in ((a0, y0), (a1, y0), (a1, y1), (a0, y1))]
            self.facing(k.emit(verts, [(0, 1, 2, 3)], back, flat=True), axis, out)
        if frame and self.d < 2:
            w = frame_w
            for ra0, ra1, ry0, ry1 in ((a0 - w, a1 + w, y0 - w, y0), (a0 - w, a1 + w, y1, y1 + w), (a0 - w, a0, y0, y1), (a1, a1 + w, y0, y1)):
                self.slab(frame, axis, at, out, (ra0, ra1, ry0, ry1), 0.0, frame_out)

    def slab(self, finish, axis, at, out, rect, back, front, bevel=0.0):
        """A box on the wall over rect, from `back` to `front` off the wall's plane."""
        a0, a1, y0, y1 = rect
        lo, hi = at + out * back, at + out * front
        x0, x1 = min(lo, hi), max(lo, hi)
        if axis == "x":
            return self.k.box((x1 - x0, y1 - y0, a1 - a0), ((x0 + x1) / 2, (y0 + y1) / 2, (a0 + a1) / 2), finish, bevel=bevel)
        return self.k.box((a1 - a0, y1 - y0, x1 - x0), ((a0 + a1) / 2, (y0 + y1) / 2, (x0 + x1) / 2), finish, bevel=bevel)


class Toilet(Builder):
    HALF = 0.55
    BASE = 0.14
    TOP = 2.05
    DOOR = (-0.36, 0.36, 0.2, 2.0)

    def build(self):
        k, d = self.k, self.d
        h, base, top = self.HALF, self.BASE, self.TOP
        k.begin(f"lod{d}")
        bevel = 0.012 if d == 0 else 0
        # The base: a dark tray a little wider than the walls, two fork slots through it front to back
        k.box((1.14, base - 0.01, 1.14), (0, 0.01 + (base - 0.01) / 2, 0), "rw_trim", bevel=bevel)
        if d < 2:
            for x in (-0.3, 0.3):
                for z in (-0.572, 0.572):
                    k.box((0.22, 0.06, 0.006), (x, 0.07, z), "rw_vent", bevel=0)
        if d == 2:
            k.box((2 * h, top - base, 2 * h), (0, (base + top) / 2, 0), "rw_blue", bevel=0)
            k.box((1.0, 0.03, 0.006), (0, 1.1, -h - 0.003), "rw_vent", bevel=0)
        else:
            pitch = 0.3 if d == 0 else None
            corner = 0.065
            # The walls between the corner posts: the back and the sides ribbed, the front round the door
            self.wall("rw_blue", "z", h, 1, -h + corner, h - corner, base, top, pitch=pitch, depth=0.012, shape=ROUND)
            for side in (-1, 1):
                self.wall("rw_blue", "x", side * h, side, -h + corner, h - corner, base, top, pitch=pitch, depth=0.012, shape=ROUND)
            self.wall("rw_blue", "z", -h, -1, -h + corner, h - corner, base, top, holes=[self.DOOR])
            self.opening("z", -h, -1, self.DOOR, 0.025, "rw_blue", frame="rw_blue_dark", frame_w=0.035, frame_out=0.012)
            # The corner posts, rounded
            for x in (-1, 1):
                for z in (-1, 1):
                    k.cylinder(corner + 0.004, top - base, (x * (h - corner + 0.004), (base + top) / 2, z * (h - corner + 0.004)), "rw_blue_dark",
                               seg=(12, 6)[d])
            if d == 0:
                # The door: moulded bands across it, its handle and the lock's flag, a vent grille near its top
                for y in (0.55, 1.2):
                    self.slab("rw_blue", "z", -h, -1, (-0.3, 0.3, y, y + 0.06), -0.025, -0.013)
                # The lock: a round bezel with its red flag, the latch plate under it
                k.cylinder(0.034, 0.016, (0.26, 1.16, -h + 0.025 - 0.008), "rw_trim", axis="z", seg=14)
                k.cylinder(0.022, 0.006, (0.26, 1.16, -h + 0.025 - 0.019), "rw_chev_red", axis="z", seg=12)
                self.slab("rw_trim", "z", -h, -1, (0.235, 0.285, 1.02, 1.11), -0.025, -0.008)
                for i in range(5):
                    y = 1.74 + i * 0.035
                    self.slab("rw_vent", "z", -h, -1, (-0.18, 0.18, y, y + 0.018), -0.025, -0.012)
                # The hinge strip on the door's left edge with three knuckles, the pull handle beside the lock
                self.slab("rw_blue_dark", "z", -h, -1, (-0.39, -0.355, 0.25, 1.95), 0.0, 0.01)
                for y in (0.4, 1.1, 1.8):
                    k.cylinder(0.014, 0.1, (-0.372, y, -h - 0.0145), "rw_trim", seg=8)
                # The pull handle: a loop standing off the door
                k.loft([(0.8, -h - 0.002, -h + 0.03, 0.02, 2.2, 2.2, 0.5, 1, 1, 0.26), (0.84, -h - 0.016, -h + 0.03, 0.024, 2.2, 2.2, 0.5, 1, 1, 0.26),
                        (0.96, -h - 0.016, -h + 0.03, 0.024, 2.2, 2.2, 0.5, 1, 1, 0.26), (1.0, -h - 0.002, -h + 0.03, 0.02, 2.2, 2.2, 0.5, 1, 1, 0.26)],
                       "rw_trim", axis="y", ring=8, steps=1)
                for x in (-0.56, 0.56):
                    for z in (-0.3, 0.3):
                        k.box((0.006, 0.06, 0.22), (x * 1.0215, 0.07, z), "rw_vent", bevel=0)
        # The roof: a pale cap over the walls, its crown low, the vent pipe at the back corner
        k.box((1.16, 0.06, 1.16), (0, top + 0.03, 0), "rw_roof", bevel=bevel)
        if d == 2:
            k.box((1.1, 0.1, 1.1), (0, top + 0.1, 0), "rw_roof", bevel=0)
        else:
            # A shallow dome, and the vent stack at the back corner
            k.loft([(-0.55, top + 0.06, top + 0.12, 0.55, 2.4, 2.4, 0.2, 0.7, 1), (-0.3, top + 0.06, top + 0.16, 0.56, 2.4, 2.4, 0.2, 0.6, 1),
                    (0.3, top + 0.06, top + 0.16, 0.56, 2.4, 2.4, 0.2, 0.6, 1), (0.55, top + 0.06, top + 0.12, 0.55, 2.4, 2.4, 0.2, 0.7, 1)],
                   "rw_roof", ring=(12, 8)[d], steps=(2, 1)[d])
            k.cylinder(0.045, 0.24, (0.4, top + 0.13, 0.4), "rw_trim", seg=(10, 6)[d])
            if d == 0:
                k.cylinder(0.06, 0.02, (0.4, top + 0.24, 0.4), "rw_trim", seg=10)


class Cabin(Builder):
    X = 0.74
    Z = 1.47
    FLOOR = 0.25
    EAVE = 2.13
    DOOR = (-1.2, -0.4, 0.28, 2.0)
    WINDOW = (0.1, 1.1, 1.1, 1.8)

    def build(self):
        k, d = self.k, self.d
        X, Z, floor, eave = self.X, self.Z, self.FLOOR, self.EAVE
        k.begin(f"lod{d}")
        b = 0.008 if d == 0 else 0
        # Skids and the floor rail
        for x in (-0.6, 0.45):
            k.box((0.15, 0.11, 3.0), (x + 0.075, 0.065, 0), "rw_frame", bevel=b)
        k.box((2 * X + 0.06, floor - 0.12, 2 * Z + 0.06), (0, (0.12 + floor) / 2, 0), "rw_frame", bevel=b)
        if d == 2:
            k.box((2 * X, eave - floor, 2 * Z), (0, (floor + eave) / 2, 0), "rw_panel", bevel=0)
            for side in (-1, 1):
                a0, a1, y0, y1 = self.DOOR
                self.slab("rw_door", "x", side * X, side, (a0, a1, y0, y1), 0.0, 0.006)
                a0, a1, y0, y1 = self.WINDOW
                self.slab("rw_smoke", "x", side * X, side, (a0, a1, y0, y1), 0.0, 0.006)
        else:
            pitch = 0.2 if d == 0 else None
            post = 0.08
            holes = [self.DOOR, self.WINDOW]
            for side in (-1, 1):
                self.wall("rw_panel", "x", side * X, side, -Z + post, Z - post, floor, eave, holes=holes, pitch=pitch, depth=0.025)
                self.wall("rw_panel", "z", side * Z, side, -X + post, X - post, floor, eave, pitch=pitch, depth=0.025)
                self.opening("x", side * X, side, self.DOOR, 0.03, "rw_door", frame="rw_frame", frame_w=0.04, frame_out=0.03)
                self.opening("x", side * X, side, self.WINDOW, 0.03, "rw_glass", frame="rw_frame", frame_w=0.045, frame_out=0.03,
                             back="rw_blind" if d == 0 else "rw_smoke", back_depth=0.1)
                if d == 0:
                    # The door's handle and three hinges, the window's security bars, a vent in the end wall
                    a0, a1, y0, y1 = self.DOOR
                    hinge = a1 if side > 0 else a0
                    self.slab("rw_trim", "x", side * X, side, (a0 + 0.06, a0 + 0.1, 1.0, 1.16) if side > 0 else (a1 - 0.1, a1 - 0.06, 1.0, 1.16), -0.03, 0.03)
                    for y in (0.45, 1.15, 1.8):
                        self.slab("rw_frame", "x", side * X, side, (hinge - 0.02, hinge + 0.02, y, y + 0.1), 0.0, 0.045)
                    wa0, wa1, wy0, wy1 = self.WINDOW
                    for i in range(1, 6):
                        a = wa0 + (wa1 - wa0) * i / 6
                        bx = side * (X + 0.022)
                        k.cylinder(0.009, wy1 - wy0, (bx, (wy0 + wy1) / 2, a), "rw_alu", seg=6)
                    for y in (wy0 + 0.03, wy1 - 0.03):
                        k.box((0.012, 0.02, wa1 - wa0), (side * (X + 0.022), y, (wa0 + wa1) / 2), "rw_alu", bevel=0)
                    # The window's drip sill, the door's two pressed bands
                    self.slab("rw_frame", "x", side * X, side, (wa0 - 0.06, wa1 + 0.06, wy0 - 0.085, wy0 - 0.045), 0.0, 0.06)
                    for y in (0.7, 1.45):
                        self.slab("rw_door", "x", side * X, side, (a0 + 0.08, a1 - 0.08, y, y + 0.08), -0.03, -0.018)
                    for i in range(6):
                        y = 1.7 + i * 0.04
                        self.slab("rw_vent", "z", side * Z, side, (-0.2, 0.2, y, y + 0.02), 0.0, 0.03)
            # The corner posts
            for x in (-1, 1):
                for z in (-1, 1):
                    k.box((post, eave - floor, post), (x * (X - post / 2 + 0.01), (floor + eave) / 2, z * (Z - post / 2 + 0.01)), "rw_frame", bevel=b)
        # The roof rail round the top, the roof with its rain edge
        k.box((2 * X + 0.08, 0.1, 2 * Z + 0.08), (0, eave + 0.05, 0), "rw_frame", bevel=b)
        k.box((2 * X + 0.12, 0.05, 2 * Z + 0.12), (0, eave + 0.125, 0), "rw_roof", bevel=b)


def main():
    k = CarKit(seed=6203)
    for d in (0, 1, 2):
        Toilet(k, d).build()
    rk.finish(k, "toilet", os.path.join(OUT, "toilet.glb"), BOXES["toilet"], BUDGETS["toilet"], MAX_BYTES["toilet"],
              preview=(("front3q", (-2.2, 1.9, -3.0), (0, 1.1, 0)), ("rear3q", (2.4, 2.0, 3.0), (0, 1.1, 0))))
    k = CarKit(seed=6211)
    for d in (0, 1, 2):
        Cabin(k, d).build()
    rk.finish(k, "cabin", os.path.join(OUT, "cabin.glb"), BOXES["cabin"], BUDGETS["cabin"], MAX_BYTES["cabin"],
              preview=(("side3q", (4.5, 2.2, -3.5), (0, 1.1, 0)), ("end3q", (-3.5, 2.2, 4.5), (0, 1.1, 0))))


main()
