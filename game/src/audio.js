// All sound is synthesised with WebAudio: granite clicks, ice rumble,
// broom swishes and little score chimes. No audio files, works offline.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.slideGain = null;
    this.sweepGain = null;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Looping filtered noise beds for the sliding stone and the brooms.
    this.slideGain = this.noiseBed(320, 'lowpass');
    this.sweepGain = this.noiseBed(2400, 'bandpass');
  }

  noiseBed(freq, type) {
    const ctx = this.ctx;
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = type === 'lowpass' ? last * 3.2 : white * 0.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
    return gain;
  }

  setSlide(speed, sweeping) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const slide = this.muted ? 0 : Math.min(0.32, speed * 0.055);
    const sweep = this.muted || !sweeping ? 0 : 0.13;
    this.slideGain.gain.setTargetAtTime(slide, t, 0.09);
    this.sweepGain.gain.setTargetAtTime(sweep, t, 0.05);
  }

  tone(freq, dur, type = 'sine', vol = 0.18, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(start); osc.stop(start + dur + 0.02);
  }

  click(strength) {
    // Granite on granite: a short bright knock with a woody body.
    this.tone(1900 + strength * 900, 0.07, 'triangle', 0.1 + strength * 0.22);
    this.tone(420, 0.11, 'sine', 0.08 + strength * 0.16);
  }
  release() { this.tone(240, 0.16, 'sine', 0.1, 0, 130); }
  ui() { this.tone(660, 0.07, 'triangle', 0.08); }
  score(good) {
    const notes = good ? [523, 659, 784, 1047] : [392, 330, 262];
    notes.forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.15, i * 0.11));
  }
  hogged() { this.tone(220, 0.3, 'sawtooth', 0.06, 0, 150); }
}
