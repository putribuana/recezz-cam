import { describe, expect, it } from 'vitest';
import type { Rgb } from '../src/types';
import { labToRgb, rgbDistance, rgbToLab } from '../src/lib/vision/color';
import type { Evidence, FaceEvidence, Point } from '../src/lib/vision/evidence';
import { PART } from '../src/lib/vision/evidence';
import { readBeard, readCover, readGlasses, readHair, readSkin } from '../src/lib/vision/head';
import { splitPeople } from '../src/lib/vision/personView';

/* ---------- A painted person: a map of what the segmentation would say, with a face in it ---------- */

const SIZE = 96;
const FACE_W = 0.3;
const FACE_H = FACE_W * 1.3;

/** Head units: u is -0.5 at the left cheek and 0.5 at the right, v is -0.5 at the hairline and 0.5 at the chin. */
type Area = (u: number, v: number) => boolean;

/** Paints a bare face at height `cy`, then each layer over it. Later layers win. */
function person(cy: number, ...layers: [part: number, area: Area][]) {
  const classes = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = (x / SIZE - 0.5) / FACE_W;
      const v = (y / SIZE - cy) / FACE_H;
      if (isFace(u, v)) classes[y * SIZE + x] = PART.faceSkin;
      for (const [part, area] of layers) if (area(u, v)) classes[y * SIZE + x] = part;
    }
  }
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(120);
  const evidence: Evidence = { size: SIZE, rows: SIZE, pixels, classes, faces: [face(cy)], hands: [] };
  return splitPeople(evidence)[0]!;
}

function face(cy: number): FaceEvidence {
  const points: Point[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: cy, z: 0 }));
  const put = (index: number, u: number, v: number) => (points[index] = { x: 0.5 + u * FACE_W, y: cy + v * FACE_H, z: 0 });
  put(10, 0, 0.5 - 1 / 1.14); // the middle of the forehead, just below the hairline
  put(152, 0, 0.5);
  put(234, -0.5, 0);
  put(454, 0.5, 0);
  put(33, -0.2, -0.05);
  put(263, 0.2, -0.05);
  for (const side of [0, 1]) {
    const mirror = side ? 1 : -1;
    put([50, 280][side]!, 0.3 * mirror, 0.1);
    put([212, 432][side]!, 0.22 * mirror, 0.3);
    put([165, 391][side]!, 0.1 * mirror, 0.2);
  }
  put(200, 0, 0.42);
  return { points, shapes: {} };
}

const isFace: Area = (u, v) => Math.hypot(u, v) < 0.5;
const hair: Area = (u, v) => !isFace(u, v) && Math.hypot(u / 0.72, (v + 0.08) / 0.68) < 1 && v < 0.3;
const bareCrown: Area = (u, v) => !isFace(u, v) && Math.hypot(u / 0.6, v / 0.75) < 1 && v < 0;
const overForehead: Area = (u, v) => v < -0.42 && v > -1 && Math.abs(u) < 0.75;
const besideHead: Area = (u, v) => u > 0.7 && u < 1.3 && v > -0.6 && v < 0.1;

describe('readHair', () => {
  it('sees hair that surrounds the face', () => {
    expect(readHair(person(0.5, [PART.hair, hair]), 'hair').length).not.toBe('bald');
  });

  it('calls a head bald when the crown is bare skin', () => {
    expect(readHair(person(0.5, [PART.bodySkin, bareCrown]), 'hair').length).toBe('bald');
  });

  it('calls a shaved head bald, but not very short hair', () => {
    const upTo = (height: number): Area => (u, v) => !isFace(u, v) && v < 0 && Math.hypot(u / 0.5, v / height) < 1;
    expect(readHair(person(0.5, [PART.hair, upTo(0.56)]), 'hair').length).toBe('bald');
    expect(readHair(person(0.5, [PART.hair, upTo(0.66)]), 'hair').length).toBe('short');
  });

  it('does not call a head bald when the photo cuts it off at the top', () => {
    expect(readHair(person(0.16), 'hair').length).not.toBe('bald');
  });
});

describe('hair that touches somebody else', () => {
  /** A bald person at the right cheek of someone whose hair crosses the line between them. */
  const wideHair: Area = (u, v) => !isFace(u, v) && Math.abs(u) < 0.95 && v > -0.75 && v < 0.6 && !isFace(u - 1.5, v);

  it('stays with the one who has most of it', () => {
    const classes = new Uint8Array(SIZE * SIZE);
    const w = 0.22;
    for (let i = 0; i < classes.length; i++) {
      const u = ((i % SIZE) / SIZE - 0.3) / w;
      const v = (Math.floor(i / SIZE) / SIZE - 0.5) / (w * 1.3);
      if (isFace(u, v) || isFace(u - 1.5, v)) classes[i] = PART.faceSkin;
      else if (wideHair(u, v)) classes[i] = PART.hair;
    }
    const moved = (cx: number): FaceEvidence => {
      const { points, shapes } = face(0.5);
      return { shapes, points: points.map(({ x, y, z }) => ({ x: cx + ((x - 0.5) / FACE_W) * w, y: 0.5 + ((y - 0.5) / FACE_W) * w, z })) };
    };
    const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(120);
    const [her, him] = splitPeople({ size: SIZE, rows: SIZE, pixels, classes, faces: [moved(0.3), moved(0.3 + 1.5 * w)], hands: [] });
    expect(readHair(him!, 'hair').length).toBe('bald');
    expect(['medium', 'long']).toContain(readHair(her!, 'hair').length);
  });
});

describe('readSkin', () => {
  const lit = (skin: Rgb, around: Rgb) => {
    const view = person(0.5);
    const paint = (color: Rgb) => rgbToLab(...color);
    return labToRgb(readSkin({ ...view, white: paint(around)[0], colorAt: () => paint(skin) }));
  };

  it('keeps the colour of skin in good light', () => {
    for (const skin of [[236, 188, 160], [190, 132, 100], [104, 66, 48]] as Rgb[]) expect(rgbDistance(lit(skin, [250, 250, 250]), skin)).toBeLessThan(0.025);
  });

  it('lightens a dim photo, but not in good light', () => {
    const skin: Rgb = [150, 104, 80];
    expect(rgbToLab(...lit(skin, [150, 150, 150]))[0]).toBeGreaterThan(rgbToLab(...skin)[0] + 0.05);
  });

  it('takes the blue of a lamp out of the skin', () => {
    const [r, , b] = lit([215, 186, 198], [245, 245, 245]);
    expect(r - b).toBeGreaterThan(30);
  });
});

describe('readBeard', () => {
  const skin = rgbToLab(210, 160, 132);
  const dark = rgbToLab(52, 40, 36);
  /** Paints dark hair on part of the face. */
  const bearded = (area: Area) => {
    const view = person(0.5);
    return readBeard({ ...view, colorAt: (x, y) => (area((x / SIZE - 0.5) / FACE_W, (y / SIZE - 0.5) / FACE_H) ? dark : skin) });
  };

  it('sees a full beard, and a moustache with a beard on the chin', () => {
    expect(bearded((_, v) => v > 0.15)).not.toBeNull();
    expect(bearded((u, v) => v > 0.15 && Math.abs(u) < 0.16)).not.toBeNull();
  });

  it('sees none in a clean face, a shadow on one side or a moustache alone', () => {
    expect(bearded(() => false)).toBeNull();
    expect(bearded((u) => u < 0)).toBeNull();
    expect(bearded((u, v) => v > 0.15 && v < 0.25 && Math.abs(u) < 0.16)).toBeNull();
  });
});

describe('readGlasses', () => {
  const lenses: Area = (u, v) => Math.abs(Math.abs(u) - 0.2) < 0.16 && v > -0.2 && v < 0.06;
  const mask: Area = (u, v) => isFace(u, v) && v > -0.02;

  it('sees glasses, but not a mask that reaches up to the eyes', () => {
    expect(readGlasses(person(0.5, [PART.other, lenses]))).not.toBeNull();
    expect(readGlasses(person(0.5, [PART.other, mask]))).toBeNull();
  });

  it('still sees glasses above a mask', () => {
    const low: Area = (u, v) => isFace(u, v) && v > 0.12;
    expect(readGlasses(person(0.5, [PART.other, lenses], [PART.other, low]))).not.toBeNull();
  });
});

describe('readCover', () => {
  const allRound: Area = (u, v) => !isFace(u, v) && Math.hypot(u, v) < 0.8;

  it('reads cloth all round the face as a hijab, also when a shadow passes for a beard', () => {
    const view = person(0.5, [PART.cloth, allRound]);
    expect(readCover(view).cover).toBe('hijab');
    expect(readCover(view, true).cover).toBe('hijab');
  });

  it('does not take a beard and a collar below a hat for a scarf', () => {
    const brim: Area = (u, v) => v < -0.3 && v > -1 && Math.abs(u) < 0.9;
    const belowMouth: Area = (u, v) => !isFace(u, v) && v > 0.32 && Math.abs(u) < 0.9;
    const view = person(0.5, [PART.other, brim], [PART.cloth, belowMouth]);
    expect(readCover(view).cover).toBe('hat');
    expect(readCover(view, true).cover).toBe('hat');
  });

  it('reads a loose scarf over the hair as a hijab, but not the clothes of somebody behind', () => {
    const fringe: Area = (u, v) => !isFace(u, v) && Math.hypot(u, v) < 0.68 && v < 0.1;
    const scarf: Area = (u, v) => !isFace(u, v) && !fringe(u, v) && Math.hypot(u, v) < 0.95;
    const friend: Area = (u, v) => !isFace(u, v) && !fringe(u, v);
    expect(readCover(person(0.5, [PART.hair, fringe], [PART.cloth, scarf])).cover).toBe('hijab');
    expect(readCover(person(0.5, [PART.hair, fringe], [PART.cloth, friend])).cover).toBe('hair');
  });

  it('reads a veil over the mouth as a hijab, but not a mask below a cap', () => {
    const overMouth: Area = (u, v) => Math.abs(u) < 0.45 && v > 0.1 && v < 0.5;
    const cap: Area = (u, v) => v < -0.3 && v > -1 && Math.abs(u) < 0.6;
    const scarf: Area = (u, v) => !isFace(u, v) && Math.hypot(u, v) < 0.8 && v < 0.2;
    expect(readCover(person(0.5, [PART.other, cap], [PART.cloth, scarf], [PART.cloth, overMouth]), true).cover).toBe('hijab');
    expect(readCover(person(0.5, [PART.other, cap], [PART.other, overMouth])).cover).toBe('hat');
  });

  it('gives no hijab to anyone whose hair shows on top, whatever is wrapped around the neck', () => {
    const boa: Area = (u, v) => allRound(u, v) && v > -0.45;
    expect(readCover(person(0.5, [PART.hair, hair], [PART.cloth, boa])).cover).toBe('hair');
  });

  it('sees a hat above a fringe, but not a headband or a friend behind', () => {
    const onCrown: Area = (u, v) => v < -0.54 && v > -1 && Math.abs(u) < 0.8;
    const band: Area = (u, v) => v < -0.54 && v > -1 && Math.abs(u) < 0.42;
    const friend: Area = (_, v) => v < -0.68;
    const cover = (...layers: [number, Area][]) => readCover(person(0.5, [PART.hair, hair], ...layers)).cover;
    expect(cover([PART.other, onCrown])).toBe('hat');
    expect(cover([PART.cloth, onCrown])).toBe('hat');
    expect(cover([PART.other, band])).toBe('hair');
    expect(cover([PART.cloth, friend])).toBe('hair');
  });

  it('still sees the hijab when hands in front of the chin hide part of it', () => {
    const atChin: Area = (u, v) => Math.abs(u) < 0.4 && v > 0.38;
    const pinnedCap: Area = (u, v) => allRound(u, v) && v < -0.3 && Math.abs(u) < 0.14;
    expect(readCover(person(0.5, [PART.cloth, allRound], [PART.other, pinnedCap], [PART.bodySkin, atChin])).cover).toBe('hijab');
    // The photo may cut off the top of the head as well.
    expect(readCover(person(0.16, [PART.cloth, allRound], [PART.bodySkin, atChin])).cover).toBe('hijab');
  });

  it('reads cloth over the forehead only as a hat', () => {
    expect(readCover(person(0.5, [PART.hair, hair], [PART.cloth, overForehead])).cover).toBe('hat');
  });

  it('does not take a sleeve held over the head for a hat', () => {
    expect(readCover(person(0.5, [PART.hair, hair], [PART.cloth, overForehead], [PART.cloth, besideHead])).cover).toBe('hair');
  });
});
