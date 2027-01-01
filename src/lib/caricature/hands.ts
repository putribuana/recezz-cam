import type { Hand, Rgb } from '../../types';
import type { Brush } from './brush';
import { capsule, CAPSULE_POINTS, clamp, curve, mirrored, moved, sidesOf, through, turned, type Pt, type Shape } from './geometry';
import { type SkinTones, skinTones } from './skin';

/** Middle of the palm, measured from the wrist at 0,0 with the fingers pointing up. */
export const PALM = 18;
/** Hands are drawn a little large because the gesture must read at a glance. */
const GROW = 1.2;

interface Pose {
  /** Painted from back to front; each keeps its own line where it overlaps the ones before. */
  parts: Pt[][];
  creases: Pt[][];
  /** A tiny red heart that pops up from the fingers. */
  heart?: Pt[];
}

const finger = (x: number, y: number, angle: number, length: number, r = 5.4): Pt[] =>
  capsule([x, y], [x + Math.sin(angle) * length, y - Math.cos(angle) * length], r + 0.3, r - 0.3);

const PALM_SHAPE = through([[-10, 3], [-14, -8], [-14.6, -20], [-9, -27.6], [2, -29], [11, -26], [14.4, -17], [12, -5], [9.6, 3]], true);
/** Curled finger seen from the front: a short round bump. */
const bump = (x: number, y: number, r = 5): Pt[] => capsule([x, y - 1], [x, y + 5], r, r);

/** A finger that follows a line and is round at both ends. */
function bent(path: Shape, r: number): Pt[] {
  const [left, right] = sidesOf(path, () => r);
  const cap = (at: Pt, next: Pt): Pt[] => {
    const start = Math.atan2(next[1] - at[1], next[0] - at[0]) + Math.PI / 2;
    return Array.from({ length: 11 }, (_, i): Pt => [at[0] + Math.cos(start + (i / 10) * Math.PI) * r, at[1] + Math.sin(start + (i / 10) * Math.PI) * r]);
  };
  const [first, second] = [path[0] ?? [0, 0], path[1] ?? [0, 0]];
  const [last, before] = [path[path.length - 1] ?? [0, 0], path[path.length - 2] ?? [0, 0]];
  return [...left, ...cap(last, before).reverse(), ...right.reverse(), ...cap(first, second).reverse()];
}

/** Half a heart or half a greeting, on the left of the picture. The two hands meet at 0,0. */
interface Half {
  /** Middle of the palm and how far the hand leans to the other one. */
  palm: Pt;
  lean: number;
}
export const HALVES = {
  heart: { palm: [-41, 9], lean: 0.62 },
  pray: { palm: [-13, 10], lean: 0.24 },
} satisfies Record<string, Half>;

/** From the space around the meeting point to the space around the wrist, in which every hand is drawn. */
const fromMeeting = (shape: Shape, { palm, lean }: Half): Pt[] =>
  moved(turned(moved(shape, -palm[0], -palm[1]), -lean), 0, -PALM).map(([x, y]): Pt => [x / GROW, y / GROW]);

const heartPart = (shape: Shape): Pt[] => fromMeeting(shape, HALVES.heart);
const prayPart = (shape: Shape): Pt[] => fromMeeting(shape, HALVES.pray);

/** The thumb is on the right here; the caller mirrors the drawing for the other hand. */
const POSES: Record<Exclude<Hand['gesture'], 'shh' | 'cheek' | 'chin'>, Pose> = {
  open: {
    parts: [finger(-10, -23, -0.42, 15.5, 4.9), finger(-4, -26, -0.14, 20), finger(4, -26, 0.1, 20.5), finger(10.5, -23, 0.36, 17.5), finger(10, -8, 0.98, 17, 5.2), PALM_SHAPE],
    creases: [curve([-7, -11], [-2, -15, 4, -15, 8, -12])],
  },
  victory: {
    parts: [finger(-3.4, -22, -0.3, 27, 5.5), finger(6.4, -22, 0.24, 27, 5.5), PALM_SHAPE, bump(-9.4, -20), finger(12, -7, -1.02, 14, 5)],
    creases: [curve([-4.6, -22], [-3.4, -19, -3.6, -16, -4.8, -14])],
  },
  point: {
    parts: [finger(6, -22, 0.05, 29, 5.6), PALM_SHAPE, bump(-9.6, -20, 4.8), bump(-1.6, -22, 5), finger(12, -7, -1.02, 14, 5)],
    creases: [],
  },
  corner: {
    parts: [finger(6.4, -22, 0.03, 28, 5.6), finger(9, -9, 1.3, 23, 5.4), PALM_SHAPE, bump(-9.6, -20, 4.8), bump(-2, -22, 5)],
    creases: [curve([-6, -9], [-1, -12, 4, -12, 8, -9])],
  },
  love: {
    parts: [finger(-9.6, -22, -0.24, 21, 5), finger(7.4, -23, 0.12, 27, 5.5), finger(10, -8, 1.12, 19, 5.3), PALM_SHAPE, bump(-3.4, -22, 5), bump(3, -22.4, 5)],
    creases: [curve([-6, -9], [-1, -12, 4, -12, 8, -9])],
  },
  fist: {
    parts: [PALM_SHAPE, bump(-9.8, -21, 5), bump(-3, -23.4, 5.2), bump(4, -23.4, 5.2), bump(10.4, -20.6, 4.9), finger(12, -9, -1.25, 17, 5.2)],
    creases: [],
  },
  thumb: {
    parts: [finger(4, -20, 0.08, 24, 6), through([[-13, 3], [-16, -8], [-14.6, -21], [-4, -26], [9, -25], [15, -17], [15, -4], [10, 3]], true), ...[-20, -13.4, -6.8, -0.6].map((y) => capsule([-3, y], [-14, y + 0.6], 3.7, 3.9))],
    creases: [],
  },
  ok: {
    parts: [
      finger(-11, -22, -0.44, 17, 4.8), finger(-5.4, -25, -0.2, 21.5, 5.2), finger(1, -26, 0.03, 23, 5.4), PALM_SHAPE,
      bent(curve([7, -22], [8, -38, 24, -44, 29, -31]), 5), bent(curve([9, -8], [20, -6, 31, -14, 29.4, -27]), 5),
    ],
    creases: [curve([-7, -11], [-3, -14, 1, -14, 4, -12])],
  },
  call: {
    parts: [finger(12, -13, 0.78, 22, 5.6), finger(-10.5, -21, -0.62, 21, 5), PALM_SHAPE, bump(-3.6, -22.6, 5), bump(3.4, -23, 5), bump(10, -20.4, 4.8)],
    creases: [curve([-6, -8], [-1, -11, 4, -11, 8, -8])],
  },
  'finger-heart': {
    // The thumb goes up, the index finger comes from behind the folded fingers and crosses it.
    parts: [finger(12.6, -10, -0.12, 34, 5.8), PALM_SHAPE, finger(1, -22.4, 0.86, 28, 5.3), bump(-9.8, -20.4, 4.9), bump(-3, -22.4, 5.1), bump(3.6, -20.6, 5)],
    creases: [],
    heart: curve([15.6, -53.6], [7.6, -59.2, 5, -63.6, 6.6, -68], [8.4, -72.2, 14, -71.8, 15.6, -67.4], [17.2, -71.8, 22.8, -72.2, 24.6, -68], [26.2, -63.6, 23.6, -59.2, 15.6, -53.6]),
  },
  heart: {
    parts: [
      heartPart(bent(curve([-39, -4], [-42, -28, -28, -45, -11, -36]), 5.6)),
      heartPart(bent(curve([-34, 0], [-36, -22, -25, -34, -14, -31], [-8, -29, -5.6, -24, -5.4, -16]), 5.6)),
      heartPart(through([[-30, -6], [-38, -11], [-47, -8], [-53, 3], [-53, 17], [-45, 26], [-34, 22], [-28, 12]], true)),
      heartPart(bent(curve([-36, 10], [-29, 17, -17, 21, -5.4, 27]), 5.6)),
    ],
    creases: [],
  },
  pray: {
    parts: [
      prayPart(through([[-3, -38], [-7.4, -36], [-10.6, -20], [-14.4, -4], [-20, 14], [-16, 26], [-2, 24], [-0.4, 0], [-0.4, -34]], true)),
      prayPart(bent(curve([-12, 8], [-9, -2, -6, -8, -4.4, -14]), 3.9)),
    ],
    creases: [prayPart(curve([-6.4, -32], [-8, -24, -8.6, -20, -9.4, -14]))],
  },
};

/** Fingers hanging loose and close together, thumb towards the body: a hand at rest beside the hip. */
const REST: Pose = {
  parts: [finger(-9.5, -23, -0.22, 13, 4.8), finger(-3.5, -26, -0.07, 15.5, 5), finger(3.5, -26, 0.07, 15.5, 5), finger(10, -23, 0.22, 13.5, 4.8), finger(10.5, -8, 0.95, 14, 5), PALM_SHAPE],
  creases: [curve([-7, -11], [-2, -14, 4, -14, 8, -12])],
};
/** A hand on the own cheek lies flat with its fingers together. The others look the same on the face as beside it. */
const poseOf = (gesture: Hand['gesture']): Pose =>
  gesture === 'cheek' ? REST : POSES[gesture === 'shh' ? 'point' : gesture === 'chin' ? 'fist' : gesture];

/** A resting hand only has to look like a hand, so it stays small. */
const REST_SCALE = 0.8;
/** Where a hanging hand meets the cuff, in body units, on the right-hand side. */
const REST_WRIST: Pt = [97, 250];

const HEART: Rgb = [226, 62, 78];
const WRIST = curve([-8.6, -6], [-8.4, 16], [8.4, 16], [8.6, -6]);

/** A hand never leans further than this, or the wrist would look broken. */
export const leanOf = ({ angle }: Hand): number => clamp(angle, -0.9, 0.9);

/** Points on the edge of the drawn hand and its wrist, in units around the middle of the palm. */
export function handOutline(hand: Hand, wrist = true): Pt[] {
  const { parts, heart = [] } = poseOf(hand.gesture);
  const points = [...(wrist ? [WRIST] : []), heart, ...parts].flatMap((part) => part.filter((_, i) => i % 5 === 0));
  const grown = points.map(([x, y]): Pt => [x * GROW, y * GROW]);
  return turned(moved(hand.thumbRight ? grown : mirrored(grown), 0, PALM), leanOf(hand));
}

/** Draws one hand around the wrist. The transform must already sit at the wrist. */
export function drawHand(brush: Brush, skin: Rgb, { gesture, thumbRight }: Hand): void {
  brush.placed(0, 0, 0, !thumbRight, () => paint(brush, skinTones(skin), poseOf(gesture), GROW));
}

/**
 * A whole hand hanging out of the cuff of a sleeve that is not raised. It is painted before the body,
 * which then covers the wrist. Never a stump: fingers and thumb always show.
 */
export function drawRestingHand(brush: Brush, skin: Rgb, side: 1 | -1): void {
  // Upside down the fingers point at the floor, and the thumb of the pose, on the right, ends up towards the body.
  brush.placed(REST_WRIST[0] * side, REST_WRIST[1], Math.PI, side < 0, () => paint(brush, skinTones(skin), REST, REST_SCALE));
}

function paint(brush: Brush, tones: SkinTones, { parts, creases, heart }: Pose, scale: number): void {
  brush.ctx.scale(scale, scale);
  // First everything as one dark silhouette, then the skin on top: a clean line around the whole hand.
  for (const part of [WRIST, ...parts]) brush.outline(part, 2.9, tones.ink, 1);
  brush.fill(WRIST, tones.base);
  for (const part of parts) {
    brush.outline(part, 1.5, tones.ink, 0.5);
    brush.fill(part, tones.base);
  }
  brush.glow(0, -7, 15, 11, tones.light, 0.45);
  for (const part of parts) {
    const tip = part[CAPSULE_POINTS / 4 - 0.5] ?? [0, 0];
    if (part.length === CAPSULE_POINTS) brush.inside(part, () => brush.glow(tip[0], tip[1] + 1, 6.5, 6.5, tones.blush, 0.4));
  }
  brush.glow(2, 4, 14, 7, tones.shade, 0.5);
  brush.lines(creases, 1, { color: tones.crease, alpha: 0.6, taper: [0, 1, 0] });
  if (heart) {
    brush.fill(heart, HEART);
    brush.outline(heart, 1.1, tones.ink, 0.9);
  }
}
