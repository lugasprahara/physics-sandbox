// audio.js — tiny procedural sound: no audio files, every effect is
// synthesised with WebAudio when it happens. Thuds scale with impact speed,
// bombs get a noise burst, spawns get a soft pop.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.lastThud = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      return true;
    } catch {
      return false;
    }
  }

  tone(freq, dur, gain, type = 'sine', slideTo = null) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  noise(dur, gain, cutoff) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  thud(impact) {
    const now = performance.now();
    if (now - this.lastThud < 55) return;
    this.lastThud = now;
    const v = Math.min(1, impact / 700);
    this.noise(0.09 + v * 0.08, 0.05 + v * 0.2, 300 + v * 500);
  }

  pop() {
    this.tone(320, 0.09, 0.12, 'triangle', 540);
  }

  click() {
    this.tone(660, 0.04, 0.06, 'square');
  }

  boom() {
    this.noise(0.5, 0.5, 900);
    this.tone(90, 0.45, 0.4, 'sine', 34);
  }

  fanfare() {
    this.tone(523, 0.14, 0.1, 'triangle');
    setTimeout(() => this.tone(659, 0.14, 0.1, 'triangle'), 90);
    setTimeout(() => this.tone(784, 0.22, 0.12, 'triangle'), 180);
  }
}
