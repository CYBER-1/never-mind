"""Turns the photographs of lay.py into the pictures the page loads.

Two sheets for each thing, six pictures on each: the lamp above it, to its north, east, south
and west, and dusk. The first sheet holds what the thing gives back to the eye, measured
against a white cloth in the same light, so the page can multiply it with any light it likes.
The second one holds how much light still reaches the cloth.

    python table/pack.py <folder with the photographs> <folder for the page>
"""
import json
import pathlib
import sys

import numpy as np
import scipy.ndimage as nd
from PIL import Image

STATES = ["over", "north", "east", "south", "west", "dusk"]
SIZES = {"setting": (58, 44), "talking": (50, 50), "potatoes": (50, 40), "bread": (52, 46), "gravy": (44, 34),
         "beans": (42, 42), "pie": (44, 44), "glass": (34, 34), "tap": (20, 30)}
MOST, MOST_LIGHT = 3.0, 1.6                                 # the brightest value on each sheet


def light(folder, state):
    e = np.load(folder / f"empty-{state}.npz")["white"].astype(np.float64).mean(-1) / 0.8
    return nd.gaussian_filter(e, 3, mode="nearest")


def main(folder, out):
    out.mkdir(parents=True, exist_ok=True)
    lights, index = {s: light(folder, s) for s in STATES}, {"most": MOST, "mostLight": MOST_LIGHT, "states": STATES, "things": {}}
    for name, (wide, high) in SIZES.items():
        if not all((folder / f"{name}-{s}.npz").exists() for s in STATES):
            print("not there yet:", name)
            continue
        own, cloth = [], []
        for s in STATES:
            d = np.load(folder / f"{name}-{s}.npz")
            first = d["catch"] if "catch" in d else d["black"]
            h, w = first.shape[:2]
            y, x = np.mgrid[0:h, 0:w]
            cx, cy = ((x + 0.5) / w - 0.5) * wide, ((y + 0.5) / h - 0.5) * high
            H, W = lights[s].shape
            e = nd.map_coordinates(lights[s], [(cy / 72 + 0.5) * H - 0.5, (cx / 72 + 0.5) * W - 0.5], order=1, mode="nearest")
            a = np.clip(first.astype(np.float64), 0, None) / e[..., None]
            b = 1 - d["alpha"].astype(np.float64) if "alpha" in d else (d["white"].astype(np.float64) - d["black"]).mean(-1) / (0.8 * e)
            edge = np.clip(np.minimum(wide / 2 - np.abs(cx), high / 2 - np.abs(cy)) / 3.0, 0, 1)
            edge = edge * edge * (3 - 2 * edge)                                  # nothing ends at the border of a picture
            own.append(a * edge[..., None])
            cloth.append(np.clip(b, 0, None) * edge + 1 - edge)
        sheet = lambda p: np.concatenate([np.concatenate(p[:3], 1), np.concatenate(p[3:], 1)], 0)  # noqa: E731
        a = np.clip(sheet(own) / MOST, 0, 1) ** (1 / 2.2) * 255
        b = np.clip(sheet(cloth) / MOST_LIGHT, 0, 1) * 255
        Image.fromarray((a + 0.5).astype(np.uint8)).save(out / f"{name}.webp", quality=90, method=6)
        Image.fromarray((b + 0.5).astype(np.uint8)).save(out / f"{name}-light.webp", quality=88, method=6)
        index["things"][name] = {"wide": wide, "high": high}
        print(name, a.shape, round((out / f"{name}.webp").stat().st_size / 1000), "+", round((out / f"{name}-light.webp").stat().st_size / 1000), "KB")
    (out / "table.json").write_text(json.dumps(index))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
