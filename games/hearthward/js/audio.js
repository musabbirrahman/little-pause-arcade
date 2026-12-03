// Procedural Web Audio API synthesizer for tactile SFX & optional cozy Valley Ambience

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxEnabled = true;
    this.ambienceEnabled = false;
    this._ambience = null;
    this._chimeTimer = 0;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.sfxEnabled = !this.muted;
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = Boolean(enabled);
    this.muted = !this.sfxEnabled;
  }

  setAmbience(enabled) {
    this.ambienceEnabled = Boolean(enabled);
    if (this.ambienceEnabled) {
      this._startAmbience();
    } else {
      this._stopAmbience();
    }
  }

  _rawCtx() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  ensureCtx() {
    if (this.muted || !this.sfxEnabled) return null;
    return this._rawCtx();
  }

  _startAmbience() {
    if (this._ambience) return;
    const ctx = this._rawCtx();
    if (!ctx) return;

    // Soft filtered pink-brown breeze loop + gentle pentatonic wind-chimes
    const sampleRate = ctx.sampleRate;
    const len = sampleRate * 4;
    const buf = ctx.createBuffer(1, len, sampleRate);
    const ch = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      brown = (brown + 0.02 * w) / 1.02;
      ch[i] = brown * 1.6;
    }
    const blend = Math.floor(sampleRate * 0.25);
    for (let i = 0; i < blend; i++) {
      const j = len - blend + i;
      const t = i / blend;
      ch[j] = ch[j] * (1 - t) + ch[i] * t;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(0.032, ctx.currentTime, 0.8);

    src.connect(low);
    low.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this._ambience = { src, gain };
    this._chimeTimer = setInterval(() => this._playSoftChime(), 4200);
  }

  _stopAmbience() {
    if (this._chimeTimer) {
      clearInterval(this._chimeTimer);
      this._chimeTimer = 0;
    }
    if (!this._ambience) return;
    const old = this._ambience;
    this._ambience = null;
    try {
      if (this.ctx) {
        old.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.3);
      }
      setTimeout(() => {
        try {
          old.src.stop();
        } catch {}
      }, 600);
    } catch {}
  }

  _playSoftChime() {
    if (!this.ambienceEnabled || !this.ctx) return;
    const notes = [392, 440, 523.25, 587.33, 659.25];
    const f = notes[Math.floor(Math.random() * notes.length)];
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.016, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 1.7);
  }

  tone(freq, dur = 0.12, type = 'triangle', gainPeak = 0.08, endFreq = null, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur = 0.14, filterFreq = 800, gainPeak = 0.06, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(gainPeak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }

  uiClick() {
    this.tone(520, 0.06, 'sine', 0.045, 640);
  }

  cardHover() {
    this.tone(420, 0.04, 'triangle', 0.022, 480);
  }

  cardPlay() {
    this.tone(330, 0.09, 'triangle', 0.07, 495);
    this.tone(660, 0.11, 'sine', 0.05, 880, 0.04);
  }

  step() {
    this.noise(0.07, 420, 0.05);
    this.tone(180, 0.07, 'sine', 0.04, 140);
  }

  slash() {
    this.noise(0.12, 1600, 0.07);
    this.tone(460, 0.1, 'sawtooth', 0.04, 150);
  }

  push() {
    this.noise(0.18, 900, 0.065);
    this.tone(240, 0.16, 'sine', 0.05, 440);
  }

  collision() {
    this.tone(135, 0.16, 'square', 0.09, 55);
    this.noise(0.11, 320, 0.08);
  }

  drown() {
    this.noise(0.26, 650, 0.08);
    this.tone(380, 0.22, 'sine', 0.06, 130, 0.03);
  }

  fire() {
    this.noise(0.22, 1300, 0.07);
    this.tone(260, 0.18, 'sawtooth', 0.04, 410);
  }

  shield() {
    this.tone(392, 0.14, 'triangle', 0.06, 523);
    this.tone(523, 0.18, 'sine', 0.05, 659, 0.05);
  }

  flowNote(tier = 1) {
    const scale = [392, 440, 523.25, 587.33, 659.25, 783.99];
    const base = scale[Math.min(scale.length - 1, tier)];
    this.tone(base, 0.22, 'sine', 0.065);
    this.tone(base * 1.25, 0.26, 'triangle', 0.045, null, 0.06);
  }

  hearthHit() {
    this.tone(190, 0.25, 'sawtooth', 0.08, 95);
    this.tone(140, 0.28, 'triangle', 0.07, 70, 0.05);
  }

  bossHorn() {
    this.tone(110, 0.45, 'sawtooth', 0.07, 105);
    this.tone(165, 0.45, 'triangle', 0.06, 158, 0.04);
  }

  victory() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.07, null, i * 0.09));
  }

  defeat() {
    const notes = [329.63, 293.66, 246.94, 196];
    notes.forEach((n, i) => this.tone(n, 0.3, 'sine', 0.07, null, i * 0.12));
  }

  achievement() {
    this.tone(523.25, 0.16, 'sine', 0.06);
    this.tone(659.25, 0.18, 'sine', 0.06, null, 0.08);
    this.tone(783.99, 0.28, 'triangle', 0.07, null, 0.16);
  }
}

export const sound = new SoundEngine();
