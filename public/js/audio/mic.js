// Microphone capture. Audio stays in memory only — it is never recorded or uploaded.
export class Mic {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.onChunk = null;
    this.onEnded = null;
  }

  get active() { return !!this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live'); }
  get sampleRate() { return this.ctx ? this.ctx.sampleRate : 48000; }

  static supported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)); }

  // Must be called from a tap/click (iOS requires a user gesture to start audio).
  async start(onChunk) {
    this.onChunk = onChunk;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
    }
    // Resume first, synchronously inside the gesture, then ask for the mic.
    const resumed = this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1 },
    });
    await resumed;
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.src = src;
    if (this.ctx.audioWorklet) {
      if (!this._workletLoaded) {
        await this.ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
        this._workletLoaded = true;
      }
      this.node = new AudioWorkletNode(this.ctx, 'tasbih-capture');
      this.node.port.onmessage = (e) => this.onChunk && this.onChunk(e.data);
    } else {
      // Older browsers
      this.node = this.ctx.createScriptProcessor(2048, 1, 1);
      this.node.onaudioprocess = (e) => this.onChunk && this.onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
    }
    // Route through a muted gain so the graph runs without playing the mic back.
    this.mute = this.ctx.createGain();
    this.mute.gain.value = 0;
    src.connect(this.node);
    this.node.connect(this.mute);
    this.mute.connect(this.ctx.destination);
    for (const t of this.stream.getAudioTracks()) t.addEventListener('ended', () => this.onEnded && this.onEnded());
    return this.ctx.sampleRate;
  }

  stop() {
    try { this.src && this.src.disconnect(); } catch {}
    try { this.node && this.node.disconnect(); } catch {}
    try { this.mute && this.mute.disconnect(); } catch {}
    if (this.node && this.node.port) this.node.port.onmessage = null;
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null; this.node = null; this.src = null;
  }

  // Ask for permission up front (onboarding) and release the mic straight away.
  static async requestPermission() {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of s.getTracks()) t.stop();
    return true;
  }
}
