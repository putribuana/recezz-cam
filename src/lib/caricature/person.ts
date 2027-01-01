import type { Look, Size } from '../../types';
import { drawBeard } from './beard';
import { Brush } from './brush';
import { drawEars, drawFeatures, drawSkin, headShape } from './face';
import { clamp, type Pt } from './geometry';
import { drawGlasses } from './glasses';
import { drawBackHair, drawFrontHair, planHair, shadeUnderHair } from './hair';
import { drawHand, leanOf, PALM } from './hands';
import { drawHat, HAT_LINE, shadeUnderHat } from './hat';
import { onUprightHead, PIVOT, tiltOf } from './head';
import { drawHijabDome, drawHijabDrape, shadeUnderHijab } from './hijab';
import type { PlacedHand, Seat } from './layout';
import { drawNeck, drawOutfit } from './outfit';
import { createRng, hashText } from './random';
import { skinTones } from './skin';
import { armTo, drawForearm, drawSleeve, type Arm } from './sleeves';

/** Half width and half height of a head with its hair or scarf. */
const HEAD: Pt = [134, 120];

export function drawPerson(ctx: CanvasRenderingContext2D, { person, x, y, unit, toHips, hands: placed }: Seat, size: Size): void {
  const { look, pose } = person;
  const seed = JSON.stringify(look);
  // Each part has its own randomness from the look alone, so a new pose never changes the hair or the folds.
  const part = (name: string): Brush => new Brush(ctx, unit, createRng(hashText(seed + name)));
  const tilt = tiltOf(pose);
  const { lean, lift } = tilt;
  const yaw = clamp(pose.yaw, -1, 1);
  const onHead = (draw: () => void): void => {
    ctx.save();
    ctx.translate(0, PIVOT);
    ctx.rotate(tilt.angle);
    ctx.translate(0, -PIVOT);
    draw();
    ctx.restore();
  };

  ctx.save();
  ctx.translate(x - lean * unit, y - lift * unit);
  ctx.scale(unit, unit);

  const plan = planHair(part('plan'), look);
  const hands = placed.map(({ hand, palm }): PlacedHand => ({ hand, palm: [palm[0] + lean, palm[1] + lift] }));
  const arms = hands.map(({ hand, palm }) => armTo(hand, palm, x - lean * unit, unit, size.w));
  const hijab = look.cover === 'hijab';
  if (!hijab) onHead(() => underHat(ctx, look, () => drawBackHair(part('back hair'), look, plan)));
  drawNeck(part('neck'), look);
  drawOutfit(part('outfit'), look, arms.map((arm) => arm.side), (size.h - y) / unit + lift + 6, toHips);
  arms.forEach((arm, i) => drawSleeve(part(`sleeve${i}`), look, arm));
  if (hijab) drawHijabDrape(part('drape'), look.coverColor, tailSide(seed, arms));

  onHead(() => {
    if (!hijab) drawEars(part('ears'), look, yaw);
    drawSkin(part('skin'), look, yaw);
    if (hijab) shadeUnderHijab(part('shade'));
    else shadeUnderHair(part('front hair'), look, plan);
    if (look.cover === 'hat') shadeUnderHat(part('shade'), headShape(look), skinTones(look.skin).ink);
    if (look.beard) drawBeard(part('beard'), look, look.beard.color, yaw);
    drawFeatures(part('features'), look, pose.expression, yaw);
    if (hijab) drawHijabDome(part('dome'), look.coverColor);
    else underHat(ctx, look, () => drawFrontHair(part('front hair'), look, plan));
    if (look.cover === 'hat') drawHat(part('hat'), look.coverColor);
    if (look.glasses) drawGlasses(part('glasses'), look.glasses.color, yaw * 9);
  });

  hands.forEach(({ hand, palm }, i) => {
    const arm = arms[i];
    if (!arm) return;
    ctx.save();
    ctx.translate(palm[0], palm[1]);
    ctx.rotate(leanOf(hand));
    ctx.translate(0, PALM);
    drawHand(part(`hand${i}`), look.skin, hand);
    ctx.restore();
    drawForearm(part(`sleeve${i}`), look, arm, (point) => onUprightHead([point], tilt).some(isBehindHead));
  });
  ctx.restore();
}

const isBehindHead = ([x, y]: Pt): boolean => Math.hypot(x / HEAD[0], (y + 15) / HEAD[1]) < 1;

/** Under a cap only the hair below the brim line exists. */
function underHat(ctx: CanvasRenderingContext2D, { cover }: Look, draw: () => void): void {
  ctx.save();
  if (cover === 'hat') {
    ctx.beginPath();
    ctx.rect(-300, HAT_LINE, 600, 800);
    ctx.clip();
  }
  draw();
  ctx.restore();
}

/** The scarf's tail lies on the shoulder without a raised arm. */
function tailSide(seed: string, arms: Arm[]): 1 | -1 {
  const only = arms.length === 1 ? arms[0] : undefined;
  if (only) return only.side === 1 ? -1 : 1;
  return hashText(seed) % 2 ? 1 : -1;
}
