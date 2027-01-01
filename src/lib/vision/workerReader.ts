import type { Scene } from '../../types';
import type { Answer, Question } from './messages';
import type { Reader } from './reader';

/** Talks to the worker, so that reading a photo never holds up the page. */
export function createWorkerReader(baseUrl: string): Reader {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { done: (scene: Scene) => void; failed: (reason: Error) => void }>();
  let lastId = 0;
  let broken: Error | undefined;

  worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
    const question = waiting.get(data.id);
    waiting.delete(data.id);
    if ('scene' in data) question?.done(data.scene);
    else question?.failed(new Error(data.error));
  });
  // Fires when the script cannot be loaded or crashes. Nobody will answer after that.
  worker.addEventListener('error', (event) => {
    broken = new Error(event.message || 'The vision worker did not start');
    for (const { failed } of waiting.values()) failed(broken);
    waiting.clear();
    worker.terminate();
  });

  const ask = (photo?: ImageBitmap) =>
    new Promise<Scene>((done, failed) => {
      if (broken) return failed(broken);
      const question: Question = { id: ++lastId, baseUrl, photo };
      waiting.set(question.id, { done, failed });
      worker.postMessage(question, photo ? [photo] : []);
    });
  return { load: async () => void (await ask()), read: ask };
}
