import type { Brush } from './brush';
import { contains, ellipse, evenly, moved, type Pt, type Shape } from './geometry';
import { between } from './random';
import { lineIn, outlineOf, type HairTones, type Panel } from './strands';

interface Curl {
  x: number;
  y: number;
  r: number;
}

interface CurlStyle {
  tones: HairTones;
  /** Usual radius of one curl. */
  radius: number;
  /** Lines along which curls bulge out of the shape: the silhouette and the hairline. */
  edges: readonly Shape[];
}

/** A cloud of ringlets, each scribbled with a few pencil turns on a dark ground. */
export function drawCurls(brush: Brush, mass: Shape, { tones, radius, edges }: CurlStyle): void {
  const { rng } = brush;
  const size = (): number => radius * between(rng, 0.7, 1.25);
  const rim = edges.flatMap((edge) => evenly(edge, radius * 1.4).map(([x, y]): Curl => ({ x: x + between(rng, -2.5, 2.5), y: y + between(rng, -2.5, 2.5), r: size() })));
  const filling = scatter(brush, mass, radius * 1.72).map(([x, y]): Curl => ({ x, y, r: size() }));

  brush.fill(mass, tones.base);
  for (const { x, y, r } of rim) brush.fill(ellipse(x, y, r, r * 0.95), tones.base);

  // Deep gaps between the curls give the cloud its depth.
  brush.onPaint(() => {
    for (const { x, y, r } of filling) brush.glow(x + r * 0.7, y + r * 0.8, r * 0.9, r * 0.8, tones.deep, 0.5);
  });

  const all = [...filling, ...rim];
  const turns = (grow: number, share: number): Pt[][] => all.filter(() => rng() < share).map((curl) => ringlet(brush, curl, grow));
  brush.lines(filling.map((curl) => ringlet(brush, curl, 1.05)), 2.4, { color: tones.deep, alpha: 0.42, taper: [0.1, 1, 0] });
  brush.lines(turns(0.62, 0.9), 2.2, { color: tones.deep, alpha: 0.5, taper: [0.1, 1, 0] });
  for (const grow of [1.02, 0.92, 0.84, 0.74]) brush.lines(turns(grow, 0.85), 1.05, { color: tones.light, alpha: 0.34, taper: [0, 1, 0] });
  brush.lines(turns(0.95, 0.5).map((path) => path.slice(0, 9)), 2, { color: tones.sheen, alpha: 0.42, taper: [0, 1, 0] });

  // Loose loops escape from the cloud.
  for (const grow of [1.12, 1.26]) {
    const loose = rim.filter(() => rng() < 0.5).map(({ x, y, r }) => ringlet(brush, { x: x + between(rng, -2, 2), y: y + between(rng, -2, 2), r: r * grow }, 1));
    brush.lines(loose, 1, { color: tones.base, alpha: 0.85, taper: [0, 1, 0] });
  }
}

interface RingletStyle {
  tones: HairTones;
  /** Number of thick ringlets side by side. */
  count: number;
  /** How far a ringlet swings to each side, and the length of one full turn. */
  swing: number;
  length: number;
  /** Share of ringlets that also bulge out along the outer edge. */
  rim: number;
  /** How far the ends hang below the sheet. */
  reach: number;
}

/** Corkscrew locks that follow a sheet of hair from the parting to the tips. */
export function drawRinglets(brush: Brush, sheet: Panel, { tones, count, swing, length, rim, reach }: RingletStyle): void {
  const { rng } = brush;
  // The flat ground stops a little early, so only curled tips form the lower edge.
  const low = Math.round(0.94 * (sheet.a.length - 1));
  brush.fill(outlineOf({ a: sheet.a.slice(0, low), b: sheet.b.slice(0, low) }), tones.base);

  const coil = (s: number, from: number, to: number, amount: number, phase: number): Pt[] => {
    const spine = evenly(lineIn(sheet, s, from, to), 2.4);
    const [p, q] = [spine[spine.length - 3], spine[spine.length - 1]];
    if (p && q && to >= 1) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const extra = reach * between(rng, 0.3, 1);
      for (let k = 2.4; k < extra; k += 2.4) spine.push([q[0] + ((q[0] - p[0]) / d) * k, q[1] + ((q[1] - p[1]) / d) * k]);
    }
    return spine.map((point, i): Pt => {
      const [u, v] = [spine[Math.max(0, i - 1)] ?? point, spine[Math.min(spine.length - 1, i + 1)] ?? point];
      const d = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      const turn = ((i * 2.4) / length) * Math.PI * 2 + phase;
      const side = Math.sin(turn) * amount * Math.min(1, 0.25 + (i * 2.4) / 40);
      return [point[0] - ((v[1] - u[1]) / d) * side, point[1] + ((v[0] - u[0]) / d) * side];
    });
  };

  const locks = Array.from({ length: count }, (_, i) => ({ s: (i + between(rng, 0.25, 0.75)) / count, phase: rng() * 6.28, from: rng() * 0.1, to: 1 }));
  const edge = Array.from({ length: Math.round(count * 0.4 * rim) }, () => ({ s: between(rng, 0.96, 1.03), phase: rng() * 6.28, from: rng() * 0.25, to: between(rng, 0.8, 1) }));
  const tips = Array.from({ length: reach > 10 ? count * 2 : 0 }, (_, i) => ({ s: (i + rng()) / (count * 2), phase: rng() * 6.28, from: between(rng, 0.55, 0.7), to: 1 }));
  for (const { s, phase, from, to } of [...tips, ...edge, ...locks]) {
    const thick = swing * (from > 0.5 ? 1.15 : 1.5);
    // One lock at a time, so each lies on top of its neighbour with a dark gap between them.
    const hairs = (n: number, spread: number): Pt[][] => Array.from({ length: n }, () => {
      const start = from + rng() * 0.3;
      const shift = between(rng, -1, 1) * spread;
      return coil(s, start, Math.min(to, start + between(rng, 0.35, 0.9)), swing * between(rng, 0.9, 1.08), phase + ((start - from) * pathLength(sheet, s) * Math.PI * 2) / length).map(([x, y]): Pt => [x + shift, y + shift * 0.4]);
    });
    const body = coil(s, from, to, swing, phase);
    brush.onPaint(() => brush.line(moved(body, thick * 0.3, 1), thick * 1.1, { color: tones.deep, alpha: 0.38, taper: [0.3, 1, 0] }));
    brush.line(body, thick, { color: tones.base, taper: [0.6, 1, 0.1] });
    brush.lines(hairs(4, thick * 0.4), 1.4, { color: tones.deep, alpha: 0.3, taper: [0, 1, 0] });
    brush.lines(hairs(5, thick * 0.36), 1.05, { color: tones.light, alpha: 0.42, taper: [0, 1, 0] });
    const shine = Math.floor(rng() * Math.max(1, body.length - 12));
    brush.lines([-1.6, 0, 1.6].map((dx) => moved(body.slice(shine, shine + 11), dx - thick * 0.12, 0)), 1.3, { color: tones.sheen, alpha: 0.45, taper: [0, 1, 0] });
  }
  // Thin loose curls at the silhouette.
  const loose = Array.from({ length: Math.round(count * 0.5 * rim) }, () => {
    const from = rng() * 0.6;
    return coil(1 + between(rng, 0, 0.07), from, from + between(rng, 0.2, 0.4), swing * between(rng, 1, 1.5), rng() * 6.28);
  });
  brush.lines(loose, 1, { color: tones.base, alpha: 0.85, taper: [0, 1, 0] });
}

function pathLength(sheet: Panel, s: number): number {
  const path = lineIn(sheet, s, 0, 1);
  return path.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - (path[i - 1]?.[0] ?? 0), p[1] - (path[i - 1]?.[1] ?? 0)) : 0), 0);
}

/** An open, slightly oval spiral with a random start. */
function ringlet(brush: Brush, { x, y, r }: Curl, grow: number): Pt[] {
  const { rng } = brush;
  const start = rng() * Math.PI * 2;
  const turn = between(rng, 3.2, 6.6) * (rng() < 0.5 ? -1 : 1);
  const [dx, dy] = [between(rng, -0.12, 0.12) * r, between(rng, -0.12, 0.12) * r];
  const steps = 16;
  return Array.from({ length: steps + 1 }, (_, i): Pt => {
    const t = i / steps;
    const radius = r * grow * (1 - t * 0.3);
    const a = start + turn * t;
    return [x + dx + Math.cos(a) * radius, y + dy + Math.sin(a) * radius * 0.93];
  });
}

/** Evenly spread but irregular places inside a shape. */
function scatter(brush: Brush, shape: Shape, spacing: number): Pt[] {
  const xs = shape.map((p) => p[0]);
  const ys = shape.map((p) => p[1]);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const out: Pt[] = [];
  let row = 0;
  for (let y = top; y < bottom; y += spacing * 0.84, row++) {
    for (let x = left + (row % 2) * spacing * 0.5; x < right; x += spacing) {
      const [px, py] = [x + between(brush.rng, -0.34, 0.34) * spacing, y + between(brush.rng, -0.34, 0.34) * spacing];
      if (contains(shape, px, py)) out.push([px, py]);
    }
  }
  return out;
}
