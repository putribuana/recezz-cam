import type { Rgb } from '../../types';
import type { Brush } from './brush';
import { brightness, darken, lighten } from './color';
import { EYE } from './eyes';
import { curve, through, type Pt } from './geometry';

const LENS: Pt[] = through([[-44, 1], [-40, -20], [-22, -33.5], [4, -36], [28, -31], [43, -15], [44.5, 4], [35, 23], [14, 34.5], [-12, 35.5], [-34, 24]], true);

/** Big round frames over the eyes, slightly winged like in the reference. `shift` follows the turn of the head. */
export function drawGlasses(brush: Brush, color: Rgb, shift: number): void {
  const shine = lighten(color, brightness(color) < 0.4 ? 0.42 : 0.6);
  const ink = darken(color, 0.55);
  brush.placed(shift, 0, 0, false, () => {
    for (const side of [-1, 1]) {
      brush.placed(side * (EYE.x + 1), EYE.y - 0.5, 0, side < 0, () => {
        brush.ctx.rotate(-0.06);
        brush.line(curve([41, -14], [49, -17, 53, -15, 58, -12]), 5, { color, taper: [1, 1, 0.8] });
        brush.outline(LENS, 5.4, ink, 0.55);
        brush.outline(LENS, 4.4, color);
        brush.line(LENS.slice(8, 34).map(([x, y]): Pt => [x * 1.012, y * 1.02]), 1.1, { color: shine, alpha: 0.75, taper: [0, 1, 0] });
      });
    }
    const bridge = curve([-13, 12], [-8, 4.5, 8, 4.5, 13, 12]);
    brush.line(bridge, 5, { color: ink, alpha: 0.5, taper: [1, 1, 1] });
    brush.line(bridge, 4, { color, taper: [1, 1, 1] });
    brush.line(curve([-8, 7], [-4, 5, 4, 5, 8, 7]), 0.9, { color: shine, alpha: 0.7 });
  });
}
