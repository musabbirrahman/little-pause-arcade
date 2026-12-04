// Procedural Web Audio API synthesizer for Willowbend: acoustic kalimba/marimba, river chimes, steam whistle & valley breeze

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.ambienceEnabled = false;
    this._ambience = null;
    this._birdTimer = 0;
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = Boolean(enabled);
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
    if (!this.sfxEnabled) return null;
    return this._rawCtx();
  }

  _tone(freq, startOffset, duration, { type = 'sine', gain = 0.08, endFreq = null } = {}) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  rotate() {
    this._tone(420, 0, 0.06, { type: 'triangle', gain: 0.045, endFreq: 310 });
  }

  uiClick() {
    this._tone(520, 0, 0.055, { type: 'sine', gain: 0.035, endFreq: 610 });
  }

  satchelSwap() {
    this._tone(330, 0, 0.09, { type: 'triangle', gain: 0.05, endFreq: 495 });
    this._tone(495, 0.04, 0.11, { type: 'sine', gain: 0.04 });
  }

  undo() {
    this._tone(440, 0, 0.09, { type: 'sine', gain: 0.045 });
    this._tone(329.63, 0.055, 0.13, { type: 'sine', gain: 0.04 });
  }

  blocked() {
    this._tone(185, 0, 0.1, { type: 'triangle', gain: 0.05, endFreq: 140 });
  }

  tilePlace(streak = 0, isPerfect = false, grandCount = 0) {
    // Warm wooden clack
    this._tone(165, 0, 0.085, { type: 'triangle', gain: 0.075, endFreq: 105 });
    // Rising kalimba note
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, streak));
    const root = PENTATONIC_HZ[idx];
    this._tone(root, 0.01, 0.24, { type: 'sine', gain: 0.065 });

    if (isPerfect) {
      const fifth = PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, idx + 2)];
      this._tone(fifth, 0.055, 0.3, { type: 'sine', gain: 0.06 });
    }
    if (grandCount > 0) {
      const oct = root * 2;
      this._tone(oct, 0.1, 0.42, { type: 'triangle', gain: 0.055 });
    }
  }

  riverSplash() {
    this._tone(680, 0.04, 0.14, { type: 'sine', gain: 0.03, endFreq: 980 });
    this._tone(880, 0.09, 0.18, { type: 'sine', gain: 0.025, endFreq: 1180 });
  }

  trainWhistle() {
    // Cozy mellow dual-tone steam whistle
    this._tone(466.16, 0.08, 0.22, { type: 'triangle', gain: 0.032 });
    this._tone(587.33, 0.08, 0.22, { type: 'sine', gain: 0.028 });
    this._tone(466.16, 0.34, 0.32, { type: 'triangle', gain: 0.03 });
    this._tone(587.33, 0.34, 0.32, { type: 'sine', gain: 0.026 });
  }

  questComplete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
      this._tone(hz, i * 0.065, 0.34, { type: 'sine', gain: 0.055 });
    });
  }

  regionClosed() {
    [392.0, 493.88, 587.33, 783.99].forEach((hz, i) => {
      this._tone(hz, i * 0.045, 0.45, { type: 'triangle', gain: 0.04 });
    });
  }

  keepsakePick() {
    [440, 554.37, 659.25, 880].forEach((hz, i) => {
      this._tone(hz, i * 0.06, 0.38, { type: 'sine', gain: 0.055 });
    });
  }

  achievement() {
    [587.33, 739.99, 880, 1174.66].forEach((hz, i) => {
      this._tone(hz, i * 0.07, 0.35, { type: 'sine', gain: 0.05 });
    });
  }

  _startAmbience() {
    if (this._ambience) return;
    const ctx = this._rawCtx();
    if (!ctx) return;

    const sr = ctx.sampleRate;
    const len = sr * 5;
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      brown = (brown + 0.018 * w) / 1.018;
      data[i] = brown * 1.45;
    }
    const blend = Math.floor(sr * 0.3);
    for (let i = 0; i < blend; i++) {
      const j = len - blend + i;
      const t = i / blend;
      data[j] = data[j] * (1 - t) + data[i] * t;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 390;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(0.028, ctx.currentTime, 0.9);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this._ambience = { src, gain };
    this._birdTimer = setInterval(() => this._playSoftBird(), 4800);
  }

  _stopAmbience() {
    if (this._birdTimer) {
      clearInterval(this._birdTimer);
      this._birdTimer = 0;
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
      }, 650);
    } catch {}
  }

  _playSoftBird() {
    if (!this.ambienceEnabled || !this.ctx) return;
    const base = 1350 + Math.random() * 550;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.17;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.linearRampToValueAtTime(base * 1.22, t + 0.09);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.003, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    }
  }
}

export const sound = new SoundEngine();
