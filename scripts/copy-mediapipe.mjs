// Copies the MediaPipe WebAssembly runtime out of node_modules so the app loads
// it from this machine instead of a CDN. Runs automatically after `npm install`.
import { cp, mkdir, rm } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url));
const to = fileURLToPath(new URL('../public/mediapipe', import.meta.url));

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
await cp(from, to, {
  recursive: true,
  // The package also ships a mask tracker (36 MB) that this app never uses.
  filter: (src) => src === from || basename(src).startsWith('vision_wasm'),
});
console.log('MediaPipe runtime copied to public/mediapipe');
