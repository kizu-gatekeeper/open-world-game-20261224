// Tiny synthesized soundscape: no audio files, everything is oscillators
// and filtered noise, so the game plays offline from its own folder.

export class ValeAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientTimer = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    this.master.connect(this.ctx.destination);
    return true;
  }

  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, gain = 0.08, freq = 800, delay = 0) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  step(onRoad) {
    this.noise(0.07, onRoad ? 0.05 : 0.035, onRoad ? 500 : 900);
  }

  wheelTick() {
    this.noise(0.05, 0.04, 350);
  }

  pickup() {
    this.tone(880, 0.16, 'sine', 0.16);
    this.tone(1318, 0.22, 'sine', 0.14, null, 0.07);
  }

  coin() {
    this.tone(1568, 0.1, 'square', 0.05);
    this.tone(2093, 0.18, 'square', 0.045, null, 0.06);
  }

  talk() {
    this.tone(520, 0.09, 'triangle', 0.1, 640);
  }

  beaconLit() {
    [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.16, null, i * 0.11));
    this.noise(0.8, 0.05, 2400, 0.1);
  }

  channelTick(progress) {
    this.tone(440 + progress * 440, 0.08, 'sine', 0.06);
  }

  wispHit() {
    this.tone(320, 0.3, 'sawtooth', 0.08, 140);
  }

  questDone() {
    [659, 784, 988].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.13, null, i * 0.09));
  }

  festival() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      this.tone(f, 0.6, 'triangle', 0.15, null, i * 0.16));
  }

  bird() {
    const base = 2200 + Math.random() * 900;
    this.tone(base, 0.09, 'sine', 0.035, base * 1.25);
    this.tone(base * 1.1, 0.08, 'sine', 0.03, base * 0.9, 0.12);
  }

  cricket() {
    for (let i = 0; i < 4; i++) this.tone(4200, 0.03, 'sine', 0.018, null, i * 0.07);
  }

  updateAmbient(dt, isNight) {
    if (!this.ctx) return;
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = 2.5 + Math.random() * 4;
    if (isNight) this.cricket(); else this.bird();
  }
}
