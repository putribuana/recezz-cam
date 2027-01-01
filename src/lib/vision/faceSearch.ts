import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { faceFrame, inFace } from './faceFrame';
import { type Evidence, type FaceEvidence, MAX_PEOPLE, PART } from './evidence';

type Mask = Pick<Evidence, 'size' | 'classes'>;
export type Picture = ImageBitmap | OffscreenCanvas;

/** Smaller than this share of the biggest face means somebody in the background. */
const BYSTANDER = 0.4;
/** A patch of face skin at least this wide, in shares of the photo, deserves a closer look. */
const SMALLEST_FACE = 0.045;

/** The detector places the points of smaller faces a little off, so those get a closer look as well. */
export const SMALL_FACE = 0.2;

/**
 * Finds the faces in a photo. The detector was made for selfies and misses the
 * smaller faces of a group, so every patch of face skin without a face gets a
 * second try, enlarged.
 */
export function findFaces(landmarker: FaceLandmarker, photo: ImageBitmap, mask: Mask): FaceEvidence[] {
  const faces: FaceEvidence[] = [];
  const add = (found: FaceEvidence[]) => {
    for (const face of found) if (isOnFaceSkin(face, mask) && !faces.some((other) => isSameFace(face, other))) faces.push(face);
  };
  add(detect(landmarker, photo));
  for (const patch of faceSkinWithoutFace(mask, faces).slice(0, MAX_PEOPLE)) add(detectCloser(landmarker, photo, patch, patch.width * 3.5));

  const sharp = faces.map((face) => {
    const { cx, cy, w } = faceFrame(face.points);
    if (w >= SMALL_FACE) return face;
    return detectCloser(landmarker, photo, { x: cx, y: cy }, w * 3).find((closer) => isSameFace(face, closer)) ?? face;
  });
  const widths = sharp.map((face) => faceFrame(face.points).w);
  const biggest = Math.max(...widths);
  return sharp
    .map((face, i) => ({ face, width: widths[i]! }))
    .filter(({ width }) => width > biggest * BYSTANDER)
    .sort((a, b) => b.width - a.width)
    .slice(0, MAX_PEOPLE)
    .map(({ face }) => face);
}

/** Cuts a square around a spot out of the photo. The result says where the square is, in shares of the photo. */
export function enlarge(photo: Picture, spot: { x: number; y: number }, wanted: number, size: number, mirrored = false) {
  const side = Math.min(1, wanted);
  const left = Math.min(1 - side, Math.max(0, spot.x - side / 2));
  const top = Math.min(1 - side, Math.max(0, spot.y - side / 2));
  const canvas = new OffscreenCanvas(size, size);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.imageSmoothingQuality = 'high';
  if (mirrored) pen.setTransform(-1, 0, 0, 1, size, 0);
  pen.drawImage(photo, left * photo.width, top * photo.height, side * photo.width, side * photo.height, 0, 0, size, size);
  return { canvas, pen, left, top, side };
}

function detectCloser(landmarker: FaceLandmarker, photo: ImageBitmap, spot: { x: number; y: number }, wanted: number): FaceEvidence[] {
  const { canvas, left, top, side } = enlarge(photo, spot, wanted, 512);
  return detect(landmarker, canvas).map((face) => ({
    ...face,
    points: face.points.map((p) => ({ x: left + p.x * side, y: top + p.y * side, z: p.z * side })),
  }));
}

function detect(landmarker: FaceLandmarker, image: Picture): FaceEvidence[] {
  const found = landmarker.detect(image);
  return found.faceLandmarks.map((points, i) => ({
    points,
    shapes: Object.fromEntries((found.faceBlendshapes[i]?.categories ?? []).map((c) => [c.categoryName, c.score])),
  }));
}

/** Fists and patterns sometimes pass for a face, but the segmentation does not call them face skin. */
function isOnFaceSkin(face: FaceEvidence, { classes, size }: Mask): boolean {
  const frame = faceFrame(face.points);
  let inside = 0;
  let skin = 0;
  for (let v = -0.35; v <= 0.4; v += 0.05) {
    for (let u = -0.3; u <= 0.3; u += 0.05) {
      const [x, y] = frame.toPhoto(u, v);
      const part = classes[Math.floor(y * size) * size + Math.floor(x * size)];
      if (x < 0 || x >= 1 || part === undefined) continue;
      inside++;
      if (part === PART.faceSkin) skin++;
    }
  }
  return inside > 0 && skin / inside > 0.4;
}

function isSameFace(a: FaceEvidence, b: FaceEvidence): boolean {
  const p = faceFrame(a.points);
  const q = faceFrame(b.points);
  return Math.hypot(p.cx - q.cx, p.cy - q.cy) < 0.5 * Math.max(p.w, q.w);
}

interface Patch { x: number; y: number; width: number }

/** Connected patches of face skin that no known face explains, biggest first. */
function faceSkinWithoutFace({ classes, size }: Mask, faces: FaceEvidence[]): Patch[] {
  const frames = faces.map((face) => faceFrame(face.points));
  const open = new Uint8Array(classes.length);
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] !== PART.faceSkin) continue;
    const x = (i % size) / size;
    const y = Math.floor(i / size) / size;
    if (!frames.some((frame) => inFace(frame, x, y, 1.5))) open[i] = 1;
  }

  const patches: Patch[] = [];
  const queue: number[] = [];
  for (let start = 0; start < open.length; start++) {
    if (!open[start]) continue;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    open[start] = 0;
    queue.push(start);
    while (queue.length > 0) {
      const i = queue.pop()!;
      const x = i % size;
      count++;
      sumX += x;
      sumY += Math.floor(i / size);
      for (const next of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
        if (open[next]) {
          open[next] = 0;
          queue.push(next);
        }
      }
    }
    const width = Math.sqrt(count) / size;
    if (width > SMALLEST_FACE) patches.push({ x: sumX / count / size, y: sumY / count / size, width });
  }
  return patches.sort((a, b) => b.width - a.width);
}
