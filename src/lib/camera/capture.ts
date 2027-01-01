import { CONFIG } from '../../config';

/**
 * Takes the landscape part in the middle of the visible preview.
 *
 * The preview is a mirror, but the photo is not: writing on a shirt stays readable.
 */
export function capturePhoto(video: HTMLVideoElement): HTMLCanvasElement {
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
  const { w, h } = CONFIG.photo;
  // The preview uses object-fit: cover, so part of the camera picture is hidden.
  const shown = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
  /** Camera pixels per pixel of the photo. */
  const scale = Math.min(clientWidth / w, clientHeight / h) / shown;
  const [width, height] = [w * scale, h * scale];

  const canvas = document.createElement('canvas');
  // A weak camera gives a smaller photo, because enlarging adds nothing.
  canvas.width = Math.round(Math.min(w, width));
  canvas.height = Math.round(Math.min(h, height));
  canvas
    .getContext('2d')!
    .drawImage(video, (videoWidth - width) / 2, (videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))), type, quality);
  });
}
