# bike-18: Alex's first bike, a silver 125 cc learner's commuter of 2010, from
# the owner's two reference pictures (the right side and the front
# three-quarter): a silver tank with a winged shroud each side, a long black
# seat stepped up for the pillion, slim silver tail fairings under a bright
# metal rack and grab rail, gloss black side panels, a round chrome-rimmed
# headlight under two black clock pods, a silver front mudguard with a deep
# rear skirt, black five-spoke cast wheels, conventional forks with silver
# lowers, twin shocks, an air-cooled finned single, a black header and a
# silver slotted heat shield over a long low silencer on the right.
# One front disc on the right; the rear brake is a DRUM in the hub, as on the
# real bike (BIKE_MODELS rearDrum): the node disc_rear holds the drum.
# No badge, no wordmark, no plate lettering.
# The same bike in red (`_red`) is Lucy's first, from the owner's picture: red tank, tail and lamp bowl, and all the rest black, the
# wings, the engine, the fork lowers, the rail and the exhaust's shield.
#
# Real size: 1,290 mm wheelbase, 780 mm seat, 18 inch wheels, 2.75 and 3.00
# tyres, a 245 mm front disc. The rest is measured off the side picture at
# that scale.
#   blender --background --factory-startup --python tools/blender/bikes/bike18_ybr125.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit_E as E  # noqa: E402
import bike_parts as parts  # noqa: E402
import surface  # noqa: E402

NAME = "bike18_ybr125"
FRONT, REAR = (0, 0.3, 0.645), (0, 0.306, -0.645)
FRONT_R, REAR_R, RIM = 0.3, 0.306, 0.2286
RAKE = math.radians(26.4)
FORK_LEN = 0.7
TOP = (FRONT[1] + FORK_LEN * math.cos(RAKE), FRONT[2] - FORK_LEN * math.sin(RAKE))
FORK_X = 0.09
DISC_X, DISC_R = 0.058, 0.1225
ARM_X = 0.115
GRIP = (0.335, 1.035, 0.19)
PEG = (0.2, 0.325, -0.13)
SEAT = (0, 0.778, -0.36)
PIVOT = (0.36, -0.2)
CLOCKS = (0.985, 0.44)
LAMP = (0.872, 0.5)
# The silencer, from the header's end to its tip
CAN = ((0.158, 0.2, -0.22), (0.178, 0.45, -0.9))

COLOURS = {"paint": 0x74787E, "paint_dark": 0x101113, "accent": 0x1A1B1E, "rim": 0x121315, "caliper": 0x2B2C30, "spring": 0x17181A, "trim": 0x17181A, "seat": 0x131315}
EXTRA = {
    # (0xB4B7BB at 0.55 metalness read as white in the game's sun; of 0x8C9095, 0x74787E and 0x9A9DA2 this one read as silver)
    # A metallic silver: bright flake under a clear coat, not a mirror (TWISTY_PAINT="colour,roughness,metalness" for a variant)
    "paint": (0x74787E, 0.32, 0.8),
    # The side panels and the pods, gloss black plastic
    "gloss": (0x0C0D0F, 0.2, 0.05),
    "alu": (0xAEB1B5, 0.38, 0.85),
    "casing": (0x8B8E92, 0.45, 0.75),
    "fins": (0x54575B, 0.55, 0.7),
    "frame": (0x101113, 0.45, 0.5),
    "pipe": (0x151618, 0.55, 0.5),
    "mirror": (0x5A5E64, 0.06, 1.0),
    "disc": (0x8A8D92, 0.42, 1.0),
    "plate": (0xB4B4AE, 0.7, 0.05),
    "chrome": (0xC9CCD0, 0.16, 1.0),
}

# What the red bike has in other finishes
RED = {
    "paint": (0xA30D14, 0.28, 0.35),
    "alu": (0x1B1C1F, 0.42, 0.6),
    "casing": (0x17181B, 0.5, 0.55),
    "fins": (0x101113, 0.6, 0.5),
}
# The finish of the parts that change side between the two: the wings, the front mudguard, the lamp's bowl and its rim
PARTS = {"silver": {"wing": "paint", "guard": "paint", "bowl": "trim", "ring": "chrome"},
         "red": {"wing": "gloss", "guard": "gloss", "bowl": "paint", "ring": "trim"}}
part = PARTS["silver"]

if os.environ.get("TWISTY_PAINT"):
    colour, rough, metal = os.environ["TWISTY_PAINT"].split(",")
    EXTRA["paint"] = (int(colour, 16), float(rough), float(metal))


def wheels(k):
    k.begin("wheel_front", FRONT)
    E.wheel(k, FRONT, FRONT_R, 0.078, RIM, spokes="cast", count=5, hub=0.042, blade=1.15, sweep=0.16)
    k.begin("wheel_rear", REAR)
    E.wheel(k, REAR, REAR_R, 0.09, RIM, spokes="cast", count=5, hub=0.055, blade=1.15, sweep=0.16)
    parts.sprocket(k, REAR, -0.075, 0.085)
    k.begin("disc_front", (DISC_X, FRONT[1], FRONT[2]))
    k.disc((DISC_X, FRONT[1], FRONT[2]), DISC_R, arms=5)
    # The rear drum on the hub's right: it turns with the wheel, its back plate and lever stay with the arm (chassis)
    k.begin("disc_rear", (0.055, REAR[1], REAR[2]))
    k.lathe([(0, -0.016), (0.07, -0.016), (0.079, -0.011), (0.079, 0.01), (0.073, 0.014), (0, 0.014)], (0.055, REAR[1], REAR[2]), "casing", axis="x", seg=28)


def cables(k):
    """The brake hose from the master cylinder down to the right fork, and the clutch cable to the headstock."""
    k.tube([(0.2, GRIP[1], GRIP[2] + 0.05), (0.15, 0.98, 0.42), (0.1, 0.8, 0.47), (0.1, 0.62, 0.49)], 0.005, "rubber", seg=5, smooth=2)
    k.tube([(-0.2, GRIP[1], GRIP[2] + 0.05), (-0.13, 0.99, 0.41), (-0.06, 0.86, 0.38)], 0.005, "rubber", seg=5, smooth=2)


def front_end(k):
    axle = (FRONT[1], FRONT[2])
    mid = E.along(axle, TOP, 0.5)
    for side, name in ((-1, "fork_left"), (1, "fork_right")):
        k.begin(name, (side * FORK_X, mid[0], mid[1]))
        a, b = (side * FORK_X, axle[0], axle[1]), (side * FORK_X, TOP[0], TOP[1])
        # Conventional forks: silver lowers, thin bright stanchions above
        k.box((0.05, 0.07, 0.055), E.along(a, b, 0.012), "alu", rot=E.tilt(a, b), bevel=0.012)
        # (the distant model shades by its points: in one piece the leg lost the dark middle beside the wheel, and from
        # straight ahead the bike turned 16 % brighter at the switch)
        pieces = 5 if k.low else 1
        # (each piece alone is under the size the distant model drops)
        keep, k.keep = k.keep, True
        for i in range(pieces):
            t0, t1 = i / pieces, (i + 1) / pieces
            k.rod(E.along(a, b, 0.02 + 0.48 * t0), E.along(a, b, 0.02 + 0.48 * t1), 0.0225 + 0.002 * t0, "alu", seg=10 if k.low else 16, top=0.0225 + 0.002 * t1)
        k.keep = keep
        k.rod(E.along(a, b, 0.49), E.along(a, b, 0.52), 0.027, "rubber", seg=14)
        k.rod(E.along(a, b, 0.5), E.along(a, b, 1.03), 0.0155, "chrome", seg=14)
        if side > 0:
            angle = math.radians(172)
            y, z = axle[0] + math.sin(angle) * DISC_R * 0.86, axle[1] + math.cos(angle) * DISC_R * 0.86
            k.beam((FORK_X, axle[0] + 0.11, axle[1] - 0.055), (DISC_X + 0.032, y + 0.02, z), (0.016, 0.03), "alu", bevel=0.004)
            E.caliper(k, (DISC_X, axle[0], axle[1]), DISC_R, angle, size=(0.046, 0.05, 0.088))
    k.begin("body")
    E.yokes(k, FORK_X, axle, TOP, 0.055, lower=0.79)

    clamp = (TOP[0] + 0.045, TOP[1] - 0.01)
    k.begin("handlebar", (0, clamp[0], clamp[1]))
    for side in (-1, 1):
        k.tube([(0, clamp[0], clamp[1]), (side * 0.07, clamp[0] + 0.004, clamp[1]), (side * 0.17, GRIP[1] - 0.005, GRIP[2] + 0.075), (side * (GRIP[0] - 0.07), GRIP[1], GRIP[2] + 0.012),
                (side * (GRIP[0] + 0.065), GRIP[1], GRIP[2] - 0.005)], 0.011, "frame", seg=7, smooth=2)
        k.cylinder(0.017, 0.05, (side * 0.045, clamp[0] - 0.025, clamp[1]), "alu", seg=10)
        E.lever_set(k, GRIP, side, 0.2)
        # Oval mirrors on bent stalks, their glass to the rider
        root, neck = (side * 0.215, GRIP[1] + 0.015, GRIP[2] + 0.045), (side * 0.272, GRIP[1] + 0.155, GRIP[2] + 0.04)
        k.tube([root, (side * 0.22, GRIP[1] + 0.08, GRIP[2] + 0.05), neck], 0.0065, "trim", seg=8, smooth=3)

        def oval(depth, share, side=side):
            """A ring of the shell `depth` forward of the glass, `share` of its full size."""
            ring = []
            for i in range(16):
                a = 2 * math.pi * i / 16
                x, y = math.cos(a) * 0.068 * share, math.sin(a) * 0.042 * share * (1 + 0.12 * math.cos(a))
                ring.append((side * (0.312 + x * 0.97 - y * 0.2), GRIP[1] + 0.182 + y * 0.97 + x * 0.2, GRIP[2] + 0.02 + depth))
            return ring

        rings = [oval(0.0, 0.96), oval(0.006, 1.0), oval(0.016, 0.94), oval(0.027, 0.7), oval(0.033, 0.02)]

        def shell(u, v, rings=rings):
            return rings[round(v * 4)][round(u * 16) % 16]

        k.sheet(shell, "trim", nu=16, nv=4, thick=0.001)
        face = oval(0.0015, 0.95)
        middle = tuple(sum(q[i] for q in face) / 16 for i in range(3))
        k.sheet(lambda u, v: tuple(m + (q - m) * v for m, q in zip(middle, face[round(u * 16) % 16])), "mirror", nu=16, nv=2, thick=0.001)
    if not k.low:
        cables(k)

    # The round headlight: the glass in its own node, the bowl and its chrome rim on the body
    y, z = LAMP
    k.begin("headlight", (0, y, z + 0.05))
    k.lathe([(0, 0.022), (0.03, 0.02), (0.06, 0.012), (0.078, 0.0), (0, -0.004)], (0, y, z + 0.05), "headlight", axis="z", seg=28)
    k.begin("body")
    k.lathe([(0, -0.075), (0.045, -0.068), (0.075, -0.035), (0.084, 0.0), (0.084, 0.012), (0, 0.012)], (0, y, z + 0.03), part["bowl"], axis="z", seg=22)
    k.lathe([(0.076, 0.012), (0.088, 0.008), (0.091, 0.018), (0.087, 0.029), (0.078, 0.03)], (0, y, z + 0.03), part["ring"], axis="z", seg=26)
    for side in (-1, 1):
        # The lamp's ear to the fork, the two clock pods, the amber indicators
        k.beam((side * (FORK_X - 0.006), y + 0.005, z - 0.075), (side * 0.076, y, z + 0.02), (0.012, 0.045), "alu", bevel=0.004)
        indicator(k, (side * 0.085, y - 0.02, z - 0.02), (side * 0.175, y - 0.02, z - 0.01), radius=0.019, stalk="trim")
        pod = (side * 0.05, CLOCKS[0], CLOCKS[1])
        k.lathe([(0, 0.052), (0.028, 0.048), (0.047, 0.026), (0.052, 0.0), (0.052, -0.026), (0, -0.026)], pod, "gloss", axis="z", rot=(-0.55, 0, 0), seg=18)
        k.lathe([(0, 0.0), (0.043, 0.0), (0.043, 0.003), (0, 0.003)], (pod[0], pod[1] + 0.0165, pod[2] - 0.0265), "dash", axis="z", rot=(-0.55, 0, 0), seg=20)
    k.box((0.07, 0.05, 0.06), (0, CLOCKS[0] - 0.045, CLOCKS[1] - 0.01), "trim", bevel=0.01)
    # The blank black board between the forks under the lamp
    k.box((0.17, 0.05, 0.016), (0, 0.757, 0.485), "gloss", rot=(-0.3, 0, 0), bevel=0.006)

    # The front mudguard: close over the tyre, its nose lifted, a deep skirt behind the forks
    def fender(u, v):
        a = math.radians(42 + 134 * u)
        across = (v - 0.5) * 2
        r = FRONT_R + 0.034 + 0.03 * max(0.0, 1 - u / 0.3) ** 2 - 0.05 * abs(across) ** 2.6
        half = 0.036 + 0.026 * min(1.0, u / 0.35) - 0.012 * max(0.0, (u - 0.75) / 0.25)
        return (across * half, FRONT[1] + math.sin(a) * r, FRONT[2] + math.cos(a) * r)

    k.sheet(fender, part["guard"], nu=20, nv=6 if k.low else 8, thick=0.005)
    for side in (-1, 1):
        k.beam((side * 0.056, 0.58, 0.55), (side * 0.078, 0.56, 0.52), (0.02, 0.05), "trim", bevel=0.004)

    k.begin("brake_light", (0, 0.888, -1.0))
    k.box((0.1, 0.042, 0.035), (0, 0.888, -1.0), "brake", rot=(-0.35, 0, 0), bevel=0.01)


def shroud_x(u, v, z, y):
    """How far the tank's wing stands out: full at its waist, in under the tank's top, at its nose and at its foot."""
    return 0.158 - 0.5 * max(0.0, y - 0.8) - 0.32 * max(0.0, 0.68 - y) - 0.22 * max(0.0, z - 0.33) - 0.1 * max(0.0, 0.05 - z)


def bodywork(k):
    k.begin("body")
    # The tank: a full round back over the knees' hollow, falling to the seat
    k.loft([(0.315, 0.8, 0.852, 0.04), (0.27, 0.73, 0.888, 0.095, 2.5, 2.8), (0.16, 0.69, 0.922, 0.138, 2.3, 3), (0.04, 0.68, 0.928, 0.146, 2.3, 3),
            (-0.08, 0.68, 0.902, 0.13, 2.3, 3), (-0.18, 0.7, 0.845, 0.1, 2.4, 3), (-0.245, 0.72, 0.785, 0.065)], "paint", ring=20 if k.low else 24, steps=3 if k.low else 4)
    k.lathe([(0, 0.014), (0.026, 0.013), (0.036, 0.006), (0.038, -0.01), (0, -0.01)], (0, 0.932, 0.075), "chrome", rot=(0.0, 0, 0), seg=22)

    for side in (-1, 1):
        def wing(u, v, z, y, side=side):
            return side * shroud_x(u, v, z, y)

        # The wing from the tank's shoulder down and forward past the headstock, its foot at the cylinder's head
        E.coons(k, [(0.27, 0.868), (0.17, 0.852), (0.075, 0.795)], [(0.462, 0.71), (0.4, 0.668), (0.235, 0.553), (0.155, 0.575), (0.05, 0.645), (-0.04, 0.662)],
                [(0.27, 0.868), (0.37, 0.805), (0.462, 0.71)], [(0.075, 0.795), (0.075, 0.73), (-0.04, 0.662)], wing, part["wing"], nu=14, nv=10, thick=0.014)
        # The side panel, gloss black, over the airbox and the battery
        E.coons(k, [(-0.06, 0.664), (-0.28, 0.675), (-0.5, 0.672)], [(-0.13, 0.515), (-0.23, 0.462), (-0.335, 0.455)], [(-0.06, 0.664), (-0.085, 0.585), (-0.13, 0.515)],
                [(-0.5, 0.672), (-0.41, 0.585), (-0.335, 0.455)], lambda u, v, z, y, side=side: side * (0.122 + 0.012 * max(0.0, 1 - abs(v - 0.42) / 0.3) - 0.16 * max(0.0, 0.57 - y)), "gloss", nu=10, nv=8, thick=0.01)
        # The tail fairing: a slim silver wedge under the seat's edge, up to the lamp
        E.coons(k, [(-0.44, 0.7), (-0.62, 0.758), (-0.8, 0.852), (-0.985, 0.924)], [(-0.44, 0.662), (-0.68, 0.692), (-0.86, 0.775), (-0.995, 0.872)], [(-0.44, 0.7), (-0.44, 0.662)],
                [(-0.985, 0.924), (-0.995, 0.872)], lambda u, v, z, y, side=side: side * (0.132 - 0.075 * u ** 2 - 0.012 * (2 * v - 1) ** 2), "paint", nu=12, nv=6, thick=0.012)
        indicator(k, (side * 0.06, 0.775, -0.92), (side * 0.155, 0.772, -0.93), radius=0.018, stalk="trim")
    # The tail's closed middle, behind the seat and round the lamp
    k.loft([(-0.8, 0.8, 0.866, 0.085), (-0.9, 0.82, 0.9, 0.075, 3, 3), (-0.99, 0.865, 0.922, 0.058, 3, 3)], "trim", ring=14, steps=3)

    # The seat: low for the rider, stepped up for a pillion
    k.loft([(-0.2, 0.72, 0.79, 0.055), (-0.28, 0.68, 0.782, 0.105, 3, 3), (-0.4, 0.67, 0.776, 0.13, 3, 3), (-0.53, 0.69, 0.79, 0.132, 3, 3), (-0.63, 0.735, 0.842, 0.122, 3, 3),
            (-0.76, 0.785, 0.876, 0.11, 3, 3), (-0.86, 0.825, 0.886, 0.085, 3, 3), (-0.895, 0.845, 0.875, 0.05)], "seat", ring=20, steps=3)

    # The grab rail each side and the little rack behind the seat
    for side in (-1, 1):
        k.tube([(side * 0.128, 0.79, -0.63), (side * 0.142, 0.87, -0.72), (side * 0.13, 0.925, -0.82), (side * 0.105, 0.94, -0.95), (side * 0.075, 0.945, -1.06), (0, 0.945, -1.075)],
               0.01, "alu", seg=8, smooth=3)
        k.tube([(side * 0.035, 0.945, -1.07), (side * 0.04, 0.945, -0.92), (side * 0.045, 0.915, -0.85)], 0.005, "alu", seg=6, smooth=2)
        k.rod((side * 0.1, 0.94, -0.955), (side * 0.075, 0.895, -0.94), 0.007, "alu", seg=6)
    for z in (-0.92, -1.0):
        k.rod((-0.1, 0.943, z), (0.1, 0.943, z), 0.005, "alu", seg=6)

    # Rear mudguard: an inner arch over the tyre and the long black tail that carries the plate
    k.guard((REAR[1], REAR[2]), REAR_R + 0.05, 0.13, math.radians(58), math.radians(118), "trim", crown=0.02, nu=10)

    def flap(u, v):
        across = (v - 0.5) * 2
        return (across * (0.075 - 0.012 * u), 0.835 - 0.345 * u, -0.88 - 0.185 * u ** 0.8 + 0.022 * across * across)

    k.sheet(flap, "trim", nu=10, nv=6, thick=0.008)
    E.plate(k, (0, 0.615, -1.024), size=(0.17, 0.13), lean=0.5)
    k.box((0.05, 0.026, 0.014), (0, 0.745, -0.962), "reflector", rot=(0.4, 0, 0), bevel=0.004)


def engine(k):
    # The cases: silver, a big round clutch cover on the right, the generator's on the left
    k.loft([(0.185, 0.27, 0.37, 0.06, 4, 4), (0.13, 0.21, 0.425, 0.08, 5, 5), (-0.1, 0.195, 0.43, 0.084, 5, 5), (-0.185, 0.24, 0.415, 0.07, 4, 4)], "casing", ring=18, steps=3)
    for side, z, r in ((1, -0.035, 0.096), (-1, 0.03, 0.08)):
        k.lathe([(0, 0), (r, 0), (r, 0.024), (r * 0.9, 0.031), (r * 0.84, 0.031), (r * 0.8, 0.038), (r * 0.5, 0.044), (0, 0.045)], (side * 0.078, 0.305, z), "alu", axis="x", rot=(0, 0, 0 if side > 0 else math.pi), seg=30)
        for i in range(0 if k.low else 6):
            a = 2 * math.pi * (i + 0.5) / 6
            k.cylinder(0.005, 0.008, (side * 0.108, 0.305 + math.cos(a) * r * 0.94, z + math.sin(a) * r * 0.93), "steel", axis="x", seg=5)
    # The leaning barrel and head, finned: it is air-cooled
    lean = 0.27

    def up(t, out=0.0):
        return (0, 0.415 + t * math.cos(lean) - out * math.sin(lean), 0.085 + t * math.sin(lean) + out * math.cos(lean))

    k.box((0.098, 0.15, 0.1), up(0.065), "fins", rot=(lean, 0, 0), bevel=0.006)
    # (every second fin in the distant model)
    for i in range(0, 7, 2 if k.low else 1):
        k.box((0.148, 0.0055, 0.15), up(0.018 + i * 0.0155), "casing", rot=(lean, 0, 0), bevel=0)
    for i in range(0, 4, 2 if k.low else 1):
        k.box((0.14 - 0.006 * i, 0.0055, 0.142 - 0.006 * i), up(0.134 + i * 0.0155), "casing", rot=(lean, 0, 0), bevel=0)
    k.box((0.108, 0.075, 0.108), up(0.16), "fins", rot=(lean, 0, 0), bevel=0.012)
    k.box((0.09, 0.028, 0.1), up(0.205), "alu", rot=(lean, 0, 0), bevel=0.01)
    k.cylinder(0.03, 0.016, (0.074, up(0.165)[1], up(0.165)[2]), "alu", axis="x", seg=16)
    k.cylinder(0.011, 0.04, (0.07, up(0.14, 0.05)[1], up(0.14, 0.05)[2]), "rubber", axis="x", rot=(0, 0, 0.5), seg=8)
    k.tube([(0.09, 0.565, 0.17), (0.075, 0.62, 0.16), (0.03, 0.66, 0.1)], 0.004, "rubber", seg=6, smooth=3)
    # The carburettor and its rubbers back into the airbox
    k.rod((0, 0.555, 0.07), (0, 0.555, -0.07), 0.024, "rubber", seg=12)
    k.cylinder(0.026, 0.09, (0, 0.55, 0.0), "alu", seg=12)
    k.box((0.055, 0.04, 0.05), (0, 0.49, 0.0), "casing", bevel=0.008)


def chassis(k):
    k.begin("body")
    head = (TOP[0] - 0.09, TOP[1] + 0.05)
    k.cylinder(0.032, 0.17, (0, head[0], head[1]), "frame", rot=(-RAKE, 0, 0), seg=12)
    # A single down tube to the front of the cases, a backbone under the tank, the rails under the seat
    k.tube([(0, head[0] - 0.05, head[1]), (0, 0.6, 0.29), (0, 0.33, 0.21)], 0.018, "frame", seg=8, smooth=2)
    k.tube([(0, head[0], head[1] - 0.01), (0, 0.74, 0.1), (0, 0.69, -0.16)], 0.024, "frame", seg=8, smooth=2)
    for side in (-1, 1):
        k.tube([(side * 0.03, 0.7, -0.08), (side * 0.095, 0.66, -0.2), (side * 0.1, 0.675, -0.5), (side * 0.085, 0.8, -0.82)], 0.012, "frame", seg=6, smooth=2)
        k.tube([(side * 0.06, 0.68, -0.13), (side * 0.095, 0.5, -0.19), (side * 0.095, PIVOT[0] - 0.05, PIVOT[1])], 0.015, "frame", seg=6, smooth=2)
        k.tube([(side * 0.098, 0.4, -0.22), (side * 0.108, 0.55, -0.4), (side * 0.108, 0.68, -0.52)], 0.011, "frame", seg=6, smooth=1)
        # The cast plate that carries the pegs
        E.panel(k, [(-0.1, 0.36), (-0.17, 0.42), (-0.3, 0.4), (-0.46, 0.35), (-0.44, 0.325), (-0.26, 0.315), (-0.13, 0.31)], side * 0.142, 0.012, "alu", bevel=0.003)
        # Twin shocks: a black coil over a bright rod
        parts.shock(k, (side * 0.142, 0.655, -0.51), (side * 0.142, 0.36, -0.6), 0.029)
        k.cylinder(0.017, 0.03, (side * 0.142, 0.655, -0.51), "frame", axis="x", seg=10)
        k.cylinder(0.014, 0.03, (side * 0.142, 0.355, -0.6), "steel", axis="x", seg=10)
    # The airbox behind the side panels
    k.loft([(-0.1, 0.52, 0.655, 0.06, 4, 4), (-0.2, 0.5, 0.665, 0.09, 4, 4), (-0.36, 0.52, 0.67, 0.09, 4, 4), (-0.44, 0.62, 0.68, 0.08, 4, 4)], "trim", ring=12, steps=1)
    engine(k)

    parts.swingarm(k, pivot=PIVOT, axle=(REAR[1], REAR[2]), x=ARM_X, size=(0.026, 0.045), mat="frame", brace=False)
    k.rod((-0.15, PIVOT[0], PIVOT[1]), (0.15, PIVOT[0], PIVOT[1]), 0.015, "steel", seg=10)
    k.rod((-0.135, REAR[1], REAR[2]), (0.135, REAR[1], REAR[2]), 0.009, "steel", seg=10)
    parts.chain(k, x=-0.075, front=(0.33, -0.13, 0.034), rear=(REAR[1], REAR[2], 0.085))
    # The chain's guard over the top run
    k.box((0.034, 0.03, 0.4), (-0.082, 0.42, -0.4), "trim", rot=(0.02, 0, 0), bevel=0.006)
    # The drum's back plate, its lever and the rod from the pedal
    k.lathe([(0, 0), (0.072, 0), (0.068, 0.007), (0.03, 0.013), (0, 0.013)], (0.0715, REAR[1], REAR[2]), "alu", axis="x", seg=24)
    k.beam((0.095, REAR[1] - 0.035, REAR[2] + 0.03), (0.095, REAR[1] - 0.105, REAR[2] + 0.045), (0.01, 0.018), "steel", bevel=0.002)
    rod = (0.095, REAR[1] - 0.1, REAR[2] + 0.045), (0.12, 0.27, -0.2)
    for i in range(3):
        k.rod(E.along(*rod, i / 3), E.along(*rod, (i + 1) / 3), 0.004, "steel", seg=6)

    # Exhaust: a black header round the front and under the cases, then the long silencer
    a, b = CAN
    k.tube([(0.0, 0.555, 0.19), (0.015, 0.535, 0.265), (0.05, 0.44, 0.305), (0.085, 0.27, 0.27), (0.11, 0.185, 0.16), (0.128, 0.17, 0.0), a], 0.019, "pipe", seg=10, smooth=4)
    k.lathe([(0.019, 0), (0.03, 0.03), (0.046, 0.13), (0.05, 0.28), (0.05, 0.43), (0.05, 0.58), (0.05, 0.7), (0.047, 0.722)], a, "pipe", to=b, seg=22)
    # Its bright tip and dark mouth
    k.lathe([(0.052, 0.655), (0.055, 0.665), (0.055, 0.72), (0.047, 0.73), (0.03, 0.73), (0.03, 0.7), (0, 0.7)], a, "alu", to=b, seg=22)
    k.lathe([(0.0, 0.705), (0.029, 0.7055), (0, 0.706)], a, "vent", to=b, seg=16)
    # The heat shield: a silver shell round the outer half, three slots through it
    length = math.dist(a, b)
    along = [(q - p) / length for p, q in zip(a, b)]
    pitch = math.atan2(along[1], -along[2])

    def shield(u, v):
        s = 0.07 + 0.5 * u
        r = (0.036 + 0.022 * min(1.0, s / 0.2))
        w = math.radians(-62 + 128 * v)
        across, rise = math.cos(w) * r, math.sin(w) * r
        c = [p + d * s for p, d in zip(a, along)]
        return (c[0] + across, c[1] + rise * math.cos(pitch), c[2] + rise * math.sin(pitch))

    k.sheet(shield, "alu", nu=12, nv=10, thick=0.004)
    for u0, u1, v0, v1 in () if k.low else ((0.2, 0.44, 0.66, 0.74), (0.54, 0.86, 0.66, 0.74), (0.54, 0.84, 0.36, 0.44)):
        def slot(u, v, u0=u0, u1=u1, v0=v0, v1=v1):
            uu = u0 + (u1 - u0) * u + 0.04 * v
            p, q = shield(uu, v0 + (v1 - v0) * v), [c + d * (0.07 + 0.5 * uu) for c, d in zip(a, along)]
            out = [m - n for m, n in zip(p, q)]
            size = math.sqrt(sum(o * o for o in out))
            return tuple(m + o / size * 0.0045 for m, o in zip(p, out))
        k.sheet(slot, "vent", nu=5, nv=2, thick=0.002)

    parts.pegs(k, PEG, hanger=(0.36, -0.15), wide=0.06)
    # The brake pedal on the right and the gear lever on the left
    k.tube([(0.15, 0.3, -0.13), (0.158, 0.262, -0.03), (0.165, 0.275, 0.07)], 0.007, "steel", seg=6, smooth=2)
    k.box((0.04, 0.012, 0.03), (0.17, 0.28, 0.075), "rubber", bevel=0.003)
    k.tube([(-0.12, 0.3, -0.08), (-0.155, 0.3, 0.0), (-0.16, 0.305, 0.06)], 0.006, "steel", seg=6, smooth=2)
    k.cylinder(0.01, 0.045, (-0.175, 0.306, 0.063), "rubber", axis="x", seg=8)
    k.side_stand((-0.12, 0.29, -0.12), (-0.26, 0.03, -0.05), 0.009, "steel_dark", seg=6)


def indicator(k, *args, **kw):
    """An indicator, kept at the middle level on the red bike: its other parts are dark enough that without the pale lamps the
    level was 6 % darker than the near one (tests/unit/far-match.test.js)."""
    keep, k.keep, signal = k.keep, part is PARTS["red"], E.LOW["signal"]
    if k.keep:
        E.LOW["signal"] = "signal"
    E.indicator(k, *args, **kw)
    k.keep, E.LOW["signal"] = keep, signal


def draw(k):
    wheels(k)
    front_end(k)
    bodywork(k)
    chassis(k)


def build(name, suffix):
    global part
    part = PARTS[name]
    extra = {**EXTRA, **(RED if name == "red" else {})}
    colours = {**COLOURS, "paint": extra["paint"][0]}
    # The surface layers baked into maps, as the trail single's (maps.py; TWISTY_MAPS_SURFACE for a variant build)
    k = E.EKit(seed=118, colours=colours, extra=extra, maps=surface.config(surface.STEPS, env=os.environ.get("TWISTY_MAPS_SURFACE", "")), headroom=1.15)
    for lod in E.LODS:
        k.level(lod)
        draw(k)
    k.finish_lods(os.path.join(E.OUT_DIR, NAME + suffix + ".glb"), {"grip": GRIP, "peg": PEG, "seat": SEAT})
    E.previews(k, NAME + suffix, height=0.62, reach=0.92)


# (TWISTY_SCHEME=red builds the one)
for name, suffix in (("silver", ""), ("red", "_red")):
    if os.environ.get("TWISTY_SCHEME", name) == name:
        build(name, suffix)
