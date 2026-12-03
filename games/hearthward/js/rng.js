// Deterministic Mulberry32 PRNG + FNV-1a string hashing + serializable state

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export class SeededRNG {
  constructor(seedInput = 'hearthward') {
    this.seedLabel = String(seedInput);
    this.state = typeof seedInput === 'number' ? (seedInput >>> 0) || 1 : hashString(seedInput);
  }

  static fromState(saved) {
    const rng = new SeededRNG(saved?.seedLabel ?? 'hearthward');
    rng.state = (saved?.state >>> 0) || 1;
    return rng;
  }

  getState() {
    return { seedLabel: this.seedLabel, state: this.state >>> 0 };
  }

  clone() {
    return SeededRNG.fromState(this.getState());
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min, max) {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi <= lo) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  chance(p) {
    return this.next() < p;
  }

  pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  sample(arr, count) {
    return this.shuffle(arr).slice(0, Math.min(count, arr.length));
  }
}

export function getTodayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeDailySeed(dateKey = getTodayDateKey()) {
  return `DAILY-${dateKey}`;
}

export function makeRandomSeed() {
  const words = ['EMBER', 'GALE', 'ROOT', 'HEARTH', 'MOSS', 'LANTERN', 'CEDAR', 'FROST', 'BROOK', 'ACORN'];
  const w1 = words[Math.floor(Math.random() * words.length)];
  const w2 = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${w1}-${w2}-${num}`;
}
