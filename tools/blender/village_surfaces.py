# The surface maps of the village's houses and sheds (assets/village/houses.glb), as a world draws them: one atlas of
# the four kinds of face, each laid on its faces in metres (Scenery.surfaceUv), repeating every PERIOD_M of the kind.
# The atlas is 2 x 2 cells (plaster, stone; timber, roof: Scenery.SURFACE `tile`), each its tile of SIZE px in the
# middle and the tile again round it PAD px deep, so a coarser mip level reads its own tile (Scenery.atlasMaterial).
# A house is drawn many times over a window and its faces are a few large flat polygons each, so its surface cannot
# come from its vertex colours or from more triangles (the model-build skill, "Surfaces: layers, baked to maps"):
#
#   colour   a multiplier over the face's own colour (the file's vertex colours keep each stone's, board's and tile's
#            shade, and the occlusion the kit baked), its mean MEAN, which the game lifts back (Scenery.SURFACE_LIFT)
#   normal   the bump at two scales, in tangent space, u along the face's level edge and v up it
#   orm      occlusion (red: the cavities of the bump), roughness (green), metalness (blue, 0)
#
# Each layer is a named step that TWISTY_SURFACE switches off ("-speckle") or sets ("bump=1.5", "tone=0.5"), joined
# with ";", so a variant can be built into TWISTY_SURFACE_DIR and compared. The noise is a sum of waves whose whole
# number of cycles fit the tile, so every map repeats with no seam. No photograph is used.
#
#   blender --background --factory-startup --python tools/blender/village_surfaces.py
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common

SEED = 7310
# 256 px over 2 to 3 m is about 1 cm a pixel: the chase camera sees a house from 15 m and further, where a pixel is
# 2 cm or more, so more would only be filtered away
SIZE = 256
MEAN = 0.8
QUALITY = {"colour": 82, "normal": 84, "orm": 80}
# The kinds and the metres one tile of each covers (Scenery.SURFACE in js/world/scenery.js holds the same)
PERIOD_M = {"plaster": 3.0, "stone": 2.0, "timber": 2.0, "roof": 2.0}
LAYERS = ("tone", "speckle", "streaks", "cavity", "bump", "roughness", "wear", "dirt")


def config():
    cfg = {name: 1.0 for name in LAYERS}
    for item in filter(None, os.environ.get("TWISTY_SURFACE", "").split(";")):
        item = item.strip()
        if item.startswith("-"):
            cfg[item[1:]] = 0.0
        elif "=" in item:
            key, value = item.split("=", 1)
            cfg[key.strip()] = float(value)
        else:
            cfg[item] = 1.0
    unknown = set(cfg) - set(LAYERS)
    if unknown:
        raise SystemExit(f"TWISTY_SURFACE: no layer named {sorted(unknown)}")
    return cfg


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
    """Tangent-space normals of a height field in tile units (u right, v up), packed 0..1."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def plaster(rng, cfg):
    """Lime render: a trowelled surface, a sanded grain, blotches of damp and wash, rain streaks down from sills."""
    large = band(rng, 2, 6, 1.0)
    fine = band(rng, 40, 120, 0.5)
    grain = band(rng, 75, 125, 0.0)
    height = 0.6 * large + 0.3 * fine * cfg["bump"] + 0.12 * grain * cfg["bump"]
    colour = 1.0 + 0.07 * cfg["tone"] * band(rng, 1, 4, 1.0)
    colour *= 1.0 + 0.05 * cfg["speckle"] * grain
    # Streaks run down the wall: long in v, narrow in u, and fade in and out along their length
    streak = smooth(band(rng, 10, 40, 0.7, stretch=(1.0, 8.0)), 0.25, 0.8) * smooth(band(rng, 1, 3, 1.0), -0.2, 0.6)
    colour *= 1.0 - 0.09 * cfg["streaks"] * streak
    colour *= 1.0 - 0.06 * cfg["dirt"] * smooth(band(rng, 2, 8, 1.0), 0.3, 0.9)
    cavity = 1.0 - 0.1 * cfg["cavity"] * smooth(-fine, 0.2, 0.9)
    rough = 0.99 - 0.04 * cfg["roughness"] * streak
    tint = np.stack([colour, colour * 0.995, colour * 0.975], axis=-1)
    return tint * cavity[..., None], height, cavity, rough


def stone(rng, cfg):
    """Granite and gneiss rubble: a coarse crystal grain, pits, lichen in rings, dark where water stands."""
    large = band(rng, 3, 10, 1.0)
    pits = smooth(band(rng, 30, 90, 0.3), 0.45, 0.85)
    grain = band(rng, 60, 125, 0.0)
    height = 0.7 * large * cfg["bump"] + 0.2 * grain * cfg["bump"] - 0.35 * pits * cfg["bump"]
    colour = 1.0 + 0.1 * cfg["tone"] * band(rng, 2, 8, 1.0)
    colour = colour * (1.0 + 0.14 * cfg["speckle"] * grain)
    lichen = smooth(band(rng, 8, 24, 0.8), 0.45, 0.7) * cfg["wear"]
    cavity = 1.0 - 0.2 * cfg["cavity"] * pits
    rgb = np.stack([colour, colour, colour * 0.97], axis=-1)
    # Lichen: pale grey-green and a little rust
    rgb = rgb * (1 - lichen[..., None] * 0.6) + lichen[..., None] * 0.6 * np.array([1.12, 1.14, 0.98])
    rgb *= 1.0 - 0.08 * cfg["dirt"] * smooth(band(rng, 2, 6, 1.0), 0.2, 0.9)[..., None]
    rough = 0.94 + 0.05 * pits * cfg["roughness"] - 0.03 * lichen
    return rgb * cavity[..., None], height, cavity, rough


def timber(rng, cfg):
    """Larch boards weathered silver and brown: a grain that runs up the board, checks along it, a knot here and there."""
    grain = band(rng, 30, 160, 0.6, stretch=(1.0, 14.0))
    fibre = band(rng, 60, 125, 0.2, stretch=(1.0, 20.0))
    checks = smooth(band(rng, 60, 160, 0.2, stretch=(1.0, 30.0)), 0.6, 0.9)
    height = (0.45 * grain + 0.2 * fibre) * cfg["bump"] - 0.6 * checks * cfg["bump"]
    colour = 1.0 + 0.1 * cfg["tone"] * band(rng, 1, 5, 1.0) + 0.08 * cfg["speckle"] * grain
    # Sun and rain bleach the wood grey in patches
    silver = smooth(band(rng, 2, 7, 1.0), 0.0, 0.7) * cfg["wear"]
    rgb = np.stack([colour, colour * 0.97, colour * 0.93], axis=-1)
    rgb = rgb * (1 - 0.35 * silver[..., None]) + 0.35 * silver[..., None] * np.array([1.06, 1.08, 1.1]) * colour[..., None]
    cavity = 1.0 - 0.3 * cfg["cavity"] * checks
    rough = 0.82 + 0.1 * silver * cfg["roughness"]
    return rgb * cavity[..., None], height, cavity, rough


def roof(rng, cfg):
    """Clay tiles and slates under weather: tone from tile to tile, black and yellow lichen, moss in the laps."""
    grain = band(rng, 50, 125, 0.2)
    large = band(rng, 2, 8, 1.0)
    height = 0.4 * large * cfg["bump"] + 0.25 * grain * cfg["bump"]
    colour = 1.0 + 0.1 * cfg["tone"] * band(rng, 3, 12, 0.6) + 0.07 * cfg["speckle"] * grain
    lichen = smooth(band(rng, 14, 40, 0.6), 0.5, 0.75) * cfg["wear"]
    moss = smooth(band(rng, 2, 6, 1.0), 0.35, 0.9) * cfg["dirt"]
    rgb = np.stack([colour, colour, colour], axis=-1)
    rgb = rgb * (1 - 0.5 * lichen[..., None]) + 0.5 * lichen[..., None] * np.array([0.55, 0.53, 0.5])
    rgb = rgb * (1 - 0.35 * moss[..., None]) + 0.35 * moss[..., None] * np.array([0.62, 0.66, 0.42])
    cavity = 1.0 - 0.12 * cfg["cavity"] * smooth(-grain, 0.3, 0.9)
    rough = 0.86 + 0.08 * moss * cfg["roughness"]
    return rgb * cavity[..., None], height, cavity, rough


KINDS = {"plaster": plaster, "stone": stone, "timber": timber, "roof": roof}
STRENGTH = {"plaster": 1.5, "stone": 5.0, "timber": 8.0, "roof": 6.0}


PAD = 32


def webp(array, path, quality):
    """Rows from the top, 0..1, written as is (no colour transform)."""
    size = array.shape[0]
    image = bpy.data.images.new(os.path.basename(path), size, size, alpha=False, float_buffer=False)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([np.clip(array[::-1], 0, 1), np.ones((size, size, 1))], axis=-1)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    written = common.save_webp(image, path, quality=quality)
    bpy.data.images.remove(image)
    return written


def main():
    common.reset(SEED)
    cfg = config()
    out = os.environ.get("TWISTY_SURFACE_DIR") or os.path.join(common.ASSETS, "village", "surface")
    os.makedirs(out, exist_ok=True)
    cell = SIZE + 2 * PAD
    atlas = {name: np.zeros((2 * cell, 2 * cell, 3)) for name in ("colour", "normal", "orm")}
    for k, (kind, make) in enumerate(KINDS.items()):
        rng = np.random.default_rng(SEED + k)
        rgb, height, cavity, rough = make(rng, cfg)
        rgb = rgb * (MEAN / rgb.mean())
        maps = {
            "colour": rgb,
            "normal": normal_map(height, STRENGTH[kind] * cfg["bump"] if cfg["bump"] else 0.0),
            "orm": np.stack([cavity, np.clip(rough, 0, 1), np.zeros_like(cavity)], axis=-1),
        }
        # (cell k: column k % 2, row k // 2; the tile wrapped PAD px round itself)
        r0, c0 = (k // 2) * cell, (k % 2) * cell
        for name, tile in maps.items():
            atlas[name][r0:r0 + cell, c0:c0 + cell] = np.pad(tile, ((PAD, PAD), (PAD, PAD), (0, 0)), mode="wrap")
        print(f"{kind}: colour {rgb.min():.2f}..{rgb.max():.2f}")
    total = 0
    for name, array in atlas.items():
        total += webp(array, os.path.join(out, f"{name}.webp"), QUALITY[name])
    print(f"village surface: {total} bytes into {out}")


main()
