#!/usr/bin/env python3
"""Sounds that must NOT be counted: chatter, look-alike Arabic phrases, other dhikr, household noise."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from make_synthetic import Speaker, PHRASES, DISTRACT, say, sil, add_noise, write, SR

LOOKALIKE = {
    "bismillah": "بِسْمِ اللَّهِ", "inshaallah": "إِنْ شَاءَ اللَّهُ", "mashaallah": "مَا شَاءَ اللَّهُ",
    "allah": "اللَّه", "subhan": "سُبْحَانَ", "alhamdu": "الْحَمْدُ", "rabbiyalazim": "سُبْحَانَ رَبِّيَ الْعَظِيمِ",
    "salam": "السَّلَامُ عَلَيْكُمْ", "jazakallah": "جَزَاكَ اللَّهُ خَيْرًا", "kayfa": "كَيْفَ حَالُكَ",
}

def noises(rng):
    parts = [sil(0.5)]
    t = lambda s: np.arange(int(SR * s)) / SR
    for _ in range(6):  # clatter: sharp decaying clicks
        x = np.zeros(int(SR * 0.6))
        for k in range(rng.integers(3, 8)):
            p = rng.integers(0, len(x) - 2000); n = rng.standard_normal(2000) * np.exp(-np.arange(2000) / 200)
            x[p:p + 2000] += n * rng.uniform(0.2, 0.6)
        parts += [x, sil(rng.uniform(0.3, 0.8))]
    for _ in range(4):  # running tap / extractor: noise bursts 1-2 s
        n = rng.standard_normal(int(SR * rng.uniform(1, 2))); n = np.convolve(n, np.ones(6) / 6, 'same') * 0.15
        parts += [n, sil(0.5)]
    for _ in range(4):  # music-ish: harmonic tones with vibrato
        tt = t(rng.uniform(0.8, 1.6)); f0 = rng.uniform(150, 400)
        x = sum(np.sin(2 * np.pi * f0 * h * tt + 3 * np.sin(2 * np.pi * 5 * tt)) / h for h in range(1, 6)) * 0.12
        parts += [x * np.hanning(len(x)) ** 0.3, sil(0.4)]
    for _ in range(8):  # clapping
        c = rng.standard_normal(600) * np.exp(-np.arange(600) / 80) * 0.5
        parts += [c, sil(rng.uniform(0.25, 0.5))]
    parts.append(sil(1))
    return np.concatenate(parts).astype(np.float32)

def build(out):
    rng = np.random.default_rng(99)
    speakers = {"A": Speaker("ar", 165, 45, rng), "B": Speaker("ar+m3", 185, 35, rng), "C": Speaker("ar+f2", 150, 60, rng)}
    man = {}
    for sid, spk in speakers.items():
        p = [sil(0.8)]
        for s in DISTRACT + ["the bus is late again", "put the kettle on please", "what are we having for iftar"]:
            p += [spk.utter(s), sil(rng.uniform(0.3, 0.7))]
        write(f"{out}/neg_{sid}_chatter.wav", add_noise(np.concatenate(p + [sil(1)]), 30, rng))
        p = [sil(0.8)]
        for k, txt in LOOKALIKE.items():
            for _ in range(2):
                v = spk.voice
                p += [say(txt, v, int(spk.speed * rng.uniform(0.9, 1.1)), spk.pitch) * rng.uniform(0.6, 1), sil(rng.uniform(0.3, 0.6))]
        write(f"{out}/neg_{sid}_lookalike.wav", add_noise(np.concatenate(p + [sil(1)]), 30, rng))
        for key in PHRASES:
            p = [sil(0.8)]
            for _ in range(15): p += [spk.rep(key), sil(rng.uniform(0.15, 0.4))]
            write(f"{out}/reps_{sid}_{key}.wav", add_noise(np.concatenate(p + [sil(1)]), 30, rng))
    write(f"{out}/neg_noise.wav", add_noise(noises(rng), 40, rng))
    print("ok")

if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "test-data/synthetic")
