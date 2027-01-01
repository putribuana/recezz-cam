import type { Scene } from '../../types';
import { interpret } from './interpret';
import { blockOtherOrigins } from './localOnly';
import { loadModels, type Models } from './models';
import { observe } from './observe';

export interface Reader {
  load: () => Promise<void>;
  read: (photo: ImageBitmap) => Promise<Scene>;
}

/** Reads photos with models that are loaded once. The same code runs in the worker and, if need be, on the page. */
export function createReader(baseUrl: string): Reader {
  let models: Promise<Models> | undefined;
  const loaded = () => {
    if (!models) {
      blockOtherOrigins();
      models = loadModels(baseUrl);
      // A failed download may work the next time.
      models.catch(() => (models = undefined));
    }
    return models;
  };
  return {
    load: async () => void (await loaded()),
    read: async (photo) => {
      try {
        return interpret(observe(await loaded(), photo));
      } finally {
        photo.close();
      }
    },
  };
}
