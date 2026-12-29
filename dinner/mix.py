"""Seats the practice family around a table in a room and records them twice.

    python dinner/mix.py dinner/script.json voices sounds out

Once with two ears at the guest's place (for the film and for people who want to listen),
once with the microphone of the tablet that stands there (what the page works with).
Every reflection up to the sixth wall is calculated, the rest of the echo is noise that dies
away. `sounds` holds the recordings from Freesound listed in SOURCES.md, all of them CC0.
`truth.json` says who really spoke when, for the test in test/hears.
"""
import json
import sys
from pathlib import Path

import numpy as np
import soundfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

RATE = 48000
ROOM = np.array([5.4, 4.3, 2.6])
TABLE = np.array([2.7, 2.1, 0.75])
# Where the heads are, seen from the middle of the table: right, away from the guest, up.
SEATS = {"left": (-1.0, 0.0, 0.45), "top-left": (-0.55, 0.75, 0.40), "top": (0.05, 0.8, 0.43),
         "top-right": (0.6, 0.72, 0.42), "right": (1.05, 0.05, 0.47)}
TABLET = np.array([0.0, -0.42, 0.12])
HEAD = np.array([0.0, -0.80, 0.42])
SPEED = 343.0

# Who laughs how in each laugh: person, recording, from and to (seconds in it), later by, louder by (dB), pitch.
LAUGHS = {
    "l1": [("nia", "319347", 0.0, 1.0, 0.0, -6, 1.0), ("dana", "235100", 0.0, 0.9, 0.18, -8, 0.94)],
    "l2": [("theo", "154509", 0.0, 2.0, 0.0, 2, 1.06), ("nia", "319346", 0.0, 2.2, 0.12, 1, 1.0),
           ("dana", "235101", 0.2, 2.4, 0.25, 0, 0.95), ("jo", "148915", 0.0, 3.4, 0.35, 0, 1.0),
           ("theo", "203719", 0.0, 1.4, 2.0, -3, 1.0)],
    "l3": [("nia", "235101", 0.2, 1.9, 0.0, -1, 1.08), ("theo", "154508", 0.0, 1.9, 0.1, -1, 1.08),
           ("jo", "148915", 2.2, 4.6, 0.3, -3, 1.0)],
    "l4": [("theo", "154509", 0.0, 1.7, 0.0, 0, 1.06), ("nia", "319347", 0.0, 1.4, 0.15, -1, 1.0),
           ("dana", "235104", 0.0, 1.4, 0.2, -2, 0.93)],
    "l5": [("ray", "154510", 0.0, 1.3, 0.0, 1, 0.9), ("nia", "319346", 0.0, 2.2, 0.05, 2, 1.0),
           ("theo", "203719", 0.0, 1.6, 0.1, 1, 1.0), ("dana", "235101", 0.2, 2.4, 0.15, 2, 0.95),
           ("ray", "154507", 0.0, 1.6, 1.2, 1, 0.9), ("jo", "148915", 0.0, 3.0, 0.5, 0, 1.0)],
    "l6": [("dana", "235104", 0.0, 1.4, 0.0, 0, 0.93), ("theo", "154508", 0.0, 1.9, 0.08, 0, 1.08),
           ("nia", "235100", 0.0, 1.0, 0.2, 0, 1.05)],
    "l7": [("nia", "235100", 0.0, 1.0, 0.0, -4, 1.05), ("theo", "154507", 0.0, 1.4, 0.1, -4, 1.1)],
}
# Knives, forks and plates: recording, from, to, louder by.
TABLEWARE = [("79031", 0.0, 1.2, -4), ("288930", 1.0, 3.2, -6), ("288930", 6.0, 8.1, -6), ("288930", 12.2, 13.8, -7),
             ("275585", 0.0, 1.6, -9), ("370298", 0.0, 2.4, -9), ("170726", 0.0, 1.7, -10), ("79032", 0.0, 1.0, -9)]
TRACKS = {"hello": ["hello"], "dinner": ["potatoes", "house"], "gravy": ["gravy"], "hold": ["hold"],
          "piano": ["piano"], "anything": ["anything"]}


def reflections(source, ear, side=0.0):
    """The way from one mouth to one ear, with the walls."""
    out = np.zeros(int(0.09 * RATE))
    late = np.zeros_like(out)
    reach = range(-3, 4)
    for i in reach:
        for j in reach:
            for k in (-1, 0, 1):
                wall = np.array([2 * i * ROOM[0] + source[0], 2 * j * ROOM[1] + source[1], 2 * k * ROOM[2] + source[2]])
                for flip in range(8):
                    f = np.array([flip & 1, flip >> 1 & 1, flip >> 2 & 1])
                    image = np.where(f, wall - 2 * source, wall)
                    bounces = 2 * (abs(i) + abs(j) + abs(k)) + (f * np.where(np.array([i, j, k]) > 0, -1, 1)).sum()
                    if bounces > 6 or bounces < 0:
                        continue
                    way = image - ear
                    far = np.sqrt((way ** 2).sum())
                    at = far / SPEED * RATE
                    n = int(at)
                    if n + 1 >= len(out):
                        continue
                    shade = 1.0
                    if side:                        # the head is in the way of one ear
                        shade = 1 - 0.38 * max(0.0, -side * way[0] / far)
                    loud = shade * 0.74 ** bounces / far
                    target = out if bounces < 2 else late
                    target[n] += loud * (1 - at + n)
                    target[n + 1] += loud * (at - n)
    late = sosfilt(butter(1, 5200, "low", fs=RATE, output="sos"), late)
    return out + late


def tail(chance, seconds=0.42):
    n = int(seconds * 1.1 * RATE)
    t = np.arange(n) / RATE
    noise = chance.standard_normal(n) * 10 ** (-3 * t / seconds)
    noise = sosfilt(butter(1, [180, 4200], "band", fs=RATE, output="sos"), noise)
    noise[: int(0.022 * RATE)] = 0
    return noise / np.sqrt((noise ** 2).sum())


def read(file, start=0.0, end=None, pitch=1.0):
    sound, rate = soundfile.read(file)
    if sound.ndim > 1:
        sound = sound.mean(1)
    loud = np.abs(sound) > 0.06 * np.abs(sound).max()
    sound = sound[max(0, int(np.argmax(loud)) - int(0.01 * rate)):]
    sound = sound[int(start * rate): None if end is None else int(end * rate)]
    g = np.gcd(int(RATE), int(rate * pitch))
    sound = resample_poly(sound, RATE // g, int(rate * pitch) // g)
    n = min(len(sound) // 2, int(0.03 * RATE))
    sound = sound.copy()
    sound[:n // 6] *= np.linspace(0, 1, n // 6)
    sound[-n:] *= np.linspace(1, 0, n)
    return sound - sound.mean()


def level(sound, rms):
    n = len(sound) // 960
    parts = np.sort((sound[: n * 960].reshape(n, 960) ** 2).mean(1))[-max(1, n // 3):]
    return sound * rms / np.sqrt(parts.mean())


class Room:
    def __init__(self):
        self.chance = np.random.default_rng(12)
        self.ears = {}
        self.ways = {}

    def way(self, spot):
        if spot not in self.ways:
            source = TABLE + np.array(spot)
            head = TABLE + HEAD
            self.ways[spot] = [reflections(source, head - [0.085, 0, 0], -1), reflections(source, head + [0.085, 0, 0], 1),
                               reflections(source, TABLE + TABLET)]
            self.ways[spot] = [np.concatenate([w, np.zeros(int(0.42 * RATE))]) for w in self.ways[spot]]
            for w in self.ways[spot]:
                t = tail(self.chance)
                w[: len(t)] += 0.42 * t[: len(w)]
        return self.ways[spot]

    def put(self, tracks, sound, at, spot):
        for track, way in zip(tracks, self.way(spot)):
            wet = fftconvolve(sound, way)
            track[at: at + len(wet)] += wet[: len(track) - at]


def main():
    script, voices, sounds, out = json.loads(Path(sys.argv[1]).read_text()), *map(Path, sys.argv[2:5])
    out.mkdir(parents=True, exist_ok=True)
    room, chance, truth = Room(), np.random.default_rng(3), {}
    seats = {who: SEATS[p["seat"]] for who, p in script["people"].items()}
    scenes = {s["name"]: s["lines"] for s in script["scenes"]}
    for name, parts in TRACKS.items():
        plan, now = [], 0.4
        for line in [x for part in parts for x in scenes[part]]:
            start = max(0.05, now + line["after"])
            if "laugh" in line:
                length = 0
                for who, clip, a, b, later, louder, pitch in LAUGHS[line["id"]]:
                    sound = level(read(sounds / f"{clip}.wav", a, b, pitch), 0.10 * 10 ** (louder / 20))
                    plan.append((start + later, sound, seats[who], {"id": line["id"], "laugh": who}))
                    length = max(length, later + len(sound) / RATE)
                now = start + length
            else:
                sound = read(voices / f"{line['id']}.wav")
                plan.append((start, level(sound, 0.105), seats[line["who"]], {"id": line["id"], "who": line["who"], "text": line["text"]}))
                now = start + len(sound) / RATE
        seconds = max(at + len(s) / RATE for at, s, _, _ in plan) + (1.6 if name in ("dinner", "piano", "anything") else 0.8)
        tracks = np.zeros((3, int(seconds * RATE)))
        for at, sound, spot, _ in plan:
            room.put(tracks, sound, int(at * RATE), spot)
        t = 0.7
        while name != "hello" and t < seconds - 1.2:
            clip, a, b, louder = TABLEWARE[chance.integers(len(TABLEWARE))]
            sound = level(read(sounds / f"{clip}.wav", a, b), 0.05 * 10 ** (louder / 20))
            who = list(seats)[chance.integers(len(seats))]
            x, y, _ = seats[who]
            room.put(tracks, sound, int(t * RATE), (round(x * 0.72, 2), round(y * 0.72, 2), 0.03))
            t += chance.uniform(1.4, 4.2)
        hum = np.cumsum(chance.standard_normal(tracks.shape), axis=1)
        hum = sosfilt(butter(1, [90, 3000], "band", fs=RATE, output="sos"), hum)
        tracks += hum / hum.std() * 0.0011
        ears = np.tanh(tracks[:2] * 1.0)
        soundfile.write(out / f"{name}.wav", (ears * 0.8 / max(0.8, np.abs(ears).max())).T, RATE, subtype="PCM_16")
        mic = resample_poly(tracks[2], 1, 3) * 0.6
        soundfile.write(out / f"{name}-mic.wav", np.tanh(mic), 16000, subtype="PCM_16")
        truth[name] = {"seconds": round(seconds, 3), "events": [
            {**what, "from": round(at, 3), "to": round(at + len(s) / RATE, 3)} for at, s, _, what in sorted(plan, key=lambda x: x[0])]}
        print(name, f"{seconds:.1f} s, peak {np.abs(ears).max():.2f}, microphone {np.sqrt((mic ** 2).mean()):.4f}")
    (out / "truth.json").write_text(json.dumps(truth, indent=1))


if __name__ == "__main__":
    main()
