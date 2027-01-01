import type { Scene, Size } from '../../types';
import { steadyLooks } from '../vision';
import { evenOut } from './evenOut';
import { renderCaricature } from './index';

/** Nobody was found in any of the photos, so there is nothing to draw. */
export class NoFaceError extends Error {}

/** A photo where the face was hidden borrows the people from the closest photo that has them. */
function fillGaps(scenes: Scene[]): Scene[] {
  return scenes.map((scene, i) => {
    if (scene.length > 0) return scene;
    const others = scenes.map((other, j) => ({ other, distance: Math.abs(i - j) })).filter(({ other }) => other.length > 0);
    return others.sort((a, b) => a.distance - b.distance)[0].other;
  });
}

/** Turns what was read from the photos into one drawing per photo. */
export async function makeCaricatures(scenes: Promise<Scene>[], size: Size): Promise<HTMLCanvasElement[]> {
  const read = await Promise.all(scenes);
  if (read.every((scene) => scene.length === 0)) throw new NoFaceError('No face found in the photos');

  const drawings: HTMLCanvasElement[] = [];
  for (const scene of steadyLooks(fillGaps(read))) {
    drawings.push(renderCaricature(evenOut(scene), size));
    // Let the page breathe between drawings.
    await new Promise((resolve) => setTimeout(resolve));
  }
  return drawings;
}
