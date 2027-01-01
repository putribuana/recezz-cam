import type { Look, Pose } from '../../types';
import { clamp, turned, type Pt, type Shape } from './geometry';

/** From the middle of the head down to the chin, in units; a face is 200 units wide. */
export const CHIN = 88;
/** Where the head turns on the neck, in units below the middle of the head. */
export const PIVOT = 84;

/** Room a head needs in units, measured from its middle. */
export interface Extent {
  side: number;
  top: number;
}

export interface Tilt {
  angle: number;
  /** The head stays where the photo has it, so a tilt moves the neck and the body: this far sideways and up. */
  lean: number;
  lift: number;
}

export function extentOf({ cover, hair }: Look): Extent {
  if (cover === 'hijab') return { side: 133, top: 135 };
  const curly = hair.texture === 'curly' ? 12 : 0;
  const side = { bald: 130, short: 136, medium: 143, long: 146 }[hair.length] + curly;
  if (cover === 'hat') return { side: Math.max(131, side), top: 172 };
  return { side, top: hair.length === 'bald' ? 108 : 130 + curly };
}

export function tiltOf({ roll }: Pose): Tilt {
  const angle = clamp(roll, -0.4, 0.4);
  return { angle, lean: Math.sin(angle) * PIVOT, lift: (1 - Math.cos(angle)) * PIVOT };
}

/** The same points seen from the upright head: undoes the turn on the neck. */
export const onUprightHead = (shape: Shape, { angle }: Tilt): Pt[] => turned(shape, -angle, [0, PIVOT]);
