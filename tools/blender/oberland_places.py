# The stopping places of the Bernese Oberland legs, each one node of assets/places/oberland.glb, from the owner's
# photos as numbers and neutral words only (js/world/sights.js places them):
#   street_flags a wire from post to post over a village street; the two flags on it are the game's (js/world/flags.js)
#   grid_pad     a pad of concrete grid pavers with grass in the holes, three bikes wide
#
# Every node stands on its own origin, its front toward -z, the ground at y = 0. No name, no text and no maker's mark.
#
#   blender --background --factory-startup --python tools/blender/oberland_places.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Vector

import common
from finds import ball, previews
from village_kit import Shape, finish, hexc

SEED = 2310
BUDGET = 6000


def street_flags():
    """16 m from post to post, the wire 6.4 m up with a little sag. Its flags are the game's (js/world/flags.js)."""
    sh = Shape("street_flags", SEED + 6)
    STEEL = hexc(0x4A4C4E)
    half, top = 8.0, 6.6
    for s in (1, -1):
        sh.tube((s * half, -1.2, 0), (s * half, top + 0.15, 0), 0.07, 0.05, STEEL, sides=8)
        ball(sh, (s * half, top + 0.18, 0), 0.07, STEEL, rows=4, sides=7)
    wire = lambda x: top - 0.28 * (1 - (x / half) ** 2)
    n = 12
    for i in range(n):
        x0, x1 = -half + 2 * half * i / n, -half + 2 * half * (i + 1) / n
        sh.tube((x0, wire(x0), 0), (x1, wire(x1), 0), 0.012, 0.012, STEEL, sides=5)
    return sh


def grid_pad():
    sh = Shape("grid_pad", SEED + 7)
    # (darker than the stones are: it lies in full sun beside asphalt, where the true tone read as white and lime)
    PALE, TURF = hexc(0x42403C), hexc(0x262915)
    w, d, cell = 5.4, 3.0, 0.3
    nx, nz, rib = round(w / cell), round(d / cell), 0.045
    # Ribs and turf lie in one plane and share no ground, so the pad is flush and nothing on it flickers
    up, y = (0, 1, 0), 0.03
    quad = lambda x0, x1, z0, z1, colour: sh.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], colour, up)
    sh.box((-w / 2 - rib, -0.4, -d / 2 - rib), (w / 2 + rib, y, d / 2 + rib), PALE, vary=0.05, skip=("-y", "+y"))
    for i in range(nx + 1):
        x = -w / 2 + i * cell
        for k in range(nz + 1):
            z = -d / 2 + k * cell
            quad(x - rib, x + rib, z - rib, z + rib, sh.jitter(PALE, 0.08))
            if i < nx:
                quad(x + rib, x + cell - rib, z - rib, z + rib, sh.jitter(PALE, 0.08))
            if k < nz:
                quad(x - rib, x + rib, z + rib, z + cell - rib, sh.jitter(PALE, 0.08))
            if i < nx and k < nz:
                quad(x + rib, x + cell - rib, z + rib, z + cell - rib, sh.jitter(TURF, 0.25, 0.08))
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "oberland.glb"), [street_flags(), grid_pad()], SEED, BUDGET, reach=0.7)
    if preview:
        previews(preview, {"street_flags": ((2, 1.7, -14), (0, 4.2, 0)), "grid_pad": ((1.5, 2.4, -5.5), (0, 0, 0))})
