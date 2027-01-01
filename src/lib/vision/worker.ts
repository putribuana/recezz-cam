import type { Answer, Question } from './messages';
import { createReader, type Reader } from './reader';

let reader: Reader | undefined;

self.addEventListener('message', ({ data }: MessageEvent<Question>) => {
  const answer = (message: Answer) => self.postMessage(message);
  reader ??= createReader(data.baseUrl);
  const work = data.photo ? reader.read(data.photo) : reader.load().then(() => []);
  work.then(
    (scene) => answer({ id: data.id, scene }),
    (reason: unknown) => answer({ id: data.id, error: reason instanceof Error ? reason.message : String(reason) }),
  );
});
