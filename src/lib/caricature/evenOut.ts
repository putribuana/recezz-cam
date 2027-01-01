import type { Person, Scene } from '../../types';

/** How far a head may sit above or below the average, as a share of the picture. */
const MAX_STEP = 0.03;

/** Two rows are at least this far apart, in face widths. Less is only a difference in height between people. */
const ROW_GAP = 0.5;

/** Heads stay within this distance of the middle, so a group that stood far apart is drawn together. */
const MAX_SPREAD = 0.28;

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** This many people side by side would be drawn very small. */
const MANY = 4;

/**
 * Who sits in the front row, or null when everybody stands side by side. Four or five people always make
 * two rows, or their heads would be tiny. When the photo shows them in one line, every other one moves to
 * the front: the ones who are lower in the photo, but never more than sit behind them.
 */
export function frontRow(scene: Scene): Set<Person> | null {
  const line = rowLine(scene);
  if (line !== null) return new Set(scene.filter(({ pose }) => pose.face.cy > line));
  if (scene.length < MANY) return null;
  const inOrder = [...scene].sort((a, b) => a.pose.face.cx - b.pose.face.cx);
  const [even, odd] = [0, 1].map((start) => inOrder.filter((_, i) => i % 2 === start)) as [Person[], Person[]];
  const height = (people: Person[]): number => mean(people.map(({ pose }) => pose.face.cy));
  return new Set(even.length === odd.length && height(even) > height(odd) ? even : odd);
}

/**
 * The height that separates two rows, or null when everybody stands side by side. A row is two people or
 * more, so one tall or small person never makes a second row.
 */
function rowLine(scene: Scene): number | null {
  const heights = scene.map(({ pose }) => pose.face.cy).sort((a, b) => a - b);
  let widest = ROW_GAP * mean(scene.map(({ pose }) => pose.face.w));
  let line: number | null = null;
  for (let i = 2; i <= heights.length - 2; i++) {
    const [above, below] = [heights[i - 1] ?? 0, heights[i] ?? 0];
    if (below - above <= widest) continue;
    widest = below - above;
    line = (above + below) / 2;
  }
  return line;
}

/**
 * Whoever sits closer to the camera looks bigger in the photo. In the drawing everyone gets the same
 * head size, and people side by side stand almost level, so nobody towers over the others. Two clear rows
 * stay two rows, because pulling them level would stack the heads. The group is also drawn in the middle
 * from left to right, close together, whatever side of the photo it stood on. Its height stays as it was,
 * because that tells how much of the bodies the photo shows.
 */
export function evenOut(scene: Scene): Scene {
  if (scene.length < 2) return scene;
  const width = mean(scene.map(({ pose }) => pose.face.w));
  const middle = mean(scene.map(({ pose }) => pose.face.cy));
  const centre = mean(scene.map(({ pose }) => pose.face.cx));
  const spread = Math.max(...scene.map(({ pose }) => Math.abs(pose.face.cx - centre)));
  const inRows = rowLine(scene) !== null;
  const closer = spread > MAX_SPREAD ? MAX_SPREAD / spread : 1;

  return scene.map((person): Person => {
    const { face, hands } = person.pose;
    const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, face.cy - middle));
    const cy = inRows ? face.cy : middle + step;
    const cx = 0.5 + (face.cx - centre) * closer;
    const scale = width / face.w;
    return {
      ...person,
      pose: {
        ...person.pose,
        face: { cx, cy, w: width, h: face.h * scale },
        // Hands keep their place next to the head they belong to.
        hands: hands.map((hand) => ({ ...hand, x: hand.x + cx - face.cx, y: hand.y + cy - face.cy, size: hand.size * scale })),
      },
    };
  });
}
