import type { Hair, Look, Rgb } from '../../types';
import { type Lab, labDistance, labToRgb, medianBetween, medianLab, quantile, rgbToLab } from './color';
import { groupColors, strength } from './colorGroups';
import { PART } from './evidence';
import { averageColor, type PersonView, partsIn, visitZone, type Zone } from './personView';

/* ---------- Hijab, hat or hair ---------- */

export interface Framing {
  /** Shares of what borders the face: over the forehead, all the way round, and under the chin. */
  top: number[];
  around: number[];
  chin: number[];
}

/**
 * Walks outwards from the middle of the face in every direction and notes what
 * comes right after the skin. A hijab borders the face all the way round, a hat
 * only at the top.
 */
export function whatFramesTheFace(view: PersonView): Framing {
  const { frame, size } = view;
  const tally = () => new Array<number>(6).fill(0);
  const top = tally();
  const around = tally();
  const chin = tally();
  const STEPS = 48;
  for (let step = 0; step < STEPS; step++) {
    // 0 points to the top of the head, a half turn points to the chin.
    const angle = (step / STEPS) * 2 * Math.PI - Math.PI;
    const border = firstBeyondSkin(view, Math.sin(angle), -Math.cos(angle));
    if (border === null) continue;
    around[border]!++;
    if (Math.abs(angle) < 0.7) top[border]!++;
    if (Math.abs(angle) > Math.PI - 0.6) chin[border]!++;
  }
  const shares = (counts: number[]) => {
    const all = counts.reduce((sum, n) => sum + n, 0);
    return counts.map((n) => n / Math.max(1, all));
  };
  return { top: shares(top), around: shares(around), chin: shares(chin) };

  function firstBeyondSkin(person: PersonView, right: number, down: number): number | null {
    for (let r = 0.3; r < 0.95; r += 0.01) {
      const [x, y] = frame.toPhoto(right * r, down * r);
      const part = person.partAt(x * size, y * size);
      if (part === null) return null;
      if (part === PART.faceSkin) continue;
      // Look a little further, past thin things such as the arms of glasses.
      const [x2, y2] = frame.toPhoto(right * (r + 0.05), down * (r + 0.05));
      const beyond = person.partAt(x2 * size, y2 * size);
      if (beyond === PART.faceSkin) continue;
      return beyond;
    }
    return null;
  }
}

const covered = (shares: number[]): number => shares[PART.cloth]! + shares[PART.other]!;

/**
 * A long dark beard under a hat with a wide brim surrounds the face like a scarf, so whoever has a beard wears
 * no hijab, unless there is nothing but cloth around the face. Then the beard is a shadow or a veil.
 */
export function readCover(view: PersonView, hasBeard = false): { cover: Look['cover']; samples: Lab[] } {
  const framing = whatFramesTheFace(view);
  const cloth = framing.around[PART.cloth]!;
  const crown = whatIsOnTheCrown(view);
  // A scarf goes all the way round, also under a hat, and leaves no hair on top. A white beard and a collar only
  // fill the space below the chin.
  const isScarf = isHijab(framing) && crown !== PART.hair && (!hasBeard || cloth > 0.95) && (crown !== PART.other || cloth > 0.33);
  const isLoose = !hasBeard && crown !== PART.other && isShawl(view);
  if (isScarf || isLoose || isVeil(view, framing) || isScarfFromAside(view)) return { cover: 'hijab', samples: coverSamples(view, 'hijab') };
  // Sleeves can cover a head as well, but an accessory cannot be an arm.
  const isHat = crown === PART.other || ((crown === PART.cloth || covered(framing.top) > 0.6) && !isArmOverHead(view));
  return isHat ? { cover: 'hat', samples: coverSamples(view, 'hat') } : { cover: 'hair', samples: [] };
}

/**
 * A fringe hides a hat from the face, but the top of the head still shows it. The clothes of a friend who stands
 * behind fill only a part of that space, and hair runs down on both sides of a headband or of sunglasses.
 * Returns the class of the hat, or hair when that clearly shows, or null.
 */
function whatIsOnTheCrown(view: PersonView): number | null {
  const crown = partsIn(view, { u: [-0.4, 0.4], v: [-0.8, -0.55] });
  const part = crown[PART.other]! > 0.35 ? PART.other : crown[PART.cloth]! > 0.75 ? PART.cloth : null;
  if (part !== null && covered(seenFromAbove(view)) > 0.77) return part;
  return crown[PART.hair]! > 0.45 ? PART.hair : null;
}

/** Shares of what comes first on the way down to the head, over its whole width. */
function seenFromAbove({ frame, size, partAt }: PersonView): number[] {
  const counts = new Array<number>(6).fill(0);
  const COLUMNS = 31;
  for (let column = 0; column < COLUMNS; column++) {
    const u = -0.6 + (1.2 * column) / (COLUMNS - 1);
    for (let v = -1.5; v < -0.2; v += 0.01) {
      const [x, y] = frame.toPhoto(u, v);
      const part = partAt(x * size, y * size);
      if (part === null || part === PART.background) continue;
      counts[part]!++;
      break;
    }
  }
  const all = counts.reduce((sum, n) => sum + n, 0);
  return counts.map((n) => n / Math.max(1, all));
}

/** Arms held over the head cover the forehead like a hat, but their sleeves run on past the head at eye level. */
function isArmOverHead(view: PersonView): boolean {
  const bands: [number, number][] = [[-1.3, -0.7], [0.7, 1.3]];
  return bands.some(([from, to]) => covered(partsIn(view, { u: [from, to], v: [-0.5, 0.1] })) > 0.5);
}

function isHijab({ around, chin }: Framing): boolean {
  // The clothes of taller friends can surround a face as well, but then its hair still shows.
  if (covered(around) < 0.5 || around[PART.hair]! > 0.2) return false;
  // So does short hair at the temples, above the collar of a coat, when the photo cuts off the top of the head.
  if (around[PART.hair]! > 0.08 && around[PART.cloth]! < 0.6) return false;
  // A hand at the chin hides the scarf there, and the photo may cut off the top. Hats are never cloth all the way round.
  return chin[PART.cloth]! > 0.5 || around[PART.cloth]! > 0.5;
}

/** A veil hides the mouth as a medical mask does, but it belongs to the cloth that frames the face. */
function isVeil(view: PersonView, { top, around }: Framing): boolean {
  const mouth = partsIn(view, { u: [-0.25, 0.25], v: [0.15, 0.42] });
  return covered(mouth) > 0.5 && covered(top) > 0.6 && around[PART.cloth]! > 0.4 && around[PART.hair]! < 0.1;
}

/** From the side a scarf leaves the profile free, so only the crown and the cheek towards the camera count. */
function isScarfFromAside(view: PersonView): boolean {
  const { yaw } = view.frame;
  if (Math.abs(yaw) < 0.5) return false;
  const cheek = partsIn(view, { u: yaw > 0 ? [-0.95, -0.6] : [0.6, 0.95], v: [-0.45, 0.35] });
  return cheek[PART.cloth]! > 0.7 && partsIn(view, { u: [-0.4, 0.4], v: [-0.8, -0.55] })[PART.cloth]! > 0.5;
}

/**
 * A loose scarf shows the hair around the face, but outside of the hair it runs from cheek to cheek over the
 * head. The clothes of somebody behind do that too, only they go on beside the head and never end there.
 */
function isShawl(view: PersonView): boolean {
  const RAYS = 40;
  const REACH = 1.75;
  let [cloth, other, bare, ended] = [0, 0, 0, 0];
  for (let ray = 0; ray < RAYS; ray++) {
    const at = alongRay(view, -REACH + (2 * REACH * ray) / (RAYS - 1));
    let part: number | null = PART.faceSkin;
    let r = 0.3;
    while (r < 1.35 && (part === PART.faceSkin || part === PART.bodySkin || part === PART.hair)) part = at((r += 0.02));
    if (part === null) continue;
    if (part !== PART.cloth && part !== PART.other) {
      bare++;
      continue;
    }
    if (part === PART.cloth) cloth++;
    else other++;
    while (r < 1.35 && part !== PART.background && part !== null) part = at((r += 0.02));
    if (part === PART.background) ended++;
    else if (part !== null) bare++;
  }
  const known = cloth + other + bare;
  return known > RAYS * 0.5 && bare < known * 0.05 && cloth > other && ended > RAYS * 0.15;
}

/** The part at a distance from the middle of the face, in head units. Glasses count as skin. */
function alongRay(view: PersonView, angle: number): (r: number) => number | null {
  const [right, down] = [Math.sin(angle), -Math.cos(angle)];
  return (r) => {
    const [x, y] = view.frame.toPhoto(right * r, down * r);
    const part = view.partAt(x * view.size, y * view.size);
    return part === PART.other && isAtEyes(right * r, down * r) ? PART.faceSkin : part;
  };
}

/** Cloth close to the face. */
function coverSamples(view: PersonView, cover: 'hijab' | 'hat'): Lab[] {
  const cloth: Lab[] = [];
  const samples: Lab[] = [];
  visitZone(view, { u: [-0.9, 0.9], v: cover === 'hat' ? [-1.1, -0.35] : [-0.9, 0.4] }, (x, y) => {
    const part = view.partAt(x, y);
    if (part === PART.cloth) cloth.push(averageColor(view, x, y, 1));
    else if (part === PART.other && !isAtEyes(...view.frame.toHead(x / view.size, y / view.size))) samples.push(averageColor(view, x, y, 1));
  });
  // A straw hat over a hijab is an accessory. The scarf below it is cloth, and that names the colour.
  const isWorn = cover === 'hijab' && cloth.length > (cloth.length + samples.length) * 0.2;
  return thin(isWorn ? cloth : [...cloth, ...samples], 4000);
}

/** Where glasses sit, given in head units. */
const isAtEyes = (u: number, v: number): boolean => Math.abs(u) < 0.62 && v > -0.35 && v < 0.12;

/* ---------- Hair ---------- */

/** What a hijab wearer gets, and anyone whose hair cannot be seen. It is never drawn under a hijab. */
const UNSEEN_HAIR: Hair = { color: [44, 32, 30], length: 'short', texture: 'straight', fringe: false };

export interface HairShape {
  /** Hair above the chin, in face areas. */
  volume: number;
  /** How far the hair hangs below the chin, in face heights. Negative ends above the chin. */
  drop: number;
  /** The photo ends before the hair does. */
  runsOut: boolean;
  /** 1 when all strands run side by side, 0 when they go everywhere. */
  order: number;
  /** Length of the outline compared with the size of the hair. */
  fraying: number;
  /** Share of the space above the forehead that is hair. */
  crown: number;
  /** Share of the forehead that is covered. */
  forehead: number;
  samples: Lab[];
}

export function measureHair(view: PersonView): HairShape {
  const { frame, size } = view;
  const unit = frame.w * size;
  const left = Math.max(0, Math.floor(frame.cx * size - unit * 2));
  const right = Math.min(size, Math.ceil(frame.cx * size + unit * 2));
  const top = Math.max(0, Math.floor(frame.cy * size - unit * 2.2));
  const bottom = Math.min(size, Math.ceil(frame.cy * size + unit * 4));

  const mine = hairOnHead(view, { left, right, top, bottom });
  const isHair = (x: number, y: number) => mine.has(y * size + x);

  const samples: Lab[] = [];
  const strands = new StrandOrder(Math.max(6, Math.round(unit * 0.14)));
  const near = Math.max(1, Math.round(unit * 0.012));
  let area = 0;
  let aboveChin = 0;
  let border = 0;
  let lowest = -Infinity;
  for (let y = top; y < bottom; y++) {
    let across = 0;
    for (let x = left; x < right; x++) {
      if (!isHair(x, y)) continue;
      area++;
      across++;
      if (y < frame.chin.y * size) aboveChin++;
      if (!isHair(x - 1, y) || !isHair(x + 1, y) || !isHair(x, y - 1) || !isHair(x, y + 1)) border++;
      if (!isHair(x - 2 * near, y) || !isHair(x + 2 * near, y) || !isHair(x, y - 2 * near) || !isHair(x, y + 2 * near)) continue;
      samples.push(view.colorAt(x, y));
      strands.add(x, y, view.colorAt(x + near, y)[0] - view.colorAt(x - near, y)[0], view.colorAt(x, y + near)[0] - view.colorAt(x, y - near)[0]);
    }
    if (across > unit * 0.12) lowest = y;
  }

  return {
    volume: aboveChin / (frame.w * frame.h * size * size),
    drop: (lowest / size - frame.chin.y) / frame.h,
    runsOut: lowest > 0 && view.partAt(frame.cx * size, lowest + 4) === null,
    order: strands.order(),
    fraying: border / Math.sqrt(Math.max(1, area)),
    crown: partsIn(view, { u: [-0.35, 0.35], v: [-0.8, -0.52] })[PART.hair]!,
    forehead: partsIn(view, { u: [-0.28, 0.28], v: [-0.42, -0.26] })[PART.hair]!,
    samples: thin(samples, 4000),
  };
}

/** Lamps give black hair a green or yellow shine that nobody would mention. Brown hair has a much stronger tint. */
const calmBlackHair = (hair: Lab): Lab => (hair[0] < 0.42 && strength(hair) < 0.1 ? [hair[0], hair[1] * 0.3, hair[2] * 0.3] : hair);

/** Fringes on a jacket and dark tassels pass for hair, but they are not connected to the head. */
function hairOnHead(view: PersonView, box: { left: number; right: number; top: number; bottom: number }): Set<number> {
  const { size } = view;
  const found = new Set<number>();
  const queue: number[] = [];
  const take = (x: number, y: number) => {
    const i = y * size + x;
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom || found.has(i) || view.partAt(x, y) !== PART.hair) return;
    found.add(i);
    queue.push(i);
  };
  visitZone(view, { u: [-0.8, 0.8], v: [-0.9, 0.1] }, (x, y) => take(Math.floor(x), Math.floor(y)));
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % size;
    const y = Math.floor(i / size);
    take(x - 1, y);
    take(x + 1, y);
    take(x, y - 1);
    take(x, y + 1);
  }
  return found;
}

/** Compares the direction of light changes within small squares. Straight strands all change sideways. */
class StrandOrder {
  private squares = new Map<string, { xx: number; yy: number; xy: number; count: number }>();
  constructor(private side: number) {}

  add(x: number, y: number, dx: number, dy: number): void {
    const key = `${Math.floor(x / this.side)},${Math.floor(y / this.side)}`;
    const square = this.squares.get(key) ?? { xx: 0, yy: 0, xy: 0, count: 0 };
    square.xx += dx * dx;
    square.yy += dy * dy;
    square.xy += dx * dy;
    square.count++;
    this.squares.set(key, square);
  }

  order(): number {
    let ordered = 0;
    let all = 0;
    for (const { xx, yy, xy, count } of this.squares.values()) {
      if (count < this.side * this.side * 0.4) continue;
      ordered += Math.hypot(xx - yy, 2 * xy);
      all += xx + yy;
    }
    return all === 0 ? 1 : ordered / all;
  }
}

/** The top of a head with hair reaches about this far above the middle of the face, in face heights. */
const CROWN = 0.72;

/** Less hair than this, in face areas, is the shadow of a shaved head. Very short hair is half as much again. */
const NO_HAIR = 0.07;

export function readHair(view: PersonView, cover: Look['cover']): Hair {
  if (cover === 'hijab') return UNSEEN_HAIR;
  const shape = measureHair(view);
  // A head that the photo cuts off at the top shows no hair, but that does not make it bald.
  const crownShows = view.frame.toPhoto(0, -CROWN)[1] > 0;
  // Hair at the ears, or that of somebody next to them, does not cover a bare crown.
  const isBare = shape.volume < NO_HAIR || (shape.volume < 0.25 && shape.crown < 0.03);
  const isBald = cover === 'hair' && crownShows && isBare;
  if (shape.samples.length < 30) return { ...UNSEEN_HAIR, length: isBald ? 'bald' : 'short' };
  const length = isBald ? 'bald' : lengthOf(shape);
  return {
    // The brightest part is shine and the darkest is the space between strands.
    color: labToRgb(calmBlackHair(medianBetween(shape.samples, 0.25, 0.65))),
    length,
    texture: cover === 'hat' ? 'straight' : readTexture(shape, length),
    fringe: shape.forehead > 0.3,
  };
}

/** Hair this big, in face areas, is long hair that flies about. */
const WILD = 2;
/** Hair this small is a strand that belongs to a neighbour, or all that a photo cut off at the forehead shows. */
const WISP = 0.08;

function lengthOf({ drop, runsOut, volume }: HairShape): Hair['length'] {
  if (volume < WISP) return 'short';
  if (drop > 0.45 || volume > WILD) return 'long';
  // Hair beside the jaw that the photo cuts off goes on below it.
  return drop > -0.12 || (runsOut && drop > -0.35) ? 'medium' : 'short';
}

function readTexture({ order, volume, fraying, drop }: HairShape, length: Hair['length']): Hair['texture'] {
  // Very short hair and dark photos also look disordered, so curls need volume as well.
  if (order < 0.32 && volume > 0.7) return 'curly';
  if (length === 'short' && fraying > 8.5 && volume > 0.4 && order < 0.5) return 'curly';
  if (volume > WILD) return 'wavy';
  // Waves only show in hair that hangs down.
  return drop > 0.2 && order < 0.61 ? 'wavy' : 'straight';
}

/* ---------- Skin ---------- */

/** From the hairline to the nose, which misses beards and lips. */
const SKIN_ZONE = { u: [-0.42, 0.42], v: [-0.38, 0.2] } as const satisfies Zone;
/** What the brightest things in a well lit photo look like. */
const FULL_WHITE = 0.97;
/** A dim photo makes everyone look dark, but it is never brightened more than this. */
const MOST_LIGHT = 1.3;
/** Glare on a forehead is lighter than skin gets. */
const FAIREST = 0.88;
/** Real skin lies between pink and yellow, in degrees, and is neither grey nor glowing. Anything else is the colour of the lamps. */
const SKIN_HUE = [42, 72] as const;
const SKIN_TINT = [0.065, 0.125] as const;

/** The colour of the lit side of the face, as it would look in good light. */
export function readSkin(view: PersonView): Lab {
  const found: Lab[] = [];
  visitZone(view, SKIN_ZONE, (x, y) => {
    if (view.partAt(x, y) === PART.faceSkin) found.push(view.colorAt(x, y));
  });
  if (found.length < 20) return [0.76, 0.045, 0.06];
  const skin = thin(found, 6000);
  const lit = quantile(skin.map((s) => s[0]), 0.75);
  // Glare and deep shade have lost the tint of the skin.
  const [l, a, b] = medianBetween(skin, 0.4, 0.8);
  const between = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value));
  const hue = (between((Math.atan2(b, a) * 180) / Math.PI, SKIN_HUE) * Math.PI) / 180;
  const tint = between(Math.hypot(a, b) / l, SKIN_TINT);
  const lightness = Math.min(FAIREST, lit * between((FULL_WHITE / view.white) ** 0.7, [1, MOST_LIGHT]));
  return [lightness, lightness * tint * Math.cos(hue), lightness * tint * Math.sin(hue)];
}

/* ---------- Beard ---------- */

/** Beside the mouth, above it, on the chin and high on the cheeks, on both sides of the face. */
const BEARD_SPOTS = { besideMouth: [212, 432], aboveMouth: [165, 391], chin: 200, cheeks: [50, 280] } as const;

/**
 * The segmentation calls a beard skin, but it is much darker than the cheeks, all around the mouth. A
 * shadow darkens one side only, and a missed beard is better than an invented one. A moustache with a beard
 * on the chin alone leaves the skin beside the mouth bare, so both have to be darker still.
 */
export function readBeard(view: PersonView): Look['beard'] {
  const { face: { points }, frame, size } = view;
  if (frame.w < 0.1 || Math.abs(frame.yaw) > 0.6) return null;
  const reach = Math.max(1, Math.round(frame.w * size * 0.035));
  const colorOf = (spot: number): Lab | null => {
    const [x, y] = [points[spot]!.x * size, points[spot]!.y * size];
    return view.partAt(x, y) === null ? null : averageColor(view, x, y, reach);
  };
  const seen = (spots: readonly number[]): Lab[] => spots.map(colorOf).filter((color) => color !== null);
  const cheek = Math.max(0, ...seen(BEARD_SPOTS.cheeks).map((color) => color[0]));
  const [beside, above, chin] = [seen(BEARD_SPOTS.besideMouth), seen(BEARD_SPOTS.aboveMouth), colorOf(BEARD_SPOTS.chin)];
  if (cheek < 0.3 || beside.length < 2 || above.length < 2) return null;
  const isDark = (color: Lab, share: number) => color[0] < cheek * share;
  if (!above.every((color) => isDark(color, 0.62))) return null;
  if (beside.every((color) => isDark(color, 0.69)) && (!chin || isDark(chin, 0.76))) return { color: beardColor(beside) };
  return chin && isDark(chin, 0.55) ? { color: beardColor([...above, chin]) } : null;
}

/** Skin shines through a beard and makes it redder than the hair is. */
function beardColor(seen: Lab[]): Rgb {
  const [l, a, b] = medianLab(seen);
  return labToRgb([l, a * 0.7, b * 0.75]);
}

/* ---------- Glasses ---------- */

/** The segmentation marks rims as an accessory. Earrings and hats are accessories too, so only the band around the eyes counts. */
export function readGlasses({ face, frame, size, partAt, colorAt }: PersonView): Look['glasses'] {
  const near = face.closeUp;
  const [left, top, side, cells] = near ? [near.left, near.top, near.side, near.size] : [0, 0, 1, size];
  const part = (x: number, y: number) => (near ? near.classes[y * cells + x] : partAt(x, y));
  const color = (x: number, y: number): Lab => {
    if (!near) return colorAt(x, y);
    const i = (y * cells + x) * 4;
    return rgbToLab(near.pixels[i]!, near.pixels[i + 1]!, near.pixels[i + 2]!);
  };

  const rims: Lab[] = [];
  const seen = { left: 0, right: 0 };
  const found = { left: 0, right: 0 };
  const reach = frame.w * 0.75;
  const cell = (at: number, start: number) => Math.min(cells - 1, Math.max(0, Math.round(((at - start) / side) * cells)));
  /** A mask, a veil or a phone goes on from the eyes down over the mouth. Below glasses there is a cheek. */
  const coversMouth = (u: number, v: number): boolean => {
    for (let below = v + 0.03; below < 0.3; below += 0.03) {
      const [x, y] = frame.toPhoto(u, below);
      const found = part(cell(x, left), cell(y, top));
      if (found !== PART.other && found !== PART.cloth) return false;
    }
    return true;
  };
  for (let y = cell(frame.cy - reach, top); y <= cell(frame.cy + reach, top); y++) {
    for (let x = cell(frame.cx - reach, left); x <= cell(frame.cx + reach, left); x++) {
      const [u, v] = frame.toHead(left + ((x + 0.5) / cells) * side, top + ((y + 0.5) / cells) * side);
      if (v < -0.24 || v > 0.1 || Math.abs(u) > 0.45) continue;
      const eye = u < 0 ? 'left' : 'right';
      seen[eye]++;
      if (part(x, y) !== PART.other || coversMouth(u, v)) continue;
      found[eye]++;
      rims.push(color(x, y));
    }
  }
  // Both eyes need a rim. A missed pair of glasses is better than an invented one.
  const [l, r] = [found.left / Math.max(1, seen.left), found.right / Math.max(1, seen.right)];
  if (Math.min(l, r) < 0.015 || l + r < 0.06) return null;
  // The mask is wider than the rim and takes in some skin, which is lighter.
  return { color: labToRgb(medianBetween(rims, 0.1, 0.4)) };
}

/* ---------- Small helpers ---------- */

/** Keeps every so many samples, so big faces do not take longer than small ones. */
export function thin<T>(samples: T[], most: number): T[] {
  const step = Math.ceil(samples.length / most);
  return step <= 1 ? samples : samples.filter((_, i) => i % step === 0);
}

/**
 * The colours a hijab or hat is made of, biggest first. Small patches are pins and shadows. With `byName` light
 * and dark orange count as one colour, which helps with a hat that has a shaded brim.
 */
export const coverColors = (samples: Lab[], byName = false): Lab[] =>
  groupColors(samples, byName).groups.filter((g, i, all) => i === 0 || (g.share > 0.2 && labDistance(g.color, all[0]!.color) > 0.1)).map((g) => g.color);
