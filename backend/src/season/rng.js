// Small seeded PRNG (mulberry32) whose state is a single 32-bit integer, so it can be stored in JSON
// together with the match and resumed exactly where it stopped.
export function createRng(seed, state) {
  let s = state != null ? state >>> 0 : (Number(seed) * 2654435761) >>> 0;
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state() { return s; },
  };
}
