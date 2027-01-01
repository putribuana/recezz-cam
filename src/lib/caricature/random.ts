/** Repeatable randomness: the same person always gets the same hair, folds and freckles. */

export type Rng = () => number;

export function hashText(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (rng: Rng, low: number, high: number): number => low + (high - low) * rng();

/** Smooth one-dimensional noise from -1 to 1, used to make a line wander like a hand does. */
export function createWander(rng: Rng): (x: number) => number {
  const knots = Array.from({ length: 64 }, () => rng() * 2 - 1);
  return (x) => {
    const cell = Math.floor(x);
    const f = x - cell;
    const eased = f * f * (3 - 2 * f);
    const a = knots[cell & 63] ?? 0;
    const b = knots[(cell + 1) & 63] ?? 0;
    return a + (b - a) * eased;
  };
}
