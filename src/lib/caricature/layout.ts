import type { Hand, Person, Scene, Size } from '../../types';
import { frontRow } from './evenOut';
import { clamp, type Pt } from './geometry';
import { CHIN, extentOf } from './head';
import { handsBeside, isPair, placeHands } from './placeHands';
import { outlineOf, roomFor, spaceBetween, type Outline, type Side } from './spacing';

export interface Seat {
  person: Person;
  /** Middle of the head, in pixels of the picture. */
  x: number;
  y: number;
  /** Pixels per drawing unit; a face is 200 units wide. */
  unit: number;
  /** The photo reaches down to the hands at rest beside the hips, so the drawing does too. */
  toHips: boolean;
  hands: PlacedHand[];
}

export interface PlacedHand {
  hand: Hand;
  /** Middle of the palm in units around the middle of the head. */
  palm: Pt;
}

interface Measured {
  person: Person;
  outline: Outline;
}

/** Someone in a group before the size of the drawing is known. */
interface Member extends Measured {
  row: 0 | 1;
  /** How much lower than the highest place this head sits, in units. */
  drop: number;
  /** Higher numbers stand further in front. */
  depth: number;
  /** In units from the first person. */
  x: number;
}

/** Below the chin a body with its hanging hands needs this much room, or the hands would be cut off. */
const TO_HIPS = 230;
/** The least and the most that shows below the chin in a portrait: the shoulders, and a body without its hands. */
const PORTRAIT = [62, 195] as const;
/** Two hands that meet under the chin end this far below it, and the photo that shows them shows them whole. */
const PAIR_ENDS = 92;
/** The part of the picture that a group may fill, from side to side and from top to bottom. */
const FILL = [0.988, 0.97] as const;
/** Under a lot of white a group shows at most this much more of the bodies: half a face width in the photo, so a chest stays a chest. */
const MORE_BODY = 18;
/** When the height limits the size, a group uses the spare width to stand looser, up to this much. */
const LOOSER = 1.1;
/** Photo distances in face widths become units with this. A chibi head is a little more than twice as wide as the real face. */
const PER_FACE = 116;
/** With a hand raised on the outside of a group the arm needs this much room from the middle of the head, to bend freely. */
const HAND_REACH = 164;
/** With a hand between two people their heads stay this far apart, so a free one fits below their cheeks and one on a cheek stays off the other face. */
const HAND_GAP = { free: 242, cheek: 226 };
/** People side by side are at most this far above or below the middle, so all heads look level and all bodies end at the same place. */
const UNEVEN = 12;
/** How far below the back row the front row may sit. A larger step lets people stand closer together, a smaller one saves height. */
const ROW_STEPS = [180, 185, 190, 195, 200, 205, 210, 215];
/** Neighbours in different rows stand at least this far apart from side to side, so nobody hides behind anybody. */
const ROW_SHIFT = 100;

/**
 * How much of the body the photo shows below the chin, as the same stretch of a drawn body in units. A
 * photo that ends at the chest gives a drawing that ends at the chest. A real chest is one and a half face
 * widths below the chin and hanging hands are four and a half; on the short drawn body that is 102 and 205.
 */
export function bodyShown({ pose: { face, hands } }: Person, size: Size): number {
  const belowChin = (size.h / size.w - face.cy - face.h / 2) / face.w;
  const units = 50 + belowChin * 34.5;
  if (units > 205) return TO_HIPS;
  return clamp(units, Math.max(PORTRAIT[0], hands.some(({ gesture }) => isPair(gesture)) ? PAIR_ENDS : 0), PORTRAIT[1]);
}

/** Gives everyone a place, in the order in which they are painted: whole, and with every face in the clear. */
export function arrange(scene: Scene, size: Size): Seat[] {
  const [first] = scene;
  if (!first) return [];
  const seats = scene.length === 1 ? [seatAlone(first, size)] : seatTogether(scene, size);
  placeHands(seats, size);
  return seats;
}

/** One person alone fills the picture from a little air above the hair down to where the photo cuts the body. */
function seatAlone(person: Person, size: Size): Seat {
  const { side, top } = extentOf(person.look);
  const { face } = person.pose;
  const margin = size.w * 0.03;
  const body = bodyShown(person, size);
  // The top of the hair is about a fifth of a face above the hairline.
  const air = clamp(face.cy - face.h * 0.7, 0.04, 0.1) * size.w;
  const unit = Math.min((size.w * 0.8) / (side * 2), (size.h - air) / (top + CHIN + body));
  const x = clamp(face.cx * size.w, margin + side * unit, size.w - margin - side * unit);
  return { person, x, y: size.h - (CHIN + body) * unit, unit, toHips: body === TO_HIPS, hands: [] };
}

/** A way to stand together, measured in units. */
interface Lineup {
  members: Member[];
  left: number;
  right: number;
  /** From the highest hair to the edge that cuts the bodies. */
  height: number;
  /** The drop of the lowest head. */
  lowest: number;
}

/**
 * Everyone gets the same head size, as large as the width of the picture allows when they stand close together
 * in the order of the photo. The picture cuts the bodies where the photo does, or a touch lower under a lot of
 * white, and what is left above the heads stays white.
 */
function seatTogether(scene: Scene, size: Size): Seat[] {
  const body = Math.min(...scene.map((person) => bodyShown(person, size)));
  const [width, height] = [size.w * FILL[0], size.h * FILL[1]];
  const unitOf = (lineup: Lineup): number => Math.min(width / (lineup.right - lineup.left), height / lineup.height);
  const front = frontRow(scene);
  const people = scene.map((person): Measured => ({ person, outline: outlineOf(person) }));
  const lineups = (front ? ROW_STEPS : [0]).map((step) => measure(lineUp(people, front, step), body));
  const best = lineups.reduce((a, b) => (unitOf(b) > unitOf(a) ? b : a));
  const { members, left, right, lowest } = best;
  const unit = unitOf(best);
  // A third of the white goes to the bodies. Nothing changes when the hands show, because the bodies are whole then.
  const white = height / unit - best.height;
  const floor = CHIN + body + (body === TO_HIPS ? 0 : clamp(white / 3, 0, Math.min(MORE_BODY, PORTRAIT[1] - body)));
  const span = Math.max(...members.map(({ x }) => x)) || 1;
  const looser = Math.min(LOOSER, 1 + (width / unit - (right - left)) / span);
  return members.map(({ person, x, drop, row }): Seat => ({
    person,
    x: size.w / 2 + (x * looser - (left + right + span * (looser - 1)) / 2) * unit,
    y: size.h - (floor + lowest - drop) * unit,
    unit,
    // The hanging hands of a back row would be half hidden behind the front row.
    toHips: body === TO_HIPS && (!front || row === 1),
    hands: [],
  }));
}

function measure(members: Member[], body: number): Lineup {
  const lowest = Math.max(...members.map(({ drop }) => drop));
  const hair = Math.max(...members.map(({ person, drop }) => extentOf(person.look).top - drop));
  // To the outside of the head, or of the hand that is raised there.
  const beside = ({ person, outline, drop }: Member, side: Side): number =>
    Math.max(roomFor(person, outline, side, CHIN + body + MORE_BODY + lowest - drop), handsBeside(person, side) === 'free' ? HAND_REACH : 0);
  return {
    members,
    left: Math.min(...members.map((member) => member.x - beside(member, -1))),
    right: Math.max(...members.map((member) => member.x + beside(member, 1))),
    height: hair + lowest + CHIN + body,
    lowest,
  };
}

/** Places people from left to right, each as close to the others as the faces allow, and returns them from back to front. */
function lineUp(people: Measured[], front: Set<Person> | null, step: number): Member[] {
  const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
  const width = mean(people.map(({ person }) => person.pose.face.w));
  const middle = mean(people.map(({ person }) => person.pose.face.cy));
  const members = people.map(({ person, outline }): Member => {
    const uneven = UNEVEN + clamp(((person.pose.face.cy - middle) / width) * PER_FACE, -UNEVEN, UNEVEN);
    const row = front?.has(person) ? 1 : 0;
    return { person, outline, row, drop: front ? row * step : uneven, depth: 0, x: 0 };
  });
  for (const row of [0, 1]) {
    members.filter((member) => member.row === row).forEach((member, i, all) => {
      const before = all[i - 1];
      member.depth = before ? before.depth + (isInFront(member, before) ? 1 : -1) : row * 10;
    });
  }
  // First everyone as far to the left as possible, then as far to the right. The middle between both spreads them evenly.
  const gaps = members.map((right, i) => members.slice(0, i).map((left) => distance(left, right, right.depth > left.depth)));
  const [leftmost, rightmost]: [number[], number[]] = [[], []];
  members.forEach((_, i) => { leftmost[i] = Math.max(0, ...leftmost.map((x, j) => x + (gaps[i]?.[j] ?? 0))); });
  const end = Math.max(...leftmost);
  for (let i = members.length - 1; i >= 0; i--) {
    rightmost[i] = Math.min(end, ...gaps.flatMap((gap, j) => (j > i ? [(rightmost[j] ?? end) - (gap[i] ?? 0)] : [])));
  }
  members.forEach((member, i) => { member.x = ((leftmost[i] ?? 0) + (rightmost[i] ?? 0)) / 2; });
  return members.sort((a, b) => a.depth - b.depth);
}

/**
 * Of two neighbours in a row, whoever raises a hand between them stands in front, or else whoever raises more
 * hands, so nobody covers these. Without hands it is the one who lets the two stand closer.
 */
function isInFront(right: Member, left: Member): boolean {
  const between = Number(!!handsBeside(right.person, -1)) - Number(!!handsBeside(left.person, 1));
  const more = between || right.person.pose.hands.length - left.person.pose.hands.length;
  return more ? more > 0 : distance(left, right, true) <= distance(left, right, false);
}

function distance(left: Member, right: Member, rightInFront: boolean): number {
  const lower = right.drop - left.drop;
  const space = rightInFront ? spaceBetween(left.outline, right.outline, 1, lower) : spaceBetween(right.outline, left.outline, -1, -lower);
  if (left.row !== right.row) return Math.max(ROW_SHIFT, space);
  const hands = [handsBeside(left.person, 1), handsBeside(right.person, -1)];
  return Math.max(space, ...hands.map((hand) => (hand ? HAND_GAP[hand] : 0)));
}
