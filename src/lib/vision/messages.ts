import type { Scene } from '../../types';

/** What the page asks the worker. Without a photo it only loads the models. */
export interface Question {
  id: number;
  baseUrl: string;
  photo?: ImageBitmap;
}

export type Answer = { id: number; scene: Scene } | { id: number; error: string };
