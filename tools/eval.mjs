#!/usr/bin/env node
// Accuracy harness: runs the app's real counting engine over WAV files.
//
// 1) Synthetic suite:   node tools/eval.mjs --suite test-data/synthetic
// 2) Your own voices:   node tools/eval.mjs --calib subhanallah=me_calib.wav:5 \
//                          --test me_33.wav --expect subhanallah=33 [--auto]
//    (calib file = you saying the dhikr N times with small pauses; test file = a real session)
import fs from 'node:fs';
import path from 'node:path';
import { VoiceEngine, CalibrationRecorder } from '../public/js/core/engine.js';
import { analyseCalibration, buildModel } from '../public/js/core/calibration.js';

export function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF') throw new Error(file + ': not a WAV file (convert with: ffmpeg -i in.m4a -ac 1 out.wav)');
  let off = 12, fmt = null, data = null;
  while (off < b.length - 8) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(off + 8), ch: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') data = b.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size & 1);
  }
  const n = data.length / (fmt.bits / 8) / fmt.ch;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const p = (i * fmt.ch + c) * (fmt.bits / 8);
      s += fmt.bits === 16 ? data.readInt16LE(p) / 32768 : fmt.bits === 32 && fmt.format === 3 ? data.readFloatLE(p) : data.readInt32LE(p) / 2147483648;
    }
    x[i] = s / fmt.ch;
  }
  return { x, rate: fmt.rate };
}

function chunks(x, size = 2048) {
  const out = [];
  for (let i = 0; i < x.length; i += size) out.push(x.subarray(i, Math.min(x.length, i + size)));
  return out;
}

export function calibrate(file, reps) {
  const { x, rate } = readWav(file);
  const rec = new CalibrationRecorder(rate);
  for (const c of chunks(x)) rec.process(c);
  return analyseCalibration(rec.frames, reps);
}

export function runEngine(file, opts) {
  const { x, rate } = readWav(file);
  const eng = new VoiceEngine({ sampleRate: rate, fallback: opts.model ? 'none' : 'burst', ...opts });
  const counts = {}; let other = 0, unmatched = 0, learn = 0;
  for (const c of chunks(x)) {
    for (const ev of eng.process(c)) {
      if (ev.type === 'count') counts[ev.id] = (counts[ev.id] || 0) + ev.delta;
      if (ev.type === 'other') other++;
      if (ev.type === 'unmatched') unmatched++;
      if (ev.type === 'learn') learn++;
    }
  }
  // flush trailing silence
  for (let i = 0; i < 20; i++) for (const ev of eng.process(new Float32Array(2048))) if (ev.type === 'count') counts[ev.id] = (counts[ev.id] || 0) + ev.delta;
  return { counts, other, unmatched, learn, mode: eng.mode };
}

const err = (got, exp) => {
  let e = 0, tot = 0;
  for (const k of new Set([...Object.keys(got), ...Object.keys(exp)])) { e += Math.abs((got[k] || 0) - (exp[k] || 0)); tot += exp[k] || 0; }
  return { abs: e, pct: tot ? (100 * e) / tot : 0 };
};

function suite(dir) {
  const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
  const cals = {};
  console.log('Calibration');
  for (const [sid, m] of Object.entries(man.calibrations)) {
    cals[sid] = {};
    for (const [key, c] of Object.entries(m)) {
      const r = calibrate(path.join(dir, c.file), c.reps);
      if (!r.ok) console.log(`  ${sid} ${key}: FAILED — ${r.message}`);
      else { cals[sid][key] = r; console.log(`  ${sid} ${key.padEnd(16)} pace ${r.paceMs}ms gap ${r.gapMs}ms sens ${r.sensDb}dB`); }
    }
  }
  const rows = [];
  const tally = {};
  for (const t of man.tests) {
    const file = path.join(dir, t.file);
    const keys = Object.keys(t.expect);
    const key = keys[0];
    const cal = cals[t.speaker];
    const model = buildModel(cal);
    const auto = keys.length > 1;
    const res = {
      'burst (default)': runEngine(file, { settings: { sensDb: 10, paceMs: 700, autoPace: true }, activeId: key }),
      'burst (calibrated)': runEngine(file, { settings: { sensDb: cal[key]?.sensDb ?? 10, paceMs: cal[key]?.paceMs ?? 700, gapMs: cal[key]?.gapMs, floorDb: cal[key]?.floorDb }, activeId: key }),
      'voice match': runEngine(file, { settings: { sensDb: cal[key]?.sensDb ?? 10, floorDb: cal[key]?.floorDb }, model, activeId: key, auto }),
    };
    if (auto) for (const k of ['burst (default)', 'burst (calibrated)']) res[k].counts = { [key]: Object.values(res[k].counts).reduce((a, b) => a + b, 0) };
    const line = { test: `${t.speaker}/${t.name}`, desc: t.desc, expect: t.expect };
    for (const [mode, r] of Object.entries(res)) {
      let exp = t.expect;
      if (auto && mode.startsWith('burst')) exp = { [key]: Object.values(t.expect).reduce((a, b) => a + b, 0) };
      const e = err(r.counts, exp);
      line[mode] = { got: r.counts, err: e.abs, pct: e.pct, unmatched: r.unmatched, other: r.other, learn: r.learn };
      tally[mode] ??= {}; tally[mode][t.name] ??= []; tally[mode][t.name].push(e.pct);
    }
    rows.push(line);
  }
  console.log('\nPer test (count | error)');
  for (const r of rows) {
    const fmt = (m) => `${Object.entries(r[m].got).map(([k, v]) => (Object.keys(r.expect).length > 1 ? k.slice(0, 5) + ':' : '') + v).join(',') || 0} (${r[m].err})`;
    console.log(`  ${r.test.padEnd(12)} expect ${Object.values(r.expect).join('/').padEnd(9)} | burst-default ${fmt('burst (default)').padEnd(14)} | burst-cal ${fmt('burst (calibrated)').padEnd(14)} | match ${fmt('voice match').padEnd(26)} unmatched ${r['voice match'].unmatched}`);
  }
  console.log('\nMean % error by scenario');
  const names = [...new Set(man.tests.map((t) => t.name))];
  console.log('  ' + 'mode'.padEnd(20) + names.map((n) => n.padStart(9)).join(''));
  for (const [mode, byName] of Object.entries(tally)) {
    console.log('  ' + mode.padEnd(20) + names.map((n) => (byName[n].reduce((a, b) => a + b, 0) / byName[n].length).toFixed(1).padStart(9)).join(''));
  }
  return rows;
}

function cli() {
  const a = process.argv.slice(2);
  const get = (flag) => { const out = []; a.forEach((v, i) => { if (v === flag) out.push(a[i + 1]); }); return out; };
  if (a.includes('--suite')) return suite(get('--suite')[0]);
  const cal = {};
  for (const spec of get('--calib')) {
    const [id, rest] = spec.split('=');
    const [file, n] = rest.split(':');
    const r = calibrate(file, Number(n || 5));
    if (!r.ok) { console.error(`${id}: ${r.message}`); process.exit(1); }
    cal[id] = r;
    console.log(`calibrated ${id}: pace ${r.paceMs}ms, gap ${r.gapMs}ms, sensitivity ${r.sensDb}dB`);
  }
  const expect = Object.fromEntries(get('--expect').map((s) => { const [k, v] = s.split('='); return [k, Number(v)]; }));
  const active = Object.keys(expect)[0] || Object.keys(cal)[0];
  const model = buildModel(cal);
  for (const file of get('--test')) {
    const r = runEngine(file, { settings: { sensDb: cal[active]?.sensDb ?? 10, paceMs: cal[active]?.paceMs ?? 700, gapMs: cal[active]?.gapMs }, model, activeId: active, auto: a.includes('--auto') });
    const e = err(r.counts, expect);
    console.log(`${path.basename(file)} [${r.mode}] counted ${JSON.stringify(r.counts)} expected ${JSON.stringify(expect)} → off by ${e.abs} (${e.pct.toFixed(1)}%), unmatched speech bursts: ${r.unmatched}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) cli();
