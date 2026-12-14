// Calibration: learn how a user says one dhikr (their voice, not their pace) from a short
// recording where they say it N times, then build the matching model.
import { NCEP, FRAME_MS } from './features.js';
import { Segmenter } from './level.js';
import { dtwCost, bestSubseqCost } from './spotter.js';

// Calibrations made before v2 had no 'not dhikr' samples; they must be redone.
export const CAL_VERSION = 2;

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
};
const median = (a) => pct(a, 0.5);

// frames: [{e, c}] for the whole calibration recording. reps: how many times the user said it.
export function analyseCalibration(frames, reps) {
  if (frames.length < 50) return { ok: false, reason: 'too-short', message: 'That was too short. Tap record and say the dhikr ' + reps + ' times.' };
  const E = frames.map((f) => f.e);
  const floor = pct(E, 0.1);
  const loud = pct(E, 0.95);
  const range = loud - floor;
  if (range < 9) return { ok: false, reason: 'too-quiet', message: 'I could barely hear you over the background. Move closer to the phone or find a quieter spot.' };

  const thrHigh = floor + Math.max(6, range * 0.3);
  const thrLow = thrHigh - 3;
  const seg = new Segmenter({ gapFrames: 4, onsetFrames: 2, minFrames: 4 });
  let bursts = [];
  frames.forEach((f, t) => {
    const ev = seg.update(t, f.e, thrHigh, thrLow);
    if (ev && ev.type === 'end') bursts.push({ start: ev.start, end: ev.end });
  });
  if (seg.inSpeech) bursts.push({ start: seg.start, end: seg.lastVoiced });
  // ignore tiny clicks
  bursts = bursts.filter((b) => b.end - b.start + 1 >= 5);
  if (bursts.length === 0) return { ok: false, reason: 'no-speech', message: "I didn't hear any speech. Check the microphone and try again." };

  // Too many bursts: the phrase has internal pauses — merge across the smallest gaps.
  const intraGaps = [];
  while (bursts.length > reps) {
    let bi = 0, bg = Infinity;
    for (let i = 0; i < bursts.length - 1; i++) {
      const g = bursts[i + 1].start - bursts[i].end;
      if (g < bg) { bg = g; bi = i; }
    }
    intraGaps.push(bg);
    bursts.splice(bi, 2, { start: bursts[bi].start, end: bursts[bi + 1].end });
  }
  // Too few bursts: some repetitions ran together — split long bursts at their quietest point.
  let splits = 0;
  while (bursts.length < reps && splits < reps) {
    const durs = bursts.map((b) => b.end - b.start + 1);
    const med = median(durs);
    let li = 0;
    durs.forEach((d, i) => { if (d > durs[li]) li = i; });
    const b = bursts[li];
    const d = durs[li];
    if (bursts.length > 1 && d < 1.6 * med) break;
    const parts = bursts.length === 1 ? reps : Math.max(2, Math.round(d / med));
    const cut = [];
    let s0 = b.start;
    for (let p = 1; p < parts; p++) {
      const target = b.start + Math.round((d * p) / parts);
      const w = Math.round(d / parts * 0.3);
      let bt = target, be = Infinity;
      for (let t = Math.max(s0 + 3, target - w); t <= Math.min(b.end - 3, target + w); t++) {
        if (frames[t].e < be) { be = frames[t].e; bt = t; }
      }
      cut.push({ start: s0, end: bt - 1 });
      s0 = bt + 1;
    }
    cut.push({ start: s0, end: b.end });
    bursts.splice(li, 1, ...cut);
    splits++;
  }
  if (bursts.length !== reps) {
    return { ok: false, reason: 'count-mismatch', message: `I heard ${bursts.length} instead of ${reps}. Try again, leaving a small pause between each one.` };
  }

  const durs = bursts.map((b) => b.end - b.start + 1);
  const med = median(durs);
  // No "steady pace" requirement: dhikr can be fast, slow or both. Odd samples are caught by sound instead (below).
  const interGaps = [];
  for (let i = 0; i < bursts.length - 1; i++) interGaps.push(bursts[i + 1].start - bursts[i].end);
  let gapFrames;
  const maxIntra = intraGaps.length ? Math.max(...intraGaps) : 0;
  const minInter = interGaps.length ? Math.min(...interGaps) : 40;
  if (maxIntra > 0) gapFrames = Math.round(Math.min(Math.max(maxIntra + 3, (maxIntra + minInter) / 2), 60));
  else gapFrames = Math.round(Math.min(Math.max(6, minInter * 0.6), 30));

  // Live speech threshold: comfortably below the user's speaking level.
  const sensDb = Math.max(4, Math.min(16, range * 0.35));
  const templates = bursts.map((b) => {
    const s = Math.max(0, b.start - 1), e = Math.min(frames.length - 1, b.end + 1);
    return frames.slice(s, e + 1).map((f) => Array.from(f.c, (v) => Math.round(v * 100) / 100));
  });
  // Consistency check: one odd sample is dropped, more than one means try again.
  const probe = buildModel({ probe: { templates } });
  const pc = probe && probe.classes[0];
  if (!pc || pc.dropped > 1 || pc.templates.length < 3) {
    return { ok: false, reason: 'inconsistent', message: 'Those didn\u2019t all sound alike (a cough, a pause mid-phrase, or a different word?). Try again, saying the same dhikr the same way each time.' };
  }
  const goodTemplates = pc.kept.map((i) => templates[i]);
  return {
    ok: true,
    dropped: pc.dropped,
    reps: bursts,
    paceMs: Math.round(med * FRAME_MS),
    gapMs: gapFrames * FRAME_MS,
    sensDb: Math.round(sensDb * 10) / 10,
    floorDb: Math.round(floor * 10) / 10,
    speechDb: Math.round(loud * 10) / 10,
    templates: goodTemplates,
    createdAt: new Date().toISOString(),
  };
}

// Same sounds in the wrong order: reversed, rotated by a third, middle-first.
function decoysOf(T) {
  const n = T.length, a = Math.floor(n / 3), b = Math.floor((2 * n) / 3);
  return [[...T].reverse(), [...T.slice(a), ...T.slice(0, a)], [...T.slice(b), ...T.slice(0, b)], [...T.slice(a, b), ...T.slice(0, a), ...T.slice(b)]];
}

// Step 2 of setup: the user says something that ISN'T dhikr (a normal sentence).
// Returns the speech chunks, used as examples of what must never be counted.
export function analyseNegatives(frames) {
  if (frames.length < 120) return { ok: false, message: 'That was too short. Say a normal sentence or two, then stop.' };
  const E = frames.map((f) => f.e);
  const floor = pct(E, 0.1), loud = pct(E, 0.95);
  if (loud - floor < 9) return { ok: false, message: "I couldn't hear any speech. Say a normal sentence, a little louder." };
  const thrHigh = floor + Math.max(6, (loud - floor) * 0.3), thrLow = thrHigh - 3;
  const seg = new Segmenter({ gapFrames: 15, onsetFrames: 2, minFrames: 15 });
  const segs = [];
  frames.forEach((f, t) => { const ev = seg.update(t, f.e, thrHigh, thrLow); if (ev && ev.type === 'end') segs.push(ev); });
  if (seg.inSpeech) segs.push({ start: seg.start, end: seg.lastVoiced });
  const voiced = segs.reduce((a, s) => a + s.end - s.start + 1, 0);
  if (voiced < 100) return { ok: false, message: 'Keep talking a bit longer: one or two full sentences.' };
  const negatives = segs.filter((s) => s.end - s.start >= 15).map((s) =>
    frames.slice(Math.max(0, s.start - 5), Math.min(frames.length, s.end + 6)).map((f) => Array.from(f.c, (v) => Math.round(v * 100) / 100)));
  return { ok: true, negatives };
}

// calibrations: { [dhikrId]: { templates: number[][][] , negatives?: number[][][], paceMs, ... } }
// Returns a model ready for the Spotter, or null if nothing is calibrated.
export const STRICTNESS = { strict: 1.15, balanced: 1.3, relaxed: 1.4 };
// looseness: test-only knob that simulates a person for whom the generic boundary is too loose.
export function buildModel(calibrations, { strictness = STRICTNESS.balanced, looseness = 1 } = {}) {
  const ids = Object.keys(calibrations || {}).filter((id) => calibrations[id]?.templates?.length >= 2);
  if (!ids.length) return null;
  // Global feature normalisation over every calibrated frame (keeps differences between dhikr).
  const mean = new Float64Array(NCEP), sq = new Float64Array(NCEP);
  let n = 0;
  for (const id of ids) for (const T of calibrations[id].templates) for (const f of T) {
    for (let k = 0; k < NCEP; k++) { mean[k] += f[k]; sq[k] += f[k] * f[k]; }
    n++;
  }
  const std = new Float64Array(NCEP);
  for (let k = 0; k < NCEP; k++) {
    mean[k] /= n;
    std[k] = Math.sqrt(Math.max(1e-6, sq[k] / n - mean[k] * mean[k]));
  }
  const norm = (f) => {
    const out = new Float32Array(NCEP);
    for (let k = 0; k < NCEP; k++) out[k] = (f[k] - mean[k]) / std[k];
    return out;
  };
  // Each dhikr keeps its OWN "not this" examples: one dhikr's contrast phrases can be another
  // calibrated dhikr (e.g. "Alhamdulillah" said during SubhanAllah's setup).
  const negsOf = (id) => (calibrations[id].negatives || []).filter((N) => N.length >= 10).map((N) => N.map(norm));
  const classes = ids.map((id) => classModel(id, calibrations[id].templates.map((T) => T.map(norm)), calibrations[id], strictness, negsOf(id), looseness));
  // How easily could two calibrated dhikr be confused? (for a warning in the UI)
  return finish(classes, mean, std, norm);
}

function classModel(id, all, cal, strictness, negatives = [], looseness = 1) {
  let templates = all, kept = all.map((_, i) => i), dropped = 0;
  for (let pass = 0; pass < 2; pass++) {
    const r = scoreTemplates(templates, strictness, looseness);
    // Drop samples that sound unlike the rest (a cough, a different word) — they would loosen matching.
    const ok = r.nn.map((d, i) => (d * 1.1 <= r.cap ? i : -1)).filter((i) => i >= 0);
    if (pass === 0 && ok.length < templates.length && ok.length >= 2) {
      dropped = templates.length - ok.length;
      kept = ok.map((i) => kept[i]);
      templates = ok.map((i) => templates[i]);
      continue;
    }
    // The user's own non-dhikr speech: each threshold stays clearly below the closest that
    // speech ever comes to the sample. This is what stops everyday talking being counted.
    if (negatives.length) {
      const margin = 0.85 * (strictness / STRICTNESS.balanced);
      r.negMin = templates.map((T) => Math.min(...negatives.map((N) => bestSubseqCost(T, N))));
      r.epsT = r.epsT.map((e, i) => Math.min(e, r.negMin[i] * margin));
      r.eps = Math.max(...r.epsT);
      // Can the samples still recognise each other? If not, dhikr and speech are too alike here.
      const reach = r.nn.filter((d, i) => d <= r.epsT[i]).length / templates.length;
      r.separable = reach >= 0.6;
    } else r.separable = true;
    // How far the voice stood above the background at setup (older setups: estimated from sensDb).
    const snrDb = cal.speechDb != null && cal.floorDb != null ? cal.speechDb - cal.floorDb : cal.sensDb ? cal.sensDb / 0.35 : null;
    return { id, templates, kept, dropped, negatives, ...r, paceMs: cal.paceMs, gapMs: cal.gapMs, snrDb };
  }
}

function scoreTemplates(templates, strictness, looseness = 1) {
  {
    const k = templates.length;
    const D = templates.map(() => new Float64Array(k));
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) D[i][j] = dtwCost(templates[i], templates[j]);
    // Each template's distance to its nearest sibling. Using the nearest (not the average)
    // lets one dhikr hold several speaking styles, e.g. normal voice + whisper samples.
    const nn = templates.map((_, i) => {
      let b = Infinity;
      for (let j = 0; j < k; j++) if (j !== i) b = Math.min(b, (D[i][j] + D[j][i]) / 2);
      return b;
    });
    const nnMed = median(nn);
    // Rejection boundary from the user's OWN voice: "wrong word" decoys made by reversing and
    // reshuffling their samples (same sounds, wrong order). Thresholds stay below where those land,
    // so chatter, look-alike phrases and other dhikr aren't counted.
    const decoy = [];
    for (const T of templates) for (const S of templates) for (const d of decoysOf(S)) decoy.push(dtwCost(T, d));
    const cap = pct(decoy, 0.1) * 0.9 * (strictness / STRICTNESS.balanced) * looseness;
    const epsT = nn.map((d) => Math.max(Math.min(Math.max(d, nnMed) * 1.45 * strictness * looseness, cap), d * 1.1));
    const eps = Math.max(...epsT);
    const quality = nn.some((d) => d * 1.1 > cap) ? 'inconsistent' : 'good';
    return { eps, epsT, nn, nnMed, cap, quality };
  }
}

function finish(classes, mean, std, norm) {
  const confusions = [];
  for (let a = 0; a < classes.length; a++) for (let b = a + 1; b < classes.length; b++) {
    let best = Infinity;
    for (const Ta of classes[a].templates) for (const Tb of classes[b].templates) best = Math.min(best, dtwCost(Ta, Tb));
    const ratio = best / Math.max(classes[a].eps, classes[b].eps);
    if (ratio < 1.05) confusions.push({ a: classes[a].id, b: classes[b].id, ratio });
  }
  return { classes, mean: Array.from(mean), std: Array.from(std), norm, confusions };
}
