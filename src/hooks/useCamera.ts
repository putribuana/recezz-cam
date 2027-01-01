import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { findOtherSide, hasFlash, openCamera, setLight, type Side, sideOf } from '../lib/camera/open';
import { usePageHidden } from './usePageHidden';

export type CameraStatus = 'starting' | 'reopening' | 'ready' | 'blocked' | 'missing' | 'busy' | 'failed';

export interface CameraChoice {
  side: Side;
  /** Only the rear camera has a flash. */
  flash: boolean;
}

export const FRONT_CAMERA: CameraChoice = { side: 'user', flash: false };

function reasonFor(error: unknown): CameraStatus {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
      return 'blocked';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'failed';
  }
}

/** Shows the chosen camera in the video element for as long as the screen is open. */
export function useCamera(video: RefObject<HTMLVideoElement | null>, { side, flash }: CameraChoice) {
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [attempt, setAttempt] = useState(0);
  /** The camera in use. It is not on the chosen side when there is none there. */
  const [found, setFound] = useState({ side, flash: false });
  /** Nobody gets to the rear camera without the button, so it has to be there when that camera fails. */
  const [canSwitch, setCanSwitch] = useState(side === 'environment');
  const camera = useRef<MediaStreamTrack>(undefined);
  const lit = useRef(false);
  // Chrome does not let a hidden page turn its light off, so the light would stay on. Closing the camera does it.
  const asleep = usePageHidden() && side === 'environment' && flash;
  /** For the video element: every camera gets a new one, because iOS 27 shows a second camera in the same one too small. */
  const key = `${side} ${attempt} ${asleep}`;

  const light = useCallback((on: boolean) => {
    if (!camera.current || on === lit.current) return;
    lit.current = on;
    setLight(camera.current, on);
  }, []);

  useEffect(() => {
    if (asleep) return setStatus('reopening');
    const closing = new AbortController();
    const { signal } = closing;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    const start = async () => {
      setStatus((before) => (before === 'ready' || before === 'reopening' ? 'reopening' : 'starting'));
      try {
        if (!navigator.mediaDevices) throw new Error('This page has no camera access');
        stream = await openCamera(side, signal);
        if (signal.aborted) return stop();
        const track = stream.getVideoTracks()[0];
        // The cable can be pulled, or access taken back, while the screen is open.
        track.addEventListener('ended', () => !signal.aborted && setStatus('missing'));
        const element = video.current!;
        element.srcObject = stream;
        await element.play();
        if (signal.aborted) return;
        camera.current = track;
        setFound({ side: sideOf(track), flash: hasFlash(track) });
        setStatus('ready');
        const both = await findOtherSide(track, side).catch(() => false);
        if (!signal.aborted) setCanSwitch(both);
      } catch (error) {
        stop();
        if (!signal.aborted) setStatus(reasonFor(error));
      }
    };
    void start();

    return () => {
      closing.abort();
      // Before the camera stops, because iPhones do not listen after that.
      light(false);
      stop();
    };
  }, [video, side, asleep, key, light]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  /** For when the camera is open but gives no picture. */
  const fail = useCallback(() => setStatus('failed'), []);
  return { key, status, side: found.side, hasFlash: found.flash, canSwitch, light, retry, fail };
}
