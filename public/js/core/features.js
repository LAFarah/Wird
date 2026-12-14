// Audio feature extraction — platform-agnostic (browser + Node).
// Pipeline: any sample rate -> 16 kHz -> 25 ms frames every 10 ms ->
//   { e: frame loudness in dBFS, c: 12 MFCCs (c1..c12, loudness-invariant) }

export const SR = 16000;
export const FRAME_LEN = 400; // 25 ms at 16 kHz
export const HOP = 160;       // 10 ms
export const FRAME_MS = 10;
export const NCEP = 12;
const NFFT = 512;
const NMEL = 26;
const FMIN = 80;
const FMAX = 7600;

// ---------- Resampler (windowed-sinc low-pass + linear interpolation) ----------
export class Resampler {
  constructor(inRate, outRate = SR) {
    this.step = inRate / outRate;
    this.t = 0;
    this.carry = new Float32Array(0);
    this.taps = null;
    if (this.step > 1.0001) {
      const K = 16; // 33 taps
      const fc = 0.5 / this.step * 0.9; // cutoff in cycles/sample (input rate)
      const taps = new Float32Array(2 * K + 1);
      let sum = 0;
      for (let n = -K; n <= K; n++) {
        const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
        const w = 0.54 + 0.46 * Math.cos(Math.PI * n / K); // Hamming
        taps[n + K] = sinc * w;
        sum += taps[n + K];
      }
      for (let i = 0; i < taps.length; i++) taps[i] /= sum;
      this.taps = taps;
      this.firHist = new Float32Array(taps.length - 1);
    }
  }

  _fir(input) {
    const h = this.taps, N = h.length;
    const ext = new Float32Array(this.firHist.length + input.length);
    ext.set(this.firHist);
    ext.set(input, this.firHist.length);
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) {
      let acc = 0;
      const base = i + N - 1;
      for (let k = 0; k < N; k++) acc += h[k] * ext[base - k];
      out[i] = acc;
    }
    this.firHist = ext.slice(ext.length - (N - 1));
    return out;
  }

  process(input) {
    if (Math.abs(this.step - 1) < 1e-4) return Float32Array.from(input);
    const x = this.taps ? this._fir(input) : input;
    const buf = new Float32Array(this.carry.length + x.length);
    buf.set(this.carry);
    buf.set(x, this.carry.length);
    const outLen = Math.max(0, Math.ceil((buf.length - 1 - this.t) / this.step));
    const out = new Float32Array(outLen);
    let t = this.t, j = 0;
    while (t + 1 < buf.length && j < outLen) {
      const i = Math.floor(t), f = t - i;
      out[j++] = buf[i] * (1 - f) + buf[i + 1] * f;
      t += this.step;
    }
    const keep = Math.floor(t);
    this.carry = buf.slice(keep);
    this.t = t - keep;
    return j === outLen ? out : out.subarray(0, j);
  }
}

// ---------- FFT (radix-2, in place) ----------
class FFT {
  constructor(n) {
    this.n = n;
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r = (r << 1) | ((i >> b) & 1);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos(-2 * Math.PI * i / n);
      this.sin[i] = Math.sin(-2 * Math.PI * i / n);
    }
  }
  transform(re, im) {
    const n = this.n, rev = this.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const tr = re[j + half] * this.cos[k] - im[j + half] * this.sin[k];
          const ti = re[j + half] * this.sin[k] + im[j + half] * this.cos[k];
          re[j + half] = re[j] - tr; im[j + half] = im[j] - ti;
          re[j] += tr; im[j] += ti;
        }
      }
    }
  }
}

const hz2mel = (f) => 2595 * Math.log10(1 + f / 700);
const mel2hz = (m) => 700 * (Math.pow(10, m / 2595) - 1);

// ---------- MFCC frame analyser ----------
export class MFCC {
  constructor() {
    this.fft = new FFT(NFFT);
    this.re = new Float64Array(NFFT);
    this.im = new Float64Array(NFFT);
    this.win = new Float64Array(FRAME_LEN);
    for (let i = 0; i < FRAME_LEN; i++) this.win[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FRAME_LEN - 1));
    // Mel filterbank
    const nb = NFFT / 2 + 1;
    const mlo = hz2mel(FMIN), mhi = hz2mel(FMAX);
    const pts = [];
    for (let i = 0; i < NMEL + 2; i++) pts.push(mel2hz(mlo + (mhi - mlo) * i / (NMEL + 1)) * NFFT / SR);
    this.fb = [];
    for (let m = 0; m < NMEL; m++) {
      const lo = pts[m], mid = pts[m + 1], hi = pts[m + 2];
      const w = new Float64Array(nb);
      for (let k = 0; k < nb; k++) {
        if (k > lo && k <= mid) w[k] = (k - lo) / (mid - lo);
        else if (k > mid && k < hi) w[k] = (hi - k) / (hi - mid);
      }
      this.fb.push(w);
    }
    this.pow = new Float64Array(nb);
    this.logmel = new Float64Array(NMEL);
    // per-band noise estimate (minimum statistics, ~4 s) for spectral subtraction
    this.noiseLog = null;
    this.bandMin = new Float64Array(NMEL).fill(Infinity);
    this.bandMins = [];
    this.nFrames = 0;
    this.mel = new Float64Array(NMEL);
    // DCT-II (orthonormal), keep c1..c12
    this.dct = [];
    for (let k = 1; k <= NCEP; k++) {
      const row = new Float64Array(NMEL);
      for (let n = 0; n < NMEL; n++) row[n] = Math.sqrt(2 / NMEL) * Math.cos(Math.PI * k * (n + 0.5) / NMEL);
      this.dct.push(row);
    }
  }

  // frame: Float32Array(FRAME_LEN) at 16 kHz
  compute(frame) {
    let energy = 0;
    for (let i = 0; i < FRAME_LEN; i++) energy += frame[i] * frame[i];
    const e = 10 * Math.log10(energy / FRAME_LEN + 1e-12);
    const re = this.re, im = this.im;
    re.fill(0); im.fill(0);
    let prev = frame[0];
    for (let i = 0; i < FRAME_LEN; i++) {
      const x = frame[i] - 0.97 * prev; // pre-emphasis
      prev = frame[i];
      re[i] = x * this.win[i];
    }
    this.fft.transform(re, im);
    const nb = NFFT / 2 + 1;
    for (let k = 0; k < nb; k++) this.pow[k] = (re[k] * re[k] + im[k] * im[k]) / NFFT;
    const mel = this.mel;
    for (let m = 0; m < NMEL; m++) {
      const w = this.fb[m];
      let s = 0;
      for (let k = 0; k < nb; k++) if (w[k]) s += w[k] * this.pow[k];
      mel[m] = Math.max(s, 1e-12);
    }
    this._trackNoise(mel);
    // Noise-robust log-mel: subtract the background spectrum, then limit the dynamic
    // range to 15 dB below the frame's strongest band, so a quiet room and a noisy
    // kitchen produce similar features for the same phrase.
    let peak = 0;
    for (let m = 0; m < NMEL; m++) {
      const v = this.noiseLog ? mel[m] - 3.0 * Math.exp(this.noiseLog[m]) : mel[m];
      this.logmel[m] = v;
      if (v > peak) peak = v;
    }
    const fl = Math.max(peak * 0.0316, 1e-12); // 15 dB
    for (let m = 0; m < NMEL; m++) this.logmel[m] = Math.log(Math.max(this.logmel[m], fl));
    const c = new Float32Array(NCEP);
    for (let k = 0; k < NCEP; k++) {
      const row = this.dct[k];
      let s = 0;
      for (let n = 0; n < NMEL; n++) s += row[n] * this.logmel[n];
      c[k] = s;
    }
    return { e, c };
  }

  _trackNoise(mel) {
    for (let m = 0; m < NMEL; m++) { const l = Math.log(mel[m]); if (l < this.bandMin[m]) this.bandMin[m] = l; }
    if (++this.nFrames % 20 === 0) {
      this.bandMins.push(Float64Array.from(this.bandMin));
      if (this.bandMins.length > 20) this.bandMins.shift();
      this.bandMin.fill(Infinity);
      if (!this.noiseLog) this.noiseLog = new Float64Array(NMEL);
      for (let m = 0; m < NMEL; m++) {
        let mn = Infinity;
        for (const b of this.bandMins) if (b[m] < mn) mn = b[m];
        this.noiseLog[m] = mn;
      }
    }
  }
}

// ---------- Streaming feature extractor ----------
export class FeatureExtractor {
  constructor(inRate) {
    this.resampler = new Resampler(inRate, SR);
    this.mfcc = new MFCC();
    this.buf = new Float32Array(SR); // working buffer
    this.len = 0;
  }
  // Push raw audio (any length). Returns an array of frames {e, c}.
  push(chunk) {
    const x = this.resampler.process(chunk);
    if (this.len + x.length > this.buf.length) {
      const nb = new Float32Array(Math.max(this.buf.length * 2, this.len + x.length));
      nb.set(this.buf.subarray(0, this.len));
      this.buf = nb;
    }
    this.buf.set(x, this.len);
    this.len += x.length;
    const frames = [];
    let off = 0;
    while (this.len - off >= FRAME_LEN) {
      frames.push(this.mfcc.compute(this.buf.subarray(off, off + FRAME_LEN)));
      off += HOP;
    }
    if (off > 0) {
      this.buf.copyWithin(0, off, this.len);
      this.len -= off;
    }
    return frames;
  }
}
