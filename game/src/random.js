// A seeded PRNG (mulberry32) and the small helpers the game draws from it. Every random choice
// in a run comes from one of these, seeded per run, so a staged screenshot scene or a replayed
// run always unfolds the same way.

/** A mulberry32 generator: call it for a float in [0, 1). */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max). */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** An integer in [min, max]. */
export function integer(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** One key of `weights` ({ kind: weight }), drawn by weight; null when every weight is 0. */
export function pickWeighted(random, weights) {
  let total = 0;
  for (const key of Object.keys(weights)) total += weights[key];
  if (total <= 0) return null;
  let roll = random() * total;
  for (const key of Object.keys(weights)) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return null;
}

/** Wrap an angle to (-PI, PI], so turning the short way round is a subtraction. */
export function wrapAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
