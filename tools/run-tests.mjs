#!/usr/bin/env node
// Quick unit tests for the platform-agnostic core (run: npm test)
import assert from 'node:assert/strict';
import { Store, dayKey } from '../public/js/core/store.js';
import { DHIKR, ROUTINES, getDhikr } from '../public/js/core/glossary.js';
import { BurstCounter, Segmenter, LevelTracker } from '../public/js/core/level.js';
import { MFCC, Resampler, FRAME_LEN } from '../public/js/core/features.js';
import { VoiceEngine } from '../public/js/core/engine.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; } };

console.log('glossary');
test('every entry is complete and ids are unique', () => {
  const ids = new Set();
  for (const d of DHIKR) {
    for (const k of ['id', 'ar', 'tr', 'en', 'cat', 'when', 'virtue']) assert.ok(d[k], `${d.id} missing ${k}`);
    assert.ok(d.refs.length && d.refs.every((r) => r.label && /^https:\/\/(sunnah\.com|quran\.com)\//.test(r.url)), `${d.id} refs`);
    assert.ok(!ids.has(d.id), 'dup ' + d.id); ids.add(d.id);
  }
  for (const r of ROUTINES) for (const s of r.steps) assert.ok(getDhikr(s.id), `routine step ${s.id}`);
});

console.log('store');
test('tap counting, −1 and targets', () => {
  const s = new Store(mem());
  s.selectDhikr('subhanallah');
  for (let i = 0; i < 32; i++) s.add(null, 1);
  let reached = false;
  s.on((t, d) => { if (t === 'count' && d.reached) reached = true; });
  s.add(null, 1);
  assert.equal(s.count, 33); assert.ok(reached);
  s.add(null, -1); assert.equal(s.count, 32);
  assert.equal(s.stats().today, 32);
});
test('repeat closes a round, totals keep going', () => {
  const s = new Store(mem());
  s.selectDhikr('astaghfirullah');
  for (let i = 0; i < 10; i++) s.add(null, 1, 'voice');
  s.repeatDhikr();
  for (let i = 0; i < 5; i++) s.add(null, 1, 'voice');
  const it = s.session.items.astaghfirullah;
  assert.equal(s.count, 5); assert.equal(it.count, 15); assert.equal(it.rounds, 1); assert.equal(it.voice, 15);
});
test('routine advances 33 → 33 → 34 and finishes', () => {
  const s = new Store(mem());
  let done = false; s.on((t) => { if (t === 'routine-done') done = true; });
  s.startRoutine('beforesleep');
  for (let i = 0; i < 33; i++) s.add(null, 1);
  assert.equal(s.cur.dhikrId, 'alhamdulillah');
  for (let i = 0; i < 33; i++) s.add(null, 1);
  assert.equal(s.cur.dhikrId, 'allahuakbar'); assert.equal(s.targetFor('allahuakbar'), 34);
  for (let i = 0; i < 34; i++) s.add(null, 1);
  assert.ok(done); assert.equal(s.cur.routine, null);
  const items = s.session.items;
  assert.deepEqual([items.subhanallah.count, items.alhamdulillah.count, items.allahuakbar.count], [33, 33, 34]);
});
test('auto mode attributes counts per dhikr and switching closes rounds', () => {
  const s = new Store(mem());
  s.setAuto(true);
  s.add('subhanallah', 3, 'voice'); s.add('alhamdulillah', 2, 'voice');
  assert.equal(s.cur.dhikrId, 'alhamdulillah');
  s.startRoutine('afterprayer');
  assert.equal(s.session.items.subhanallah.rounds, 1); assert.equal(s.session.items.alhamdulillah.rounds, 1);
});
test('new session archives the old one; empty sessions are dropped', () => {
  const s = new Store(mem());
  s.add(null, 7);
  const old = s.newSession();
  assert.ok(old.endedAt); assert.equal(s.s.sessions.length, 2);
  s.newSession(); // empty one is dropped
  assert.equal(s.s.sessions.length, 2);
});
test('streak counts consecutive days', () => {
  const s = new Store(mem());
  const d = new Date();
  for (let i = 0; i < 3; i++) { const x = new Date(d); x.setDate(d.getDate() - i); s.s.daily[dayKey(x)] = { subhanallah: 5 }; }
  assert.equal(s.stats().streak, 3);
});
test('export/import round-trip', () => {
  const a = new Store(mem()); a.add(null, 4);
  const b = new Store(mem()); b.importJSON(a.exportJSON());
  assert.equal(b.stats().total, 4);
  assert.throws(() => b.importJSON('{"foo":1}'));
});

console.log('signal processing');
test('resampler keeps a 1 kHz tone at 1 kHz (48k → 16k)', () => {
  const r = new Resampler(48000, 16000);
  const x = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(2 * Math.PI * 1000 * i / 48000));
  const y = r.process(x);
  assert.ok(Math.abs(y.length - 16000) < 40);
  let zc = 0; for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) zc++;
  assert.ok(Math.abs(zc - 1000) < 10, 'zero crossings ' + zc);
});
test('MFCCs ignore loudness (c1..c12 equal for a quiet and loud copy)', () => {
  const m = new MFCC();
  const f = Float32Array.from({ length: FRAME_LEN }, (_, i) => Math.sin(i * 0.3) * 0.5 + Math.sin(i * 1.1) * 0.2);
  const a = m.compute(f).c, b = m.compute(f.map((v) => v * 0.1)).c;
  for (let k = 0; k < a.length; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-3);
});
test('burst counter: one burst per phrase, splits run-together speech', () => {
  const bc = new BurstCounter({ paceFrames: 70 });
  bc.start(0); assert.equal(bc.end({ start: 0, end: 68 }), 1);
  bc.start(100); let live = 0; for (let t = 100; t <= 310; t++) live += bc.frame(t);
  assert.equal(live + bc.end({ start: 100, end: 310 }), 3);
});
test('level tracker follows a noisier room', () => {
  const lt = new LevelTracker({ sensDb: 10, initialFloor: -60 });
  for (let i = 0; i < 800; i++) lt.update(-38 + Math.sin(i) * 0.5);
  assert.ok(lt.floor > -42, 'floor ' + lt.floor);
});

test('without a voice sample nothing is counted, however loud', () => {
  const eng = new VoiceEngine({ sampleRate: 16000, settings: { sensDb: 6 }, activeId: 'subhanallah' });
  let counted = 0;
  for (let i = 0; i < 60; i++) {
    const loud = i % 6 < 3;
    const x = Float32Array.from({ length: 2048 }, (_, k) => (loud ? Math.sin(k * 0.2) * 0.4 + (Math.random() - 0.5) * 0.2 : (Math.random() - 0.5) * 0.002));
    for (const ev of eng.process(x)) if (ev.type === 'count') counted += ev.delta;
  }
  assert.equal(eng.mode, 'off'); assert.equal(counted, 0);
});

test('old setups need redoing, learned samples are purged, −1 examples are stored', () => {
  const m = mem();
  m.setItem('tasbih.v1', JSON.stringify({ calibrations: { subhanallah: { templates: [[[1]], [[2]], [[3]]], learned: 1, samples: 3 } }, sessions: [] }));
  const s = new Store(m);
  assert.equal(s.s.calibrations.subhanallah.templates.length, 2);
  assert.equal(s.isReady('subhanallah'), false);
  s.saveCalibration('alhamdulillah', { templates: [[[1]], [[2]]], negatives: [[[0]]], paceMs: 700, gapMs: 100, sensDb: 10 });
  assert.equal(s.isReady('alhamdulillah'), true);
  assert.ok(s.addNegative('alhamdulillah', Array.from({ length: 12 }, () => [0])));
  assert.equal(s.s.calibrations.alhamdulillah.negatives.length, 2);
  assert.equal(s.s.calibrations.alhamdulillah.corrections, 1);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
