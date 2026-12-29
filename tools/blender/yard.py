# The things that stand in the yards of the mapped houses (js/world/farmyard.js puts them there by rule), after the
# owner's photos of the old lane of Andermatt and the farms by the road. Each is one node of assets/places/yard.glb,
# light enough to stand at every third house: its back is at z = 0 against the wall, its front toward -z, the ground at
# y = 0.
#   firewood  2.4 m of split logs, 1.6 m high, between two posts, under a board held down with stones
#   bench     a plain bench of planks on two blocks
#
#   blender --background --factory-startup --python tools/blender/yard.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common
from village_kit import Shape, finish, hexc, scale

SEED = 7741
BUDGET = 700
LOG, BOARD, STONE = hexc(0x9A7750), hexc(0x5E4B39), hexc(0x7F7A70)


def firewood():
    sh = Shape("firewood", SEED)
    high, deep = 1.55, 0.42
    # The dark behind the logs shows between them
    sh.box((-1.18, 0.0, -deep), (1.18, high, -0.02), hexc(0x352A20), skip=("-y", "+z"))
    y = 0.03
    while y < high - 0.1:
        x, h = -1.17, sh.rng.uniform(0.17, 0.2)
        while x < 1.1:
            e = min(1.17, x + sh.rng.uniform(0.17, 0.3))
            top, z = min(high, y + h), -deep - sh.rng.uniform(0.04, 0.1)
            tint = sh.jitter(LOG, 0.2, 0.05)
            # (a split log's end has three or four sides, never square)
            pts = [(x + 0.006, y + sh.rng.uniform(0, 0.03)), (e - 0.008, y + sh.rng.uniform(0, 0.03)), (e - sh.rng.uniform(0.01, 0.07), top - 0.008), (x + sh.rng.uniform(0.006, 0.07), top - 0.008)]
            sh.face([(u, v, z) for u, v in pts], tint, (0, 0, -1))
            (u0, v0), (u1, v1) = pts[3], pts[2]
            sh.face([(u0, v0, z), (u1, v1, z), (u1, v1, -deep), (u0, v0, -deep)], scale(tint, 0.6), (0, 1, 0))
            x = e
        y += h
    for x in (-1.27, 1.19):
        sh.box((x, 0.0, -deep - 0.02), (x + 0.08, high + 0.08, -deep + 0.06), BOARD, skip=("-y", "+y"))
    sh.box((-1.4, high + 0.09, -deep - 0.16), (1.4, high + 0.13, -0.01), scale(BOARD, 1.15), vary=0.05)
    for x, r in ((-0.9, 0.12), (0.1, 0.15), (1.0, 0.11)):
        sh.box((x - r, high + 0.13, -0.34), (x + r * 0.8, high + 0.13 + r, -0.34 + r * 1.7), STONE, skip=("-y",), vary=0.12)
    return sh


def bench():
    sh = Shape("bench", SEED + 1)
    wood = hexc(0x6A5A48)
    for z in (-0.5, -0.35, -0.2):
        sh.box((-0.85, 0.41, z), (0.85, 0.46, z + 0.13), wood, vary=0.08)
    for y in (0.62, 0.78):
        sh.box((-0.85, y, -0.07), (0.85, y + 0.11, -0.03), wood, vary=0.08)
    for x in (-0.6, 0.6):
        sh.box((x - 0.06, 0, -0.46), (x + 0.06, 0.41, -0.08), scale(wood, 0.7), skip=("-y", "+y"))
        sh.box((x - 0.03, 0.47, -0.03), (x + 0.03, 0.92, 0.0), scale(wood, 0.7), skip=("-y",))
    return sh


VIEWS = {"firewood": ((1.8, 1.7, -3.6), (0, 0.8, 0)), "bench": ((1.4, 1.4, -2.6), (0, 0.5, 0))}

if __name__ == "__main__":
    common.reset(SEED)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(common.ASSETS, "places", "yard.glb"), [firewood(), bench()], SEED, BUDGET, reach=0.4)
    if preview:
        from finds import previews
        previews(preview, VIEWS)
