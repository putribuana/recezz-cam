import type { Person } from '../../types';
import { EYE } from './eyes';
import { headShape, slide } from './face';
import { clamp, ellipse, evenly, mirrored, turned, type Pt, type Shape } from './geometry';
import { tiltOf } from './head';

/** Right halves of a head with its hair, hat or scarf, from the top down, as wide as the mass of the hair is drawn. */
const HEADS = {
  bald: [[30, -108], [73, -90], [94, -60], [102, -20], [127, 10], [127, 34], [112, 48], [92, 60], [69, 80], [0, 88]],
  short: [[25, -130], [72, -120], [110, -90], [126, -65], [135, -45], [136, -20], [130, -4], [127, 10], [127, 34], [113, 50], [104, 66], [100, 80], [0, 100]],
  medium: [[36, -128], [73, -116], [108, -88], [124, -60], [134, -30], [139, 5], [143, 40], [144, 75], [137, 100], [118, 122], [0, 124]],
  long: [[36, -128], [72, -116], [108, -88], [123, -60], [131, -30], [133, 10], [134, 50], [139, 100], [145, 145], [147, 170], [142, 195], [0, 210]],
  hijab: [[52, -132], [89, -111], [114, -80], [129, -45], [133, -10], [131, 20], [122, 55], [101, 84], [0, 113]],
} satisfies Record<string, Pt[]>;
/** A cap hides the hair down to its last point. */
const HAT: Pt[] = [[14, -170], [54, -156], [95, -126], [116, -98], [129, -56], [131, -30]];
/** Curls stand off from the head. */
const CURLS = { bald: 0, short: 6, medium: 10, long: 18 };
/** Loose tips of hair reach this much further. They may cross a neighbour, but not the edge of the picture. */
const TIPS = { bald: 1, short: 12, medium: 7, long: 5 };
/** Hanging shoulders and sleeves, from the middle of the body to one side. */
const SLEEVES = 114;

/** The outermost part of a face may disappear behind the hair of the next person: this share is left of the cheeks and of the chin. */
const KEPT: Pt = [0.85, 0.9];
/** From the middle of an eye to its outer end: a plain one, one with lashes, and the rim of glasses. */
const EYE_ENDS = { plain: 34, lashes: 40, glasses: 49 };
/** Heads are compared in rows of this many units. */
const ROW = 4;

export type Side = 1 | -1;

/** The furthest point to the left (-1) and to the right (1) in every row that a shape crosses, from the middle of the head. */
type Reach = Record<Side, Map<number, number>>;

/** One head, measured once for every comparison with others. */
export interface Outline {
  face: Reach;
  head: Reach;
}

/** The whole head as the picture shows it, around its middle. */
export function headOf({ look: { cover, hair }, pose }: Person): Pt[] {
  const curls = hair.texture === 'curly' ? CURLS[hair.length] : 0;
  const hairs = HEADS[hair.length].map(([x, y]): Pt => [x && x + curls, y]);
  const half = cover === 'hijab' ? HEADS.hijab : cover === 'hat' ? [...HAT, ...hairs.filter(([, y]) => y > -30)] : hairs;
  return turned([...half, ...mirrored(half).reverse()], tiltOf(pose).angle);
}

/** What nobody may cover: the face without the outermost edge of its cheeks, both eyes and the glasses. */
function faceOf({ look, pose }: Person): Pt[][] {
  const yaw = clamp(pose.yaw, -1, 1);
  const lashes = look.cover === 'hijab' || look.hair.length === 'medium' || look.hair.length === 'long';
  const cheeks = headShape(look).map(([x, y]): Pt => [x * KEPT[0], y * KEPT[1]]);
  const eyes = ([-1, 1] as const).map((side) => (look.glasses
    ? ellipse(side * (EYE.x + 1) + yaw * 9, EYE.y, EYE_ENDS.glasses, 38)
    : ellipse(slide(side * EYE.x, yaw), EYE.y, lashes ? EYE_ENDS.lashes : EYE_ENDS.plain, 27)));
  return [cheeks, ...eyes].map((shape) => turned(shape, tiltOf(pose).angle));
}

export const outlineOf = (person: Person): Outline => ({ face: reachOf(faceOf(person)), head: reachOf([headOf(person)]) });

function reachOf(shapes: Shape[]): Reach {
  const reach: Reach = { [-1]: new Map(), 1: new Map() };
  for (const [x, y] of shapes.flatMap((shape) => evenly(shape, ROW / 2, true))) {
    const row = Math.round(y / ROW);
    for (const side of [-1, 1] as const) reach[side].set(row, Math.max(reach[side].get(row) ?? -Infinity, x * side));
  }
  return reach;
}

/**
 * How far apart the middles of two heads must be, at least. Friends in a photobooth lean together: the hair of
 * the one in front may cover the ear and the edge of the cheek behind it, but never an eye or the rim of
 * glasses. `side` is where the front one stands, and `lower` how much lower in units.
 */
export function spaceBetween(back: Outline, front: Outline, side: Side, lower: number): number {
  const down = Math.round(lower / ROW);
  const touching = [...front.head[side > 0 ? -1 : 1]].map(([row, reach]) => reach + (back.face[side].get(row + down) ?? -Infinity));
  return Math.max(...touching);
}

/** From the middle of the head to the outermost tip of hair or the sleeve on one side, above the edge that cuts the body. */
export function roomFor({ look: { cover, hair }, pose }: Person, { head }: Outline, side: Side, floor: number): number {
  const shown = [...head[side]].filter(([row]) => row * ROW < floor).map(([, reach]) => reach);
  const tips = cover === 'hijab' ? 1 : TIPS[hair.length];
  return Math.max(tips + Math.max(...shown), SLEEVES - tiltOf(pose).lean * side);
}
