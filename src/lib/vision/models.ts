import { FaceLandmarker, FilesetResolver, GestureRecognizer, ImageSegmenter } from '@mediapipe/tasks-vision';
import { MAX_PEOPLE } from './evidence';

export type Delegate = 'GPU' | 'CPU';

export interface Models {
  faces: FaceLandmarker;
  hands: GestureRecognizer;
  segments: ImageSegmenter;
  delegate: Delegate;
}

/**
 * Loads the three models one after the other. MediaPipe hands its runtime over
 * through a global that it clears after each task, so loading them at the same
 * time would make them fight over it.
 */
async function loadWith(delegate: Delegate, baseUrl: string): Promise<Models> {
  const inWorker = typeof document === 'undefined';
  if (inWorker) giveRuntimeOnEveryImport();
  const runtime = await FilesetResolver.forVisionTasks(new URL('mediapipe', baseUrl).href, inWorker);
  const model = (file: string) => ({ modelAssetPath: new URL(`models/${file}`, baseUrl).href, delegate });

  const faces = await FaceLandmarker.createFromOptions(runtime, {
    baseOptions: model('face_landmarker.task'),
    numFaces: MAX_PEOPLE,
    minFaceDetectionConfidence: 0.4,
    minFacePresenceConfidence: 0.4,
    outputFaceBlendshapes: true,
  });
  const segments = await ImageSegmenter.createFromOptions(runtime, {
    baseOptions: model('selfie_multiclass.tflite'),
    outputCategoryMask: true,
    outputConfidenceMasks: false,
  });
  const hands = await GestureRecognizer.createFromOptions(runtime, {
    baseOptions: model('gesture_recognizer.task'),
    numHands: MAX_PEOPLE * 2,
    // Two hands that touch, as in a heart, are harder to see. Lower values do not find hands where there are none.
    minHandDetectionConfidence: 0.3,
    minHandPresenceConfidence: 0.4,
  });
  return { faces, segments, hands, delegate };
}

/**
 * A module worker keeps the runtime script in its module cache, so the second
 * import would not set the global that MediaPipe looks for. MediaPipe calls
 * `self.import` when it exists, which lets us set it every time.
 */
function giveRuntimeOnEveryImport(): void {
  const scope = globalThis as unknown as { import?: (url: string) => Promise<void>; ModuleFactory?: unknown };
  scope.import = async (url) => {
    const runtime: { default: unknown } = await import(/* @vite-ignore */ url);
    scope.ModuleFactory = runtime.default;
  };
}

/**
 * The processor comes first on purpose. The graphics card reads a photo in a
 * third of the time, but on an ordinary laptop it needs up to 15 seconds to
 * compile its shaders and freezes the page, camera picture included, for seconds
 * at a time while it does so.
 */
const ORDER: Delegate[] = ['CPU', 'GPU'];

export async function loadModels(baseUrl: string, order = ORDER): Promise<Models> {
  let failure: unknown;
  for (const delegate of order) {
    try {
      const models = await loadWith(delegate, baseUrl);
      tryOut(models);
      return models;
    } catch (reason) {
      console.warn(`The vision models do not run on the ${delegate}.`, reason);
      failure = reason;
    }
  }
  throw failure;
}

/** The first run sets up memory and is slow, so it happens before the first photo. */
function tryOut(models: Models): void {
  const blank = new OffscreenCanvas(256, 256);
  const pen = blank.getContext('2d')!;
  pen.fillStyle = '#c9a38a';
  pen.fillRect(0, 0, 256, 256);
  models.faces.detect(blank);
  models.segments.segment(blank).close();
  models.hands.recognize(blank);
}
