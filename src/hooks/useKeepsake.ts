import { useCallback, useEffect, useRef } from 'react';
import { composeKeepsake, type Keepsake } from '../lib/strip/composeStrip';
import type { PhotoFrame } from '../types';

/**
 * Makes the picture to save and share while the strips are still rising. Browsers only open the share
 * menu right after a tap, so by then the picture has to be ready.
 */
export function useKeepsake(frame: PhotoFrame, sets: HTMLCanvasElement[][] | null): () => Promise<Keepsake> {
  const made = useRef<Promise<Keepsake> | null>(null);

  const make = useCallback(() => {
    if (!made.current) {
      const making = composeKeepsake(frame, sets ?? []);
      made.current = making;
      // After a failure the next tap starts again.
      making.catch(() => {
        if (made.current === making) made.current = null;
      });
    }
    return made.current;
  }, [frame, sets]);

  useEffect(() => {
    made.current = null;
    if (sets) void make();
  }, [sets, make]);

  return make;
}
