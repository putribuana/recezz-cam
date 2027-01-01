import { useCallback, useEffect, useState } from 'react';
import { CONFIG } from './config';
import { FRAMES } from './data/frames';
import { type CameraChoice, FRONT_CAMERA } from './hooks/useCamera';
import type { Shot } from './hooks/usePhotoSession';
import { useSteps } from './hooks/useSteps';
import { makeCaricatures } from './lib/caricature/makeCaricatures';
import { warmUp } from './lib/vision';
import { CameraScreen } from './screens/CameraScreen';
import { FrameScreen } from './screens/FrameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ResultScreen } from './screens/ResultScreen';
import type { PhotoFrame } from './types';

interface Result {
  shots: Shot[];
  caricatures: Promise<HTMLCanvasElement[]>;
}

/** Home, choose a frame, take three photos, get two strips. */
export function App() {
  const [step, goTo] = useSteps();
  const [frame, setFrame] = useState(FRAMES[0]);
  /** Until a visitor picks a frame, phones show none as chosen. */
  const [picked, setPicked] = useState(false);
  /** Kept when the visitor changes the frame or takes the photos again. */
  const [camera, setCamera] = useState<CameraChoice>(FRONT_CAMERA);
  const [result, setResult] = useState<Result | null>(null);

  // Load the vision models (about 42 MB on a first visit) as soon as the page opens, so they are ready
  // by the time the visitor has read the headline, chosen a frame and taken three photos.
  useEffect(() => {
    warmUp().catch((error) => console.error('The vision models did not load', error));
  }, []);

  // Photos live in memory only. Free them as soon as a new set replaces them.
  useEffect(() => () => result?.shots.forEach((shot) => URL.revokeObjectURL(shot.url)), [result]);

  // Back at the start, by any road, the next visitor finds nothing of the one before.
  useEffect(() => {
    if (step !== 'home') return;
    setResult(null);
    setFrame(FRAMES[0]);
    setPicked(false);
    setCamera(FRONT_CAMERA);
  }, [step]);

  const goHome = useCallback(() => goTo('home'), [goTo]);

  const finish = useCallback(
    (shots: Shot[]) => {
      const caricatures = makeCaricatures(
        shots.map((shot) => shot.scene),
        CONFIG.photo,
      );
      // The result screen reports a failure. This stops the browser from logging it as unhandled first.
      caricatures.catch(() => {});
      setResult({ shots, caricatures });
      goTo('result');
    },
    [goTo],
  );

  if (step === 'frame') {
    const pick = (next: PhotoFrame) => {
      setFrame(next);
      setPicked(true);
    };
    return <FrameScreen selected={frame} picked={picked} onSelect={pick} onUse={() => goTo('camera')} onHome={goHome} />;
  }
  if (step === 'camera') {
    return (
      <CameraScreen
        frame={frame}
        choice={camera}
        onChoose={setCamera}
        onChangeFrame={() => goTo('frame')}
        onHome={goHome}
        onDone={finish}
      />
    );
  }
  if (step === 'result' && result) {
    return <ResultScreen frame={frame} {...result} onRetake={() => goTo('camera')} onHome={goHome} />;
  }
  return <HomeScreen onStart={() => goTo('frame')} />;
}
