import type { Look, Rgb } from '../../types';
import type { Brush } from './brush';
import { clothTones, type ClothTones } from './color';
import { curve, mirrored, moved, type Pt } from './geometry';
import { drawRestingHand } from './hands';
import { hatching, paintPattern } from './patterns';
import { skinTones } from './skin';

/** Right side of the bust from the collar down: with the arm hanging, and without it when that arm is raised. */
const WITH_ARM: Pt[] = curve([0, 113], [9, 112.5, 16, 109, 19, 102], [38, 106, 57, 111, 70, 124], [88, 144, 101, 184, 107, 226], [110, 256, 112, 276, 113, 300]);
const WITHOUT_ARM: Pt[] = curve([0, 113], [9, 112.5, 16, 109, 19, 102], [38, 106, 55, 110, 66, 121], [75, 134, 75, 160, 77, 200], [79, 240, 81, 270, 82, 300]);

/** On a body that shows down to the hips the hanging sleeve ends at the cuff and a whole hand hangs out of it. */
const SHORT_ARM: Pt[] = curve([0, 113], [9, 112.5, 16, 109, 19, 102], [38, 106, 57, 111, 70, 124], [88, 144, 101, 184, 107, 226], [109, 238, 110, 247, 110, 256], [102, 262, 92, 263, 83, 261], [86, 280, 88, 300, 88, 320]);
/**
 * The hanging hands reach about 290 body units below the middle of the head. They are only drawn when
 * the picture goes down at least this far, so a hand is never cut off by the bottom edge. Otherwise
 * the sleeve runs on to the edge, as in a portrait cropped at the chest.
 */
const HANDS_SHOW = 300;

export function drawNeck(brush: Brush, look: Look): void {
  const tones = skinTones(look.skin);
  const neck = curve([-16, 70], [-17, 122], [17, 122], [16, 70]);
  brush.fill(neck, tones.base);
  brush.inside(neck, () => brush.glow(0, 86, 36, 18, tones.ink, 0.42));
  brush.outline(neck, 1.2, tones.ink, 0.8);
}

/**
 * The bust, down to `floor` below the picture. `raised` names the sides whose arm is drawn separately, in
 * front. `toHips` is true when the photo shows the hands of hanging arms as well.
 */
export function drawOutfit(brush: Brush, look: Look, raised: readonly (1 | -1)[], floor: number, toHips: boolean): void {
  const { outfit } = look;
  const tones = clothTones(outfit.main);
  const down = (half: Pt[]): Pt[] => [...half, [half[half.length - 1]?.[0] ?? 0, Math.max(floor, 301)]];
  const showHands = toHips && floor > HANDS_SHOW;
  const hanging = showHands ? SHORT_ARM : WITH_ARM;
  const right = down(raised.includes(1) ? WITHOUT_ARM : hanging);
  const left = mirrored(down(raised.includes(-1) ? WITHOUT_ARM : hanging));
  const bust = [...right, ...left.slice().reverse()];
  if (showHands) for (const side of [1, -1] as const) if (!raised.includes(side)) drawRestingHand(brush, look.skin, side);

  brush.fill(bust, tones.base);
  brush.inside(bust, () => {
    paintPattern(brush, outfit, floor);
    brush.soft(curve([-46, 92], [-40, 124, 40, 124, 46, 92], [0, 70]), tones.shade, 0.6, 8);
    brush.glow(0, 190, 58, 60, tones.light, 0.14);
    brush.hatch({ x: -120, y: 104, w: 240, h: floor - 104 }, 1.35, tones.shade, tones.light, hatching(outfit.main), (floor - 104) * 1.4);
    if (outfit.pattern === 'layered' && outfit.accent) drawShirt(brush, outfit.accent, tones, floor);
  });

  for (const side of [1, -1] as const) {
    const to = (path: Pt[]): Pt[] => (side < 0 ? mirrored(path) : path);
    if (!raised.includes(side)) {
      const inner = to(showHands ? curve([69, 158], [74, 190, 80, 230, 83, 261]) : curve([69, 158], [73, 190, 77, 230, 77, 270], [77, 301]));
      brush.inside(bust, () => brush.soft([...inner, ...moved(inner, side * -5, 4).reverse()], tones.shade, 0.7, 3));
      brush.line(inner, 1.5, { color: tones.fold, alpha: 0.9, taper: [0, 1, 1], wobble: 0.3 });
      if (showHands) brush.line(to(curve([82, 251], [92, 253, 102, 252, 109.5, 246])), 1.2, { color: tones.fold, alpha: 0.8, taper: [1, 1, 1] });
      brush.line(to(curve([95, 186], [90, 193, 84, 196, 79, 195])), 1.1, { color: tones.fold, alpha: 0.6, taper: [1, 0.8, 0] });
      brush.line(to(curve([103, 226], [97, 234, 89, 237, 82, 235])), 1.1, { color: tones.fold, alpha: 0.55, taper: [1, 0.8, 0] });
    }
    brush.line(to(curve([68, 162], [60, 171, 51, 176, 43, 177])), 1.1, { color: tones.fold, alpha: 0.55, taper: [1, 0.8, 0] });
    brush.line(to(curve([72, 196], [62, 209, 52, 216, 40, 219])), 1.1, { color: tones.fold, alpha: 0.42, taper: [1, 0.8, 0] });
  }

  brush.inside(bust, () => drawCollar(brush, look, tones));
  brush.outline(bust, 1.55, tones.ink, 0.9);
}

function drawCollar(brush: Brush, { outfit }: Look, tones: ClothTones): void {
  const open = outfit.pattern === 'layered' && outfit.accent;
  const own = open ? clothTones(outfit.accent ?? outfit.main) : tones;
  const band = [...curve([-22, 97], [-14, 112, 14, 112, 22, 97]), ...curve([27, 103.5], [18, 125, -18, 125, -27, 103.5])];
  brush.fill(band, own.base);
  brush.inside(band, () => brush.soft(curve([-24, 96], [-14, 118, 14, 118, 24, 96]), own.shade, 0.55, 3));
  brush.line(curve([-27, 103.5], [-18, 125, 18, 125, 27, 103.5]), 1.2, { color: own.fold, alpha: 0.85, taper: [0.6, 1, 0.6] });
}

/** The shirt in the opening of a jacket or cardigan. The jacket keeps most of the garment. */
function drawShirt(brush: Brush, accent: Rgb, jacket: ClothTones, floor: number): void {
  const tones = clothTones(accent);
  const edge = curve([23, 100], [24, 122, 18, 146, 18, 176], [18.5, 210, 20.5, 250, 22, 300], [23, Math.max(floor, 301)]);
  const opening = [...edge, ...mirrored(edge).reverse()];
  brush.fill(opening, tones.base);
  brush.inside(opening, () => {
    brush.soft(curve([-40, 96], [-20, 122, 20, 122, 40, 96]), tones.shade, 0.8, 6);
    for (const side of [-1, 1]) brush.soft(edge.map(([x, y]): Pt => [x * side, y]).concat(edge.map(([x, y]): Pt => [(x + 8) * side, y]).reverse()), tones.shade, 0.95, 5);
    brush.line(curve([-6, 150], [4, 168, 6, 190, 2, 214]), 1, { color: tones.fold, alpha: 0.45, taper: [0, 1, 0] });
  });
  for (const side of [-1, 1]) {
    const hem = edge.map(([x, y]): Pt => [x * side, y]);
    brush.line(hem, 1.5, { color: jacket.ink, alpha: 0.9, taper: [1, 1, 1], wobble: 0.3 });
    brush.line(hem.map(([x, y]): Pt => [x + side * 8, y]), 1, { color: jacket.fold, alpha: 0.75, taper: [0.4, 1, 1], wobble: 0.3 });
  }
}
