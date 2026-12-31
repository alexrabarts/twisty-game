# The roadworks' road roller (js/world/roadworks.js, `roller`): a ride-on tandem roller of about 2.5 t with a drum at
# each end, into assets/roadworks/roller.glb at three levels.
#
#   lod0   the drums as open steel shells, streaked from the road, with their dished webs, hub motors and bolts; the
#          yoke plates that hang each drum from the frame, with the hoses down their slots; the scrapers and the water
#          bars with their nozzles; the yellow frame in two halves and the joint between them; the sloping hood with
#          its louvres, latch and exhaust; the front panel with its lamps; the platform with its steps; the console,
#          wheel and travel lever; the seat with its arms and belt; the grab rails; the water tank behind; the bent
#          roll bar with its hinges and beacon
#   lod1   the same outline with the small parts left out
#   lod2   the masses only
#
# Shaped after photographs of rollers of this size, whose drums are 0.7 m across on a wheelbase of 1.7 m. Each level is
# one node `roller_lodN` under its group (roadworks_kit.py: colours in the vertex colours) and stays inside the
# procedural piece's box, which the physics and the layout read. No maker's name, logo or lettering anywhere.
#
#   blender --background --factory-startup --python tools/blender/roadworks_roller.py
#
# TWISTY_ROLLER_OUT=<file.glb> writes a candidate build there; TWISTY_PREVIEW=<dir> renders lod0 from four sides.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bike_kit  # noqa: E402
import common  # noqa: E402
import roadworks_kit as rk  # noqa: E402
from car_kit import CarKit  # noqa: E402

OUT = os.environ.get("TWISTY_ROLLER_OUT") or os.path.join(common.ASSETS, "roadworks", "roller.glb")
BOX = {"x": (-0.6, 0.6), "y": (0.01, 2.25), "z": (-1.12, 1.12)}
BUDGET = {"lod0": 15500, "lod1": 3200, "lod2": 520}
MAX_BYTES = 445_000

rk.MATERIALS["paint"] = (0xE7A20E, 0.36, 0.0)
OWN = {
    "hood": (0x33383C, "plastic"),
    "drum": (0x8A8178, "metal"), "drum_pale": (0x958C82, "metal"), "drum_dark": (0x7B7269, "metal"), "tar": (0x2B2826, "plastic"),
    "bolt": (0x9A9EA2, "metal"), "hose": (0x17181A, "plastic"), "floor": (0x24272A, "plastic"), "belt": (0xE0661A, "plastic"),
    "red": (0xC4161C, "plastic"),
}
rk.FINISHES.update(OWN)
for name, (colour, _) in OWN.items():
    bike_kit.MATERIALS.setdefault("rw_" + name, (colour, 0.5, 0.0))

R = 0.37            # the drum
CY = 0.38
AXLE = 0.75
HALF = 0.525        # half the drum's width
STREAKS = ("rw_drum", "rw_drum_pale", "rw_drum", "rw_drum_dark", "rw_drum", "rw_drum_pale", "rw_drum_dark", "rw_drum")


def arc(cy, cz, r, a0, a1, n):
    """Points (z, y) round (cz, cy), angles in degrees from +z up to +y."""
    return [(cz + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


class Roller:
    def __init__(self, k, d):
        self.k, self.d = k, d
        self.bevel = 0.008 if d == 0 else 0

    def box(self, size, at, finish, bevel=None, **kw):
        return self.k.box(size, at, "rw_" + finish, bevel=self.bevel if bevel is None else bevel, **kw)

    def build(self):
        self.k.begin(f"lod{self.d}")
        for end in (-1, 1):
            self.drum(end)
            self.frame(end)
        self.hood()
        self.platform()
        self.bar()

    # The steel shell, open at its ends to a dished web that carries the hub motor
    def drum(self, end):
        k, d = self.k, self.d
        z = end * AXLE
        seg = (32, 18, 12)[d]
        if d == 2:
            k.cylinder(R, 2 * HALF, (0, CY, z), "rw_drum", axis="x", seg=seg, sharp=50)
            for side in (-1, 1):
                k.cylinder(0.27, 0.03, (side * (HALF + 0.015), CY, z), "rw_paint", axis="x", seg=8)
            return
        # Streaks round the drum where the road has polished or tarred it, no two alike
        edges = [-HALF, HALF] if d else [-HALF, -0.47, -0.36, -0.2, -0.13, 0.05, 0.19, 0.34, HALF]
        for i in range(len(edges) - 1):
            a, b = edges[i], edges[i + 1]
            finish = "rw_drum" if d else STREAKS[(i + (3 if end > 0 else 0)) % len(STREAKS)]
            k.lathe([(R, a), (R, b)], (0, CY, z), finish, axis="x", seg=seg, sharp=60)
        for side in (-1, 1):
            # (from the shell's edge in to the web: the rim, the inside of the shell, the web's dish)
            rim = [(R, side * HALF), (R - 0.022, side * HALF), (R - 0.03, side * (HALF - 0.1))]
            web = [(R - 0.03, side * (HALF - 0.1)), (0.24, side * (HALF - 0.1)), (0.2, side * (HALF - 0.075)), (0.13, side * (HALF - 0.075)), (0, side * (HALF - 0.075))]
            for profile, finish in ((rim, "rw_tar" if d == 0 else "rw_drum_dark"), (web, "rw_paint")):
                self.outward(k.lathe(profile, (0, CY, z), finish, axis="x", seg=seg, sharp=40), side, (0, CY, z), finish != "rw_paint")
            k.cylinder(0.1, 0.07, (side * (HALF - 0.04), CY, z), "rw_trim", axis="x", seg=(16, 8)[d])
            if d == 0:
                for n in range(8):
                    a = math.pi * (n + 0.5) / 4
                    k.cylinder(0.014, 0.016, (side * (HALF - 0.067), CY + 0.165 * math.sin(a), z + 0.165 * math.cos(a)), "rw_bolt", axis="x", seg=5)

    def outward(self, obj, side, centre, shell):
        """Turns a lathe's open skin so that it is seen from outside the machine: the web looks out along x, the inside
        of the shell looks in toward the axle."""
        if obj is None:
            return
        score = 0.0
        for p in obj.data.polygons:
            c, n = rk.game(p.center), rk.game(p.normal)
            if shell and abs(n.x) < 0.5:
                score += (n.y * (centre[1] - c.y) + n.z * (centre[2] - c.z)) * p.area
            else:
                score += n.x * side * p.area
        if score < 0:
            obj.data.flip_normals()

    # One half of the frame: over its drum, and down between the drums; the yokes; the scraper and the water bar
    def frame(self, end):
        k, d = self.k, self.d
        z = lambda v: end * v  # noqa: E731
        steps = (8, 4, 2)[d]
        # The side view: the box between the drums with its corner cut, the arch round the drum, the beam over it
        reach = arc(CY, AXLE, R + 0.04, 180 - 12, 78, steps)
        side = [(0.035, 0.3), (0.3, 0.3)] + [p for p in reach if p[1] < 0.8] + [(0.96, 0.8), (1.1, 0.8), (1.1, 0.93), (0.035, 0.93)]
        outline = [(z(a), y) for a, y in side]
        k.panel(outline, 0, 0.98, "rw_paint", bevel=self.bevel)
        if d == 2:
            for s in (-1, 1):
                self.box((0.03, 0.6, 0.26), (s * 0.56, 0.69, z(AXLE)), "paint")
            return
        for s in (-1, 1):
            # The yoke: a plate from the frame's top down to the hub, its foot round, on two blocks
            foot = arc(CY, AXLE, 0.14, 200, 340, (8, 4)[d])
            ring = [(z(a), y) for a, y in foot]
            hull = [(z(AXLE - 0.2), 0.92), (z(AXLE - 0.2), 0.7), (z(AXLE - 0.14), 0.6)] + ring + [(z(AXLE + 0.14), 0.6), (z(AXLE + 0.2), 0.7), (z(AXLE + 0.2), 0.92)]
            k.panel(hull, s * 0.556, 0.026, "rw_paint", bevel=0.005 if d == 0 else 0)
            for dz in (-0.13, 0.13):
                self.box((0.07, 0.1, 0.07), (s * 0.515, 0.86, z(AXLE + dz)), "trim", bevel=0)
            k.cylinder(0.075, 0.03, (s * 0.576, CY, z(AXLE)), "rw_trim", axis="x", seg=(14, 8)[d])
            if d == 0:
                k.cylinder(0.035, 0.01, (s * 0.594, CY, z(AXLE)), "rw_bolt", axis="x", seg=5)
                for a in range(6):
                    t = math.pi * (a + 0.5) / 3
                    k.cylinder(0.011, 0.01, (s * 0.574, CY + 0.105 * math.sin(t), z(AXLE) + 0.105 * math.cos(t)), "rw_bolt", axis="x", seg=5)
                # The mount's four big bolts, the slot between them and the hoses that run down it to the motor
                for dz in (-0.155, 0.155):
                    for y in (0.76, 0.87):
                        k.cylinder(0.024, 0.014, (s * 0.576, y, z(AXLE + dz)), "rw_bolt", axis="x", seg=8)
                self.box((0.014, 0.24, 0.17), (s * 0.5745, 0.73, z(AXLE)), "vent", bevel=0)
                for n, dz in enumerate((-0.045, 0.0, 0.045)):
                    k.tube([(s * 0.572, 0.84, z(AXLE + dz)), (s * 0.587, 0.77, z(AXLE + dz)), (s * 0.587, 0.62, z(AXLE + dz * 0.9)), (s * 0.584, 0.5, z(AXLE + dz * 0.6)), (s * 0.58, 0.44, z(AXLE + dz * 0.5))],
                           0.011, "rw_hose", seg=5, smooth=2)
                    k.cylinder(0.014, 0.03, (s * 0.584, 0.665, z(AXLE + dz * 0.95)), "rw_bolt", seg=5)
                # A lifting eye on the frame, a tie-down ring low on the box between the drums
                k.lathe([(0.018, -0.008), (0.036, -0.008), (0.036, 0.008), (0.018, 0.008), (0.018, -0.008)], (s * 0.503, 0.86, z(0.42)), "rw_trim", axis="x", seg=12)
                self.box((0.012, 0.12, 0.16), (s * 0.495, 0.42, z(0.16)), "paint", bevel=0.004)
                for dz in (-0.055, 0.055):
                    for y in (0.38, 0.46):
                        k.cylinder(0.009, 0.01, (s * 0.504, y, z(0.16 + dz)), "rw_bolt", axis="x", seg=5)
        # The scraper across the drum's outer face on its beam, and the one on its inner face
        for at, y, lean in ((1.035, 0.68, 0.5), (0.45, 0.7, -0.5)) if d == 0 else ((1.035, 0.68, 0.5),):
            self.box((1.03, 0.05, 0.03), (0, y, z(at)), "paint", bevel=0.004)
            if d == 0:
                self.box((1.03, 0.09, 0.012), (0, y - 0.035, z(at - 0.055 * (1 if lean > 0 else -1))), "rubber", rot=(end * lean, 0, 0), bevel=0)
        if d == 0:
            for s in (-0.42, 0.42):
                self.box((0.04, 0.14, 0.03), (s, 0.74, z(1.055)), "trim", bevel=0)
            # The water bar over the drum with its nozzles
            k.tube([(-0.47, 0.765, z(1.0)), (0.47, 0.765, z(1.0))], 0.012, "rw_hose", seg=8)
            for n in range(5):
                k.cylinder(0.012, 0.03, (-0.4 + 0.2 * n, 0.748, z(0.995)), "rw_chev_yellow", seg=6)
        # The panel across the end with its lamps
        y = 0.865
        self.box((0.92, 0.12, 0.014), (0, y, z(1.105)), "paint", bevel=0.004 if d == 0 else 0)
        for s in (-1, 1):
            if d == 0:
                self.box((0.23, 0.09, 0.004), (s * 0.31, y, z(1.112)), "trim", bevel=0)
                for n, (dx, r) in enumerate(((0.05, 0.034), (-0.04, 0.028))):
                    finish = ("lamp", "amber")[n] if end > 0 else ("tail", "amber")[n]
                    k.lathe([(0, -0.004), (r + 0.006, -0.004), (r + 0.006, 0.0), (r, 0.002), (r, 0.0005), (0, 0.004)], (s * (0.31 + dx), y, z(1.1155)), "rw_" + finish,
                            axis="z", seg=14)
            else:
                self.box((0.18, 0.06, 0.004), (s * 0.31, y, z(1.114)), "lamp" if end > 0 else "tail", bevel=0)

    # The joint between the two halves, and the hood over the engine in front
    def hood(self):
        k, d = self.k, self.d
        if d < 2:
            k.cylinder(0.09, 0.5, (0, 0.58, 0), "rw_trim", seg=(16, 8)[d])
            self.box((0.6, 0.06, 0.07), (0, 0.42, 0), "trim", bevel=0)
            self.box((0.6, 0.06, 0.07), (0, 0.74, 0), "trim", bevel=0)
        if d == 0:
            for s in (-1, 1):
                # The steering ram's end and two hoses that loop across the joint
                k.rod((s * 0.3, 0.52, -0.05), (s * 0.3, 0.52, 0.05), 0.03, "rw_bolt", seg=10)
                k.tube([(s * 0.42, 0.62, -0.05), (s * 0.455, 0.55, 0), (s * 0.42, 0.62, 0.05)], 0.016, "rw_hose", seg=6, smooth=4)
        # The hood: highest by the console, down to a rounded nose over the front panel
        low = 0.935
        sections = [(0.1, low, 1.2, 0.44, 5, 7, 0.4, 0.92, 1), (0.16, low, 1.27, 0.465, 5, 7, 0.4, 0.9, 1), (0.45, low, 1.265, 0.475, 5, 7, 0.4, 0.88, 1),
                    (0.75, low, 1.2, 0.47, 5, 7, 0.4, 0.86, 1), (0.98, low, 1.1, 0.455, 4.5, 7, 0.4, 0.84, 1), (1.06, low, 1.04, 0.44, 4, 7, 0.4, 0.8, 1), (1.095, low, 0.985, 0.42, 3, 6, 0.4, 0.8, 1)]
        if d == 2:
            sections = sections[1::2]
        k.loft(sections, "rw_hood", ring=(20, 14, 8)[d], steps=(2, 1, 1)[d], sharp=32)
        if d == 2:
            return
        if d == 0:
            for s in (-1, 1):
                # The louvres in the side: a frame proud of the hood round its slats
                x = s * 0.478
                self.box((0.016, 0.24, 0.44), (x - s * 0.006, 1.075, 0.43), "vent", bevel=0)
                for n in range(8):
                    self.box((0.018, 0.012, 0.42), (x + s * 0.004, 0.978 + 0.028 * n, 0.43), "hood", rot=(0, 0, -s * 0.5), bevel=0)
                for y in (0.95, 1.2):
                    self.box((0.022, 0.018, 0.46), (x + s * 0.004, y, 0.43), "hood", bevel=0.003)
                for z in (0.2, 0.66):
                    self.box((0.022, 0.268, 0.018), (x + s * 0.004, 1.075, z), "hood", bevel=0.003)
                self.box((0.014, 0.05, 0.03), (s * 0.476, 0.99, 0.86), "trim", bevel=0.003)
            # The bonnet's raised middle, its handle, the exhaust's outlet beside it and the fuel cap
            k.loft([(0.2, 1.24, 1.284, 0.2, 4, 4), (0.5, 1.24, 1.282, 0.24, 4, 4), (0.8, 1.16, 1.205, 0.28, 4, 4), (0.97, 1.08, 1.125, 0.26, 4, 4)], "rw_hood", ring=12, steps=2, sharp=32)
            k.tube([(-0.07, 1.0, 1.085), (-0.06, 1.0, 1.108), (0.06, 1.0, 1.108), (0.07, 1.0, 1.085)], 0.009, "rw_trim", seg=6, smooth=3)
            k.tube([(0.33, 1.2, 0.27), (0.33, 1.32, 0.27), (0.35, 1.36, 0.3)], 0.024, "rw_drum_dark", seg=10, smooth=3)
            k.cylinder(0.04, 0.03, (-0.32, 1.27, 0.25), "rw_trim", seg=14)

    # The platform, the console and the seat over the rear half, and the tank behind
    def platform(self):
        k, d = self.k, self.d
        # The floor with its sides, higher toward the seat
        self.box((0.9, 0.025, 0.47), (0, 0.948, -0.27), "floor", bevel=0)
        if d == 2:
            self.box((0.9, 0.24, 0.62), (0, 1.05, -0.77), "hood")
            self.box((0.44, 0.08, 0.4), (0, 1.22, -0.55), "seat")
            self.box((0.42, 0.4, 0.09), (0, 1.42, -0.76), "seat")
            self.box((0.36, 0.42, 0.14), (0, 1.16, 0.06), "trim")
            return
        for s in (-1, 1):
            side = [(-0.02, 0.945), (-0.02, 1.0), (-0.25, 1.0), (-0.42, 1.17), (-0.86, 1.17), (-0.9, 1.1), (-0.9, 0.945)]
            k.panel(side, s * 0.465, 0.05, "rw_hood", bevel=0.01 if d == 0 else 0)
        self.box((0.88, 0.2, 0.5), (0, 1.03, -0.66), "hood")
        # The tank behind, with its cap and a level glass
        self.box((0.94, 0.25, 0.17), (0, 1.065, -0.995), "hood", bevel=0.02 if d == 0 else 0)
        if d == 0:
            k.cylinder(0.05, 0.03, (0.28, 1.205, -0.995), "rw_trim", seg=16)
            self.box((0.03, 0.16, 0.008), (-0.36, 1.07, -1.082), "smoke", bevel=0)
            # Red and white bands across the back
            for n in range(6):
                self.box((0.09, 0.05, 0.008), (-0.225 + 0.09 * n, 1.02, -1.083), "red" if n % 2 else "plate", bevel=0)
            # Steps down each side: two treads in the frame, a rubber mat on the floor with its ribs
            for s in (-1, 1):
                self.box((0.06, 0.02, 0.24), (s * 0.515, 0.62, -0.2), "trim", bevel=0)
                for dz in (-0.11, 0.11):
                    self.box((0.05, 0.1, 0.012), (s * 0.512, 0.665, -0.2 + dz), "trim", bevel=0)
                self.box((0.006, 0.1, 0.2), (s * 0.492, 0.68, -0.2), "vent", bevel=0)
            for n in range(7):
                self.box((0.8, 0.008, 0.02), (0, 0.961, -0.1 - 0.05 * n), "rubber", bevel=0)
        # The seat: its pan, its back with bolsters, arms
        k.loft([(-0.74, 1.15, 1.24, 0.2, 3, 3), (-0.6, 1.14, 1.225, 0.23, 3, 3), (-0.4, 1.14, 1.23, 0.23, 3, 3), (-0.33, 1.15, 1.215, 0.2, 3, 3)], "rw_seat", ring=(14, 8)[d], steps=(2, 1)[d])
        k.loft([(1.2, -0.79, -0.7, 0.2, 3, 3), (1.35, -0.8, -0.69, 0.225, 3, 3), (1.5, -0.83, -0.73, 0.21, 3, 3), (1.6, -0.85, -0.77, 0.15, 3, 3)], "rw_seat", axis="y", ring=(14, 8)[d], steps=(2, 1)[d])
        if d == 0:
            for s in (-1, 1):
                k.tube([(s * 0.25, 1.33, -0.76), (s * 0.265, 1.37, -0.7), (s * 0.265, 1.375, -0.45)], 0.02, "rw_trim", seg=8, smooth=2)
            k.tube([(-0.235, 1.2, -0.68), (-0.12, 1.248, -0.6), (0.1, 1.25, -0.58), (0.235, 1.2, -0.68)], 0.012, "rw_belt", seg=6, smooth=3)
            self.box((0.05, 0.02, 0.035), (0.02, 1.258, -0.585), "bolt", bevel=0.003)
            for n in range(3):
                self.box((0.34, 0.03, 0.34), (0, 1.12 - 0.022 * n, -0.55), ("trim", "rubber", "trim")[n], bevel=0)
        # The console on its column, the wheel, the travel lever, the grab rails
        k.panel([(0.09, 0.95), (0.09, 1.4), (0.02, 1.43), (-0.09, 1.34), (-0.05, 1.22), (-0.03, 0.95)], 0, 0.42, "rw_hood", bevel=0.012 if d == 0 else 0)
        lean = 0.7
        wheel = (0, 1.4, -0.17)
        if d == 0:
            k.rod((0, 1.3, -0.05), wheel, 0.022, "rw_trim", seg=8)
            ring = []
            for n in range(25):
                a = 2 * math.pi * n / 24
                ring.append((0.17 * math.cos(a), wheel[1] + 0.17 * math.sin(a) * math.sin(lean), wheel[2] - 0.17 * math.sin(a) * math.cos(lean)))
            k.tube(ring, 0.013, "rw_rubber", seg=8, cap=False)
            for n in range(3):
                a = 2 * math.pi * (n / 3 + 0.25)
                k.rod(wheel, (0.165 * math.cos(a), wheel[1] + 0.165 * math.sin(a) * math.sin(lean), wheel[2] - 0.165 * math.sin(a) * math.cos(lean)), 0.01, "rw_trim", seg=6)
            k.cylinder(0.035, 0.03, wheel, "rw_trim", rot=(lean - math.pi / 2 + math.pi / 2, 0, 0), seg=12)
            # On the console: a dial, two keys, the red stop
            for x, r, finish in ((-0.13, 0.03, "smoke"), (0.05, 0.012, "chev_yellow"), (0.1, 0.012, "bolt"), (0.16, 0.022, "red")):
                k.lathe([(0, 0), (r, 0), (r, 0.022), (0, 0.022)], (x, 1.383, -0.038), "rw_" + finish, to=(x, 1.483, -0.158), seg=12)
            k.rod((0.24, 1.18, -0.1), (0.27, 1.36, -0.16), 0.009, "rw_bolt", seg=5)
            k.lathe([(0, -0.03), (0.02, -0.022), (0.024, 0.0), (0.018, 0.024), (0, 0.03)], (0.273, 1.38, -0.166), "rw_trim", seg=10)
        else:
            k.cylinder(0.17, 0.025, wheel, "rw_rubber", rot=(0.87, 0, 0), seg=10)
        for s in (-1, 1):
            k.tube([(s * 0.44, 1.0, -0.06), (s * 0.44, 1.36, -0.03), (s * 0.43, 1.42, 0.03), (s * 0.4, 1.4, 0.09), (s * 0.39, 1.2, 0.13)], 0.014, "rw_trim", seg=(8, 4)[d], smooth=(4, 1)[d])

    # The roll bar behind the seat: one square tube bent over, on hinges, with the beacon at its corner
    def bar(self):
        k, d = self.k, self.d
        z, top, x, r = -0.9, 2.19, 0.445, 0.2
        n = (6, 3, 1)[d]
        bend = lambda a0, a1, cx: [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), top - r + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]  # noqa: E731
        path = [(x, 0.95)] + bend(0, 90, x - r) + bend(90, 180, r - x) + [(-x, 0.95)]
        w = 0.036
        verts, faces = [], []
        for i, (px, py) in enumerate(path):
            a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
            tx, ty = b[0] - a[0], b[1] - a[1]
            m = math.hypot(tx, ty)
            nx, ny = ty / m, -tx / m
            for o, f in ((w, 0.045), (w, -0.045), (-w, -0.045), (-w, 0.045)):
                verts.append((px + nx * o, py + ny * o, z + f))
        for i in range(len(path) - 1):
            for j in range(4):
                a, b = i * 4 + j, i * 4 + (j + 1) % 4
                faces.append((a, b, b + 4, a + 4))
        faces += [(0, 1, 2, 3), tuple(range(len(verts) - 4, len(verts)))]
        k.emit(verts, faces, "rw_trim", sharp=40, bevel=0.006 if d == 0 else 0)
        if d == 2:
            return
        for s in (-1, 1):
            # The hinge it folds at: two cheeks and a pin
            self.box((0.1, 0.16, 0.12), (s * x, 1.24, z), "trim", bevel=0.006 if d == 0 else 0)
            if d == 0:
                for y in (1.2, 1.28):
                    k.cylinder(0.014, 0.112, (s * x, y, z), "rw_bolt", axis="x", seg=8)
                self.box((0.012, 0.16, 0.05), (s * 0.402, 1.62, z + 0.03), "chev_yellow", bevel=0)
        # The beacon on its stalk
        k.cylinder(0.012, 0.05, (-0.3, 2.13, z + 0.07), "rw_trim", seg=6)
        self.box((0.05, 0.012, 0.09), (-0.3, 2.106, z + 0.055), "trim", bevel=0)
        k.lathe([(0, 0), (0.042, 0), (0.042, 0.012), (0.036, 0.02), (0.034, 0.075), (0.02, 0.09), (0, 0.093)], (-0.3, 2.15, z + 0.09), "rw_amber", seg=(14, 8)[d])


def main():
    k = CarKit(seed=6229)
    for d in (0, 1, 2):
        Roller(k, d).build()
    rk.finish(k, "roller", OUT, BOX, BUDGET, MAX_BYTES,
              preview=(("front3q", (-2.9, 1.9, 3.4), (0, 0.95, 0)), ("rear3q", (3.0, 2.1, -3.3), (0, 0.95, 0)), ("side", (4.6, 1.2, 0.0), (0, 1.0, 0)), ("seat", (-1.7, 2.3, 0.9), (0, 1.15, -0.3))))


main()
