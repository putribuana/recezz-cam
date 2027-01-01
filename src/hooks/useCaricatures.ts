import { useEffect, useState } from 'react';
import { CONFIG } from '../config';
import { canvasToBlob } from '../lib/camera/capture';
import { NoFaceError } from '../lib/caricature/makeCaricatures';

export interface Drawing {
  canvas: HTMLCanvasElement;
  url: string;
}

export type Caricatures =
  | { state: 'drawing' }
  | { state: 'done'; drawings: Drawing[] }
  | { state: 'failed'; message: string };

/** Follows the drawing work that started when the last photo was taken. */
export function useCaricatures(work: Promise<HTMLCanvasElement[]>): Caricatures {
  const [result, setResult] = useState<Caricatures>({ state: 'drawing' });

  useEffect(() => {
    let closed = false;
    let urls: string[] = [];

    // On a slow first visit the models may still be loading. The photos should not have to wait for them for ever.
    const limit = setTimeout(
      () => setResult({ state: 'failed', message: 'The caricature takes too long. Check the connection and try again.' }),
      CONFIG.drawingLimitMs,
    );

    const follow = async () => {
      try {
        const canvases = await work;
        const blobs = await Promise.all(canvases.map((canvas) => canvasToBlob(canvas)));
        if (closed) return;
        urls = blobs.map((blob) => URL.createObjectURL(blob));
        setResult({ state: 'done', drawings: canvases.map((canvas, i) => ({ canvas, url: urls[i] })) });
      } catch (error) {
        if (closed) return;
        if (!(error instanceof NoFaceError)) console.error(error);
        const message =
          error instanceof NoFaceError ? 'No face found. Face the camera and try again.' : 'The caricature could not be drawn. Try again.';
        setResult({ state: 'failed', message });
      } finally {
        clearTimeout(limit);
      }
    };
    void follow();

    return () => {
      closed = true;
      clearTimeout(limit);
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [work]);

  return result;
}
