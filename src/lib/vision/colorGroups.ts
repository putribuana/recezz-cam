import { type Lab, medianBetween, quantile } from './color';

/** Samples that a person would call the same colour, light and shaded parts together. */
export interface ColorGroup {
  color: Lab;
  /** Share of all samples, 0..1. */
  share: number;
}

export interface Grouped {
  /** Biggest group first. */
  groups: ColorGroup[];
  /** Group number of every sample. */
  groupOf: Uint8Array;
}

const SEEDS = 8;
const ROUNDS = 10;
const LEARN_FROM = 3000;
/** Shading changes lightness a lot and tint very little, so lightness counts for less. */
const LIGHT_WEIGHT = 0.4;
/** Below this lightness the tint is mostly camera noise. */
const DARK = 0.2;
/** Two tints closer than this look like one dye under slightly different light. */
const SAME_TINT = 0.055;
/** Shade can shift a tint step by step, but not further than this in total. */
const WIDEST_TINT = 0.1;

/** What stays the same when cloth falls into shadow. */
const tint = ([L, a, b]: Lab): [number, number] => [a / Math.max(L, DARK), b / Math.max(L, DARK)];

export const tintDistance = (p: Lab, q: Lab): number => {
  const [pa, pb] = tint(p);
  const [qa, qb] = tint(q);
  return Math.hypot(pa - qa, pb - qb);
};

/** 1 when equally light, near 0 for black next to white. */
export const lightRatio = (p: Lab, q: Lab): number => Math.min(p[0], q[0]) / Math.max(p[0], q[0], 0.01);

/**
 * The colour a person would name. The darker half of a garment is mostly folds
 * and shade and the very top is glare, so the colour comes from above the middle.
 * Black cloth is the exception: its lighter half is only shine. The result is
 * always a colour that is really in the photo.
 */
export function namedColor(samples: readonly Lab[]): Lab {
  const lit = medianBetween(samples, 0.5, 0.85);
  if (isBlackCloth(lit)) return calmBlack(medianBetween(samples, 0.3, 0.65));
  // White threads in a green check pull the average towards grey, but people name the green.
  const byChroma = [...samples].sort((p, q) => chroma(q) - chroma(p));
  const strongest = (share: number) => byChroma.slice(0, Math.ceil(samples.length * share));
  if (strength(lit) < 0.03) {
    const vivid = medianBetween(strongest(0.3), 0.3, 0.7);
    // On white and cream cloth the tint only comes from what stands next to it.
    return lit[0] < 0.75 && strength(vivid) > 0.045 ? vivid : lit;
  }
  // A dark blue shirt is remembered as dark, so there the lit folds count for less.
  const dark = Math.min(1, Math.max(0, (0.6 - lit[0]) / 0.25));
  return medianBetween(strongest(0.6), 0.5 - 0.15 * dark, 0.85 - 0.15 * dark);
}

const chroma = ([, a, b]: Lab): number => Math.hypot(a, b);

/** How far a colour is from grey, no matter how much light falls on it. */
export const strength = (lab: Lab): number => Math.hypot(...tint(lab));

/** Lamps tint black cloth yellow or green, most visibly where it is darkest. A blue tint is kept for longer, because dark blue clothes are common. */
function isBlackCloth(lab: Lab): boolean {
  if (lab[0] < 0.17) return true;
  const mostTint = lab[2] < -0.005 ? 0.045 : 0.09 + Math.max(0, 0.36 - lab[0]) * 0.6;
  return lab[0] < 0.42 && strength(lab) < mostTint;
}

/** People call dark cloth black even when the light tints it a little. A solid patch of that tint would not look black. */
const calmBlack = ([L, a, b]: Lab): Lab => (L < 0.36 ? [L, a * 0.4, b * 0.4] : [L, a, b]);

/** Sorts samples into the few colours that a person would see, or with `byName` into the ones a person would mention. */
export function groupColors(samples: readonly Lab[], byName = false): Grouped {
  if (samples.length === 0) return { groups: [], groupOf: new Uint8Array() };
  const { nearest, count } = cluster(samples);

  let members: number[][] = Array.from({ length: count }, () => []);
  nearest.forEach((group, i) => members[group]!.push(i));
  members = members.filter((m) => m.length > 0);
  members = mergeShades(members, samples);
  if (byName) members = mergeNames(members, samples);
  members.sort((a, b) => b.length - a.length);

  const groupOf = new Uint8Array(samples.length);
  const groups = members.map((m, group) => {
    for (const i of m) groupOf[i] = group;
    return { color: namedColor(m.map((i) => samples[i]!)), share: m.length / samples.length };
  });
  return { groups, groupOf };
}

/** When no single colour covers this much, the garment is a busy one. */
const BUSY = 0.35;
/** Radians between two hues with the same name. */
const SAME_HUE = 0.45;

/** Joins groups that differ in tint but share a name, such as the dark red and the red in a checked shirt. */
function mergeNames(start: number[][], samples: readonly Lab[]): number[][] {
  const busy = Math.max(...start.map((group) => group.length)) < samples.length * BUSY;
  const families: { color: Lab; members: number[] }[] = [];
  for (const members of [...start].sort((a, b) => b.length - a.length)) {
    const color = colorOf(members, samples);
    const family = families.find((f) => isSameName(f.color, color, busy));
    if (family) family.members.push(...members);
    else families.push({ color, members: [...members] });
  }
  return families.map((family) => family.members);
}

export function isSameHue(p: Lab, q: Lab): boolean {
  const turn = Math.atan2(p[2], p[1]) - Math.atan2(q[2], q[1]);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < SAME_HUE;
}

function isSameName(p: Lab, q: Lab, busy: boolean): boolean {
  if (Math.max(p[0], q[0]) < 0.3 && isBlackCloth(p) && isBlackCloth(q)) return true;
  if (!isSameHue(p, q)) return false;
  const weakest = Math.min(strength(p), strength(q));
  // Haze and lamps take the blue out of the folds of navy cloth, not out of its lit parts.
  const isNavy = p[2] < 0 && q[2] < 0 && Math.min(p[0], q[0]) < 0.45 && lightRatio(p, q) > 0.5 && weakest > 0.05;
  return isNavy || (busy && weakest > 0.12);
}

/** Plain k-means that starts from samples that are far apart, so it gives the same answer every time. */
function cluster(samples: readonly Lab[]): { nearest: Uint8Array; count: number } {
  const place = (lab: Lab): [number, number, number] => [lab[0] * LIGHT_WEIGHT, ...tint(lab)];
  const places = samples.map(place);
  const step = Math.max(1, Math.floor(places.length / LEARN_FROM));
  const lessons = places.filter((_, i) => i % step === 0);
  const gap = (p: number[], q: number[]) => (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2;

  const centers = [[0, 1, 2].map((k) => quantile(lessons.map((p) => p[k]!), 0.5))];
  while (centers.length < SEEDS) {
    // Not the very furthest sample, which is usually a stray pixel.
    const byGap = lessons.map((p) => ({ p, gap: Math.min(...centers.map((c) => gap(p, c))) })).sort((a, b) => b.gap - a.gap);
    const pick = byGap[Math.floor(byGap.length * 0.02)]!;
    if (pick.gap < 0.0004) break;
    centers.push([...pick.p]);
  }

  const closest = (p: number[]): number => {
    let best = 0;
    for (let c = 1; c < centers.length; c++) if (gap(p, centers[c]!) < gap(p, centers[best]!)) best = c;
    return best;
  };
  for (let round = 0; round < ROUNDS; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of lessons) {
      const sum = sums[closest(p)]!;
      for (let k = 0; k < 3; k++) sum[k]! += p[k]!;
      sum[3]!++;
    }
    sums.forEach((sum, c) => {
      if (sum[3]! > 0) centers[c] = [sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!];
    });
  }
  return { nearest: Uint8Array.from(places, closest), count: centers.length };
}

/** Joins the light and shaded versions of one dye, closest pair first. */
function mergeShades(start: number[][], samples: readonly Lab[]): number[][] {
  const parts: Part[] = start.map((members) => {
    const color = colorOf(members, samples);
    return { members, color, shades: [color] };
  });
  for (;;) {
    let best: { a: number; b: number; gap: number } | undefined;
    for (let a = 0; a < parts.length; a++) {
      for (let b = a + 1; b < parts.length; b++) {
        const p = parts[a]!;
        const q = parts[b]!;
        const gap = tintDistance(p.color, q.color) + (1 - lightRatio(p.color, q.color)) * 0.1;
        if ((!best || gap < best.gap) && isSameDye(p, q, samples)) best = { a, b, gap };
      }
    }
    if (!best) return parts.map((part) => part.members);
    const [one, other] = [parts[best.a]!, parts[best.b]!];
    const members = [...one.members, ...other.members];
    parts[best.a] = { members, color: colorOf(members, samples), shades: [...one.shades, ...other.shades] };
    parts.splice(best.b, 1);
  }
}

interface Part {
  members: number[];
  color: Lab;
  /** The clusters that were joined into this one. */
  shades: Lab[];
}

const colorOf = (members: number[], samples: readonly Lab[]): Lab => medianBetween(members.map((i) => samples[i]!), 0.25, 0.75);

function isSameDye(p: Part, q: Part, samples: readonly Lab[]): boolean {
  if (tintDistance(p.color, q.color) > SAME_TINT) return false;
  // Blurred borders would otherwise chain one dye to the next until everything is grey.
  if (p.shades.some((one) => q.shades.some((other) => tintDistance(one, other) > WIDEST_TINT))) return false;
  const ratio = lightRatio(p.color, q.color);
  if (ratio > 0.88) return true;
  if (ratio < 0.45) return false;
  return !hasGapInLightness([...p.members, ...q.members].map((i) => samples[i]![0]), p.color[0], q.color[0]);
}

/** Shade fades gradually. Two dyes, such as black and white stripes, leave few samples in between. */
function hasGapInLightness(lightness: number[], one: number, other: number): boolean {
  const BIN = 0.03;
  const bins = new Array<number>(Math.ceil(1.05 / BIN) + 2).fill(0);
  for (const l of lightness) bins[Math.max(0, Math.round(l / BIN))]!++;
  const smooth = bins.map((n, i) => ((bins[i - 1] ?? 0) + 2 * n + (bins[i + 1] ?? 0)) / 4);
  const low = Math.round(Math.min(one, other) / BIN);
  const high = Math.round(Math.max(one, other) / BIN);
  const peak = (at: number) => Math.max(smooth[at - 1] ?? 0, smooth[at] ?? 0, smooth[at + 1] ?? 0);
  const valley = Math.min(...smooth.slice(low, high + 1));
  return valley < 0.45 * Math.min(peak(low), peak(high));
}
