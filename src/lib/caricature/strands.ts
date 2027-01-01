import type { Rgb } from '../../types';
import type { Brush } from './brush';
import { brightness, mix } from './color';
import { evenly, lerp, type Pt, type Shape } from './geometry';
import { between, createWander } from './random';

export interface HairTones {
  base: Rgb;
  dark: Rgb;
  deep: Rgb;
  light: Rgb;
  sheen: Rgb;
}

export function hairTones(color: Rgb): HairTones {
  const level = brightness(color);
  const colourful = Math.min(1, (2.2 * (Math.max(...color) - Math.min(...color))) / Math.max(1, ...color));
  // Grey hair shines white and fair hair darkens towards amber instead of olive.
  const warm = mix([255, 255, 255], [255, 206, 160], colourful);
  const fair = colourful * Math.max(0, Math.min(1, (level - 0.35) * 3));
  const shaded = (k: number): Rgb => [color[0] * k ** (1 - 0.45 * fair), color[1] * k, color[2] * k ** (1 + 0.5 * fair)];
  return {
    base: color,
    dark: shaded(level < 0.2 ? 0.5 : level > 0.6 ? 0.78 : 0.68),
    deep: shaded(level < 0.2 ? 0.3 : level > 0.6 ? 0.62 : 0.46),
    light: mix(color, warm, level < 0.2 ? 0.2 : 0.26),
    sheen: mix(color, warm, level < 0.2 ? 0.36 : 0.46),
  };
}

/** A sheet of hair between two edges that both run from root to tip. Every hair is a blend of the two edges. */
export interface Panel {
  a: Pt[];
  b: Pt[];
}

export interface Wave {
  height: number;
  /** Waves from root to tip. */
  count: number;
  phase: number;
}

const POINTS = 91;

function resampled(edge: Shape, points = POINTS): Pt[] {
  const fine = evenly(edge, 1.5);
  return Array.from({ length: points }, (_, i) => fine[Math.round((i / (points - 1)) * (fine.length - 1))] ?? [0, 0]);
}

export function panel(a: Shape, b: Shape, wave?: Wave): Panel {
  const [ea, eb] = [resampled(a), resampled(b)];
  return wave ? { a: waved(ea, wave, 0), b: waved(eb, wave, 0.35) } : { a: ea, b: eb };
}

function waved(edge: Pt[], { height, count, phase }: Wave, lag: number): Pt[] {
  return edge.map((p, i): Pt => {
    const t = i / (edge.length - 1);
    const [q, r] = [edge[Math.max(0, i - 1)] ?? p, edge[Math.min(edge.length - 1, i + 1)] ?? p];
    const d = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
    const swing = Math.sin((t * count + phase + lag) * Math.PI * 2) * height * Math.min(1, t * 2.2);
    return [p[0] - ((r[1] - q[1]) / d) * swing, p[1] + ((r[0] - q[0]) / d) * swing];
  });
}

export const outlineOf = ({ a, b }: Panel): Pt[] => [...a, ...[...b].reverse()];

/** A line inside the panel: `s` is the place between the two edges, `from` and `to` the part of the length it covers. */
export function lineIn({ a, b }: Panel, s: number, from: number, to: number, drift = 0): Pt[] {
  const last = a.length - 1;
  // Hairs bend gently, so every fourth point of the edges is enough.
  const start = Math.floor(from * last);
  const end = Math.max(start + 8, Math.min(last, Math.ceil(to * last)));
  const out: Pt[] = [];
  for (let i = start; i < end + 4; i += 4) {
    const at = Math.min(i, end);
    const [p, q] = [a[at] ?? [0, 0], b[at] ?? [0, 0]];
    const k = s + drift * ((at - start) / last);
    out.push([lerp(p[0], q[0], k), lerp(p[1], q[1], k)]);
    if (at === end) break;
  }
  return out;
}

export interface CombStyle {
  tones: HairTones;
  /** How many hairs per tone. */
  count: number;
  /** Where along the hair the light falls, 0 = root, 1 = tip; null for no sheen. */
  shine: number | null;
  /** Hairs that leave the edges: at the `a` side, at the `b` side. */
  stray?: readonly [a: number, b: number];
  width?: number;
}

/** Paints a panel: flat colour first, then dark, light and shining hairs that follow its flow. */
export function comb(brush: Brush, sheet: Panel, { tones, count: full, shine, stray = [0, 0], width = 1 }: CombStyle): void {
  const { rng } = brush;
  const count = Math.ceil(full * brush.detail);
  brush.fill(outlineOf(sheet), tones.base);
  const wander = createWander(rng);
  const pick = (n: number, make: (i: number) => Pt[]): Pt[][] => Array.from({ length: n }, (_, i) => make(i));
  const loose = (): Pt[] => {
    const from = rng() * 0.55;
    return lineIn(sheet, between(rng, 0.01, 0.99), from, from + between(rng, 0.3, 0.75), between(rng, -0.05, 0.05));
  };
  brush.lines(pick(count, loose), 1.8 * width, { color: tones.dark, alpha: 0.42 });
  brush.lines(pick(count, loose), 1 * width, { color: tones.deep, alpha: 0.42 });
  brush.lines(pick(count, loose), 1.2 * width, { color: tones.light, alpha: 0.38 });
  if (shine !== null) {
    const glint = (spread: number) => (): Pt[] => {
      const s = between(rng, 0.03, 0.97);
      const middle = shine + wander(s * 9) * 0.07;
      const half = spread * between(rng, 0.5, 1.1);
      return lineIn(sheet, s, Math.max(0, middle - half), Math.min(1, middle + half), 0);
    };
    brush.lines(pick(count, glint(0.17)), 1.6 * width, { color: tones.light, alpha: 0.5, taper: [0, 1, 0] });
    brush.lines(pick(Math.round(count * 0.7), glint(0.1)), 1 * width, { color: tones.sheen, alpha: 0.46, taper: [0, 1, 0] });
  }
  const [atA, atB] = stray;
  const flyaway = (side: number) => (): Pt[] => {
    const from = rng() * 0.6;
    const s = side < 0 ? 0.01 : 0.99;
    return lineIn(sheet, s, from, from + between(rng, 0.2, 0.5), side * between(rng, 0.02, 0.09));
  };
  if (atA) brush.lines(pick(atA, flyaway(-1)), 0.8 * width, { color: tones.dark, alpha: 0.62, taper: [0, 1, 0] });
  if (atB) brush.lines(pick(atB, flyaway(1)), 0.8 * width, { color: tones.dark, alpha: 0.62, taper: [0, 1, 0] });
}

/** Feathery ends: single hairs that run past the cut edge. */
export function feather(brush: Brush, sheet: Panel, tones: HairTones, count: number, reach: number): void {
  const { rng } = brush;
  const tips = Array.from({ length: count }, (): Pt[] => {
    const s = between(rng, 0, 1);
    const path = lineIn(sheet, s, between(rng, 0.5, 0.86), 1, 0);
    const [p, q] = [path[path.length - 2] ?? [0, 0], path[path.length - 1] ?? [0, 0]];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const far = reach * between(rng, 0.1, 1) ** 1.4;
    const [ux, uy] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
    return [...path, [q[0] + ux * far * 0.5, q[1] + uy * far * 0.5], [q[0] + ux * far + between(rng, -1.5, 1.5), q[1] + uy * far]];
  });
  // Broad pointed locks make the ragged edge, thin hairs soften it.
  brush.lines(tips.slice(0, count / 4), Math.min(11, reach * 1.2), { color: tones.base, taper: [0, 1, 0] });
  brush.lines(tips.slice(count / 4, count / 2), Math.min(4, reach * 0.6), { color: tones.base, taper: [0, 1, 0] });
  brush.lines(tips.slice(count / 2), 1.5, { color: tones.dark, alpha: 0.6, taper: [0, 1, 0] });
}
