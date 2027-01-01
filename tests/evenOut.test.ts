import { describe, expect, it } from 'vitest';
import { evenOut } from '../src/lib/caricature/evenOut';
import type { Scene } from '../src/types';
import { SCENES } from './fixtures/people';

const withFaces = (scene: Scene, faces: { cx?: number; cy: number; w: number }[]): Scene =>
  scene.map((person, i) => ({
    ...person,
    pose: { ...person.pose, face: { ...person.pose.face, ...faces[i], h: faces[i].w * 1.3 } },
  }));

const centres = (scene: Scene) => scene.map(({ pose }) => pose.face.cx);
const heights = (scene: Scene) => scene.map(({ pose }) => pose.face.cy);

describe('evenOut', () => {
  it('gives everyone the same head size and keeps the face shape', () => {
    const [near, far] = evenOut(withFaces(SCENES.duoVictory, [{ cy: 0.5, w: 0.36 }, { cy: 0.5, w: 0.18 }]));
    expect(near.pose.face.w).toBeCloseTo(0.27);
    expect(far.pose.face.w).toBeCloseTo(0.27);
    expect(far.pose.face.h / far.pose.face.w).toBeCloseTo(1.3);
  });

  it('brings two very different heights almost level, tallest still on top', () => {
    const [low, high] = evenOut(withFaces(SCENES.duoVictory, [{ cy: 0.7, w: 0.24 }, { cy: 0.3, w: 0.24 }]));
    expect(low.pose.face.cy - high.pose.face.cy).toBeCloseTo(0.06);
  });

  it('keeps the average height, which tells how much of the bodies the photo shows', () => {
    const scene = evenOut(withFaces(SCENES.duoVictory, [{ cy: 0.3, w: 0.24 }, { cy: 0.5, w: 0.24 }]));
    const average = heights(scene).reduce((sum, cy) => sum + cy, 0) / scene.length;
    expect(average).toBeCloseTo(0.4);
  });

  it('draws people who stood at the edges of the photo together in the middle', () => {
    const [left, right] = centres(evenOut(withFaces(SCENES.duoVictory, [{ cx: 0.08, cy: 0.5, w: 0.24 }, { cx: 0.9, cy: 0.5, w: 0.24 }])));
    expect((left + right) / 2).toBeCloseTo(0.5);
    expect(right - left).toBeCloseTo(0.56);
    // People who already stand close keep their distance.
    const [a, b] = centres(evenOut(withFaces(SCENES.duoVictory, [{ cx: 0.35, cy: 0.5, w: 0.24 }, { cx: 0.6, cy: 0.5, w: 0.24 }])));
    expect(b - a).toBeCloseTo(0.25);
  });

  it('moves hands together with the head', () => {
    const before = withFaces(SCENES.duoVictory, [{ cx: 0.1, cy: 0.7, w: 0.24 }, { cx: 0.9, cy: 0.3, w: 0.24 }]);
    const after = evenOut(before);
    before.forEach(({ pose }, i) => {
      expect(after[i].pose.hands[0].x - after[i].pose.face.cx).toBeCloseTo(pose.hands[0].x - pose.face.cx);
      expect(after[i].pose.hands[0].y - after[i].pose.face.cy).toBeCloseTo(pose.hands[0].y - pose.face.cy);
    });
  });

  it('keeps the rows of a larger group and leaves one person alone', () => {
    const before = heights(SCENES.group);
    const after = heights(evenOut(SCENES.group));
    before.forEach((cy, i) => expect(after[i] - cy).toBeCloseTo(after[0] - before[0]));
    expect(evenOut(SCENES.soloLong)).toBe(SCENES.soloLong);
  });

  it('never changes the colours', () => {
    expect(evenOut(SCENES.trio).map((p) => p.look)).toEqual(SCENES.trio.map((p) => p.look));
  });
});
