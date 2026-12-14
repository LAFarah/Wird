#!/usr/bin/env node
// "Only count the selected dhikr" test. For each speaker and each calibrated dhikr (calibrated ALONE),
// counts what gets through from: the dhikr itself (should be 15), every other dhikr (should be 0),
// chatter, look-alike Arabic phrases and household noise (should be 0).
import { calibrate, runEngine, readWav } from './eval.mjs';
import { CalibrationRecorder } from '../public/js/core/engine.js';
import { analyseNegatives } from '../public/js/core/calibration.js';
import { buildModel, STRICTNESS } from '../public/js/core/calibration.js';
const dir = process.argv[2] || 'test-data/synthetic/';
const strict = Number(process.env.STRICT || STRICTNESS.balanced);
const loose = Number(process.env.LOOSE || 1), useNeg = !!process.env.NEG && process.env.NEG !== '0';
const negOf = (sid, key) => { const { x, rate } = readWav(process.env.NEG === '2' ? `${dir}/contrast_${sid}_${key}.wav` : `${dir}/calibneg_${sid}.wav`); const r = new CalibrationRecorder(rate); for (let i = 0; i < x.length; i += 2048) r.process(x.subarray(i, i + 2048)); return analyseNegatives(r.frames).negatives; };
const keys = ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'lailahaillallah'];
let tp = 0, tpMax = 0, fp = 0;
const fpBy = { otherDhikr: 0, chatter: 0, lookalike: 0, noise: 0 };
for (const sid of ['A', 'B', 'C']) {
  const cals = Object.fromEntries(keys.map((k) => [k, { ...calibrate(`${dir}/calib_${sid}_${k}.wav`, 5), negatives: useNeg ? negOf(sid, k) : undefined }]));
  const row = [];
  for (const key of keys) {
    const model = buildModel({ [key]: cals[key] }, { strictness: strict, looseness: loose });
    const opts = { settings: { sensDb: cals[key].sensDb, floorDb: cals[key].floorDb }, model, activeId: key };
    const c = (f) => runEngine(`${dir}/${f}`, opts).counts[key] || 0;
    const hit = c(`reps_${sid}_${key}.wav`); tp += hit; tpMax += 15;
    let other = 0; for (const k2 of keys) if (k2 !== key) other += c(`reps_${sid}_${k2}.wav`);
    const ch = c(`neg_${sid}_chatter.wav`), la = c(`neg_${sid}_lookalike.wav`), nz = c('neg_noise.wav');
    fpBy.otherDhikr += other; fpBy.chatter += ch; fpBy.lookalike += la; fpBy.noise += nz; fp += other + ch + la + nz;
    row.push(`${key.slice(0, 6)} ${hit}/15 | other ${other}/60 chat ${ch} look ${la} noise ${nz}`);
  }
  console.log(sid + ': ' + row.join('  ‖  '));
}
console.log(`\nstrictness ${strict}, looseness ${loose}, setup negatives ${useNeg ? 'yes' : 'no'}: recall ${tp}/${tpMax} (${(100 * tp / tpMax).toFixed(0)}%), false counts ${fp}`, JSON.stringify(fpBy));
