import type { Outfit } from '../../types';
import { type Lab, labDistance, labToRgb, quantile } from './color';
import { type ColorGroup, groupColors, lightRatio, strength, tintDistance } from './colorGroups';

/** The cloth on one chest, as a small picture. The middle column runs down from the chin. */
export interface Cloth {
  width: number;
  height: number;
  /** One entry per cell, null where there is no cloth (hands, hair, background). */
  cells: (Lab | null)[];
  /** Cells per face width. */
  scale: number;
}

/** A second colour smaller than this is a logo, a lanyard or a button. */
const SMALLEST_ACCENT = 0.14;
/** A lanyard crosses a shirt like two stripes, but covers less of it. */
const THINNEST_STRIPES = 0.2;
/** Below this difference people see one colour, not two. */
const CLEARLY_DIFFERENT = 0.1;
const NOTHING = 255;

/** Reads the colours and the pattern of a garment. Returns null when there is no cloth to read. */
export function readGarment(cloth: Cloth): Outfit | null {
  const { labels, groups } = labelCells(cloth);
  const main = groups[0];
  if (!main) return null;

  const outfit = findStripes(cloth, labels, groups) ?? findOpenJacket(cloth, labels, groups) ?? findPrint(cloth, labels, groups);
  if (outfit) {
    const [first, second] = byName(outfit);
    return { main: labToRgb(first.color), accent: labToRgb(second.color), pattern: outfit.pattern };
  }
  return { main: labToRgb(litVersion(main, cloth, labels, groups).color), accent: null, pattern: 'plain' };
}

/** White flowers on a blue dress may cover half of it, but people still call the dress blue. */
function byName({ main, accent, pattern }: TwoColors): [ColorGroup, ColorGroup] {
  const swap = pattern === 'print' && accent.share > main.share * 0.6 && strength(main.color) < 0.05 && strength(accent.color) > 0.12;
  return swap ? [accent, main] : [main, accent];
}

interface TwoColors { main: ColorGroup; accent: ColorGroup; pattern: Outfit['pattern'] }

/** The chest says more about an outfit than what is far from it: sleeves of an undershirt, or the shirt of a stranger. */
export const chestWeight = (faceWidths: number): number => Math.min(1, Math.max(0.2, 1 - (faceWidths - 0.9) * 1.5));

export function labelCells({ cells, width, scale }: Cloth): { labels: Uint8Array; groups: ColorGroup[] } {
  const samples: Lab[] = [];
  const where: number[] = [];
  cells.forEach((cell, i) => {
    if (cell) {
      samples.push(cell);
      where.push(i);
    }
  });
  const { groups, groupOf } = groupColors(samples, true);
  const weights = where.map((cell) => chestWeight(Math.abs((cell % width) - width / 2) / scale));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = groups.map(() => 0);
  weights.forEach((weight, i) => (shares[groupOf[i]!]! += weight / total));

  const order = groups.map((_, group) => group).sort((a, b) => shares[b]! - shares[a]!);
  const labels = new Uint8Array(cells.length).fill(NOTHING);
  where.forEach((cell, i) => (labels[cell] = order.indexOf(groupOf[i]!)));
  return { labels, groups: order.map((group) => ({ color: groups[group]!.color, share: shares[group]! })) };
}

/** When a good part of a shirt lies in hard shadow, people still name the colour of the lit part. */
function litVersion(main: ColorGroup, cloth: Cloth, labels: Uint8Array, groups: ColorGroup[]): ColorGroup {
  // Further out, a lighter colour may be somebody else's shirt.
  const onChest = countBetween(cloth, labels, -1, 1).shares;
  const enough = onChest[groups.indexOf(main)]! * 0.3;
  const lit = groups.filter((group, i) => onChest[i]! > enough && group.color[0] > main.color[0] && isInShadow(main.color, group.color));
  return lit.sort((p, q) => q.color[0] - p.color[0])[0] ?? main;
}

/** Whether `dark` can be the shaded side of `light`. */
function isInShadow(dark: Lab, light: Lab): boolean {
  const ratio = lightRatio(dark, light);
  const shift = tintDistance(dark, light);
  if (ratio > 0.86) return false;
  if (Math.min(strength(dark), strength(light)) > 0.1) return ratio > 0.45 && shift < 0.08;
  // Without a strong tint, black next to grey is more likely to be two colours, and so is brown next to a slightly lighter grey.
  return ratio > 0.55 && dark[0] > 0.33 && shift < 0.02 + (1 - ratio) * 0.1;
}

/** Folds and wear make lighter and darker spots in one dye, and in deep shade the tint fades as well. */
function isShadeOf(one: ColorGroup, other: ColorGroup): boolean {
  const ratio = lightRatio(one.color, other.color);
  const darker = Math.min(one.color[0], other.color[0]);
  return (ratio > 0.4 && tintDistance(one.color, other.color) < 0.08) || (ratio > 0.45 && darker < 0.3);
}

const accentsOf = (groups: ColorGroup[]): number[] =>
  groups.flatMap((g, i) => (i > 0 && g.share >= SMALLEST_ACCENT && labDistance(g.color, groups[0]!.color) > CLEARLY_DIFFERENT ? [i] : []));

/** Bands of two colours that keep alternating in one direction. */
function findStripes(cloth: Cloth, labels: Uint8Array, groups: ColorGroup[]): TwoColors | null {
  for (const accent of accentsOf(groups)) {
    if (groups[accent]!.share < THINNEST_STRIPES) continue;
    const { down, across, share } = edgesBetween(cloth, labels, 0, accent);
    if (share < 0.6) continue;
    const sideways = down / (down + across);
    const vertical = sideways < 0.3;
    if (!vertical && sideways < 0.7) continue;
    if (!isOnBothSides(cloth, labels, 0, accent)) continue;
    if (bandsAlong(cloth, labels, 0, accent, vertical) < 5) continue;
    return { main: groups[0]!, accent: groups[accent]!, pattern: vertical ? 'stripes-v' : 'stripes-h' };
  }
  return null;
}

/** Stripes run over the whole shirt. A lanyard and the strap of a bag do not. */
function isOnBothSides(cloth: Cloth, labels: Uint8Array, main: number, accent: number): boolean {
  return [[-1.2, -0.3], [0.3, 1.2]].every(([from, to]) => {
    const { shares, all } = countBetween(cloth, labels, from!, to!);
    const hidden = all < labels.length * 0.02;
    return hidden || (shares[accent] ?? 0) > ((shares[main] ?? 0) + (shares[accent] ?? 0)) * 0.2;
  });
}

/** Counts where two colours touch, below each other and beside each other, on the chest without the sleeves. */
function edgesBetween({ width, height, scale }: Cloth, labels: Uint8Array, one: number, other: number) {
  let down = 0;
  let across = 0;
  let both = 0;
  let all = 0;
  const reach = Math.round(scale * 0.8);
  const from = Math.max(0, Math.floor(width / 2) - reach);
  const to = Math.min(width - 2, Math.floor(width / 2) + reach);
  const differ = (p: number, q: number) => (p === one && q === other) || (p === other && q === one);
  for (let y = 0; y < height - 2; y++) {
    for (let x = from; x < to; x++) {
      const here = labels[y * width + x]!;
      if (here === NOTHING) continue;
      all++;
      if (here === one || here === other) both++;
      // Two cells away, because blurred borders often have a colour of their own.
      if (differ(here, labels[(y + 2) * width + x]!)) down++;
      if (differ(here, labels[y * width + x + 2]!)) across++;
    }
  }
  return { down, across, share: all === 0 ? 0 : both / all };
}

/** The usual number of colour bands that a line across the stripes passes through. */
function bandsAlong({ width, height, scale }: Cloth, labels: Uint8Array, one: number, other: number, vertical: boolean): number {
  const counts: number[] = [];
  const middle = Math.floor(width / 2);
  const reach = Math.round(scale * 0.8);
  const lines = vertical ? range(0, height) : range(Math.max(0, middle - reach), Math.min(width, middle + reach));
  for (const line of lines) {
    let bands = 0;
    let last = NOTHING;
    let run = 0;
    const length = vertical ? width : height;
    for (let i = 0; i < length; i++) {
      const label = vertical ? labels[line * width + i]! : labels[i * width + line]!;
      if (label !== one && label !== other) continue;
      if (label === last) {
        run++;
        if (run === 2) bands++;
      } else {
        last = label;
        run = 1;
      }
    }
    if (bands > 0) counts.push(bands);
  }
  return counts.length === 0 ? 0 : quantile(counts, 0.5);
}

/** How much of an upright strip each group covers. The strip is given in face widths from the middle. */
function countBetween({ width, height, scale }: Cloth, labels: Uint8Array, from: number, to: number): { shares: number[]; all: number } {
  const shares = new Array<number>(NOTHING).fill(0);
  let all = 0;
  for (let y = 0; y < height; y++) {
    for (let x = Math.max(0, Math.round(width / 2 + from * scale)); x < Math.min(width, width / 2 + to * scale); x++) {
      const label = labels[y * width + x]!;
      if (label === NOTHING) continue;
      shares[label]!++;
      all++;
    }
  }
  return { shares: shares.map((n) => n / Math.max(1, all)), all };
}

/** One colour on both sides and another one down the middle: a jacket or cardigan over a shirt. */
function findOpenJacket(cloth: Cloth, labels: Uint8Array, groups: ColorGroup[]): TwoColors | null {
  // Far enough out to miss the edges of a cardigan that hangs wide open.
  const left = countBetween(cloth, labels, -1.5, -0.7);
  const center = countBetween(cloth, labels, -0.22, 0.22);
  const right = countBetween(cloth, labels, 0.7, 1.5);
  const enough = labels.length * 0.01;
  // A strap or a lanyard down the middle covers less than a shirt.
  if (left.all < enough || right.all < enough || center.all < 0.44 * cloth.scale * cloth.height * 0.2) return null;

  const top = (shares: number[]) => shares.indexOf(Math.max(...shares));
  const jacket = top(groups.map((_, i) => Math.min(left.shares[i]!, right.shares[i]!)));
  const shirt = top(center.shares);
  if (jacket === shirt) return null;
  const j = groups[jacket]!;
  const s = groups[shirt]!;
  if (Math.min(left.shares[jacket]!, right.shares[jacket]!) < 0.5) return null;
  if (center.shares[shirt]! < 0.45 || center.shares[shirt]! < center.shares[jacket]! + 0.1 || Math.max(left.shares[shirt]!, right.shares[shirt]!) > 0.3) return null;
  if (labDistance(j.color, s.color) < CLEARLY_DIFFERENT) return null;
  // The chin throws a shadow on the middle of a plain shirt. That is not a second garment.
  if (s.color[0] < j.color[0] && isShadeOf(s, j)) return null;
  return { main: j, accent: s, pattern: 'layered' };
}

/** Two colours that change places all the time, or of which one lies in separate spots on the other. */
function findPrint(cloth: Cloth, labels: Uint8Array, groups: ColorGroup[]): TwoColors | null {
  const isSpotted = (group: number) => {
    const { spots, biggest } = spotsOf(cloth, labels, group);
    return spots >= 7 && biggest <= 0.45;
  };
  const changesOften = (accent: number) => groups[accent]!.share > 0.3 && [true, false].some((vertical) => bandsAlong(cloth, labels, 0, accent, vertical) >= 7);
  for (const accent of accentsOf(groups)) {
    const [main, other] = [groups[0]!, groups[accent]!];
    // Worn and wrinkled cloth also has scattered light and dark spots, but in one dye. Brown and cream batik is one
    // dye as well, only there the light and the dark are equally common and change places all the time.
    const isBatik = lightRatio(main.color, other.color) < 0.7 && changesOften(accent);
    if (isShadeOf(other, main) && !isBatik) continue;
    if (isSpotted(accent) || changesOften(accent)) return { main, accent: other, pattern: 'print' };
  }
  return null;
}

/** How many separate spots a colour has, and the share of the biggest one. */
function spotsOf({ width, height, scale }: Cloth, labels: Uint8Array, group: number): { spots: number; biggest: number } {
  const seen = new Uint8Array(labels.length);
  const smallest = Math.max(4, (scale * 0.05) ** 2);
  let spots = 0;
  let biggest = 0;
  let total = 0;
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] !== group || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let cells = 0;
    while (queue.length > 0) {
      const i = queue.pop()!;
      cells++;
      const x = i % width;
      for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (next < 0 || next >= width * height || seen[next] || labels[next] !== group) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    total += cells;
    biggest = Math.max(biggest, cells);
    if (cells >= smallest) spots++;
  }
  return { spots, biggest: biggest / Math.max(1, total) };
}

const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
