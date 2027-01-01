import type { Rgb } from '../../types';

/**
 * Colour maths. OKLab is used because equal distances in it look equally
 * different to people, and because dimming a surface scales all three numbers by
 * the same factor, so `a / L` and `b / L` stay put when cloth falls into shadow.
 */
export type Lab = [l: number, a: number, b: number];

const toLinear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toByte = (c: number): number => {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};
/** Converting a photo asks for the same 256 values over and over. */
const LINEAR = Float64Array.from({ length: 256 }, (_, v) => toLinear(v));

export function rgbToLab(red: number, green: number, blue: number): Lab {
  const r = LINEAR[red] ?? toLinear(red);
  const g = LINEAR[green] ?? toLinear(green);
  const b = LINEAR[blue] ?? toLinear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function labToRgb([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toByte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toByte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** About 0.02 is just noticeable, 0.1 is clearly another shade, 0.3 is another colour. */
export const labDistance = (p: Lab, q: Lab): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
export const rgbDistance = (p: Rgb, q: Rgb): number => labDistance(rgbToLab(...p), rgbToLab(...q));

/** `share` runs from 0 (smallest) to 1 (largest). 0.5 is the median. Returns NaN for an empty list. */
export function quantile(values: ArrayLike<number>, share: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? NaN;
}

/** The median of each channel, for samples that are known to be one colour. */
export const medianLab = (samples: readonly Lab[]): Lab => [
  quantile(samples.map((s) => s[0]), 0.5),
  quantile(samples.map((s) => s[1]), 0.5),
  quantile(samples.map((s) => s[2]), 0.5),
];

/** The median colour of the samples whose lightness lies between two shares of the range. */
export function medianBetween(samples: readonly Lab[], from: number, to: number): Lab {
  const sorted = [...samples].sort((p, q) => p[0] - q[0]);
  const start = Math.min(sorted.length - 1, Math.floor(from * sorted.length));
  return medianLab(sorted.slice(start, Math.max(start + 1, Math.ceil(to * sorted.length))));
}
