import type { Outfit, Rgb } from '../../types';
import type { Brush } from './brush';
import { brightness, deepen, lighten } from './color';
import { curve, ellipse, sidesOf, type Pt, type Shape } from './geometry';
import { between } from './random';

const secondColor = ({ main, accent }: Outfit): Rgb => accent ?? (brightness(main) > 0.5 ? deepen(main, 0.72) : lighten(main, 0.4));

/** Accent stays well under half of the cloth, so the main colour always leads. */
export function paintPattern(brush: Brush, outfit: Outfit, floor: number): void {
  const { main, pattern } = outfit;
  if (pattern === 'plain' || pattern === 'layered') return;
  const second = secondColor(outfit);
  if (pattern === 'stripes-h') {
    for (let y = 122; y < floor + 10; y += 25) {
      const path = curve([-122, y - 8], [-60, y + 7, 60, y + 7, 122, y - 8]);
      brush.line(path, 6.6, { color: second, taper: [1, 1, 1], wobble: 0.5 });
    }
  } else if (pattern === 'stripes-v') {
    for (let x = -112; x <= 112; x += 16) {
      brush.line(curve([x * 0.86, 90], [x * 0.97, 160, x * 1.02, 230, x * 1.05, 320], [x * 1.05, Math.max(floor, 321)]), 4.8, { color: second, taper: [1, 1, 1], wobble: 0.4 });
    }
  } else {
    let row = 0;
    for (let y = 124; y < floor + 8; y += 22, row++) {
      for (let x = -108 + (row % 2) * 15; x < 118; x += 30) drawMotif(brush, x + between(brush.rng, -3, 3), y + between(brush.rng, -3, 3), second, main);
    }
  }
}

/** Pencil marks show much more on pale cloth. */
export const hatching = (main: Rgb): number => (brightness(main) > 0.86 ? 0.09 : 0.17);

/** A small painted daisy. */
function drawMotif(brush: Brush, x: number, y: number, color: Rgb, middle: Rgb): void {
  const start = brush.rng() * Math.PI;
  for (let i = 0; i < 5; i++) {
    const a = start + (i / 5) * Math.PI * 2;
    brush.fill(ellipse(x + Math.cos(a) * 3.3, y + Math.sin(a) * 3.3, 2.7, 1.9, a), color, 0.96);
  }
  brush.fill(ellipse(x, y, 1.5, 1.5), middle);
}

/** The same pattern turned to run along a sleeve. */
export function paintSleevePattern(brush: Brush, outfit: Outfit, path: Shape): void {
  const { main, pattern } = outfit;
  if (pattern === 'plain' || pattern === 'layered') return;
  const second = secondColor(outfit);
  if (pattern === 'stripes-h') {
    for (let i = 7; i < path.length - 2; i += 12) {
      const [a, b] = sidesOf(path.slice(i - 1, i + 3), () => 24);
      const [p, q]: [Pt, Pt] = [a[1] ?? [0, 0], b[1] ?? [0, 0]];
      brush.line([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q], 6.6, { color: second, taper: [1, 1, 1] });
    }
  } else if (pattern === 'stripes-v') {
    for (const offset of [-13, 0, 13]) brush.line(sidesOf(path, () => offset)[0], 4.6, { color: second, taper: [1, 1, 1] });
  } else {
    for (let i = 4; i < path.length; i += 11) {
      const [x, y] = path[i] ?? [0, 0];
      drawMotif(brush, x + between(brush.rng, -9, 9), y + between(brush.rng, -5, 5), second, main);
    }
  }
}
