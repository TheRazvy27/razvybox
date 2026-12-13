/**
 * Shared Seedable PRNG (Mulberry32) with FNV-1a string seed hashing.
 */

export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 0x9e3779b9;
  }
  const str = String(seed ?? Date.now());
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export function nextRandom(state) {
  let t = (state + 0x6d2b79f5) >>> 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function shuffleArray(array, rngState) {
  const result = array.slice();
  let state = rngState >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    const step = nextRandom(state);
    state = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return { result, rngState: state };
}

export function createRNG(seed) {
  let state = typeof seed === 'number' && Number.isFinite(seed) ? (seed >>> 0) || 0x9e3779b9 : hashSeed(seed);
  return {
    getState() {
      return state;
    },
    next() {
      const step = nextRandom(state);
      state = step.nextState;
      return step.value;
    },
    int(min, max) {
      return min + Math.floor(this.next() * (max - min + 1));
    },
    shuffle(arr) {
      const res = shuffleArray(arr, state);
      state = res.rngState;
      for (let i = 0; i < arr.length; i++) arr[i] = res.result[i];
      return arr;
    },
  };
}
