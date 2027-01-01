import type { Expression, Hand, Look, Person, Pose, Scene } from '../../src/types';

/** The scenes were composed for a square photo. The landscape photo is cut from its middle. */
const UP = 0.125;

const calm: Expression = { mouth: 'smile', mouthOpen: 0, leftEyeClosed: false, rightEyeClosed: false, browsUp: false };
const pose = (cx: number, cy: number, w: number, over: Partial<Pose> = {}): Pose => ({
  face: { cx, cy: cy - UP, w, h: w * 1.3 }, roll: 0, yaw: 0, expression: calm, hands: [], ...over,
});
const look = (over: Partial<Look>): Look => ({
  skin: [224, 172, 135], cover: 'hair', coverColor: [0, 0, 0],
  hair: { color: [38, 28, 26], length: 'short', texture: 'straight', fringe: true },
  glasses: null, beard: null, outfit: { main: [240, 240, 236], accent: null, pattern: 'plain' }, ...over,
});
const hand = (gesture: Hand['gesture'], x: number, y: number, over: Partial<Hand> = {}): Hand => ({
  gesture, x, y: y - UP, size: 0.2, angle: 0, thumbRight: x < 0.5, ...over,
});

export const LOOKS = {
  hijabBlue: look({ cover: 'hijab', coverColor: [91, 123, 224], skin: [237, 187, 148], outfit: { main: [245, 183, 49], accent: [217, 151, 27], pattern: 'stripes-h' } }),
  hijabBlack: look({ cover: 'hijab', coverColor: [30, 28, 32], skin: [205, 150, 112], glasses: { color: [30, 26, 26] }, outfit: { main: [150, 30, 52], accent: null, pattern: 'plain' } }),
  hijabCream: look({ cover: 'hijab', coverColor: [232, 214, 190], outfit: { main: [96, 118, 88], accent: [236, 226, 204], pattern: 'print' } }),
  curlyGlasses: look({ skin: [201, 140, 98], hair: { color: [42, 27, 30], length: 'short', texture: 'curly', fringe: true }, glasses: { color: [42, 27, 30] }, outfit: { main: [240, 96, 58], accent: null, pattern: 'plain' } }),
  longStraight: look({ hair: { color: [52, 34, 28], length: 'long', texture: 'straight', fringe: false }, outfit: { main: [28, 32, 74], accent: [244, 244, 240], pattern: 'layered' } }),
  longCurly: look({ skin: [150, 98, 66], hair: { color: [30, 22, 22], length: 'long', texture: 'curly', fringe: false }, outfit: { main: [238, 158, 190], accent: null, pattern: 'plain' } }),
  bobFringe: look({ skin: [246, 208, 182], hair: { color: [120, 74, 44], length: 'medium', texture: 'straight', fringe: true }, outfit: { main: [70, 150, 142], accent: [240, 240, 232], pattern: 'stripes-v' } }),
  shortMan: look({ skin: [214, 158, 118], outfit: { main: [24, 24, 26], accent: null, pattern: 'plain' } }),
  bald: look({ skin: [168, 112, 78], hair: { color: [40, 30, 28], length: 'bald', texture: 'straight', fringe: false }, outfit: { main: [250, 250, 248], accent: null, pattern: 'plain' } }),
  hat: look({ cover: 'hat', coverColor: [48, 92, 160], outfit: { main: [130, 132, 138], accent: null, pattern: 'plain' } }),
} satisfies Record<string, Look>;

const p = (l: Look, q: Pose): Person => ({ look: l, pose: q });

/** One person, two people, a group, tilted heads, every expression, every gesture. */
export const SCENES: Record<string, Scene> = {
  duoVictory: [
    p(LOOKS.hijabBlue, pose(0.32, 0.5, 0.24, { roll: -0.06, hands: [hand('victory', 0.09, 0.66, { angle: -0.14 })] })),
    p(LOOKS.curlyGlasses, pose(0.66, 0.42, 0.24, { roll: 0.07, hands: [hand('victory', 0.9, 0.56, { angle: 0.14 })] })),
  ],
  duoWink: [
    p(LOOKS.hijabBlack, pose(0.32, 0.48, 0.24, { roll: 0.15, expression: { ...calm, rightEyeClosed: true } })),
    p(LOOKS.shortMan, pose(0.68, 0.44, 0.25, { roll: -0.14, expression: { mouth: 'tongue', mouthOpen: 0.3, leftEyeClosed: true, rightEyeClosed: false, browsUp: true } })),
  ],
  soloHijab: [p(LOOKS.hijabCream, pose(0.5, 0.46, 0.32, { expression: { mouth: 'open', mouthOpen: 0.7, leftEyeClosed: true, rightEyeClosed: true, browsUp: true } }))],
  soloLong: [p(LOOKS.longStraight, pose(0.5, 0.46, 0.32, { yaw: 0.35, hands: [hand('open', 0.84, 0.6)] }))],
  soloMan: [p(LOOKS.shortMan, pose(0.46, 0.45, 0.34, { expression: { ...calm, mouth: 'neutral' }, hands: [hand('thumb', 0.82, 0.74)] }))],
  soloBob: [p(LOOKS.bobFringe, pose(0.52, 0.47, 0.3, { expression: { ...calm, mouth: 'pucker' }, hands: [hand('love', 0.14, 0.62)] }))],
  trio: [
    p(LOOKS.longCurly, pose(0.2, 0.5, 0.18, { expression: { ...calm, mouth: 'grin', mouthOpen: 0.3 } })),
    p(LOOKS.hat, pose(0.5, 0.42, 0.18)),
    p(LOOKS.bald, pose(0.8, 0.5, 0.18, { expression: { ...calm, mouth: 'open', mouthOpen: 0.5 } })),
  ],
  group: [
    p(LOOKS.hijabBlue, pose(0.14, 0.55, 0.13)), p(LOOKS.curlyGlasses, pose(0.33, 0.42, 0.13)),
    p(LOOKS.hijabCream, pose(0.52, 0.56, 0.13)), p(LOOKS.bobFringe, pose(0.7, 0.42, 0.13)),
    p(LOOKS.shortMan, pose(0.88, 0.55, 0.13)),
  ],
  closeUp: [p(LOOKS.hijabBlack, pose(0.5, 0.5, 0.5))],
  // The couple from public/samples/photo-1..3.svg. Their caricatures sit next to those photos in the
  // headline, so clothes must match the photos and both heads must be equally big and almost level.
  headlinePeace: [
    p(LOOKS.hijabBlue, pose(0.31, 0.48, 0.24, { hands: [hand('victory', 0.12, 0.68, { angle: -0.14 })] })),
    p(LOOKS.curlyGlasses, pose(0.69, 0.46, 0.24, { hands: [hand('victory', 0.88, 0.66, { angle: 0.14 })] })),
  ],
  headlineLean: [
    p(LOOKS.hijabBlue, pose(0.31, 0.48, 0.24, { roll: 0.09 })),
    p(LOOKS.curlyGlasses, pose(0.69, 0.46, 0.24, { roll: -0.09 })),
  ],
  headlineCheer: [
    p(LOOKS.hijabBlue, pose(0.31, 0.48, 0.24, { expression: { ...calm, mouth: 'grin', leftEyeClosed: true, rightEyeClosed: true, browsUp: true }, hands: [hand('open', 0.12, 0.64)] })),
    p(LOOKS.curlyGlasses, pose(0.69, 0.46, 0.24, { expression: { ...calm, mouth: 'grin', leftEyeClosed: true, rightEyeClosed: true, browsUp: true }, hands: [hand('open', 0.88, 0.62)] })),
  ],
};
