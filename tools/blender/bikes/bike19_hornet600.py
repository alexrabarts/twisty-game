# bike-19: Alex's red middleweight naked four of 2007-10, from the owner's five
# reference pictures (both sides and the front): a candy red tank, lamp cheeks,
# mudguard, hugger and chain guard, a warm silver frame hanger, peg plates,
# swingarm and tail, dark grey side covers, a black pod of clocks with a silver
# rim over a deep teardrop headlight, gold upside-down forks and gold calipers,
# black five-spoke wheels, a black leaning four with bronzed headers into a box
# under it, and a short bright silencer low on the right.
# No badge, no wordmark, no plate lettering.
#
# Real size: 1,435 mm wheelbase, 800 mm seat, 120/70 and 180/55 ZR17 tyres,
# 296 mm front discs and a 240 mm rear one. The rest is measured off the
# left-side picture at that scale.
#   blender --background --factory-startup --python tools/blender/bikes/bike19_hornet600.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit_E as E  # noqa: E402
import bike_parts as parts  # noqa: E402
import surface  # noqa: E402

NAME = "bike19_hornet600"
OUT = os.path.join(E.OUT_DIR, NAME + ".glb")
FRONT, REAR = (0, 0.3, 0.7175), (0, 0.317, -0.7175)
FRONT_R, REAR_R, RIM = 0.3, 0.317, 0.216
RAKE = math.radians(25)
FORK_LEN = 0.76
TOP = (FRONT[1] + FORK_LEN * math.cos(RAKE), FRONT[2] - FORK_LEN * math.sin(RAKE))
FORK_X = 0.102
DISC_X, DISC_R = 0.064, 0.148
REAR_DISC_X, REAR_DISC_R = 0.1, 0.12
# The discs are nodes of their own, so their finish costs the middle level no draw; as plain steel they lit the whole bike
# 7 % brighter than the near one (tests/unit/far-match.test.js)
E.LOW.pop("disc")
ARM_X = 0.13
GRIP = (0.355, 1.045, 0.26)
PEG = (0.2, 0.365, -0.19)
SEAT = (0, 0.8, -0.21)
PIVOT = (0.4, -0.16)
# The cylinders lean forward from the crankcase's top
LEAN = math.radians(32)
CASE = (0.43, 0.11)

COLOURS = {"paint": 0x8A0812, "paint_dark": 0x101113, "accent": 0x1A1B1E, "rim": 0x121315, "caliper": 0xB08A3A, "spring": 0x17181A, "trim": 0x17181A, "seat": 0x141416}
EXTRA = {
    # A candy red: a little metal under a deep clear coat
    "paint": (0x8A0812, 0.24, 0.45),
    # The frame, the plates, the swingarm and the tail: a warm silver paint
    # (0x9C9992 at 0.6 metalness read as white in the game's sun, as the silver 125's first paint did)
    "alu": (0x6A6762, 0.4, 0.8),
    "cover": (0x2C2E33, 0.55, 0.2),
    "engine": (0x141518, 0.5, 0.45),
    "engine_edge": (0x26282C, 0.42, 0.5),
    "frame": (0x101113, 0.45, 0.5),
    "gold": (0xA98645, 0.34, 0.85),
    "caliper": (0xB08A3A, 0.4, 0.6),
    "header": (0x6B5140, 0.36, 0.85),
    "can": (0x7E7D79, 0.3, 0.95),
    "clear": (0x7F8386, 0.18, 0.3),
    "glass": (0xAEB6BA, 0.05, 0.1),
    # The clocks' grey display, their white marks and red needle
    "display": (0x59625C, 0.25, 0.1),
    "mark": (0xC8C8C2, 0.6, 0.0),
    "needle": (0xB01A12, 0.5, 0.0),
    "disc": (0x8A8D92, 0.42, 1.0),
    "plate": (0xB4B4AE, 0.7, 0.05),
    "chrome": (0xC9CCD0, 0.16, 1.0),
    "mirror": (0x5A5E64, 0.06, 1.0),
}


def wheels(k):
    k.begin("wheel_front", FRONT)
    E.wheel(k, FRONT, FRONT_R, 0.12, RIM, spokes="cast", count=5, hub=0.045, blade=1.0, sweep=0.1)
    k.begin("wheel_rear", REAR)
    E.wheel(k, REAR, REAR_R, 0.18, RIM, spokes="cast", count=5, hub=0.058, blade=1.0, sweep=0.1)
    parts.sprocket(k, REAR, -0.1, 0.1)
    k.begin("disc_front", (DISC_X, FRONT[1], FRONT[2]))
    for side in (-1, 1):
        k.disc((side * DISC_X, FRONT[1], FRONT[2]), DISC_R, arms=6)
    k.begin("disc_rear", (REAR_DISC_X, REAR[1], REAR[2]))
    k.disc((REAR_DISC_X, REAR[1], REAR[2]), REAR_DISC_R, arms=5)


def lamp_half(y):
    """Half the width of the lamp's glass at its edge at the height y: a shield, wide under the visor and narrow at its foot."""
    t = max(0.0, min(1.0, (y - 0.655) / 0.163))
    return 0.044 + 0.08 * t ** 0.7


def lamp(u, a, back=0.0):
    """A point of the lamp's glass: u from its foot to the visor, a from -1 to 1 across, `back` behind the glass. It bulges
    ahead in the middle and its upper corners run a hand's width back along the cheeks."""
    edge_y = 0.655 + 0.163 * u
    edge_z = 0.742 - 0.107 * u + 0.05 * u * (1 - u)
    y = 0.65 + 0.182 * u
    z = 0.788 + 0.028 * math.sin(math.pi * min(1.0, 0.15 + 0.7 * u)) - 0.012 * u
    bend = abs(a) ** 2.2
    return (a * lamp_half(edge_y), y + (edge_y - y) * a * a, z + (edge_z - z) * bend - back)


# The clocks' shell: its open rim faces the rider, from the peak in front down to the tail, and it closes to a blunt nose
RIM_MID, RIM_UP, NOSE = (0.945, 0.635), (0.661, 0.749), (0.872, 0.782)
RIM_LONG, RIM_WIDE = 0.113, 0.088
RIM_OUT = (0.749, -0.661)


def shell(t, angle, share=1.0, lift=0.0):
    """A point of the clocks' shell: t from the rim to the nose, `angle` round it from the peak; `lift` towards the rider."""
    size = max(0.0, 1 - t ** 1.7) ** 0.6 * share
    y = RIM_MID[0] + (NOSE[0] - RIM_MID[0]) * t
    z = RIM_MID[1] + (NOSE[1] - RIM_MID[1]) * t
    up = math.cos(angle) * RIM_LONG * size
    # Wider above its middle than at its tail
    across = math.sin(angle) * RIM_WIDE * size * (1 + 0.14 * math.cos(angle))
    return (across, y + RIM_UP[0] * up + RIM_OUT[0] * lift, z + RIM_UP[1] * up + RIM_OUT[1] * lift)


def clocks(k):
    def seam(angle):
        return 0.07 + 0.17 * max(0.0, math.cos(angle)) ** 1.5

    round_ = 14 if k.low else 28
    k.sheet(lambda u, v: shell(seam(2 * math.pi * u) * v, 2 * math.pi * u), "alu", nu=round_, nv=3, thick=0.003)
    k.sheet(lambda u, v: shell(seam(2 * math.pi * u) + (0.999 - seam(2 * math.pi * u)) * v, 2 * math.pi * u), "cover", nu=round_, nv=4 if k.low else 9, thick=0.003)
    # The silver bezel, turned in over the rim and down to the face
    turn = [(1.0, 0.0), (0.97, 0.006), (0.87, 0.004), (0.84, -0.008)]
    k.sheet(lambda u, v: shell(0, 2 * math.pi * u, *turn[round(v * 3)]) if not k.low else shell(0, 2 * math.pi * u, 1 - 0.16 * v, 0.004 - 0.012 * v), "alu", nu=round_, nv=3, thick=0.002)
    k.sheet(lambda u, v: shell(0, 2 * math.pi * u, 0.86 * v, -0.007), "trim", nu=round_, nv=2, thick=0.002)

    def face(x, up, lift):
        return (x, RIM_MID[0] + RIM_UP[0] * up + RIM_OUT[0] * lift, RIM_MID[1] + RIM_UP[1] * up + RIM_OUT[1] * lift)

    tilt = (math.atan2(RIM_OUT[1], RIM_OUT[0]), 0, 0)
    # The round rev counter above, in a silver ring, and the grey display under it
    dial, reach = 0.027, 0.05
    ring = [(reach + 0.005, -0.004), (reach + 0.005, 0.003), (reach, 0.005), (reach - 0.003, 0.0)]

    def bezel(u, v):
        a = 2 * math.pi * u
        r, lift = ring[min(3, round(v * 3))]
        return face(math.sin(a) * r, dial + math.cos(a) * r, lift)

    if not k.low:
        k.sheet(bezel, "chrome", nu=24, nv=3, thick=0.001)
    k.sheet(lambda u, v: face(math.sin(2 * math.pi * u) * v * reach, dial + math.cos(2 * math.pi * u) * v * reach, -0.0015), "cover", nu=16 if k.low else 24, nv=2, thick=0.001)
    k.box((0.074, 0.004, 0.034), face(0, -0.052, -0.003), "display", rot=tilt, bevel=0)
    if k.low:
        return
    for i in range(13):
        a = math.radians(-125 + 250 * i / 12)
        r0, r1 = (0.036, 0.044) if i % 2 == 0 else (0.04, 0.044)
        mat = "needle" if i > 10 else "mark"
        k.rod(face(math.sin(a) * r0, dial + math.cos(a) * r0, 0.0016), face(math.sin(a) * r1, dial + math.cos(a) * r1, 0.0016), 0.0011, mat, seg=4)
    a = math.radians(-118)
    k.rod(face(0, dial, 0.0035), face(math.sin(a) * 0.036, dial + math.cos(a) * 0.036, 0.0035), 0.0013, "needle", seg=4)
    k.rod(face(0, dial, -0.004), face(0, dial, 0.0055), 0.006, "trim", seg=10)


def front_end(k):
    axle = (FRONT[1], FRONT[2])
    mid = E.along(axle, TOP, 0.5)
    for side, name in ((-1, "fork_left"), (1, "fork_right")):
        k.begin(name, (side * FORK_X, mid[0], mid[1]))
        E.usd_fork(k, side, axle, TOP, 0.0265, 0.0205, "gold", lug_mat="trim", split=0.4, cap_mat="alu", disc=(DISC_X, DISC_R), x=FORK_X, caliper_size=(0.05, 0.055, 0.105))
        # The gold leg's collar, where it narrows to the slider
        a, b = (side * FORK_X, axle[0], axle[1]), (side * FORK_X, TOP[0], TOP[1])
        k.rod(E.along(a, b, 0.43), E.along(a, b, 0.49), 0.03, "gold", seg=16)
    k.begin("body")
    E.yokes(k, FORK_X, axle, TOP, 0.06, mat="alu", lower=0.74)

    clamp = (TOP[0] + 0.045, TOP[1] - 0.005)
    k.begin("handlebar", (0, clamp[0], clamp[1]))
    for side in (-1, 1):
        k.tube([(0, clamp[0], clamp[1]), (side * 0.08, clamp[0] + 0.003, clamp[1]), (side * 0.18, GRIP[1] + 0.01, GRIP[2] + 0.085), (side * (GRIP[0] - 0.07), GRIP[1] + 0.003, GRIP[2] + 0.018),
                (side * (GRIP[0] + 0.065), GRIP[1], GRIP[2] - 0.01)], 0.0125, "alu", seg=8, smooth=2)
        k.cylinder(0.02, 0.05, (side * 0.045, clamp[0] - 0.022, clamp[1]), "alu", seg=12)
        E.lever_set(k, GRIP, side, 0.2)
        if side > 0 and not k.low:
            # The stem of the brake's reservoir, which the kit leaves clear of a bar as low as this one
            k.rod((GRIP[0] - 0.15, GRIP[1] - 0.004, GRIP[2] + 0.012), (GRIP[0] - 0.15, GRIP[1] + 0.034, GRIP[2] + 0.002), 0.009, "steel_dark", seg=8)
        # Black teardrop mirrors on bent stalks
        root, neck = (side * 0.225, GRIP[1] + 0.015, GRIP[2] + 0.06), (side * 0.3, GRIP[1] + 0.13, GRIP[2] + 0.075)
        k.tube([root, (side * 0.235, GRIP[1] + 0.07, GRIP[2] + 0.075), neck], 0.0075, "trim", seg=8, smooth=3)

        def ring(depth, share, side=side):
            """A ring of the shell `depth` forward of the glass, `share` of its full size: pointed to the outside."""
            out = []
            for i in range(16):
                a = 2 * math.pi * i / 16
                x = math.cos(a) * 0.076 * share
                y = math.sin(a) * 0.045 * share * (1 - 0.35 * math.cos(a))
                out.append((side * (0.345 + x), GRIP[1] + 0.15 + y + x * 0.12, GRIP[2] + 0.055 + depth))
            return out

        rings = [ring(0.0, 0.96), ring(0.006, 1.0), ring(0.02, 0.92), ring(0.036, 0.66), ring(0.044, 0.02)]
        k.sheet(lambda u, v, rings=rings: rings[round(v * 4)][round(u * 16) % 16], "trim", nu=16, nv=4, thick=0.001)
        face = ring(-0.0015, 0.93)
        middle = tuple(sum(q[i] for q in face) / 16 for i in range(3))
        k.sheet(lambda u, v, face=face, middle=middle: tuple(m + (q - m) * v for m, q in zip(middle, face[round(u * 16) % 16])), "mirror", nu=16, nv=2, thick=0.001)
    if not k.low:
        # Brake hoses down to both calipers, and the clutch cable
        k.tube([(0.2, GRIP[1], GRIP[2] + 0.06), (0.16, 1.0, 0.47), (0.13, 0.82, 0.52), (0.13, 0.6, 0.56), (0.12, 0.4, 0.62)], 0.005, "rubber", seg=5, smooth=2)
        k.tube([(-0.2, GRIP[1], GRIP[2] + 0.06), (-0.15, 1.0, 0.45), (-0.08, 0.88, 0.43)], 0.005, "rubber", seg=5, smooth=2)

    # The headlight: clear glass over a dark bowl, with a wide reflector above and a round lens under it. Only those two are
    # lit, so that the lamp keeps its shape with the light on
    k.begin("headlight", (0, 0.74, 0.74))
    k.sheet(lambda u, v: lamp(0.56 + 0.33 * u, (v - 0.5) * 1.24, 0.022), "headlight", nu=6, nv=12, thick=0.003)
    k.sheet(lambda u, v: (math.sin(2 * math.pi * u) * 0.036 * v, 0.705 + math.cos(2 * math.pi * u) * 0.036 * v, 0.79 - 0.014 * v * v), "headlight", nu=20, nv=4, thick=0.003)
    k.begin("body")
    k.sheet(lambda u, v: lamp(u, (v - 0.5) * 2), "glass", nu=8 if k.low else 10, nv=8 if k.low else 16, thick=0.003)
    if not k.low:
        k.sheet(lambda u, v: lamp(0.02 + 0.96 * u, (v - 0.5) * 1.9, 0.045), "trim", nu=8, nv=12, thick=0.004)
    hoop = [(0.038, 0.77), (0.041, 0.78), (0.046, 0.772), (0.05, 0.753)]
    if not k.low:
        k.sheet(lambda u, v: (math.sin(2 * math.pi * u) * hoop[min(3, round(v * 3))][0], 0.705 + math.cos(2 * math.pi * u) * hoop[min(3, round(v * 3))][0], hoop[min(3, round(v * 3))][1]), "chrome", nu=16 if k.low else 20, nv=3, thick=0.001)
    # The bright surround of the upper reflector, out to the corners
    for side in () if k.low else (-1, 1):
        k.sheet(lambda u, v, side=side: lamp(0.5 + 0.44 * u, side * (0.66 + 0.24 * v), 0.02 - 0.004 * v), "chrome", nu=5, nv=4, thick=0.002)
    k.loft([(0.56, 0.7, 0.82, 0.07, 2.4, 2.4, 0.6, 1, 0.6), (0.64, 0.672, 0.822, 0.098, 2.4, 2.2, 0.65, 1, 0.42), (0.69, 0.665, 0.818, 0.095, 2.4, 2.2, 0.65, 1, 0.4)], "trim", ring=12 if k.low else 18, steps=2)

    # The black visor over the glass: a thin blade, round in front, its two horns running back inside the cheeks
    def visor(u, v):
        a = (v - 0.5) * 2
        front = 0.806 - 0.135 * abs(a) ** 2.3
        half = 0.13 + 0.006 * math.sin(math.pi * u) - 0.025 * u * u
        return (a * half, 0.843 - 0.012 * (1 - u) ** 3 - 0.014 * a * a + 0.022 * u * u, front + (0.5 + 0.02 * a * a - front) * u)

    k.sheet(visor, "trim", nu=4 if k.low else 10, nv=8 if k.low else 14, thick=0.007)
    clocks(k)
    k.box((0.09, 0.07, 0.09), (0, 0.84, 0.575), "trim", bevel=0 if k.low else 0.015)

    for side in (-1, 1):
        # The red cheek from the lamp's edge back and up past the fork to the bar, and the short horn under it
        def cheek(u, v, z, y, side=side):
            return side * (max(lamp_half(y), 0.03) + 0.006 + 0.02 * math.sin(math.pi * min(1.0, 1.6 * u)) + 0.075 * max(0.0, 0.74 - z))

        E.coons(k, [(0.637, 0.82), (0.57, 0.843), (0.5, 0.876), (0.42, 0.94)], [(0.744, 0.645), (0.68, 0.65), (0.57, 0.725), (0.44, 0.885)], [(0.637, 0.82), (0.701, 0.737), (0.744, 0.645)],
                [(0.42, 0.94), (0.44, 0.885)], cheek, "paint", nu=14, nv=8, thick=0.012)
        E.coons(k, [(0.67, 0.672), (0.58, 0.7), (0.49, 0.735)], [(0.67, 0.642), (0.58, 0.662), (0.49, 0.72)], [(0.67, 0.672), (0.67, 0.642)], [(0.49, 0.735), (0.49, 0.72)],
                lambda u, v, z, y, side=side: side * (0.1 + 0.05 * u), "paint", nu=8, nv=3, thick=0.01)
        E.indicator(k, (side * 0.1, 0.67, 0.6), (side * 0.195, 0.665, 0.61), mat="clear", radius=0.021, stalk="trim")

        # The mudguard's skirts reach down inside the forks to their feet
        E.coons(k, [(0.8, 0.585), (0.7, 0.605), (0.59, 0.575)], [(0.7, 0.36), (0.675, 0.355), (0.655, 0.37)], [(0.8, 0.585), (0.735, 0.5), (0.7, 0.36)], [(0.59, 0.575), (0.635, 0.49), (0.655, 0.37)],
                lambda u, v, z, y, side=side: side * (0.071 + 0.006 * v), "paint", nu=8, nv=7, thick=0.007)

    def fender(u, v):
        a = math.radians(22 + 108 * u)
        across = (v - 0.5) * 2
        r = FRONT_R + 0.03 + 0.018 * max(0.0, 1 - u / 0.25) ** 2 - 0.045 * abs(across) ** 2.6
        half = 0.052 + 0.02 * min(1.0, u / 0.4)
        return (across * half, FRONT[1] + math.sin(a) * r, FRONT[2] + math.cos(a) * r)

    k.sheet(fender, "paint", nu=18, nv=8, thick=0.006)

    k.begin("brake_light", (0, 0.853, -1.09))
    k.loft([(-1.045, 0.832, 0.88, 0.052), (-1.085, 0.835, 0.876, 0.048), (-1.112, 0.843, 0.866, 0.03)], "brake", ring=12, steps=2)


def bodywork(k):
    k.begin("body")
    # The tank: high and round in front of the rider, its flanks full to a low corner by the frame, hollow at the knees
    k.loft([(0.44, 0.785, 0.88, 0.075), (0.4, 0.715, 0.93, 0.142, 2.6, 4), (0.335, 0.672, 0.966, 0.176, 2.5, 4.5, 0.4, 0.74, 0.94), (0.2, 0.69, 0.99, 0.187, 2.4, 4.5, 0.4, 0.7, 0.92),
            (0.05, 0.725, 0.985, 0.176, 2.4, 4, 0.42, 0.72, 0.9), (-0.06, 0.758, 0.942, 0.142, 2.3, 3.4), (-0.125, 0.785, 0.888, 0.106, 2.2, 3), (-0.16, 0.8, 0.85, 0.06)], "paint", ring=28, steps=3 if k.low else 4)
    # The filler: a bright ring of bolts round a dark key flap
    k.lathe([(0, 0.008), (0.05, 0.007), (0.056, 0.0), (0.056, -0.02), (0, -0.02)], (0, 0.986, 0.225), "alu", rot=(0.12, 0, 0), seg=28)
    k.box((0.022, 0.005, 0.045), (0, 0.995, 0.225), "steel_dark", rot=(0.12, 0, 0), bevel=0.002)
    for i in range(0 if k.low else 7):
        a = 2 * math.pi * i / 7
        k.cylinder(0.0042, 0.006, (math.sin(a) * 0.044, 0.9945 - math.cos(a) * 0.044 * 0.12, 0.225 + math.cos(a) * 0.044), "steel_dark", seg=6)

    for side in (-1, 1):
        # The dark grey cover over the airbox, from under the tank to the frame
        E.coons(k, [(0.17, 0.72), (0.03, 0.745), (-0.12, 0.752), (-0.27, 0.71)], [(0.13, 0.675), (0.0, 0.6), (-0.13, 0.575), (-0.215, 0.59)], [(0.17, 0.72), (0.155, 0.7), (0.13, 0.675)],
                [(-0.27, 0.71), (-0.255, 0.65), (-0.215, 0.59)], lambda u, v, z, y, side=side: side * (0.152 + 0.014 * math.sin(math.pi * u) * math.sin(math.pi * min(1.0, v + 0.15))), "cover", nu=12, nv=8, thick=0.012)
        # The silver tail: a long blade up under the seat to the lamp
        E.coons(k, [(-0.29, 0.7), (-0.42, 0.765), (-0.6, 0.822), (-0.82, 0.856), (-1.06, 0.884)], [(-0.31, 0.66), (-0.45, 0.692), (-0.62, 0.745), (-0.84, 0.795), (-1.075, 0.838)], [(-0.29, 0.7), (-0.31, 0.66)],
                [(-1.06, 0.884), (-1.075, 0.838)], lambda u, v, z, y, side=side: side * (0.148 - 0.088 * u ** 1.6 - 0.014 * (2 * v - 1) ** 2), "alu", nu=16, nv=6, thick=0.012)
        # The black grab rail between the blade and the pillion's seat
        k.tube([(side * 0.128, 0.822, -0.54), (side * 0.143, 0.856, -0.63), (side * 0.138, 0.882, -0.8), (side * 0.108, 0.898, -0.94)], 0.011, "trim", seg=8, smooth=3)
        E.indicator(k, (side * 0.05, 0.775, -1.0), (side * 0.155, 0.772, -1.01), mat="clear", radius=0.019, stalk="trim")
    # The tail's closed middle and the lamp's hood
    k.loft([(-0.3, 0.68, 0.76, 0.11, 3, 3), (-0.5, 0.735, 0.82, 0.118, 3, 3), (-0.8, 0.8, 0.866, 0.092, 3, 3), (-1.02, 0.838, 0.888, 0.06, 3, 3), (-1.055, 0.858, 0.888, 0.045, 3, 3)], "trim", ring=14, steps=1 if k.low else 3)

    # The seat: narrow at the tank, low for the rider, stepped up to a broad flat pillion
    k.loft([(-0.09, 0.755, 0.815, 0.085), (-0.14, 0.735, 0.812, 0.118, 3, 3), (-0.25, 0.72, 0.804, 0.148, 3, 3), (-0.38, 0.735, 0.816, 0.156, 3, 3), (-0.48, 0.78, 0.862, 0.142, 3, 3),
            (-0.56, 0.815, 0.898, 0.13, 3, 3), (-0.74, 0.845, 0.912, 0.124, 3, 3), (-0.89, 0.868, 0.924, 0.1, 3, 3), (-0.935, 0.888, 0.918, 0.07)], "seat", ring=18 if k.low else 22, steps=2 if k.low else 3)

    # The plate's hanger: a black tongue down behind the tyre
    def tongue(u, v):
        across = (v - 0.5) * 2
        return (across * (0.07 - 0.016 * u), 0.825 - 0.27 * u, -0.985 - 0.125 * u ** 0.8 + 0.02 * across * across)

    k.sheet(tongue, "trim", nu=8, nv=6, thick=0.012)
    E.plate(k, (0, 0.632, -1.108), size=(0.2, 0.15), lean=0.42)
    k.box((0.05, 0.026, 0.012), (0, 0.742, -1.063), "reflector", rot=(0.42, 0, 0), bevel=0.004)

    # The red hugger close over the front of the rear tyre, and on the left the long red blade of the chain's guard
    k.guard((REAR[1], REAR[2]), REAR_R + 0.03, 0.17, math.radians(14), math.radians(82), "paint", crown=0.04, nu=14, nv=8, thick=0.008)
    for side in (-1, 1):
        E.coons(k, [(-0.375, 0.42), (-0.43, 0.53), (-0.53, 0.6)], [(-0.375, 0.385), (-0.46, 0.43), (-0.56, 0.5)], [(-0.375, 0.42), (-0.375, 0.385)], [(-0.53, 0.6), (-0.56, 0.5)],
                lambda u, v, z, y, side=side: side * (0.086 + 0.018 * v), "paint", nu=8, nv=5, thick=0.007)
    E.coons(k, [(-0.24, 0.47), (-0.34, 0.492), (-0.55, 0.468), (-0.876, 0.425)], [(-0.255, 0.445), (-0.45, 0.425), (-0.63, 0.41), (-0.866, 0.413)], [(-0.24, 0.47), (-0.255, 0.445)],
            [(-0.876, 0.425), (-0.866, 0.413)], lambda u, v, z, y: -(0.128 + 0.012 * math.sin(math.pi * v)), "paint", nu=14, nv=4, thick=0.012)
    k.panel([(-0.6, 0.42), (-0.72, 0.415), (-0.7, 0.385), (-0.63, 0.38)], -0.124, 0.008, "paint", bevel=0.002)


def engine(k):
    # The cases, wide and black, with the sump under them
    k.loft([(0.24, 0.27, 0.42, 0.13), (0.18, 0.225, 0.48, 0.18, 4, 4), (0.0, 0.215, 0.5, 0.19, 4, 4), (-0.09, 0.24, 0.49, 0.165, 4, 4), (-0.14, 0.3, 0.45, 0.13)], "engine", ring=16 if k.low else 20, steps=2 if k.low else 3)
    k.box((0.2, 0.07, 0.2), (0, 0.2, 0.06), "engine", bevel=0.02)

    def up(t, x=0.0, out=0.0):
        """A point `t` up the leaning cylinders from the cases, `out` toward the radiator."""
        return (x, CASE[0] + t * math.cos(LEAN) - out * math.sin(LEAN), CASE[1] + t * math.sin(LEAN) + out * math.cos(LEAN))

    k.box((0.34, 0.15, 0.14), up(0.085), "engine", rot=(LEAN, 0, 0), bevel=0.014)
    for i in range(0, 5, 2 if k.low else 1):
        k.box((0.35, 0.005, 0.15), up(0.05 + i * 0.02), "engine_edge", rot=(LEAN, 0, 0), bevel=0)
    k.box((0.37, 0.08, 0.17), up(0.195), "engine", rot=(LEAN, 0, 0), bevel=0.016)
    k.box((0.36, 0.05, 0.15), up(0.257), "engine_edge", rot=(LEAN, 0, 0), bevel=0.018)
    # The cam chain's cover on the right end of the head, and the coils' caps along the top
    k.box((0.02, 0.2, 0.1), up(0.15, 0.188), "engine_edge", rot=(LEAN, 0, 0), bevel=0.008)
    for x in () if k.low else (-0.135, -0.045, 0.045, 0.135):
        k.cylinder(0.015, 0.03, up(0.29, x), "rubber", rot=(LEAN, 0, 0), seg=10)

    # The clutch's cover on the right with its raised cap, the generator's on the left, each with a ring of bolts
    for side, y, z, r in ((1, 0.375, 0.045, 0.1), (-1, 0.385, 0.125, 0.086)):
        k.lathe([(0, 0), (r, 0), (r, 0.02), (r * 0.93, 0.031), (r * 0.8, 0.034), (r * 0.74, 0.044), (r * 0.4, 0.05), (0, 0.05)], (side * 0.172, y, z), "engine", axis="x", rot=(0, 0, 0 if side > 0 else math.pi), seg=32)
        for i in range(0 if k.low else 8):
            a = 2 * math.pi * (i + 0.5) / 8
            k.cylinder(0.0052, 0.01, (side * 0.2, y + math.cos(a) * r * 0.95, z + math.sin(a) * r * 0.95), "steel", axis="x", seg=6)
    k.lathe([(0, 0), (0.04, 0), (0.04, 0.02), (0.034, 0.026), (0, 0.026)], (0.18, 0.31, 0.155), "engine_edge", axis="x", seg=22)
    k.lathe([(0, -0.006), (0.017, -0.006), (0.017, 0.004), (0, 0.004)], (0.206, 0.31, 0.155), "steel_dark", axis="x", seg=14)
    k.box((0.05, 0.1, 0.1), (-0.17, 0.38, -0.03), "engine_edge", bevel=0.014)
    # The oil filter ahead of the cases, the throttle bodies behind the head
    k.cylinder(0.034, 0.07, (0.06, 0.3, 0.27), "engine_edge", axis="z", seg=18)
    for x in () if k.low else (-0.135, -0.045, 0.045, 0.135):
        a = up(0.2, x, -0.08)
        k.rod(a, (x, a[1] + 0.05, a[2] - 0.09), 0.024, "rubber", seg=12)
    if not k.low:
        k.tube([(-0.185, 0.45, 0.02), (-0.2, 0.5, 0.05), (-0.195, 0.56, 0.02), (-0.15, 0.6, 0.0)], 0.013, "rubber", seg=8, smooth=3)
        k.tube([(0.16, 0.7, 0.36), (0.185, 0.69, 0.3), (0.18, 0.63, 0.25)], 0.017, "rubber", seg=8, smooth=3)

    # The radiator, leant with the forks, dark fins between its tanks
    k.box((0.31, 0.26, 0.034), (0, 0.585, 0.408), "trim", rot=(-0.2, 0, 0), bevel=0.008)
    k.box((0.255, 0.225, 0.006), (0, 0.5885, 0.4265), "vent", rot=(-0.2, 0, 0), bevel=0)
    for i in range(0 if k.low else 11):
        t = (i - 5) * 0.0195
        k.box((0.249, 0.003, 0.006), (0, 0.589 + t * math.cos(0.2), 0.4295 - t * math.sin(0.2)), "engine_edge", rot=(-0.2, 0, 0), bevel=0)

    # Four bronzed headers down past the cases, two and two into the box
    for x in (-0.135, -0.045, 0.045, 0.135):
        port = up(0.185, x, 0.085)
        k.tube([port, (x, port[1] - 0.04, port[2] + 0.045), (x * 0.97, 0.45, 0.362), (x * 0.9 + 0.005, 0.31, 0.352), (x * 0.7 + 0.015, 0.2, 0.3), (x * 0.45 + 0.03, 0.152, 0.2)], 0.0175, "header", seg=7 if k.low else 12, smooth=2 if k.low else 4)
    k.loft([(0.225, 0.13, 0.175, 0.07, 2.4, 2.4, 0.5, 1, 1, 0.03), (0.17, 0.112, 0.19, 0.095, 3, 3, 0.5, 1, 1, 0.03), (-0.1, 0.112, 0.19, 0.1, 3, 3, 0.5, 1, 1, 0.035), (-0.2, 0.13, 0.2, 0.08, 3, 3, 0.5, 1, 1, 0.06),
            (-0.235, 0.15, 0.2, 0.04, 3, 3, 0.5, 1, 1, 0.085)], "can", ring=18, steps=2)
    # The link pipe with its shield, and the short silencer cut off straight beside the wheel
    a, b = (0.178, 0.262, -0.29), (0.196, 0.4, -0.56)
    k.tube([(0.09, 0.165, -0.15), (0.135, 0.19, -0.2), a], [0.034, 0.034, 0.04], "can", seg=14, smooth=3)
    k.lathe([(0.03, -0.02), (0.045, 0.0), (0.057, 0.06), (0.06, 0.14), (0.06, 0.27), (0.056, 0.29)], a, "can", to=b, seg=26)
    k.lathe([(0.0605, 0.262), (0.062, 0.268), (0.062, 0.29), (0.052, 0.3), (0.03, 0.3), (0.03, 0.27), (0, 0.27)], a, "alu", to=b, seg=26)
    k.lathe([(0, 0.274), (0.0295, 0.2745), (0, 0.275)], a, "vent", to=b, seg=16)
    k.beam((0.2, 0.235, -0.13), (0.222, 0.3, -0.27), (0.012, 0.05), "alu", bevel=0.004)


def chassis(k):
    k.begin("body")
    head = (TOP[0] - 0.1, TOP[1] + 0.047)
    k.cylinder(0.036, 0.17, (0, head[0], head[1]), "alu", rot=(-RAKE, 0, 0), seg=16)
    # The backbone under the tank, the rails under the seat
    k.tube([(0, head[0], head[1] - 0.02), (0, 0.775, 0.3), (0, 0.76, 0.0), (0, 0.68, -0.14), (0, 0.45, -0.16)], 0.036, "alu", seg=10, smooth=2)
    for side in (-1, 1):
        k.tube([(side * 0.07, 0.7, -0.13), (side * 0.1, 0.71, -0.3), (side * 0.085, 0.79, -0.7), (side * 0.05, 0.84, -1.0)], 0.013, "frame", seg=6, smooth=2)
        # The silver hanger: from the headstock out round the radiator's end and down to the front of the cases
        k.tube([(side * 0.03, head[0] - 0.02, head[1] - 0.02), (side * 0.1, 0.77, 0.4), (side * 0.158, 0.705, 0.375)], [0.034, 0.032, 0.028], "alu", seg=10, smooth=2)
        E.panel(k, [(0.415, 0.735), (0.345, 0.745), (0.325, 0.66), (0.325, 0.5), (0.3, 0.415), (0.315, 0.385), (0.345, 0.385), (0.37, 0.5), (0.385, 0.64)], side * 0.172, 0.022, "alu", bevel=0.006)
        for y, z in ((0.445, 0.325), (0.41, 0.32)):
            k.cylinder(0.009, 0.01, (side * 0.186, y, z), "steel_dark", axis="x", seg=10)
        # The plate that carries the swingarm and the pegs, and the pillion's hanger back and up from it
        E.panel(k, [(-0.085, 0.59), (-0.15, 0.59), (-0.19, 0.5), (-0.21, 0.4), (-0.195, 0.3), (-0.13, 0.275), (-0.09, 0.36), (-0.085, 0.48)], side * 0.152, 0.022, "alu", bevel=0.006)
        for y, z, r in ((0.555, -0.115, 0.012), (PIVOT[0], PIVOT[1], 0.02), (0.33, -0.16, 0.01)):
            k.cylinder(r, 0.012, (side * 0.165, y, z), "steel_dark", axis="x", seg=12)
        k.beam((side * 0.158, 0.468, -0.19), (side * 0.166, 0.452, -0.4), (0.018, 0.026), "alu", bevel=0.005)
        k.beam((side * 0.158, 0.34, -0.19), (side * 0.166, 0.44, -0.4), (0.018, 0.024), "alu", bevel=0.005)
        k.beam((side * 0.166, 0.445, -0.38), (side * 0.168, 0.52, -0.505), (0.018, 0.03), "alu", bevel=0.005)
        k.beam((side * 0.185, 0.495, -0.48), (side * 0.185, 0.575, -0.53), (0.022, 0.028), "rubber", bevel=0.004)
    # The airbox between the covers
    k.loft([(0.18, 0.66, 0.75, 0.12, 4, 4), (0.0, 0.62, 0.76, 0.14, 4, 4), (-0.2, 0.62, 0.74, 0.135, 4, 4), (-0.26, 0.66, 0.72, 0.12, 4, 4)], "trim", ring=12, steps=1)
    engine(k)

    # The swingarm: a deep silver box each side, joined ahead of the wheel, its adjusters behind the axle
    for side in (-1, 1):
        k.loft([(-0.14, 0.355, 0.445, 0.02, 3, 3, 0.5, 1, 1, side * 0.115), (-0.34, 0.34, 0.415, 0.02, 3, 3, 0.5, 1, 1, side * ARM_X), (-0.62, 0.29, 0.35, 0.018, 3, 3, 0.5, 1, 1, side * ARM_X),
                (-0.79, 0.29, 0.342, 0.017, 3, 3, 0.5, 1, 1, side * ARM_X)], "alu", ring=12, steps=1 if k.low else 2)
        k.box((0.01, 0.036, 0.09), (side * (ARM_X + 0.02), REAR[1], REAR[2] - 0.005), "steel", bevel=0.004)
        k.cylinder(0.014, 0.014, (side * (ARM_X + 0.03), REAR[1], REAR[2]), "steel_dark", axis="x", seg=12)
    k.box((0.25, 0.07, 0.06), (0, 0.39, -0.26), "alu", bevel=0.012)
    k.rod((-0.168, PIVOT[0], PIVOT[1]), (0.168, PIVOT[0], PIVOT[1]), 0.016, "steel", seg=10)
    k.rod((-ARM_X, REAR[1], REAR[2]), (ARM_X, REAR[1], REAR[2]), 0.012, "steel", seg=10)
    # One shock, straight from the frame to the arm
    parts.shock(k, (0, 0.67, -0.2), (0, 0.4, -0.27), 0.034)
    parts.chain(k, x=-0.1, front=(0.4, -0.06, 0.036), rear=(REAR[1], REAR[2], 0.1))
    # The rear caliper over the arm on the right, on its bracket
    E.caliper(k, (REAR_DISC_X, REAR[1], REAR[2]), REAR_DISC_R, math.radians(105), size=(0.05, 0.048, 0.08))
    k.beam((0.118, 0.36, -0.72), (0.118, REAR[1] + 0.1, -0.75), (0.012, 0.04), "alu", bevel=0.003)

    parts.pegs(k, PEG, hanger=None, wide=0.05)
    # The brake pedal on the right and the gear lever with its rod on the left
    k.tube([(0.168, 0.33, -0.16), (0.18, 0.3, -0.07), (0.188, 0.31, 0.02)], 0.007, "alu", seg=6, smooth=2)
    k.box((0.04, 0.012, 0.03), (0.195, 0.316, 0.025), "rubber", bevel=0.003)
    k.tube([(-0.168, 0.335, -0.13), (-0.185, 0.325, -0.05), (-0.19, 0.33, 0.01)], 0.0065, "alu", seg=6, smooth=2)
    k.cylinder(0.01, 0.045, (-0.205, 0.331, 0.012), "rubber", axis="x", seg=8)
    k.rod((-0.182, 0.335, -0.085), (-0.186, 0.46, -0.06), 0.004, "steel", seg=6)
    k.side_stand((-0.13, 0.25, -0.1), (-0.28, 0.03, -0.06), 0.011, "steel_dark", seg=6)


def draw(k):
    wheels(k)
    front_end(k)
    bodywork(k)
    chassis(k)


def build():
    # The surface layers in the vertex colours: with baked maps the file is 1.5 MB, over the budget
    k = E.EKit(seed=119, colours=COLOURS, extra=EXTRA, layers=surface.config(), headroom=1.15)
    for lod in E.LODS:
        k.level(lod)
        draw(k)
    k.finish_lods(OUT, {"grip": GRIP, "peg": PEG, "seat": SEAT})
    E.previews(k, NAME, height=0.62, reach=0.95, extra={
        # The lamp and the clocks close, as the owner's pictures have them
        "nose-left": ((1.5, 1.6, 0.5), (0, 0.84, 0.6)), "nose-front": ((0.75, 1.3, 2.0), (0, 0.84, 0.62)),
        "nose-low": ((0.15, 0.95, 2.1), (0, 0.84, 0.62)), "nose-rider": ((0.12, 1.75, -0.55), (0, 0.93, 0.6)),
    })


build()
