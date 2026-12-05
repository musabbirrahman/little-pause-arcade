const MUTE_KEY = 'bh:muted:v1';

export function vibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported environments
  }
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTrack = null;
    this.musicStep = 0;
    this.musicTimer = 0;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    return this.ensureCtx();
  }

  ensureCtx() {
    if (this.muted) return null;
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

  setMuted(val) {
    this.muted = !!val;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  tone(freq, dur, type = 'triangle', vol = 0.08, endFreq = null, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  chopWood() {
    this.tone(190, 0.09, 'square', 0.06, 95);
  }

  mineStone() {
    this.tone(540, 0.07, 'triangle', 0.07, 290);
    this.tone(860, 0.05, 'sine', 0.04, 420, 0.02);
  }

  nodeBreak() {
    this.tone(240, 0.14, 'triangle', 0.08, 110);
    this.tone(420, 0.12, 'sine', 0.06, 560, 0.05);
  }

  placeBlock() {
    this.tone(220, 0.08, 'triangle', 0.09, 320);
    this.tone(360, 0.08, 'sine', 0.06, 440, 0.04);
  }

  demolish() {
    this.tone(260, 0.11, 'sawtooth', 0.05, 110);
  }

  axeSwing() {
    this.tone(310, 0.08, 'sine', 0.05, 130);
  }

  hitEnemy() {
    this.tone(155, 0.1, 'sawtooth', 0.08, 70);
  }

  towerShoot() {
    this.tone(620, 0.09, 'triangle', 0.045, 320);
  }

  goblinHitBuilding() {
    this.tone(110, 0.09, 'square', 0.045, 65);
  }

  lootPickup() {
    this.tone(660, 0.09, 'sine', 0.07, 880);
    this.tone(880, 0.12, 'sine', 0.06, 1180, 0.05);
  }

  upgrade() {
    this.tone(440, 0.1, 'triangle', 0.07, 554);
    this.tone(554, 0.1, 'triangle', 0.07, 659, 0.08);
    this.tone(659, 0.18, 'triangle', 0.08, 880, 0.16);
  }

  nightHorn() {
    this.tone(146, 0.35, 'sawtooth', 0.06, 110);
    this.tone(110, 0.45, 'triangle', 0.07, 92, 0.2);
  }

  dawnChime() {
    this.tone(523, 0.14, 'sine', 0.07, 523);
    this.tone(659, 0.14, 'sine', 0.07, 659, 0.11);
    this.tone(784, 0.25, 'sine', 0.08, 784, 0.22);
  }

  gameOver() {
    this.tone(240, 0.24, 'sawtooth', 0.07, 170);
    this.tone(170, 0.35, 'sawtooth', 0.07, 98, 0.22);
  }

  mortarBoom() {
    this.tone(110, 0.28, 'sawtooth', 0.1, 45);
    this.tone(72, 0.3, 'triangle', 0.09, 36, 0.02);
  }

  frostPulse() {
    this.tone(920, 0.14, 'sine', 0.05, 1340);
    this.tone(1280, 0.12, 'triangle', 0.035, 760, 0.04);
  }

  trapSnap() {
    this.tone(420, 0.08, 'square', 0.08, 160);
    this.tone(240, 0.1, 'sawtooth', 0.06, 90, 0.02);
  }

  allyAttack() {
    this.tone(480, 0.06, 'triangle', 0.035, 290);
  }

  mineIron() {
    this.tone(720, 0.08, 'triangle', 0.07, 1080);
    this.tone(1140, 0.09, 'sine', 0.05, 880, 0.02);
  }

  dashWhoosh() {
    this.tone(240, 0.14, 'sine', 0.07, 560);
  }

  bowShoot() {
    this.tone(540, 0.09, 'triangle', 0.06, 210);
  }

  spinCleave() {
    this.tone(260, 0.18, 'sawtooth', 0.08, 120);
    this.tone(420, 0.16, 'triangle', 0.06, 620, 0.03);
  }

  chestOpen() {
    this.tone(523, 0.1, 'sine', 0.07, 659);
    this.tone(659, 0.1, 'sine', 0.07, 784, 0.08);
    this.tone(784, 0.22, 'sine', 0.08, 1046, 0.16);
  }

  bossWindup() {
    this.tone(130, 0.28, 'sawtooth', 0.055, 82);
  }

  bossSlam() {
    this.tone(95, 0.36, 'sawtooth', 0.11, 36);
    this.tone(62, 0.4, 'triangle', 0.1, 28, 0.03);
  }

  bossWarcry() {
    this.tone(185, 0.25, 'sawtooth', 0.08, 240);
    this.tone(146, 0.38, 'sawtooth', 0.08, 110, 0.14);
  }

  rallyHorn() {
    this.tone(392, 0.11, 'triangle', 0.07, 523);
    this.tone(523, 0.16, 'triangle', 0.07, 659, 0.09);
  }

  updateMusic(state, dt) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    let track = null;
    if (state.mode === 'RAID') track = 'raid';
    else if (state.mode === 'VILLAGE' && state.phase === 'NIGHT') track = 'night';
    else if (state.mode === 'VILLAGE' && (state.phase === 'DAY' || state.phase === 'FOUNDING')) track = 'day';

    if (!track) {
      this.musicTrack = null;
      return;
    }

    if (track !== this.musicTrack) {
      this.musicTrack = track;
      this.musicStep = 0;
      this.musicTimer = 0.25;
    }

    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;

    const step = this.musicStep;
    if (track === 'day') {
      this.musicTimer = 0.62;
      const notes = [261.6, 329.6, 392.0, 0, 440.0, 392.0, 329.6, 293.7, 261.6, 0, 329.6, 392.0, 523.3, 440.0, 392.0, 0];
      const f = notes[step % notes.length];
      if (f > 0) this.tone(f, 0.28, 'sine', 0.022);
      if (step % 4 === 0) {
        const bass = [130.8, 146.8, 164.8, 130.8][(step / 4) % 4];
        this.tone(bass, 0.45, 'triangle', 0.018);
      }
    } else if (track === 'night') {
      this.musicTimer = 0.34;
      const notes = [110, 0, 130.8, 110, 164.8, 0, 146.8, 130.8];
      const f = notes[step % notes.length];
      if (f > 0) this.tone(f, 0.2, 'triangle', 0.026);
      if (step % 4 === 0) this.tone(72, 0.12, 'sine', 0.03, 44);
    } else {
      this.musicTimer = 0.26;
      const notes = [146.8, 174.6, 196.0, 220.0, 261.6, 220.0, 196.0, 174.6];
      const f = notes[step % notes.length];
      if (f > 0) this.tone(f, 0.18, 'triangle', 0.025);
      if (step % 2 === 0) this.tone(86, 0.09, 'sine', 0.028, 48);
    }
    this.musicStep = (step + 1) % 16;
  }
}

export const audio = new SoundEngine();
