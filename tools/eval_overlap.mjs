#!/usr/bin/env node
// Dhikr that start the same way: SubhanAllahi wa bihamdihi (swb) vs SubhanAllah, both set up as a user would
// (5 samples + the 'not this' step). Needs tools/make_overlap.py and tools/make_synthetic.py output.
// Usage: node tools/eval_overlap.mjs [test-data/overlap] [test-data/synthetic]
import { calibrate, runEngine, readWav } from './eval.mjs';
import { CalibrationRecorder } from '../public/js/core/engine.js';
import { buildModel, analyseNegatives } from '../public/js/core/calibration.js';
const d = (process.argv[2] || 'test-data/overlap') + '/', syn = (process.argv[3] || 'test-data/synthetic') + '/';
const feats = (f) => { const { x, rate } = readWav(f); const r = new CalibrationRecorder(rate); for (let i = 0; i < x.length; i += 2048) r.process(x.subarray(i, i + 2048)); return r.frames; };
let bad = 0;
for (const sid of ['A', 'B', 'C']) {
  const swb = calibrate(`${d}calib_${sid}.wav`, 5); swb.negatives = analyseNegatives(feats(`${d}contrast_${sid}.wav`)).negatives;
  const sa = calibrate(`${d}calibsa_${sid}.wav`, 5); sa.negatives = analyseNegatives(feats(`${d}contrastsa_${sid}.wav`)).negatives;
  const both = buildModel({ subhanallah: sa, swb });
  const r = (f, key, auto = false) => runEngine(f, { settings: { sensDb: swb.sensDb, verifyRatio: 0.8 }, model: both, activeId: key, auto }).counts;
  const W = (f) => r(f, 'swb').swb || 0, S = (f) => r(f, 'subhanallah').subhanallah || 0;
  let wrongW = 0; for (const k of ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'azim', 'bismillah']) wrongW += W(d + `neg_${k}_${sid}.wav`);
  wrongW += W(syn + `neg_${sid}_chatter.wav`) + W(syn + `neg_${sid}_lookalike.wav`) + W(syn + 'neg_noise.wav');
  const au = r(d + `auto_${sid}.wav`, 'subhanallah', true), auSA = r(syn + `test_${sid}_fast.wav`, 'subhanallah', true);
  console.log(`${sid} | SWB selected: paused ${W(d + `paused_${sid}.wav`)}/33 fast ${W(d + `fast_${sid}.wav`)}/33 speeds ${W(d + `speeds_${sid}.wav`)}/20 noisy ${W(d + `noisy_${sid}.wav`)}/33 wrong ${wrongW}` +
    ` | SA selected: paused ${S(syn + `test_${sid}_paused.wav`)}/33 fast ${S(syn + `test_${sid}_fast.wav`)}/33 noisy ${S(syn + `test_${sid}_noisy.wav`)}/33 says-SWB ${S(d + `paused_${sid}.wav`)}/0` +
    ` | auto 15/15 → ${au.subhanallah || 0}/${au.swb || 0}, SA-fast 33/0 → ${auSA.subhanallah || 0}/${auSA.swb || 0}`);
  bad += wrongW;
}
console.log('SWB wrong counts total', bad);
