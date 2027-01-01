import type { Look, Rgb } from '../../types';
import type { Brush } from './brush';
import { headShape, slide } from './face';
import { curve, lerp, mirrored, type Pt } from './geometry';
import { MOUTH } from './mouth';
import { between } from './random';
import { skinTones } from './skin';
import { hairTones } from './strands';

/** The upper edge from the ear over the cheek to the moustache under the nose, on the right-hand side. */
const EDGE = curve([104, 4], [95, 24, 88, 44, 70, 53], [54, 60, 38, 54, 25, 49], [16, 43.5, 7, 42, 0, 44.6]);
/** The bare skin around the mouth, half of it. */
const LIPS = curve([0, 54], [9, 53, 17, 56, 17, 61.5], [17, 70, 8, 72.5, 0, 72.5]);

/** A full beard along the jaw with a moustache. It leaves the cheeks and the mouth free, so the small face stays readable. */
export function drawBeard(brush: Brush, look: Look, color: Rgb, yaw: number): void {
  const { rng } = brush;
  const tones = hairTones(color);
  const shifted = (shape: Pt[]): Pt[] => shape.map(([x, y]): Pt => [slide(x, yaw * (1 - Math.abs(x) / 110)), y]);
  const edge = shifted([...EDGE, ...mirrored(EDGE).reverse()]);
  const mouth = shifted([...LIPS, ...mirrored(LIPS).reverse()]);
  const head = headShape(look);

  brush.inside(head, () => {
    const { ctx } = brush;
    ctx.save();
    // Everything but the mouth: hairs may cross its edge a little, the flat colour may not.
    ctx.beginPath();
    ctx.rect(-300, -300, 600, 600);
    brush.trace(mouth);
    ctx.closePath();
    ctx.clip('evenodd');
    const beard: Pt[] = [...edge, [-140, 4], [-140, 140], [140, 140], [140, 4]];
    brush.soft(beard, tones.base, 0.6, 4);
    brush.fill(beard, tones.base, 0.94);
    brush.inside(beard, () => brush.glow(0, 84, 46, 12, tones.light, 0.4));

    // Short hairs grow down and away from the mouth, and soften the upper edge.
    const hair = (x: number, y: number, length: number): Pt[] => {
      const out = (x - MOUTH.x) / 100;
      return [[x, y], [x + out * length * 0.3, y + length * 0.55], [x + out * length * 0.45, y + length]];
    };
    const inside = (): Pt[] => {
      const at = edge[Math.floor(rng() * edge.length)] ?? [0, 0];
      return hair(at[0], lerp(at[1], 90, rng()), between(rng, 5, 11));
    };
    const rim = (): Pt[] => {
      const at = edge[Math.floor(rng() * edge.length)] ?? [0, 0];
      return hair(at[0], at[1] - between(rng, 0.5, 3), between(rng, 4, 8));
    };
    const many = (count: number, make: () => Pt[]): Pt[][] => Array.from({ length: Math.ceil(count * brush.detail) }, make);
    brush.lines(many(170, inside), 1.3, { color: tones.deep, alpha: 0.5 });
    brush.lines(many(130, inside), 1.1, { color: tones.light, alpha: 0.45 });
    brush.lines(many(190, rim), 1.2, { color: tones.base, alpha: 0.9 });
    ctx.restore();
  });
  brush.outline(head, 1.35, skinTones(look.skin).ink, 0.6);
}
