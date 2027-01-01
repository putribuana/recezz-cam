import type { Expression, Hand, Pose } from '../../types';
import type { FaceEvidence, HandEvidence, Point } from './evidence';
import { type FaceFrame, faceFrame } from './faceFrame';
import { readLips } from './mouth';

/* ---------- Face ---------- */

export function readPose(face: FaceEvidence, hands: Hand[]): Pose {
  const { cx, cy, w, h, roll, yaw } = faceFrame(face.points);
  return { face: { cx, cy, w, h }, roll, yaw, expression: readExpression(face), hands };
}

/** On faces smaller than this the eyelids cannot be told apart. */
const SMALLEST_READABLE_FACE = 0.1;

/**
 * The scores name the person's own left and right. The photo is not mirrored, so
 * the person's right eye is on the left of the picture.
 */
export function readExpression(face: FaceEvidence): Expression {
  const { points, shapes } = face;
  const gap = (p: number, q: number) => length3(points[p]!, points[q]!);
  const score = (name: string) => shapes[name] ?? 0;
  const pair = (name: string) => (score(`${name}Left`) + score(`${name}Right`)) / 2;
  const width = faceFrame(points).w;
  const lipGap = gap(13, 14) / gap(61, 291);

  const eyes = width < SMALLEST_READABLE_FACE ? { leftEyeClosed: false, rightEyeClosed: false } : readEyes(
    { gap: gap(159, 145) / gap(33, 133), blink: score('eyeBlinkRight') },
    { gap: gap(386, 374) / gap(263, 362), blink: score('eyeBlinkLeft') },
  );
  return {
    mouth: readMouth(pair('mouthSmile'), lipGap, readLips(face)),
    mouthOpen: Math.min(1, Math.max(lipGap / 0.8, score('jawOpen') / 0.8)),
    ...eyes,
    // Many people have high brows at rest, so the inner and the outer ends both have to go up.
    browsUp: score('browInnerUp') > 0.5 && pair('browOuterUp') > 0.5,
  };
}

function readMouth(smile: number, lipGap: number, lips: ReturnType<typeof readLips>): Expression['mouth'] {
  if (lips) return lips;
  if (lipGap > 0.45 && smile < 0.5) return 'open';
  if (smile > 0.35) return lipGap > 0.1 ? 'grin' : 'smile';
  if (lipGap > 0.2) return 'open';
  return smile > 0.15 ? 'smile' : 'neutral';
}

interface Eye { gap: number; blink: number }

/** Narrow eyes are not closed eyes, so the lids have to meet. One eye only counts as a wink when the other is clearly open. */
function readEyes(left: Eye, right: Eye): Pick<Expression, 'leftEyeClosed' | 'rightEyeClosed'> {
  const closed = (eye: Eye) => eye.gap < 0.12 && eye.blink > 0.35;
  const [l, r] = [closed(left), closed(right)];
  if (l === r) return { leftEyeClosed: l, rightEyeClosed: r };
  const other = l ? right : left;
  const isWink = other.gap > 0.18;
  return isWink ? { leftEyeClosed: l, rightEyeClosed: r } : { leftEyeClosed: true, rightEyeClosed: true };
}

/* ---------- Hands ---------- */

const WRIST = 0;
const PALM = [0, 5, 9, 13, 17];
const MIDDLE_BASE = 9;
const MIDDLE_TIP = 12;
const THUMB = { base: 2, tip: 4 };
/** Base, middle joint and tip of the index, middle, ring and little finger. */
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]] as const;
/** A flat hand is this much longer than the palm. Used when the fingers are bent. */
const HAND_PER_PALM = 1.9;

/** Turns hand points into a gesture. Returns null for hands that just hang there or hold something. */
export function readHand(evidence: HandEvidence): Hand | null {
  const gesture = readGesture(evidence);
  return gesture && measureHand(evidence, gesture);
}

export const palmLength = ({ points }: HandEvidence): number => length3(points[MIDDLE_BASE]!, points[WRIST]!);

/** For the index, middle, ring and little finger: 1 when it is a straight line, near 0.3 when it is folded. */
export const foldOf = ({ points }: HandEvidence): number[] => FINGERS.map(([base, joint, tip]) => {
  const along = length3(points[base]!, points[joint]!) + length3(points[joint]!, points[tip]!);
  return length3(points[base]!, points[tip]!) / along;
});

/** Where a hand is, how large and how it leans. */
export function measureHand({ points }: HandEvidence, gesture: Hand['gesture']): Hand {
  const wrist = points[WRIST]!;
  const palmUp = minus(points[MIDDLE_BASE]!, wrist);
  // The angle is that of whatever is raised: the thumb, the pointing finger or the whole hand.
  const raised = gesture === 'thumb' ? minus(points[THUMB.tip]!, points[THUMB.base]!) : gesture === 'point' || gesture === 'corner' ? minus(points[8]!, points[5]!) : palmUp;
  const angle = Math.atan2(raised.x, -raised.y);

  const center = PALM.map((i) => points[i]!).reduce((sum, p) => ({ x: sum.x + p.x / PALM.length, y: sum.y + p.y / PALM.length }), { x: 0, y: 0 });
  const fromCenter = minus(points[THUMB.base]!, center);
  return {
    gesture,
    x: center.x,
    y: center.y,
    size: Math.max(length3(points[MIDDLE_BASE]!, wrist) * HAND_PER_PALM, Math.hypot(points[MIDDLE_TIP]!.x - wrist.x, points[MIDDLE_TIP]!.y - wrist.y)),
    angle,
    // Seen with the hand turned upright, because that is how it is drawn.
    thumbRight: fromCenter.x * Math.cos(angle) + fromCenter.y * Math.sin(angle) > 0,
  };
}

/**
 * The recogniser misses tilted hands and takes crossed arms for a raised thumb,
 * so the shape of the fingers decides. It is only asked about the flat hand and
 * the fist, which look the same as a hand at rest.
 */
function readGesture(evidence: HandEvidence): Hand['gesture'] | null {
  const { points, gesture, score } = evidence;
  const palm = palmLength(evidence);
  const [index, middle, ring, little] = foldOf(evidence) as [number, number, number, number];
  const pinch = length3(points[THUMB.tip]!, points[8]!) / palm;
  const straight = (finger: number) => finger > 0.93;
  const folded = (finger: number) => finger < 0.72;
  const isNamed = (name: string) => gesture === name && score > 0.5;

  if (pinch < 0.35 && Math.min(middle, ring, little) > 0.86) return 'ok';
  if (straight(little) && folded(index) && folded(middle) && folded(ring) && pinch > 0.9) return 'call';
  // Before the other signs of a stretched index finger, because those do not look where the thumb is.
  if (isFingerHeart(evidence)) return 'finger-heart';
  const pointing = minus(points[8]!, points[5]!);
  const isUpright = Math.abs(Math.atan2(pointing.x, -pointing.y)) < 0.9;
  const thumbOut = length3(points[THUMB.tip]!, points[10]!) / palm;
  if (index > 0.97 && Math.max(middle, ring) < 0.86 && little < 0.93 && thumbOut > 0.7 && pinch > 1.35 && isUpright) return 'corner';
  if (folded(ring)) {
    const gapBetweenTips = length3(points[8]!, points[12]!) / palm;
    if (straight(index) && straight(middle) && folded(little)) return gapBetweenTips > 0.3 ? 'victory' : null;
    if (straight(index) && folded(middle)) return straight(little) ? 'love' : folded(little) ? 'point' : null;
    if (folded(index) && folded(middle) && folded(little)) {
      const thumb = minus(points[THUMB.tip]!, points[THUMB.base]!);
      const isUp = Math.abs(Math.atan2(thumb.x, -thumb.y)) < 0.8;
      const rises = (Math.min(points[5]!.y, points[6]!.y) - points[THUMB.tip]!.y) / palm;
      if (isUp && rises > 0.5) return 'thumb';
      return isNamed('Closed_Fist') ? 'fist' : null;
    }
  }
  const palmUp = minus(points[MIDDLE_BASE]!, points[WRIST]!);
  const isRaised = Math.abs(Math.atan2(palmUp.x, -palmUp.y)) < 1.2;
  return isNamed('Open_Palm') && isRaised ? 'open' : null;
}

/**
 * The index finger is stretched, reaches further than the folded middle finger, and the thumb goes up along it
 * instead of resting on the folded fingers as it does in a pointing hand. Then the two cross and both tips stick
 * out, or, where the thumb is hidden behind the finger, the tips are close together. Tips that hold a stick, a cup
 * or a microphone only touch, and the index finger is then as curled as its neighbour.
 */
function isFingerHeart(evidence: HandEvidence): boolean {
  const { points } = evidence;
  const palm = palmLength(evidence);
  const [base, tip, thumb] = [points[5]!, points[8]!, points[THUMB.tip]!];
  const reach = length3(tip, base);
  const isUp = points[WRIST]!.y - Math.max(tip.y, thumb.y) > palm * 0.8;
  const isStretched = foldOf(evidence)[0]! > 0.9 && reach > length3(points[MIDDLE_TIP]!, points[MIDDLE_BASE]!) * 1.1;
  const isThumbFree = [10, 11, 12].every((joint) => apart(points[joint]!, thumb) > palm * 0.25);
  if (!isUp || !isStretched || !isThumbFree) return false;

  const length = apart(tip, base);
  const cross = crossingOf(points, [2, 3, 4], [5, 6, 7, 8]);
  if (cross && Math.min(apart(cross, thumb), apart(cross, tip)) > length * 0.1) return true;
  return reach > palm && apart(tip, thumb) < length * 0.7;
}

/** Where two lines through hand points cross in the picture. */
function crossingOf(points: readonly Point[], one: number[], other: number[]): Place | null {
  for (const [a, b] of piecesOf(points, one)) {
    for (const [c, d] of piecesOf(points, other)) {
      const [first, second, between] = [minus(b, a), minus(d, c), minus(c, a)];
      const turn = first.x * second.y - first.y * second.x;
      const alongFirst = (between.x * second.y - between.y * second.x) / turn;
      const alongSecond = (between.x * first.y - between.y * first.x) / turn;
      if ([alongFirst, alongSecond].every((share) => share >= 0 && share <= 1)) return { x: a.x + first.x * alongFirst, y: a.y + first.y * alongFirst };
    }
  }
  return null;
}

const piecesOf = (points: readonly Point[], line: number[]): [Point, Point][] => line.slice(1).map((end, i) => [points[line[i]!]!, points[end]!]);

/** Distance from the shoulders to the hand in face heights, or Infinity when the hand cannot be this person's. */
export function armLength(hand: Hand, frame: FaceFrame): number {
  const relativeSize = hand.size / frame.h;
  if (relativeSize < 0.35 || relativeSize > 2.2) return Infinity;
  const far = Math.hypot(hand.x - frame.chin.x, hand.y - (frame.chin.y + frame.h * 0.4)) / frame.h;
  return far > 3.2 ? Infinity : far;
}

type Place = Pick<Point, 'x' | 'y'>;
const minus = (p: Place, q: Place): Place => ({ x: p.x - q.x, y: p.y - q.y });
const apart = (p: Place, q: Place): number => Math.hypot(p.x - q.x, p.y - q.y);
const length3 = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
