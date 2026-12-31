// Small deterministic helpers: a seeded RNG so screenshot scenes and the
// AI's practice shots are reproducible, plus the usual numeric clamps.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx; const dy = ay - by;
  return dx * dx + dy * dy;
};
// Bell-ish noise in [-1, 1] from three uniform draws.
export function bell(rng) {
  return (rng() + rng() + rng()) / 1.5 - 1;
}
export function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
