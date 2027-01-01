import type { Outfit, Rgb } from '../../types';
import { type Lab, labToRgb, quantile, rgbToLab } from './color';
import { groupColors, isSameHue, lightRatio, strength, tintDistance } from './colorGroups';
import { PART } from './evidence';
import { chestWeight, type Cloth, readGarment } from './garment';
import { coverColors, thin } from './head';
import { averageColor, type PersonView } from './personView';

/** The window below the chin where a garment is looked for, in face widths and heights. */
const HALF_WIDTH = 1.5;
const DEPTH = 1.6;
/** Enough cells to see thin stripes, few enough to stay quick. */
const MOST_CELLS_ACROSS = 200;
/** A scarf seldom hangs lower than this, in face heights below the chin. */
const SCARF_DEPTH = 1.7;

/** Copies the cloth of one person out of the photo. */
export function clothOf(view: PersonView): Cloth {
  const { frame, size } = view;
  const half = frame.w * HALF_WIDTH * size;
  const middle = middleOfBody(view);
  const step = Math.max(1, (half * 2) / MOST_CELLS_ACROSS);
  const width = Math.round((half * 2) / step);
  const left = middle - half;
  const top = (frame.chin.y + frame.h * 0.05) * size;
  const height = Math.max(0, Math.round((Math.min(size, top + frame.h * DEPTH * size) - top) / step));

  // Pixels at the border of the cloth are mixed with skin or background.
  const isCloth = (x: number, y: number) => view.partAt(x, y) === PART.cloth;
  const cells: Cloth['cells'] = [];
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const x = left + (column + 0.5) * step;
      const y = top + (row + 0.5) * step;
      const inside = isCloth(x, y) && isCloth(x - 3, y) && isCloth(x + 3, y) && isCloth(x, y - 3) && isCloth(x, Math.min(size - 1, y + 3));
      cells.push(inside ? averageColor(view, x, y, Math.floor(step / 2)) : null);
    }
  }
  return { width, height, cells, scale: (frame.w * size) / step };
}

/** With the head turned or tilted, the chin is not above the middle of the chest, so the cloth itself decides. */
function middleOfBody(view: PersonView): number {
  const { frame, size } = view;
  const chin = frame.chin.x * size;
  const columns: number[] = [];
  const reach = frame.w * size * 2.2;
  for (let y = frame.chin.y * size; y < Math.min(size, (frame.chin.y + frame.h * 1.5) * size); y += 3) {
    for (let x = chin - reach; x < chin + reach; x += 3) if (view.partAt(x, y) === PART.cloth) columns.push(x);
  }
  if (columns.length < 20) return chin;
  const middle = (quantile(columns, 0.05) + quantile(columns, 0.95)) / 2;
  const most = frame.w * size * 0.8;
  return Math.min(chin + most, Math.max(chin - most, (middle + chin) / 2 + (middle - chin) / 4));
}

/**
 * Reads what a person wears. For someone with a scarf, the scarf that hangs over
 * the chest is taken off first. It also helps to name the scarf's colour, because
 * the cloth around the face often lies in shadow.
 */
export function readOutfit(view: PersonView, scarfSamples: Lab[] | null): { outfit: Outfit; scarf: Rgb | null } {
  const cloth = clothOf(view);
  if (!scarfSamples) return { outfit: readGarment(cloth) ?? NO_CLOTH, scarf: null };

  const { garment: below, drape, isMatching, isFoldsOnly } = takeOffScarf(cloth, scarfSamples, (view.frame.h / view.frame.w) * cloth.scale);
  const [main] = coverColors([...scarfSamples, ...thin(drape, scarfSamples.length)]);
  const scarf = main ? labToRgb(main) : NO_CLOTH.main;
  const outfit = below && readGarment(below);
  if (outfit && isMatching) return { outfit, scarf };
  // Nothing but scarf in the picture, or only its shaded folds: the caricature then wears one colour.
  if (!outfit || (isFoldsOnly && isShadeOfScarf(outfit, scarf))) return { outfit: { main: scarf, accent: null, pattern: 'plain' }, scarf };
  const isFoldOfScarf = outfit.pattern === 'print' && outfit.accent && isTintOfScarf(outfit.accent, scarf);
  return { outfit: isFoldOfScarf ? { ...outfit, accent: null, pattern: 'plain' } : outfit, scarf };
}

function isTintOfScarf(color: Rgb, scarf: Rgb): boolean {
  const [one, other] = [rgbToLab(...color), rgbToLab(...scarf)];
  return Math.min(strength(one), strength(other)) > 0.1 && isSameHue(one, other);
}

function isShadeOfScarf(garment: Outfit, scarf: Rgb): boolean {
  const [cloth, lit] = [rgbToLab(...garment.main), rgbToLab(...scarf)];
  return garment.pattern === 'plain' && cloth[0] < lit[0] && lightRatio(cloth, lit) > 0.4 && tintDistance(cloth, lit) < 0.015 + strength(lit) * 0.25;
}

/** Only happens when the photo ends at the chin. */
const NO_CLOTH: Outfit = { main: [128, 130, 134], accent: null, pattern: 'plain' };

/**
 * Removes the scarf that hangs over the chest: everything in the scarf's colours
 * that is connected to the neck. The garment is null when nothing else is left.
 * Many people match their clothes to their scarf. Then the scarf's colour also
 * covers the places that a scarf does not reach, and the garment is read there.
 */
export function takeOffScarf(cloth: Cloth, scarfSamples: Lab[], faceHeight: number): BelowScarf {
  const { width, height, cells, scale } = cloth;
  let dyes = scarfDyes(scarfSamples);
  let isScarf = spreadFromNeck(cloth, dyes, faceHeight);
  // A pale blue shirt is close to a pale pink scarf. When both were caught, the line is drawn halfway between them.
  const caught = groupColors(cells.filter((cell, i): cell is Lab => cell !== null && isScarf[i] === 1)).groups;
  const strangers = caught.filter((group) => group.share > 0.1 && !dyes.some((dye) => isSameScarf(group.color, dye.color)));
  if (strangers.length > 0) {
    dyes = dyes.map((dye) => ({ ...dye, spread: Math.min(dye.spread, ...strangers.map((other) => tintDistance(other.color, dye.color) / 2)) }));
    isScarf = spreadFromNeck(cloth, dyes, faceHeight);
  }

  const all = count(cells);
  // Stripes in the colour of the scarf touch it, but they are thin. The drape itself is a solid shape.
  const reach = Math.max(2, Math.round(scale * 0.06));
  const drape = grown(solidParts(cells.map((cell, i) => (isScarf[i] ? cell : null)), width, height, reach), width, height, reach * 2);
  const hanging = cells.map((cell, i) => (isScarf[i] && drape[i] ? null : cell));
  // Ends of the scarf that a hand or a strap cut off, and sleeves made to match it, are not the garment either.
  const patches = solidParts(hanging.map((cell) => (cell && isAnyOf(dyes, cell) ? cell : null)), width, height, reach);
  const other = hanging.map((cell, i) => (patches[i] ? null : cell));
  const rest = count(other) > count(hanging) * 0.35 ? other : hanging;
  // Thin leftovers are folds and glare in the scarf, or stripes of a garment that is mostly the scarf's colour.
  const solid = solidParts(rest, width, height, Math.max(1, Math.round(scale * 0.04)));

  const matching = matchingCloth(cloth, solid, dyes, faceHeight);
  // What is left at the sides is then a bag or somebody else, and what is left in the middle is a shirt under an open jacket.
  const garment = matching ? solid.map((cell, i) => matching[i] ?? (isBeyondScarf(cloth, i, faceHeight) ? null : cell)) : solid;
  const left = weigh(cloth, solid.map((cell, i) => (isBeyondScarf(cloth, i, faceHeight) ? cell : null)));
  return {
    garment: count(garment) > Math.max(40, all * 0.08) ? { ...cloth, cells: garment } : null,
    // Below the neck, a scarf that matches the clothes cannot be told apart from them.
    drape: cells.filter((cell, i) => cell !== null && isScarf[i] === 1 && drape[i] === 1 && (!matching || i < width * faceHeight * 0.4)) as Lab[],
    isMatching: matching !== null,
    isFoldsOnly: left < weigh(cloth, cells) * 0.15,
  };
}

interface BelowScarf {
  garment: Cloth | null;
  /** The part of the scarf that hangs over the chest. */
  drape: Lab[];
  /** The garment has the scarf's colour. */
  isMatching: boolean;
  /** Hardly anything is left where only a garment can be, so it may just be folds of the scarf. */
  isFoldsOnly: boolean;
}

/** The cloth in the scarf's colour where only a garment can be, or null when the clothes there have another colour. */
function matchingCloth(cloth: Cloth, garment: Cloth['cells'], dyes: Dye[], faceHeight: number): Cloth['cells'] | null {
  const beyond = cloth.cells.map((cell, i) => (isBeyondScarf(cloth, i, faceHeight) ? cell : null));
  const enough = weigh(cloth, cloth.cells) * 0.05;
  // Grey clothes have the tint of a white scarf. That only counts when hardly any other tint is there.
  const shades = dyes.map((dye) => ({ ...dye, darkest: dye.darkest * 0.5 }));
  for (const [scarf, lead] of [[dyes, 1.4], [shades, 4]] as const) {
    const same = beyond.map((cell) => (cell && isAnyOf(scarf, cell) ? cell : null));
    const others = beyond.map((cell, i) => (cell && garment[i] && !same[i] ? cell : null));
    if (weigh(cloth, same) > Math.max(enough, weigh(cloth, others) * lead)) return same;
  }
  return null;
}

/** The sleeves, and the sides of the chest further down. Only the ends of a scarf hang low, in the middle. */
function isBeyondScarf({ width, scale }: Cloth, cell: number, faceHeight: number): boolean {
  const aside = Math.abs((cell % width) - width / 2) / scale;
  return aside > 0.9 || (aside > 0.45 && Math.floor(cell / width) > faceHeight);
}

const weigh = ({ width, scale }: Cloth, cells: Cloth['cells']): number =>
  cells.reduce((sum, cell, i) => sum + (cell ? chestWeight(Math.abs((i % width) - width / 2) / scale) : 0), 0);

/** Marks the cells in the scarf's colours, starting below the chin and moving on from neighbour to neighbour. */
function spreadFromNeck({ width, height, cells, scale }: Cloth, dyes: Dye[], faceHeight: number): Uint8Array {
  const isScarf = new Uint8Array(cells.length);
  const queue: number[] = [];
  const take = (i: number) => {
    const cell = cells[i];
    if (!cell || isScarf[i] || !isAnyOf(dyes, cell)) return;
    isScarf[i] = 1;
    queue.push(i);
  };
  const neckRows = Math.min(height, Math.round(faceHeight * 0.35));
  const neckReach = Math.round(scale * 0.6);
  for (let y = 0; y < neckRows; y++) {
    for (let x = Math.max(0, Math.floor(width / 2) - neckReach); x < Math.min(width, width / 2 + neckReach); x++) take(y * width + x);
  }
  const lowest = Math.round(faceHeight * SCARF_DEPTH);
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % width;
    const y = Math.floor(i / width);
    if (x > 0) take(i - 1);
    if (x < width - 1) take(i + 1);
    if (y > 0) take(i - width);
    if (y < Math.min(height, lowest) - 1) take(i + width);
  }
  return isScarf;
}

/** Marks every cell that lies within `reach` of a filled one. */
function grown(cells: Cloth['cells'], width: number, height: number, reach: number): Uint8Array {
  const near = new Uint8Array(cells.length);
  cells.forEach((cell, i) => {
    if (!cell) return;
    const x = i % width;
    const y = Math.floor(i / width);
    for (let yy = Math.max(0, y - reach); yy <= Math.min(height - 1, y + reach); yy++) {
      near.fill(1, yy * width + Math.max(0, x - reach), yy * width + Math.min(width - 1, x + reach) + 1);
    }
  });
  return near;
}

const count = (cells: Cloth['cells']): number => cells.reduce((sum, cell) => sum + (cell ? 1 : 0), 0);

/** Keeps the cells whose neighbourhood is mostly filled. */
function solidParts(cells: Cloth['cells'], width: number, height: number, reach: number): Cloth['cells'] {
  const needed = (reach * 2 + 1) ** 2 * 0.75;
  return cells.map((cell, i) => {
    if (!cell) return null;
    const x = i % width;
    const y = Math.floor(i / width);
    let filled = 0;
    for (let yy = Math.max(0, y - reach); yy <= Math.min(height - 1, y + reach); yy++) {
      for (let xx = Math.max(0, x - reach); xx <= Math.min(width - 1, x + reach); xx++) if (cells[yy * width + xx]) filled++;
    }
    return filled >= needed ? cell : null;
  });
}

/** One colour of the scarf and how far it varies. */
interface Dye { color: Lab; spread: number; darkest: number; lightest: number }

const isAnyOf = (dyes: Dye[], cell: Lab): boolean =>
  dyes.some((dye) => tintDistance(cell, dye.color) < dye.spread && cell[0] > dye.darkest && cell[0] < dye.lightest);

/** Shade makes a strong colour stronger but keeps its hue. A pale scarf has hardly any hue, so there the distance decides. */
const isSameScarf = (cloth: Lab, scarf: Lab): boolean =>
  strength(scarf) < 0.05 ? tintDistance(cloth, scarf) < 0.04 : strength(cloth) < 0.05 || isSameHue(cloth, scarf);

function scarfDyes(samples: Lab[]): Dye[] {
  const { groups, groupOf } = groupColors(samples);
  return groups.flatMap((group, g) => {
    if (g > 0 && group.share < 0.2) return [];
    const members = samples.filter((_, i) => groupOf[i] === g);
    const lightness = members.map((s) => s[0]);
    // A plain scarf hardly varies in tint, so a garment in a similar shade can still be told apart.
    const tints = members.map((s) => tintDistance(s, group.color));
    return [{
      color: group.color,
      spread: Math.min(0.07, Math.max(0.028, quantile(tints, 0.9) * 1.4)),
      darkest: quantile(lightness, 0.05) * 0.75,
      // Black and white cloth have the same tint, so the range must not reach from one to the other.
      lightest: Math.min(quantile(lightness, 0.95) + 0.08, group.color[0] + 0.28),
    }];
  });
}

