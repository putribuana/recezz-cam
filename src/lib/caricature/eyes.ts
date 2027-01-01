import type { Rgb } from '../../types';
import type { Brush } from './brush';
import { ellipse, lerp, thorn, through, type Pt } from './geometry';
import { between } from './random';
import type { SkinTones } from './skin';

export const EYE = { x: 55.5, y: 18 } as const;

const INK: Rgb = [22, 13, 14];
const IRIS: Rgb = [15, 11, 13];

/**
 * One eye is drawn around 0,0 with +x pointing to the ear; the other is its mirror.
 * The lid runs from the inner corner over the top to the outer corner.
 */
interface EyeShape {
  lid: Pt[];
  rim: Pt[];
  iris: { x: number; y: number; rx: number; ry: number };
}

const LASHED: EyeShape = {
  lid: through([[-30.6, 4], [-26.4, -6.4], [-18, -16.6], [-6.4, -23.8], [5, -25.8], [17, -22.4], [26.4, -14.6], [31.6, -4.6]]),
  rim: through([[31.6, -4.6], [30.8, 4.6], [25.8, 13.6], [17.4, 21], [7.5, 25.2], [-2.4, 25.8], [-13, 22.8], [-22, 16.4], [-28, 9], [-30.6, 4]]),
  iris: { x: -8, y: -4.2, rx: 22.4, ry: 22 },
};

/** Plain eyes have no corners: one smooth ring, cut into lid and rim. */
const RING: Pt[] = through([[-27.6, 1.5], [-24.4, -10.6], [-15, -20], [-2.6, -24.2], [9, -23], [19, -17.6], [26, -8.6], [28.2, 1.5], [25.8, 11], [19, 18.4], [9, 22.8], [-2, 23.6], [-13, 20.8], [-22.6, 13]], true);

const PLAIN: EyeShape = {
  lid: RING.slice(0, 71),
  rim: [...RING.slice(70), ...RING.slice(0, 1)],
  iris: { x: -7.6, y: -3.2, rx: 19.8, ry: 20.2 },
};

export interface EyeOptions {
  lashes: boolean;
  closed: boolean;
  /** Which way the picture's right is in this eye's mirrored space, so both highlights sit on the same side. */
  lightSide: 1 | -1;
}

export function drawEye(brush: Brush, tones: SkinTones, { lashes, closed, lightSide }: EyeOptions): void {
  if (closed) {
    drawClosedEye(brush, tones, lashes);
    return;
  }
  const { lid, rim, iris } = lashes ? LASHED : PLAIN;
  const outline = [...lid, ...rim];
  if (lashes) lowerLashes(brush, tones);
  brush.fill(outline, [255, 253, 250]);
  brush.inside(outline, () => {
    brush.glow(26, 16, 26, 18, tones.blush, 0.16);
    drawIris(brush, iris);
    brush.soft([...lid, [34, -44], [-34, -44]], tones.shade, 0.35, 3.2);
    brush.fill(ellipse(iris.x + 7.4 * lightSide, iris.y - 9.6, 1.7, 1.8), [255, 255, 255], 0.96);
  });
  brush.line(rim, 0.9, { color: tones.crease, alpha: 0.42, taper: [0.7, 1, 0.5], wobble: 0.15 });
  const heavy = lashes ? 4.6 : 3.4;
  brush.fill(lidBand(lid, heavy, lashes ? 0.94 : 0.62), INK);
  if (lashes) upperLashes(brush);
}

/** A thick crescent lying on the lid, thin at the nose and heavy towards the ear. It thins out again after `fade`. */
function lidBand(lid: Pt[], heavy: number, fade: number): Pt[] {
  const top = lid.map((p, i): Pt => {
    const t = i / (lid.length - 1);
    const [a, b] = [lid[Math.max(0, i - 1)] ?? p, lid[Math.min(lid.length - 1, i + 1)] ?? p];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const thick = lerp(0.2, heavy, Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5)) * (t > fade ? lerp(1, fade > 0.9 ? 0.55 : 0, ((t - fade) / (1 - fade)) ** 1.6) : 1);
    return [p[0] + ((b[1] - a[1]) / d) * thick * 0.7, p[1] - ((b[0] - a[0]) / d) * thick * 0.7];
  });
  const under = lid.map(([x, y]): Pt => [x * 0.985, y * 0.965]);
  return [...top, ...under.reverse()];
}

function drawIris(brush: Brush, { x, y, rx, ry }: EyeShape['iris']): void {
  const { rng } = brush;
  const disc = ellipse(x, y, rx, ry);
  brush.fill(disc, IRIS);
  brush.inside(disc, () => {
    // Crayon wax leaves pale crumbs, mostly along the lower edge.
    const crumbs: Pt[][][] = [[], [], []];
    for (let i = 0; i < 150; i++) {
      const low = rng() < 0.6;
      const a = low ? between(rng, 0.1, 3.04) : between(rng, 0, 6.28);
      const r = low ? between(rng, 0.58, 0.97) : Math.sqrt(rng()) * 0.9;
      const s = between(rng, 0.25, 0.85);
      crumbs[i % 3]?.push(ellipse(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, s, s * 0.7, a));
    }
    crumbs.forEach((group, i) => brush.fillAll(group, [122, 108, 108], 0.14 + i * 0.13));
  });
  brush.outline(disc, 0.9, IRIS, 0.9);
}

/** Lash roots on the outer half of the upper lid, each with its direction and length. */
const UPPER: readonly (readonly [x: number, y: number, angle: number, length: number])[] = [
  [9.4, -26, -1.34, 7],
  [16.4, -23.6, -0.98, 10.2],
  [22.4, -19.4, -0.7, 12.6],
  [27.4, -14.2, -0.42, 14],
  [30.6, -8.8, -0.14, 14.2],
  [31.4, -4.4, 0.14, 11.4],
];

function upperLashes(brush: Brush): void {
  for (const [x, y, angle, length] of UPPER) {
    const reach = length * between(brush.rng, 0.92, 1.1);
    const turn = angle + between(brush.rng, -0.07, 0.07);
    brush.fill(thorn(x, y, turn, reach, 1.8, 0.42), INK);
  }
}

function lowerLashes(brush: Brush, tones: SkinTones): void {
  const { rng } = brush;
  const roots: readonly (readonly [number, number, number, number, number])[] = [
    [31.6, 3.2, 0.1, 4.6, 0.32], [29, 9.6, 0.38, 5.2, 0.5], [24.4, 15.6, 0.7, 6, 0.95], [18.2, 21, 0.98, 6.2, 1],
    [10.8, 25, 1.24, 5.6, 0.9], [3, 26.8, 1.48, 4.6, 0.5], [-5.4, 26.6, 1.74, 4, 0.34], [-13.6, 23.8, 2.02, 3.4, 0.26],
  ];
  for (const [x, y, angle, length, strength] of roots) {
    const strong = strength > 0.8;
    const from = -1.2;
    const reach = length * between(rng, 0.9, 1.15);
    const hairline = thorn(x + Math.cos(angle) * from, y + Math.sin(angle) * from, angle + between(rng, -0.08, 0.08), reach - from, strong ? 0.95 : 0.55, -0.12);
    brush.fill(hairline, strong ? [48, 24, 26] : tones.crease, strong ? 0.92 : 0.45 + strength * 0.5);
  }
}

function drawClosedEye(brush: Brush, tones: SkinTones, lashes: boolean): void {
  const arc = through([[-26, 7.5], [-19, -1.4], [-8, -7.4], [4, -8], [16, -3.6], [25, 4.6], [28.6, 9.6]]);
  brush.glow(1, 6, 30, 16, tones.blush, 0.16);
  brush.line(arc, 4.3, { color: INK, taper: [0.3, 1, 0.55], wobble: 0.15 });
  if (!lashes) return;
  const roots: readonly (readonly [number, number, number, number])[] = [
    [12.6, -4.8, -0.92, 8.2], [19, -0.8, -0.62, 10], [24.4, 3.8, -0.32, 10.8], [28, 8.4, -0.02, 10],
  ];
  for (const [x, y, angle, length] of roots) brush.fill(thorn(x, y, angle, length, 1.45, 0.5), INK);
}
