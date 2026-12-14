#!/usr/bin/env python3
"""Generate synthetic dhikr test recordings with espeak-ng.

Synthetic speech is far more uniform than a real person, so treat these results
as a smoke test of the counting logic. Real accuracy has to be measured on real
voices: record yourselves and run tools/eval.mjs on the files.

Usage: python3 tools/make_synthetic.py OUT_DIR
"""
import json, os, random, subprocess, sys, tempfile, wave
import numpy as np

SR = 22050
PHRASES = {
    "subhanallah": "سُبْحَانَ اللَّهِ",
    "alhamdulillah": "الْحَمْدُ لِلَّهِ",
    "allahuakbar": "اللَّهُ أَكْبَرُ",
    "astaghfirullah": "أَسْتَغْفِرُ اللَّهَ",
    "lailahaillallah": "لَا إِلَٰهَ، إِلَّا اللَّهُ",  # comma => internal pause
}
DISTRACT = [
    "can you pass me the salt please",
    "the kids need picking up at three",
    "did you remember to turn the oven off",
    "I will call you back in five minutes",
    "where did I put my keys",
    "that was a lovely meal thank you",
]


def say(text, voice, speed, pitch, whisper=False):
    v = voice + ("+whisper" if whisper else "")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        path = f.name
    subprocess.run(["espeak-ng", "-v", v, "-s", str(speed), "-p", str(pitch), "-w", path, text], check=True)
    with wave.open(path) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    os.unlink(path)
    # trim leading/trailing silence
    thr = 0.01 * np.abs(x).max()
    idx = np.where(np.abs(x) > thr)[0]
    return x[idx[0]: idx[-1] + 1] if len(idx) else x


def pink(n, rng):
    w = rng.standard_normal(n)
    f = np.fft.rfft(w)
    f /= np.sqrt(np.arange(1, len(f) + 1))
    p = np.fft.irfft(f, n)
    return p / (np.abs(p).max() + 1e-9)


def add_noise(x, snr_db, rng):
    sig = np.sqrt(np.mean(x[np.abs(x) > 0.01] ** 2) + 1e-12)
    n = pink(len(x), rng)
    n *= sig / (np.sqrt(np.mean(n ** 2)) * 10 ** (snr_db / 20))
    return x + n


def write(path, x):
    x = np.clip(x, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


class Speaker:
    """One 'person': a voice + base speed/pitch, with natural variation per repetition."""
    def __init__(self, voice, speed, pitch, rng):
        self.voice, self.speed, self.pitch, self.rng = voice, speed, pitch, rng

    def rep(self, key, whisper=False, jitter=1.0):
        s = int(self.speed * (1 + self.rng.uniform(-0.12, 0.12) * jitter))
        p = int(np.clip(self.pitch + self.rng.uniform(-8, 8) * jitter, 0, 99))
        x = say(PHRASES[key], self.voice, s, p, whisper)
        return x * self.rng.uniform(0.55, 1.0)

    def utter(self, text):
        return say(text, self.voice.replace("ar", "en-gb"), self.speed, self.pitch) * 0.8


def sil(sec):
    return np.zeros(int(SR * max(0.0, sec)), dtype=np.float32)


def build(out):
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(7)
    speakers = {
        "A": Speaker("ar", 165, 45, rng),
        "B": Speaker("ar+m3", 185, 35, rng),
        "C": Speaker("ar+f2", 150, 60, rng),
    }
    manifest = {"calibrations": {}, "tests": []}
    for sid, spk in speakers.items():
        # Calibration: 5 reps, natural pauses
        for key in PHRASES:
            parts = [sil(0.6)]
            for _ in range(5):
                parts += [spk.rep(key), sil(rng.uniform(0.35, 0.7))]
            parts.append(sil(0.6))
            fn = f"calib_{sid}_{key}.wav"
            write(os.path.join(out, fn), add_noise(np.concatenate(parts), 35, rng))
            manifest["calibrations"].setdefault(sid, {})[key] = {"file": fn, "reps": 5}

        def scenario(name, seq, snr=30, desc=""):
            parts = [sil(0.8)]
            expect = {}
            for item in seq:
                if item[0] == "rep":
                    _, key, gap, whisper = item
                    parts += [spk.rep(key, whisper), sil(gap)]
                    expect[key] = expect.get(key, 0) + 1
                elif item[0] == "talk":
                    parts += [spk.utter(item[1]), sil(rng.uniform(0.4, 0.9))]
                elif item[0] == "pause":
                    parts.append(sil(item[1]))
            parts.append(sil(1.0))
            fn = f"test_{sid}_{name}.wav"
            write(os.path.join(out, fn), add_noise(np.concatenate(parts), snr, rng))
            manifest["tests"].append({"speaker": sid, "name": name, "file": fn, "expect": expect, "desc": desc})

        reps = lambda key, n, lo, hi, w=False: [("rep", key, float(rng.uniform(lo, hi)), w) for _ in range(n)]
        scenario("paused", reps("subhanallah", 33, 0.15, 0.45), desc="33x SubhanAllah, clear pauses")
        scenario("fast", reps("subhanallah", 33, 0.0, 0.06), desc="33x SubhanAllah run together")
        scenario("noisy", reps("subhanallah", 33, 0.12, 0.4), snr=12, desc="33x SubhanAllah, noisy room (12 dB SNR)")
        scenario("tahlil", reps("lailahaillallah", 33, 0.2, 0.5), desc="33x La ilaha illallah (internal pause)")
        seq = reps("astaghfirullah", 33, 0.1, 0.4)
        for i, t in enumerate(rng.choice(DISTRACT, 5, replace=False)):
            seq.insert(4 + i * 6, ("talk", t))
        scenario("talking", seq, desc="33x Astaghfirullah with 5 sentences of chat mixed in")
        mixed = reps("subhanallah", 33, 0.1, 0.35) + [("pause", 1.0)] + reps("alhamdulillah", 33, 0.1, 0.35) + [("pause", 1.0)] + reps("allahuakbar", 34, 0.1, 0.35)
        scenario("mixed", mixed, desc="33/33/34 tasbih after prayer, auto-detect")
        scenario("whisper", reps("subhanallah", 20, 0.15, 0.4, True), desc="20x SubhanAllah whispered (calibrated in normal voice)")
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("wrote", len(manifest["tests"]), "tests to", out)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "test-data/synthetic")
