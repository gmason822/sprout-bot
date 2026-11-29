// Letter requests: "Bring me the box with the letter B!" and "...the box that says /b/!".
// Pure functions only, no Phaser.

import { activeItems, boxOf, isSolid, pickItem, shuffle } from '../systems/mastery.js';
import { lineClipId } from '../systems/lines.js';

const MIN_START = 3;

/**
 * The order he meets letters in: the letters of his name first (the ones a
 * 4-year-old cares about most), then the fallback set, then the rest.
 */
export function letterOrder(letters, childName = '', fallbackStart = []) {
  const ids = letters.map((l) => l.id);
  const fromName = [...new Set(childName.toUpperCase().split('').filter((c) => ids.includes(c)))];
  const start = fromName.length > 0 ? fromName : fallbackStart.filter((c) => ids.includes(c));
  const order = [...start, ...ids.filter((c) => !start.includes(c))];
  return { order, startCount: Math.min(order.length, Math.max(start.length, MIN_START)) };
}

/**
 * Wrong choices for one letter. While the letter is new they look nothing like it
 * (B with M, not B with D); once it is solid, lookalikes are allowed. For a sound
 * request, a letter that makes the same sound (C and K) is never offered.
 */
export function pickDistractors(letter, letters, howMany, { forSound, easy }, rng = Math.random) {
  const banned = new Set([letter.id]);
  if (forSound) {
    for (const other of letters) {
      if (letter.sameSoundAs?.includes(other.id) || other.sameSoundAs?.includes(letter.id)) banned.add(other.id);
    }
  }
  const lookalike = (other) => letter.looksLike?.includes(other.id) || other.looksLike?.includes(letter.id);
  const allowed = letters.filter((l) => !banned.has(l.id));
  const plain = allowed.filter((l) => !lookalike(l));
  const pool = easy && plain.length >= howMany ? plain : allowed;
  return shuffle(pool, rng).slice(0, howMany);
}

function nameRequest(letter, lower) {
  return {
    say: [lower ? 'box-little-letter' : 'box-letter', `letter-${letter.id.toLowerCase()}`],
    tts: `Bring me the box with the ${lower ? 'little ' : ''}letter ${letter.id}!`,
  };
}

/** "That's D." */
export function thatsLetter(letter) {
  return { say: ['thats', `letter-${letter.id.toLowerCase()}`], tts: `That's ${letter.id}.` };
}

// What is said before a letter's sound. It is a generated line like any other; the
// sound that follows is a clip a parent records on the device (see customAudio.js).
export const BOX_SAYS = 'Bring me the box that says';

function soundRequest(letter) {
  // No TTS: speechSynthesis cannot say a bare letter sound.
  return { say: [lineClipId(BOX_SAYS), `sound-${letter.id.toLowerCase()}`], tts: null };
}

/** Generator: choose the next letter (by name or by sound) and build its request. */
export function generateLetters({ skill, content, mastery = {}, rng = Math.random, hasClip = () => false, childName = '', prevItemId = null }) {
  const letters = content.letters;
  if (letters.length < 2) return null;
  const byId = new Map(letters.map((l) => [l.id, l]));
  // The first tier is uppercase letter names. Every other tier follows a letter by
  // letter: lowercase and sounds are only asked once he reliably knows that name.
  const nameTier = skill.tiers.find((t) => !t.perItemAfter);
  if (!nameTier) return null;

  const { order, startCount } = letterOrder(letters, childName, skill.fallbackStart ?? []);
  const pool = activeItems(order.map((id) => `${nameTier.id}:${id}`), mastery, startCount);
  for (const tier of skill.tiers) {
    if (!tier.perItemAfter) continue;
    for (const id of order) {
      if (!isSolid(mastery, `${tier.perItemAfter}:${id}`)) continue;
      // A sound can only be asked if it has been recorded.
      if (tier.ask === 'sound' && !hasClip(`sound-${id.toLowerCase()}`)) continue;
      pool.push(`${tier.id}:${id}`);
    }
  }

  const itemId = pickItem(pool, mastery, rng, prevItemId);
  if (!itemId) return null;
  const [tierId, letterId] = itemId.split(':');
  const letter = byId.get(letterId);
  const usedTier = skill.tiers.find((t) => t.id === tierId);
  const forSound = usedTier.ask === 'sound';
  const lower = usedTier.case === 'lower';

  const howMany = Math.max(2, Math.min(4, usedTier.choices ?? 2)) - 1;
  const easy = boxOf(mastery, itemId) <= 2;
  const others = pickDistractors(letter, letters, howMany, { forSound, easy }, rng);
  if (others.length === 0) return null;

  const choices = shuffle([letter, ...others], rng).map((l) => ({
    id: l.id,
    art: 'crate',
    label: lower ? l.id.toLowerCase() : l.id,
    // Said when he brings this one by mistake, before the request is repeated.
    wrong: thatsLetter(l),
  }));

  return {
    skill: 'letters',
    itemId,
    ...(forSound ? soundRequest(letter) : nameRequest(letter, lower)),
    // Only the kind of thing is shown. Showing the letter would make it shape matching.
    bubble: { art: 'crate' },
    answer: { kind: 'pick', correct: letter.id, choices },
  };
}

/**
 * Every line this game can say, for the voice generator. A sound request has no text
 * of its own, only the words that lead up to the sound.
 */
export function letterLines(skill, content) {
  const lines = [];
  for (const tier of skill.tiers) {
    if (tier.ask === 'sound') {
      lines.push(BOX_SAYS);
      continue;
    }
    for (const letter of content.letters) lines.push(nameRequest(letter, tier.case === 'lower').tts);
  }
  for (const letter of content.letters) lines.push(thatsLetter(letter).tts);
  return lines;
}
