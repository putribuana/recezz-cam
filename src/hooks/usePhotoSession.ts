import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { canvasToBlob, capturePhoto } from '../lib/camera/capture';
import { readPhoto } from '../lib/vision';
import { wait } from '../lib/wait';
import type { Scene } from '../types';

export interface Shot {
  photo: HTMLCanvasElement;
  /** Object URL of the photo, for showing it on screen. */
  url: string;
  /** Who is in the photo. Starts as soon as the photo is taken, so the strips come out sooner. */
  scene: Promise<Scene>;
}

interface PhotoSession {
  video: RefObject<HTMLVideoElement | null>;
  /** The camera shows a picture. A session stops when it no longer does. */
  ready: boolean;
  /** Turns the flash on and off. Left out when the photos are taken without it. */
  light?: (on: boolean) => void;
  onDone: (shots: Shot[]) => void;
  /** A photo could not be taken. */
  onFail: () => void;
}

/** Counts down for every photo and hands over the finished set. */
export function usePhotoSession({ video, ready, light, onDone, onFail }: PhotoSession) {
  /** The number on screen, 0 right after a photo, or null when no session is running. */
  const [count, setCount] = useState<number | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const running = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setCount(null);
    setShots([]);
  }, []);

  useEffect(() => {
    if (!ready) stop();
  }, [ready, stop]);

  useEffect(() => () => running.current?.abort(), []);

  const start = useCallback(async () => {
    if (running.current) return;
    const { signal } = (running.current = new AbortController());
    const taken: Shot[] = [];

    const takePhoto = async () => {
      const photo = capturePhoto(video.current!);
      light?.(false);
      const url = URL.createObjectURL(await canvasToBlob(photo, 'image/jpeg', 0.95));
      const scene = readPhoto(photo);
      // The result screen reports a failure. This stops the browser from logging it as unhandled first.
      scene.catch(() => {});
      taken.push({ photo, url, scene });
      signal.throwIfAborted();
    };

    try {
      while (taken.length < CONFIG.shots) {
        for (let n: number = CONFIG.countFrom; n > 0; n--) {
          setCount(n);
          // On for the whole last count, because the camera needs a moment to get used to the light.
          if (n === 1) light?.(true);
          await wait(CONFIG.countMs, signal);
        }
        // The picture flashes in the same moment in which the photo is taken, not once it has been encoded.
        setCount(0);
        await takePhoto();
        setShots([...taken]);
        await wait(CONFIG.restMs, signal);
      }
      onDone(taken);
    } catch (error) {
      light?.(false);
      taken.forEach((shot) => URL.revokeObjectURL(shot.url));
      if (signal.aborted) return;
      console.error(error);
      stop();
      onFail();
    }
  }, [video, light, onDone, onFail, stop]);

  return { count, shots, start };
}
