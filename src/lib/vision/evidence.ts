export interface Point { x: number; y: number; z: number }

export interface FaceEvidence {
  /** The 478 face points, in shares of the photo's width. */
  points: Point[];
  /** Expression scores by name, 0..1. "Left" and "Right" are the person's own. */
  shapes: Record<string, number>;
  /** A second, enlarged look at the head, for faces that are small in the photo. */
  closeUp?: CloseUp;
}

/** A square part of the photo that was enlarged before the models saw it. */
export interface CloseUp {
  /** Position and side in shares of the photo. */
  left: number;
  top: number;
  side: number;
  /** Width and height of `pixels` and `classes`. */
  size: number;
  pixels: Uint8ClampedArray;
  classes: Uint8Array;
}

export interface HandEvidence {
  /** The 21 hand points, in shares of the photo's width. */
  points: Point[];
  gesture: string;
  score: number;
}

/** Everything the models say about one photo, before anyone interprets it. */
export interface Evidence {
  /** Width and height of `pixels` and `classes`. */
  size: number;
  /** The rows that show the photo. Those below only fill the square. */
  rows: number;
  /** RGBA. */
  pixels: Uint8ClampedArray;
  /** One value per pixel, see PART. */
  classes: Uint8Array;
  faces: FaceEvidence[];
  hands: HandEvidence[];
}

/** What the segmentation model calls each part of a person. */
export const PART = { background: 0, hair: 1, bodySkin: 2, faceSkin: 3, cloth: 4, other: 5 } as const;

/** Up to five people share a photo. */
export const MAX_PEOPLE = 5;
