import type { Rgb } from '../../types';
import type { Brush } from './brush';
import { clothTones } from './color';
import { curve, halfThrough, mirrored, symmetric, type Pt } from './geometry';
import { between } from './random';
import { lineIn, panel, type Panel } from './strands';

/** Right halves, from the top to under the chin. */
const OUTER: Pt[] = halfThrough([[0, -133], [44, -128], [86, -107], [116, -70], [130, -24], [131, 20], [122, 56], [101, 84], [70, 103], [35, 111.5], [0, 113]]);
const OPENING: Pt[] = halfThrough([[0, -80], [14, -78.4], [38, -70], [64, -51], [85, -24], [95.5, 8], [97.5, 34], [91.5, 55], [75, 70.5], [52, 80], [26, 85], [0, 86.4]]);

/** Neck wrap and tail that lie on the clothes. Drawn before the head. */
export function drawHijabDrape(brush: Brush, color: Rgb, tailSide: 1 | -1): void {
  const tones = clothTones(color);
  const shadow: Rgb = [70, 44, 40];
  const soften = (shape: Pt[]): void => brush.inside(shape, () => {
    brush.hatch({ x: -90, y: 84, w: 190, h: 120 }, 0.9, tones.shade, tones.light, 0.24, 130);
  });
  brush.placed(0, 0, 0, tailSide < 0, () => {
    // The tail falls from the side of the neck and narrows into the wrap.
    const tail = curve([30, 104], [54, 104, 70, 114, 76, 130], [83, 150, 88, 170, 94, 187], [88, 195, 78, 192, 70, 197], [62, 200, 54, 196, 47, 197], [48, 170, 40, 142, 24, 128]);
    brush.onPaint(() => brush.soft(tail.map(([x, y]): Pt => [x - 2, y + 4]), shadow, 0.2, 6));
    brush.fill(tail, tones.base);
    brush.inside(tail, () => {
      brush.soft(curve([44, 112], [58, 132, 64, 164, 62, 204], [70, 204], [70, 160, 62, 130, 52, 110]), tones.shade, 0.8, 4);
      brush.soft(curve([64, 116], [74, 140, 80, 166, 84, 200], [96, 200], [84, 150, 78, 130, 70, 114]), tones.shade, 0.6, 4);
    });
    soften(tail);
    brush.line(curve([42, 122], [54, 140, 61, 166, 62, 194]), 1.1, { color: tones.fold, alpha: 0.7, taper: [0, 1, 0.5], wobble: 0.3 });
    brush.line(curve([58, 116], [70, 138, 76, 164, 79, 190]), 0.9, { color: tones.fold, alpha: 0.6, taper: [0, 1, 0.4], wobble: 0.3 });
    brush.outline(tail, 1.3, tones.ink, 0.85);

    const wrap = curve([-50, 92], [-68, 104, -80, 118, -76, 126], [-60, 140, -28, 147, 4, 147], [36, 147, 62, 140, 75, 126], [76, 116, 66, 102, 50, 92], [20, 104, -20, 104, -50, 92]);
    brush.onPaint(() => brush.soft(wrap.map(([x, y]): Pt => [x, y + 4]), shadow, 0.24, 6));
    brush.fill(wrap, tones.base);
    brush.inside(wrap, () => {
      brush.glow(0, 100, 70, 14, tones.shade, 0.9);
      brush.soft(curve([-70, 116], [-40, 134, 10, 138, 60, 116], [62, 124], [10, 146, -40, 142, -72, 124]), tones.shade, 0.6, 4);
    });
    soften(wrap);
    const folds: Pt[][] = [
      curve([-58, 104], [-36, 122, 14, 128, 54, 104]),
      curve([-69, 114], [-40, 134, 16, 140, 60, 116]),
      curve([-34, 112], [-10, 124, 22, 122, 44, 108]),
      curve([62, 106], [40, 126, 8, 138, -26, 141]),
    ];
    brush.lines(folds, 1.2, { color: tones.fold, alpha: 0.66, taper: [0, 1, 0], wobble: 0.4 });
    brush.outline(wrap, 1.3, tones.ink, 0.85);
  });
}

/** The cloth stands a little away from the skin and shades it. Drawn before the eyes. */
export function shadeUnderHijab(brush: Brush): void {
  const opening = symmetric(OPENING);
  brush.inside(opening, () => brush.softRing(opening, [150, 74, 56], 0.4, 7));
}

/** The smooth dome around the face. Drawn over the face so its edge is crisp. */
export function drawHijabDome(brush: Brush, color: Rgb): void {
  const tones = clothTones(color);
  const { ctx, rng } = brush;
  const outer = symmetric(OUTER);
  const opening = symmetric(OPENING);

  ctx.save();
  ctx.beginPath();
  brush.trace(outer);
  ctx.closePath();
  brush.trace(opening);
  ctx.closePath();
  ctx.clip('evenodd');
  brush.fill(outer, tones.base);
  brush.glow(-50, -100, 70, 26, tones.light, 0.34, -0.42);
  brush.glow(96, -58, 40, 18, tones.light, 0.2, 0.95);
  for (const side of [-1, 1]) brush.glow(side * 116, 76, 34, 34, tones.shade, 0.42, side * 0.6);

  const right: Panel = panel(OPENING, OUTER);
  const halves = [right, { a: mirrored(right.a), b: mirrored(right.b) }];
  for (const sheet of halves) {
    // Broad soft folds first, then loose pencil strokes, all following the cloth around the face.
    const fold = (s: number, from: number, to: number, width: number): void => {
      const edge = [...lineIn(sheet, s, from, to), ...lineIn(sheet, s + width, from, to).reverse()];
      brush.soft(edge, tones.shade, 0.55, 3);
    };
    fold(0.12, 0.3, 0.7, 0.1);
    fold(0.5, 0.52, 0.95, 0.14);
    const strokes = (n: number): Pt[][] => Array.from({ length: n }, () => {
      const from = rng() * 0.86;
      return lineIn(sheet, rng(), from, from + between(rng, 0.05, 0.16), between(rng, -0.06, 0.06));
    });
    brush.lines(strokes(70), 1.4, { color: tones.shade, alpha: 0.15 });
    brush.lines(strokes(80), 1.4, { color: tones.light, alpha: 0.18 });
    const creases = [lineIn(sheet, 0.14, 0.26, 0.74, 0.12), lineIn(sheet, 0.52, 0.5, 0.96, 0.1), lineIn(sheet, 0.24, 0.74, 1, 0.2)];
    brush.lines(creases, 1.25, { color: tones.fold, alpha: 0.6, taper: [0, 1, 0], wobble: 0.3 });
  }
  // The under-edge that frames the forehead.
  brush.soft([...mirrored(OPENING).slice(0, 44).reverse(), ...OPENING.slice(0, 44), ...OPENING.slice(0, 44).map(([x, y]): Pt => [x * 1.05, y * 1.07]).reverse(), ...mirrored(OPENING).slice(0, 44).map(([x, y]): Pt => [x * 1.05, y * 1.07])], tones.shade, 0.9, 2.4);
  ctx.restore();
  brush.outline(opening, 1.25, tones.ink, 0.8);
  brush.outline(outer, 1.35, tones.ink, 0.85);
}
