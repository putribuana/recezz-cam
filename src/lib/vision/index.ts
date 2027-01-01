import type { Scene } from '../../types';
import type { Reader } from './reader';
import { createWorkerReader } from './workerReader';

export { steadyLooks } from './steady';

let ready: Promise<Reader> | undefined;

/** Loads the models and tries them out. Safe to call many times. */
export async function warmUp(): Promise<void> {
  await getReader();
}

/** Finds everyone in a photo. The photo is not mirrored. Returns an empty scene when nobody is found. */
export async function readPhoto(photo: HTMLCanvasElement): Promise<Scene> {
  // Copied first, because the camera may draw on the same canvas again while the models load.
  const copy = await createImageBitmap(photo);
  const spare = await createImageBitmap(copy);
  try {
    return await (await getReader()).read(copy);
  } catch (reason) {
    console.warn('Reading a photo failed, trying once more.', reason);
    ready = undefined;
    return await (await getReader()).read(spare);
  } finally {
    spare.close();
  }
}

function getReader(): Promise<Reader> {
  ready ??= startReader();
  // After a failure the next call starts over.
  ready.catch(() => (ready = undefined));
  return ready;
}

async function startReader(): Promise<Reader> {
  const baseUrl = new URL(import.meta.env.BASE_URL, document.baseURI).href;
  try {
    const reader = createWorkerReader(baseUrl);
    await reader.load();
    return reader;
  } catch (reason) {
    console.warn('The vision worker cannot be used, reading photos on the page instead.', reason);
    // Loaded only now, so the page stays light when the worker does its job.
    const { createReader } = await import('./reader');
    const reader = createReader(baseUrl);
    await reader.load();
    return reader;
  }
}
