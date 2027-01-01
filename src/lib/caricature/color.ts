import type { Rgb } from '../../types';

const WHITE: Rgb = [255, 255, 255];
/** Shadows lean to warm brown instead of grey, as coloured pencil does. */
const UMBER: Rgb = [44, 22, 18];

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const lighten = (color: Rgb, t: number): Rgb => mix(color, WHITE, t);
export const darken = (color: Rgb, t: number): Rgb => mix(color, UMBER, t);
/** Darkens and keeps the hue, for shadows on coloured cloth. */
export const deepen = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];

export const css = (color: Rgb, alpha = 1): string =>
  `rgba(${Math.round(color[0])},${Math.round(color[1])},${Math.round(color[2])},${alpha})`;

/** 0 = black, 1 = white. */
export const brightness = ([r, g, b]: Rgb): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

export interface ClothTones {
  base: Rgb;
  /** Broad soft shadow. */
  shade: Rgb;
  light: Rgb;
  /** Fold lines drawn inside the cloth. */
  fold: Rgb;
  /** Line around the cloth. */
  ink: Rgb;
}

/** Shading colours that surround an exact base colour. Very dark and very light cloth need their own recipe to stay readable. */
export function clothTones(base: Rgb): ClothTones {
  const level = brightness(base);
  if (level < 0.24) {
    return { base, shade: deepen(base, 0.55), light: lighten(base, 0.17), fold: lighten(base, 0.3), ink: deepen(base, 0.35) };
  }
  if (level > 0.86) {
    return {
      base,
      shade: mix(deepen(base, 0.86), [190, 178, 196], 0.25),
      light: lighten(base, 0.7),
      fold: mix(deepen(base, 0.66), [140, 112, 104], 0.4),
      ink: mix(deepen(base, 0.42), [112, 74, 62], 0.6),
    };
  }
  return {
    base,
    shade: mix(deepen(base, 0.78), darken(base, 0.3), 0.4),
    light: lighten(base, 0.3),
    fold: mix(deepen(base, 0.58), darken(base, 0.5), 0.4),
    ink: mix(deepen(base, 0.4), darken(base, 0.75), 0.5),
  };
}
