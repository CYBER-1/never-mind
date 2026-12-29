"""Gives the practice family its voices.

    python dinner/voices.py kokoro-v1.0.onnx voices-v1.0.bin dinner/script.json folder

The voices are made by Kokoro, an open speech model: each one is a mix of its stock voices,
moved up or down a little. Nobody's voice was copied. Files that exist are left alone.
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np
import onnxruntime
from kokoro_onnx import Kokoro


def shape(sound, rate, pitch, shake, seed):
    """Moves the pitch by reading the sound faster or slower, with a small tremor for the old."""
    chance = np.random.default_rng(seed)
    count = int(len(sound) / pitch)
    t = np.arange(count) / rate
    tremor = 5.1 + chance.uniform(-0.4, 0.4)
    drift = np.interp(t, np.linspace(0, t[-1] + 1e-6, 12), chance.uniform(0.4, 1.0, 12))
    wave_ = np.sin(2 * np.pi * tremor * t + chance.uniform(0, 6))
    where = np.cumsum(pitch * (1 + shake * 0.011 * drift * wave_))
    out = np.interp(where - where[0], np.arange(len(sound)), sound)
    return out * (1 - shake * 0.10 * drift * (0.5 + 0.5 * wave_))


def trim(sound, rate):
    loud = np.abs(sound) > 0.012
    first, last = np.argmax(loud), len(sound) - np.argmax(loud[::-1])
    return sound[max(0, first - int(0.02 * rate)): min(len(sound), last + int(0.05 * rate))]


def level(sound):
    active = sound[np.abs(sound) > 0.02]
    sound = sound * (0.11 / np.sqrt((active ** 2).mean()))
    return np.tanh(sound * 1.15) / 1.15


def main():
    model, voices, script, folder = sys.argv[1:5]
    data = json.loads(Path(script).read_text())
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    speech = Kokoro.from_session(onnxruntime.InferenceSession(model, options, providers=["CPUExecutionProvider"]), voices)
    out = Path(folder)
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    for scene in data["scenes"]:
        for line in scene["lines"]:
            n += 1
            file = out / f"{line['id']}.wav"
            if "text" not in line or file.exists():
                continue
            p = data["people"][line["who"]]
            style = sum(speech.get_voice_style(v) * share for v, share in p["mix"].items())
            sound, rate = speech.create(line["text"], voice=style, speed=p["speed"] / p["pitch"], lang="en-us")
            sound = level(trim(shape(np.asarray(sound, dtype=np.float64), rate, p["pitch"], p["shake"], n), rate))
            with wave.open(str(file), "wb") as w:
                w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate)
                w.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
            print(line["id"], line["who"], f"{len(sound) / rate:.2f}", line["text"])


main()
