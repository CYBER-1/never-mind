"""The sound of the film: the dinner as the page plays it, the thread that sews words without letters, and an old piano.

    python film/sound.py <mixes of the dinner> <Freesound recordings> <Upright Piano, Knight> <out.wav>

The piano is the "Knight" upright of the Versilian Community Sample Library (CC0), one note at a time. Its tune is
"Home! Sweet Home!" by Henry Bishop, 1823. Three of its notes are wrong on purpose. When what happens is in score.json,
which film/shoot.mjs record writes.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "dinner"))
import mix  # noqa: E402

RATE = 48000
STEPS = dict(zip("C C# D D# E F F# G G# A A# B".split(), range(12)))
BEAT = 0.46

score = json.loads((HERE / "score.json").read_text())
tune = json.loads((HERE / "tune.json").read_text())
marks = {what: t for t, what in reversed(score["marks"])}
END = marks["last"] + 8
out = np.zeros((int((END + 1) * RATE), 2))
chance = np.random.default_rng(5)


def put(sound, at, loud=1.0, side=0.0, into=None):
    into = out if into is None else into
    if sound.ndim == 1:
        a = (side + 1) * np.pi / 4
        sound = np.stack([sound * np.cos(a), sound * np.sin(a)], 1) * 1.414
    i = int(round(at * RATE))
    n = min(len(sound), len(into) - i)
    if n > 0:
        into[i:i + n] += sound[:n] * loud


def faded(x, come=0.02, go=0.1):
    x = x.copy()
    a, b = int(come * RATE), int(go * RATE)
    x[:a] *= np.linspace(0, 1, a)[:, None] if x.ndim == 2 else np.linspace(0, 1, a)
    x[-b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None] if x.ndim == 2 else np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


# ---------------------------------------------------------------- the piano

class Piano:
    def __init__(self, folder):
        self.notes = {}
        for f in Path(folder).glob("Player_vl1_rr1_*.wav"):
            step, octave = re.search(r"_([A-G]#?)(\d)\.wav$", f.name).groups()
            self.notes[STEPS[step] + 12 * (int(octave) + 2)] = f
        self.read = {}

    def note(self, pitch, long, strength):
        near = min(self.notes, key=lambda n: (abs(n - pitch), n))
        if near not in self.read:
            x, rate = soundfile.read(self.notes[near], always_2d=True)
            x = x.mean(1)
            on = int(np.argmax(np.abs(x) > 0.12 * np.abs(x).max()))
            x = x[max(0, on - int(0.003 * rate)):]
            body = x[int(0.02 * rate): int(0.4 * rate)]
            self.read[near] = (x / (np.sqrt((body ** 2).mean()) + 1e-9), rate)
        x, rate = self.read[near]
        old = 0.10 * np.sin(pitch * 2.7) + 0.03 * chance.standard_normal()                    # nobody has tuned it for years
        step = 2 ** ((pitch + old - near) / 12) * rate / RATE
        n = int(min((long + 0.5) * RATE, (len(x) - 2) / step))
        at = np.arange(n) * step
        i = at.astype(int)
        y = x[i] * (1 - at + i) + x[i + 1] * (at - i)
        k = min(n, int(0.32 * RATE))
        y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
        soft = sosfilt(butter(1, 1500 + 5200 * strength, "low", fs=RATE, output="sos"), y)
        return soft * strength


def room(sound, much=0.22, seconds=0.9):
    n = int(seconds * 1.3 * RATE)
    t = np.arange(n) / RATE
    wet = []
    for side in (0, 1):
        noise = np.random.default_rng(20 + side).standard_normal(n) * 10 ** (-3 * t / seconds)
        noise = sosfilt(butter(1, [160, 3800], "band", fs=RATE, output="sos"), noise)
        noise[: int(0.014 * RATE)] = 0
        wet.append(fftconvolve(sound[:, side], noise / np.sqrt((noise ** 2).sum()))[: len(sound)])
    return sound + np.stack(wet, 1) * much


# The left hand: eight quavers a bar. F, C7 and B flat in one breath.
F, C, B = [41, 48, 53, 48], [43, 48, 52, 58], [46, 53, 58, 53]
BARS = [F + C, F + F, C + C, F + F, F + C, F + F, C + C, [41, 48, 53, 48, 53, None, None, None],
        F + F, C + C, F[:2] + [None, None] + C[:2] + [None, None], F + F, B + B, F + F, C + C, [41, 48, 53, 57, 60, None, None, None]]

piano = Piano(sys.argv[3])
keys = np.zeros_like(out)


def left(bars, start, strength, stop=1e9):
    for k, bar in enumerate(bars):
        for i, note in enumerate(bar):
            at = start + (k * 4 + i / 2) * BEAT
            if note and at < stop:
                put(piano.note(note, BEAT * (0.9 if i % 4 else 1.7), strength * (1.25 if i % 4 == 0 else 0.85) * chance.uniform(0.9, 1.1)), at + chance.uniform(-0.008, 0.008), 0.055, -0.22, keys)


def right(notes, start, strength):
    beat = 0.0
    for note, long, wrong in notes:
        if note:
            heavy = 1.12 if (beat - 1) % 4 == 0 else 1.0
            put(piano.note(note, long * BEAT * 1.05, strength * heavy * chance.uniform(0.94, 1.06)), start + beat * BEAT + chance.uniform(-0.010, 0.010), 0.085, 0.16, keys)
            if long >= 3 and not wrong:
                put(piano.note(note - 12, long * BEAT, strength * 0.4), start + beat * BEAT + 0.012, 0.06, 0.1, keys)
        beat += long


# At first only the left hand plays. The tune is missing. It comes with the title, and again at the end.
left(BARS[:5], 0.9, 0.42, stop=8.9)
put(piano.note(41, 4, 0.4), 9.2, 0.055, -0.2, keys)
right(tune["open"], marks["title"] + 0.15, 0.6)
left(BARS[:4], marks["title"] + 0.15 + BEAT, 0.36)
start = marks["the pattern"] + 0.7
right(tune["close"], start, 0.66)
left(BARS, start + BEAT, 0.42)
put(piano.note(29, 5, 0.5), start + 61 * BEAT, 0.06, -0.2, keys)
out += room(keys)

# ---------------------------------------------------------------- the dinner

mixes = Path(sys.argv[1])


def track(name):
    x, rate = soundfile.read(mixes / f"{name}.wav", always_2d=True)
    assert rate == RATE
    return np.repeat(x, 2, 1) if x.shape[1] == 1 else x


for at, name, *part in score["score"]:
    x = track(name)
    if part:
        a, b = part
        if name == "gravy":
            b = min(b, a + marks["tap"] - at + 0.12)
        x = faded(x[int(a * RATE): int(b * RATE)], 0.03, 0.12)
    put(x, at, 0.66 if name == "piano" and part[0] > 2 else 1.0)                          # five people laughing at once are loud

# ---------------------------------------------------------------- the talk without words: thread through cloth, then everybody laughs

sounds = Path(sys.argv[2])


def thread(k):
    n = int(0.10 * RATE)
    t = np.arange(n) / RATE
    x = chance.standard_normal(n) * np.minimum(1, t / 0.012) * np.exp(-t * 46)
    x = sosfilt(butter(2, [700 + 240 * (k % 5), 2600 + 300 * (k % 4)], "band", fs=RATE, output="sos"), x)
    knock = np.sin(2 * np.pi * (150 + 12 * (k % 7)) * t) * np.exp(-t * 90) * 0.5
    return (x + knock) * 0.13


for k, at in enumerate(score["ticks"]):
    put(thread(k), at, chance.uniform(0.6, 1.0), chance.uniform(-0.6, 0.6))
for k in range(175):
    put(thread(k), 0.5 + k / 175 * 2.6, 0.13 * chance.uniform(0.6, 1.0), (k // 7 - 12) / 16)
for k in range(150):                                                                          # the pattern of the evening
    put(thread(k), marks["the pattern"] + 0.1 + k / 150 * 4.5, 0.11 * chance.uniform(0.5, 1.0), chance.uniform(-0.7, 0.7))

place, laugh = mix.Room(), np.zeros((2, 6 * RATE))
seats = {"dana": "left", "jo": "top-left", "theo": "top", "nia": "top-right", "ray": "right"}
for who, file, a, b, later, db, pitch in mix.LAUGHS["l5"]:
    place.put([laugh[0], laugh[1], np.zeros(6 * RATE)], mix.level(mix.read(sounds / f"{file}.wav", a, b, pitch), 0.08 * 10 ** (db / 20)), int(later * RATE), mix.SEATS[seats[who]])
laugh *= 0.30 / np.abs(laugh).max()
put(faded(laugh.T[: int(3.6 * RATE)], 0.01, 1.2), marks["blank laugh"] - 0.05)

# ---------------------------------------------------------------- laying the table, shaking the cloth, and the room

for k, (file, a, b, db) in enumerate((mix.TABLEWARE * 2)[:12]):
    x = mix.level(mix.read(sounds / f"{file}.wav", a, min(b, a + 0.7)), 0.03 * 10 ** (db / 20))
    put(faded(x, 0.004, 0.2), 11.95 + k * 0.083 + 0.55, 0.8, (-1) ** k * 0.5)

n = int(1.5 * RATE)
t = np.arange(n) / RATE
swish = np.zeros(n)
for centre, at, long, loud in ((420, 0.30, 0.20, 1.0), (900, 0.42, 0.16, 0.8), (2100, 0.52, 0.10, 0.5)):
    swish += loud * sosfilt(butter(1, [centre * 0.6, centre * 1.7], "band", fs=RATE, output="sos"), chance.standard_normal(n)) * np.exp(-((t - at) / long) ** 2)
snap = chance.standard_normal(n) * np.exp(-np.maximum(0, t - 0.66) * 70) * (t > 0.66)
swish += 0.35 * sosfilt(butter(2, [500, 5000], "band", fs=RATE, output="sos"), snap)
put(swish * 0.16, marks["shaken out"] - 0.15)

quiet = np.zeros_like(out)
for side in (0, 1):
    quiet[:, side] = sosfilt(butter(1, [90, 700], "band", fs=RATE, output="sos"), np.random.default_rng(30 + side).standard_normal(len(out)))
t = np.arange(len(out)) / RATE
quiet *= (np.interp(t, [0, 11.6, 13.0, marks["the pattern"], marks["the pattern"] + 3], [0, 0, 1, 1, 0]) * 0.0016)[:, None]
out += quiet

out *= np.interp(t, [0, 0.05, END - 1.6, END - 0.1], [0, 1, 1, 0])[:, None]
soundfile.write(sys.argv[4], out[: int(END * RATE)], RATE, subtype="FLOAT")
print("seconds", round(END, 2), "peak", round(float(np.abs(out).max()), 2))
