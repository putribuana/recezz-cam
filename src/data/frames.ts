import type { PhotoFrame } from '../types';

/** Every frame is drawn in a space of its own of this size. */
export const FRAME_SIZE = { w: 800, h: 1600 };

const frame = (id: string, name: string, window: PhotoFrame['window']): PhotoFrame => ({
  id,
  name,
  preview: `/frames/preview/${id}.webp`,
  print: `/frames/print/${id}.webp`,
  window,
});

export const FRAMES: PhotoFrame[] = [
  frame('claw-machine', 'Claw Machine', { x: 138, y: [232, 640, 1048], w: 524, h: 393, r: 0 }),
  frame('block-rocket', 'Block Rocket', { x: 175, y: [200, 600, 1000], w: 450, h: 350, r: 4 }),
  frame('big-mouth-gang', 'Big Mouth Gang', { x: 170, y: [158, 623, 1088], w: 460, h: 345, r: 34 }),
  frame('geometric-play', 'Geometric Play', { x: 170, y: [250, 667, 1084], w: 460, h: 345, r: 0 }),
  frame('space-cat-portal', 'Space Cat Portal', { x: 150, y: [152, 553, 954], w: 500, h: 375, r: 44 }),
  frame('bloom-and-read', 'Bloom & Read', { x: 165, y: [196, 573, 950], w: 470, h: 352, r: 40 }),
  frame('sticker-bomb', 'Sticker Bomb', { x: 113, y: [72, 528, 984], w: 574, h: 430, r: 0 }),
];
