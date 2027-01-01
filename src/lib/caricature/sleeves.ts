import type { Hand, Look, Outfit } from '../../types';
import type { Brush } from './brush';
import { clothTones, type ClothTones } from './color';
import { curve, evenly, lerp, moved, sidesOf, type Pt, type Shape } from './geometry';
import { leanOf, PALM } from './hands';
import { hatching, paintSleevePattern } from './patterns';

export interface Arm {
  side: 1 | -1;
  /** Where the sleeve ends, in body units. */
  wrist: Pt;
  /** Tilt of the hand, which the end of the sleeve follows. */
  turn: number;
  /** Distance from the middle of the body to the edge of the picture on this side. */
  room: number;
}

/** A stretch of sleeve: from the armhole or the elbow to the cuff or the elbow. */
interface Tube {
  path: Pt[];
  /** Half widths at both ends. */
  from: number;
  to: number;
  atShoulder: boolean;
  cuff: boolean;
}

/** Where a raised arm leaves the body, on the right-hand side. */
export const SHOULDER: Pt = [61, 139];
/** With the wrist closer to the shoulder than this the forearm lies over the upper arm. */
export const FOLDED = 58;
const UPPER_ARM = 60;
const FOREARM = 62;
/** Half a sleeve and a little air, so an elbow is never cut by the edge of the picture. */
const ELBOW_ROOM = 23;

/** The cuff starts a little below the wrist, on the line of the hand. */
export function wristOf(hand: Hand, palm: Pt): Pt {
  const [turn, below] = [leanOf(hand), PALM + 8];
  return [palm[0] - Math.sin(turn) * below, palm[1] + Math.cos(turn) * below];
}

/** The arm to a palm in body units. `middle` is where the body stands in the picture, in pixels. */
export function armTo(hand: Hand, palm: Pt, middle: number, unit: number, width: number): Arm {
  const side = palm[0] >= 0 ? 1 : -1;
  return { side, wrist: wristOf(hand, palm), turn: leanOf(hand), room: (side > 0 ? width - middle : middle) / unit };
}

/** The middle line of the whole sleeve, from the shoulder to the cuff. */
export const courseOf = (arm: Arm): Pt[] => tubesOf(arm).flatMap(({ path }) => path);

/** A raised sleeve in the colour and pattern of the outfit, painted before the scarf and the head. */
export function drawSleeve(brush: Brush, { outfit }: Look, arm: Arm): void {
  const tones = clothTones(outfit.main);
  for (const tube of tubesOf(arm)) drawTube(brush, outfit, tones, tube);
}

/**
 * The forearm once more, in front of the head like the hand it belongs to. With the same randomness as the
 * whole sleeve it lands exactly on top of it.
 */
export function drawForearm(brush: Brush, { outfit }: Look, arm: Arm, behindHead: (point: Pt) => boolean): void {
  const tones = clothTones(outfit.main);
  const [first, second] = tubesOf(arm);
  if (second) {
    drawTube(brush, outfit, tones, second);
    return;
  }
  // It starts where the arm has left the head behind, so the start never shows as a cut across the sleeve.
  const { path } = first;
  const edges = sidesOf(path, () => first.from);
  const hidden = (i: number): boolean => edges.some((edge) => behindHead(edge[i] ?? [0, 0]));
  const last = Math.round(path.length * 0.92);
  let start = Math.round(path.length * 0.68);
  while (start < last && hidden(start)) start++;
  const [a, b] = sidesOf(path.slice(start), () => 30);
  brush.ctx.save();
  brush.ctx.beginPath();
  brush.trace([...a, ...b.reverse()]);
  brush.ctx.closePath();
  brush.ctx.clip();
  drawTube(brush, outfit, tones, first);
  brush.ctx.restore();
}

function tubesOf(arm: Arm): [Tube] | [Tube, Tube] {
  return isFolded(arm) ? foldedArm(arm) : [{ path: raisedArm(arm), from: 21, to: 14.5, atShoulder: true, cuff: true }];
}

function isFolded({ side, wrist: [x, y] }: Arm): boolean {
  const [sx, sy] = SHOULDER;
  return Math.hypot(x - sx * side, y - sy) < FOLDED;
}

function foldedArm({ side, wrist, turn, room }: Arm): [upper: Tube, lower: Tube] {
  const [sx, sy] = [SHOULDER[0] * side, SHOULDER[1]];
  const elbow: Pt = [side * Math.min(room - ELBOW_ROOM, Math.max(90, wrist[0] * side + 9)), Math.max(sy + 62, wrist[1] + 35)];
  const upper = curve([sx, sy], [sx + side * 22, sy + 12, elbow[0] + side * 3, elbow[1] - 26, elbow[0], elbow[1]]);
  const lower = curve(elbow, [lerp(elbow[0], wrist[0], 0.45), elbow[1] - 2, wrist[0] - Math.sin(turn) * 18, wrist[1] + Math.cos(turn) * 18, wrist[0], wrist[1]]);
  return [
    { path: evenly(upper, 2), from: 21, to: 15.5, atShoulder: true, cuff: false },
    { path: evenly(lower, 2), from: 17.5, to: 14.5, atShoulder: false, cuff: true },
  ];
}

/** One sweep over shoulder, elbow and wrist. The elbow bends out and down like a child waving. */
function raisedArm({ side, wrist, turn, room }: Arm): Pt[] {
  const [sx, sy] = [SHOULDER[0] * side, SHOULDER[1]];
  const [dx, dy] = [wrist[0] - sx, wrist[1] - sy];
  // A hand close to the shoulder gets a shorter arm instead of a sharply bent one.
  const distance = Math.hypot(dx, dy) || 1;
  const shorter = Math.min(1, distance / ((UPPER_ARM + FOREARM) * 0.74));
  const [upper, lower] = [UPPER_ARM * shorter, FOREARM * shorter];
  const reach = Math.min(distance, (upper + lower) * 0.985);
  const line = Math.atan2(dy, dx);
  const bend = Math.acos(Math.min(1, Math.max(-1, (upper ** 2 + reach ** 2 - lower ** 2) / (2 * upper * reach))));
  const [p, q] = [line + bend, line - bend].map((a): Pt => [sx + Math.cos(a) * upper, sy + Math.sin(a) * upper]) as [Pt, Pt];
  const free = p[1] + p[0] * side * 0.4 > q[1] + q[0] * side * 0.4 ? p : q;
  const elbow: Pt = [side * Math.min(room - ELBOW_ROOM, free[0] * side), free[1]];
  return evenly(curve([sx, sy], [
    lerp(sx, elbow[0], 0.9), lerp(sy, elbow[1], 0.9),
    // The last stretch comes up from under the hand, so the cuff sits square on the wrist.
    lerp(wrist[0], elbow[0], 0.4) - Math.sin(turn) * 22, lerp(wrist[1], elbow[1], 0.4) + Math.cos(turn) * 26,
    wrist[0], wrist[1],
  ]), 2);
}

function drawTube(brush: Brush, outfit: Outfit, tones: ClothTones, { path, from, to, atShoulder, cuff }: Tube): void {
  const half = (t: number): number => lerp(from, to, Math.min(1, t * 1.25));
  // Points that fall inside a tight bend would draw a knot.
  const smooth = (edge: Pt[]): Pt[] => edge.filter((p, i) => path.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > half(i / (edge.length - 1)) * 0.93));
  // The cloth stops inside the cuff, which hides its end.
  const [a, b] = sidesOf(cuff ? path.slice(0, -3) : path, half).map(smooth) as [Pt[], Pt[]];
  const root = roundRoot(path, from, atShoulder ? 0.62 : 1);
  const joined = near(a[0], root[0]) ? root : root.slice().reverse();
  const cloth: Pt[] = [...a.slice().reverse(), ...joined, ...b];

  brush.fill(cloth, tones.base);
  brush.inside(cloth, () => {
    paintSleevePattern(brush, outfit, path);
    const lower = averageY(a) > averageY(b) ? a : b;
    brush.soft([...lower, ...moved(lower, 0, 14).reverse()], tones.shade, 0.7, 7);
    const xs = cloth.map((p) => p[0]);
    const ys = cloth.map((p) => p[1]);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    brush.hatch({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, 0.9, tones.shade, tones.light, hatching(outfit.main), 60);
  });

  const at = (edge: Pt[], t: number): Pt => edge[Math.round(t * (edge.length - 1))] ?? [0, 0];
  if (atShoulder && cuff) {
    // One small crease in the bend.
    const [p, q] = [at(a, 0.5), at(b, 0.5)];
    const [inner, other] = p[1] < q[1] ? [p, q] : [q, p];
    const inwards = (x: number, y: number): Pt => [lerp(inner[0], other[0], x), lerp(inner[1], other[1], y)];
    brush.line([inner, inwards(0.3, 0.24), inwards(0.58, 0.46)], 1.1, { color: tones.fold, alpha: 0.7, taper: [1, 0.8, 0] });
  }
  if (atShoulder) {
    // The edges start open and the root is only a seam, so arm and body read as one garment.
    brush.line(root, 1.2, { color: tones.fold, alpha: 0.7, taper: [0.3, 1, 0.3] });
    for (const edge of [a, b]) brush.line(edge.slice(Math.round(edge.length * 0.08)), 1.55, { color: tones.ink, alpha: 0.9, taper: [0, 1, 1], wobble: 0.25 });
  } else {
    brush.line(cloth, 1.55, { color: tones.ink, alpha: 0.9, taper: [1, 1, 1], wobble: 0.25 });
  }
  if (cuff) drawCuff(brush, tones, path, to + 1.1);
}

function drawCuff(brush: Brush, tones: ClothTones, path: Shape, half: number): void {
  // Straight even on a bent sleeve, or the band would open like a fan.
  const [end, before] = [path[path.length - 1] ?? [0, 0], path[path.length - 6] ?? [0, 0]];
  const start: Pt = [lerp(end[0], before[0], 1.4), lerp(end[1], before[1], 1.4)];
  const [a, b] = sidesOf(evenly([start, end], 2), () => half);
  const band = [...a, ...b.slice().reverse()];
  brush.fill(band, tones.base);
  brush.inside(band, () => brush.soft([...a.slice(0, 4), ...b.slice(0, 4).reverse()], tones.shade, 0.6, 4));
  brush.outline(band, 1.4, tones.ink, 0.88);
}

/** The rounded start of a sleeve, a little flattened at the armhole. */
function roundRoot(path: Shape, half: number, depth: number): Pt[] {
  const [p, q] = [path[0] ?? [0, 0], path[2] ?? [0, 0]];
  const back = Math.atan2(p[1] - q[1], p[0] - q[0]);
  const [bx, by] = [Math.cos(back), Math.sin(back)];
  return Array.from({ length: 17 }, (_, i): Pt => {
    const angle = (i / 16 - 0.5) * Math.PI;
    const [along, across] = [Math.cos(angle) * half * depth, Math.sin(angle) * half];
    return [p[0] + bx * along - by * across, p[1] + by * along + bx * across];
  });
}

const near = (p: Pt | undefined, q: Pt | undefined): boolean => !!p && !!q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 12;
const averageY = (shape: Shape): number => shape.reduce((sum, p) => sum + p[1], 0) / Math.max(1, shape.length);
