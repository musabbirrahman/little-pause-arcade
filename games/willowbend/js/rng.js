// Deterministic PRNG (xmur3 + Mulberry32) and seed helpers for Willowbend

function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export class SeededRNG {
  constructor(seed = 'WILLOWBEND', stateValue = null) {
    this.seed = String(seed);
    if (typeof stateValue === 'number') {
      this._s = stateValue >>> 0;
    } else {
      const seedFn = xmur3(this.seed);
      this._s = seedFn() >>> 0;
    }
  }

  next() {
    let t = (this._s = (this._s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min, max) {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  float(min, max) {
    return this.next() * (max - min) + min;
  }

  pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  weightedPick(items) {
    let total = 0;
    for (const item of items) total += item.weight;
    if (total <= 0) return items[0]?.value;
    let roll = this.next() * total;
    for (const item of items) {
      roll -= item.weight;
      if (roll <= 0) return item.value;
    }
    return items[items.length - 1]?.value;
  }

  shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  getState() {
    return { seed: this.seed, s: this._s };
  }

  static fromState(saved) {
    if (!saved) return new SeededRNG('WILLOWBEND');
    return new SeededRNG(saved.seed ?? 'WILLOWBEND', saved.s);
  }
}

export function getTodayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeDailySeed(dateKey = getTodayDateKey()) {
  return `WB-${dateKey}`;
}

const SEED_ADJ = ['MOSS', 'FERN', 'MIST', 'LARK', 'REED', 'PLUM', 'WREN', 'PINE', 'SAGE', 'GLEN'];
const SEED_NOUN = ['MILL', 'BROOK', 'BEND', 'COVE', 'VALE', 'WEIR', 'FORD', 'NOOK', 'DELL', 'LANE'];

export function makeRandomSeed() {
  const a = SEED_ADJ[Math.floor(Math.random() * SEED_ADJ.length)];
  const b = SEED_NOUN[Math.floor(Math.random() * SEED_NOUN.length)];
  const n = Math.floor(10 + Math.random() * 90);
  return `${a}-${b}-${n}`;
}
