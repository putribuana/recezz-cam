import type { Look } from '../../types';
import type { Brush } from './brush';
import { drawCurls, drawRinglets } from './curls';
import { headShape } from './face';
import { curve, lerp, mirrored, moved, sidesOf, thorn, through, type Pt } from './geometry';
import { between } from './random';
import { skinTones } from './skin';
import { comb, feather, hairTones, lineIn, outlineOf, panel, type HairTones, type Panel, type Wave } from './strands';

export interface HairPlan {
  /** Where the hair parts, in face units. Negative = left of the picture. */
  part: number;
  wave: Wave | undefined;
  tones: HairTones;
}

/** How far from the middle a side parting sits. */
const SIDE = 34;

export function planHair(brush: Brush, { hair }: Look): HairPlan {
  const { rng } = brush;
  const side = hair.fringe || rng() < 0.45;
  const direction = rng() < 0.5 ? -1 : 1;
  return {
    part: side ? SIDE * direction : 2 * direction,
    wave: hair.texture === 'wavy' ? { height: hair.length === 'short' ? 2.2 : 6, count: hair.length === 'long' ? 2.7 : 1.6, phase: rng() } : undefined,
    tones: hairTones(hair.color),
  };
}

/** The mass that hangs behind the head and the body. */
export function drawBackHair(brush: Brush, { hair }: Look, plan: HairPlan): void {
  const { tones } = plan;
  if (hair.length === 'bald') return;
  if (hair.texture === 'curly' && hair.length === 'short') {
    drawCurlyNape(brush, tones);
  } else if (hair.texture === 'curly') {
    drawRingletCurtain(brush, hair.length === 'long', tones);
  } else if (hair.length === 'short') {
    drawNape(brush, tones);
    return;
  } else {
    drawCurtain(brush, hair.length === 'long', plan);
  }
  // The head throws a soft shadow on the hair behind it.
  if (hair.length !== 'short') brush.onPaint(() => brush.glow(0, 82, 100, 40, tones.deep, 0.7));
}

function drawCurtain(brush: Brush, long: boolean, { tones, wave }: HairPlan): void {
  const outer: Pt[] = long
    ? through([[0, -120], [42, -116], [82, -97], [110, -66], [124, -30], [129, 6], [131, 52], [135, 104], [140, 148], [142, 176], [138, 194]])
    : through([[0, -120], [42, -116], [82, -97], [110, -66], [124, -30], [131, 6], [138, 46], [141, 76], [136, 100], [124, 117]]);
  const inner: Pt[] = long
    ? through([[0, -120], [8, -40], [10, 60], [8, 200]])
    : through([[0, -120], [8, -40], [10, 60], [6, 124]]);
  for (const side of [1, -1]) {
    const flip = (edge: Pt[]): Pt[] => (side < 0 ? mirrored(edge) : edge);
    const sheet = panel(flip(inner), flip(outer), wave);
    feather(brush, sheet, tones, long ? 90 : 64, long ? 24 : 9);
    comb(brush, sheet, { tones, count: 115, shine: long ? 0.64 : 0.72, stray: [0, 10] });
    feather(brush, sheet, tones, 36, long ? 18 : 6);
    brush.line(sheet.b, 1.3, { color: tones.dark, alpha: 0.75, taper: [0, 1, 0.3] });
  }
}

/** Short tufts that show behind the jaw. */
function drawNape(brush: Brush, tones: HairTones): void {
  for (const side of [-1, 1]) {
    const to = (shape: Pt[]): Pt[] => shape.map(([x, y]): Pt => [x * side, y]);
    brush.fill(to(curve([106, 20], [108, 44, 103, 60, 90, 73], [80, 82, 68, 85, 56, 81], [40, 40])), tones.base);
    const tufts: readonly (readonly [number, number, number, number])[] = [[98, 38, 1.32, 27], [95, 50, 1.12, 27], [87, 60, 0.95, 25], [75, 69, 0.8, 23], [62, 76, 0.7, 19]];
    for (const [x, y, angle, length] of tufts) {
      const tuft = to(thorn(x, y, angle, length * between(brush.rng, 0.9, 1.1), 8.5, -0.3));
      brush.fill(tuft, tones.base);
      brush.line(tuft.slice(2, 11), 0.9, { color: tones.deep, alpha: 0.45 });
    }
  }
}

function drawCurlyNape(brush: Brush, tones: HairTones): void {
  const tuft = through([[112, 30], [110, 50], [99, 66], [84, 74], [80, 40]], true);
  for (const side of [tuft, mirrored(tuft)]) drawCurls(brush, side, { tones, radius: 9, edges: [side.slice(6, 32)] });
}

/** Long or medium curls: ringlets that tumble down from the crown on both sides. */
function drawRingletCurtain(brush: Brush, long: boolean, tones: HairTones): void {
  const outer = long
    ? through([[0, -118], [48, -115], [94, -95], [122, -60], [134, -18], [139, 34], [145, 88], [149, 136], [146, 172]])
    : through([[0, -118], [48, -115], [94, -95], [122, -60], [134, -18], [141, 28], [144, 66], [136, 100]]);
  const inner = long ? through([[0, -118], [6, -30], [6, 80], [4, 186]]) : through([[0, -118], [6, -30], [6, 60], [4, 122]]);
  for (const side of [1, -1]) {
    const flip = (edge: Pt[]): Pt[] => (side < 0 ? mirrored(edge) : edge);
    drawRinglets(brush, panel(flip(inner), flip(outer)), { tones, count: long ? 15 : 13, swing: long ? 9 : 8, length: long ? 54 : 46, rim: 1, reach: long ? 24 : 14 });
  }
}

interface FrontShapes {
  sheets: Panel[];
  locks: Panel[];
}

/** Shapes over the forehead with the parting on the right. The same brush seed always gives the same locks. */
function frontShapes(brush: Brush, { hair }: Look, { part, wave }: HairPlan): FrontShapes {
  const [at, short] = [Math.abs(part), hair.length === 'short'];
  const calmer = wave && { ...wave, height: Math.min(wave.height, 2.6) };
  return { sheets: curtains(at, short, hair.fringe, calmer), locks: hair.fringe ? fringeLocks(brush, at, short) : [] };
}

/** Soft shadow that the hair throws on the forehead. Drawn before the eyes, so they stay clean. */
export function shadeUnderHair(brush: Brush, look: Look, plan: HairPlan): void {
  const { hair, skin } = look;
  if (hair.length === 'bald') return;
  const flipped = plan.part < 0;
  const head = headShape(look);
  const throwShadow = (shapes: Pt[][]): void => brush.inside(head, () => {
    for (const shape of shapes) brush.soft(moved(shape, 0, 6), skinTones(skin).ink, 0.32, 7);
  });
  if (hair.texture === 'curly' && hair.length === 'short') {
    throwShadow([curlyCap(hair.fringe).mass]);
    return;
  }
  const { sheets, locks } = frontShapes(brush, look, plan);
  brush.placed(0, 0, 0, flipped, () => throwShadow([...sheets, ...locks].map(outlineOf)));
}

/** Everything that lies over the forehead and in front of the ears. */
export function drawFrontHair(brush: Brush, look: Look, plan: HairPlan): void {
  const { hair } = look;
  const { tones } = plan;
  if (hair.length === 'bald') return;
  const short = hair.length === 'short';
  const curly = hair.texture === 'curly';
  if (curly && short) {
    const cap = curlyCap(hair.fringe);
    drawCurls(brush, cap.mass, { tones, radius: 11.5, edges: cap.edges });
    return;
  }
  const { sheets, locks } = frontShapes(brush, look, plan);
  brush.placed(0, 0, 0, plan.part < 0, () => {
    if (curly) {
      for (const sheet of sheets) drawRinglets(brush, sheet, { tones, count: 9, swing: 6, length: 40, rim: 0.7, reach: 7 });
      for (const lock of locks) drawRinglets(brush, lock, { tones, count: 2, swing: 4, length: 30, rim: 0, reach: 4 });
      return;
    }
    if (short) for (const sheet of sheets) flicks(brush, sheet, tones);
    for (const sheet of sheets) {
      comb(brush, sheet, { tones, count: 100, shine: hair.fringe ? 0.3 : 0.36, stray: [hair.fringe ? 0 : 9, 8] });
      brush.line(lineIn(sheet, 1, 0, short ? 0.8 : 0.66), 1.2, { color: tones.dark, alpha: 0.7, taper: [0.2, 1, 0] });
    }
    for (const lock of locks) {
      comb(brush, lock, { tones, count: 9, shine: 0.42, stray: [1, 1] });
      if (!short) feather(brush, lock, tones, 8, 4);
      brush.line(lineIn(lock, 0, 0.3, 1), 1.1, { color: tones.deep, alpha: 0.5, taper: [0, 1, 0.2] });
    }
  });
}

/**
 * Two sheets that start at the parting and sweep over the forehead to the ears. Long hair ends in a strip
 * in front of the ear, short hair in a sideburn. The parting is on the right here; the caller mirrors it.
 */
function curtains(part: number, short: boolean, fringe: boolean, wave?: Wave): Panel[] {
  const k = part / SIDE;
  const blend = (centre: Pt[], side: Pt[]): Pt[] => centre.map((p, i): Pt => {
    const q = side[i] ?? p;
    return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  });
  const root: Pt = [part, lerp(-77, -80, k)];
  const crown: Pt = [part * 1.25, short ? -115 : -118];
  const longLine: Pt[] = fringe
    ? [[14, -52], [-14, -38], [-52, -28], [-80, -18], [-95, -4]]
    : blend([[-25, -63], [-53, -44], [-78, -22], [-95, 0]], [[7, -51], [-30, -28], [-72, -16], [-97, -6]]);
  const shortLine: Pt[] = blend([[25, -63], [53, -44], [78, -22], [95, 0]], [[47, -52], [64, -30], [83, -16], [96, -5]]);
  const innerEnd: Pt[] = short ? [[98.6, 14], [98.4, 30], [99, 42]] : [[98.6, 16], [98, 38], [94, 55], [90, 66], [92, 82]];
  const outerEnd: Pt[] = short
    ? [[132, -22], [127, -2], [113, 9], [106, 24], [100, 43]]
    : [[124, -32], [125, -6], [113, 10], [110, 36], [106, 58], [97, 75], [92, 83]];
  const longOuter: Pt[] = [crown, [part * 0.8, -125.5], [lerp(-22, -8, k), -127.6], [-52, -119], [-86, -101], [-112, -69]];
  const shortOuter: Pt[] = [
    crown, [lerp(20, 60, k), lerp(-125.4, -119.6, k)], [lerp(52, 85, k), lerp(-119, -106.5, k)],
    [lerp(86, 106, k), lerp(-101, -85, k)], [lerp(112, 121, k), lerp(-69, -55, k)],
  ];
  return [
    panel(through([root, ...shortLine, ...innerEnd]), through([...shortOuter, ...outerEnd]), wave),
    panel(through([root, ...longLine, ...mirrored(innerEnd)]), through([...longOuter, ...mirrored(outerEnd)]), wave),
  ];
}

/** Pointed locks that fall from the parting to just above the eyes. */
function fringeLocks(brush: Brush, part: number, short: boolean): Panel[] {
  const { rng } = brush;
  const out: Panel[] = [];
  const step = short ? 18 : 11.5;
  const add = (tipX: number, tipY: number, lean: number): void => {
    const width = step * between(rng, 0.9, 1.25);
    const path = curve(
      [lerp(part * 1.2, tipX, 0.22), -108],
      [lerp(part * 1.2, tipX, 0.74), -90, tipX - lean * 0.6, -54, tipX + lean, tipY],
    );
    // One side of the lock runs straight to the tip and the other curls in, like a brush mark.
    const side = (t: number, tail: number): number => {
      const past = Math.max(0, (t - 1 + tail) / tail);
      return width * (0.62 + 0.38 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5)) * (1 - past ** 1.7);
    };
    const hooked = lean < 0;
    const [a] = sidesOf(path, (t) => side(t, hooked ? 0.3 : 0.72));
    const [, b] = sidesOf(path, (t) => side(t, hooked ? 0.72 : 0.3));
    out.push(panel(a, b));
  };
  const drop = short ? 4 : 0;
  for (let x = -90; x < part - 8; x += step) {
    const t = (x + 90) / (part + 82);
    add(x + between(rng, -2.5, 2.5), lerp(short ? -7 : -13, short ? -21 : -25, Math.sin(t * Math.PI * 0.5)) + drop * t + between(rng, -4, 3), short ? -8 : -3.5);
  }
  for (let x = 88; x > part + 22; x -= step) {
    const t = (88 - x) / (66 - part);
    add(x + between(rng, -2.5, 2.5), lerp(short ? -9 : -13, -27, t) + between(rng, -3, 3), short ? 7 : 3.5);
  }
  return out;
}

/** Little tufts that break the outline of short hair. */
function flicks(brush: Brush, sheet: Panel, tones: HairTones): void {
  const { rng } = brush;
  const edge = sheet.b;
  const outwards = (edge[20]?.[0] ?? 0) > 0 ? 1 : -1;
  for (const at of [0.24, 0.4, 0.55, 0.7]) {
    const i = Math.round((at + between(rng, -0.03, 0.03)) * (edge.length - 1));
    const [p, q] = [edge[i - 2] ?? [0, 0], edge[i + 2] ?? [0, 0]];
    const along = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const lean = along - outwards * between(rng, 0.26, 0.4);
    // The root sits deep inside the hair, so only the tip breaks the outline.
    const [ix, iy] = [-Math.sin(along) * outwards * 4, Math.cos(along) * outwards * 4];
    const mid: Pt = [(p[0] + q[0]) / 2 - Math.cos(lean) * 12 + ix, (p[1] + q[1]) / 2 - Math.sin(lean) * 12 + iy];
    const flick = thorn(mid[0], mid[1], lean, between(rng, 29, 35), 10, outwards * 0.36);
    brush.fill(flick, tones.base);
  }
}

/** Outline of short curly hair and the edges where curls stick out. */
function curlyCap(fringe: boolean): { mass: Pt[]; edges: Pt[][] } {
  const top: Pt[] = through([[0, -124], [46, -120], [90, -100], [118, -66], [127, -28], [122, -2], [108, 14]]);
  const line: Pt[] = fringe
    ? through([[0, -40], [30, -38], [60, -31], [84, -18], [98, 2], [102, 16]])
    : through([[0, -72], [22, -66], [48, -52], [74, -32], [92, -8], [101, 16]]);
  return { mass: [...mirrored(top).reverse(), ...top, ...line.slice().reverse(), ...mirrored(line)], edges: [top, mirrored(top), line, mirrored(line)] };
}
