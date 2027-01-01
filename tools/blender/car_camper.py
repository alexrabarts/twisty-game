# The traffic camper: a European semi-integrated motorhome on a panel-van cab
# chassis, 7.0 m long, 2.3 m wide and 2.9 m high. The cab is the van's front
# (bonnet, raked screen, two doors); behind it a box body with a low-profile
# cap over the cab roof. White, with a soft grey abstract graphic on each
# side, framed tinted windows, the entrance door with its step on the right
# (the kerb side), an awning cassette over it, a skylight and a solar panel
# on the roof and a ladder up the back. The cab glass and the body's windows
# are see-through in the game (js/carmodels.js), so the cab has its seats, the
# dashboard and the wheel, and the body a table, a bench, lockers and a bed.
# No maker's name, badge or text anywhere.
#
# Two files: assets/cars/camper.glb (near) and camper_far.glb (one node `far`,
# the whole camper with its four wheels at about a sixth of the triangles,
# drawn past CarModels.LAYOUT.camper.farM).
#   blender --background --factory-startup --python tools/blender/car_camper.py
# TWISTY_CAMPER_DIR=<dir> writes both files there instead (a variant build);
# TWISTY_PREVIEW=<dir> renders the near file from three sides.
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import bike_kit  # noqa: E402
from car_kit import Body, CarKit, interp, preview  # noqa: E402
from common import ASSETS  # noqa: E402

OUT_DIR = os.environ.get("TWISTY_CAMPER_DIR") or os.path.join(ASSETS, "cars")

bike_kit.MATERIALS.update({
    # The see-through glass: the game draws these smoked (js/carmodels.js)
    # The body's tinted windows; the cab's are the kit's `glass`. Both are
    # blended, one sided (GLASS_ALPHA); the far level's windows are opaque
    "glass_tint": (0x10161C, 0.05, 0.2),
    "glass_far": (0x1A232C, 0.1, 0.3),
    # The side graphic, two soft greys
    "graphic": (0xA8ADB2, 0.3, 0.1),
    "graphic_dark": (0x6F767D, 0.3, 0.1),
    # The awning's case, the ladder and the frames of the roof parts
    "alu": (0xC4C8CC, 0.35, 0.6),
    "solar": (0x16223A, 0.12, 0.45),
    # Inside: light wood for the furniture
    "interior": (0xB7A27F, 0.7, 0.0),
    # The walls, ceiling and door cards behind the paint: the shell is one sided, so from inside the paint is not there
    # and a wall would show the scenery behind it
    "lining": (0x3A4656, 0.85, 0.0),
    "dash_top": (0x44484E, 0.75, 0.0),
    # The door cards' pockets and panels, and the curtains pulled back at each window
    "door_card": (0x2A2F37, 0.8, 0.0),
    "curtain": (0xDCCFA0, 0.95, 0.0),
    "chassis": (0x2E3033, 0.8, 0.2),
})

# The far paint's share of the near body's (measured with tools/far-match.mjs: its mean luminance within 5%)
FAR_DIM = 0.87

# How much each see-through finish hides of what is behind it
GLASS_ALPHA = {"glass": 0.62, "glass_tint": 0.88}

# Wheels: 16 inch, 0.355 m tyres; the van chassis's track and a long wheelbase
TYRE, TRACK = 0.355, 0.905
FRONT, REAR = 2.55, -1.485
TAIL, NOSE = -3.5, 3.5
HALF = 1.15
ROOF = 2.8

# --- The cab (a van's front) -------------------------------------------------
CAB_BACK = 1.2
SEAM = 1.29
CAB_TOP = [(CAB_BACK, 2.06), (1.98, 2.06), (2.03, 2.035), (2.93, 1.235), (3.02, 1.2), (3.3, 1.1), (3.42, 1.02), (3.48, 0.88), (3.5, 0.7)]
CAB_BELT = [(CAB_BACK, 1.21), (2.5, 1.19), (2.95, 1.17), (3.5, 1.05)]
CAB_LO = [(CAB_BACK, 0.46), (3.05, 0.44), (3.3, 0.36), (3.45, 0.33), (3.5, 0.38)]
CAB_WIDTH = [(CAB_BACK, 1.01), (2.6, 1.02), (3.1, 1.0), (3.33, 0.96), (3.44, 0.88), (3.5, 0.72)]
CAB_GLASS = (1.47, 2.62)
SCREEN = (2.045, 2.92)
BUMPER = 3.12


class CamperKit(CarKit):
    # `one` names the single node every part goes into (the far level's `far`)
    one = None

    def begin(self, node, pivot=(0, 0, 0)):
        if self.one:
            node, pivot = self.one, (0, 0, 0)
        super().begin(node, pivot)

    # After the occlusion, the paint takes a soft fall of light down its
    # sides: white panel in the game's sun otherwise clips to one flat white.
    # The shade rides in the vertex colours with the occlusion; the paint's
    # own colour (the car's) is left alone.
    SHADE = (0.7, 0.92)

    def occlude_car(self, solid, laid, alone, far=()):
        super().occlude_car(solid, laid, alone, far)
        lo, hi = self.SHADE
        for store in (solid, laid):
            # (the far level is one node, `far`: it falls in the light as the near body does, or it draws a third
            # brighter at the swap)
            obj = store.get("body") or store.get("far")
            if obj is None:
                continue
            mesh = obj.data
            paint = {i for i, m in enumerate(mesh.materials) if m and m.name.startswith("paint")}
            corners = set()
            for poly in mesh.polygons:
                if poly.material_index in paint:
                    corners.update(poly.vertices)
            attribute = mesh.color_attributes["ao"]
            values = [0.0] * (len(mesh.vertices) * 4)
            attribute.data.foreach_get("color", values)
            for i in corners:
                # Blender's z is the game's height
                y = mesh.vertices[i].co.z + obj.location.z
                f = lo + (hi - lo) * min(1.0, max(0.0, (y - 0.3) / (ROOF - 0.3))) ** 0.8
                # road film along the sill, fading out 0.3 m up
                f *= 0.86 + 0.14 * min(1.0, max(0.0, (y - 0.45) / 0.3))
                # the back wall a step darker than the sides, as it is out of the sun's sweep along the road
                if -mesh.vertices[i].co.y - obj.location.y < TAIL + 0.005:
                    f *= 0.9
                # and the roof, which faces the sky, a step darker again
                elif y > ROOF - 0.05:
                    f *= 0.9
                # the far level has none of the near body's small shadows (the lockers' seams, the rain rail, the
                # awning's case), so its paint is a step darker still to draw as bright as the near body
                if "far" in store:
                    f *= FAR_DIM
                for c in range(3):
                    values[i * 4 + c] *= f
            attribute.data.foreach_set("color", values)


class CabBody(Body):
    # The arch round the camper's own tyre, not the cars' 0.32 m
    def arch(self, z):
        for axle, radius in self.arches:
            if abs(z - axle) <= radius + 1e-6:
                return TYRE + math.sqrt(max(0.0, radius * radius - (z - axle) ** 2))
        return 0.0

    # The shell open at its back: the cab opens into the body behind it
    def shell(self, mat, ends="paint", sharp=38):
        count = 2 * self.ROWS - 2
        verts, faces, names = [], [], []
        for z in self.stations:
            ring = self.ring(z)
            verts += [(x, y, z) for x, y in ring] + [(-x, y, z) for x, y in ring[-2:0:-1]]
        for i in range(len(self.stations) - 1):
            mid = (self.stations[i] + self.stations[i + 1]) / 2
            for k in range(count):
                a, b = i * count + k, i * count + (k + 1) % count
                faces.append((a, b, b + count, a + count))
                names.append(mat(mid, k if k < self.ROWS - 1 else count - 1 - k))
        faces.append(tuple(range(len(verts) - count, len(verts))))
        names.append(ends)
        return self.kit.emit(verts, faces, names, sharp=sharp)


# The far level has no inside to show: its glass is the plain dark finish
FAR = False


def cab_finish(z, row):
    glass = "glass_far" if FAR else "glass"
    if row < 2:
        return "vent"
    if row == 2 or (row < 5 and z > BUMPER):
        return "trim"
    if row < 6:
        return "paint"
    if row == 6:
        return glass if CAB_GLASS[0] < z < CAB_GLASS[1] else "paint"
    if row > 7 and SCREEN[0] < z < SCREEN[1]:
        return glass
    return "paint"


# --- The body: a box with rounded edges, its cap over the cab ----------------
WIN_LO, WIN_HI = 1.3, 1.88
SKIRT = 0.7
# Windows (z from, z to, side): +1 the left (the road side), -1 the right
WINDOWS = [(0.38, 1.12, 1), (-1.02, -0.5, 1), (-2.92, -2.05, 1), (0.52, 1.12, -1), (-2.92, -2.05, -1)]
DOOR = (-0.32, 0.32)
DOOR_WINDOW = (-0.17, 0.19)
# The panorama window in the cap, over the cab
PANORAMA = (1.5, 1.9)
HAB_LO = [(TAIL, 0.62), (-3.3, 0.52), (-3.05, 0.45), (SEAM, 0.45)]
CAP_LO = 2.02
CAP_FRONT = 2.06


def hab_top(z):
    if z <= 0.95:
        # the back edge of the roof is rounded down a little
        return ROOF - 0.045 * max(0.0, 1 - (z - TAIL) / 0.09) ** 2
    t = min(1.0, (z - 0.95) / (CAP_FRONT - 0.95))
    return 2.15 + (ROOF - 2.15) * (1 - t ** 2.4) ** 0.55


def hab_width(z):
    w = HALF - 0.05 * max(0.0, 1 - (z - TAIL) / 0.1) ** 2
    if z > SEAM:
        t = min(1.0, (z - SEAM) / (CAP_FRONT - SEAM))
        w -= 0.17 * t * t * (3 - 2 * t)
    return w


def hab_arch(z):
    radius = 0.46
    if abs(z - REAR) <= radius:
        return TYRE + math.sqrt(max(0.0, radius * radius - (z - REAR) ** 2))
    return 0.0


def hab_ring(z, cap):
    top, w = hab_top(z), hab_width(z)
    crown = 0.025
    if cap:
        lo = CAP_LO
        p2 = lo + 0.035
        p6 = max(top - 0.13, lo + 0.06)
        side = [p2 + (p6 - p2) * f for f in (0.25, 0.5, 0.75)]
    else:
        lo = max(interp(HAB_LO, z), hab_arch(z))
        p2 = lo + 0.035
        p6 = top - 0.13
        side = [max(SKIRT, lo + 0.06), max(WIN_LO, lo + 0.08), WIN_HI]
    r = min(0.11, (top - lo) * 0.4)
    return [(0.0, lo), (w - 0.06, lo), (w - 0.008, p2), (w, side[0]), (w, side[1]), (w, side[2]), (w, p6), (w - 0.03, top - 0.035),
            (w - r, top), (0.62, top + crown * 0.6), (0.0, top + crown)]


def hab_finish(z, row, side, cap):
    if row < 2:
        return "paint" if cap else "vent"
    if FAR:
        return "paint"
    if cap:
        return "glass_tint" if row == 9 and PANORAMA[0] < z < PANORAMA[1] else "paint"
    if row == 4:
        for z0, z1, s in WINDOWS:
            if s == side and z0 < z < z1:
                return "glass_tint"
        if side == -1 and DOOR_WINDOW[0] < z < DOOR_WINDOW[1]:
            return "glass_tint"
    return "paint"


def loft_shell(k, stations, ring_of, mat, front_end=True, back_end=True, sharp=38):
    rows = 11
    count = 2 * rows - 2
    verts, faces, names = [], [], []
    for z in stations:
        ring = ring_of(z)
        verts += [(x, y, z) for x, y in ring] + [(-x, y, z) for x, y in ring[-2:0:-1]]
    for i in range(len(stations) - 1):
        mid = (stations[i] + stations[i + 1]) / 2
        for n in range(count):
            a, b = i * count + n, i * count + (n + 1) % count
            faces.append((a, b, b + count, a + count))
            names.append(mat(mid, n if n < rows - 1 else count - 1 - n, 1 if n < rows - 1 else -1))
    if back_end:
        faces.append(tuple(range(count)))
        names.append("paint")
    if front_end:
        faces.append(tuple(range(len(verts) - count, len(verts))))
        names.append("paint")
    return k.emit(verts, faces, names, sharp=sharp)


def hab_stations(far):
    zs = {TAIL, SEAM, -3.05}
    if not far:
        zs.add(-3.3)
        zs |= {TAIL + 0.008, TAIL + 0.03, TAIL + 0.06}
        for z0, z1, _ in WINDOWS:
            zs |= {z0, z1}
        zs |= set(DOOR_WINDOW) | {0.95}
        n = 7
    else:
        n = 3
    for i in range(n):
        zs.add(round(REAR + 0.46 * math.cos(math.pi * i / (n - 1)), 4))
    zs |= {round(REAR - 0.472, 4), round(REAR + 0.472, 4)}
    return sorted(zs)


def cap_stations(far):
    n = 2 if far else 9
    zs = [SEAM + (CAP_FRONT - SEAM) * (1 - (1 - i / n) ** 1.6) for i in range(n + 1)]
    if not far:
        zs += list(PANORAMA)
    return sorted(set(round(z, 4) for z in zs))


# --- Helpers on the body's flat sides ------------------------------------------
def on_side(side, depth, y0, y1, z0, z1, out=0.0):
    """A box against the flat side: `depth` across, standing `out` off it (a negative `out` sinks it)."""
    x = side * (HALF + out + depth / 2)
    return (depth, y1 - y0, z1 - z0), (x, (y0 + y1) / 2, (z0 + z1) / 2)


def frame(k, side, z0, z1, y0, y1, bar=0.04, depth=0.028, mat="trim"):
    """A window's frame: a flat ring round the opening, standing off the side."""
    x = side * (HALF + depth / 2 - 0.006)
    outer = [(x, y0 - bar, z0 - bar), (x, y0 - bar, z1 + bar), (x, y1 + bar * 1.3, z1 + bar), (x, y1 + bar * 1.3, z0 - bar)]
    inner = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]
    faces = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
    k.lay(k.emit(outer + inner, faces, mat, solid=depth, sharp=40))


def shut_line(k, side, z0, z1, y0, y1, width=0.012):
    for size, at in (on_side(side, 0.012, y0, y0 + width, z0, z1, -0.006), on_side(side, 0.012, y1 - width, y1, z0, z1, -0.006),
                     on_side(side, 0.012, y0, y1, z0, z0 + width, -0.006), on_side(side, 0.012, y0, y1, z1 - width, z1, -0.006)):
        k.lay(k.box(size, at, "vent", bevel=0))


def ribbon(k, side, z0, z1, lower, upper, mat, steps=18, off=0.007):
    """A graphic laid flat on the side between the lines lower(z) and upper(z)."""
    x = side * (HALF + off)
    verts, faces = [], []
    for i in range(steps + 1):
        z = z0 + (z1 - z0) * i / steps
        verts += [(x, lower(z), z), (x, upper(z), z)]
    for i in range(steps):
        a = 2 * i
        faces.append((a, a + 2, a + 3, a + 1))
    return k.lay(k.emit(verts, faces, mat, sharp=60))


def build(far=False):
    global FAR
    FAR = far
    k = CamperKit(seed=53, colours={"paint": 0xF4F4F1, "rim": 0x6E7378, "trim": 0x2B2E32, "seat": 0x57524C, "plate": 0xF2F2EE})
    k.low = far
    k.one = "far" if far else None

    # --- One wheel, front left (the far level: all four, plain) -----------------
    k.begin("wheel", (TRACK, TYRE, FRONT))
    if far:
        for x in (TRACK, -TRACK):
            for z in (FRONT, REAR):
                k.lathe([(0, -0.1), (TYRE, -0.08), (TYRE, 0.08), (0, 0.1)], (x, TYRE, z), "rubber", axis="x", seg=7, sharp=50)
    else:
        k.road_wheel((TRACK, TYRE, FRONT), radius=TYRE, width=0.225, rim=0.205, spokes=6, seg=16, gap=0.05)

    # --- The cab ---------------------------------------------------------------
    cab = CabBody(k, CAB_TOP, CAB_BELT, CAB_LO, CAB_WIDTH, roof=2.06, roof_half=0.88, arches=[(FRONT, 0.45)],
                  also=(SEAM, CAB_GLASS[0], CAB_GLASS[1], 3.38, 3.45) if not far else (SEAM,))
    if far:
        arch = [round(FRONT + 0.45 * math.cos(math.pi * i / 2), 4) for i in range(3)]
        cab.stations = sorted({SEAM, 2.03, 2.93, 3.5, round(FRONT - 0.462, 4), round(FRONT + 0.462, 4)} | set(arch))
    k.begin("body")
    cab.shell(cab_finish)

    # --- The body and its cap ------------------------------------------------
    hab = loft_shell(k, hab_stations(far), lambda z: hab_ring(z, False), lambda z, row, side: hab_finish(z, row, side, False), front_end=False)
    loft_shell(k, cap_stations(far), lambda z: hab_ring(z, True), lambda z, row, side: hab_finish(z, row, side, True), back_end=False)
    # The body's front wall round the cab: from the body's outline at the seam
    # in to the cab's
    outer, inner = hab_ring(SEAM, False), cab.ring(SEAM)
    ring = lambda pts: [(x, y, SEAM) for x, y in pts] + [(-x, y, SEAM) for x, y in pts[-2:0:-1]]
    a, b = ring(outer), ring(inner)
    n = len(a)
    k.emit(a + b, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], "paint", sharp=30)

    # A dark moulding round the rear arch on each side
    if not far:
        for side in (-1, 1):
            arc = [(side * (HALF + 0.012), TYRE + 0.475 * math.sin(math.pi * i / 8), REAR + 0.475 * math.cos(math.pi * i / 8)) for i in range(9)]
            k.tube(arc, 0.022, "trim", seg=5)

    # A trim profile down the body's front edge, where it meets the cab
    if not far:
        for side in (-1, 1):
            k.box((0.03, 2.3, 0.03), (side * (HALF - 0.008), 0.45 + 1.15, SEAM + 0.008), "alu", bevel=0.008)

    # Under the floor: the chassis frame, the tanks and the rear axle
    k.box((1.0, 0.2, 5.2), (0, 0.36, -0.35), "chassis", bevel=0)
    if not far:
        # the fuel tank, the grey-water tank and the gas locker's box under the floor
        k.box((0.7, 0.24, 0.9), (-0.45, 0.33, -0.3), "chassis", bevel=0.03)
        k.box((0.8, 0.22, 0.7), (0.5, 0.34, 0.45), "chassis", bevel=0.03)
        k.box((0.5, 0.18, 0.5), (0.6, 0.36, -2.6), "chassis", bevel=0.02)
        k.rod((-TRACK + 0.1, TYRE, REAR), (TRACK - 0.1, TYRE, REAR), 0.045, "chassis", seg=8)

    if not far:
        # Cab: shut lines of the doors and the bonnet, door handles, wipers
        for side in (-1, 1):
            for z, top in ((2.62, 6.6), (1.42, 7.0)):
                cab.patch(z - 0.005, z + 0.005, 2.4, top, "vent", sides=(side,), lift=-0.004)
            k.box((0.024, 0.026, 0.14), cab.point(1.62, 5.45, side, 0.008), "trim", bevel=0.006)
        cab.patch(3.02, 3.035, 7.4, 10.0, "vent", lift=-0.004)
        for x in (-0.18, 0.42):
            k.beam((x - 0.32, 1.255, 2.965), (x + 0.32, 1.27, 2.955), (0.018, 0.02), "trim", bevel=0)
        # The nose: grille, the bumper's intake, a blank plate, the tow eye cover
        cab.patch(3.43, 3.5, 8.85, 10.0, "trim")
        for z in (3.448, 3.47, 3.49):
            cab.patch(z, z + 0.007, 8.95, 10.0, "chassis", lift=0.014, thick=0.008)
        cab.patch(3.31, 3.5, 6.75, 8.85, "trim", lift=0.003, thick=0.006)
        cab.plate(1, (0, 0.43), (1.1, 0.12), "vent")
        cab.plate(1, (0, 0.56), (0.52, 0.11), "plate", out=0.01)
        # Mirrors on arms, out past the body's sides
        for side in (-1, 1):
            root = cab.point(2.68, 6.2, side)
            tip = Vector((side * 1.22, 1.62, 2.78))
            k.beam(root, tip, (0.035, 0.03), "trim", bevel=0)
            k.beam(root + Vector((0, -0.14, -0.02)), tip + Vector((0, -0.12, 0)), (0.03, 0.025), "trim", bevel=0)
            x = side * 1.27
            k.loft([(2.74, 1.38, 1.8, 0.07, 2.6, 2.6, 0.5, 1, 1, x), (2.77, 1.36, 1.83, 0.09, 3, 3, 0.5, 1, 1, x), (2.82, 1.36, 1.83, 0.09, 3, 3, 0.5, 1, 1, x),
                    (2.86, 1.38, 1.8, 0.06, 2.6, 2.6, 0.5, 1, 1, x)], "trim", ring=12, steps=1)
            # the glass of the mirror facing back
            k.box((0.15, 0.4, 0.01), (x, 1.595, 2.735), "chrome", bevel=0)
    else:
        for side in (-1, 1):
            k.box((0.16, 0.44, 0.13), (side * 1.25, 1.6, 2.8), "trim", bevel=0)

    # The body's back: bumper, lamps' housing, a blank plate, the ladder
    k.box((2.2, 0.22, 0.1), (0, 0.52, TAIL - 0.03), "trim", bevel=0.03 if not far else 0)
    # The back window, beside the ladder, in its dark frame (the back was one bare white panel, as a wall is)
    # and the side's grey sweep carried across under it
    for x0, x1, y0, y1, off, mat in ((-1.0, 1.0, 1.06, 1.28, 0.012, "graphic"), (-0.01, 0.85, 1.51, 2.13, 0.014, "trim"), (0.03, 0.81, 1.55, 2.09, 0.026, "glass_far")):
        k.emit([(x1, y0, TAIL - off), (x0, y0, TAIL - off), (x0, y1, TAIL - off), (x1, y1, TAIL - off)], [(0, 1, 2, 3)], mat, flat=True)
    if not far:
        k.lay(k.box((0.52, 0.11, 0.012), (0, 0.52, TAIL - 0.085), "plate", bevel=0))
        # A third brake lamp under the roof edge (lit with the rear indicators' brake)
        k.lay(k.box((0.56, 0.08, 0.02), (0, ROOF - 0.12, TAIL - 0.01), "trim", bevel=0))
        # a seam across the back over the bumper, and the apron under it
        k.lay(k.box((2.2, 0.012, 0.012), (0, 0.98, TAIL - 0.001), "vent", bevel=0))
        # The ladder up the back, on the right, and over the roof edge
        for x in (-0.68, -0.3):
            k.tube([(x, 0.9, TAIL - 0.1), (x, ROOF - 0.1, TAIL - 0.1), (x, ROOF + 0.05, TAIL - 0.04), (x, ROOF + 0.06, TAIL + 0.12)], 0.016, "alu", seg=6)
            for y in (1.0, 2.0, ROOF - 0.15):
                k.beam((x, y, TAIL - 0.1), (x, y, TAIL + 0.002), (0.035, 0.035), "alu", bevel=0)
                k.lay(k.box((0.07, 0.09, 0.012), (x, y, TAIL - 0.005), "trim", bevel=0))
        for i in range(6):
            y = 1.1 + i * 0.28
            k.beam((-0.68, y, TAIL - 0.1), (-0.3, y, TAIL - 0.1), (0.022, 0.03), "alu", bevel=0)
        # Rear corner trims, up the rounded edges
        for side in (-1, 1):
            k.cylinder(0.024, ROOF - 0.62, (side * (HALF - 0.035), 0.62 + (ROOF - 0.62) / 2 - 0.05, TAIL + 0.012), "alu", seg=6)

    # The sides: windows in their frames, the door, the lockers, the graphic
    for side in (-1, 1):
        if not far:
            for z0, z1, s in WINDOWS:
                if s == side:
                    frame(k, side, z0, z1, WIN_LO, WIN_HI)
            # Under the roof edge, a rain rail
            k.lay(k.box(*on_side(side, 0.03, ROOF - 0.2, ROOF - 0.17, -3.42, SEAM), "trim", bevel=0.006))
            # The garage locker at the back, and its lock
            shut_line(k, side, -3.3, -2.35, 0.62, 1.2)
            k.box(*on_side(side, 0.03, 1.08, 1.12, -2.48, -2.38), "trim", bevel=0.006)
        # The graphic: a soft grey sweep from the back, thinning forward, and
        # a darker line along its top
        rear_end = TAIL + 0.07
        front_end = 0.9 if side == 1 else DOOR[0] - 0.08
        steps = 5 if far else 14

        def thick(z):
            t = (z - rear_end) / (1.0 - rear_end)
            return 0.4 * max(0.0, 1 - t) ** 1.7 + 0.02
        ribbon(k, side, rear_end, front_end, lambda z: 0.84, lambda z: 0.84 + thick(z), "graphic", steps=steps, off=0.035 if far else 0.007)
        if not far:
            ribbon(k, side, rear_end, front_end - 0.25, lambda z: 0.86 + thick(z), lambda z: 0.89 + thick(z) * 1.05, "graphic_dark", steps=steps)
            # and one band under the roof edge from the back
            ribbon(k, side, rear_end, -0.6, lambda z: 2.2 - 0.05 * (z - rear_end) / 2.9, lambda z: 2.33 - 0.09 * (z - rear_end) / 2.9, "graphic", steps=6)
        if side == 1 and not far:
            # The fridge's two vents and the filler cap, on the road side
            for y0, y1 in ((0.95, 1.25), (1.98, 2.1)):
                k.box(*on_side(side, 0.02, y0, y1, -0.4, -0.14), "trim", bevel=0.008)
                for i in range(3):
                    y = y0 + (y1 - y0) * (i + 1) / 4
                    k.box(*on_side(side, 0.012, y - 0.008, y + 0.008, -0.385, -0.155, 0.024), "plastic", bevel=0)
            k.box(*on_side(side, 0.02, 0.95, 1.07, 1.12, 1.24), "trim", bevel=0.008)

    # The door on the right, its window, handle and the step under it
    if not far:
        frame(k, -1, DOOR_WINDOW[0], DOOR_WINDOW[1], WIN_LO, WIN_HI, bar=0.035)
        shut_line(k, -1, DOOR[0], DOOR[1], 0.52, 2.38)
        k.box(*on_side(-1, 0.04, 1.15, 1.21, 0.18, 0.27), "trim", bevel=0.008)
        k.box(*on_side(-1, 0.025, 0.95, 1.1, 0.2, 0.25), "trim", bevel=0.006)
        k.box((0.26, 0.04, 0.6), (-(HALF - 0.02), 0.36, 0.0), "trim", bevel=0.006)
        k.box((0.04, 0.06, 0.64), (-(HALF + 0.11), 0.36, 0.0), "alu", bevel=0.006)
        for z in (-0.24, 0.24):
            k.box((0.22, 0.1, 0.04), (-(HALF - 0.05), 0.42, z), "chassis", bevel=0)
        # grab handle beside the door
        k.tube([(-(HALF + 0.005), 1.05, 0.4), (-(HALF + 0.05), 1.1, 0.4), (-(HALF + 0.05), 1.75, 0.4), (-(HALF + 0.005), 1.8, 0.4)], 0.014, "trim", seg=6)
    else:
        k.box((0.012, 1.86, 0.64), (-(HALF + 0.035), 1.45, 0.0), "trim", bevel=0)
        # the windows as dark panes on the side
        for z0, z1, s in WINDOWS + [(DOOR_WINDOW[0], DOOR_WINDOW[1], -1)]:
            k.lay(k.box(*on_side(s, 0.02, WIN_LO - 0.03, WIN_HI + 0.04, z0 - 0.03, z1 + 0.03, 0.05), "glass_far", bevel=0))

    # The awning's case along the right, high up, on its brackets
    awning = (-2.5, 1.2)
    if far:
        k.box((0.13, 0.12, awning[1] - awning[0]), (-(HALF + 0.07), 2.6, sum(awning) / 2), "alu", bevel=0)
    else:
        mid, length = sum(awning) / 2, awning[1] - awning[0]
        k.loft([(awning[0], 2.53, 2.67, 0.07, 2.2, 3.2, 0.55, 0.85, 1, -(HALF + 0.075)), (awning[1], 2.53, 2.67, 0.07, 2.2, 3.2, 0.55, 0.85, 1, -(HALF + 0.075))],
               "alu", ring=12, steps=1)
        for z in awning:
            k.box((0.15, 0.15, 0.04), (-(HALF + 0.075), 2.6, z + (0.018 if z < mid else -0.018)), "trim", bevel=0.01)
        for z in (mid - length * 0.38, mid, mid + length * 0.38):
            k.box(*on_side(-1, 0.04, 2.5, 2.7, z - 0.04, z + 0.04), "trim", bevel=0.006)

    # The roof: a skylight over the lounge, a small one at the back, the solar
    # panel on its feet
    if far:
        k.box((0.8, 0.12, 0.7), (0.15, ROOF + 0.07, -0.25), "plastic", bevel=0)
        k.box((1.05, 0.06, 0.7), (-0.2, ROOF + 0.06, -1.75), "solar", bevel=0)
    else:
        k.box((0.86, 0.06, 0.76), (0.15, ROOF + 0.045, -0.25), "trim", bevel=0.01)
        k.box((0.74, 0.13, 0.64), (0.15, ROOF + 0.11, -0.25), "plastic", bevel=0.035)
        k.box((0.46, 0.05, 0.46), (-0.4, ROOF + 0.04, -2.55), "trim", bevel=0.01)
        k.box((0.38, 0.06, 0.38), (-0.4, ROOF + 0.08, -2.55), "plastic", bevel=0.02)
        k.box((1.1, 0.035, 0.72), (-0.2, ROOF + 0.085, -1.7), "solar", bevel=0.004)
        for x in (-0.75, 0.35):
            k.box((0.03, 0.05, 0.76), (x, ROOF + 0.085, -1.7), "alu", bevel=0)
        for z in (-2.06, -1.34):
            k.box((1.13, 0.05, 0.03), (-0.2, ROOF + 0.085, z), "alu", bevel=0)
        for x in (-0.47, -0.2, 0.07):
            k.box((0.012, 0.012, 0.7), (x, ROOF + 0.105, -1.7), "alu", bevel=0)

    # --- Inside (seen through the glass) ------------------------------------
    if not far:
        for x in (-0.48, 0.48):
            k.box((0.3, 0.3, 0.36), (x, 0.65, 1.82), "vent", bevel=0)
            k.box((0.52, 0.14, 0.5), (x, 0.88, 1.84), "seat", bevel=0)
            k.box((0.52, 0.72, 0.15), (x, 1.3, 1.56), "seat", rot=(-0.2, 0, 0), bevel=0)
            k.box((0.28, 0.2, 0.12), (x, 1.78, 1.47), "seat", rot=(-0.2, 0, 0), bevel=0)
            for a in (-0.28, 0.28):
                k.box((0.05, 0.05, 0.36), (x + a, 1.06, 1.76), "seat", bevel=0)
        k.panel([(2.6, 0.9), (2.6, 1.08), (2.68, 1.17), (2.9, 1.2), (2.9, 0.9)], 0.0, 1.74, "dash_top", bevel=0)
        # the binnacle in front of the wheel
        k.box((0.36, 0.1, 0.16), (0.48, 1.2, 2.66), "trim", bevel=0)
        # The wheel on the left, leaning back toward the driver, and its column
        centre = Vector((0.48, 1.3, 2.42))
        tilt = math.radians(55)
        rim = []
        for i in range(13):
            a = 2 * math.pi * i / 12
            rim.append(tuple(centre + Vector((math.cos(a) * 0.19, math.sin(a) * 0.19 * math.sin(tilt), -math.sin(a) * 0.19 * math.cos(tilt)))))
        k.tube(rim, 0.018, "vent", seg=4, cap=False)
        k.rod(tuple(centre), (0.48, 1.08, 2.66), 0.03, "vent", seg=8)
        k.beam(tuple(centre + Vector((-0.17, 0, 0))), tuple(centre + Vector((0.17, 0, 0))), (0.03, 0.02), "vent", bevel=0)
        # The living area: the dinette behind the cab, the lockers over it all,
        # the kitchen block on the left and the bed at the back
        k.box((0.78, 0.04, 0.66), (0.55, 1.12, 0.78), "interior", bevel=0)
        k.rod((0.55, 0.47, 0.78), (0.55, 1.1, 0.78), 0.03, "steel", seg=6)
        for z, lean in ((0.2, -0.12),):
            k.box((1.0, 0.18, 0.46), (0.6, 0.86, z), "seat", bevel=0)
            k.box((1.0, 0.55, 0.12), (0.6, 1.18, z - math.copysign(0.24, lean)), "seat", rot=(lean, 0, 0), bevel=0)
        for side in (-1, 1):
            k.box((0.34, 0.42, 3.6), (side * (HALF - 0.25), 2.44, -1.5), "interior", bevel=0)
        k.box((0.6, 0.46, 0.76), (HALF - 0.32, 0.69, -0.6), "interior", bevel=0)
        k.box((2.2, 0.2, 1.5), (0, 0.95, -2.7), "interior", bevel=0)
        k.box((2.12, 0.14, 1.44), (0, 1.12, -2.7), "seat", bevel=0)
        # The lining of the walls, but for the windows (so the near side stays see-through to the far side's windows, which
        # are glass drawn solid from inside), the back wall, the ceiling and the cab's door cards
        # (flat quads, drawn from both sides: a quad is two triangles where a box is twelve)
        def span(side, z0, z1, y0, y1, x):
            k.emit([(side * x, y0, z0), (side * x, y0, z1), (side * x, y1, z1), (side * x, y1, z0)], [(0, 1, 2, 3)], "lining", flat=True)
        for side, wins in ((1, ((0.38, 1.12), (-1.02, -0.5), (-2.92, -2.05))), (-1, ((0.52, 1.12), (-0.17, 0.19), (-2.92, -2.05)))):
            span(side, -3.42, 1.26, 0.92, WIN_LO, HALF - 0.05)
            span(side, -3.42, 1.26, WIN_HI, 2.62, HALF - 0.05)
            edge = 1.26
            for w0, w1 in sorted(wins, reverse=True):
                if edge - w1 > 0.02:
                    span(side, w1, edge, WIN_LO, WIN_HI, HALF - 0.05)
                edge = w0
            if edge + 3.42 > 0.02:
                span(side, -3.42, edge, WIN_LO, WIN_HI, HALF - 0.05)
            span(side, 1.3, 2.7, 0.92, 1.2, 0.96)
            span(side, 1.3, CAB_GLASS[0], 1.2, 1.95, 0.96)
            span(side, CAB_GLASS[1], 2.7, 1.2, 1.45, 0.96)
            # The cab door's card: a panel with its pocket
            k.emit([(side * 0.95, 0.97, 1.5), (side * 0.95, 0.97, 2.5), (side * 0.95, 1.1, 2.5), (side * 0.95, 1.1, 1.5)], [(0, 1, 2, 3)], "door_card", flat=True)
            # The curtains of the windows, drawn back to one side
            for w0, w1 in wins:
                if side < 0 and w0 < 0 < w1:
                    continue
                k.curtain(side, w1 - (w1 - w0) * 0.4, w1 - 0.02, WIN_LO + 0.03, WIN_HI - 0.03, HALF - 0.075, folds=1, depth=0.05)
        # The entrance door's card, on the right
        k.emit([(-(HALF - 0.062), 0.95, DOOR[0] + 0.03), (-(HALF - 0.062), 0.95, DOOR[1] - 0.03), (-(HALF - 0.062), 1.25, DOOR[1] - 0.03), (-(HALF - 0.062), 1.25, DOOR[0] + 0.03)], [(0, 1, 2, 3)], "door_card", flat=True)
        w = HALF - 0.07
        k.emit([(-w, 0.55, TAIL + 0.06), (w, 0.55, TAIL + 0.06), (w, 2.55, TAIL + 0.06), (-w, 2.55, TAIL + 0.06)], [(0, 1, 2, 3)], "lining", flat=True)
        k.emit([(-w, 2.66, -3.42), (w, 2.66, -3.42), (w, 2.66, 1.2), (-w, 2.66, 1.2)], [(0, 1, 2, 3)], "lining", flat=True)

    # --- Lamps ----------------------------------------------------------------
    k.begin("headlights")
    cab.patch(3.34, 3.49, 7.0, 8.65, "headlight", lift=0.012, thick=0.006)
    if not far:
        # the lamp's inner split: a dark bar between the main and the dipped reflector
        cab.patch(3.35, 3.48, 7.75, 7.9, "trim", lift=0.018, thick=0.006)
    # Tall clusters at the back corners of the bumper
    k.begin("taillights")
    for side in (-1, 1):
        # upright clusters on the back wall's lower corners, over the bumper
        k.lay(k.box((0.16, 0.38, 0.02), (side * 0.97, 0.86, TAIL - 0.012), "taillight", bevel=0))
        if not far:
            # a marker lamp high on each back corner
            k.lay(k.box((0.12, 0.06, 0.02), (side * (HALF - 0.14), ROOF - 0.14, TAIL - 0.008), "taillight", bevel=0))
            # the amber section of the cluster (the brake section, a node of its own, blinks for both)
            k.lay(k.box((0.14, 0.08, 0.02), (side * 0.97, 0.74, TAIL - 0.03), "indicator", bevel=0))
    for name, side in (("indicator_fl", 1), ("indicator_fr", -1)):
        k.begin(name, tuple(cab.point(3.22, 5.6, side)))
        cab.patch(3.16, 3.28, 5.0, 6.4, "indicator", sides=(side,))
    for name, side in (("indicator_rl", 1), ("indicator_rr", -1)):
        k.begin(name, (side * 0.97, 0.86, TAIL - 0.02))
        k.lay(k.box((0.14, 0.1, 0.02), (side * 0.97, 0.96, TAIL - 0.03), "brake", bevel=0))


    if not far:
        for name in ("lining", "door_card", "curtain"):
            k.material(name).use_backface_culling = False
        for mat, alpha in GLASS_ALPHA.items():
            glass = k.material(mat)
            glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = alpha
            glass.surface_render_method = "BLENDED"
            glass.use_backface_culling = True
    name = "camper_far" if far else "camper"
    k.finish(os.path.join(OUT_DIR, f"{name}.glb"), budget=1250 if far else 7720, alone=("wheel",), unit=0.001)
    if not far:
        preview(k, "camper", height=1.3)


build()
build(far=True)
