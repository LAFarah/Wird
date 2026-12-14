// Loudness tracking and speech-burst segmentation (10 ms frames).

// Sensitivity slider (0..100, higher = more sensitive) <-> dB above the noise floor.
export const sensToDb = (v) => 18 - (Math.max(0, Math.min(100, v)) / 100) * 14; // 18 dB .. 4 dB
export const dbToSens = (db) => Math.round(((18 - db) / 14) * 100);
export function sensLabel(v) {
  if (v >= 75) return 'Whisper';
  if (v >= 50) return 'Quiet';
  if (v >= 25) return 'Normal';
  return 'Noisy room';
}

// Tracks the background-noise floor (minimum statistics over ~4 s) and the speaking
// level, and gives speech thresholds that adapt to how loud the room is.
export class LevelTracker {
  constructor({ sensDb = 10, initialFloor = null, absMinDb = -68, blockFrames = 20, blocks = 20 } = {}) {
    this.sensDb = sensDb;
    this.absMin = absMinDb;
    this.floor = null;
    this.peak = null;
    this.hint = initialFloor;
    this.warm = [];
    this.blockFrames = blockFrames;
    this.mins = [];          // minimum of each recent block
    this.curMin = Infinity;
    this.n = 0;
    this.maxBlocks = blocks;
  }
  get ready() { return this.floor !== null; }
  // Effective sensitivity shrinks when the room is loud relative to the voice.
  get effSens() { return Math.min(this.sensDb, Math.max(4, 0.5 * (this.peak - this.floor))); }
  get thrHigh() { return Math.max(this.floor + this.effSens, this.absMin); }
  get thrLow() { return this.thrHigh - Math.min(4, this.effSens * 0.45); }

  update(e) {
    if (this.floor === null) {
      this.warm.push(e);
      if (this.warm.length >= 15) {
        const s = [...this.warm].sort((a, b) => a - b);
        let f = s[Math.floor(s.length * 0.2)];
        if (this.hint !== null) f = Math.min(f, this.hint + 6);
        this.floor = f;
        this.peak = Math.max(s[s.length - 1], f + 2 * this.sensDb);
        this.mins = [s[0]];
      }
      return;
    }
    // minimum statistics
    this.curMin = Math.min(this.curMin, e);
    if (++this.n % this.blockFrames === 0) {
      this.mins.push(this.curMin);
      if (this.mins.length > this.maxBlocks) this.mins.shift();
      this.curMin = Infinity;
    }
    const target = Math.min(Math.min(...this.mins), this.curMin) + 2; // min under-reads the mean
    this.floor += (target - this.floor) * (target < this.floor ? 0.2 : 0.03);
    if (this.floor < -100) this.floor = -100;
    // speaking-level tracker: jumps up, decays slowly towards the floor
    if (e > this.peak) this.peak += (e - this.peak) * 0.3;
    else this.peak -= (this.peak - this.floor) * 0.0015;
    if (this.peak < this.floor + 8) this.peak = this.floor + 8;
  }
}

// Turns per-frame loudness into speech bursts.
export class Segmenter {
  constructor({ gapFrames = 14, onsetFrames = 2, minFrames = 6 } = {}) {
    this.gapFrames = gapFrames;
    this.onsetFrames = onsetFrames;
    this.minFrames = minFrames;
    this.inSpeech = false;
    this.onset = 0;
    this.start = 0;
    this.lastVoiced = 0;
  }
  // Returns null or {type:'start', t} / {type:'end', start, end}
  update(t, e, thrHigh, thrLow) {
    if (!this.inSpeech) {
      if (e > thrHigh) {
        this.onset++;
        if (this.onset >= this.onsetFrames) {
          this.inSpeech = true;
          this.start = t - this.onsetFrames + 1;
          this.lastVoiced = t;
          this.onset = 0;
          return { type: 'start', t: this.start };
        }
      } else this.onset = 0;
      return null;
    }
    if (e > thrLow) this.lastVoiced = t;
    else if (t - this.lastVoiced >= this.gapFrames) {
      this.inSpeech = false;
      const seg = { type: 'end', start: this.start, end: this.lastVoiced };
      return seg.end - seg.start + 1 >= this.minFrames ? seg : { type: 'drop' };
    }
    return null;
  }
}

// Counts phrases from burst durations (works without calibration).
// pace = how long one repetition takes (frames). With autoPace, the pace is learnt
// from the user's own bursts as they go (median of the recent ones).
export class BurstCounter {
  constructor({ paceFrames = 70, autoPace = false } = {}) {
    this.pace = paceFrames;
    this.autoPace = autoPace;
    this.recent = [];
    this.cur = null;     // {start, live}
    this.frag = null;    // short burst waiting to be merged
  }
  start(t) { this.cur = { start: t, live: 0 }; }
  // Call every frame while speaking; returns +n to count live (run-together chanting).
  frame(t) {
    if (!this.cur) return 0;
    const span = t - this.cur.start + 1;
    let add = 0;
    while (span >= (this.cur.live + 1.25) * this.pace) { this.cur.live++; add++; }
    return add;
  }
  _learn(span) {
    if (!this.autoPace) return;
    this.recent.push(span);
    if (this.recent.length > 9) this.recent.shift();
    const s = [...this.recent].sort((a, b) => a - b);
    this.pace = Math.max(30, Math.min(250, s[Math.floor((s.length - 1) / 2)]));
  }
  end(seg) {
    const live = this.cur ? this.cur.live : 0;
    this.cur = null;
    let start = seg.start;
    if (this.frag && seg.start - this.frag.end <= 0.5 * this.pace) { start = this.frag.start; this.frag = null; }
    const span = seg.end - start + 1;
    if (span < 0.35 * this.pace && live === 0) { this.frag = { start, end: seg.end }; return 0; }
    this._learn(span);
    const n = Math.max(1, Math.round(span / this.pace));
    return n - live;
  }
  // Call every frame; resolves a dangling fragment once the pause is long enough.
  tick(t) {
    if (this.frag && !this.cur && t - this.frag.end > 0.5 * this.pace) {
      const span = this.frag.end - this.frag.start + 1;
      this.frag = null;
      return span >= 0.2 * this.pace ? 1 : 0;
    }
    return 0;
  }
}
