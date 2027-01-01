import type { Look, Pose, Scene } from '../../types';
import { labToRgb } from './color';
import type { Evidence } from './evidence';
import { readHands } from './gestures';
import { coverColors, readBeard, readCover, readGlasses, readHair, readSkin } from './head';
import { readOutfit } from './outfit';
import { type PersonView, splitPeople } from './personView';
import { readTongue } from './mouth';
import { readPose } from './pose';

/** Turns what the models saw into people, sorted from left to right. */
export function interpret(evidence: Evidence): Scene {
  const people = splitPeople(evidence);
  const handsOf = readHands(evidence.hands, people.map((person) => person.frame));
  return people
    .map((person, i) => ({ look: readLook(person), pose: withTongue(person, readPose(person.face, handsOf[i]!)) }))
    .sort((a, b) => a.pose.face.cx - b.pose.face.cx);
}

/** The face points do not know about tongues, so the colours in the open mouth decide. */
const withTongue = (person: PersonView, pose: Pose): Pose =>
  readTongue(person) ? { ...pose, expression: { ...pose.expression, mouth: 'tongue' } } : pose;

function readLook(person: PersonView): Look {
  const beard = readBeard(person);
  const { cover, samples } = readCover(person, beard !== null);
  const hair = readHair(person, cover);
  const { outfit, scarf } = readOutfit(person, cover === 'hijab' ? samples : null);
  const [hat] = coverColors(samples, cover === 'hat');
  return {
    skin: labToRgb(readSkin(person)),
    cover,
    coverColor: scarf ?? (hat ? labToRgb(hat) : hair.color),
    hair,
    glasses: readGlasses(person),
    beard: cover === 'hijab' ? null : beard,
    outfit,
  };
}
