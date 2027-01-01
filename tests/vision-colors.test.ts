import { describe, expect, it } from 'vitest';
import { type Lab, labToRgb, rgbDistance, rgbToLab } from '../src/lib/vision/color';
import { groupColors, namedColor } from '../src/lib/vision/colorGroups';
import { type Cloth, readGarment } from '../src/lib/vision/garment';
import { takeOffScarf } from '../src/lib/vision/outfit';
import type { Rgb } from '../src/types';

const WHITE: Rgb = [238, 238, 236];
const BLACK: Rgb = [24, 24, 26];
const NAVY: Rgb = [34, 44, 84];
const RED: Rgb = [186, 34, 44];
const SAGE: Rgb = [150, 172, 140];
const DUSTY_PINK: Rgb = [214, 164, 168];
const MUSTARD: Rgb = [206, 158, 44];
const DENIM: Rgb = [92, 124, 160];

/** The same numbers every time, so a failing test fails again. */
function dice(seed = 7): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Cloth as a camera sees it: folds and shade down to 45% of the light, a little glare, and noise. */
function photographed(paint: (x: number, y: number) => Rgb | null, { width = 200, height = 130, shade = 0.55 } = {}): Cloth {
  const roll = dice();
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    const color = paint(x, y);
    if (!color) return null;
    const fold = 0.5 + 0.5 * Math.sin(x / 9 + Math.sin(y / 14) * 2);
    const light = 1 - shade * (1 - fold) ** 2;
    const [L, a, b] = rgbToLab(...color);
    const noise = () => (roll() - 0.5) * 0.02;
    return [L * light + noise(), a * light + noise() * 0.5, b * light + noise() * 0.5] as Lab;
  });
  return { width, height, cells, scale: 67 };
}

const looksLike = (seen: Rgb | null | undefined, real: Rgb, tolerance = 0.09) => {
  expect(seen).toBeTruthy();
  expect(rgbDistance(seen!, real), `saw ${seen}, wanted ${real}`).toBeLessThan(tolerance);
};

describe('colour round trip', () => {
  it('gives back every colour it is given', () => {
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      expect(labToRgb(rgbToLab(r, g, b))).toEqual([r, g, b]);
    }
  });

  it('keeps the tint when a surface gets darker', () => {
    const [L, a, b] = rgbToLab(200, 60, 60);
    const [r2, g2, b2] = labToRgb([L * 0.5, a * 0.5, b * 0.5]);
    const [L2, a2, b2lab] = rgbToLab(r2, g2, b2);
    expect(a2 / L2).toBeCloseTo(a / L, 1);
    expect(b2lab / L2).toBeCloseTo(b / L, 1);
  });
});

describe('plain clothes', () => {
  it.each([
    ['white', WHITE], ['black', BLACK], ['navy', NAVY], ['red', RED], ['sage', SAGE], ['dusty pink', DUSTY_PINK], ['mustard', MUSTARD], ['denim', DENIM],
  ])('names %s in spite of folds and shade', (_, color) => {
    const outfit = readGarment(photographed(() => color))!;
    expect(outfit.pattern).toBe('plain');
    expect(outfit.accent).toBeNull();
    looksLike(outfit.main, color);
  });

  it('never makes a colour lighter or stronger than the photo', () => {
    for (const color of [NAVY, RED, SAGE, MUSTARD]) {
      const cloth = photographed(() => color);
      const [L, a, b] = rgbToLab(...readGarment(cloth)!.main);
      expect(L).toBeLessThanOrEqual(Math.max(...cloth.cells.map((cell) => cell![0])));
      expect(Math.hypot(a, b)).toBeLessThanOrEqual(Math.max(...cloth.cells.map((cell) => Math.hypot(cell![1], cell![2]))) + 0.002);
    }
  });

  it('keeps white white next to a coloured wall and does not turn it grey', () => {
    const bluish = readGarment(photographed(() => [222, 230, 240]))!;
    looksLike(bluish.main, [222, 230, 240], 0.06);
  });

  it('ignores a small logo and a lanyard', () => {
    const shirt = photographed((x, y) => {
      if (x > 120 && x < 142 && y > 40 && y < 62) return WHITE;
      if (Math.abs(Math.abs(x - 100) - (60 - y / 2)) < 4 && y < 110) return [240, 220, 40];
      return NAVY;
    });
    const outfit = readGarment(shirt)!;
    expect(outfit.pattern).toBe('plain');
    looksLike(outfit.main, NAVY);
  });

  it.each<[string, Rgb, boolean]>([
    ['black under a yellow lamp', [47, 33, 20], true], ['dark brown', [74, 46, 30], false], ['bottle green', [22, 58, 40], false], ['maroon', [84, 22, 40], false],
  ])('tells black from dark colours: %s', (_, seen, isBlack) => {
    const { main } = readGarment(photographed(() => seen, { shade: 0.3 }))!;
    const spread = Math.max(...main) - Math.min(...main);
    expect(spread < 14).toBe(isBlack);
  });

  it('says nothing about a picture without cloth', () => {
    expect(readGarment(photographed(() => null))).toBeNull();
  });
});

describe('patterns', () => {
  const band = (at: number, width: number) => Math.floor(at / width) % 2 === 0;

  it('sees stripes across', () => {
    const outfit = readGarment(photographed((_, y) => (band(y, 9) ? WHITE : NAVY)))!;
    expect(outfit.pattern).toBe('stripes-h');
    const [light, dark] = rgbToLab(...outfit.main)[0] > rgbToLab(...outfit.accent!)[0] ? [outfit.main, outfit.accent!] : [outfit.accent!, outfit.main];
    looksLike(light, WHITE);
    looksLike(dark, NAVY);
  });

  it('sees stripes down', () => {
    const outfit = readGarment(photographed((x) => (band(x, 8) ? WHITE : RED), { shade: 0.3 }))!;
    expect(outfit.pattern).toBe('stripes-v');
  });

  it('sees an open jacket over a shirt', () => {
    const outfit = readGarment(photographed((x) => (Math.abs(x - 100) < 28 ? WHITE : NAVY)))!;
    expect(outfit.pattern).toBe('layered');
    looksLike(outfit.main, NAVY);
    looksLike(outfit.accent, WHITE);
  });

  it('does not take the shadow of the chin for a second garment', () => {
    const chinShadow = (x: number, y: number): Rgb => (Math.abs(x - 100) < 25 && y < 90 ? [86, 98, 80] : SAGE);
    const outfit = readGarment(photographed(chinShadow, { shade: 0.2 }))!;
    expect(outfit.pattern).toBe('plain');
    looksLike(outfit.main, SAGE);
  });

  it('calls half and half cloth plain when it is no known pattern', () => {
    const outfit = readGarment(photographed((_, y) => (y < 75 ? RED : BLACK)))!;
    expect(outfit.pattern).toBe('plain');
    looksLike(outfit.main, RED);
  });

  it('sees dots as a print and names the cloth, not the dots', () => {
    const outfit = readGarment(photographed((x, y) => (Math.hypot((x % 22) - 11, (y % 22) - 11) < 6 ? WHITE : RED)))!;
    expect(outfit.pattern).toBe('print');
    looksLike(outfit.main, RED);
    looksLike(outfit.accent, WHITE);
  });
});

describe('a hijab that hangs over the chest', () => {
  const samples = (color: Rgb) => photographed(() => color, { width: 60, height: 50 }).cells as Lab[];
  /** The scarf covers a wide triangle below the chin. */
  const wearing = (scarf: Rgb, shirt: Rgb) => photographed((x, y) => (Math.abs(x - 100) < 75 - y * 0.8 ? scarf : shirt));

  it.each<[string, Rgb, Rgb]>([
    ['dusty pink over sage', DUSTY_PINK, SAGE], ['black over white', BLACK, WHITE], ['white over navy', WHITE, NAVY], ['navy over mustard', NAVY, MUSTARD],
    ['blush over pale blue', [235, 226, 224], [178, 203, 228]],
  ])('is told apart from the shirt: %s', (_, scarf, shirt) => {
    const { garment, drape } = takeOffScarf(wearing(scarf, shirt), samples(scarf), 80);
    looksLike(readGarment(garment!)!.main, shirt);
    looksLike(labToRgb(namedColor(drape)), scarf);
  });

  it('reads clothes in the colour of the scarf as that colour', () => {
    const { garment, isMatching } = takeOffScarf(photographed(() => NAVY), samples(NAVY), 80);
    expect(isMatching).toBe(true);
    const outfit = readGarment(garment!)!;
    expect(outfit.pattern).toBe('plain');
    looksLike(outfit.main, NAVY);
  });

  it('leaves the black stripes in a dress under a black scarf', () => {
    const dress = photographed((x, y) => (Math.abs(x - 100) < 50 - y ? BLACK : Math.floor(y / 5) % 2 === 0 ? BLACK : WHITE), { shade: 0.2 });
    const outfit = readGarment(takeOffScarf(dress, samples(BLACK), 80).garment!)!;
    expect(outfit.accent).not.toBeNull();
  });
});

describe('groupColors', () => {
  it('has nothing to say about nothing', () => {
    expect(groupColors([]).groups).toEqual([]);
  });

  it('gives the same answer every time', () => {
    const cells = photographed((x) => (x < 120 ? DENIM : MUSTARD)).cells as Lab[];
    expect(groupColors(cells)).toEqual(groupColors(cells));
  });
});
