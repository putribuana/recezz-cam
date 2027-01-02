/** Every number worth tuning lives here. */
export const CONFIG = {
  /** Photos in one strip. The seven frames all have three windows. */
  shots: 3,
  /** The count before every photo: 3, 2, 1. */
  countFrom: 3,
  /** Milliseconds per count. */
  countMs: 1000,
  /** After a photo the camera picture flashes white and is then seen without a number, until the next count. Milliseconds. */
  restMs: 1000,
  /** How long the strips take to come down out of the printer, like a slow receipt. */
  printMs: 6000,
  /** After this long the photos come out without waiting any further for the caricature. Milliseconds. */
  drawingLimitMs: 60_000,
  /** A photo and its caricature, in pixels. The windows of all frames are close to this 4:3 landscape shape. */
  photo: { w: 1200, h: 900 },
  /** Saved strip size. The frames are 1:2, so 1600 x 3200 prints at 2 x 4 inch, 800 dpi. */
  stripWidth: 1600,
} as const;
