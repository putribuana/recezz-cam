import type { Hand, Person, Size } from '../../types';
import { mirrored, moved, turned, type Pt, type Shape } from './geometry';
import { HALVES, handOutline } from './hands';
import { CHIN, extentOf, onUprightHead, PIVOT, tiltOf } from './head';
import type { PlacedHand, Seat } from './layout';
import { armTo, courseOf, FOLDED, SHOULDER, wristOf } from './sleeves';

/** The longest natural arm of these short bodies in units, from the shoulder to the wrist. */
const LONGEST_ARM = 150;
/** A hand never sinks below this, or the forearm would get so short that the elbow looks like a stump. */
const LOWEST_PALM = 118;
/** Photo distances from the face to a hand, in face widths, become units with these. */
const PER_FACE: Pt = [145, 130];
/** Half a sleeve with its line. */
const SLEEVE = 19;
/** White or cloth that stays between a hand and what it must not touch. */
const AIR = 4;
/** Two palms closer than this are hands that overlap. */
const PALMS_APART = 74;
/** Where a scarf or short hair ends, below the middle of the head. */
const HEAD_ENDS = 113;

/** Small steps away from a point to everywhere an arm may reach, the nearest first. */
const STEPS: Pt[] = Array.from({ length: 75 * 75 }, (_, i): Pt => [((i % 75) - 37) * 8, (Math.floor(i / 75) - 37) * 8])
  .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** Where two hands of one person meet, in body units: in front of the chest, right below the chin. */
const MEETING = { heart: [0, 134], pray: [0, 134] } satisfies Record<string, Pt>;
/** Where a hand touches the own face, on the right-hand side: the palm in units of the upright head, and how it leans. */
const TOUCHING = {
  cheek: { palm: [92, 66], lean: -0.32 },
  chin: { palm: [27, 101], lean: -0.12 },
  shh: { palm: [8.4, 104], lean: 0 },
} satisfies Record<string, { palm: Pt; lean: number }>;

type Meeting = keyof typeof MEETING;
type Touching = keyof typeof TOUCHING;
export const isPair = (gesture: Hand['gesture']): gesture is Meeting => gesture in MEETING;
const isTouching = (gesture: Hand['gesture']): gesture is Touching => gesture in TOUCHING;
/** The hands of this person on one side that a neighbour there has to make room for: free ones beside the head, or one on the cheek. */
export const handsBeside = ({ pose: { face, hands } }: Person, side: 1 | -1): 'free' | 'cheek' | null => {
  const here = hands.slice(0, 2).filter(({ gesture, x }) => (x - face.cx) * side > 0 && !isPair(gesture));
  return here.some(({ gesture }) => !isTouching(gesture)) ? 'free' : here.some(({ gesture }) => gesture === 'cheek') ? 'cheek' : null;
};

/** A raised arm in pixels of the picture. */
interface Raised {
  palm: Pt;
  /** The middle line of the sleeve. */
  sleeve: Pt[];
}

/**
 * Hands stay as near to their place in the photo as they can while the whole hand is in sight: inside the
 * picture, off every face, not covered by anybody in front, and on an arm of natural length that crosses no
 * face. A hand without such a place is left out and its arm hangs down. Hands that touch each other or the own
 * face have one fixed place instead. `seats` run from back to front.
 */
export function placeHands(seats: Seat[], size: Size): void {
  const raised: Raised[] = [];
  // Whoever stands behind makes room for the arms in front.
  for (const seat of seats.slice().reverse()) {
    const { person, x, unit } = seat;
    const { lean, lift } = tiltOf(person.pose);
    const sides = new Set<number>();
    const sleeveTo = (hand: Hand, palm: Pt): Pt[] => inPicture(courseOf(armTo(hand, palm, x - lean * unit, unit, size.w)), seat);
    const raise = (hand: Hand, palm: Pt): void => {
      sides.add(sideOf(palm));
      raised.push({ palm: inPicture([palm], seat)[0] ?? palm, sleeve: sleeveTo(hand, palm) });
      seat.hands.push({ hand, palm: [palm[0] - lean, palm[1] - lift] });
    };
    // The two hands of one person may be as close together as these poses need, so only others are in the way.
    const others = raised.slice();
    for (const group of fixedHands(seat)) {
      // The own face is no obstacle here, and the edge of the picture may cut the wrist, as it does in the photo.
      const fits = group.every(({ hand, palm }) =>
        !sides.has(sideOf(palm))
        && isWhole(inPicture([palm], seat), inPicture(moved(handOutline(hand, false), ...palm), seat), seat, seats, others, size, true)
        && isClear(sleeveTo(hand, palm), seat, seats));
      if (fits) group.forEach(({ hand, palm }) => raise(hand, palm));
    }
    for (const hand of person.pose.hands.slice(0, 2)) {
      if (isPair(hand.gesture) || isTouching(hand.gesture)) continue;
      const wish = wishedPalm(hand, seat);
      const side = sideOf(wish);
      if (sides.has(side)) continue;
      const outline = handOutline(hand);
      const reachable = moved(STEPS, ...wish).filter((palm) => sideOf(palm) === side && palm[1] <= LOWEST_PALM && armLength(hand, palm) <= LONGEST_ARM);
      // An arm with room to bend looks better than one that is folded against the shoulder.
      const isFree = (palm: Pt): boolean => armLength(hand, palm) >= FOLDED;
      const places = [...reachable.filter(isFree), ...reachable.filter((palm) => !isFree(palm))];
      const palm = places.find((place) =>
        isWhole(inPicture([place], seat), inPicture(moved(outline, ...place), seat), seat, seats, raised, size)
        && isClear(sleeveTo(hand, place), seat, seats));
      if (palm) raise(hand, palm);
    }
  }
}

/** Hands that touch something, each group as one: both hands of a heart are drawn or none. */
function fixedHands({ person: { pose } }: Seat): PlacedHand[][] {
  const hands = pose.hands.slice(0, 2);
  const [first] = hands;
  if (first && isPair(first.gesture)) {
    const { palm: [px, py], lean } = HALVES[first.gesture];
    const [x, y] = MEETING[first.gesture];
    return [([-1, 1] as const).map((side) => ({
      hand: { ...first, angle: -side * lean, thumbRight: side < 0 },
      palm: [x - side * px, y + py],
    }))];
  }
  const { angle } = tiltOf(pose);
  return hands.flatMap((hand, i): PlacedHand[][] => {
    if (!isTouching(hand.gesture)) return [];
    const other = hands[1 - i];
    // Two hands on the face are on different sides, whatever the photo says about each of them.
    const side = hand.x === other?.x ? (i ? 1 : -1) : hand.x > (other && isTouching(other.gesture) ? other.x : pose.face.cx) ? 1 : -1;
    const { palm, lean } = TOUCHING[hand.gesture];
    const [place] = turned(side > 0 ? [palm] : mirrored([palm]), angle, [0, PIVOT]);
    return place ? [[{ hand: { ...hand, angle: side * lean + angle, thumbRight: side < 0 }, palm: place }]] : [];
  });
}

/** The palm as the photo has it, in units of the drawn body, but no further away than the arm is long. */
function wishedPalm(hand: Hand, { person: { pose } }: Seat): Pt {
  const { cx, cy, w } = pose.face;
  const { lean, lift } = tiltOf(pose);
  const palm: Pt = [((hand.x - cx) / w) * PER_FACE[0] + lean, ((hand.y - cy) / w) * PER_FACE[1] + lift];
  const back = Math.max(0, 1 - LONGEST_ARM / armLength(hand, palm));
  const [wrist, shoulder] = [wristOf(hand, palm), shoulderOf(palm)];
  return [palm[0] - (wrist[0] - shoulder[0]) * back, Math.min(LOWEST_PALM, palm[1] - (wrist[1] - shoulder[1]) * back)];
}

const sideOf = ([x]: Pt): 1 | -1 => (x < 0 ? -1 : 1);
const shoulderOf = (palm: Pt): Pt => [SHOULDER[0] * sideOf(palm), SHOULDER[1]];

function armLength(hand: Hand, palm: Pt): number {
  const [wrist, shoulder] = [wristOf(hand, palm), shoulderOf(palm)];
  return Math.hypot(wrist[0] - shoulder[0], wrist[1] - shoulder[1]);
}

/** Is every part of the hand in the picture, off the faces and not covered by anybody in front? */
function isWhole(palm: Pt[], outline: Pt[], seat: Seat, seats: Seat[], raised: Raised[], size: Size, onOwnFace = false): boolean {
  const edge = size.w * 0.012;
  if (!outline.every(([x, y]) => x > edge && x < size.w - edge && y > edge && y < size.h)) return false;
  const inFront = seats.slice(seats.indexOf(seat) + 1);
  // The palm alone rules out most places, and quickly.
  for (const shape of [palm, outline]) {
    if (seats.some((other) => !(onOwnFace && other === seat) && isOnFace(shape, other, AIR)) || inFront.some((other) => isBehind(shape, other))) return false;
  }
  return !raised.some((other) => isNear(palm, [other.palm], PALMS_APART * seat.unit) || isNear(outline, other.sleeve, SLEEVE * seat.unit));
}

/** Does the sleeve stay off the faces of others, without vanishing behind a head on its way to the hand? */
function isClear(sleeve: Pt[], seat: Seat, seats: Seat[]): boolean {
  const inFront = seats.slice(seats.indexOf(seat) + 1);
  return !seats.some((other) => other !== seat && isOnFace(sleeve, other, SLEEVE)) && !inFront.some((other) => isBehindHead(sleeve, other));
}

const isNear = (shape: Shape, other: Shape, distance: number): boolean =>
  shape.some(([x, y]) => other.some(([ox, oy]) => Math.hypot(x - ox, y - oy) < distance));

/** Superellipses follow the full cheeks of a face and the dome of a scarf better than plain ovals. */
const inOval = (dx: number, dy: number, halfWidth: number, halfHeight: number): boolean =>
  Math.abs(dx / halfWidth) ** 3 + Math.abs(dy / halfHeight) ** 3 < 1;

/** Points around the middle of this body, in pixels of the picture. */
function inPicture(shape: Shape, { person, x, y, unit }: Seat): Pt[] {
  const { lean, lift } = tiltOf(person.pose);
  return shape.map(([px, py]): Pt => [x + (px - lean) * unit, y + (py - lift) * unit]);
}

/** The other way round: points of the picture in the units of this body. */
function onBody(shape: Shape, { person, x, y, unit }: Seat): Pt[] {
  const { lean, lift } = tiltOf(person.pose);
  return shape.map(([px, py]): Pt => [(px - x) / unit + lean, (py - y) / unit + lift]);
}

const onHead = (shape: Shape, seat: Seat): Pt[] => onUprightHead(onBody(shape, seat), tiltOf(seat.person.pose));

const isOnFace = (shape: Shape, seat: Seat, air: number): boolean =>
  onHead(shape, seat).some(([x, y]) => inOval(x, y, 100 + air, CHIN + air));

/** The whole head with its hair, hat or scarf. */
function isBehindHead(shape: Shape, seat: Seat): boolean {
  const { cover, hair } = seat.person.look;
  const { side, top } = extentOf(seat.person.look);
  // Hair that hangs down covers everything behind it to its tips.
  const hairEnds = cover === 'hijab' ? 0 : { bald: 0, short: 0, medium: 130, long: 220 }[hair.length];
  return onHead(shape, seat).some(([x, y]) =>
    inOval(x, y - (HEAD_ENDS - top) / 2, side, (HEAD_ENDS + top) / 2) || (Math.abs(x) < side && y > 0 && y < hairEnds));
}

/** The head, or the shoulders that widen into hanging sleeves. */
const isBehind = (shape: Shape, seat: Seat): boolean =>
  isBehindHead(shape, seat) || onBody(shape, seat).some(([x, y]) => y > 104 && Math.abs(x) < Math.min(114, 48 + (y - 104) * 0.9));
