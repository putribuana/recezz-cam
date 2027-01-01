/** The contract between the camera, the vision step, the caricature artist and the UI. */

export type Rgb = [r: number, g: number, b: number];

/** Width and height of a picture in pixels. */
export interface Size {
  w: number;
  h: number;
}

/* ---------- Photobooth frames ---------- */

export interface PhotoFrame {
  id: string;
  name: string;
  /** 640 x 1280, used on screen. */
  preview: string;
  /** 1600 x 3200, used for the saved file. */
  print: string;
  /** The three landscape photo windows, in the frame's own 800 x 1600 space. */
  window: { x: number; y: [number, number, number]; w: number; h: number; r: number };
}

/* ---------- What the vision step reads from a photo ---------- */

export type Pattern = 'plain' | 'stripes-h' | 'stripes-v' | 'print' | 'layered';

export interface Outfit {
  /** The colour that covers most of the garment, measured from the photo. */
  main: Rgb;
  /** Second colour: stripes, print, or the shirt under an open jacket. */
  accent: Rgb | null;
  /** `layered` = open jacket or cardigan in `main` over a shirt in `accent`. */
  pattern: Pattern;
}

export interface Hair {
  color: Rgb;
  length: 'bald' | 'short' | 'medium' | 'long';
  texture: 'straight' | 'wavy' | 'curly';
  /** True when hair covers part of the forehead. */
  fringe: boolean;
}

/** Things that stay the same for one person across all three photos. */
export interface Look {
  skin: Rgb;
  cover: 'hair' | 'hijab' | 'hat';
  /** Colour of the hijab or hat, measured from the photo. Ignored for `hair`. */
  coverColor: Rgb;
  hair: Hair;
  glasses: { color: Rgb } | null;
  /** Only a full beard counts, not stubble. */
  beard: { color: Rgb } | null;
  outfit: Outfit;
}

export interface Expression {
  /** `pucker` pushes the lips forward for a kiss, `pout` sulks with the lower lip. */
  mouth: 'neutral' | 'smile' | 'grin' | 'open' | 'pucker' | 'pout' | 'tongue';
  /** 0 = closed, 1 = wide open. */
  mouthOpen: number;
  /** Named by where the eye sits in the picture, not by the person's own left or right. */
  leftEyeClosed: boolean;
  rightEyeClosed: boolean;
  browsUp: boolean;
}

export interface Hand {
  gesture:
    | 'victory' | 'open' | 'thumb' | 'point' | 'love' | 'fist' | 'ok' | 'call'
    /** Thumb and index finger spread like an L. */
    | 'corner'
    /** Thumb and index finger crossed. */
    | 'finger-heart'
    /** Made by both hands of one person, who then has two of them. The left one in the picture comes first. */
    | 'heart' | 'pray'
    /** On the own face: finger on the lips, hand along the cheek, fist under the chin. */
    | 'shh' | 'cheek' | 'chin';
  /** Palm centre, in shares of the photo's width. */
  x: number;
  y: number;
  /** Wrist to middle fingertip, in shares of the photo's width. */
  size: number;
  /** Radians. 0 = fingers pointing straight up, positive = clockwise. */
  angle: number;
  /** True when the thumb is on the right-hand side of the palm in the picture. */
  thumbRight: boolean;
}

/** Things that change from photo to photo. */
export interface Pose {
  /** Face from chin to hairline and cheek to cheek, in shares of the photo's width, also from top to bottom. */
  face: { cx: number; cy: number; w: number; h: number };
  /** Head tilt in radians, positive = clockwise in the picture. */
  roll: number;
  /** -1 looks to the left of the picture, 1 looks to the right. */
  yaw: number;
  expression: Expression;
  hands: Hand[];
}

export interface Person {
  look: Look;
  pose: Pose;
}

/** Everyone in one photo, sorted from left to right. */
export type Scene = Person[];

