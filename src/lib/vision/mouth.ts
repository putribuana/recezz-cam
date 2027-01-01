import type { FaceEvidence, Point } from './evidence';
import { faceFrame, POINT } from './faceFrame';
import { averageColor, type PersonView } from './personView';

/** The outer and the inner edge of both lips in the middle, the corners of the mouth and a cheek. */
const LIPS = { top: 0, upper: 13, lower: 14, bottom: 17, left: 61, right: 291 } as const;
const CHEEK = 50;

/* ---------- Kissing and sulking ---------- */

/** Smaller faces do not show what the brows and the chin do. */
const SMALLEST_SULK = 0.1;

/** All in widths of the mouth, but `narrow` in widths of the face. `droop` says how far the corners hang below the middle. */
interface Lips { narrow: number; upper: number; lower: number; gap: number; droop: number }

/**
 * Lips that are pushed forward make a kiss, or a pout when the corners of the mouth hang. People also sulk without
 * pushing the lips far, and then the chin or the brows tell it. A thick lower lip does not: many people have one.
 */
export function readLips(face: FaceEvidence): 'pucker' | 'pout' | null {
  const lips = measureLips(face.points);
  if (isPushedForward(face, lips)) return isHanging(lips) ? 'pout' : 'pucker';
  return isSulking(face, lips) ? 'pout' : null;
}

/** `droop` is measured along the face in space, because a nod moves the corners up or down in the picture. */
function measureLips(points: readonly Point[]): Lips {
  const at = (i: number): Point => points[i]!;
  const width = apart(at(LIPS.left), at(LIPS.right));
  const [top, chin] = [at(POINT.forehead), at(POINT.chin)];
  const down = ({ x, y, z }: Point): number => ((x - top.x) * (chin.x - top.x) + (y - top.y) * (chin.y - top.y) + (z - top.z) * (chin.z - top.z)) / apart(top, chin);
  return {
    narrow: width / faceFrame(points).w,
    upper: apart(at(LIPS.top), at(LIPS.upper)) / width,
    lower: apart(at(LIPS.lower), at(LIPS.bottom)) / width,
    gap: apart(at(LIPS.upper), at(LIPS.lower)) / width,
    droop: (down(at(LIPS.left)) + down(at(LIPS.right)) - down(at(LIPS.upper)) - down(at(LIPS.lower))) / 2 / width,
  };
}

/**
 * A kiss makes the mouth narrow and the lips tall. Some lips are tall at rest and some mouths are narrow at rest, so
 * only the sum decides. For a mouth that is hidden the model guesses a narrow one, but with its lips rolled in.
 */
function isPushedForward({ shapes }: FaceEvidence, { narrow, lower }: Lips): boolean {
  const score = shapes['mouthPucker'] ?? 0;
  // The score is nearly always close to 0 or to 1, and this spreads both ends.
  const pucker = Math.log((score + 0.02) / (1.02 - score));
  return pucker * 0.34 + lower * 12.8 - narrow * 14.9 - (shapes['mouthRollLower'] ?? 0) * 3 > -0.7;
}

/** The corners of a kiss stay level, or its lips are so tall that the mouth is nearly round. */
const isHanging = ({ droop, upper, lower, gap }: Lips): boolean => gap < 0.12 && lower < 0.31 && droop + (lower / upper - 1.15) * 0.2 > 0.07;

function isSulking({ points, shapes }: FaceEvidence, { gap, droop }: Lips): boolean {
  const score = (name: string) => shapes[name] ?? 0;
  const pair = (name: string) => (score(`${name}Left`) + score(`${name}Right`)) / 2;
  const { w } = faceFrame(points);
  const isRolledIn = pair('mouthPress') > 0.12 || score('mouthRollLower') > 0.15;
  if (w < SMALLEST_SULK || gap > 0.12 || pair('mouthSmile') > 0.08 || isRolledIn) return false;
  const chinPushesUp = score('mouthShrugLower') > 0.55 && score('mouthShrugUpper') > 0.52;
  const browsComeDown = pair('browDown') > 0.67 && droop > 0.06;
  return chinPushesUp || browsComeDown;
}

const apart = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

/* ---------- Tongue ---------- */

/** On smaller faces the mouth is only a few pixels wide. */
const SMALLEST_TONGUE = 0.14;

/** An open mouth is dark inside and teeth have no tint. A tongue is as light as skin and redder, down to the lower lip. */
export function readTongue(view: PersonView): boolean {
  const { face: { points }, frame, size } = view;
  const [upper, lower, left, right] = [points[LIPS.upper]!, points[LIPS.lower]!, points[LIPS.left]!, points[LIPS.right]!];
  const gap = Math.hypot(upper.x - lower.x, upper.y - lower.y) / Math.hypot(left.x - right.x, left.y - right.y);
  if (frame.w < SMALLEST_TONGUE || gap < 0.25) return false;

  const colorAt = (x: number, y: number) => {
    const [l, a] = averageColor(view, x * size, y * size, 1);
    return { light: l, red: a / Math.max(0.05, l) };
  };
  const inside = (share: number) => colorAt(upper.x + (lower.x - upper.x) * share, upper.y + (lower.y - upper.y) * share);
  const cheek = colorAt(points[CHEEK]!.x, points[CHEEK]!.y);
  const [middle, front] = [inside(0.5), inside(0.85)];
  return Math.min(middle.light, front.light) > cheek.light * 0.52
    && middle.red > Math.max(0.09, cheek.red * 0.85) && front.red > cheek.red * 1.15;
}
