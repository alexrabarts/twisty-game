# The estate car of the car parks: a family car with a long roof, 4.7 m long, 1.8 m wide and 1.5 m high with its roof
# rails, on ten-spoke wheels where the hatchback has them (0.32 m tyres, 0.76 m out, 1.35 m ahead of and behind the
# middle). After the black one in the owner's photographs of the lookout over Airolo; no maker's name or badge.
#   blender --background --factory-startup --python tools/blender/car_estate.py
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from car_kit import HUB, Body, CarKit, preview  # noqa: E402
from common import ASSETS  # noqa: E402

OUT = os.path.join(ASSETS, "cars", "estate.glb")
AXLE, TRACK = 1.35, 0.76

TOP = [(-2.36, 0.93), (-2.33, 1.0), (-2.27, 1.05), (-2.25, 1.07), (-1.98, 1.405), (-1.8, 1.425), (-1.2, 1.45), (-0.3, 1.46), (0.2, 1.43), (1.04, 0.985), (1.08, 0.975),
       (1.95, 0.87), (2.2, 0.78), (2.28, 0.68), (2.32, 0.6)]
BELT = [(-2.4, 1.0), (-1.4, 0.98), (0.95, 0.905), (2.4, 0.88)]
LO = [(-2.36, 0.36), (-2.32, 0.28), (-2.2, 0.23), (-1.9, 0.2), (-0.9, 0.18), (0.9, 0.18), (1.95, 0.19), (2.2, 0.21), (2.28, 0.25), (2.32, 0.3)]
WIDTH = [(-2.36, 0.70), (-2.32, 0.82), (-2.2, 0.876), (-1.9, 0.895), (-1.0, 0.9), (0.9, 0.9), (1.75, 0.89), (2.05, 0.868), (2.2, 0.81), (2.28, 0.7), (2.32, 0.56)]
# Where the side glass starts and ends, with the pillar between the doors
GLASS = (-1.93, 0.95)
PILLAR = (-0.3, -0.2)
# (and the one behind the rear doors)
REAR_PILLAR = (-1.27, -1.19)
SCREEN = (0.2, 1.04)
REAR_SCREEN = (-2.25, -1.98)


def finish(z, row):
    if row < 2:
        return "vent"
    if row == 2:
        return "trim"
    if row < 6:
        return "paint"
    front = SCREEN[0] < z < SCREEN[1]
    rear = REAR_SCREEN[0] < z < REAR_SCREEN[1]
    cabin = REAR_SCREEN[1] < z < SCREEN[0]
    if row == 6:
        if PILLAR[0] < z < PILLAR[1] or REAR_PILLAR[0] < z < REAR_PILLAR[1]:
            return "trim"
        return "glass" if GLASS[0] < z < GLASS[1] else "paint"
    if row == 7:
        return "paint_roof" if cabin or front else "paint"
    if front or rear:
        return "glass"
    return "paint_roof" if cabin else "paint"


def build():
    k = CarKit(seed=31, colours={"paint": 0x101012, "paint_roof": 0x101012, "rim": 0xB0B3B8})

    k.begin("wheel", (TRACK, HUB, AXLE))
    k.road_wheel((TRACK, HUB, AXLE), rim=0.232, spokes=10)

    body = Body(k, TOP, BELT, LO, WIDTH, roof=1.46, roof_half=0.64, arches=[(-AXLE, 0.395), (AXLE, 0.395)],
                also=(GLASS[0], PILLAR[0], PILLAR[1], GLASS[1], 0.6, -0.8, *REAR_PILLAR))
    nose, tail = body.stations[-1], body.stations[0]

    k.begin("body")
    body.shell(finish)
    body.cabin(-2.0, 0.98, 0.27, seats=[(0.37, 0.5, -0.12, 0.5), (-0.37, 0.5, -0.12, 0.5), (0, 0.52, -0.98, 1.24)], dash=(0.52, 0.93), shelf=0.93, wheel=(0.37, 0.83, 0.34))
    # The cover of the load space, level with the foot of the windows
    k.box((1.5, 0.02, 0.62), (0, 0.9, -1.68), "dashboard", bevel=0)
    # Shut lines of the doors, and the bonnet's rear edge
    for z in (0.945, -0.25, -1.23):
        body.patch(z - 0.005, z + 0.005, 2.3, 6.0, "vent", lift=-0.004, thick=0.012)
    body.patch(1.05, 1.065, 7.6, 10.0, "vent", lift=-0.004)
    # Door handles
    for z in (-0.02, -0.98):
        for side in (-1, 1):
            k.box((0.024, 0.026, 0.13), body.point(z, 5.25, side, 0.006), "chrome", bevel=0.006)
    # Mirrors on the front doors
    for side in (-1, 1):
        root = body.point(0.84, 6.0, side)
        k.beam(root, root + Vector((side * 0.07, 0.03, -0.01)), (0.03, 0.03), "trim", bevel=0)
        k.loft([(0.76, 0.975, 1.045, 0.05, 2.6, 2.6, 0.5, 1, 1, root.x + side * 0.1), (0.79, 0.955, 1.075, 0.065, 3, 3, 0.5, 1, 1, root.x + side * 0.1),
                (0.84, 0.955, 1.075, 0.065, 3, 3, 0.5, 1, 1, root.x + side * 0.1), (0.88, 0.975, 1.05, 0.045, 2.6, 2.6, 0.5, 1, 1, root.x + side * 0.1)], "paint", ring=8, steps=1)
    # The nose: grille slot between the lamps, the lower intake and the plate
    body.patch(2.2, 2.28, 8.35, 10.0, "vent")
    body.plate(1, (0, 0.375), (0.86, 0.11), "vent")
    for x in (-0.3, 0.0, 0.3):
        body.plate(1, (x, 0.375), (0.012, 0.102), "trim", out=0.012)
    body.plate(1, (0, 0.5), (0.4, 0.1), "plate")
    # The tail: plate, a dark valance and the exhaust
    body.plate(-1, (0, 0.68), (0.44, 0.11), "plate")
    body.plate(-1, (0, 0.44), (1.0, 0.1), "trim")
    k.cylinder(0.04, 0.1, (0.42, 0.33, tail + 0.03), "chrome", axis="z", seg=8)
    body.patch(-2.0, -1.93, 8.0, 10.0, "paint", lift=0.014)
    # The roof rails and the bright line under the side glass
    for side in (-1, 1):
        k.tube([(side * 0.60, 1.44, -1.82), (side * 0.60, 1.485, -1.70), (side * 0.605, 1.507, -0.8), (side * 0.60, 1.485, 0.02), (side * 0.59, 1.43, 0.14)], 0.014, "trim", seg=5, smooth=1)
    body.patch(-1.93, 0.93, 5.96, 6.04, "chrome", lift=0.003)
    # Shark fin
    k.loft([(-1.75, 1.43, 1.45, 0.012), (-1.67, 1.43, 1.5, 0.022), (-1.55, 1.43, 1.46, 0.012)], "trim", ring=6, steps=1)

    # Lamps wrap the corners; each is lit by the game
    k.begin("headlights")
    body.patch(2.03, 2.28, 4.75, 6.9, "headlight")
    k.begin("taillights")
    body.patch(-2.32, -2.08, 4.7, 6.75, "taillight")
    for name, side in (("indicator_fl", 1), ("indicator_fr", -1)):
        k.begin(name, tuple(body.point(1.98, 5.8, side)))
        body.patch(1.93, 2.03, 5.0, 6.7, "indicator", sides=(side,))
    # The rear pair are the brake lamps too: on the tail, where they face back
    for name, side in (("indicator_rl", 1), ("indicator_rr", -1)):
        k.begin(name, (side * 0.47, 0.86, tail))
        body.plate(-1, (side * 0.47, 0.86), (0.3, 0.12), "brake")

    body.glaze()
    k.finish(OUT, budget=8000, alone=("wheel",))
    preview(k, "estate")


build()
