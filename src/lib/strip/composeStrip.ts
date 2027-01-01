import { CONFIG } from '../../config';
import { FRAME_SIZE } from '../../data/frames';
import type { PhotoFrame } from '../../types';
import { canvasToBlob } from '../camera/capture';

/** What the visitor takes home: the strips tight together, without any border, as they came out of the printer. */
export interface Keepsake {
  /** Full quality, for saving and printing. */
  png: Blob;
  /** Much smaller, for sending to someone. */
  jpeg: Blob;
}

/** Draws a picture so it fills the box and keeps its proportions, like CSS object-fit: cover. */
function drawCover(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Three pictures behind the high-resolution frame. */
function drawStrip(ctx: CanvasRenderingContext2D, frame: PhotoFrame, art: HTMLImageElement, pictures: HTMLCanvasElement[]) {
  const { x, y, w, h, r } = frame.window;
  pictures.forEach((picture, i) => {
    ctx.save();
    ctx.beginPath();
    // One unit wider than the window, so no gap shows next to the frame.
    ctx.roundRect(x - 1, y[i] - 1, w + 2, h + 2, r);
    ctx.clip();
    drawCover(ctx, picture, x - 1, y[i] - 1, w + 2, h + 2);
    ctx.restore();
  });
  ctx.drawImage(art, 0, 0, FRAME_SIZE.w, FRAME_SIZE.h);
}

/** Puts one strip per set of three pictures side by side. */
export async function composeKeepsake(frame: PhotoFrame, sets: HTMLCanvasElement[][]): Promise<Keepsake> {
  const art = new Image();
  art.src = frame.print;
  await art.decode();

  const scale = CONFIG.stripWidth / FRAME_SIZE.w;
  const canvas = document.createElement('canvas');
  canvas.width = sets.length * FRAME_SIZE.w * scale;
  canvas.height = FRAME_SIZE.h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  // JPEG has no transparency, so anything the pictures leave open would turn black.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  sets.forEach((pictures, i) => {
    ctx.save();
    ctx.translate(i * FRAME_SIZE.w, 0);
    drawStrip(ctx, frame, art, pictures);
    ctx.restore();
  });
  const [png, jpeg] = await Promise.all([canvasToBlob(canvas), canvasToBlob(canvas, 'image/jpeg', 0.92)]);
  return { png, jpeg };
}
