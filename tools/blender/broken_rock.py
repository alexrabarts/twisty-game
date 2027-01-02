# The blasted rock of the bare tunnels and their mouths (js/world/rockmouth.js): two pictures from a scan of a real
# rock face, "Rock Face 03" of Poly Haven (CC0; photography Dario Barresi, processing Rico Cilliers; 2.7 m a tile).
# The scan is brown sandstone-like and the Susten's rock is grey granite, so most of its colour goes.
#   broken-normal.webp  red and green the OpenGL normal's x and y, blue the roughness
#   broken-tone.webp    the colour as a share of the rock's own, its mean at NEUTRAL, with the dark of the cracks in it
# The source pictures are not in the repo: give their folder, with diff, nor_gl, ao and rough as 2k PNG.
#   blender -b --factory-startup --python tools/blender/broken_rock.py -- <folder>
import os
import sys

import bpy
import numpy

sys.path.insert(0, os.path.dirname(__file__))
from common import ASSETS, new_image, save_webp  # noqa: E402

SIZE = 1024
NEUTRAL = 0.42
# The share of the scan's own colour that is kept
COLOUR = 0.22


def read(folder, name):
    image = bpy.data.images.load(os.path.join(folder, name + ".png"))
    image.colorspace_settings.name = "Non-Color"
    wide = image.size[0]
    pixels = numpy.empty(wide * wide * 4, dtype=numpy.float32)
    image.pixels.foreach_get(pixels)
    step = wide // SIZE
    pixels = pixels.reshape(SIZE, step, SIZE, step, 4)
    return pixels.mean(axis=(1, 3))[..., :3]


def blur(field, cycles):
    """The part of a tiling field that turns less than `cycles` times a tile."""
    f = numpy.hypot(numpy.fft.fftfreq(SIZE, 1 / SIZE)[:, None], numpy.fft.fftfreq(SIZE, 1 / SIZE)[None, :])
    return numpy.fft.ifft2(numpy.fft.fft2(field) * numpy.exp(-(f / cycles) ** 2)).real


def write(name, rgb, quality):
    out = numpy.ones((SIZE, SIZE, 4), dtype=numpy.float32)
    out[..., :3] = numpy.clip(rgb, 0, 1)
    image = new_image(name, SIZE, "Non-Color")
    image.pixels.foreach_set(out.ravel())
    print(name, save_webp(image, os.path.join(ASSETS, "rockface", name + ".webp"), quality))


def main():
    folder = sys.argv[sys.argv.index("--") + 1]
    colour, normal, ao, rough = (read(folder, n) for n in ("diff", "nor_gl", "ao", "rough"))
    linear = numpy.where(colour <= 0.04045, colour / 12.92, ((colour + 0.055) / 1.055) ** 2.4)
    grey = linear @ numpy.array([0.2126, 0.7152, 0.0722])
    # (a pale or dark part as wide as the tile shows each time it comes round: most of it goes)
    even = grey / numpy.maximum(blur(grey, 1.6) / grey.mean(), 0.2) ** 0.75
    shade = even * ao[..., 0] ** 1.3
    shade = NEUTRAL * shade / shade.mean()
    tint = linear / numpy.maximum(grey[..., None], 1e-4)
    tint = 1 + (tint / tint.mean(axis=(0, 1)) - 1) * COLOUR
    write("broken-tone", shade[..., None] * tint, 74)
    write("broken-normal", numpy.dstack([normal[..., 0], normal[..., 1], rough[..., 0]]), 80)


main()
