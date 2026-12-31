# The cruisers of the traffic: four bikes with a big V-twin, long, low and chromed, for the riders the player meets and
# the bikes that stand at the stops. The crew never rides one, so only their far files are in the repository
# (assets/bikes/road/<id>.glb, js/bikemodels.js crew); the detailed file each is cut from goes to a folder of its own.
#   road20_cruiser   the small one: a peanut tank, a stepped seat, cast wheels, two short silencers one over the other
#   road21_bobber    the old one: high bars, a sprung solo seat with a pad behind it, wire wheels
#   road22_bagger    the touring one: a tall screen, deep mudguards, hard panniers, an engine guard
#   road23_softail   the same long frame without the screen, with leather bags and wide bars
# Measured off drawings of such bikes from the side, and the first from the front too. No badge, no wordmark, no plate
# lettering. x, y, z and the rider's right as in _kit_E.py.
#   blender --background --factory-startup --python tools/blender/bikes/cruisers.py [-- <id>...]
import math
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit_E as E  # noqa: E402
import bike_parts as parts  # noqa: E402
import common  # noqa: E402
import far  # noqa: E402
import surface  # noqa: E402

FINISH = {
    "chrome": (0xC9CCD0, 0.16, 1.0),
    "alu": (0xAEB1B5, 0.38, 0.85),
    "casing": (0x8B8E92, 0.4, 0.8),
    "fins": (0x3A3C40, 0.55, 0.6),
    "frame": (0x101113, 0.4, 0.4),
    "leather": (0x1A1512, 0.75, 0.0),
    "tan": (0x4A2D1A, 0.7, 0.0),
    "disc": (0x8A8D92, 0.42, 1.0),
    "plate": (0xB4B4AE, 0.7, 0.05),
    "cream": (0xD9D0B8, 0.3, 0.05),
}
SMALL = {
    "front": (0.331, 0.762), "rear": (0.307, -0.762), "tyres": (0.331, 0.307), "rims": (0.241, 0.203), "wide": (0.1, 0.13),
    "top": (1.06, 0.335), "fork_x": 0.1, "crank": (0.37, 0.03), "lamp": (0.96, 0.47, 0.085), "clamp": (1.09, 0.3),
    "tank": [(0.285, 0.86, 0.95, 0.05), (0.25, 0.83, 1.01, 0.095), (0.17, 0.81, 1.028, 0.12), (0.05, 0.81, 0.99, 0.115), (-0.08, 0.81, 0.925, 0.085), (-0.19, 0.81, 0.86, 0.035)],
    "guards": ((72, 174, 0.385, 0.13), (60, 150, 0.425, 0.19)),
}
LONG = {
    "front": (0.318, 0.825), "rear": (0.318, -0.825), "tyres": (0.318, 0.318), "rims": (0.203, 0.203), "wide": (0.13, 0.14),
    "top": (1.08, 0.42), "fork_x": 0.115, "crank": (0.36, 0.09), "lamp": (0.96, 0.61, 0.1), "clamp": (1.11, 0.38),
    "tank": [(0.36, 0.82, 0.93, 0.06), (0.32, 0.77, 0.98, 0.13), (0.2, 0.735, 0.998, 0.168), (0.05, 0.725, 0.945, 0.165), (-0.09, 0.74, 0.86, 0.125), (-0.19, 0.76, 0.81, 0.05)],
    "guards": ((36, 196, 0.375, 0.2), (40, 172, 0.4, 0.23)),
}
BIKES = {
    "road20_cruiser": {**SMALL, "paint": (0x8E1412, 0.24, 0.3), "wheels": ("cast", 9), "grip": (0.36, 1.113, 0.17), "rise": 0.05, "peg": (0.27, 0.285, -0.06), "seat": (0, 0.745, -0.4)},
    "road21_bobber": {**SMALL, "paint": (0x1B3A3C, 0.26, 0.35), "wheels": ("wire", 36), "grip": (0.34, 1.3, 0.1), "rise": 0.24, "peg": (0.27, 0.285, 0.0), "seat": (0, 0.735, -0.36)},
    "road22_bagger": {**LONG, "paint": (0x3D0A10, 0.2, 0.4), "wheels": ("wire", 40), "grip": (0.39, 1.06, 0.16), "rise": 0.08, "peg": (0.29, 0.275, 0.1), "seat": (0, 0.735, -0.3)},
    "road23_softail": {**LONG, "paint": (0x0B0C0E, 0.16, 0.2), "wheels": ("wire", 40), "grip": (0.41, 1.08, 0.12), "rise": 0.1, "peg": (0.29, 0.275, 0.14), "seat": (0, 0.72, -0.32)},
}


def wheels(k, b):
    style, count = b["wheels"]
    for i, name in enumerate(("front", "rear")):
        y, z = b[name]
        k.begin(f"wheel_{name}", (0, y, z))
        E.wheel(k, (0, y, z), b["tyres"][i], b["wide"][i], b["rims"][i], spokes=style, count=count, hub=0.06, blade=0.9, rim_mat="chrome" if style == "wire" else "alu", tread=True)
        k.begin(f"disc_{name}", (0.075, y, z))
        k.disc((0.075, y, z), 0.146, arms=5)


def front_end(k, b, name):
    axle, top, x = b["front"], b["top"], b["fork_x"]
    long = "guards" in b and b["guards"][0][1] > 180
    mid = E.along(axle, top, 0.5)
    for side, node in ((-1, "fork_left"), (1, "fork_right")):
        k.begin(node, (side * x, mid[0], mid[1]))
        a, t = (side * x, axle[0], axle[1]), (side * x, top[0], top[1])
        k.rod(E.along(a, t, -0.02), E.along(a, t, 0.5), 0.029 if long else 0.026, "alu", seg=14)
        k.rod(E.along(a, t, 0.48), t, 0.021, "chrome", seg=12)
        if long:
            # The forks' tin covers, up to the lamp
            k.rod(E.along(a, t, 0.55), E.along(a, t, 1.0), 0.034, "chrome", seg=14)
        if side > 0:
            E.caliper(k, (0.075, axle[0], axle[1]), 0.146, math.radians(160), size=(0.05, 0.055, 0.1))
    k.begin("body")
    E.yokes(k, x, axle, top, 0.06, lower=0.76)
    start, end, radius, width = b["guards"][0]
    k.guard(axle, radius, width, math.radians(start), math.radians(end), "paint", crown=0.07 if long else 0.035, nu=18, nv=8, thick=0.008)
    if long:
        # The bright line along the mudguard's edge, and the small lamp on its nose
        for side in (-1, 1):
            k.tube([(side * width / 2, axle[0] + math.sin(math.radians(q)) * (radius - 0.07), axle[1] + math.cos(math.radians(q)) * (radius - 0.07)) for q in range(start, end + 1, 16)], 0.007, "chrome", seg=6)
    k.begin("handlebar", (0, *b["clamp"]))
    parts.bars(k, b["grip"], b["clamp"], rise=b["rise"], radius=0.0135)
    gx, gy, gz = b["grip"]
    parts.mirror(k, (gx - 0.1, gy + 0.01, gz + 0.03), (gx - 0.04, gy + 0.17, gz + 0.02), mat="chrome", size=(0.062, 0.042))
    y, z, r = b["lamp"]
    k.begin("headlight", (0, y, z + 0.06))
    k.lathe([(0, 0.02), (r * 0.5, 0.017), (r * 0.9, 0.0), (0, -0.004)], (0, y, z + 0.06), "headlight", axis="z", seg=28)
    k.begin("body")
    k.lathe([(0, -0.12), (r * 0.45, -0.105), (r * 0.8, -0.06), (r, 0.0), (r * 1.04, 0.02), (r * 0.9, 0.028), (0, 0.02)], (0, y, z + 0.035), "chrome", axis="z", seg=26)
    k.box((0.06, 0.05, 0.12), (0, y - 0.02, z - 0.08), "chrome", bevel=0.012)
    if long:
        # A lamp each side of the big one, on one bar
        k.rod((-0.2, y - 0.115, z - 0.01), (0.2, y - 0.115, z - 0.01), 0.011, "chrome", seg=8)
        for side in (-1, 1):
            k.lathe([(0, -0.07), (0.035, -0.055), (0.055, -0.01), (0.056, 0.012), (0, 0.016)], (side * 0.19, y - 0.1, z + 0.02), "chrome", axis="z", seg=18)
            k.lathe([(0, 0.02), (0.046, 0.014), (0, 0.01)], (side * 0.19, y - 0.1, z + 0.02), "headlight", axis="z", seg=18)
            E.indicator(k, (side * 0.15, y - 0.19, z - 0.02), (side * 0.22, y - 0.19, z), radius=0.024, stalk="chrome")
    else:
        k.lathe([(0, 0.03), (0.04, 0.026), (0.047, 0.0), (0.03, -0.05), (0, -0.055)], (0, b["clamp"][0] + 0.055, b["clamp"][1] + 0.06), "chrome", axis="z", rot=(math.pi - 0.7, 0, 0), seg=18)
        for side in (-1, 1):
            E.indicator(k, (side * 0.1, y - 0.08, z - 0.09), (side * 0.19, y - 0.08, z - 0.08), radius=0.024, stalk="chrome")
    if name == "road22_bagger":
        # The tall screen, clear over a painted foot, on two chrome stays
        def screen(u, v):
            across = (v - 0.5) * 2
            half = 0.27 - 0.1 * max(0.0, u - 0.55) ** 1.4 / 0.45 ** 1.4 - 0.05 * max(0.0, 0.2 - u) / 0.2
            return (across * half, 0.99 + 0.5 * u - 0.03 * across ** 2 * u, 0.545 - 0.24 * u - 0.075 * across ** 2)
        k.sheet(screen, "glass", nu=10, nv=10, thick=0.005)
        for side in (-1, 1):
            k.tube([(side * 0.13, 0.96, 0.49), (side * 0.15, 1.13, 0.46), (side * 0.16, 1.3, 0.38)], 0.008, "chrome", seg=6)
        k.beam((-0.25, 1.13, 0.452), (0.25, 1.13, 0.452), (0.03, 0.008), "chrome", bevel=0.002)


def engine(k, b):
    cy, cz = b["crank"]
    big = 1.0 if b["fork_x"] < 0.11 else 1.06
    k.loft([(cz + 0.15, cy - 0.06, cy + 0.06, 0.07, 4, 4), (cz + 0.11, cy - 0.12, cy + 0.12, 0.1, 4, 4), (cz - 0.1, cy - 0.13, cy + 0.12, 0.1, 4, 4), (cz - 0.28, cy - 0.11, cy + 0.09, 0.09, 4, 4), (cz - 0.34, cy - 0.07, cy + 0.06, 0.07, 4, 4)],
           "casing", ring=18, steps=2)
    # The cam cover on the right, the long primary case on the left
    k.lathe([(0, 0), (0.095, 0), (0.095, 0.03), (0.08, 0.045), (0.045, 0.05), (0, 0.05)], (0.095, cy + 0.005, cz + 0.02), "chrome", axis="x", seg=26)
    k.loft([(cz + 0.13, cy - 0.04, cy + 0.05, 0.03, 4, 4, .5, 1, 1, -0.13), (cz + 0.1, cy - 0.09, cy + 0.09, 0.045, 4, 4, .5, 1, 1, -0.135), (cz - 0.1, cy - 0.07, cy + 0.07, 0.045, 4, 4, .5, 1, 1, -0.135),
            (cz - 0.27, cy - 0.095, cy + 0.095, 0.05, 4, 4, .5, 1, 1, -0.135), (cz - 0.35, cy - 0.05, cy + 0.05, 0.035, 4, 4, .5, 1, 1, -0.13)], "chrome", ring=16, steps=3)
    for lean in (math.radians(24), math.radians(-24)):
        def up(t, x=0.0, lean=lean):
            return (x, cy + t * big * math.cos(lean), cz + t * big * math.sin(lean))
        k.lathe([(0.062, 0.1), (0.062, 0.31)], E.along(up(0), up(1), 0), "fins", to=up(1), seg=18)
        # (every second fin in the distant model)
        for i in range(0, 9, 2 if k.low else 1):
            s = 0.125 + 0.0185 * i
            k.lathe([(0.05, s), (0.084, s), (0.084, s + (0.012 if k.low else 0.006)), (0.05, s + (0.012 if k.low else 0.006))], up(0), "alu", to=up(1), seg=20)
        for i in range(0, 4, 2 if k.low else 1):
            k.box((0.16, 0.012 if k.low else 0.007, 0.155), up(0.3 + 0.0185 * i), "alu", rot=(lean, 0, 0), bevel=0)
        k.box((0.13, 0.085, 0.13), up(0.33), "fins", rot=(lean, 0, 0), bevel=0.01)
        k.box((0.135, 0.055, 0.15), up(0.405), "chrome", rot=(lean, 0, 0), bevel=0.018)
        for at in (-0.022, 0.022):
            foot = (0.105, cy + 0.085, cz + 0.055 * math.copysign(1, lean) + at)
            head = up(0.31, 0.098)
            k.rod(foot, (head[0], head[1], head[2] + at), 0.0105, "chrome", seg=8)
    # The air cleaner on the right, out in front of the knee
    if b["fork_x"] < 0.11:
        k.loft([(cz - 0.075, cy + 0.225, cy + 0.315, 0.035, 3, 3, .5, 1, 1, 0.165), (cz - 0.04, cy + 0.2, cy + 0.34, 0.045, 3, 3, .5, 1, 1, 0.165), (cz + 0.09, cy + 0.2, cy + 0.34, 0.045, 3, 3, .5, 1, 1, 0.165), (cz + 0.125, cy + 0.225, cy + 0.315, 0.035, 3, 3, .5, 1, 1, 0.165)],
               "frame", ring=16, steps=2)
        k.box((0.012, 0.055, 0.12), (0.211, cy + 0.27, cz + 0.025), "chrome", bevel=0.005)
    else:
        k.lathe([(0, 0), (0.095, 0), (0.1, 0.03), (0.085, 0.055), (0.05, 0.064), (0, 0.066)], (0.12, cy + 0.24, cz + 0.0), "chrome", axis="x", seg=30)
    k.cylinder(0.03, 0.08, (0.09, cy + 0.255, cz), "casing", axis="x", seg=12)


def bodywork(k, b, name):
    k.begin("body")
    long = b["fork_x"] > 0.11
    k.loft(b["tank"], "paint", ring=24, steps=4)
    k.lathe([(0, 0.012), (0.03, 0.011), (0.036, 0.0), (0.036, -0.012), (0, -0.012)], (0.0 if not long else 0.06, b["tank"][2][2] + (0.002 if not long else -0.008), 0.17), "chrome", seg=20)
    if long:
        # The clock on the tank in its chrome cowl
        k.loft([(0.29, 0.95, 0.985, 0.03), (0.22, 0.95, 1.024, 0.055), (0.1, 0.93, 1.0, 0.05), (-0.03, 0.88, 0.92, 0.025)], "chrome", ring=16, steps=3)
        k.lathe([(0, 0.003), (0.044, 0.002), (0, 0)], (0, 1.026, 0.19), "dash", rot=(-0.16, 0, 0), seg=20)
    start, end, radius, width = b["guards"][1]
    ry, rz = b["rear"]
    k.guard((ry, rz), radius, width, math.radians(start), math.radians(end), "paint", crown=0.06, nu=18, nv=8, thick=0.01)
    if name in ("road20_cruiser",):
        k.loft([(-0.17, 0.82, 0.87, 0.06), (-0.24, 0.74, 0.85, 0.11, 3, 3), (-0.36, 0.7, 0.755, 0.15, 3, 3), (-0.48, 0.7, 0.75, 0.155, 3, 3), (-0.6, 0.71, 0.81, 0.14, 3, 3), (-0.7, 0.73, 0.845, 0.12, 3, 3), (-0.84, 0.74, 0.845, 0.1, 3, 3), (-0.9, 0.73, 0.79, 0.07)],
               "seat", ring=20, steps=3)
    elif name == "road21_bobber":
        k.loft([(-0.17, 0.745, 0.79, 0.04), (-0.27, 0.715, 0.765, 0.09, 3, 3), (-0.4, 0.695, 0.735, 0.155, 3, 3), (-0.5, 0.7, 0.755, 0.16, 3, 3), (-0.56, 0.735, 0.79, 0.12, 3, 3)], "leather", ring=20, steps=3)
        k.loft([(-0.64, 0.75, 0.79, 0.08, 3, 3), (-0.68, 0.74, 0.815, 0.1, 4, 3), (-0.84, 0.72, 0.8, 0.1, 4, 3), (-0.88, 0.71, 0.76, 0.08, 3, 3)], "leather", ring=16, steps=2)
        for side in (-1, 1):
            parts.shock(k, (side * 0.1, 0.7, -0.5), (side * 0.1, 0.6, -0.5), 0.028, mat="chrome")
    else:
        k.loft([(-0.13, 0.75, 0.835, 0.06), (-0.2, 0.71, 0.8, 0.13, 3, 3), (-0.32, 0.665, 0.735, 0.185, 3, 3), (-0.45, 0.665, 0.745, 0.19, 3, 3), (-0.56, 0.69, 0.83, 0.165, 3, 3), (-0.66, 0.72, 0.85, 0.15, 3, 3), (-0.84, 0.735, 0.845, 0.135, 3, 3), (-0.91, 0.73, 0.79, 0.09)],
               "seat" if name == "road22_bagger" else "tan", ring=20, steps=3)
    # The tail lamp and the plate on the mudguard, the indicators each side
    a = math.radians(end - (12 if not long else 30))
    ty, tz = ry + math.sin(a) * (radius + 0.015), rz + math.cos(a) * (radius + 0.015)
    k.begin("brake_light", (0, ty, tz))
    k.lathe([(0, -0.05), (0.04, -0.045), (0.045, 0.0), (0, 0.006)], (0, ty, tz), "brake", axis="z", seg=18)
    k.begin("body")
    k.lathe([(0.052, -0.02), (0.055, 0.03), (0, 0.035)], (0, ty, tz), "chrome", axis="z", seg=18)
    E.plate(k, (0, ty - 0.13, tz - (0.075 if long else 0.035)), size=(0.18, 0.14), lean=0.0 if long else 0.15)
    if long:
        k.beam((0, ty - 0.04, tz + 0.02), (0, ty - 0.075, tz - 0.068), (0.1, 0.012), "chrome", bevel=0.003)
    k.beam((-0.16, ty + 0.0, tz + 0.03), (0.16, ty + 0.0, tz + 0.03), (0.02, 0.012), "chrome", bevel=0.003)
    for side in (-1, 1):
        E.indicator(k, (side * 0.14, ty, tz + 0.03), (side * 0.2, ty, tz + 0.01), radius=0.026, stalk="chrome")
    if name == "road22_bagger":
        for side in (-1, 1):
            # The hard panniers: a long box, its lid a shade proud, a chrome latch, a chrome rail round its nose
            k.loft([(-0.56, 0.36, 0.64, 0.07, 5, 5, .5, 1, 1, side * 0.24), (-0.62, 0.325, 0.665, 0.09, 6, 6, .5, 1, 1, side * 0.25), (-1.1, 0.33, 0.655, 0.09, 6, 6, .5, 1, 1, side * 0.25), (-1.22, 0.36, 0.625, 0.07, 5, 5, .5, 1, 1, side * 0.24)],
                   "paint", ring=20, steps=2)
            k.loft([(-0.58, 0.655, 0.69, 0.075, 5, 5, .5, 1, 1, side * 0.245), (-0.63, 0.655, 0.71, 0.094, 5, 5, .5, 1, 1, side * 0.25), (-1.08, 0.645, 0.7, 0.094, 5, 5, .5, 1, 1, side * 0.25), (-1.19, 0.625, 0.665, 0.07, 5, 5, .5, 1, 1, side * 0.245)],
                   "paint", ring=16, steps=2)
            k.box((0.012, 0.03, 0.15), (side * 0.343, 0.62, -0.86), "chrome", bevel=0.004)
            k.tube([(side * 0.2, 0.66, -0.53), (side * 0.33, 0.62, -0.53), (side * 0.335, 0.4, -0.55), (side * 0.2, 0.32, -0.56)], 0.011, "chrome", seg=8, smooth=2)
    if name == "road23_softail":
        for side in (-1, 1):
            # Leather bags with a flap, two straps and a bright buckle
            k.loft([(-0.62, 0.4, 0.64, 0.06, 4, 4, .5, 1, 1, side * 0.22), (-0.66, 0.36, 0.67, 0.08, 5, 5, .5, 1, 1, side * 0.225), (-0.98, 0.36, 0.67, 0.08, 5, 5, .5, 1, 1, side * 0.225), (-1.03, 0.4, 0.64, 0.06, 4, 4, .5, 1, 1, side * 0.22)], "tan", ring=18, steps=2)
            k.box((0.018, 0.17, 0.37), (side * 0.306, 0.6, -0.82), "tan", bevel=0.007)
            for z in (-0.72, -0.92):
                k.box((0.01, 0.24, 0.03), (side * 0.32, 0.56, z), "leather", bevel=0.002)
                k.box((0.01, 0.04, 0.045), (side * 0.327, 0.48, z), "chrome", bevel=0.003)


def chassis(k, b, name):
    k.begin("body")
    top, axle, (cy, cz) = b["top"], b["front"], b["crank"]
    long = b["fork_x"] > 0.11
    back = (top[0] - 0.1, top[1] - 0.02)
    rake = math.atan2(axle[1] - top[1], top[0] - axle[0])
    k.cylinder(0.036, 0.19, (0, back[0], back[1]), "frame", rot=(-rake, 0, 0), seg=12)
    k.tube([(0, back[0], back[1]), (0, 0.79, 0.02), (0, 0.68, -0.3)], 0.026, "frame", seg=8, smooth=2)
    ry, rz = b["rear"]
    for side in (-1, 1):
        k.tube([(side * 0.02, back[0] - 0.05, back[1]), (side * 0.07, cy + 0.2, cz + 0.27), (side * 0.085, cy - 0.12, cz + 0.2), (side * 0.095, cy - 0.17, cz - 0.05), (side * 0.095, cy - 0.12, cz - 0.42)], 0.016, "frame", seg=8, smooth=3)
        k.tube([(side * 0.09, cy - 0.1, cz - 0.42), (side * 0.095, 0.58, -0.42), (side * 0.08, 0.69, -0.36)], 0.016, "frame", seg=8, smooth=2)
        # The strut that carries the mudguard, and the shock under it
        k.tube([(side * 0.09, 0.64, -0.4), (side * 0.115, 0.66, rz + 0.1), (side * 0.115, 0.63, rz - 0.22)], 0.013, "chrome" if not long else "frame", seg=8, smooth=2)
        if not long:
            parts.shock(k, (side * 0.145, 0.645, -0.63), (side * 0.145, ry + 0.04, rz + 0.0), 0.03, mat="chrome")
    # The covers under the seat: the oil tank and the battery's box
    k.loft([(-0.2, 0.46, 0.66, 0.08, 4, 4), (-0.27, 0.42, 0.7, 0.13, 4, 4), (-0.42, 0.44, 0.7, 0.13, 4, 4), (-0.5, 0.52, 0.68, 0.09, 4, 4)], "chrome" if name == "road23_softail" else "paint" if long else "frame", ring=18, steps=2)
    parts.swingarm(k, pivot=(cy - 0.02, cz - 0.4), axle=(ry, rz), x=0.105, size=(0.028, 0.045), mat="frame", brace=False)
    # The belt on the left
    parts.chain(k, x=-0.09, front=(cy, cz - 0.27, 0.05), rear=(ry, rz, 0.12))
    if long:
        # One long low silencer each side, fed under the boards
        for side, z0 in ((1, cz + 0.3), (-1, cz - 0.1)):
            if side > 0:
                k.tube([(0.02, cy + 0.32, cz + 0.17), (0.07, cy + 0.27, cz + 0.27), (0.12, cy + 0.08, cz + 0.26), (0.15, 0.2, cz + 0.14), (0.165, 0.185, cz - 0.1), (0.18, 0.2, -0.45)], 0.023, "chrome", seg=10, smooth=3)
                k.tube([(0.04, cy + 0.33, cz - 0.17), (0.13, cy + 0.27, cz - 0.17), (0.155, cy + 0.02, cz - 0.24), (0.17, 0.2, -0.32)], 0.023, "chrome", seg=10, smooth=3)
            a, t = (side * 0.185, 0.2, -0.42), (side * 0.2, 0.225, -1.2)
            k.lathe([(0.02, 0), (0.044, 0.09), (0.048, 0.2), (0.048, 0.7), (0.052, 0.775), (0.044, 0.78), (0.04, 0.7), (0, 0.7)], a, "chrome", to=t, seg=20)
        for side in (-1, 1):
            # The rider's boards and the engine guard before them
            k.box((0.1, 0.016, 0.27), (side * 0.28, b["peg"][1] - 0.022, b["peg"][2]), "rubber", rot=(-0.08, 0, 0), bevel=0.006)
            k.box((0.108, 0.01, 0.28), (side * 0.28, b["peg"][1] - 0.033, b["peg"][2]), "chrome", rot=(-0.08, 0, 0), bevel=0.004)
            k.beam((side * 0.1, b["peg"][1] - 0.05, b["peg"][2]), (side * 0.25, b["peg"][1] - 0.04, b["peg"][2]), (0.03, 0.02), "frame", bevel=0.004)
            k.tube([(side * 0.04, 0.72, cz + 0.29), (side * 0.27, 0.68, cz + 0.34), (side * 0.32, 0.5, cz + 0.32), (side * 0.27, 0.3, cz + 0.27), (side * 0.08, 0.24, cz + 0.24)], 0.015, "chrome", seg=8, smooth=3)
    else:
        parts.pegs(k, b["peg"], wide=0.05)
        for side in (-1, 1):
            k.beam((side * 0.1, b["peg"][1], b["peg"][2]), (side * 0.24, b["peg"][1] - 0.012, b["peg"][2]), (0.025, 0.02), "frame", bevel=0.004)
        # Two silencers on the right, the rear cylinder's over the front one's
        k.tube([(0.03, cy + 0.32, cz + 0.17), (0.08, cy + 0.28, cz + 0.25), (0.12, cy + 0.1, cz + 0.27), (0.14, 0.19, cz + 0.15), (0.15, 0.175, -0.1), (0.155, 0.185, -0.32)], 0.021, "chrome", seg=10, smooth=3)
        k.tube([(0.05, cy + 0.31, cz - 0.15), (0.13, cy + 0.26, cz - 0.15), (0.16, cy + 0.14, cz - 0.1), (0.17, cy + 0.03, cz - 0.17), (0.17, 0.285, -0.36)], 0.021, "chrome", seg=10, smooth=3)
        for a, t in (((0.155, 0.185, -0.3), (0.165, 0.215, -0.98)), ((0.17, 0.29, -0.34), (0.175, 0.335, -1.02))):
            k.lathe([(0.02, 0), (0.036, 0.07), (0.04, 0.2), (0.044, 0.62), (0.046, 0.68), (0.037, 0.685), (0.034, 0.6), (0, 0.6)], a, "chrome", to=t, seg=20)
    k.side_stand((-0.12, 0.25, -0.05), (-0.28, 0.02, 0.03), 0.011, "chrome", seg=6)
    if name == "road21_bobber":
        # A cream flash each side of the tank
        for side in (-1, 1):
            k.loft([(0.23, 0.9, 0.94, 0.012, 3, 3, .5, 1, 1, side * 0.1), (0.15, 0.885, 0.945, 0.012, 3, 3, .5, 1, 1, side * 0.116), (0.02, 0.88, 0.93, 0.012, 3, 3, .5, 1, 1, side * 0.108), (-0.09, 0.865, 0.88, 0.01, 3, 3, .5, 1, 1, side * 0.079)], "cream", ring=12, steps=3)


def build(name, out):
    b = BIKES[name]
    k = E.EKit(seed=120, colours={"paint": b["paint"][0], "seat": 0x131315, "rim": 0xB6B9BD, "caliper": 0x9A9DA2, "trim": 0x17181A}, extra={**FINISH, "paint": b["paint"]}, headroom=1.0)
    for lod in E.LODS:
        k.level(lod)
        wheels(k, b)
        front_end(k, b, name)
        bodywork(k, b, name)
        engine(k, b)
        chassis(k, b, name)
    k.finish_lods(os.path.join(out, name + ".glb"), {"grip": b["grip"], "peg": b["peg"], "seat": b["seat"]})
    E.previews(k, name, height=0.62, reach=1.05)
    # (their engines stand open to the eye: at the crew's 2,050 triangles the fins and the lamp fell to splinters)
    far.bike(os.path.join(out, name + ".glb"), wanted=2950, budget=3200, most=96 * 1024, lamps=True)
    shutil.copyfile(os.path.join(out, "far", name + ".glb"), os.path.join(common.ASSETS, "bikes", "road", name + ".glb"))


wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(BIKES)
folder = os.environ.get("TWISTY_BIKE_DIR") or tempfile.mkdtemp(prefix="twisty-cruisers-")
os.makedirs(os.path.join(folder, "far"), exist_ok=True)
os.makedirs(os.path.join(common.ASSETS, "bikes", "road"), exist_ok=True)
for wanted_name in wanted:
    build(wanted_name, folder)
