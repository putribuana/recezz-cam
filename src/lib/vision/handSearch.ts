import type { GestureRecognizer } from '@mediapipe/tasks-vision';
import { type Evidence, type HandEvidence, PART } from './evidence';
import type { FaceFrame } from './faceFrame';
import { enlarge, type Picture } from './faceSearch';
import { makesSign, ownerOf } from './gestures';
import { measureHand, palmLength } from './pose';

type Mask = Pick<Evidence, 'size' | 'rows' | 'classes'>;

/** Every closer look takes time, so only the people in front get them. */
const MOST_PEOPLE = 3;
const LOOK_SIZE = 512;

/** Side of the square and how far its top lies above the chin, both in face widths. The most useful look comes first. */
const LOOKS = [
  { side: 3.6, above: 0.5, mirrored: true },
  { side: 2.6, above: 0.1, mirrored: true },
  { side: 3.6, above: 0.5, mirrored: false },
];

/**
 * Finds the hands in a photo. Of two hands that touch, the detector often sees only one or none. It judges
 * the same hands differently when they are larger and mirrored, so the chest gets a few more looks.
 */
export function findHands(recognizer: GestureRecognizer, photo: Picture, mask: Mask, frames: FaceFrame[]): HandEvidence[] {
  let hands = recognize(recognizer, photo);
  frames.slice(0, MOST_PEOPLE).forEach((frame, person) => {
    if (!hasSkinOnChest(mask, frame)) return;
    LOOKS.forEach(({ side, above, mirrored }, round) => {
      const own = hands.filter((hand) => ownerOf(measureHand(hand, 'open'), frames).owner === person);
      // After two looks without any hand there is none.
      if (isSettled(own, frame) || (round === 2 && own.length === 0)) return;
      const spot = { x: frame.chin.x, y: frame.chin.y + (side / 2 - above) * frame.w };
      hands = joinHands(hands, recognizeCloser(recognizer, photo, spot, side * frame.w, mirrored), frame);
    });
  });
  return hands;
}

/** Hands that are not there cannot be missed, and most people keep theirs out of the photo. */
function hasSkinOnChest({ size, rows, classes }: Mask, frame: FaceFrame): boolean {
  const skin = frame.w * frame.h * size * size * 0.04;
  let seen = 0;
  for (let y = Math.max(0, Math.round((frame.chin.y + frame.h * 0.25) * size)); y < rows; y++) {
    for (let x = Math.max(0, Math.round((frame.chin.x - frame.w * 1.4) * size)); x < Math.min(size, (frame.chin.x + frame.w * 1.4) * size); x++) {
      if (classes[y * size + x] === PART.bodySkin && ++seen > skin) return true;
    }
  }
  return false;
}

/** Two hands that are close to each other are about to make a sign, so without one they were not seen well. */
function isSettled(hands: HandEvidence[], frame: FaceFrame): boolean {
  if (hands.some((hand) => makesSign(hand, hands, frame))) return true;
  return hands.length > 1 && !hands.some((hand, i) => hands.slice(i + 1).some((other) => gapBetween(hand, other) < 3.5));
}

/** Adds the hands that are new. Those that make a sign together replace what was seen in their place before. */
export function joinHands(known: HandEvidence[], closer: HandEvidence[], frame: FaceFrame): HandEvidence[] {
  const isNewTo = (others: HandEvidence[]) => (hand: HandEvidence): boolean => others.every((other) => gapBetween(hand, other) > 1);
  const signed = closer.filter((hand) => makesSign(hand, closer, frame));
  if (signed.length > 0) return [...known.filter(isNewTo(signed)), ...signed];
  return [...known, ...closer.filter(isNewTo(known))];
}

/** Between the middles of two palms, in palm lengths. */
function gapBetween(one: HandEvidence, other: HandEvidence): number {
  const [p, q] = [measureHand(one, 'open'), measureHand(other, 'open')];
  return Math.hypot(p.x - q.x, p.y - q.y) / Math.max(palmLength(one), palmLength(other));
}

function recognizeCloser(recognizer: GestureRecognizer, photo: Picture, spot: { x: number; y: number }, wanted: number, mirrored: boolean): HandEvidence[] {
  const { canvas, left, top, side } = enlarge(photo, spot, wanted, LOOK_SIZE, mirrored);
  return recognize(recognizer, canvas).map((hand) => ({
    ...hand,
    points: hand.points.map(({ x, y, z }) => ({ x: left + (mirrored ? 1 - x : x) * side, y: top + y * side, z: z * side })),
  }));
}

function recognize(recognizer: GestureRecognizer, image: Picture): HandEvidence[] {
  const seen = recognizer.recognize(image);
  return seen.landmarks.map((points, i) => {
    const best = seen.gestures[i]?.[0];
    return { points, gesture: best?.categoryName ?? 'None', score: best?.score ?? 0 };
  });
}
