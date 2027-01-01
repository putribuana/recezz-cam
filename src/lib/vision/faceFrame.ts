import type { Point } from './evidence';

/** Numbers of the face points this app uses, as numbered by MediaPipe. Left and right are the picture's. */
export const POINT = {
  forehead: 10, chin: 152,
  leftCheek: 234, rightCheek: 454, leftEye: 33, rightEye: 263,
} as const;

/**
 * The topmost face point sits in the middle of the forehead. The hairline is
 * about this much further up, in shares of the distance from there to the chin.
 */
const HAIRLINE = 0.14;

/** A ruler that is attached to the head, so that "beside the cheek" means the same for every face. */
export interface FaceFrame {
  /** Centre, width and height (hairline to chin) in shares of the photo. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  roll: number;
  yaw: number;
  chin: { x: number; y: number };
  /** Head units: u is -0.5 at the left cheek and 0.5 at the right, v is -0.5 at the hairline and 0.5 at the chin. */
  toHead(x: number, y: number): [u: number, v: number];
  toPhoto(u: number, v: number): [x: number, y: number];
}

export function faceFrame(points: readonly Point[]): FaceFrame {
  const at = (index: number): Point => points[index]!;
  const left = at(POINT.leftCheek);
  const right = at(POINT.rightCheek);
  const eyes = { x: at(POINT.rightEye).x - at(POINT.leftEye).x, y: at(POINT.rightEye).y - at(POINT.leftEye).y };
  const roll = Math.atan2(eyes.y, eyes.x);

  // Depth is included, so turning the head does not make it look narrower.
  const w = Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z);
  const cheekDepth = Math.atan2(right.z - left.z, Math.hypot(right.x - left.x, right.y - left.y));

  const chin = at(POINT.chin);
  const top = at(POINT.forehead);
  const rise = Math.hypot(top.x - chin.x, top.y - chin.y);
  const h = rise * (1 + HAIRLINE);
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const cx = chin.x + (h / 2) * sin;
  const cy = chin.y - (h / 2) * cos;

  return {
    cx, cy, w, h, roll,
    // Looking 45 degrees aside counts as fully turned.
    yaw: Math.min(1, Math.max(-1, cheekDepth / (Math.PI / 4))),
    chin: { x: chin.x, y: chin.y },
    toHead(x, y) {
      const dx = x - cx;
      const dy = y - cy;
      return [(dx * cos + dy * sin) / w, (-dx * sin + dy * cos) / h];
    },
    toPhoto(u, v) {
      const dx = u * w;
      const dy = v * h;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    },
  };
}

/** Whether a spot lies on the face oval, grown by `scale`. */
export function inFace(frame: FaceFrame, x: number, y: number, scale = 1): boolean {
  const [u, v] = frame.toHead(x, y);
  return Math.hypot(u, v) < 0.5 * scale;
}
