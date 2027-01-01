import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { type CloseUp, type Evidence, type FaceEvidence, PART } from './evidence';
import { faceFrame } from './faceFrame';
import { enlarge, findFaces, SMALL_FACE } from './faceSearch';
import { findHands } from './handSearch';
import { lighten } from './light';
import type { Models } from './models';

/** The segmentation model works at 256 x 256, so more pixels than this only cost time. */
const WORK_SIZE = 512;
const CLOSE_UP_SIZE = 256;

/** Runs the models on one landscape or square photo. */
export function observe(models: Models, photo: ImageBitmap): Evidence {
  const square = onSquare(photo);
  try {
    const { canvas, pen } = enlarge(square, { x: 0.5, y: 0.5 }, 1, WORK_SIZE);
    const rows = Math.round((WORK_SIZE * photo.height) / photo.width);
    const classes = segment(models.segments, canvas).fill(PART.background, rows * WORK_SIZE);
    const faces = findFaces(models.faces, square, { size: WORK_SIZE, classes });
    return {
      size: WORK_SIZE,
      rows,
      pixels: pen.getImageData(0, 0, WORK_SIZE, WORK_SIZE).data,
      classes,
      faces: faces.map((face) => withCloseUp(models.segments, square, face)),
      hands: findHands(models.hands, lighten(square), { size: WORK_SIZE, rows, classes }, faces.map((face) => faceFrame(face.points))),
    };
  } finally {
    square.close();
  }
}

/**
 * The models want a square, and with one every place comes out in shares of the photo's width. The rows added
 * below repeat the last row of the photo, so that bodies run on as they do in any photo.
 */
function onSquare(photo: ImageBitmap): ImageBitmap {
  const { width, height } = photo;
  const canvas = new OffscreenCanvas(width, width);
  const pen = canvas.getContext('2d')!;
  pen.drawImage(photo, 0, 0);
  pen.drawImage(photo, 0, height - 1, width, 1, 0, height, width, width - height);
  return canvas.transferToImageBitmap();
}

function segment(segments: ImageSegmenter, image: OffscreenCanvas): Uint8Array {
  const result = segments.segment(image);
  // MediaPipe reuses its memory, so the answer has to be copied out.
  const classes = result.categoryMask!.getAsUint8Array().slice();
  result.close();
  return classes;
}

/** Thin glasses on a small face disappear in the segmentation of the whole photo. */
function withCloseUp(segments: ImageSegmenter, photo: ImageBitmap, face: FaceEvidence): FaceEvidence {
  const { cx, cy, w } = faceFrame(face.points);
  if (w >= SMALL_FACE) return face;
  const { canvas, pen, left, top, side } = enlarge(photo, { x: cx, y: cy + w * 0.13 }, w * 2.6, CLOSE_UP_SIZE);
  const closeUp: CloseUp = {
    left, top, side,
    size: CLOSE_UP_SIZE,
    pixels: pen.getImageData(0, 0, CLOSE_UP_SIZE, CLOSE_UP_SIZE).data,
    classes: segment(segments, canvas),
  };
  return { ...face, closeUp };
}
