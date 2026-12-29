"""The spoon on the glass: one recorded tap (freesound 339017, ROBAMOS, CC0), struck three or
four times, each time a little different, in the same room as the family.

    python dinner/glass.py <tap.wav> <me-1.wav> <me-2.wav> <out>
    python dinner/glass.py hum <glass1_D#4_Fast_1_main.wav> <out.wav>

The hum is a finger going round the rim of a wine glass (Versilian Community Sample Library, CC0). It lasts as
long as the ring round the plate needs to close, and grows, so that the table can hear that words are coming.
"""
import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import fftconvolve, resample_poly

RATE = 48000


def load(file):
    x, r = sf.read(file)
    x = x.mean(1) if x.ndim > 1 else x
    return resample_poly(x, RATE, r) if r != RATE else x


def room(seconds=0.5, seed=5):
    rnd, t = np.random.default_rng(seed), np.arange(int(RATE * seconds)) / RATE
    return np.stack([rnd.normal(size=t.size) * np.exp(-t * 11) * (t > 0.008) for _ in range(2)], 1) / 60


def out(name, x, level):
    wet = np.stack([fftconvolve(x, r) for r in room().T], 1)
    y = np.pad(np.stack([x, x], 1), ((0, wet.shape[0] - x.size), (0, 0))) + wet
    y *= level / np.abs(y).max()
    y[-2400:] *= np.linspace(1, 0, 2400)[:, None]
    sf.write(name, y, RATE)


def main(tap, one, two, folder):
    x, folder = load(tap), pathlib.Path(folder)
    peak = int(np.abs(x).argmax())
    x = x[peak - 120:peak + int(0.9 * RATE)] * np.minimum(1, np.arange(int(0.9 * RATE) + 120) / 60)
    x /= np.abs(x).max()
    for name, taps, level in (("glass", (0.8, 0.95, 1.0), 0.42), ("glass-loud", (0.9, 1.0, 0.95, 1.1), 0.72)):
        y = np.zeros(int((0.23 * len(taps) + 1.2) * RATE))
        for i, k in enumerate(taps):
            a, b = 1000, 1000 + (3, -4, 5, -2)[i]
            z, at = resample_poly(x, a, b), int(i * 0.23 * RATE)
            y[at:at + z.size] += z * k
        out(folder / f"{name}.wav", y, level)
    for name, f in (("piano-1", one), ("piano-2", two)):
        out(folder / f"{name}.wav", load(f), 0.8)


def hum(file, to, ring=3.0, down=3.2):
    x = load(file)[int(1.0 * RATE):]
    step = 2 ** (-down / 12)
    at = np.arange(int((ring + 0.5) * RATE)) * step
    i = at.astype(int)
    y, t = x[i] * (1 - at + i) + x[i + 1] * (at - i), np.arange(at.size) / RATE
    slow = np.sqrt(np.convolve(resample_poly(y * y, 1, 480), np.hanning(25) / 12, "same").clip(1e-9))      # a finger is never quite even; less so here
    y /= np.interp(t, np.arange(slow.size) / 100, slow) ** 0.75
    y *= np.minimum(1, t / 0.5) ** 1.5 * (0.35 + 0.65 * np.minimum(1, t / ring) ** 1.4) * np.clip((ring + 0.45 - t) / 0.45, 0, 1) ** 2
    out(to, y, 0.085)


if __name__ == "__main__":
    hum(*sys.argv[2:]) if sys.argv[1] == "hum" else main(*sys.argv[1:])
