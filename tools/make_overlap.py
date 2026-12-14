#!/usr/bin/env python3
"""Test audio for dhikr that start the same way (SubhanAllah / SubhanAllahi wa bihamdihi) and for loud
background noise (12 dB SNR). Synthetic voices: a check of the logic, not of real-world accuracy.

Usage: python3 tools/make_overlap.py test-data/overlap   (then: node tools/eval_overlap.mjs)
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import make_synthetic as ms
from make_synthetic import Speaker, say, sil, add_noise, write, DISTRACT
from make_negatives import LOOKALIKE
ms.PHRASES.update({
  'swb': 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
  'azim': 'سُبْحَانَ اللَّهِ الْعَظِيمِ',
  'bismillah': 'بِسْمِ اللَّهِ',
})
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(2691)
spk = {'A': Speaker('ar', 165, 45, rng), 'B': Speaker('ar+m3', 185, 35, rng), 'C': Speaker('ar+f2', 150, 60, rng)}
def run(name, items, snr=30):
    p = [sil(0.8)]
    for it in items:
        p += [it[0], sil(it[1])]
    write(f'{out}/{name}.wav', add_noise(np.concatenate(p + [sil(1.0)]), snr, rng))
for sid, s in spk.items():
    rep = lambda k, n, lo, hi: [(s.rep(k), float(rng.uniform(lo, hi))) for _ in range(n)]
    run(f'calib_{sid}', rep('swb', 5, 0.35, 0.7), 35)
    # step 2 as the app asks: SubhanAllah, Alhamdulillah, Allahu Akbar, then one sentence
    run(f'contrast_{sid}', [(s.rep('subhanallah'), 0.5), (s.rep('alhamdulillah'), 0.5), (s.rep('allahuakbar'), 0.5), (s.utter("it's cold outside today"), 0.5)])
    run(f'paused_{sid}', rep('swb', 33, 0.15, 0.45))
    run(f'fast_{sid}', rep('swb', 33, 0.0, 0.06))
    run(f'noisy_{sid}', rep('swb', 33, 0.12, 0.4), 12)
    base = s.speed; mix = []
    for _ in range(20):
        s.speed = int(base * rng.uniform(0.6, 1.6)); mix.append((s.rep('swb'), float(rng.uniform(0.05, 0.5))))
    s.speed = base
    run(f'speeds_{sid}', mix)
    for k in ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'azim', 'bismillah']:
        run(f'neg_{k}_{sid}', rep(k, 15, 0.15, 0.4))
    # auto-detect: SubhanAllah and SubhanAllahi wa bihamdihi interleaved in blocks
    run(f'calibsa_{sid}', rep('subhanallah', 5, 0.35, 0.7), 35)
    run(f'contrastsa_{sid}', [(s.rep('alhamdulillah'), 0.5), (s.rep('allahuakbar'), 0.5), (s.rep('astaghfirullah'), 0.5), (s.utter("it's cold outside today"), 0.5)])
    run(f'auto_{sid}', rep('subhanallah', 10, 0.15, 0.4) + [(sil(0.8), 0)] + rep('swb', 10, 0.15, 0.4) + [(sil(0.8), 0)] + rep('subhanallah', 5, 0.15, 0.4) + rep('swb', 5, 0.15, 0.4))

# Loud background noise (12 dB SNR): each phrase 15 times, plus chatter and look-alike phrases
rng = np.random.default_rng(1212)
spk = {'A': Speaker('ar', 165, 45, rng), 'B': Speaker('ar+m3', 185, 35, rng), 'C': Speaker('ar+f2', 150, 60, rng)}
for sid, s in spk.items():
    for k in ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'lailahaillallah', 'azim', 'bismillah', 'swb']:
        p = [sil(0.8)]
        for _ in range(15): p += [s.rep(k), sil(float(rng.uniform(0.15, 0.4)))]
        write(f'{out}/nz_{k}_{sid}.wav', add_noise(np.concatenate(p + [sil(1)]), 12, rng))
    p = [sil(0.8)]
    for t in DISTRACT + ['the bus is late again', 'put the kettle on please', 'what are we having for iftar']:
        p += [s.utter(t), sil(float(rng.uniform(0.3, 0.7)))]
    write(f'{out}/nz_chatter_{sid}.wav', add_noise(np.concatenate(p + [sil(1)]), 12, rng))
    p = [sil(0.8)]
    for k, txt in LOOKALIKE.items():
        for _ in range(2): p += [say(txt, s.voice, int(s.speed * rng.uniform(0.9, 1.1)), s.pitch) * rng.uniform(0.6, 1), sil(float(rng.uniform(0.3, 0.6)))]
    write(f'{out}/nz_lookalike_{sid}.wav', add_noise(np.concatenate(p + [sil(1)]), 12, rng))
print('ok')
