import type { Rgb } from '../../types';
import type { Brush } from './brush';
import { clothTones } from './color';
import { curve, ellipse, halfThrough, mirrored, symmetric, through, type Pt } from './geometry';

/** Below this line hair shows under a cap. */
export const HAT_LINE = -66;

const CROWN: Pt[] = symmetric([
  ...halfThrough([[0, -164], [46, -157], [88, -132], [117, -92], [129, -50], [129, -24]], true).slice(0, -1),
  ...curve([129, -24], [118, -30, 108, -36, 98, -40], [0, -40]),
]);

/** A baseball cap from the front: a tall round crown and a visor that arches over the forehead. */
export function drawHat(brush: Brush, color: Rgb): void {
  const tones = clothTones(color);
  brush.fill(CROWN, tones.base);
  brush.inside(CROWN, () => {
    brush.glow(-44, -128, 52, 30, tones.light, 0.4, -0.5);
    for (const side of [-1, 1]) brush.glow(side * 126, -46, 34, 62, tones.shade, 0.6);
    brush.hatch({ x: -130, y: -166, w: 260, h: 146 }, 1.35, tones.shade, tones.light, 0.2, 260);
  });
  const seams: Pt[][] = [
    curve([0, -162], [1.5, -140, 1.5, -116, 0, -92]),
    ...[-1, 1].map((side) => curve([side * 5, -162], [side * 54, -150, side * 92, -104, side * 100, -40])),
  ];
  brush.lines(seams, 1.1, { color: tones.fold, alpha: 0.75, taper: [0.5, 1, 0.5], wobble: 0.3 });
  for (const side of [-1, 1]) brush.fill(ellipse(side * 37, -132, 2.7, 2.2), tones.fold, 0.8);
  brush.outline(CROWN, 1.45, tones.ink, 0.88);

  const button = curve([-14, -160], [-12, -170, 12, -170, 14, -160], [0, -157, -14, -160]);
  brush.fill(button, tones.base);
  brush.outline(button, 1.2, tones.ink, 0.85);

  const upper = halfThrough([[0, -94], [44, -88], [82, -69], [113, -42]], true);
  const tip = through([[113, -42], [119, -30], [116, -19], [106, -17]]);
  const lower = halfThrough([[0, -57], [38, -53], [74, -38], [106, -17]], true);
  const visor = [...mirrored(upper).reverse(), ...upper, ...tip, ...lower.slice().reverse(), ...mirrored(lower), ...mirrored(tip).reverse()];
  brush.fill(visor, tones.base);
  brush.inside(visor, () => {
    brush.soft([...mirrored(upper).reverse(), ...upper, [118, -52], [0, -108], [-118, -52]], tones.shade, 0.9, 5);
    brush.glow(-30, -68, 50, 9, tones.light, 0.4, -0.16);
    brush.hatch({ x: -122, y: -94, w: 244, h: 80 }, 0.1, tones.shade, tones.light, 0.2, 110);
  });
  for (const drop of [0.32, 0.62]) {
    const stitch = lower.map(([x, y], i): Pt => {
      const [ux, uy] = upper[Math.min(upper.length - 1, i)] ?? [x, y];
      return [x + (ux - x) * drop, y + (uy - y) * drop];
    });
    brush.line([...mirrored(stitch).reverse(), ...stitch], 0.8, { color: tones.fold, alpha: 0.5, taper: [0, 1, 0], wobble: 0.3 });
  }
  brush.outline(visor, 1.45, tones.ink, 0.88);
}

/** The visor's shadow on the forehead. */
export function shadeUnderHat(brush: Brush, face: Pt[], ink: Rgb): void {
  brush.inside(face, () => brush.soft(curve([-112, -20], [-60, -58, 60, -58, 112, -20], [112, -110], [-112, -110]), ink, 0.42, 9));
}
