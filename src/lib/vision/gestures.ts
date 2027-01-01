import type { Hand } from '../../types';
import type { HandEvidence, Point } from './evidence';
import type { FaceFrame } from './faceFrame';
import { armLength, foldOf, measureHand, palmLength, readHand } from './pose';

/**
 * Poses that need more than one hand by itself: a heart made with two hands, palms pressed together, a
 * finger on the lips and a hand that holds the cheek or the chin. Returns the hands of every person.
 */
export function readHands(evidence: HandEvidence[], frames: FaceFrame[]): Hand[][] {
  const owned: { hands: Hand[]; far: number }[][] = frames.map(() => []);
  const left = new Set(evidence);
  evidence.forEach((one, i) => {
    for (const other of evidence.slice(i + 1)) {
      const gesture = left.has(one) && left.has(other) ? readPair(one, other) : null;
      if (!gesture) continue;
      const hands = [one, other].sort((a, b) => wristOf(a).x - wristOf(b).x).map((hand) => measureHand(hand, gesture));
      const { owner, far } = ownerOf(middleOf(hands), frames);
      if (owner < 0) continue;
      left.delete(one);
      left.delete(other);
      // A pose with both hands goes before anything else that was seen.
      owned[owner]!.push({ hands, far: far - 10 });
    }
  });
  for (const one of left) {
    const greeting = measureHand(one, 'pray');
    const seen = readHand(one);
    const { owner, far } = ownerOf(seen ?? greeting, frames);
    if (owner < 0) continue;
    if (isGreeting(one, frames[owner]!)) {
      // The hidden hand mirrors the one that was seen.
      const hidden = { ...greeting, x: 2 * one.points[12]!.x - greeting.x, angle: -greeting.angle, thumbRight: !greeting.thumbRight };
      owned[owner]!.push({ hands: [greeting, hidden].sort((a, b) => a.x - b.x), far: far - 10 });
      continue;
    }
    const hand = touchOf(one, seen, frames[owner]!) ?? seen;
    if (hand) owned[owner]!.push({ hands: [hand], far });
  }
  return owned.map((list) => {
    const [first, second] = list.sort((a, b) => a.far - b.far);
    if (!first || first.hands.length === 2) return first?.hands ?? [];
    return second ? [...first.hands, ...second.hands] : first.hands;
  });
}

export function ownerOf(hand: Hand, frames: FaceFrame[]): { owner: number; far: number } {
  let [owner, far] = [-1, Infinity];
  frames.forEach((frame, person) => {
    const distance = armLength(hand, frame);
    if (distance < far) [owner, far] = [person, distance];
  });
  return { owner, far };
}

const middleOf = ([one, other]: Hand[]): Hand => ({ ...one!, x: (one!.x + other!.x) / 2, y: (one!.y + other!.y) / 2 });
const wristOf = ({ points }: HandEvidence): Point => points[0]!;
const between = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Whether a hand is half of a sign that takes two. The other half may be one of the others or hidden behind it. */
export const makesSign = (hand: HandEvidence, others: HandEvidence[], frame: FaceFrame): boolean =>
  isGreeting(hand, frame) || others.some((other) => other !== hand && readPair(hand, other) !== null);

/** Two hands that meet at the tips of the index fingers and of the thumbs make a heart, two palms together a greeting. */
function readPair(one: HandEvidence, other: HandEvidence): 'heart' | 'pray' | null {
  const palm = (palmLength(one) + palmLength(other)) / 2;
  if (Math.min(palmLength(one), palmLength(other)) < palm * 0.6) return null;
  const apart = (point: number): number => between(one.points[point]!, other.points[point]!) / palm;
  const [wrists, indexes, thumbs] = [apart(0), apart(8), apart(4)];
  if (wrists > 1.5 && Math.min(indexes, thumbs) < 0.6 && Math.max(indexes, thumbs) < 2) {
    const [left, right] = [one, other].sort((a, b) => wristOf(a).x - wristOf(b).x) as [HandEvidence, HandEvidence];
    // The tips lie between the wrists. With crossed or stacked arms they do not.
    const isInside = [one, other].every(({ points }) => [4, 8].every((tip) => points[tip]!.x > wristOf(left).x && points[tip]!.x < wristOf(right).x));
    const isLevel = Math.abs(wristOf(one).y - wristOf(other).y) < palm * 0.9;
    // The thumbs hide behind the fingers more often, so they may seem apart when the hands lean towards each other.
    const isLeaning = indexes < 0.6 && [measureHand(left, 'heart').angle, -measureHand(right, 'heart').angle].every((lean) => lean > 0 && lean < 1.3);
    // The index fingers make the top of the heart. Folded or crossed hands hang the other way round.
    const height = (tip: number): number => (one.points[tip]!.y + other.points[tip]!.y) / 2;
    const isUpright = height(4) - height(8) > palm * (isLeaning ? -0.75 : -0.5);
    const isMeeting = Math.max(indexes, thumbs) < 1.5 || isLeaning;
    return isInside && isLevel && isUpright && isMeeting && [one, other].every(isCurved) ? 'heart' : null;
  }
  const isFlat = [one, other].every((hand) => foldOf(hand).every((finger) => finger > 0.93) && Math.abs(measureHand(hand, 'pray').angle) < 0.8);
  return wrists < 1.3 && indexes < 0.8 && isFlat ? 'pray' : null;
}

/**
 * Palms that are pressed together hide each other and pass for one hand, seen from its edge: narrow, with
 * straight fingers side by side, upright in the middle of the chest.
 */
function isGreeting(hand: HandEvidence, frame: FaceFrame): boolean {
  const { points } = hand;
  const palm = palmLength(hand);
  const { x, y, angle } = measureHand(hand, 'pray');
  const across = (i: number): number => (points[i]!.x * Math.cos(angle) + points[i]!.y * Math.sin(angle)) / palm;
  const tips = [8, 12, 16, 20].map(across);
  const isNarrow = Math.abs(across(5) - across(17)) < 0.45 && Math.max(...tips) - Math.min(...tips) < 0.4;
  if (!isNarrow || Math.abs(angle) > 0.5 || foldOf(hand).some((finger) => finger < 0.97)) return false;
  const [palmU, palmV] = frame.toHead(x, y);
  const [tipU, tipV] = frame.toHead(points[12]!.x, points[12]!.y);
  return Math.abs(tipU) < 0.2 && Math.abs(palmU) < 0.4 && tipV > 0.3 && palmV > 0.75 && palmV - tipV > 0.3;
}

/** In a heart the thumb and the index finger part from each other. Hands that hold a phone between them pinch it. */
const isCurved = (hand: HandEvidence): boolean => between(hand.points[4]!, hand.points[8]!) > palmLength(hand) * 0.1;

/** A hand on the own face, or null when it is somewhere else. */
function touchOf(evidence: HandEvidence, seen: Hand | null, frame: FaceFrame): Hand | null {
  const [u, v] = frame.toHead(evidence.points[8]!.x, evidence.points[8]!.y);
  const isPointing = seen?.gesture === 'point' || (foldOf(evidence)[0]! > 0.93 && foldOf(evidence)[2]! < 0.72);
  if (isPointing && Math.abs(u) < 0.2 && v > -0.02 && v < 0.42) return measureHand(evidence, 'shh');
  // Any other clear sign beside the face stays what it is.
  if (seen && seen.gesture !== 'open' && seen.gesture !== 'fist') return null;

  const { x, y, angle } = measureHand(evidence, 'open');
  const [palmU, palmV] = frame.toHead(x, y);
  const highest = Math.min(...evidence.points.map((point) => frame.toHead(point.x, point.y)[1]));
  const nearest = Math.min(...evidence.points.map((point) => Math.abs(frame.toHead(point.x, point.y)[0])));
  // It has to reach the face, and a hand that waves beside it does not.
  if (nearest > 0.5 || highest > 0.52 || palmV < -0.05) return null;
  if (Math.abs(palmU) < 0.32 && palmV > 0.4 && palmV < 1) return measureHand(evidence, 'chin');
  // On a cheek it stays on its own side and does not point away. In front of the face it holds a phone or waves at the camera.
  const side = Math.sign(palmU);
  const isOnCheek = Math.abs(palmU) < 0.8 && palmV < 0.85 && u * side > 0.1 && angle * side < 0.85;
  return isOnCheek ? measureHand(evidence, 'cheek') : null;
}
