import type { Expression, Rgb } from '../../types';
import type { Brush } from './brush';
import { curve, ellipse, through, type Pt } from './geometry';
import type { SkinTones } from './skin';

export const MOUTH = { x: 0.6, y: 62.5 } as const;

const INSIDE: Rgb = [112, 34, 40];
const TONGUE: Rgb = [236, 122, 128];
const LIPS: Rgb = [206, 70, 84];
/** Lips that are pushed forward come closer, and the joke has to show on a small head too. */
const PUCKER_SCALE = 1.9;
const TONGUE_SCALE = 1.4;

/** Every mouth stays tiny: the small deadpan pout is what makes the style. Drawn around 0,0. */
export function drawMouth(brush: Brush, tones: SkinTones, { mouth, mouthOpen }: Expression): void {
  const line = (path: Pt[], width = 1.35): void => brush.line(path, width, { color: tones.ink, alpha: 0.95, taper: [0.35, 1, 0.3] });
  brush.glow(0, 1, 13, 8, tones.blush, 0.18);

  const lips = (shape: Pt[], red: number): void => {
    brush.fill(shape, tones.blush);
    brush.fill(shape, LIPS, red);
    brush.outline(shape, 0.8, tones.ink, 0.55);
  };

  if (mouth === 'neutral') {
    line(through([[-5, 1.6], [-2.8, 0.1], [0, -0.5], [2.8, 0], [5.2, 1.7]]));
    return;
  }
  if (mouth === 'smile') {
    line(through([[-6, -1.1], [-3.2, 0.7], [0, 1.2], [3.2, 0.6], [6, -1.4]]));
    return;
  }
  if (mouth === 'pout') {
    // Two closed lips under one hanging line: a lower lip alone looks like a tongue in an open mouth.
    lips(curve([-9.4, 3], [-6.6, -0.6, -4.6, -4.2, -2.6, -4.2], [-1.4, -4.2, -0.8, -3, 0, -3], [0.8, -3, 1.4, -4.2, 2.6, -4.2], [4.6, -4.2, 6.6, -0.6, 9.4, 3], [5, 0.4, -5, 0.4, -9.4, 3]), 0.4);
    lips(curve([-7.8, 2.2], [-4, 0.2, 4, 0.2, 7.8, 2.2], [8, 7.4, 4.4, 9.8, 0, 9.8], [-4.4, 9.8, -8, 7.4, -7.8, 2.2]), 0.26);
    brush.glow(0.6, 6, 3.6, 1.5, [255, 236, 232], 0.5);
    brush.line(through([[-11.6, 6.6], [-9, 3], [-5, 0.8], [-1.8, 0.7], [0, 1.4], [1.8, 0.7], [5, 0.8], [9.2, 2.9], [11.8, 6.4]]), 1.7, { color: tones.ink, alpha: 0.95, taper: [0.7, 1, 0.65] });
    brush.line(curve([-4.6, 14.4], [-1.6, 12.8, 1.6, 12.8, 4.6, 14.4]), 1.1, { color: tones.crease, alpha: 0.7 });
    return;
  }
  if (mouth === 'pucker') {
    brush.ctx.scale(PUCKER_SCALE, PUCKER_SCALE);
    lips(curve([-4.2, 0.2], [-4.4, -3, -2.6, -4, -1.5, -4], [-0.8, -4, -0.4, -3.4, 0, -3.3], [0.4, -3.4, 0.8, -4, 1.5, -4], [2.6, -4, 4.4, -3, 4.2, 0.2], [4, 3.2, 2, 4.6, 0, 4.6], [-2, 4.6, -4, 3.2, -4.2, 0.2]), 0.34);
    brush.glow(0.3, 2.5, 1.6, 0.8, [255, 236, 232], 0.5);
    line(through([[-2.2, 0.3], [-1.1, 0], [0, 0.4], [1.1, 0], [2.2, 0.3]]), 0.9);
    return;
  }
  if (mouth === 'tongue') {
    brush.ctx.scale(TONGUE_SCALE, TONGUE_SCALE);
    const tongue = curve([-1.8, 0.8], [-2.4, 5, -1.6, 8.8, 1.8, 8.8], [5, 8.8, 5.6, 5, 4.9, 0.4]);
    brush.fill(tongue, TONGUE);
    brush.outline(tongue, 0.9, tones.ink, 0.75);
    brush.line([[1.6, 2.4], [1.8, 5.6]], 0.8, { color: [186, 70, 82], alpha: 0.7 });
    line(through([[-6.8, -1.1], [-3.6, 0.8], [0, 1.3], [3.8, 0.7], [7, -1.5]]));
    return;
  }
  const grin = mouth === 'grin';
  const half = grin ? 8 : 5.6 + mouthOpen * 1.2;
  const depth = grin ? 5.6 + mouthOpen * 3 : 5.5 + mouthOpen * 6;
  const top = grin ? 0.7 : -0.9;
  const cup = curve([-half, -1], [-half * 0.4, top, half * 0.4, top, half, -1], [half * 0.98, depth * 0.72, half * 0.5, depth, 0, depth], [-half * 0.5, depth, -half * 0.98, depth * 0.72, -half, -1]);
  brush.fill(cup, INSIDE);
  brush.inside(cup, () => {
    brush.fill(ellipse(0.4, depth + 0.6, half * 0.62, depth * 0.42), TONGUE);
    if (grin) brush.fill([[-half, -2], [half, -2], [half * 0.9, 2.5], [0, 3.1], [-half * 0.9, 2.5]], [255, 252, 246]);
  });
  brush.outline(cup, 1.2, tones.ink, 0.95);
}
