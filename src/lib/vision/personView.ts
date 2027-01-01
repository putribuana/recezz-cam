import { type Lab, quantile, rgbToLab } from './color';
import { type FaceFrame, faceFrame } from './faceFrame';
import { type Evidence, type FaceEvidence, PART } from './evidence';

/** One person's part of the photo. */
export interface PersonView {
  face: FaceEvidence;
  frame: FaceFrame;
  size: number;
  /** Lightness of the brightest things in the photo, which tells how well lit it is. */
  white: number;
  /** The segmentation class at a spot given in pixels, or null when it is outside the photo or somebody else's. */
  partAt(x: number, y: number): number | null;
  colorAt(x: number, y: number): Lab;
}

/** Further away than this, in face sizes, a pixel belongs to nobody we know. */
const REACH = 2.4;
const NOBODY = 255;

/** Gives every person in the photo their own pixels. */
export function splitPeople(evidence: Evidence): PersonView[] {
  const { size, rows, classes, pixels, faces } = evidence;
  const frames = faces.map((face) => faceFrame(face.points));
  const owners = new Uint8Array(classes.length).fill(NOBODY);
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] === 0) continue;
    const x = (i % size) / size;
    const y = Math.floor(i / size) / size;
    let nearest = REACH;
    frames.forEach((frame, person) => {
      const far = distanceToPerson(frame, x, y);
      if (far < nearest) {
        nearest = far;
        owners[i] = person;
      }
    });
  }

  giveBackHair(evidence, owners);
  giveToCloser(evidence, owners, frames);
  const white = whiteOf(evidence);

  return faces.map((face, person) => ({
    face,
    frame: frames[person]!,
    size,
    white,
    partAt(x, y) {
      const px = Math.floor(x);
      const py = Math.floor(y);
      if (px < 0 || py < 0 || px >= size || py >= rows) return null;
      const i = py * size + px;
      const part = classes[i]!;
      return part === 0 || owners[i] === person ? part : null;
    },
    colorAt(x, y) {
      const i = (Math.floor(y) * size + Math.floor(x)) * 4;
      return rgbToLab(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    },
  }));
}

function whiteOf({ size, rows, pixels }: Evidence): number {
  const lightness: number[] = [];
  for (let i = 0; i < rows * size; i += 7) lightness.push(rgbToLab(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!)[0]);
  return Math.max(0.1, quantile(lightness, 0.97));
}

/** A neighbour's part of the hair must be this much wider before the rest of it is theirs as well. */
const MOSTLY = 4;

/**
 * Long hair that touches the next person crosses the line between the two. The strip on the other side of
 * the line would give a bald man long hair, so each row of hair goes to whoever has most of it.
 */
function giveBackHair({ size, rows, classes }: Evidence, owners: Uint8Array): void {
  for (let y = 0; y < rows; y++) {
    let before: { owner: number; from: number; width: number } | null = null;
    for (let x = 0; x < size; ) {
      const i = y * size + x;
      if (classes[i] !== PART.hair || owners[i] === NOBODY) {
        before = null;
        x++;
        continue;
      }
      const owner = owners[i]!;
      let end = x;
      while (end < size && classes[y * size + end] === PART.hair && owners[y * size + end] === owner) end++;
      const width = end - x;
      if (before && width > before.width * MOSTLY) owners.fill(owner, y * size + before.from, i);
      if (before && before.width > width * MOSTLY) owners.fill(before.owner, i, y * size + end);
      before = { owner, from: x, width };
      x = end;
    }
  }
}

/**
 * Someone much closer to the camera stands in front, so the cloth below their chin is theirs, also where it
 * covers the chest of a friend further back.
 */
function giveToCloser({ size, rows, classes }: Evidence, owners: Uint8Array, frames: FaceFrame[]): void {
  frames.forEach((near, person) => {
    const covered = frames.map((far) => near.w > far.w * 1.3);
    if (!covered.includes(true)) return;
    const [left, right] = [near.chin.x - near.w * 2.2, near.chin.x + near.w * 2.2].map((x) => Math.min(size, Math.max(0, Math.round(x * size)))) as [number, number];
    for (let y = Math.round((near.chin.y + near.h * 0.25) * size); y < rows; y++) {
      for (let i = y * size + left; i < y * size + right; i++) {
        if (classes[i] === PART.cloth && owners[i] !== NOBODY && covered[owners[i]!]) owners[i] = person;
      }
    }
  });
}

/** The mean of a small square, which takes out the grain of a weak camera. A reach of 1 means 3 x 3 pixels. */
export function averageColor({ colorAt, size }: PersonView, x: number, y: number, reach: number): Lab {
  const sum: Lab = [0, 0, 0];
  const inside = (at: number) => Math.min(size - 1, Math.max(0, at));
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const [L, a, b] = colorAt(inside(x + dx), inside(y + dy));
      sum[0] += L;
      sum[1] += a;
      sum[2] += b;
    }
  }
  const pixels = (reach * 2 + 1) ** 2;
  return [sum[0] / pixels, sum[1] / pixels, sum[2] / pixels];
}

/** Around the head this is the distance to the face. Below the chin it is the distance to the line down the body. */
function distanceToPerson(frame: FaceFrame, x: number, y: number): number {
  if (y > frame.chin.y) return Math.abs(x - frame.chin.x) / frame.w + ((y - frame.chin.y) / frame.h) * 0.15;
  return Math.hypot((x - frame.cx) / frame.w, (y - frame.cy) / frame.h);
}

export interface Zone { u: [number, number]; v: [number, number] }

/** Visits a rectangle in head units, pixel by pixel. */
export function visitZone({ frame, size }: PersonView, { u, v }: Zone, visit: (x: number, y: number) => void): void {
  const stepU = 1 / (frame.w * size);
  const stepV = 1 / (frame.h * size);
  for (let vv = v[0]; vv < v[1]; vv += stepV) {
    for (let uu = u[0]; uu < u[1]; uu += stepU) {
      const [x, y] = frame.toPhoto(uu, vv);
      visit(x * size, y * size);
    }
  }
}

/** Share of each segmentation class in a zone, leaving out what lies outside the photo. */
export function partsIn(view: PersonView, zone: Zone): number[] {
  const shares = new Array<number>(6).fill(0);
  let all = 0;
  visitZone(view, zone, (x, y) => {
    const part = view.partAt(x, y);
    if (part === null) return;
    shares[part]!++;
    all++;
  });
  return shares.map((n) => n / Math.max(1, all));
}
