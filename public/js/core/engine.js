// VoiceEngine: raw microphone audio in, dhikr counts out. No DOM, no browser APIs —
// the same code runs in the app and in the Node test harness (tools/eval.mjs).
import { FeatureExtractor, FRAME_MS } from './features.js';
import { LevelTracker, Segmenter, BurstCounter } from './level.js';
import { Spotter, dtwCost, bestSubseqCost } from './spotter.js';

// Second-opinion bar for matches let in only by the background-noise allowance.
const NOISY_VERIFY = 0.6;

export class VoiceEngine {
  /**
   * @param {object} o
   * @param {number} o.sampleRate      input sample rate
   * @param {object} o.settings        { sensDb, paceMs, gapMs, floorDb }
   * @param {object|null} o.model      from buildModel() — enables voice-match mode
   * @param {string} o.activeId        dhikr being counted (single mode)
   * @param {boolean} o.auto           count whichever calibrated dhikr is heard
   * @param {number} o.adaptScore      matches better than this are offered as new templates
   */
  constructor({ sampleRate, settings = {}, model = null, activeId = null, auto = false, adaptScore = 0.55, fallback = 'none' }) {
    // fallback 'none' (the app): without a voice match nothing is counted.
    // fallback 'burst' (test harness only): count speech bursts by duration.
    this.fallback = fallback;
    this.verifyRatio = settings.verifyRatio ?? 0.9;
    this.fe = new FeatureExtractor(sampleRate);
    this.settings = { sensDb: 10, paceMs: 700, autoPace: false, gapMs: null, floorDb: null, ...settings };
    this.level = new LevelTracker({ sensDb: this.settings.sensDb, initialFloor: this.settings.floorDb });
    this.t = 0;
    this.suppressUntil = -1;
    this.adaptScore = adaptScore;
    this.raw = new Array(1024); // ring of raw MFCCs (for learning new templates)
    this.segments = [];          // recent speech bursts (to report unmatched speech)
    this.recent = [];            // recent detections
    this.missStreak = 0;
    this.noiseLoose = [];
    this.setModel(model, activeId, auto);
  }

  get mode() { return this.spotter ? 'match' : this.fallback === 'burst' ? 'burst' : 'off'; }

  setModel(model, activeId, auto) {
    this.model = model;
    this.activeId = activeId;
    this.auto = !!auto;
    this.spotter = null;
    const cls = model ? model.classes : [];
    const active = cls.find((c) => c.id === activeId);
    if (model && (this.auto ? cls.length > 0 : !!active)) {
      this.spotter = new Spotter(cls);
      this.noiseLoose = cls.map(() => 1);
      const ref = active || cls[0];
      this._applyTiming(ref.paceMs, ref.gapMs);
    } else {
      this._applyTiming(this.settings.paceMs, this.settings.gapMs);
    }
  }

  _applyTiming(paceMs, gapMs) {
    const pace = Math.max(20, Math.round((paceMs || 700) / FRAME_MS));
    const gap = gapMs ? Math.round(gapMs / FRAME_MS) : Math.round(Math.min(25, Math.max(10, pace * 0.2)));
    this.pace = pace;
    this.seg = new Segmenter({ gapFrames: gap });
    this.burst = new BurstCounter({ paceFrames: pace, autoPace: !this.spotter && !!this.settings.autoPace });
  }

  // Background noise makes every phrase sound a little less like the user's quiet-room samples.
  // When the voice stands much less far above the background than it did at setup, widen the match
  // threshold a little (by at most 30%). The second opinion (_verify) must still pass, so other
  // words and phrases stay out.
  _adaptToNoise() {
    const cls = this.model.classes, now = this.level.peak - this.level.floor;
    const f = cls.map((c) => {
      if (!c.snrDb || !(c.negatives && c.negatives.length)) return 1; // only with a "not this" guard
      const deficit = c.snrDb - now;
      return Math.round((1 + 0.3 * Math.min(1, Math.max(0, (deficit - 10) / 10))) * 50) / 50;
    });
    if (f.some((v, i) => v !== this.noiseLoose[i])) { this.noiseLoose = f; this.spotter.setLooseness((ci) => f[ci]); }
  }

  updateSettings(s) {
    Object.assign(this.settings, s);
    if (s.sensDb != null) this.level.sensDb = s.sensDb;
    if ((s.paceMs != null || s.gapMs !== undefined) && !this.spotter) this._applyTiming(this.settings.paceMs, this.settings.gapMs);
  }

  // Ignore the mic briefly (e.g. while the app plays its own chime).
  suppress(ms) { this.suppressUntil = this.t + Math.ceil(ms / FRAME_MS); }

  get floorDb() { return this.level.floor; }
  get paceMs() { return (this.burst ? this.burst.pace : this.pace) * FRAME_MS; }

  /** @returns {Array} events: level | count | other | unmatched | learn | speech */
  process(chunk) {
    const events = [];
    const frames = this.fe.push(chunk);
    for (const f of frames) this._frame(f, events);
    if (frames.length && this.level.ready) {
      const last = frames[frames.length - 1];
      events.push({ type: 'level', db: last.e, floor: this.level.floor, thr: this.level.thrHigh, speaking: this.seg.inSpeech });
    }
    return events;
  }

  // Raw features of a detection (kept so a −1 can store it as "never count this").
  _rawFrames(d) {
    const out = [];
    if (this.t - d.ts >= this.raw.length - 2) return out;
    for (let k = Math.max(0, d.ts - 1); k <= d.te + 1; k++) { const c = this.raw[k % this.raw.length]; if (c) out.push(Array.from(c, (v) => Math.round(v * 100) / 100)); }
    return out;
  }

  // Second opinion on every match: the sound must be clearly closer to the user's samples of
  // this dhikr than to anything they've said is NOT this dhikr (setup contrast phrases, −1 corrections).
  _verify(d) {
    const cls = this.model.classes.find((c) => c.id === d.id);
    const negs = (cls && cls.negatives) || [];
    if (!cls || !negs.length) return { ok: true, ratio: 0 };
    const X = [];
    for (let k = d.ts; k <= d.te; k++) { const c = this.raw[k % this.raw.length]; if (c) X.push(this.model.norm(c)); }
    if (X.length < 5) return { ok: false, ratio: 9 };
    let target = Infinity;
    for (const T of cls.templates) target = Math.min(target, dtwCost(T, X));
    let garbage = Infinity;
    for (const N of negs) { if (N.length >= X.length * 0.7) garbage = Math.min(garbage, bestSubseqCost(X, N)); }
    const ratio = target / garbage;
    return { ok: ratio < this.verifyRatio, ratio };
  }

  _frame(f, events) {
    const t = this.t++;
    this.raw[t % this.raw.length] = f.c;
    this.level.update(f.e);
    if (!this.level.ready) return;
    const muted = t < this.suppressUntil;
    const e = muted ? -120 : f.e;
    const ev = this.seg.update(t, e, this.level.thrHigh, this.level.thrLow);
    const voiced = this.seg.inSpeech;

    if (this.spotter) {
      if (t % 20 === 0) this._adaptToNoise();
      const x = this.model.norm(f.c);
      const dets = this.spotter.push(x, t, voiced && !muted);
      for (const d of dets) {
        const v = this._verify(d);
        // A match that only got in thanks to the noise allowance (score above 1) needs a clearly
        // stronger second opinion: much closer to the user's dhikr than to anything that isn't it.
        if (v.ok && d.score > 1 && v.ratio >= Math.min(this.verifyRatio, NOISY_VERIFY)) v.ok = false;
        if (!v.ok) { events.push({ type: 'rejected', id: d.id, score: d.score, ratio: v.ratio, frames: this._rawFrames(d) }); continue; }
        d.ratio = v.ratio;
        this.missStreak = 0;
        this.recent.push(d);
        if (this.recent.length > 12) this.recent.shift();
        for (const s of this.segments) if (d.te >= s.start && d.ts <= s.end) s.matched = true;
        const counted = this.auto || d.id === this.activeId;
        events.push(counted ? { type: 'count', id: d.id, delta: 1, score: d.score, ratio: d.ratio, frames: this._rawFrames(d) } : { type: 'other', id: d.id, score: d.score });
      }
      if (ev && ev.type === 'start') events.push({ type: 'speech', on: true });
      if (ev && ev.type === 'end') {
        events.push({ type: 'speech', on: false });
        const matched = this.recent.some((d) => d.te >= ev.start && d.ts <= ev.end);
        this.segments.push({ ...ev, matched });
      }
      // A burst with no match well after it ended = speech that wasn't dhikr.
      const late = 22 + this.pace * 2.3;
      this.segments = this.segments.filter((s) => {
        if (s.matched) return t - s.end < late;
        if (t - s.end > late) {
          events.push({ type: 'unmatched', ms: (s.end - s.start + 1) * FRAME_MS });
          // Several phrase-length bursts in a row with no match: probably whispering,
          // a noisy room, or a different voice from calibration. Tell the UI.
          const dur = s.end - s.start + 1;
          if (dur > 0.5 * this.pace && dur < 3 * this.pace) this.missStreak++;
          if (this.missStreak === 6) events.push({ type: 'hint', kind: 'no-match' });
          return false;
        }
        return true;
      });
      return;
    }

    if (this.fallback !== 'burst') {
      if (ev && ev.type === 'start') events.push({ type: 'speech', on: true });
      if (ev && ev.type === 'end') events.push({ type: 'speech', on: false });
      return;
    }
    // Burst mode (test harness only): count by duration of speech bursts.
    if (ev && ev.type === 'start') { this.burst.start(ev.t); events.push({ type: 'speech', on: true }); }
    if (voiced) {
      const n = this.burst.frame(t);
      if (n) events.push({ type: 'count', id: this.activeId, delta: n });
    }
    if (ev && ev.type === 'end') {
      events.push({ type: 'speech', on: false });
      const n = this.burst.end(ev);
      if (n) events.push({ type: 'count', id: this.activeId, delta: n });
    }
    if (ev && ev.type === 'drop') this.burst.cur = null;
    const n2 = this.burst.tick(t);
    if (n2) events.push({ type: 'count', id: this.activeId, delta: n2 });
  }
}

// Records features for calibration (no counting).
export class CalibrationRecorder {
  constructor(sampleRate) {
    this.fe = new FeatureExtractor(sampleRate);
    this.frames = [];
  }
  process(chunk) {
    const fr = this.fe.push(chunk);
    for (const f of fr) this.frames.push(f);
    return fr;
  }
}
