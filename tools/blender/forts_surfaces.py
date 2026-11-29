# The surface maps of the old forts at the top of leg 3's hidden track (assets/forts/forts.glb, js/world/forts.js), as
# the houses' are made (village_surfaces.py): one atlas of the five kinds of face, each laid on its faces in metres
# (Scenery.surfaceUv) and repeating every PERIOD_M of the kind. The atlas is 3 x 2 cells (turf, granite, concrete;
# steel, hut stone, and one left empty: WorldForts.SURFACE `tile`), each its tile of SIZE px in the middle and the tile
# again round it PAD px deep, so a coarser mip level reads its own tile.
#
#   colour   a multiplier over the face's own colour (the file's vertex colours keep each stone's and blotch's shade
#            and the occlusion the kit baked), its mean MEAN, which the game lifts back (WorldForts.SURFACE_LIFT)
#   normal   the bump at two scales, in tangent space, u along the face's level edge and v up it
#   orm      occlusion (red: the cavities of the bump), roughness (green), metalness (blue, 0)
#
# The noise is a sum of waves whose whole number of cycles fit the tile, so every map repeats with no seam. No
# photograph is used: the kinds follow the owner's photos only as neutral words.
#
#   blender --background --factory-startup --python tools/blender/forts_surfaces.py
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common

SEED = 4417
SIZE = 256
PAD = 32
MEAN = 0.8
COLUMNS, ROWS = 3, 2
QUALITY = {"colour": 80, "normal": 82, "orm": 78}
# The metres one tile of each kind covers (WorldForts.SURFACE in js/world/forts.js holds the same)
PERIOD_M = {"turf": 2.0, "granite": 1.5, "concrete": 2.0, "steel": 1.0, "hutstone": 2.0}


def band(rng, low, high, slope=1.0, stretch=(1.0, 1.0)):
    """Tileable noise with whole cycles from `low` to `high` across the tile, an amplitude falling as 1/f^slope;
    `stretch` keeps the waves long in u or in v (grain), scaled to -1..1."""
    fy = np.fft.fftfreq(SIZE) * SIZE
    fx = np.fft.rfftfreq(SIZE) * SIZE
    FX, FY = np.meshgrid(fx, fy)
    f = np.hypot(FX * stretch[0], FY * stretch[1])
    amp = np.where((f >= low) & (f <= high), 1.0 / np.maximum(f, 1.0) ** slope, 0.0)
    phase = rng.uniform(0, 2 * np.pi, amp.shape)
    field = np.fft.irfft2(amp * np.exp(1j * phase), s=(SIZE, SIZE))
    field -= field.mean()
    return field / (np.abs(field).max() + 1e-9)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def normal_map(height, strength):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def turf(rng):
    """Alpine turf: tufts of dry grass in clumps, blades that stand up the slope, green in the hollows, bare soil."""
    clumps = band(rng, 6, 20, 0.6)
    blades = band(rng, 60, 128, 0.0, stretch=(1.0, 0.25))
    hollows = band(rng, 2, 6, 1.0)
    height = 0.6 * clumps + 0.35 * blades
    dry = smooth(clumps + 0.3 * hollows, -0.1, 0.5)
    green = smooth(-hollows, 0.1, 0.7)
    soil = smooth(-clumps, 0.55, 0.85)
    rgb = np.ones((SIZE, SIZE, 3)) * (1.0 + 0.18 * blades[..., None])
    rgb = rgb * (1 - 0.5 * dry[..., None]) + 0.5 * dry[..., None] * np.array([1.25, 1.12, 0.78])
    rgb = rgb * (1 - 0.15 * green[..., None]) + 0.15 * green[..., None] * np.array([0.85, 1.05, 0.7])
    rgb = rgb * (1 - 0.5 * soil[..., None]) + 0.5 * soil[..., None] * np.array([0.7, 0.6, 0.48])
    cavity = 1.0 - 0.25 * smooth(-clumps, 0.2, 0.9)
    rough = 0.97 - 0.03 * green
    return rgb * cavity[..., None], height, cavity, rough


def granite(rng, lichen_share=1.0):
    """Dressed granite: a coarse crystal grain of dark and pale specks, pits, tool marks, lichen in rings."""
    large = band(rng, 3, 10, 1.0)
    pits = smooth(band(rng, 30, 90, 0.3), 0.45, 0.85)
    grain = band(rng, 70, 128, 0.0)
    specks = smooth(band(rng, 90, 128, 0.0), 0.55, 0.75)
    height = 0.6 * large + 0.25 * grain - 0.35 * pits
    colour = 1.0 + 0.1 * band(rng, 2, 8, 1.0) + 0.16 * grain - 0.35 * specks
    lichen = smooth(band(rng, 8, 24, 0.8), 0.5, 0.72) * lichen_share
    rgb = np.stack([colour, colour, colour * 0.97], axis=-1)
    rgb = rgb * (1 - lichen[..., None] * 0.55) + lichen[..., None] * 0.55 * np.array([1.18, 1.1, 0.86])
    cavity = 1.0 - 0.22 * pits
    rough = 0.93 + 0.05 * pits - 0.04 * lichen
    return rgb * cavity[..., None], height, cavity, rough


def concrete(rng):
    """Cast concrete: the boards it was cast against (level lines every tenth of the tile), a sanded grain, air holes,
    dark rain streaks down from the top."""
    v = np.linspace(0, 1, SIZE, endpoint=False)
    boards = (np.abs(((v * 10) % 1.0) - 0.5) > 0.47).astype(float)[:, None] * np.ones((1, SIZE))
    grain = band(rng, 60, 128, 0.0)
    holes = smooth(band(rng, 80, 128, 0.0), 0.7, 0.85)
    streak = smooth(band(rng, 10, 40, 0.7, stretch=(1.0, 8.0)), 0.3, 0.8) * smooth(band(rng, 1, 3, 1.0), -0.2, 0.6)
    height = 0.3 * band(rng, 2, 8, 1.0) + 0.2 * grain - 0.2 * boards - 0.4 * holes
    colour = 1.0 + 0.06 * band(rng, 1, 5, 1.0) + 0.06 * grain - 0.15 * streak - 0.03 * boards
    rgb = np.stack([colour, colour * 0.99, colour * 0.96], axis=-1)
    cavity = 1.0 - 0.25 * holes - 0.15 * boards
    rough = 0.9 - 0.05 * streak
    return rgb * cavity[..., None], height, cavity, rough


def steel(rng):
    """Old painted steel plate: rows of rivets, the paint worn through to rust at the edges and in runs down it."""
    u = np.linspace(0, 1, SIZE, endpoint=False)
    U, V = np.meshgrid(u, u)
    # (a rivet every eighth of the tile along two rows near the plate's edges)
    rivets = np.zeros((SIZE, SIZE))
    for row in (0.06, 0.94):
        d = np.hypot(((U * 8) % 1.0 - 0.5) / 8, V - row)
        rivets = np.maximum(rivets, smooth(-d, -0.012, -0.004))
    runs = smooth(band(rng, 8, 30, 0.7, stretch=(1.0, 6.0)), 0.35, 0.8)
    pitting = smooth(band(rng, 60, 128, 0.0), 0.5, 0.8)
    rust = np.clip(runs * 0.8 + pitting * 0.5, 0, 1)
    height = 0.6 * rivets - 0.2 * pitting + 0.05 * band(rng, 40, 100, 0.2)
    colour = 1.0 + 0.05 * band(rng, 2, 8, 1.0)
    rgb = np.stack([colour, colour, colour * 1.02], axis=-1)
    rgb = rgb * (1 - 0.6 * rust[..., None]) + 0.6 * rust[..., None] * np.array([1.05, 0.72, 0.5])
    cavity = 1.0 - 0.15 * pitting
    rough = 0.6 + 0.3 * rust
    return rgb * cavity[..., None], height, cavity, rough


KINDS = {"turf": turf, "granite": granite, "concrete": concrete, "steel": steel, "hutstone": lambda rng: granite(rng, 0.5)}
STRENGTH = {"turf": 6.0, "granite": 5.0, "concrete": 3.0, "steel": 4.0, "hutstone": 5.0}


def webp(array, path, quality):
    """Rows from the top, 0..1, written as is (no colour transform)."""
    h, w = array.shape[:2]
    image = bpy.data.images.new(os.path.basename(path), w, h, alpha=False, float_buffer=False)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([np.clip(array[::-1], 0, 1), np.ones((h, w, 1))], axis=-1)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    written = common.save_webp(image, path, quality=quality)
    bpy.data.images.remove(image)
    return written


def main():
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "forts", "surface")
    os.makedirs(out, exist_ok=True)
    cell = SIZE + 2 * PAD
    atlas = {name: np.full((ROWS * cell, COLUMNS * cell, 3), 0.5) for name in ("colour", "normal", "orm")}
    for k, (kind, make) in enumerate(KINDS.items()):
        rng = np.random.default_rng(SEED + k)
        rgb, height, cavity, rough = make(rng)
        rgb = rgb * (MEAN / rgb.mean())
        maps = {
            "colour": rgb,
            "normal": normal_map(height, STRENGTH[kind]),
            "orm": np.stack([cavity, np.clip(rough, 0, 1), np.zeros_like(cavity)], axis=-1),
        }
        r0, c0 = (k // COLUMNS) * cell, (k % COLUMNS) * cell
        for name, tile in maps.items():
            atlas[name][r0:r0 + cell, c0:c0 + cell] = np.pad(tile, ((PAD, PAD), (PAD, PAD), (0, 0)), mode="wrap")
        print(f"{kind}: colour {rgb.min():.2f}..{rgb.max():.2f}")
    total = 0
    for name, array in atlas.items():
        total += webp(array, os.path.join(out, f"{name}.webp"), QUALITY[name])
    print(f"forts surface: {total} bytes into {out}")


main()
