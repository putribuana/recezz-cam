import type { Picture } from './faceSearch';

/** What the brightest things in a well lit photo reach, from 0 to 255. */
const FULL_WHITE = 245;
/** In photos brighter than this the detector does well, and a lighter copy only makes it see other things. */
const BRIGHT = 150;
/** More than this only brings out the grain of the camera. */
const MOST = 3;
const SAMPLE = 96;

/**
 * The hand detector misses hands in a dim photo, so it gets a copy in which the brightest things are white. Faces,
 * hair and clothes are still read in the photo itself: there the copy does more harm than good.
 */
export function lighten(photo: ImageBitmap): Picture {
  const gain = Math.min(MOST, FULL_WHITE / Math.max(1, brightestOf(photo)));
  if (gain < FULL_WHITE / BRIGHT) return photo;
  const canvas = new OffscreenCanvas(photo.width, photo.height);
  const pen = canvas.getContext('2d')!;
  pen.drawImage(photo, 0, 0);
  // Dodging with a grey divides by what the grey lacks to white, and unlike a filter it works in Safari.
  const grey = Math.round(255 * (1 - 1 / gain));
  pen.globalCompositeOperation = 'color-dodge';
  pen.fillStyle = `rgb(${grey} ${grey} ${grey})`;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The lightness that only three in a hundred pixels pass. */
function brightestOf(photo: ImageBitmap): number {
  const pen = new OffscreenCanvas(SAMPLE, SAMPLE).getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(photo, 0, 0, SAMPLE, SAMPLE);
  const { data } = pen.getImageData(0, 0, SAMPLE, SAMPLE);
  const levels: number[] = [];
  for (let i = 0; i < data.length; i += 4) levels.push(0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!);
  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length * 0.97)]!;
}
