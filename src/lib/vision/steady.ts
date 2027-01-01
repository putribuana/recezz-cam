import type { Hair, Look, Outfit, Person, Rgb, Scene } from '../../types';
import { rgbDistance } from './color';

/** Someone who is this different from everyone in the other photos is a new face. */
const STRANGER = 1.1;

/**
 * Gives the same person one look in all photos, so the caricatures do not change
 * clothes or grow glasses between shots. People are recognised by what they look
 * like and by where they stand. Each trait is then settled by a vote.
 */
export function steadyLooks(scenes: Scene[]): Scene[] {
  const groups = followPeople(scenes);
  const settled = new Map<Person, Look>();
  for (const group of groups) {
    const look = settle(group.map((person) => person.look));
    for (const person of group) settled.set(person, look);
  }
  return scenes.map((scene) => scene.map((person) => ({ ...person, look: settled.get(person)! })));
}

/** Sorts everyone in all photos into one list per person. Starts with the fullest photo. */
function followPeople(scenes: Scene[]): Person[][] {
  const order = scenes.map((scene) => ({ scene })).sort((a, b) => b.scene.length - a.scene.length);
  const groups: Person[][] = [];
  for (const { scene } of order) {
    const known = groups.length;
    const pairs = scene
      .flatMap((person, p) => groups.map((group, g) => ({ p, g, gap: Math.min(...group.map((other) => difference(person, scene, other, scenes))) })))
      .filter((pair) => pair.gap < STRANGER);
    const match = bestMatch(pairs, scene.length, known);
    scene.forEach((person, p) => {
      const g = match[p]!;
      if (g < 0) groups.push([person]);
      else groups[g]!.push(person);
    });
  }
  return groups;
}

interface Pair { p: number; g: number; gap: number }

/** Tries every way to pair people up, which is quick for five. Leaving someone out costs more than any match. */
function bestMatch(pairs: Pair[], people: number, groups: number): number[] {
  const gaps = Array.from({ length: people }, () => new Array<number>(groups).fill(Infinity));
  for (const { p, g, gap } of pairs) gaps[p]![g] = gap;
  let best = { cost: Infinity, match: [] as number[] };
  const taken = new Set<number>();
  const visit = (p: number, cost: number, match: number[]) => {
    if (cost >= best.cost) return;
    if (p === people) {
      best = { cost, match };
      return;
    }
    gaps[p]!.forEach((gap, g) => {
      if (gap === Infinity || taken.has(g)) return;
      taken.add(g);
      visit(p + 1, cost + gap, [...match, g]);
      taken.delete(g);
    });
    visit(p + 1, cost + STRANGER, [...match, -1]);
  };
  visit(0, 0, []);
  return best.match;
}

/** 0 for the same person in the same place. Clothes and cover count most, because friends swap places between shots. */
function difference(one: Person, oneScene: Scene, other: Person, scenes: Scene[]): number {
  const [a, b] = [one.look, other.look];
  const otherScene = scenes.find((scene) => scene.includes(other))!;
  const coverGap = a.cover === b.cover ? (a.cover === 'hair' ? rgbDistance(a.hair.color, b.hair.color) * 0.5 : rgbDistance(a.coverColor, b.coverColor)) : 0.5;
  const clothes = Math.min(
    rgbDistance(a.outfit.main, b.outfit.main),
    // The two colours of a striped shirt may change places from photo to photo.
    a.outfit.accent ? rgbDistance(a.outfit.accent, b.outfit.main) + 0.05 : Infinity,
    b.outfit.accent ? rgbDistance(a.outfit.main, b.outfit.accent) + 0.05 : Infinity,
  );
  const glasses = Boolean(a.glasses) === Boolean(b.glasses) ? 0 : 0.08;
  const place = Math.abs(one.pose.face.cx - other.pose.face.cx) * 0.4;
  const rank = oneScene.length === otherScene.length && oneScene.indexOf(one) !== otherScene.indexOf(other) ? 0.08 : 0;
  return clothes * 1.5 + coverGap + rgbDistance(a.skin, b.skin) * 0.5 + glasses + place + rank;
}

function settle(looks: Look[]): Look {
  if (looks.length === 1) return looks[0]!;
  const cover = most(looks.map((look) => look.cover));
  const covered = looks.filter((look) => look.cover === cover);
  const beards = looks.flatMap((look) => (look.beard ? [look.beard.color] : []));
  const seenGlasses = looks.flatMap((look) => (look.glasses ? [look.glasses.color] : []));
  return {
    skin: middle(looks.map((look) => look.skin)),
    cover,
    coverColor: middle(covered.map((look) => look.coverColor)),
    hair: settleHair(covered.map((look) => look.hair)),
    // Thin rims are easy to miss and hard to invent, so half of the photos is enough.
    glasses: seenGlasses.length * 2 >= looks.length ? { color: middle(seenGlasses) } : null,
    beard: beards.length * 2 > looks.length ? { color: middle(beards) } : null,
    outfit: settleOutfit(looks.map((look) => look.outfit)),
  };
}

function settleHair(hairs: Hair[]): Hair {
  return {
    color: middle(hairs.map((hair) => hair.color)),
    length: most(hairs.map((hair) => hair.length)),
    texture: most(hairs.map((hair) => hair.texture)),
    fringe: most(hairs.map((hair) => hair.fringe)),
  };
}

/** Main and accent come from photos that agree on the pattern, so they belong together. */
function settleOutfit(outfits: Outfit[]): Outfit {
  // Plain goes first, because it wins when the photos disagree.
  const pattern = most(outfits.map((outfit) => outfit.pattern).sort((a, b) => Number(b === 'plain') - Number(a === 'plain')));
  const agreeing = outfits.filter((outfit) => outfit.pattern === pattern);
  const main = middle(agreeing.map((outfit) => outfit.main));
  return agreeing.find((outfit) => outfit.main === main)!;
}

/** The most common value. The earliest one wins a tie. */
function most<T>(values: T[]): T {
  const times = (value: T) => values.filter((other) => other === value).length;
  return values.reduce((best, value) => (times(value) > times(best) ? value : best));
}

/** The colour that is closest to all the others. Unlike an average it was really measured in one of the photos. */
function middle(colors: Rgb[]): Rgb {
  const total = (color: Rgb) => colors.reduce((sum, other) => sum + rgbDistance(color, other), 0);
  return colors.reduce((best, color) => (total(color) < total(best) ? color : best));
}
