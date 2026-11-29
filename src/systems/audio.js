// Voice. A line is a list of recorded clips played in order ("need" + "num-3" + "item-apples").
// If any clip is missing, the whole line is spoken with speechSynthesis instead, so a sentence
// is never half recorded voice and half robot voice.
//
// A parent can also add their own audio on the device (see customAudio.js). A custom
// clip has the same id as the built-in clip it stands in for, and is played instead.

import { lineClipId } from './lines.js';

const VOICE_DIR = 'assets/audio/voice/';
const TTS_RATE = 0.85;

/**
 * Pure: decide how to say a line given which clips exist. In order:
 *   1. hand-recorded clips, if every one for this line exists (unless the parent has
 *      asked for the computer voice only);
 *   2. the whole line as one pre-generated clip (`lineId`), made by tools/voice/;
 *   3. the device's own text-to-speech;
 *   4. whatever recorded clips there are, for a line with no text (a letter sound).
 */
export function planSequence(clipIds, available, tts, ttsOnly = false, lineId = null) {
  const allRecorded = clipIds.length > 0 && clipIds.every((id) => available.has(id));
  if (allRecorded && !(ttsOnly && tts)) return { mode: 'clips', ids: clipIds };
  if (lineId && available.has(lineId)) return { mode: 'clips', ids: [lineId] };
  if (tts) return { mode: 'tts', text: tts };
  return { mode: 'clips', ids: clipIds.filter((id) => available.has(id)) };
}

/** Pure: how long to wait for a recorded clip of `seconds` length before moving on. */
export function clipTimeoutMs(seconds) {
  return (Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 6000) + 1500;
}

/** Pure: how long to wait for a spoken line before giving up on the "end" event. */
export function ttsTimeoutMs(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return 1500 + words * 600;
}

/**
 * Pure: may this custom clip be used? With "the built-in voice only" switched on, a
 * parent's own recording of a line is left out. Anything else of theirs still plays:
 * a letter sound has nothing built in to fall back on.
 */
export function customAllowed(id, ttsOnly) {
  return !(ttsOnly && id.startsWith('lines/'));
}

/** `recorded` is the list of clip names that exist in public/assets/audio/voice/. */
export function createAudio(recorded = []) {
  const built = new Set(recorded);
  const custom = new Map(); // id → object URL of a parent's own clip
  const clips = new Map();  // id → HTMLAudioElement, made the first time a clip is needed
  let generation = 0;      // bumped by stop(); in-flight lines check it and bail out
  let current = null;
  let currentDone = null;
  let volume = 1;
  let ttsOnly = false;

  const hasTts = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

  const usesCustom = (id) => custom.has(id) && customAllowed(id, ttsOnly);
  // Which clips can be played right now: this is what planSequence is asked.
  const names = { has: (id) => usesCustom(id) || built.has(id) };

  function element(id) {
    if (!names.has(id)) return null;
    const src = usesCustom(id) ? custom.get(id) : `${import.meta.env.BASE_URL}${VOICE_DIR}${id}.mp3`;
    // Made again if the clip behind this id has changed (recorded, removed, or the
    // built-in voice switched on or off).
    if (clips.get(id)?.dataset.src !== src) {
      const el = new Audio();
      el.preload = 'auto';
      el.dataset.src = src;
      el.src = src;
      clips.set(id, el);
    }
    return clips.get(id);
  }

  function playClip(id) {
    return new Promise((resolve) => {
      const el = element(id);
      if (!el) return resolve();
      let guard = null;
      const finish = () => {
        clearTimeout(guard);
        el.onended = el.onerror = null;
        if (currentDone === finish) currentDone = null;
        resolve();
      };
      current = el;
      // stop() calls this, so whoever is waiting for the line is never left hanging.
      currentDone = finish;
      el.currentTime = 0;
      el.volume = volume;
      el.onended = el.onerror = finish;
      // A clip can fail to finish (the page goes to the background, the phone takes
      // the sound away for a call). The game must carry on regardless.
      guard = setTimeout(finish, clipTimeoutMs(el.duration));
      el.play().catch(finish);
    });
  }

  function speak(text) {
    return new Promise((resolve) => {
      if (!hasTts()) {
        // Keep the game's pacing even with no voice at all.
        return setTimeout(resolve, 300 * text.split(/\s+/).length);
      }
      const u = new SpeechSynthesisUtterance(text);
      u.rate = TTS_RATE;
      u.lang = 'en-US';
      u.volume = volume;
      let settled = false;
      const finish = () => { if (!settled) { settled = true; resolve(); } };
      u.onend = finish;
      u.onerror = finish;
      // Some Android builds never fire "end".
      setTimeout(finish, ttsTimeoutMs(text));
      window.speechSynthesis.speak(u);
    });
  }

  function stop() {
    generation++;
    if (current) { current.pause(); current = null; }
    currentDone?.();
    if (hasTts()) window.speechSynthesis.cancel();
  }

  return {
    /** Start loading every recording, so the first request is not delayed. */
    preload() { built.forEach(element); },
    /** Is there a clip to play for this id, built in or the parent's own? */
    has(id) { return names.has(id); },
    /** Use a parent's own clip for this id (an object URL), or stop using it (null). */
    setCustom(id, url) {
      if (url) custom.set(id, url);
      else custom.delete(id);
    },
    /** Is there a parent's own clip for this id, whether or not it is being used? */
    isCustom(id) { return custom.has(id); },
    /** Call from the first tap: browsers only allow sound after a user gesture. */
    unlock() {
      if (hasTts()) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
      }
    },
    /** Say a line. Any line already playing is cut off. Resolves when it has finished. */
    async say(clipIds, tts) {
      stop();
      const mine = generation;
      const plan = planSequence(clipIds, names, tts, ttsOnly, tts ? lineClipId(tts) : null);
      if (plan.mode === 'tts') {
        await speak(plan.text);
        return;
      }
      for (const id of plan.ids) {
        if (mine !== generation) return;
        await playClip(id);
      }
    },
    stop,
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); },
    setTtsOnly(on) { ttsOnly = Boolean(on); },
  };
}
