import type { Rgb } from '../../types';
import { brightness, darken, deepen, lighten, mix } from './color';

export interface SkinTones {
  base: Rgb;
  light: Rgb;
  shade: Rgb;
  /** Soft line around the face, ears and hands. */
  ink: Rgb;
  blush: Rgb;
  freckle: Rgb;
  /** Nose and small creases. */
  crease: Rgb;
}

/** Everything is derived from the measured skin colour: fair skin blushes pink, deep skin blushes brick red. */
export function skinTones(skin: Rgb): SkinTones {
  const level = brightness(skin);
  const base = mix(skin, [255, 206, 178], 0.16);
  const rose: Rgb = mix([192, 66, 58], [255, 120, 156], Math.min(1, Math.max(0, (level - 0.4) / 0.42)));
  return {
    base,
    light: lighten(base, 0.22),
    shade: mix(deepen(base, 0.84), [206, 96, 74], 0.18),
    ink: mix(darken(base, 0.72), [112, 48, 34], 0.35),
    blush: mix(base, rose, 0.6 + 0.2 * Math.min(1, level * 1.35)),
    freckle: mix(deepen(base, 0.6), [176, 40, 48], 0.5),
    crease: mix(deepen(base, 0.52), [150, 44, 40], 0.45),
  };
}
