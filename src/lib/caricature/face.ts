import type { Expression, Look } from '../../types';
import { mix } from './color';
import type { Brush } from './brush';
import { drawEye, EYE } from './eyes';
import { drawMouth, MOUTH } from './mouth';
import { curve, ellipse, halfThrough, symmetric, through, type Pt } from './geometry';
import { between } from './random';
import { skinTones } from './skin';

/** Wide, soft and chubby: the widest point is at the cheeks and the chin is nearly flat. */
const FACE: Pt[] = symmetric(
  halfThrough([[0, -104], [40, -98], [72, -76], [90, -44], [98, -10], [100, 20], [97.5, 40], [90, 57], [74, 71.5], [52, 80.5], [26, 85.4], [0, 86.6]]),
);

/** Without hair the skull itself is the outline, so it is rounder on top. */
const BARE: Pt[] = symmetric(
  halfThrough([[0, -107], [44, -101], [78, -80], [96, -47], [101, -12], [101, 18], [97.5, 40], [90, 57], [74, 71.5], [52, 80.5], [26, 85.4], [0, 86.6]]),
);

export const headShape = ({ cover, hair }: Look): Pt[] => (cover === 'hair' && hair.length === 'bald' ? BARE : FACE);

/** Long hair and hijab wear lashes, short hair has the plain eyes of the boy in the reference. */
const wearsLashes = (look: Look): boolean =>
  look.cover === 'hijab' || look.hair.length === 'medium' || look.hair.length === 'long';

/** Features slide with the turn of the head; the far side slides less because the face curves away. */
export const slide = (x: number, yaw: number): number => x + yaw * 11 * (1 - (x * yaw > 0 ? 0.35 : 0) * Math.abs(x / 100));

export function drawEars(brush: Brush, look: Look, yaw: number): void {
  const tones = skinTones(look.skin);
  for (const side of [-1, 1] as const) {
    const tuck = yaw * 7;
    brush.placed(side * (look.cover === 'hair' && (look.hair.length === 'long' || look.hair.length === 'medium') ? 110 : 107) - tuck, 27, side * 0.08, side < 0, () => {
      const ear = through([[-12, -17], [0, -20], [12, -16.5], [18.6, -5], [16.6, 8], [8, 17.6], [-3, 20.6], [-14, 14], [-16, -2]], true);
      brush.fill(ear, tones.base);
      brush.inside(ear, () => {
        brush.glow(4, 0, 15, 17, tones.blush, 0.5);
        brush.soft(curve([-16, -20], [-4, -10, -6, 12, -12, 20], [-24, 0]), tones.shade, 0.7, 5);
      });
      brush.line(curve([-3, -7.4], [3, -11, 10, -8, 9.4, -1.4]), 1.1, { color: tones.crease, alpha: 0.6 });
      brush.line(curve([-1, 0.6], [3.4, -3.2, 6, -0.4, 5, 3.4]), 1, { color: tones.crease, alpha: 0.5 });
      brush.outline(ear, 1.25, tones.ink, 0.85);
    });
  }
}

/** The bare head with its blush, ready to receive the shadow of hair or hat. */
export function drawSkin(brush: Brush, look: Look, yaw: number): void {
  const tones = skinTones(look.skin);
  const { rng } = brush;
  const shape = headShape(look);
  brush.fill(shape, tones.base);
  brush.inside(shape, () => {
    if (shape === BARE) brush.glow(-34, -78, 40, 20, tones.light, 0.75, -0.42);
    brush.glow(slide(0, yaw), -26, 74, 62, tones.light, 0.6);
    brush.glow(slide(0, yaw), 70, 46, 20, tones.light, 0.4);
    // Warm shade that hugs the jaw and gives the cheeks their roundness.
    for (const side of [-1, 1]) brush.glow(side * 104, 44, 34, 62, tones.shade, 0.6);
    brush.glow(0, 97, 84, 16, tones.shade, 0.7);

    for (const side of [-1, 1]) {
      const x = slide(side * 62, yaw);
      brush.glow(x, 53, 42, 28, tones.blush, 0.72, side * -0.16);
      brush.glow(x + side * 3, 51, 26, 16, tones.blush, 0.42, side * -0.16);
    }
    brush.glow(slide(0, yaw), 31, 30, 19, tones.blush, 0.66);
    brush.glow(slide(0, yaw), 38, 66, 16, tones.blush, 0.2);
    freckles(brush, (x) => slide(x, yaw), tones);
  });
  brush.outline(shape, 1.35, tones.ink, 0.88);

  // Faces without lashes carry a few more freckles, like the boy in the reference.
  function freckles(b: Brush, place: (x: number) => number, skin: typeof tones): void {
    const spots: [number, number, number, number, number][] = [[-62, 54, 27, 12, 90], [62, 54, 27, 12, 90], [0, 31, 22, 9, 34]];
    for (const [cx, cy, rx, ry, count] of spots) {
      const dots: Pt[][][] = [[], [], []];
      for (let i = 0; i < count * (wearsLashes(look) ? 1 : 1.7); i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(-Math.log(1 - rng() * 0.92)) * 0.72;
        const size = between(rng, 0.2, 0.46);
        dots[i % 3]?.push(ellipse(place(cx + Math.cos(a) * r * rx), cy + Math.sin(a) * r * ry, size, size));
      }
      dots.forEach((group, i) => b.fillAll(group, skin.freckle, 0.18 + i * 0.12));
    }
  }
}

export function drawFeatures(brush: Brush, look: Look, expression: Expression, yaw: number): void {
  const tones = skinTones(look.skin);
  const lashes = wearsLashes(look);
  for (const side of [-1, 1] as const) {
    const closed = side < 0 ? expression.leftEyeClosed : expression.rightEyeClosed;
    brush.placed(slide(side * EYE.x, yaw), EYE.y, 0, side < 0, () => {
      brow(brush, look, expression);
      const squash = 1 - Math.max(0, yaw * side) * 0.07;
      brush.ctx.scale(squash, 1);
      if (!closed) brush.ctx.rotate(-0.075);
      drawEye(brush, tones, { lashes, closed, lightSide: side });
    });
  }

  nose(brush, slide(0, yaw * 1.25), tones);
  brush.placed(slide(MOUTH.x, yaw * 1.15), MOUTH.y, 0, false, () => drawMouth(brush, tones, expression));
  function brow(b: Brush, person: Look, { browsUp, mouth }: Expression): void {
    const lift = browsUp ? -10 : 0;
    const arch = browsUp ? 3.6 : 1.6;
    // Sulking lifts the inner ends of the brows, which says it even where the lips are tiny.
    const sulks = mouth === 'pout';
    const hairs = sulks
      ? curve([-23, -46 + lift], [-15, -46.5 + lift, -3, -42 + lift, 8, -35 + lift])
      : curve([-20.5, -36.6 + lift], [-10, -41 - arch + lift, 0, -42.6 - arch + lift, 8.5, -40.4 + lift]);
    b.line(hairs, sulks ? 1.9 : 1.35, { color: mix(person.hair.color, tones.crease, 0.45), alpha: 0.62, taper: [0.5, 1, 0.1], wobble: 0.2 });
  }
}

/** Barely there: a tiny arch on the airbrushed patch. */
function nose(brush: Brush, x: number, tones: ReturnType<typeof skinTones>): void {
  brush.line(through([[x - 2.6, 33.2], [x - 2.2, 30.4], [x, 29], [x + 2.3, 30.3], [x + 2.8, 33]]), 1.15, { color: tones.crease, alpha: 0.85, taper: [0.25, 1, 0.3] });
}
