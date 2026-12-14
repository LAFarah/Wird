// Voice-match phrase spotting.
// Each calibrated dhikr has a few "templates" (MFCC sequences of the user saying it).
// SPRING (streaming subsequence DTW, Sakurai et al. 2007) finds every place in the
// live audio that matches a template — including phrases run together without pauses —
// and rejects speech that doesn't match (talking, TV, other people).

// Saying a sound longer than in your sample ("stream slower than template") costs only
// HOLD × the usual difference, so slow or drawn-out dhikr isn't penalised. Every part of
// the phrase still has to be said, in order, at full cost.
export const HOLD = 0.5;

const frameDist = (x, y) => {
  let s = 0;
  for (let k = 0; k < x.length; k++) { const d = x[k] - y[k]; s += d * d; }
  return Math.sqrt(s);
};

// Full DTW cost between two sequences, normalised by the query length (same step pattern as SPRING).
export function dtwCost(q, r) {
  const m = q.length, n = r.length;
  let prev = new Float64Array(n + 1).fill(Infinity);
  let cur = new Float64Array(n + 1);
  prev[0] = 0;
  for (let i = 1; i <= m; i++) {
    cur[0] = Infinity;
    for (let j = 1; j <= n; j++) {
      const dd = frameDist(q[i - 1], r[j - 1]);
      cur[j] = Math.min(prev[j - 1] + dd, prev[j] + dd, cur[j - 1] + HOLD * dd);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n] / m;
}

// Best match of template T anywhere inside sequence N (free start and end, same step pattern
// and length limits as the live matcher), normalised by the template length.
export function bestSubseqCost(T, N, minL = MIN_LEN, maxL = MAX_LEN) {
  const m = T.length, n = N.length;
  let d = new Float64Array(m + 1).fill(Infinity), s = new Int32Array(m + 1);
  let d2 = new Float64Array(m + 1).fill(Infinity), s2 = new Int32Array(m + 1);
  let best = Infinity;
  for (let t = 0; t < n; t++) {
    const x = N[t];
    d2[1] = frameDist(x, T[0]); s2[1] = t;
    for (let i = 2; i <= m; i++) {
      const dd = frameDist(x, T[i - 1]);
      let b = d[i - 1] + dd, bs = s[i - 1];
      if (d[i] + HOLD * dd < b) { b = d[i] + HOLD * dd; bs = s[i]; }
      if (d2[i - 1] + dd < b) { b = d2[i - 1] + dd; bs = s2[i - 1]; }
      d2[i] = b; s2[i] = bs;
    }
    const len = t - s2[m] + 1;
    if (len >= minL * m && len <= maxL * m && d2[m] < best) best = d2[m];
    [d, d2] = [d2, d]; [s, s2] = [s2, s];
  }
  return best / m;
}

// Dhikr isn't limited by pace: a match may be said anywhere from ~2.5× faster to ~2.5× slower
// than the user's samples. These wide bounds only stop absurd stretches (a single syllable,
// or a whole sentence) from being matched to a phrase.
export const MIN_LEN = 0.4, MAX_LEN = 2.6;

class SpringMatcher {
  constructor(template, cls, eps) {
    this.T = template;
    this.m = template.length;
    this.cls = cls;
    this.eps = eps;              // per-frame cost threshold
    this.epsAbs = eps * this.m;
    this.loose = 1;
    this.d = new Float64Array(this.m + 1).fill(Infinity);
    this.s = new Int32Array(this.m + 1);
    this.d2 = new Float64Array(this.m + 1);
    this.s2 = new Int32Array(this.m + 1);
    this.dmin = Infinity; this.ts = 0; this.te = 0;
  }

  step(x, t) {
    const m = this.m, T = this.T;
    const dPrev = this.d, sPrev = this.s, dCur = this.d2, sCur = this.s2;
    // i = 1: a match can start at any frame (cost 0 before it)
    dCur[1] = frameDist(x, T[0]); sCur[1] = t;
    for (let i = 2; i <= m; i++) {
      const dist = frameDist(x, T[i - 1]);
      let best = dPrev[i - 1] + dist, bs = sPrev[i - 1];                                  // diagonal
      if (dPrev[i] + HOLD * dist < best) { best = dPrev[i] + HOLD * dist; bs = sPrev[i]; }   // said slower: sound held
      if (dCur[i - 1] + dist < best) { best = dCur[i - 1] + dist; bs = sCur[i - 1]; }        // said faster
      dCur[i] = best; sCur[i] = bs;
    }
    let out = null;
    if (this.dmin <= this.epsAbs) {
      let canReport = (t - this.te) > m; // safety valve
      if (!canReport) {
        canReport = true;
        for (let i = 1; i <= m; i++) {
          if (dCur[i] < this.dmin && sCur[i] <= this.te) { canReport = false; break; }
        }
      }
      if (canReport) {
        out = { cls: this.cls, ts: this.ts, te: this.te, score: (this.dmin / m) / this.eps };
        for (let i = 1; i <= m; i++) if (sCur[i] <= this.te) dCur[i] = Infinity;
        this.dmin = Infinity;
      }
    }
    const len = t - sCur[m] + 1;
    if (dCur[m] <= this.epsAbs && dCur[m] < this.dmin && len >= MIN_LEN * m && len <= MAX_LEN * m) {
      this.dmin = dCur[m]; this.ts = sCur[m]; this.te = t;
    }
    this.d = dCur; this.s = sCur; this.d2 = dPrev; this.s2 = sPrev;
    return out;
  }

  setLoose(f) { this.loose = f; this.epsAbs = this.eps * this.m * f; }

  // Is this template part-way through matching something that began near frame ts0?
  // Used when one dhikr starts with another (SubhanAllah → SubhanAllahi wa bihamdihi):
  // the short match must wait until we know whether the long one is being said.
  inProgress(ts0, slack = 10) {
    if (this.dmin <= this.epsAbs && Math.abs(this.ts - ts0) <= slack) return true; // found, not yet reported
    const d = this.d, s = this.s;
    for (let i = 2; i < this.m; i++) {
      if (Math.abs(s[i] - ts0) <= slack && d[i] <= this.eps * this.loose * i * 1.3) return true;
    }
    return false;
  }
}

const overlap = (a, b) => {
  const inter = Math.min(a.te, b.te) - Math.max(a.ts, b.ts) + 1;
  if (inter <= 0) return 0;
  return inter / Math.min(a.te - a.ts + 1, b.te - b.ts + 1);
};

// a is a longer phrase that contains b (e.g. "SubhanAllahi wa bihamdihi" contains "SubhanAllah").
const contains = (a, b) => (a.te - a.ts) > 1.25 * (b.te - b.ts) && overlap(a, b) > 0.7;

// Runs all templates of all classes and fuses their matches into counts.
export class Spotter {
  // classes: [{ id, templates: Float32Array[][], eps, epsT? (per-template thresholds) }]
  constructor(classes, { holdFrames = 22, minVoiced = 0.45 } = {}) {
    this.matchers = [];
    this.ids = classes.map((c) => c.id);
    classes.forEach((c, ci) => c.templates.forEach((T, ti) => this.matchers.push(new SpringMatcher(T, ci, c.epsT ? c.epsT[ti] : c.eps))));
    this.hold = holdFrames;
    this.minVoiced = minVoiced;
    // Typical template length per class, and the matchers of clearly longer classes that a
    // match of this class could turn out to be the start of.
    const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
    const lens = classes.map((c) => med(c.templates.map((T) => T.length)));
    this.longer = lens.map((L, ci) => this.matchers.filter((mt) => mt.cls !== ci && mt.m > 1.25 * L));
    this.maxWait = Math.max(0, ...this.matchers.map((mt) => Math.ceil(mt.m * MAX_LEN)));
    this.pending = [];
    this.last = null;
    this.voiced = new Uint8Array(4096);
    this.voicedCum = new Int32Array(4096); // ring of cumulative voiced counts
    this.cum = 0;
  }

  _voicedFrac(ts, te) {
    const N = this.voicedCum.length;
    if (te - ts + 1 >= N - 1) return 1;
    const a = ts - 1 >= 0 ? this.voicedCum[(ts - 1) % N] : 0;
    const b = this.voicedCum[te % N];
    return (b - a) / (te - ts + 1);
  }

  // f(classIndex) → threshold multiplier (1 = as calibrated).
  setLooseness(f) { for (const mt of this.matchers) mt.setLoose(f(mt.cls)); }

  // x: normalised feature vector; voiced: bool. Returns finalised detections.
  push(x, t, voiced) {
    this.cum += voiced ? 1 : 0;
    this.voicedCum[t % this.voicedCum.length] = this.cum;
    for (const mt of this.matchers) {
      const c = mt.step(x, t);
      if (c) this._candidate(c);
    }
    const done = [];
    this.pending = this.pending.filter((p) => {
      const waited = t - p.te;
      if (waited <= this.hold) return true;
      // A longer dhikr that starts the same way may still be being said: wait for it.
      if (waited < this.maxWait && this.longer[p.cls].some((mt) => mt.inProgress(p.ts))) return true;
      done.push(p);
      return false;
    });
    done.sort((a, b) => a.te - b.te);
    const out = [];
    for (const d of done) {
      if (this.last && overlap(d, this.last) > 0.3) continue;
      this.last = d;
      out.push({ id: this.ids[d.cls], ts: d.ts, te: d.te, score: d.score });
    }
    return out;
  }

  _candidate(c) {
    if (this._voicedFrac(c.ts, c.te) < this.minVoiced) return;
    if (this.last && overlap(c, this.last) > 0.3) return;
    for (const p of this.pending) {
      if (overlap(c, p) > 0.3) {
        if (c.cls !== p.cls && contains(c, p)) Object.assign(p, c);       // the longer phrase explains it all
        else if (c.cls !== p.cls && contains(p, c)) { /* keep the longer phrase */ }
        else if (c.score < p.score) Object.assign(p, c);
        return;
      }
    }
    this.pending.push({ ...c });
  }
}
