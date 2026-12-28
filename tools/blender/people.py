# The people in the traffic's cars: a driver and passengers, seated, as parts the game puts together (js/people.js).
# Nobody in particular: plain clothes, no print, and every colour (skin, hair, clothes) is given by the game.
#   torso         about the hip point (the joint of the thigh and the back), upright along y; the game leans it
#   legs          about the hip point: the thighs forward, the shins down to the floor
#   head          about the base of the neck, facing +z; hair_short, hair_long, hair_bun, cap and glasses go with it
#   upper_arm, forearm
#                 along y from the near joint (-y) to the far one (+y), LENGTHS long, the outside of the bend +z
#   hand          about the wrist, the fingers along +y and the palm toward +z; hand_grip is closed on a wheel
# +x is the person's left. Lengths are metres, for a person of 1.75 m.
#   blender --background --factory-startup --python tools/blender/people.py
# TWISTY_PREVIEW=<dir> writes a picture of the parts put together.
import os
import sys

from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(__file__))
import bike_kit  # noqa: E402
from bike_kit import Kit, render  # noqa: E402
from common import ASSETS  # noqa: E402

OUT = os.path.join(ASSETS, "cars", "people.glb")
LENGTHS = {"upper_arm": 0.29, "forearm": 0.26}

bike_kit.MATERIALS.update({
    "skin": (0xC99A7C, 0.6, 0.0),
    "hair": (0x3A2A1E, 0.8, 0.0),
    "top": (0x3E5C7E, 0.9, 0.0),
    "trousers": (0x2C3140, 0.92, 0.0),
    "shoe": (0x1B1B1D, 0.7, 0.0),
    "cap": (0x8E2020, 0.85, 0.0),
    "shades": (0x101113, 0.15, 0.1),
    "eye": (0x17120F, 0.4, 0.0),
    "lip": (0x9A5B4C, 0.6, 0.0),
})


def head(k):
    k.begin("head")
    # The neck, then the face: (y, back, front, half-width)
    k.loft([(-0.05, -0.06, 0.045, 0.056), (0.04, -0.058, 0.04, 0.052), (0.09, -0.055, 0.045, 0.052)], "skin", axis="y", ring=8, steps=1)
    k.loft([(0.055, -0.03, 0.075, 0.03), (0.075, -0.055, 0.094, 0.048), (0.115, -0.085, 0.1, 0.066), (0.165, -0.1, 0.1, 0.075), (0.215, -0.102, 0.098, 0.077),
            (0.26, -0.09, 0.08, 0.066), (0.285, -0.05, 0.04, 0.035)], "skin", axis="y", ring=12, steps=1, sharp=80)
    # Nose, ears, eyes, brows and mouth: enough to read as a face across a road
    k.loft([(0.128, 0.09, 0.122, 0.016), (0.145, 0.09, 0.118, 0.012), (0.18, 0.09, 0.102, 0.007)], "skin", axis="y", ring=6, steps=1, sharp=80)
    for side in (-1, 1):
        k.box((0.012, 0.05, 0.03), (side * 0.078, 0.165, -0.005), "skin", bevel=0.004)
        k.box((0.02, 0.01, 0.008), (side * 0.03, 0.176, 0.0965), "eye", rot=(0, side * 0.25, 0), bevel=0)
        k.box((0.032, 0.007, 0.008), (side * 0.031, 0.195, 0.0965), "hair", rot=(0, side * 0.25, 0), bevel=0)
    k.box((0.04, 0.009, 0.008), (0, 0.107, 0.0985), "lip", bevel=0)

    # A cap of hair over the back and the crown, its front edge at the brow
    def scalp(name, down, thick=0.012):
        k.begin(name)
        g = thick
        k.loft([(down, -0.09 - g, -0.012, 0.064 + g), (0.15, -0.102 - g, 0.004, 0.077 + g), (0.2, -0.106 - g, 0.03, 0.079 + g), (0.225, -0.102 - g, 0.105, 0.077 + g),
                (0.262, -0.09 - g, 0.09, 0.068 + g), (0.29 + g, -0.055, 0.05, 0.042)], "hair", axis="y", ring=12, steps=1, sharp=80)

    scalp("hair_short", 0.1)
    scalp("hair_long", 0.09, 0.016)
    k.loft([(-0.07, -0.115, -0.05, 0.075), (0.02, -0.122, -0.03, 0.09), (0.12, -0.122, -0.01, 0.094), (0.2, -0.11, 0.01, 0.088)], "hair", axis="y", ring=10, steps=1, sharp=80)
    scalp("hair_bun", 0.1)
    k.loft([(0.2, -0.17, -0.1, 0.03), (0.235, -0.185, -0.095, 0.042), (0.27, -0.17, -0.09, 0.03)], "hair", axis="y", ring=8, steps=1, sharp=80)

    k.begin("cap")
    k.loft([(0.1, -0.098, -0.03, 0.074), (0.19, -0.112, 0.0, 0.086)], "hair", axis="y", ring=12, steps=1, sharp=80)
    k.loft([(0.2, -0.118, 0.112, 0.092), (0.235, -0.116, 0.11, 0.09), (0.28, -0.095, 0.085, 0.075), (0.305, -0.045, 0.04, 0.036)], "cap", axis="y", ring=12, steps=1, sharp=80)
    k.box((0.13, 0.008, 0.08), (0, 0.203, 0.135), "cap", rot=(0.18, 0, 0), bevel=0.003)

    k.begin("glasses")
    for side in (-1, 1):
        k.box((0.05, 0.032, 0.006), (side * 0.032, 0.174, 0.106), "shades", rot=(0, side * 0.22, 0), bevel=0)
        k.box((0.004, 0.008, 0.1), (side * 0.083, 0.182, 0.05), "shades", bevel=0)
    k.box((0.02, 0.006, 0.006), (0, 0.18, 0.11), "shades", bevel=0)


def body(k):
    k.begin("torso")
    # From the seat to the shoulders: (y, back, front, half-width)
    k.loft([(-0.1, -0.1, 0.1, 0.16), (0.0, -0.115, 0.115, 0.165), (0.14, -0.105, 0.115, 0.15), (0.3, -0.115, 0.12, 0.17), (0.4, -0.115, 0.1, 0.175),
            (0.455, -0.095, 0.06, 0.13), (0.49, -0.07, 0.045, 0.07)], "top", axis="y", ring=12, steps=1, sharp=80)
    for side in (-1, 1):
        # (the ball of the shoulder)
        k.loft([(0.33, -0.06, 0.05, 0.04, 2, 2, 0.5, 1, 1, side * 0.178), (0.385, -0.07, 0.06, 0.052, 2, 2, 0.5, 1, 1, side * 0.18), (0.43, -0.045, 0.035, 0.03, 2, 2, 0.5, 1, 1, side * 0.168)],
               "top", axis="y", ring=8, steps=1, sharp=80)

    k.begin("legs")
    for side in (-1, 1):
        x = side * 0.095
        k.tube([(x, 0.0, -0.05), (x + side * 0.01, 0.035, 0.2), (x + side * 0.02, 0.07, 0.42)], 0.075, "trousers", seg=8, smooth=1)
        k.tube([(x + side * 0.02, 0.07, 0.42), (x + side * 0.015, -0.12, 0.52), (x + side * 0.01, -0.3, 0.6)], 0.055, "trousers", seg=8, smooth=1)
        k.box((0.085, 0.07, 0.24), (x + side * 0.01, -0.34, 0.67), "shoe", bevel=0.015)


def arms(k):
    a, b = LENGTHS["upper_arm"] / 2, LENGTHS["forearm"] / 2
    k.begin("upper_arm")
    k.loft([(-a - 0.02, -0.045, 0.045, 0.045), (0, -0.045, 0.045, 0.045), (a + 0.02, -0.04, 0.042, 0.04)], "top", axis="y", ring=8, steps=1, sharp=80)
    k.begin("forearm")
    k.loft([(-b - 0.02, -0.04, 0.04, 0.04), (0, -0.036, 0.036, 0.036), (b - 0.03, -0.031, 0.031, 0.032)], "top", axis="y", ring=8, steps=1, sharp=80)
    k.loft([(b - 0.045, -0.023, 0.023, 0.026), (b + 0.01, -0.021, 0.021, 0.025)], "skin", axis="y", ring=8, steps=1, sharp=80)
    # An open hand: the palm, four fingers a little apart, and the thumb
    k.begin("hand")
    k.loft([(-0.005, -0.016, 0.016, 0.026), (0.04, -0.016, 0.017, 0.04), (0.085, -0.014, 0.014, 0.041)], "skin", axis="y", ring=8, steps=1, sharp=80)
    for i, (x, length) in enumerate(((-0.031, 0.062), (-0.0105, 0.074), (0.0105, 0.07), (0.031, 0.055))):
        k.beam((x, 0.08, 0), (x * 1.35, 0.085 + length, 0.004), (0.017, 0.017), "skin", bevel=0.004)
    k.beam((-0.034, 0.03, 0.006), (-0.072, 0.078, 0.014), (0.019, 0.019), "skin", bevel=0.004)
    k.begin("hand_grip")
    k.loft([(-0.005, -0.018, 0.018, 0.026), (0.035, -0.022, 0.03, 0.04), (0.075, -0.015, 0.04, 0.041), (0.095, 0.0, 0.035, 0.036)], "skin", axis="y", ring=8, steps=1, sharp=80)


def build():
    k = Kit(seed=61)
    body(k)
    head(k)
    arms(k)
    joined = k.finish(OUT, budget=4200, alone=tuple(k.nodes), unit=0.0005)
    out = os.environ.get("TWISTY_PREVIEW")
    if out:
        # The parts put about: the seated figure on its own, and the wigs and hands beside it
        put = {"torso": (0, 0, 0), "legs": (0, 0, 0), "head": (0, 0.5, 0), "hair_short": (0, 0.5, 0), "hair_long": (0.4, 0.5, 0), "hair_bun": (0.7, 0.5, 0), "cap": (1.0, 0.5, 0), "glasses": (0, 0.5, 0),
               "upper_arm": (0.5, 0.0, 0), "forearm": (0.65, 0, 0), "hand": (0.8, 0, 0), "hand_grip": (0.95, 0, 0)}
        for name, at in put.items():
            joined[name].location = bike_kit.B(at)
        render(k.scene, os.path.join(out, "people.png"), (1.4, 0.9, 2.6), (0.45, 0.3, 0.1), lens=60)


build()
