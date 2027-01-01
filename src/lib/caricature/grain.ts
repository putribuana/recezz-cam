import { createRng } from './random';

const TILE = 256;
let tile: HTMLCanvasElement | null = null;

/** Paper tooth: fine black and white specks that cancel out, so the average colour stays the same. */
function grainTile(): HTMLCanvasElement {
  if (tile) return tile;
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const rng = createRng(20240117);
  const fine = Array.from({ length: TILE * TILE }, () => rng() * 2 - 1);
  const at = (x: number, y: number): number => fine[((y + TILE) % TILE) * TILE + ((x + TILE) % TILE)] ?? 0;
  const image = ctx.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const near = (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4;
      const clump = (at(x >> 2, y >> 2) + at((x >> 2) + 91, (y >> 1) + 17)) / 2;
      const value = near + clump * 0.12;
      const i = (y * TILE + x) * 4;
      const tone = value > 0 ? 255 : 0;
      image.data[i] = tone;
      image.data[i + 1] = tone;
      image.data[i + 2] = tone;
      image.data[i + 3] = Math.min(255, Math.abs(value) * 21);
    }
  }
  ctx.putImageData(image, 0, 0);
  tile = canvas;
  return canvas;
}

/** Presses paper grain into everything already painted and leaves empty canvas empty. */
export function pressGrain(ctx: CanvasRenderingContext2D): void {
  const pattern = ctx.createPattern(grainTile(), 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
