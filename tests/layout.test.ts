import { describe, expect, it } from 'vitest';
import { evenOut } from '../src/lib/caricature/evenOut';
import { headShape, slide } from '../src/lib/caricature/face';
import { contains, ellipse, turned, type Pt } from '../src/lib/caricature/geometry';
import { handOutline } from '../src/lib/caricature/hands';
import { extentOf, onUprightHead, tiltOf } from '../src/lib/caricature/head';
import { arrange, bodyShown, type PlacedHand, type Seat } from '../src/lib/caricature/layout';
import { armTo, courseOf, SHOULDER } from '../src/lib/caricature/sleeves';
import { headOf } from '../src/lib/caricature/spacing';
import type { Hand, Look, Person, Scene } from '../src/types';
import { LOOKS, SCENES } from './fixtures/people';

const SIZE = { w: 1000, h: 750 };
const CHIN = 88;

const framed = (person: Person, face: { cx?: number; cy: number; w: number }): Person => ({
  ...person,
  pose: { ...person.pose, hands: [], face: { ...person.pose.face, ...face, h: face.w * 1.3 } },
});
const [woman, man] = SCENES.duoVictory as [Person, Person];

/** Body units between the chin and the bottom edge of the drawing. */
const drawn = (scene: Scene) => arrange(evenOut(scene), SIZE).map(({ y, unit }) => (SIZE.h - y) / unit - CHIN);

const faceOnly = { cy: 0.4, w: 0.45 };
const toChest = { cy: 0.3, w: 0.2 };
const toWaist = { cy: 0.22, w: 0.13 };
const wholeBody = { cy: 0.12, w: 0.06 };

describe('how much of the body is drawn', () => {
  it('follows the photo, from a close-up to a whole body', () => {
    const shown = [faceOnly, toChest, toWaist, wholeBody].map((face) => bodyShown(framed(man, face), SIZE));
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    expect(new Set(shown).size).toBe(4);
  });

  it('cuts one person at the same place as the photo', () => {
    for (const face of [faceOnly, toChest, toWaist, wholeBody]) {
      const person = framed(man, face);
      expect(drawn([person])[0]).toBeCloseTo(bodyShown(person, SIZE));
    }
  });

  it('never reaches the hips or the hanging hands when the photo does not', () => {
    for (const face of [faceOnly, toChest, toWaist]) {
      const scene = [framed(woman, { ...face, cx: 0.3 }), framed(man, { ...face, cx: 0.7 })];
      expect(Math.max(...drawn(scene))).toBeLessThan(206);
      expect(arrange(evenOut(scene), SIZE).some((seat) => seat.toHips)).toBe(false);
    }
  });

  it('shows the hanging hands when the photo shows the whole body', () => {
    expect(arrange([framed(man, wholeBody)], SIZE)[0]?.toHips).toBe(true);
  });

  it('keeps every head inside the picture', () => {
    for (const scene of Object.values(SCENES)) {
      for (const { x, y, unit } of arrange(evenOut(scene), SIZE)) {
        expect(y - 108 * unit).toBeGreaterThan(0);
        expect(y + CHIN * unit).toBeLessThan(SIZE.h);
        expect(x - 109 * unit).toBeGreaterThan(0);
        expect(x + 109 * unit).toBeLessThan(SIZE.w);
      }
    }
  });
});

/** People next to each other, evenly spread over the photo. */
const sideBySide = (looks: Look[], face: { cy: number; w: number }, hands: Hand[][] = []): Scene =>
  looks.map((look, i) => {
    const person = framed({ ...man, look }, { ...face, cx: (i + 0.5) / looks.length });
    return { ...person, pose: { ...person.pose, roll: 0, hands: hands[i] ?? [] } };
  });
const raisedHand = (gesture: Hand['gesture'], x: number, y: number): Hand => ({ gesture, x, y, size: 0.18, angle: 0, thumbRight: true });
const { hijabBlue, hijabBlack, hijabCream, curlyGlasses, bobFringe, longStraight, longCurly, shortMan, bald, hat } = LOOKS;
const five = [hijabBlue, curlyGlasses, hijabCream, bobFringe, shortMan];

/** Points around the middle of the body of this seat, in pixels of the picture. */
const inPicture = ({ person, x, y, unit }: Seat, points: Pt[]): Pt[] => {
  const { lean, lift } = tiltOf(person.pose);
  return points.map(([px, py]) => [x + (px - lean) * unit, y + (py - lift) * unit]);
};
const palmOf = ({ person }: Seat, { palm }: PlacedHand): Pt => {
  const { lean, lift } = tiltOf(person.pose);
  return [palm[0] + lean, palm[1] + lift];
};
const outlineOf = (seat: Seat, placed: PlacedHand): Pt[] => {
  const [px, py] = palmOf(seat, placed);
  return inPicture(seat, handOutline(placed.hand).map(([x, y]) => [px + x, py + y]));
};
const armOf = (seat: Seat, placed: PlacedHand) =>
  armTo(placed.hand, palmOf(seat, placed), seat.x - tiltOf(seat.person.pose).lean * seat.unit, seat.unit, SIZE.w);
const sleeveOf = (seat: Seat, placed: PlacedHand): Pt[] => inPicture(seat, courseOf(armOf(seat, placed)));
/** The point in the units of the upright head of this seat. */
const onHead = ({ person, x, y, unit }: Seat, [px, py]: Pt): Pt => {
  const tilt = tiltOf(person.pose);
  return onUprightHead([[(px - x) / unit + tilt.lean, (py - y) / unit + tilt.lift]], tilt)[0];
};
const isOnFace = (seat: Seat, point: Pt): boolean => contains(headShape(seat.person.look), ...onHead(seat, point));
const isBehindHead = (seat: Seat, point: Pt): boolean => {
  const [x, y] = onHead(seat, point);
  const { side, top } = extentOf(seat.person.look);
  return Math.hypot(x / side, (y + (top - 100) / 2) / ((top + 100) / 2)) < 1;
};

/** Every raised hand of these scenes with everybody else in the picture. Seats run from back to front. */
const raisedIn = (scenes: Scene[]) => scenes.flatMap((scene) => {
  const seats = arrange(evenOut(scene), SIZE);
  return seats.flatMap((seat, i) => seat.hands.map((placed) => ({ seat, placed, seats, inFront: seats.slice(i + 1) })));
});
/** Each of three people in turn raises a hand, all over the photo. */
const handsEverywhere = (looks: Look[]): Scene[] =>
  looks.flatMap((_, who) => [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) => [0.1, 0.3, 0.45, 0.6].map((y) =>
    sideBySide(looks, { cy: 0.32, w: 0.18 }, looks.map((_look, i) => (i === who ? [raisedHand('victory', x, y)] : []))))));
const busyScenes = [[hijabBlue, bobFringe, shortMan], [longStraight, hijabCream, bald], [curlyGlasses, shortMan, hijabBlue]].flatMap(handsEverywhere);

describe('groups', () => {
  it('cuts the bodies of couples and trios where the photo does', () => {
    const photos = [{ cy: 0.45, w: 0.28 }, { cy: 0.35, w: 0.24 }, { cy: 0.5, w: 0.22 }, { cy: 0.32, w: 0.18 }, { cy: 0.28, w: 0.16 }];
    for (const looks of [[hijabBlue, shortMan], [hijabBlue, shortMan, hijabCream]]) {
      for (const photo of photos) {
        const scene = sideBySide(looks, photo);
        const shown = Math.min(...evenOut(scene).map((person) => bodyShown(person, SIZE)));
        expect(Math.max(...drawn(scene))).toBeLessThanOrEqual(shown + 25);
        expect(Math.min(...drawn(scene))).toBeGreaterThan(shown - 1);
      }
    }
  });

  it('gives everyone the same head size', () => {
    for (const scene of Object.values(SCENES)) expect(new Set(arrange(evenOut(scene), SIZE).map(({ unit }) => unit)).size).toBe(1);
  });

  it('draws two or three people level who stand level in the photo', () => {
    for (const count of [2, 3]) {
      const seats = arrange(evenOut(sideBySide(five.slice(0, count), { cy: 0.32, w: 0.14 })), SIZE);
      for (const { y } of seats) expect(y).toBeCloseTo(seats[0].y);
    }
  });

  it('draws four or five people in two level rows, so their heads stay large', () => {
    for (const count of [4, 5]) {
      const scene = evenOut(sideBySide(five.slice(0, count), { cy: 0.32, w: 0.14 }));
      const seats = arrange(scene, SIZE).sort((a, b) => a.x - b.x);
      const [back, front] = [seats.filter((_, i) => i % 2 === 0), seats.filter((_, i) => i % 2 === 1)];
      for (const { y } of back) expect(y).toBeCloseTo(back[0].y);
      for (const { y } of front) expect(y).toBeCloseTo(front[0].y);
      expect(front[0].y).toBeGreaterThan(back[0].y);
      expect(seats[0].unit * 200).toBeGreaterThan(SIZE.w * 0.2);
    }
  });

  it('never lets one tall or small person tower over the others', () => {
    for (const count of [2, 3]) {
      for (const cy of [0.15, 0.5]) {
        const scene = sideBySide(five.slice(0, count), { cy: 0.32, w: 0.14 });
        scene[0] = framed(scene[0], { cx: 0.1, cy, w: 0.14 });
        const heights = arrange(evenOut(scene), SIZE).map(({ y, unit }) => y / unit);
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(50);
      }
    }
  });

  it('keeps two clear rows, with the front row cut where the photo cuts it', () => {
    const scene = evenOut(SCENES.group);
    const bodies = arrange(scene, SIZE).map(({ y, unit }) => (SIZE.h - y) / unit - CHIN);
    expect(Math.min(...bodies)).toBeCloseTo(Math.min(...scene.map((person) => bodyShown(person, SIZE))));
    expect(Math.max(...bodies) - Math.min(...bodies)).toBeGreaterThan(100);
  });
});

/** Groups of every size, with every kind of head next to every other kind, level and with heads that lean in all directions. */
const everybody = [hijabBlue, shortMan, longStraight, curlyGlasses, bald, hijabBlack, bobFringe, hat, longCurly, hijabCream];
const mixedGroups = [2, 3, 4, 5].flatMap((count) => everybody.flatMap((_, from) => [0, 0.15, 0.35].map((tilt): Scene => {
  const looks = Array.from({ length: count }, (_look, i) => everybody[(from + i * (1 + (from % 3))) % everybody.length]);
  return sideBySide(looks, { cy: 0.32, w: 0.6 / count }).map((person, i): Person => ({
    ...person,
    pose: { ...person.pose, roll: tilt * Math.sin(from * 2 + i * 2.4), yaw: tilt * 2 * Math.cos(from + i * 1.7) },
  }));
})));

describe('close together', () => {
  it('never covers an eye, the glasses, the mouth or the chin of a neighbour', () => {
    for (const scene of mixedGroups) {
      const seats = arrange(evenOut(scene), SIZE);
      seats.forEach(({ person: { look, pose }, x, y, unit }, i) => {
        const eyes = [-1, 1].map((side) => (look.glasses ? ellipse(side * 56.5 + pose.yaw * 9, 17.5, 46, 36) : ellipse(slide(side * 55.5, pose.yaw), 18, 31, 25)));
        const kept = [...eyes, ellipse(0, 62, 10, 8), [[0, 78], [20, 76], [-20, 76]] as Pt[]].flatMap((shape) => turned(shape, tiltOf(pose).angle));
        for (const front of seats.slice(i + 1)) {
          const head = headOf(front.person);
          expect(kept.some(([px, py]) => contains(head, px + (x - front.x) / unit, py + (y - front.y) / unit))).toBe(false);
        }
      });
    }
  });

  it('never lets the edge of the picture cut hair, also when long hair swings out', () => {
    for (const scene of mixedGroups) {
      for (const { person, x, unit } of arrange(evenOut(scene), SIZE)) {
        for (const [px] of headOf(person).filter(([, py]) => py < 160)) {
          expect(x + px * unit).toBeGreaterThan(0);
          expect(x + px * unit).toBeLessThan(SIZE.w);
        }
      }
    }
  });

  it('draws the faces of three people a quarter of the picture wide or more', () => {
    const faces = mixedGroups.filter((scene) => scene.length === 3).map((scene) => (arrange(evenOut(scene), SIZE)[0].unit * 200) / SIZE.w);
    expect(Math.min(...faces)).toBeGreaterThan(0.235);
    expect(faces.reduce((sum, face) => sum + face, 0) / faces.length).toBeGreaterThan(0.26);
  });

  it('seats a front row evenly in the gaps of the back row', () => {
    const [a, b, c, d, e] = arrange(evenOut(sideBySide(five.map(() => shortMan), { cy: 0.32, w: 0.12 })), SIZE).map(({ x }) => x).sort((p, q) => p - q);
    for (const gap of [c - b, d - c, e - d]) expect(gap).toBeCloseTo(b - a, -1);
  });

  it('puts whoever raises a hand between two people in front, and shows that hand', () => {
    for (const looks of [[hijabBlue, shortMan], [bald, curlyGlasses], [bobFringe, longStraight]]) {
      for (const who of [0, 1]) {
        for (const gesture of ['victory', 'cheek'] as const) {
          const hand = raisedHand(gesture, who ? 0.65 : 0.35, 0.45);
          const seats = arrange(evenOut(sideBySide(looks, { cy: 0.32, w: 0.24 }, who ? [[], [hand]] : [[hand], []])), SIZE);
          expect(seats[1].person.look).toBe(looks[who]);
          expect(seats[1].hands).toHaveLength(1);
        }
      }
    }
  });

  it('shows a little more of the bodies under a lot of white, but never hands that the photo does not show', () => {
    const looks = [hijabBlue, shortMan, hijabCream];
    for (const face of [{ cy: 0.45, w: 0.28 }, { cy: 0.32, w: 0.18 }, { cy: 0.25, w: 0.13 }]) {
      const scene = sideBySide(looks, face);
      const shown = Math.min(...evenOut(scene).map((person) => bodyShown(person, SIZE)));
      const more = Math.max(...drawn(scene)) - 12 - shown;
      expect(more).toBeGreaterThanOrEqual(-0.01);
      expect(more).toBeLessThan(19);
      expect(shown + more).toBeLessThan(196);
    }
  });
});

describe('raised hands', () => {
  it('keeps every sleeve off the faces of others and every arm at a natural length', () => {
    for (const { seat, placed, seats } of raisedIn(busyScenes)) {
      const { side, wrist } = armOf(seat, placed);
      expect(Math.hypot(wrist[0] - SHOULDER[0] * side, wrist[1] - SHOULDER[1])).toBeLessThan(151);
      const others = seats.filter((other) => other !== seat);
      expect(sleeveOf(seat, placed).some((point) => others.some((other) => isOnFace(other, point)))).toBe(false);
    }
  });

  it('shows the whole hand: in the picture, off every face and never behind a neighbour', () => {
    for (const { seat, placed, seats, inFront } of raisedIn(busyScenes)) {
      for (const point of outlineOf(seat, placed)) {
        expect(Math.min(...point)).toBeGreaterThan(0);
        expect(point[0]).toBeLessThan(SIZE.w);
        expect(point[1]).toBeLessThan(SIZE.h);
        expect(seats.some((other) => isOnFace(other, point))).toBe(false);
        expect(inFront.some((other) => isBehindHead(other, point))).toBe(false);
      }
    }
  });

  it('still shows the gesture when there is room for it', () => {
    const reachingOver = sideBySide([hijabBlue, bobFringe, shortMan], { cy: 0.32, w: 0.18 }, [[], [], [raisedHand('victory', 0.5, 0.09)]]);
    const behindScarf = sideBySide([hijabBlue, shortMan], { cy: 0.3, w: 0.22 }, [[], [raisedHand('open', 0.14, 0.59)]]);
    for (const scene of [reachingOver, behindScarf, SCENES.headlinePeace, SCENES.headlineCheer, SCENES.duoVictory]) {
      const wanted = scene.flatMap(({ pose }) => pose.hands).length;
      expect(raisedIn([scene])).toHaveLength(wanted);
    }
  });

  const pair = (gesture: 'heart' | 'pray', cx: number): Hand[] => [raisedHand(gesture, cx - 0.05, 0.6), raisedHand(gesture, cx + 0.05, 0.6)];

  it('draws both hands of a heart, mirrored, below the chin and in the picture', () => {
    for (const gesture of ['heart', 'pray'] as const) {
      const alone = sideBySide([hijabBlue], { cy: 0.4, w: 0.3 }, [pair(gesture, 0.5)]);
      const couple = sideBySide([longStraight, shortMan], { cy: 0.4, w: 0.25 }, [pair(gesture, 0.25), pair(gesture, 0.75)]);
      for (const scene of [alone, couple]) {
        const placed = raisedIn([scene]);
        expect(placed).toHaveLength(scene.length * 2);
        for (const { seat, placed: hand } of placed) {
          const points = inPicture(seat, handOutline(hand.hand, false).map(([x, y]) => [palmOf(seat, hand)[0] + x, palmOf(seat, hand)[1] + y]));
          expect(Math.max(...points.map(([, y]) => y))).toBeLessThan(SIZE.h);
          expect(points.some((point) => isOnFace(seat, point))).toBe(false);
        }
        const [left, right] = placed;
        expect(left.placed.palm[0]).toBeCloseTo(-right.placed.palm[0]);
        expect(left.placed.hand.thumbRight).not.toBe(right.placed.hand.thumbRight);
      }
    }
  });

  it('leaves out a heart that a neighbour would cover, both hands of it', () => {
    const [left, behind, right, ...rest] = SCENES.group;
    const scene = [left, { ...behind, pose: { ...behind.pose, hands: pair('heart', behind.pose.face.cx) } }, right, ...rest];
    expect(raisedIn([scene]).length % 2).toBe(0);
  });

  it('puts hands that touch the face on the face, one on each side', () => {
    for (const gesture of ['cheek', 'chin'] as const) {
      const placed = raisedIn([sideBySide([bobFringe], { cy: 0.35, w: 0.3 }, [[raisedHand(gesture, 0.4, 0.5), raisedHand(gesture, 0.6, 0.5)]])]);
      expect(placed.map(({ placed: { palm } }) => Math.sign(palm[0]))).toEqual([-1, 1]);
    }
    const [shh] = raisedIn([sideBySide([shortMan], { cy: 0.35, w: 0.3 }, [[raisedHand('shh', 0.52, 0.5)]])]);
    const tip = outlineOf(shh.seat, shh.placed).reduce((a, b) => (b[1] < a[1] ? b : a));
    const [x, y] = onHead(shh.seat, tip);
    expect(Math.abs(x)).toBeLessThan(8);
    expect(y).toBeGreaterThan(36);
    expect(y).toBeLessThan(62);
  });

  it('leaves out a hand that would be half hidden', () => {
    const [left, behind, right, ...rest] = SCENES.group;
    const low = raisedHand('open', behind.pose.face.cx + 0.05, 0.47);
    const scene = [left, { ...behind, pose: { ...behind.pose, hands: [low] } }, right, ...rest];
    expect(raisedIn([scene])).toHaveLength(0);
  });
});
