import type { Scene, Size } from '../../types';
import { pressGrain } from './grain';
import { arrange } from './layout';
import { drawPerson } from './person';

/** Small results are painted large and scaled down, so they keep the same fine lines. */
const FINEST = 800;

/** Draws everyone in the scene as chibi characters on pure white, in the shape of the photo. */
export function renderCaricature(scene: Scene, size: Size): HTMLCanvasElement {
  const factor = Math.max(1, Math.ceil(FINEST / size.h));
  const large: Size = { w: size.w * factor, h: size.h * factor };
  const [painting, ctx] = blank(large);
  for (const seat of arrange(scene, large)) drawPerson(ctx, seat, large);
  pressGrain(ctx);

  const [result, paper] = blank(size);
  paper.fillStyle = '#ffffff';
  paper.fillRect(0, 0, size.w, size.h);
  paper.imageSmoothingQuality = 'high';
  paper.drawImage(painting, 0, 0, size.w, size.h);
  return result;
}

function blank({ w, h }: Size): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw on a canvas.');
  return [canvas, ctx];
}
