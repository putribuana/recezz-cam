import { describe, expect, it } from 'vitest';
import type { FaceEvidence, HandEvidence, Point } from '../src/lib/vision/evidence';
import { faceFrame } from '../src/lib/vision/faceFrame';
import { readHands } from '../src/lib/vision/gestures';
import { joinHands } from '../src/lib/vision/handSearch';
import { readExpression, readHand } from '../src/lib/vision/pose';
import { steadyLooks } from '../src/lib/vision/steady';
import type { Look, Person, Rgb } from '../src/types';

/* ---------- People made up for the tests ---------- */

const NAVY: Rgb = [40, 50, 90];
const WHITE: Rgb = [236, 236, 234];
const RED: Rgb = [180, 40, 50];

function look(changes: Partial<Look> = {}): Look {
  return {
    skin: [205, 160, 130],
    cover: 'hair',
    coverColor: [40, 32, 30],
    hair: { color: [40, 32, 30], length: 'short', texture: 'straight', fringe: false },
    glasses: null,
    beard: null,
    outfit: { main: NAVY, accent: null, pattern: 'plain' },
    ...changes,
  };
}

const person = (cx: number, changes: Partial<Look> = {}): Person => ({
  look: look(changes),
  pose: {
    face: { cx, cy: 0.4, w: 0.2, h: 0.26 },
    roll: 0,
    yaw: 0,
    expression: { mouth: 'smile', mouthOpen: 0, leftEyeClosed: false, rightEyeClosed: false, browsUp: false },
    hands: [],
  },
});

const plain = (main: Rgb): Look['outfit'] => ({ main, accent: null, pattern: 'plain' });

/** An upright face in the middle of the photo, seen from the front. */
function faceEvidence(changes: { eyes?: { left?: number; right?: number }; shapes?: Record<string, number>; lips?: number; mouthWidth?: number; upperLip?: number; lowerLip?: number; droop?: number } = {}): FaceEvidence {
  const points: Point[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const put = (index: number, x: number, y: number) => (points[index] = { x, y, z: 0 });
  put(10, 0.5, 0.36);
  put(152, 0.5, 0.66);
  put(234, 0.38, 0.5);
  put(454, 0.62, 0.5);
  const eye = (outer: number, inner: number, upper: number, lower: number, x: number, open: number) => {
    put(outer, 0.5 + x * 1.4, 0.48);
    put(inner, 0.5 + x * 0.6, 0.48);
    put(upper, 0.5 + x, 0.48 - (Math.abs(x) * 0.8 * open) / 2);
    put(lower, 0.5 + x, 0.48 + (Math.abs(x) * 0.8 * open) / 2);
  };
  eye(33, 133, 159, 145, -0.05, changes.eyes?.left ?? 0.3);
  eye(263, 362, 386, 374, 0.05, changes.eyes?.right ?? 0.3);
  const mouthWidth = changes.mouthWidth ?? 0.08;
  put(61, 0.5 - mouthWidth / 2, 0.58 + (changes.droop ?? 0));
  put(291, 0.5 + mouthWidth / 2, 0.58 + (changes.droop ?? 0));
  put(0, 0.5, 0.58 - (changes.upperLip ?? 0.013));
  put(17, 0.5, 0.58 + (changes.lowerLip ?? 0.013));
  put(13, 0.5, 0.58 - (0.08 * (changes.lips ?? 0)) / 2);
  put(14, 0.5, 0.58 + (0.08 * (changes.lips ?? 0)) / 2);
  return { points, shapes: changes.shapes ?? {} };
}

/** Turns the head in space: a nod around the line from ear to ear, a turn around the line from top to chin. */
const moved = (face: FaceEvidence, { nod = 0, turn = 0 }): FaceEvidence => ({
  ...face,
  points: face.points.map((p) => {
    const [y, z] = [(p.y - 0.5) * Math.cos(nod) - p.z * Math.sin(nod), (p.y - 0.5) * Math.sin(nod) + p.z * Math.cos(nod)];
    return { x: 0.5 + (p.x - 0.5) * Math.cos(turn) + z * Math.sin(turn), y: 0.5 + y, z: z * Math.cos(turn) - (p.x - 0.5) * Math.sin(turn) };
  }),
});

/** A hand that points up, with the thumb on the right. A finger is straight or folded back to the palm. */
function handEvidence(straight: { index?: boolean; middle?: boolean; ring?: boolean; little?: boolean; thumbUp?: boolean }, gesture = 'None'): HandEvidence {
  const points: Point[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const put = (index: number, x: number, y: number) => (points[index] = { x: 0.5 + x, y: 0.7 + y, z: 0 });
  put(0, 0, 0);
  const finger = (base: number, x: number, isStraight = false, lean = 0) => {
    put(base, x, -0.1);
    put(base + 1, x + lean * 0.4, -0.14);
    put(base + 2, x + lean * 0.7, isStraight ? -0.17 : -0.12);
    put(base + 3, x + lean, isStraight ? -0.2 : -0.09);
  };
  put(1, 0.02, -0.03);
  put(2, 0.045, -0.06);
  put(3, 0.05, straight.thumbUp ? -0.12 : -0.07);
  put(4, straight.thumbUp ? 0.05 : 0.02, straight.thumbUp ? -0.22 : -0.08);
  finger(5, 0.03, straight.index, 0.03);
  finger(9, 0.005, straight.middle, -0.02);
  finger(13, -0.02, straight.ring);
  finger(17, -0.045, straight.little);
  return { points, gesture, score: gesture === 'None' ? 0.5 : 0.9 };
}

/** Puts single points somewhere else, measured from the wrist. */
const withPoints = (hand: HandEvidence, points: Record<number, [number, number]>): HandEvidence =>
  ({ ...hand, points: hand.points.map((p, i) => (points[i] ? { x: 0.5 + points[i][0], y: 0.7 + points[i][1], z: 0 } : p)) });

const mirrored = (hand: HandEvidence): HandEvidence => ({ ...hand, points: hand.points.map((p) => ({ ...p, x: 1 - p.x })) });

/** Turns the hand around its wrist. Positive is clockwise in the picture. */
const turned = (hand: HandEvidence, angle: number): HandEvidence => ({
  ...hand,
  points: hand.points.map(({ x, y, z }) => {
    const [dx, dy] = [x - 0.5, y - 0.7];
    return { x: 0.5 + dx * Math.cos(angle) - dy * Math.sin(angle), y: 0.7 + dx * Math.sin(angle) + dy * Math.cos(angle), z };
  }),
});

/* ---------- Tests ---------- */

describe('faceFrame', () => {
  it('measures the face from hairline to chin and cheek to cheek', () => {
    const frame = faceFrame(faceEvidence().points);
    expect(frame.w).toBeCloseTo(0.24);
    expect(frame.h).toBeCloseTo(0.342);
    expect(frame.roll).toBeCloseTo(0);
    expect(frame.yaw).toBeCloseTo(0);
    expect(frame.cx).toBeCloseTo(0.5);
  });

  it('calls a clockwise tilt positive', () => {
    const { points } = faceEvidence();
    const tilted = points.map(({ x, y, z }) => ({ x: 0.5 + (x - 0.5) * Math.cos(0.3) - (y - 0.5) * Math.sin(0.3), y: 0.5 + (x - 0.5) * Math.sin(0.3) + (y - 0.5) * Math.cos(0.3), z }));
    expect(faceFrame(tilted).roll).toBeCloseTo(0.3);
  });

  it('goes to head units and back', () => {
    const frame = faceFrame(faceEvidence().points);
    const [u, v] = frame.toHead(...frame.toPhoto(0.2, -0.4));
    expect(u).toBeCloseTo(0.2);
    expect(v).toBeCloseTo(-0.4);
  });
});

describe('readExpression', () => {
  it('names the eyes by where they are in the picture', () => {
    // The person closes their own right eye, which is on the left of an unmirrored photo.
    const wink = readExpression(faceEvidence({ eyes: { left: 0.04 }, shapes: { eyeBlinkRight: 0.8 } }));
    expect(wink).toMatchObject({ leftEyeClosed: true, rightEyeClosed: false });
  });

  it('does not take narrow smiling eyes for closed ones', () => {
    const smile = readExpression(faceEvidence({ eyes: { left: 0.16, right: 0.16 }, shapes: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6, mouthSmileLeft: 0.8, mouthSmileRight: 0.8 } }));
    expect(smile).toMatchObject({ leftEyeClosed: false, rightEyeClosed: false, mouth: 'smile' });
  });

  it('tells a smile, a grin and an open mouth apart', () => {
    const smiling = { mouthSmileLeft: 0.7, mouthSmileRight: 0.7 };
    expect(readExpression(faceEvidence({ shapes: smiling })).mouth).toBe('smile');
    expect(readExpression(faceEvidence({ shapes: smiling, lips: 0.25 })).mouth).toBe('grin');
    expect(readExpression(faceEvidence({ shapes: { jawOpen: 0.7 }, lips: 0.6 })).mouth).toBe('open');
    expect(readExpression(faceEvidence()).mouth).toBe('neutral');
  });

  const mouthOf = (...face: Parameters<typeof faceEvidence>) => readExpression(faceEvidence(...face)).mouth;
  const both = (name: string, score: number) => ({ [`${name}Left`]: score, [`${name}Right`]: score });

  it('knows a kiss from narrow and from full lips at rest', () => {
    expect(mouthOf({ shapes: { mouthPucker: 0.95 }, mouthWidth: 0.07, upperLip: 0.018, lowerLip: 0.021 })).toBe('pucker');
    expect(mouthOf({ shapes: { mouthPucker: 0.3 }, mouthWidth: 0.07 })).toBe('neutral');
    expect(mouthOf({ shapes: { mouthPucker: 0.78 }, mouthWidth: 0.091, upperLip: 0.022, lowerLip: 0.0245 })).toBe('neutral');
  });

  it('does not see a kiss in a mouth that is hidden', () => {
    const guess = { mouthWidth: 0.065, lowerLip: 0.0143 };
    expect(mouthOf({ ...guess, shapes: { mouthPucker: 0.85, mouthRollLower: 0.3 } })).toBe('neutral');
    expect(mouthOf({ mouthWidth: 0.077, lowerLip: 0.0185, shapes: { mouthPucker: 0.65, mouthRollLower: 0.32 } })).toBe('neutral');
  });

  it('calls it a pout when the lips are pushed forward and the corners hang', () => {
    const lips = { shapes: { mouthPucker: 0.95 }, mouthWidth: 0.07, upperLip: 0.017, lowerLip: 0.0195 };
    expect(mouthOf(lips)).toBe('pucker');
    expect(mouthOf({ ...lips, droop: 0.007 })).toBe('pout');
    // A nod lifts or lowers the corners in the picture only.
    for (const nod of [-0.5, 0.5]) {
      expect(readExpression(moved(faceEvidence(lips), { nod })).mouth).toBe('pucker');
      expect(readExpression(moved(faceEvidence({ ...lips, droop: 0.007 }), { nod })).mouth).toBe('pout');
    }
  });

  it('knows sulking by the chin or the brows, but not by a thick lower lip', () => {
    const chin = { mouthShrugLower: 0.8, mouthShrugUpper: 0.65 };
    expect(mouthOf({ shapes: chin })).toBe('pout');
    expect(mouthOf({ shapes: { ...chin, mouthShrugUpper: 0.3 } })).toBe('neutral');
    expect(mouthOf({ shapes: { ...chin, ...both('mouthPress', 0.5) } })).toBe('neutral');
    expect(mouthOf({ shapes: { ...chin, ...both('mouthSmile', 0.7) } })).toBe('smile');

    expect(mouthOf({ shapes: both('browDown', 0.8), droop: 0.006 })).toBe('pout');
    expect(mouthOf({ shapes: both('browDown', 0.8) })).toBe('neutral');
    expect(mouthOf({ droop: 0.006 })).toBe('neutral');

    expect(mouthOf({ shapes: { mouthPucker: 0.35 }, lowerLip: 0.02, mouthWidth: 0.085 })).toBe('neutral');
  });
});

describe('readHand', () => {
  const victory = handEvidence({ index: true, middle: true });

  it('reads the fingers', () => {
    expect(readHand(victory)?.gesture).toBe('victory');
    expect(readHand(handEvidence({ index: true }))?.gesture).toBe('point');
    expect(readHand(handEvidence({ index: true, little: true }))?.gesture).toBe('love');
    expect(readHand(handEvidence({ thumbUp: true }))?.gesture).toBe('thumb');
    expect(readHand(handEvidence({ index: true, middle: true, ring: true, little: true }, 'Open_Palm'))?.gesture).toBe('open');
  });

  it('reads signs of the thumb and one finger', () => {
    const spread = handEvidence({ middle: true, ring: true, little: true });
    expect(readHand(withPoints(spread, { 4: [0.06, -0.13], 6: [0.05, -0.15], 8: [0.062, -0.135] }))?.gesture).toBe('ok');
    expect(readHand(withPoints(handEvidence({ little: true }), { 4: [0.15, -0.15] }))?.gesture).toBe('call');
    expect(readHand(withPoints(handEvidence({ index: true }), { 4: [0.15, -0.08] }))?.gesture).toBe('corner');
    expect(readHand(handEvidence({}, 'Closed_Fist'))?.gesture).toBe('fist');
  });

  it('reads a finger heart from both sides of the hand', () => {
    // From the front the thumb crosses the index finger, from the back it is hidden behind it.
    const crossed = withPoints(handEvidence({}), { 3: [0.045, -0.13], 4: [0.035, -0.2], 6: [0.035, -0.14], 7: [0.05, -0.165], 8: [0.07, -0.19] });
    const hidden = withPoints(handEvidence({ index: true }), { 3: [0.06, -0.12], 4: [0.05, -0.185] });
    for (const hand of [crossed, hidden, mirrored(crossed), mirrored(hidden), turned(crossed, 0.5), turned(hidden, -0.5)]) expect(readHand(hand)?.gesture).toBe('finger-heart');
  });

  it('does not take other hands with a raised index finger for a finger heart', () => {
    // The thumb of a pointing hand crosses the finger too, but it rests on the folded fingers.
    const resting = withPoints(handEvidence({ index: true }), { 3: [0.045, -0.1], 4: [0.005, -0.135] });
    expect(readHand(resting)?.gesture).toBe('point');
    // Fingers around a stick or a cup: the tips only touch, and the index finger is as curled as the next one.
    const curled = withPoints(handEvidence({}), { 3: [0.06, -0.11], 4: [0.075, -0.145], 6: [0.05, -0.15], 7: [0.065, -0.155], 8: [0.078, -0.14], 10: [0.02, -0.15], 11: [0.04, -0.155], 12: [0.055, -0.14] });
    expect(readHand(curled)?.gesture).not.toBe('finger-heart');
    // A hand that hangs down holds something or nothing, but shows no heart.
    const hidden = withPoints(handEvidence({ index: true }), { 3: [0.06, -0.12], 4: [0.05, -0.185] });
    expect(readHand(turned(hidden, Math.PI))?.gesture).not.toBe('finger-heart');
  });

  it('drops hands that do nothing', () => {
    expect(readHand(handEvidence({}))).toBeNull();
    expect(readHand(handEvidence({ index: true, middle: true, ring: true, little: true }))).toBeNull();
  });

  it('knows on which side of the palm the thumb is, also when the hand is tilted', () => {
    expect(readHand(victory)?.thumbRight).toBe(true);
    expect(readHand(mirrored(victory))?.thumbRight).toBe(false);
    expect(readHand(turned(victory, 0.9))?.thumbRight).toBe(true);
  });

  it('measures a clockwise tilt as positive', () => {
    const straight = readHand(victory)!.angle;
    expect(readHand(turned(victory, 0.5))!.angle - straight).toBeCloseTo(0.5);
  });
});

describe('readHands', () => {
  /** A face 0.144 wide whose chin is 0.09 below the middle. */
  const frameAt = (x: number, y = 0.4) => faceFrame(faceEvidence().points.map((p) => ({ x: x + (p.x - 0.5) * 0.6, y: y + (p.y - 0.5) * 0.6, z: 0 })));
  const at = (hand: HandEvidence, x: number, y: number, scale = 1): HandEvidence =>
    ({ ...hand, points: hand.points.map((p) => ({ x: x + (p.x - 0.5) * scale, y: y + (p.y - 0.7) * scale, z: p.z })) });
  const read = (hands: HandEvidence[], ...frames: ReturnType<typeof frameAt>[]) => readHands(hands, frames).map((list) => list.map(({ gesture }) => gesture));
  const victory = handEvidence({ index: true, middle: true });
  const flat = handEvidence({ index: true, middle: true, ring: true, little: true });
  /** The same hand seen from its edge, where it is narrow. */
  const fromTheEdge: HandEvidence = { ...flat, points: flat.points.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.3 })) };

  /** The hand on the left of the picture: the index finger goes up and over to the middle, the thumb below it. */
  const halfHeart = (meet = 0.5): HandEvidence => {
    const hand = handEvidence({ middle: true, ring: true, little: true });
    const put = (i: number, x: number, y: number) => (hand.points[i] = { x, y, z: 0 });
    put(0, meet - 0.13, 0.72);
    put(2, meet - 0.09, 0.7);
    put(4, meet - 0.005, 0.71);
    put(5, meet - 0.09, 0.62);
    put(6, meet - 0.05, 0.6);
    put(8, meet - 0.004, 0.63);
    put(9, meet - 0.1, 0.615);
    put(12, meet - 0.03, 0.56);
    return hand;
  };

  it('gives a hand to the nearest person', () => {
    expect(read([at(victory, 0.7, 0.7)], frameAt(0.25), frameAt(0.75))).toEqual([[], ['victory']]);
  });

  it('drops a hand that is far too big or small for anyone', () => {
    expect(read([at(victory, 0.6, 0.6, 0.15)], frameAt(0.5))).toEqual([[]]);
    expect(read([at(victory, 0.6, 0.6, 3)], frameAt(0.5))).toEqual([[]]);
  });

  it('sees a heart in two hands that meet, whatever comes first', () => {
    const [left, right] = [halfHeart(), mirrored(halfHeart())];
    for (const hands of [[left, right], [right, left]]) {
      const [person] = readHands(hands, [frameAt(0.5)]);
      expect(person!.map(({ gesture }) => gesture)).toEqual(['heart', 'heart']);
      expect(person![0]!.x).toBeLessThan(person![1]!.x);
    }
  });

  it('sees no heart in hands that are apart, upside down or alone', () => {
    const upsideDown = [halfHeart(), mirrored(halfHeart())].map((hand) => ({ ...hand, points: hand.points.map((p) => ({ ...p, y: 1.3 - p.y })) }));
    expect(read([halfHeart(0.42), mirrored(halfHeart(0.42))], frameAt(0.5)).flat()).not.toContain('heart');
    expect(read(upsideDown, frameAt(0.5)).flat()).not.toContain('heart');
    expect(read([halfHeart()], frameAt(0.5)).flat()).not.toContain('heart');
  });

  it('sees a heart when a thumb seems to be elsewhere, but not in two index fingers that are apart', () => {
    const move = (hand: HandEvidence, i: number, x: number, y: number): HandEvidence => ({ ...hand, points: hand.points.map((p, k) => (k === i ? { x, y, z: 0 } : p)) });
    const hiddenThumb = move(halfHeart(), 4, 0.4, 0.68);
    expect(read([hiddenThumb, mirrored(halfHeart())], frameAt(0.5))).toEqual([['heart', 'heart']]);
    // The thumbs touch and the index fingers point up, as in the letter W.
    const letter = move(halfHeart(), 8, 0.4, 0.56);
    expect(read([letter, mirrored(letter)], frameAt(0.5)).flat()).not.toContain('heart');
  });

  it('sees a greeting in two flat palms together', () => {
    expect(read([at(flat, 0.47, 0.75), at(mirrored(flat), 0.53, 0.75)], frameAt(0.5))).toEqual([['pray', 'pray']]);
  });

  it('sees a greeting when one palm hides the other', () => {
    const [person] = readHands([at(fromTheEdge, 0.49, 0.75)], [frameAt(0.5)]);
    expect(person!.map(({ gesture }) => gesture)).toEqual(['pray', 'pray']);
    expect(person![0]!.x).toBeLessThan(person![1]!.x);
    expect(person![0]!.angle).toBeCloseTo(-person![1]!.angle);
  });

  it('sees no greeting in one flat hand that shows its palm, leans or is elsewhere', () => {
    for (const hand of [at(flat, 0.5, 0.75), at(turned(fromTheEdge, 0.9), 0.45, 0.75), at(fromTheEdge, 0.68, 0.75), at(fromTheEdge, 0.5, 0.6)]) {
      expect(read([hand], frameAt(0.5)).flat()).not.toContain('pray');
    }
  });

  it('knows a finger on the lips from a finger in the air', () => {
    const point = handEvidence({ index: true });
    const tip = point.points[8]!;
    const onLips = at(point, 0.5 - (tip.x - 0.5), 0.43 - (tip.y - 0.7));
    expect(read([onLips], frameAt(0.5))).toEqual([['shh']]);
    expect(read([at(point, 0.68, 0.6)], frameAt(0.5))).toEqual([['point']]);
  });

  it('knows a hand on the cheek and one under the chin from a wave', () => {
    const open = { ...flat, gesture: 'Open_Palm', score: 0.9 };
    expect(read([at(open, 0.58, 0.5)], frameAt(0.5))).toEqual([['cheek']]);
    expect(read([at(handEvidence({}, 'Closed_Fist'), 0.5, 0.59)], frameAt(0.5))).toEqual([['chin']]);
    expect(read([at(open, 0.72, 0.5)], frameAt(0.5))).toEqual([['open']]);
  });

  it('sees no hand on the cheek when the fingers cross the face or point away from it', () => {
    const fist = handEvidence({}, 'Closed_Fist');
    expect(read([at(fist, 0.56, 0.5)], frameAt(0.5))).toEqual([['cheek']]);
    const across = { ...fist, points: fist.points.map((p, i) => (i === 8 ? { ...p, x: 0.42 } : p)) };
    expect(read([at(across, 0.56, 0.5)], frameAt(0.5)).flat()).not.toContain('cheek');
    expect(read([at(turned(fist, 1.4), 0.5, 0.42)], frameAt(0.5)).flat()).not.toContain('cheek');
  });

  describe('joinHands', () => {
    const frame = frameAt(0.5);
    const [left, right] = [halfHeart(), mirrored(halfHeart())];

    it('adds a hand that was missed and keeps what was seen before', () => {
      const [near, far] = [at(victory, 0.35, 0.7), at(victory, 0.7, 0.7)];
      const again = at(handEvidence({}, 'Closed_Fist'), 0.352, 0.7);
      expect(joinHands([near], [again, far], frame)).toEqual([near, far]);
    });

    it('replaces a hand by the two that make a sign in its place', () => {
      const wrong = { ...left, gesture: 'Closed_Fist' };
      const other = at(victory, 0.9, 0.5);
      expect(joinHands([wrong, other], [left, right], frame)).toEqual([other, left, right]);
    });
  });
});

describe('steadyLooks', () => {
  it('settles on what most photos say', () => {
    const scenes = steadyLooks([
      [person(0.5, { glasses: { color: [30, 30, 30] }, outfit: plain([40, 50, 90]) })],
      [person(0.5, { outfit: plain([44, 54, 96]) })],
      [person(0.5, { glasses: { color: [34, 30, 30] }, outfit: { main: [90, 90, 100], accent: WHITE, pattern: 'print' } })],
    ]);
    const looks = scenes.map((scene) => scene[0]!.look);
    expect(looks[1]).toEqual(looks[0]);
    expect(looks[2]).toEqual(looks[0]);
    expect(looks[0]!.glasses).not.toBeNull();
    expect(looks[0]!.outfit.pattern).toBe('plain');
  });

  it('forgets glasses that were only seen once', () => {
    const scenes = steadyLooks([[person(0.5, { glasses: { color: [30, 30, 30] } })], [person(0.5)], [person(0.5)]]);
    expect(scenes.every((scene) => scene[0]!.look.glasses === null)).toBe(true);
  });

  it('follows friends who swap places', () => {
    const hijab = { cover: 'hijab' as const, coverColor: [220, 200, 200] as Rgb, outfit: plain(RED) };
    const scenes = steadyLooks([
      [person(0.3), person(0.7, hijab)],
      [person(0.3, hijab), person(0.7)],
      [person(0.3), person(0.7, hijab)],
    ]);
    expect(scenes.map((scene) => scene.map((p) => p.look.cover))).toEqual([['hair', 'hijab'], ['hijab', 'hair'], ['hair', 'hijab']]);
    expect(scenes[1]![0]!.look.outfit.main).toEqual(RED);
  });

  it('keeps poses, order and empty photos as they are', () => {
    const before = [[person(0.4)], [], [person(0.6)]];
    const after = steadyLooks(before);
    expect(after[1]).toEqual([]);
    expect(after.map((scene) => scene.map((p) => p.pose))).toEqual(before.map((scene) => scene.map((p) => p.pose)));
  });

  it('leaves someone who joins later out of the vote', () => {
    const friend = { outfit: plain(RED), skin: [120, 80, 60] as Rgb, hair: { color: [200, 180, 120] as Rgb, length: 'long' as const, texture: 'curly' as const, fringe: true } };
    const scenes = steadyLooks([[person(0.5)], [person(0.35), person(0.7, friend)], [person(0.35), person(0.7, friend)]]);
    expect(scenes[0]![0]!.look.outfit.main).toEqual(NAVY);
    expect(scenes[1]![1]!.look.outfit.main).toEqual(RED);
  });
});
